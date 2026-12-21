import { ACCOUNTS } from '../core/templates';

import type { Db } from './db';
import type {
  Contact,
  CrmFile,
  CrmState,
  Detail,
  Draft,
  Facts,
  Label,
  Letter,
  List,
  Membership,
  MessageHead,
  Task,
  Update,
} from '../core/types';

type HistoryHead = {
  id: number;
  label: string;
  undoable: boolean;
  undone: boolean;
  discarded: boolean;
};

const HEAD = [
  'id',
  'contact_id',
  'account',
  'kind',
  'section',
  'step',
  'at',
  'thread_id',
];

/** The tabs that say how much someone is worth. */
export const RICH_LISTS = [
  'Forbes',
  'Forbes Spain',
  'NBR Rich List',
  'Borsa Italiana',
];

export function factsOf(fields: Detail['fields']): Facts {
  const find = (name: string) =>
    fields.find(([heading]) => heading === name)?.[1] ?? '';
  const number = (name: string) => {
    const value = find(name);
    return value && Number.isFinite(Number(value)) ? Number(value) : null;
  };
  return {
    rank: number('Rank'),
    worth: number('Worth ($ billions)'),
    source: find('Source'),
    born: find('Born'),
  };
}

/** Everything the table needs. Message text is fetched when a person is opened. */
export async function loadState(db: Db): Promise<CrmState> {
  const [
    contacts,
    lists,
    memberships,
    labels,
    drafts,
    messages,
    updates,
    files,
    letters,
    tasks,
    accounts,
    settings,
    history,
    rich,
  ] = await Promise.all([
    db.select<Contact>('crm_contacts'),
    db.select<List>('crm_lists'),
    db.select<Membership>('crm_memberships'),
    db.select<Label>('crm_labels'),
    db.select<Draft>('crm_drafts'),
    db.select<MessageHead>('crm_messages', {}, HEAD),
    db.select<Update>('crm_updates'),
    db.select<CrmFile>('crm_files'),
    db.select<Letter>('crm_letters', {}, [
      'id',
      'title',
      'contact_id',
      'list_id',
      'archived',
      'updated_at',
    ]),
    db.select<Task>('crm_tasks'),
    db.select<{
      id: string;
      token: string;
      last_sync: string | null;
      problem: string;
    }>('crm_accounts'),
    db.select<{ id: string; value: unknown; version: number }>('crm_settings'),
    db.select<HistoryHead>('crm_history', { undoable: 'true' }, [
      'id',
      'label',
      'undoable',
      'undone',
      'discarded',
    ]),
    Promise.all(
      RICH_LISTS.map((tab) => db.select<Detail>('crm_details', { tab })),
    ),
  ]);
  const undo = history.findLast((row) => !row.undone);
  const redo = history.find((row) => row.undone && !row.discarded);
  const excluded = new Set(
    contacts
      .filter((one) => one.removed_at || one.labels.includes('do_not_contact'))
      .map((one) => one.id),
  );
  return {
    contacts,
    facts: Object.fromEntries(
      rich.flat().map((row) => [row.contact_id, factsOf(row.fields)]),
    ),
    lists: lists.sort((a, b) => a.position - b.position),
    memberships,
    labels: labels.sort((a, b) => a.position - b.position),
    drafts,
    messages,
    updates,
    files,
    letters: letters
      .filter((one) => !one.archived && !excluded.has(one.contact_id ?? ''))
      .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
      .map(({ id, title, contact_id, list_id }) => ({
        id,
        title,
        contact_id,
        list_id,
      })),
    logos: settings
      .filter((row) => row.id.startsWith('logo:'))
      .map(({ id, value, version }) => ({
        id,
        version,
        ...(value as { list_id: string; name: string }),
      })),
    tasks: tasks.sort((a, b) => b.created_at.localeCompare(a.created_at)),
    accounts: ACCOUNTS.map((id) => {
      const row = accounts.find((one) => one.id === id);
      return {
        id,
        connected: Boolean(row?.token),
        last_sync: row?.last_sync ?? null,
        problem: row?.problem ?? '',
      };
    }),
    intervalMonths:
      Number(
        settings.find((row) => row.id === 'update_interval_months')?.value,
      ) === 2
        ? 2
        : 1,
    undo: undo?.label ?? null,
    redo: redo?.label ?? null,
    gmailConfigured: Boolean(
      process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET,
    ),
  };
}
