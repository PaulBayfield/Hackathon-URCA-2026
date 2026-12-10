/**
 * Le commentaire manuscrit réactif du Labo (DESIGN §7.3 « Réglages ») et les
 * petits libellés de personnages. Chaque phrase cite des nombres CALCULÉS à
 * partir des données : rien n'est écrit en dur.
 */
import {
  anyEnergyJ,
  energyJ,
  formatEnergy,
  formatInt,
  formatNumber,
  formatPercent,
  formatRatio,
  isComparable,
  pinnCounterpart,
  type ResultsFile,
  type Run,
  type Tool,
} from '../../data';
import { runShortLabel } from '../../lib/algos';

/** Surnom d'une variante, pour une phrase (« le naïf », « la LU »). */
export function nick(results: ResultsFile, r: Run): string {
  switch (r.variant) {
    case 'naive':
      return 'le naïf';
    case 'lu':
      return 'la LU';
    case 'consistent':
      return 'la masse consistante';
    case 'lumped':
      return 'la masse lumpée';
    case 'small':
      return 'le petit réseau';
    case 'large':
      return 'le grand réseau';
    default:
      return runShortLabel(results, r);
  }
}

export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);

/** Points de la grille (n + 1)². */
export const gridPoints = (n: number) => (n + 1) * (n + 1);

const E = (r: Run, tool: Tool) => energyJ(r, tool) ?? anyEnergyJ(r);

/** « 3,9 fois » ; « 11 300 fois ». */
function times(k: number): string {
  return `${k >= 100 ? formatInt(k) : formatNumber(k, { sig: 2 })} fois`;
}

export interface SayInput {
  results: ResultsFile;
  a: Run;
  b: Run | null;
  prevA: Run | null;
  tool: Tool;
}

export function sayFor({ results, a, b, prevA, tool }: SayInput): string {
  const ea = E(a, tool);
  const thr = results.problem.validityThreshold;

  if (!isComparable(a, tool) && !a.validation.isReference) {
    return `Recalé : ${formatPercent(a.validation.errorL2Rel)} d’erreur, au-dessus des ${formatPercent(thr, 2)}. Son énergie ne compte pas.`;
  }

  if (a.algo === 'algo3') {
    const twin = pinnCounterpart(results, a);
    const et = twin ? E(twin, tool) : null;
    if (a.phase === 'train' && ea != null)
      return et != null
        ? `Il apprend d’abord (${formatEnergy(ea)}), puis répond en ${formatEnergy(et)}. Toute la facture est payée d’avance.`
        : `Rien que l’apprentissage : ${formatEnergy(ea)}, avant la moindre réponse.`;
    if (ea != null && et != null && ea > 0)
      return `Une fois entraîné, il répond en ${formatEnergy(ea)}. Son entraînement a coûté ${times(et / ea)} plus.`;
  }

  const na = a.params.n;
  const np = prevA?.params.n;
  if (prevA && prevA.algo === a.algo && na != null && np != null && na !== np && ea != null) {
    const ep = E(prevA, tool);
    const k = gridPoints(na) / gridPoints(np);
    const ratio = ep ? ea / ep : null;
    if (k > 1) {
      const tail = b ? hotCold(results, a, b, tool) : '';
      return `${cap(times(k))} plus de points, et ${formatEnergy(ea)} pour un seul calcul${ratio ? ` : ${formatRatio(ratio)} d’énergie` : ''}.${tail}`;
    }
    return `${cap(times(1 / k))} moins de points : la tumeur se pixelise, mais la machine respire (${formatEnergy(ea)}).`;
  }

  if (b) {
    const eb = E(b, tool);
    if (ea != null && eb != null && ea > 0 && eb > 0) {
      const [slow, fast, es, ef] = ea >= eb ? [a, b, ea, eb] : [b, a, eb, ea];
      return `Même tumeur, mais ${nick(results, slow)} brûle ${formatEnergy(es)} contre ${formatEnergy(ef)} pour ${nick(results, fast)} : ${formatRatio(es / ef)}.`;
    }
  }

  if (na != null && ea != null)
    return `${formatInt(gridPoints(na))} points, ${formatEnergy(ea)} pour un calcul. Appuie sur une autre touche pour voir.`;
  return 'Choisis une méthode, puis appuie sur une touche.';
}

function hotCold(results: ResultsFile, a: Run, b: Run, tool: Tool): string {
  const ea = E(a, tool);
  const eb = E(b, tool);
  if (ea == null || eb == null || ea === eb) return '';
  const [slow, fast] = ea > eb ? [a, b] : [b, a];
  return ` ${cap(nick(results, slow))} transpire, ${nick(results, fast)} sifflote.`;
}
