import { useEffect, useRef, useState } from 'react';
import { TextField } from '@/ui/TextField';
import { inputLocale, numberToText, readNumeric } from './numeric';

export interface NumericInputProps {
  readonly id?: string;
  readonly label: string;
  /** The value in the field's own unit, `null` while empty or not a valid number. */
  readonly value: number | null;
  /** Called with the parsed number, or `null` when the text is empty, malformed or out of range. */
  readonly onChange: (value: number | null) => void;
  readonly min?: number;
  readonly max?: number;
  /** Shown inside the field, for example `kg`. */
  readonly unit?: string;
  readonly description?: string;
  /** A message from the screen; it wins over the field's own range message. */
  readonly errorMessage?: string;
  readonly isDisabled?: boolean;
  readonly isRequired?: boolean;
  readonly maximumFractionDigits?: number;
  readonly locale?: string;
  readonly className?: string;
  /** The field lost focus (after its own text was tidied). */
  readonly onBlur?: () => void;
}

function rangeMessage(
  min: number | undefined,
  max: number | undefined,
  locale: string,
  whole: boolean,
): string {
  const fmt = (value: number) => numberToText(value, locale, 2);
  const noun = whole ? 'a whole number' : 'a number';
  if (min !== undefined && max !== undefined)
    return `Enter ${noun} between ${fmt(min)} and ${fmt(max)}.`;
  if (min !== undefined) return `Enter ${noun} of at least ${fmt(min)}.`;
  if (max !== undefined) return `Enter ${noun} of at most ${fmt(max)}.`;
  return whole ? 'Enter a whole number.' : 'Enter a number.';
}

/**
 * One free-typed number: U1's `TextField` with `inputMode="decimal"`, read with `parseDecimal` in the browser's
 * locale. The text stays local so a half-typed number never fights the screen's state.
 */
export function NumericInput({
  id,
  label,
  value,
  onChange,
  min,
  max,
  unit,
  description,
  errorMessage,
  isDisabled,
  isRequired,
  maximumFractionDigits = 2,
  locale = inputLocale(),
  className,
  onBlur,
}: NumericInputProps) {
  const [text, setText] = useState(() => numberToText(value, locale, maximumFractionDigits));
  const [touched, setTouched] = useState(false);
  const emitted = useRef<number | null>(value);

  useEffect(() => {
    const last = emitted.current;
    // A value that only differs by the field's display rounding is the user's own entry coming back.
    const sameWithinRounding =
      value !== null &&
      last !== null &&
      Math.abs(value - last) <= 0.5 * 10 ** -maximumFractionDigits + 1e-9;
    if (value !== last && !sameWithinRounding) {
      emitted.current = value;
      setText(numberToText(value, locale, maximumFractionDigits));
    }
  }, [value, locale, maximumFractionDigits]);

  // A field that shows no decimals takes whole numbers only; a fraction is an error, never silently rounded.
  const whole = maximumFractionDigits === 0;
  const range = {
    ...(min !== undefined ? { min } : {}),
    ...(max !== undefined ? { max } : {}),
    ...(whole ? { integer: true } : {}),
  };
  const read = readNumeric(text, range, locale);
  // An empty field is only an error when a value is required; an optional one may simply be left blank.
  const ownError =
    touched && !read.ok && (read.error !== 'empty' || isRequired === true)
      ? read.error === 'range' || read.error === 'fraction' || read.error === 'empty'
        ? rangeMessage(min, max, locale, whole)
        : whole
          ? 'Enter a whole number, for example 72.'
          : 'Enter a number, for example 72.5.'
      : undefined;
  const shownError = errorMessage ?? ownError;

  return (
    <TextField
      {...(id !== undefined ? { id } : {})}
      label={label}
      value={text}
      inputMode="decimal"
      autoComplete="off"
      {...(description !== undefined ? { description } : {})}
      {...(shownError !== undefined ? { errorMessage: shownError } : {})}
      {...(unit !== undefined ? { trailingSuffix: unit } : {})}
      {...(isDisabled !== undefined ? { isDisabled } : {})}
      {...(isRequired !== undefined ? { isRequired } : {})}
      {...(className !== undefined ? { className } : {})}
      onChange={(next) => {
        setText(next);
        const result = readNumeric(next, range, locale);
        const parsed = result.ok ? result.value : null;
        emitted.current = parsed;
        onChange(parsed);
      }}
      onBlur={() => {
        setTouched(true);
        if (read.ok) setText(numberToText(read.value, locale, maximumFractionDigits));
        onBlur?.();
      }}
    />
  );
}
