import { spread } from './evolve';
import type { PayoffTable } from './types';

export type Verdict =
  | { kind: 'stable' }
  /** Nothing beats it, but another strategy does equally well beside it. */
  | { kind: 'tied'; by: number }
  | { kind: 'invaded'; by: number };

/**
 * Maynard Smith's test for an evolutionarily stable strategy, against every
 * other strategy in the table, assuming random meetings.
 */
export function verdicts({ rows, exact }: PayoffTable): Verdict[] {
  // Sampled payoffs carry noise, so small differences count as ties.
  const near = spread(rows) * (exact ? 1e-9 : 0.01);
  return rows.map((row, i): Verdict => {
    let tied = -1;
    for (let j = 0; j < rows.length; j++) {
      if (j === i) continue;
      const lead = rows[j][i] - row[i];
      if (lead > near) return { kind: 'invaded', by: j };
      if (lead < -near) continue;
      const second = rows[j][j] - row[j];
      if (second > near) return { kind: 'invaded', by: j };
      if (second >= -near) tied = j;
    }
    return tied >= 0 ? { kind: 'tied', by: tied } : { kind: 'stable' };
  });
}

export interface Balance {
  kind: 'mix' | 'tipping' | 'cycle';
  /** Share of the first strategy of each side at the balance point. */
  first: number[];
}

/** Balance point of two strategies, or of two per sex. Null if one always wins. */
export function balance({ rows, cols }: PayoffTable, twoSided: boolean): Balance | null {
  if (rows.length !== 2 || cols.length !== 2) return null;
  const solve = (m: number[][]) => {
    const whenFirst = m[0][0] - m[1][0];
    const whenSecond = m[0][1] - m[1][1];
    return { share: whenSecond / (whenSecond - whenFirst), rising: whenFirst > whenSecond };
  };
  const inside = (p: number) => p > 0 && p < 1;
  const a = solve(rows);
  if (!twoSided) {
    if (!inside(a.share)) return null;
    return { kind: a.rising ? 'tipping' : 'mix', first: [a.share] };
  }
  const b = solve(cols); // what females must do for males to be indifferent
  if (!inside(a.share) || !inside(b.share)) return null;
  return { kind: a.rising !== b.rising ? 'cycle' : 'tipping', first: [b.share, a.share] };
}

export type Trend =
  | { kind: 'early' | 'changing' }
  | { kind: 'won'; winner: number }
  | { kind: 'settled'; shares: number[] };

/** Reads the recent history of one population: shares per generation. */
export function trend(history: number[][]): Trend {
  const last = history.at(-1);
  if (!last || history.length < 60) return { kind: 'early' };
  const recent = history.slice(-60);
  const winner = last.findIndex((_, i) => recent.every((s) => s[i] > 0.95));
  if (winner >= 0) return { kind: 'won', winner };
  if (history.length < 200) return { kind: 'early' };
  const mean = (part: number[][]) => last.map((_, i) => part.reduce((a, s) => a + s[i], 0) / part.length);
  const now = mean(history.slice(-100));
  const before = mean(history.slice(-200, -100));
  const span = last.map((_, i) => {
    const values = history.slice(-200).map((s) => s[i]);
    return Math.max(...values) - Math.min(...values);
  });
  const steady = now.every((v, i) => Math.abs(v - before[i]) < 0.03 && span[i] < 0.22);
  return steady ? { kind: 'settled', shares: now } : { kind: 'changing' };
}
