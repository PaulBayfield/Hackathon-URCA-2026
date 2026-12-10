/**
 * Rendu impératif d'un champ scalaire (grille size×size, data[j*size+i],
 * j = 0 en bas) sur un canvas 2D, avec la rampe thermique. Utilisable hors
 * React (TumourCanvas du Récit, vignettes, workers OffscreenCanvas).
 * v2 : rampe u des cellules (lib/heat), isoligne u = 0,5 à l'encre, 3 px.
 */
import { contours } from 'd3-contour';
import { getLut, type ColormapName } from '../../lib/heat';

export interface FieldRenderOptions {
  vmin?: number;
  vmax?: number;
  colormap?: ColormapName;
  /** Lissage bilinéaire de l'upscale (false = pixels nets, montre la grille). */
  smooth?: boolean;
  /** Isolignes (ex. 0.5 = front de la tumeur). */
  iso?: number | number[];
  isoColor?: string;
  isoWidth?: number;
}

/** Remplit un ImageData size×size (y retourné : j = 0 en bas). */
export function fieldToImageData(
  data: ArrayLike<number>,
  size: number,
  { vmin = 0, vmax = 1, colormap = 'u' }: Pick<FieldRenderOptions, 'vmin' | 'vmax' | 'colormap'> = {},
  target?: ImageData,
): ImageData {
  const img = target ?? new ImageData(size, size);
  const px = img.data;
  const lut = getLut(colormap).rgba;
  const span = vmax - vmin || 1;
  for (let j = 0; j < size; j++) {
    const row = (size - 1 - j) * size;
    for (let i = 0; i < size; i++) {
      let t = (data[j * size + i] - vmin) / span;
      t = t < 0 ? 0 : t > 1 ? 1 : t;
      const l = ((t * 255) | 0) * 4;
      const o = (row + i) * 4;
      px[o] = lut[l];
      px[o + 1] = lut[l + 1];
      px[o + 2] = lut[l + 2];
      px[o + 3] = 255;
    }
  }
  return img;
}

let scratch: { canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D; size: number } | null = null;
function scratchFor(size: number) {
  if (!scratch || scratch.size !== size) {
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = size;
    const ctx = canvas.getContext('2d')!;
    scratch = { canvas, ctx, size };
  }
  return scratch;
}

/** Dessine le champ sur tout le canvas cible (dimensions en pixels du canvas). */
export function drawField(
  ctx: CanvasRenderingContext2D,
  data: ArrayLike<number>,
  size: number,
  opts: FieldRenderOptions = {},
): void {
  const { width: W, height: H } = ctx.canvas;
  const s = scratchFor(size);
  s.ctx.putImageData(fieldToImageData(data, size, opts), 0, 0);
  ctx.save();
  ctx.imageSmoothingEnabled = opts.smooth !== false;
  ctx.imageSmoothingQuality = 'high';
  ctx.clearRect(0, 0, W, H);
  ctx.drawImage(s.canvas, 0, 0, W, H);
  ctx.restore();
  if (opts.iso != null) drawIsolines(ctx, data, size, opts);
}

/** Isolignes par marching squares (d3-contour), coordonnées retournées (y vers le haut). */
export function drawIsolines(
  ctx: CanvasRenderingContext2D,
  data: ArrayLike<number>,
  size: number,
  { iso = 0.5, isoColor = '#241A33', isoWidth = 3 }: FieldRenderOptions = {},
): void {
  const levels = Array.isArray(iso) ? iso : [iso];
  const { width: W, height: H } = ctx.canvas;
  const values = Array.from(data as ArrayLike<number>);
  const polys = contours().size([size, size]).thresholds(levels)(values);
  // Même géométrie que l'image : la valeur (i, j) occupe le pixel [i, i+1] × [j, j+1].
  const sx = W / size;
  const sy = H / size;
  ctx.save();
  ctx.strokeStyle = isoColor;
  ctx.lineWidth = isoWidth * Math.min(window.devicePixelRatio || 1, 2);
  ctx.lineJoin = 'round';
  ctx.lineCap = 'round';
  ctx.beginPath();
  for (const mp of polys)
    for (const poly of mp.coordinates)
      for (const ring of poly) {
        ring.forEach(([x, y], k) => {
          const X = x * sx;
          const Y = H - y * sy;
          if (k) ctx.lineTo(X, Y);
          else ctx.moveTo(X, Y);
        });
      }
  ctx.stroke();
  ctx.restore();
}

/** max d'un champ (pour vmax « auto »). */
export function fieldMax(data: ArrayLike<number>): number {
  let m = -Infinity;
  for (let k = 0; k < data.length; k++) if (data[k] > m) m = data[k];
  return m;
}

/** |a − b| point à point (carte d'erreur, grilles de même taille). */
export function absDiff(a: ArrayLike<number>, b: ArrayLike<number>): Float32Array {
  const out = new Float32Array(Math.min(a.length, b.length));
  for (let k = 0; k < out.length; k++) out[k] = Math.abs(a[k] - b[k]);
  return out;
}

/**
 * Rééchantillonne bilinéairement une grille `from`×`from` vers `to`×`to`
 * (comparer des séries de tailles différentes, ex. 33 → 65).
 */
export function resampleGrid(data: ArrayLike<number>, from: number, to: number): Float32Array {
  const out = new Float32Array(to * to);
  const r = (from - 1) / (to - 1);
  for (let j = 0; j < to; j++)
    for (let i = 0; i < to; i++) {
      const x = i * r;
      const y = j * r;
      const i0 = Math.min(Math.floor(x), from - 2);
      const j0 = Math.min(Math.floor(y), from - 2);
      const fx = x - i0;
      const fy = y - j0;
      const a = data[j0 * from + i0];
      const b = data[j0 * from + i0 + 1];
      const c = data[(j0 + 1) * from + i0];
      const d = data[(j0 + 1) * from + i0 + 1];
      out[j * to + i] = (a * (1 - fx) + b * fx) * (1 - fy) + (c * (1 - fx) + d * fx) * fy;
    }
  return out;
}
