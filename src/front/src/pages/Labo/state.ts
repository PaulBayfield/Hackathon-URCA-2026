/**
 * État du Labo synchronisé avec l'URL (DESIGN §7.1) :
 *   /labo?run=<id>                 un run
 *   /labo?a=<id>&b=<id>            comparaison A | B
 *   &x=1000|1000000                multiplicateur « Si on le relançait »
 *   &vue=erreur|profil             onglet de la visionneuse
 * Tout changement remplace l'entrée d'historique (transition de données, pas navigation).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { useSearchParams } from 'react-router';
import {
  findRunById,
  referenceRun,
  sortRuns,
  variantsOf,
  type ResultsFile,
  type Run,
  type RunPhase,
  type VariantId,
  type AlgoId,
} from '../../data';

export type Multiplier = 1 | 1000 | 1000000;
export const MULTIPLIERS: Multiplier[] = [1, 1000, 1000000];
export type ViewTab = 'solution' | 'erreur' | 'profil';

export interface LaboState {
  a: Run;
  b: Run | null;
  mult: Multiplier;
  view: ViewTab;
  /** Identifiants demandés dans l'URL mais introuvables. */
  unknown: string[];
}

export interface Selection {
  algo: AlgoId;
  variant?: VariantId;
  phase?: RunPhase;
  n?: number | null;
  nt?: number | null;
  iterations?: number | null;
}

/** Run par défaut : la référence (champ complet, 9 instants), sinon le premier run. */
export function defaultRun(results: ResultsFile): Run {
  return referenceRun(results) ?? sortRuns(results.runs)[0];
}

/**
 * Ouverture du Labo sans paramètre : les deux machines jumelles de la maquette
 * (DF naïf contre DF LU à la plus grande config mesurée). Sinon la référence seule.
 */
export function defaultPair(results: ResultsFile): { a: Run; b: Run | null } {
  const ref = referenceRun(results);
  const n = ref?.params.n ?? null;
  const nt = ref?.params.nt ?? null;
  const naive = results.runs.find((r) => r.algo === 'algo1' && r.variant === 'naive' && r.params.n === n && r.params.nt === nt);
  if (naive && ref && ref.id !== naive.id) return { a: naive, b: ref };
  return { a: defaultRun(results), b: null };
}

/**
 * Résout une sélection du rail en run existant, en gardant au mieux le reste :
 * variante demandée sinon la première ; config demandée sinon la plus proche ;
 * PINN : itérations demandées sinon le run le plus entraîné.
 */
export function resolveSelection(results: ResultsFile, s: Selection): Run | undefined {
  let pool = results.runs.filter((r) => r.algo === s.algo);
  if (!pool.length) return undefined;

  const variants = variantsOf(results, s.algo);
  const variant = s.variant && variants.includes(s.variant) ? s.variant : variants[0];
  pool = pool.filter((r) => r.variant === variant);

  if (s.algo === 'algo3') {
    const phase = s.phase && pool.some((r) => r.phase === s.phase) ? s.phase : pool.some((r) => r.phase === 'train') ? 'train' : pool[0].phase;
    pool = pool.filter((r) => r.phase === phase);
    const its = pool.map((r) => r.params.pinn?.iterations ?? 0);
    const want = s.iterations != null && its.includes(s.iterations) ? s.iterations : Math.max(...its);
    return pool.find((r) => (r.params.pinn?.iterations ?? 0) === want) ?? pool[0];
  }

  const exact = pool.find((r) => r.params.n === s.n && r.params.nt === s.nt);
  if (exact) return exact;
  // Config la plus proche (distance en log des tailles), pour ne jamais « perdre » la sélection.
  const d = (r: Run) =>
    Math.abs(Math.log2((r.params.n ?? 1) / (s.n ?? 128))) + Math.abs(Math.log2((r.params.nt ?? 1) / (s.nt ?? 400)));
  return pool.slice().sort((x, y) => d(x) - d(y))[0];
}

/** Itérations PINN disponibles pour un algo3/variante/phase. */
export function pinnIterations(results: ResultsFile, variant: VariantId, phase: RunPhase): number[] {
  return [
    ...new Set(
      results.runs
        .filter((r) => r.algo === 'algo3' && r.variant === variant && r.phase === phase)
        .map((r) => r.params.pinn?.iterations ?? 0),
    ),
  ].sort((a, b) => b - a);
}

/**
 * Suggestion de comparaison : la variante jumelle à la même config (naïf ↔ LU,
 * consistante ↔ lumpée) ; pour le PINN, le solveur de référence.
 */
export function suggestedPartner(results: ResultsFile, run: Run): Run | undefined {
  if (run.algo === 'algo3') {
    const ref = referenceRun(results);
    return ref && ref.id !== run.id ? ref : undefined;
  }
  const twin = results.runs.find(
    (r) => r.algo === run.algo && r.variant !== run.variant && r.params.n === run.params.n && r.params.nt === run.params.nt,
  );
  return twin;
}

function parseMult(v: string | null): Multiplier {
  const n = Number(v);
  return (MULTIPLIERS as number[]).includes(n) ? (n as Multiplier) : 1;
}
function parseView(v: string | null): ViewTab {
  return v === 'erreur' || v === 'profil' ? v : 'solution';
}

/**
 * Anciens identifiants de la première version du contrat (DESIGN §1) :
 *   fd-<variante>-<n>-<nt>   → algo1-<variante>-n<n>-nt<nt>
 *   fem-<variante>-<n>-<nt>  → algo2-<variante>-n<n>-nt<nt>
 */
function legacyId(id: string): string {
  const m = /^(fd|fem)-([a-z]+)-(\d+)-(\d+)$/.exec(id);
  return m ? `${m[1] === 'fd' ? 'algo1' : 'algo2'}-${m[2]}-n${m[3]}-nt${m[4]}` : id;
}

export function useLaboState(results: ResultsFile) {
  const [routerParams, setParams] = useSearchParams();
  // Miroir local : la page réagit tout de suite à un appui (la navigation du
  // routeur est une transition, elle peut arriver une ou deux images plus tard).
  const [pending, setPending] = useState<string | null>(null);
  const written = useRef(new Set<string>());
  const routerStr = routerParams.toString();
  useEffect(() => {
    // Le routeur a rattrapé notre écriture, ou une navigation extérieure (retour, lien) : on lâche le miroir.
    if (pending == null) return;
    if (routerStr === pending || !written.current.has(routerStr)) {
      setPending(null);
      written.current.clear();
    }
  }, [routerStr]); // eslint-disable-line react-hooks/exhaustive-deps
  const params = useMemo(() => (pending != null ? new URLSearchParams(pending) : routerParams), [pending, routerParams]);

  const state = useMemo<LaboState>(() => {
    const unknown: string[] = [];
    const want = (id: string | null) => {
      if (!id) return undefined;
      const r = findRunById(results, id) ?? findRunById(results, legacyId(id));
      if (!r) unknown.push(id);
      return r;
    };
    const empty = !params.get('a') && !params.get('run') && !params.get('b');
    if (empty) {
      const pair = defaultPair(results);
      return { ...pair, mult: parseMult(params.get('x')), view: parseView(params.get('vue')), unknown };
    }
    const a = want(params.get('a')) ?? want(params.get('run')) ?? defaultRun(results);
    const bRaw = want(params.get('b'));
    const b = bRaw && bRaw.id !== a.id ? bRaw : null;
    return { a, b, mult: parseMult(params.get('x')), view: parseView(params.get('vue')), unknown };
  }, [params, results]);

  const write = useCallback(
    (next: Partial<{ a: Run; b: Run | null; mult: Multiplier; view: ViewTab }>) => {
      const p = new URLSearchParams(params);
      const a = next.a ?? state.a;
      const b = next.b === undefined ? state.b : next.b;
      p.delete('a');
      p.delete('b');
      p.delete('run');
      if (b && b.id !== a.id) {
        p.set('a', a.id);
        p.set('b', b.id);
      } else p.set('run', a.id);
      if (next.mult !== undefined) {
        if (next.mult === 1) p.delete('x');
        else p.set('x', String(next.mult));
      }
      if (next.view !== undefined) {
        if (next.view === 'solution') p.delete('vue');
        else p.set('vue', next.view);
      }
      const str = p.toString();
      written.current.add(str);
      setPending(str);
      setParams(p, { replace: true, preventScrollReset: true });
    },
    [params, setParams, state.a, state.b],
  );

  return { state, write };
}
