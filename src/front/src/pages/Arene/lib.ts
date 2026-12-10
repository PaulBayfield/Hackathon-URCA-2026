/**
 * Aides locales de l'Arène : choix d'instrument / d'unité, valeurs affichées,
 * graduations log, hachage seedé. Tout nombre affiché passe par data/format.
 */
import { useEffect, useRef, useState, type RefObject } from 'react';
import {
  J_PER_KWH,
  carbonIntensity,
  co2G,
  co2Parts,
  energyParts,
  energyJ,
  formatCO2,
  formatEnergy,
  formatKWhSci,
  formatNumber,
  TOOLS,
  type ResultsFile,
  type Run,
  type Tool,
} from '../../data';
import { runShortLabel } from '../../lib/algos';

/** v2 : l'interrupteur n'a que deux positions (« Les deux » a disparu, voir #instruments). */
export type ToolChoice = Tool;
export type Unit = 'energy' | 'co2';

export const primaryTool = (t: ToolChoice): Tool => t;
export const toolsFor = (t: ToolChoice): Tool[] => (TOOLS.includes(t) ? [t] : ['codecarbon']);
export const otherTool = (t: Tool): Tool => (t === 'codecarbon' ? 'jouleProfiler' : 'codecarbon');

/** Valeur + unité séparées (« 3,3 » + « mWh ») pour les grands nombres en bout de barre. */
export function valueParts(unit: Unit, v: number, sig = 3): { num: string; unit: string } {
  const p = unit === 'energy' ? energyParts(v, sig) : co2Parts(v, sig);
  return { num: formatNumber(p.value, { sig }), unit: unit === 'energy' ? p.unit : `${p.unit} CO₂e` };
}

/** Valeur affichée d'un run : J (énergie) ou g CO₂e. */
export function valueOf(results: ResultsFile, run: Run, tool: Tool, unit: Unit): number | null {
  return unit === 'energy' ? energyJ(run, tool) : co2G(results, run, tool);
}

/** Conversion J → unité affichée (énergie : identité ; CO₂ : × intensité). */
export function fromJ(results: ResultsFile, run: Run | undefined, joules: number, unit: Unit): number {
  return unit === 'energy' ? joules : (joules / J_PER_KWH) * carbonIntensity(results, run);
}

/** Étendue min–max des 5 répétitions dans l'unité affichée. */
export function rangeOf(results: ResultsFile, run: Run, tool: Tool, unit: Unit): [number, number] | null {
  const m = run.energy[tool];
  if (!m) return null;
  if (unit === 'energy') return [m.totalJ.min, m.totalJ.max];
  if (Number.isFinite(m.co2G?.min) && Number.isFinite(m.co2G?.max) && m.co2G.max > 0) return [m.co2G.min, m.co2G.max];
  return [fromJ(results, run, m.totalJ.min, unit), fromJ(results, run, m.totalJ.max, unit)];
}

export function formatValue(unit: Unit, v: number, sig = 3): string {
  return unit === 'energy' ? formatEnergy(v, sig) : formatCO2(v, sig);
}

/** Précision « source » pour les infobulles : kWh scientifique ou intensité appliquée. */
export function formatExact(unit: Unit, v: number): string {
  return unit === 'energy' ? formatKWhSci(v) : formatCO2(v, 3);
}

export const UNIT_WORD: Record<Unit, string> = { energy: 'Énergie', co2: 'CO₂' };

/** Graduations par décade, dans la base d'affichage (Wh pour l'énergie, g pour le CO₂). */
export function decadeDomain(lo: number, hi: number, unit: Unit): [number, number] {
  const base = unit === 'energy' ? 3600 : 1;
  const a = Math.max(lo, 1e-15) / base;
  const b = Math.max(hi, a * 10) / base;
  return [10 ** Math.floor(Math.log10(a)) * base, 10 ** Math.ceil(Math.log10(b)) * base];
}

export function decadeTicks(domain: [number, number], unit: Unit): number[] {
  const base = unit === 'energy' ? 3600 : 1;
  const out: number[] = [];
  const k0 = Math.round(Math.log10(domain[0] / base));
  const k1 = Math.round(Math.log10(domain[1] / base));
  for (let k = k0; k <= k1; k++) out.push(10 ** k * base);
  return out;
}

export function formatTick(unit: Unit, v: number): string {
  return unit === 'energy' ? formatEnergy(v, 1) : formatCO2(v, 1, '');
}

/** Position log en fraction [0, 1]. */
export function logFrac(v: number, domain: [number, number]): number {
  if (!(v > 0)) return 0;
  const t = (Math.log10(v) - Math.log10(domain[0])) / (Math.log10(domain[1]) - Math.log10(domain[0]));
  return Math.max(0, Math.min(1, t));
}

/** Hachage seedé (jitter stable d'un run à l'autre). */
export function hash01(s: string): number {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return ((h >>> 0) % 10000) / 10000;
}

/** Nombre de tumeurs simulées k : « 1 », « 276 », « 12 400 », « 10⁶ ». */
export function formatK(k: number): string {
  if (!Number.isFinite(k)) return '∞';
  if (k >= 1e5 && Math.abs(Math.log10(k) - Math.round(Math.log10(k))) < 1e-6) return `10${'⁰¹²³⁴⁵⁶⁷⁸⁹'[Math.round(Math.log10(k))]}`;
  return formatNumber(Math.round(k), { sig: k < 1000 ? 3 : 3 });
}

/** Taille d'un élément (ResizeObserver). */
export function useSize<T extends Element>(): [RefObject<T | null>, { width: number; height: number }] {
  const ref = useRef<T>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => {
      const r = e.contentRect;
      setSize((s) => (Math.abs(s.width - r.width) < 0.5 && Math.abs(s.height - r.height) < 0.5 ? s : { width: r.width, height: r.height }));
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  return [ref, size];
}

/** Media query réactive. */
export function useMedia(query: string): boolean {
  const [m, setM] = useState(() => {
    try {
      return window.matchMedia(query).matches;
    } catch {
      return false;
    }
  });
  useEffect(() => {
    let mq: MediaQueryList;
    try {
      mq = window.matchMedia(query);
    } catch {
      return;
    }
    const on = () => setM(mq.matches);
    on();
    mq.addEventListener('change', on);
    return () => mq.removeEventListener('change', on);
  }, [query]);
  return m;
}

/** Libellé court : « DF Naïf », « EF Masse lumpée », « PINN 3×32 · entr. ». */
export function shortLabel(results: ResultsFile, run: Run): string {
  return runShortLabel(results, run).replace(/\bRéseau\s+/i, '');
}
