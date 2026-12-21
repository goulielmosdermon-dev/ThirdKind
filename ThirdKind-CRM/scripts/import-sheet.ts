/**
 * Brings the "ThirdKind Agency" spreadsheet into the CRM, after import.ts.
 * Make private/source/sheet-people.json first, with read-sheet.py.
 *
 *   tsx ThirdKind-CRM/scripts/import-sheet.ts           says what it would do
 *   tsx ThirdKind-CRM/scripts/import-sheet.ts --write   does it
 *
 * People already in the CRM only have empty fields filled in: nothing that was
 * typed there is replaced. Removed people stay removed. A spreadsheet row that
 * was brought in once is never brought in again.
 */
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import path from 'node:path';

import { commit } from '../server/actions';
import { getDb } from '../server/db';
import { loadState } from '../server/state';

import type { Contact, Detail, Outcome, Stage } from '../core/types';

type Row = {
  tab: string;
  row: number;
  list: string;
  name: string;
  role: string;
  company?: string;
  emails: string[];
  fields: [string, string][];
  next?: string;
  industry?: string;
  country?: string;
  phone?: string;
  address?: string;
  website?: string;
  history?: string;
  stage?: Stage;
  followup?: string;
  outcome?: string;
  said?: string;
  context?: string;
  relationship?: string;
  cadence?: string;
  reviewed?: string;
  replied_on?: string;
};

const here = path.resolve(__dirname, '..');
const read = <T>(file: string) =>
  JSON.parse(readFileSync(path.join(here, 'private', file), 'utf8')) as T;
const all = read<Row[]>('source/sheet-people.json');
const { sheet } = read<{
  sheet: {
    /** Other spellings of a company, as key to key. */
    companies: Record<string, string>;
    /** "Tab|Name" to the address or name of the person meant. */
    people: Record<string, string>;
  };
}>('overrides.json');

const key = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
const companyKey = (text = '') => {
  const plain = key(
    text
      .replace(/\([^)]*\)/g, '')
      .replace(/\b(S\.?A\.?|Inc\.?|Ltd\.?|LLC|Corp\.?)(?=\s|$)/gi, ''),
  );
  return sheet.companies[plain] ?? plain;
};
const hash = (text: string) =>
  createHash('sha1').update(text).digest('hex').slice(0, 16);
const words = (name: string) =>
  name
    .split(/[\s,.]+/)
    .map(key)
    .filter((word) => word.length > 2);
const alike = (a: string, b: string) =>
  !a || !b || words(a).some((word) => words(b).includes(word));

const CALLS: Record<string, string> = {
  'Call 1': 'call_1',
  'Call 2': 'call_2',
  'Call 3': 'call_3',
};

/** What the status columns say, as labels and an outcome. */
function reading(row: Row): { labels: string[]; outcome: Outcome | null } {
  const labels: string[] = [];
  let outcome: Outcome | null = null;
  const said = `${row.outcome ?? ''}|${row.relationship ?? ''}`;
  const follow = row.followup ?? '';
  if (CALLS[follow]) labels.push(CALLS[follow]);
  if (follow === 'Replied') labels.push('replied');
  if (/open for (the )?future/i.test(`${said}|${follow}`))
    labels.push('open_future');
  if (/in conversation/i.test(said)) outcome = 'pending';
  if (/^yes\b/i.test(said)) outcome = 'yes';
  if (/(^|\|)no(,| \/|$)/i.test(said) || follow === 'No') {
    labels.push('not_now');
    outcome = 'no';
  }
  if (/do not contact/i.test(row.cadence ?? '')) labels.push('do_not_contact');
  return { labels, outcome };
}

// The tabs in use come before the ones that only add to them.
const ORDER = ['Letters', 'Batch 4', 'Batch 5', 'Batch 6', "Letters - VC's"];
const LAST = ['Nurture', 'Letters Backup'];
const rank = (tab: string) =>
  ORDER.includes(tab) || tab === 'Letters - VCs'
    ? 0
    : LAST.includes(tab)
      ? 2 + LAST.indexOf(tab)
      : 1;

const OTHER = [
  'Warm Contacts',
  'KP contacts',
  'Creative Directors',
  'Fashion',
  'Shipowners',
  'Consulting',
  'Management Consulting',
  'Film Leads',
  'Sales Agencies',
  'Ford',
  'Chris and G Campaign',
];

async function main() {
  const write = process.argv.includes('--write');
  const db = await getDb();
  const state = await loadState(db);
  const known = new Set(
    (await db.select<Detail>('crm_details', {}, ['id'])).map((one) => one.id),
  );

  const contacts = new Map<string, Contact>(
    state.contacts.map((one) => [one.id, { ...one }]),
  );
  const original = new Map(state.contacts.map((one) => [one.id, one]));
  const emails = new Map<string, string>();
  const claim = (contact: Contact) => {
    for (const one of [contact.email, ...contact.other_emails])
      if (one && !emails.has(one.toLowerCase()))
        emails.set(one.toLowerCase(), contact.id);
  };
  state.contacts.forEach(claim);

  type Changes = Parameters<typeof commit>[3];
  const lists: Changes = [];
  const listIds = new Map(state.lists.map((one) => [one.name, one.id]));
  const sections = new Map<string, string>(
    state.lists.map((one) => [one.id, one.section]),
  );
  const addList = (name: string, section: string, position: number) => {
    if (listIds.has(name)) return;
    const id = `list-${key(name)}`;
    listIds.set(name, id);
    sections.set(id, section);
    lists.push({
      table: 'crm_lists',
      id,
      create: true,
      patch: { section, name, position, rows: 0 },
    });
  };
  addList('Finance Letters', 'letters', 20);
  OTHER.forEach((name, i) => addList(name, 'other', i + 1));

  const members = new Map(
    state.memberships.map((one) => [
      `${one.contact_id}:${one.list_id}`,
      { ...one },
    ]),
  );
  const fresh = new Set<string>();
  const changed = new Set<string>();
  const positions = new Map<string, number>();
  for (const one of state.memberships)
    positions.set(
      one.list_id,
      Math.max(positions.get(one.list_id) ?? -1, one.position),
    );
  const listsOf = (id: string) =>
    [...members.values()].filter((one) => one.contact_id === id);
  const inLetters = (id: string) =>
    listsOf(id).some((one) => sections.get(one.list_id) === 'letters');

  const details: Changes = [];
  const report: Record<string, Record<string, number>> = {};
  const other: string[] = [];
  const shared: string[] = [];
  const seen = new Map<string, number>();

  const rows = all
    .map((row, i) => ({ row, i }))
    .sort((a, b) => rank(a.row.tab) - rank(b.row.tab) || a.i - b.i)
    .map(({ row }) => row);

  for (const row of rows) {
    const tally = (report[row.tab] ??= { matched: 0, added: 0, known: 0 });
    const base = `${row.tab}|${key(row.company ?? '')}|${key(row.name)}`;
    const again = seen.get(base) ?? 0;
    seen.set(base, again + 1);
    const detailId = `d-${hash(`${base}|${again}`)}`;
    if (known.has(detailId)) {
      tally.known! += 1;
      continue;
    }

    /* Who it is: a name set by hand, then the address, then the company. */
    const letters = rank(row.tab) !== 1 || row.list === 'Finance Letters';
    const company = companyKey(row.company);
    const meant = sheet.people[`${row.tab}|${row.name}`];
    const byEmail = row.emails
      .map((one) => contacts.get(emails.get(one) ?? ''))
      .find((one) => one && alike(one.name, row.name));
    const same = [...contacts.values()].filter(
      (one) => company && companyKey(one.company) === company,
    );
    const target = listIds.get(row.list);
    let match =
      (meant &&
        [...contacts.values()].find(
          (one) => one.email === meant || one.name === meant,
        )) ||
      byEmail ||
      same.find((one) => row.name && one.name && alike(one.name, row.name)) ||
      (!row.company && row.name.includes(' ')
        ? [...contacts.values()].find((one) => key(one.name) === key(row.name))
        : undefined);
    // A letter goes to a company: whoever is there for it is the one meant.
    if (!match && letters) {
      const there = same.filter((one) => inLetters(one.id));
      match =
        there.find((one) => members.has(`${one.id}:${target}`) && !one.name) ??
        there.find((one) => !one.name) ??
        // Only the reference tabs speak of the company as a whole. Elsewhere
        // a different name is a letter to a different person.
        (rank(row.tab) > 1 || !row.name ? there[0] : undefined);
      if (match?.name && row.name)
        other.push(`${row.tab}: ${row.name} -> ${match.name} (${row.company})`);
    }

    const status = reading(row);
    if (match) tally.matched! += 1;
    else {
      tally.added! += 1;
      const id = `c-${hash(`sheet|${base}|${again}`)}`;
      match = {
        id,
        name: row.name,
        greeting: '',
        company: row.company ?? '',
        email: '',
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
        origin: `Spreadsheet: ${row.tab}`,
        removed_at: null,
        removed_reason: '',
      } as unknown as Contact;
      contacts.set(id, match);
    }
    const contact = match;
    details.push({
      table: 'crm_details',
      id: detailId,
      create: true,
      patch: {
        contact_id: contact.id,
        tab: row.tab,
        position: rank(row.tab),
        fields: row.fields,
      },
    });
    // Removed people keep the row for reference and nothing else changes.
    if (contact.removed_at) continue;

    /* Fill what is empty. */
    const sameName = alike(contact.name, row.name);
    const fill = (field: keyof Contact, value?: string) => {
      if (value && !contact[field])
        (contact as unknown as Record<string, unknown>)[field] = value;
    };
    fill('name', row.name);
    fill('company', row.company);
    fill('industry', row.industry);
    fill('country', row.country);
    fill('website', row.website);
    fill('address', row.address);
    fill('next_step', row.next);
    fill('notes', row.history);
    fill('relationship', row.relationship);
    if (row.tab === 'Shipowners') fill('relationship', row.followup);
    if (!contact.summary && (row.said || row.context)) {
      contact.summary = [
        sameName || !row.name ? '' : `With ${row.name}:`,
        row.said,
        row.context,
      ]
        .filter(Boolean)
        .join(' ');
      contact.summary_at = `${row.reviewed || '2026-11-18'}T00:00:00Z`;
    }
    if (sameName) {
      fill('role', row.role);
      fill('phone', row.phone);
      fill('last_contact', row.replied_on?.slice(0, 10));
      for (const one of row.emails) {
        const owner = emails.get(one);
        if (owner && owner !== contact.id) {
          if (!contact.email) {
            shared.push(`${row.tab}: ${row.name} (${one})`);
            contact.notes = [contact.notes, `Shared address: ${one}`]
              .filter(Boolean)
              .join('\n');
          }
        } else if (!contact.email) contact.email = one;
        else if (contact.email.toLowerCase() !== one)
          contact.other_emails = [...new Set([...contact.other_emails, one])];
        claim(contact);
      }
    }
    contact.labels = [...new Set([...contact.labels, ...status.labels])];

    /* Where they belong. The two reference tabs add nobody to a list. */
    if (contact.labels.includes('do_not_contact') && !original.has(contact.id))
      continue;
    let place = target;
    if (!place && letters) {
      const there = listsOf(contact.id).filter(
        (one) => sections.get(one.list_id) === 'letters',
      );
      // A second person at a company joins the batch its letter was in.
      const mates = same
        .flatMap((one) => listsOf(one.id))
        .filter(
          (one) =>
            sections.get(one.list_id) === 'letters' &&
            /^batch-/.test(one.list_id),
        );
      place = (there[0] ?? mates[0])?.list_id ?? 'letters-unbatched';
    }
    if (!place) continue;
    const id = `${contact.id}:${place}`;
    const current = members.get(id);
    if (!current) {
      const position = (positions.get(place) ?? -1) + 1;
      positions.set(place, position);
      members.set(id, {
        id,
        contact_id: contact.id,
        list_id: place,
        position,
        posted_on: null,
        outcome: status.outcome,
        stage: row.stage ?? '',
        version: 0,
        updated_at: '',
      });
      fresh.add(id);
    } else {
      if (!current.stage && row.stage && rank(row.tab) < 2) {
        current.stage = row.stage;
        changed.add(id);
      }
      if (!current.outcome && status.outcome) {
        current.outcome = status.outcome;
        changed.add(id);
      }
    }
    const member = members.get(id)!;
    if (sections.get(place) === 'other' && member.stage === 'posted')
      member.stage = 'sent';
  }

  const changes: Changes = [...lists];
  for (const contact of contacts.values()) {
    const before = original.get(contact.id) as
      Record<string, unknown> | undefined;
    const { id, ...after } = contact as unknown as Record<string, unknown>;
    const patch = Object.fromEntries(
      Object.entries(after).filter(
        ([field, value]) =>
          !before || JSON.stringify(value) !== JSON.stringify(before[field]),
      ),
    );
    if (!Object.keys(patch).length) continue;
    // A new address has its history still to be read.
    if (before && ('email' in patch || 'other_emails' in patch))
      patch.synced = {};
    changes.push({
      table: 'crm_contacts',
      id: id as string,
      patch,
      ...(before ? {} : { create: true }),
    });
  }
  for (const id of [...fresh, ...changed]) {
    const { contact_id, list_id, position, outcome, stage } = members.get(id)!;
    changes.push(
      fresh.has(id)
        ? {
            table: 'crm_memberships',
            id,
            create: true,
            patch: { contact_id, list_id, position, outcome, stage },
          }
        : { table: 'crm_memberships', id, patch: { outcome, stage } },
    );
  }
  changes.push(...details);

  console.table(report);
  console.log({
    people: contacts.size,
    added: contacts.size - original.size,
    changes: changes.length,
  });
  if (process.argv.includes('--verbose')) {
    console.log('Letter to someone else at the company:', other);
    const touched = new Set(
      details.map((one) => (one.patch as { contact_id: string }).contact_id),
    );
    console.log(
      'In Letters, not in the spreadsheet:',
      state.contacts
        .filter((one) => inLetters(one.id) && !touched.has(one.id))
        .map((one) => `${one.company} / ${one.name}`)
        .join('; '),
    );
    console.log('Address already used by someone else:', shared);
    for (const tab of Object.keys(report).filter((one) => rank(one) !== 1))
      console.log(
        `New from ${tab}:`,
        [...contacts.values()]
          .filter((one) => one.origin === `Spreadsheet: ${tab}`)
          .map((one) => `${one.company} / ${one.name}`)
          .join('; '),
      );
  }
  if (!write) return console.log('Nothing was written. Add --write to do it.');
  if (changes.length)
    await commit(db, 'import', 'Imported the spreadsheet', changes, {
      undoable: false,
    });
  console.log('Done.');
}

main().then(
  () => process.exit(0),
  (error: unknown) => {
    console.error(error);
    process.exit(1);
  },
);
