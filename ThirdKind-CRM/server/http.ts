import { randomUUID } from 'node:crypto';

import { ACCOUNTS } from '../core/templates';

import * as actions from './actions';
import {
  CRM_COOKIE,
  SESSION_SECONDS,
  checkPassword,
  isCrmConfigured,
  isSignedIn,
  seal,
  unseal,
} from './auth';
import { getDb, localFolder } from './db';
import { CrmError } from './errors';
import { downloadUrl, localPath, putFile } from './files';
import { connectUrl, finishConnect, readAttachment, syncGmail } from './gmail';
import { handleMcp, parseCursor } from './mcp';
import { answerUrl, exchange, mayUseMcp, readRequest, register } from './oauth';
import { loadState } from './state';

import type { Asked } from './oauth';
import type {
  CrmFile,
  Detail,
  Message,
  Section,
  TaskAction,
} from '../core/types';

const PRIVATE = {
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex',
  'X-Content-Type-Options': 'nosniff',
};

function json(
  data: unknown,
  status = 200,
  headers: Record<string, string> = {},
) {
  return Response.json(data, { status, headers: { ...PRIVATE, ...headers } });
}

function redirect(to: string, headers: Record<string, string> = {}) {
  return new Response(null, {
    status: 303,
    headers: { ...PRIVATE, Location: to, ...headers },
  });
}

export function originOf(request: Request): string {
  const url = new URL(request.url);
  const host =
    request.headers.get('x-forwarded-host') ??
    request.headers.get('host') ??
    url.host;
  const protocol =
    request.headers.get('x-forwarded-proto')?.split(',')[0] ??
    url.protocol.replace(':', '');
  return `${protocol}://${host}`;
}

function cookie(request: Request): string | undefined {
  return request.headers
    .get('cookie')
    ?.split(/;\s*/)
    .find((one) => one.startsWith(`${CRM_COOKIE}=`))
    ?.slice(CRM_COOKIE.length + 1);
}

function sessionCookie(value: string, seconds: number, origin: string) {
  return `${CRM_COOKIE}=${value}; Path=/CRM; HttpOnly; SameSite=Lax; Max-Age=${seconds}${origin.startsWith('https') ? '; Secure' : ''}`;
}

async function signIn(request: Request, origin: string) {
  const form = await request.formData();
  const asked = String(form.get('next') ?? '');
  // Only ever back into the CRM.
  const next =
    /^\/CRM(?:[/?]|$)/.test(asked) && !asked.includes('\\') ? asked : '/CRM';
  const back = (reason: string) =>
    redirect(
      `/CRM?${new URLSearchParams({ [reason]: '1', ...(next !== '/CRM' ? { next } : {}) })}`,
    );
  const db = await getDb();
  const source =
    request.headers.get('x-real-ip') ??
    request.headers.get('x-forwarded-for')?.split(',')[0] ??
    'local';
  const { locked } = await db.rpc<{ locked: boolean }>('crm_attempt', {
    p_source: source,
    p_failed: false,
  });
  if (locked) return back('locked');
  if (!checkPassword(String(form.get('password') ?? ''))) {
    await db.rpc('crm_attempt', { p_source: source, p_failed: true });
    return back('wrong');
  }
  return redirect(next, {
    'Set-Cookie': sessionCookie(
      seal('session', {}, SESSION_SECONDS),
      SESSION_SECONDS,
      origin,
    ),
  });
}

type Input = Record<string, unknown>;
const ids = (value: unknown): string[] => {
  if (!Array.isArray(value) || !value.every((one) => typeof one === 'string'))
    throw new CrmError('Select someone first.');
  return value;
};
const rows = (value: unknown) =>
  Array.isArray(value) ? (value as (Input | null)[]) : [];
const versions = (value: unknown) =>
  rows(value).map((one) => ({ id: str(one?.id), base: Number(one?.base) }));
const str = (value: unknown) => (typeof value === 'string' ? value : '');
const section = (value: unknown): Section => {
  if (value !== 'letters' && value !== 'kind')
    throw new CrmError('Unknown section.');
  return value;
};

/** Everything the website can do, by name. */
async function act(type: string, input: Input): Promise<unknown> {
  const db = await getDb();
  switch (type) {
    case 'updateContacts':
      return actions.updateContacts(
        db,
        'website',
        ids(input.ids),
        input.patch as Input,
      );
    case 'changeLabels':
      return actions.changeLabels(
        db,
        'website',
        ids(input.ids),
        ids(input.add),
        ids(input.remove),
      );
    case 'addContact':
      return actions.addContact(db, 'website', {
        list_id: str(input.list_id),
        position: Number(input.position) || 0,
        name: str(input.name),
        company: str(input.company),
        email: str(input.email),
      });
    case 'addPeople':
      return actions.addPeople(
        db,
        str(input.list_id),
        str(input.tab),
        rows(input.people).map((one) => ({
          id: str(one?.id),
          position: Number(one?.position) || 0,
          patch: (one?.patch ?? {}) as Input,
          fields: (Array.isArray(one?.fields) ? one.fields : []).map(
            (pair: unknown): [string, string] =>
              Array.isArray(pair) ? [str(pair[0]), str(pair[1])] : ['', ''],
          ),
        })),
      );
    case 'addToList':
      return actions.addToList(db, ids(input.ids), str(input.list_id));
    case 'removeFromList':
      return actions.removeFromList(db, ids(input.ids), str(input.list_id));
    case 'setRemoved':
      return actions.setRemoved(
        db,
        ids(input.ids),
        input.removed === true,
        str(input.reason),
      );
    case 'updateMemberships':
      return actions.updateMemberships(
        db,
        'website',
        ids(input.ids),
        input.patch as Parameters<typeof actions.updateMemberships>[3],
      );
    case 'saveDraft':
      return actions.saveDraft(db, {
        contact_id: str(input.contact_id),
        section: section(input.section),
        base: typeof input.base === 'number' ? input.base : null,
        patch: input.patch as Input,
      });
    case 'deleteDraft':
      return actions.deleteDraft(db, str(input.id), Number(input.base));
    case 'prepareLetterDrafts':
      return actions.prepareLetterDrafts(db, 'website', ids(input.ids));
    case 'approve':
      return actions.approve(
        db,
        input.items as Parameters<typeof actions.approve>[1],
      );
    case 'unapprove':
      return actions.unapprove(db, str(input.id), Number(input.base));
    case 'resolveUncertain':
      return actions.resolveUncertain(
        db,
        str(input.id),
        input.scheduled === true,
      );
    case 'updateScheduled':
      return actions.updateScheduled(db, str(input.id), {
        at: str(input.at) || undefined,
        cancelled: input.cancelled === true,
      });
    case 'createTask':
      return actions.createTask(db, input.action as TaskAction, ids(input.ids));
    case 'cancelTask':
      return actions.setTask(db, 'website', str(input.id), 'cancelled');
    case 'weeklyReview':
      return actions.weeklyReview(db);
    case 'createBatch':
      return actions.createBatch(db, str(input.name));
    case 'updateList':
      return actions.updateList(db, str(input.id), {
        name: str(input.name),
        rows: Number(input.rows) || undefined,
      });
    case 'deleteList':
      return actions.deleteList(db, str(input.id));
    case 'saveLabel':
      return actions.saveLabel(
        db,
        input as { id?: string; name?: string; color?: string },
      );
    case 'deleteLabel':
      return actions.deleteLabel(db, str(input.id));
    case 'setInterval':
      return actions.setInterval(db, Number(input.months));
    case 'startLetterImage':
      return actions.startLetterImage(str(input.type));
    case 'approveLetter':
      return actions.approveLetter(db, {
        id: str(input.id),
        list_id: str(input.list_id),
      });
    case 'deleteLetters':
      return actions.deleteLetters(db, versions(input.letters));
    case 'addLogos':
      return actions.addLogos(db, {
        list_id: str(input.list_id),
        files: rows(input.files).map((one) => ({
          name: str(one?.name),
          svg: str(one?.svg),
        })),
      });
    case 'deleteLogos':
      return actions.deleteLogos(db, versions(input.logos));
    case 'saveLetter':
      return actions.saveLetter(
        db,
        input as Parameters<typeof actions.saveLetter>[1],
      );
    case 'startUpload':
      return actions.startUpload(db, {
        contact_id: str(input.contact_id),
        name: str(input.name),
        size: Number(input.size),
      });
    case 'addFile':
      return actions.addFile(
        db,
        'website',
        input as Parameters<typeof actions.addFile>[2],
      );
    case 'updateFile':
      return actions.updateFile(
        db,
        str(input.id),
        input.purpose === null ? null : str(input.purpose),
      );
    case 'undo':
      return actions.stepHistory(db, false);
    case 'redo':
      return actions.stepHistory(db, true);
    case 'sync':
      return syncGmail(db, parseCursor(input.cursor));
    default:
      throw new CrmError('Unknown action.', 404);
  }
}

async function oauth(
  request: Request,
  step: string,
  origin: string,
): Promise<Response> {
  const url = new URL(request.url);
  if (step === 'register' && request.method === 'POST') {
    const client = register((await request.json()) as object);
    return client
      ? json(client, 201)
      : json({ error: 'invalid_redirect_uri' }, 400);
  }
  if (step === 'token' && request.method === 'POST') {
    const tokens = exchange(new URLSearchParams(await request.text()), origin);
    return tokens ? json(tokens) : json({ error: 'invalid_grant' }, 400);
  }
  if (step === 'authorize' && request.method === 'GET') {
    const asked = readRequest(url.searchParams, origin);
    if (!asked) return json({ error: 'invalid_request' }, 400);
    // The page shows who is asking; the signed note is what the answer trusts.
    return redirect(`/CRM?allow=${seal('asked', asked, 600)}`);
  }
  if (step === 'authorize' && request.method === 'POST') {
    if (
      !isSignedIn(cookie(request)) ||
      request.headers.get('origin') !== origin
    )
      return json({ error: 'access_denied' }, 403);
    const form = await request.formData();
    const asked = unseal<Asked>('asked', String(form.get('asked') ?? ''));
    if (!asked) return json({ error: 'invalid_request' }, 400);
    return redirect(answerUrl(asked, origin, form.get('answer') === 'allow'));
  }
  return json({ error: 'not_found' }, 404);
}

async function mcp(request: Request, origin: string): Promise<Response> {
  if (!mayUseMcp(request.headers.get('authorization'), origin))
    return json({ error: 'unauthorized' }, 401, {
      'WWW-Authenticate': `Bearer resource_metadata="${origin}/.well-known/oauth-protected-resource/CRM/api/mcp", scope="crm"`,
    });
  if (request.method !== 'POST')
    return json({ error: 'method_not_allowed' }, 405, { Allow: 'POST' });
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return json(
      {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32700, message: 'Parse error' },
      },
      400,
    );
  }
  if (!body || typeof body !== 'object' || Array.isArray(body))
    return json(
      {
        jsonrpc: '2.0',
        id: null,
        error: { code: -32600, message: 'Invalid request' },
      },
      400,
    );
  const answer = await handleMcp(getDb, body, origin);
  return answer
    ? json(answer)
    : new Response(null, { status: 202, headers: PRIVATE });
}

/** Photographs may be shown in the page; anything else is only ever downloaded. */
function fileHeaders(name: string, mime: string) {
  const safe = /^(image\/(jpeg|png|gif|webp|heic)|application\/pdf)$/.test(
    mime,
  );
  return {
    ...PRIVATE,
    'Content-Type': safe ? mime : 'application/octet-stream',
    'Content-Disposition': `${safe ? 'inline' : 'attachment'}; filename*=UTF-8''${encodeURIComponent(name)}`,
  };
}

async function get(
  request: Request,
  name: string,
  origin: string,
): Promise<Response> {
  const query = new URL(request.url).searchParams;
  const db = await getDb();
  switch (name) {
    case 'state':
      return json(await loadState(db));
    case 'timeline': {
      const rows = await db.select<Message>('crm_messages', {
        contact_id: query.get('contact') ?? '',
      });
      return json(rows);
    }
    case 'details': {
      const rows = await db.select<Detail>('crm_details', {
        contact_id: query.get('contact') ?? '',
      });
      return json(rows.sort((a, b) => a.position - b.position));
    }
    case 'letters':
      return json(await actions.listLetters(db));
    case 'letter-pages':
      return json(await actions.letterPages(db, query.get('list') ?? ''));
    case 'letter-image': {
      const name = query.get('name') ?? '';
      return /^[0-9a-f-]{36}\.(jpg|png)$/.test(name)
        ? redirect(await downloadUrl(`letters/${name}`))
        : json({ error: 'Not found' }, 404);
    }
    case 'logo':
      return new Response(await actions.readLogo(query.get('id') ?? ''), {
        headers: {
          ...PRIVATE,
          'Content-Type': 'image/svg+xml',
          // An SVG can carry scripts. Opened on its own, none may run.
          'Content-Security-Policy':
            "default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; sandbox",
        },
      });
    case 'letter':
      return json(await actions.readLetter(db, query.get('id') ?? ''));
    case 'history': {
      const rows = await db.select<{
        id: number;
        at: string;
        actor: string;
        label: string;
        undone: boolean;
        undoable: boolean;
      }>('crm_history', {}, [
        'id',
        'at',
        'actor',
        'label',
        'undone',
        'undoable',
      ]);
      return json(rows.slice(-200).reverse());
    }
    case 'reports':
      return json(
        (
          await db.select<{ id: string; created_at: string; data: unknown }>(
            'crm_reports',
          )
        )
          .sort((a, b) => b.created_at.localeCompare(a.created_at))
          .slice(0, 20),
      );
    case 'file': {
      const [file] = await db.select<CrmFile>('crm_files', {
        id: query.get('id') ?? '',
      });
      return file
        ? redirect(await downloadUrl(file.path))
        : json({ error: 'Not found' }, 404);
    }
    case 'attachment': {
      const [message] = await db.select<Message>('crm_messages', {
        id: query.get('message') ?? '',
      });
      const found = message?.attachments[Number(query.get('index'))];
      if (found?.file)
        return redirect(`/CRM/api/file?id=${encodeURIComponent(found.file)}`);
      if (!message?.gmail_id || !found?.gmail_attachment)
        return json({ error: 'Not found' }, 404);
      const data = await readAttachment(
        db,
        message.account,
        message.gmail_id,
        found.gmail_attachment,
      );
      return new Response(new Uint8Array(data), {
        headers: fileHeaders(found.name, found.mime ?? ''),
      });
    }
    case 'local-file': {
      const { readFile } = await import('node:fs/promises');
      const data = await readFile(
        /* turbopackIgnore: true */ localPath(query.get('path') ?? ''),
      );
      return new Response(new Uint8Array(data), {
        headers: fileHeaders('photo.jpg', 'image/jpeg'),
      });
    }
    case 'gmail-connect': {
      const account = query.get('account') ?? '';
      if (!ACCOUNTS.includes(account))
        throw new CrmError('That is not one of your mailboxes.');
      const state = seal('gmail', { nonce: randomUUID() }, 600);
      return redirect(
        connectUrl(`${origin}/CRM/api/gmail-callback`, account, state),
      );
    }
    case 'gmail-callback': {
      if (!unseal('gmail', query.get('state')) || !query.get('code'))
        return redirect('/CRM?gmail=cancelled');
      await finishConnect(
        db,
        query.get('code')!,
        `${origin}/CRM/api/gmail-callback`,
      );
      return redirect('/CRM?gmail=connected');
    }
    default:
      return json({ error: 'Not found' }, 404);
  }
}

export async function handle(
  request: Request,
  path: string[],
): Promise<Response> {
  const origin = originOf(request);
  const name = path.join('/');
  try {
    if (!isCrmConfigured())
      throw new CrmError('The CRM is not configured yet.', 503);
    if (name === 'mcp') return await mcp(request, origin);
    if (path[0] === 'oauth') return await oauth(request, path[1] ?? '', origin);
    const fromHere =
      request.method === 'GET' || request.headers.get('origin') === origin;
    if (!fromHere) return json({ error: 'Not allowed' }, 403);
    if (name === 'sign-in' && request.method === 'POST')
      return await signIn(request, origin);
    if (!isSignedIn(cookie(request)))
      return json({ error: 'Signed out. Reload to sign in again.' }, 401);
    if (name === 'sign-out' && request.method === 'POST')
      return redirect('/CRM', { 'Set-Cookie': sessionCookie('', 0, origin) });
    if (name === 'local-file' && request.method === 'PUT' && localFolder()) {
      const file = new URL(request.url).searchParams.get('path') ?? '';
      localPath(file);
      await putFile(file, new Uint8Array(await request.arrayBuffer()), '');
      return json({ ok: true });
    }
    if (path[0] === 'act' && request.method === 'POST')
      return json(
        (await act(path[1] ?? '', (await request.json()) as Input)) ?? {
          ok: true,
        },
      );
    if (request.method === 'GET') return await get(request, name, origin);
    return json({ error: 'Not found' }, 404);
  } catch (error) {
    if (error instanceof CrmError)
      return json({ error: error.message }, error.status);
    console.error('[crm]', name, error);
    return json({ error: 'Something went wrong.' }, 500);
  }
}
