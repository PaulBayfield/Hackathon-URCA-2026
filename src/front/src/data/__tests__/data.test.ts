import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { formatCO2, formatEnergy, formatKWhSci, formatPercent, formatRatio, formatDuration } from '../format';
import { breakEven, configSpace, excludedRuns, findRun, speedup, median, isComparable } from '../selectors';
import { parseResults } from '../schema';

const load = (f: string) => parseResults(JSON.parse(readFileSync(new URL(`../../../public/data/${f}`, import.meta.url), 'utf8')));

describe('format fr-FR', () => {
  it('énergie en Wh avec préfixe', () => {
    expect(formatEnergy(0.12)).toBe('33,3 µWh');
    expect(formatEnergy(3600)).toBe('1 Wh');
    expect(formatKWhSci(11.9)).toBe('3,3 × 10⁻⁶ kWh');
  });
  it('CO2, %, ratio, durée', () => {
    expect(formatCO2(0.00019)).toBe('190 µg CO₂e');
    expect(formatPercent(0.0166)).toBe('1,7 %');
    expect(formatRatio(25.34)).toBe('×25,3');
    expect(formatDuration(0.011)).toBe('11 ms');
  });
});

describe('sélecteurs', () => {
  it('médiane', () => expect(median([3, 1, 2, 10, 4])).toBe(3));
  it('détecte 9 combinaisons ou 3 couples', () => {
    expect(configSpace(load('results.json')).mode).toBe('full');
    const pairs = configSpace(load('results-pairs.json'));
    expect(pairs.mode).toBe('pairs');
    expect(pairs.largest).toEqual({ n: 128, nt: 400 });
  });
  it('exclut le PINN sous-entraîné', () => {
    const r = load('results.json');
    const ex = excludedRuns(r).map((x) => x.id);
    expect(ex).toContain('algo3-small-train-it500');
    expect(ex.every((id) => !isComparable(r.runs.find((x) => x.id === id)!))).toBe(true);
  });
  it('speedup naïf/LU et point de bascule', () => {
    const r = load('results.json');
    const naive = findRun(r, { algo: 'algo1', variant: 'naive', n: 128, nt: 400 })!;
    const lu = findRun(r, { algo: 'algo1', variant: 'lu', n: 128, nt: 400 })!;
    expect(speedup(naive, lu)!).toBeGreaterThan(10);
    expect(breakEven(3000, 0.1, 10)).toBe(304);
    expect(breakEven(3000, 10, 5)).toBe(Infinity);
  });
});
