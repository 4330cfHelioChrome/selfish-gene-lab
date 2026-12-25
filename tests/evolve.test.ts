import { expect, it } from 'vitest';
import { balance, trend, verdicts } from '../src/engine/analysis';
import { createPopulation, step } from '../src/engine/evolve';
import { defaultRules, getModel } from '../src/engine/models';
import { buildTable } from '../src/engine/payoff';
import { DEFAULT_ENV, type Environment } from '../src/engine/types';

function run(modelId: string, mix: Record<string, number>, env: Partial<Environment>, generations: number) {
  const model = getModel(modelId)!;
  const full = { ...DEFAULT_ENV, ...env };
  const strategies = model.strategies.filter((s) => s.id in mix);
  const table = buildTable(model, { strategies, rules: defaultRules(model), mistakes: 0, seed: 1 });
  const weights = model.sides.map((_, side) => strategies.filter((s) => s.side === side).map((s) => mix[s.id]));
  const pop = createPopulation(weights, full);
  const history = [pop.sides.map((s) => s.shares)];
  for (let i = 0; i < generations; i++) {
    step(pop, table, full);
    history.push(pop.sides.map((s) => s.shares));
  }
  return { pop, table, history, model };
}
const still = { chance: false, mutation: 0 };

it('Hawks settle at 7/12 from either side', () => {
  for (const mix of [{ hawk: 1, dove: 99 }, { hawk: 99, dove: 1 }]) {
    const { pop, history, table } = run('hawk-dove', mix, still, 400);
    expect(pop.sides[0].shares[0]).toBeCloseTo(7 / 12, 4);
    expect(balance(table, false)!.first[0]).toBeCloseTo(7 / 12, 9);
    expect(trend(history.map((h) => h[0])).kind).toBe('settled');
  }
});

it('chance keeps Hawks near 7/12 on average', () => {
  const { history } = run('hawk-dove', { hawk: 50, dove: 50 }, {}, 2000);
  const late = history.slice(200).map((h) => h[0][0]);
  expect(Math.abs(late.reduce((a, b) => a + b, 0) / late.length - 7 / 12)).toBeLessThan(0.03);
});

it('the sexes circle around 5/6 coy and 5/8 faithful without escaping', () => {
  const mix = { coy: 50, fast: 50, faithful: 50, philanderer: 50 };
  const { table, history } = run('sexes', mix, still, 4000);
  const b = balance(table, true)!;
  expect(b.kind).toBe('cycle');
  expect(b.first[0]).toBeCloseTo(5 / 6, 9);
  expect(b.first[1]).toBeCloseTo(5 / 8, 9);
  const coy = history.map((h) => h[0][0]);
  expect(Math.min(...coy.slice(-2000))).toBeGreaterThan(0.3);
  expect(Math.max(...coy.slice(-2000))).toBeLessThan(0.995);
});

it('Grudgers need a critical number to beat Cheats, and kin meetings lower it', () => {
  const end = (grudger: number, kin = 0) =>
    run('altruism', { cheat: 100 - grudger, grudger }, { ...still, kin }, 600).pop.sides[0].shares[1];
  expect(end(10)).toBeLessThan(0.01);
  expect(end(40)).toBeGreaterThan(0.99);
  expect(end(10, 0.25)).toBeGreaterThan(0.99);
});

it('recognises stable, tied and invaded strategies', () => {
  const kinds = (id: string, mix: Record<string, number>) => verdicts(run(id, mix, still, 0).table).map((v) => v.kind);
  expect(kinds('hawk-dove', { hawk: 1, dove: 1 })).toEqual(['invaded', 'invaded']);
  expect(kinds('hawk-dove', { hawk: 1, dove: 1, retaliator: 1 })).toEqual(['invaded', 'invaded', 'tied']);
  expect(kinds('dilemma', { tft: 1, 'all-d': 1 })).toEqual(['stable', 'stable']);
});

it('keeps every individual on a grid and in small populations', () => {
  for (const env of [{ structure: 'grid' as const }, { structure: 'grid' as const, chance: false }, {}]) {
    const { pop } = run('dilemma', { tft: 1, 'all-d': 1, 'all-c': 1 }, { size: 10, ...env }, 50);
    expect(pop.sides[0].cells.length).toBe(100);
    expect(pop.sides[0].shares.reduce((a, b) => a + b)).toBeCloseTo(1, 9);
    const counted = [...pop.sides[0].cells].filter((c) => c === 0).length / 100;
    expect(counted).toBeCloseTo(pop.sides[0].shares[0], 9);
  }
});

it('treats an all-zero mix as equal shares', () => {
  expect(run('hawk-dove', { hawk: 0, dove: 0 }, still, 0).pop.sides[0].shares).toEqual([0.5, 0.5]);
});

it('cooperators survive among neighbours but not among strangers', () => {
  const rows = [
    [3, 0],
    [4, 0.5],
  ];
  const end = (structure: 'grid' | 'mixed') => {
    const env = { ...DEFAULT_ENV, ...still, structure, size: 50 };
    const pop = createPopulation([[70, 30]], env);
    for (let i = 0; i < 200; i++) step(pop, { rows, cols: rows, exact: true }, env);
    return pop.sides[0].shares[0];
  };
  expect(end('grid')).toBeGreaterThan(0.8);
  expect(end('mixed')).toBeLessThan(0.01);
});
