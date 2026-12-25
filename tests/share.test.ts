import { expect, it } from 'vitest';
import { defaultRules, getModel } from '../src/engine/models';
import { decodeSetup, encodeSetup, type Setup } from '../src/engine/share';
import { DEFAULT_ENV } from '../src/engine/types';

const setup: Setup = {
  modelId: 'hawk-dove',
  rules: { ...defaultRules(getModel('hawk-dove')!), injury: 40 },
  env: { ...DEFAULT_ENV, structure: 'grid', size: 20 },
  mix: { hawk: 30, 'c-abc': 70 },
  custom: [{ id: 'c-abc', name: '겁쟁이 🐦', side: 0, blurb: 'Your own strategy.', code: 'function decide() {}' }],
};

it('survives a round trip', () => expect(decodeSetup(encodeSetup(setup))).toEqual(setup));

it('rejects broken links', () => {
  expect(decodeSetup('')).toBeNull();
  expect(decodeSetup('%%%')).toBeNull();
  expect(decodeSetup(encodeSetup(setup).slice(0, 60))).toBeNull();
  expect(decodeSetup(encodeSetup({ ...setup, modelId: 'nope' }))).toBeNull();
  expect(decodeSetup(encodeSetup({ ...setup, mix: {} }))).toBeNull();
});

it('clamps numbers and drops malformed strategies', () => {
  const bad = decodeSetup(
    encodeSetup({
      ...setup,
      env: { ...setup.env, size: 1e9 },
      custom: [{ ...setup.custom[0], id: '<img>' }],
    }),
  )!;
  expect(bad.env.size).toBe(60);
  expect(bad.custom).toEqual([]);
  expect(bad.mix).toEqual({ hawk: 30 });
});
