// Docs: docs/integrations/forge.md
import { describe, it, expect, vi } from 'vitest';
import { ForgeClient } from '../src/forge.js';

interface Call {
  url: string;
  method: string;
  headers: Record<string, string>;
  body?: string;
}

/** A fake fetch that records calls and returns a canned Response. */
function fakeFetch(response: Response) {
  const calls: Call[] = [];
  const impl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({
      url: String(url),
      method: init?.method ?? 'GET',
      headers: (init?.headers ?? {}) as Record<string, string>,
      body: init?.body as string | undefined,
    });
    return response;
  });
  return { impl: impl as unknown as typeof fetch, calls };
}

const BASE = 'https://forge.laravel.com/api/v1';

describe('ForgeClient', () => {
  it('requires a token', () => {
    expect(() => new ForgeClient({ token: '' })).toThrow(/token is required/);
  });

  it('getEnv GETs the env endpoint with a Bearer token and returns the body text', async () => {
    const { impl, calls } = fakeFetch(new Response('APP_NAME=Acme\nMAIL_MAILER=log\n', { status: 200 }));
    const client = new ForgeClient({ token: 'tok_123', fetchImpl: impl });

    const env = await client.getEnv(12, 34);

    expect(env).toBe('APP_NAME=Acme\nMAIL_MAILER=log\n');
    expect(calls).toHaveLength(1);
    expect(calls[0].method).toBe('GET');
    expect(calls[0].url).toBe(`${BASE}/servers/12/sites/34/env`);
    expect(calls[0].headers.Authorization).toBe('Bearer tok_123');
    expect(calls[0].body).toBeUndefined();
  });

  it('putEnv PUTs the whole file as JSON { content }', async () => {
    const { impl, calls } = fakeFetch(new Response('', { status: 200 }));
    const client = new ForgeClient({ token: 'tok_123', fetchImpl: impl });

    await client.putEnv('12', '34', 'MAIL_MAILER=smtp\n');

    expect(calls[0].method).toBe('PUT');
    expect(calls[0].url).toBe(`${BASE}/servers/12/sites/34/env`);
    expect(calls[0].headers['Content-Type']).toBe('application/json');
    expect(JSON.parse(calls[0].body!)).toEqual({ content: 'MAIL_MAILER=smtp\n' });
  });

  it('getDeployScript / putDeployScript hit the deployment/script endpoint', async () => {
    const get = fakeFetch(new Response('cd /home/forge/site\ngit pull\n', { status: 200 }));
    const getClient = new ForgeClient({ token: 't', fetchImpl: get.impl });
    expect(await getClient.getDeployScript(1, 2)).toContain('git pull');
    expect(get.calls[0].url).toBe(`${BASE}/servers/1/sites/2/deployment/script`);

    const put = fakeFetch(new Response('', { status: 200 }));
    const putClient = new ForgeClient({ token: 't', fetchImpl: put.impl });
    await putClient.putDeployScript(1, 2, 'composer install\n');
    expect(put.calls[0].method).toBe('PUT');
    expect(JSON.parse(put.calls[0].body!)).toEqual({ content: 'composer install\n' });
  });

  it('throws a descriptive error on a non-2xx response (status + body)', async () => {
    const { impl } = fakeFetch(new Response('{"message":"Unauthenticated."}', { status: 401, statusText: 'Unauthorized' }));
    const client = new ForgeClient({ token: 'bad', fetchImpl: impl });
    await expect(client.getEnv(1, 2)).rejects.toThrow(/401.*Unauthenticated/s);
  });

  it('url-encodes ids', async () => {
    const { impl, calls } = fakeFetch(new Response('', { status: 200 }));
    const client = new ForgeClient({ token: 't', fetchImpl: impl });
    await client.getEnv('a/b', 'c d');
    expect(calls[0].url).toBe(`${BASE}/servers/a%2Fb/sites/c%20d/env`);
  });
});
