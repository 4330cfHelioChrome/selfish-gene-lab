import type { Match } from '../engine/payoff';
import type { Model } from '../engine/types';
import { h } from './dom';
import { creature } from './glyphs';

const score = (n: number) => String(Math.round(n * 100) / 100).replace('-', '−');

type Act = 'puff' | 'lunge' | 'exit' | 'idle' | 'hop' | 'near' | 'lean' | 'turn';

/** How each move looks on the stage. */
const ACTS: Record<string, Act> = {
  display: 'puff',
  escalate: 'lunge',
  retreat: 'exit',
  wait: 'idle',
  leave: 'exit',
  court: 'hop',
  mate: 'near',
  stay: 'near',
  help: 'lean',
  refuse: 'turn',
  cooperate: 'hop',
  defect: 'lunge',
};

/** Keyframes for the player on the left. The right one is mirrored by its container. */
const FRAMES: Record<Act, Keyframe[]> = {
  puff: [{ transform: 'none' }, { transform: 'scale(1.28, 1.2)' }, { transform: 'none' }],
  lunge: [
    { transform: 'none' },
    { transform: 'translateX(-14%) scale(0.92, 1.05)', offset: 0.25 },
    { transform: 'translateX(75%) rotate(12deg)', offset: 0.55 },
    { transform: 'none' },
  ],
  idle: [{ transform: 'none' }, { transform: 'scale(1.03, 0.94)' }, { transform: 'none' }],
  hop: [
    { transform: 'none' },
    { transform: 'scale(1.1, 0.85)', offset: 0.2 },
    { transform: 'translateY(-32%)', offset: 0.55 },
    { transform: 'none' },
  ],
  lean: [{ transform: 'none' }, { transform: 'translateX(48%) rotate(9deg)' }, { transform: 'none' }],
  turn: [
    { transform: 'none' },
    { transform: 'rotate(-10deg)', offset: 0.25 },
    { transform: 'rotate(8deg)', offset: 0.6 },
    { transform: 'none' },
  ],
  near: [{ transform: 'none' }, { transform: 'translateX(58%)' }],
  exit: [{ transform: 'none', opacity: 1 }, { transform: 'scaleX(-1) translateX(120%)', opacity: 0.15 }],
};

/**
 * Acts a match out on a small stage, with a strip of all moves below it: two rows, one column
 * per turn. It starts when it scrolls into view. With `still`, only the result is shown.
 */
export function renderMatch(
  model: Model,
  names: [string, string],
  slots: [number, number],
  match: Match,
  still: boolean,
): HTMLElement {
  const twoSided = model.sides.length > 1;
  const movesOf = (player: number) => model.sides[twoSided ? player : 0].moves;
  const tone = (player: number, move: string) => `move tone-${movesOf(player).indexOf(move)}`;

  const turns: [string?, string?][] = [];
  let last: 0 | 1 = 1;
  for (const { player, move } of match.moves) {
    if (player === 0 || last === player) turns.push([]);
    turns.at(-1)![player] = move;
    last = player;
  }

  const actors = slots.map((slot) => creature(slot));
  const bubbles = [0, 1].map(() => h('span', { className: 'bubble' }));
  const spark = h('span', { className: 'spark' });
  const clock = h('span', { className: 'clock' });
  const stage = h(
    'div',
    { className: 'theatre', attrs: { 'aria-hidden': 'true' } },
    ...[0, 1].map((p) =>
      h('div', { className: `corner ${p ? 'right' : 'left'}` }, bubbles[p], h('div', { className: 'actor' }, actors[p]), h('span', { className: 'who', textContent: names[p] })),
    ),
    spark,
    clock,
  );

  const columns = turns.map((moves, i) =>
    h(
      'span',
      { title: `Turn ${i + 1}: ${names.map((n, p) => `${n} ${moves[p] ?? 'has no move'}`).join(', ')}` },
      ...[0, 1].map((p) => h('i', { className: moves[p] ? tone(p, moves[p]) : 'move none' })),
    ),
  );
  const strip = h('div', { className: 'strip', attrs: { 'aria-hidden': 'true' } }, ...columns);

  const legend = (player: number) =>
    h(
      'p',
      { className: 'legend' },
      ...(twoSided ? [`${model.sides[player].name}: `] : []),
      ...movesOf(player).map((m) => h('span', {}, h('i', { className: tone(player, m) }), m)),
    );
  const summary = names.map((name, p) => {
    const count = new Map<string, number>();
    for (const m of match.moves) if (m.player === p) count.set(m.move, (count.get(m.move) ?? 0) + 1);
    const moves = [...count].map(([m, n]) => `${m} ×${n}`).join(', ') || 'no moves';
    return h('p', { textContent: `${name}: ${moves}. Payoff ${score(match.payoff[p])}.` });
  });

  // Long matches speed up, so none lasts more than about 12 seconds.
  const beat = Math.min(750, Math.max(90, 12000 / turns.length));

  const finish = () => {
    clock.textContent = `${turns.length} ${turns.length === 1 ? 'turn' : 'turns'}`;
    const [a, b] = match.payoff;
    actors.forEach((actor, p) => {
      bubbles[p].textContent = score(match.payoff[p]);
      bubbles[p].className = 'bubble result';
      for (const animation of actor.getAnimations()) animation.cancel();
      const lost = match.payoff[p] < Math.max(a, b);
      actor.classList.toggle('lost', lost);
      if (!still && !lost) actor.animate(FRAMES.hop, { duration: 420, iterations: 2, easing: 'ease-in-out' });
    });
  };

  const show = (index: number) => {
    clock.textContent = `Turn ${index + 1}`;
    columns[index].classList.remove('later');
    const moves = turns[index];
    moves.forEach((move, p) => {
      if (!move) return;
      const act = ACTS[move];
      bubbles[p].textContent = move;
      actors[p].animate(FRAMES[act], {
        duration: act === 'exit' || act === 'near' ? Math.max(beat, 350) : beat * 0.92,
        easing: 'ease-in-out',
        fill: act === 'exit' || act === 'near' ? 'forwards' : 'none',
      });
    });
    if (moves.every((m) => m && ACTS[m] === 'lunge')) {
      spark.animate(
        [
          { opacity: 0, transform: 'scale(0.3)' },
          { opacity: 0, transform: 'scale(0.3)', offset: 0.4 },
          { opacity: 1, transform: 'scale(1.1) rotate(20deg)', offset: 0.6 },
          { opacity: 0, transform: 'scale(1.3) rotate(30deg)' },
        ],
        { duration: beat },
      );
    }
  };

  const el = h('div', { className: 'match' }, stage, strip, legend(0), twoSided && legend(1), ...summary);
  if (still) {
    finish();
    return el;
  }
  for (const c of columns) c.classList.add('later');
  const play = (index: number) => {
    if (!el.isConnected) return; // replaced by another match
    if (index === turns.length) return finish();
    show(index);
    const final = index === turns.length - 1;
    setTimeout(() => play(index + 1), final ? Math.max(beat, 700) : beat);
  };
  const watcher = new IntersectionObserver((entries) => {
    if (!entries.some((e) => e.isIntersecting)) return;
    watcher.disconnect();
    play(0);
  });
  watcher.observe(stage);
  return el;
}
