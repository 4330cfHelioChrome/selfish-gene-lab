import { svg } from './dom';

/** One shape per slot. The interface is monochrome, so shape is what identifies a strategy. Drawn in a 20x20 box. */
export const SHAPES = [
  'M10 3a7 7 0 1 0 0 14a7 7 0 1 0 0-14Z', // disc
  'M10 2.5L18 16.5H2Z', // triangle
  'M4 4H16V16H4Z', // square
  'M10 1.5L18.5 10L10 18.5L1.5 10Z', // diamond
  'M7.5 2.5h5v5h5v5h-5v5h-5v-5h-5v-5h5Z', // plus
  'M2 3.5H18L10 17.5Z', // triangle down
  'M10 2a8 8 0 1 0 0 16a8 8 0 1 0 0-16ZM10 6.5a3.5 3.5 0 1 1 0 7a3.5 3.5 0 1 1 0-7Z', // ring
  'M5.5 2L10 6.5L14.5 2L18 5.5L13.5 10L18 14.5L14.5 18L10 13.5L5.5 18L2 14.5L6.5 10L2 5.5Z', // cross
];

/** Height of the eyes in each shape, in the same 20x20 box. The ring looks out of its hole instead. */
export const EYES = [8.5, 12, 8.5, 10, 10, 7, null, 10];
export const EYE_GAP = 2.6;

/** Line pattern per slot. The first two differ by tone alone. */
export const DASHES = ['', '', '9 4', '2 3', '14 4 2 4', '5 3', '1 5', '18 6'];

/** Extra attributes place the glyph inside a chart. */
export function glyph(slot: number, place: Record<string, number> = {}): SVGElement {
  const el = svg('svg', { viewBox: '0 0 20 20', class: 'glyph', 'aria-hidden': 'true', ...place });
  el.append(svg('path', { d: SHAPES[slot], fill: `var(--series-${slot + 1})`, 'fill-rule': 'evenodd' }));
  return el;
}

/** A large strategy shape with eyes, for the match stage. */
export function creature(slot: number): SVGElement {
  const el = glyph(slot);
  el.setAttribute('class', 'creature');
  const eyes = svg('g', { class: 'eyes' });
  const y = EYES[slot];
  if (y === null) eyes.append(svg('circle', { cx: 10, cy: 10, r: 1.7, fill: `var(--series-${slot + 1})` }));
  else for (const x of [10 - EYE_GAP, 10 + EYE_GAP]) eyes.append(svg('circle', { cx: x, cy: y, r: 1.4, fill: 'var(--surface)' }));
  el.append(eyes);
  return el;
}
