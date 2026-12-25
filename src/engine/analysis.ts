import { spread } from './evolve';
import type { PayoffTable } from './types';

export type Verdict =
  | { kind: 'stable' }
  /** Nothing beats it, but another strategy does equally well beside it. */
  | { kind: 'tied'; by: number }
  /** The payoffs depend on chance and the difference is within the sampling error. */
  | { kind: 'unclear'; by: number }
  | { kind: 'invaded'; by: number };

/**
 * Maynard Smith's test for an evolutionarily stable strategy, against every
 * other strategy in the table, assuming random meetings.
 */
export function verdicts({ rows, errors }: PayoffTable): Verdict[] {
  const tiny = spread(rows) * 1e-9;
  return rows.map((row, i): Verdict => {
    let tied = -1;
    let unclear = false;
    const margin = (...e: number[]) => tiny + 3 * Math.hypot(...e);
    for (let j = 0; j < rows.length; j++) {
      if (j === i) continue;
      const lead = rows[j][i] - row[i];
      const near = margin(errors[j][i], errors[i][i]);
      if (lead > near) return { kind: 'invaded', by: j };
      if (lead < -near) continue;
      const second = rows[j][j] - row[j];
      const nearSecond = margin(errors[j][j], errors[i][j]);
      const sampled = near > tiny;
      if (second > nearSecond && !sampled) return { kind: 'invaded', by: j };
      if (second >= -nearSecond || sampled) {
        tied = j;
        unclear = sampled || nearSecond > tiny;
      }
    }
    return tied >= 0 ? { kind: unclear ? 'unclear' : 'tied', by: tied } : { kind: 'stable' };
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
  | { kind: 'settled'; shares: number[] }
  /** Keeps swinging back and forth across the given average. */
  | { kind: 'swinging'; shares: number[] };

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
  if (steady) return { kind: 'settled', shares: now };

  // Swinging: the most common strategy keeps crossing its own average by a clear margin.
  const window = history.slice(-500);
  const average = mean(window);
  const lead = average.indexOf(Math.max(...average));
  let crossings = 0;
  let above: boolean | null = null;
  for (const s of window) {
    const off = s[lead] - average[lead];
    if (Math.abs(off) < 0.05 || off > 0 === above) continue;
    if (above !== null) crossings++;
    above = off > 0;
  }
  return crossings >= 4 ? { kind: 'swinging', shares: average } : { kind: 'changing' };
}
