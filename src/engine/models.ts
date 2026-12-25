import type { Rng } from './rng';
import type { Ask, Context, Model, Rules, StrategySource } from './types';

function player(rules: Rules, rng: Rng): Context {
  return { turn: 1, mine: [], theirs: [], rules, memory: {}, random: rng };
}

/** Each player keeps its own copy of the history, so tampering only misleads itself. */
function record(a: Context, b: Context, moveA: string, moveB: string) {
  a.mine.push(moveA);
  a.theirs.push(moveB);
  b.mine.push(moveB);
  b.theirs.push(moveA);
}

function playContest(askA: Ask, askB: Ask, rules: Rules, rng: Rng): [number, number] {
  const { win, injury, time, turns } = rules;
  const a = player(rules, rng);
  const b = player(rules, rng);
  let previous = '';
  for (let turn = 1; turn <= turns; turn++) {
    a.turn = b.turn = turn;
    const x = askA(a);
    const y = askB(b);
    if (x === 'retreat' || y === 'retreat') {
      return [x === 'retreat' ? 0 : win, y === 'retreat' ? 0 : win];
    }
    const now = `${x}/${y}`;
    if (now === previous) {
      // Expected values: either fighter is equally likely to be the injured one.
      if (now === 'escalate/escalate') return [(win - injury) / 2, (win - injury) / 2];
      if (now === 'escalate/display') return [win, -injury];
      if (now === 'display/escalate') return [-injury, win];
    }
    previous = now;
    record(a, b, x, y);
  }
  return [win / 2 - time, win / 2 - time];
}

function playCourtship(askFemale: Ask, askMale: Ask, rules: Rules, rng: Rng): [number, number] {
  const { offspring, raising, courtship, days } = rules;
  const f: Context = { ...player(rules, rng), phase: 'courtship' };
  const m: Context = { ...player(rules, rng), phase: 'courtship' };
  const cost = (passed: number) => (courtship * passed) / days;
  const limit = days * 3;
  for (let turn = 1; turn <= limit; turn++) {
    f.turn = m.turn = turn;
    const passed = turn - 1;
    const her = askFemale(f);
    f.mine.push(her);
    m.theirs.push(her);
    if (her === 'leave') return [-cost(passed), -cost(passed)];
    if (her === 'mate') {
      m.phase = 'parenting';
      const stays = askMale(m) !== 'leave';
      return [
        offspring - (stays ? raising / 2 : raising) - cost(passed),
        offspring - (stays ? raising / 2 : 0) - cost(passed),
      ];
    }
    const his = askMale(m);
    m.mine.push(his);
    f.theirs.push(his);
    if (his === 'leave') return [-cost(passed), -cost(passed)];
  }
  return [-cost(limit), -cost(limit)];
}

function repeated(score: (x: string, y: string, r: Rules) => [number, number]): Model['play'] {
  return (askA, askB, rules, rng) => {
    const a = player(rules, rng);
    const b = player(rules, rng);
    let sumA = 0;
    let sumB = 0;
    for (let turn = 1; turn <= rules.rounds; turn++) {
      a.turn = b.turn = turn;
      const x = askA(a);
      const y = askB(b);
      const [pa, pb] = score(x, y, rules);
      sumA += pa;
      sumB += pb;
      record(a, b, x, y);
    }
    return [sumA / rules.rounds, sumB / rules.rounds];
  };
}

function strategy(id: string, name: string, blurb: string, body: string, side = 0): StrategySource {
  const code = `function decide(ctx) {\n${body
    .trim()
    .split('\n')
    .map((line) => (line ? `  ${line}` : line))
    .join('\n')}\n}\n`;
  return { id, name, blurb, side, code };
}

const hawkDove: Model = {
  id: 'hawk-dove',
  title: 'Hawk–Dove',
  chapter: 'Chapter 5',
  intro:
    'Two animals want the same thing. Fighting can win it or end in a serious injury. How much aggression can a population sustain?',
  sides: [{ name: 'Strategies', moves: ['display', 'escalate', 'retreat'] }],
  guide: [
    'Retreat, and the other animal wins.',
    'Both escalate two turns in a row: one wins, the other is injured.',
    'Escalate two turns in a row against an animal that only displays: it is injured.',
    'If nobody backs down before the last turn, both pay the time cost and either may win.',
  ],
  template: [
    `function decide(ctx) {
  // Return "display", "escalate" or "retreat".
  const last = ctx.theirs.at(-1);
  if (last === "escalate") return "retreat";
  return ctx.random() < 0.2 ? "escalate" : "display";
}
`,
  ],
  rules: [
    { key: 'win', label: 'Value of winning', min: 0, max: 200, step: 5, value: 50 },
    { key: 'injury', label: 'Cost of injury', min: 0, max: 300, step: 5, value: 100 },
    { key: 'time', label: 'Cost of a long display', min: 0, max: 50, step: 1, value: 10 },
    { key: 'turns', label: 'Turns in a contest', min: 4, max: 40, step: 1, value: 12 },
  ],
  strategies: [
    strategy('hawk', 'Hawk', 'Always fights until it wins or is injured.', 'return "escalate";'),
    strategy(
      'dove',
      'Dove',
      'Only displays. Runs from an attack.',
      'return ctx.theirs.at(-1) === "escalate" ? "retreat" : "display";',
    ),
    strategy(
      'retaliator',
      'Retaliator',
      'Displays, but fights back when attacked.',
      'return ctx.theirs.at(-1) === "escalate" ? "escalate" : "display";',
    ),
    strategy(
      'bully',
      'Bully',
      'Attacks, then runs if the other fights back.',
      'return ctx.theirs.at(-1) === "escalate" ? "retreat" : "escalate";',
    ),
    strategy(
      'prober',
      'Prober-Retaliator',
      'A Retaliator that tries one attack now and then.',
      `
const attacked = ctx.theirs.at(-1) === "escalate";
const wasMyProbe = ctx.memory.probedOn === ctx.turn - 2;
if (attacked) return wasMyProbe ? "display" : "escalate";

if (!ctx.memory.probedOn && ctx.turn > 1 && ctx.random() < 0.1) {
  ctx.memory.probedOn = ctx.turn;
  return "escalate";
}
return "display";`,
    ),
  ],
  scenarios: [
    { name: 'Hawks and Doves', mix: { hawk: 50, dove: 50 } },
    { name: 'One Hawk among Doves', mix: { hawk: 1, dove: 99 } },
    {
      name: 'All five strategies',
      mix: { hawk: 20, dove: 20, retaliator: 20, bully: 20, prober: 20 },
    },
    { name: 'Cheap injuries', mix: { hawk: 50, dove: 50 }, rules: { injury: 40 } },
  ],
  play: playContest,
};

const sexes: Model = {
  id: 'sexes',
  title: 'Battle of the Sexes',
  chapter: 'Chapter 9',
  intro:
    'Raising young is costly, and either parent gains by leaving the work to the other. Each sex is the environment of the other, so the two populations evolve together.',
  sides: [
    { name: 'Females', moves: ['wait', 'mate', 'leave'] },
    { name: 'Males', moves: ['court', 'stay', 'leave'] },
  ],
  guide: [
    'Each day the female moves first: wait, mate or leave.',
    'If she waits, the male courts for a day or leaves. Both pay for each day.',
    'After mating, ctx.phase is "parenting". The male stays and shares the work, or leaves her with all of it.',
    'ctx.rules.days is the length of a full courtship. A male sees her move for the day in ctx.theirs.',
  ],
  template: [
    `function decide(ctx) {
  // Return "wait", "mate" or "leave".
  return ctx.turn > 2 ? "mate" : "wait";
}
`,
    `function decide(ctx) {
  // During courtship return "court" or "leave".
  // During parenting return "stay" or "leave".
  if (ctx.phase === "parenting") return "leave";
  return "court";
}
`,
  ],
  rules: [
    { key: 'offspring', label: 'Value of offspring', min: 0, max: 50, step: 1, value: 15 },
    { key: 'raising', label: 'Cost of raising young', min: 0, max: 60, step: 1, value: 20 },
    { key: 'courtship', label: 'Cost of a full courtship', min: 0, max: 20, step: 1, value: 3 },
    { key: 'days', label: 'Days in a full courtship', min: 1, max: 20, step: 1, value: 5 },
  ],
  strategies: [
    strategy(
      'coy',
      'Coy',
      'Mates only after a full courtship.',
      'return ctx.turn > ctx.rules.days ? "mate" : "wait";',
    ),
    strategy('fast', 'Fast', 'Mates at once with anyone.', 'return "mate";'),
    strategy(
      'faithful',
      'Faithful',
      'Courts as long as it takes, then helps raise the young.',
      'return ctx.phase === "parenting" ? "stay" : "court";',
      1,
    ),
    strategy('philanderer', 'Philanderer', 'Never courts, never stays.', 'return "leave";', 1),
  ],
  scenarios: [
    { name: 'All four strategies', mix: { coy: 50, fast: 50, faithful: 50, philanderer: 50 } },
    { name: 'Mostly coy and faithful', mix: { coy: 95, fast: 5, faithful: 95, philanderer: 5 } },
    {
      name: 'Costly courtship',
      mix: { coy: 50, fast: 50, faithful: 50, philanderer: 50 },
      rules: { courtship: 8 },
    },
  ],
  play: playCourtship,
};

const altruism: Model = {
  id: 'altruism',
  title: 'Reciprocal Altruism',
  chapter: 'Chapter 10',
  intro:
    'Birds need help removing parasites they cannot reach. Helping costs a little and being helped is worth a lot. What happens to those who never return the favour?',
  sides: [{ name: 'Strategies', moves: ['help', 'refuse'] }],
  guide: [
    'The same two birds meet several times. Both choose at each meeting.',
    'Helping costs you. Being helped benefits you.',
  ],
  template: [
    `function decide(ctx) {
  // Return "help" or "refuse".
  const refusals = ctx.theirs.filter((move) => move === "refuse").length;
  return refusals > 1 ? "refuse" : "help";
}
`,
  ],
  rules: [
    { key: 'benefit', label: 'Value of being helped', min: 0, max: 20, step: 0.5, value: 5 },
    { key: 'cost', label: 'Cost of helping', min: 0, max: 20, step: 0.5, value: 2 },
    { key: 'rounds', label: 'Meetings per pair', min: 1, max: 50, step: 1, value: 4 },
  ],
  strategies: [
    strategy('sucker', 'Sucker', 'Helps everyone, every time.', 'return "help";'),
    strategy('cheat', 'Cheat', 'Accepts help and never gives it.', 'return "refuse";'),
    strategy(
      'grudger',
      'Grudger',
      'Helps until refused once, then never again.',
      'return ctx.theirs.includes("refuse") ? "refuse" : "help";',
    ),
  ],
  scenarios: [
    { name: 'Suckers, Cheats and Grudgers', mix: { sucker: 60, cheat: 10, grudger: 30 } },
    { name: 'Suckers and Cheats', mix: { sucker: 90, cheat: 10 } },
    { name: 'Too few Grudgers', mix: { cheat: 90, grudger: 10 } },
    {
      name: 'Few Grudgers, living with kin',
      mix: { cheat: 90, grudger: 10 },
      env: { kin: 0.25 },
    },
  ],
  play: repeated((x, y, { benefit, cost }) => [
    (y === 'help' ? benefit : 0) - (x === 'help' ? cost : 0),
    (x === 'help' ? benefit : 0) - (y === 'help' ? cost : 0),
  ]),
};

const dilemma: Model = {
  id: 'dilemma',
  title: 'Prisoner’s Dilemma',
  chapter: 'Chapter 12',
  intro:
    'Defecting pays more whatever the other player does, yet both do better if both cooperate. Repeating the game changes which strategies win.',
  sides: [{ name: 'Strategies', moves: ['cooperate', 'defect'] }],
  guide: [
    'The same two players meet for a set number of rounds. Both choose at the same time.',
    'Scores are averaged over the rounds.',
  ],
  template: [
    `function decide(ctx) {
  // Return "cooperate" or "defect".
  if (ctx.turn === 1) return "cooperate";
  const last = ctx.theirs.at(-1);
  if (last === "defect" && ctx.random() < 0.3) return "cooperate";
  return last;
}
`,
  ],
  rules: [
    { key: 'temptation', label: 'You defect, they cooperate', min: -5, max: 15, step: 0.5, value: 5 },
    { key: 'reward', label: 'Both cooperate', min: -5, max: 15, step: 0.5, value: 3 },
    { key: 'punishment', label: 'Both defect', min: -5, max: 15, step: 0.5, value: 1 },
    { key: 'sucker', label: 'You cooperate, they defect', min: -5, max: 15, step: 0.5, value: 0 },
    { key: 'rounds', label: 'Rounds per match', min: 1, max: 200, step: 1, value: 50 },
  ],
  strategies: [
    strategy(
      'tft',
      'Tit for Tat',
      'Cooperates first, then copies the last move.',
      'return ctx.theirs.at(-1) ?? "cooperate";',
    ),
    strategy('all-d', 'Always Defect', 'Defects every time.', 'return "defect";'),
    strategy('all-c', 'Always Cooperate', 'Cooperates every time.', 'return "cooperate";'),
    strategy(
      'grudge',
      'Grudger',
      'Cooperates until crossed, then always defects.',
      'return ctx.theirs.includes("defect") ? "defect" : "cooperate";',
    ),
    strategy(
      'tf2t',
      'Tit for Two Tats',
      'Defects only after two defections in a row.',
      `
const twice = ctx.theirs.at(-1) === "defect" && ctx.theirs.at(-2) === "defect";
return twice ? "defect" : "cooperate";`,
    ),
    strategy(
      'naive-prober',
      'Naive Prober',
      'Tit for Tat with an occasional unprovoked defection.',
      `
if (ctx.random() < 0.1) return "defect";
return ctx.theirs.at(-1) ?? "cooperate";`,
    ),
    strategy(
      'remorseful-prober',
      'Remorseful Prober',
      'Probes, but accepts one retaliation without hitting back.',
      `
const retaliation = ctx.memory.probedOn === ctx.turn - 2;
if (retaliation) return "cooperate";
if (ctx.theirs.at(-1) === "defect") return "defect";
if (ctx.random() < 0.1) {
  ctx.memory.probedOn = ctx.turn;
  return "defect";
}
return "cooperate";`,
    ),
    strategy(
      'suspicious-tft',
      'Suspicious Tit for Tat',
      'Defects first, then copies the last move.',
      'return ctx.theirs.at(-1) ?? "defect";',
    ),
    strategy(
      'random',
      'Random',
      'Flips a coin.',
      'return ctx.random() < 0.5 ? "cooperate" : "defect";',
    ),
  ],
  scenarios: [
    {
      name: 'Nice and nasty',
      mix: { tft: 20, 'all-d': 20, 'all-c': 20, 'naive-prober': 20, random: 20 },
    },
    {
      name: 'Tit for Tat enters a world of defectors',
      mix: { tft: 5, 'all-d': 95 },
      env: { kin: 0.05 },
    },
    {
      name: 'One-shot game between neighbours',
      mix: { 'all-c': 70, 'all-d': 30 },
      rules: { rounds: 1, temptation: 4, reward: 3, punishment: 0.5, sucker: 0 },
      env: { structure: 'grid', size: 50, mutation: 0, chance: false },
    },
    {
      name: 'Mistakes happen',
      mix: { tft: 25, tf2t: 25, grudge: 25, 'all-d': 25 },
      env: { mistakes: 0.05 },
    },
  ],
  play: repeated((x, y, r) => {
    if (x === 'cooperate') return y === 'cooperate' ? [r.reward, r.reward] : [r.sucker, r.temptation];
    return y === 'cooperate' ? [r.temptation, r.sucker] : [r.punishment, r.punishment];
  }),
};

export const MODELS: Model[] = [hawkDove, sexes, altruism, dilemma];

export function getModel(id: string): Model | undefined {
  return MODELS.find((m) => m.id === id);
}

export function defaultRules(model: Model): Rules {
  return Object.fromEntries(model.rules.map((r) => [r.key, r.value]));
}
