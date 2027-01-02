import { afterAll, describe, expect, it } from 'vitest';
import { useLanguage } from '../core/i18n';

// The menu names its screens while it loads, so it comes after the language.
await useLanguage('en');
const { ACCOUNT, ADMIN, APP_SETTINGS, ASIDE, CREST, HOUSEHOLD, NAV } = await import('./nav');
const { screens } = await import('./search-model');

const ITEMS = [...NAV.flatMap((g) => g.items), ACCOUNT, CREST, HOUSEHOLD, APP_SETTINGS, ADMIN, ...ASIDE];
const found = (q: string) => screens(q, ITEMS).map((i) => i.path);

afterAll(() => useLanguage('pl'));

describe('the search in English', () => {
  it.each(ITEMS.map((i) => [i.label, i.path] as const))('finds "%s" by its name', (label, path) => {
    expect(found(label)).toContain(path);
  });

  it.each(ITEMS.flatMap((i) => (i.views ?? []).slice(1).map((v) => [v.label, v.path] as const)))(
    'finds the view "%s" by its name',
    (label, path) => {
      expect(found(label)).toContain(path);
    },
  );

  it.each([
    ['dashboard', '/dashboard'],
    ['envelopes', '/envelopes'],
    ['transactions', '/transactions'],
    ['jars', '/savings/jars'],
    ['loans', '/loans'],
    ['taxes', '/tax'],
    ['reports', '/reports'],
    ['household', '/household'],
    ['badges', '/crest'],
    ['crest', '/crest'],
    ['settings', '/settings'],
    ['help', '/help'],
    ['system settings', '/admin'],
    ['server', '/admin'],
  ])('finds a screen by an English word: %s', (q, path) => {
    expect(found(q)).toContain(path);
  });
});
