/**
 * Search and food-name deduplication text normalization (ARCHITECTURE §11.2, B2 spec §1).
 *
 * Both the build-time USDA food deduplicator (`tools/data`) and the client food search worker
 * (`apps/web/src/workers/search.worker.ts`) call `normalizeSearchText` so index terms, queries
 * and deduplication keys follow the exact same canonicalization rule:
 *
 * 1. Unicode NFKD compatibility decomposition (splits base letters from combining diacritics,
 *    expands typographic ligatures such as `ﬁ` → `fi`, normalizes fullwidth characters and
 *    vulgar fractions such as `½` → `1⁄2`).
 * 2. Strip all Unicode combining marks (`\p{M}+`).
 * 3. Lowercase (`.toLowerCase()`).
 * 4. Fold Latin stroke and ligature letters not decomposed by NFKD (`ß` → `ss`, `æ` → `ae`,
 *    `œ` → `oe`, `ø` → `o`, `ł` → `l`, `đ` → `d`, `ð` → `d`, `þ` → `th`).
 * 5. Remove intra-word apostrophes (`'`, `'`, `'`, `ʼ` between two letters/digits) so
 *    `"McDonald's"`, `"McDonald’s"` and `"McDonalds"` collapse to `"mcdonalds"` without leaving
 *    isolated `"s"` tokens.
 * 6. Collapse every remaining run of non-alphanumeric characters (`[^\p{L}\p{N}]+`) to a single
 *    ASCII space `' '` and trim leading and trailing spaces.
 *
 * The transformation is deterministic and idempotent:
 * `normalizeSearchText(normalizeSearchText(s)) === normalizeSearchText(s)`.
 */

const LATIN_FOLDS: Readonly<Record<string, string>> = {
  ß: 'ss',
  æ: 'ae',
  œ: 'oe',
  ø: 'o',
  ł: 'l',
  đ: 'd',
  ð: 'd',
  þ: 'th',
};

const COMBINING_MARKS_RE = /\p{M}+/gu;
const LATIN_FOLD_RE = /[ßæœøłđðþ]/g;
const INTRA_WORD_APOSTROPHE_RE = /(?<=[\p{L}\p{N}])['\u2018\u2019\u02bc]+(?=[\p{L}\p{N}])/gu;
const NON_ALNUM_RE = /[^\p{L}\p{N}]+/gu;

/** Normalizes `text` for food deduplication and search indexing/querying. */
export function normalizeSearchText(text: string): string {
  if (text.length === 0) return '';
  return text
    .normalize('NFKD')
    .replace(COMBINING_MARKS_RE, '')
    .toLowerCase()
    .replace(LATIN_FOLD_RE, (ch) => LATIN_FOLDS[ch] ?? ch)
    .replace(INTRA_WORD_APOSTROPHE_RE, '')
    .replace(NON_ALNUM_RE, ' ')
    .trim();
}

/** Splits `text` into normalized search tokens (`[]` when no alphanumeric characters remain). */
export function tokenizeSearchText(text: string): string[] {
  const normalized = normalizeSearchText(text);
  return normalized.length === 0 ? [] : normalized.split(' ');
}
