/**
 * Validation à l'exécution (zod) des fichiers de /data/. Les types de
 * référence restent dans ./types.ts ; ces schémas sont volontairement
 * « lâches » (champs inconnus acceptés) pour qu'un ajout côté Python ne casse
 * pas le front, mais stricts sur ce que l'UI lit réellement.
 */
import { z } from 'zod';
import { ContractError } from './errors';
import type { EquivalentsFile, FieldsFile, ResultsFile, TrainingFile } from './types';

const num = z.number().refine(Number.isFinite, 'nombre fini attendu');

/**
 * Tableau de nombres validé par une simple boucle, sans copie : les champs
 * (fields.json) font ~200 000 valeurs et z.array(z.number()) recopierait
 * chacune (et allouerait une entrée par élément) pour un résultat identique.
 */
const numberArray = z.custom<number[]>(
  (v) => {
    if (!Array.isArray(v)) return false;
    for (let i = 0; i < v.length; i++) if (typeof v[i] !== 'number') return false;
    return true;
  },
  { message: 'tableau de nombres attendu' },
);

const stat = z.looseObject({
  median: num,
  min: num,
  max: num,
  values: z.array(num).optional(),
});

const algoId = z.enum(['algo1', 'algo2', 'algo3']);
const phase = z.enum(['solve', 'train', 'infer']);

const component = z.looseObject({
  netJ: stat,
  rawJ: stat.optional(),
  modeled: z.boolean().optional(),
});

const tool = z.looseObject({
  totalJ: stat,
  rawTotalJ: stat.optional(),
  idlePowerW: z.record(z.string(), num).optional(),
  components: z.record(z.string(), component).default({}),
  meanPowerW: num.optional(),
  co2G: stat,
});

const pinn = z.looseObject({
  hiddenLayers: z.array(z.number().int()),
  activation: z.string(),
  parameters: z.number(),
  iterations: z.number(),
  optimizer: z.string(),
  learningRate: z.number(),
  collocationPoints: z.number(),
  inferencePoints: z.number().optional(),
});

const run = z.looseObject({
  id: z.string().min(1),
  algo: algoId,
  variant: z.string().min(1),
  phase,
  params: z.looseObject({
    n: z.number().int().nullable(),
    nt: z.number().int().nullable(),
    dofs: z.number().nullable().optional(),
    pinn: pinn.nullable().optional(),
  }),
  repetitions: z.number().int(),
  loopCount: z.number(),
  durationS: stat,
  validation: z.looseObject({
    errorL2Rel: num,
    threshold: num,
    valid: z.boolean(),
    reason: z.string().optional(),
    isReference: z.boolean().optional(),
  }),
  energy: z.looseObject({
    codecarbon: tool.optional(),
    jouleProfiler: tool.optional(),
  }),
  trainingRunId: z.string().optional(),
  carbonIntensity: num.optional(),
  timestamp: z.string().optional(),
  notes: z.string().optional(),
});

export const resultsSchema = z.looseObject({
  schemaVersion: z.string(),
  meta: z.looseObject({
    generatedAt: z.string(),
    isMock: z.boolean(),
    generator: z.string(),
    notes: z.string().optional(),
  }),
  problem: z.looseObject({
    equation: z.literal('fisher-kpp'),
    domain: z.tuple([num, num, num, num]),
    D: num,
    rho: num,
    T: num,
    sigma: num,
    A: num,
    boundary: z.string(),
    reference: z.looseObject({
      algo: algoId,
      variant: z.string(),
      n: z.number(),
      nt: z.number(),
      controlPoints: z.number(),
    }),
    validityThreshold: num,
    sanity: z
      .looseObject({ maxU: num, radius: num, boundaryMaxU: num })
      .optional(),
  }),
  protocol: z.looseObject({
    repetitions: z.number(),
    aggregate: z.string(),
    threads: z.number(),
    seed: z.number(),
    idleSubtracted: z.boolean(),
    codecarbon: z.looseObject({
      version: z.string().optional(),
      measurePowerSecs: num,
      trackingMode: z.string(),
      offline: z.boolean(),
      countryIsoCode: z.string(),
      carbonIntensity: num,
      carbonIntensitySource: z.string(),
    }),
    jouleProfiler: z.looseObject({
      version: z.string().optional(),
      backend: z.string(),
      raplDomains: z.array(z.string()),
      tokenPattern: z.string().optional(),
    }),
    configMode: z.enum(['pairs', 'full']),
    grids: z.array(z.number()),
    timeSteps: z.array(z.number()),
  }),
  hardware: z.looseObject({
    cpuModel: z.string(),
    physicalCores: z.number(),
    logicalCpus: z.number(),
    ramGb: z.number(),
    os: z.string(),
    gpu: z.string().nullable(),
  }),
  algorithms: z.array(
    z.looseObject({
      id: algoId,
      name: z.string(),
      method: z.string(),
      variants: z.array(
        z.looseObject({
          id: z.string(),
          label: z.string(),
          role: z.string(),
          description: z.string().optional(),
        }),
      ),
    }),
  ),
  runs: z.array(run),
  files: z
    .looseObject({
      fields: z.string().optional(),
      training: z.string().optional(),
      equivalents: z.string().optional(),
    })
    .optional(),
});

export const fieldsSchema = z.looseObject({
  schemaVersion: z.string(),
  series: z.array(
    z.looseObject({
      id: z.string(),
      runId: z.string().optional(),
      algo: algoId,
      variant: z.string(),
      label: z.string(),
      role: z.enum(['reference', 'run']),
      size: z.number().int().min(2),
      errorL2Rel: num.optional(),
      frames: z.array(z.looseObject({ t: num, max: num, data: numberArray })),
    }),
  ),
});

export const trainingSchema = z.looseObject({
  schemaVersion: z.string(),
  curves: z.array(
    z.looseObject({
      runId: z.string(),
      variant: z.string(),
      label: z.string(),
      energyTool: z.enum(['codecarbon', 'jouleProfiler']),
      points: z.array(
        z.looseObject({ iter: num, loss: num, timeS: num, energyJ: num, errorL2Rel: num.optional() }),
      ),
    }),
  ),
});

export const equivalentsSchema = z.looseObject({
  schemaVersion: z.string(),
  equivalents: z.array(
    z.looseObject({
      id: z.string(),
      label: z.string(),
      labelPlural: z.string(),
      basis: z.enum(['energy', 'co2']),
      joules: num.optional(),
      gramsCo2: num.optional(),
      source: z.string(),
      url: z.string().optional(),
    }),
  ),
  carbonIntensities: z.array(
    z.looseObject({
      id: z.string(),
      label: z.string(),
      value: num,
      year: z.number().optional(),
      source: z.string(),
      url: z.string().optional(),
    }),
  ),
});

function parseWith<T>(schema: z.ZodType, file: string, raw: unknown): T {
  const res = schema.safeParse(raw);
  if (!res.success) {
    const issues = res.error.issues
      .slice(0, 12)
      .map((i) => `${i.path.join('.') || '(racine)'} : ${i.message}`);
    throw new ContractError(file, issues);
  }
  return res.data as T;
}

export const parseResults = (raw: unknown, file = 'results.json') => parseWith<ResultsFile>(resultsSchema, file, raw);
export const parseFields = (raw: unknown, file = 'fields.json') => parseWith<FieldsFile>(fieldsSchema, file, raw);
export const parseTraining = (raw: unknown, file = 'training.json') => parseWith<TrainingFile>(trainingSchema, file, raw);
export const parseEquivalents = (raw: unknown, file = 'equivalents.json') =>
  parseWith<EquivalentsFile>(equivalentsSchema, file, raw);

export { ContractError };
