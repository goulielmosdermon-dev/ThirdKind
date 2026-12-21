import { LETTER_STEPS, STEP_NAMES, greetingName } from './templates';
import { DAY, addMonths, formatAt, formatDay } from './time';

import type { LetterStep } from './templates';
import type {
  Contact,
  CrmFile,
  CrmState,
  Draft,
  List,
  Membership,
  MessageHead,
  Outcome,
  Section,
  Update,
} from './types';

/** Days after the previous step that each one opens, and is overdue. */
export const WINDOWS: Record<LetterStep, [number, number]> = {
  email1: [7, 14],
  email2: [4, 7],
  email3: [4, 7],
  images: [14, 14],
};

/** No second message, from either section, inside this many days. */
export const QUIET_DAYS = 14;

/** Everything known about one person, gathered once. */
export type Dossier = {
  contact: Contact;
  memberships: Membership[];
  drafts: Draft[];
  messages: MessageHead[];
  updates: Update[];
  files: CrmFile[];
};

export function dossiers(
  state: Pick<
    CrmState,
    'contacts' | 'memberships' | 'drafts' | 'messages' | 'updates' | 'files'
  >,
): Map<string, Dossier> {
  const map = new Map<string, Dossier>();
  for (const contact of state.contacts)
    map.set(contact.id, {
      contact,
      memberships: [],
      drafts: [],
      messages: [],
      updates: [],
      files: [],
    });
  for (const row of state.memberships)
    map.get(row.contact_id)?.memberships.push(row);
  for (const row of state.drafts) map.get(row.contact_id)?.drafts.push(row);
  for (const row of state.messages) map.get(row.contact_id)?.messages.push(row);
  for (const row of state.updates) map.get(row.contact_id)?.updates.push(row);
  for (const row of state.files) map.get(row.contact_id)?.files.push(row);
  for (const item of map.values()) {
    item.messages.sort((a, b) => (a.at ?? '9').localeCompare(b.at ?? '9'));
    item.updates.sort((a, b) => b.checked_at.localeCompare(a.checked_at));
    item.files.sort((a, b) => a.position - b.position);
  }
  return map;
}

export function isStopped(contact: Contact): boolean {
  return (
    Boolean(contact.removed_at) || contact.labels.includes('do_not_contact')
  );
}

export type Sequence = {
  posted: string | null;
  sent: Partial<Record<LetterStep, MessageHead>>;
  scheduled: MessageHead | null;
  replied: boolean;
  bounced: boolean;
  next: LetterStep | null;
  dueFrom: Date | null;
  dueBy: Date | null;
  complete: boolean;
  thread: { id: string; account: string } | null;
};

/**
 * Where the letters sequence stands. Only messages Gmail confirmed as sent move
 * it on: a scheduled one holds the stage where it is.
 */
export function sequenceOf(item: Dossier): Sequence {
  const posted =
    item.memberships
      .map((row) => row.posted_on)
      .filter((day): day is string => Boolean(day))
      .sort()
      .at(-1) ?? null;
  // A new letter starts the sequence again; what came before it is history.
  const current = item.messages.filter(
    (message) => !posted || !message.at || message.at.slice(0, 10) >= posted,
  );
  const sent: Sequence['sent'] = {};
  for (const message of current) {
    const step = message.step as LetterStep | null;
    if (message.kind === 'sent' && step && LETTER_STEPS.includes(step))
      sent[step] ??= message;
  }
  const done = LETTER_STEPS.filter((step) => sent[step]);
  const lastStep = done.at(-1) ?? null;
  const next = lastStep
    ? (LETTER_STEPS[LETTER_STEPS.indexOf(lastStep) + 1] ?? null)
    : 'email1';
  const from = lastStep ? sent[lastStep]?.at : posted;
  const [open, close] = next ? WINDOWS[next] : [0, 0];
  const start = from ? new Date(from).valueOf() : null;
  const replied =
    current.some((message) => message.kind === 'reply') ||
    item.contact.labels.includes('replied');
  const first = sent.email1;
  return {
    posted,
    sent,
    scheduled:
      item.messages.find((message) => message.kind === 'scheduled') ?? null,
    replied,
    bounced: current.some((message) => message.kind === 'bounce'),
    next,
    dueFrom: next && start !== null ? new Date(start + open * DAY) : null,
    dueBy: next && start !== null ? new Date(start + close * DAY) : null,
    complete: next === null,
    thread: first?.thread_id
      ? { id: first.thread_id, account: first.account }
      : null,
  };
}

/** A letter known to be posted, whether or not the date was written down. */
export function wasPosted(item: Dossier): boolean {
  return item.memberships.some(
    (row) => row.posted_on || row.stage === 'posted',
  );
}

export function outcomeOf(item: Dossier, sequence = sequenceOf(item)): Outcome {
  const set = [...item.memberships]
    .sort((a, b) => (b.posted_on ?? '').localeCompare(a.posted_on ?? ''))
    .find((row) => row.outcome)?.outcome;
  if (item.contact.labels.includes('do_not_contact')) return 'no';
  // A reply after "not replied" was set by hand makes that wrong.
  if (set && !(set === 'not_replied' && sequence.replied)) return set;
  if (item.contact.labels.includes('client')) return 'yes';
  if (sequence.complete && !sequence.replied) return 'not_replied';
  return 'pending';
}

/** Labels worked out from recorded facts, after the ones set by hand. */
export function autoLabels(
  item: Dossier,
  sequence = sequenceOf(item),
): string[] {
  const found: string[] = [];
  if (wasPosted(item)) found.push('letter_posted');
  if (sequence.sent.email1) found.push('followup_1');
  if (sequence.sent.email2) found.push('followup_2');
  if (sequence.sent.email3) found.push('followup_3');
  if (sequence.sent.images) found.push('images_sent');
  if (sequence.replied && !item.contact.labels.includes('replied'))
    found.push('replied');
  if (sequence.scheduled) found.push('scheduled');
  if (item.drafts.some((draft) => draft.body.trim())) found.push('draft');
  return found;
}

/**
 * Why this person must not get a new message from this section now. Looks across
 * both sections, so being in Letters and Kind never means two emails at once.
 */
export function blockers(item: Dossier, section: Section, now: Date): string[] {
  const recent = recentContact(item, section, now);
  return [
    ...hardBlockers(item, section),
    ...(recent?.at ? [`Emailed on ${formatDay(recent.at)}`] : []),
  ];
}

/** The last email sent inside the quiet period, from either section. */
export function recentContact(
  item: Dossier,
  section: Section,
  now: Date,
): MessageHead | undefined {
  return item.messages.findLast(
    (row) =>
      row.kind === 'sent' &&
      row.at &&
      now.valueOf() - new Date(row.at).valueOf() < QUIET_DAYS * DAY &&
      // Inside Letters the sequence keeps its own, shorter, spacing.
      !(
        section === 'letters' &&
        row.step &&
        row.step !== 'kind' &&
        row.step !== 'custom'
      ),
  );
}

/** The reasons nobody can wave through. Recent contact is the one they can. */
export function hardBlockers(item: Dossier, section: Section): string[] {
  const { contact } = item;
  const reasons: string[] = [];
  if (contact.removed_at) reasons.push('Removed from the CRM');
  if (contact.labels.includes('do_not_contact')) reasons.push('Do not contact');
  if (!contact.email) reasons.push('No email address');
  if (contact.labels.includes('review'))
    reasons.push(contact.review_reason || 'Marked for review');
  const scheduled = item.messages.find((row) => row.kind === 'scheduled');
  if (scheduled)
    reasons.push(
      scheduled.at
        ? `Already scheduled for ${formatAt(scheduled.at)}`
        : 'Already scheduled in Gmail',
    );
  const other = item.drafts.find(
    (draft) => draft.section !== section && draft.body.trim(),
  );
  if (other)
    reasons.push(
      `Has a draft in ${other.section === 'kind' ? 'Kind follow-ups' : 'Letters'}`,
    );
  const sequence = sequenceOf(item);
  if (sequence.bounced) reasons.push('An email bounced: check the address');
  if (section === 'letters' && sequence.replied)
    reasons.push('Replied: the sequence is paused');
  return reasons;
}

/** What stops this letters step being written: the spec says flag, not guess. */
export function stepProblems(item: Dossier, step: LetterStep): string[] {
  const sequence = sequenceOf(item);
  const problems: string[] = [];
  if (!greetingName(item.contact) && step !== 'email2')
    problems.push('Set the greeting name');
  if (
    step === 'email1' &&
    !item.files.some((file) => file.purpose === 'email1')
  )
    problems.push('Select the image for Email 1');
  if (
    step === 'images' &&
    !item.files.some((file) => file.purpose === 'letter')
  )
    problems.push('Add the letter photographs');
  if (step !== 'email1' && !sequence.thread)
    problems.push('Gmail thread of Email 1 not found');
  return problems;
}

export type Next = {
  text: string;
  tone: 'due' | 'overdue' | 'review' | 'wait' | 'none';
  due?: boolean;
};

export function readyUpdates(item: Dossier): Update[] {
  return item.updates.filter((row) => row.relevant && !row.used_at);
}

export function updateCheckDue(
  item: Dossier,
  months: number,
  now: Date,
): boolean {
  const last = item.updates[0]?.checked_at;
  return !last || addMonths(last, months) <= now;
}

export function nextAction(
  item: Dossier,
  section: Section,
  months: number,
  now: Date,
): Next {
  const { contact } = item;
  if (contact.removed_at) return { text: 'Removed', tone: 'none' };
  if (contact.labels.includes('do_not_contact'))
    return { text: 'Do not contact', tone: 'none' };
  const draft = item.drafts.find((row) => row.section === section);
  if (draft?.status === 'failed' || draft?.status === 'uncertain')
    return {
      text: draft.problem || 'Scheduling not confirmed: check Gmail',
      tone: 'review',
    };
  if (draft?.status === 'claimed')
    return { text: 'Being scheduled in Gmail', tone: 'wait' };
  if (draft?.approved)
    return {
      text: `Approved for ${formatAt(draft.approved.send_at)}: run it in ChatGPT`,
      tone: 'due',
    };
  const scheduled = item.messages.find((row) => row.kind === 'scheduled');
  if (scheduled) {
    if (!scheduled.at)
      return { text: 'Scheduled: add the send time', tone: 'wait' };
    if (now.valueOf() - new Date(scheduled.at).valueOf() > DAY / 4)
      return { text: 'Send time passed: sync to confirm', tone: 'review' };
    return { text: `Sends ${formatAt(scheduled.at)}`, tone: 'wait' };
  }
  if (contact.labels.includes('review'))
    return { text: contact.review_reason || 'Review', tone: 'review' };
  if (sequenceOf(item).bounced)
    return { text: 'Email bounced: check the address', tone: 'review' };

  if (section === 'kind') {
    if (draft?.body.trim()) return { text: 'Review draft', tone: 'due' };
    if (!contact.email) return { text: 'Add an email address', tone: 'review' };
    if (readyUpdates(item).length)
      return { text: 'Ready to draft', tone: 'due' };
    if (updateCheckDue(item, months, now))
      return { text: 'Check updates', tone: 'wait' };
    return { text: '', tone: 'none' };
  }

  const sequence = sequenceOf(item);
  if (sequence.replied) return { text: 'Replied: your turn', tone: 'wait' };
  if (sequence.complete)
    return { text: 'Eligible for a new letter', tone: 'wait' };
  const step = sequence.next as LetterStep;
  if (draft?.body.trim() && draft.step !== 'custom' && draft.step !== step)
    return { text: 'Draft is for a step already sent', tone: 'review' };
  // A new letter being written comes before the one already posted.
  const stages = item.memberships
    .filter((row) => !row.posted_on)
    .map((row) => row.stage);
  if (!sequence.dueFrom || !sequence.dueBy) {
    const text = stages.includes('not_written')
      ? 'Write the letter'
      : stages.includes('rewrite')
        ? 'Rewrite the letter'
        : stages.includes('written')
          ? 'Post the letter'
          : stages.includes('posted')
            ? 'Posted: add the date'
            : 'Add the postal date';
    return { text, tone: 'wait' };
  }
  const name = STEP_NAMES[step];
  if (now < sequence.dueFrom)
    return {
      text: `${name} from ${formatDay(sequence.dueFrom)}`,
      tone: 'wait',
    };
  const problem = !contact.email
    ? 'add an email address'
    : stepProblems(item, step)[0];
  if (problem)
    return { text: `${name} due: ${problem}`, tone: 'review', due: true };
  const overdue = now.valueOf() > sequence.dueBy.valueOf() + DAY;
  return {
    text: `${name} ${overdue ? 'overdue' : 'due'}${draft?.body.trim() ? ': review draft' : ''}`,
    tone: overdue ? 'overdue' : 'due',
    due: true,
  };
}

export type Activity = { at: string | null; text: string };

export function lastActivity(item: Dossier): Activity {
  const last = item.messages.findLast(
    (row) => row.at && row.kind !== 'scheduled' && row.kind !== 'cancelled',
  );
  const words: Record<string, string> = {
    sent: 'You emailed',
    reply: 'Replied',
    bounce: 'Bounced',
    auto_reply: 'Out of office',
  };
  const posted = sequenceOf(item).posted;
  if (last?.at && (!posted || last.at.slice(0, 10) >= posted))
    return { at: last.at, text: words[last.kind] ?? '' };
  if (posted) return { at: posted, text: 'Letter posted' };
  if (item.contact.last_contact)
    return { at: item.contact.last_contact, text: 'Last reply' };
  return { at: null, text: '' };
}

/** Sent, as Gmail recorded it. Drafts and scheduled messages are not sent. */
export function counts(item: Dossier) {
  const of = (kind: string) =>
    item.messages.filter((row) => row.kind === kind).length;
  return {
    sent: of('sent'),
    replies: of('reply'),
    scheduled: of('scheduled'),
    drafts: item.drafts.filter((draft) => draft.body.trim()).length,
  };
}

export function inSection(
  item: Dossier,
  section: Section,
  lists: List[],
): boolean {
  const ids = new Set(
    lists.filter((list) => list.section === section).map((list) => list.id),
  );
  return item.memberships.some((row) => ids.has(row.list_id));
}
