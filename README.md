<p align="center">
  <a href="https://mailkite.dev">
    <picture>
      <source media="(prefers-color-scheme: dark)" srcset="https://mailkite.dev/brand/logo-email-dark.png">
      <img src="https://mailkite.dev/brand/logo-email.png" alt="MailKite" height="56">
    </picture>
  </a>
</p>

<h1 align="center">MailKite for Laravel Forge</h1>

<p align="center">
  <b>Add MailKite email to a Forge site in one command</b> — send over a verified domain (SMTP relay or the native Laravel mailer) and receive inbound email as a signed webhook.
  <br>A tiny CLI that reads your site's <code>.env</code> over the <a href="https://forge.laravel.com/api-documentation">Forge API</a>, splices in the mail keys, and writes it back.
</p>

<p align="center">
  <a href="https://mailkite.dev/docs">Docs</a> ·
  <a href="https://mailkite.dev/docs/libraries">Library guide</a> ·
  <a href="https://mailkite.dev">mailkite.dev</a> ·
  <a href="https://mailkite.dev/docs/ai-agents">AI agents</a>
</p>
<p align="center"><a href="https://www.npmjs.com/package/mailkite-forge"><img src="https://img.shields.io/npm/v/mailkite-forge?color=2563eb&label=npm" alt="npm"></a></p>

> **Read-only mirror.** This repo is a generated, release-time mirror of the MailKite monorepo (the private source of truth) — development doesn't happen here. Install from npm and open issues against the [MailKite docs](https://mailkite.dev/docs).

## Quick start

```bash
npx mailkite-forge \
  --token   <forge-api-token> \
  --server  <serverId> --site <siteId> \
  --mailkite-key mk_live_… \
  --from    you@yourdomain.com
```

That fetches the site's `.env` from Forge, upserts the MailKite SMTP-relay keys, and writes it back — no code change, works with any Laravel version. Get a Forge token at [forge.laravel.com/user-profile/api](https://forge.laravel.com/user-profile/api) and a MailKite key in the [dashboard](https://app.mailkite.dev). `--token` also reads `FORGE_API_TOKEN`; `--mailkite-key` also reads `MAILKITE_API_KEY`.

## Options

| Flag | Meaning |
| --- | --- |
| `--token` | Forge API token (or `FORGE_API_TOKEN`). **Required.** |
| `--server` / `--site` | Forge server + site ids. **Required.** |
| `--mailkite-key` | MailKite API key (or `MAILKITE_API_KEY`). **Required.** |
| `--from` | From address on a verified domain; its domain drives the inbound route. **Required.** |
| `--mode smtp\|api` | `smtp` (default) or `api` (native mailer). See below. |
| `--inbound <url>` | Also create a MailKite inbound webhook route to this URL. |
| `--dry-run` | Print the exact `.env` diff + the route that would be created; write nothing. |
| `--help` | Usage. |

## Two mail paths

| | `--mode smtp` (default) | `--mode api` |
| --- | --- | --- |
| **How it sends** | SMTP relay `smtp.mailkite.dev:587` (STARTTLS) | Native `mailkite/laravel` mail driver over the API |
| **`.env` keys set** | `MAIL_MAILER=smtp`, `MAIL_HOST`, `MAIL_PORT=587`, `MAIL_USERNAME=apikey`, `MAIL_PASSWORD=<key>`, `MAIL_ENCRYPTION=tls`, `MAIL_FROM_ADDRESS`, `MAIL_FROM_NAME` | `MAIL_MAILER=mailkite`, `MAILKITE_API_KEY=<key>`, `MAIL_FROM_ADDRESS`, `MAIL_FROM_NAME` |
| **Deploy script** | untouched | ensures `composer require mailkite/laravel` runs (appended if missing) |
| **Code change** | none | none (the driver auto-discovers) |

`MAIL_FROM_NAME` defaults to your site's existing `APP_NAME`, else the from-domain.

## Receive inbound email

Add `--inbound https://yoursite.com/api/inbound` and the CLI also creates a MailKite route
(`match: "*@<your-domain>"`, `action: webhook`, `destination: <url>`) and stores the signing
secret as `MAILKITE_WEBHOOK_SECRET` in the site `.env`. Verify the signature in your Laravel app
with the [`mailkite/laravel`](https://github.com/mailkite/laravel) package.

> **DNS gating.** Sending, receiving and webhooks are gated until the from-domain proves control in
> the [MailKite dashboard](https://app.mailkite.dev) — SPF + DKIM to send, MX to receive. The CLI
> configures everything; delivery starts once the domain verifies.

## All MailKite libraries

Same contract, every language (full list: [https://mailkite.dev/docs/libraries](https://mailkite.dev/docs/libraries)):

| Library | Repo | Distribution |
| --- | --- | --- |
| MailKite for Laravel Forge **(this repo)** | [`forge`](https://github.com/mailkite/forge) | npm |
| MailKite for Laravel | [`laravel`](https://github.com/mailkite/laravel) | Packagist |
| MailKite for PHP | [`mailkite-php`](https://github.com/mailkite/mailkite-php) | Packagist |
| MailKite for Node.js | [`mailkite-node`](https://github.com/mailkite/mailkite-node) | npm |
| MailKite for Python | [`mailkite-python`](https://github.com/mailkite/mailkite-python) | PyPI |
| MailKite for Ruby | [`mailkite-ruby`](https://github.com/mailkite/mailkite-ruby) | RubyGems |
| MailKite for Java | [`mailkite-java`](https://github.com/mailkite/mailkite-java) | Maven Central |
| MailKite for Go | [`mailkite-go`](https://github.com/mailkite/mailkite-go) | Go modules |
| @mailkite/cli | [`mailkite-cli`](https://github.com/mailkite/mailkite-cli) | npm |

## Docs & links

- 📚 **Documentation:** https://mailkite.dev/docs
- 📦 **This library's guide:** https://mailkite.dev/docs/libraries
- 🤖 **AI agents (MCP + inbox agents):** https://mailkite.dev/docs/ai-agents
- 🌐 **Website:** https://mailkite.dev

<sub>MIT licensed. © MailKite.</sub>
