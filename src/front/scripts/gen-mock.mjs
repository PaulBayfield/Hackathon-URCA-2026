#!/usr/bin/env node
/**
 * Générateur du jeu de données FICTIF du front (aucune dépendance).
 *
 *   node scripts/gen-mock.mjs            -> public/data/*.json
 *   node scripts/gen-mock.mjs --out DIR  -> DIR/*.json
 *
 * Ce qui est RÉEL dans ce mock :
 *   - les champs u(x,y,t) de l'algo 1 : on intègre vraiment Fisher-KPP avec le
 *     schéma convenu (IMEX : Crank-Nicolson en diffusion, Euler explicite en
 *     réaction, Dirichlet 0, gradient conjugué) ;
 *   - les erreurs L2 relatives des 9 configurations de l'algo 1, calculées
 *     contre la référence n=128, nt=400 sur les 129x129 points de contrôle.
 * Ce qui est MODÉLISÉ (plausible, pas mesuré) : durées, énergies, puissances,
 * erreurs des algos 2-3, courbes d'entraînement PINN.
 *
 * Le contrat est décrit dans src/data/types.ts et public/data/schema.json.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = dirname(fileURLToPath(import.meta.url));
const argOut = process.argv.indexOf('--out');
const OUT = argOut > 0 ? resolve(process.argv[argOut + 1]) : join(HERE, '..', 'public', 'data');
const SCHEMA_VERSION = '1.0.0';

/* -------------------------------------------------------------------------- */
/* Paramètres du problème (README)                                            */
/* -------------------------------------------------------------------------- */
const P = { D: 0.002, rho: 1.0, T: 4.0, sigma: 0.08, A: 0.5 };
const GRIDS = [32, 64, 128];
const STEPS = [100, 200, 400];
const THRESHOLD = 0.05;
const CI_FRA = 41.44; // gCO2eq/kWh, CodeCarbon 3.3 global_energy_mix.json, FRA
const J_PER_KWH = 3.6e6;
const SNAP_TIMES = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4];

/* -------------------------------------------------------------------------- */
/* PRNG déterministe (mulberry32) + gaussienne                                */
/* -------------------------------------------------------------------------- */
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const rand = mulberry32(0);
const gauss = () => {
  const u = Math.max(rand(), 1e-12), v = rand();
  return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v);
};

/* -------------------------------------------------------------------------- */
/* Solveur Fisher-KPP : IMEX Crank-Nicolson / Euler explicite, CG             */
/* Tableau (n+1)^2, index k = j*(n+1) + i, u(x_i = i/n, y_j = j/n)             */
/* -------------------------------------------------------------------------- */
function initial(n) {
  const s = n + 1, u = new Float64Array(s * s);
  for (let j = 1; j < n; j++)
    for (let i = 1; i < n; i++) {
      const x = i / n, y = j / n;
      u[j * s + i] = P.A * Math.exp(-((x - 0.5) ** 2 + (y - 0.5) ** 2) / (2 * P.sigma ** 2));
    }
  return u;
}

/** out = u + c * Lap(u) sur l'intérieur (bord = 0). */
function applyIpcL(u, out, n, c) {
  const s = n + 1, h2 = 1 / (n * n);
  for (let j = 1; j < n; j++)
    for (let i = 1; i < n; i++) {
      const k = j * s + i;
      const lap = (u[k - 1] + u[k + 1] + u[k - s] + u[k + s] - 4 * u[k]) / h2;
      out[k] = u[k] + c * lap;
    }
}

function solveFisherKPP(n, nt, snapTimes = []) {
  const s = n + 1, N = s * s, dt = P.T / nt, c = 0.5 * dt * P.D;
  let u = initial(n);
  const rhs = new Float64Array(N), r = new Float64Array(N), p = new Float64Array(N), Ap = new Float64Array(N);
  const snaps = [];
  const wantStep = new Map(snapTimes.map((t) => [Math.round(t / dt), t]));
  if (wantStep.has(0)) snaps.push({ t: 0, u: u.slice() });
  let cgIters = 0;
  for (let step = 1; step <= nt; step++) {
    // rhs = (I + c L) u + dt * rho * u (1 - u)
    applyIpcL(u, rhs, n, c);
    for (let k = 0; k < N; k++) rhs[k] += dt * P.rho * u[k] * (1 - u[k]);
    // (I - c L) x = rhs, CG avec démarrage à chaud x0 = u
    const x = u.slice();
    applyIpcL(x, Ap, n, -c);
    let rr = 0, bb = 0;
    for (let j = 1; j < n; j++)
      for (let i = 1; i < n; i++) {
        const k = j * s + i;
        r[k] = rhs[k] - Ap[k]; p[k] = r[k]; rr += r[k] * r[k]; bb += rhs[k] * rhs[k];
      }
    const tol = 1e-24 * bb;
    for (let it = 0; it < 500 && rr > tol; it++) {
      applyIpcL(p, Ap, n, -c);
      let pAp = 0;
      for (let k = 0; k < N; k++) pAp += p[k] * Ap[k];
      const alpha = rr / pAp;
      let rrNew = 0;
      for (let j = 1; j < n; j++)
        for (let i = 1; i < n; i++) {
          const k = j * s + i;
          x[k] += alpha * p[k]; r[k] -= alpha * Ap[k]; rrNew += r[k] * r[k];
        }
      const beta = rrNew / rr; rr = rrNew;
      for (let j = 1; j < n; j++)
        for (let i = 1; i < n; i++) { const k = j * s + i; p[k] = r[k] + beta * p[k]; }
      cgIters++;
    }
    u = x;
    if (wantStep.has(step)) snaps.push({ t: wantStep.get(step), u: u.slice() });
  }
  return { n, nt, u, snaps, cgIters };
}

/** Interpolation bilinéaire d'une grille (n+1)^2 vers m+1 points par côté. */
function resample(u, n, m) {
  const s = n + 1, out = new Float64Array((m + 1) * (m + 1));
  for (let j = 0; j <= m; j++)
    for (let i = 0; i <= m; i++) {
      const X = (i / m) * n, Y = (j / m) * n;
      const i0 = Math.min(Math.floor(X), n - 1), j0 = Math.min(Math.floor(Y), n - 1);
      const fx = X - i0, fy = Y - j0;
      out[j * (m + 1) + i] =
        (1 - fx) * (1 - fy) * u[j0 * s + i0] + fx * (1 - fy) * u[j0 * s + i0 + 1] +
        (1 - fx) * fy * u[(j0 + 1) * s + i0] + fx * fy * u[(j0 + 1) * s + i0 + 1];
    }
  return out;
}

function relL2(a, ref) {
  let num = 0, den = 0;
  for (let k = 0; k < ref.length; k++) { num += (a[k] - ref[k]) ** 2; den += ref[k] ** 2; }
  return Math.sqrt(num / den);
}

function sanity(u, n) {
  const s = n + 1;
  let max = 0, bmax = 0, inside = 0;
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const v = u[j * s + i];
      if (v > max) max = v;
      if (v > 0.5) inside++;
      // premier anneau intérieur (x ou y = h) : le bord lui-même vaut 0 (Dirichlet)
      if (i === 1 || j === 1 || i === n - 1 || j === n - 1) bmax = Math.max(bmax, v);
    }
  return { maxU: r4(max), radius: r4(Math.sqrt(inside / (n * n) / Math.PI)), boundaryMaxU: r4(bmax) };
}

const r4 = (v) => Math.round(v * 1e4) / 1e4;
const sig = (v, d = 4) => (v === 0 ? 0 : Number(v.toPrecision(d)));

/* -------------------------------------------------------------------------- */
/* 1. Algo 1 réel : référence + 9 configurations                              */
/* -------------------------------------------------------------------------- */
const t0 = Date.now();
const ref = solveFisherKPP(128, 400, SNAP_TIMES);
const refCtrl = ref.u; // déjà 129x129 = points de contrôle
const refSanity = sanity(ref.u, 128);
console.log(`référence n=128 nt=400 : ${Date.now() - t0} ms, CG=${ref.cgIters} it, sanity`, refSanity);

const fdSolutions = new Map();
const fdError = new Map();
for (const n of GRIDS)
  for (const nt of STEPS) {
    const sol = n === 128 && nt === 400 ? ref : solveFisherKPP(n, nt, n === 32 && nt === 100 ? SNAP_TIMES : []);
    fdSolutions.set(`${n}-${nt}`, sol);
    const e = n === 128 && nt === 400 ? 0 : relL2(resample(sol.u, n, 128), refCtrl);
    fdError.set(`${n}-${nt}`, e);
  }
console.log('erreurs algo1 (%) :', [...fdError].map(([k, v]) => `${k}:${(v * 100).toFixed(2)}`).join('  '));

/* -------------------------------------------------------------------------- */
/* 2. Modèle de coût (machine fictive : portable Intel i7-8650U, 4 threads)   */
/* -------------------------------------------------------------------------- */
const HW = {
  hostname: 'urca-bench-01',
  cpuModel: 'Intel(R) Core(TM) i7-8650U CPU @ 1.90GHz',
  physicalCores: 4,
  logicalCpus: 8,
  ramGb: 16,
  os: 'Linux-6.8.0-49-generic-x86_64-with-glibc2.39',
  pythonVersion: '3.12.3',
  gpu: null,
};
// Puissances au repos (W), mesurées machine inactive puis soustraites.
const IDLE_JP = { package: 2.1, core: 0.45, uncore: 0.12, dram: 0.62, psys: 6.8 };
const IDLE_CC = { cpu: 2.3, ram: 10.0, gpu: 0 }; // RAM CodeCarbon : 2 barrettes x 5 W (modèle)

// Puissance nette moyenne du package par type de calcul (W) et part DRAM.
// core / uncore : part des sous-domaines RAPL dans le package (calcul dense
// -> cœurs ; descentes triangulaires et assemblage creux -> uncore + dram).
const LOAD = {
  'algo1-naive': { pkg: 10.95, dram: 0.72, core: 0.86, uncore: 0.05 }, // même charge que LU : le rapport d'énergie suit celui des durées
  'algo1-lu': { pkg: 10.8, dram: 0.95, core: 0.78, uncore: 0.09 },
  'algo2-consistent': { pkg: 11.9, dram: 1.6, core: 0.72, uncore: 0.12 },
  'algo2-lumped': { pkg: 11.4, dram: 1.2, core: 0.77, uncore: 0.1 },
  'algo3-train': { pkg: 17.2, dram: 1.3, core: 0.91, uncore: 0.035 },
  'algo3-infer': { pkg: 14.8, dram: 0.9, core: 0.84, uncore: 0.06 },
};

const dofs = (n) => (n - 1) ** 2;
/** Durée d'une exécution (s). */
function durationModel(algo, variant, n, nt) {
  const N = dofs(n);
  const lu = 3.26e-8 * nt * N ** 1.15 + 2.0e-7 * N ** 1.3; // résolutions + factorisation unique
  if (algo === 'algo1' && variant === 'lu') return lu;
  // naïf : factorisation à chaque pas ; rapport ≈ 25 à n=128 (README : « environ 25 fois »),
  // un peu moins sur les petites grilles
  if (algo === 'algo1') return lu * 25 * (N / dofs(128)) ** 0.25;
  // EF P1 : assemblage (≈ 2 n^2 triangles) + produits de masse + résolution
  const assembly = 1.1e-6 * 2 * n * n + 0.004;
  if (variant === 'consistent') return 3.1 * lu + assembly;
  return 2.05 * lu + assembly; // masse lumpée : diagonale, moins chère
}

function stat(values) {
  const v = [...values].sort((a, b) => a - b);
  return { median: v[Math.floor(v.length / 2)], min: v[0], max: v[v.length - 1] };
}
function statFrom(values, d = 4) {
  const s = stat(values);
  return { median: sig(s.median, d), min: sig(s.min, d), max: sig(s.max, d), values: values.map((x) => sig(x, d)) };
}
const scaleStat = (vals, f) => vals.map((x) => x * f);

/**
 * Construit les deux mesures (CodeCarbon et Joule Profiler) pour une durée
 * médiane d (s) et une charge donnée, sur 5 répétitions.
 */
function measure(d, load, reps = 5) {
  // bruit plus fort pour les calculs très courts (granularité, ordonnanceur)
  const noise = 0.015 + 0.07 * Math.exp(-d / 0.05);
  const durs = [], jp = { package: [], core: [], uncore: [], dram: [], psys: [] }, cc = { cpu: [], ram: [], gpu: [] };
  for (let r = 0; r < reps; r++) {
    const dr = d * (1 + noise * gauss());
    durs.push(dr);
    const pkg = load.pkg * (1 + 0.025 * gauss()) * dr;
    const dram = load.dram * (1 + 0.05 * gauss()) * dr;
    jp.package.push(pkg);
    jp.core.push(pkg * (load.core - 0.01 + 0.02 * rand()));
    jp.uncore.push(pkg * (load.uncore * (0.9 + 0.2 * rand())));
    jp.dram.push(dram);
    jp.psys.push(pkg * 1.32 + dram + 0.6 * dr);
    // CodeCarbon : échantillonnage à 1 s + surcoût du tracker -> 10 à 30 % au-dessus
    const ratio = 1.11 + 0.17 * Math.exp(-d / 0.4) + 0.03 * gauss();
    cc.cpu.push((pkg + dram) * ratio);
    cc.ram.push(0); // puissance RAM modélisée constante : annulée par la soustraction du repos
    cc.gpu.push(0);
  }
  const comp = (vals, idleW, modeled = false) => {
    const o = { netJ: statFrom(vals), rawJ: statFrom(vals.map((v, i) => v + idleW * durs[i])) };
    if (modeled) o.modeled = true;
    return o;
  };
  const jpTotal = jp.package.map((v, i) => v + jp.dram[i]);
  const ccTotal = cc.cpu.map((v, i) => v + cc.ram[i] + cc.gpu[i]);
  const co2 = (vals) => statFrom(vals.map((j) => (j / J_PER_KWH) * CI_FRA * 1)); // g
  const dMed = stat(durs).median;
  return {
    durationS: statFrom(durs),
    energy: {
      codecarbon: {
        totalJ: statFrom(ccTotal),
        rawTotalJ: statFrom(ccTotal.map((v, i) => v + (IDLE_CC.cpu + IDLE_CC.ram) * durs[i])),
        idlePowerW: { ...IDLE_CC },
        components: {
          cpu: comp(cc.cpu, IDLE_CC.cpu),
          ram: comp(cc.ram, IDLE_CC.ram, true),
          gpu: comp(cc.gpu, 0),
        },
        meanPowerW: sig(stat(ccTotal).median / dMed, 3),
        co2G: co2(ccTotal),
      },
      jouleProfiler: {
        totalJ: statFrom(jpTotal),
        rawTotalJ: statFrom(jpTotal.map((v, i) => v + (IDLE_JP.package + IDLE_JP.dram) * durs[i])),
        idlePowerW: { ...IDLE_JP },
        components: Object.fromEntries(Object.entries(jp).map(([k, v]) => [k, comp(v, IDLE_JP[k])])),
        meanPowerW: sig(stat(jpTotal).median / dMed, 3),
        co2G: co2(jpTotal),
      },
    },
  };
}

const loopCountFor = (d) => Math.max(1, Math.ceil(10 / d)); // fenêtre de mesure >= 10 s
const validation = (e, extra = {}) => ({
  errorL2Rel: sig(e, 4),
  threshold: THRESHOLD,
  valid: e < THRESHOLD,
  ...extra,
});
const isoAt = (i) => new Date(Date.UTC(2026, 11, 9, 14, 0, 0) + i * 97_000).toISOString();

/* -------------------------------------------------------------------------- */
/* 3. Runs algos 1 et 2                                                       */
/* -------------------------------------------------------------------------- */
const runs = [];
let clock = 0;
for (const [algo, variants] of [['algo1', ['naive', 'lu']], ['algo2', ['consistent', 'lumped']]])
  for (const variant of variants)
    for (const n of GRIDS)
      for (const nt of STEPS) {
        const d = durationModel(algo, variant, n, nt);
        const m = measure(d, LOAD[`${algo}-${variant}`]);
        const efd = fdError.get(`${n}-${nt}`);
        let err, extra = {};
        if (algo === 'algo1') {
          // naïf et LU résolvent le même système : même solution à 1e-12 près
          err = efd + (variant === 'naive' ? 3e-13 : 0);
          if (n === 128 && nt === 400) extra = variant === 'lu' ? { isReference: true } : {};
        } else {
          // EF P1 sur triangulation structurée : proche de l'algo 1, + écart de méthode
          err = 0.002 + 0.85 * efd + (variant === 'lumped' ? 0.001 : 0);
        }
        runs.push({
          id: `${algo}-${variant}-n${n}-nt${nt}`,
          algo, variant, phase: 'solve',
          params: { n, nt, dofs: algo === 'algo1' ? dofs(n) : (n + 1) ** 2, pinn: null },
          repetitions: 5,
          loopCount: loopCountFor(d),
          durationS: m.durationS,
          validation: validation(err, extra),
          energy: m.energy,
          timestamp: isoAt(clock++),
        });
      }

/* -------------------------------------------------------------------------- */
/* 4. Runs algo 3 (PINN) : entraînement et inférence mesurés séparément       */
/* -------------------------------------------------------------------------- */
const nParams = (hidden) => {
  let p = 0, inp = 3;
  for (const h of hidden) { p += inp * h + h; inp = h; }
  return p + inp + 1;
};
const PINN = {
  small: { hiddenLayers: [32, 32, 32], secPerIter: 0.034, inferS: 0.0061, finalErr: 0.0187 },
  large: { hiddenLayers: [64, 64, 64, 64], secPerIter: 0.083, inferS: 0.0148, finalErr: 0.0112 },
};
const pinnParams = (variant, iterations) => ({
  hiddenLayers: PINN[variant].hiddenLayers,
  activation: 'tanh',
  parameters: nParams(PINN[variant].hiddenLayers),
  iterations,
  optimizer: 'Adam',
  learningRate: 1e-3,
  collocationPoints: 4096,
  inferencePoints: 129 * 129,
});
/** Erreur PINN en fonction des itérations (décroissance puis plateau). */
const pinnErr = (variant, it) => PINN[variant].finalErr + 0.62 * Math.exp(-it / 260) + 0.055 * Math.exp(-it / 1400);

const pinnRuns = [
  { variant: 'small', iterations: 5000 },
  { variant: 'large', iterations: 5000 },
  { variant: 'small', iterations: 500, undertrained: true },
];
for (const pr of pinnRuns) {
  const cfg = PINN[pr.variant];
  const err = pinnErr(pr.variant, pr.iterations);
  const extra = err >= THRESHOLD ? { reason: `PINN sous-entraîné (${pr.iterations} itérations) : erreur au-dessus du seuil de 5 %` } : {};
  const trainId = `algo3-${pr.variant}-train-it${pr.iterations}`;
  const dTrain = cfg.secPerIter * pr.iterations;
  const mt = measure(dTrain, LOAD['algo3-train']);
  runs.push({
    id: trainId, algo: 'algo3', variant: pr.variant, phase: 'train',
    params: { n: null, nt: null, dofs: null, pinn: pinnParams(pr.variant, pr.iterations) },
    repetitions: 5, loopCount: 1,
    durationS: mt.durationS, validation: validation(err, extra), energy: mt.energy,
    timestamp: isoAt(clock++),
    ...(pr.undertrained ? { notes: 'Run volontairement sous-entraîné : illustre le contrôle de justesse.' } : {}),
  });
  const mi = measure(cfg.inferS, LOAD['algo3-infer']);
  runs.push({
    id: `algo3-${pr.variant}-infer-it${pr.iterations}`, algo: 'algo3', variant: pr.variant, phase: 'infer',
    params: { n: null, nt: null, dofs: null, pinn: pinnParams(pr.variant, pr.iterations) },
    repetitions: 5, loopCount: loopCountFor(cfg.inferS),
    durationS: mi.durationS, validation: validation(err, extra), energy: mi.energy,
    trainingRunId: trainId, timestamp: isoAt(clock++),
  });
}

/* -------------------------------------------------------------------------- */
/* 5. results.json (+ variante 3 couples)                                     */
/* -------------------------------------------------------------------------- */
const algorithms = [
  {
    id: 'algo1', name: 'Différences finies',
    method: 'Crank-Nicolson en diffusion, Euler explicite en réaction, grille régulière (n-1)² inconnues.',
    variants: [
      { id: 'naive', label: 'Naïf', role: 'baseline', description: 'Le système linéaire est résolu entièrement à chaque pas de temps.' },
      { id: 'lu', label: 'Optimisé (LU)', role: 'optimized', description: 'La matrice est factorisée une seule fois ; chaque pas ne fait que deux descentes triangulaires.' },
    ],
  },
  {
    id: 'algo2', name: 'Éléments finis P1',
    method: 'Maillage triangulaire du carré [0,1]², même schéma en temps.',
    variants: [
      { id: 'consistent', label: 'Masse consistante', role: 'baseline', description: 'Matrice de masse exacte (creuse, non diagonale).' },
      { id: 'lumped', label: 'Masse lumpée', role: 'optimized', description: 'Matrice de masse diagonale : produits et réaction moins chers.' },
    ],
  },
  {
    id: 'algo3', name: 'PINN (ScimBa)',
    method: 'Réseau de neurones entraîné sur le résidu de l’EDP ; bord et condition initiale imposés dans l’architecture.',
    variants: [
      { id: 'small', label: 'Réseau 3×32', role: 'size', description: `${nParams(PINN.small.hiddenLayers)} paramètres` },
      { id: 'large', label: 'Réseau 4×64', role: 'size', description: `${nParams(PINN.large.hiddenLayers)} paramètres` },
    ],
  },
];

const baseResults = (configMode, runList) => ({
  $schema: './schema.json',
  schemaVersion: SCHEMA_VERSION,
  meta: {
    generatedAt: new Date().toISOString(),
    isMock: true,
    generator: 'src/front/scripts/gen-mock.mjs',
    notes: 'Données FICTIVES. Champs et erreurs de l’algo 1 réellement calculés ; énergies et durées modélisées.',
  },
  problem: {
    equation: 'fisher-kpp', domain: [0, 1, 0, 1], ...P, boundary: 'dirichlet-0',
    reference: { algo: 'algo1', variant: 'lu', n: 128, nt: 400, controlPoints: 129 },
    validityThreshold: THRESHOLD,
    sanity: refSanity,
  },
  protocol: {
    repetitions: 5, aggregate: 'median', threads: 4, seed: 0, idleSubtracted: true,
    codecarbon: {
      version: '3.3.3', measurePowerSecs: 1, trackingMode: 'machine', offline: true, countryIsoCode: 'FRA',
      carbonIntensity: CI_FRA,
      carbonIntensitySource: 'CodeCarbon 3.3, data/private_infra/global_energy_mix.json (FRA, Our World in Data 2025)',
    },
    jouleProfiler: {
      version: '0.6.0', backend: 'perf',
      raplDomains: ['PACKAGE-0', 'CORE-0', 'UNCORE-0', 'DRAM-0', 'PSYS'],
      tokenPattern: '__[A-Z0-9_]+__',
    },
    configMode,
    grids: GRIDS,
    timeSteps: STEPS,
  },
  hardware: HW,
  algorithms,
  runs: runList,
  files: { fields: 'fields.json', training: 'training.json', equivalents: 'equivalents.json' },
});

const PAIRS = new Set(['32-100', '64-200', '128-400']);
const pairRuns = runs.filter((r) => r.params.n === null || PAIRS.has(`${r.params.n}-${r.params.nt}`));

/* -------------------------------------------------------------------------- */
/* 6. fields.json                                                             */
/* -------------------------------------------------------------------------- */
// 5 décimales : les écarts |u − u_ref| (~1e-3) ne doivent pas être noyés dans l'arrondi.
const r5 = (v) => Math.round(v * 1e5) / 1e5;
const pack = (arr) => Array.from(arr, (v) => (Math.abs(v) < 5e-6 ? 0 : r5(v)));
const maxOf = (arr) => r4(arr.reduce((m, v) => (v > m ? v : m), 0));
const frameOf = (t, u, n, size) => {
  const g = size - 1 === n ? u : resample(u, n, size - 1);
  return { t, max: maxOf(g), data: pack(g) };
};

/* Motifs d'erreur construits à partir de la structure réelle du champ
 * (dérivées de u sur la grille), et non d'une modulation angulaire cos(kθ). */
function derivs(u, n) {
  const s = n + 1, N = s * s;
  const gx = new Float64Array(N), gy = new Float64Array(N), lap = new Float64Array(N), uxy = new Float64Array(N);
  for (let j = 1; j < n; j++)
    for (let i = 1; i < n; i++) {
      const c = j * s + i;
      gx[c] = (u[c + 1] - u[c - 1]) * n / 2;
      gy[c] = (u[c + s] - u[c - s]) * n / 2;
      lap[c] = (u[c + 1] + u[c - 1] + u[c + s] + u[c - s] - 4 * u[c]) * n * n;
      uxy[c] = (u[c + s + 1] - u[c + s - 1] - u[c - s + 1] + u[c - s - 1]) * n * n / 4;
    }
  return { gx, gy, lap, uxy };
}
/** Lissage gaussien séparable (rayon r nœuds) : rend un motif « basse fréquence ». */
function blur(a, n, r) {
  const s = n + 1, w = [];
  for (let k = -r; k <= r; k++) w.push(Math.exp(-(k * k) / (2 * (r / 2) ** 2)));
  const tmp = new Float64Array(a.length), out = new Float64Array(a.length);
  for (let j = 0; j < s; j++)
    for (let i = 0; i < s; i++) {
      let acc = 0, ws = 0;
      for (let k = -r; k <= r; k++) { const ii = i + k; if (ii < 0 || ii > n) continue; acc += w[k + r] * a[j * s + ii]; ws += w[k + r]; }
      tmp[j * s + i] = acc / ws;
    }
  for (let j = 0; j < s; j++)
    for (let i = 0; i < s; i++) {
      let acc = 0, ws = 0;
      for (let k = -r; k <= r; k++) { const jj = j + k; if (jj < 0 || jj > n) continue; acc += w[k + r] * tmp[jj * s + i]; ws += w[k + r]; }
      out[j * s + i] = acc / ws;
    }
  return out;
}
/**
 * EF P1 sur maillage structuré (diagonales orientées (1,1)) :
 *  - retard du front : -|∇u| (anneau signé sur u ≈ 0,5), ∝ h² ;
 *  - anisotropie du maillage : terme en u_xy (diagonale des triangles) ;
 *  - masse lumpée : diffusion numérique supplémentaire ∝ Δu (paire d'anneaux).
 */
function femPattern(u, n, variant, h) {
  const { gx, gy, lap, uxy } = derivs(u, n);
  const out = new Float64Array(u.length);
  const lumped = variant === 'lumped';
  for (let c = 0; c < u.length; c++) {
    const g = Math.hypot(gx[c], gy[c]);
    out[c] = h * h * (-g * (lumped ? 0.6 : 1) + (lumped ? 0.09 : 0.03) * lap[c] + 0.06 * uxy[c]);
  }
  return blur(out, n, 2);
}
/**
 * PINN : biais lisse basse fréquence (quelques modes sin(kπx)sin(lπy) à
 * coefficients tirés au hasard, nuls au bord comme le réseau contraint)
 * + petit anneau sur le front. Sous-entraîné : front étalé (u lissé − u).
 */
function pinnPattern(u, n, seed, under) {
  const s = n + 1, rnd = mulberry32(seed), out = new Float64Array(u.length);
  const modes = [];
  for (let k = 1; k <= 3; k++) for (let l = 1; l <= 3; l++) if (k + l <= 4) modes.push([k, l, (rnd() - 0.5) * 2 / (k * l), rnd() * 0.6]);
  const { gx, gy } = derivs(u, n);
  const smear = under ? blur(u, n, 6) : null;
  let gmax = 0;
  for (let c = 0; c < u.length; c++) gmax = Math.max(gmax, Math.hypot(gx[c], gy[c]));
  for (let j = 0; j <= n; j++)
    for (let i = 0; i <= n; i++) {
      const c = j * s + i, x = i / n, y = j / n;
      let low = 0;
      for (const [k, l, a, ph] of modes) low += a * Math.sin(k * Math.PI * x + ph * (k > 1 ? 1 : 0)) * Math.sin(l * Math.PI * y);
      const ring = Math.hypot(gx[c], gy[c]) / (gmax || 1);
      out[c] = under ? 1.4 * (smear[c] - u[c]) + 0.05 * low : 0.06 * low + 0.05 * ring;
    }
  return out;
}
/** u + a * motif, avec a choisi pour atteindre l'erreur relative cible. */
function perturbTo(u, pattern, target) {
  let pp = 0, uu = 0;
  for (let k = 0; k < u.length; k++) { pp += pattern[k] ** 2; uu += u[k] ** 2; }
  const a = target * Math.sqrt(uu / pp);
  return u.map((v, k) => Math.max(0, v + a * pattern[k]));
}
const runById = new Map(runs.map((r) => [r.id, r]));
const snapAt = (t) => ref.snaps.find((s) => s.t === t).u;

const fd32 = fdSolutions.get('32-100');
const fd64 = solveFisherKPP(64, 200, [2, 4]); // vraie solution DF n=64 (instantanés t=2 et t=4)

/**
 * EF P1 (modélisé) : u_ref + perturbation lisse sur le front, amplitude
 * choisie pour retrouver l'erreur publiée à t = T (proportionnelle au temps
 * avant). Exporté pour les deux variantes aux 3 couples (n, nt).
 */
const femSeries = (variant, n, nt) => {
  const run = runById.get(`algo2-${variant}-n${n}-nt${nt}`);
  return {
    id: run.id, runId: run.id, algo: 'algo2', variant,
    label: `Éléments finis P1 n = ${n}, nt = ${nt} (${variant === 'lumped' ? 'masse lumpée' : 'masse consistante'})`,
    role: 'run', size: 65, errorL2Rel: run.validation.errorL2Rel,
    frames: [2, 4].map((t) => {
      const u65 = resample(snapAt(t), 128, 64);
      const target = run.validation.errorL2Rel * (t / P.T);
      return frameOf(t, perturbTo(u65, femPattern(u65, 64, variant, 1 / n), target), 64, 65);
    }),
  };
};

const pinnSeries = (runId, variant, label, times, underFactor) => {
  const run = runById.get(runId);
  return {
    id: runId, runId, algo: 'algo3', variant, label, role: 'run', size: 65,
    errorL2Rel: run.validation.errorL2Rel,
    frames: times.map((t) => {
      const u65 = resample(snapAt(t), 128, 64);
      // erreur ~ proportionnelle au temps (CI imposée exactement à t=0)
      const target = run.validation.errorL2Rel * (t / P.T);
      const pat = pinnPattern(u65, 64, variant === 'large' ? 41 : 17, !!underFactor);
      return frameOf(t, t === 0 ? u65 : perturbTo(u65, pat, target), 64, 65);
    }),
  };
};

const fields = {
  $schema: './schema.json#/$defs/FieldsFile',
  schemaVersion: SCHEMA_VERSION,
  series: [
    {
      id: 'reference', runId: 'algo1-lu-n128-nt400', algo: 'algo1', variant: 'lu',
      label: 'Référence : différences finies n = 128, nt = 400', role: 'reference', size: 65, errorL2Rel: 0,
      frames: ref.snaps.map((s) => frameOf(s.t, s.u, 128, 65)),
    },
    {
      id: 'algo1-lu-n32-nt100', runId: 'algo1-lu-n32-nt100', algo: 'algo1', variant: 'lu',
      label: 'Différences finies n = 32, nt = 100 (grille native 33×33)', role: 'run', size: 33,
      errorL2Rel: runById.get('algo1-lu-n32-nt100').validation.errorL2Rel,
      frames: fd32.snaps.map((s) => frameOf(s.t, s.u, 32, 33)),
    },
    {
      id: 'algo1-lu-n64-nt200', runId: 'algo1-lu-n64-nt200', algo: 'algo1', variant: 'lu',
      label: 'Différences finies n = 64, nt = 200 (grille native 65×65)', role: 'run', size: 65,
      errorL2Rel: runById.get('algo1-lu-n64-nt200').validation.errorL2Rel,
      frames: fd64.snaps.map((s) => frameOf(s.t, s.u, 64, 65)),
    },
    ...['consistent', 'lumped'].flatMap((v) => [[32, 100], [64, 200], [128, 400]].map(([n, nt]) => femSeries(v, n, nt))),
    // PINN : le champ est celui de l'ÉVALUATION sur les points de contrôle
    // (l'entraînement s'y rattache par trainingRunId).
    pinnSeries('algo3-small-infer-it5000', 'small', 'PINN 3×32, 5000 itérations (évaluation)', [2, 4]),
    pinnSeries('algo3-large-infer-it5000', 'large', 'PINN 4×64, 5000 itérations (évaluation)', [2, 4]),
    pinnSeries('algo3-small-infer-it500', 'small', 'PINN 3×32 sous-entraîné, 500 itérations (évaluation)', [2, 4], true),
  ],
};

/* -------------------------------------------------------------------------- */
/* 7. training.json                                                           */
/* -------------------------------------------------------------------------- */
function trainingCurve(runId, variant, label, iterations) {
  const run = runById.get(runId), cfg = PINN[variant];
  const powerW = run.energy.jouleProfiler.meanPowerW;
  const lr = mulberry32(variant === 'small' ? 11 : 22); // même graine : le run de 500 it suit le début du run de 5000
  const points = [];
  let lossNoise = 0;
  for (let it = 0; it <= 5000; it += 25) {
    lossNoise = 0.7 * lossNoise + 0.3 * (lr() - 0.5);
    if (it > iterations) continue;
    const base = (variant === 'large' ? 6e-6 : 2.2e-5) + 0.9 * Math.exp(-it / 180) + 4e-3 * Math.exp(-it / 1100);
    const timeS = it * cfg.secPerIter;
    const p = {
      iter: it,
      loss: sig(base * Math.exp(lossNoise * (it > 300 ? 1.2 : 0.4)), 4),
      timeS: sig(timeS, 4),
      energyJ: sig(timeS * powerW, 4),
    };
    if (it % 250 === 0) p.errorL2Rel = sig(pinnErr(variant, it), 4);
    points.push(p);
  }
  return { runId, variant, label, energyTool: 'jouleProfiler', points };
}
const training = {
  $schema: './schema.json#/$defs/TrainingFile',
  schemaVersion: SCHEMA_VERSION,
  curves: [
    trainingCurve('algo3-small-train-it5000', 'small', 'PINN 3×32', 5000),
    trainingCurve('algo3-large-train-it5000', 'large', 'PINN 4×64', 5000),
    trainingCurve('algo3-small-train-it500', 'small', 'PINN 3×32 sous-entraîné', 500),
  ],
};

/* -------------------------------------------------------------------------- */
/* 8. equivalents.json (valeurs sourcées)                                     */
/* -------------------------------------------------------------------------- */
const equivalents = {
  $schema: './schema.json#/$defs/EquivalentsFile',
  schemaVersion: SCHEMA_VERSION,
  equivalents: [
    { id: 'brain-second', label: 'seconde de cerveau humain', labelPlural: 'secondes de cerveau humain', basis: 'energy', joules: 20,
      source: 'Le cerveau consomme ≈ 20 W (≈ 20 % du métabolisme de repos). Raichle & Gusnard, PNAS 2002.',
      url: 'https://www.pnas.org/doi/10.1073/pnas.172399499' },
    { id: 'led-minute', label: 'minute d’ampoule LED 10 W', labelPlural: 'minutes d’ampoule LED 10 W', basis: 'energy', joules: 600,
      source: 'Calcul : 10 W × 60 s.' },
    { id: 'web-search', label: 'recherche web', labelPlural: 'recherches web', basis: 'energy', joules: 1080,
      source: 'Google (2009) : ≈ 0,3 Wh par recherche. Valeur historique, ordre de grandeur.',
      url: 'https://googleblog.blogspot.com/2009/01/powering-google-search.html' },
    { id: 'streaming-minute', label: 'minute de streaming vidéo', labelPlural: 'minutes de streaming vidéo', basis: 'energy', joules: 4620,
      source: 'AIE (2020) : ≈ 0,077 kWh par heure de streaming (réseau + data center + terminal).',
      url: 'https://www.iea.org/commentaries/the-carbon-footprint-of-streaming-video-fact-checking-the-headlines' },
    { id: 'smartphone-charge', label: 'recharge complète de smartphone', labelPlural: 'recharges complètes de smartphone', basis: 'energy', joules: 54000,
      source: 'Batterie ≈ 12-15 Wh + pertes de charge : ≈ 15 Wh par recharge (ordre de grandeur courant).',
      url: 'https://www.connaissancedesenergies.org/questions-et-reponses-energies/recharger-son-smartphone-quotidiennement-coute-cher' },
    { id: 'kettle-litre', label: 'litre d’eau porté à ébullition', labelPlural: 'litres d’eau portés à ébullition', basis: 'energy', joules: 335000,
      source: 'Calcul : 4186 J/(kg·K) × 1 kg × 80 K (de 20 à 100 °C), sans pertes.' },
    { id: 'car-metre', label: 'mètre en voiture thermique', labelPlural: 'mètres en voiture thermique', basis: 'co2', gramsCo2: 0.218,
      source: 'ADEME, Base Empreinte / Impact CO2 : ≈ 218 g CO2eq/km pour une voiture thermique (construction incluse).',
      url: 'https://impactco2.fr/outils/transport' },
  ],
  carbonIntensities: [
    { id: 'fra-codecarbon', label: 'France (valeur CodeCarbon)', value: 41.44, year: 2025,
      source: 'CodeCarbon 3.3, global_energy_mix.json (Our World in Data)', url: 'https://github.com/mlco2/codecarbon' },
    { id: 'fra-rte-2024', label: 'France, production 2024 (RTE)', value: 21.7, year: 2024,
      source: 'RTE, Bilan électrique 2024', url: 'https://analysesetdonnees.rte-france.com/' },
    { id: 'eu-2025', label: 'Union européenne + CH, NO, UK (RTE)', value: 178, year: 2025,
      source: 'RTE, comparaison européenne', url: 'https://analysesetdonnees.rte-france.com/' },
    { id: 'world-codecarbon', label: 'Moyenne mondiale (valeur CodeCarbon)', value: 475,
      source: 'CodeCarbon carbon_intensity_per_source.json (AIE 2019)', url: 'https://github.com/mlco2/codecarbon' },
  ],
};

/* -------------------------------------------------------------------------- */
/* Écriture                                                                   */
/* -------------------------------------------------------------------------- */
mkdirSync(OUT, { recursive: true });
const write = (name, obj, pretty = true) => {
  const txt = pretty ? JSON.stringify(obj, null, 2) : JSON.stringify(obj);
  writeFileSync(join(OUT, name), txt + '\n');
  console.log(`  ${name.padEnd(20)} ${(txt.length / 1024).toFixed(1)} Ko`);
};
console.log(`écriture dans ${OUT}`);
write('results.json', baseResults('full', runs));
write('results-pairs.json', baseResults('pairs', pairRuns));
write('fields.json', fields, false);
write('training.json', training, false);
write('equivalents.json', equivalents);

// Récapitulatif
const fmt = (r) => {
  const jp = r.energy.jouleProfiler.totalJ.median, cc = r.energy.codecarbon.totalJ.median;
  return `${r.id.padEnd(28)} t=${r.durationS.median.toPrecision(3).padStart(8)} s  JP=${jp.toPrecision(3).padStart(8)} J  CC/JP=${(cc / jp).toFixed(2)}  err=${(r.validation.errorL2Rel * 100).toFixed(2)}%${r.validation.valid ? '' : '  INVALIDE'}`;
};
for (const r of pairRuns) console.log(fmt(r));
