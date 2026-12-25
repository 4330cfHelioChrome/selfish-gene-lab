import { defaultRules, getModel } from './models';
import { DEFAULT_ENV, type Environment, type Model, type Rules, type StrategySource } from './types';

export const MAX_ACTIVE = 8;
const MAX_CODE = 20_000;

export interface Setup {
  modelId: string;
  rules: Rules;
  env: Environment;
  /** Starting weight of each active strategy. */
  mix: Record<string, number>;
  custom: StrategySource[];
}

/** Allowed range of every numeric environment setting. */
export const ENV_LIMITS = {
  size: [10, 60],
  kin: [0, 1],
  selection: [0.1, 10],
  mutation: [0, 0.1],
  mistakes: [0, 0.5],
  seed: [0, 999_999],
} as const;

const isObject = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null;

function clamp(value: unknown, min: number, max: number, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.min(max, Math.max(min, value)) : fallback;
}

/** Keeps only well-formed custom strategies. Used for links and saved data alike. */
export function cleanCustom(list: unknown, model: Model): StrategySource[] {
  if (!Array.isArray(list)) return [];
  return list.filter(isObject).flatMap(({ id, name, side, code }) =>
    typeof id === 'string' &&
    /^c-[a-z0-9]{1,20}$/.test(id) &&
    typeof name === 'string' &&
    name.trim() &&
    typeof code === 'string' &&
    code.length <= MAX_CODE &&
    typeof side === 'number' &&
    model.sides[side]
      ? [{ id, name: name.trim().slice(0, 40), side, code, blurb: 'Your own strategy.' }]
      : [],
  );
}

export function encodeSetup(setup: Setup): string {
  const bytes = new TextEncoder().encode(JSON.stringify(setup));
  let binary = '';
  for (const b of bytes) binary += String.fromCharCode(b);
  return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

/** Reads a shared setup. Returns null if it cannot be used; out-of-range numbers are clamped. */
export function decodeSetup(text: string): Setup | null {
  let raw: unknown;
  try {
    const binary = atob(text.replaceAll('-', '+').replaceAll('_', '/'));
    raw = JSON.parse(new TextDecoder().decode(Uint8Array.from(binary, (c) => c.charCodeAt(0))));
  } catch {
    return null;
  }
  if (!isObject(raw) || typeof raw.modelId !== 'string') return null;
  const model = getModel(raw.modelId);
  if (!model) return null;

  const rules = defaultRules(model);
  const givenRules = isObject(raw.rules) ? raw.rules : {};
  for (const r of model.rules) rules[r.key] = clamp(givenRules[r.key], r.min, r.max, r.value);
  for (const key of ['turns', 'rounds', 'days']) if (key in rules) rules[key] = Math.round(rules[key]);

  const e = isObject(raw.env) ? raw.env : {};
  const number = (key: keyof typeof ENV_LIMITS) =>
    clamp(e[key], ENV_LIMITS[key][0], ENV_LIMITS[key][1], DEFAULT_ENV[key]);
  const env: Environment = {
    size: Math.round(number('size')),
    structure: e.structure === 'grid' && model.sides.length === 1 ? 'grid' : 'mixed',
    kin: number('kin'),
    selection: number('selection'),
    mutation: number('mutation'),
    mistakes: number('mistakes'),
    chance: typeof e.chance === 'boolean' ? e.chance : DEFAULT_ENV.chance,
    seed: Math.round(number('seed')),
  };

  const custom = cleanCustom(raw.custom, model);
  const known = [...model.strategies, ...custom];
  const mix: Record<string, number> = {};
  for (const [id, weight] of Object.entries(isObject(raw.mix) ? raw.mix : {})) {
    if (known.some((s) => s.id === id) && Object.keys(mix).length < MAX_ACTIVE) mix[id] = clamp(weight, 0, 100, 0);
  }
  const everySide = model.sides.every((_, side) => known.some((s) => s.side === side && s.id in mix));
  return everySide ? { modelId: model.id, rules, env, mix, custom: custom.filter((s) => s.id in mix) } : null;
}
