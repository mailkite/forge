// Docs: docs/integrations/forge.md
import { describe, it, expect } from 'vitest';
import { upsertEnv, parseEnv, diffEnv } from '../src/envfile.js';

describe('upsertEnv', () => {
  it('appends a new key to existing content', () => {
    const out = upsertEnv('APP_NAME=Acme\n', { MAIL_MAILER: 'smtp' });
    expect(out).toBe('APP_NAME=Acme\nMAIL_MAILER=smtp\n');
  });

  it('replaces an existing key in place, preserving position', () => {
    const input = 'APP_NAME=Acme\nMAIL_MAILER=log\nAPP_ENV=production\n';
    const out = upsertEnv(input, { MAIL_MAILER: 'smtp' });
    expect(out).toBe('APP_NAME=Acme\nMAIL_MAILER=smtp\nAPP_ENV=production\n');
  });

  it('preserves comments, blank lines, and ordering of untouched keys', () => {
    const input = ['# Mail settings', '', 'APP_NAME=Acme', '', '# db', 'DB_HOST=127.0.0.1', ''].join('\n');
    const out = upsertEnv(input, { MAIL_HOST: 'smtp.mailkite.dev' });
    expect(out).toBe(
      ['# Mail settings', '', 'APP_NAME=Acme', '', '# db', 'DB_HOST=127.0.0.1', 'MAIL_HOST=smtp.mailkite.dev', ''].join('\n'),
    );
  });

  it('handles empty input (appends only, no leading blank line)', () => {
    const out = upsertEnv('', { MAIL_MAILER: 'smtp', MAIL_PORT: '587' });
    expect(out).toBe('MAIL_MAILER=smtp\nMAIL_PORT=587\n');
  });

  it('returns empty string when given empty input and no vars', () => {
    expect(upsertEnv('', {})).toBe('');
  });

  it('preserves a value that itself contains "=" on an untouched key', () => {
    const input = 'APP_KEY=base64:ab==cd\nMAIL_MAILER=log\n';
    const out = upsertEnv(input, { MAIL_MAILER: 'smtp' });
    expect(out).toContain('APP_KEY=base64:ab==cd');
  });

  it('writes a value containing "=" without corrupting it', () => {
    const out = upsertEnv('', { MAIL_PASSWORD: 'mk_live_a=b=c' });
    expect(out).toBe('MAIL_PASSWORD=mk_live_a=b=c\n');
    // round-trips: the key is everything before the first "=", value is the rest
    expect(parseEnv(out).MAIL_PASSWORD).toBe('mk_live_a=b=c');
  });

  it('quotes values containing whitespace', () => {
    const out = upsertEnv('', { MAIL_FROM_NAME: 'Acme Corp' });
    expect(out).toBe('MAIL_FROM_NAME="Acme Corp"\n');
    expect(parseEnv(out).MAIL_FROM_NAME).toBe('Acme Corp');
  });

  it('preserves an "export " prefix on a replaced key', () => {
    const out = upsertEnv('export MAIL_MAILER=log\n', { MAIL_MAILER: 'smtp' });
    expect(out).toBe('export MAIL_MAILER=smtp\n');
  });

  it('only replaces the first occurrence of a duplicated key, leaving later lines untouched', () => {
    const out = upsertEnv('MAIL_MAILER=log\nMAIL_MAILER=array\n', { MAIL_MAILER: 'smtp' });
    expect(out).toBe('MAIL_MAILER=smtp\nMAIL_MAILER=array\n');
  });

  it('upserts several keys at once (mix of replace + append)', () => {
    const input = 'APP_NAME=Acme\nMAIL_MAILER=log\n';
    const out = upsertEnv(input, { MAIL_MAILER: 'smtp', MAIL_HOST: 'smtp.mailkite.dev', MAIL_PORT: '587' });
    expect(out).toBe('APP_NAME=Acme\nMAIL_MAILER=smtp\nMAIL_HOST=smtp.mailkite.dev\nMAIL_PORT=587\n');
  });

  it('handles input without a trailing newline', () => {
    const out = upsertEnv('APP_NAME=Acme', { MAIL_MAILER: 'smtp' });
    expect(out).toBe('APP_NAME=Acme\nMAIL_MAILER=smtp\n');
  });
});

describe('parseEnv', () => {
  it('parses keys, skips comments, and unquotes values', () => {
    const map = parseEnv('# c\nAPP_NAME="Acme Corp"\nMAIL_PORT=587\n');
    expect(map).toEqual({ APP_NAME: 'Acme Corp', MAIL_PORT: '587' });
  });
});

describe('diffEnv', () => {
  it('classifies add / change / unchanged', () => {
    const changes = diffEnv('MAIL_MAILER=smtp\nMAIL_PORT=25\n', {
      MAIL_MAILER: 'smtp', // unchanged
      MAIL_PORT: '587', // change
      MAIL_HOST: 'smtp.mailkite.dev', // add
    });
    expect(changes).toEqual([
      { key: 'MAIL_MAILER', before: 'smtp', after: 'smtp', action: 'unchanged' },
      { key: 'MAIL_PORT', before: '25', after: '587', action: 'change' },
      { key: 'MAIL_HOST', before: undefined, after: 'smtp.mailkite.dev', action: 'add' },
    ]);
  });
});
