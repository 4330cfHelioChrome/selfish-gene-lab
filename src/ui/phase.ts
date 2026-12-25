import { balance } from '../engine/analysis';
import { forecast } from '../engine/evolve';
import type { Environment, PayoffTable } from '../engine/types';
import { h, percent, svg } from './dom';
import { glyph } from './glyphs';
import type { Series } from './chart';

const SIZE = 300;
const PAD = 44;
const TRAIL = 400;
type Point = [number, number];

/**
 * Map of every possible mix. Arrows show where selection pushes, the line shows where the
 * population has been. Works for three strategies (triangle) or two in each sex (square).
 */
export class PhaseMap {
  readonly el = h('div', { className: 'phase' });
  private root = svg('svg', { viewBox: `0 0 ${SIZE} ${SIZE}`, role: 'img' });
  private arrows = svg('g', {});
  private live = svg('g', {});
  private square: boolean;

  static suits(sides: Series[][], env: Environment): boolean {
    if (env.structure !== 'mixed') return false;
    return sides.length === 2 ? sides.every((s) => s.length === 2) : sides[0].length === 3;
  }

  constructor(
    private sides: Series[][],
    onPick: (shares: number[][]) => void,
  ) {
    this.square = sides.length === 2;
    const line = svg('path', { class: 'edge', d: this.square ? this.path([[1, 1], [0, 1], [0, 0], [1, 0]].map(([a, b]) => this.at([[a, 1 - a], [b, 1 - b]]))) : this.path([0, 1, 2].map((i) => this.at([[0, 1, 2].map((j) => +(i === j))]))) });
    this.root.append(line, this.arrows, this.live, ...this.labels());
    this.root.addEventListener('click', (event) => {
      const box = this.root.getBoundingClientRect();
      const e = event as MouseEvent;
      onPick(this.sharesAt(((e.clientX - box.left) / box.width) * SIZE, ((e.clientY - box.top) / box.height) * SIZE));
    });
    this.el.append(this.root);
  }

  private path = (points: Point[]) => `M${points.map((p) => p.map((n) => n.toFixed(1)).join(' ')).join('L')}Z`;

  /** Square: first female strategy to the right, first male strategy upwards. Triangle: one corner each. */
  private at(shares: number[][]): Point {
    const span = SIZE - 2 * PAD;
    if (this.square) return [PAD + shares[0][0] * span, SIZE - PAD - shares[1][0] * span];
    const [top, , right] = shares[0];
    return [PAD + (right + top / 2) * span, SIZE - PAD - top * span * 0.94];
  }

  private sharesAt(x: number, y: number): number[][] {
    const span = SIZE - 2 * PAD;
    const limit = (n: number) => Math.min(1, Math.max(0, n));
    if (this.square) {
      const a = limit((x - PAD) / span);
      const b = limit((SIZE - PAD - y) / span);
      return [[a, 1 - a], [b, 1 - b]];
    }
    const top = limit((SIZE - PAD - y) / (span * 0.94));
    const right = Math.min(1 - top, limit((x - PAD) / span - top / 2));
    return [[top, Math.max(0, 1 - top - right), right]];
  }

  private labels(): SVGElement[] {
    const corner = (s: Series, [x, y]: Point, anchor: string) => [
      glyph(s.slot, { x: anchor === 'start' ? x : anchor === 'end' ? x - 12 : x - 6, y: y - 10, width: 12, height: 12 }),
      svg('text', { x, y: y + 15, 'text-anchor': anchor, class: 'name' }, s.name),
    ];
    if (!this.square) {
      const [top, left, right] = this.sides[0];
      return [
        ...corner(top, [SIZE / 2, 13], 'middle'),
        ...corner(left, [6, SIZE - 22], 'start'),
        ...corner(right, [SIZE - 6, SIZE - 22], 'end'),
      ];
    }
    const [[coy, fast], [faithful, philanderer]] = this.sides;
    const up = (s: Series, y: number, anchor: string) =>
      svg('text', { x: 0, y: 0, transform: `translate(${PAD - 12} ${y}) rotate(-90)`, 'text-anchor': anchor, class: 'name' }, s.name);
    const mark = (s: Series, x: number, y: number) => glyph(s.slot, { x: x - 6, y: y - 6, width: 12, height: 12 });
    return [
      mark(fast, PAD, SIZE - 28),
      mark(coy, SIZE - PAD, SIZE - 28),
      svg('text', { x: PAD, y: SIZE - 7, class: 'name', 'text-anchor': 'start' }, fast.name),
      svg('text', { x: SIZE - PAD, y: SIZE - 7, class: 'name', 'text-anchor': 'end' }, coy.name),
      mark(philanderer, 10, SIZE - PAD),
      mark(faithful, 10, PAD),
      up(philanderer, SIZE - PAD, 'start'),
      up(faithful, PAD, 'end'),
    ];
  }

  /** Redraws the arrows for new payoffs or settings. */
  setTable(table: PayoffTable, env: Environment) {
    this.arrows.replaceChildren();
    const calm = { ...env, mutation: 0 };
    const starts: number[][][] = [];
    const n = 9;
    for (let i = 0; i < n; i++) {
      for (let j = 0; j < n; j++) {
        const a = (i + 0.5) / n;
        const b = (j + 0.5) / n;
        if (this.square) starts.push([[a, 1 - a], [b, 1 - b]]);
        else if (i + j < n - 1) starts.push([[a, b, 1 - a - b].map((s) => Math.max(0, s))]);
      }
    }
    const moves = starts.map((from) => {
      const p = this.at(from);
      const q = this.at(forecast(from, table, calm));
      return { p, dx: q[0] - p[0], dy: q[1] - p[1] };
    });
    const most = Math.max(...moves.map((m) => Math.hypot(m.dx, m.dy))) || 1;
    for (const { p, dx, dy } of moves) {
      const force = Math.hypot(dx, dy);
      if (force < most * 1e-3) continue;
      const length = 5 + 11 * Math.sqrt(force / most);
      const angle = (Math.atan2(dy, dx) * 180) / Math.PI;
      const half = length / 2;
      this.arrows.append(
        svg('path', {
          class: 'arrow',
          d: `M${-half} 0H${half}M${half - 3.5} -3L${half} 0L${half - 3.5} 3`,
          transform: `translate(${p[0].toFixed(1)} ${p[1].toFixed(1)}) rotate(${angle.toFixed(1)})`,
        }),
      );
    }
    const b = this.square ? balance(table, true) : null;
    if (b) {
      const [x, y] = this.at(b.first.map((s) => [s, 1 - s]));
      this.arrows.append(svg('circle', { cx: x, cy: y, r: 6, class: 'balance' }));
    }
  }

  /** history[side][generation][strategy] */
  update(history: number[][][]) {
    const total = history[0].length;
    const from = Math.max(0, total - TRAIL);
    const points: Point[] = [];
    for (let k = from; k < total; k++) points.push(this.at(history.map((side) => side[k])));
    this.live.replaceChildren();
    // Four pieces, fading into the past.
    const piece = Math.ceil(points.length / 4) || 1;
    for (let k = 0; k * piece < points.length; k++) {
      const part = points.slice(k * piece, (k + 1) * piece + 1);
      const age = Math.ceil(points.length / piece) - 1 - k;
      this.live.append(
        svg('path', {
          class: 'trail',
          d: `M${part.map((p) => `${p[0].toFixed(1)} ${p[1].toFixed(1)}`).join('L')}`,
          opacity: 1 - age * 0.27,
        }),
      );
    }
    const [x, y] = points.at(-1)!;
    this.live.append(svg('circle', { cx: x, cy: y, r: 6, class: 'here' }));
    this.root.setAttribute(
      'aria-label',
      `Map of all mixes. Now at ${this.sides.flatMap((side, i) => side.map((s, j) => `${percent(history[i][total - 1][j])} ${s.name}`)).join(', ')}.`,
    );
  }
}
