import { readFileSync } from 'node:fs';

import { PGlite } from '@electric-sql/pglite';

import { commit } from '../server/actions';
import { postgres } from '../server/db';

import type { Db } from '../server/db';
import type { Mail } from '../server/mail';

export const TK = 'goulielmos@thirdkindcreative.com';
const SQL = readFileSync(
  new URL('../sql/001_crm.sql', import.meta.url),
  'utf8',
);

export async function testDb(): Promise<{ db: Db; pg: PGlite }> {
  const pg = await PGlite.create();
  await pg.exec(SQL);
  await pg.exec(SQL); // Running the file twice must be harmless.
  return { db: postgres(pg), pg };
}

export async function person(
  db: Db,
  id: string,
  options: {
    posted?: string;
    kind?: boolean;
    letters?: boolean;
    patch?: object;
    files?: boolean;
  } = {},
) {
  const {
    posted,
    kind = false,
    letters = !kind,
    patch = {},
    files = true,
  } = options;
  await commit(db, 'import', `Add ${id}`, [
    {
      table: 'crm_contacts',
      id,
      create: true,
      patch: {
        name: `${id[0]!.toUpperCase()}${id.slice(1)} Test`,
        company: 'Acme',
        email: `${id}@acme.test`,
        timezone: 'Europe/London',
        ...patch,
      },
    },
    ...(letters
      ? [
          {
            table: 'crm_memberships',
            id: `${id}:l`,
            create: true,
            patch: {
              contact_id: id,
              list_id: 'letters-unbatched',
              posted_on: posted ?? null,
            },
          },
        ]
      : []),
    ...(kind
      ? [
          {
            table: 'crm_memberships',
            id: `${id}:k`,
            create: true,
            patch: { contact_id: id, list_id: 'kind' },
          },
        ]
      : []),
    ...(files
      ? (['email1', 'letter'] as const).map((purpose) => ({
          table: 'crm_files',
          id: `${id}-${purpose}`,
          create: true,
          patch: {
            contact_id: id,
            purpose,
            name: `${purpose}.jpg`,
            mime: 'image/jpeg',
            size: 1,
            path: `${id}/${purpose}.jpg`,
          },
        }))
      : []),
  ]);
}

let count = 0;
export function mail(who: string, patch: Partial<Mail> = {}): Mail {
  count += 1;
  return {
    gmail_id: `g${count}`,
    thread_id: `t-${who}`,
    rfc_id: `<${count}@mail>`,
    from: `Goulielmos <${TK}>`,
    to: [`${who}@acme.test`],
    cc: [],
    subject: 'did you get my letter?',
    body: 'Hi',
    attachments: [],
    at: new Date().toISOString(),
    auto: false,
    failed: [],
    ...patch,
  };
}
export const daysAgo = (days: number) =>
  new Date(Date.now() - days * 86_400_000).toISOString();
export const dayAgo = (days: number) => daysAgo(days).slice(0, 10);
export const inDays = (days: number) =>
  new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
