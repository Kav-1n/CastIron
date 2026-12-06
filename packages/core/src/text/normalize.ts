/**
 * Search and food-name deduplication text normalization (ARCHITECTURE §11.2, B2 spec §1).
 *
 * Both the build-time USDA food deduplicator (`tools/data`) and the client food search worker
 * (`apps/web/src/workers/search.worker.ts`) call `normalizeSearchText` so index terms, queries
 * and deduplication keys follow the exact same canonicalization rule:
 *
 * 1. Unicode NFKD compatibility decomposition (splits base letters from combining diacritics,
 *    expands typographic ligatures such as `ﬁ` → `fi`, normalizes fullwidth characters such as
 *    `１．５` → `1.5`, and vulgar fractions such as `½` → `1⁄2`).
 * 2. Lowercase (`.toLowerCase()`).
 * 3. Strip combining marks (`\p{M}+`) **only** on Latin, Greek and Cyrillic base letters so
 *    accented European words fold (`Crème` → `creme`, `ώ` → `ω`, `ё` → `е`, `İ` → `i`) while
 *    non-European scripts keep their phonemic vowel/tone/voicing marks (`が`, `कि`, `नमस्ते`, `ไก่`).
 * 4. Fold Latin stroke, dotless and ligature letters not decomposed by NFKD (`ı` → `i`,
 *    `ß` → `ss`, `æ` → `ae`, `œ` → `oe`, `ø` → `o`, `ł` → `l`, `đ` → `d`, `ð` → `d`, `þ` → `th`).
 * 5. Recompose canonical sequences (`.normalize('NFC')`, e.g. `か` + `\u3099` → `が`) and strip any
 *    stray combining marks not attached to a letter.
 * 6. Remove intra-word apostrophes (`'`, `'`, `'`, `ʼ` between two word/number characters) so
 *    `"McDonald's"`, `"McDonald’s"` and `"McDonalds"` collapse to `"mcdonalds"`.
 * 7. Preserve decimal points directly between two digits (`"1.5"` stays one token), collapse every
 *    other run of non-word/non-digit characters to a single ASCII space `' '`, and trim.
 *
 * The transformation is deterministic and idempotent:
 * `normalizeSearchText(normalizeSearchText(s)) === normalizeSearchText(s)`.
 */

const LATIN_FOLDS: Readonly<Record<string, string>> = {
  ı: 'i',
  ß: 'ss',
  æ: 'ae',
  œ: 'oe',
  ø: 'o',
  ł: 'l',
  đ: 'd',
  ð: 'd',
  þ: 'th',
};

const LGC_COMBINING_MARKS_RE = /([\p{Script=Latin}\p{Script=Greek}\p{Script=Cyrillic}])\p{M}+/gu;
const LATIN_FOLD_RE = /[ıßæœøłđðþ]/g;
const ORPHAN_COMBINING_MARKS_RE = /(?<![\p{L}\p{M}])\p{M}+/gu;
const INTRA_WORD_APOSTROPHE_RE =
  /(?<=[\p{L}\p{M}\p{N}])['\u2018\u2019\u02bc]+(?=[\p{L}\p{M}\p{N}])/gu;
const NON_TOKEN_CHAR_RE = /(?:(?<!\p{N})\.|\.(?!\p{N})|[^\p{L}\p{M}\p{N}.])+/gu;

/** Normalizes `text` for food deduplication and search indexing/querying. */
export function normalizeSearchText(text: string): string {
  if (text.length === 0) return '';
  return text
    .normalize('NFKD')
    .toLowerCase()
    .replace(LGC_COMBINING_MARKS_RE, '$1')
    .replace(LATIN_FOLD_RE, (ch) => LATIN_FOLDS[ch] ?? ch)
    .normalize('NFC')
    .replace(ORPHAN_COMBINING_MARKS_RE, ' ')
    .replace(INTRA_WORD_APOSTROPHE_RE, '')
    .replace(NON_TOKEN_CHAR_RE, ' ')
    .trim();
}

/** Splits `text` into normalized search tokens (`[]` when no alphanumeric characters remain). */
export function tokenizeSearchText(text: string): string[] {
  const normalized = normalizeSearchText(text);
  return normalized.length === 0 ? [] : normalized.split(' ');
}
