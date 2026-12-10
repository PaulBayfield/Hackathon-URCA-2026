/**
 * Couche de discrétisation dessinée au-dessus du champ (DESIGN §5.2) :
 *  - DF : grille n×n qui se trace puis se raffine (n = grilles du protocole) ;
 *  - EF : la grille se coupe en triangles, sommets légèrement déplacés ;
 *  - PINN : le maillage se dissout en points de collocation qui dérivent.
 * État animé par `tick(dt)` ; tout le dessin passe par `draw(ctx, rect)`.
 */
import { ALGO_META } from '../../../lib/algos';
import { INK, PAPER } from '../../../lib/heat';
import { rgba, rng } from '../lib/colors';

export interface Rect {
  x: number;
  y: number;
  w: number;
  h: number;
}

export type Disc = 'none' | 'fd' | 'fem' | 'pinn';

const RATE = 1 / 0.9; // tracé en 900 ms
const FADE = 1 / 0.48;
const N_POINTS = 300;

const approach = (v: number, target: number, step: number) =>
  v < target ? Math.min(target, v + step) : Math.max(target, v - step);
const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2);

export class DiscLayer {
  mode: Disc = 'none';
  /** Index du niveau de grille DF actif. */
  level = 0;
  private grids: number[];
  private gp: number[];
  private aFd = 0;
  private aFem = 0;
  private aPinn = 0;
  private qDiag = 0;
  private qJit = 0;
  private wPinn = 0;
  private clock = 0;
  private femN: number;
  private jitter: Float32Array;
  private pts: Array<{ x: number; y: number; vx: number; vy: number; ph: number; per: number }>;

  constructor(grids: number[]) {
    this.grids = grids.length ? grids : [32, 64, 128];
    this.gp = this.grids.map(() => 0);
    // Maillage illustratif (lisible) : les vrais runs sont bien plus fins.
    this.femN = 8;
    const r = rng(11);
    const n = this.femN;
    this.jitter = new Float32Array((n + 1) * (n + 1) * 2);
    for (let k = 0; k < this.jitter.length; k++) this.jitter[k] = (r() - 0.5) * 0.55;
    this.pts = Array.from({ length: N_POINTS }, () => {
      const vi = Math.floor(r() * (n + 1));
      const vj = Math.floor(r() * (n + 1));
      return { x: r(), y: r(), vx: vi / n, vy: vj / n, ph: r() * Math.PI * 2, per: 3 + r() * 4 };
    });
  }

  get active(): boolean {
    return this.aFd > 0 || this.aFem > 0 || this.aPinn > 0;
  }

  /** Dessin final immédiat (reduced-motion). */
  settle(): void {
    this.aFd = this.mode === 'fd' ? 1 : 0;
    this.aFem = this.mode === 'fem' ? 1 : 0;
    this.aPinn = this.mode === 'pinn' ? 1 : 0;
    this.gp = this.grids.map((_, L) => (L <= this.level ? 1 : 0));
    this.qDiag = this.qJit = this.mode === 'fem' ? 1 : 0;
    this.wPinn = this.mode === 'pinn' ? 1 : 0;
  }

  tick(dt: number): void {
    this.clock += dt;
    const m = this.mode;
    this.aFd = approach(this.aFd, m === 'fd' ? 1 : 0, dt * FADE);
    this.aFem = approach(this.aFem, m === 'fem' ? 1 : 0, dt * FADE);
    this.aPinn = approach(this.aPinn, m === 'pinn' ? 1 : 0, dt * FADE);
    for (let L = 0; L < this.gp.length; L++) {
      const target = m === 'fd' && L <= this.level ? 1 : m === 'fd' ? 0 : this.gp[L];
      this.gp[L] = approach(this.gp[L], target, dt * RATE);
    }
    if (m !== 'fd' && this.aFd === 0) this.gp.fill(0);
    if (m === 'fem') {
      this.qDiag = approach(this.qDiag, 1, dt * RATE);
      if (this.qDiag >= 1) this.qJit = approach(this.qJit, 1, dt * RATE);
    } else if (m !== 'pinn') {
      this.qDiag = approach(this.qDiag, 0, dt * FADE);
      this.qJit = approach(this.qJit, 0, dt * FADE);
    }
    this.wPinn = approach(this.wPinn, m === 'pinn' ? 1 : 0, dt * RATE * 0.8);
  }

  /**
   * Résolution affichée d'un niveau DF : on dessine une grille illustrative
   * (8 → 16) et la légende donne la vraie taille (« grille 128 en vrai »).
   */
  visualN(level: number): number {
    const L = this.grids.length;
    return L <= 1 ? 16 : Math.round(8 + (8 * level) / (L - 1));
  }

  draw(ctx: CanvasRenderingContext2D, r: Rect, dpr: number): void {
    const meshA = Math.max(this.aFem, this.aPinn * (1 - easeInOut(this.wPinn)));
    const lens = Math.max(this.aFd, meshA);
    if (lens > 0.001) {
      ctx.save();
      // voile papier : les cellules passent à ~70 % sous la couche
      ctx.fillStyle = rgba(PAPER, 0.3 * lens);
      ctx.fillRect(r.x, r.y, r.w, r.h);
      if (this.aFd > 0) this.drawFd(ctx, r, dpr);
      if (meshA > 0.001) this.drawFem(ctx, r, dpr, meshA);
      // masque circulaire autour de la tumeur : les bords restent nets
      ctx.globalCompositeOperation = 'destination-in';
      const cx = r.x + r.w / 2;
      const cy = r.y + r.h / 2;
      const R = 0.5 * Math.min(r.w, r.h);
      const g = ctx.createRadialGradient(cx, cy, R * 0.62, cx, cy, R);
      g.addColorStop(0, 'rgba(0,0,0,1)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      ctx.fillStyle = g;
      ctx.fillRect(r.x, r.y, r.w, r.h);
      ctx.restore();
    }
    if (this.aPinn > 0 && this.wPinn > 0) this.drawPinn(ctx, r, dpr);
  }

  private drawFd(ctx: CanvasRenderingContext2D, r: Rect, dpr: number) {
    ctx.save();
    ctx.lineCap = 'round';
    for (let L = 0; L < this.grids.length; L++) {
      const p = easeInOut(Math.max(0, Math.min(1, this.gp[L])));
      if (p <= 0) continue;
      // le niveau le plus fin tracé remplace les précédents
      const finer = this.gp.slice(L + 1).some((v) => v >= 1);
      if (finer) continue;
      const n = this.visualN(L);
      ctx.strokeStyle = rgba(INK, 0.35 * this.aFd);
      ctx.lineWidth = 2 * dpr;
      ctx.beginPath();
      for (let k = 1; k < n; k++) {
        const x = r.x + (k / n) * r.w;
        const y = r.y + (k / n) * r.h;
        // tracé progressif (stroke-dashoffset équivalent)
        ctx.moveTo(x, r.y);
        ctx.lineTo(x, r.y + r.h * p);
        ctx.moveTo(r.x, y);
        ctx.lineTo(r.x + r.w * p, y);
      }
      ctx.stroke();
    }
    ctx.restore();
  }

  private vertex(i: number, j: number, r: Rect): [number, number] {
    const n = this.femN;
    const inner = i > 0 && j > 0 && i < n && j < n;
    const k = (j * (n + 1) + i) * 2;
    const jx = inner ? this.jitter[k] * easeInOut(this.qJit) : 0;
    const jy = inner ? this.jitter[k + 1] * easeInOut(this.qJit) : 0;
    return [r.x + ((i + jx) / n) * r.w, r.y + r.h - ((j + jy) / n) * r.h];
  }

  private drawFem(ctx: CanvasRenderingContext2D, r: Rect, dpr: number, a: number) {
    const n = this.femN;
    const col = ALGO_META.algo2.deep;
    ctx.save();
    ctx.lineWidth = 2 * dpr;
    ctx.lineJoin = 'round';
    ctx.strokeStyle = rgba(col, 0.5 * a);
    ctx.beginPath();
    for (let j = 0; j <= n; j++)
      for (let i = 0; i <= n; i++) {
        const [x, y] = this.vertex(i, j, r);
        if (i < n) {
          const [x2, y2] = this.vertex(i + 1, j, r);
          ctx.moveTo(x, y);
          ctx.lineTo(x2, y2);
        }
        if (j < n) {
          const [x2, y2] = this.vertex(i, j + 1, r);
          ctx.moveTo(x, y);
          ctx.lineTo(x2, y2);
        }
      }
    ctx.stroke();
    // diagonales : chaque carré se coupe en deux triangles
    const q = easeInOut(this.qDiag);
    if (q > 0) {
      ctx.strokeStyle = rgba(col, 0.4 * a);
      ctx.beginPath();
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const flip = (i * 7 + j * 3) % 5 < 2;
          const [x1, y1] = flip ? this.vertex(i + 1, j, r) : this.vertex(i, j, r);
          const [x2, y2] = flip ? this.vertex(i, j + 1, r) : this.vertex(i + 1, j + 1, r);
          ctx.moveTo(x1, y1);
          ctx.lineTo(x1 + (x2 - x1) * q, y1 + (y2 - y1) * q);
        }
      ctx.stroke();
    }
    ctx.restore();
  }

  private drawPinn(ctx: CanvasRenderingContext2D, r: Rect, dpr: number) {
    const col = ALGO_META.algo3.color;
    const w = easeInOut(this.wPinn);
    const t = this.clock;
    ctx.save();
    for (const p of this.pts) {
      // les points « dérivent » et se rééchantillonnent (fondu périodique)
      const cyc = ((t + p.ph * p.per) % p.per) / p.per;
      const life = Math.sin(cyc * Math.PI);
      const dx = 0.012 * Math.sin(t * 0.6 + p.ph);
      const dy = 0.012 * Math.cos(t * 0.45 + p.ph * 1.3);
      const x = p.vx + (p.x + dx - p.vx) * w;
      const y = p.vy + (p.y + dy - p.vy) * w;
      const al = this.aPinn * (0.45 + 0.55 * life * w);
      ctx.fillStyle = rgba(col, al);
      ctx.strokeStyle = rgba(INK, al);
      ctx.lineWidth = 1.2 * dpr;
      ctx.beginPath();
      ctx.arc(r.x + x * r.w, r.y + r.h - y * r.h, (2.2 + 1.4 * life) * dpr, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
    }
    ctx.restore();
  }

  get femTriangles(): number {
    return 2 * this.femN * this.femN;
  }
  get femVertices(): number {
    return (this.femN + 1) ** 2;
  }
}
