import { createHash, randomUUID } from 'node:crypto';

import { buildReport } from '../core/report';
import { blanksIn, fillLetter, isTemplate, letterItem } from '../core/letters';
import {
  blockers,
  dossiers,
  hardBlockers,
  readyUpdates,
  recentContact,
  sequenceOf,
  stepProblems,
} from '../core/sequence';
import {
  ACCOUNTS,
  DEFAULT_ACCOUNT,
  LETTER_SUBJECT,
  greetingName,
  letterBody,
} from '../core/templates';
import { isTimeZone, zonedToUtc } from '../core/time';

import { CrmError } from './errors';
import { getFile, putFile, uploadUrl } from './files';
import { plain, plainSubject } from './mail';
import { loadState } from './state';

import type { Db } from './db';
import type { LetterStep } from '../core/templates';
import type {
  Approval,
  Contact,
  CrmFile,
  Draft,
  Label,
  Letter,
  LetterItem,
  List,
  Membership,
  Message,
  Section,
  Task,
  TaskAction,
} from '../core/types';

export type Actor = 'website' | 'chatgpt' | 'import' | 'system';
type Change = {
  table: string;
  id: string;
  patch: object | null;
  base?: number;
  create?: boolean;
};

export async function commit(
  db: Db,
  actor: Actor,
  label: string,
  changes: Change[],
  options: { undoable?: boolean; key?: string } = {},
) {
  if (!changes.length) return [];
  const result = await db.rpc<{ rows: { id: string; row: unknown }[] }>(
    'crm_commit',
    {
      p_actor: actor,
      p_label: label,
      p_changes: changes,
      p_undoable: options.undoable ?? true,
      p_key: options.key ?? null,
    },
  );
  return result.rows;
}

const CONTACT_FIELDS = [
  'name',
  'greeting',
  'company',
  'email',
  'other_emails',
  'role',
  'language',
  'timezone',
  'relationship',
  'notes',
  'labels',
  'review_reason',
  'summary',
  'phone',
  'address',
  'website',
  'country',
  'industry',
  'next_step',
] as const;

function pick(patch: Record<string, unknown>, fields: readonly string[]) {
  const clean: Record<string, unknown> = {};
  for (const key of fields) {
    const value = patch[key];
    if (value === undefined) continue;
    if (['labels', 'other_emails', 'attachments', 'update_ids'].includes(key)) {
      if (
        !Array.isArray(value) ||
        !value.every((one) => typeof one === 'string')
      )
        throw new CrmError(`${key} should be a list.`);
      clean[key] = [...new Set(value)];
    } else if (typeof value === 'string') clean[key] = value.slice(0, 50_000);
    else throw new CrmError(`${key} should be text.`);
  }
  return clean;
}

const EMAIL = /^[^\s@<>,;"]+@[^\s@<>,;"]+\.[^\s@<>,;"]+$/;

export async function updateContacts(
  db: Db,
  actor: Actor,
  ids: string[],
  patch: Record<string, unknown>,
) {
  const clean = pick(patch, CONTACT_FIELDS);
  if (typeof clean.email === 'string') {
    clean.email = clean.email.trim();
    if (ids.length > 1)
      throw new CrmError('One address belongs to one person.');
    if (clean.email && !EMAIL.test(clean.email as string))
      throw new CrmError('That does not look like an email address.');
  }
  if (clean.timezone && !isTimeZone(clean.timezone as string))
    throw new CrmError('That time zone is not known.');
  // A new address has its whole history still to be read.
  if ('email' in clean || 'other_emails' in clean) clean.synced = {};
  const fields = Object.keys(clean).filter((key) => key !== 'synced');
  if (!fields.length) return;
  await commit(
    db,
    actor,
    ids.length > 1
      ? `Edited ${ids.length} people`
      : `Edited ${fields.join(', ').replace('_', ' ')}`,
    ids.map((id) => ({ table: 'crm_contacts', id, patch: clean })),
    ids.length === 1 && fields.length === 1
      ? { key: `${ids[0]}:${fields[0]}` }
      : {},
  );
}

export async function changeLabels(
  db: Db,
  actor: Actor,
  ids: string[],
  add: string[],
  remove: string[],
) {
  const [contacts, labels] = await Promise.all([
    db.select<Contact>('crm_contacts'),
    db.select<Label>('crm_labels'),
  ]);
  const known = new Set(
    labels.filter((label) => !label.auto).map((label) => label.id),
  );
  for (const label of add)
    if (!known.has(label))
      throw new CrmError(`"${label}" cannot be set by hand.`);
  await commit(
    db,
    actor,
    'Changed labels',
    contacts
      .filter((one) => ids.includes(one.id))
      .map((one) => ({
        table: 'crm_contacts',
        id: one.id,
        patch: {
          labels: [
            ...new Set([
              ...one.labels.filter((id) => !remove.includes(id)),
              ...add,
            ]),
          ],
          ...(remove.includes('review') ? { review_reason: '' } : {}),
        },
      })),
  );
}

/** Typing in an empty row. Someone already known is linked, not duplicated. */
export async function addContact(
  db: Db,
  actor: Actor,
  input: {
    list_id: string;
    position: number;
    name?: string;
    company?: string;
    email?: string;
  },
): Promise<{ contact_id: string; existing: boolean }> {
  const name = (input.name ?? '').trim();
  const company = (input.company ?? '').trim();
  const email = (input.email ?? '').trim();
  if (!name && !company && !email) throw new CrmError('That row is empty.');
  if (email && !EMAIL.test(email))
    throw new CrmError('That does not look like an email address.');
  const [contacts, memberships] = await Promise.all([
    db.select<Contact>('crm_contacts'),
    db.select<Membership>('crm_memberships', { list_id: input.list_id }),
  ]);
  const key = (text: string) => text.trim().toLowerCase();
  const match = contacts.find(
    (one) =>
      (email && key(one.email) === key(email)) ||
      (name &&
        company &&
        key(one.name) === key(name) &&
        key(one.company) === key(company)),
  );
  if (match?.removed_at)
    throw new CrmError(
      `${match.name || match.company} was removed${match.removed_reason ? `: ${match.removed_reason}` : ''}. Restore them from Everyone first.`,
      409,
    );
  const position = memberships.some((row) => row.position === input.position)
    ? Math.max(0, ...memberships.map((row) => row.position)) + 1
    : input.position;
  const id = match?.id ?? randomUUID();
  const changes: Change[] = [];
  if (!match)
    changes.push({
      table: 'crm_contacts',
      id,
      patch: {
        name,
        company,
        email,
        origin: actor === 'chatgpt' ? 'ChatGPT' : 'Added by hand',
      },
      create: true,
    });
  if (!memberships.some((row) => row.contact_id === id))
    changes.push({
      table: 'crm_memberships',
      id: `${id}:${input.list_id}`,
      patch: { contact_id: id, list_id: input.list_id, position },
      create: true,
    });
  await commit(db, actor, `Added ${name || company || email}`, changes);
  return { contact_id: id, existing: Boolean(match) };
}

/**
 * Adds many people to a list in one step, each at a set place, with a record of
 * where they came from. Someone already known is passed by id.
 */
export async function addPeople(
  db: Db,
  list: string,
  tab: string,
  people: {
    id: string;
    position: number;
    patch: Record<string, unknown>;
    fields: [string, string][];
  }[],
) {
  if (!tab.trim()) throw new CrmError('Say where these people come from.');
  if (people.length > 300) throw new CrmError('Add up to 300 at a time.');
  const [lists, contacts, memberships] = await Promise.all([
    db.select<List>('crm_lists', { id: list }),
    db.select<Contact>('crm_contacts'),
    db.select<Membership>('crm_memberships', { list_id: list }),
  ]);
  if (!lists.length) throw new CrmError('That batch is gone.', 404);
  const known = new Map(contacts.map((one) => [one.id, one]));
  const place = new Map(memberships.map((row) => [row.contact_id, row.id]));
  const changes: Change[] = [];
  for (const one of people) {
    const found = known.get(one.id);
    if (one.id && !found) throw new CrmError('Someone here is gone.', 404);
    if (found?.removed_at)
      throw new CrmError(`${found.name || found.company} was removed.`, 409);
    const patch = pick(one.patch, CONTACT_FIELDS);
    if (!found && !patch.name && !patch.company)
      throw new CrmError('Someone here has no name.');
    if (patch.email && !EMAIL.test(patch.email as string))
      throw new CrmError('That does not look like an email address.');
    const id = found?.id ?? randomUUID();
    if (!found)
      changes.push({
        table: 'crm_contacts',
        id,
        create: true,
        patch: { ...patch, origin: tab },
      });
    else if (Object.keys(patch).length)
      changes.push({ table: 'crm_contacts', id, patch });
    changes.push({
      table: 'crm_memberships',
      id: place.get(id) ?? `${id}:${list}`,
      patch: { contact_id: id, list_id: list, position: one.position },
    });
    if (one.fields.length)
      changes.push({
        table: 'crm_details',
        id: `${id}:${tab}`,
        patch: { contact_id: id, tab, fields: one.fields },
      });
  }
  await commit(db, 'website', `Added ${people.length} people`, changes);
  return { added: people.filter((one) => !one.id).length };
}

export async function addToList(db: Db, ids: string[], list: string) {
  const rows = await db.select<Membership>('crm_memberships', {
    list_id: list,
  });
  let position = Math.max(0, ...rows.map((row) => row.position));
  await commit(
    db,
    'website',
    `Added ${ids.length} to a list`,
    ids
      .filter((id) => !rows.some((row) => row.contact_id === id))
      .map((id) => ({
        table: 'crm_memberships',
        id: `${id}:${list}`,
        patch: { contact_id: id, list_id: list, position: ++position },
        create: true,
      })),
  );
}

export async function removeFromList(db: Db, ids: string[], list: string) {
  const rows = await db.select<Membership>('crm_memberships', {
    list_id: list,
  });
  await commit(
    db,
    'website',
    `Took ${ids.length} off a list`,
    rows
      .filter((row) => ids.includes(row.contact_id))
      .map((row) => ({ table: 'crm_memberships', id: row.id, patch: null })),
  );
}

export async function setRemoved(
  db: Db,
  ids: string[],
  removed: boolean,
  reason = '',
) {
  await commit(
    db,
    'website',
    removed ? `Removed ${ids.length} from the CRM` : `Restored ${ids.length}`,
    ids.map((id) => ({
      table: 'crm_contacts',
      id,
      patch: {
        removed_at: removed ? new Date().toISOString() : null,
        removed_reason: reason,
      },
    })),
  );
}

export async function updateMemberships(
  db: Db,
  actor: Actor,
  ids: string[],
  patch: { posted_on?: string | null; outcome?: string | null; stage?: string },
) {
  const clean: Record<string, unknown> = {};
  if (patch.posted_on !== undefined) {
    if (patch.posted_on && !/^\d{4}-\d{2}-\d{2}$/.test(patch.posted_on))
      throw new CrmError('That date is not valid.');
    if (
      patch.posted_on &&
      Date.parse(patch.posted_on) > Date.now() + 86_400_000
    )
      throw new CrmError('A letter is recorded once it has been posted.');
    clean.posted_on = patch.posted_on || null;
  }
  if (patch.stage !== undefined) {
    if (
      !['', 'not_written', 'rewrite', 'written', 'posted', 'sent'].includes(
        patch.stage,
      )
    )
      throw new CrmError('That stage is not known.');
    clean.stage = patch.stage;
  }
  if (patch.outcome !== undefined) {
    if (
      patch.outcome &&
      !['not_replied', 'no', 'pending', 'yes'].includes(patch.outcome)
    )
      throw new CrmError('That outcome is not known.');
    clean.outcome = patch.outcome || null;
  }
  const rows = await db.select<Membership>('crm_memberships');
  await commit(
    db,
    actor,
    'posted_on' in clean
      ? 'Set the postal date'
      : 'stage' in clean
        ? 'Set the letter stage'
        : 'Set the outcome',
    rows
      .filter((row) => ids.includes(row.id))
      .map((row) => ({ table: 'crm_memberships', id: row.id, patch: clean })),
  );
}

// ------------------------------------------------------------------ drafts

export function draftId(contact: string, section: Section) {
  return `${contact}:${section}`;
}

export async function saveDraft(
  db: Db,
  input: {
    contact_id: string;
    section: Section;
    base: number | null;
    patch: Record<string, unknown>;
  },
): Promise<Draft> {
  const clean = pick(input.patch, [
    'subject',
    'body',
    'attachments',
    'account',
  ]);
  if (clean.account && !ACCOUNTS.includes(clean.account as string))
    throw new CrmError('That is not one of your mailboxes.');
  const id = draftId(input.contact_id, input.section);
  const [existing] = await db.select<Draft>('crm_drafts', { id });
  if (existing?.status === 'claimed')
    throw new CrmError(
      'ChatGPT is scheduling this draft in Gmail right now.',
      409,
    );
  if (existing?.status === 'uncertain')
    throw new CrmError(
      'Check Gmail first: this may already be scheduled.',
      409,
    );
  if (existing) {
    const rows = await commit(
      db,
      'website',
      'Edited a draft',
      [
        {
          table: 'crm_drafts',
          id,
          base: input.base ?? -1,
          // Approval belongs to the words that were read, not to the row.
          patch: {
            ...clean,
            status: 'draft',
            approved: null,
            problem: '',
            edited_by: 'website',
          },
        },
      ],
      { key: `${id}:${Object.keys(clean).join()}` },
    );
    return rows[0]!.row as Draft;
  }
  if (input.base !== null)
    throw new CrmError('That draft is no longer there.', 409);
  const rows = await commit(
    db,
    'website',
    'Wrote a draft',
    [
      {
        table: 'crm_drafts',
        id,
        create: true,
        patch: {
          contact_id: input.contact_id,
          section: input.section,
          step: input.section === 'kind' ? 'kind' : 'custom',
          ...clean,
        },
      },
    ],
    { key: `${id}:body` },
  );
  return rows[0]!.row as Draft;
}

export async function deleteDraft(db: Db, id: string, base: number) {
  const [existing] = await db.select<Draft>('crm_drafts', { id });
  if (!existing) return;
  if (existing.status === 'claimed' || existing.status === 'uncertain')
    throw new CrmError('This may already be in Gmail. Check there first.', 409);
  await commit(db, 'website', 'Deleted a draft', [
    { table: 'crm_drafts', id, base, patch: null },
  ]);
}

export type Outcomes = {
  done: string[];
  skipped: { contact_id: string; reason: string }[];
};

/** Writes the next letters step for each person, word for word. */
export async function prepareLetterDrafts(
  db: Db,
  actor: Actor,
  ids: string[],
  now = new Date(),
): Promise<Outcomes> {
  const all = dossiers(await loadState(db));
  const result: Outcomes = { done: [], skipped: [] };
  const changes: Change[] = [];
  for (const id of new Set(ids)) {
    const skip = (reason: string) =>
      result.skipped.push({ contact_id: id, reason });
    const item = all.get(id);
    if (!item) {
      skip('Not found');
      continue;
    }
    const existing = item.drafts.find((draft) => draft.section === 'letters');
    if (existing) {
      skip('Already has a draft');
      continue;
    }
    const sequence = sequenceOf(item);
    const step = sequence.next;
    const reason =
      blockers(item, 'letters', now)[0] ??
      (!step ? 'The sequence is finished' : undefined) ??
      (!sequence.dueFrom ? 'Add the postal date first' : undefined) ??
      (sequence.dueFrom! > now ? 'Not due yet' : undefined) ??
      stepProblems(item, step as LetterStep)[0];
    if (reason || !step) {
      skip(reason ?? 'Nothing to write');
      continue;
    }
    const purpose =
      step === 'email1' ? 'email1' : step === 'images' ? 'letter' : null;
    changes.push({
      table: 'crm_drafts',
      id: draftId(id, 'letters'),
      create: true,
      patch: {
        contact_id: id,
        section: 'letters',
        step,
        subject: LETTER_SUBJECT,
        body: letterBody(step, greetingName(item.contact)),
        attachments: item.files
          .filter((file) => purpose && file.purpose === purpose)
          .map((file) => file.id),
        account: sequence.thread?.account ?? DEFAULT_ACCOUNT,
        edited_by: 'template',
      },
    });
    result.done.push(id);
  }
  await commit(db, actor, `Prepared ${changes.length} letter drafts`, changes);
  return result;
}

/** A kind email from ChatGPT. It may fill an empty place, never take a full one. */
export async function proposeKindDraft(
  db: Db,
  input: {
    contact_id: string;
    subject: string;
    body: string;
    update_ids: string[];
    recent_contact_ok?: boolean;
  },
  now = new Date(),
) {
  const item = dossiers(await loadState(db)).get(input.contact_id);
  if (!item) throw new CrmError('That person is not in the CRM.', 404);
  const body = input.body.replace(/\r\n?/g, '\n').trim();
  const subject = input.subject.trim();
  if (!body || !subject)
    throw new CrmError('A draft needs a subject and a body.');
  if (/[—–]/.test(body + subject)) throw new CrmError('No em or en dashes.');
  if (/!!|\?\?|!\?|\.\.\.|…/.test(body))
    throw new CrmError('Too much punctuation.');
  if (body.split(/\s+/).length > 60)
    throw new CrmError('Kind emails are very brief: 60 words at most.');
  const existing = item.drafts.find((draft) => draft.section === 'kind');
  if (existing?.body.trim())
    throw new CrmError(
      'There is already a draft. It has been left as it is.',
      409,
    );
  const reason = (
    input.recent_contact_ok
      ? hardBlockers(item, 'kind')
      : blockers(item, 'kind', now)
  )[0];
  if (reason) throw new CrmError(reason, 409);
  const ready = new Set(readyUpdates(item).map((row) => row.id));
  for (const id of input.update_ids)
    if (!ready.has(id))
      throw new CrmError(
        'That update was already used, or is not this person’s.',
      );
  await commit(db, 'chatgpt', `Drafted a kind email to ${item.contact.name}`, [
    {
      table: 'crm_drafts',
      id: draftId(input.contact_id, 'kind'),
      ...(existing ? { base: existing.version } : { create: true }),
      patch: {
        contact_id: input.contact_id,
        section: 'kind',
        step: 'kind',
        subject,
        body,
        update_ids: input.update_ids,
        edited_by: 'chatgpt',
        status: 'draft',
        problem: '',
      },
    },
  ]);
}

// -------------------------------------------------------------- scheduling

/**
 * Freezes the drafts that were reviewed, as they were reviewed. What ChatGPT is
 * later given is this copy, so nothing edited afterwards can slip through.
 */
export async function approve(
  db: Db,
  items: {
    draft_id: string;
    base: number;
    day: string;
    time: string;
    recent_ok?: boolean;
  }[],
  now = new Date(),
): Promise<{ task_id: string }> {
  if (!items.length) throw new CrmError('Select at least one draft.');
  if (new Set(items.map((one) => one.draft_id)).size !== items.length)
    throw new CrmError('The same draft is in the list twice.');
  const all = dossiers(await loadState(db));
  const task_id = randomUUID();
  const changes: Change[] = [];
  const people: string[] = [];
  for (const one of items) {
    const contactId = one.draft_id.split(':')[0] ?? '';
    const item = all.get(contactId);
    const draft = item?.drafts.find((row) => row.id === one.draft_id);
    if (!item || !draft)
      throw new CrmError('A selected draft is no longer there.', 409);
    const who = item.contact.name || item.contact.company;
    const refuse = (reason: string) => new CrmError(`${who}: ${reason}`, 409);
    if (draft.version !== one.base)
      throw refuse('the draft changed after it was shown. Review it again.');
    if (draft.status !== 'draft' && draft.status !== 'failed')
      throw refuse('already approved.');
    if (!draft.body.trim()) throw refuse('the draft is empty.');
    const reason = hardBlockers(item, draft.section)[0];
    if (reason) throw refuse(reason);
    const sequence = sequenceOf(item);
    let thread: string | null = null;
    if (draft.section === 'letters' && draft.step !== 'custom') {
      if (draft.step !== sequence.next)
        throw refuse('this step was already sent.');
      const problem = stepProblems(item, draft.step as LetterStep)[0];
      if (problem) throw refuse(problem);
      if (
        (draft.step === 'email1' || draft.step === 'images') &&
        !draft.attachments.length
      )
        throw refuse('the required image is not attached.');
      if (draft.step !== 'email1') thread = sequence.thread!.id;
    }
    if (!thread && !draft.subject.trim()) throw refuse('add a subject.');
    if (
      draft.attachments.some((id) => !item.files.some((file) => file.id === id))
    )
      throw refuse('an attachment is missing.');
    const at = zonedToUtc(one.day, one.time, item.contact.timezone);
    if (!at) throw refuse('set the time zone.');
    if (at.valueOf() < now.valueOf() + 5 * 60_000)
      throw refuse('that time has passed.');
    const recent = recentContact(item, draft.section, at);
    if (recent && !one.recent_ok)
      throw refuse('emailed recently. Tick to include them anyway.');
    const frozen = {
      account: thread ? sequence.thread!.account : draft.account,
      to: item.contact.email,
      subject: thread ? LETTER_SUBJECT : draft.subject,
      body: draft.body,
      attachments: draft.attachments,
      thread_id: thread,
      send_at: at.toISOString(),
      timezone: item.contact.timezone,
      step: draft.step,
      section: draft.section,
      recent: recent?.id ?? null,
    };
    const approved: Approval = {
      ...frozen,
      task_id,
      hash: createHash('sha256')
        .update(JSON.stringify([draft.id, frozen]))
        .digest('hex'),
    };
    changes.push({
      table: 'crm_drafts',
      id: draft.id,
      base: one.base,
      patch: { status: 'approved', approved, problem: '' },
    });
    people.push(contactId);
  }
  changes.push({
    table: 'crm_tasks',
    id: task_id,
    create: true,
    patch: {
      action: 'schedule',
      contact_ids: people,
      draft_ids: items.map((one) => one.draft_id),
    },
  });
  await commit(db, 'website', `Approved ${items.length} to schedule`, changes, {
    undoable: false,
  });
  return { task_id };
}

export async function unapprove(db: Db, id: string, base: number) {
  const [draft] = await db.select<Draft>('crm_drafts', { id });
  if (draft?.status !== 'approved')
    throw new CrmError(
      'This has already been taken to Gmail. Cancel it there.',
      409,
    );
  await commit(
    db,
    'website',
    'Withdrew an approval',
    [
      {
        table: 'crm_drafts',
        id,
        base,
        patch: { status: 'draft', approved: null },
      },
    ],
    { undoable: false },
  );
}

export async function claim(
  db: Db,
  id: string,
  now = new Date(),
): Promise<Draft> {
  const item = dossiers(await loadState(db)).get(id.split(':')[0] ?? '');
  const draft = item?.drafts.find((row) => row.id === id);
  if (!item || !draft?.approved)
    throw new CrmError(
      'There is no approved draft with that id. It may already be recorded.',
      409,
    );
  if (draft.status !== 'approved')
    throw new CrmError(
      'This draft was already taken for scheduling. Check Gmail’s Scheduled folder, then report what is there. Do not schedule it again.',
      409,
    );
  // Things may have changed since approval: a reply, a stop request, another email.
  const recent = recentContact(
    item,
    draft.section,
    new Date(draft.approved.send_at),
  );
  const reason =
    hardBlockers(item, draft.section)[0] ??
    (recent && recent.id !== draft.approved.recent
      ? 'They were emailed since this was approved'
      : undefined);
  const late = Date.parse(draft.approved.send_at) < now.valueOf() + 60_000;
  if (reason || late) {
    const problem = reason ?? 'The approved time has passed';
    await commit(
      db,
      'system',
      'Stopped a scheduled draft',
      [
        {
          table: 'crm_drafts',
          id,
          base: draft.version,
          patch: { status: 'failed', approved: null, problem },
        },
      ],
      { undoable: false },
    );
    throw new CrmError(`Not scheduled. ${problem}.`, 409);
  }
  const taken = await db.rpc<{ ok: boolean; draft: Draft }>('crm_claim', {
    p_draft: id,
    p_hash: draft.approved.hash,
  });
  if (!taken.ok)
    throw new CrmError('This draft was just taken by another run.', 409);
  return taken.draft;
}

export async function confirmScheduled(
  db: Db,
  id: string,
  seen: {
    account: string;
    to: string;
    subject: string;
    body: string;
    scheduled_at: string;
    attachments: number;
  },
): Promise<{ recorded: boolean; problem?: string }> {
  const [draft] = await db.select<Draft>('crm_drafts', { id });
  if (!draft) {
    const past = await db.select<Message>('crm_messages', {
      contact_id: id.split(':')[0] ?? '',
    });
    if (
      past.some(
        (row) => row.meta.draft === id && plain(row.body) === plain(seen.body),
      )
    )
      return { recorded: true };
    throw new CrmError('There is no such draft.', 404);
  }
  if (
    !draft.approved ||
    (draft.status !== 'claimed' && draft.status !== 'uncertain')
  )
    throw new CrmError('Claim this draft first.', 409);
  const want = draft.approved;
  const at = Date.parse(seen.scheduled_at);
  const wrong = [
    seen.account.trim().toLowerCase() !== want.account && 'account',
    seen.to.trim().toLowerCase() !== want.to.toLowerCase() && 'recipient',
    plainSubject(seen.subject) !== plainSubject(want.subject) && 'subject',
    plain(seen.body) !== plain(want.body) && 'text',
    !(Math.abs(at - Date.parse(want.send_at)) <= 60_000) && 'time',
    seen.attachments !== want.attachments.length && 'attachments',
  ].filter(Boolean);
  if (wrong.length) {
    const problem = `Gmail shows a different ${wrong.join(', ')}: check it`;
    await scheduleProblem(db, id, 'uncertain', problem);
    return { recorded: false, problem };
  }
  await settle(db, draft);
  return { recorded: true };
}

async function settle(db: Db, draft: Draft) {
  const want = draft.approved!;
  const files = await db.select<CrmFile>('crm_files', {
    contact_id: draft.contact_id,
  });
  const result = await db.rpc<{ ok: boolean }>('crm_settle', {
    p_draft: draft.id,
    p_hash: want.hash,
    p_message: {
      id: `scheduled:${want.hash}`,
      contact_id: draft.contact_id,
      account: want.account,
      kind: 'scheduled',
      section: want.section,
      step: want.step,
      sender: want.account,
      recipients: [want.to],
      subject: want.subject,
      body: want.body,
      attachments: want.attachments.map((id) => {
        const file = files.find((one) => one.id === id);
        return {
          name: file?.name ?? 'image',
          mime: file?.mime,
          size: file?.size,
          file: id,
        };
      }),
      at: want.send_at,
      thread_id: want.thread_id,
      meta: { draft: draft.id, timezone: want.timezone },
    },
  });
  if (!result.ok)
    throw new CrmError('The draft changed while it was being recorded.', 409);
  await finishTask(db, want.task_id);
}

async function finishTask(db: Db, id: string) {
  const [[task], drafts] = await Promise.all([
    db.select<Task>('crm_tasks', { id }),
    db.select<Draft>('crm_drafts'),
  ]);
  if (!task || task.status === 'done') return;
  if (drafts.some((draft) => draft.approved?.task_id === id)) return;
  await commit(
    db,
    'system',
    'Finished a task',
    [{ table: 'crm_tasks', id, patch: { status: 'done' } }],
    { undoable: false },
  );
}

export async function scheduleProblem(
  db: Db,
  id: string,
  status: 'failed' | 'uncertain',
  problem: string,
) {
  const [draft] = await db.select<Draft>('crm_drafts', { id });
  if (
    !draft?.approved ||
    (draft.status !== 'claimed' && draft.status !== 'uncertain')
  )
    throw new CrmError('Only a draft being scheduled can be reported.', 409);
  await commit(
    db,
    'system',
    'Scheduling was not confirmed',
    [
      {
        table: 'crm_drafts',
        id,
        base: draft.version,
        patch: {
          status,
          problem: problem.slice(0, 300) || 'Scheduling failed',
          // Uncertain keeps the approved copy, to be matched against Gmail.
          ...(status === 'failed' ? { approved: null } : {}),
        },
      },
    ],
    { undoable: false },
  );
}

/** The user looked in Gmail themselves. */
export async function resolveUncertain(db: Db, id: string, scheduled: boolean) {
  const [draft] = await db.select<Draft>('crm_drafts', { id });
  if (
    !draft?.approved ||
    (draft.status !== 'uncertain' && draft.status !== 'claimed')
  )
    throw new CrmError('There is nothing to settle here.', 409);
  if (scheduled) return settle(db, draft);
  await commit(
    db,
    'website',
    'Not in Gmail: back to a draft',
    [
      {
        table: 'crm_drafts',
        id,
        base: draft.version,
        patch: { status: 'draft', approved: null, problem: '' },
      },
    ],
    { undoable: false },
  );
}

/** For messages scheduled by hand in Gmail: their time, or that they were cancelled. */
export async function updateScheduled(
  db: Db,
  id: string,
  input: { at?: string; cancelled?: boolean },
) {
  const [row] = await db.select<Message>('crm_messages', { id });
  if (row?.kind !== 'scheduled')
    throw new CrmError('That message is not scheduled.', 409);
  if (input.at && Number.isNaN(Date.parse(input.at)))
    throw new CrmError('That time is not valid.');
  await db.rpc('crm_ingest', {
    p_rows: [
      {
        id,
        contact_id: row.contact_id,
        kind: input.cancelled ? 'cancelled' : 'scheduled',
        at: input.at ? new Date(input.at).toISOString() : row.at,
        meta: { noted: new Date().toISOString() },
      },
    ],
  });
}

// ------------------------------------------------------- research and tasks

export async function saveUpdate(
  db: Db,
  input: {
    contact_id: string;
    relevant: boolean;
    person?: string;
    company?: string;
    summary?: string;
    event_date?: string;
    published_date?: string;
    source_url?: string;
  },
): Promise<{ id: string; duplicate: boolean }> {
  const [[contact], updates] = await Promise.all([
    db.select<Contact>('crm_contacts', { id: input.contact_id }),
    db.select<{
      id: string;
      source_url: string;
      summary: string;
      relevant: boolean;
    }>('crm_updates', { contact_id: input.contact_id }),
  ]);
  if (!contact) throw new CrmError('That person is not in the CRM.', 404);
  const day = /^\d{4}-\d{2}-\d{2}$/;
  if (input.relevant) {
    if (!input.summary?.trim())
      throw new CrmError('An update needs a summary.');
    if (!input.person?.trim() && !input.company?.trim())
      throw new CrmError('Name the person or the company.');
    if (!day.test(input.event_date ?? ''))
      throw new CrmError('Give the event date, as YYYY-MM-DD.');
    if (input.published_date && !day.test(input.published_date))
      throw new CrmError('Give the publication date as YYYY-MM-DD.');
    if (!/^https?:\/\/\S+$/.test(input.source_url ?? ''))
      throw new CrmError('Give the source link.');
    const same = updates.find(
      (row) => row.relevant && row.source_url === input.source_url,
    );
    if (same) return { id: same.id, duplicate: true };
  }
  const id = randomUUID();
  await commit(
    db,
    'chatgpt',
    `Saved research on ${contact.name || contact.company}`,
    [
      {
        table: 'crm_updates',
        id,
        create: true,
        patch: {
          contact_id: contact.id,
          relevant: input.relevant,
          person: input.person ?? '',
          company: input.company ?? '',
          summary: input.relevant
            ? (input.summary ?? '').trim()
            : 'No relevant update found',
          event_date: input.relevant ? input.event_date : null,
          published_date: input.relevant ? input.published_date || null : null,
          source_url: input.relevant ? input.source_url : '',
          checked_at: new Date().toISOString(),
        },
      },
    ],
  );
  return { id, duplicate: false };
}

export async function saveSummary(db: Db, id: string, summary: string) {
  const [contact] = await db.select<Contact>('crm_contacts', { id });
  if (!contact) throw new CrmError('That person is not in the CRM.', 404);
  await commit(db, 'chatgpt', `Refreshed the summary for ${contact.name}`, [
    {
      table: 'crm_contacts',
      id,
      patch: {
        summary: summary.trim().slice(0, 2000),
        summary_at: new Date().toISOString(),
      },
    },
  ]);
}

export async function createTask(
  db: Db,
  action: TaskAction,
  ids: string[],
): Promise<{ task_id: string; existing: boolean }> {
  if (
    !['refresh_conversations', 'check_updates', 'draft_kind'].includes(action)
  )
    throw new CrmError('That action cannot be prepared this way.');
  if (!ids.length) throw new CrmError('Select at least one person.');
  const wanted = [...new Set(ids)].sort();
  const tasks = await db.select<Task>('crm_tasks');
  // Pressing the button twice prepares one task, not two.
  const open = tasks.find(
    (task) =>
      task.action === action &&
      ['prepared', 'running'].includes(task.status) &&
      [...task.contact_ids].sort().join() === wanted.join(),
  );
  if (open) return { task_id: open.id, existing: true };
  const id = randomUUID();
  await commit(
    db,
    'website',
    'Prepared a task',
    [
      {
        table: 'crm_tasks',
        id,
        create: true,
        patch: { action, contact_ids: wanted },
      },
    ],
    { undoable: false },
  );
  return { task_id: id, existing: false };
}

export async function setTask(
  db: Db,
  actor: Actor,
  id: string,
  status: 'running' | 'done' | 'failed' | 'cancelled',
  result = '',
) {
  const [[task], drafts] = await Promise.all([
    db.select<Task>('crm_tasks', { id }),
    db.select<Draft>('crm_drafts'),
  ]);
  if (!task) throw new CrmError('There is no such task.', 404);
  const open = drafts.filter((draft) => draft.approved?.task_id === id);
  if (task.action === 'schedule' && status === 'done' && open.length)
    throw new CrmError(
      `${open.length} of its drafts are not confirmed yet.`,
      409,
    );
  const changes: Change[] = [
    {
      table: 'crm_tasks',
      id,
      patch: { status, result: result.slice(0, 4000) },
    },
  ];
  if (status === 'cancelled')
    for (const draft of open)
      if (draft.status === 'approved')
        changes.push({
          table: 'crm_drafts',
          id: draft.id,
          base: draft.version,
          patch: { status: 'draft', approved: null },
        });
  await commit(db, actor, `Task ${status}`, changes, { undoable: false });
}

export async function weeklyReview(db: Db, now = new Date()) {
  const report = buildReport(await loadState(db), now);
  const id = randomUUID();
  await db.rpc('crm_report', { p_id: id, p_data: report });
  return { id, created_at: now.toISOString(), data: report };
}

// ------------------------------------------------- lists, labels, letters

export async function createBatch(db: Db, name: string) {
  const lists = await db.select<{
    name: string;
    section: string;
    position: number;
  }>('crm_lists');
  const batches = lists.filter(
    (list) => list.section === 'letters' && list.position < 999,
  );
  const numbers = batches.map((list) =>
    Number(/^Batch (\d+)$/.exec(list.name)?.[1] ?? 0),
  );
  const title = name.trim() || `Batch ${Math.max(0, ...numbers) + 1}`;
  if (batches.some((list) => list.name.toLowerCase() === title.toLowerCase()))
    throw new CrmError(`${title} already exists.`, 409);
  const id = randomUUID();
  await commit(db, 'website', `Created ${title}`, [
    {
      table: 'crm_lists',
      id,
      create: true,
      patch: {
        section: 'letters',
        name: title,
        position: Math.max(0, ...batches.map((list) => list.position)) + 1,
        rows: 20,
      },
    },
  ]);
  return { id };
}

export async function updateList(
  db: Db,
  id: string,
  patch: { name?: string; rows?: number },
) {
  const clean: Record<string, unknown> = {};
  if (patch.name?.trim()) clean.name = patch.name.trim().slice(0, 80);
  if (patch.rows)
    clean.rows = Math.min(500, Math.max(1, Math.round(patch.rows)));
  await commit(db, 'website', 'Edited a batch', [
    { table: 'crm_lists', id, patch: clean },
  ]);
}

const UNBATCHED = 'letters-unbatched';

/**
 * Deletes a batch and nobody in it. People with no other batch, or whose letter
 * was recorded here, go to No batch with that record.
 */
export async function deleteList(db: Db, id: string) {
  const [lists, rows, letters] = await Promise.all([
    db.select<List>('crm_lists'),
    db.select<Membership>('crm_memberships'),
    db.select<Letter>('crm_letters', { list_id: id }),
  ]);
  const list = lists.find((one) => one.id === id);
  if (!list) throw new CrmError('That batch is already gone.', 404);
  if (list.section !== 'letters' || id === UNBATCHED)
    throw new CrmError('Only batches can be deleted.');
  const others = new Set(
    lists
      .filter((one) => one.section === 'letters' && one.id !== id)
      .map((one) => one.id),
  );
  const loose = rows.filter((row) => row.list_id === UNBATCHED);
  let position = Math.max(-1, ...loose.map((row) => row.position));
  const members = rows.filter((row) => row.list_id === id);
  const moved = members.filter(
    (row) =>
      !loose.some((one) => one.contact_id === row.contact_id) &&
      (row.posted_on ||
        row.outcome ||
        row.stage ||
        !rows.some(
          (one) => one.contact_id === row.contact_id && others.has(one.list_id),
        )),
  );
  await commit(db, 'website', `Deleted ${list.name}`, [
    ...moved.map(({ contact_id, posted_on, outcome, stage }) => ({
      table: 'crm_memberships',
      id: `${contact_id}:${UNBATCHED}`,
      create: true,
      patch: {
        contact_id,
        list_id: UNBATCHED,
        position: ++position,
        posted_on,
        outcome,
        stage,
      },
    })),
    ...members.map((row) => ({
      table: 'crm_memberships',
      id: row.id,
      patch: null,
    })),
    ...letters.map((row) => ({
      table: 'crm_letters',
      id: row.id,
      // A person's letter stays in a folder; a template has none.
      patch: { list_id: row.contact_id ? UNBATCHED : null },
    })),
    // Last, once nothing points at it: undo brings it back first.
    { table: 'crm_lists', id, patch: null },
  ]);
  return { id };
}

export async function saveLabel(
  db: Db,
  input: { id?: string; name?: string; color?: string },
) {
  const patch: Record<string, unknown> = {};
  if (input.name !== undefined) {
    if (!input.name.trim()) throw new CrmError('A label needs a name.');
    patch.name = input.name.trim().slice(0, 40);
  }
  if (input.color !== undefined) {
    if (!/^#[0-9a-f]{6}$/i.test(input.color))
      throw new CrmError('That colour is not valid.');
    patch.color = input.color;
  }
  await commit(db, 'website', 'Edited a label', [
    input.id
      ? { table: 'crm_labels', id: input.id, patch }
      : {
          table: 'crm_labels',
          id: randomUUID(),
          create: true,
          patch: { color: '#f1f1f1', position: 100, ...patch },
        },
  ]);
}

export async function deleteLabel(db: Db, id: string) {
  const [[label], contacts] = await Promise.all([
    db.select<Label>('crm_labels', { id }),
    db.select<Contact>('crm_contacts'),
  ]);
  if (!label) return;
  if (label.system)
    throw new CrmError('The CRM relies on this label. It can be renamed.');
  await commit(db, 'website', `Deleted the label ${label.name}`, [
    ...contacts
      .filter((one) => one.labels.includes(id))
      .map((one) => ({
        table: 'crm_contacts',
        id: one.id,
        patch: { labels: one.labels.filter((label) => label !== id) },
      })),
    { table: 'crm_labels', id, patch: null },
  ]);
}

// Only images this CRM stored, whatever address the page was opened at.
const LETTER_IMAGE =
  /\ssrc="(?:https?:\/\/[^"/]+)?(\/CRM\/api\/letter-image\?name=[0-9a-f-]{36}\.(?:jpg|png))"/;

/**
 * Letters keep line breaks, emphasis and the images put in them on the page.
 * Any other markup becomes plain text.
 */
export function cleanLetter(html: string): string {
  return html
    .slice(0, 400_000)
    .split(/(<[^<>]*>)/)
    .map((part) => {
      const tag = /^<(\/?)(p|div|br|b|strong|i|em|u)(\s[^<>]*|\/)?>$/i.exec(
        part,
      );
      if (tag) return `<${tag[1]}${tag[2]!.toLowerCase()}>`;
      const image = /^<img\s/i.test(part) && LETTER_IMAGE.exec(part);
      if (image) {
        const width = /\swidth="(\d{1,3})%"/.exec(part)?.[1] ?? '100';
        const size = Math.min(100, Math.max(5, Number(width)));
        return `<img src="${image[1]}" width="${size}%">`;
      }
      if (/^<[^<>]*>$/.test(part)) return '';
      return part.replace(/</g, '&lt;').replace(/>/g, '&gt;');
    })
    .join('');
}

export async function saveLetter(
  db: Db,
  input: { id?: string; base?: number; patch: Record<string, unknown> },
  actor: Actor = 'website',
): Promise<Letter> {
  const patch: Record<string, unknown> = pick(input.patch, ['title', 'body']);
  if (typeof patch.body === 'string')
    patch.body = cleanLetter(input.patch.body as string);
  for (const key of ['contact_id', 'list_id'] as const)
    if (input.patch[key] !== undefined) patch[key] = input.patch[key] || null;
  if (typeof input.patch.archived === 'boolean')
    patch.archived = input.patch.archived;
  const id = input.id ?? randomUUID();
  const rows = await commit(
    db,
    actor,
    input.id
      ? patch.archived === undefined
        ? 'Edited a letter'
        : patch.archived
          ? 'Deleted a letter'
          : 'Brought back a letter'
      : 'Started a letter',
    [
      {
        table: 'crm_letters',
        id,
        patch,
        ...(input.id ? { base: input.base ?? -1 } : { create: true }),
      },
    ],
    input.id && patch.archived === undefined && actor === 'website'
      ? { key: `${id}:${Object.keys(patch).join()}` }
      : {},
  );
  return rows[0]!.row as Letter;
}

/** Deletes several letters in one step, so one undo brings them all back. */
export async function deleteLetters(
  db: Db,
  letters: { id: string; base: number }[],
) {
  if (!letters.length) throw new CrmError('Select a letter first.');
  const rows = await commit(
    db,
    'website',
    letters.length === 1
      ? 'Deleted a letter'
      : `Deleted ${letters.length} letters`,
    letters.map(({ id, base }) => ({
      table: 'crm_letters',
      id,
      base,
      patch: { archived: true },
    })),
  );
  return { deleted: rows.length };
}

const LOGO = /^logo:[0-9a-f-]{36}$/;
const logoPath = (id: string) => `logos/${id.slice(5)}.svg`;

/**
 * Puts SVGs in a batch's logo folder, as one step of history. Each is a row of
 * its own among the settings, so undo treats it like any other edit. The file
 * itself is never removed, so undo can bring a deleted logo back.
 */
export async function addLogos(
  db: Db,
  input: { list_id: string; files: { name: string; svg: string }[] },
) {
  const [list] = await db.select<List>('crm_lists', { id: input.list_id });
  if (list?.section !== 'letters') throw new CrmError('Choose a batch first.');
  if (!input.files.length) throw new CrmError('Choose an SVG first.');
  for (const { name, svg } of input.files) {
    if (!/<svg[\s>]/i.test(svg)) throw new CrmError(`${name} is not an SVG.`);
    if (svg.length > 2_000_000)
      throw new CrmError(`${name} is too large. Logos can be up to 2 MB.`);
  }
  const logos = input.files.map(({ name, svg }) => ({
    id: `logo:${randomUUID()}`,
    name: name.replace(/\.svg$/i, '').slice(0, 200) || 'Logo',
    svg,
  }));
  for (const { id, svg } of logos)
    await putFile(logoPath(id), new TextEncoder().encode(svg), 'image/svg+xml');
  await commit(
    db,
    'website',
    logos.length === 1
      ? `Added the ${logos[0]!.name} logo`
      : `Added ${logos.length} logos`,
    logos.map(({ id, name }) => ({
      table: 'crm_settings',
      id,
      create: true,
      patch: { value: { list_id: list.id, name } },
    })),
  );
  return { added: logos.length };
}

export async function deleteLogos(
  db: Db,
  logos: { id: string; base: number }[],
) {
  // Nothing else among the settings can be deleted this way.
  if (!logos.length || !logos.every((one) => LOGO.test(one.id)))
    throw new CrmError('Select a logo first.');
  await commit(
    db,
    'website',
    logos.length === 1 ? 'Deleted a logo' : `Deleted ${logos.length} logos`,
    logos.map(({ id, base }) => ({
      table: 'crm_settings',
      id,
      base,
      patch: null,
    })),
  );
  return { deleted: logos.length };
}

export async function readLogo(id: string) {
  if (!LOGO.test(id)) throw new CrmError('Not found', 404);
  return getFile(logoPath(id));
}

/** Templates, and the letters written from them, without their words. */
export async function listLetters(db: Db): Promise<LetterItem[]> {
  const [letters, contacts] = await Promise.all([
    db.select<Letter>('crm_letters'),
    db.select<Contact>('crm_contacts'),
  ]);
  const reachable = new Set(contacts.filter(mayWrite).map((one) => one.id));
  return letters
    .filter(
      (one) =>
        !one.archived && (isTemplate(one) || reachable.has(one.contact_id!)),
    )
    .sort((a, b) => b.updated_at.localeCompare(a.updated_at))
    .map(letterItem);
}

const mayWrite = (contact: Contact) =>
  !contact.removed_at && !contact.labels.includes('do_not_contact');

export async function readLetter(db: Db, id: string): Promise<Letter> {
  const [letter] = await db.select<Letter>('crm_letters', { id });
  if (!letter || letter.archived)
    throw new CrmError('That letter is not in the CRM any more.', 404);
  return letter;
}

/** Letters with their words, to show as pages: one batch's, or the templates. */
export async function letterPages(
  db: Db,
  list: string,
): Promise<(LetterItem & { body: string })[]> {
  const [listed, letters] = await Promise.all([
    listLetters(db),
    db.select<Letter>('crm_letters', list ? { list_id: list } : {}),
  ]);
  const bodies = new Map(letters.map((one) => [one.id, one.body]));
  return listed
    .filter((one) => (list ? !isTemplate(one) : isTemplate(one)))
    .filter((one) => bodies.has(one.id))
    .map((one) => ({ ...one, body: bodies.get(one.id)! }));
}

/** Where an image for a letter is uploaded to, and the name it is kept under. */
export async function startLetterImage(type: string) {
  const extension = { 'image/jpeg': 'jpg', 'image/png': 'png' }[type];
  if (!extension) throw new CrmError('Use a JPG or PNG image.');
  const name = `${randomUUID()}.${extension}`;
  return { name, url: await uploadUrl(`letters/${name}`) };
}

/**
 * Writes the template out for everyone in a batch. Approving it again adds the
 * people who joined since and renews letters nobody has touched. A letter that
 * was edited, or deleted, is left as it is.
 */
export async function approveLetter(
  db: Db,
  input: { id: string; list_id: string },
) {
  const [template, lists, rows, contacts, written] = await Promise.all([
    readLetter(db, input.id),
    db.select<List>('crm_lists', { id: input.list_id }),
    db.select<Membership>('crm_memberships', { list_id: input.list_id }),
    db.select<Contact>('crm_contacts'),
    db.select<Letter>('crm_letters', { template_id: input.id }),
  ]);
  const batch = lists[0];
  if (!batch || batch.section !== 'letters')
    throw new CrmError('Choose a batch first.');
  if (!isTemplate(template))
    throw new CrmError('Only a template can be approved for a batch.');
  if (!template.body.replace(/<[^>]*>|&nbsp;|\s/g, ''))
    throw new CrmError('This letter is still empty.');

  const people = new Map(contacts.map((one) => [one.id, one]));
  const before = new Map(
    written
      .filter((one) => one.list_id === batch.id)
      .map((one) => [one.contact_id, one]),
  );
  const result = { added: 0, renewed: 0, edited: 0, deleted: 0, blank: 0 };
  const changes: Change[] = [];
  for (const row of rows) {
    const person = people.get(row.contact_id);
    if (!person || !mayWrite(person)) continue;
    const body = cleanLetter(fillLetter(template.body, person));
    const old = before.get(person.id);
    if (old?.archived) {
      result.deleted++;
      continue;
    }
    if (old && old.body !== old.written) {
      result.edited++;
      continue;
    }
    if (blanksIn(body).length) result.blank++;
    if (!old) {
      result.added++;
      changes.push({
        table: 'crm_letters',
        // Fixed, so pressing twice cannot write two.
        id: `${template.id}:${batch.id}:${person.id}`,
        create: true,
        patch: {
          contact_id: person.id,
          list_id: batch.id,
          template_id: template.id,
          body,
          written: body,
        },
      });
    } else if (old.body !== body) {
      result.renewed++;
      changes.push({
        table: 'crm_letters',
        id: old.id,
        base: old.version,
        patch: { body, written: body },
      });
    }
  }
  await commit(db, 'website', `Wrote letters for ${batch.name}`, changes);
  return { ...result, batch: batch.name };
}

export async function setInterval(db: Db, months: number) {
  if (months !== 1 && months !== 2) throw new CrmError('One or two months.');
  await commit(db, 'website', 'Changed the update interval', [
    {
      table: 'crm_settings',
      id: 'update_interval_months',
      patch: { value: months },
    },
  ]);
}

// ------------------------------------------------------------------- files

const MAX_FILE = 25 * 1024 * 1024; // Gmail's own limit for a message.

export async function startUpload(
  db: Db,
  input: { contact_id: string; name: string; size: number },
) {
  if (!(input.size > 0 && input.size <= MAX_FILE))
    throw new CrmError('Files can be up to 25 MB, Gmail’s limit.');
  const [contact] = await db.select<Contact>('crm_contacts', {
    id: input.contact_id,
  });
  if (!contact) throw new CrmError('That person is not in the CRM.', 404);
  const extension =
    /\.[a-z0-9]{1,8}$/i.exec(input.name)?.[0].toLowerCase() ?? '';
  const path = `${contact.id}/${randomUUID()}${extension}`;
  return { path, url: await uploadUrl(path) };
}

export async function addFile(
  db: Db,
  actor: Actor,
  input: {
    contact_id: string;
    path: string;
    name: string;
    mime: string;
    size: number;
    purpose: string;
  },
) {
  if (!['email1', 'letter', 'other'].includes(input.purpose))
    throw new CrmError('Unknown purpose.');
  if (
    !input.path.startsWith(`${input.contact_id}/`) ||
    input.path.includes('..')
  )
    throw new CrmError('That file is not theirs.');
  const files = await db.select<CrmFile>('crm_files', {
    contact_id: input.contact_id,
  });
  const id = randomUUID();
  await commit(db, actor, `Added ${input.name}`, [
    {
      table: 'crm_files',
      id,
      create: true,
      patch: {
        contact_id: input.contact_id,
        path: input.path,
        name: input.name.slice(0, 200),
        mime: input.mime.slice(0, 100) || 'application/octet-stream',
        size: Math.round(input.size),
        purpose: input.purpose,
        position: Math.max(0, ...files.map((file) => file.position)) + 1,
      },
    },
  ]);
  return { id };
}

export async function updateFile(db: Db, id: string, purpose: string | null) {
  if (purpose === null) {
    const drafts = await db.select<Draft>('crm_drafts');
    if (drafts.some((draft) => draft.attachments.includes(id)))
      throw new CrmError(
        'A draft is using this file. Take it off the draft first.',
        409,
      );
  } else if (!['email1', 'letter', 'other'].includes(purpose))
    throw new CrmError('Unknown purpose.');
  await commit(
    db,
    'website',
    purpose === null ? 'Deleted a file' : 'Changed what a file is for',
    [{ table: 'crm_files', id, patch: purpose === null ? null : { purpose } }],
  );
}

export async function stepHistory(db: Db, forward: boolean) {
  const result = await db.rpc<{ ok: boolean; empty?: boolean; label?: string }>(
    'crm_step',
    {
      p_forward: forward,
    },
  );
  if (result.empty)
    return { message: forward ? 'Nothing to redo' : 'Nothing to undo' };
  if (!result.ok)
    throw new CrmError(
      `"${result.label}" can no longer be ${forward ? 'redone' : 'undone'}: what it touched has moved on since.`,
      409,
    );
  return { message: `${forward ? 'Redid' : 'Undid'}: ${result.label}` };
}

export const taskNames: Record<TaskAction, string> = {
  refresh_conversations: 'Refresh conversations',
  check_updates: 'Check updates',
  draft_kind: 'Draft kind emails',
  schedule: 'Schedule',
};
