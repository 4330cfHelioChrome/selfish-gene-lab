import type { Rng } from './rng';

export type Rules = Record<string, number>;

/** What a strategy sees each time it has to choose a move. */
export interface Context {
  /** 1 on the first turn. */
  turn: number;
  /** Your earlier moves in this match, oldest first. */
  mine: string[];
  /** The other player's earlier moves, oldest first. */
  theirs: string[];
  /** The current payoffs and settings of the model. */
  rules: Rules;
  /** Empty at the start of each match. Store anything here. */
  memory: Record<string, unknown>;
  /** Random number from 0 to 1, repeatable with the same seed. */
  random: () => number;
  /** Battle of the Sexes only. */
  phase?: 'courtship' | 'parenting';
}

export type Decide = (ctx: Context) => string;

/** Asks a player for a move. Checks that it is allowed and applies mistakes. */
export type Ask = (ctx: Context) => string;

export interface StrategySource {
  id: string;
  name: string;
  /** Index into Model.sides. */
  side: number;
  blurb: string;
  code: string;
}

export interface RuleDef {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  value: number;
}

export interface Environment {
  /** The population is size x size individuals. */
  size: number;
  structure: 'mixed' | 'grid';
  /** Chance of meeting your own kind instead of a random individual. */
  kin: number;
  selection: number;
  mutation: number;
  /** Chance that a move comes out as a different one. */
  mistakes: number;
  /** Whether births are drawn at random (genetic drift). */
  chance: boolean;
  seed: number;
}

export interface Scenario {
  name: string;
  mix: Record<string, number>;
  rules?: Rules;
  env?: Partial<Environment>;
}

export interface Model {
  id: string;
  title: string;
  chapter: string;
  intro: string;
  sides: { name: string; moves: string[] }[];
  /** Shown beside the code editor. */
  guide: string[];
  template: string[];
  rules: RuleDef[];
  strategies: StrategySource[];
  scenarios: Scenario[];
  play: (a: Ask, b: Ask, rules: Rules, rng: Rng) => [number, number];
}

/** rows[i][j]: payoff to strategy i of side 0 against j. cols[j][i]: payoff to j. */
export interface PayoffTable {
  rows: number[][];
  cols: number[][];
  /** False if any payoff is an average over random matches. */
  exact: boolean;
}

export const DEFAULT_ENV: Environment = {
  size: 30,
  structure: 'mixed',
  kin: 0,
  selection: 2,
  mutation: 0.001,
  mistakes: 0,
  chance: true,
  seed: 1976,
};
