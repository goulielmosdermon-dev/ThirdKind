import { RULES, RULES_SHORT } from '../core/rules';
import {
  blockers,
  counts,
  dossiers,
  inSection,
  lastActivity,
  nextAction,
  outcomeOf,
  readyUpdates,
  sequenceOf,
  updateCheckDue,
} from '../core/sequence';
import { isTemplate, personLabel } from '../core/letters';
import { GREECE, formatAt } from '../core/time';

import {
  changeLabels,
  claim,
  confirmScheduled,
  listLetters,
  prepareLetterDrafts,
  proposeKindDraft,
  readLetter,
  saveLetter,
  saveSummary,
  saveUpdate,
  scheduleProblem,
  setTask,
  stepHistory,
  taskNames,
  updateContacts,
  updateMemberships,
  weeklyReview,
} from './actions';
import { CrmError } from './errors';
import { downloadUrl } from './files';
import { syncGmail } from './gmail';
import { recordMail } from './mail';
import { loadState } from './state';

import type { Db } from './db';
import type { SyncCursor } from './gmail';
import type { Mail } from './mail';
import type { CrmFile, Detail, Message, Section } from '../core/types';
import { ACCOUNTS } from '../core/templates';

type Args = Record<string, unknown>;
type Schema = { type: string; description?: string; [key: string]: unknown };
type Tool = {
  name: string;
  title: string;
  description: string;
  read?: boolean;
  input: Record<string, Schema>;
  required?: string[];
  run: (db: Db, args: Args, origin: string) => Promise<unknown>;
};

const text = (description: string): Schema => ({ type: 'string', description });
const flag = (description: string): Schema => ({
  type: 'boolean',
  description,
});
const list = (description: string): Schema => ({
  type: 'array',
  items: { type: 'string' },
  description,
});
const s = (value: unknown) => (typeof value === 'string' ? value : '');
const strings = (value: unknown) =>
  Array.isArray(value)
    ? value.filter((one): one is string => typeof one === 'string')
    : [];

async function personCard(db: Db, id: string) {
  const state = await loadState(db);
  const item = dossiers(state).get(id);
  if (!item) throw new CrmError('That person is not in the CRM.', 404);
  const [messages, details] = await Promise.all([
    db.select<Message>('crm_messages', { contact_id: id }),
    db.select<Detail>('crm_details', { contact_id: id }),
  ]);
  const sequence = sequenceOf(item);
  const now = new Date();
  return {
    contact: item.contact,
    sections: (['letters', 'kind'] as const).filter((section) =>
      inSection(item, section, state.lists),
    ),
    memberships: item.memberships,
    outcome: inSection(item, 'letters', state.lists)
      ? outcomeOf(item, sequence)
      : null,
    letters_next_step: sequence.next,
    letters_due_from: sequence.dueFrom,
    blocked: {
      letters: blockers(item, 'letters', now),
      kind: blockers(item, 'kind', now),
    },
    counts: counts(item),
    drafts: item.drafts,
    updates: item.updates,
    spreadsheet: details.map(({ tab, fields }) => ({ tab, fields })),
    files: item.files.map(({ id: file, name, purpose }) => ({
      id: file,
      name,
      purpose,
    })),
    timeline: messages.sort((a, b) => (a.at ?? '').localeCompare(b.at ?? '')),
  };
}

export const TOOLS: Tool[] = [
  {
    name: 'get_rules',
    title: 'Read the operating rules',
    description:
      'The operating rules of this CRM. Read them before any other action.',
    read: true,
    input: {},
    run: async () => RULES,
  },
  {
    name: 'list_contacts',
    title: 'List contacts',
    description:
      'Contacts with their status and next action. Filter by section, list id, text, or what they need. Removed people are left out.',
    read: true,
    input: {
      section: { type: 'string', enum: ['letters', 'kind'] },
      list_id: text('A batch or list id'),
      query: text('Matches name, company or email'),
      needs: {
        type: 'string',
        enum: ['update_check', 'kind_draft', 'due', 'review'],
        description:
          'kind_draft means ready to draft: a verified new update that was not used yet.',
      },
      offset: { type: 'integer', minimum: 0 },
    },
    run: async (db, args) => {
      const state = await loadState(db);
      const now = new Date();
      const query = s(args.query).toLowerCase();
      const rows = [...dossiers(state).values()].flatMap((item) => {
        const { contact } = item;
        if (contact.removed_at) return [];
        const section =
          (args.section as Section | undefined) ??
          (inSection(item, 'letters', state.lists) ? 'letters' : 'kind');
        if (args.section && !inSection(item, section, state.lists)) return [];
        if (
          args.list_id &&
          !item.memberships.some((row) => row.list_id === args.list_id)
        )
          return [];
        if (
          query &&
          !`${contact.name} ${contact.company} ${contact.email}`
            .toLowerCase()
            .includes(query)
        )
          return [];
        const next = nextAction(item, section, state.intervalMonths, now);
        if (
          args.needs === 'update_check' &&
          !updateCheckDue(item, state.intervalMonths, now)
        )
          return [];
        if (args.needs === 'kind_draft' && !readyUpdates(item).length)
          return [];
        if (
          args.needs === 'due' &&
          next.tone !== 'due' &&
          next.tone !== 'overdue'
        )
          return [];
        if (args.needs === 'review' && next.tone !== 'review') return [];
        return [
          {
            id: contact.id,
            name: contact.name,
            company: contact.company,
            email: contact.email,
            language: contact.language,
            labels: contact.labels,
            next_action: next.text,
            last_activity: lastActivity(item),
            last_update_check: item.updates[0]?.checked_at ?? null,
          },
        ];
      });
      const offset = Math.max(0, Number(args.offset) || 0);
      return {
        total: rows.length,
        contacts: rows.slice(offset, offset + 100),
        next_offset: rows.length > offset + 100 ? offset + 100 : null,
        lists: state.lists.map(({ id, name, section }) => ({
          id,
          name,
          section,
        })),
      };
    },
  },
  {
    name: 'get_contact',
    title: 'Read one contact',
    description:
      'Details, notes, drafts, research and the complete conversation timeline of one person.',
    read: true,
    input: { contact_id: text('Contact id') },
    required: ['contact_id'],
    run: (db, args) => personCard(db, s(args.contact_id)),
  },
  {
    name: 'list_tasks',
    title: 'List prepared tasks',
    description:
      'Tasks the user prepared with the buttons on the website and has not finished.',
    read: true,
    input: {},
    run: async (db) =>
      (await loadState(db)).tasks
        .filter(
          (task) => task.status === 'prepared' || task.status === 'running',
        )
        .map((task) => ({
          id: task.id,
          action: taskNames[task.action],
          people: task.contact_ids.length,
          status: task.status,
          created_at: task.created_at,
        })),
  },
  {
    name: 'get_task',
    title: 'Read a task',
    description:
      'The exact audience of a prepared task. Work on these people only.',
    read: true,
    input: { task_id: text('Task id') },
    required: ['task_id'],
    run: async (db, args) => {
      const state = await loadState(db);
      const task = state.tasks.find((one) => one.id === args.task_id);
      if (!task) throw new CrmError('There is no such task.', 404);
      return {
        ...task,
        action: taskNames[task.action],
        people: task.contact_ids.map((id) => {
          const contact = state.contacts.find((one) => one.id === id);
          return {
            id,
            name: contact?.name,
            company: contact?.company,
            email: contact?.email,
            language: contact?.language,
          };
        }),
        drafts: task.draft_ids.map((id) => ({
          id,
          status:
            state.drafts.find(
              (one) => one.id === id && one.approved?.task_id === task.id,
            )?.status ?? 'recorded, withdrawn or changed',
        })),
      };
    },
  },
  {
    name: 'update_task',
    title: 'Report on a task',
    description:
      'Say that a task is running, done or failed, with a short result the user will read.',
    input: {
      task_id: text('Task id'),
      status: { type: 'string', enum: ['running', 'done', 'failed'] },
      result: text('What was done, and anyone skipped with the reason'),
    },
    required: ['task_id', 'status'],
    run: async (db, args) => {
      if (!['running', 'done', 'failed'].includes(s(args.status)))
        throw new CrmError('Unknown status.');
      await setTask(
        db,
        'chatgpt',
        s(args.task_id),
        args.status as 'done',
        s(args.result),
      );
      return { ok: true };
    },
  },
  {
    name: 'sync_gmail',
    title: 'Sync email',
    description:
      'Reads both connected mailboxes into the timelines. Call again with the returned cursor until it is null.',
    input: {
      cursor: {
        type: 'object',
        description: 'The cursor from the previous call',
      },
    },
    run: (db, args) => syncGmail(db, parseCursor(args.cursor)),
  },
  {
    name: 'record_messages',
    title: 'Record Gmail messages',
    description:
      'Files messages you read in Gmail yourself. Pass whole threads, with the Gmail API message and thread ids. Repeats are ignored. Never record drafts or scheduled messages here.',
    input: {
      account: { type: 'string', enum: ACCOUNTS },
      messages: {
        type: 'array',
        maxItems: 100,
        items: {
          type: 'object',
          properties: {
            gmail_id: text('Gmail message id'),
            thread_id: text('Gmail thread id'),
            rfc_id: text('Message-ID header'),
            from: text('Sender'),
            to: list('Recipients'),
            cc: list('Copied'),
            subject: text('Subject'),
            body: text('Full text'),
            at: text('ISO 8601 date and time'),
            attachment_names: list('File names'),
            automatic: flag('Out of office or other automatic message'),
          },
          required: [
            'gmail_id',
            'thread_id',
            'from',
            'to',
            'subject',
            'body',
            'at',
          ],
        },
      },
    },
    required: ['account', 'messages'],
    run: async (db, args) => {
      if (!ACCOUNTS.includes(s(args.account)))
        throw new CrmError('That is not one of the mailboxes.');
      const mails = (
        Array.isArray(args.messages) ? (args.messages as Args[]) : []
      )
        .slice(0, 100)
        .map((one): Mail => {
          if (
            !s(one.gmail_id) ||
            !s(one.thread_id) ||
            !s(one.from) ||
            Number.isNaN(Date.parse(s(one.at)))
          )
            throw new CrmError(
              'Each message needs its Gmail id, thread id, sender and date.',
            );
          return {
            gmail_id: s(one.gmail_id),
            thread_id: s(one.thread_id),
            rfc_id: s(one.rfc_id) || null,
            from: s(one.from),
            to: strings(one.to),
            cc: strings(one.cc),
            subject: s(one.subject),
            body: s(one.body),
            attachments: strings(one.attachment_names).map((name) => ({
              name,
            })),
            at: new Date(s(one.at)).toISOString(),
            auto: one.automatic === true,
            failed: [],
          };
        });
      return recordMail(db, s(args.account), mails);
    },
  },
  {
    name: 'save_summary',
    title: 'Save a conversation summary',
    description:
      'Replaces the latest conversation summary of one person. Facts only, a few sentences.',
    input: { contact_id: text('Contact id'), summary: text('The summary') },
    required: ['contact_id', 'summary'],
    run: async (db, args) => {
      await saveSummary(db, s(args.contact_id), s(args.summary));
      return { ok: true };
    },
  },
  {
    name: 'save_research',
    title: 'Save research',
    description:
      'Saves one dated finding about a person or company, or relevant: false when nothing relevant was found. Earlier research is kept.',
    input: {
      contact_id: text('Contact id'),
      relevant: flag('False records "No relevant update found"'),
      person: text('Person it is about'),
      company: text('Company it is about'),
      summary: text('Short and factual'),
      event_date: text('When it happened, YYYY-MM-DD'),
      published_date: text('When it was published, YYYY-MM-DD'),
      source_url: text('Source link'),
    },
    required: ['contact_id', 'relevant'],
    run: (db, args) =>
      saveUpdate(db, {
        contact_id: s(args.contact_id),
        relevant: args.relevant === true,
        person: s(args.person),
        company: s(args.company),
        summary: s(args.summary),
        event_date: s(args.event_date),
        published_date: s(args.published_date),
        source_url: s(args.source_url),
      }),
  },
  {
    name: 'propose_kind_draft',
    title: 'Draft a kind email',
    description:
      'Writes a kind email into the first column for the user to review. Refused when there is a draft already, a message is scheduled, or they were emailed in the last 14 days.',
    input: {
      contact_id: text('Contact id'),
      subject: text('Subject'),
      body: text('Body, 60 words at most'),
      update_ids: list('Ids of the research used'),
      recent_contact_ok: flag(
        'Only when the user said to write despite recent contact',
      ),
    },
    required: ['contact_id', 'subject', 'body'],
    run: async (db, args) => {
      await proposeKindDraft(db, {
        contact_id: s(args.contact_id),
        subject: s(args.subject),
        body: s(args.body),
        update_ids: strings(args.update_ids),
        recent_contact_ok: args.recent_contact_ok === true,
      });
      return { ok: true };
    },
  },
  {
    name: 'prepare_letter_drafts',
    title: 'Prepare letter follow-ups',
    description:
      'Fills in the next due letters step, with its fixed wording, for the people given. Returns who was skipped and why.',
    input: { contact_ids: list('Contact ids') },
    required: ['contact_ids'],
    run: (db, args) =>
      prepareLetterDrafts(db, 'chatgpt', strings(args.contact_ids)),
  },
  {
    name: 'list_letters',
    title: 'List printed letters',
    description:
      'The letters that are printed and posted, not emails. Templates, and the letters written from them for each person in a batch. unfinished: something is still in braces. Give a batch id or name to see only that batch.',
    read: true,
    input: { batch: text('Batch id or name, such as Batch 1') },
    run: async (db, args) => {
      const [letters, state] = await Promise.all([
        listLetters(db),
        loadState(db),
      ]);
      const asked = s(args.batch).trim().toLowerCase();
      const batch = state.lists.find(
        (one) =>
          one.section === 'letters' &&
          (one.id === asked || one.name.toLowerCase() === asked),
      );
      if (asked && !batch) throw new CrmError('There is no such batch.', 404);
      const people = new Map(state.contacts.map((one) => [one.id, one]));
      const names = new Map(state.lists.map((one) => [one.id, one.name]));
      return {
        templates: letters
          .filter(isTemplate)
          .map((one) => ({ letter_id: one.id, title: one.title })),
        letters: letters
          .filter(
            (one) => !isTemplate(one) && (!batch || one.list_id === batch.id),
          )
          .map((one) => ({
            letter_id: one.id,
            contact_id: one.contact_id,
            person: personLabel(people.get(one.contact_id!)!),
            batch: names.get(one.list_id ?? ''),
            template_id: one.template_id,
            edited: one.edited,
            unfinished: one.blank,
          })),
      };
    },
  },
  {
    name: 'get_letter',
    title: 'Read a printed letter',
    description: 'The words of one letter, and the version needed to edit it.',
    read: true,
    input: { letter_id: text('Letter id') },
    required: ['letter_id'],
    run: async (db, args) => {
      const letter = await readLetter(db, s(args.letter_id));
      return {
        letter_id: letter.id,
        template: isTemplate(letter),
        title: letter.title,
        contact_id: letter.contact_id,
        version: letter.version,
        body: letter.body,
      };
    },
  },
  {
    name: 'edit_letter',
    title: 'Edit a printed letter',
    description:
      'Replaces the words of one letter. Only the letters the user named, and only what they asked to change: keep the rest word for word. Call get_letter first and send back its version. Other letters are not affected. Editing a template changes no letter until the user approves it again on the website.',
    input: {
      letter_id: text('Letter id'),
      version: {
        type: 'integer',
        description: 'The version get_letter returned',
      },
      body: text(
        'The whole letter, as get_letter gave it: <p> paragraphs, with <br>, <b>, <i> and <u>. Keep any <img> exactly as it is and where it is. Plain text with blank lines between paragraphs also works.',
      ),
    },
    required: ['letter_id', 'version', 'body'],
    run: async (db, args) => {
      const letter = await readLetter(db, s(args.letter_id));
      const words = s(args.body).trim();
      if (!words) throw new CrmError('The letter would be empty.');
      const body = /<(p|div|br)\b/i.test(words)
        ? words
        : words
            .split(/\n\s*\n/)
            .map((part) => `<p>${part.trim().replace(/\n/g, '<br>')}</p>`)
            .join('');
      const saved = await saveLetter(
        db,
        { id: letter.id, base: Number(args.version), patch: { body } },
        'chatgpt',
      );
      return { letter_id: saved.id, version: saved.version, body: saved.body };
    },
  },
  {
    name: 'update_contact',
    title: 'Update a contact',
    description:
      'Changes details the user approved. Notes are added to, not replaced. Cannot remove a do-not-contact label.',
    input: {
      contact_id: text('Contact id'),
      email: text(
        'Email address found in Gmail. Only for someone who has none.',
      ),
      role: text('Role'),
      language: text('Language'),
      timezone: text('IANA time zone, such as Europe/Athens'),
      greeting: text('Name used after Hi'),
      add_note: text('A note to add'),
      add_labels: list('Label ids to add'),
      remove_labels: list('Label ids to remove'),
      outcome: {
        type: 'string',
        enum: ['not_replied', 'no', 'pending', 'yes'],
        description: 'Outcome of their latest letter',
      },
    },
    required: ['contact_id'],
    run: async (db, args) => {
      const id = s(args.contact_id);
      const item = dossiers(await loadState(db)).get(id);
      if (!item) throw new CrmError('That person is not in the CRM.', 404);
      const remove = strings(args.remove_labels);
      if (remove.includes('do_not_contact'))
        throw new CrmError(
          'Only the user can lift do not contact, on the website.',
          403,
        );
      const patch: Args = {};
      for (const key of ['role', 'language', 'timezone', 'greeting'])
        if (s(args[key])) patch[key] = s(args[key]);
      if (s(args.email)) {
        if (item.contact.email)
          throw new CrmError(
            'They already have an address. Only the user can change it.',
            403,
          );
        patch.email = s(args.email);
      }
      if (s(args.add_note))
        patch.notes = [item.contact.notes, s(args.add_note)]
          .filter(Boolean)
          .join('\n');
      if (Object.keys(patch).length)
        await updateContacts(db, 'chatgpt', [id], patch);
      const add = strings(args.add_labels);
      if (add.length || remove.length)
        await changeLabels(db, 'chatgpt', [id], add, remove);
      if (args.outcome) {
        const state = await loadState(db);
        const letters = new Set(
          state.lists
            .filter((one) => one.section === 'letters')
            .map((one) => one.id),
        );
        const latest = item.memberships
          .filter((row) => letters.has(row.list_id))
          .sort((a, b) =>
            (b.posted_on ?? '').localeCompare(a.posted_on ?? ''),
          )[0];
        if (!latest) throw new CrmError('They are not in Letters.');
        await updateMemberships(db, 'chatgpt', [latest.id], {
          outcome: s(args.outcome),
        });
      }
      return { ok: true };
    },
  },
  {
    name: 'claim_schedule',
    title: 'Take an approved draft for scheduling',
    description:
      'Returns the exact approved version of one draft and locks it, so it is scheduled once. Then use Gmail’s Schedule send, and report with confirm_schedule or report_schedule_problem.',
    input: { draft_id: text('Draft id from the task') },
    required: ['draft_id'],
    run: async (db, args, origin) => {
      const draft = await claim(db, s(args.draft_id));
      const approved = draft.approved!;
      const files = await db.select<CrmFile>('crm_files', {
        contact_id: draft.contact_id,
      });
      return {
        draft_id: draft.id,
        account: approved.account,
        to: approved.to,
        reply_in_thread: approved.thread_id,
        subject: approved.subject,
        body: approved.body,
        send_at: approved.send_at,
        greece_time: `${formatAt(approved.send_at, GREECE)} (${GREECE})`,
        recipient_time: `${formatAt(approved.send_at, approved.timezone)} (${approved.timezone})`,
        attachments: await Promise.all(
          approved.attachments.map(async (id) => {
            const file = files.find((one) => one.id === id);
            if (!file)
              throw new CrmError(
                'An attachment is missing. Report a problem.',
                409,
              );
            return {
              name: file.name,
              mime: file.mime,
              url: new URL(await downloadUrl(file.path, 3600), origin).href,
            };
          }),
        ),
      };
    },
  },
  {
    name: 'confirm_schedule',
    title: 'Confirm what Gmail scheduled',
    description:
      'Report what Gmail’s Scheduled folder shows for this draft. The CRM compares it with the approved version and clears the draft only when they match.',
    input: {
      draft_id: text('Draft id'),
      account: text('The mailbox it was scheduled in'),
      to: text('Recipient shown in Gmail'),
      subject: text('Subject shown in Gmail'),
      body: text('Text shown in Gmail'),
      scheduled_at: text('Time shown in Gmail, ISO 8601 with offset'),
      attachments: {
        type: 'integer',
        minimum: 0,
        description: 'How many files are attached',
      },
    },
    required: [
      'draft_id',
      'account',
      'to',
      'subject',
      'body',
      'scheduled_at',
      'attachments',
    ],
    run: (db, args) =>
      confirmScheduled(db, s(args.draft_id), {
        account: s(args.account),
        to: s(args.to),
        subject: s(args.subject),
        body: s(args.body),
        scheduled_at: s(args.scheduled_at),
        attachments: Number(args.attachments),
      }),
  },
  {
    name: 'report_schedule_problem',
    title: 'Report a scheduling problem',
    description:
      'failed: it is certainly not in Gmail. uncertain: it may be. The draft is kept either way.',
    input: {
      draft_id: text('Draft id'),
      status: { type: 'string', enum: ['failed', 'uncertain'] },
      reason: text('What happened'),
    },
    required: ['draft_id', 'status', 'reason'],
    run: async (db, args) => {
      await scheduleProblem(
        db,
        s(args.draft_id),
        args.status === 'failed' ? 'failed' : 'uncertain',
        s(args.reason),
      );
      return { ok: true };
    },
  },
  {
    name: 'weekly_review',
    title: 'Weekly review',
    description:
      'Overdue actions, unanswered outreach, new replies, scheduled messages and contacts needing review.',
    input: {},
    run: (db) => weeklyReview(db),
  },
  {
    name: 'undo',
    title: 'Undo the last change',
    description:
      'Undoes the latest change in the CRM, whoever made it. Gmail is not affected. Only when the user asks.',
    input: {},
    run: (db) => stepHistory(db, false),
  },
  {
    name: 'redo',
    title: 'Redo',
    description: 'Redoes the last undone change. Only when the user asks.',
    input: {},
    run: (db) => stepHistory(db, true),
  },
];

export function parseCursor(value: unknown): SyncCursor | null {
  if (!value || typeof value !== 'object') return null;
  const one = value as Args;
  if (!['people', 'threads', 'bounces'].includes(s(one.stage))) return null;
  const whole = (n: unknown) => Math.max(0, Math.floor(Number(n)) || 0);
  return {
    account: whole(one.account),
    stage: one.stage as SyncCursor['stage'],
    index: whole(one.index),
    ...(s(one.page) ? { page: s(one.page) } : {}),
  };
}

type Call = {
  jsonrpc?: string;
  id?: string | number | null;
  method?: string;
  params?: Args;
};
const VERSIONS = ['2025-11-25', '2025-06-18', '2025-03-26', '2024-11-05'];

/** A stateless MCP server over plain JSON: one request in, one answer out. */
export async function handleMcp(
  getDb: () => Promise<Db>,
  call: Call,
  origin: string,
): Promise<object | null> {
  const answer = (result: object) => ({ jsonrpc: '2.0', id: call.id, result });
  if (call.id === undefined || call.id === null) return null;
  switch (call.method) {
    case 'initialize': {
      const asked = s(call.params?.protocolVersion);
      return answer({
        protocolVersion: VERSIONS.includes(asked) ? asked : VERSIONS[0],
        capabilities: { tools: {} },
        serverInfo: {
          name: 'thirdkind-crm',
          title: 'ThirdKind CRM',
          version: '1.0.0',
        },
        instructions: RULES_SHORT,
      });
    }
    case 'ping':
      return answer({});
    case 'tools/list':
      return answer({
        tools: TOOLS.map((tool) => ({
          name: tool.name,
          title: tool.title,
          description: tool.description,
          inputSchema: {
            type: 'object',
            properties: tool.input,
            required: tool.required ?? [],
            additionalProperties: false,
          },
          annotations: {
            title: tool.title,
            readOnlyHint: Boolean(tool.read),
            destructiveHint: false,
            openWorldHint: false,
          },
        })),
      });
    case 'tools/call': {
      const tool = TOOLS.find((one) => one.name === call.params?.name);
      if (!tool)
        return {
          jsonrpc: '2.0',
          id: call.id,
          error: { code: -32602, message: 'Unknown tool' },
        };
      try {
        const result = await tool.run(
          await getDb(),
          (call.params?.arguments as Args) ?? {},
          origin,
        );
        return answer({
          content: [
            {
              type: 'text',
              text:
                typeof result === 'string' ? result : JSON.stringify(result),
            },
          ],
        });
      } catch (error) {
        if (!(error instanceof CrmError))
          console.error('[crm] tool', tool.name, error);
        const message =
          error instanceof CrmError
            ? error.message
            : 'Something went wrong in the CRM.';
        return answer({
          content: [{ type: 'text', text: message }],
          isError: true,
        });
      }
    }
    default:
      return {
        jsonrpc: '2.0',
        id: call.id,
        error: { code: -32601, message: 'Method not found' },
      };
  }
}
