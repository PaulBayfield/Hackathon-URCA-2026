/**
 * Chargement des fichiers de données à l'exécution (jamais importés dans le bundle).
 *
 * Résolution de la source :
 *   1. `/data/results.json`        — volume monté par docker compose (vraies mesures)
 *   2. `/data-mock/results.json`   — mock embarqué dans l'image (repli si 1. absent)
 * En dev (vite), `/data/` = `public/data` = le mock.
 *
 * Paramètres d'URL (tests / démo) :
 *   ?data=mock   force le mock embarqué
 *   ?data=pairs  charge `results-pairs.json` (3 couples seulement) depuis la source choisie
 *
 * Un fichier ABSENT (404, HTML renvoyé à la place du JSON, réseau) déclenche le repli.
 * Un fichier PRÉSENT mais INVALIDE (JSON cassé, contrat non respecté) n'est
 * PAS masqué : on affiche l'erreur (les équipes doivent la voir).
 */
import { ContractError } from './errors';
import type { EquivalentsFile, FieldsFile, ResultsFile, TrainingFile } from './types';

// zod (validation) vit dans son propre chunk : il se télécharge en parallèle
// de results.json au lieu d'alourdir le bundle initial.
let schemaMod: Promise<typeof import('./schema')> | null = null;
const schema = () => (schemaMod ??= import('./schema'));

const BASE = import.meta.env.BASE_URL.replace(/\/$/, '');
export const DATA_BASES = {
  volume: `${BASE}/data/`,
  mock: `${BASE}/data-mock/`,
} as const;

export type DataOrigin = 'volume' | 'mock-fallback' | 'mock-forced';

export interface DataSource {
  /** Préfixe d'URL où ont été trouvés les fichiers (ex. "/data/"). */
  base: string;
  /** Nom du fichier racine chargé (results.json ou results-pairs.json). */
  file: string;
  origin: DataOrigin;
}

export type AsyncState<T> =
  | { status: 'loading' }
  | { status: 'ready'; data: T }
  /** Fichier optionnel absent : masquer la section, pas d'erreur. */
  | { status: 'missing' }
  | { status: 'error'; error: Error };

export class MissingFileError extends Error {
  readonly url: string;
  constructor(url: string, detail?: string) {
    super(`Données introuvables à ${url}${detail ? ` (${detail})` : ''}`);
    this.name = 'MissingFileError';
    this.url = url;
  }
}

export { ContractError };

/** GET JSON sans cache HTTP (les mesures changent sans rebuild). */
async function fetchJSON(url: string, signal?: AbortSignal): Promise<unknown> {
  let res: Response;
  try {
    // Pas de `cache: 'no-cache'` : le serveur impose déjà la revalidation
    // (nginx « no-cache, must-revalidate » sur /data/), et ce mode empêcherait
    // de réutiliser le préchargement lancé par index.html.
    res = await fetch(url, { signal, headers: { Accept: 'application/json' } });
  } catch (e) {
    if ((e as Error).name === 'AbortError') throw e;
    throw new MissingFileError(url, 'réseau');
  }
  if (res.status === 404 || res.status === 403) throw new MissingFileError(url, String(res.status));
  if (!res.ok) throw new MissingFileError(url, `HTTP ${res.status}`);
  const type = res.headers.get('content-type') ?? '';
  // Un serveur SPA peut renvoyer index.html pour un fichier absent.
  if (type.includes('text/html')) throw new MissingFileError(url, 'HTML reçu');
  const text = await res.text();
  if (/^\s*</.test(text)) throw new MissingFileError(url, 'HTML reçu');
  try {
    return JSON.parse(text);
  } catch {
    throw new ContractError(url, ['JSON illisible (fichier tronqué ou mal formé ?)']);
  }
}

function readParams(): { forceMock: boolean; pairs: boolean } {
  try {
    const p = new URLSearchParams(window.location.search);
    const d = p.get('data');
    return { forceMock: d === 'mock', pairs: d === 'pairs' };
  } catch {
    return { forceMock: false, pairs: false };
  }
}

export interface LoadedResults {
  results: ResultsFile;
  source: DataSource;
}

/** Charge et valide results.json en appliquant la stratégie de repli. */
export async function loadResults(signal?: AbortSignal): Promise<LoadedResults> {
  const { forceMock, pairs } = readParams();
  const file = pairs ? 'results-pairs.json' : 'results.json';
  const attempts: Array<{ base: string; origin: DataOrigin }> = forceMock
    ? [{ base: DATA_BASES.mock, origin: 'mock-forced' }, { base: DATA_BASES.volume, origin: 'mock-forced' }]
    : [
        { base: DATA_BASES.volume, origin: 'volume' },
        { base: DATA_BASES.mock, origin: 'mock-fallback' },
      ];

  const parsing = schema();
  let lastMissing: Error | null = null;
  for (const { base, origin } of attempts) {
    const url = base + file;
    try {
      const raw = await fetchJSON(url, signal);
      const results = (await parsing).parseResults(raw, url);
      return { results, source: { base, file, origin } };
    } catch (e) {
      if (e instanceof MissingFileError) {
        lastMissing = e;
        continue;
      }
      throw e; // invalide ou abort : on ne masque pas
    }
  }
  throw lastMissing ?? new MissingFileError(DATA_BASES.volume + file);
}

export type AnnexKind = 'fields' | 'training' | 'equivalents';

type AnnexData = { fields: FieldsFile; training: TrainingFile; equivalents: EquivalentsFile };

const parserName = { fields: 'parseFields', training: 'parseTraining', equivalents: 'parseEquivalents' } as const;

/**
 * URL d'un fichier annexe d'après results.files ; null = absent du contrat.
 * Si `files` est totalement omis, on tente le nom par défaut (<kind>.json).
 */
export function annexUrl(results: ResultsFile, source: DataSource, kind: AnnexKind): string | null {
  const declared = results.files ? results.files[kind] : `${kind}.json`;
  if (!declared) return null;
  if (/^https?:\/\//.test(declared) || declared.startsWith('/')) return declared;
  return source.base + declared.replace(/^\.\//, '');
}

const annexCache = new Map<string, Promise<unknown>>();

/** Charge (avec cache mémoire) un fichier annexe. Rejette MissingFileError si absent. */
export function loadAnnex<K extends AnnexKind>(kind: K, url: string): Promise<AnnexData[K]> {
  const key = `${kind}|${url}`;
  let p = annexCache.get(key) as Promise<AnnexData[K]> | undefined;
  if (!p) {
    const parsing = schema();
    p = fetchJSON(url).then(async (raw) => {
      const parse = (await parsing)[parserName[kind]] as (raw: unknown, file: string) => AnnexData[K];
      return parse(raw, url);
    });
    annexCache.set(key, p);
    p.catch(() => annexCache.delete(key)); // permet « Réessayer »
  }
  return p;
}

export function clearDataCache(): void {
  annexCache.clear();
}
