/**
 * Identité visuelle des méthodes (DESIGN v2 §3.2, §4.4) : aplat, variante texte,
 * libellés FR, personnage. Les libellés de variantes viennent d'abord de results.algorithms
 * (contrat) ; ce fichier fournit les replis.
 */
import type { AlgoId, ResultsFile, Run, RunPhase, VariantId } from '../data/types';

export interface AlgoMeta {
  id: AlgoId;
  /** Sigle court pour axes et libellés */
  short: string;
  /** Nom FR */
  name: string;
  /** Variable CSS de l'aplat de la méthode (personnage, barres, lignes) */
  colorVar: string;
  /** Valeur hex de l'aplat (canvas / SVG hors CSS) */
  color: string;
  /** Variante « texte » (contraste ≥ 5:1 sur papier) : libellés colorés */
  deepVar: string;
  deep: string;
  /** Couleur d'un libellé posé DANS une barre pleine ; null = hors barre (PINN, §3.2). */
  labelOnFill: string | null;
  /** Forme du personnage : 'grid' (DF), 'mesh' (EF), 'nodes' (PINN) */
  glyph: 'grid' | 'mesh' | 'nodes';
  /** Réplique de la bulle (Shantell) */
  line: string;
}

export const ALGO_META: Record<AlgoId, AlgoMeta> = {
  algo1: {
    id: 'algo1', short: 'DF', name: 'Différences finies',
    colorVar: 'var(--df)', color: '#2D5BFF', deepVar: 'var(--df-deep)', deep: '#1F44D6',
    labelOnFill: '#FFFFFF', glyph: 'grid', line: 'Je recalcule tout à chaque pas. Oui, tout.',
  },
  algo2: {
    id: 'algo2', short: 'EF', name: 'Éléments finis',
    colorVar: 'var(--ef)', color: '#12A36A', deepVar: 'var(--ef-deep)', deep: '#0B7A4E',
    labelOnFill: '#241A33', glyph: 'mesh', line: 'Moi, je tiens dans un cerveau.',
  },
  algo3: {
    id: 'algo3', short: 'PINN', name: 'Réseau de neurones',
    colorVar: 'var(--pinn)', color: '#C042E8', deepVar: 'var(--pinn-deep)', deep: '#8E1FB3',
    labelOnFill: null, glyph: 'nodes', line: 'Laisse-moi d’abord apprendre…',
  },
};

export const ALGO_ORDER: AlgoId[] = ['algo1', 'algo2', 'algo3'];

const VARIANT_FALLBACK: Record<string, string> = {
  naive: 'Naïf',
  lu: 'Optimisé (LU)',
  consistent: 'Masse consistante',
  lumped: 'Masse lumpée',
  small: 'Petit réseau',
  large: 'Grand réseau',
};

export const PHASE_LABEL: Record<RunPhase, string> = {
  solve: 'Calcul',
  train: 'Entraînement',
  infer: 'Évaluation 129 × 129',
};

/** Ordre d'affichage stable des variantes (baseline avant optimisée). */
export const VARIANT_ORDER: VariantId[] = ['naive', 'lu', 'consistent', 'lumped', 'small', 'large'];

export function algoMeta(id: AlgoId): AlgoMeta {
  return ALGO_META[id];
}

export function variantLabel(results: ResultsFile | null | undefined, algo: AlgoId, variant: VariantId): string {
  const info = results?.algorithms.find((a) => a.id === algo)?.variants.find((v) => v.id === variant);
  return info?.label ?? VARIANT_FALLBACK[variant] ?? String(variant);
}

export function algoName(results: ResultsFile | null | undefined, algo: AlgoId): string {
  return results?.algorithms.find((a) => a.id === algo)?.name ?? ALGO_META[algo].name;
}

/** « Différences finies, Optimisé (LU), grille 128, 400 pas » ou « PINN (ScimBa), Réseau 3×32, Entraînement ». */
export function runLabel(results: ResultsFile | null | undefined, run: Run, opts: { withConfig?: boolean } = {}): string {
  const parts = [algoName(results, run.algo), variantLabel(results, run.algo, run.variant)];
  if (run.algo === 'algo3') parts.push(PHASE_LABEL[run.phase]);
  if (opts.withConfig !== false && run.params.n != null && run.params.nt != null) {
    parts.push(`grille ${run.params.n}`, `${run.params.nt} pas`);
  }
  return parts.join(', ');
}

const lcFirst = (s: string) => (/^[A-Z]{2}/.test(s) ? s : s.charAt(0).toLowerCase() + s.slice(1));

/**
 * Le run en phrase simple, sans séparateurs « · » :
 * « différences finies, version optimisé (LU), grille 32, 100 pas de temps ».
 */
export function runSentence(results: ResultsFile | null | undefined, run: Run): string {
  const parts = [`${lcFirst(algoName(results, run.algo))}, version ${lcFirst(variantLabel(results, run.algo, run.variant))}`];
  if (run.algo === 'algo3') parts.push(lcFirst(PHASE_LABEL[run.phase]));
  if (run.params.n != null) parts.push(`grille ${run.params.n}`);
  if (run.params.nt != null) parts.push(`${run.params.nt} pas de temps`);
  return parts.join(', ');
}

/** Libellé court pour axes : « DF naïf », « EF lumpée », « PINN 3×32 entr. ». */
export function runShortLabel(results: ResultsFile | null | undefined, run: Run): string {
  const v = variantLabel(results, run.algo, run.variant);
  const phase = run.phase === 'train' ? ', entr.' : run.phase === 'infer' ? ', éval.' : '';
  return `${ALGO_META[run.algo].short} ${v}${phase}`;
}
