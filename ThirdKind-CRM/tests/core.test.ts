import { describe, expect, it } from 'vitest';

import { buildReport } from '../core/report';
import {
  autoLabels,
  blockers,
  counts,
  dossiers,
  nextAction,
  outcomeOf,
  sequenceOf,
  stepProblems,
} from '../core/sequence';
import {
  LETTER_BODIES,
  LETTER_SUBJECT,
  greetingName,
  letterBody,
} from '../core/templates';
import { addMonths, zonedToUtc } from '../core/time';

import type { Contact, CrmState, Draft, MessageHead } from '../core/types';

const NOW = new Date('2026-12-18T10:00:00Z');
const base = { version: 1, updated_at: '' };

function contact(patch: Partial<Contact> = {}): Contact {
  return {
    ...base,
    id: 'c',
    name: 'Jack Smith',
    greeting: '',
    company: 'Acme',
    email: 'jack@acme.com',
    other_emails: [],
    role: '',
    language: '',
    timezone: '',
    relationship: '',
    notes: '',
    labels: [],
    summary: '',
    summary_at: null,
    review_reason: '',
    first_contact: null,
    last_contact: null,
    source_url: '',
    phone: '',
    address: '',
    website: '',
    country: '',
    industry: '',
    next_step: '',
    origin: '',
    removed_at: null,
    removed_reason: '',
    synced: {},
    ...patch,
  };
}
function message(patch: Partial<MessageHead>): MessageHead {
  return {
    id: Math.random().toString(),
    contact_id: 'c',
    account: 'a',
    kind: 'sent',
    section: 'letters',
    step: null,
    at: null,
    thread_id: 't1',
    ...patch,
  };
}
function draft(patch: Partial<Draft> = {}): Draft {
  return {
    ...base,
    id: 'c:kind',
    contact_id: 'c',
    section: 'kind',
    step: 'kind',
    subject: '',
    body: 'Hello',
    attachments: [],
    update_ids: [],
    account: 'a',
    status: 'draft',
    approved: null,
    problem: '',
    edited_by: 'website',
    ...patch,
  };
}
function state(
  patch: Partial<CrmState> = {},
  posted: string | null = '2026-12-01',
): CrmState {
  return {
    contacts: [contact()],
    lists: [
      {
        ...base,
        id: 'b1',
        section: 'letters',
        name: 'Batch 1',
        position: 1,
        rows: 20,
      },
      {
        ...base,
        id: 'kind',
        section: 'kind',
        name: 'Kind',
        position: 1,
        rows: 0,
      },
    ],
    memberships: [
      {
        ...base,
        id: 'm1',
        contact_id: 'c',
        list_id: 'b1',
        position: 1,
        posted_on: posted,
        outcome: null,
        stage: '',
      },
      {
        ...base,
        id: 'm2',
        contact_id: 'c',
        list_id: 'kind',
        position: 1,
        posted_on: null,
        outcome: null,
        stage: '',
      },
    ],
    labels: [],
    drafts: [],
    messages: [],
    updates: [],
    files: (['email1', 'letter'] as const).map((purpose) => ({
      ...base,
      id: purpose,
      contact_id: 'c',
      purpose,
      name: '',
      mime: '',
      size: 0,
      path: '',
      position: 0,
    })),
    letters: [],
    logos: [],
    facts: {},
    tasks: [],
    accounts: [],
    intervalMonths: 1,
    undo: null,
    redo: null,
    gmailConfigured: true,
    ...patch,
  };
}
const one = (s: CrmState) => dossiers(s).get('c')!;

describe('templates', () => {
  it('are exactly as specified', () => {
    expect(LETTER_SUBJECT).toBe('did you get my letter?');
    expect(letterBody('email1', 'Jack')).toBe(
      'Hi Jack\n\nWas wondering if my letter reached you, was in a red envelope.',
    );
    expect(LETTER_BODIES.email2).toBe('Following up on this. Thanks!');
    expect(letterBody('email3', 'Jack')).toBe(
      'Please let me know Jack\n\nThank you',
    );
    expect(letterBody('images', 'Jack')).toBe(
      'Hi Jack, below is the letter itself for your consideration, very curious to hear your thoughts.',
    );
  });
  it('do not guess a greeting for two people', () => {
    expect(greetingName(contact({ name: 'Kent Yoshimura, Ryan Chen' }))).toBe(
      '',
    );
    expect(
      greetingName(
        contact({ name: 'Andy Yen', greeting: 'Andy and Christina' }),
      ),
    ).toBe('Andy and Christina');
  });
});

describe('sequence', () => {
  it('says where a letter stands when no postal date is known', () => {
    const item = one(state({}, null));
    const say = (stage: 'written' | 'posted') => {
      item.memberships[0]!.stage = stage;
      return nextAction(item, 'letters', 1, NOW).text;
    };
    expect(say('written')).toBe('Post the letter');
    expect(autoLabels(item)).not.toContain('letter_posted');
    expect(say('posted')).toBe('Posted: add the date');
    expect(autoLabels(item)).toContain('letter_posted');
  });

  it('opens email 1 seven days after posting and is overdue after fourteen', () => {
    expect(
      nextAction(one(state({}, '2026-12-14')), 'letters', 1, NOW).text,
    ).toBe('Email 1 from 21 Dec 2026');
    expect(
      nextAction(one(state({}, '2026-12-08')), 'letters', 1, NOW).tone,
    ).toBe('due');
    expect(
      nextAction(one(state({}, '2026-12-01')), 'letters', 1, NOW).tone,
    ).toBe('overdue');
  });
  it('spaces each step from when Gmail sent the one before', () => {
    const at = '2026-12-10T08:00:00Z';
    for (const [step, next, day] of [
      ['email1', 'email2', '2026-12-14'],
      ['email2', 'email3', '2026-12-14'],
      ['email3', 'images', '2026-12-24'],
    ] as const) {
      const sequence = sequenceOf(
        one(state({ messages: [message({ step, at })] })),
      );
      expect(sequence.next).toBe(next);
      expect(sequence.dueFrom?.toISOString().slice(0, 10)).toBe(day);
    }
  });
  it('does not advance on a scheduled message or count it as sent', () => {
    const item = one(
      state({
        messages: [
          message({
            kind: 'scheduled',
            step: 'email1',
            at: '2026-12-20T08:00:00Z',
          }),
        ],
      }),
    );
    expect(sequenceOf(item).next).toBe('email1');
    expect(counts(item)).toMatchObject({ sent: 0, scheduled: 1 });
    expect(autoLabels(item)).toContain('scheduled');
    expect(autoLabels(item)).not.toContain('followup_1');
  });
  it('pauses on a human reply, not on a bounce or out of office', () => {
    const sent = message({ step: 'email1', at: '2026-12-10T08:00:00Z' });
    const auto = one(
      state({
        messages: [
          sent,
          message({ kind: 'auto_reply', at: '2026-12-10T09:00:00Z' }),
        ],
      }),
    );
    expect(sequenceOf(auto).replied).toBe(false);
    expect(nextAction(auto, 'letters', 1, NOW).text).toContain('Email 2');
    const bounce = one(
      state({
        messages: [
          sent,
          message({ kind: 'bounce', at: '2026-12-10T09:00:00Z' }),
        ],
      }),
    );
    expect(sequenceOf(bounce).replied).toBe(false);
    expect(nextAction(bounce, 'letters', 1, NOW).tone).toBe('review');
    const reply = one(
      state({
        messages: [
          sent,
          message({ kind: 'reply', at: '2026-12-11T09:00:00Z' }),
        ],
      }),
    );
    expect(nextAction(reply, 'letters', 1, NOW).text).toBe(
      'Replied: your turn',
    );
    expect(blockers(reply, 'letters', NOW)).toContain(
      'Replied: the sequence is paused',
    );
  });
  it('flags a missing thread or attachment instead of guessing', () => {
    const item = one(
      state({
        files: [],
        messages: [
          message({
            step: 'email1',
            at: '2026-12-10T08:00:00Z',
            thread_id: null,
          }),
        ],
      }),
    );
    expect(stepProblems(item, 'email2')).toEqual([
      'Gmail thread of Email 1 not found',
    ]);
    expect(stepProblems(item, 'images')).toContain(
      'Add the letter photographs',
    );
    expect(nextAction(item, 'letters', 1, NOW).tone).toBe('review');
  });
  it('starts again when a new letter is posted', () => {
    const s = state(
      {
        messages: (['email1', 'email2', 'email3', 'images'] as const).map(
          (step, i) => message({ step, at: `2026-10-0${i + 1}T08:00:00Z` }),
        ),
      },
      '2026-09-01',
    );
    expect(outcomeOf(one(s))).toBe('not_replied');
    s.memberships[0]!.posted_on = '2026-12-01';
    expect(sequenceOf(one(s)).next).toBe('email1');
    expect(outcomeOf(one(s))).toBe('pending');
  });
});

describe('outcomes', () => {
  it('follow the four tabs', () => {
    expect(outcomeOf(one(state()))).toBe('pending');
    expect(
      outcomeOf(
        one(state({ contacts: [contact({ labels: ['do_not_contact'] })] })),
      ),
    ).toBe('no');
    expect(
      outcomeOf(one(state({ contacts: [contact({ labels: ['client'] })] }))),
    ).toBe('yes');
  });
});

describe('overlap between sections', () => {
  it('blocks on a draft in the other section, a scheduled email and recent contact', () => {
    expect(blockers(one(state({ drafts: [draft()] })), 'letters', NOW)).toEqual(
      ['Has a draft in Kind follow-ups'],
    );
    expect(blockers(one(state({ drafts: [draft()] })), 'kind', NOW)).toEqual(
      [],
    );
    const scheduled = one(
      state({ messages: [message({ kind: 'scheduled' })] }),
    );
    for (const section of ['letters', 'kind'] as const)
      expect(blockers(scheduled, section, NOW)).toEqual([
        'Already scheduled in Gmail',
      ]);
    const recent = one(
      state({
        messages: [message({ step: 'email1', at: '2026-12-12T08:00:00Z' })],
      }),
    );
    expect(blockers(recent, 'kind', NOW)).toEqual(['Emailed on 12 Dec 2026']);
    expect(blockers(recent, 'letters', NOW)).toEqual([]);
    const kind = one(
      state({
        messages: [message({ step: 'kind', at: '2026-12-12T08:00:00Z' })],
      }),
    );
    expect(blockers(kind, 'letters', NOW)).toEqual(['Emailed on 12 Dec 2026']);
  });
  it('excludes a stop-contact request and a removed person everywhere', () => {
    for (const patch of [
      { labels: ['do_not_contact'] },
      { removed_at: '2026-12-01' },
    ])
      for (const section of ['letters', 'kind'] as const)
        expect(
          blockers(one(state({ contacts: [contact(patch)] })), section, NOW)
            .length,
        ).toBe(1);
  });
});

describe('time', () => {
  it('reads a local time on the recipient clock, across clock changes', () => {
    expect(
      zonedToUtc('2026-12-22', '08:22', 'America/New_York')?.toISOString(),
    ).toBe('2026-12-22T13:22:00.000Z');
    expect(
      zonedToUtc('2026-07-01', '08:22', 'Europe/Athens')?.toISOString(),
    ).toBe('2026-07-01T05:22:00.000Z');
    expect(
      zonedToUtc('2026-03-29', '08:22', 'Europe/London')?.toISOString(),
    ).toBe('2026-03-29T07:22:00.000Z');
    expect(zonedToUtc('2026-12-22', '08:22', '')).toBeNull();
  });
  it('adds months without spilling over', () => {
    expect(
      addMonths('2026-12-31T00:00:00Z', 2).toISOString().slice(0, 10),
    ).toBe('2027-02-28');
  });
});

it('reports overdue, unanswered, replies and scheduled', () => {
  const report = buildReport(
    state({
      messages: [message({ step: 'email1', at: '2026-12-05T08:00:00Z' })],
    }),
    NOW,
  );
  expect(report.overdue[0]?.note).toBe('Email 2 overdue');
  expect(report.unanswered).toHaveLength(1);
  expect(report.updateChecksDue).toBe(1);
});
