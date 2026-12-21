import { createHash } from 'node:crypto';

import { same, seal, unseal } from './auth';

/*
  Enough of OAuth 2.1 for ChatGPT to connect: it registers itself, the owner
  signs in and allows it, and it trades a one-minute code (with PKCE) for
  tokens. Every value is signed, so there is nothing to keep in a table; changing
  CRM_PASSWORD or CRM_SECRET ends every connection at once.
*/

const ACCESS_SECONDS = 60 * 60;
const REFRESH_SECONDS = 60 * 60 * 24 * 60;
const CLIENT_SECONDS = 60 * 60 * 24 * 365 * 5;

export function resourceOf(origin: string) {
  return `${origin}/CRM/api/mcp`;
}

/** Only ChatGPT's own addresses, or a Codex app waiting on this computer. */
export function allowedRedirect(address: string): boolean {
  let url: URL;
  try {
    url = new URL(address);
  } catch {
    return false;
  }
  if (url.username || url.password || url.hash) return false;
  if (url.protocol === 'https:' && url.host === 'chatgpt.com')
    return (
      url.pathname === '/connector_platform_oauth_redirect' ||
      /^\/connector\/oauth\/[\w-]+$/.test(url.pathname)
    );
  return (
    url.protocol === 'http:' &&
    ['127.0.0.1', 'localhost', '[::1]'].includes(url.hostname)
  );
}

export function metadata(path: string, origin: string): object | null {
  if (path.startsWith('oauth-protected-resource'))
    return {
      resource: resourceOf(origin),
      authorization_servers: [origin],
      bearer_methods_supported: ['header'],
      scopes_supported: ['crm'],
    };
  if (path === 'oauth-authorization-server')
    return {
      issuer: origin,
      authorization_endpoint: `${origin}/CRM/api/oauth/authorize`,
      token_endpoint: `${origin}/CRM/api/oauth/token`,
      registration_endpoint: `${origin}/CRM/api/oauth/register`,
      authorization_response_iss_parameter_supported: true,
      response_types_supported: ['code'],
      grant_types_supported: ['authorization_code', 'refresh_token'],
      token_endpoint_auth_methods_supported: ['none'],
      code_challenge_methods_supported: ['S256'],
      scopes_supported: ['crm'],
    };
  return null;
}

type Client = { redirects: string[] };

export function register(input: {
  redirect_uris?: unknown;
  client_name?: unknown;
}): object | null {
  const redirects = Array.isArray(input.redirect_uris)
    ? input.redirect_uris.filter(
        (one): one is string => typeof one === 'string',
      )
    : [];
  if (
    !redirects.length ||
    redirects.length > 5 ||
    !redirects.every(allowedRedirect)
  )
    return null;
  return {
    client_id: seal('client', { redirects }, CLIENT_SECONDS),
    client_id_issued_at: Math.floor(Date.now() / 1000),
    redirect_uris: redirects,
    token_endpoint_auth_method: 'none',
    grant_types: ['authorization_code', 'refresh_token'],
    response_types: ['code'],
    client_name:
      typeof input.client_name === 'string'
        ? input.client_name.slice(0, 100)
        : 'ChatGPT',
  };
}

function sameRedirect(registered: string, asked: string): boolean {
  if (registered === asked) return true;
  const [a, b] = [new URL(registered), new URL(asked)];
  // An app on this computer picks its port at the last moment (RFC 8252).
  return (
    a.protocol === 'http:' &&
    a.hostname === b.hostname &&
    a.protocol === b.protocol &&
    a.pathname === b.pathname
  );
}

export type Asked = {
  client: string;
  redirect: string;
  challenge: string;
  state: string;
};

export function readRequest(
  query: URLSearchParams,
  origin: string,
): Asked | null {
  const client = query.get('client_id') ?? '';
  const redirect = query.get('redirect_uri') ?? '';
  const found = unseal<Client>('client', client);
  if (
    !found ||
    !allowedRedirect(redirect) ||
    !found.redirects.some((one) => sameRedirect(one, redirect))
  )
    return null;
  const challenge = query.get('code_challenge') ?? '';
  const resource = query.get('resource');
  if (
    query.get('response_type') !== 'code' ||
    query.get('code_challenge_method') !== 'S256' ||
    !/^[\w-]{43}$/.test(challenge) ||
    (resource && resource !== resourceOf(origin))
  )
    return null;
  return { client, redirect, challenge, state: query.get('state') ?? '' };
}

export function answerUrl(
  asked: Asked,
  origin: string,
  allowed: boolean,
): string {
  const url = new URL(asked.redirect);
  if (allowed)
    url.searchParams.set(
      'code',
      seal(
        'code',
        {
          client: asked.client,
          redirect: asked.redirect,
          challenge: asked.challenge,
        },
        60,
      ),
    );
  else url.searchParams.set('error', 'access_denied');
  if (asked.state) url.searchParams.set('state', asked.state);
  url.searchParams.set('iss', origin);
  return url.href;
}

function issue(client: string, origin: string) {
  const audience = resourceOf(origin);
  return {
    access_token: seal('access', { audience }, ACCESS_SECONDS),
    token_type: 'Bearer',
    expires_in: ACCESS_SECONDS,
    refresh_token: seal('refresh', { client, audience }, REFRESH_SECONDS),
    scope: 'crm',
  };
}

export function exchange(form: URLSearchParams, origin: string): object | null {
  const client = form.get('client_id') ?? '';
  if (!unseal<Client>('client', client)) return null;
  const resource = form.get('resource');
  if (resource && resource !== resourceOf(origin)) return null;
  if (form.get('grant_type') === 'authorization_code') {
    const code = unseal<{
      client: string;
      redirect: string;
      challenge: string;
    }>('code', form.get('code'));
    const proof = createHash('sha256')
      .update(form.get('code_verifier') ?? '')
      .digest('base64url');
    if (
      !code ||
      code.client !== client ||
      code.redirect !== form.get('redirect_uri') ||
      !same(code.challenge, proof)
    )
      return null;
    return issue(client, origin);
  }
  if (form.get('grant_type') === 'refresh_token') {
    const refresh = unseal<{ client: string; audience: string }>(
      'refresh',
      form.get('refresh_token'),
    );
    if (
      !refresh ||
      refresh.client !== client ||
      refresh.audience !== resourceOf(origin)
    )
      return null;
    return issue(client, origin);
  }
  return null;
}

export function mayUseMcp(header: string | null, origin: string): boolean {
  const token = /^Bearer (.+)$/i.exec(header ?? '')?.[1];
  if (!token) return false;
  const fixed = process.env.CRM_API_TOKEN?.trim();
  if (fixed && fixed.length >= 32 && same(token, fixed)) return true;
  return (
    unseal<{ audience: string }>('access', token)?.audience ===
    resourceOf(origin)
  );
}
