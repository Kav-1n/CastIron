type DecimalSeparator = '.' | ',';

interface DecimalOptions {
  decimalSeparator?: DecimalSeparator;
  allowNegative?: boolean;
}

type DecimalResult = { ok: true; value: number } | { ok: false; error: 'empty' | 'invalid' };

const GROUP_SPACE = /[ \u00a0\u202f\u2009]/g;
const GROUPED_INTEGER = /^[1-9]\d{0,2}(?:[., \u00a0\u202f\u2009]\d{3})+$/;
const DIGITS = /^\d+$/;

/** Resolve decimal/grouping ambiguity before validating the digit groups. */
function decimalIndex(text: string, localeSeparator: DecimalSeparator): number {
  const dot = text.lastIndexOf('.');
  const comma = text.lastIndexOf(',');
  if (dot !== -1 && comma !== -1) return Math.max(dot, comma);
  const index = Math.max(dot, comma);
  if (index === -1) return -1;
  const separator = text[index];
  if (text.indexOf(separator ?? '') !== index) return -1;
  const before = text.slice(0, index).replace(GROUP_SPACE, '');
  return text.length - index - 1 !== 3 ||
    before.length === 0 ||
    before.startsWith('0') ||
    before.length > 3 ||
    separator === localeSeparator
    ? index
    : -1;
}

/** Parse decimal form input. Reject malformed grouping before converting to a number. */
export function parseDecimal(
  text: string,
  { decimalSeparator = '.', allowNegative = false }: DecimalOptions = {},
): DecimalResult {
  let unsigned = text.trim();
  if (!unsigned) return { ok: false, error: 'empty' };
  const negative = unsigned.startsWith('-') || unsigned.startsWith('−');
  if (negative && !allowNegative) return { ok: false, error: 'invalid' };
  if (negative) unsigned = unsigned.slice(1);

  const index = decimalIndex(unsigned, decimalSeparator);
  const integer = index === -1 ? unsigned : unsigned.slice(0, index);
  const fraction = index === -1 ? '' : unsigned.slice(index + 1);
  if (index !== -1 && (!DIGITS.test(fraction) || integer.includes(unsigned.charAt(index)))) {
    return { ok: false, error: 'invalid' };
  }
  const validInteger =
    DIGITS.test(integer) || GROUPED_INTEGER.test(integer) || (index !== -1 && integer === '');
  if (!validInteger) return { ok: false, error: 'invalid' };
  const digits = integer.replace(/[., \u00a0\u202f\u2009]/g, '');
  const value = Number(fraction ? digits + '.' + fraction : digits);
  return Number.isFinite(value)
    ? { ok: true, value: negative ? -value : value }
    : { ok: false, error: 'invalid' };
}

/** Read the current or supplied locale's decimal marker from Intl. */
export function decimalSeparatorFor(locale?: string): DecimalSeparator {
  const decimal = new Intl.NumberFormat(locale)
    .formatToParts(1.5)
    .find((part) => part.type === 'decimal');
  return decimal?.value === ',' ? ',' : '.';
}
