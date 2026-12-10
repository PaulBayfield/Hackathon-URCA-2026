/**
 * Vraies mesures (dossier results/ à la racine, écrit par src/algos/export_front.py) :
 * elles doivent passer les mêmes parseurs que le front. Sauté si le dossier est vide.
 */
import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { parseEquivalents, parseFields, parseResults, parseTraining } from '../schema';
import { checkConsistency, configSpace, referenceRun } from '../selectors';

const dir = new URL('../../../../../results/', import.meta.url);
const read = (f: string) => JSON.parse(readFileSync(new URL(f, dir), 'utf8'));
const has = (f: string) => existsSync(new URL(f, dir));

describe.skipIf(!has('results.json'))('results/ (vraies mesures)', () => {
  it('results.json respecte le contrat', () => {
    const r = parseResults(read('results.json'));
    expect(r.meta.isMock).toBe(false);
    expect(checkConsistency(r)).toEqual([]);
    expect(referenceRun(r)?.id).toBe('algo1-lu-n128-nt400');
    expect(configSpace(r).largest).toEqual({ n: 128, nt: 400 });
  });
  it('fichiers optionnels', () => {
    if (has('fields.json')) parseFields(read('fields.json'));
    if (has('training.json')) parseTraining(read('training.json'));
    if (has('equivalents.json')) parseEquivalents(read('equivalents.json'));
  });
});
