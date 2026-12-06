/**
 * Username normalization and validation (ADR-0005 §1, ARCHITECTURE §8.2). The server stores and compares only
 * the normalized form, so two inputs that normalize to the same string are the same account.
 *
 * The rule:
 * 1. Trim leading and trailing whitespace (`" Alice "` is `alice`). Whitespace inside is not allowed.
 * 2. Unicode NFKC, then lowercase, then NFKC again (lowercasing can produce non-NFKC output), then trim again
 *    (NFKC can expand a character into leading whitespace, e.g. `゛` → space + combining mark). The steps repeat
 *    until the string stops changing, so normalization is idempotent. NFKC folds compatibility look-alikes
 *    into one form: fullwidth `ＡＬＩＣＥ`, ligatures and superscripts become plain `alice`, so they cannot be
 *    registered as separate, confusable accounts.
 * 3. The result may contain only `a–z`, `0–9`, `.`, `_` and `-`. Anything else is rejected, which removes
 *    every cross-script homoglyph (Cyrillic `а`, Greek `ο`), invisible character (zero-width joiner, soft
 *    hyphen) and whitespace at once.
 * 4. 3 to 32 characters (after normalization; every allowed character is one byte).
 * 5. It starts and ends with a letter or digit and never has two separators (`.`, `_`, `-`) in a row, so names
 *    like `alice.`, `.alice` or `al__ice` (easily misread as `alice` or `al_ice`) are rejected.
 * 6. A short list of reserved names that could impersonate the service is rejected.
 */

export const USERNAME_MIN_LENGTH = 3;
export const USERNAME_MAX_LENGTH = 32;

/** Longest raw input accepted before normalization, to bound the cost of NFKC on hostile input. */
export const USERNAME_MAX_INPUT_LENGTH = 128;

/** Names that could pass for the service or its operators. Compared after normalization. */
export const RESERVED_USERNAMES: ReadonlySet<string> = new Set([
  'admin',
  'administrator',
  'castiron',
  'help',
  'moderator',
  'null',
  'operator',
  'root',
  'security',
  'staff',
  'support',
  'system',
  'undefined',
]);

export type UsernameError =
  'empty' | 'too_short' | 'too_long' | 'invalid_characters' | 'invalid_separators' | 'reserved';

export type UsernameResult = { ok: true; username: string } | { ok: false; reason: UsernameError };

const ALLOWED_RE = /^[a-z0-9._-]+$/;
const SHAPE_RE = /^[a-z0-9](?:[a-z0-9]|[._-](?=[a-z0-9]))*$/;

/** Applies steps 1–2 of the rule without validating. Use {@link checkUsername} to accept a username. */
export function normalizeUsername(input: string): string {
  let current = input;
  // Each pass is NFKC/lowercase/trim; real input settles in one or two passes. The bound keeps hostile input cheap.
  for (let pass = 0; pass < 4; pass++) {
    const next = current.trim().normalize('NFKC').toLowerCase().normalize('NFKC').trim();
    if (next === current) break;
    current = next;
  }
  return current;
}

/** Normalizes and validates a username; `username` in the result is the form to store and compare. */
export function checkUsername(input: string): UsernameResult {
  if (input.length > USERNAME_MAX_INPUT_LENGTH) return { ok: false, reason: 'too_long' };
  const username = normalizeUsername(input);
  if (username.length === 0) return { ok: false, reason: 'empty' };
  if (!ALLOWED_RE.test(username)) return { ok: false, reason: 'invalid_characters' };
  if (username.length < USERNAME_MIN_LENGTH) return { ok: false, reason: 'too_short' };
  if (username.length > USERNAME_MAX_LENGTH) return { ok: false, reason: 'too_long' };
  if (!SHAPE_RE.test(username)) return { ok: false, reason: 'invalid_separators' };
  if (RESERVED_USERNAMES.has(username)) return { ok: false, reason: 'reserved' };
  return { ok: true, username };
}
