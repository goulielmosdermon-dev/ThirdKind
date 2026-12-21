import { ACCOUNTS, LETTER_STEPS } from '../core/templates';

import type { Db } from './db';
import type {
  Contact,
  Draft,
  Message,
  MessageAttachment,
  MessageKind,
  Step,
} from '../core/types';

/** One email as Gmail holds it, whoever read it. */
export type Mail = {
  gmail_id: string;
  thread_id: string;
  rfc_id: string | null;
  from: string;
  to: string[];
  cc: string[];
  subject: string;
  body: string;
  attachments: MessageAttachment[];
  at: string;
  /** Set when the headers say a machine wrote it. */
  auto: boolean;
  failed: string[];
};

export function address(text: string): string {
  return (/<([^<>\s]+@[^<>\s]+)>/.exec(text)?.[1] ?? text).trim().toLowerCase();
}

const QUOTE =
  /^\s*(On|Στις|Την|Στην|Le|Am|El|Il|Op)\s.{5,250}(wrote|έγραψε|a écrit|schrieb|escribió|ha scritto|schreef)[^:]{0,60}:\s*$/;

/** The new part of an email, without the conversation quoted beneath it. */
export function unquoted(body: string): string {
  const lines = body.replace(/\r\n?/g, '\n').split('\n');
  const end = lines.findIndex(
    (line, i) =>
      /^\s*>/.test(line) ||
      /^\s*-{2,}\s*(original|forwarded) message/i.test(line) ||
      // "On <date>, <name> wrote:" often wraps onto a second or third line.
      [1, 2, 3].some((n) => QUOTE.test(lines.slice(i, i + n).join(' '))),
  );
  return (end < 0 ? lines : lines.slice(0, end)).join('\n').trim();
}

/** For comparing what was approved with what Gmail shows. */
export function plain(text: string): string {
  return unquoted(text).normalize('NFC').replace(/\s+/g, ' ').trim();
}

export function plainSubject(text: string): string {
  return text
    .replace(/^(\s*(re|fwd?|απ|σχετ)\s*:)+/i, '')
    .replace(/\s+/g, ' ')
    .trim();
}

const AUTO_SUBJECT =
  /^\s*(automatic reply|auto(matic)?[- ]?(reply|response)|out of (the )?office|αυτόματη απάντηση|εκτός γραφείου|réponse automatique|automatische antwort|respuesta automática)/i;

export function classify(mail: Mail): MessageKind {
  const from = address(mail.from);
  if (ACCOUNTS.includes(from)) return 'sent';
  if (/^(mailer-daemon|postmaster)@/.test(from) || mail.failed.length)
    return 'bounce';
  if (
    mail.auto ||
    AUTO_SUBJECT.test(plainSubject(mail.subject)) ||
    AUTO_SUBJECT.test(mail.subject)
  )
    return 'auto_reply';
  return 'reply';
}

const STOP =
  /\b(unsubscribe me|please unsubscribe|remove me from|take me off|stop (contacting|emailing|messaging|writing)|(do not|don't|don’t) (contact|email|write to) (me|us)|no further (emails|contact|follow[- ]?ups))\b|μην? (με |μας )?(ξανα)?(επικοινων|στείλ|στέλν)|διαγράψτε με/i;

export function asksToStop(body: string): boolean {
  const text = unquoted(body);
  return STOP.test(text) || /^\W*(unsubscribe|stop|remove)\W*$/i.test(text);
}

/** Which letters step an outgoing message in the letter thread was. */
function stepFor(body: string, earlier: number, replied: boolean): Step {
  // Only the fixed wording names a step. Older letters were worded differently,
  // so for those the order within the thread decides.
  const text = plain(body);
  if (
    /^hi .+ was wondering if my letter reached you, was in a red envelope\.$/i.test(
      text,
    )
  )
    return 'email1';
  if (/^following up on this\. thanks!$/i.test(text)) return 'email2';
  if (/^please let me know [^,.]+ thank you$/i.test(text)) return 'email3';
  if (/below is the letter itself for your consideration/i.test(text))
    return 'images';
  return replied ? 'custom' : (LETTER_STEPS[earlier] ?? 'custom');
}

type Row = Partial<Message> & Pick<Message, 'id' | 'contact_id' | 'kind'>;

/**
 * Files emails against the people in them. Safe to run any number of times:
 * Gmail ids decide what is already recorded, and a scheduled entry turns into
 * the sent one rather than sitting beside it.
 */
export async function recordMail(
  db: Db,
  account: string,
  mails: Mail[],
): Promise<{ added: number; moved: number; stopped: string[] }> {
  const [contacts, heads, waiting, drafts] = await Promise.all([
    db.select<Contact>('crm_contacts'),
    db.select<Message>('crm_messages', {}, [
      'id',
      'contact_id',
      'account',
      'kind',
      'subject',
      'at',
      'gmail_id',
      'thread_id',
      'rfc_id',
    ]),
    db.select<Message>('crm_messages', { kind: 'scheduled' }),
    db.select<Draft>('crm_drafts'),
  ]);
  // Message text is only needed to recognise the scheduled ones.
  const existing = [
    ...heads.filter((row) => row.kind !== 'scheduled'),
    ...waiting,
  ];
  const byEmail = new Map<string, Contact[]>();
  for (const contact of contacts) {
    if (contact.removed_at) continue;
    for (const email of [contact.email, ...contact.other_emails]) {
      const key = email.trim().toLowerCase();
      if (key) byEmail.set(key, [...(byEmail.get(key) ?? []), contact]);
    }
  }
  const threads = new Map<string, Mail[]>();
  for (const mail of [...mails].sort((a, b) => a.at.localeCompare(b.at)))
    threads.set(mail.thread_id, [...(threads.get(mail.thread_id) ?? []), mail]);

  const rows: Row[] = [];
  const settled: { draft: Draft; row: Row }[] = [];
  const stopped = new Set<string>();

  for (const [thread, items] of threads) {
    const found = (mail: Mail) => {
      const people = new Map<string, Contact>();
      for (const raw of [mail.from, ...mail.to, ...mail.cc, ...mail.failed])
        for (const contact of byEmail.get(address(raw)) ?? [])
          people.set(contact.id, contact);
      return [...people.values()];
    };
    const known = existing.filter(
      (row) => row.account === account && row.thread_id === thread,
    );
    const everyone = new Map<string, Contact>();
    for (const mail of items)
      for (const contact of found(mail)) everyone.set(contact.id, contact);
    for (const row of known) {
      const contact = contacts.find((one) => one.id === row.contact_id);
      if (contact && !contact.removed_at) everyone.set(contact.id, contact);
    }
    const letterThread = [...items, ...known].some((mail) =>
      /did you get my letter/i.test(mail.subject),
    );
    for (const mail of items) {
      const kind = classify(mail);
      const direct = found(mail);
      // A colleague answering in the thread is still an answer.
      for (const contact of direct.length ? direct : everyone.values()) {
        const row: Row = {
          id: `gm:${account}:${mail.gmail_id}:${contact.id}`,
          contact_id: contact.id,
          account,
          kind,
          section: null,
          step: null,
          sender: mail.from,
          recipients: mail.to,
          cc: mail.cc,
          subject: mail.subject,
          body: mail.body,
          attachments: mail.attachments,
          at: mail.at,
          gmail_id: mail.gmail_id,
          thread_id: mail.thread_id,
          rfc_id: mail.rfc_id,
          meta: {},
        };
        if (
          existing.some(
            (one) =>
              one.contact_id === contact.id &&
              ((one.account === account && one.gmail_id === mail.gmail_id) ||
                (mail.rfc_id && one.rfc_id === mail.rfc_id)),
          )
        )
          continue;
        if (kind === 'sent') {
          const draft = drafts.find(
            (one) =>
              one.contact_id === contact.id &&
              one.approved &&
              plain(one.approved.body) === plain(mail.body) &&
              one.approved.account === account,
          );
          const scheduled = existing.find(
            (one) =>
              one.contact_id === contact.id &&
              one.kind === 'scheduled' &&
              (!one.account || one.account === account) &&
              !rows.some((other) => other.id === one.id) &&
              ((one.body && plain(one.body) === plain(mail.body)) ||
                (one.at !== null &&
                  // Scheduled by hand, the subject may not have been noted.
                  (!one.subject ||
                    plainSubject(one.subject) === plainSubject(mail.subject)) &&
                  Math.abs(Date.parse(one.at) - Date.parse(mail.at)) <
                    600_000)),
          );
          if (scheduled) {
            row.id = scheduled.id;
          } else if (draft?.approved) {
            row.section = draft.section;
            row.step = draft.step;
            settled.push({ draft, row });
            continue;
          } else if (letterThread) {
            const before = [...known, ...rows].filter(
              (one) =>
                one.contact_id === contact.id &&
                one.thread_id === thread &&
                (one.at ?? '') < mail.at,
            );
            row.section = 'letters';
            row.step = stepFor(
              mail.body,
              before.filter((one) => one.kind === 'sent').length,
              before.some((one) => one.kind === 'reply'),
            );
          }
        }
        if (kind === 'reply' && asksToStop(mail.body)) {
          stopped.add(contact.id);
          row.meta = { stop: true };
        }
        rows.push(row);
      }
    }
  }

  let result = { added: 0, moved: 0 };
  if (rows.length) result = await db.rpc('crm_ingest', { p_rows: rows });
  for (const { draft, row } of settled) {
    await db.rpc('crm_settle', {
      p_draft: draft.id,
      p_hash: draft.approved!.hash,
      p_message: row,
    });
    result.added += 1;
  }
  const changes = contacts
    .filter(
      (one) => stopped.has(one.id) && !one.labels.includes('do_not_contact'),
    )
    .map((one) => ({
      table: 'crm_contacts',
      id: one.id,
      patch: { labels: [...one.labels, 'do_not_contact'] },
    }));
  if (changes.length)
    // Outside undo: pressing undo after a sync must not re-open a stopped contact.
    await db.rpc('crm_commit', {
      p_actor: 'gmail',
      p_label: 'Asked not to be contacted',
      p_changes: changes,
      p_undoable: false,
    });
  return { added: result.added, moved: result.moved, stopped: [...stopped] };
}
