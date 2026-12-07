/**
 * Free-typed number fields (`_feature-common.md` §7): read with core's `parseDecimal` and the locale's decimal
 * separator, pre-fill without grouping. The locale is the runtime default, the same one `lib/format` uses.
 */
import { decimalSeparatorFor, parseDecimal } from '@castiron/core/text';

const MIXED_OR_GROUPED = /[.,].*[.,]|[\s'\u2019]/u;

/**
 * Enough decimals to pre-fill a stored number exactly (31.25 stays 31.25, 1.375 stays 1.375) while trimming float
 * noise such as 0.30000000000000004.
 */
export const EXACT_FRACTION_DIGITS = 10;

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
  const decimalSeparator = decimalSeparatorFor(options.locale);
  // A single grouping mark before exactly three digits (`1,500` in en-US, `1.500` in de-DE) is a grouped thousand,
  // not a decimal: refuse it rather than guess. `12,5` in en-US still reads as 12.5.
  const groupedThousand = decimalSeparator === '.' ? /\d,\d{3}$/u : /\d\.\d{3}$/u;
  if (groupedThousand.test(text.trim())) return { ok: false, error: 'invalid' };
  const result = parseDecimal(text, { decimalSeparator });
  if (!result.ok) return result;
  const { value } = result;
  if (!Number.isFinite(value) || value < 0) return { ok: false, error: 'invalid' };
  if (options.positive === true && value === 0) return { ok: false, error: 'invalid' };
  if (options.max !== undefined && value > options.max) return { ok: false, error: 'invalid' };
  return { ok: true, value };
}

/**
 * Pre-fills a number field: no grouping. By default it keeps the value exact (a stored amount re-saves unchanged);
 * pass `maximumFractionDigits` to round a converted value for display.
 */
export function formatInputNumber(
  value: number,
  locale?: string,
  maximumFractionDigits = EXACT_FRACTION_DIGITS,
): string {
  return new Intl.NumberFormat(locale, { useGrouping: false, maximumFractionDigits }).format(value);
}

/** An example number in the locale for error copy, for example "1.5" or "1,5". */
export function localeExample(locale?: string): string {
  return formatInputNumber(1.5, locale);
}
