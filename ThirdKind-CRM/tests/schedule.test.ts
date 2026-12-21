import { beforeAll, describe, expect, it } from 'vitest';

import { autoLabels, dossiers, sequenceOf } from '../core/sequence';
import {
  approve,
  changeLabels,
  claim,
  confirmScheduled,
  deleteDraft,
  prepareLetterDrafts,
  proposeKindDraft,
  resolveUncertain,
  saveDraft,
  scheduleProblem,
  setTask,
  stepHistory,
  unapprove,
} from '../server/actions';
import { recordMail } from '../server/mail';
import { loadState } from '../server/state';

import { TK, dayAgo, daysAgo, inDays, mail, person, testDb } from './helpers';

import type { Db } from '../server/db';
import type { Draft } from '../core/types';

let db: Db;
beforeAll(async () => {
  ({ db } = await testDb());
});

const item = async (id: string) => dossiers(await loadState(db)).get(id)!;
const draftOf = async (id: string) =>
  (await db.select<Draft>('crm_drafts', { id }))[0];
const seenFrom = (draft: Draft) => ({
  account: draft.approved!.account,
  to: draft.approved!.to,
  subject: draft.approved!.subject,
  body: draft.approved!.body,
  scheduled_at: draft.approved!.send_at,
  attachments: draft.approved!.attachments.length,
});
async function approveOne(id: string, extra = {}) {
  const draft = (await draftOf(id))!;
  return approve(db, [
    {
      draft_id: id,
      base: draft.version,
      day: inDays(3),
      time: '08:22',
      ...extra,
    },
  ]);
}

describe('scheduling', () => {
  it('schedules the edited version, once, and clears the draft only on a match', async () => {
    await person(db, 'ada', { posted: dayAgo(8) });
    expect((await prepareLetterDrafts(db, 'website', ['ada'])).done).toEqual([
      'ada',
    ]);
    // A second press neither duplicates nor replaces.
    expect(
      (await prepareLetterDrafts(db, 'website', ['ada'])).skipped[0]?.reason,
    ).toBe('Already has a draft');
    let draft = (await draftOf('ada:letters'))!;
    expect(draft).toMatchObject({
      step: 'email1',
      subject: 'did you get my letter?',
      attachments: ['ada-email1'],
    });
    const stale = draft.version;
    await saveDraft(db, {
      contact_id: 'ada',
      section: 'letters',
      base: draft.version,
      patch: { body: 'Hi Ada, edited' },
    });
    // Approving what was on screen before the edit is refused.
    await expect(
      approve(db, [
        { draft_id: 'ada:letters', base: stale, day: inDays(3), time: '08:22' },
      ]),
    ).rejects.toThrow('changed');
    const { task_id } = await approveOne('ada:letters');
    await expect(approveOne('ada:letters')).rejects.toThrow('already approved');

    const taken = await claim(db, 'ada:letters');
    expect(taken.approved!.body).toBe('Hi Ada, edited');
    await expect(claim(db, 'ada:letters')).rejects.toThrow('already taken');
    await expect(
      saveDraft(db, {
        contact_id: 'ada',
        section: 'letters',
        base: taken.version,
        patch: { body: 'x' },
      }),
    ).rejects.toThrow('right now');
    await expect(setTask(db, 'chatgpt', task_id, 'done')).rejects.toThrow(
      'not confirmed',
    );

    const wrong = await confirmScheduled(db, 'ada:letters', {
      ...seenFrom(taken),
      body: 'Hi Ada, polished',
    });
    expect(wrong).toMatchObject({ recorded: false });
    draft = (await draftOf('ada:letters'))!;
    expect(draft).toMatchObject({
      status: 'uncertain',
      body: 'Hi Ada, edited',
    });

    expect(
      (await confirmScheduled(db, 'ada:letters', seenFrom(taken))).recorded,
    ).toBe(true);
    expect(await draftOf('ada:letters')).toBeUndefined();
    // Reporting it again changes nothing.
    expect(
      (await confirmScheduled(db, 'ada:letters', seenFrom(taken))).recorded,
    ).toBe(true);
    const after = await item('ada');
    expect(
      after.messages.filter((row) => row.kind === 'scheduled'),
    ).toHaveLength(1);
    expect(sequenceOf(after).next).toBe('email1');
    expect(
      (await loadState(db)).tasks.find((task) => task.id === task_id)?.status,
    ).toBe('done');
    // Already scheduled: excluded from anything new, in both sections.
    expect(
      (await prepareLetterDrafts(db, 'website', ['ada'])).skipped[0]?.reason,
    ).toContain('Already scheduled');
    await expect(
      proposeKindDraft(db, {
        contact_id: 'ada',
        subject: 'Hi',
        body: 'Hi',
        update_ids: [],
      }),
    ).rejects.toThrow('Already scheduled');
  });

  it('turns the scheduled entry into the sent one when Gmail sends it', async () => {
    const before = (await item('ada')).messages[0]!;
    const sent = mail('ada', { body: 'Hi Ada, edited' });
    await recordMail(db, TK, [sent]);
    await recordMail(db, TK, [sent]);
    const after = await item('ada');
    expect(after.messages).toHaveLength(1);
    expect(after.messages[0]).toMatchObject({
      id: before.id,
      kind: 'sent',
      step: 'email1',
      thread_id: 't-ada',
    });
    expect(sequenceOf(after).next).toBe('email2');
  });

  it('keeps replies in the thread and the mailbox of Email 1', async () => {
    await person(db, 'ben', { posted: dayAgo(20) });
    await recordMail(db, TK, [
      mail('ben', {
        at: daysAgo(6),
        body: 'Hi Ben\n\nWas wondering if my letter reached you, was in a red envelope.',
      }),
    ]);
    await prepareLetterDrafts(db, 'website', ['ben']);
    await approveOne('ben:letters');
    expect((await draftOf('ben:letters'))!.approved).toMatchObject({
      thread_id: 't-ben',
      account: TK,
      step: 'email2',
      body: 'Following up on this. Thanks!',
      attachments: [],
    });
  });

  it('stops an approved draft when a reply or a stop request arrives first', async () => {
    await recordMail(db, TK, [
      mail('ben', {
        from: 'Ben <ben@acme.test>',
        to: [TK],
        body: 'Got it, lovely.\n\nOn Mon, 1 Dec 2026, G wrote:\n> Hi',
      }),
    ]);
    await expect(claim(db, 'ben:letters')).rejects.toThrow('paused');
    expect(await draftOf('ben:letters')).toMatchObject({
      status: 'failed',
      body: 'Following up on this. Thanks!',
    });
  });

  it('keeps the draft when scheduling fails, and lets the user settle an uncertain one', async () => {
    await person(db, 'cy', { kind: true });
    await proposeKindDraft(db, {
      contact_id: 'cy',
      subject: 'Hello',
      body: 'Hi Cy',
      update_ids: [],
    });
    await approveOne('cy:kind');
    await claim(db, 'cy:kind');
    await scheduleProblem(db, 'cy:kind', 'failed', 'Gmail did not load');
    expect(await draftOf('cy:kind')).toMatchObject({
      status: 'failed',
      problem: 'Gmail did not load',
      body: 'Hi Cy',
    });
    await approveOne('cy:kind');
    await claim(db, 'cy:kind');
    await scheduleProblem(db, 'cy:kind', 'uncertain', 'Window closed');
    const draft = (await draftOf('cy:kind'))!;
    await expect(deleteDraft(db, draft.id, draft.version)).rejects.toThrow(
      'already be in Gmail',
    );
    await resolveUncertain(db, 'cy:kind', false);
    expect(await draftOf('cy:kind')).toMatchObject({
      status: 'draft',
      approved: null,
    });
    await approveOne('cy:kind');
    const again = (await draftOf('cy:kind'))!;
    await unapprove(db, again.id, again.version);
    await expect(claim(db, 'cy:kind')).rejects.toThrow('no approved draft');
  });

  it('refuses an unknown time zone and a missing image', async () => {
    await person(db, 'dee', { kind: true, patch: { timezone: '' } });
    await proposeKindDraft(db, {
      contact_id: 'dee',
      subject: 'Hello',
      body: 'Hi Dee',
      update_ids: [],
    });
    await expect(approveOne('dee:kind')).rejects.toThrow('time zone');
    await person(db, 'eli', { posted: dayAgo(8), files: false });
    expect(
      (await prepareLetterDrafts(db, 'website', ['eli'])).skipped[0]?.reason,
    ).toContain('image');
  });

  it('never sends overlapping messages to someone in both sections', async () => {
    await person(db, 'flo', { posted: dayAgo(8), letters: true, kind: true });
    await prepareLetterDrafts(db, 'website', ['flo']);
    await expect(
      proposeKindDraft(db, {
        contact_id: 'flo',
        subject: 'a',
        body: 'b',
        update_ids: [],
      }),
    ).rejects.toThrow('draft in Letters');
    const draft = (await draftOf('flo:letters'))!;
    await deleteDraft(db, draft.id, draft.version);
    await recordMail(db, TK, [
      mail('flo', { subject: 'Hello', thread_id: 'x', at: daysAgo(3) }),
    ]);
    await expect(
      proposeKindDraft(db, {
        contact_id: 'flo',
        subject: 'a',
        body: 'b',
        update_ids: [],
      }),
    ).rejects.toThrow('Emailed on');
    await saveDraft(db, {
      contact_id: 'flo',
      section: 'kind',
      base: null,
      patch: { subject: 'a', body: 'b' },
    });
    await expect(approveOne('flo:kind')).rejects.toThrow('emailed recently');
    await approveOne('flo:kind', { recent_ok: true });
    expect((await claim(db, 'flo:kind')).status).toBe('claimed');
  });

  it('never replaces a draft, and keeps to the kind rules', async () => {
    await person(db, 'gus', { kind: true });
    const write = (body: string) =>
      proposeKindDraft(db, {
        contact_id: 'gus',
        subject: 'Hi',
        body,
        update_ids: [],
      });
    await expect(write('Hi — there')).rejects.toThrow('dashes');
    await expect(write('word '.repeat(61))).rejects.toThrow('60 words');
    await saveDraft(db, {
      contact_id: 'gus',
      section: 'kind',
      base: null,
      patch: { subject: 'Mine', body: 'My words' },
    });
    await expect(write('Other')).rejects.toThrow('already a draft');
    expect((await draftOf('gus:kind'))!.body).toBe('My words');
  });

  it('does not let undo bring back a draft Gmail has', async () => {
    await person(db, 'hal', { kind: true });
    await saveDraft(db, {
      contact_id: 'hal',
      section: 'kind',
      base: null,
      patch: { subject: 'Hi', body: 'Hi Hal' },
    });
    await approveOne('hal:kind');
    const taken = await claim(db, 'hal:kind');
    await confirmScheduled(db, 'hal:kind', seenFrom(taken));
    await expect(stepHistory(db, false)).rejects.toThrow('moved on');
    expect(await draftOf('hal:kind')).toBeUndefined();
    expect(autoLabels(await item('hal'))).toContain('scheduled');
  });

  it('excludes a stopped person from an approved schedule', async () => {
    await person(db, 'ida', { kind: true });
    await saveDraft(db, {
      contact_id: 'ida',
      section: 'kind',
      base: null,
      patch: { subject: 'Hi', body: 'Hi Ida' },
    });
    await approveOne('ida:kind');
    await changeLabels(db, 'website', ['ida'], ['do_not_contact'], []);
    await expect(claim(db, 'ida:kind')).rejects.toThrow('Do not contact');
  });
});
