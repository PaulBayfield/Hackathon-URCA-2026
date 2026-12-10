/**
 * Couleurs des tokens pour les canvas du Récit : lues dans tokens.css à
 * l'exécution (aucune couleur en dur dans la page).
 */
const cache = new Map<string, string>();

export function cssVar(name: string): string {
  const hit = cache.get(name);
  if (hit) return hit;
  let v = '';
  try {
    v = getComputedStyle(document.documentElement).getPropertyValue(name).trim();
  } catch {
    /* rendu hors DOM */
  }
  if (v) cache.set(name, v);
  return v || '#000';
}

/** '#rrggbb' -> [r, g, b] */
export function hexRgb(hex: string): [number, number, number] {
  const m = /^#?([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})/i.exec(hex.trim());
  return m ? [parseInt(m[1], 16), parseInt(m[2], 16), parseInt(m[3], 16)] : [0, 0, 0];
}

export function rgba(hex: string, a: number): string {
  const [r, g, b] = hexRgb(hex);
  return `rgba(${r},${g},${b},${a})`;
}

/** Interpolation linéaire entre deux couleurs hex. */
export function mixRgb(a: string, b: string, t: number): [number, number, number] {
  const A = hexRgb(a);
  const B = hexRgb(b);
  return [A[0] + (B[0] - A[0]) * t, A[1] + (B[1] - A[1]) * t, A[2] + (B[2] - A[2]) * t];
}

/** Générateur pseudo-aléatoire seedé (mulberry32). */
export function rng(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
