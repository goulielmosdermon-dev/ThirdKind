/**
 * Brings the follow-up workbook and the letter folders into the CRM.
 *
 *   pnpm crm:import             says what it would do, changes nothing
 *   pnpm crm:import --write     does it
 *   pnpm crm:import --images    also uploads the Batch 4 envelope and letter photos
 *
 * Anyone whose address or name and company is already there is left exactly as
 * they are, removed people included, so it can be run again at any time.
 */
import { createHash } from 'node:crypto';
import { existsSync, readFileSync, readdirSync } from 'node:fs';
import path from 'node:path';

import { DEFAULT_ACCOUNT } from '../core/templates';
import { commit } from '../server/actions';
import { getDb } from '../server/db';
import { putFile } from '../server/files';
import { loadState } from '../server/state';

import type { Contact } from '../core/types';

type Source = {
  name: string;
  email: string;
  otherEmails: string;
  company: string;
  relationship: string;
  language: string;
  firstEmail: string;
  lastEmail: string;
  notes: string;
  source: string;
  origin: string;
  groupingReason?: string;
};
type Holiday = {
  body: string;
  status: string;
  subject: string;
  personalizationType: string;
  personalizationBasis: string;
  personalizationSource: string;
};
type Person = {
  name: string;
  company: string;
  email?: string;
  greeting?: string;
  patch?: object;
  lists: string[];
  outcome?: string;
};

const here = path.resolve(__dirname, '..');
const read = <T>(file: string) =>
  JSON.parse(readFileSync(path.join(here, 'private', file), 'utf8')) as T;
const groups = read<Record<string, Source[]>>('source/grouped-contacts.json');
const holiday = read<Record<string, Holiday>>('source/holiday-drafts.json');
const removed = read<Source[]>('source/highlighted-removal-record.json');
const excluded = read<{ name: string; email: string; reason: string }[]>(
  'source/personal-contact-exclusions.json',
);
const rules = read<{
  skip: string[];
  rename: Record<string, string>;
  people: Record<string, [string, string]>;
  batch4: Record<string, [string, string, string?, string?]>;
  other_emails: Record<string, string[]>;
  scheduled: Record<string, { subject: string; body: string; note: string }>;
}>('overrides.json');
const letters =
  process.env.CRM_LETTERS_DIR ??
  path.resolve(here, '../../../Outreach/Letters');

const key = (text: string) =>
  text
    .normalize('NFD')
    .replace(/\p{M}/gu, '')
    .toLowerCase()
    .replace(/[^\p{L}\p{N}]/gu, '');
const idOf = (text: string) =>
  `c-${createHash('sha1').update(text).digest('hex').slice(0, 16)}`;

const LABELS: Record<string, string> = {
  'Warm - active': 'warm',
  'Colder - past contact': 'colder',
  'Review before contact': 'review',
  'Declined - on hold': 'not_now',
  'Do not contact': 'do_not_contact',
};

function fromSource(one: Source, group: string | null): Person {
  const answered = one.origin.includes('Letter outreach respondents');
  const labels = group ? [LABELS[group]!] : [];
  if (/^client\b/i.test(one.relationship)) labels.push('client');
  if (/open for future/i.test(one.relationship)) labels.push('open_future');
  if (answered) labels.push('replied');
  return {
    name: one.name,
    company: one.company,
    email: one.email,
    lists: [
      ...(group === 'Warm - active' ? ['kind'] : []),
      ...(answered ? ['letters'] : []),
    ],
    outcome: group === 'Declined - on hold' ? 'no' : undefined,
    patch: {
      other_emails: [
        ...one.otherEmails
          .split(/[,;\s]+/)
          .filter((email) => email.includes('@')),
        ...(rules.other_emails[one.email] ?? []),
      ],
      language: one.language,
      relationship: one.relationship,
      notes: one.notes,
      labels,
      review_reason:
        group === 'Review before contact'
          ? (one.groupingReason ?? 'Review')
          : '',
      first_contact: one.firstEmail || null,
      last_contact: one.lastEmail || null,
      source_url: one.source,
      origin: one.origin,
    },
  };
}

function letterFile(file: string): { company: string; name: string } | null {
  const title = file
    .normalize('NFC')
    .replace(/\.pages$/, '')
    .trim();
  if (rules.skip.includes(title)) return null;
  const plain = title.replace(/ (Letter|Story|Proposal)$/, '').trim();
  const person = rules.people[plain];
  if (person) return { company: person[0], name: person[1] };
  return { company: rules.rename[plain] ?? plain, name: '' };
}

const pages = (folder: string) =>
  existsSync(path.join(letters, folder))
    ? readdirSync(path.join(letters, folder))
        .filter((file) => file.endsWith('.pages'))
        .sort((a, b) => a.localeCompare(b))
    : [];

async function main() {
  const write = process.argv.includes('--write');
  const images = process.argv.includes('--images');
  const db = await getDb();
  const before = await loadState(db);
  const now = new Date().toISOString();

  const people: Person[] = [];
  const find = (company: string, name: string) =>
    people.filter(
      (one) =>
        key(one.company) === key(company) &&
        (!name || !one.name || key(one.name) === key(name)),
    );

  for (const [group, rows] of Object.entries(groups))
    for (const row of rows) people.push(fromSource(row, group));
  const known = new Set(people.map((one) => one.email?.toLowerCase()));
  for (const row of removed) {
    if (known.has(row.email.toLowerCase()))
      throw new Error(`Removed and current: ${row.email}`);
    const one = fromSource(row, null);
    people.push({
      ...one,
      lists: [],
      patch: {
        ...one.patch,
        removed_at: '2026-12-10T12:00:00Z',
        removed_reason: 'Taken off the follow-up list on 10 Dec 2026',
      },
    });
  }
  for (const row of excluded)
    people.push({
      name: row.name,
      company: 'Scytales',
      email: row.email,
      lists: [],
      patch: {
        origin: 'Personal exclusion',
        removed_at: '2026-12-18T10:00:00Z',
        removed_reason: row.reason,
      },
    });
  const fromWorkbook = people.length;

  /* Batches. A file in a batch folder says a letter was written, not that it was
     posted, so no postal date is recorded for anyone. */
  const batches: [string, string][] = [
    ['Batch 1', 'Batch 1'],
    ['Batch 2', 'Batch 2'],
    ['Batch 3', 'Batch 3'],
    ['Batch 4', ''],
    ['Batch 5', 'Batch 5/Companies'],
    ['Batch 6', 'Batch 6'],
    ['VCs', "VC's"],
  ];
  const unmatched: string[] = [];
  const place = (
    list: string,
    company: string,
    name: string,
    greeting = '',
  ) => {
    // Letter respondents are the people a letter to their company reached.
    const found = find(company, name).filter(
      (one) =>
        !(one.patch as { removed_at?: string } | undefined)?.removed_at &&
        (!one.email ||
          one.lists.includes('letters') ||
          (name && key(one.name) === key(name))),
    );
    if (found.length) {
      for (const one of found) {
        if (!one.lists.includes(list)) one.lists.push(list);
        if (name && !one.name) one.name = name;
        if (greeting) one.greeting = greeting;
      }
    } else people.push({ name, company, greeting, lists: [list] });
  };
  for (const [list, folder] of batches) {
    if (list === 'Batch 4')
      for (const [file, [company, , name, greeting]] of Object.entries(
        rules.batch4,
      ))
        place(list, company, name ?? file.replaceAll('_', ' '), greeting);
    else if (list === 'VCs')
      for (const file of pages(folder)) {
        const [, company, names] =
          /^(.+?) [-–] (.+)\.pages$/.exec(file.normalize('NFC')) ?? [];
        if (!company || !names) {
          unmatched.push(file);
          continue;
        }
        const both = names.trim().split(/ And /);
        place(
          list,
          company.trim(),
          both.join(', '),
          both.length > 1
            ? both.map((one) => one.split(' ')[0]).join(' and ')
            : '',
        );
      }
    else
      for (const file of pages(folder)) {
        const one = letterFile(file);
        if (one) place(list, one.company, one.name);
        else unmatched.push(`${list}/${file}`);
      }
  }

  const byEmail = new Map(
    before.contacts
      .filter((one) => one.email)
      .map((one) => [one.email.toLowerCase(), one]),
  );
  const byName = new Map<string, Contact>(
    before.contacts.map((one) => [`${key(one.name)}|${key(one.company)}`, one]),
  );
  const changes: Parameters<typeof commit>[3] = [];
  const messages: object[] = [];
  const tally = {
    added: 0,
    untouched: 0,
    kind: 0,
    letters: 0,
    removed: 0,
    drafts: 0,
    scheduled: 0,
    checks: 0,
  };
  const listIds = new Map(before.lists.map((list) => [list.name, list.id]));
  batches.forEach(([name], i) => {
    if (listIds.has(name)) return;
    const id = `batch-${key(name)}`;
    listIds.set(name, id);
    changes.push({
      table: 'crm_lists',
      id,
      create: true,
      patch: { section: 'letters', name, position: i + 1, rows: 20 },
    });
  });
  const positions = new Map<string, number>();

  for (const one of people) {
    const match =
      (one.email && byEmail.get(one.email.toLowerCase())) ||
      byName.get(`${key(one.name)}|${key(one.company)}`);
    if (match) {
      tally.untouched += 1;
      continue;
    }
    const id = idOf(
      one.email?.toLowerCase() || `${key(one.name)}|${key(one.company)}`,
    );
    tally.added += 1;
    if ((one.patch as { removed_at?: string } | undefined)?.removed_at)
      tally.removed += 1;
    changes.push({
      table: 'crm_contacts',
      id,
      create: true,
      patch: {
        origin: 'Letter folders',
        ...one.patch,
        name: one.name,
        company: one.company,
        email: one.email ?? '',
        greeting: one.greeting ?? '',
      },
    });
    const named = one.lists.filter((list) => list !== 'letters');
    const wanted =
      named.some((list) => list !== 'kind') || !one.lists.includes('letters')
        ? named
        : [...named, 'No batch'];
    if (wanted.includes('kind')) tally.kind += 1;
    if (wanted.some((list) => list !== 'kind')) tally.letters += 1;
    for (const list of wanted) {
      const listId = list === 'kind' ? 'kind' : listIds.get(list)!;
      const position = positions.get(listId) ?? 0;
      positions.set(listId, position + 1);
      changes.push({
        table: 'crm_memberships',
        id: `${id}:${listId}`,
        create: true,
        patch: {
          contact_id: id,
          list_id: listId,
          position,
          outcome: list === 'kind' ? null : (one.outcome ?? null),
        },
      });
    }
    const draft =
      one.email && one.lists.includes('kind') ? holiday[one.email] : undefined;
    if (!draft) continue;
    if (draft.status === 'Scheduled by you') {
      tally.scheduled += 1;
      const seen = rules.scheduled[one.email!];
      messages.push({
        id: `scheduled:import:${id}`,
        contact_id: id,
        account: DEFAULT_ACCOUNT,
        kind: 'scheduled',
        section: 'kind',
        step: 'kind',
        sender: DEFAULT_ACCOUNT,
        recipients: [one.email],
        subject: seen?.subject ?? '',
        body: seen?.body ?? '',
        meta: {
          note:
            seen?.note ??
            'You confirmed this is scheduled in Gmail. Its text and time were not recorded.',
        },
      });
    } else {
      tally.drafts += 1;
      changes.push({
        table: 'crm_drafts',
        id: `${id}:kind`,
        create: true,
        patch: {
          contact_id: id,
          section: 'kind',
          step: 'kind',
          subject: draft.subject,
          body: draft.body,
          edited_by: 'import',
        },
      });
    }
    // What the Christmas research already looked at, so it is not repeated.
    const found = draft.personalizationType.startsWith('2026');
    tally.checks += 1;
    changes.push({
      table: 'crm_updates',
      id: `u-${id}`,
      create: true,
      patch: {
        contact_id: id,
        relevant: found,
        person: found ? one.name : '',
        company: found ? one.company : '',
        summary: found
          ? draft.personalizationBasis
          : 'No relevant update found',
        source_url: found ? draft.personalizationSource : '',
        checked_at: '2026-12-18T10:41:00Z',
        used_at: found ? '2026-12-18T10:41:00Z' : null,
      },
    });
  }

  console.log({
    workbook: fromWorkbook,
    ...tally,
    perList: Object.fromEntries(
      [...positions].map(([id, n]) => [
        [...listIds].find((one) => one[1] === id)?.[0] ?? id,
        n,
      ]),
    ),
    skippedFiles: unmatched,
  });
  if (!write) return console.log('Nothing was written. Add --write to do it.');
  await commit(db, 'import', `Imported ${tally.added} people`, changes, {
    undoable: false,
  });
  if (messages.length) await db.rpc('crm_ingest', { p_rows: messages });

  if (images) {
    const state = await loadState(db);
    const root = path.join(letters, 'Batch 4');
    const folders = (dir: string): string[] =>
      readdirSync(dir, { withFileTypes: true }).flatMap((one) =>
        one.isDirectory()
          ? [path.join(dir, one.name), ...folders(path.join(dir, one.name))]
          : [],
      );
    const scans = folders(path.join(root, 'Batch 4 Scans'));
    let uploaded = 0;
    for (const [file, [company, folder, name]] of Object.entries(
      rules.batch4,
    )) {
      const person = state.contacts.find(
        (one) =>
          key(one.name) === key(name ?? file) &&
          key(one.company) === key(company),
      );
      if (!person) {
        console.log('No contact for', file);
        continue;
      }
      const scan = folder && scans.find((dir) => path.basename(dir) === folder);
      const all: [string, string][] = [
        [path.join(root, 'Batch 4 Envelopes', `${file}.JPG`), 'email1'],
        // "_scan2" is a second scan of pages already there.
        ...(scan
          ? readdirSync(scan)
              .filter((one) => /\.jpe?g$/i.test(one) && !one.includes('_scan2'))
              .sort()
              .map((one): [string, string] => [path.join(scan, one), 'letter'])
          : []),
      ];
      const jobs = all
        .map(([from, purpose], position) => ({
          from,
          purpose,
          position,
          id: `f-${createHash('sha1')
            .update(`${person.id}${path.basename(from)}`)
            .digest('hex')
            .slice(0, 16)}`,
        }))
        .filter(
          (job) =>
            existsSync(job.from) &&
            !state.files.some((one) => one.id === job.id),
        );
      await Promise.all(
        jobs.map(async (job) => {
          const data = readFileSync(job.from);
          const target = `${person.id}/${job.id}.jpg`;
          await putFile(target, data, 'image/jpeg');
          await commit(
            db,
            'import',
            'Added a photograph',
            [
              {
                table: 'crm_files',
                id: job.id,
                create: true,
                patch: {
                  contact_id: person.id,
                  purpose: job.purpose,
                  name: path.basename(job.from),
                  mime: 'image/jpeg',
                  size: data.length,
                  path: target,
                  position: job.position,
                },
              },
            ],
            { undoable: false },
          );
          uploaded += 1;
        }),
      );
    }
    console.log(`Uploaded ${uploaded} photographs.`);
  }
  console.log('Done at', now);
}

main().then(
  () => process.exit(0),
  (error: unknown) => {
    console.error(error);
    process.exit(1);
  },
);
