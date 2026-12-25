import { describe, expect, it } from 'vitest';
import { defaultRules, getModel, MODELS } from '../src/engine/models';
import { buildTable, StrategyError } from '../src/engine/payoff';
import type { StrategySource } from '../src/engine/types';

const table = (modelId: string, ids: string[], extra: StrategySource[] = [], mistakes = 0) => {
  const model = getModel(modelId)!;
  const strategies = ids.map((id) => [...model.strategies, ...extra].find((s) => s.id === id)!);
  return buildTable(model, { strategies, rules: defaultRules(model), mistakes, seed: 1 });
};
const custom = (code: string): StrategySource => ({ id: 'c-x', name: 'X', side: 0, blurb: '', code });
const failure = (code: string) => {
  try {
    table('hawk-dove', ['c-x', 'dove'], [custom(code)]);
  } catch (e) {
    expect(e).toBeInstanceOf(StrategyError);
    expect((e as StrategyError).strategyId).toBe('c-x');
    return (e as Error).message;
  }
  throw new Error('expected a StrategyError');
};

describe('payoffs from the book', () => {
  it('Hawk-Dove', () => {
    expect(table('hawk-dove', ['hawk', 'dove']).rows).toEqual([
      [-25, 50],
      [0, 15],
    ]);
  });
  it('Retaliator fights Hawks, tolerates Doves, sees off Bullies', () => {
    const { rows } = table('hawk-dove', ['retaliator', 'hawk', 'dove', 'bully']);
    expect(rows[0]).toEqual([15, -25, 15, 50]);
    expect(rows[3]).toEqual([0, 0, 50, 0]);
  });
  it('Battle of the Sexes', () => {
    const { rows, cols } = table('sexes', ['coy', 'fast', 'faithful', 'philanderer']);
    expect(rows).toEqual([
      [2, 0],
      [5, -5],
    ]);
    expect(cols).toEqual([
      [2, 5],
      [0, 15],
    ]);
  });
  it('Tit for Tat loses only the first round to Always Defect', () => {
    const { rows } = table('dilemma', ['tft', 'all-d']);
    expect(rows[0]).toEqual([3, 49 / 50]);
    expect(rows[1]).toEqual([54 / 50, 1]);
  });
});

describe('custom code', () => {
  it('explains what went wrong', () => {
    expect(failure('function decide() { return "atack"; }')).toBe(
      'Turn 1: returned "atack". Allowed: "display", "escalate", "retreat".',
    );
    expect(failure('const x = 1;')).toBe('Define a function named decide(ctx).');
    expect(failure('function decide( {')).toMatch(/^SyntaxError/);
    expect(failure('function decide(ctx) { return ctx.nope.length; }')).toMatch(/^Turn 1: TypeError/);
  });
  it('cannot rewrite the payoffs', () => {
    expect(failure('function decide(ctx) { ctx.rules.win = 1e9; return "display"; }')).toMatch(/TypeError/);
  });
  it('gives the same table for the same seed', () => {
    expect(table('dilemma', ['random', 'tft'], [], 0.1)).toEqual(table('dilemma', ['random', 'tft'], [], 0.1));
  });
  it('every template and scenario works', () => {
    for (const model of MODELS) {
      const mine = model.template.map((code, side) => ({ ...custom(code), id: `c-${side}`, side }));
      buildTable(model, { strategies: [...model.strategies, ...mine], rules: defaultRules(model), mistakes: 0.1, seed: 2 });
      for (const s of model.scenarios)
        for (const id of Object.keys(s.mix)) expect(model.strategies.some((x) => x.id === id)).toBe(true);
    }
  });
});
