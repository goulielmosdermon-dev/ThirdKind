import { cookies } from 'next/headers';

import { isTemplate } from '@/ThirdKind-CRM/core/letters';
import { listLetters, readLetter } from '@/ThirdKind-CRM/server/actions';
import { CRM_COOKIE, isSignedIn } from '@/ThirdKind-CRM/server/auth';
import { getDb } from '@/ThirdKind-CRM/server/db';
import { Gate } from '@/ThirdKind-CRM/ui/Gate';
import { WritePage } from '@/ThirdKind-CRM/ui/WritePage';

import type { Contact, List } from '@/ThirdKind-CRM/core/types';
import type { Metadata } from 'next';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'Letters · Third Kind',
  robots: { index: false, follow: false },
};

export default async function WriteLetterPage({
  searchParams,
}: {
  searchParams: Promise<{ letter?: string; folder?: string }>;
}) {
  const asked = await searchParams;
  if (!isSignedIn((await cookies()).get(CRM_COOKIE)?.value))
    return <Gate next="/CRM/write" wrong={false} locked={false} />;
  const db = await getDb();
  const [letters, contacts, lists] = await Promise.all([
    listLetters(db),
    db.select<Contact>('crm_contacts'),
    db.select<List>('crm_lists'),
  ]);
  const first =
    letters.find((one) => one.id === asked.letter) ??
    (asked.folder
      ? letters.find((one) => one.contact_id && one.list_id === asked.folder)
      : undefined) ??
    letters.find(isTemplate);
  return (
    <WritePage
      initial={letters}
      first={first ? await readLetter(db, first.id) : null}
      people={contacts
        .filter(
          (one) => !one.removed_at && !one.labels.includes('do_not_contact'),
        )
        .map(({ id, name, company }) => ({ id, name, company }))
        .sort((a, b) =>
          (a.company || a.name).localeCompare(b.company || b.name),
        )}
      lists={lists
        .sort((a, b) => a.position - b.position)
        .map(({ id, name, section }) => ({ id, name, section }))}
    />
  );
}
