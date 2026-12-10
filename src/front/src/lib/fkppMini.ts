/**
 * Petit solveur Fisher-KPP explicite (paramètres du README), pour les
 * illustrations partagées : chargement, 404, aperçus. Le héros du Récit garde
 * son propre solveur (src/pages/Recit/sim). Stable pour dt ≤ h²/(4D).
 *
 *   const sim = makeMiniSim(48); sim.advance(4);  // jusqu'à t = 4
 *   sim.at(x, y)                                  // u bilinéaire, (x, y) ∈ [0,1]²
 */
export interface MiniSim {
  readonly N: number;
  readonly u: Float32Array;
  t: number;
  reset(): void;
  step(dt: number): void;
  /** Avance de `dt` (découpé en sous-pas stables). */
  advance(dt: number): void;
  at(x: number, y: number): number;
}

export function makeMiniSim(N = 64, { D = 0.002, rho = 1, sigma = 0.08, A = 0.5 } = {}): MiniSim {
  const n = N + 1;
  const u = new Float32Array(n * n);
  const v = new Float32Array(n * n);
  const h = 1 / N;
  const dtMax = (0.2 * h * h) / D;
  const sim: MiniSim = {
    N,
    u,
    t: 0,
    reset() {
      for (let j = 0; j < n; j++)
        for (let i = 0; i < n; i++) {
          const x = i * h - 0.5;
          const y = j * h - 0.5;
          u[j * n + i] = i && j && i < N && j < N ? A * Math.exp(-(x * x + y * y) / (2 * sigma * sigma)) : 0;
        }
      sim.t = 0;
    },
    step(dt) {
      const k = (D * dt) / (h * h);
      for (let j = 1; j < N; j++)
        for (let i = 1; i < N; i++) {
          const p = j * n + i;
          const c = u[p];
          v[p] = c + k * (u[p - 1] + u[p + 1] + u[p - n] + u[p + n] - 4 * c) + dt * rho * c * (1 - c);
        }
      for (let j = 1; j < N; j++)
        for (let i = 1; i < N; i++) u[j * n + i] = v[j * n + i];
      sim.t += dt;
    },
    advance(dt) {
      const k = Math.max(1, Math.ceil(dt / Math.min(dtMax, 0.02)));
      for (let i = 0; i < k; i++) sim.step(dt / k);
    },
    at(x, y) {
      const fx = Math.min(N - 1e-4, Math.max(0, x * N));
      const fy = Math.min(N - 1e-4, Math.max(0, y * N));
      const i = fx | 0;
      const j = fy | 0;
      const a = fx - i;
      const b = fy - j;
      return (u[j * n + i] * (1 - a) + u[j * n + i + 1] * a) * (1 - b) + (u[(j + 1) * n + i] * (1 - a) + u[(j + 1) * n + i + 1] * a) * b;
    },
  };
  sim.reset();
  return sim;
}

/** Échantillonneur bilinéaire d'un champ size×size (data[j*size+i], j = 0 en bas). */
export function fieldSampler(data: ArrayLike<number>, size: number): (x: number, y: number) => number {
  const N = size - 1;
  return (x, y) => {
    const fx = Math.min(N - 1e-4, Math.max(0, x * N));
    const fy = Math.min(N - 1e-4, Math.max(0, (1 - y) * N));
    const i = fx | 0;
    const j = fy | 0;
    const a = fx - i;
    const b = fy - j;
    return (data[j * size + i] * (1 - a) + data[j * size + i + 1] * a) * (1 - b) + (data[(j + 1) * size + i] * (1 - a) + data[(j + 1) * size + i + 1] * a) * b;
  };
}
