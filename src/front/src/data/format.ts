/**
 * Formatage fr-FR (virgule décimale, espace fine insécable U+202F en
 * séparateur de milliers, espace insécable U+00A0 avant l'unité).
 * Tout nombre affiché passe par ici.
 *
 * Énergie : stockée en J, affichée en Wh avec préfixe SI auto (µWh, mWh, Wh, kWh),
 * la valeur exacte en kWh scientifique va dans les tooltips (formatKWhSci).
 */
import { J_PER_KWH } from './types';

export const NBSP = ' ';
export const NNBSP = ' ';
const LOCALE = 'fr-FR';

const nfCache = new Map<string, Intl.NumberFormat>();
function nf(opts: Intl.NumberFormatOptions): Intl.NumberFormat {
  const key = JSON.stringify(opts);
  let f = nfCache.get(key);
  if (!f) {
    f = new Intl.NumberFormat(LOCALE, opts);
    nfCache.set(key, f);
  }
  return f;
}

/** Nombre avec `digits` chiffres significatifs (défaut 3) ou décimales fixes. */
export function formatNumber(x: number, opts: { sig?: number; decimals?: number } = {}): string {
  if (!Number.isFinite(x)) return x === Infinity ? '∞' : '—';
  if (opts.decimals != null) {
    return nf({ minimumFractionDigits: opts.decimals, maximumFractionDigits: opts.decimals }).format(x);
  }
  return nf({ maximumSignificantDigits: opts.sig ?? 3 }).format(x);
}

/** Entier groupé : 16 641 → « 16 641 ». */
export function formatInt(x: number): string {
  return Number.isFinite(x) ? nf({ maximumFractionDigits: 0 }).format(x) : '—';
}

const SUP: Record<string, string> = {
  '-': '⁻', '0': '⁰', '1': '¹', '2': '²', '3': '³', '4': '⁴', '5': '⁵', '6': '⁶', '7': '⁷', '8': '⁸', '9': '⁹',
};
export const superscript = (s: string | number) => String(s).replace(/[-0-9]/g, (c) => SUP[c] ?? c);

/** Notation scientifique fr : 3,3 × 10⁻⁶. */
export function formatSci(x: number, sig = 2): string {
  if (!Number.isFinite(x)) return '—';
  if (x === 0) return '0';
  const e = Math.floor(Math.log10(Math.abs(x)));
  const m = x / 10 ** e;
  const ms = formatNumber(m, { sig });
  if (ms === '10') return `1${NBSP}×${NBSP}10${superscript(e + 1)}`;
  return e === 0 ? ms : `${ms}${NBSP}×${NBSP}10${superscript(e)}`;
}

export interface Parts {
  value: number;
  unit: string;
  /** Texte complet « 3,3 mWh ». */
  text: string;
}

interface Prefix {
  f: number;
  p: string;
}
const SI: Prefix[] = [
  { f: 1e-9, p: 'n' },
  { f: 1e-6, p: 'µ' },
  { f: 1e-3, p: 'm' },
  { f: 1, p: '' },
  { f: 1e3, p: 'k' },
  { f: 1e6, p: 'M' },
  { f: 1e9, p: 'G' },
];

/** Choisit le préfixe SI tel que 1 ≤ |valeur| < 1000. */
export function siParts(x: number, baseUnit: string, sig = 3): Parts {
  if (!Number.isFinite(x)) return { value: x, unit: baseUnit, text: '—' };
  if (x === 0) return { value: 0, unit: baseUnit, text: `0${NBSP}${baseUnit}` };
  const a = Math.abs(x);
  let pick = SI[0];
  for (const pr of SI) if (a >= pr.f * 0.9995) pick = pr;
  const value = x / pick.f;
  const unit = pick.p + baseUnit;
  return { value, unit, text: `${formatNumber(value, { sig })}${NBSP}${unit}` };
}

/** Énergie (J) → « 3,3 mWh » (préfixe auto en Wh). */
export function energyParts(joules: number, sig = 3): Parts {
  return siParts(joules / 3600, 'Wh', sig);
}
export const formatEnergy = (joules: number, sig = 3) => energyParts(joules, sig).text;

/** Énergie (J) en joules avec préfixe : « 11,2 J », « 3,1 kJ ». */
export const formatJoules = (joules: number, sig = 3) => siParts(joules, 'J', sig).text;

/** Énergie (J) → « 3,3 × 10⁻⁶ kWh » (unité de comparaison du README). */
export function formatKWhSci(joules: number, sig = 2): string {
  return `${formatSci(joules / J_PER_KWH, sig)}${NBSP}kWh`;
}

/** CO₂ (g) → « 0,19 mg CO₂e » ; µg / mg / g / kg / t. */
export function co2Parts(grams: number, sig = 3): Parts {
  if (Math.abs(grams) >= 1e6) {
    const v = grams / 1e6;
    return { value: v, unit: 't', text: `${formatNumber(v, { sig })}${NBSP}t` };
  }
  return siParts(grams, 'g', sig);
}
export const formatCO2 = (grams: number, sig = 3, suffix = ' CO₂e') => `${co2Parts(grams, sig).text}${suffix.replace(' ', NBSP)}`;

/** Durée (s) → « 11 ms », « 0,95 s », « 2 min 49 s », « 1 h 02 ». */
export function formatDuration(s: number, sig = 3): string {
  if (!Number.isFinite(s)) return '—';
  if (s < 1) return siParts(s, 's', sig).text;
  if (s < 60) return `${formatNumber(s, { sig })}${NBSP}s`;
  if (s < 3600) {
    const m = Math.floor(s / 60);
    const r = Math.round(s - m * 60);
    return `${m}${NBSP}min${r ? ` ${r}${NBSP}s` : ''}`;
  }
  const h = Math.floor(s / 3600);
  const m = Math.round((s - h * 3600) / 60);
  return `${h}${NBSP}h${NBSP}${String(m).padStart(2, '0')}`;
}

/** Puissance (W) → « 18,6 W ». */
export const formatPower = (w: number, sig = 3) => siParts(w, 'W', sig).text;

/** Ratio d'erreur 0.0166 → « 1,7 % » (2 chiffres significatifs, min 0,01 %). */
export function formatPercent(ratio: number, sig = 2): string {
  if (!Number.isFinite(ratio)) return '—';
  const pct = ratio * 100;
  if (pct !== 0 && Math.abs(pct) < 0.01) return `<${NBSP}0,01${NBSP}%`;
  return `${formatNumber(pct, { sig })}${NBSP}%`;
}

/** Facteur multiplicatif → « ×25,3 ». */
export function formatRatio(x: number, decimals = 1): string {
  if (!Number.isFinite(x)) return '—';
  const d = x >= 100 ? 0 : decimals;
  return `×${formatNumber(x, { decimals: d })}`;
}

/** Compte d'équivalent : « 0,9 », « 1/4 000 », « 1 600 ». */
export function formatCount(x: number): string {
  if (!Number.isFinite(x) || x <= 0) return '—';
  if (x >= 1) return x >= 100 ? formatInt(x) : formatNumber(x, { sig: 2 });
  if (x >= 0.01) return formatNumber(x, { sig: 2 });
  return `1/${formatInt(Math.round(1 / x))}`;
}

/** Intensité carbone : « 41,4 g/kWh ». */
export const formatIntensity = (g: number) => `${formatNumber(g, { sig: 3 })}${NBSP}g/kWh`;

/** Date ISO → « 10 déc. 2026, 11:41 ». */
export function formatDate(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(+d)) return iso;
  return new Intl.DateTimeFormat(LOCALE, { dateStyle: 'medium', timeStyle: 'short' }).format(d);
}

/** Paramètre de grille « n 128 · nt 400 ». */
export function formatConfig(n: number | null, nt: number | null): string {
  return n == null || nt == null ? 'indépendant de la grille' : `grille${NBSP}${n}, ${nt}${NBSP}pas de temps`;
}
