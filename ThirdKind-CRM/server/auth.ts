import {
  createCipheriv,
  createDecipheriv,
  createHash,
  createHmac,
  randomBytes,
  timingSafeEqual,
} from 'node:crypto';

export const CRM_COOKIE = 'tk_crm';
export const SESSION_SECONDS = 60 * 60 * 24 * 14;

function secrets(): { password: string; secret: string } | null {
  const password = process.env.CRM_PASSWORD?.trim();
  const secret = process.env.CRM_SECRET?.trim();
  return password && secret && secret.length >= 32
    ? { password, secret }
    : null;
}

export function isCrmConfigured(): boolean {
  return secrets() !== null;
}

export function same(a: string, b: string): boolean {
  const digest = (value: string) => createHash('sha256').update(value).digest();
  return timingSafeEqual(digest(a), digest(b));
}

export function checkPassword(password: string): boolean {
  const found = secrets();
  return found !== null && same(password, found.password);
}

function sign(text: string): string {
  const found = secrets();
  if (!found) throw new Error('CRM_PASSWORD and CRM_SECRET are not set');
  // The password is part of the key, so changing it signs everyone out,
  // ChatGPT included.
  return createHmac('sha256', `${found.secret}\n${found.password}`)
    .update(text)
    .digest('base64url');
}

/** A signed, expiring note. `kind` stops one sort being used as another. */
export function seal(kind: string, data: object, seconds: number): string {
  const body = Buffer.from(
    JSON.stringify({ ...data, kind, exp: Date.now() + seconds * 1000 }),
  ).toString('base64url');
  return `${body}.${sign(body)}`;
}

export function unseal<T>(
  kind: string,
  token: string | null | undefined,
): T | null {
  const [body, signature] = (token ?? '').split('.');
  if (!body || !signature || !secrets() || !same(signature, sign(body)))
    return null;
  try {
    const data = JSON.parse(Buffer.from(body, 'base64url').toString()) as {
      kind: string;
      exp: number;
    };
    return data.kind === kind && data.exp > Date.now() ? (data as T) : null;
  } catch {
    return null;
  }
}

export function isSignedIn(cookie: string | undefined): boolean {
  return unseal('session', cookie) !== null;
}

function cipherKey(): Buffer {
  const found = secrets();
  if (!found) throw new Error('CRM_SECRET is not set');
  return createHash('sha256').update(`mailbox\n${found.secret}`).digest();
}

/** Gmail tokens are encrypted before they reach the database. */
export function encrypt(text: string): string {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', cipherKey(), iv);
  const body = Buffer.concat([cipher.update(text, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64');
}

export function decrypt(text: string): string {
  const raw = Buffer.from(text, 'base64');
  const decipher = createDecipheriv(
    'aes-256-gcm',
    cipherKey(),
    raw.subarray(0, 12),
  );
  decipher.setAuthTag(raw.subarray(12, 28));
  return Buffer.concat([
    decipher.update(raw.subarray(28)),
    decipher.final(),
  ]).toString('utf8');
}
