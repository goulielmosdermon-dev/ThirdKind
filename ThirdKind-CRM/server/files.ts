import path from 'node:path';

import { localFolder } from './db';
import { CrmError } from './errors';

const BUCKET = 'crm';

function storage() {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, '');
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!url || !key) throw new CrmError('Supabase is not configured.', 503);
  return {
    url: `${url}/storage/v1`,
    headers: { apikey: key, Authorization: `Bearer ${key}` },
  };
}

export function localPath(name: string): string {
  const root = path.resolve(
    /* turbopackIgnore: true */ localFolder() ?? '',
    'files',
  );
  const full = path.resolve(/* turbopackIgnore: true */ root, name);
  if (!localFolder() || !full.startsWith(root + path.sep))
    throw new CrmError('Not found', 404);
  return full;
}

/** A one-time address the browser can upload a photograph straight to. */
export async function uploadUrl(name: string): Promise<string> {
  if (localFolder())
    return `/CRM/api/local-file?path=${encodeURIComponent(name)}`;
  const { url, headers } = storage();
  const response = await fetch(`${url}/object/upload/sign/${BUCKET}/${name}`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: '{}',
  });
  if (!response.ok) throw new CrmError('The file store did not answer.', 502);
  return url + ((await response.json()) as { url: string }).url;
}

export async function downloadUrl(
  name: string,
  seconds = 300,
): Promise<string> {
  if (localFolder())
    return `/CRM/api/local-file?path=${encodeURIComponent(name)}`;
  const { url, headers } = storage();
  const response = await fetch(`${url}/object/sign/${BUCKET}/${name}`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': 'application/json' },
    body: JSON.stringify({ expiresIn: seconds }),
  });
  if (!response.ok) throw new CrmError('That file could not be found.', 404);
  return url + ((await response.json()) as { signedURL: string }).signedURL;
}

export async function getFile(name: string): Promise<Uint8Array<ArrayBuffer>> {
  if (localFolder()) {
    const { readFile } = await import('node:fs/promises');
    return new Uint8Array(
      await readFile(/* turbopackIgnore: true */ localPath(name)),
    );
  }
  const { url, headers } = storage();
  const response = await fetch(`${url}/object/${BUCKET}/${name}`, { headers });
  if (!response.ok) throw new CrmError('That file could not be found.', 404);
  return new Uint8Array(await response.arrayBuffer());
}

export async function putFile(
  name: string,
  data: Uint8Array,
  mime: string,
): Promise<void> {
  if (localFolder()) {
    const { mkdir, writeFile } = await import('node:fs/promises');
    const full = localPath(name);
    await mkdir(path.dirname(full), { recursive: true });
    await writeFile(full, data);
    return;
  }
  const { url, headers } = storage();
  const response = await fetch(`${url}/object/${BUCKET}/${name}`, {
    method: 'POST',
    headers: { ...headers, 'Content-Type': mime, 'x-upsert': 'true' },
    body: data as BodyInit,
  });
  if (!response.ok)
    throw new CrmError(`Upload failed: ${await response.text()}`, 502);
}
