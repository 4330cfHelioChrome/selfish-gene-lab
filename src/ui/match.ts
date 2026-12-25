import type { Match } from '../engine/payoff';
import type { Model } from '../engine/types';
import { h } from './dom';

const score = (n: number) => String(Math.round(n * 100) / 100).replace('-', '−');

/** Draws a match as two rows of cells, one column per turn. Tone shows the move. */
export function renderMatch(model: Model, names: [string, string], match: Match): HTMLElement {
  const twoSided = model.sides.length > 1;
  const moves = (player: number) => model.sides[twoSided ? player : 0].moves;
  const tone = (player: number, move: string) => `move tone-${moves(player).indexOf(move)}`;

  const turns: [string?, string?][] = [];
  let column = -1;
  let last: 0 | 1 = 1;
  for (const { player, move } of match.moves) {
    if (player === 0 || last === player) turns[++column] = [];
    turns[column][player] = move;
    last = player;
  }
  const strip = h(
    'div',
    { className: 'strip', attrs: { 'aria-hidden': 'true' } },
    ...turns.map((pair, i) =>
      h(
        'span',
        { title: `Turn ${i + 1}: ${names.map((n, p) => `${n} ${pair[p] ?? 'has no move'}`).join(', ')}` },
        ...pair.concat([undefined, undefined]).slice(0, 2).map((move, p) => h('i', { className: move ? tone(p, move) : 'move none' })),
      ),
    ),
  );
  const legend = (player: number) =>
    h(
      'p',
      { className: 'legend' },
      ...(twoSided ? [`${model.sides[player].name}: `] : []),
      ...moves(player).map((m) => h('span', {}, h('i', { className: tone(player, m) }), m)),
    );
  const summary = names
    .map((name, p) => {
      const count = new Map<string, number>();
      for (const m of match.moves) if (m.player === p) count.set(m.move, (count.get(m.move) ?? 0) + 1);
      return `${name}: ${[...count].map(([m, n]) => `${m} ×${n}`).join(', ') || 'no moves'}. Payoff ${score(match.payoff[p])}.`;
    })
    .map((text) => h('p', { textContent: text }));
  return h('div', { className: 'match' }, strip, legend(0), twoSided && legend(1), ...summary);
}
