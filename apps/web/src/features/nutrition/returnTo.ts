/**
 * The one validator for in-app `returnTo` targets under `/food/` (B5a deliverable 1, coordinator decision).
 * B5b-1 (scan) and B5b-2 (library) import it, so a return target is checked the same way everywhere. The value is
 * returned unchanged and never decoded, so an encoded `%2F%2F` stays inert text inside one path segment.
 */
import { z } from '@castiron/core/schema';

/** The longest `returnTo` value accepted. */
export const RETURN_TO_MAX = 512;

// Whitespace (including Unicode spaces) and C0/C1 control characters.
// eslint-disable-next-line no-control-regex
const FORBIDDEN = /[\s\u0000-\u001f\u007f-\u009f]/u;

/**
 * Returns `value` when it is a safe in-app path under `/food/`: a string of at most {@link RETURN_TO_MAX}
 * characters that starts with `/food/` and contains no `//`, no backslash and no whitespace or control
 * characters. Anything else returns null.
 */
export function safeReturnTo(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  if (value.length > RETURN_TO_MAX) return null;
  if (!value.startsWith('/food/')) return null;
  if (value.includes('//') || value.includes('\\')) return null;
  if (FORBIDDEN.test(value)) return null;
  return value;
}

/**
 * An optional Zod search-param field built on {@link safeReturnTo}: a safe value passes through, anything else
 * (including a missing value) becomes `undefined`, so a bad link never breaks the route.
 */
export const returnToSearchField = z
  .unknown()
  .optional()
  .transform((value) => safeReturnTo(value) ?? undefined);
