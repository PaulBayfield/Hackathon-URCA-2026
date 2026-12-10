/**
 * La tumeur en cellules (DESIGN §4.2).
 *
 * <CellCrowd> : foule de cellules à visages en empilement hexagonal (héros,
 * chargement, 404). La couleur et la taille suivent u, les yeux suivent le
 * pointeur, chaque cellule cligne à sa phase, u > 0,55 fronce les sourcils.
 * `sample(x, y)` lit u dans le domaine [0,1]² (y vers le BAS de l'écran) ;
 * `onFrame(dt)` est appelé avant chaque image : faites-y avancer votre solveur.
 *
 *   const sim = useMemo(() => makeMiniSim(64), []);
 *   <CellPatch hero><CellCrowd sample={sim.at} onFrame={(dt) => sim.advance(dt * 0.42)} ariaLabel="…" /></CellPatch>
 *
 * <CellField> : un champ réel size×size dessiné en cellules carrées sur la
 * grille du run (n = 32 espacées avec des yeux, 64 serrées, 128 aplat), bord
 * u = 0,5 à l'encre en marches. `ripple` rejoue l'ondulation depuis le centre.
 *
 *   <CellPatch><CellField data={frame.data} size={65} n={32} ripple={n} ariaLabel="u à t = 4, grille 32" /></CellPatch>
 *
 * <CellPatch> : le cadre (fond --cell-bg, 4 px d'encre). `hero` : rayons
 * irréguliers, ombre 8 px, +1,5°. Sinon r = 28, ombre 6 px.
 */
import { useEffect, useMemo, useRef, type CSSProperties, type ReactNode } from 'react';
import { colU, errorColor, CELL_SICK_STROKE, INK } from '../../lib/heat';
import { fieldSampler } from '../../lib/fkppMini';
import { subscribeTicker } from '../../lib/ticker';
import { useReducedMotionPref } from '../../lib/motionPreference';
import styles from './CellPatch.module.css';

/* ---- Cadre -------------------------------------------------------------- */

export interface CellPatchProps {
  children: ReactNode;
  hero?: boolean;
  /** Rayon (px ou CSS) hors héros. */
  radius?: number | string;
  shadow?: 1 | 2 | 3 | 4;
  tilt?: number;
  className?: string;
  style?: CSSProperties;
}

export function CellPatch({ children, hero = false, radius, shadow, tilt, className, style }: CellPatchProps) {
  return (
    <div
      className={[styles.patch, className].filter(Boolean).join(' ')}
      data-hero={hero || undefined}
      style={{
        ...style,
        ...(radius != null ? { borderRadius: radius } : null),
        ...(shadow ? { boxShadow: `var(--shadow-${shadow})` } : null),
        ...(tilt != null ? { transform: `rotate(${tilt}deg)` } : null),
      }}
    >
      {children}
    </div>
  );
}

/* ---- Boucle commune : rAF partagé, en pause hors écran ------------------ */

function useVisible(ref: React.RefObject<Element | null>) {
  const vis = useRef(true);
  useEffect(() => {
    const el = ref.current;
    if (!el || typeof IntersectionObserver === 'undefined') return;
    const io = new IntersectionObserver(([e]) => (vis.current = e.isIntersecting), { rootMargin: '80px' });
    io.observe(el);
    return () => io.disconnect();
  }, [ref]);
  return vis;
}

/**
 * Surface de dessin : taille CSS mise en cache (ResizeObserver) au lieu d'un
 * getBoundingClientRect par image (lecture de layout forcée, et faussée par
 * les transformations : rotation du héros, transitions de page en scale).
 */
interface Surface {
  ctx: CanvasRenderingContext2D;
  W: number;
  H: number;
  dpr: number;
}

function sizeSurface(canvas: HTMLCanvasElement, W: number, H: number, prev: Surface | null): Surface {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const w = Math.max(1, Math.round(W * dpr));
  const h = Math.max(1, Math.round(H * dpr));
  if (canvas.width !== w || canvas.height !== h) {
    canvas.width = w;
    canvas.height = h;
  }
  return { ctx: prev?.ctx ?? canvas.getContext('2d')!, W, H, dpr };
}

/** Surface à jour ; ne lit le layout que si aucune taille n'est encore connue. */
function getSurface(canvas: HTMLCanvasElement, cur: { current: Surface | null }): Surface {
  let s = cur.current;
  if (!s) s = cur.current = sizeSurface(canvas, canvas.clientWidth, canvas.clientHeight, null);
  else if (s.dpr !== Math.min(2, window.devicePixelRatio || 1)) s = cur.current = sizeSurface(canvas, s.W, s.H, s);
  s.ctx.setTransform(s.dpr, 0, 0, s.dpr, 0, 0);
  return s;
}

/** Observe la taille du canvas ; `onResize` redessine. */
function observeSize(canvas: HTMLCanvasElement, cur: { current: Surface | null }, onResize: () => void): () => void {
  if (typeof ResizeObserver === 'undefined') return () => {};
  const ro = new ResizeObserver(([e]) => {
    const { width, height } = e.contentRect;
    cur.current = sizeSurface(canvas, width, height, cur.current);
    onResize();
  });
  ro.observe(canvas);
  return () => ro.disconnect();
}

/* ---- Foule de cellules -------------------------------------------------- */

interface Cell {
  x: number;
  y: number;
  ph: number;
  r: number;
  blink: number;
  d: number;
}

export interface CellCrowdProps {
  sample: (x: number, y: number) => number;
  onFrame?: (dt: number) => void;
  /** Pas de l'empilement (px). Défaut : 31, ou 24 sous 400 px de large. */
  pitch?: number;
  /** Nombre de cellules par ligne (prioritaire sur `pitch`) : le pas suit la largeur. */
  across?: number;
  /** Bord u = iso tracé à l'encre par-dessus la foule (lissé, marching squares). */
  iso?: number;
  /** Image fixe (sinon : préférence de mouvement). */
  still?: boolean;
  /** Change cette valeur pour faire apparaître la foule en ondulation depuis le centre. */
  ripple?: unknown;
  /** En image fixe : change cette valeur pour redessiner (ex. t − / t +). */
  frameKey?: unknown;
  ariaLabel?: string;
  className?: string;
}

export function CellCrowd({ sample, onFrame, pitch, across, iso, still, ripple, frameKey, ariaLabel, className }: CellCrowdProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reducedPref = useReducedMotionPref();
  const reduced = still ?? reducedPref;
  const visible = useVisible(canvasRef);
  const live = useRef({ sample, onFrame });
  live.current = { sample, onFrame };
  const rippleT0 = useRef<number | null>(null);
  const draw = useRef<(now: number) => void>(() => {});
  const relayout = useRef(true);
  const surface = useRef<Surface | null>(null);

  useEffect(() => {
    if (ripple !== undefined && !reduced) rippleT0.current = performance.now() / 1000;
  }, [ripple]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let cells: Cell[] = [];
    let W = 0;
    let H = 0;
    const pointer = { x: 0.5, y: 0.5 };

    const layout = (w: number, h: number) => {
      W = w;
      H = h;
      const s = across ? W / across : pitch ?? (W > 400 ? 31 : 24);
      const rows = Math.ceil(H / (s * 0.88)) + 1;
      const cols = Math.ceil(W / s) + 1;
      cells = [];
      for (let j = 0; j < rows; j++)
        for (let i = 0; i < cols; i++) {
          const x = i * s + (j % 2 ? s / 2 : 0) + Math.sin(i * 7.1 + j * 3.3) * 2.2;
          const y = j * s * 0.88 + Math.cos(i * 2.7 + j * 5.9) * 2.2;
          cells.push({ x, y, ph: (i * 12.9898 + j * 78.233) % 6.283, r: s * 0.5, blink: (((i * 31 + j * 17) % 97) / 97) * 5, d: Math.hypot(x / W - 0.5, y / H - 0.5) });
        }
    };

    const onMove = (e: PointerEvent) => {
      const r = canvas.getBoundingClientRect();
      pointer.x = (e.clientX - r.left) / r.width;
      pointer.y = (e.clientY - r.top) / r.height;
    };
    canvas.addEventListener('pointermove', onMove);

    draw.current = (t: number) => {
      const { ctx, W: w, H: h, dpr } = getSurface(canvas, surface);
      if (relayout.current || w !== W || h !== H) {
        layout(w, h);
        relayout.current = false;
      }
      ctx.clearRect(0, 0, W, H);
      const s = live.current.sample;
      const t0 = rippleT0.current;
      const el = t0 == null ? Infinity : t - t0;
      // carré du champ centré et « couvrant » : pas d'étirement hors format carré
      const S = Math.max(W, H) || 1;
      for (const c of cells) {
        let k = 1;
        if (el < 3) {
          k = Math.min(1, Math.max(0, (el - c.d * 1.1) / 0.35));
          if (k <= 0) continue;
        }
        const pop = k < 1 ? 1 + Math.sin((1 - k) * 3.2) * (1 - k) * 0.6 : 1;
        const ux = 0.5 + (c.x - W / 2) / S;
        const uy = 0.5 + (c.y - H / 2) / S;
        const u = s(ux, uy);
        const wob = reduced ? 0 : Math.sin(t * (1.6 + u * 2.2) + c.ph);
        const r = c.r * (0.86 + 0.08 * wob + 0.16 * u) * Math.min(1.15, pop) * (k < 1 ? 0.94 + 0.06 * k : 1);
        // translate + rotate en une seule matrice (pas de save/restore par cellule)
        const rot = u > 0.5 ? wob * 0.08 : 0;
        const cos = rot ? Math.cos(rot) * dpr : dpr;
        const sin = rot ? Math.sin(rot) * dpr : 0;
        ctx.setTransform(cos, sin, -sin, cos, c.x * dpr, c.y * dpr);
        ctx.beginPath();
        ctx.ellipse(0, 0, r * (1 + 0.05 * wob), r * (1 - 0.05 * wob), 0, 0, 6.283);
        ctx.fillStyle = colU(u);
        ctx.fill();
        ctx.lineWidth = u > 0.5 ? 2 : 1.4;
        ctx.strokeStyle = u > 0.5 ? CELL_SICK_STROKE : 'rgba(150,90,40,.4)';
        ctx.stroke();
        ctx.beginPath();
        ctx.arc(0, 0, r * 0.68, 3.5, 4.4);
        ctx.strokeStyle = 'rgba(255,255,255,.75)';
        ctx.lineWidth = r * 0.14;
        ctx.lineCap = 'round';
        ctx.stroke();
        let ex = 0;
        let ey = 0;
        if (!reduced) {
          const dx = (pointer.x - ux) * 3;
          const dy = (pointer.y - uy) * 3;
          const m = Math.hypot(dx, dy) || 1;
          ex = (dx / m) * 1.4;
          ey = (dy / m) * 1.4;
        }
        const blinking = !reduced && (t + c.blink) % 5 < 0.14;
        ctx.fillStyle = u > 0.5 ? INK : 'rgba(36,26,51,.75)';
        const er = r * 0.16;
        const off = r * 0.32;
        if (blinking) {
          ctx.fillRect(-off - er, -r * 0.12, er * 2, 1.6);
          ctx.fillRect(off - er, -r * 0.12, er * 2, 1.6);
        } else {
          ctx.beginPath();
          ctx.arc(-off + ex, -r * 0.12 + ey, er, 0, 6.283);
          ctx.arc(off + ex, -r * 0.12 + ey, er, 0, 6.283);
          ctx.fill();
        }
        if (u > 0.55) {
          ctx.strokeStyle = INK;
          ctx.lineWidth = 1.6;
          ctx.beginPath();
          ctx.moveTo(-off - er * 1.6, -r * 0.42);
          ctx.lineTo(-off + er * 1.4, -r * 0.3);
          ctx.moveTo(off + er * 1.6, -r * 0.42);
          ctx.lineTo(off - er * 1.4, -r * 0.3);
          ctx.stroke();
        }
      }
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.lineCap = 'butt';
      if (iso != null) {
        const k = el < 3 ? Math.min(1, Math.max(0, (el - 0.9) / 0.5)) : 1;
        if (k > 0) drawIso(ctx, s, W, H, iso, k);
      }
    };

    const unobserve = observeSize(canvas, surface, () => {
      relayout.current = true;
      draw.current(performance.now() / 1000);
    });

    let unsub: (() => void) | null = null;
    if (!reduced) {
      unsub = subscribeTicker((dt, now) => {
        if (!visible.current) return;
        live.current.onFrame?.(dt);
        draw.current(now);
      });
    } else {
      draw.current(performance.now() / 1000);
    }
    return () => {
      unsub?.();
      unobserve();
      canvas.removeEventListener('pointermove', onMove);
    };
  }, [reduced, pitch, across, iso, visible]);

  useEffect(() => {
    if (reduced) draw.current(performance.now() / 1000);
  }, [reduced, frameKey, sample]);

  return <canvas ref={canvasRef} className={[styles.canvas, className].filter(Boolean).join(' ')} role={ariaLabel ? 'img' : undefined} aria-label={ariaLabel} aria-hidden={ariaLabel ? undefined : true} />;
}

/** Bord u = iso en marching squares sur une grille 48 × 48, même cadrage « couvrant » que la foule. */
function drawIso(ctx: CanvasRenderingContext2D, at: (x: number, y: number) => number, W: number, H: number, iso: number, alpha: number) {
  const G = 48;
  const S = Math.max(W, H) || 1;
  const px = (u: number) => W / 2 + (u - 0.5) * S;
  const py = (v: number) => H / 2 + (v - 0.5) * S;
  const v = new Float32Array((G + 1) * (G + 1));
  for (let j = 0; j <= G; j++) for (let i = 0; i <= G; i++) v[j * (G + 1) + i] = at(i / G, j / G) - iso;
  const lerp = (a: number, b: number) => (a === b ? 0.5 : a / (a - b));
  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.lineCap = 'round';
  ctx.lineJoin = 'round';
  ctx.beginPath();
  for (let j = 0; j < G; j++)
    for (let i = 0; i < G; i++) {
      const a = v[j * (G + 1) + i];
      const b = v[j * (G + 1) + i + 1];
      const c = v[(j + 1) * (G + 1) + i + 1];
      const d = v[(j + 1) * (G + 1) + i];
      const pts: [number, number][] = [];
      if (a > 0 !== b > 0) pts.push([(i + lerp(a, b)) / G, j / G]);
      if (b > 0 !== c > 0) pts.push([(i + 1) / G, (j + lerp(b, c)) / G]);
      if (d > 0 !== c > 0) pts.push([(i + lerp(d, c)) / G, (j + 1) / G]);
      if (a > 0 !== d > 0) pts.push([i / G, (j + lerp(a, d)) / G]);
      for (let k = 0; k + 1 < pts.length; k += 2) {
        ctx.moveTo(px(pts[k][0]), py(pts[k][1]));
        ctx.lineTo(px(pts[k + 1][0]), py(pts[k + 1][1]));
      }
    }
  ctx.strokeStyle = '#FFF9F2';
  ctx.lineWidth = 7;
  ctx.stroke();
  ctx.strokeStyle = INK;
  ctx.lineWidth = 3.5;
  ctx.stroke();
  ctx.restore();
}

/* ---- Champ en cellules carrées ----------------------------------------- */

export interface CellFieldProps {
  data: ArrayLike<number> | null | undefined;
  /** Points par côté de `data` (data.length = size²). */
  size: number;
  /** Résolution affichée (cellules par côté). Défaut : size − 1, plafonné à 128. */
  n?: number;
  vmax?: number;
  /** 'u' (cellules) ou 'error' (rampe froide de la carte d'erreur). */
  colormap?: 'u' | 'error';
  /** Bord à tracer (défaut 0,5 en 'u', aucun en 'error'). `null` : pas de bord. */
  iso?: number | null;
  /** Rejoue l'ondulation (cellules depuis le centre, puis tracé du bord). */
  ripple?: unknown;
  /** Respiration douce des cellules (0,95 + 0,05·sin). Défaut : oui si n ≤ 64. */
  breathe?: boolean;
  /** Yeux sur les cellules u > 0,5 (défaut : n ≤ 32). */
  eyes?: boolean;
  ariaLabel: string;
  className?: string;
  /** Superpositions libres (volet A|B, couche de discrétisation…). */
  children?: ReactNode;
}

interface FieldGrid {
  N: number;
  /** u / vmax échantillonné au centre de chaque case. */
  vals: Float32Array;
  /** Couleur CSS de chaque case (précalculée). */
  cols: string[];
  /** Distance au centre (ondulation). */
  dist: Float32Array;
}

/** Échantillonnage + couleurs, une fois par champ (et non à chaque image). */
function sampleGrid(data: ArrayLike<number>, size: number, N: number, vmax: number, colormap: 'u' | 'error'): FieldGrid {
  const at = fieldSampler(data, size);
  const col = colormap === 'u' ? colU : errorColor;
  const vals = new Float32Array(N * N);
  const dist = new Float32Array(N * N);
  const cols = new Array<string>(N * N);
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const x = (i + 0.5) / N;
      const y = (j + 0.5) / N;
      const u = at(x, y) / (vmax || 1);
      const k = j * N + i;
      vals[k] = u;
      dist[k] = Math.hypot(x - 0.5, y - 0.5);
      cols[k] = col(Math.max(0, Math.min(1, u)));
    }
  return { N, vals, cols, dist };
}

/** Bord u = iso en marches (segments de cases), mis en cache par champ et par taille. */
function isoPath(g: FieldGrid, isoV: number, cs: number): Path2D {
  const { N, vals } = g;
  const p = new Path2D();
  for (let j = 0; j < N; j++)
    for (let i = 0; i < N; i++) {
      const a = vals[j * N + i] > isoV;
      if (i < N - 1 && a !== vals[j * N + i + 1] > isoV) {
        p.moveTo((i + 1) * cs, j * cs);
        p.lineTo((i + 1) * cs, (j + 1) * cs);
      }
      if (j < N - 1 && a !== vals[(j + 1) * N + i] > isoV) {
        p.moveTo(i * cs, (j + 1) * cs);
        p.lineTo((i + 1) * cs, (j + 1) * cs);
      }
    }
  return p;
}

export function CellField({ data, size, n, vmax = 1, colormap = 'u', iso, ripple, breathe, eyes, ariaLabel, className, children }: CellFieldProps) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const reduced = useReducedMotionPref();
  const visible = useVisible(canvasRef);
  const N = Math.max(2, Math.min(128, n ?? size - 1));
  const isoV = iso === undefined ? (colormap === 'u' ? 0.5 : null) : iso;
  const doBreathe = !reduced && (breathe ?? N <= 64);
  const withEyes = eyes ?? N <= 32;
  const t0 = useRef<number>(-10);
  const draw = useRef<(now: number) => void>(() => {});
  const surface = useRef<Surface | null>(null);
  const grid = useMemo(
    () => (data && data.length >= size * size ? sampleGrid(data, size, N, vmax, colormap) : null),
    [data, size, N, vmax, colormap],
  );
  const isoCache = useRef<{ grid: FieldGrid; iso: number; cs: number; path: Path2D } | null>(null);

  useEffect(() => {
    t0.current = reduced || ripple === undefined ? -10 : performance.now() / 1000;
  }, [ripple, reduced]);

  draw.current = (now: number) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const { ctx, W: S } = getSurface(canvas, surface);
    ctx.clearRect(0, 0, S, S);
    if (!grid) return;
    const { vals, cols, dist } = grid;
    const cs = S / N;
    const el = now - t0.current;
    const pad = N > 64 ? 0 : N > 32 ? 0.07 : 0.1;
    const settled = el >= 0.35 + Math.SQRT1_2 * 1.1; // toutes les cases ont fini d'onduler
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const q = j * N + i;
        const u = vals[q];
        const k = settled ? 1 : Math.min(1, Math.max(0, (el - dist[q] * 1.1) / 0.35));
        if (k <= 0) continue;
        const e = 1 + Math.sin((1 - k) * 3.2) * (1 - k) * 0.6;
        const br = doBreathe ? 0.95 + 0.05 * Math.sin(now * 2 + i + j) : 1;
        const sz = cs * (1 - pad * 2) * Math.min(1.15, e) * br;
        const cx = i * cs + cs / 2;
        const cy = j * cs + cs / 2;
        ctx.fillStyle = cols[q];
        if (N > 64) ctx.fillRect(cx - sz / 2, cy - sz / 2, sz + 0.6, sz + 0.6);
        else {
          ctx.beginPath();
          ctx.roundRect(cx - sz / 2, cy - sz / 2, sz, sz, sz * 0.32);
          ctx.fill();
        }
        if (withEyes && k >= 1 && u > 0.5) {
          // chaque cellule cligne à son rythme (phase pseudo-aléatoire par case)
          const ph = (Math.sin(i * 12.9898 + j * 78.233) * 43758.5453) % 1;
          const cyc = (now * 0.23 + Math.abs(ph)) % 1;
          const look = reduced ? 0 : Math.sin(now * 0.8 + i * 0.4) * cs * 0.035;
          if (!reduced && cyc < 0.035) {
            ctx.strokeStyle = INK;
            ctx.lineWidth = Math.max(1, cs * 0.06);
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(cx - cs * 0.22, cy - cs * 0.05);
            ctx.lineTo(cx - cs * 0.08, cy - cs * 0.05);
            ctx.moveTo(cx + cs * 0.08, cy - cs * 0.05);
            ctx.lineTo(cx + cs * 0.22, cy - cs * 0.05);
            ctx.stroke();
          } else {
            ctx.fillStyle = INK;
            ctx.beginPath();
            ctx.arc(cx - cs * 0.15 + look, cy - cs * 0.05, cs * 0.07, 0, 6.283);
            ctx.arc(cx + cs * 0.15 + look, cy - cs * 0.05, cs * 0.07, 0, 6.283);
            ctx.fill();
          }
        }
      }
    if (isoV != null) {
      const done = Math.min(1, Math.max(0, (el - 0.55) / 0.4));
      if (done > 0) {
        let c = isoCache.current;
        if (!c || c.grid !== grid || c.iso !== isoV || c.cs !== cs) c = isoCache.current = { grid, iso: isoV, cs, path: isoPath(grid, isoV, cs) };
        ctx.strokeStyle = INK;
        ctx.lineWidth = 3;
        ctx.lineCap = 'round';
        ctx.globalAlpha = done;
        ctx.stroke(c.path);
        ctx.globalAlpha = 1;
      }
    }
  };

  // Redessin quand le champ ou le rendu change (la boucle, elle, reste abonnée).
  useEffect(() => {
    draw.current(performance.now() / 1000);
  }, [grid, N, isoV, doBreathe, withEyes, reduced, ripple]);

  useEffect(() => {
    const canvas = canvasRef.current;
    const unobserve = canvas ? observeSize(canvas, surface, () => draw.current(performance.now() / 1000)) : () => {};
    if (reduced) return unobserve;
    const unsub = subscribeTicker(() => {
      if (!visible.current) return;
      const t = performance.now() / 1000;
      if (doBreathe || t - t0.current < 2.2) draw.current(t);
    });
    return () => {
      unsub();
      unobserve();
    };
  }, [doBreathe, reduced, visible]);

  return (
    <div className={[styles.field, className].filter(Boolean).join(' ')}>
      <canvas ref={canvasRef} className={styles.canvas} role="img" aria-label={ariaLabel} />
      {children}
    </div>
  );
}
