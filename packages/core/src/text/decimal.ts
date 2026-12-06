/**
 * Locale-aware decimal input parser and separator lookup for numeric form fields.
 *
 * Called by web numeric inputs (B5–B8, pre-filled with `useGrouping: false`) and by `parseFoodLines`
 * in `food-lines.ts`.
 *
 * Deliberately unsupported: non-ASCII digits (Arabic-Indic, Devanagari, full-width), leading `+`,
 * scientific or radix notation (`1e3`, `0x10`), underscore separators (`1_000`), mixed grouping styles
 * within one number, integer parts above `Number.MAX_SAFE_INTEGER`, and inputs longer than 64 characters.
 */

type DecimalSeparator = '.' | ',';

interface DecimalOptions {
  decimalSeparator?: DecimalSeparator;
  allowNegative?: boolean;
}

type DecimalResult = { ok: true; value: number } | { ok: false; error: 'empty' | 'invalid' };

const DIGITS = /^\d+$/;
const GROUPED_INTEGER =
  /^(?:[1-9]\d{0,2}(?:(?:[ \u00a0\u202f\u2009]\d{3})+|(?:\.\d{3})+|(?:,\d{3})+|(?:['\u2019]\d{3})+)|[1-9]\d?(?:,\d{2})+,\d{3})$/;
const GROUP_CHARS = /[., \u00a0\u202f\u2009'\u2019]/g;
const MAX_DECIMAL_LENGTH = 64;
const MAX_SAFE_BIGINT = BigInt(Number.MAX_SAFE_INTEGER);

/** Resolve decimal/grouping ambiguity before validating the digit groups. */
function decimalIndex(text: string, localeSeparator: DecimalSeparator): number {
  const dot = text.lastIndexOf('.');
  const comma = text.lastIndexOf(',');
  if (dot !== -1 && comma !== -1) return Math.max(dot, comma);
  const index = Math.max(dot, comma);
  if (index === -1) return -1;
  const separator = text.charAt(index);
  if (text.indexOf(separator) !== index) return -1;
  if (separator === localeSeparator || text.length - index - 1 !== 3) return index;
  const before = text.slice(0, index);
  return before === '' || (DIGITS.test(before) && (before.startsWith('0') || before.length > 3))
    ? index
    : -1;
}

/** Parse decimal form input. Reject malformed grouping before converting to a number. */
export function parseDecimal(
  text: string,
  { decimalSeparator = '.', allowNegative = false }: DecimalOptions = {},
): DecimalResult {
  const trimmed = text.trim();
  if (!trimmed) return { ok: false, error: 'empty' };
  if (trimmed.length > MAX_DECIMAL_LENGTH) return { ok: false, error: 'invalid' };

  const negative = trimmed.startsWith('-') || trimmed.startsWith('−');
  if (negative && !allowNegative) return { ok: false, error: 'invalid' };
  const unsigned = negative ? trimmed.slice(1) : trimmed;

  const index = decimalIndex(unsigned, decimalSeparator);
  const integer = index === -1 ? unsigned : unsigned.slice(0, index);
  const fraction = index === -1 ? '' : unsigned.slice(index + 1);
  if (index !== -1 && (!DIGITS.test(fraction) || integer.includes(unsigned.charAt(index)))) {
    return { ok: false, error: 'invalid' };
  }
  const validInteger =
    DIGITS.test(integer) || GROUPED_INTEGER.test(integer) || (index !== -1 && integer === '');
  if (!validInteger) return { ok: false, error: 'invalid' };

  const digits = integer.replace(GROUP_CHARS, '');
  if (digits !== '' && BigInt(digits) > MAX_SAFE_BIGINT) {
    return { ok: false, error: 'invalid' };
  }
  const value = Number(fraction ? `${digits}.${fraction}` : digits);
  return { ok: true, value: negative && value !== 0 ? -value : value };
}

function formatDecimalMarker(locale?: string): DecimalSeparator | null {
  try {
    const decimal = new Intl.NumberFormat(locale)
      .formatToParts(1.5)
      .find((part) => part.type === 'decimal');
    return decimal?.value === ',' ? ',' : '.';
  } catch {
    return null;
  }
}

/** Read the current or supplied locale's decimal marker from Intl without throwing on POSIX/iOS or malformed tags. */
export function decimalSeparatorFor(locale?: string): DecimalSeparator {
  const cut =
    locale === undefined
      ? ''
      : locale
          .trim()
          .replace(/[.@].*$/su, '')
          .replaceAll('_', '-');
  return formatDecimalMarker(cut || undefined) ?? formatDecimalMarker() ?? '.';
}
