import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';

import { beforeAll, describe, expect, it, vi } from 'vitest';

import { counts, dossiers, sequenceOf } from '../core/sequence';
import {
  addContact,
  addPeople,
  addLogos,
  deleteLogos,
  readLogo,
  cleanLetter,
  approveLetter,
  deleteLetters,
  letterPages,
  listLetters,
  readLetter,
  commit,
  createBatch,
  createTask,
  deleteList,
  saveDraft,
  saveLetter,
  saveUpdate,
  setRemoved,
  stepHistory,
  updateContacts,
  updateList,
  weeklyReview,
} from '../server/actions';
import { postgres } from '../server/db';
import { addresses, parseMessage } from '../server/gmail';
import {
  asksToStop,
  classify,
  plain,
  recordMail,
  unquoted,
} from '../server/mail';
import { handleMcp } from '../server/mcp';
import { loadState } from '../server/state';

import { TK, dayAgo, daysAgo, mail, person, testDb } from './helpers';

import type { PGlite } from '@electric-sql/pglite';
import type { Contact, Message } from '../core/types';
import type { Db } from '../server/db';

let db: Db;
let pg: PGlite;
beforeAll(async () => {
  ({ db, pg } = await testDb());
});
const contact = async (id: string) =>
  (await db.select<Contact>('crm_contacts', { id }))[0]!;
const item = async (id: string) => dossiers(await loadState(db)).get(id)!;

describe('history', () => {
  it('undoes and redoes edits from the website and ChatGPT, as one history, across a reopen', async () => {
    await person(db, 'ann');
    await updateContacts(db, 'website', ['ann'], { notes: 'one' });
    await updateContacts(db, 'chatgpt', ['ann'], { role: 'CEO' });
    const reopened = postgres(pg);
    await stepHistory(reopened, false);
    expect(await contact('ann')).toMatchObject({ notes: 'one', role: '' });
    await stepHistory(reopened, false);
    expect((await contact('ann')).notes).toBe('');
    await stepHistory(reopened, true);
    await stepHistory(reopened, true);
    expect(await contact('ann')).toMatchObject({ notes: 'one', role: 'CEO' });
    expect((await stepHistory(reopened, true)).message).toBe('Nothing to redo');
  });

  it('treats typing in one field as one step, and drops redo after a new edit', async () => {
    for (const text of ['h', 'he', 'hey'])
      await updateContacts(db, 'website', ['ann'], { summary: text });
    await stepHistory(db, false);
    expect((await contact('ann')).summary).toBe('');
    await updateContacts(db, 'website', ['ann'], { notes: 'two' });
    expect((await stepHistory(db, true)).message).toBe('Nothing to redo');
  });

  it('refuses to overwrite a draft that changed elsewhere', async () => {
    await saveDraft(db, {
      contact_id: 'ann',
      section: 'kind',
      base: null,
      patch: { body: 'first' },
    });
    await saveDraft(db, {
      contact_id: 'ann',
      section: 'kind',
      base: 1,
      patch: { body: 'second' },
    });
    await expect(
      saveDraft(db, {
        contact_id: 'ann',
        section: 'kind',
        base: 1,
        patch: { body: 'late' },
      }),
    ).rejects.toThrow('changed somewhere else');
    await expect(
      saveDraft(db, {
        contact_id: 'ann',
        section: 'kind',
        base: null,
        patch: { body: 'late' },
      }),
    ).rejects.toThrow();
  });

  it('deletes a batch without losing anyone, and undoes it', async () => {
    const { id: list } = await createBatch(db, 'Short lived');
    const { contact_id } = await addContact(db, 'website', {
      list_id: list,
      position: 2,
      name: 'Batch Person',
      email: 'batch@acme.test',
    });
    const letter = await saveLetter(db, { patch: { list_id: list } });
    const where = async () =>
      (await loadState(db)).memberships
        .filter((row) => row.contact_id === contact_id)
        .map((row) => row.list_id);
    await deleteList(db, list);
    expect(await where()).toEqual(['letters-unbatched']);
    expect((await loadState(db)).lists.some((one) => one.id === list)).toBe(
      false,
    );
    await stepHistory(db, false);
    expect(await where()).toEqual([list]);
    const [back] = await db.select<{ list_id: string }>('crm_letters', {
      id: letter.id,
    });
    expect(back!.list_id).toBe(list);
    await expect(deleteList(db, 'letters-unbatched')).rejects.toThrow('Only');
  });

  it('adds many people at their places in one step, and undoes it', async () => {
    const { id: list } = await createBatch(db, 'Many');
    const before = await loadState(db);
    const fields: [string, string][] = [
      ['Rank', '7'],
      ['Worth ($ billions)', '12.5'],
      ['Source', 'Shipping'],
      ['Born', '1950-03-02'],
    ];
    await addPeople(db, list, 'Forbes', [
      { id: '', position: 3, patch: { name: 'New One' }, fields },
      { id: 'ann', position: 1, patch: { country: 'Greece' }, fields: [] },
    ]);
    const after = await loadState(db);
    const made = after.contacts.find((one) => one.name === 'New One')!;
    expect(after.facts[made.id]).toEqual({
      rank: 7,
      worth: 12.5,
      source: 'Shipping',
      born: '1950-03-02',
    });
    expect((await contact('ann')).country).toBe('Greece');
    const places = after.memberships.filter((row) => row.list_id === list);
    expect(
      Object.fromEntries(places.map((row) => [row.contact_id, row.position])),
    ).toEqual({ [made.id]: 3, ann: 1 });
    await stepHistory(db, false);
    const back = await loadState(db);
    expect(back.contacts.length).toBe(before.contacts.length);
    expect(back.facts).toEqual({});
    await expect(
      addPeople(db, list, 'Forbes', [
        { id: 'nobody', position: 0, patch: {}, fields: [] },
      ]),
    ).rejects.toThrow('gone');
  });

  it('renames a batch, and undoes it', async () => {
    const { id } = await createBatch(db, 'Before');
    const name = async () =>
      (await loadState(db)).lists.find((one) => one.id === id)?.name;
    await updateList(db, id, { name: ' After ' });
    expect(await name()).toBe('After');
    await stepHistory(db, false);
    expect(await name()).toBe('Before');
  });

  it('undoes a new person, and keeps one who has messages', async () => {
    const { id: list } = await createBatch(db, '');
    const { contact_id } = await addContact(db, 'website', {
      list_id: list,
      position: 4,
      name: 'New Person',
      email: 'new@acme.test',
    });
    await stepHistory(db, false);
    expect(await contact(contact_id)).toBeUndefined();
    await stepHistory(db, true);
    await recordMail(db, TK, [mail('new')]);
    await expect(stepHistory(db, false)).rejects.toThrow('moved on');
    expect((await contact(contact_id)).name).toBe('New Person');
  });
});

describe('people', () => {
  it('links someone already known, and does not bring back someone removed', async () => {
    const { id: list } = await createBatch(db, '');
    const found = await addContact(db, 'website', {
      list_id: list,
      position: 0,
      email: 'ANN@acme.test',
    });
    expect(found).toEqual({ contact_id: 'ann', existing: true });
    await person(db, 'rob');
    await setRemoved(db, ['rob'], true, 'asked');
    await expect(
      addContact(db, 'website', {
        list_id: list,
        position: 1,
        email: 'rob@acme.test',
      }),
    ).rejects.toThrow('was removed');
    await recordMail(db, TK, [mail('rob')]);
    expect((await item('rob')).messages).toHaveLength(0);
  });
  it('does not let two people share an address', async () => {
    await person(db, 'sam');
    await expect(
      updateContacts(db, 'website', ['sam'], { email: 'Ann@acme.test' }),
    ).rejects.toThrow('already in the CRM');
  });
  it('opens a batch with twenty rows and nobody in it', async () => {
    const { id } = await createBatch(db, '');
    const state = await loadState(db);
    expect(state.lists.find((list) => list.id === id)?.rows).toBe(20);
    expect(state.memberships.filter((row) => row.list_id === id)).toHaveLength(
      0,
    );
  });
});

describe('mail', () => {
  it('files the sequence, counts sent mail once, and pauses on a colleague replying', async () => {
    await person(db, 'tom', { posted: dayAgo(30) });
    const thread = [
      mail('tom', { at: daysAgo(20), body: 'An older wording' }),
      mail('tom', { at: daysAgo(15), body: 'Following up on this. Thanks!' }),
    ];
    await recordMail(db, TK, thread);
    expect((await recordMail(db, TK, thread)).added).toBe(0);
    expect(sequenceOf(await item('tom')).next).toBe('email3');
    expect(counts(await item('tom'))).toMatchObject({ sent: 2, replies: 0 });
    await recordMail(db, TK, [
      mail('tom', {
        from: 'office@acme.test',
        to: [TK],
        at: daysAgo(1),
        body: 'Passing this on.',
      }),
    ]);
    expect(sequenceOf(await item('tom')).replied).toBe(true);
  });
  it('tells replies from bounces and automatic answers', () => {
    const from = { from: 'x@acme.test', to: [TK] };
    expect(classify(mail('x', from))).toBe('reply');
    expect(
      classify(
        mail('x', {
          ...from,
          subject: 'Automatic reply: did you get my letter?',
        }),
      ),
    ).toBe('auto_reply');
    expect(
      classify(
        mail('x', { ...from, subject: 'Αυτόματη απάντηση: Καλές γιορτές' }),
      ),
    ).toBe('auto_reply');
    expect(classify(mail('x', { ...from, auto: true }))).toBe('auto_reply');
    expect(
      classify(
        mail('x', {
          from: 'Mail Delivery <mailer-daemon@googlemail.com>',
          to: [TK],
        }),
      ),
    ).toBe('bounce');
  });
  it('excludes someone who asks to stop, but not over a quoted footer', async () => {
    await person(db, 'uma', { letters: true, kind: true });
    await recordMail(db, TK, [
      mail('uma', {
        from: 'uma@acme.test',
        to: [TK],
        body: 'Please remove me from your list.',
      }),
    ]);
    expect((await contact('uma')).labels).toContain('do_not_contact');
    expect(
      asksToStop(
        'Sounds good!\n\nAcme newsletter. Click to unsubscribe from marketing.',
      ),
    ).toBe(false);
    expect(asksToStop('Thanks!\n> Please remove me from this')).toBe(false);
    expect(asksToStop('Παρακαλώ μην ξαναστείλετε')).toBe(true);
  });
  it('compares only the new words of an email', () => {
    expect(
      unquoted(
        'Hi\n\nOn Tue, 1 Dec 2026 at 10:00, Goulielmos Dermon\n<g@x.com> wrote:\n\n> old',
      ),
    ).toBe('Hi');
    expect(
      unquoted(
        'Γεια\n\nΣτις Τρί, 1 Δεκ 2026 στις 10:00 π.μ., ο χρήστης Γ <g@x.com> έγραψε:\n> παλιό',
      ),
    ).toBe('Γεια');
    expect(unquoted('On Monday I wrote a letter to you')).toBe(
      'On Monday I wrote a letter to you',
    );
    expect(plain('Hi\r\n\r\nthere ')).toBe('Hi there');
  });
  it('reads a Gmail message, its attachments and its headers', () => {
    const data = (value: string) => ({
      data: Buffer.from(value).toString('base64url'),
    });
    const raw = {
      id: 'm',
      threadId: 't',
      labelIds: ['INBOX'],
      internalDate: '1797000000000',
      payload: {
        mimeType: 'multipart/mixed',
        headers: [
          { name: 'From', value: '"Doe, Jane" <jane@acme.test>' },
          { name: 'To', value: `"D, G" <${TK}>, b@x.com` },
          { name: 'Subject', value: 'Hi' },
          { name: 'Auto-Submitted', value: 'auto-replied' },
        ],
        parts: [
          {
            mimeType: 'text/html',
            body: data('<p>A &amp; B</p><script>x</script>'),
          },
          {
            mimeType: 'image/png',
            filename: 'a.png',
            body: { attachmentId: 'att', size: 3 },
          },
        ],
      },
    };
    expect(parseMessage(raw)).toMatchObject({
      body: 'A & B',
      auto: true,
      attachments: [{ name: 'a.png', gmail_attachment: 'att' }],
    });
    expect(parseMessage({ ...raw, labelIds: ['DRAFT'] })).toBeNull();
    expect(addresses(`"D, G" <${TK}>, b@x.com`)).toHaveLength(2);
  });
  it('recognises the holiday emails scheduled by hand once they are sent', async () => {
    await person(db, 'vic', { kind: true });
    await db.rpc('crm_ingest', {
      p_rows: [
        {
          id: 'sv',
          contact_id: 'vic',
          account: TK,
          kind: 'scheduled',
          step: 'kind',
          section: 'kind',
          body: 'Καλές γιορτές',
          subject: 'Καλές γιορτές',
        },
      ],
    });
    await recordMail(db, TK, [
      mail('vic', { subject: 'Καλές γιορτές', body: 'Καλές γιορτές\n' }),
    ]);
    expect((await item('vic')).messages).toMatchObject([
      { id: 'sv', kind: 'sent', step: 'kind' },
    ]);
  });
});

describe('research, tasks and letters', () => {
  it('keeps research, refuses one without a source, and ignores a repeat', async () => {
    const base = {
      contact_id: 'ann',
      relevant: true,
      company: 'Acme',
      summary: 'Opened a shop',
      event_date: '2026-12-01',
    };
    await expect(saveUpdate(db, base)).rejects.toThrow('source');
    const first = await saveUpdate(db, {
      ...base,
      source_url: 'https://a.test/1',
    });
    expect(
      await saveUpdate(db, { ...base, source_url: 'https://a.test/1' }),
    ).toEqual({ id: first.id, duplicate: true });
    await saveUpdate(db, { contact_id: 'ann', relevant: false });
    expect((await item('ann')).updates[0]!.summary).toBe(
      'No relevant update found',
    );
  });
  it('prepares one task however often the button is pressed', async () => {
    const one = await createTask(db, 'check_updates', ['ann', 'tom']);
    expect(await createTask(db, 'check_updates', ['tom', 'ann'])).toEqual({
      task_id: one.task_id,
      existing: true,
    });
  });
  it('deletes a letter, and brings it back with its words', async () => {
    const made = await saveLetter(db, {
      patch: { title: 'To go', body: '<p>Dear Jack,</p>' },
    });
    const listed = async () =>
      (await listLetters(db)).find((one) => one.id === made.id);
    const gone = await saveLetter(db, {
      id: made.id,
      base: made.version,
      patch: { archived: true },
    });
    expect(await listed()).toBeUndefined();
    await saveLetter(db, {
      id: made.id,
      base: gone.version,
      patch: { archived: false },
    });
    expect((await readLetter(db, made.id)).body).toBe('<p>Dear Jack,</p>');
    await stepHistory(db, false);
    expect(await listed()).toBeUndefined();
    await stepHistory(db, false);
    expect((await listed())?.title).toBe('To go');
  });

  it('strips everything but line breaks and emphasis from a letter', async () => {
    expect(
      cleanLetter(
        '<p onclick="x()">Dear <b>Jack</b><img src=x onerror=y>,</p><script>1</script>',
      ),
    ).toBe('<p>Dear <b>Jack</b>,</p>1');
    expect(cleanLetter('<<p>img src=x onerror=alert(1)>')).not.toMatch(
      /<(?!\/?p>)/,
    );
    const own =
      '/CRM/api/letter-image?name=0f8b1c2d-1111-4222-8333-444455556666.png';
    expect(
      cleanLetter(
        `<p><img style="x" onload="x()" src="http://localhost:3001${own}" width="40%"></p>`,
      ),
    ).toBe(`<p><img src="${own}" width="40%"></p>`);
    expect(cleanLetter(`<img src="${own}" width="900%">`)).toContain('100%');
    expect(cleanLetter(`<img src="https://x.test/a.png">`)).toBe('');
    expect(cleanLetter(`<img src="${own}&b=1">`)).toBe('');
    const { id } = await saveLetter(db, { patch: { title: 'Jack' } });
    await saveLetter(db, { id, base: 1, patch: { body: '<p>Dear Jack</p>' } });
    await expect(
      saveLetter(db, { id, base: 1, patch: { body: 'old' } }),
    ).rejects.toThrow('changed');
  });
  it('writes a weekly review', async () => {
    const { data } = await weeklyReview(db);
    expect(data.replies.map((row) => row.contact_id)).toContain('tom');
  });
});

describe('a template approved for a batch', () => {
  const ask = async (name: string, args: object) => {
    const { result } = (await handleMcp(
      async () => db,
      { id: 1, method: 'tools/call', params: { name, arguments: args } },
      'https://x.test',
    )) as { result: { content: { text: string }[]; isError?: boolean } };
    return result;
  };
  let batch = '';
  let template = '';
  const letters = async () =>
    (await listLetters(db)).filter((one) => one.template_id === template);
  const of = async (who: string) =>
    (await letters()).find((one) => one.contact_id === who);
  const join = (who: string, position: number) =>
    commit(db, 'website', 'join', [
      {
        table: 'crm_memberships',
        id: `${who}:${batch}`,
        create: true,
        patch: { contact_id: who, list_id: batch, position },
      },
    ]);

  it('writes one for each person, leaving out do not contact', async () => {
    batch = (await createBatch(db, '')).id;
    for (const [who, patch] of [
      ['lia', { company: 'Salt & <Co>' }],
      ['max', { name: 'Max Oak, Jo Elm' }],
      ['noa', { labels: ['do_not_contact'] }],
    ] as const)
      await person(db, who, { patch });
    await Promise.all(['lia', 'max', 'noa'].map(join));
    const made = await saveLetter(db, {
      patch: { title: 'Winter', body: '<p>Dear {First&nbsp;name},</p>' },
    });
    template = made.id;
    await expect(
      approveLetter(db, { id: template, list_id: 'nowhere' }),
    ).rejects.toThrow('batch');
    const saved = await saveLetter(db, {
      id: template,
      base: made.version,
      patch: { body: '<p>Dear {first name}, at {Company}</p>' },
    });
    expect(
      await approveLetter(db, { id: template, list_id: batch }),
    ).toMatchObject({ added: 2, blank: 1 });
    expect((await readLetter(db, (await of('lia'))!.id)).body).toBe(
      '<p>Dear Lia, at Salt &amp; &lt;Co&gt;</p>',
    );
    expect(await of('max')).toMatchObject({ blank: true, edited: false });
    expect(await of('noa')).toBeUndefined();
    expect(await letterPages(db, batch)).toHaveLength(2);
    expect((await letterPages(db, '')).map((one) => one.id)).toContain(
      template,
    );
    expect((await readLetter(db, template)).version).toBe(saved.version);
  });

  it('is undone in one step, and redone', async () => {
    await stepHistory(db, false);
    expect(await letters()).toEqual([]);
    await stepHistory(db, true);
    expect(await letters()).toHaveLength(2);
  });

  it('deletes several at once, brought back by one undo, and none if one changed', async () => {
    const both = (await letters()).map((one) => ({
      id: one.id,
      base: one.version,
    }));
    await expect(
      deleteLetters(db, [both[0]!, { ...both[1]!, base: 99 }]),
    ).rejects.toThrow();
    expect(await letters()).toHaveLength(2);
    expect(await deleteLetters(db, both)).toEqual({ deleted: 2 });
    expect(await letters()).toEqual([]);
    await stepHistory(db, false);
    expect(await letters()).toHaveLength(2);
    await expect(deleteLetters(db, [])).rejects.toThrow('Select');
  });

  it('lets ChatGPT edit one letter only, from its latest version', async () => {
    const lia = (await of('lia'))!;
    const before = (await readLetter(db, (await of('max'))!.id)).body;
    const listed = await ask('list_letters', { batch });
    expect(listed.content[0]!.text).toContain(lia.id);
    const edit = { letter_id: lia.id, body: 'Dear Lia,\n\nHello\nthere' };
    expect((await ask('edit_letter', { ...edit, version: 99 })).isError).toBe(
      true,
    );
    expect(
      (await ask('edit_letter', { ...edit, version: lia.version })).isError,
    ).toBeFalsy();
    expect((await readLetter(db, lia.id)).body).toBe(
      '<p>Dear Lia,</p><p>Hello<br>there</p>',
    );
    expect((await readLetter(db, (await of('max'))!.id)).body).toBe(before);
  });

  it('approved again, adds newcomers and keeps what was edited or deleted', async () => {
    const max = (await of('max'))!;
    await saveLetter(db, {
      id: max.id,
      base: max.version,
      patch: { archived: true },
    });
    await person(db, 'pia', {});
    await join('pia', 5);
    const { version } = await readLetter(db, template);
    await saveLetter(db, {
      id: template,
      base: version,
      patch: { body: '<p>Hi {First name}</p>' },
    });
    expect(
      await approveLetter(db, { id: template, list_id: batch }),
    ).toMatchObject({ added: 1, renewed: 0, edited: 1, deleted: 1 });
    expect((await readLetter(db, (await of('lia'))!.id)).body).toContain(
      'there',
    );
    const now = (await readLetter(db, template)).version;
    await saveLetter(db, {
      id: template,
      base: now,
      patch: { body: '<p>Hey {First name}</p>' },
    });
    expect(
      await approveLetter(db, { id: template, list_id: batch }),
    ).toMatchObject({ added: 0, renewed: 1 });
    expect((await readLetter(db, (await of('pia'))!.id)).body).toBe(
      '<p>Hey Pia</p>',
    );
  });

  it('keeps the letters when the batch is deleted', async () => {
    await deleteList(db, batch);
    expect((await of('lia'))!.list_id).toBe('letters-unbatched');
  });
});

it('answers ChatGPT, and will not lift do not contact for it', async () => {
  const call = async (name: string, args: object) => {
    const answer = (await handleMcp(
      async () => db,
      { id: 1, method: 'tools/call', params: { name, arguments: args } },
      'https://x.test',
    )) as {
      result: { content: { text: string }[]; isError?: boolean };
    };
    return answer.result;
  };
  expect((await call('get_rules', {})).content[0]!.text).toContain(
    'did you get my letter?',
  );
  const card = JSON.parse(
    (await call('get_contact', { contact_id: 'tom' })).content[0]!.text,
  ) as { timeline: Message[] };
  expect(card.timeline).toHaveLength(3);
  expect(
    (
      await call('update_contact', {
        contact_id: 'uma',
        remove_labels: ['do_not_contact'],
      })
    ).isError,
  ).toBe(true);
  const { result } = (await handleMcp(
    async () => db,
    { id: 2, method: 'tools/list' },
    '',
  )) as { result: { tools: { name: string }[] } };
  expect(result.tools.map((tool) => tool.name)).not.toContain('approve');
});

describe('logos', () => {
  const svg =
    '<svg xmlns="http://www.w3.org/2000/svg"><path d="M0 0h1"/></svg>';
  const logos = async () => (await loadState(db)).logos;

  it('keeps each batch its own, and brings a deleted one back', async () => {
    const folder = await mkdtemp(path.join(tmpdir(), 'crm-logos-'));
    vi.stubEnv('CRM_LOCAL_DB', folder);
    try {
      const batch = (await createBatch(db, 'With logos')).id;
      const files = [
        { name: 'Acme.svg', svg },
        { name: 'Box Now.SVG', svg },
      ];
      await expect(addLogos(db, { list_id: 'none', files })).rejects.toThrow(
        'batch',
      );
      await expect(
        addLogos(db, { list_id: batch, files: [{ name: 'a.svg', svg: 'no' }] }),
      ).rejects.toThrow('not an SVG');
      await addLogos(db, { list_id: batch, files });
      const made = await logos();
      expect(made.map((one) => [one.list_id, one.name]).sort()).toEqual([
        [batch, 'Acme'],
        [batch, 'Box Now'],
      ]);
      const both = made.map((one) => ({ id: one.id, base: one.version }));
      expect(new TextDecoder().decode(await readLogo(both[0]!.id))).toBe(svg);
      await deleteLogos(db, both);
      expect(await logos()).toEqual([]);
      await stepHistory(db, false);
      expect(await logos()).toHaveLength(2);
      await expect(
        deleteLogos(db, [{ id: 'update_interval_months', base: 1 }]),
      ).rejects.toThrow('Select');
      await expect(readLogo('logo:../../x')).rejects.toThrow('Not found');
    } finally {
      vi.unstubAllEnvs();
      await rm(folder, { recursive: true });
    }
  });
});
