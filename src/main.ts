import '@fontsource-variable/familjen-grotesk';
import './styles.css';
import { balance, trend, verdicts } from './engine/analysis';
import { createPopulation, normalise, type Population, step } from './engine/evolve';
import { defaultRules, getModel, MODELS } from './engine/models';
import { cleanCustom, decodeSetup, ENV_LIMITS, encodeSetup, MAX_ACTIVE, type Setup } from './engine/share';
import { DEFAULT_ENV, type Model, type PayoffTable, type Scenario, type StrategySource } from './engine/types';
import { type Failure, type Job, playAll } from './runner';
import { ShareChart } from './ui/chart';
import { $, h, percent } from './ui/dom';
import { drawField, glyph } from './ui/glyphs';

const STORE = 'selfish-gene-lab.strategies';
const HISTORY = 5000;

let model: Model = MODELS[0];
let setup: Omit<Setup, 'custom'>;
/** The user's own strategies, by model. */
const library: Record<string, StrategySource[]> = loadLibrary();
/** Shape and tone of each active strategy. Kept until it is removed. */
let slots = new Map<string, number>();

let table: PayoffTable | null = null;
let failure: Failure | null = null;
let job: Job | null = null;
let population: Population;
let history: number[][][] = []; // [side][generation][strategy]
let firstGeneration = 0;
let charts: ShareChart[] = [];
let canvases: HTMLCanvasElement[] = [];
let playing = !matchMedia('(prefers-reduced-motion: reduce)').matches;
let perSecond = 20;

// ---------- Strategies and setup ----------

function loadLibrary(): Record<string, StrategySource[]> {
  let saved: Record<string, unknown> = {};
  try {
    saved = JSON.parse(localStorage.getItem(STORE) ?? '{}') ?? {};
  } catch {
    // Unreadable or blocked storage: start with an empty library.
  }
  return Object.fromEntries(MODELS.map((m) => [m.id, cleanCustom(saved[m.id], m)]));
}

function saveLibrary() {
  try {
    localStorage.setItem(STORE, JSON.stringify(library));
  } catch {
    notify('This browser blocked saving. Your strategies will be gone when you close the page.');
  }
}

const known = () => [...model.strategies, ...library[model.id]];
const active = () => known().filter((s) => s.id in setup.mix);
const activeOn = (side: number) => active().filter((s) => s.side === side);
const slotOf = (s: StrategySource) => slots.get(s.id)!;

function assignSlots() {
  const kept = new Map([...slots].filter(([id]) => id in setup.mix));
  const all = known();
  for (const s of active()) {
    if (kept.has(s.id)) continue;
    const used = new Set(kept.values());
    const own = all.indexOf(s);
    let slot = own < MAX_ACTIVE && !used.has(own) ? own : 0;
    while (used.has(slot)) slot++;
    kept.set(s.id, slot);
  }
  slots = kept;
}

function applyScenario(scenario: Scenario) {
  setup = {
    modelId: model.id,
    rules: { ...defaultRules(model), ...scenario.rules },
    env: { ...DEFAULT_ENV, ...scenario.env },
    mix: { ...scenario.mix },
  };
}

function openModel(next: Model) {
  model = next;
  slots = new Map();
  applyScenario(model.scenarios[0]);
  renderAll();
}

// ---------- Running ----------

/** Puts the starting mix back and clears the chart. */
function restart() {
  population = createPopulation(
    model.sides.map((_, side) => activeOn(side).map((s) => setup.mix[s.id])),
    setup.env,
  );
  history = population.sides.map((s) => [s.shares]);
  firstGeneration = 0;
  paint();
}

/** Plays all pairs again. The population carries on once the new payoffs arrive. */
async function rebuild() {
  job?.cancel();
  const mine = (job = playAll({
    modelId: model.id,
    strategies: active(),
    rules: setup.rules,
    mistakes: setup.env.mistakes,
    seed: setup.env.seed,
  }));
  $('payoffs').classList.add('stale');
  const result = await mine.result;
  if (job !== mine) return;
  job = null;
  failure = 'failure' in result ? result.failure : null;
  table = 'table' in result ? result.table : null;
  renderPayoffs();
  renderFailure();
  renderTransport();
  paint();
}

let rebuildTimer = 0;
function rebuildSoon() {
  clearTimeout(rebuildTimer);
  rebuildTimer = window.setTimeout(() => void rebuild(), 150);
}

function advance() {
  if (!table) return;
  step(population, table, setup.env);
  population.sides.forEach((s, i) => history[i].push(s.shares));
  if (history[0].length > HISTORY * 1.2) {
    const extra = history[0].length - HISTORY;
    for (const side of history) side.splice(0, extra);
    firstGeneration += extra;
  }
}

let before = 0;
let owed = 0;
function frame(now: number) {
  const elapsed = Math.min(now - before, 100);
  before = now;
  if (playing && table && !job) {
    owed += (elapsed / 1000) * perSecond;
    const steps = Math.floor(owed);
    owed -= steps;
    for (let i = 0; i < steps; i++) advance();
    if (steps) paint();
  }
  requestAnimationFrame(frame);
}

// ---------- Drawing ----------

function paint() {
  population.sides.forEach((side, i) => {
    const strategies = activeOn(i);
    drawField(canvases[i], side.cells, strategies.map(slotOf));
    canvases[i].setAttribute(
      'aria-label',
      `${model.sides[i].name}: ${strategies.map((s, k) => `${percent(side.shares[k])} ${s.name}`).join(', ')}`,
    );
    charts[i].update(history[i], firstGeneration);
  });
  $('generation').textContent = `Generation ${population.generation.toLocaleString('en')}`;
  const text = readout();
  if ($('readout').textContent !== text) $('readout').textContent = text;
  if ($<HTMLDetailsElement>('data').open) renderData();
}

const list = (parts: string[]) =>
  parts.length < 2 ? parts.join('') : `${parts.slice(0, -1).join(', ')} and ${parts.at(-1)}`;

function readout(): string {
  if (failure) return `${nameOf(failure.strategyId)} has a problem in its code.`;
  if (!table) return 'Playing every pair of strategies…';
  if (population.generation === 0 && !playing) return 'Press Play to start.';
  return history
    .map((h, i) => {
      const names = activeOn(i).map((s) => s.name);
      const who = model.sides.length > 1 ? `${model.sides[i].name}: ` : '';
      const t = trend(h);
      if (t.kind === 'won') return `${who}${names[t.winner]} has taken over.`;
      if (t.kind === 'settled') {
        const parts = t.shares
          .map((s, k) => ({ s, name: names[k] }))
          .filter((p) => p.s >= 0.01)
          .sort((a, b) => b.s - a.s);
        return `${who}settled near ${list(parts.map((p) => `${percent(p.s)} ${p.name}`))}.`;
      }
      const leader = h.at(-1)!.reduce((best, v, k, all) => (v > all[best] ? k : best), 0);
      return `${who}still changing. ${names[leader]} leads.`;
    })
    .map((s) => s[0].toUpperCase() + s.slice(1))
    .join(' ');
}

const nameOf = (id: string) => known().find((s) => s.id === id)?.name ?? 'A strategy';

function renderStage() {
  canvases = model.sides.map(() => h('canvas', { attrs: { role: 'img' } }));
  charts = model.sides.map(
    (side, i) => new ShareChart(side.name, activeOn(i).map((s) => ({ name: s.name, slot: slotOf(s) }))),
  );
  const titled = model.sides.length > 1;
  $('fields').className = titled ? 'pair' : '';
  $('fields').replaceChildren(
    ...canvases.map((c, i) => h('figure', {}, c, titled && h('figcaption', { textContent: model.sides[i].name }))),
  );
  $('charts').replaceChildren(
    ...charts.flatMap((c, i) => [
      h('h2', { textContent: titled ? `${model.sides[i].name} over time` : 'Share of the population over time' }),
      c.el,
    ]),
  );
}

function renderTransport() {
  const play = $<HTMLButtonElement>('play');
  play.textContent = playing ? 'Pause' : 'Play';
  play.disabled = $<HTMLButtonElement>('step').disabled = !table;
}

function renderPayoffs() {
  const box = $('payoffs');
  box.classList.remove('stale');
  if (!table) {
    box.replaceChildren(h('p', { textContent: 'The table appears once every strategy runs without errors.' }));
    return;
  }
  const { rows, cols } = table;
  const twoSided = model.sides.length > 1;
  const left = activeOn(0);
  const top = twoSided ? activeOn(1) : left;
  const number = (n: number) => String(Math.round(n * 100) / 100).replace('-', '−');
  const label = (s: StrategySource) => h('span', { className: 'tag' }, glyph(slotOf(s)), s.name);
  const judged = twoSided ? [] : verdicts(table);
  const verdictText = judged.map((v) =>
    v.kind === 'stable' ? 'No' : v.kind === 'invaded' ? `Yes, by ${left[v.by].name}` : `No, but ${left[v.by].name} does as well`,
  );
  const grid = h(
    'table',
    {},
    h(
      'thead',
      {},
      h(
        'tr',
        {},
        h('th', { textContent: twoSided ? 'Female / male' : 'Meets' }),
        !twoSided && h('th', { className: 'verdict', textContent: 'Can it be invaded?' }),
        ...top.map((s) => h('th', {}, label(s))),
      ),
    ),
    h(
      'tbody',
      {},
      ...left.map((s, i) =>
        h(
          'tr',
          {},
          h('th', {}, label(s)),
          !twoSided && h('td', { className: 'verdict', textContent: verdictText[i] }),
          ...top.map((_, j) =>
            h('td', { textContent: twoSided ? `${number(rows[i][j])} / ${number(cols[j][i])}` : number(rows[i][j]) }),
          ),
        ),
      ),
    ),
  );
  const notes = [
    twoSided
      ? 'Each cell shows what the female gets, then what the male gets.'
      : 'Each row shows what that strategy gets from meeting each other one. “Can it be invaded?” asks whether a few newcomers could spread in a population made up of that strategy alone, with random meetings.',
  ];
  const b = balance(table, twoSided);
  if (b && setup.env.structure === 'mixed' && !setup.env.kin) {
    const points = b.first.map((share, side) => {
      const [x, y] = activeOn(side);
      return `${percent(share)} ${x.name} and ${percent(1 - share)} ${y.name}`;
    });
    notes.push(
      b.kind === 'mix'
        ? `Balance point: ${points[0]}. Both do equally well there, and the population returns to it.`
        : b.kind === 'cycle'
          ? `Balance point: ${points.join('; ')}. The populations circle around it.`
          : `Tipping point: ${points.join('; ')}. Past it, the more common strategy takes over.`,
    );
  }
  box.replaceChildren(
    h('div', { className: 'scroll', tabIndex: 0 }, grid),
    ...notes.map((n) => h('p', { textContent: n })),
  );
}

/** Up to 25 evenly spaced generations as numbers. */
function renderData() {
  const total = history[0].length;
  const every = Math.max(1, Math.ceil(total / 25));
  const strategies = model.sides.map((_, i) => activeOn(i));
  const picks = Array.from({ length: total }, (_, k) => k).filter((k) => k % every === 0 || k === total - 1);
  $('data-table').replaceChildren(
    h('thead', {}, h('tr', {}, ...['Generation', ...strategies.flat().map((s) => s.name)].map((t) => h('th', { textContent: t })))),
    h(
      'tbody',
      {},
      ...picks.map((k) =>
        h(
          'tr',
          {},
          h('th', { textContent: String(firstGeneration + k) }),
          ...strategies.flatMap((side, i) => side.map((_, j) => h('td', { textContent: percent(history[i][k][j]) }))),
        ),
      ),
    ),
  );
}

// ---------- Controls ----------

function slider(
  label: string,
  { min, max, step, value }: { min: number; max: number; step: number; value: number },
  format: (n: number) => string,
  onInput: (n: number) => void,
) {
  const out = h('output', { textContent: format(value) });
  const input = h('input', { type: 'range', min: String(min), max: String(max), step: String(step) });
  input.value = String(value);
  input.oninput = () => {
    out.textContent = format(input.valueAsNumber);
    onInput(input.valueAsNumber);
  };
  return h('label', { className: 'slider' }, h('span', { textContent: label }), out, input);
}

function renderStrategies() {
  const outputs: { side: number; id: string; out: HTMLOutputElement }[] = [];
  const updateShares = () => {
    model.sides.forEach((_, side) => {
      const shares = normalise(activeOn(side).map((s) => setup.mix[s.id]));
      activeOn(side).forEach((s, i) => {
        outputs.find((o) => o.id === s.id)!.out.textContent = percent(shares[i]);
      });
    });
  };
  const row = (s: StrategySource) => {
    const mine = s.id.startsWith('c-');
    const out = h('output');
    outputs.push({ side: s.side, id: s.id, out });
    const input = h('input', {
      type: 'range',
      min: '0',
      max: '100',
      attrs: { 'aria-label': `Starting share of ${s.name}` },
      oninput: () => {
        setup.mix[s.id] = input.valueAsNumber;
        updateShares();
        restart();
      },
    });
    input.value = String(setup.mix[s.id]);
    return h(
      'li',
      { attrs: { 'data-id': s.id } },
      glyph(slotOf(s)),
      h('strong', { textContent: s.name }),
      out,
      h('p', { textContent: s.blurb }),
      input,
      h(
        'div',
        { className: 'links' },
        h('button', { textContent: mine ? 'Edit code' : 'Copy and edit code', onclick: () => void edit(mine ? { editing: s } : { copyOf: s }) }),
        activeOn(s.side).length > 1 &&
          h('button', {
            textContent: 'Remove',
            attrs: { 'aria-label': `Remove ${s.name}` },
            onclick: () => {
              delete setup.mix[s.id];
              rosterChanged();
            },
          }),
      ),
    );
  };
  const full = Object.keys(setup.mix).length >= MAX_ACTIVE;
  const idle = known().filter((s) => !(s.id in setup.mix));
  const add = h(
    'select',
    {
      disabled: full,
      attrs: { 'aria-label': 'Add a strategy' },
      onchange: () => {
        setup.mix[add.value] = 20;
        rosterChanged();
      },
    },
    h('option', { value: '', textContent: full ? `${MAX_ACTIVE} strategies is the limit` : 'Add a strategy…' }),
    ...idle.map((s) =>
      h('option', {
        value: s.id,
        textContent: model.sides.length > 1 ? `${s.name} (${model.sides[s.side].name.toLowerCase()})` : s.name,
      }),
    ),
  );
  $('strategies').replaceChildren(
    ...model.sides.flatMap((side, i) => [
      h('h2', { textContent: side.name }),
      h('ul', { className: 'roster' }, ...activeOn(i).map(row)),
    ]),
    h(
      'div',
      { className: 'add' },
      idle.length > 0 && add,
      h('button', { textContent: 'Write a strategy', onclick: () => void edit({}) }),
    ),
  );
  updateShares();
  renderFailure();
}

function renderFailure() {
  document.querySelectorAll('.roster .bad').forEach((e) => e.remove());
  if (!failure) return;
  const item = document.querySelector(`.roster [data-id="${CSS.escape(failure.strategyId)}"]`);
  const message = h('p', { className: 'bad', textContent: failure.message });
  if (item) item.append(message);
  else notify(failure.message);
}

function rosterChanged() {
  assignSlots();
  renderStrategies();
  renderStage();
  restart();
  table = null;
  failure = null;
  void rebuild();
}

function renderEnvironment() {
  const { env, rules } = setup;
  const twoSided = model.sides.length > 1;
  const plain = (n: number) => String(n).replace('-', '−');
  const kinRow = slider(
    'Chance of meeting your own kind',
    { min: 0, max: 1, step: 0.01, value: env.kin },
    percent,
    (n) => {
      env.kin = n;
      renderPayoffs();
    },
  );
  kinRow.hidden = twoSided || env.structure === 'grid';
  const structure = h(
    'select',
    {
      onchange: () => {
        env.structure = structure.value as 'mixed' | 'grid';
        kinRow.hidden = env.structure === 'grid';
        renderPayoffs();
        restart();
      },
    },
    h('option', { value: 'mixed', textContent: 'Anyone in the population' }),
    h('option', { value: 'grid', textContent: 'Only their eight neighbours' }),
  );
  structure.value = env.structure;
  const chance = h('input', { type: 'checkbox', checked: env.chance, onchange: () => (env.chance = chance.checked) });
  const seed = h('input', {
    type: 'number',
    min: '0',
    max: String(ENV_LIMITS.seed[1]),
    onchange: () => {
      env.seed = Math.min(ENV_LIMITS.seed[1], Math.max(0, Math.round(seed.valueAsNumber || 0)));
      seed.value = String(env.seed);
      restart();
      void rebuild();
    },
  });
  seed.value = String(env.seed);

  $('environment').replaceChildren(
    h('h2', { textContent: 'Payoffs' }),
    ...model.rules.map((r) =>
      slider(r.label, { ...r, value: rules[r.key] }, plain, (n) => {
        rules[r.key] = n;
        rebuildSoon();
      }),
    ),
    h('h2', { textContent: 'Environment' }),
    ...(twoSided ? [] : [h('label', { className: 'field' }, 'Individuals meet', structure)]),
    slider(
      twoSided ? 'Individuals of each sex' : 'Population',
      { min: ENV_LIMITS.size[0], max: ENV_LIMITS.size[1], step: 5, value: env.size },
      (n) => (n * n).toLocaleString('en'),
      (n) => {
        env.size = n;
        restart();
      },
    ),
    kinRow,
    slider('Strength of selection', { min: 0.1, max: 10, step: 0.1, value: env.selection }, plain, (n) => (env.selection = n)),
    slider(
      'Mutation per birth',
      { min: 0, max: 0.05, step: 0.001, value: env.mutation },
      (n) => `${(n * 100).toFixed(1)}%`,
      (n) => (env.mutation = n),
    ),
    slider('Moves made by mistake', { min: 0, max: 0.5, step: 0.01, value: env.mistakes }, percent, (n) => {
      env.mistakes = n;
      rebuildSoon();
    }),
    h('label', { className: 'check' }, chance, 'Let chance affect who reproduces'),
    h('label', { className: 'field' }, 'Random seed', seed),
    h('p', {
      className: 'hint',
      textContent:
        'You can change payoffs and most settings while it runs. Changing the starting mix, population, meeting pattern or seed restarts it.',
    }),
  );
}

function renderAll() {
  assignSlots();
  table = null;
  failure = null;
  for (const m of MODELS) $(`tab-${m.id}`).setAttribute('aria-current', String(m === model));
  $('title').textContent = model.title;
  $('chapter').textContent = `The Selfish Gene, ${model.chapter.toLowerCase()}`;
  $('intro').textContent = model.intro;
  const scenario = h(
    'select',
    {
      onchange: () => {
        applyScenario(model.scenarios[Number(scenario.value)]);
        renderAll();
        const same = $('scenario').querySelector('select')!;
        same.value = scenario.value;
        same.focus();
      },
    },
    ...model.scenarios.map((s, i) => h('option', { value: String(i), textContent: s.name })),
  );
  $('scenario').replaceChildren(h('label', { className: 'field' }, 'Scenario', scenario));
  renderStrategies();
  renderEnvironment();
  renderStage();
  renderTransport();
  restart();
  void rebuild();
}

async function edit(target: { editing?: StrategySource; copyOf?: StrategySource }) {
  const { openEditor } = await import('./ui/editor');
  const mine = library[model.id];
  openEditor({
    ...target,
    model,
    side: 0,
    rules: setup.rules,
    mistakes: setup.env.mistakes,
    seed: setup.env.seed,
    onSave: (s) => {
      const at = mine.findIndex((x) => x.id === s.id);
      if (at >= 0) mine[at] = s;
      else mine.push(s);
      saveLibrary();
      if (!(s.id in setup.mix)) {
        if (Object.keys(setup.mix).length < MAX_ACTIVE) setup.mix[s.id] = 20;
        else notify(`Saved ${s.name}. Remove a strategy to make room for it.`);
      }
      rosterChanged();
    },
    onDelete: (s) => {
      mine.splice(mine.indexOf(s), 1);
      saveLibrary();
      const last = s.id in setup.mix && !known().some((k) => k.side === s.side && k.id in setup.mix);
      delete setup.mix[s.id];
      if (last) setup.mix[model.strategies.find((k) => k.side === s.side)!.id] = 50;
      rosterChanged();
    },
  });
}

let notice = 0;
function notify(text: string) {
  const box = $('notice');
  box.textContent = text;
  box.hidden = false;
  clearTimeout(notice);
  notice = window.setTimeout(() => (box.hidden = true), 6000);
}

// ---------- Links ----------

async function copyLink() {
  const used = new Set(Object.keys(setup.mix));
  const custom = library[model.id].filter((s) => used.has(s.id));
  const url = new URL(location.href);
  url.hash = encodeSetup({ ...setup, custom });
  window.history.replaceState(null, '', url);
  try {
    await navigator.clipboard.writeText(url.href);
    notify('Link copied. It holds your settings and the code of your strategies.');
  } catch {
    notify('The link is in the address bar. Copy it from there.');
  }
}

/** Opens the setup in the address bar. Returns false if there is none to open. */
function openLink(): boolean {
  if (location.hash.length < 2) return false;
  const shared = decodeSetup(location.hash.slice(1));
  if (!shared) {
    notify('This link is incomplete or damaged. Showing the default setup instead.');
    return false;
  }
  const mine = library[shared.modelId];
  const unknown = shared.custom.filter((s) => !mine.some((m) => m.code === s.code && m.side === s.side));
  const accept = () => {
    const mix: Record<string, number> = {};
    for (const [id, weight] of Object.entries(shared.mix)) {
      const theirs = shared.custom.find((s) => s.id === id);
      if (!theirs) {
        mix[id] = weight;
        continue;
      }
      let own = mine.find((m) => m.code === theirs.code && m.side === theirs.side);
      if (!own) {
        // A new id, so a shared strategy never replaces one of the user's.
        own = { ...theirs, id: `c-${Math.random().toString(36).slice(2, 10)}` };
        mine.push(own);
      }
      mix[own.id] = weight;
    }
    if (unknown.length) saveLibrary();
    model = getModel(shared.modelId)!;
    slots = new Map();
    setup = { modelId: shared.modelId, rules: shared.rules, env: shared.env, mix };
    renderAll();
  };
  if (!unknown.length) {
    accept();
    return true;
  }
  const dialog = h('dialog', { className: 'consent', attrs: { 'aria-labelledby': 'consent-title' } });
  dialog.append(
    h('h2', { id: 'consent-title', textContent: 'This link contains code' }),
    h('p', {
      textContent:
        'Someone wrote the strategies below. They run in a separate worker without network access. Run them only if you trust where the link came from.',
    }),
    ...unknown.map((s) =>
      h('details', {}, h('summary', { textContent: s.name }), h('pre', { textContent: s.code })),
    ),
    h(
      'footer',
      {},
      h('button', {
        className: 'primary',
        textContent: 'Run this code',
        onclick: () => {
          dialog.close();
          accept();
        },
      }),
      h('button', { textContent: 'Open without it', onclick: () => dialog.close() }),
    ),
  );
  dialog.addEventListener('close', () => dialog.remove());
  document.body.append(dialog);
  dialog.showModal();
  return false;
}

// ---------- Start ----------

$('tabs').replaceChildren(
  ...MODELS.map((m) => h('button', { id: `tab-${m.id}`, textContent: m.title, onclick: () => openModel(m) })),
);
$('play').onclick = () => {
  playing = !playing;
  renderTransport();
  paint();
};
$('step').onclick = () => {
  playing = false;
  renderTransport();
  advance();
  paint();
};
$('restart').onclick = restart;
$('share').onclick = () => void copyLink();
$('data').addEventListener('toggle', () => renderData());
$('speed').replaceChildren(
  // Exponential scale: 1 to about 250 generations a second.
  slider(
    'Speed',
    { min: 0, max: 8, step: 0.5, value: Math.log2(perSecond) },
    (n) => `${Math.round(2 ** n)} per second`,
    (n) => (perSecond = 2 ** n),
  ),
);
addEventListener('resize', () => paint());
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => paint());
addEventListener('hashchange', () => openLink());

if (!openLink()) openModel(MODELS[0]);
requestAnimationFrame(frame);
