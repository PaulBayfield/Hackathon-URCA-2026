/**
 * Solveur Fisher-KPP du Récit (DESIGN §8.2), exécuté dans le navigateur.
 *
 *   ∂u/∂t = D Δu + ρ u(1 − u)   sur [0,1]², u = 0 au bord,
 *   u0 = A exp(−|x − c|² / 2σ²)
 *
 * Grille 129 × 129 (n = 128, comme la référence), dt = T / 400.
 * Schéma IMEX : réaction en Euler explicite, diffusion de Crank-Nicolson
 * approchée par ADI (Peaceman-Rachford, deux balayages tridiagonaux).
 * La matrice tridiagonale est constante : sa factorisation (Thomas) est
 * calculée une seule fois, comme la variante « LU » de l'algo 1.
 *
 * Coût : ≈ 0,3 ms par pas, assez faible pour tourner sur le fil principal
 * (≈ 30 pas/s pour le hero) sans worker.
 */
export interface SimParams {
  D: number;
  rho: number;
  T: number;
  sigma: number;
  A: number;
  /** Centre de la tumeur initiale (coordonnées du domaine). */
  cx: number;
  cy: number;
  /** Pas de temps total sur [0, T]. */
  nt: number;
}

export interface SimStats {
  t: number;
  maxU: number;
  /** Rayon de {u > 0,5} : √(aire / π). */
  radius: number;
  /** max de u sur le bord intérieur (première ligne de nœuds libres). */
  boundaryU: number;
}

export class FkppSim {
  readonly N: number;
  readonly h: number;
  u: Float32Array;
  private tmp: Float32Array;
  private rhs: Float64Array;
  private cp: Float64Array;
  private den: Float64Array;
  private factorR = NaN;
  params: SimParams;
  step = 0;

  constructor(params: SimParams, N = 129) {
    this.N = N;
    this.h = 1 / (N - 1);
    this.u = new Float32Array(N * N);
    this.tmp = new Float32Array(N * N);
    this.rhs = new Float64Array(N);
    this.cp = new Float64Array(N);
    this.den = new Float64Array(N);
    this.params = params;
    this.reset(params);
  }

  get dt(): number {
    return this.params.T / this.params.nt;
  }
  get t(): number {
    return this.step * this.dt;
  }
  get done(): boolean {
    return this.step >= this.params.nt;
  }

  reset(params: SimParams = this.params): void {
    this.params = params;
    this.step = 0;
    const { N, h } = this;
    const { A, sigma, cx, cy } = params;
    const s2 = 2 * sigma * sigma;
    for (let j = 0; j < N; j++)
      for (let i = 0; i < N; i++) {
        const onBoundary = i === 0 || j === 0 || i === N - 1 || j === N - 1;
        const x = i * h - cx;
        const y = j * h - cy;
        this.u[j * N + i] = onBoundary ? 0 : A * Math.exp(-(x * x + y * y) / s2);
      }
  }

  /** Factorisation de Thomas de (1 + 2r) sur la diagonale, −r hors diagonale. */
  private factor(r: number) {
    if (r === this.factorR) return;
    this.factorR = r;
    const m = this.N - 2;
    const b = 1 + 2 * r;
    this.cp[0] = -r / b;
    this.den[0] = b;
    for (let k = 1; k < m; k++) {
      const d = b + r * this.cp[k - 1];
      this.den[k] = d;
      this.cp[k] = -r / d;
    }
  }

  /** Résout la ligne (rhs, longueur N − 2) en place avec la factorisation. */
  private solveLine(r: number) {
    const m = this.N - 2;
    const rhs = this.rhs;
    rhs[0] = rhs[0] / this.den[0];
    for (let k = 1; k < m; k++) rhs[k] = (rhs[k] + r * rhs[k - 1]) / this.den[k];
    for (let k = m - 2; k >= 0; k--) rhs[k] -= this.cp[k] * rhs[k + 1];
  }

  advance(): void {
    if (this.done) return;
    const { N, u, tmp } = this;
    const { D, rho } = this.params;
    const dt = this.dt;
    // Réaction, Euler explicite.
    if (rho !== 0) {
      for (let j = 1; j < N - 1; j++)
        for (let i = 1; i < N - 1; i++) {
          const k = j * N + i;
          const v = u[k];
          u[k] = v + dt * rho * v * (1 - v);
        }
    }
    // Diffusion, ADI de Peaceman-Rachford (deux demi-pas implicites).
    const r = (D * dt) / (2 * this.h * this.h);
    if (r > 0) {
      this.factor(r);
      // 1) implicite en x, explicite en y : u -> tmp
      for (let j = 1; j < N - 1; j++) {
        for (let i = 1; i < N - 1; i++) {
          const k = j * N + i;
          this.rhs[i - 1] = u[k] + r * (u[k + N] - 2 * u[k] + u[k - N]);
        }
        this.solveLine(r);
        for (let i = 1; i < N - 1; i++) tmp[j * N + i] = this.rhs[i - 1];
      }
      // 2) implicite en y, explicite en x : tmp -> u
      for (let i = 1; i < N - 1; i++) {
        for (let j = 1; j < N - 1; j++) {
          const k = j * N + i;
          this.rhs[j - 1] = tmp[k] + r * (tmp[k + 1] - 2 * tmp[k] + tmp[k - 1]);
        }
        this.solveLine(r);
        for (let j = 1; j < N - 1; j++) u[j * N + i] = this.rhs[j - 1];
      }
    }
    this.step++;
  }

  stats(): SimStats {
    const { N, u, h } = this;
    let max = 0;
    let count = 0;
    for (let k = 0; k < u.length; k++) {
      const v = u[k];
      if (v > max) max = v;
      if (v > 0.5) count++;
    }
    let edge = 0;
    for (let k = 1; k < N - 1; k++) {
      edge = Math.max(edge, u[N + k], u[(N - 2) * N + k], u[k * N + 1], u[k * N + N - 2]);
    }
    return { t: this.t, maxU: max, radius: Math.sqrt((count * h * h) / Math.PI), boundaryU: edge };
  }

  /** Profil u(x, y0) sur la ligne la plus proche de y0. */
  profile(y0 = 0.5, out?: Float32Array): Float32Array {
    const { N, u } = this;
    const j = Math.round(y0 * (N - 1));
    const p = out ?? new Float32Array(N);
    for (let i = 0; i < N; i++) p[i] = u[j * N + i];
    return p;
  }
}
