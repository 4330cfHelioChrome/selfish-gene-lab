import { EYE_GAP, EYES, SHAPES } from './glyphs';

/** Below this cell size in CSS pixels, eyes would only be noise. */
const MIN_EYES = 7;

/** Grows past full size and settles back. */
const pop = (t: number) => 1 + 2.2 * (t - 1) ** 3 + 1.2 * (t - 1) ** 2;

/**
 * Draws one population as small creatures. Where meetings are random they wander, because
 * position means nothing there. On a grid they keep their cells.
 */
export class Field {
  readonly canvas = document.createElement('canvas');
  private cells = new Uint8Array(0);
  private before = new Uint8Array(0);
  private changed = new Float64Array(0);
  private slots: number[] = [];
  private roaming = false;
  private turnover = 0;
  private sprites = new Map<number, HTMLCanvasElement>();
  private spriteKey = '';
  private colours: string[] = [];
  private surface = '';
  private pointer: { x: number; y: number } | null = null;

  constructor(private still: boolean) {
    this.canvas.setAttribute('role', 'img');
    this.canvas.addEventListener('pointermove', (e) => {
      this.pointer = { x: e.offsetX, y: e.offsetY };
    });
    this.canvas.addEventListener('pointerleave', () => (this.pointer = null));
  }

  /** Takes over the new generation. turnover is how long a replacement takes to show, in ms. */
  update(cells: Uint8Array, slots: number[], roaming: boolean, turnover: number) {
    this.roaming = roaming && !this.still;
    this.turnover = this.still || turnover < 60 ? 0 : turnover;
    const fresh = cells.length !== this.cells.length || slots.join() !== this.slots.join();
    if (fresh) {
      this.cells = cells.slice();
      this.before = cells.slice();
      this.changed = new Float64Array(cells.length).fill(-Infinity);
      this.slots = slots;
    } else {
      const now = performance.now();
      for (let i = 0; i < cells.length; i++) {
        if (cells[i] === this.cells[i]) continue;
        this.before[i] = this.cells[i];
        this.cells[i] = cells[i];
        this.changed[i] = now;
      }
    }
    if (this.still) this.draw(0);
  }

  /** Forgets colours, for when the theme changes. */
  repaint() {
    this.spriteKey = '';
    if (this.still) this.draw(0);
  }

  private prepare(cell: number) {
    const key = `${cell}/${this.slots}`;
    if (key === this.spriteKey) return;
    this.spriteKey = key;
    const style = getComputedStyle(this.canvas);
    this.surface = style.getPropertyValue('--surface');
    this.colours = SHAPES.map((_, i) => style.getPropertyValue(`--series-${i + 1}`));
    this.sprites.clear();
    for (const slot of this.slots) {
      const sprite = document.createElement('canvas');
      sprite.width = sprite.height = Math.max(1, Math.ceil(cell));
      const s = sprite.getContext('2d')!;
      s.scale(sprite.width / 20, sprite.width / 20);
      s.fillStyle = this.colours[slot];
      s.fill(new Path2D(SHAPES[slot]), 'evenodd');
      this.sprites.set(slot, sprite);
    }
  }

  draw(now: number) {
    const { canvas, cells } = this;
    const css = canvas.clientWidth;
    if (!css || !cells.length) return;
    const width = Math.round(css * devicePixelRatio);
    if (canvas.width !== width) canvas.width = canvas.height = width;
    const size = Math.sqrt(cells.length);
    const cell = css / size;
    this.prepare(cell * devicePixelRatio);
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(devicePixelRatio, 0, 0, devicePixelRatio, 0, 0);
    ctx.clearRect(0, 0, css, css);
    const clock = performance.now();
    const body = cell * 0.9;
    const unit = body / 20;
    const eyed = cell >= MIN_EYES;
    const sway = this.roaming ? cell * 0.36 : 0;

    for (let i = 0; i < cells.length; i++) {
      // Fixed odd numbers per creature stand in for randomness, so nothing needs storing.
      const own = (i * 0.61803398875) % 1;
      const other = (i * 0.75487766625) % 1;
      let x = ((i % size) + 0.5) * cell;
      let y = (Math.floor(i / size) + 0.5) * cell;
      let lookX = 0;
      let lookY = 0;
      if (sway) {
        const a = now * (0.0006 + own * 0.0009) + own * 40;
        const b = now * (0.0006 + other * 0.0009) + other * 40;
        x += Math.sin(a) * sway;
        y += Math.cos(b) * sway;
        lookX = Math.cos(a);
        lookY = -Math.sin(b);
      }
      if (this.pointer) {
        const dx = x - this.pointer.x;
        const dy = y - this.pointer.y;
        const far = Math.hypot(dx, dy) || 1;
        lookX = -dx / far;
        lookY = -dy / far;
        const reach = 46;
        if (this.roaming && far < reach) {
          const push = (1 - far / reach) ** 2 * 26;
          x += (dx / far) * push;
          y += (dy / far) * push;
        }
      }

      let kind = cells[i];
      let scale = 1;
      if (this.turnover) {
        const t = (clock - this.changed[i]) / this.turnover;
        if (t < 0.35) {
          kind = this.before[i];
          scale = 1 - t / 0.35;
        } else if (t < 1) scale = pop((t - 0.35) / 0.65);
      }
      const slot = this.slots[kind];
      const s = body * scale;
      x = Math.min(css - body / 2, Math.max(body / 2, x));
      y = Math.min(css - body / 2, Math.max(body / 2, y));
      ctx.drawImage(this.sprites.get(slot)!, x - s / 2, y - s / 2, s, s);

      const blinking = !this.still && (now + own * 6000) % (3000 + other * 4000) < 130;
      if (!eyed || scale < 0.7 || blinking) continue;
      const at = EYES[slot];
      if (at === null) {
        ctx.fillStyle = this.colours[slot];
        ctx.beginPath();
        ctx.arc(x + lookX * unit * 1.2, y + lookY * unit * 1.2, unit * 1.9, 0, 7);
        ctx.fill();
        continue;
      }
      const ey = y + (at - 10 + lookY * 0.9) * unit;
      ctx.fillStyle = this.surface;
      ctx.beginPath();
      for (const side of [-EYE_GAP, EYE_GAP]) {
        const ex = x + (side + lookX * 0.9) * unit;
        ctx.moveTo(ex, ey);
        ctx.arc(ex, ey, unit * 1.6, 0, 7);
      }
      ctx.fill();
    }
  }
}
