import type { Dossier } from './sequence';
import type { Facts, List } from './types';

export type FilterMode =
  'is' | 'not' | 'between' | 'contains' | 'lacks' | 'empty' | 'filled';

export type Filter = {
  id: number;
  field: FilterField;
  mode: FilterMode;
  /** For 'is' and 'not'. An empty string stands for nothing filled in. */
  values: string[];
  /** For 'contains' and 'lacks'. */
  text: string;
  /** For 'between'. Either end may be left open. */
  from: string;
  to: string;
};

type Source = { item: Dossier; facts?: Facts; lists: List[]; now: Date };

const text = (read: (from: Source) => string | undefined) => ({
  kind: 'text' as const,
  read: (from: Source) => [read(from) ?? ''],
});
const choice = (read: (from: Source) => string[]) => ({
  kind: 'choice' as const,
  read,
});
const number = (read: (from: Source) => number | null | undefined) => ({
  kind: 'number' as const,
  read: (from: Source) => {
    const value = read(from);
    return [value === null || value === undefined ? '' : String(value)];
  },
});

export function ageOf(born: string | undefined, now: Date): number | null {
  if (!born) return null;
  const [year, month, day] = born.split('-').map(Number);
  if (!year || !month || !day) return null;
  const before =
    now.getMonth() + 1 < month ||
    (now.getMonth() + 1 === month && now.getDate() < day);
  return now.getFullYear() - year - (before ? 1 : 0);
}

export const FILTER_FIELDS = {
  worth: { name: 'Net worth ($bn)', ...number(({ facts }) => facts?.worth) },
  country: {
    name: 'Country',
    ...choice(({ item }) => [item.contact.country.trim()]),
  },
  industry: {
    name: 'Industry',
    ...choice(({ item }) => [item.contact.industry.trim()]),
  },
  source: { name: 'Source of wealth', ...text(({ facts }) => facts?.source) },
  rank: { name: 'Forbes rank', ...number(({ facts }) => facts?.rank) },
  age: {
    name: 'Age',
    ...number(({ facts, now }) => ageOf(facts?.born, now)),
  },
  batch: {
    name: 'Batch',
    ...choice(({ item, lists }) =>
      item.memberships.length
        ? item.memberships.map(
            (row) => lists.find((one) => one.id === row.list_id)?.name ?? '',
          )
        : [''],
    ),
  },
  name: { name: 'Name', ...text(({ item }) => item.contact.name) },
  company: { name: 'Company', ...text(({ item }) => item.contact.company) },
  role: { name: 'Role', ...text(({ item }) => item.contact.role) },
  email: { name: 'Email', ...text(({ item }) => item.contact.email) },
  phone: { name: 'Phone', ...text(({ item }) => item.contact.phone) },
  address: { name: 'Address', ...text(({ item }) => item.contact.address) },
  notes: { name: 'Notes', ...text(({ item }) => item.contact.notes) },
};

export type FilterField = keyof typeof FILTER_FIELDS;

export const FILTER_MODES: Record<
  'choice' | 'number' | 'text',
  [FilterMode, string][]
> = {
  choice: [
    ['is', 'is'],
    ['not', 'is not'],
  ],
  number: [
    ['between', 'is between'],
    ['empty', 'is empty'],
    ['filled', 'is filled in'],
  ],
  text: [
    ['contains', 'contains'],
    ['lacks', 'does not contain'],
    ['empty', 'is empty'],
    ['filled', 'is filled in'],
  ],
};

export function newFilter(id: number, field: FilterField): Filter {
  const mode = FILTER_MODES[FILTER_FIELDS[field].kind][0]![0];
  return { id, field, mode, values: [], text: '', from: '', to: '' };
}

const amount = (value: string): number | null => {
  const clean = value.trim().replace(',', '.');
  return clean && Number.isFinite(Number(clean)) ? Number(clean) : null;
};

/** One still being set up hides nobody. */
export function isSet(filter: Filter): boolean {
  if (filter.mode === 'empty' || filter.mode === 'filled') return true;
  if (filter.mode === 'is' || filter.mode === 'not')
    return filter.values.length > 0;
  if (filter.mode === 'between')
    return amount(filter.from) !== null || amount(filter.to) !== null;
  return Boolean(filter.text.trim());
}

/** What one person has in a field, as it is compared and listed. */
export function valuesOf(field: FilterField, from: Source): string[] {
  return FILTER_FIELDS[field].read(from);
}

export function passes(filter: Filter, from: Source): boolean {
  if (!isSet(filter)) return true;
  const values = valuesOf(filter.field, from);
  const filled = values.some((one) => one.trim());
  switch (filter.mode) {
    case 'empty':
      return !filled;
    case 'filled':
      return filled;
    case 'is':
      return values.some((one) => filter.values.includes(one));
    case 'not':
      return !values.some((one) => filter.values.includes(one));
    case 'between': {
      if (!filled) return false;
      const value = Number(values[0]);
      const low = amount(filter.from);
      const high = amount(filter.to);
      return (low === null || value >= low) && (high === null || value <= high);
    }
    default: {
      const needle = filter.text.trim().toLowerCase();
      const has = values.some((one) => one.toLowerCase().includes(needle));
      return filter.mode === 'contains' ? has : !has;
    }
  }
}

/** The filter in words, for its button. */
export function describe(filter: Filter): string {
  const { name } = FILTER_FIELDS[filter.field];
  if (filter.mode === 'empty') return `${name}: empty`;
  if (filter.mode === 'filled') return `${name}: filled in`;
  if (!isSet(filter)) return name;
  if (filter.mode === 'between') {
    const low = amount(filter.from);
    const high = amount(filter.to);
    if (high === null) return `${name}: ${low} or more`;
    return low === null
      ? `${name}: up to ${high}`
      : `${name}: ${low} to ${high}`;
  }
  if (filter.mode === 'contains' || filter.mode === 'lacks')
    return `${name}: ${filter.mode === 'lacks' ? 'not ' : ''}“${filter.text.trim()}”`;
  const shown = filter.values.slice(0, 3).map((one) => one || 'Empty');
  const more = filter.values.length - shown.length;
  return `${name}: ${filter.mode === 'not' ? 'not ' : ''}${shown.join(', ')}${more ? ` and ${more} more` : ''}`;
}
