import { createRng, type Rng } from './rng';
import type { Ask, Context, Decide, Model, PayoffTable, Rules, StrategySource } from './types';

/** Matches played for a pair whose result depends on chance, unless the model says otherwise. */
const SAMPLES = 80;

export class StrategyError extends Error {
  constructor(
    readonly strategyId: string,
    message: string,
  ) {
    super(message);
  }
}

const describe = (error: unknown) =>
  error instanceof Error ? `${error.name}: ${error.message}` : String(error);

export function compile(source: Pick<StrategySource, 'id' | 'code'>): Decide {
  let decide: unknown;
  try {
    decide = new Function(
      `"use strict";\n${source.code}\n;return typeof decide === "function" ? decide : undefined;`,
    )();
  } catch (error) {
    throw new StrategyError(source.id, describe(error));
  }
  if (typeof decide !== 'function') {
    throw new StrategyError(source.id, 'Define a function named decide(ctx).');
  }
  return decide as Decide;
}

function show(value: unknown): string {
  return typeof value === 'string' ? `"${value}"` : String(value);
}

function createAsk(id: string, decide: Decide, moves: string[], mistakes: number, rng: Rng): Ask {
  return (ctx: Context) => {
    const turn = ctx.turn;
    let move: unknown;
    try {
      move = decide(ctx);
    } catch (error) {
      throw new StrategyError(id, `Turn ${turn}: ${describe(error)}`);
    }
    if (typeof move !== 'string' || !moves.includes(move)) {
      const allowed = moves.map((m) => `"${m}"`).join(', ');
      throw new StrategyError(id, `Turn ${turn}: returned ${show(move)}. Allowed: ${allowed}.`);
    }
    if (mistakes > 0 && rng() < mistakes) {
      const others = moves.filter((m) => m !== move);
      return others[Math.floor(rng() * others.length)];
    }
    return move;
  };
}

export interface Match {
  /** Moves in the order they were made. player is 0 or 1. */
  moves: { player: 0 | 1; turn: number; move: string }[];
  payoff: [number, number];
}

/** Plays one match and keeps every move. */
export function playMatch(model: Model, { strategies, rules, mistakes, seed }: TableRequest): Match {
  const rng = createRng(seed);
  const moves: Match['moves'] = [];
  const [a, b] = strategies.map((s, i): Ask => {
    const ask = createAsk(s.id, compile(s), model.sides[s.side].moves, mistakes, rng);
    return (ctx) => {
      const move = ask(ctx);
      moves.push({ player: i as 0 | 1, turn: ctx.turn, move });
      return move;
    };
  });
  return { moves, payoff: model.play(a, b, Object.freeze({ ...rules }), rng) };
}

export interface TableRequest {
  strategies: StrategySource[];
  rules: Rules;
  mistakes: number;
  seed: number;
}

/** Plays every pair and returns the average payoffs. */
export function buildTable(
  model: Model,
  { strategies, rules, mistakes, seed }: TableRequest,
  onPair: (a: string, b: string) => void = () => {},
): PayoffTable {
  const rng = createRng(seed);
  const fixedRules = Object.freeze({ ...rules }); // strategies may read but not rewrite them
  const asks = strategies.map((s) => {
    onPair(s.id, s.id);
    return createAsk(s.id, compile(s), model.sides[s.side].moves, mistakes, rng);
  });
  const twoSided = model.sides.length === 2;
  const index = strategies.map((_, i) => i);
  const left = index.filter((i) => strategies[i].side === 0);
  const right = twoSided ? index.filter((i) => strategies[i].side === 1) : left;
  const rows = left.map(() => right.map(() => 0));
  const cols = right.map(() => left.map(() => 0));
  const errors = left.map(() => right.map(() => 0));
  const samples = model.samples ?? SAMPLES;

  left.forEach((a, i) => {
    right.forEach((b, j) => {
      if (!twoSided && j < i) return;
      onPair(strategies[a].id, strategies[b].id);
      let sumA = 0;
      let sumB = 0;
      let squaresA = 0;
      let squaresB = 0;
      let played = 0;
      do {
        const before = rng.draws;
        let [pa, pb] = model.play(asks[a], asks[b], fixedRules, rng);
        if (model.seats) {
          const [qb, qa] = model.play(asks[b], asks[a], fixedRules, rng);
          pa = (pa + qa) / 2;
          pb = (pb + qb) / 2;
        }
        sumA += pa;
        sumB += pb;
        squaresA += pa * pa;
        squaresB += pb * pb;
        played++;
        if (rng.draws === before) break;
      } while (played < samples);
      const error = (sum: number, squares: number) =>
        Math.sqrt(Math.max(0, squares / played - (sum / played) ** 2) / played);
      errors[i][j] = played > 1 ? error(sumA, squaresA) : 0;
      if (!twoSided) errors[j][i] = played > 1 ? error(sumB, squaresB) : 0;
      if (!twoSided && i === j) sumA = sumB = (sumA + sumB) / 2;
      rows[i][j] = sumA / played;
      cols[j][i] = sumB / played;
      if (!twoSided) {
        rows[j][i] = sumB / played;
        cols[i][j] = sumA / played;
      }
    });
  });
  return { rows, cols, errors };
}
