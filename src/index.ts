#!/usr/bin/env node
// Docs: docs/integrations/forge.md
//
// `mailkite-forge` CLI. Wires MailKite email into a Laravel Forge site:
//   GET the site .env → upsert the mail keys → PUT it back; optionally patch the deploy script
//   (native-mailer mode) and create a MailKite inbound webhook route.
import { argv, env, exit } from 'node:process';
import { pathToFileURL } from 'node:url';
import { ForgeClient } from './forge.js';
import { createInboundRoute } from './mailkite.js';
import { diffEnv, parseEnv, upsertEnv, type EnvChange, type EnvMap } from './envfile.js';

const COMPOSER_LINE = 'composer require mailkite/laravel';

interface Options {
  token?: string;
  server?: string;
  site?: string;
  mailkiteKey?: string;
  from?: string;
  mode: 'smtp' | 'api';
  inbound?: string;
  dryRun: boolean;
  help: boolean;
}

const HELP = `mailkite-forge — add MailKite email to a Laravel Forge site.

Usage:
  npx mailkite-forge --server <id> --site <id> --from you@yourdomain.com [options]

Options:
  --token <token>        Forge API token (or FORGE_API_TOKEN env)   forge.laravel.com/user-profile/api
  --server <id>          Forge server id                            (required)
  --site <id>            Forge site id                              (required)
  --mailkite-key <key>   MailKite API key (or MAILKITE_API_KEY env) (required)
  --from <addr>          From address on a verified domain          (required)
  --mode <smtp|api>      smtp = SMTP relay (default), api = native mailkite/laravel mailer
  --inbound <url>        Also create a MailKite inbound webhook route to this URL
  --dry-run              Print the planned changes; make no write calls
  --help                 Show this help

Modes:
  smtp   Universal, zero code change. Sets MAIL_MAILER=smtp + smtp.mailkite.dev relay creds.
  api    Native driver. Sets MAIL_MAILER=mailkite + MAILKITE_API_KEY and appends
         "${COMPOSER_LINE}" to the Forge deploy script if missing.
`;

function parseArgs(argv: string[]): Options {
  const opts: Options = { mode: 'smtp', dryRun: false, help: false };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => {
      const v = argv[++i];
      if (v === undefined) throw new Error(`Missing value for ${arg}`);
      return v;
    };
    switch (arg) {
      case '--token': opts.token = next(); break;
      case '--server': opts.server = next(); break;
      case '--site': opts.site = next(); break;
      case '--mailkite-key': opts.mailkiteKey = next(); break;
      case '--from': opts.from = next(); break;
      case '--mode': {
        const m = next();
        if (m !== 'smtp' && m !== 'api') throw new Error(`--mode must be "smtp" or "api" (got "${m}")`);
        opts.mode = m;
        break;
      }
      case '--inbound': opts.inbound = next(); break;
      case '--dry-run': opts.dryRun = true; break;
      case '--help': case '-h': opts.help = true; break;
      default: throw new Error(`Unknown argument: ${arg}`);
    }
  }
  return opts;
}

/** The domain part of an email address, lower-cased. */
export function domainOf(from: string): string {
  const at = from.lastIndexOf('@');
  if (at < 0 || at === from.length - 1) throw new Error(`--from must be an email address (got "${from}")`);
  return from.slice(at + 1).toLowerCase();
}

/** The mail env keys to upsert for the chosen mode. */
export function mailVars(opts: {
  mode: 'smtp' | 'api';
  from: string;
  key: string;
  fromName: string;
}): EnvMap {
  const common: EnvMap = {
    MAIL_FROM_ADDRESS: opts.from,
    MAIL_FROM_NAME: opts.fromName,
  };
  if (opts.mode === 'smtp') {
    return {
      MAIL_MAILER: 'smtp',
      MAIL_HOST: 'smtp.mailkite.dev',
      MAIL_PORT: '587',
      MAIL_USERNAME: 'apikey',
      MAIL_PASSWORD: opts.key,
      MAIL_ENCRYPTION: 'tls',
      ...common,
    };
  }
  return {
    MAIL_MAILER: 'mailkite',
    MAILKITE_API_KEY: opts.key,
    ...common,
  };
}

function printPlan(changes: EnvChange[]): void {
  for (const c of changes) {
    const mark = c.action === 'add' ? '+' : c.action === 'change' ? '~' : '=';
    const redacted = redact(c.key, c.after);
    if (c.action === 'change') {
      console.log(`  ${mark} ${c.key}: ${redact(c.key, c.before ?? '')} -> ${redacted}`);
    } else {
      console.log(`  ${mark} ${c.key}=${redacted}`);
    }
  }
}

/** Never echo secrets in the plan/summary. */
function redact(key: string, value: string): string {
  if (/KEY|PASSWORD|SECRET|TOKEN/.test(key) && value) return value.slice(0, 6) + '…';
  return value;
}

async function run(argv: string[]): Promise<void> {
  const opts = parseArgs(argv);
  if (opts.help) {
    console.log(HELP);
    return;
  }

  const token = opts.token ?? env.FORGE_API_TOKEN;
  const mailkiteKey = opts.mailkiteKey ?? env.MAILKITE_API_KEY;
  const missing: string[] = [];
  if (!token) missing.push('--token (or FORGE_API_TOKEN)');
  if (!opts.server) missing.push('--server');
  if (!opts.site) missing.push('--site');
  if (!mailkiteKey) missing.push('--mailkite-key (or MAILKITE_API_KEY)');
  if (!opts.from) missing.push('--from');
  if (missing.length) throw new Error(`Missing required option(s): ${missing.join(', ')}\n\n${HELP}`);

  // Non-null: all guarded above.
  const server = opts.server!;
  const site = opts.site!;
  const from = opts.from!;
  const domain = domainOf(from);

  const forge = new ForgeClient({ token: token! });

  console.log(`Fetching .env for Forge server ${server} / site ${site}…`);
  const currentEnv = await forge.getEnv(server, site);
  const parsed = parseEnv(currentEnv);
  const fromName = parsed.APP_NAME || parsed.MAIL_FROM_NAME || domain;

  const vars = mailVars({ mode: opts.mode, from, key: mailkiteKey!, fromName });
  const changes = diffEnv(currentEnv, vars);

  console.log(`\nMode: ${opts.mode}  ·  from: ${from}  ·  domain: ${domain}`);
  console.log(`.env changes (${changes.filter((c) => c.action !== 'unchanged').length} of ${changes.length}):`);
  printPlan(changes);

  const composerNeeded = opts.mode === 'api';
  const routeMatch = `*@${domain}`;

  if (opts.dryRun) {
    if (composerNeeded) {
      console.log(`\nDeploy script: would ensure "${COMPOSER_LINE}" is present.`);
    }
    if (opts.inbound) {
      console.log(`\nInbound route (would create): { match: "${routeMatch}", action: "webhook", destination: "${opts.inbound}" }`);
      console.log('Then upsert MAILKITE_WEBHOOK_SECRET from GET /api/webhooks/secret.');
    }
    console.log('\n(dry run — no changes written)');
    return;
  }

  // --- Write path -----------------------------------------------------------

  // If --inbound, create the route first so its secret goes into the same .env write.
  let webhookSecret: string | undefined;
  if (opts.inbound) {
    console.log(`\nCreating MailKite inbound route ${routeMatch} → ${opts.inbound}…`);
    const result = await createInboundRoute({ apiKey: mailkiteKey!, domain, destination: opts.inbound });
    webhookSecret = result.webhookSecret;
    vars.MAILKITE_WEBHOOK_SECRET = webhookSecret;
  }

  const nextEnv = upsertEnv(currentEnv, vars);
  console.log('Writing .env…');
  await forge.putEnv(server, site, nextEnv);

  if (composerNeeded) {
    const script = await forge.getDeployScript(server, site);
    if (!hasComposerLine(script)) {
      console.log(`Appending "${COMPOSER_LINE}" to the deploy script…`);
      await forge.putDeployScript(server, site, appendComposerLine(script));
    } else {
      console.log('Deploy script already installs mailkite/laravel — leaving it.');
    }
  }

  console.log('\n✓ Done.');
  console.log(`  MailKite ${opts.mode === 'smtp' ? 'SMTP relay' : 'native mailer'} configured for ${from}.`);
  if (opts.inbound) console.log(`  Inbound route ${routeMatch} → ${opts.inbound} created; webhook secret stored.`);
  console.log(`\nnext: verify ${domain}'s DNS in the MailKite dashboard (SPF + DKIM to send; MX to`);
  console.log('receive). Sending, receiving and webhooks stay gated until the domain is verified.');
}

/** True if the deploy script already runs a `composer require mailkite/laravel`. */
export function hasComposerLine(script: string): boolean {
  return /composer\s+require\s+[^\n]*\bmailkite\/laravel\b/.test(script);
}

/** Append the composer line to the deploy script (single trailing newline). */
export function appendComposerLine(script: string): string {
  const base = script.replace(/\s*$/, '');
  return `${base}\n${COMPOSER_LINE}\n`;
}

/** True only when this module is the process entry point (not when imported by a test). */
function isMain(): boolean {
  return Boolean(argv[1]) && import.meta.url === pathToFileURL(argv[1]).href;
}

if (isMain()) {
  run(argv.slice(2)).catch((err: unknown) => {
    console.error(`\nmailkite-forge: ${err instanceof Error ? err.message : String(err)}`);
    exit(1);
  });
}
