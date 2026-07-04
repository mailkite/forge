// Docs: docs/integrations/forge.md
//
// A thin wrapper over the Laravel Forge API (https://forge.laravel.com/api-documentation).
// Forge is the cleanest of the three panels: it exposes the site's whole `.env` and deploy
// script as plain text over GET/PUT, so the glue is a GET → splice → PUT round-trip.

/** Injectable fetch — defaults to the Node ≥18 built-in global (no axios). */
export type FetchLike = typeof fetch;

export interface ForgeClientOptions {
  /** Personal access token from forge.laravel.com/user-profile/api (sent as `Bearer`). */
  token: string;
  /** Override the API base (testing only). */
  baseUrl?: string;
  /** Inject a fetch implementation (testing only). */
  fetchImpl?: FetchLike;
}

const DEFAULT_BASE_URL = 'https://forge.laravel.com/api/v1';

/** Server/site ids are numeric in Forge but accepted as strings on the CLI. */
export type Id = string | number;

export class ForgeClient {
  private readonly token: string;
  private readonly baseUrl: string;
  private readonly fetchImpl: FetchLike;

  constructor(options: ForgeClientOptions) {
    if (!options.token) throw new Error('ForgeClient: a Forge API token is required.');
    this.token = options.token;
    this.baseUrl = (options.baseUrl ?? DEFAULT_BASE_URL).replace(/\/+$/, '');
    this.fetchImpl = options.fetchImpl ?? fetch;
  }

  /** `GET /servers/{server}/sites/{site}/env` — the whole `.env` file as text. */
  getEnv(server: Id, site: Id): Promise<string> {
    return this.text('GET', `/servers/${enc(server)}/sites/${enc(site)}/env`);
  }

  /** `PUT /servers/{server}/sites/{site}/env` — replace the whole `.env` file. */
  async putEnv(server: Id, site: Id, content: string): Promise<void> {
    await this.call('PUT', `/servers/${enc(server)}/sites/${enc(site)}/env`, { content });
  }

  /** `GET /servers/{server}/sites/{site}/deployment/script` — the deploy script as text. */
  getDeployScript(server: Id, site: Id): Promise<string> {
    return this.text('GET', `/servers/${enc(server)}/sites/${enc(site)}/deployment/script`);
  }

  /** `PUT /servers/{server}/sites/{site}/deployment/script` — replace the deploy script. */
  async putDeployScript(server: Id, site: Id, content: string): Promise<void> {
    await this.call('PUT', `/servers/${enc(server)}/sites/${enc(site)}/deployment/script`, { content });
  }

  private async call(method: string, path: string, body?: unknown): Promise<Response> {
    const headers: Record<string, string> = {
      Authorization: `Bearer ${this.token}`,
      Accept: 'application/json',
    };
    let payload: string | undefined;
    if (body !== undefined) {
      headers['Content-Type'] = 'application/json';
      payload = JSON.stringify(body);
    }
    const res = await this.fetchImpl(this.baseUrl + path, { method, headers, body: payload });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      throw new Error(
        `Forge API ${method} ${path} failed: ${res.status} ${res.statusText}${detail ? ` — ${detail}` : ''}`,
      );
    }
    return res;
  }

  private async text(method: string, path: string): Promise<string> {
    return (await this.call(method, path)).text();
  }
}

function enc(v: Id): string {
  return encodeURIComponent(String(v));
}
