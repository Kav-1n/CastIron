/**
 * The workout logger's `from` check (NAV-B P3): which History address a past workout's back link may return to.
 * Here, not in `ui/PageHeader`, so only the lazy logger chunk carries it.
 */

const MAX_BACK_HREF = 512;

/**
 * Validates a `from` search value before it is used as a back target: an in-app path to exactly `pathname`,
 * optionally with a query string. Anything else (an outside or protocol-relative URL, another route, whitespace or
 * control characters, a backslash, an overlong value) gives null, so the caller uses its fixed fallback.
 */
export function safeBackHref(value: unknown, pathname: string): string | null {
  if (typeof value !== 'string' || value.length === 0 || value.length > MAX_BACK_HREF) return null;
  // eslint-disable-next-line no-control-regex -- control characters are exactly what this rejects
  if (/[\s\\\u0000-\u001f\u007f]/.test(value) || value.includes('//')) return null;
  if (value === pathname) return value;
  if (value.startsWith(`${pathname}?`) && !value.includes('#')) return value;
  return null;
}
