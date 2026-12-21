'use client';

import { useRouter } from 'next/navigation';
import { memo, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { isSet, passes } from '../core/filters';
import {
  autoLabels,
  dossiers,
  inSection,
  isStopped,
  lastActivity,
  nextAction,
  outcomeOf,
  readyUpdates,
  updateCheckDue,
} from '../core/sequence';
import { formatDay } from '../core/time';

import { CrmContext, call, load, useCrm } from './client';
import s from './crm.module.css';
import {
  HistoryPanel,
  ReportPanel,
  ScheduleDialog,
  SettingsPanel,
  TaskDialog,
  TasksPanel,
} from './Dialogs';
import { DraftCell } from './DraftCell';
import { AddFilter, FilterBar } from './Filters';
import { LetterGallery } from './LetterGallery';
import { LetterWindow } from './LetterWindow';
import {
  Field,
  BarIcon,
  CopyIcon,
  FolderIcon,
  LabelMenu,
  LetterIcon,
  Menu,
  Tag,
  ZoneList,
} from './parts';
import { OUTCOMES, PersonPanel, UpdatesPanel } from './PersonPanel';
import { SideNav } from './SideNav';

import type { Crm } from './client';
import type { Filter } from '../core/filters';
import type { Dossier } from '../core/sequence';
import type {
  CrmState,
  List,
  Outcome,
  Section,
  TaskAction,
} from '../core/types';

type View = Section | 'everyone';

/** How many table rows are drawn at a time. */
const ROWS = 120;

/** What a place in the sidebar, or in the address, shows. */
function viewOf(to: string, lists: List[]): { view: View; list: string } {
  if (to === 'kind' || to === 'everyone') return { view: to, list: '' };
  // Lists outside Letters have no place here: their people are in 'everyone',
  // which is reached by its address only.
  const found = lists.find((one) => one.id === to && one.section === 'letters');
  return { view: 'letters', list: found?.id ?? '' };
}

type Dialog =
  'schedule' | 'report' | 'history' | 'settings' | 'tasks' | TaskAction | null;

export function CrmApp({
  initial,
  message,
  place = '',
}: {
  initial: CrmState;
  message?: string;
  place?: string;
}) {
  const [state, setState] = useState(initial);
  const [now, setNow] = useState(() => new Date());
  const router = useRouter();
  const [to, setTo] = useState(place);
  const { view, list } = viewOf(to, state.lists);
  const [outcome, setOutcome] = useState<Outcome | ''>('');
  const [label, setLabel] = useState('');
  const [filters, setFilters] = useState<Filter[]>([]);
  const [query, setQuery] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [panel, setPanel] = useState<{
    id: string;
    kind: 'person' | 'updates';
  } | null>(null);
  const [dialog, setDialog] = useState<Dialog>(null);
  const [gallery, setGallery] = useState(false);
  const [letter, setLetter] = useState('');
  const closeLetter = useCallback(() => setLetter(''), []);
  const [toast, setToast] = useState(message ?? '');
  const [saving, setSaving] = useState(0);
  const [sync, setSync] = useState('');
  const later = useRef<ReturnType<typeof setTimeout>>(undefined);
  const request = useRef(0);

  const refresh = useCallback(async () => {
    const mine = ++request.current;
    const next = await load<CrmState>('state');
    // A slower, older answer must not undo a newer one.
    if (mine === request.current) {
      setState(next);
      setNow(new Date());
    }
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = setTimeout(() => setToast(''), 6000);
    return () => clearTimeout(timer);
  }, [toast]);

  // ChatGPT writes to the same database: pick up its changes.
  useEffect(() => {
    const check = () => {
      if (document.visibilityState === 'visible')
        void refresh().catch(() => undefined);
    };
    const timer = setInterval(check, 60_000);
    document.addEventListener('visibilitychange', check);
    return () => {
      clearInterval(timer);
      document.removeEventListener('visibilitychange', check);
    };
  }, [refresh]);

  const crm: Crm = useMemo(
    () => ({
      state,
      now,
      refresh,
      notify: setToast,
      open: (id, kind) => setPanel({ id, kind }),
      async save(action, input) {
        setSaving((n) => n + 1);
        try {
          return await call(action, input);
        } finally {
          setSaving((n) => n - 1);
          clearTimeout(later.current);
          later.current = setTimeout(
            () => void refresh().catch(() => undefined),
            900,
          );
        }
      },
      async act(action, input) {
        setSaving((n) => n + 1);
        try {
          const result = await call<never>(action, input);
          await refresh();
          return result;
        } catch (error) {
          setToast(
            error instanceof Error ? error.message : 'That did not work',
          );
          await refresh().catch(() => undefined);
          return undefined;
        } finally {
          setSaving((n) => n - 1);
        }
      },
    }),
    [now, refresh, state],
  );

  const step = useCallback(
    async (action: 'undo' | 'redo') => {
      // Finish saving what is being typed, so undo acts on that.
      (document.activeElement as HTMLElement | null)?.blur?.();
      await new Promise((resolve) => setTimeout(resolve, 50));
      const result = await crm.act<{ message: string }>(action);
      if (result) setToast(result.message);
    },
    [crm],
  );
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if (!(event.metaKey || event.ctrlKey) || event.key.toLowerCase() !== 'z')
        return;
      if (letter) return;
      // Inside a field, undo belongs to the words being typed.
      if (
        (event.target as HTMLElement).closest?.(
          'input, textarea, [contenteditable]',
        )
      )
        return;
      event.preventDefault();
      void step(event.shiftKey ? 'redo' : 'undo');
    };
    document.addEventListener('keydown', key);
    return () => document.removeEventListener('keydown', key);
  }, [letter, step]);

  const all = useMemo(() => dossiers(state), [state]);
  const section: Section = view === 'kind' ? 'kind' : 'letters';
  const batch = state.lists.find((one) => one.id === list);

  const base = useMemo(() => {
    const items = [...all.values()].filter((item) =>
      view === 'everyone'
        ? true
        : batch
          ? item.memberships.some((row) => row.list_id === batch.id) &&
            !item.contact.removed_at
          : inSection(item, section, state.lists) && !item.contact.removed_at,
    );
    const position = (item: Dossier) =>
      item.memberships.find((row) => row.list_id === (batch?.id ?? 'kind'))
        ?.position ?? 0;
    return batch || view === 'kind'
      ? items.sort((a, b) => position(a) - position(b))
      : items.sort((a, b) =>
          (a.contact.company || a.contact.name).localeCompare(
            b.contact.company || b.contact.name,
          ),
        );
  }, [all, batch, section, state.lists, view]);

  const rows = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return base.filter((item) => {
      const { contact } = item;
      if (view === 'letters' && outcome && outcomeOf(item) !== outcome)
        return false;
      if (
        label === 'removed'
          ? !contact.removed_at
          : view === 'everyone' && contact.removed_at
      )
        return false;
      if (
        label &&
        label !== 'removed' &&
        ![...contact.labels, ...autoLabels(item)].includes(label)
      )
        return false;
      if (
        !filters.every((one) =>
          passes(one, {
            item,
            facts: state.facts[contact.id],
            lists: state.lists,
            now,
          }),
        )
      )
        return false;
      return (
        !needle ||
        `${contact.name} ${contact.company} ${contact.email}`
          .toLowerCase()
          .includes(needle)
      );
    });
  }, [
    base,
    filters,
    label,
    now,
    outcome,
    query,
    state.facts,
    state.lists,
    view,
  ]);

  const chosen = rows.filter((item) => picked.has(item.contact.id));
  // The last number stays readable while the bar slides away.
  const [count, setCount] = useState(0);
  if (chosen.length && chosen.length !== count) setCount(chosen.length);
  const ids = chosen.map((item) => item.contact.id);
  const dueChecks = useMemo(
    () =>
      view === 'kind'
        ? base.filter(
            (item) =>
              !isStopped(item.contact) &&
              updateCheckDue(item, state.intervalMonths, now),
          )
        : [],
    [base, now, state.intervalMonths, view],
  );
  const filtered = Boolean(query || outcome || label || filters.some(isSet));
  const toggle = useCallback((id: string) => {
    setPicked((before) => {
      const next = new Set(before);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);
  const go = (next: string) => {
    setTo(next);
    // So a reload, and the way back from the letter page, land here again.
    window.history.replaceState(
      null,
      '',
      `/CRM?list=${encodeURIComponent(next)}`,
    );
    setQuery('');
    setOutcome('');
    setLabel('');
    setFilters([]);
    setPicked(new Set());
  };

  async function runSync() {
    type Result = {
      cursor: object | null;
      added: number;
      moved: number;
      stopped: number;
      done: number;
      total: number;
      problems: string[];
    };
    let cursor: object | null = null;
    const sum = { added: 0, moved: 0, problems: [] as string[] };
    setSync('Reading Gmail');
    try {
      do {
        const result: Result = await call<Result>('sync', { cursor });
        cursor = result.cursor;
        sum.added += result.added;
        sum.moved += result.moved;
        sum.problems.push(...result.problems);
        setSync(
          `Reading Gmail ${Math.round((100 * result.done) / result.total)}%`,
        );
      } while (cursor);
      setToast(
        sum.problems[0] ??
          `${sum.added} new messages${sum.moved ? `, ${sum.moved} scheduled ones sent` : ''}`,
      );
    } catch (error) {
      setToast(error instanceof Error ? error.message : 'Sync stopped');
    }
    setSync('');
    await refresh().catch(() => undefined);
  }

  // Empty rows follow the last person, so taking people off leaves no holes.
  // They are not in the database.
  const blanks = useMemo(() => {
    if (!batch || filtered) return [];
    const last = state.memberships
      .filter((row) => row.list_id === batch.id)
      .reduce((most, row) => Math.max(most, row.position), -1);
    return Array.from(
      { length: Math.max(0, batch.rows - last - 1) },
      (_, i) => last + 1 + i,
    );
  }, [batch, filtered, state.memberships]);
  const merged: ({ item: Dossier } | { blank: number })[] = [
    ...rows.map((item) => ({ item })),
    ...blanks.map((blank) => ({ blank })),
  ];

  // Thousands of rows are drawn as they are scrolled to, not all at once.
  const showing = JSON.stringify([to, query, outcome, label, filters]);
  const [drawn, setDrawn] = useState({ showing, count: ROWS });
  if (drawn.showing !== showing) setDrawn({ showing, count: ROWS });
  const more = merged.length > drawn.count;
  const end = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!end.current) return;
    const watch = new IntersectionObserver(
      ([seen]) => {
        if (seen?.isIntersecting)
          setDrawn((was) => ({ ...was, count: was.count + ROWS }));
      },
      { rootMargin: '1500px' },
    );
    watch.observe(end.current);
    return () => watch.disconnect();
  }, [drawn, gallery, more]);

  // The newest letter to each person: in a batch, the one written for it.
  const letterTo = useMemo(() => {
    const found = new Map<string, string>();
    for (const one of state.letters)
      if (
        one.contact_id &&
        (!list || one.list_id === list) &&
        !found.has(one.contact_id)
      )
        found.set(one.contact_id, one.id);
    return found;
  }, [list, state.letters]);

  const person = panel ? all.get(panel.id) : undefined;
  const openTasks = state.tasks.filter(
    (task) => task.status === 'prepared' || task.status === 'running',
  ).length;

  return (
    <CrmContext.Provider value={crm}>
      <div className={`${s.root} ${s.shell}`}>
        <ZoneList />
        <SideNav
          lists={state.lists}
          current={list || (view === 'letters' ? 'letters' : view)}
          onGo={go}
          onNewBatch={() =>
            void crm
              .act<{ id: string }>('createBatch')
              .then((made) => made && go(made.id))
          }
          onRename={(id, name) => crm.act('updateList', { id, name })}
          letters={state.letters}
          people={state.contacts}
          onNewLetter={() =>
            void crm
              .act<{ id: string }>('saveLetter', { patch: { title: '' } })
              .then(
                (made) => made && router.push(`/CRM/write?letter=${made.id}`),
              )
          }
        />
        <main className={s.main}>
          <header className={s.bar}>
            <div className={s.top}>
              <span
                className={`${s.soft} ${s.icon}`}
                role="status"
                title={saving ? 'Saving' : 'Saved'}
              >
                <BarIcon name={saving ? 'saving' : 'saved'} />
                <span className={s.hidden}>{saving ? 'Saving' : 'Saved'}</span>
              </span>
              <button
                type="button"
                className={s.icon}
                aria-label="Undo"
                disabled={!state.undo}
                title={state.undo ? `Undo: ${state.undo}` : 'Undo'}
                onClick={() => void step('undo')}
              >
                <BarIcon name="undo" />
              </button>
              <button
                type="button"
                className={s.icon}
                aria-label="Redo"
                disabled={!state.redo}
                title={state.redo ? `Redo: ${state.redo}` : 'Redo'}
                onClick={() => void step('redo')}
              >
                <BarIcon name="redo" />
              </button>
              <button
                type="button"
                title="Sync email"
                disabled={Boolean(sync)}
                onClick={() => void runSync()}
              >
                {sync || 'SYNC'}
              </button>
              <button
                type="button"
                className={s.icon}
                aria-label="Weekly review"
                title="Weekly review"
                onClick={() => setDialog('report')}
              >
                <BarIcon name="report" />
              </button>
              <button
                type="button"
                className={s.icon}
                aria-label={openTasks ? `Tasks, ${openTasks} open` : 'Tasks'}
                title={openTasks ? `Tasks, ${openTasks} open` : 'Tasks'}
                onClick={() => setDialog('tasks')}
              >
                <BarIcon name="tasks" />
                {openTasks || null}
              </button>
              <button
                type="button"
                className={s.icon}
                aria-label="History"
                title="History"
                onClick={() => setDialog('history')}
              >
                <BarIcon name="history" />
              </button>
              <button
                type="button"
                className={s.icon}
                aria-label="Settings"
                title="Settings"
                onClick={() => setDialog('settings')}
              >
                <BarIcon name="settings" />
              </button>
              <button
                type="button"
                className={s.icon}
                aria-label="Letters as pages"
                title={
                  batch ? `Every letter of ${batch.name}` : 'Letters as pages'
                }
                aria-pressed={gallery}
                onClick={() => setGallery(!gallery)}
              >
                <FolderIcon />
              </button>
            </div>

            <div className={s.tabs}>
              {view === 'letters'
                ? OUTCOMES.map(([id, name, color]) => (
                    <button
                      key={id}
                      type="button"
                      className={s.tab}
                      aria-pressed={outcome === id}
                      onClick={() => setOutcome(outcome === id ? '' : id)}
                    >
                      <span className={s.dot} style={{ background: color }} />
                      {name}{' '}
                      {base.filter((item) => outcomeOf(item) === id).length}
                    </button>
                  ))
                : null}
              <select
                aria-label="Filter by label"
                value={label}
                onChange={(event) => setLabel(event.target.value)}
              >
                <option value="">Any label</option>
                {state.labels.map((one) => (
                  <option key={one.id} value={one.id}>
                    {one.name}
                  </option>
                ))}
                {view === 'everyone' ? (
                  <option value="removed">Removed</option>
                ) : null}
              </select>
              <input
                type="search"
                className={s.search}
                placeholder="Search"
                aria-label="Search"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
              <AddFilter onAdd={(one) => setFilters([...filters, one])} />
              <span className={s.soft}>
                {filtered ? `${rows.length} of ${base.length}` : rows.length}{' '}
                {base.length === 1 ? 'contact' : 'contacts'}
              </span>
              <span className={s.grow} />
              {batch && batch.position < 999 ? (
                <span style={{ width: 220 }}>
                  <Field
                    key={batch.id}
                    label="List name"
                    value={batch.name}
                    onSave={(name) =>
                      crm.save('updateList', { id: batch.id, name })
                    }
                  />
                </span>
              ) : null}
              {batch && batch.position < 999 ? (
                <button
                  type="button"
                  className={s.link}
                  onClick={() => {
                    const people = base.length;
                    if (
                      people &&
                      !window.confirm(
                        `Delete ${batch.name}? Nobody is deleted: its ${people} ${people === 1 ? 'person stays' : 'people stay'} under All companies.`,
                      )
                    )
                      return;
                    void crm
                      .act('deleteList', { id: batch.id })
                      .then((done) => {
                        if (!done) return;
                        go('letters');
                        setToast(`${batch.name} deleted. Undo brings it back`);
                      });
                  }}
                >
                  Delete batch
                </button>
              ) : null}
              {dueChecks.length ? (
                <button
                  type="button"
                  className={s.link}
                  onClick={() => {
                    setPicked(
                      new Set(dueChecks.map((item) => item.contact.id)),
                    );
                    setDialog('check_updates');
                  }}
                >
                  Update check due for {dueChecks.length}
                </button>
              ) : null}
            </div>
            {filters.length ? (
              <FilterBar
                filters={filters}
                people={base}
                onChange={setFilters}
              />
            ) : null}
          </header>

          {gallery ? (
            <LetterGallery
              list={list}
              only={
                filtered ? new Set(rows.map((item) => item.contact.id)) : null
              }
              onFolder={go}
              onOpen={setLetter}
              onTemplate={(id) => router.push(`/CRM/write?letter=${id}`)}
            />
          ) : (
            <>
              <div className={s.scroll}>
                <table className={s.table}>
                  <colgroup>
                    <col style={{ width: '2.6%' }} />
                    <col style={{ width: '25%' }} />
                    <col style={{ width: 44 }} />
                    <col style={{ width: '19%' }} />
                    <col style={{ width: '12%' }} />
                    <col style={{ width: '12%' }} />
                    <col style={{ width: '9%' }} />
                    <col style={{ width: '10.4%' }} />
                    <col style={{ width: '8%' }} />
                  </colgroup>
                  <thead>
                    <tr>
                      <th>
                        <input
                          type="checkbox"
                          aria-label="Select all"
                          checked={
                            rows.length > 0 && chosen.length === rows.length
                          }
                          onChange={() =>
                            setPicked(
                              chosen.length === rows.length
                                ? new Set()
                                : new Set(rows.map((item) => item.contact.id)),
                            )
                          }
                        />
                      </th>
                      <th>Draft</th>
                      <th>
                        <span className={s.hidden}>Letter</span>
                      </th>
                      <th>Name</th>
                      <th>Company</th>
                      <th>Tags</th>
                      <th>Last activity</th>
                      <th>Next action</th>
                      <th>Updates</th>
                    </tr>
                  </thead>
                  <tbody>
                    {merged
                      .slice(0, drawn.count)
                      .map((one) =>
                        'item' in one ? (
                          <PersonRow
                            key={`${one.item.contact.id}:${section}`}
                            item={one.item}
                            section={
                              view === 'everyone' &&
                              inSection(one.item, 'kind', state.lists)
                                ? 'kind'
                                : section
                            }
                            picked={picked.has(one.item.contact.id)}
                            onPick={toggle}
                            letter={letterTo.get(one.item.contact.id)}
                            onLetter={setLetter}
                          />
                        ) : (
                          <BlankRow
                            key={`${list}:${one.blank}`}
                            list={list}
                            position={one.blank}
                          />
                        ),
                      )}
                  </tbody>
                </table>
              </div>
              {more ? <div ref={end} style={{ height: 1 }} /> : null}
              {batch && !filtered && !more ? (
                <button
                  type="button"
                  className={s.link}
                  style={{ margin: 20 }}
                  onClick={() =>
                    void crm.act('updateList', {
                      id: batch.id,
                      rows:
                        Math.max(
                          batch.rows,
                          1 +
                            Math.max(
                              -1,
                              ...state.memberships
                                .filter((row) => row.list_id === batch.id)
                                .map((row) => row.position),
                            ),
                        ) + 20,
                    })
                  }
                >
                  Add 20 rows
                </button>
              ) : null}
            </>
          )}
        </main>

        {/* Always there, so it can leave as smoothly as it arrives. */}
        <div
          className={s.actions}
          role="toolbar"
          aria-label="Selected people"
          data-open={!gallery && chosen.length > 0}
          inert={gallery || !chosen.length}
        >
          <span>{count} selected</span>
          {view === 'letters' ? (
            <button
              type="button"
              onClick={() =>
                void crm
                  .act<{ done: string[]; skipped: { reason: string }[] }>(
                    'prepareLetterDrafts',
                    { ids },
                  )
                  .then((result) => {
                    if (!result) return;
                    const why = [
                      ...new Set(result.skipped.map((one) => one.reason)),
                    ]
                      .slice(0, 3)
                      .join('; ');
                    setToast(
                      `${result.done.length} drafted${result.skipped.length ? `, ${result.skipped.length} skipped: ${why}` : ''}`,
                    );
                  })
              }
            >
              Draft
            </button>
          ) : null}
          {view === 'kind' ? (
            <button type="button" onClick={() => setDialog('draft_kind')}>
              Draft kind emails
            </button>
          ) : null}
          {view !== 'everyone' ? (
            <button type="button" onClick={() => setDialog('schedule')}>
              Schedule
            </button>
          ) : null}
          <button
            type="button"
            onClick={() => setDialog('refresh_conversations')}
          >
            Refresh conversations
          </button>
          <button type="button" onClick={() => setDialog('check_updates')}>
            Check updates
          </button>
          <LabelMenu
            ids={ids}
            current={state.labels
              .map((one) => one.id)
              .filter((id) =>
                chosen.every((item) => item.contact.labels.includes(id)),
              )}
          >
            Labels
          </LabelMenu>
          <Menu label="Time zone">
            <BulkValue
              list="crm-zones"
              placeholder="Europe/Athens"
              onSet={(timezone) =>
                void crm.act('updateContacts', {
                  ids,
                  patch: { timezone },
                })
              }
            />
          </Menu>
          {batch ? (
            <Menu label="Letter posted">
              <BulkValue
                type="date"
                onSet={(posted_on) =>
                  void crm.act('updateMemberships', {
                    ids: chosen.map(
                      (item) =>
                        item.memberships.find(
                          (row) => row.list_id === batch.id,
                        )!.id,
                    ),
                    patch: { posted_on },
                  })
                }
              />
            </Menu>
          ) : null}
          <Menu label="Add to">
            {state.lists
              .filter((one) => one.section !== 'other')
              .map((one) => (
                <button
                  key={one.id}
                  type="button"
                  className={s.check}
                  onClick={() =>
                    void crm.act('addToList', { ids, list_id: one.id })
                  }
                >
                  {one.name}
                </button>
              ))}
          </Menu>
          {batch || view === 'kind' ? (
            <button
              type="button"
              onClick={() =>
                void crm
                  .act('removeFromList', {
                    ids,
                    list_id: batch?.id ?? 'kind',
                  })
                  .then(() => setPicked(new Set()))
              }
            >
              Take off this list
            </button>
          ) : null}
          <span className={s.grow} />
          <button type="button" onClick={() => setPicked(new Set())}>
            Clear
          </button>
        </div>

        {letter ? (
          <LetterWindow key={letter} id={letter} onClose={closeLetter} />
        ) : null}
        {person && panel?.kind === 'person' ? (
          <PersonPanel
            key={person.contact.id}
            item={person}
            onClose={() => setPanel(null)}
          />
        ) : null}
        {person && panel?.kind === 'updates' ? (
          <UpdatesPanel
            key={person.contact.id}
            item={person}
            onClose={() => setPanel(null)}
          />
        ) : null}
        {dialog === 'schedule' ? (
          <ScheduleDialog
            items={chosen}
            section={section}
            onClose={() => setDialog(null)}
          />
        ) : null}
        {dialog === 'refresh_conversations' ||
        dialog === 'check_updates' ||
        dialog === 'draft_kind' ? (
          <TaskDialog
            action={dialog}
            items={chosen}
            onClose={() => setDialog(null)}
          />
        ) : null}
        {dialog === 'report' && !panel ? (
          <ReportPanel onClose={() => setDialog(null)} />
        ) : null}
        {dialog === 'history' ? (
          <HistoryPanel onClose={() => setDialog(null)} />
        ) : null}
        {dialog === 'tasks' ? (
          <TasksPanel onClose={() => setDialog(null)} />
        ) : null}
        {dialog === 'settings' ? (
          <SettingsPanel onClose={() => setDialog(null)} />
        ) : null}
        {toast ? (
          <div className={s.toast} role="alert">
            {toast}
          </div>
        ) : null}
      </div>
    </CrmContext.Provider>
  );
}

function BulkValue({
  onSet,
  ...props
}: { onSet: (value: string) => void } & Pick<
  React.InputHTMLAttributes<HTMLInputElement>,
  'type' | 'list' | 'placeholder'
>) {
  const [value, setValue] = useState('');
  return (
    <div className={s.row}>
      <input
        {...props}
        aria-label="Value"
        value={value}
        onChange={(event) => setValue(event.target.value)}
      />
      <button
        type="button"
        className={s.link}
        disabled={!value}
        onClick={() => onSet(value)}
      >
        Set
      </button>
    </div>
  );
}

const PersonRow = memo(function PersonRow({
  item,
  section,
  picked,
  onPick,
  letter,
  onLetter,
}: {
  item: Dossier;
  section: Section;
  picked: boolean;
  onPick: (id: string) => void;
  letter?: string;
  onLetter: (id: string) => void;
}) {
  const { state, now, save, open, notify } = useCrm();
  const { contact } = item;
  const facts = state.facts[contact.id];
  const card = [contact.name, contact.role, contact.company]
    .map((one) => one.trim())
    .filter(Boolean)
    .join(', ');
  const tags = [...contact.labels, ...autoLabels(item)];
  const next = nextAction(item, section, state.intervalMonths, now);
  const activity = lastActivity(item);
  const ready = readyUpdates(item);
  const last = item.updates[0];
  return (
    <tr data-picked={picked}>
      <td>
        <input
          type="checkbox"
          aria-label={`Select ${contact.name || contact.company}`}
          checked={picked}
          onChange={() => onPick(contact.id)}
        />
      </td>
      <DraftCell item={item} section={section} />
      <td className={s.letterCell}>
        {letter ? (
          <button
            type="button"
            aria-label={`Letter to ${contact.name || contact.company}`}
            title="Open the letter"
            onClick={() => onLetter(letter)}
          >
            <LetterIcon />
          </button>
        ) : null}
      </td>
      <td>
        <div className={s.nameRow}>
          <button
            type="button"
            className={s.name}
            onClick={() => open(contact.id, 'person')}
          >
            {contact.name || <span className={s.soft}>Add a name</span>}
          </button>
          {card ? (
            <button
              type="button"
              className={s.copy}
              aria-label={`Copy ${card}`}
              title="Copy name, role and company"
              onClick={() =>
                void navigator.clipboard.writeText(card).then(
                  () => notify(`Copied: ${card}`),
                  () => notify('The browser did not allow copying'),
                )
              }
            >
              <CopyIcon />
            </button>
          ) : null}
        </div>
        {contact.role ? <div className={s.soft}>{contact.role}</div> : null}
        {facts ? (
          <div className={s.soft}>
            {[
              facts.worth !== null &&
                (facts.worth < 1
                  ? `$${Math.round(facts.worth * 1000)}M`
                  : `$${facts.worth.toFixed(1)}bn`),
              facts.source,
              contact.country,
            ]
              .filter(Boolean)
              .join(' · ')}
          </div>
        ) : null}
        {contact.email ? (
          <div className={s.email}>{contact.email}</div>
        ) : (
          <div className={s.soft}>No email</div>
        )}
      </td>
      <td>
        <CompanyCell
          value={contact.company}
          onSave={(company) =>
            save('updateContacts', { ids: [contact.id], patch: { company } })
          }
        />
      </td>
      <td>
        <div className={s.tags}>
          {state.labels
            .filter((label) => tags.includes(label.id))
            .map((label) => (
              <Tag key={label.id} label={label} />
            ))}
          <LabelMenu ids={[contact.id]} current={contact.labels}>
            +
          </LabelMenu>
        </div>
      </td>
      <td>
        {activity.text}
        {activity.at ? (
          <div className={s.soft}>{formatDay(activity.at)}</div>
        ) : null}
      </td>
      <td
        className={
          next.tone === 'overdue' || next.tone === 'review'
            ? s.alert
            : next.tone === 'wait'
              ? s.soft
              : undefined
        }
      >
        {contact.next_step ? (
          <div className={s.step}>{contact.next_step}</div>
        ) : null}
        {next.text}
      </td>
      <td>
        <button
          type="button"
          className={s.name}
          onClick={() => open(contact.id, 'updates')}
        >
          {ready.length ? (
            'Ready to draft'
          ) : last ? (
            <span className={s.soft}>
              {last.relevant ? 'Used' : 'None found'},{' '}
              {formatDay(last.checked_at)}
            </span>
          ) : (
            <span className={s.soft}>Not checked</span>
          )}
        </button>
      </td>
    </tr>
  );
});

function CompanyCell({
  value,
  onSave,
}: {
  value: string;
  onSave: (text: string) => Promise<unknown>;
}) {
  const [text, setText] = useState<string | null>(null);
  const { notify } = useCrm();
  return (
    <input
      aria-label="Company"
      value={text ?? value}
      title={value}
      onChange={(event) => setText(event.target.value)}
      onBlur={() => {
        if (text !== null && text.trim() !== value)
          void onSave(text.trim()).catch((error: Error) =>
            notify(error.message),
          );
        else setText(null);
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') event.currentTarget.blur();
      }}
    />
  );
}

function BlankRow({ list, position }: { list: string; position: number }) {
  const { act, notify } = useCrm();
  const [name, setName] = useState('');
  const [company, setCompany] = useState('');
  const sent = useRef(false);
  const add = () => {
    if (sent.current || (!name.trim() && !company.trim())) return;
    sent.current = true;
    void act<{ existing: boolean }>('addContact', {
      list_id: list,
      position,
      name,
      company,
    }).then((result) => {
      sent.current = false;
      if (result?.existing)
        notify('Already in the CRM: the same person was added to this batch');
    });
  };
  return (
    <tr
      onBlur={(event) => {
        // Both cells belong to one person: wait until the row is left.
        if (!event.currentTarget.contains(event.relatedTarget)) add();
      }}
      onKeyDown={(event) => {
        if (event.key === 'Enter') add();
      }}
    >
      <td />
      <td />
      <td />
      <td>
        <input
          aria-label={`Name, row ${position + 1}`}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </td>
      <td>
        <input
          aria-label={`Company, row ${position + 1}`}
          value={company}
          onChange={(event) => setCompany(event.target.value)}
        />
      </td>
      <td />
      <td />
      <td />
      <td />
    </tr>
  );
}
