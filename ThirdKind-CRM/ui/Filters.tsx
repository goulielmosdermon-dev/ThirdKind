'use client';

import { useMemo, useState } from 'react';

import {
  FILTER_FIELDS,
  FILTER_MODES,
  describe,
  newFilter,
  valuesOf,
} from '../core/filters';

import { useCrm } from './client';
import s from './crm.module.css';
import { Menu } from './parts';

import type { Filter, FilterField, FilterMode } from '../core/filters';
import type { Dossier } from '../core/sequence';

/** Picks the field for one more filter. */
export function AddFilter({ onAdd }: { onAdd: (filter: Filter) => void }) {
  return (
    <Menu label="Filter +">
      {(Object.keys(FILTER_FIELDS) as FilterField[]).map((field) => (
        <button
          key={field}
          type="button"
          className={s.check}
          onClick={(event) => {
            event.currentTarget.closest('details')!.open = false;
            onAdd(newFilter(Date.now(), field));
          }}
        >
          {FILTER_FIELDS[field].name}
        </button>
      ))}
    </Menu>
  );
}

/** The filters in use. A person is shown when every one of them fits. */
export function FilterBar({
  filters,
  people,
  onChange,
}: {
  filters: Filter[];
  /** Everyone the filters choose from. */
  people: Dossier[];
  onChange: (filters: Filter[]) => void;
}) {
  return (
    <div className={s.filters} role="group" aria-label="Filters">
      {filters.map((filter) => (
        <div key={filter.id} className={s.filter}>
          <Menu label={describe(filter)} start>
            <Editor
              filter={filter}
              people={people}
              onChange={(next) =>
                onChange(
                  filters.map((one) => (one.id === next.id ? next : one)),
                )
              }
            />
          </Menu>
          <button
            type="button"
            aria-label={`Remove filter ${describe(filter)}`}
            title="Remove filter"
            onClick={() =>
              onChange(filters.filter((one) => one.id !== filter.id))
            }
          >
            ×
          </button>
        </div>
      ))}
      <button type="button" className={s.link} onClick={() => onChange([])}>
        Clear filters
      </button>
    </div>
  );
}

function Editor({
  filter,
  people,
  onChange,
}: {
  filter: Filter;
  people: Dossier[];
  onChange: (filter: Filter) => void;
}) {
  const { name, kind } = FILTER_FIELDS[filter.field];
  const set = (patch: Partial<Filter>) => onChange({ ...filter, ...patch });
  return (
    <div className={s.filterEdit}>
      <select
        aria-label={`How to match ${name}`}
        value={filter.mode}
        onChange={(event) => set({ mode: event.target.value as FilterMode })}
      >
        {FILTER_MODES[kind].map(([mode, words]) => (
          <option key={mode} value={mode}>
            {words}
          </option>
        ))}
      </select>
      {filter.mode === 'between' ? (
        <div className={s.filterRange}>
          {(['from', 'to'] as const).map((end) => (
            <input
              key={end}
              inputMode="decimal"
              aria-label={`${name}, ${end}`}
              placeholder={end === 'from' ? 'From' : 'To'}
              value={filter[end]}
              onChange={(event) => set({ [end]: event.target.value })}
            />
          ))}
        </div>
      ) : null}
      {filter.mode === 'contains' || filter.mode === 'lacks' ? (
        <input
          aria-label={`${name}, words`}
          placeholder="Words"
          value={filter.text}
          onChange={(event) => set({ text: event.target.value })}
        />
      ) : null}
      {kind === 'choice' ? (
        <Choices
          filter={filter}
          people={people}
          onPick={(values) => set({ values })}
        />
      ) : null}
    </div>
  );
}

function Choices({
  filter,
  people,
  onPick,
}: {
  filter: Filter;
  people: Dossier[];
  onPick: (values: string[]) => void;
}) {
  const { state, now } = useCrm();
  const [find, setFind] = useState('');
  const { field } = filter;
  const options = useMemo(() => {
    const counts = new Map<string, number>();
    for (const item of people)
      for (const value of new Set(
        valuesOf(field, {
          item,
          facts: state.facts[item.contact.id],
          lists: state.lists,
          now,
        }),
      ))
        counts.set(value, (counts.get(value) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  }, [field, now, people, state.facts, state.lists]);
  const needle = find.trim().toLowerCase();
  return (
    <>
      {options.length > 8 ? (
        <input
          type="search"
          aria-label={`Find in ${FILTER_FIELDS[field].name}`}
          placeholder="Find"
          value={find}
          onChange={(event) => setFind(event.target.value)}
        />
      ) : null}
      {options
        .filter(([value]) => (value || 'Empty').toLowerCase().includes(needle))
        .map(([value, count]) => (
          <label key={value} className={s.check}>
            <input
              type="checkbox"
              checked={filter.values.includes(value)}
              onChange={() =>
                onPick(
                  filter.values.includes(value)
                    ? filter.values.filter((one) => one !== value)
                    : [...filter.values, value],
                )
              }
            />
            <span className={s.grow}>{value || 'Empty'}</span>
            <span className={s.soft}>{count}</span>
          </label>
        ))}
    </>
  );
}
