import { createRng, type Rng } from './rng';
import type { Environment, PayoffTable } from './types';

export interface Side {
  /** Share of each strategy, adding up to 1. */
  shares: number[];
  /** Strategy index of every individual. Positions matter only on a grid. */
  cells: Uint8Array;
  /** Average payoff in the generation that has just met. */
  payoff: number;
}

export interface Population {
  generation: number;
  sides: Side[];
  rng: Rng;
}

/** Turns weights into shares. All zeros become equal shares. */
export function normalise(weights: number[]): number[] {
  const total = weights.reduce((a, b) => a + b, 0);
  return weights.map((w) => (total > 0 ? w / total : 1 / weights.length));
}

/** Whole numbers that add up to n and match the shares as closely as possible. */
function toCounts(shares: number[], n: number): number[] {
  const counts = shares.map((s) => Math.floor(s * n + 1e-9));
  const order = shares
    .map((s, i) => ({ i, rest: s * n - counts[i] }))
    .sort((a, b) => b.rest - a.rest);
  let missing = n - counts.reduce((a, b) => a + b, 0);
  for (let k = 0; missing > 0; k++, missing--) counts[order[k % order.length].i]++;
  return counts;
}

function pick(weights: number[], rng: Rng): number {
  let left = rng() * weights.reduce((a, b) => a + b, 0);
  for (let i = 0; i < weights.length - 1; i++) {
    left -= weights[i];
    if (left < 0) return i;
  }
  return weights.length - 1;
}

function countCells(cells: Uint8Array, k: number): number[] {
  const counts = new Array<number>(k).fill(0);
  for (const c of cells) counts[c]++;
  return counts;
}

function shuffle(cells: Uint8Array, rng: Rng) {
  for (let i = cells.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [cells[i], cells[j]] = [cells[j], cells[i]];
  }
}

export function createPopulation(weights: number[][], env: Environment): Population {
  const rng = createRng(env.seed);
  const n = env.size * env.size;
  const sides = weights.map((w) => {
    const shares = normalise(w);
    const cells = new Uint8Array(n);
    let at = 0;
    toCounts(shares, n).forEach((count, i) => {
      cells.fill(i, at, at + count);
      at += count;
    });
    shuffle(cells, rng);
    return { shares, cells, payoff: NaN };
  });
  return { generation: 0, sides, rng };
}

export function spread(rows: number[][]): number {
  const all = rows.flat();
  return Math.max(...all) - Math.min(...all) || 1;
}

/** Replaces as few individuals as possible to reach the target counts. */
function recolour(cells: Uint8Array, target: number[], rng: Rng) {
  const surplus = countCells(cells, target.length).map((c, i) => c - target[i]);
  const start = Math.floor(rng() * cells.length);
  // A stride coprime with the length visits every cell once, in scattered order.
  let stride = Math.floor(cells.length * 0.618) | 1;
  const gcd = (a: number, b: number): number => (b ? gcd(b, a % b) : a);
  while (gcd(stride, cells.length) !== 1) stride += 2;
  let needy = surplus.findIndex((s) => s < 0);
  for (let k = 0; k < cells.length && needy >= 0; k++) {
    const at = (start + k * stride) % cells.length;
    if (surplus[cells[at]] > 0) {
      surplus[cells[at]]--;
      cells[at] = needy;
      surplus[needy]++;
      needy = surplus.findIndex((s) => s < 0);
    }
  }
}

/** One generation of growth and mutation without chance. */
function grow(shares: number[], rows: number[][], others: number[], env: Environment, kin: number) {
  const scale = env.selection / spread(rows);
  const payoff = rows.map(
    (row, i) => (1 - kin) * row.reduce((sum, v, j) => sum + v * others[j], 0) + (kin ? kin * row[i] : 0),
  );
  const best = Math.max(...payoff);
  const grown = normalise(shares.map((s, i) => s * Math.exp(scale * (payoff[i] - best))));
  return {
    shares: grown.map((s) => (1 - env.mutation) * s + env.mutation / grown.length),
    payoff: shares.reduce((sum, s, i) => sum + s * payoff[i], 0),
  };
}

/** Where well-mixed populations with these shares are heading: the shares one generation later. */
export function forecast(sides: number[][], table: PayoffTable, env: Environment): number[][] {
  const [first, second] = sides;
  if (!second) return [grow(first, table.rows, first, env, env.kin).shares];
  // The sexes take turns, as in step().
  const females = grow(first, table.rows, second, env, 0).shares;
  return [females, grow(second, table.cols, females, env, 0).shares];
}

function stepMixed(side: Side, rows: number[][], others: number[], env: Environment, rng: Rng, kin: number) {
  const grown = grow(side.shares, rows, others, env, kin);
  side.payoff = grown.payoff;
  let { shares } = grown;
  const n = side.cells.length;
  let counts: number[];
  if (env.chance) {
    counts = new Array<number>(shares.length).fill(0);
    for (let i = 0; i < n; i++) counts[pick(shares, rng)]++;
    shares = counts.map((c) => c / n);
  } else {
    counts = toCounts(shares, n);
  }
  recolour(side.cells, counts, rng);
  side.shares = shares;
}

/** Each cell is taken over by itself or one of its eight neighbours, favouring high scores. */
function stepGrid(side: Side, rows: number[][], env: Environment, rng: Rng) {
  const { size } = env;
  const old = side.cells;
  const n = old.length;
  const near = (at: number, dx: number, dy: number) => {
    const x = ((at % size) + dx + size) % size;
    const y = (Math.floor(at / size) + dy + size) % size;
    return y * size + x;
  };
  const score = new Float64Array(n);
  for (let at = 0; at < n; at++) {
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) if (dx || dy) score[at] += rows[old[at]][old[near(at, dx, dy)]] / 8;
  }
  side.payoff = score.reduce((a, b) => a + b, 0) / n;
  const scale = (env.selection * 4) / spread(rows);
  const next = new Uint8Array(n);
  const weights = new Array<number>(9);
  for (let at = 0; at < n; at++) {
    if (env.mutation > 0 && rng() < env.mutation) {
      next[at] = Math.floor(rng() * rows.length);
      continue;
    }
    let k = 0;
    let bestCell = at;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const cell = near(at, dx, dy);
        if (score[cell] > score[bestCell]) bestCell = cell;
        weights[k++] = score[cell];
      }
    if (env.chance) {
      const best = score[bestCell];
      const chosen = pick(
        weights.map((w) => Math.exp(scale * (w - best))),
        rng,
      );
      bestCell = near(at, (chosen % 3) - 1, Math.floor(chosen / 3) - 1);
    }
    next[at] = old[bestCell];
  }
  side.cells = next;
  side.shares = countCells(next, rows.length).map((c) => c / n);
}

/** Advances one generation in place. */
export function step(pop: Population, table: PayoffTable, env: Environment) {
  const [first, second] = pop.sides;
  if (second) {
    // The sexes take turns. Updating both at once would make their cycle spiral outwards.
    stepMixed(first, table.rows, second.shares, env, pop.rng, 0);
    stepMixed(second, table.cols, first.shares, env, pop.rng, 0);
  } else if (env.structure === 'grid') {
    stepGrid(first, table.rows, env, pop.rng);
  } else {
    stepMixed(first, table.rows, first.shares, env, pop.rng, env.kin);
  }
  pop.generation++;
}

/** Turns a random part of the population into the given strategy. */
export function release(pop: Population, sideIndex: number, strategy: number, part: number) {
  const { shares } = pop.sides[sideIndex];
  remix(
    pop,
    sideIndex,
    shares.map((s, i) => s * (1 - part) + (i === strategy ? part : 0)),
  );
}

/** Gives a side new shares, replacing as few individuals as possible. */
export function remix(pop: Population, sideIndex: number, shares: number[]) {
  const side = pop.sides[sideIndex];
  side.shares = normalise(shares);
  recolour(side.cells, toCounts(side.shares, side.cells.length), pop.rng);
}

/** Puts a strategy on the given cells. */
export function place(pop: Population, sideIndex: number, strategy: number, cells: number[]) {
  const side = pop.sides[sideIndex];
  for (const at of cells) side.cells[at] = strategy;
  side.shares = countCells(side.cells, side.shares.length).map((c) => c / side.cells.length);
}
