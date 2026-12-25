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
  const a: Context = { ...player(rules, rng), resident: true };
  const b: Context = { ...player(rules, rng), resident: false };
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

function playWaiting(askA: Ask, askB: Ask, rules: Rules, rng: Rng): [number, number] {
  const { win, cost, turns } = rules;
  const a = player(rules, rng);
  const b = player(rules, rng);
  for (let turn = 1; turn <= turns; turn++) {
    a.turn = b.turn = turn;
    const x = askA(a);
    const y = askB(b);
    const spent = cost * (turn - 1);
    if (x === 'leave' && y === 'leave') return [win / 2 - spent, win / 2 - spent];
    if (x === 'leave') return [-spent, win - spent];
    if (y === 'leave') return [win - spent, -spent];
    record(a, b, x, y);
  }
  return [win / 2 - cost * turns, win / 2 - cost * turns];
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
  extras: [['ctx.resident', 'true if you were here first. Every pair plays once each way.']],
  seats: true,
  samples: 400,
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
    strategy(
      'bourgeois',
      'Bourgeois',
      'Fights when it was here first. Otherwise plays Dove.',
      `
if (ctx.resident) return "escalate";
return ctx.theirs.at(-1) === "escalate" ? "retreat" : "display";`,
    ),
    strategy(
      'paradoxical',
      'Paradoxical',
      'The reverse of Bourgeois: only fights when it is the intruder.',
      `
if (!ctx.resident) return "escalate";
return ctx.theirs.at(-1) === "escalate" ? "retreat" : "display";`,
    ),
    strategy(
      'mixer',
      'Mixer',
      'Plays Hawk in 7 contests out of 12 and Dove in the rest.',
      `
ctx.memory.hawk ??= ctx.random() < 7 / 12;
if (ctx.memory.hawk) return "escalate";
return ctx.theirs.at(-1) === "escalate" ? "retreat" : "display";`,
    ),
  ],
  scenarios: [
    {
      name: 'Hawks and Doves',
      note: 'Neither side wins outright. The mix settles near 58% Hawks, where both score the same. Compare the average payoff there with the 15 an all-Dove population would get.',
      mix: { hawk: 50, dove: 50 } },
    {
      name: 'One Hawk among Doves',
      note: 'An all-Dove population pays everyone well, yet a single Hawk does better still. Watch the average payoff fall as Hawks spread.',
      mix: { hawk: 1, dove: 99 } },
    {
      name: 'Retaliators and rivals',
      note: 'Hawks destroy each other and Bullies run out of victims. Retaliators usually take most of the population, with a few Doves living safely among them.',
      mix: { hawk: 20, dove: 20, retaliator: 20, bully: 20, prober: 20 },
    },
    {
      name: 'Residents defend their ground',
      note: 'Bourgeois settles every contest by asking who was here first, so its members never injure each other. It has no edge at first and then sweeps through.',
      mix: { hawk: 40, dove: 40, bourgeois: 20 },
    },
    {
      name: 'Two opposite customs',
      note: 'Both rules avoid fights, and both are stable. Whichever starts out more common wins. Change the starting mix to tip it the other way.',
      mix: { bourgeois: 45, paradoxical: 55 },
    },
    {
      name: 'Cheap injuries',
      note: 'When winning is worth more than an injury costs, fighting always pays and Hawks take over.',
      mix: { hawk: 50, dove: 50 },
      rules: { injury: 40 },
    },
  ],
  play: playContest,
};

const attrition: Model = {
  id: 'attrition',
  title: 'War of Attrition',
  chapter: 'Chapter 5',
  intro:
    'Two animals want the same thing and neither will fight. Whoever waits longer gets it, but waiting costs both. How long should you hold out?',
  sides: [{ name: 'Strategies', moves: ['wait', 'leave'] }],
  guide: [
    'Each minute both animals choose: wait or leave.',
    'If one leaves, the other wins. If both leave together, either may win.',
    'Both pay for every minute they waited, including the winner.',
  ],
  template: [
    `function decide(ctx) {
  // Return "wait" or "leave".
  ctx.memory.limit ??= 10 + ctx.random() * 60;
  return ctx.turn > ctx.memory.limit ? "leave" : "wait";
}
`,
  ],
  samples: 600,
  rules: [
    { key: 'win', label: 'Value of winning', min: 5, max: 200, step: 5, value: 50 },
    { key: 'cost', label: 'Cost of each minute', min: 0.1, max: 5, step: 0.1, value: 1 },
    { key: 'turns', label: 'Longest wait in minutes', min: 20, max: 200, step: 5, value: 150 },
  ],
  strategies: [
    strategy('quitter', 'Quitter', 'Leaves at once.', 'return "leave";'),
    strategy('wait-15', 'Waits 15', 'Always leaves after 15 minutes.', 'return ctx.turn > 15 ? "leave" : "wait";'),
    strategy('wait-30', 'Waits 30', 'Always leaves after 30 minutes.', 'return ctx.turn > 30 ? "leave" : "wait";'),
    strategy(
      'break-even',
      'Break-Even',
      'Leaves once waiting has cost as much as the prize is worth.',
      'return ctx.turn > ctx.rules.win / ctx.rules.cost ? "leave" : "wait";',
    ),
    strategy(
      'poker-face',
      'Poker Face',
      'May leave at any moment, so nobody can predict when.',
      'return ctx.random() < ctx.rules.cost / ctx.rules.win ? "leave" : "wait";',
    ),
    strategy(
      'any-time',
      'Any Time',
      'Picks a limit at random, up to the break-even point.',
      `
const breakEven = ctx.rules.win / ctx.rules.cost;
ctx.memory.limit ??= ctx.random() * breakEven;
return ctx.turn > ctx.memory.limit ? "leave" : "wait";`,
    ),
  ],
  scenarios: [
    {
      name: 'Predictable or not',
      note: 'Any fixed limit can be beaten by waiting a little longer. Poker Face gives nothing away and usually becomes the most common.',
      mix: { quitter: 20, 'wait-15': 20, 'wait-30': 20, 'break-even': 20, 'poker-face': 20 },
    },
    {
      name: 'Fixed limits only',
      note: 'Long waiters beat short ones but ruin themselves against each other, which makes room for Quitters. No single limit can hold the population.',
      mix: { quitter: 25, 'wait-15': 25, 'wait-30': 25, 'break-even': 25 },
    },
    {
      name: 'Two kinds of unpredictable',
      note: 'Being random is not enough. Any Time becomes more likely to leave as its limit nears, and Poker Face takes advantage.',
      mix: { 'any-time': 50, 'poker-face': 50 },
    },
  ],
  play: playWaiting,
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
  extras: [['ctx.phase', '"courtship" or "parenting"']],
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
      'hasty',
      'Hasty',
      'Mates after two days of courtship.',
      'return ctx.turn > 2 ? "mate" : "wait";',
    ),
    strategy(
      'faithful',
      'Faithful',
      'Courts as long as it takes, then helps raise the young.',
      'return ctx.phase === "parenting" ? "stay" : "court";',
      1,
    ),
    strategy('philanderer', 'Philanderer', 'Never courts, never stays.', 'return "leave";', 1),
    strategy(
      'deceiver',
      'Deceiver',
      'Courts like a Faithful male, then leaves after mating.',
      'return ctx.phase === "parenting" ? "leave" : "court";',
      1,
    ),
    strategy(
      'short-suitor',
      'Short Suitor',
      'Courts for two days at most, but stays if she mates.',
      `
if (ctx.phase === "parenting") return "stay";
return ctx.turn > 2 ? "leave" : "court";`,
      1,
    ),
  ],
  scenarios: [
    {
      name: 'All four strategies',
      note: 'Coy females favour Faithful males, Faithful males make it safe to be Fast, and Fast females bring back Philanderers. The cycle never ends.',
      mix: { coy: 50, fast: 50, faithful: 50, philanderer: 50 },
    },
    {
      name: 'Mostly coy and faithful',
      note: 'A calm start does not last. Among Faithful males, a Fast female saves the cost of courtship.',
      mix: { coy: 95, fast: 5, faithful: 95, philanderer: 5 },
    },
    {
      name: 'Deceivers appear',
      note: 'Deceivers pay for courtship and then leave anyway, so being coy no longer protects a female. Every female ends up raising her young alone.',
      mix: { coy: 50, fast: 50, faithful: 45, philanderer: 45, deceiver: 10 },
    },
    {
      name: 'Costly courtship',
      note: 'If courtship costs more than it secures, Faithful males lose money on every coy female, and almost nobody breeds.',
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
    strategy(
      'forgiver',
      'Forgiver',
      'Refuses once after each refusal, then helps again.',
      'return ctx.theirs.at(-1) === "refuse" ? "refuse" : "help";',
    ),
    strategy(
      'sly-cheat',
      'Sly Cheat',
      'Acts like a Grudger, but refuses at the last meeting.',
      `
if (ctx.turn === ctx.rules.rounds) return "refuse";
return ctx.theirs.includes("refuse") ? "refuse" : "help";`,
    ),
    strategy(
      'wary',
      'Wary',
      'Refuses at first, then copies the other bird.',
      'return ctx.theirs.at(-1) ?? "refuse";',
    ),
  ],
  scenarios: [
    {
      name: 'Suckers, Cheats and Grudgers',
      note: 'Cheats feed on Suckers first. Once Suckers run short, Grudgers starve the Cheats out.',
      mix: { sucker: 60, cheat: 10, grudger: 30 } },
    {
      name: 'Suckers and Cheats',
      note: 'With nobody to punish them, Cheats win, and the average payoff falls to zero.',
      mix: { sucker: 90, cheat: 10 } },
    {
      name: 'Too few Grudgers',
      note: 'Grudgers need enough of each other to help. Below the tipping point they die out. Try releasing more of them.',
      mix: { cheat: 90, grudger: 10 } },
    {
      name: 'Few Grudgers, living with kin',
      note: 'The same 10% of Grudgers now succeed, because they meet their own kind more often than chance would allow.',
      mix: { cheat: 90, grudger: 10 },
      env: { kin: 0.25 },
    },
    {
      name: 'A cheat at the last meeting',
      note: 'If birds know which meeting is the last, refusing it costs nothing. Sly Cheats replace Grudgers, and everyone ends up slightly worse off.',
      mix: { grudger: 95, 'sly-cheat': 5 },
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
    strategy(
      'generous',
      'Generous Tit for Tat',
      'Tit for Tat that lets one defection in three pass.',
      `
if (ctx.theirs.at(-1) !== "defect") return "cooperate";
return ctx.random() < 1 / 3 ? "cooperate" : "defect";`,
    ),
    strategy(
      'pavlov',
      'Pavlov',
      'Repeats its move after a good result, switches after a bad one.',
      `
if (ctx.turn === 1) return "cooperate";
const last = ctx.mine.at(-1);
if (ctx.theirs.at(-1) === "cooperate") return last;
return last === "cooperate" ? "defect" : "cooperate";`,
    ),
    strategy(
      'gradual',
      'Gradual',
      'Punishes the first defection once, the second twice and so on, then makes peace.',
      `
const memory = ctx.memory;
memory.plan ??= [];
memory.offences ??= 0;
if (memory.plan.length > 0) return memory.plan.shift();
if (ctx.theirs.at(-1) !== "defect") return "cooperate";

memory.offences++;
for (let i = 1; i < memory.offences; i++) memory.plan.push("defect");
memory.plan.push("cooperate", "cooperate");
return "defect";`,
    ),
    strategy(
      'majority',
      'Majority',
      'Cooperates while the other has cooperated at least half the time.',
      `
const defections = ctx.theirs.filter((move) => move === "defect").length;
return defections * 2 > ctx.theirs.length ? "defect" : "cooperate";`,
    ),
    strategy(
      'detective',
      'Detective',
      'Tests you with one defection. Exploits you if you let it pass, else plays Tit for Tat.',
      `
const opening = ["cooperate", "defect", "cooperate", "cooperate"];
if (ctx.turn <= 4) return opening[ctx.turn - 1];
return ctx.theirs.includes("defect") ? ctx.theirs.at(-1) : "defect";`,
    ),
    strategy(
      'backstabber',
      'Backstabber',
      'Tit for Tat that defects in the last round.',
      `
if (ctx.turn === ctx.rules.rounds) return "defect";
return ctx.theirs.at(-1) ?? "cooperate";`,
    ),
  ],
  scenarios: [
    {
      name: 'Nice and nasty',
      note: 'Always Defect lives off Always Cooperate and Random, then collapses with them. Tit for Tat does well by never starting trouble.',
      mix: { tft: 20, 'all-d': 20, 'all-c': 20, 'naive-prober': 20, random: 20 },
    },
    {
      name: 'Tournament of eight',
      note: 'Compare the average scores below the chart, then watch who lasts. Strategies that never defect first tend to be left at the end.',
      mix: { tft: 12, 'all-d': 12, grudge: 12, tf2t: 12, pavlov: 12, gradual: 12, detective: 12, random: 12 },
    },
    {
      name: 'Tit for Tat enters a world of defectors',
      note: 'Pairs meet 50 times, so the few who cooperate gain a lot from each other, and 5% is enough. Cut the rounds to 3, restart, and they die out.',
      mix: { tft: 5, 'all-d': 95 },
    },
    {
      name: 'One-shot game between neighbours',
      note: 'Nobody meets twice, so defecting should win. Between neighbours, cooperators survive in blocks. Draw on the field to disturb them.',
      mix: { 'all-c': 70, 'all-d': 30 },
      rules: { rounds: 1, temptation: 4, reward: 3, punishment: 0.5, sucker: 0 },
      env: { structure: 'grid', size: 50, mutation: 0, chance: false },
    },
    {
      name: 'Mistakes happen',
      note: 'One slip starts a feud between two Tit for Tats and ends all trust between Grudgers. Generous Tit for Tat usually comes out ahead.',
      mix: { tft: 20, generous: 20, pavlov: 20, grudge: 20, 'all-d': 20 },
      env: { mistakes: 0.05 },
    },
    {
      name: 'Defecting in the last round',
      note: 'When the last round is known, defecting there is free. Backstabbers replace Tit for Tat. The same logic then applies to the round before.',
      mix: { tft: 95, backstabber: 5 },
      rules: { rounds: 10 },
    },
  ],
  play: repeated((x, y, r) => {
    if (x === 'cooperate') return y === 'cooperate' ? [r.reward, r.reward] : [r.sucker, r.temptation];
    return y === 'cooperate' ? [r.temptation, r.sucker] : [r.punishment, r.punishment];
  }),
};

export const MODELS: Model[] = [hawkDove, attrition, sexes, altruism, dilemma];

export function getModel(id: string): Model | undefined {
  return MODELS.find((m) => m.id === id);
}

export function defaultRules(model: Model): Rules {
  return Object.fromEntries(model.rules.map((r) => [r.key, r.value]));
}
