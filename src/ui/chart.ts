import { h, percent, svg } from './dom';
import { DASHES, glyph } from './glyphs';

/** Something the user did to the population while it was running. */
export interface ChartEvent {
  generation: number;
  label: string;
}

export interface Series {
  name: string;
  slot: number;
}

const HEIGHT = 260;
const PAD = { top: 10, right: 138, bottom: 26, left: 40 };

/** Line chart of shares over generations, with a crosshair for pointer and keyboard. */
export class ShareChart {
  readonly el: HTMLElement;
  private root = svg('svg', { height: HEIGHT, tabindex: 0, role: 'img' });
  private tip = h('div', { className: 'tip', hidden: true });
  private history: number[][] = [];
  private events: ChartEvent[] = [];
  private first = 0;
  private cursor: number | null = null;
  private width = 0;

  constructor(
    private label: string,
    private series: Series[],
  ) {
    this.el = h('div', { className: 'chart' });
    this.el.append(this.root, this.tip);
    this.root.addEventListener('pointermove', (e) => {
      const x = (e as PointerEvent).clientX - this.root.getBoundingClientRect().left;
      const t = (x - PAD.left) / (this.width - PAD.left - PAD.right);
      this.moveTo(this.first + Math.round(t * this.range()));
    });
    this.root.addEventListener('pointerleave', () => this.moveTo(null));
    this.root.addEventListener('blur', () => this.moveTo(null));
    this.root.addEventListener('keydown', (event) => {
      const e = event as KeyboardEvent;
      const by = { ArrowLeft: -1, ArrowRight: 1 }[e.key];
      if (!by) return;
      e.preventDefault();
      const last = this.first + this.history.length - 1;
      this.moveTo((this.cursor ?? last) + by * (e.shiftKey ? 10 : 1));
    });
    new ResizeObserver(() => this.draw()).observe(this.el);
  }

  /** history[k] holds the shares in generation first + k. */
  update(history: number[][], first: number, events: ChartEvent[]) {
    this.events = events;
    this.history = history;
    this.first = first;
    this.draw();
  }

  private range() {
    return Math.max(100, this.history.length - 1);
  }

  private moveTo(generation: number | null) {
    const last = this.first + this.history.length - 1;
    this.cursor = generation === null ? null : Math.min(last, Math.max(this.first, generation));
    this.draw();
  }

  private draw() {
    this.width = this.el.clientWidth;
    const now = this.history.at(-1);
    if (!this.width || !now) return;
    const { root, width, first } = this;
    const right = width - PAD.right;
    const bottom = HEIGHT - PAD.bottom;
    const x = (g: number) => PAD.left + ((g - first) / this.range()) * (right - PAD.left);
    const y = (s: number) => bottom - s * (bottom - PAD.top);
    root.replaceChildren();
    root.setAttribute('width', String(width));
    root.setAttribute(
      'aria-label',
      `${this.label}, generation ${first + this.history.length - 1}: ` +
        this.series.map((s, i) => `${s.name} ${percent(now[i])}`).join(', '),
    );

    for (const s of [0, 0.25, 0.5, 0.75, 1]) {
      root.append(
        svg('line', { x1: PAD.left, x2: right, y1: y(s), y2: y(s), class: 'grid' }),
        svg('text', { x: PAD.left - 8, y: y(s) + 4, class: 'tick', 'text-anchor': 'end' }, `${s * 100}%`),
      );
    }
    for (const t of width < 480 ? [0, 1] : [0, 0.5, 1]) {
      const g = Math.round(first + t * this.range());
      const anchor = t === 0 ? 'start' : t === 1 ? 'end' : 'middle';
      const text = t === 0 ? `Generation ${g}` : g.toLocaleString('en');
      root.append(svg('text', { x: x(g), y: HEIGHT - 6, class: 'tick', 'text-anchor': anchor }, text));
    }

    for (const e of this.events) {
      if (e.generation < first) continue;
      const at = x(e.generation);
      root.append(svg('line', { x1: at, x2: at, y1: PAD.top, y2: bottom, class: 'event' }));
      const line = svg('text', { x: at + (at > right - 120 ? -5 : 5), y: PAD.top + 10, class: 'tick' }, e.label);
      if (at > right - 120) line.setAttribute('text-anchor', 'end');
      // Only the latest event is named, so labels never pile up.
      if (e === this.events.at(-1)) root.append(line);
    }

    // Skip generations in powers of two, aligned to zero, so the line does not shimmer as it grows.
    const every = 2 ** Math.max(0, Math.ceil(Math.log2(this.history.length / 500)));
    this.series.forEach((s, i) => {
      let d = '';
      this.history.forEach((shares, k) => {
        if (k === 0 || k === this.history.length - 1 || (first + k) % every === 0)
          d += `${d ? 'L' : 'M'}${x(first + k).toFixed(1)} ${y(shares[i]).toFixed(1)}`;
      });
      root.append(svg('path', { d, class: 'line', stroke: `var(--series-${s.slot + 1})`, 'stroke-dasharray': DASHES[s.slot] }));
    });

    // Direct labels at the line ends, pushed apart so they never overlap.
    const labels = this.series.map((s, i) => ({ s, at: y(now[i]) })).sort((a, b) => a.at - b.at);
    labels.forEach((l, i) => i && (l.at = Math.max(l.at, labels[i - 1].at + 15)));
    let floor = bottom;
    for (const l of [...labels].reverse()) {
      l.at = Math.min(l.at, floor);
      floor = l.at - 15;
    }
    const end = x(first + this.history.length - 1);
    this.series.forEach((s, i) =>
      root.append(glyph(s.slot, { x: end - 6, y: y(now[i]) - 6, width: 12, height: 12 })),
    );
    for (const { s, at } of labels) {
      const name = s.name.length > 17 ? `${s.name.slice(0, 16)}…` : s.name;
      root.append(
        glyph(s.slot, { x: right + 11, y: at - 6, width: 12, height: 12 }),
        svg('text', { x: right + 27, y: at + 4, class: 'name' }, name),
      );
    }

    this.tip.hidden = this.cursor === null;
    if (this.cursor === null) return;
    this.cursor = Math.min(Math.max(this.cursor, first), first + this.history.length - 1);
    const at = this.history[this.cursor - first];
    root.append(svg('line', { x1: x(this.cursor), x2: x(this.cursor), y1: PAD.top, y2: bottom, class: 'cross' }));
    const rows = this.series
      .map((s, i) => ({ s, v: at[i] }))
      .sort((a, b) => b.v - a.v)
      .map(({ s, v }) => h('div', {}, glyph(s.slot), h('b', { textContent: percent(v) }), s.name));
    this.tip.replaceChildren(h('span', { textContent: `Generation ${this.cursor.toLocaleString('en')}` }), ...rows);
    const onLeft = x(this.cursor) > width / 2;
    this.tip.style.left = `${x(this.cursor) + (onLeft ? -12 : 12)}px`;
    this.tip.style.transform = onLeft ? 'translateX(-100%)' : '';
  }
}
