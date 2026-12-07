/**
 * Free-typed number fields (`_feature-common.md` §7): read with core's `parseDecimal` and the locale's decimal
 * separator, pre-fill without grouping. The locale is the runtime default, the same one `lib/format` uses.
 */
import { decimalSeparatorFor, parseDecimal } from '@castiron/core/text';

const MIXED_OR_GROUPED = /[.,].*[.,]|[\s'\u2019]/u;

export type ReadDecimalResult =
  | { readonly ok: true; readonly value: number }
  | { readonly ok: false; readonly error: 'empty' | 'invalid' };

/**
 * Reads a non-negative decimal typed in `locale`. `max` rejects values above it as invalid; `positive` rejects 0.
 * A blank field is `empty`, which callers treat as "not entered" when the field is optional.
 */
export function readDecimal(
  text: string,
  options: { readonly locale?: string; readonly max?: number; readonly positive?: boolean } = {},
): ReadDecimalResult {
  // `_feature-common.md` §7: grouped or mixed strings such as `1.234,5` are rejected. Core resolves them (the last
  // marker wins), so the field refuses more than one marker or any inner space or apostrophe before calling it.
  if (MIXED_OR_GROUPED.test(text.trim())) return { ok: false, error: 'invalid' };
  const result = parseDecimal(text, { decimalSeparator: decimalSeparatorFor(options.locale) });
  if (!result.ok) return result;
  const { value } = result;
  if (!Number.isFinite(value) || value < 0) return { ok: false, error: 'invalid' };
  if (options.positive === true && value === 0) return { ok: false, error: 'invalid' };
  if (options.max !== undefined && value > options.max) return { ok: false, error: 'invalid' };
  return { ok: true, value };
}

/** Pre-fills a number field: no grouping, at most `maximumFractionDigits` decimals (default 2). */
export function formatInputNumber(
  value: number,
  locale?: string,
  maximumFractionDigits = 2,
): string {
  return new Intl.NumberFormat(locale, { useGrouping: false, maximumFractionDigits }).format(value);
}

/** An example number in the locale for error copy, for example "1.5" or "1,5". */
export function localeExample(locale?: string): string {
  return formatInputNumber(1.5, locale);
}
