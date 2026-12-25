import { javascript } from '@codemirror/lang-javascript';
import { HighlightStyle, syntaxHighlighting } from '@codemirror/language';
import { tags } from '@lezer/highlight';
import { basicSetup, EditorView } from 'codemirror';
import type { Model, Rules, StrategySource } from '../engine/types';
import { type Job, playAll } from '../runner';
import { h } from './dom';

const colours = HighlightStyle.define([
  { tag: tags.keyword, color: 'var(--code-keyword)' },
  { tag: tags.string, color: 'var(--code-string)' },
  { tag: tags.number, color: 'var(--code-string)' },
  { tag: tags.comment, color: 'var(--muted)', fontStyle: 'italic' },
]);

export interface EditorOptions {
  model: Model;
  rules: Rules;
  mistakes: number;
  seed: number;
  /** Strategy to change. Leave out to write a new one. */
  editing?: StrategySource;
  /** Starting point for a new strategy. */
  copyOf?: StrategySource;
  side: number;
  onSave: (strategy: StrategySource) => void;
  onDelete: (strategy: StrategySource) => void;
}

const newId = () => `c-${Math.random().toString(36).slice(2, 10)}`;
const score = (n: number) => String(Math.round(n * 100) / 100).replace('-', '−');

export function openEditor(options: EditorOptions) {
  const { model, editing, copyOf } = options;
  const start = editing ?? copyOf;
  let side = start?.side ?? options.side;
  let job: Job | null = null;
  const id = editing?.id ?? newId();

  const name = h('input', {
    id: 'strategy-name',
    maxLength: 40,
    value: editing?.name ?? (copyOf ? `My ${copyOf.name}` : 'My strategy'),
  });
  const view = new EditorView({
    doc: start?.code ?? model.template[side],
    extensions: [
      basicSetup,
      javascript(),
      syntaxHighlighting(colours),
      EditorView.contentAttributes.of({ 'aria-label': 'Strategy code' }),
    ],
  });
  const report = h('div', { className: 'report', attrs: { 'aria-live': 'polite' } });
  const guide = h('div', { className: 'guide' });

  const renderGuide = () => {
    const fields: [string, string][] = [
      ['ctx.turn', '1 on the first turn'],
      ['ctx.theirs', 'the other’s earlier moves, oldest first'],
      ['ctx.mine', 'your earlier moves'],
      ['ctx.memory', 'an object to keep notes in during a match'],
      ['ctx.random()', 'a number from 0 to 1'],
      ['ctx.rules', model.rules.map((r) => r.key).join(', ')],
    ];
    if (model.sides.length > 1) fields.splice(1, 0, ['ctx.phase', '"courtship" or "parenting"']);
    guide.replaceChildren(
      h('h3', { textContent: 'Moves you can return' }),
      h('p', {}, ...model.sides[side].moves.flatMap((m) => [h('code', { textContent: `"${m}"` }), ' '])),
      h('h3', { textContent: 'What happens' }),
      h('ul', {}, ...model.guide.map((g) => h('li', { textContent: g }))),
      h('h3', { textContent: 'What you know' }),
      h('dl', {}, ...fields.flatMap(([k, v]) => [h('dt', {}, h('code', { textContent: k })), h('dd', { textContent: v })])),
    );
  };

  const draft = (): StrategySource => ({
    id,
    side,
    name: name.value.trim() || 'My strategy',
    code: view.state.doc.toString(),
    blurb: 'Your own strategy.',
  });

  /** Plays the draft against every built-in strategy. */
  const check = async (): Promise<StrategySource | null> => {
    job?.cancel();
    const mine = draft();
    const strategies = [mine, ...model.strategies];
    report.className = 'report';
    report.textContent = 'Playing against the built-in strategies…';
    job = playAll({ modelId: model.id, rules: options.rules, mistakes: options.mistakes, seed: options.seed, strategies });
    const result = await job.result;
    if ('failure' in result) {
      report.className = 'report bad';
      report.textContent = result.failure.message;
      return null;
    }
    const { rows, cols } = result.table;
    const twoSided = model.sides.length > 1;
    const own = side === 0 ? rows[0] : cols[0];
    const other = side === 0 ? cols : rows;
    const opponents = twoSided ? strategies.filter((s) => s.side !== side) : strategies;
    report.replaceChildren(
      h(
        'table',
        {},
        h('thead', {}, h('tr', {}, ...['Against', 'You get', 'They get'].map((t) => h('th', { textContent: t })))),
        h(
          'tbody',
          {},
          ...opponents.map((o, j) =>
            h(
              'tr',
              {},
              h('th', { textContent: o === mine ? 'Itself' : o.name }),
              h('td', { textContent: score(own[j]) }),
              h('td', { textContent: score(other[j][0]) }),
            ),
          ),
        ),
      ),
    );
    return mine;
  };

  const sidePicker =
    model.sides.length > 1 && !start
      ? h(
          'label',
          {},
          'For',
          h(
            'select',
            {
              onchange: (e) => {
                const untouched = view.state.doc.toString() === model.template[side];
                side = Number((e.target as HTMLSelectElement).value);
                if (untouched)
                  view.dispatch({ changes: { from: 0, to: view.state.doc.length, insert: model.template[side] } });
                renderGuide();
              },
            },
            ...model.sides.map((s, i) => h('option', { value: String(i), textContent: s.name, selected: i === side })),
          ),
        )
      : null;

  const dialog = h('dialog', { className: 'editor', attrs: { 'aria-label': 'Strategy editor' } });
  dialog.append(
    h('header', {}, h('label', {}, 'Name', name), sidePicker),
    h('div', { className: 'work' }, h('div', { className: 'code' }, view.dom, report), guide),
    h(
      'footer',
      {},
      h('button', {
        className: 'primary',
        textContent: 'Save strategy',
        onclick: async () => {
          const saved = await check();
          if (!saved || !dialog.open) return;
          options.onSave(saved);
          dialog.close();
        },
      }),
      h('button', { textContent: 'Test', onclick: () => void check() }),
      h('button', { textContent: 'Cancel', onclick: () => dialog.close() }),
      editing &&
        h('button', {
          className: 'danger',
          textContent: 'Delete strategy',
          onclick: () => {
            if (!confirm(`Delete “${editing.name}”? This cannot be undone.`)) return;
            options.onDelete(editing);
            dialog.close();
          },
        }),
    ),
  );
  dialog.addEventListener('close', () => {
    job?.cancel();
    view.destroy();
    dialog.remove();
  });
  renderGuide();
  document.body.append(dialog);
  dialog.showModal();
  view.focus();
}
