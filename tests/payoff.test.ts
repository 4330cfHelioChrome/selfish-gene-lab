import { describe, expect, it } from 'vitest';
import { defaultRules, getModel, MODELS } from '../src/engine/models';
import { buildTable, playMatch, StrategyError } from '../src/engine/payoff';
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

describe('newer strategies', () => {
  it('Bourgeois never fights itself, and Hawks cannot invade it', () => {
    const { rows } = table('hawk-dove', ['bourgeois', 'hawk', 'dove']);
    expect(rows[0]).toEqual([25, -12.5, 32.5]);
    expect(rows[1][0]).toBe(12.5);
  });
  it('the longer wait wins in a War of Attrition and both pay', () => {
    const { rows } = table('attrition', ['quitter', 'wait-15', 'wait-30']);
    expect(rows).toEqual([
      [25, 0, 0],
      [50, 10, -15],
      [50, 35, -5],
    ]);
  });
  it('a Deceiver is accepted by Coy females and leaves them the work', () => {
    const { rows, cols } = table('sexes', ['coy', 'deceiver']);
    expect([rows[0][0], cols[0][0]]).toEqual([-8, 12]);
  });
  it('Pavlov and Gradual make peace with Tit for Tat', () => {
    expect(table('dilemma', ['pavlov', 'gradual', 'tft']).rows.flat()).toEqual(new Array(9).fill(3));
  });
  it('Gradual punishes the nth defection n times', () => {
    const model = getModel('dilemma')!;
    const code = 'function decide(ctx) { return [1, 6].includes(ctx.turn) ? "defect" : "cooperate"; }';
    const gradual = model.strategies.find((s) => s.id === 'gradual')!;
    const rules = { ...defaultRules(model), rounds: 11 };
    const { moves } = playMatch(model, { strategies: [gradual, custom(code)], rules, mistakes: 0, seed: 1 });
    const mine = moves.filter((m) => m.player === 0).map((m) => (m.move === 'defect' ? 'D' : 'C'));
    expect(mine.join('')).toBe('CDCCCCDDCCC');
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
