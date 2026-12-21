import { describe as group, expect, it } from 'vitest';

import { ageOf, describe, newFilter, passes } from '../core/filters';

import type { Filter, FilterField } from '../core/filters';
import type { Dossier } from '../core/sequence';
import type { Facts, List } from '../core/types';

const from = (country: string, worth: number | null, source = 'Shipping') => ({
  item: {
    contact: { country, industry: 'Logistics', email: '', name: 'Ann' },
    memberships: [{ list_id: 'a' }, { list_id: 'b' }],
  } as unknown as Dossier,
  facts: { worth, source, rank: 1, born: '1960-12-20' } as Facts,
  lists: [
    { id: 'a', name: 'Batch 1' },
    { id: 'b', name: 'Billionaires' },
  ] as List[],
  now: new Date(2026, 11, 19),
});
const filter = (field: FilterField, patch: Partial<Filter> = {}) => ({
  ...newFilter(1, field),
  ...patch,
});

group('filters', () => {
  it('hides nobody until it is filled in', () => {
    for (const field of ['worth', 'country', 'source'] as const)
      expect(passes(filter(field), from('Greece', 2))).toBe(true);
  });

  it('matches an amount, with either end open', () => {
    const worth = (patch: Partial<Filter>, value: number | null) =>
      passes(filter('worth', patch), from('Greece', value));
    expect(worth({ from: '1', to: '5' }, 5)).toBe(true);
    expect(worth({ from: '1', to: '5' }, 5.1)).toBe(false);
    expect(worth({ from: '2,5' }, 3)).toBe(true);
    expect(worth({ to: '5' }, null)).toBe(false);
    expect(worth({ to: '5' }, 0)).toBe(true);
    expect(worth({ mode: 'empty' }, null)).toBe(true);
  });

  it('matches any ticked value, or none of them', () => {
    const country = (mode: 'is' | 'not', values: string[], value: string) =>
      passes(filter('country', { mode, values }), from(value, 1));
    expect(country('is', ['Greece', 'Cyprus'], 'Cyprus')).toBe(true);
    expect(country('not', ['Russia'], 'Russia')).toBe(false);
    expect(country('is', [''], '')).toBe(true);
    expect(
      passes(filter('batch', { values: ['Billionaires'] }), from('', 1)),
    ).toBe(true);
  });

  it('matches words in any case, and what is missing', () => {
    const source = { text: 'ship' };
    expect(passes(filter('source', source), from('', 1))).toBe(true);
    expect(
      passes(filter('source', { ...source, mode: 'lacks' }), from('', 1)),
    ).toBe(false);
    expect(passes(filter('email', { mode: 'filled' }), from('', 1))).toBe(
      false,
    );
  });

  it('counts age from the birthday, and describes itself', () => {
    expect(ageOf('1960-12-20', new Date(2026, 11, 19))).toBe(65);
    expect(ageOf('1960-12-19', new Date(2026, 11, 19))).toBe(66);
    expect(ageOf('', new Date())).toBeNull();
    expect(describe(filter('worth', { from: '1', to: '5' }))).toBe(
      'Net worth ($bn): 1 to 5',
    );
  });
});
