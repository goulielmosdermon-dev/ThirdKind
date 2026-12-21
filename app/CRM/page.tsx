import { cookies } from 'next/headers';

import {
  CRM_COOKIE,
  isCrmConfigured,
  isSignedIn,
  unseal,
} from '@/ThirdKind-CRM/server/auth';
import { getDb } from '@/ThirdKind-CRM/server/db';
import { CrmError } from '@/ThirdKind-CRM/server/errors';
import { loadState } from '@/ThirdKind-CRM/server/state';
import { CrmApp } from '@/ThirdKind-CRM/ui/CrmApp';
import { Allow, Gate, Notice } from '@/ThirdKind-CRM/ui/Gate';

import type { Asked } from '@/ThirdKind-CRM/server/oauth';
import type { Metadata } from 'next';

// Private correspondence: never prerendered, never cached, never indexed.
export const dynamic = 'force-dynamic';

export const metadata: Metadata = {
  title: 'CRM · Third Kind',
  robots: { index: false, follow: false },
};

export default async function CrmPage({
  searchParams,
}: {
  searchParams: Promise<Record<string, string | undefined>>;
}) {
  const query = await searchParams;
  if (!isCrmConfigured())
    return (
      <Notice title="CRM">
        <p>Set CRM_PASSWORD and CRM_SECRET in the environment, then reload.</p>
      </Notice>
    );
  const allow = query.allow;
  if (!isSignedIn((await cookies()).get(CRM_COOKIE)?.value))
    return (
      <Gate
        next={
          allow
            ? `/CRM?allow=${encodeURIComponent(allow)}`
            : (query.next ?? '/CRM')
        }
        wrong={Boolean(query.wrong)}
        locked={Boolean(query.locked)}
      />
    );
  if (allow) {
    const asked = unseal<Asked>('asked', allow);
    if (!asked)
      return (
        <Notice title="Connect ChatGPT">
          <p>That request has expired. Start again from ChatGPT.</p>
        </Notice>
      );
    const host = new URL(asked.redirect).hostname;
    return (
      <Allow
        asked={allow}
        where={host === 'chatgpt.com' ? 'ChatGPT' : 'An app on this computer'}
      />
    );
  }
  let state;
  try {
    state = await loadState(await getDb());
  } catch (error) {
    return (
      <Notice title="CRM">
        <p>
          {error instanceof CrmError
            ? error.message
            : 'The database did not answer.'}
        </p>
        <p>The steps are in ThirdKind-CRM/README.md.</p>
      </Notice>
    );
  }
  return (
    <CrmApp
      initial={state}
      place={query.list}
      message={
        query.gmail === 'connected'
          ? 'Gmail connected. Press Sync email.'
          : undefined
      }
    />
  );
}
