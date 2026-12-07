/**
 * Exhaustive account and wire-protocol error copy (`B8.md` deliverable 7, `B8-review.md` #5,
 * `ARCHITECTURE.md` §8.1, `content.md` §4.2).
 *
 * Raw error codes are logged only via `log()`; user-facing copy is always calm, two-part plain
 * language that never leaks whether a username exists (ADR-0005).
 */
import { DeviceName, ERROR_STATUS, type ErrorCode } from '@castiron/core/sync';
import type { UsernameError } from '@castiron/core/text';
import { log } from '@/lib/log';
import type { AccountErrorCode, AccountFailure, PassphraseReason } from '@/sync';

export const UNAUTHORIZED_CONTEXTS = [
  'login',
  'recoverStart',
  'verifyKit',
  'recoverFinish',
  'reauth',
  'session',
] as const;

export type UnauthorizedContext = (typeof UNAUTHORIZED_CONTEXTS)[number];

export const ALL_WIRE_ERROR_CODES = Object.keys(ERROR_STATUS) as readonly ErrorCode[];

export const OFFLINE_ACTION_COPY =
  "You're offline. This action needs a connection—your local logs still work normally.";

export const OFFLINE_FLOW_BANNER_COPY =
  "You're offline. Account changes need an internet connection—your local data is unaffected.";

const UNAUTHORIZED_COPY: Readonly<Record<UnauthorizedContext, string>> = {
  login: "Username or passphrase wasn't recognised.",
  recoverStart: "Username or recovery key wasn't recognised.",
  verifyKit: "That recovery key didn't match this account.",
  recoverFinish: 'Recovery session expired. Start recovery again.',
  reauth: "Current passphrase wasn't recognised.",
  session: 'Your session ended. Sign in again to resume syncing.',
};

type ErrorCopyEntry = string | ((context: UnauthorizedContext) => string);

const ERROR_COPY_TABLE: Readonly<Record<ErrorCode, ErrorCopyEntry>> = {
  unauthorized: (context) => UNAUTHORIZED_COPY[context],
  username_taken: 'That username is already taken. Try another one.',
  signup_closed:
    'New account sign-ups are closed on this server. You can keep using Castiron locally on this device.',
  rate_limited: 'Too many attempts. Try again in a few minutes.',
  stale_key:
    "Your account was reset on another device. Choose whether to merge this device's data or start fresh from your account.",
  quota_exceeded:
    'Your encrypted sync storage is full (50 MB). You can still log locally and export your data.',
  payload_too_large:
    'This item is too large to sync (over 40 KB). Split large recipes into two smaller ones.',
  update_required: 'A newer version of Castiron is required to sync. Update the app to continue.',
  bad_request:
    "Castiron sent something the server couldn't read. Try again; if it keeps happening, copy a report from Diagnostics.",
  forbidden: 'The server blocked this request for security. Reload Castiron and try again.',
  not_found: 'That item no longer exists on the server.',
  gone: 'Sync is catching up with your account. This can take a moment.',
  batch_id_reused: 'Sync hit a hiccup and will retry automatically.',
  server_error:
    'The sync server had a problem. Your data is safe on this device; try again later.',
};

/**
 * Formats rate-limit lockout copy from `Retry-After` seconds (`B8.md` deliverable 6):
 * `N = Math.max(1, Math.ceil(s / 60))` when `s` is finite and `>= 0`; otherwise generic fallback.
 */
export function lockoutCopy(retryAfterSec: number | null | undefined): string {
  if (typeof retryAfterSec !== 'number' || !Number.isFinite(retryAfterSec) || retryAfterSec < 0) {
    return 'Too many attempts. Try again in a few minutes.';
  }
  const minutes = Math.max(1, Math.ceil(retryAfterSec / 60));
  if (minutes === 1) {
    return 'Too many attempts. Try again in 1 minute.';
  }
  return `Too many attempts. Try again in ${String(minutes)} minutes.`;
}

/**
 * Maps any wire `ErrorCode` (with optional `UnauthorizedContext` and `Retry-After` seconds)
 * to its canonical user-facing sentence.
 */
export function errorCopy(
  code: ErrorCode,
  context: UnauthorizedContext = 'session',
  retryAfterSec?: number | null,
): string {
  if (code === 'rate_limited') {
    return lockoutCopy(retryAfterSec);
  }
  const entry: ErrorCopyEntry | undefined = Object.hasOwn(ERROR_COPY_TABLE, code)
    ? ERROR_COPY_TABLE[code]
    : undefined;
  if (entry === undefined) {
    log('warn', 'account', 'error.unknownWireCode', { code });
    return ERROR_COPY_TABLE.server_error as string;
  }
  return typeof entry === 'function' ? entry(context) : entry;
}

export function usernameErrorCopy(reason: UsernameError): string {
  switch (reason) {
    case 'empty':
      return 'Enter a username to continue.';
    case 'too_short':
      return 'Usernames must be at least 3 characters.';
    case 'too_long':
      return 'Usernames can be at most 32 characters.';
    case 'invalid_characters':
      return 'Use only lowercase letters, numbers, dots (.), underscores (_) or hyphens (-).';
    case 'invalid_separators':
      return 'Start and end with a letter or number, and avoid two punctuation marks in a row.';
    case 'reserved':
      return 'That username is reserved. Choose a different one.';
  }
}

export function passphraseReasonCopy(reason: PassphraseReason): string {
  switch (reason) {
    case 'tooShort':
      return 'Use at least 15 characters (or generate a 6-word passphrase).';
    case 'tooLong':
      return 'Passphrases can be at most 128 characters.';
    case 'common':
      return 'That passphrase appears in common password lists. Choose a less predictable phrase.';
    case 'containsUsername':
      return "Don't include your username inside your passphrase.";
    case 'repeated':
      return 'Avoid repeating the same characters or short pattern.';
    case 'unavailable':
      return "Couldn't load the passphrase safety list offline. Reload data bundles in Diagnostics and try again.";
  }
}

export function validateDeviceNameInput(
  raw: string,
): { readonly ok: true; readonly deviceName: string } | { readonly ok: false; readonly error: string } {
  const parsed = DeviceName.safeParse(raw);
  if (parsed.success) {
    return { ok: true, deviceName: parsed.data };
  }
  const normalized = raw.normalize('NFC').trim();
  if (normalized.length === 0) {
    return { ok: false, error: 'Enter a name for this device.' };
  }
  // eslint-disable-next-line no-control-regex -- matches protocol.ts C0/C1 control-char guard
  if (/[\u0000-\u001f\u007f-\u009f]/.test(normalized)) {
    return { ok: false, error: "Device names can't include control characters." };
  }
  return { ok: false, error: 'Device names can be at most 100 characters.' };
}

export function inferDefaultDeviceName(userAgent?: string): string {
  const ua =
    userAgent ?? (typeof navigator !== 'undefined' ? navigator.userAgent : '');
  if (!ua) return 'This device';
  if (/iPhone/i.test(ua)) return 'iPhone';
  if (/iPad/i.test(ua)) return 'iPad';

  const os = /Windows/i.test(ua)
    ? 'Windows'
    : /Macintosh|Mac OS X/i.test(ua)
      ? 'Mac'
      : /Linux/i.test(ua)
        ? 'Linux'
        : '';

  const browser = /Edg\//i.test(ua)
    ? 'Edge'
    : /Chrome\//i.test(ua) && !/Chromium/i.test(ua)
      ? 'Chrome'
      : /Firefox\//i.test(ua)
        ? 'Firefox'
        : /Safari\//i.test(ua)
          ? 'Safari'
          : '';

  const combined = [os, browser].filter((part) => part.length > 0).join(' ');
  return combined || 'Web browser';
}

/**
 * Maps every `AccountFailure` returned by `@/sync` to user-facing copy, logging unexpected codes
 * so unknown runtime failures still show a calm message without throwing.
 */
export function accountFailureCopy(
  failure: AccountFailure,
  context: UnauthorizedContext = 'session',
): string {
  if (failure.error === 'rateLimited') {
    return lockoutCopy(failure.retryAfterSec);
  }
  if (failure.error === 'weakPassphrase') {
    return passphraseReasonCopy(failure.reason);
  }

  const code: AccountErrorCode = failure.error;
  switch (code) {
    case 'offline':
      return OFFLINE_ACTION_COPY;
    case 'credentials':
      return errorCopy('unauthorized', context);
    case 'wrongKey':
      return errorCopy(
        'unauthorized',
        context === 'verifyKit' ? 'verifyKit' : 'recoverStart',
      );
    case 'expired':
      return context === 'recoverStart' || context === 'recoverFinish'
        ? errorCopy('unauthorized', 'recoverFinish')
        : 'This step took longer than 10 minutes and expired. Start again.';
    case 'usernameTaken':
      return errorCopy('username_taken');
    case 'signupClosed':
      return errorCopy('signup_closed');
    case 'forbidden':
      return errorCopy('forbidden');
    case 'invalidUsername':
      return 'Check your username format and try again.';
    case 'invalidInput':
      return errorCopy('bad_request');
    case 'payloadTooLarge':
      return errorCopy('payload_too_large');
    case 'updateRequired':
      return errorCopy('update_required');
    case 'notFound':
      return errorCopy('not_found');
    case 'notSignedIn':
      return errorCopy('unauthorized', 'session');
    case 'alreadySignedIn':
      return 'This device is already signed in to an account. Sign out first to switch accounts.';
    case 'confirmMismatch':
      return 'Type the exact reset confirmation phrase shown above to continue.';
    case 'cancelled':
      return '';
    case 'server':
      return errorCopy('server_error');
    default: {
      const unknownCode = String(code);
      log('warn', 'account', 'error.unknownAccountCode', { code: unknownCode });
      return errorCopy('server_error');
    }
  }
}
