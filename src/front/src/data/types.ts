/**
 * Contrat de données entre les algorithmes (Python) et le front.
 *
 * Le front lit à l'exécution les fichiers JSON servis sous `/data/`
 * (dossier monté en volume dans nginx). Point d'entrée : `/data/results.json`.
 *
 * Fichiers :
 *   results.json      -> ResultsFile      (obligatoire)
 *   fields.json       -> FieldsFile       (optionnel, cartes de u(x,y,t))
 *   training.json     -> TrainingFile     (optionnel, courbes d'entraînement PINN)
 *   equivalents.json  -> EquivalentsFile  (optionnel, équivalences du quotidien)
 *   schema.json       -> JSON Schema de tous ces fichiers ($defs)
 *
 * Conventions :
 *   - Énergies en joules (J), NETTES = consommation au repos soustraite,
 *     ramenées à UNE exécution du calcul (mesure totale / loopCount).
 *     1 kWh = 3.6e6 J (voir J_PER_KWH). Le front convertit pour l'affichage.
 *   - Durées en secondes, puissances en watts, CO2 en grammes CO2eq.
 *   - Chaque grandeur répétée (5 répétitions) est un `Stat` (médiane/min/max).
 *   - L'erreur L2 relative n'est QU'UN CONTRÔLE DE JUSTESSE (seuil 5 %) :
 *     un run invalide est signalé et exclu des comparaisons d'énergie.
 *     Ce n'est jamais un axe à optimiser.
 */

export const SCHEMA_VERSION = '1.0.0' as const;
export const J_PER_KWH = 3_600_000;
export const DEFAULT_VALIDITY_THRESHOLD = 0.05;

/* ------------------------------------------------------------------ */
/* Briques de base                                                     */
/* ------------------------------------------------------------------ */

/** Statistique sur les répétitions (on rapporte la médiane). */
export interface Stat {
  median: number;
  min: number;
  max: number;
  /** Valeurs brutes des répétitions (optionnel, ordre chronologique). */
  values?: number[];
}

export type AlgoId = 'algo1' | 'algo2' | 'algo3';

/**
 * algo1 : 'naive' (résolution complète à chaque pas) | 'lu' (LU factorisée une fois)
 * algo2 : 'consistent' (masse consistante) | 'lumped' (masse lumpée)
 * algo3 : taille du réseau, ex. 'small' | 'large'
 */
export type VariantId = 'naive' | 'lu' | 'consistent' | 'lumped' | 'small' | 'large' | (string & {});

/** Phase mesurée : calcul complet (algos 1-2), entraînement ou inférence (algo 3). */
export type RunPhase = 'solve' | 'train' | 'infer';

export type MeasurementToolId = 'codecarbon' | 'jouleProfiler';

/**
 * Composantes d'énergie.
 * CodeCarbon : cpu, ram (modélisée, pas mesurée), gpu.
 * Joule Profiler (RAPL) : package, core, uncore, dram, psys.
 * ATTENTION : core et uncore sont INCLUS dans package ; psys (plateforme)
 * englobe tout. Ne jamais les additionner : le total Joule = package + dram.
 */
export type ComponentId =
  | 'cpu' | 'ram' | 'gpu'
  | 'package' | 'core' | 'uncore' | 'dram' | 'psys';

/* ------------------------------------------------------------------ */
/* results.json                                                        */
/* ------------------------------------------------------------------ */

export interface ResultsFile {
  schemaVersion: string;
  meta: Meta;
  problem: Problem;
  protocol: Protocol;
  hardware: Hardware;
  /** Catalogue des algorithmes et variantes (libellés FR, rôles). */
  algorithms: AlgorithmInfo[];
  runs: Run[];
  /** Fichiers annexes, chemins relatifs à /data/. Absents = pas de données. */
  files?: {
    fields?: string;
    training?: string;
    equivalents?: string;
  };
}

export interface Meta {
  /** ISO 8601. */
  generatedAt: string;
  /** true pour le jeu de données fictif : le front affiche un bandeau. */
  isMock: boolean;
  generator: string;
  notes?: string;
}

export interface Problem {
  equation: 'fisher-kpp';
  domain: [number, number, number, number]; // [xmin, xmax, ymin, ymax]
  D: number;      // 0.002
  rho: number;    // 1.0
  T: number;      // 4.0
  sigma: number;  // 0.08
  A: number;      // 0.5
  boundary: 'dirichlet-0';
  reference: {
    algo: AlgoId;
    variant: VariantId;
    n: number;    // 128
    nt: number;   // 400
    /** Points de contrôle par côté : 129 (x = i/128, y = j/128). */
    controlPoints: number;
  };
  /** Seuil de validité de l'erreur L2 relative à t = T (0.05). */
  validityThreshold: number;
  /** Faits de contrôle de la solution de référence (affichage pédagogique). */
  sanity?: {
    maxU: number;           // ≈ 0.87
    radius: number;         // rayon de {u > 0.5} ≈ 0.26
    /** max u sur le premier anneau de nœuds intérieurs (x ou y = h) ; le bord lui-même vaut 0. */
    boundaryMaxU: number;
  };
}

export interface Protocol {
  repetitions: number;           // 5
  aggregate: 'median';
  threads: number;               // 4
  seed: number;                  // 0
  /** Consommation au repos soustraite des énergies publiées. */
  idleSubtracted: boolean;
  codecarbon: {
    version?: string;
    measurePowerSecs: number;    // 1
    trackingMode: 'machine' | 'process';
    offline: boolean;
    countryIsoCode: string;      // 'FRA'
    /** gCO2eq/kWh utilisé pour convertir l'énergie en CO2. */
    carbonIntensity: number;     // 41.44 (CodeCarbon 3.x, FRA)
    carbonIntensitySource: string;
  };
  jouleProfiler: {
    version?: string;
    backend: 'perf' | 'powercap';
    /** Domaines RAPL disponibles sur la machine, ex. ["PACKAGE-0","CORE-0",...]. */
    raplDomains: string[];
    tokenPattern?: string;
  };
  /** 'pairs' = (32,100),(64,200),(128,400) ; 'full' = les 9 combinaisons. */
  configMode: 'pairs' | 'full';
  grids: number[];       // [32, 64, 128]
  timeSteps: number[];   // [100, 200, 400]
}

export interface Hardware {
  hostname?: string;
  cpuModel: string;
  physicalCores: number;
  logicalCpus: number;
  ramGb: number;
  os: string;
  pythonVersion?: string;
  gpu: null | string; // null : mesures CPU uniquement
}

export interface AlgorithmInfo {
  id: AlgoId;
  /** Libellé court, ex. "Différences finies". */
  name: string;
  /** Description d'une ligne, en français. */
  method: string;
  variants: VariantInfo[];
}

export interface VariantInfo {
  id: VariantId;
  label: string;
  /** baseline = version de référence ; optimized = variante moins coûteuse ; size = taille de réseau. */
  role: 'baseline' | 'optimized' | 'size';
  description?: string;
}

export interface PinnParams {
  /** Couches cachées, ex. [32, 32, 32]. Entrées (x, y, t), sortie u. */
  hiddenLayers: number[];
  activation: string;      // 'tanh'
  parameters: number;      // nombre de poids entraînables
  iterations: number;      // itérations d'entraînement (fixe)
  optimizer: string;       // 'Adam'
  learningRate: number;
  collocationPoints: number;
  /** Points d'inférence (129*129 = 16641). */
  inferencePoints?: number;
}

export interface RunParams {
  /** Intervalles par côté (algos 1-2) ; null pour le PINN. */
  n: number | null;
  /** Nombre de pas de temps (algos 1-2) ; null pour le PINN. */
  nt: number | null;
  /** Degrés de liberté (inconnues), informatif. */
  dofs?: number | null;
  pinn?: PinnParams | null;
}

export interface Validation {
  /** ||u - u_ref||_2 / ||u_ref||_2 à t = T, sur les 129x129 points de contrôle. */
  errorL2Rel: number;
  threshold: number;
  /** errorL2Rel < threshold. Un run non valide est exclu des comparaisons. */
  valid: boolean;
  /** Explication si invalide (ex. "PINN sous-entraîné"). */
  reason?: string;
  /** true pour le run qui définit u_ref (erreur nulle par construction). */
  isReference?: boolean;
}

/** Énergie d'un composant, en joules par exécution. */
export interface ComponentEnergy {
  /** Énergie nette (repos soustrait). */
  netJ: Stat;
  /** Énergie brute mesurée (optionnelle). */
  rawJ?: Stat;
  /** true si la valeur est modélisée et non mesurée (RAM CodeCarbon). */
  modeled?: boolean;
}

export interface ToolMeasurement {
  /** Énergie totale nette par exécution (J). CodeCarbon : cpu+ram+gpu ; Joule : package+dram. */
  totalJ: Stat;
  /** Énergie totale brute par exécution (J), avant soustraction du repos. */
  rawTotalJ?: Stat;
  /** Puissance au repos soustraite (W), par composant. */
  idlePowerW?: Partial<Record<ComponentId, number>>;
  components: Partial<Record<ComponentId, ComponentEnergy>>;
  /** Puissance moyenne nette (W) = totalJ.median / durationS.median. */
  meanPowerW?: number;
  /** Émissions (g CO2eq) = totalJ / 3.6e6 * carbonIntensity. */
  co2G: Stat;
}

export interface Run {
  /** Identifiant stable, ex. "algo1-lu-n64-nt200", "algo3-small-train-it5000". */
  id: string;
  algo: AlgoId;
  variant: VariantId;
  phase: RunPhase;
  params: RunParams;
  repetitions: number;
  /** Exécutions bouclées par mesure (calculs courts). Les valeurs sont ramenées à 1 exécution. */
  loopCount: number;
  /** Durée d'UNE exécution (s). */
  durationS: Stat;
  validation: Validation;
  energy: Partial<Record<MeasurementToolId, ToolMeasurement>>;
  /** Pour une inférence PINN : id du run d'entraînement correspondant. */
  trainingRunId?: string;
  /** Surcharge locale de l'intensité carbone (gCO2eq/kWh), sinon protocol.codecarbon.carbonIntensity. */
  carbonIntensity?: number;
  timestamp?: string;
  notes?: string;
}

/* ------------------------------------------------------------------ */
/* fields.json : instantanés de u(x, y, t)                             */
/* ------------------------------------------------------------------ */

export interface FieldsFile {
  schemaVersion: string;
  series: FieldSeries[];
}

export interface FieldSeries {
  /** ex. "reference", "algo1-lu-n32-nt100". */
  id: string;
  /** Run associé dans results.json (si applicable). */
  runId?: string;
  algo: AlgoId;
  variant: VariantId;
  label: string;
  role: 'reference' | 'run';
  /** Points par côté (ex. 65 → x = i/64). Grille régulière sur [0,1]^2, bords inclus. */
  size: number;
  /** Erreur L2 relative au temps final (copie informative). */
  errorL2Rel?: number;
  frames: FieldFrame[];
}

export interface FieldFrame {
  t: number;
  /** max de u sur la frame (pour l'échelle de couleur). */
  max: number;
  /**
   * size*size valeurs, ligne par ligne : data[j*size + i] = u(x_i, y_j),
   * x_i = i/(size-1), y_j = j/(size-1) ; j = 0 en bas (y = 0).
   */
  data: number[];
}

/* ------------------------------------------------------------------ */
/* training.json : courbes d'entraînement PINN                         */
/* ------------------------------------------------------------------ */

export interface TrainingFile {
  schemaVersion: string;
  curves: TrainingCurve[];
}

export interface TrainingCurve {
  runId: string;
  variant: VariantId;
  label: string;
  /** Outil qui a fourni l'énergie cumulée. */
  energyTool: MeasurementToolId;
  points: TrainingPoint[];
}

export interface TrainingPoint {
  iter: number;
  /** Perte totale (résidu EDP ; bord/CI imposés exactement). */
  loss: number;
  /** Temps cumulé depuis le début de l'entraînement (s). */
  timeS: number;
  /** Énergie nette cumulée (J). */
  energyJ: number;
  /** Erreur L2 relative à t = T, si évaluée à cette itération. */
  errorL2Rel?: number;
}

/* ------------------------------------------------------------------ */
/* equivalents.json : ordres de grandeur du quotidien                  */
/* ------------------------------------------------------------------ */

export interface EquivalentsFile {
  schemaVersion: string;
  equivalents: Equivalent[];
  carbonIntensities: CarbonIntensityRef[];
}

export interface Equivalent {
  id: string;
  /** Libellé au singulier, ex. "recharge de smartphone". */
  label: string;
  /** Libellé au pluriel. */
  labelPlural: string;
  /**
   * 'energy' : 1 unité = `joules` J ; 'co2' : 1 unité = `gramsCo2` g CO2eq.
   * Les équivalents en énergie ne dépendent pas du mix électrique.
   */
  basis: 'energy' | 'co2';
  joules?: number;
  gramsCo2?: number;
  source: string;
  url?: string;
}

export interface CarbonIntensityRef {
  id: string;
  label: string;
  /** gCO2eq/kWh */
  value: number;
  year?: number;
  source: string;
  url?: string;
}
