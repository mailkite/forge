// Docs: docs/integrations/forge.md
//
// createInboundRoute / fetchWebhookSecret go through the real `mailkite` SDK, which uses the
// global fetch. We stub global fetch and assert the SDK made the right authenticated calls —
// no network, but it exercises the true SDK request plumbing (base URL, Bearer auth, JSON body).
import { describe, it, expect, vi, afterEach } from 'vitest';
import { createInboundRoute, fetchWebhookSecret } from '../src/mailkite.js';
import { MailKite } from 'mailkite';

interface Call {
  url: string;
  method: string;
  authorization?: string;
  body?: unknown;
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json' } });
}

/** Stub global fetch with a router keyed on `METHOD path`. */
function stubFetch(routes: Record<string, Response | (() => Response)>) {
  const calls: Call[] = [];
  const impl = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    const u = new URL(String(url));
    const method = init?.method ?? 'GET';
    const headers = new Headers(init?.headers);
    calls.push({
      url: String(url),
      method,
      authorization: headers.get('authorization') ?? undefined,
      body: init?.body ? JSON.parse(init.body as string) : undefined,
    });
    const key = `${method} ${u.pathname}`;
    const route = routes[key];
    if (!route) throw new Error(`unexpected request: ${key}`);
    return typeof route === 'function' ? route() : route;
  });
  vi.stubGlobal('fetch', impl);
  return calls;
}

afterEach(() => vi.unstubAllGlobals());

describe('createInboundRoute', () => {
  it('creates a catch-all webhook route and returns the webhook secret', async () => {
    const calls = stubFetch({
      'POST /api/routes': () => json({ id: 'rte_1', match: '*@acme.dev', action: 'webhook' }),
      'GET /api/webhooks/secret': () => json({ secret: 'whsec_abc123' }),
    });

    const result = await createInboundRoute({
      apiKey: 'mk_live_key',
      domain: 'acme.dev',
      destination: 'https://acme.dev/api/inbound',
    });

    expect(result.webhookSecret).toBe('whsec_abc123');
    expect((result.route as { id: string }).id).toBe('rte_1');

    const post = calls.find((c) => c.method === 'POST')!;
    expect(post.url).toBe('https://api.mailkite.dev/api/routes');
    expect(post.authorization).toBe('Bearer mk_live_key');
    expect(post.body).toEqual({ match: '*@acme.dev', action: 'webhook', destination: 'https://acme.dev/api/inbound' });

    const get = calls.find((c) => c.method === 'GET')!;
    expect(get.url).toBe('https://api.mailkite.dev/api/webhooks/secret');
    expect(get.authorization).toBe('Bearer mk_live_key');
  });
});

describe('fetchWebhookSecret', () => {
  it('reads { secret } from GET /api/webhooks/secret', async () => {
    stubFetch({ 'GET /api/webhooks/secret': () => json({ secret: 'whsec_zzz' }) });
    const mk = new MailKite('mk_live_key');
    expect(await fetchWebhookSecret(mk)).toBe('whsec_zzz');
  });

  it('throws when the secret is missing from the response', async () => {
    stubFetch({ 'GET /api/webhooks/secret': () => json({}) });
    const mk = new MailKite('mk_live_key');
    await expect(fetchWebhookSecret(mk)).rejects.toThrow(/could not read the webhook secret/);
  });
});
