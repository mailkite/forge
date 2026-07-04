// Docs: docs/integrations/forge.md
//
// The MailKite side of the glue: create the inbound route + read the webhook secret, using the
// published `mailkite` npm SDK (SDK-first, per docs/CODE-SAMPLES.md — no hand-rolled fetch here).
import { MailKite } from 'mailkite';

export interface InboundRouteOptions {
  /** MailKite API key (`mk_live_…`). */
  apiKey: string;
  /** The from-domain the route matches on, e.g. `yourdomain.com`. */
  domain: string;
  /** The webhook URL MailKite delivers inbound mail to (from `--inbound`). */
  destination: string;
  /** Override the MailKite API base (testing only). */
  baseUrl?: string;
}

export interface InboundRouteResult {
  /** The created route object as returned by `POST /api/routes`. */
  route: unknown;
  /** The account webhook signing secret (`whsec_…`) to store as `MAILKITE_WEBHOOK_SECRET`. */
  webhookSecret: string;
}

/**
 * Create a catch-all inbound webhook route for the domain and fetch the webhook signing secret.
 * `match: "*@<domain>"`, `action: "webhook"`, `destination: <url>`.
 */
export async function createInboundRoute(options: InboundRouteOptions): Promise<InboundRouteResult> {
  const mk = new MailKite(options.apiKey, options.baseUrl);
  const route = await mk.createRoute({
    match: `*@${options.domain}`,
    action: 'webhook',
    destination: options.destination,
  });
  const webhookSecret = await fetchWebhookSecret(mk);
  return { route, webhookSecret };
}

/**
 * Read the account webhook signing secret. The `mailkite` SDK has no typed getter for it, so we
 * call the documented REST endpoint (`GET /api/webhooks/secret`) through the SDK's own
 * authenticated `request()` plumbing — Bearer auth against `https://api.mailkite.dev`.
 * Documented response shape: `{ "secret": "whsec_…" }`.
 */
export async function fetchWebhookSecret(mk: MailKite): Promise<string> {
  const res = await mk.request<Record<string, unknown>>('GET', '/api/webhooks/secret');
  const secret = res?.secret ?? res?.webhookSecret ?? res?.value;
  if (typeof secret !== 'string' || secret === '') {
    throw new Error('MailKite: could not read the webhook secret from GET /api/webhooks/secret.');
  }
  return secret;
}
