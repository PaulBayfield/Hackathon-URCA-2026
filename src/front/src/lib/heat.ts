/**
 * Rampes de couleur v2 (DESIGN §3.2, §4.2, §4.3), mêmes valeurs que tokens.css.
 *  - U      : densité tumorale u, cellule saine → bord → tumeur (`colU`).
 *  - ERROR  : carte d'erreur |u − u_ref| (rampe froide papier → ciel → encre douce).
 *  - machine: chaleur h ∈ [0,1] du personnage-machine (`machineColor`).
 * Ce sont les SEULES rampes autorisées. L'énergie n'a pas de rampe : orange plat.
 */
export const INK = '#241A33';
export const INK_SOFT = '#4A3F5C';
export const PAPER = '#FFF9F2';

/** u = 0 → 0,5 → 1 */
export const U_STOPS = ['#FFE7A0', '#FF9C5B', '#F03E4C'] as const;
export const CELL_BG = '#FFF1D6';
export const TUMOUR_DEEP = '#B81D3A';
/** Contour des cellules malades (canvas) */
export const CELL_SICK_STROKE = '#9E1B33';
/** Carte d'erreur : papier → ciel → encre douce */
export const ERROR_STOPS = ['#FFF9F2', '#BFE2FF', '#4A3F5C'] as const;
/** Machine : ciel profond → menthe profonde → soleil → orange chaud, cassures à 0,4 et 0,68 */
export const MACHINE_STOPS = ['#7CC2FF', '#8FE3BF', '#FFD23F', '#FF6B3D'] as const;
/** Énergie : orange réservé à l'énergie */
export const ENERGY = { heat: '#FF7A1A', soft: '#FFC089', hot: '#FF6B3D', sun: '#FFD23F' } as const;

/**
 * @deprecated v1 (7 crans, encore indexé par les pages non migrées). Index 6 =
 * encre (isoligne). Utiliser U_STOPS / colU / INK.
 */
export const HEAT_STOPS: readonly string[] = ['#FFF1D6', '#FFE7A0', '#FFC089', '#FF9C5B', '#FF7A1A', '#F03E4C', '#241A33'];
/** @deprecated v1 — alias de ERROR_STOPS. */
export const COLD_STOPS = ERROR_STOPS;

export type ColormapName = 'u' | 'error' | /** @deprecated = 'u' */ 'heat' | /** @deprecated = 'error' */ 'cold';

const hexCache = new Map<string, [number, number, number]>();
const hexRgb = (h: string): [number, number, number] => {
  let c = hexCache.get(h);
  if (!c) {
    c = [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
    hexCache.set(h, c);
  }
  return c;
};
const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
const clamp01 = (t: number) => (t < 0 ? 0 : t > 1 ? 1 : t);

/** Mélange linéaire de deux hex → [r, g, b]. */
export function mixRgb(a: string, b: string, t: number): [number, number, number] {
  const A = hexRgb(a);
  const B = hexRgb(b);
  const k = clamp01(t);
  return [Math.round(lerp(A[0], B[0], k)), Math.round(lerp(A[1], B[1], k)), Math.round(lerp(A[2], B[2], k))];
}
const css = ([r, g, b]: [number, number, number]) => `rgb(${r} ${g} ${b})`;

/*
 * Les canvas appellent colU / errorColor des milliers de fois par image : on
 * précalcule les chaînes CSS sur 1024 crans (écart < 0,1 niveau par canal,
 * invisible) au lieu de reparser les hex et reconstruire la chaîne à chaque appel.
 */
const STEPS = 1023;
function cssTable(f: (t: number) => [number, number, number]): string[] {
  const out = new Array<string>(STEPS + 1);
  for (let i = 0; i <= STEPS; i++) out[i] = css(f(i / STEPS));
  return out;
}
const idx = (t: number) => (t > 0 ? (t < 1 ? Math.round(t * STEPS) : STEPS) : 0); // NaN → 0
let uTable: string[] | null = null;
let errTable: string[] | null = null;
let machineTable: string[] | null = null;

/** Couleur d'une cellule pour u ∈ [0,1]. */
export function colU(u: number): string {
  uTable ??= cssTable((t) => (t < 0.5 ? mixRgb(U_STOPS[0], U_STOPS[1], t * 2) : mixRgb(U_STOPS[1], U_STOPS[2], (t - 0.5) * 2)));
  return uTable[idx(u)];
}

/** Couleur de la carte d'erreur pour t ∈ [0,1]. */
export function errorColor(t: number): string {
  errTable ??= cssTable((x) => (x < 0.5 ? mixRgb(ERROR_STOPS[0], ERROR_STOPS[1], x * 2) : mixRgb(ERROR_STOPS[1], ERROR_STOPS[2], (x - 0.5) * 2)));
  return errTable[idx(t)];
}

/** Couleur du corps de la machine pour la chaleur h ∈ [0,1] (§4.3). */
export function machineColor(h: number): string {
  machineTable ??= cssTable((k) => {
    if (k < 0.4) return mixRgb(MACHINE_STOPS[0], MACHINE_STOPS[1], k / 0.4);
    if (k < 0.68) return mixRgb(MACHINE_STOPS[1], MACHINE_STOPS[2], (k - 0.4) / 0.28);
    return mixRgb(MACHINE_STOPS[2], MACHINE_STOPS[3], (k - 0.68) / 0.32);
  });
  return machineTable[idx(h)];
}

/**
 * Chaleur de la machine depuis une énergie (§4.3) :
 * h = clamp((log10(E_mWh) + 0,3) / 3,5). Monotone et logarithmique.
 */
export function heatFromJoules(joules: number): number {
  if (!(joules > 0)) return 0;
  const mWh = joules / 3.6;
  return clamp01((Math.log10(mWh) + 0.3) / 3.5);
}
/** Même mapping, énergie déjà en mWh. */
export function heatFromMWh(mWh: number): number {
  return mWh > 0 ? clamp01((Math.log10(mWh) + 0.3) / 3.5) : 0;
}

/* ---- LUT 256 (rendu de champ rapide) ------------------------------------ */

export interface Lut {
  /** 256 × 4 octets RGBA */
  rgba: Uint8ClampedArray;
  name: 'u' | 'error';
}

const cache = new Map<'u' | 'error', Lut>();
const canon = (n: ColormapName): 'u' | 'error' => (n === 'error' || n === 'cold' ? 'error' : 'u');

export function getLut(name: ColormapName): Lut {
  const key = canon(name);
  let lut = cache.get(key);
  if (!lut) {
    const rgba = new Uint8ClampedArray(256 * 4);
    const stops = key === 'u' ? U_STOPS : ERROR_STOPS;
    for (let i = 0; i < 256; i++) {
      const t = i / 255;
      const c = t < 0.5 ? mixRgb(stops[0], stops[1], t * 2) : mixRgb(stops[1], stops[2], (t - 0.5) * 2);
      rgba.set([c[0], c[1], c[2], 255], i * 4);
    }
    lut = { name: key, rgba };
    cache.set(key, lut);
  }
  return lut;
}

/** Couleur CSS pour t ∈ [0, 1] sur une rampe (légendes, SVG). */
export function colorAt(name: ColormapName, t: number): string {
  return canon(name) === 'u' ? colU(clamp01(t)) : errorColor(clamp01(t));
}

/** linear-gradient CSS d'une rampe (légende seulement : seule rampe autorisée). */
export function cssGradient(name: ColormapName, direction = 'to right', _steps?: number): string {
  const stops = canon(name) === 'u' ? U_STOPS : ERROR_STOPS;
  return `linear-gradient(${direction}, ${stops[0]} 0%, ${stops[1]} 50%, ${stops[2]} 100%)`;
}

/**
 * Position log d'une énergie entre minJ et maxJ → t ∈ [0,1]
 * (taille de flamme, longueur de barre log).
 */
export function energyHeat(joules: number, minJ: number, maxJ: number): number {
  if (!(joules > 0) || !(minJ > 0) || !(maxJ > minJ)) return 0;
  return clamp01((Math.log10(joules) - Math.log10(minJ)) / (Math.log10(maxJ) - Math.log10(minJ)));
}
