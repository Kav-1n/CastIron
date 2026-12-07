/**
 * Numeric text entry shared by onboarding and the targets editor (`_feature-common.md` numeric-input rule).
 *
 * The text is read with `parseDecimal` and the locale's decimal separator; pre-filled values use
 * `Intl.NumberFormat(locale, { useGrouping: false })`. Ranges are checked here so every field reports the same way.
 */
import { decimalSeparatorFor, parseDecimal } from '@castiron/core/text';

export type NumericRead =
  | { readonly ok: true; readonly value: number }
  | { readonly ok: false; readonly error: 'empty' | 'invalid' | 'range' | 'fraction' };

export interface NumericRange {
  readonly min?: number;
  readonly max?: number;
  /** Whole numbers only: a fraction is an error, never rounded. */
  readonly integer?: boolean;
}

/** The locale numbers are typed in: the browser's language, `en-US` when there is none (tests, workers). */
export function inputLocale(): string {
  return typeof navigator === 'undefined' || !navigator.language ? 'en-US' : navigator.language;
}

/** Read typed text. Grouped or mixed strings that parse to a value still go through the range check. */
export function readNumeric(
  text: string,
  { min, max, integer }: NumericRange = {},
  locale: string = inputLocale(),
): NumericRead {
  const parsed = parseDecimal(text, { decimalSeparator: decimalSeparatorFor(locale) });
  if (!parsed.ok) return { ok: false, error: parsed.error === 'empty' ? 'empty' : 'invalid' };
  if (!Number.isFinite(parsed.value)) return { ok: false, error: 'invalid' };
  if ((min !== undefined && parsed.value < min) || (max !== undefined && parsed.value > max)) {
    return { ok: false, error: 'range' };
  }
  if (integer === true && !Number.isInteger(parsed.value)) return { ok: false, error: 'fraction' };
  return { ok: true, value: parsed.value };
}

/** The text a field is pre-filled with: no grouping, at most `maximumFractionDigits` decimals. */
export function numberToText(
  value: number | null | undefined,
  locale: string = inputLocale(),
  maximumFractionDigits = 2,
): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '';
  return new Intl.NumberFormat(locale, { useGrouping: false, maximumFractionDigits }).format(value);
}
