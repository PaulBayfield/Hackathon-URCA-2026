/**
 * Sélecteurs et dérivées (purs, sans React). DESIGN §2.3 adapté au contrat
 * réel (types.ts : énergies en JOULES par exécution, repos soustrait).
 *
 * Règle d'or : tout graphique d'énergie filtre sur `isComparable()` et
 * affiche les runs exclus à part (`excludedRuns()`).
 */
import { ascending, group } from 'd3-array';
import { ALGO_ORDER, VARIANT_ORDER } from '../lib/algos';
import type {
  AlgoId,
  ComponentId,
  EquivalentsFile,
  FieldSeries,
  FieldsFile,
  MeasurementToolId,
  ResultsFile,
  Run,
  RunPhase,
  TrainingCurve,
  TrainingFile,
  VariantId,
} from './types';
import { J_PER_KWH } from './types';

export type Tool = MeasurementToolId; // 'codecarbon' | 'jouleProfiler'
export const TOOLS: Tool[] = ['codecarbon', 'jouleProfiler'];
export const TOOL_LABEL: Record<Tool, string> = { codecarbon: 'CodeCarbon', jouleProfiler: 'Joule Profiler' };

/* ---- Statistiques ------------------------------------------------------ */

export function median(values: readonly number[]): number {
  const v = values.filter(Number.isFinite).slice().sort((a, b) => a - b);
  if (!v.length) return NaN;
  const m = v.length >> 1;
  return v.length % 2 ? v[m] : (v[m - 1] + v[m]) / 2;
}

/* ---- Accès aux mesures ------------------------------------------------- */

/** Énergie médiane par exécution (J) pour un instrument ; null si non mesuré. */
export function energyJ(run: Run, tool: Tool): number | null {
  const m = run.energy[tool]?.totalJ.median;
  return m == null || !Number.isFinite(m) ? null : m;
}

/** Énergie avec repli sur l'autre instrument (CodeCarbon par défaut). */
export function anyEnergyJ(run: Run, prefer: Tool = 'codecarbon'): number | null {
  return energyJ(run, prefer) ?? energyJ(run, prefer === 'codecarbon' ? 'jouleProfiler' : 'codecarbon');
}

export function energyKWh(run: Run, tool: Tool): number | null {
  const j = energyJ(run, tool);
  return j == null ? null : j / J_PER_KWH;
}

/** Intensité carbone appliquée au run (gCO2eq/kWh). */
export function carbonIntensity(results: ResultsFile, run?: Run): number {
  return run?.carbonIntensity ?? results.protocol.codecarbon.carbonIntensity;
}

/** CO₂ médian (g) d'un run pour un instrument : publié, sinon recalculé. */
export function co2G(results: ResultsFile, run: Run, tool: Tool): number | null {
  const published = run.energy[tool]?.co2G.median;
  if (published != null && Number.isFinite(published)) return published;
  const j = energyJ(run, tool);
  return j == null ? null : jToCo2G(j, carbonIntensity(results, run));
}

export function jToKWh(j: number): number {
  return j / J_PER_KWH;
}
export function jToCo2G(j: number, gPerKWh: number): number {
  return (j / J_PER_KWH) * gPerKWh;
}

/** Puissance moyenne nette (W) : publiée, sinon énergie / durée. */
export function meanPowerW(run: Run, tool: Tool): number | null {
  const p = run.energy[tool]?.meanPowerW;
  if (p != null && Number.isFinite(p)) return p;
  const j = energyJ(run, tool);
  const d = run.durationS.median;
  return j == null || !(d > 0) ? null : j / d;
}

/** Composantes d'énergie (J, médianes) d'un instrument, dans un ordre stable. */
export function components(run: Run, tool: Tool): Array<{ id: ComponentId; j: number; modeled: boolean }> {
  const comps = run.energy[tool]?.components ?? {};
  const order: ComponentId[] =
    tool === 'codecarbon' ? ['cpu', 'ram', 'gpu'] : ['package', 'dram', 'core', 'uncore', 'psys'];
  return order
    .filter((id) => comps[id])
    .map((id) => ({ id, j: comps[id]!.netJ.median, modeled: !!comps[id]!.modeled }));
}

/**
 * Net CodeCarbon « plat » : toute l'énergie nette est cpu (ram modélisée à
 * puissance constante, annulée par la soustraction du repos ; pas de gpu).
 * Dans ce cas une barre CC nette n'encode rien.
 */
export function ccIsFlat(run: Run): boolean {
  const cc = run.energy.codecarbon;
  if (!cc) return false;
  const cpu = cc.components.cpu?.netJ.median ?? 0;
  const net = (id: 'ram' | 'gpu') => cc.components[id]?.netJ.median ?? 0;
  return cpu > 0 && net('ram') <= cpu * 1e-3 && net('gpu') <= cpu * 1e-3;
}

/* ---- Validité --------------------------------------------------------- */

export function threshold(results: ResultsFile, run?: Run): number {
  return run?.validation.threshold ?? results.problem.validityThreshold;
}

/** Validité recalculée côté front (erreur < seuil). */
export function isValid(run: Run): boolean {
  return run.validation.errorL2Rel < run.validation.threshold;
}

/** true si le drapeau publié contredit le recalcul (afficher une pastille « incohérence »). */
export function isInconsistent(run: Run): boolean {
  return run.validation.valid !== isValid(run);
}

/** Comparable = valide (publié ET recalculé) et mesuré par l'instrument demandé (ou au moins un). */
export function isComparable(run: Run, tool?: Tool): boolean {
  if (!run.validation.valid || !isValid(run)) return false;
  return tool ? energyJ(run, tool) != null : TOOLS.some((t) => energyJ(run, t) != null);
}

export function comparableRuns(results: ResultsFile, tool?: Tool): Run[] {
  return results.runs.filter((r) => isComparable(r, tool));
}

export function excludedRuns(results: ResultsFile): Run[] {
  return results.runs.filter((r) => !r.validation.valid || !isValid(r));
}

/** Avertissements de cohérence (console + pastille Labo). */
export function checkConsistency(results: ResultsFile): string[] {
  const out: string[] = [];
  const ids = new Set<string>();
  for (const r of results.runs) {
    if (ids.has(r.id)) out.push(`id dupliqué : ${r.id}`);
    ids.add(r.id);
    if (isInconsistent(r)) {
      out.push(`${r.id} : valid=${r.validation.valid} mais erreur ${r.validation.errorL2Rel} vs seuil ${r.validation.threshold}`);
    }
    if (!r.energy.codecarbon && !r.energy.jouleProfiler) out.push(`${r.id} : aucune mesure d'énergie`);
  }
  return out;
}

/* ---- Configurations (9 combinaisons ou 3 couples) ---------------------- */

export interface Config {
  n: number;
  nt: number;
}
export const configKey = (c: Config) => `${c.n}x${c.nt}`;

export interface ConfigSpace {
  /** Valeurs de n (lignes) et nt (colonnes) de la grille 3×3. */
  grids: number[];
  timeSteps: number[];
  /** Configurations réellement présentes dans les runs (algos 1-2). */
  available: Config[];
  has: (n: number, nt: number) => boolean;
  /** 'pairs' = diagonale seule ; 'full' = toutes ; 'partial' = autre sous-ensemble. */
  mode: 'pairs' | 'full' | 'partial' | 'none';
  /** La plus grande config disponible (défaut des sélecteurs). */
  largest: Config | null;
}

/**
 * Détecte les configurations à partir des runs (pas de branche de code par mode).
 * Les axes de la grille = protocol.grids/timeSteps ∪ valeurs trouvées.
 */
export function configSpace(results: ResultsFile): ConfigSpace {
  const keys = new Set<string>();
  const available: Config[] = [];
  for (const r of results.runs) {
    const { n, nt } = r.params;
    if (n == null || nt == null) continue;
    const k = `${n}x${nt}`;
    if (!keys.has(k)) {
      keys.add(k);
      available.push({ n, nt });
    }
  }
  const grids = [...new Set([...results.protocol.grids, ...available.map((c) => c.n)])].sort(ascending);
  const timeSteps = [...new Set([...results.protocol.timeSteps, ...available.map((c) => c.nt)])].sort(ascending);
  available.sort((a, b) => a.n - b.n || a.nt - b.nt);
  const has = (n: number, nt: number) => keys.has(`${n}x${nt}`);
  let mode: ConfigSpace['mode'] = 'partial';
  if (!available.length) mode = 'none';
  else if (available.length === grids.length * timeSteps.length) mode = 'full';
  else if (
    available.length === Math.min(grids.length, timeSteps.length) &&
    available.every((c) => grids.indexOf(c.n) === timeSteps.indexOf(c.nt))
  )
    mode = 'pairs';
  const largest = available.length
    ? available.reduce((a, b) => ((b.n + 1) ** 2 * b.nt > (a.n + 1) ** 2 * a.nt ? b : a))
    : null;
  return { grids, timeSteps, available, has, mode, largest };
}

/** Taille du problème « points × pas » = (n+1)² × nt (graphique #taille). */
export function problemSize(run: Run): number | null {
  const { n, nt } = run.params;
  return n == null || nt == null ? null : (n + 1) ** 2 * nt;
}

/* ---- Regroupements et recherche --------------------------------------- */

/**
 * Clé de série stable : une « ligne » de graphique.
 * algos 1-2 : `algo1-lu` ; PINN : `algo3-small-train-it5000` (le nombre
 * d'itérations distingue un run sous-entraîné du run normal).
 */
export function seriesKey(run: Run): string {
  if (run.algo === 'algo3') {
    const it = run.params.pinn?.iterations;
    return `${run.algo}-${run.variant}-${run.phase}${it != null ? `-it${it}` : ''}`;
  }
  return `${run.algo}-${run.variant}`;
}

export function byAlgo(runs: readonly Run[]): Map<AlgoId, Run[]> {
  return group(runs, (r) => r.algo);
}

export function byVariant(runs: readonly Run[]): Map<string, Run[]> {
  return group(runs, (r) => `${r.algo}-${r.variant}`);
}

export function bySeries(runs: readonly Run[]): Map<string, Run[]> {
  return group(runs, seriesKey);
}

export function byN(runs: readonly Run[]): Map<number | null, Run[]> {
  return group(runs, (r) => r.params.n);
}

/** Tri canonique : algo, variante (baseline d'abord), phase, n, nt. */
export function sortRuns(runs: readonly Run[]): Run[] {
  const vi = (v: VariantId) => {
    const i = VARIANT_ORDER.indexOf(v);
    return i < 0 ? 99 : i;
  };
  const ph: Record<RunPhase, number> = { solve: 0, train: 1, infer: 2 };
  return runs
    .slice()
    .sort(
      (a, b) =>
        ALGO_ORDER.indexOf(a.algo) - ALGO_ORDER.indexOf(b.algo) ||
        vi(a.variant) - vi(b.variant) ||
        ph[a.phase] - ph[b.phase] ||
        (a.params.pinn?.iterations ?? 0) - (b.params.pinn?.iterations ?? 0) ||
        (a.params.n ?? 0) - (b.params.n ?? 0) ||
        (a.params.nt ?? 0) - (b.params.nt ?? 0),
    );
}

/** Runs d'une configuration (algos 1-2) + tous les runs PINN (indépendants de la grille). */
export function runsForConfig(results: ResultsFile, c: Config, opts: { includePinn?: boolean } = {}): Run[] {
  return results.runs.filter(
    (r) => (r.params.n === c.n && r.params.nt === c.nt) || (opts.includePinn !== false && r.algo === 'algo3'),
  );
}

export function findRunById(results: ResultsFile, id: string | null | undefined): Run | undefined {
  return id ? results.runs.find((r) => r.id === id) : undefined;
}

export interface RunQuery {
  algo: AlgoId;
  variant?: VariantId;
  phase?: RunPhase;
  n?: number | null;
  nt?: number | null;
  iterations?: number;
}

export function findRun(results: ResultsFile, q: RunQuery): Run | undefined {
  return results.runs.find(
    (r) =>
      r.algo === q.algo &&
      (q.variant == null || r.variant === q.variant) &&
      (q.phase == null || r.phase === q.phase) &&
      (q.n === undefined || r.params.n === q.n) &&
      (q.nt === undefined || r.params.nt === q.nt) &&
      (q.iterations == null || r.params.pinn?.iterations === q.iterations),
  );
}

/** Run de référence (algo1 lu n128 nt400, ou validation.isReference). */
export function referenceRun(results: ResultsFile): Run | undefined {
  const ref = results.problem.reference;
  return (
    results.runs.find((r) => r.validation.isReference) ??
    findRun(results, { algo: ref.algo, variant: ref.variant, n: ref.n, nt: ref.nt })
  );
}

/** Pour un run PINN : le run jumeau (train ↔ infer). */
export function pinnCounterpart(results: ResultsFile, run: Run): Run | undefined {
  if (run.algo !== 'algo3') return undefined;
  if (run.phase === 'infer' && run.trainingRunId) return findRunById(results, run.trainingRunId);
  if (run.phase === 'train') return results.runs.find((r) => r.trainingRunId === run.id);
  return undefined;
}

/** Variantes présentes pour un algo, dans l'ordre canonique. */
export function variantsOf(results: ResultsFile, algo: AlgoId): VariantId[] {
  const set = new Set(results.runs.filter((r) => r.algo === algo).map((r) => r.variant));
  return [...set].sort((a, b) => VARIANT_ORDER.indexOf(a) - VARIANT_ORDER.indexOf(b));
}

export function algosPresent(results: ResultsFile): AlgoId[] {
  const set = new Set(results.runs.map((r) => r.algo));
  return ALGO_ORDER.filter((a) => set.has(a));
}

/* ---- Dérivées ---------------------------------------------------------- */

/** Rapport d'énergie `slow / fast` (ex. naïf / LU ≈ 25). null si une mesure manque. */
export function speedup(slow: Run, fast: Run, tool: Tool = 'codecarbon'): number | null {
  const a = energyJ(slow, tool);
  const b = energyJ(fast, tool);
  return a == null || b == null || !(b > 0) ? null : a / b;
}

/** Rapport de durées médianes. */
export function timeRatio(slow: Run, fast: Run): number | null {
  const a = slow.durationS.median;
  const b = fast.durationS.median;
  return b > 0 ? a / b : null;
}

/**
 * Point de bascule : plus petit k entier tel que E_train + k·E_infer < k·E_solve.
 * Infinity si l'évaluation PINN coûte au moins autant qu'un solveur.
 */
export function breakEven(trainJ: number, inferJ: number, solveJ: number): number {
  if (!(solveJ > inferJ)) return Infinity;
  return Math.floor(trainJ / (solveJ - inferJ)) + 1;
}

/** Rapport des instruments CodeCarbon / Joule Profiler pour un run. */
export function instrumentRatio(run: Run): number | null {
  const cc = energyJ(run, 'codecarbon');
  const jp = energyJ(run, 'jouleProfiler');
  return cc == null || jp == null || !(jp > 0) ? null : cc / jp;
}

/** Étendue min–max des répétitions (J) d'un instrument. */
export function energyRange(run: Run, tool: Tool): [number, number] | null {
  const s = run.energy[tool]?.totalJ;
  return s ? [s.min, s.max] : null;
}

/** Valeurs brutes des répétitions (J) ; repli [min, median, max]. */
export function energyRepetitions(run: Run, tool: Tool): number[] {
  const s = run.energy[tool]?.totalJ;
  if (!s) return [];
  return s.values?.length ? s.values : [s.min, s.median, s.max];
}

/** Bornes [min, max] (J, > 0) d'un ensemble de runs, tous instruments — pour échelles log. */
export function energyExtent(runs: readonly Run[], tools: Tool[] = TOOLS): [number, number] | null {
  let lo = Infinity;
  let hi = -Infinity;
  for (const r of runs)
    for (const t of tools) {
      const s = r.energy[t]?.totalJ;
      if (!s) continue;
      if (s.min > 0) lo = Math.min(lo, s.min);
      hi = Math.max(hi, s.max);
    }
  return Number.isFinite(lo) && Number.isFinite(hi) ? [lo, hi] : null;
}

/* ---- Équivalents du quotidien ----------------------------------------- */

export interface EquivalentValue {
  id: string;
  /** Quantité (peut être ≪ 1). */
  count: number;
  /** Libellé accordé (singulier si count < 2). */
  label: string;
  source: string;
  url?: string;
  basis: 'energy' | 'co2';
}

/**
 * Convertit une énergie (J) en équivalents. Les équivalents « energy » ne
 * dépendent pas du mix ; les « co2 » utilisent `gPerKWh`.
 */
export function toEquivalents(joules: number, file: EquivalentsFile, gPerKWh: number): EquivalentValue[] {
  const g = jToCo2G(joules, gPerKWh);
  return file.equivalents
    .map((e) => {
      const count =
        e.basis === 'energy' ? (e.joules ? joules / e.joules : NaN) : e.gramsCo2 ? g / e.gramsCo2 : NaN;
      return {
        id: e.id,
        count,
        label: count >= 2 ? e.labelPlural : e.label,
        source: e.source,
        url: e.url,
        basis: e.basis,
      };
    })
    .filter((e) => Number.isFinite(e.count));
}

/** L'équivalent le plus « parlant » : quantité la plus proche de [1, 1000]. */
export function bestEquivalent(values: EquivalentValue[]): EquivalentValue | undefined {
  const score = (c: number) => Math.abs(Math.log10(c) - 1);
  return values.slice().sort((a, b) => score(a.count) - score(b.count))[0];
}

/* ---- Champs et entraînement ------------------------------------------- */

export function fieldForRun(fields: FieldsFile, runId: string): FieldSeries | undefined {
  return fields.series.find((s) => s.runId === runId && s.role === 'run') ?? fields.series.find((s) => s.runId === runId);
}

export function referenceField(fields: FieldsFile): FieldSeries | undefined {
  return fields.series.find((s) => s.role === 'reference');
}

/**
 * Champ à afficher pour un run : son propre champ, sinon (PINN) celui de son
 * entraînement / inférence jumeau, sinon undefined (ne rien inventer).
 */
export function fieldForRunOrTwin(results: ResultsFile, fields: FieldsFile, run: Run): FieldSeries | undefined {
  return (
    fieldForRun(fields, run.id) ??
    (run.trainingRunId ? fieldForRun(fields, run.trainingRunId) : undefined) ??
    (run.phase === 'train' ? (() => {
      const twin = pinnCounterpart(results, run);
      return twin ? fieldForRun(fields, twin.id) : undefined;
    })() : undefined)
  );
}

export function trainingForRun(training: TrainingFile, run: Run): TrainingCurve | undefined {
  const id = run.phase === 'infer' ? run.trainingRunId : run.id;
  return id ? training.curves.find((c) => c.runId === id) : undefined;
}

/** Faits de contrôle (afficher problem.sanity, jamais la valeur du README). */
export function sanityFacts(results: ResultsFile) {
  return results.problem.sanity ?? null;
}

/** Condition initiale u0(x, y) sur une grille size×size (data[j*size+i]), pour loader / démos. */
export function initialCondition(results: ResultsFile, size: number): Float32Array {
  const { A, sigma } = results.problem;
  const out = new Float32Array(size * size);
  for (let j = 0; j < size; j++)
    for (let i = 0; i < size; i++) {
      const x = i / (size - 1) - 0.5;
      const y = j / (size - 1) - 0.5;
      out[j * size + i] = A * Math.exp(-(x * x + y * y) / (2 * sigma * sigma));
    }
  return out;
}

/** Rayon de {u > level} sur une grille régulière [0,1]² : r = √(aire/π). */
export function radiusAbove(data: ArrayLike<number>, size: number, level = 0.5): number {
  let count = 0;
  for (let k = 0; k < size * size; k++) if (data[k] > level) count++;
  const cell = 1 / (size - 1);
  return Math.sqrt((count * cell * cell) / Math.PI);
}
