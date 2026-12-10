/**
 * Champ affiché pour un run (sans rien inventer) et échantillonnage en t.
 *
 * Provenance :
 *  - own        : la série exportée de ce run ;
 *  - twin       : PINN, série rattachée au run jumeau (entraînement ↔ évaluation, même réseau) ;
 *  - sameScheme : DF naïf, champ du run LU à la même config (même schéma, seul le solveur linéaire change) ;
 *  - nearGrid   : DF sans champ à cette (n, nt) : champ DF exporté de même grille
 *                 n (nt le plus proche), étiqueté ; pas de carte d'erreur ni de profil ;
 *  - fallback   : aucun champ exporté → on montre u_ref, étiqueté comme tel.
 */
import {
  fieldForRun,
  fieldForRunOrTwin,
  findRun,
  referenceField,
  type FieldSeries,
  type FieldsFile,
  type ResultsFile,
  type Run,
} from '../../data';
import { absDiff, fieldMax, resampleGrid } from '../../components';

export type Provenance = 'own' | 'twin' | 'sameScheme' | 'nearGrid' | 'fallback';

/** Champ qui n'est pas exactement celui du run (carte d'erreur / profil non montrés). */
export const isApprox = (p: Provenance | undefined | null) => p === 'fallback' || p === 'nearGrid';

export interface ResolvedField {
  series: FieldSeries;
  provenance: Provenance;
  note: string | null;
}

export function resolveField(results: ResultsFile, fields: FieldsFile, run: Run): ResolvedField | null {
  const direct = fieldForRunOrTwin(results, fields, run);
  if (direct) {
    const own = direct.runId === run.id;
    return {
      series: direct,
      provenance: own ? 'own' : 'twin',
      note: own ? null : 'Champ du même réseau entraîné : l’évaluation ne change pas la solution.',
    };
  }
  if (run.algo === 'algo1' && run.variant !== 'lu') {
    const lu = findRun(results, { algo: 'algo1', variant: 'lu', n: run.params.n, nt: run.params.nt });
    const s = lu ? fieldForRun(fields, lu.id) : undefined;
    if (s)
      return {
        series: s,
        provenance: 'sameScheme',
        note: 'Champ du run LU à la même config : même schéma, seul le solveur linéaire change. Le résultat est identique.',
      };
  }
  if (run.algo === 'algo1' && run.params.n != null) {
    // même grille spatiale, nt le plus proche (champs DF exportés seulement)
    const cands = results.runs
      .filter((r) => r.algo === 'algo1' && r.params.n === run.params.n && r.params.nt != null)
      .map((r) => ({ r, s: fieldForRun(fields, r.id) }))
      .filter((x): x is { r: Run; s: FieldSeries } => !!x.s)
      .sort((x, y) => Math.abs(Math.log((x.r.params.nt ?? 1) / (run.params.nt ?? 1))) - Math.abs(Math.log((y.r.params.nt ?? 1) / (run.params.nt ?? 1))));
    const near = cands[0];
    if (near)
      return {
        series: near.s,
        provenance: 'nearGrid',
        note: `Champ de cette config non exporté : affichage du champ DF de même grille (n = ${near.r.params.n}, nt = ${near.r.params.nt}). Seul le pas de temps diffère ; carte d’erreur et profil masqués.`,
      };
  }
  const ref = referenceField(fields);
  return ref
    ? { series: ref, provenance: 'fallback', note: 'Champ de ce run non exporté : la visionneuse montre u_ref.' }
    : null;
}

export interface Sample {
  data: Float32Array;
  /** Instant effectivement affiché (borné aux instantanés disponibles). */
  t: number;
  /** Indice de l'instantané le plus proche (1-based pour l'affichage) et total. */
  frame: number;
  frames: number;
  /** true si t tombe exactement sur un instantané exporté. */
  exact: boolean;
}

export function timeBounds(series: FieldSeries): [number, number] {
  const f = series.frames;
  return [f[0].t, f[f.length - 1].t];
}

/** Interpolation linéaire entre les deux instantanés qui encadrent t. */
export function sampleAt(series: FieldSeries, t: number, out?: Float32Array): Sample {
  const fr = series.frames;
  const n = series.size * series.size;
  const data = out && out.length === n ? out : new Float32Array(n);
  const [t0, t1] = timeBounds(series);
  const tc = Math.min(Math.max(t, t0), t1);
  let k = 0;
  while (k < fr.length - 2 && fr[k + 1].t < tc) k++;
  const a = fr[k];
  const b = fr[Math.min(k + 1, fr.length - 1)];
  const w = b.t > a.t ? (tc - a.t) / (b.t - a.t) : 0;
  for (let q = 0; q < n; q++) data[q] = a.data[q] * (1 - w) + b.data[q] * w;
  const near = w < 0.5 ? k : Math.min(k + 1, fr.length - 1);
  return { data, t: tc, frame: near + 1, frames: fr.length, exact: Math.abs(fr[near].t - tc) < 1e-6 };
}

/** Profil u(x, y = 0,5) à l'instant t (interpolé). */
export function midProfile(series: FieldSeries, t: number): Float32Array {
  const s = series.size;
  const fr = series.frames;
  const [t0, t1] = timeBounds(series);
  const tc = Math.min(Math.max(t, t0), t1);
  let k = 0;
  while (k < fr.length - 2 && fr[k + 1].t < tc) k++;
  const a = fr[k];
  const b = fr[Math.min(k + 1, fr.length - 1)];
  const w = b.t > a.t ? (tc - a.t) / (b.t - a.t) : 0;
  const j = (s - 1) / 2;
  const j0 = Math.floor(j);
  const j1 = Math.ceil(j);
  const out = new Float32Array(s);
  for (let i = 0; i < s; i++) {
    const va = (a.data[j0 * s + i] + a.data[j1 * s + i]) / 2;
    const vb = (b.data[j0 * s + i] + b.data[j1 * s + i]) / 2;
    out[i] = va * (1 - w) + vb * w;
  }
  return out;
}

export interface ErrorMap {
  data: Float32Array;
  size: number;
  max: number;
  resampledFrom: number | null;
}

/** |u − u_ref| à t = T (dernier instantané), rééchantillonné sur la grille de la référence si besoin. */
export function errorMapAtT(series: FieldSeries, ref: FieldSeries): ErrorMap | null {
  const last = series.frames[series.frames.length - 1];
  const refLast = ref.frames[ref.frames.length - 1];
  if (!last || !refLast || Math.abs(last.t - refLast.t) > 1e-6) return null;
  const u = series.size === ref.size ? last.data : resampleGrid(last.data, series.size, ref.size);
  const data = absDiff(u, refLast.data);
  return { data, size: ref.size, max: fieldMax(data), resampledFrom: series.size === ref.size ? null : series.size };
}
