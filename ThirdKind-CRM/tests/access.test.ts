import { createHash } from 'node:crypto';

import { beforeAll, describe, expect, it } from 'vitest';

import { decrypt, encrypt, seal } from '../server/auth';
import { handle } from '../server/http';
import { allowedRedirect, register } from '../server/oauth';

const ORIGIN = 'https://www.example.test';
beforeAll(() => {
  process.env.CRM_PASSWORD = 'correct horse battery';
  process.env.CRM_SECRET = 's'.repeat(40);
  process.env.CRM_API_TOKEN = 't'.repeat(40);
});
const ask = (path: string, init: RequestInit = {}) =>
  handle(
    new Request(`${ORIGIN}/CRM/api/${path}`, {
      ...init,
      headers: {
        host: 'www.example.test',
        'x-forwarded-proto': 'https',
        ...init.headers,
      },
    }),
    path.split('?')[0]!.split('/'),
  );

describe('access', () => {
  it('shows nothing without a session or token', async () => {
    for (const path of ['state', 'timeline?contact=x', 'file?id=x', 'reports'])
      expect((await ask(path)).status).toBe(401);
    expect(
      (await ask('act/undo', { method: 'POST', headers: { origin: ORIGIN } }))
        .status,
    ).toBe(401);
    const mcp = await ask('mcp', { method: 'POST', body: '{}' });
    expect(mcp.status).toBe(401);
    expect(mcp.headers.get('www-authenticate')).toContain(
      '/.well-known/oauth-protected-resource',
    );
  });
  it('refuses a request from another site, even signed in', async () => {
    const cookie = `tk_crm=${seal('session', {}, 60)}`;
    expect(
      (
        await ask('act/undo', {
          method: 'POST',
          headers: { cookie, origin: 'https://evil.test' },
        })
      ).status,
    ).toBe(403);
    expect(
      (await ask('act/undo', { method: 'POST', headers: { cookie } })).status,
    ).toBe(403);
  });
  it('does not take one sort of token for another', async () => {
    const authorization = `Bearer ${seal('session', {}, 60)}`;
    expect(
      (
        await ask('mcp', {
          method: 'POST',
          body: '{}',
          headers: { authorization },
        })
      ).status,
    ).toBe(401);
  });
  it('encrypts mailbox tokens', () => {
    const hidden = encrypt('refresh');
    expect(hidden).not.toContain('refresh');
    expect(decrypt(hidden)).toBe('refresh');
  });
});

describe('connecting ChatGPT', () => {
  it('only ever returns to ChatGPT or this computer', () => {
    expect(
      allowedRedirect('https://chatgpt.com/connector_platform_oauth_redirect'),
    ).toBe(true);
    expect(allowedRedirect('http://127.0.0.1:4321/callback')).toBe(true);
    for (const bad of [
      'https://evil.test/cb',
      'https://chatgpt.com.evil.test/connector_platform_oauth_redirect',
      'https://chatgpt.com/other',
      'javascript:alert(1)',
      'http://localhost.evil.test/',
    ])
      expect(allowedRedirect(bad)).toBe(false);
    expect(register({ redirect_uris: ['https://evil.test/cb'] })).toBeNull();
  });
  it('completes the flow with PKCE and reaches the tools', async () => {
    const redirect_uri =
      'https://chatgpt.com/connector_platform_oauth_redirect';
    const client = (await (
      await ask('oauth/register', {
        method: 'POST',
        body: JSON.stringify({ redirect_uris: [redirect_uri] }),
      })
    ).json()) as { client_id: string };
    const verifier = 'v'.repeat(50);
    const query = new URLSearchParams({
      response_type: 'code',
      client_id: client.client_id,
      redirect_uri,
      state: 'abc',
      code_challenge_method: 'S256',
      code_challenge: createHash('sha256').update(verifier).digest('base64url'),
      resource: `${ORIGIN}/CRM/api/mcp`,
    });
    const page = await ask(`oauth/authorize?${query}`);
    const asked = new URL(
      page.headers.get('location')!,
      ORIGIN,
    ).searchParams.get('allow')!;
    const form = new URLSearchParams({ asked, answer: 'allow' });
    const headers = {
      origin: ORIGIN,
      'content-type': 'application/x-www-form-urlencoded',
    };
    expect(
      (await ask('oauth/authorize', { method: 'POST', body: form, headers }))
        .status,
    ).toBe(403);
    const cookie = `tk_crm=${seal('session', {}, 60)}`;
    const back = new URL(
      (
        await ask('oauth/authorize', {
          method: 'POST',
          body: form,
          headers: { ...headers, cookie },
        })
      ).headers.get('location')!,
    );
    expect(back.searchParams.get('iss')).toBe(ORIGIN);
    expect(back.searchParams.get('state')).toBe('abc');
    const trade = (code_verifier: string) =>
      ask('oauth/token', {
        method: 'POST',
        body: new URLSearchParams({
          grant_type: 'authorization_code',
          client_id: client.client_id,
          redirect_uri,
          code: back.searchParams.get('code')!,
          code_verifier,
        }),
      });
    expect((await trade('wrong')).status).toBe(400);
    const tokens = (await (await trade(verifier)).json()) as {
      access_token: string;
    };
    const list = await ask('mcp', {
      method: 'POST',
      body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
      headers: { authorization: `Bearer ${tokens.access_token}` },
    });
    expect(list.status).toBe(200);
    expect(await list.text()).toContain('claim_schedule');
  });
});
