// Docs: docs/integrations/forge.md
//
// Pure, dependency-free .env text manipulation. Laravel Forge (and Ploi) hand us the whole
// site `.env` file as one text blob; we splice our keys in and hand the whole file back. So the
// correctness of the whole recipe rests on upsertEnv() preserving everything it doesn't own —
// comments, blank lines, ordering, and unrelated keys — while updating in place.

/** A parsed `KEY=value` map (values unquoted). Order/comments are NOT preserved here — use it for
 * lookups (e.g. reading `APP_NAME`) and diffing, never for round-tripping the file. */
export type EnvMap = Record<string, string>;

const KEY_LINE = /^(\s*)(?:export\s+)?([A-Za-z_][A-Za-z0-9_]*)\s*=(.*)$/;

/** Parse a `.env` blob into a flat map (last value wins). Comment and blank lines are skipped. */
export function parseEnv(text: string): EnvMap {
  const out: EnvMap = {};
  for (const line of text.split('\n')) {
    if (/^\s*#/.test(line)) continue;
    const m = line.match(KEY_LINE);
    if (m) out[m[2]] = unquote(m[3].trim());
  }
  return out;
}

/**
 * Upsert `vars` into an existing `.env` text blob and return the new text.
 *
 * - Existing keys are updated in place (position, indentation and any `export ` prefix preserved).
 * - Unknown lines — comments, blank lines, unrelated keys — are passed through untouched, in order.
 * - New keys are appended at the end, in the insertion order of `vars`.
 * - A non-empty result always ends in exactly one trailing newline.
 */
export function upsertEnv(existing: string, vars: EnvMap): string {
  const seen = new Set<string>();

  // Split without inventing a phantom trailing empty line; remember whether we had content.
  const body = existing.replace(/\n$/, '');
  const lines = existing === '' ? [] : body.split('\n');

  const out = lines.map((line) => {
    const m = line.match(KEY_LINE);
    if (!m) return line;
    const key = m[2];
    if (!(key in vars) || seen.has(key)) return line;
    seen.add(key);
    const indent = m[1];
    const prefix = /^\s*export\s+/.test(line) ? 'export ' : '';
    return `${indent}${prefix}${key}=${formatValue(vars[key])}`;
  });

  for (const [key, value] of Object.entries(vars)) {
    if (seen.has(key)) continue;
    out.push(`${key}=${formatValue(value)}`);
  }

  const text = out.join('\n');
  return text === '' ? '' : text + '\n';
}

/** One entry of the human-readable plan shown by `--dry-run`. */
export interface EnvChange {
  key: string;
  /** Current value, or `undefined` if the key is not yet present. */
  before?: string;
  after: string;
  action: 'add' | 'change' | 'unchanged';
}

/** Compute what `upsertEnv(existing, vars)` would change — used for the `--dry-run` plan. */
export function diffEnv(existing: string, vars: EnvMap): EnvChange[] {
  const current = parseEnv(existing);
  return Object.entries(vars).map(([key, after]) => {
    const before = key in current ? current[key] : undefined;
    const action = before === undefined ? 'add' : before === after ? 'unchanged' : 'change';
    return { key, before, after, action };
  });
}

/** Quote a value only when a bare form would be mis-parsed (whitespace / `#` / quote chars). */
function formatValue(value: string): string {
  if (value === '') return '';
  if (/^(".*"|'.*')$/.test(value)) return value; // already quoted — leave as-is
  if (/[\s#"'\\]/.test(value)) {
    return '"' + value.replace(/(["\\])/g, '\\$1') + '"';
  }
  return value;
}

/** Strip one layer of matching surrounding quotes (dotenv semantics) for lookups/diffing. */
function unquote(value: string): string {
  if (value.length >= 2 && ((value[0] === '"' && value.endsWith('"')) || (value[0] === "'" && value.endsWith("'")))) {
    return value.slice(1, -1).replace(/\\(["\\])/g, '$1');
  }
  return value;
}
