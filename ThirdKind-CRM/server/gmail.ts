import { dossiers, sequenceOf } from '../core/sequence';
import { ACCOUNTS } from '../core/templates';
import { DAY } from '../core/time';

import { decrypt, encrypt } from './auth';
import { CrmError } from './errors';
import { address, recordMail } from './mail';
import { loadState } from './state';

import type { Db } from './db';
import type { Mail } from './mail';
import type { MessageAttachment } from '../core/types';

/** Reading only. This CRM holds no permission to send, schedule or delete. */
const SCOPE = 'https://www.googleapis.com/auth/gmail.readonly';
const API = 'https://gmail.googleapis.com/gmail/v1/users/me';

function client() {
  const id = process.env.GOOGLE_CLIENT_ID?.trim();
  const secret = process.env.GOOGLE_CLIENT_SECRET?.trim();
  return id && secret ? { id, secret } : null;
}

export function isGmailConfigured(): boolean {
  return client() !== null;
}

export function connectUrl(
  redirect: string,
  account: string,
  state: string,
): string {
  const found = client();
  if (!found) throw new CrmError('Google is not configured yet.', 503);
  return `https://accounts.google.com/o/oauth2/v2/auth?${new URLSearchParams({
    client_id: found.id,
    redirect_uri: redirect,
    response_type: 'code',
    scope: SCOPE,
    access_type: 'offline',
    prompt: 'consent',
    login_hint: account,
    state,
  })}`;
}

async function token(params: Record<string, string>) {
  const found = client();
  if (!found) throw new CrmError('Google is not configured yet.', 503);
  const response = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    body: new URLSearchParams({
      client_id: found.id,
      client_secret: found.secret,
      ...params,
    }),
  });
  const data = (await response.json()) as {
    access_token?: string;
    refresh_token?: string;
    error?: string;
  };
  if (!response.ok || !data.access_token)
    throw new CrmError(
      data.error === 'invalid_grant'
        ? 'Google ended this connection. Connect the mailbox again.'
        : 'Google did not accept the connection.',
      502,
    );
  return data as { access_token: string; refresh_token?: string };
}

async function call<T>(access: string, path: string, attempt = 0): Promise<T> {
  const response = await fetch(`${API}/${path}`, {
    headers: { Authorization: `Bearer ${access}` },
    cache: 'no-store',
  });
  if ((response.status === 429 || response.status >= 500) && attempt < 4) {
    await new Promise((resolve) => setTimeout(resolve, 500 * 2 ** attempt));
    return call(access, path, attempt + 1);
  }
  if (!response.ok)
    throw new CrmError(`Gmail answered ${response.status}.`, 502);
  return (await response.json()) as T;
}

export async function finishConnect(db: Db, code: string, redirect: string) {
  const data = await token({
    grant_type: 'authorization_code',
    code,
    redirect_uri: redirect,
  });
  const profile = await call<{ emailAddress: string }>(
    data.access_token,
    'profile',
  );
  const account = profile.emailAddress.toLowerCase();
  if (!ACCOUNTS.includes(account))
    throw new CrmError(
      'That mailbox is not one of the two this CRM uses.',
      403,
    );
  if (!data.refresh_token)
    throw new CrmError('Google sent no lasting permission. Try again.', 502);
  await db.rpc('crm_account', {
    p_id: account,
    p_patch: { token: encrypt(data.refresh_token), problem: '' },
  });
}

type Part = {
  mimeType?: string;
  filename?: string;
  headers?: { name: string; value: string }[];
  body?: { data?: string; size?: number; attachmentId?: string };
  parts?: Part[];
};
export type GmailMessage = {
  id: string;
  threadId: string;
  labelIds?: string[];
  internalDate: string;
  payload: Part;
};

function decodeHtml(html: string): string {
  const named: Record<string, string> = {
    amp: '&',
    lt: '<',
    gt: '>',
    quot: '"',
    nbsp: ' ',
    apos: "'",
  };
  return html
    .replace(/<(style|script|head)[\s\S]*?<\/\1>/gi, '')
    .replace(/<blockquote[\s\S]*$/i, '')
    .replace(/<br\s*\/?>|<\/(p|div|tr|li|h\d)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&#(x?)([0-9a-f]+);/gi, (_, hex: string, code: string) => {
      const point = parseInt(code, hex ? 16 : 10);
      return point > 0 && point < 0x110000 ? String.fromCodePoint(point) : '';
    })
    .replace(/&(\w+);/g, (all, name: string) => named[name] ?? all)
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}

/** Splits an address header on the commas between people, not inside names. */
export function addresses(header: string): string[] {
  return (header.match(/(?:"(?:\\.|[^"])*"|[^,])+/g) ?? [])
    .map((one) => one.trim())
    .filter(Boolean);
}

export function parseMessage(message: GmailMessage): Mail | null {
  const labels = message.labelIds ?? [];
  if (labels.includes('DRAFT') || labels.includes('SCHEDULED')) return null;
  const header = (name: string) =>
    message.payload.headers?.find((one) => one.name.toLowerCase() === name)
      ?.value ?? '';
  const from = header('from');
  // From us but not in Sent: not yet a message anyone received.
  if (ACCOUNTS.includes(address(from)) && !labels.includes('SENT')) return null;
  let text = '';
  let html = '';
  const attachments: MessageAttachment[] = [];
  const walk = (part: Part) => {
    if (part.filename)
      attachments.push({
        name: part.filename,
        mime: part.mimeType,
        size: part.body?.size,
        gmail_attachment: part.body?.attachmentId,
      });
    else if (part.body?.data) {
      const data = Buffer.from(part.body.data, 'base64url').toString('utf8');
      if (part.mimeType === 'text/plain') text += data;
      else if (part.mimeType === 'text/html') html += data;
    }
    part.parts?.forEach(walk);
  };
  walk(message.payload);
  const submitted = header('auto-submitted').toLowerCase();
  return {
    gmail_id: message.id,
    thread_id: message.threadId,
    rfc_id: header('message-id') || null,
    from,
    to: addresses(header('to')),
    cc: addresses(header('cc')),
    subject: header('subject'),
    body: (text || decodeHtml(html)).replace(/\r\n?/g, '\n').trim(),
    attachments,
    at: new Date(Number(message.internalDate)).toISOString(),
    auto:
      Boolean(submitted && submitted !== 'no') ||
      Boolean(header('x-autoreply') || header('x-autorespond')) ||
      /auto_reply/i.test(header('precedence')),
    failed: addresses(header('x-failed-recipients')),
  };
}

async function each<T, R>(
  items: T[],
  limit: number,
  run: (item: T) => Promise<R>,
) {
  const results: R[] = [];
  for (let i = 0; i < items.length; i += limit)
    results.push(...(await Promise.all(items.slice(i, i + limit).map(run))));
  return results;
}

async function readThreads(access: string, ids: string[]): Promise<Mail[]> {
  const threads = await each(ids, 8, (id) =>
    call<{ messages?: GmailMessage[] }>(
      access,
      `threads/${encodeURIComponent(id)}?format=full`,
    ).catch((error: unknown) => {
      // A thread deleted from Gmail stays in our timeline as it was.
      if (error instanceof CrmError && error.message.includes('404'))
        return { messages: [] };
      throw error;
    }),
  );
  return threads
    .flatMap((thread) => thread.messages ?? [])
    .map(parseMessage)
    .filter((mail): mail is Mail => mail !== null);
}

export type SyncCursor = {
  account: number;
  stage: 'people' | 'threads' | 'bounces';
  index: number;
  page?: string;
};
export type SyncResult = {
  cursor: SyncCursor | null;
  added: number;
  moved: number;
  stopped: number;
  done: number;
  total: number;
  problems: string[];
};

const CHUNK = 12;

/**
 * Reads Gmail for as long as it is given, then hands back where it stopped so
 * the caller can carry on. Nothing is lost if it never does.
 */
export async function syncGmail(
  db: Db,
  start: SyncCursor | null,
  budget = 25_000,
): Promise<SyncResult> {
  if (!isGmailConfigured())
    throw new CrmError('Gmail is not connected yet.', 503);
  const accounts = (
    await db.select<{ id: string; token: string }>('crm_accounts')
  ).filter((one) => one.token);
  if (!accounts.length)
    throw new CrmError('Connect a Gmail account first.', 503);
  const state = await loadState(db);
  const people = state.contacts
    .filter((one) => !one.removed_at && one.email)
    .sort((a, b) => a.id.localeCompare(b.id));
  const chunks = Math.max(1, Math.ceil(people.length / CHUNK));
  const result: SyncResult = {
    cursor: start ?? { account: 0, stage: 'people', index: 0 },
    added: 0,
    moved: 0,
    stopped: 0,
    done: 0,
    total: accounts.length * (chunks + 2),
    problems: [],
  };
  const until = Date.now() + budget;
  let access = '';
  let open = -1;

  while (result.cursor && Date.now() < until) {
    const cursor: SyncCursor = result.cursor;
    const account = accounts[cursor.account];
    if (!account) {
      result.cursor = null;
      break;
    }
    const nextAccount: SyncCursor = {
      account: cursor.account + 1,
      stage: 'people',
      index: 0,
    };
    try {
      if (open !== cursor.account) {
        access = (
          await token({
            grant_type: 'refresh_token',
            refresh_token: decrypt(account.token),
          })
        ).access_token;
        open = cursor.account;
      }
      const began = new Date().toISOString();
      let query = '';
      let chunk: typeof people = [];
      let ids: string[] = [];
      if (cursor.stage === 'threads') {
        // Anyone may answer a letter thread, not only the person written to.
        ids = [...dossiers(state).values()]
          .map((item) => sequenceOf(item))
          .filter((one) => !one.replied && one.thread?.account === account.id)
          .map((one) => one.thread!.id);
        ids = [...new Set(ids)].sort().slice(cursor.index, cursor.index + 40);
      } else {
        if (cursor.stage === 'people') {
          chunk = people.slice(
            cursor.index * CHUNK,
            (cursor.index + 1) * CHUNK,
          );
          const terms = chunk
            .flatMap((one) => [one.email, ...one.other_emails])
            .map((email) => email.trim().replace(/[^\w.+@'-]/g, ''))
            .filter((email) => email.includes('@'))
            .flatMap((email) => [
              `from:${email}`,
              `to:${email}`,
              `cc:${email}`,
            ]);
          const seen = chunk.map((one) => one.synced[account.id]);
          const since = seen.every(Boolean)
            ? (seen as string[]).sort()[0]
            : null;
          query = `{${terms.join(' ')}} -in:drafts${since ? ` after:${Math.floor((Date.parse(since) - DAY) / 1000)}` : ''}`;
          if (!terms.length) query = '';
        } else query = 'from:(mailer-daemon OR postmaster) newer_than:90d';
        if (query) {
          const list = await call<{
            threads?: { id: string }[];
            nextPageToken?: string;
          }>(
            access,
            `threads?${new URLSearchParams({
              q: query,
              maxResults: '40',
              ...(cursor.page ? { pageToken: cursor.page } : {}),
            })}`,
          );
          ids = (list.threads ?? []).map((one) => one.id);
          cursor.page = list.nextPageToken;
        }
      }
      const mails = await readThreads(access, ids);
      if (mails.length) {
        const saved = await recordMail(db, account.id, mails);
        result.added += saved.added;
        result.moved += saved.moved;
        result.stopped += saved.stopped.length;
      }
      if (cursor.page) {
        result.cursor = { ...cursor };
        continue;
      }
      if (cursor.stage === 'people') {
        if (chunk.length)
          await db.rpc('crm_synced', {
            p_ids: chunk.map((one) => one.id),
            p_account: account.id,
            p_at: began,
          });
        result.cursor =
          cursor.index + 1 < chunks
            ? { ...cursor, index: cursor.index + 1 }
            : { account: cursor.account, stage: 'threads', index: 0 };
      } else if (cursor.stage === 'threads') {
        result.cursor =
          ids.length === 40
            ? { ...cursor, index: cursor.index + 40 }
            : { account: cursor.account, stage: 'bounces', index: 0 };
      } else {
        await db.rpc('crm_account', {
          p_id: account.id,
          p_patch: { last_sync: began, problem: '' },
        });
        result.cursor = nextAccount;
      }
    } catch (error) {
      const problem =
        error instanceof CrmError
          ? error.message
          : 'Sync stopped unexpectedly.';
      if (!(error instanceof CrmError)) console.error('[crm] sync:', error);
      await db.rpc('crm_account', { p_id: account.id, p_patch: { problem } });
      result.problems.push(`${account.id}: ${problem}`);
      result.cursor = nextAccount;
    }
  }
  if (result.cursor && !accounts[result.cursor.account]) result.cursor = null;
  const at = result.cursor;
  result.done = at
    ? at.account * (chunks + 2) +
      (at.stage === 'people'
        ? at.index
        : at.stage === 'threads'
          ? chunks
          : chunks + 1)
    : result.total;
  return result;
}

export async function readAttachment(
  db: Db,
  account: string,
  message: string,
  attachment: string,
): Promise<Buffer> {
  const [row] = await db.select<{ token: string }>('crm_accounts', {
    id: account,
  });
  if (!row?.token) throw new CrmError('That mailbox is not connected.', 503);
  const { access_token } = await token({
    grant_type: 'refresh_token',
    refresh_token: decrypt(row.token),
  });
  const data = await call<{ data: string }>(
    access_token,
    `messages/${encodeURIComponent(message)}/attachments/${encodeURIComponent(attachment)}`,
  );
  return Buffer.from(data.data, 'base64url');
}
