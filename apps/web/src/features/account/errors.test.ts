import { describe, expect, it } from 'vitest';
import { pendingLogEntries, resetLog } from '@/lib/log';
import type { AccountFailure } from '@/sync';
import {
  ALL_WIRE_ERROR_CODES,
  OFFLINE_ACTION_COPY,
  UNAUTHORIZED_CONTEXTS,
  accountFailureCopy,
  errorCopy,
  inferDefaultDeviceName,
  lockoutCopy,
  passphraseReasonCopy,
  usernameErrorCopy,
  validateDeviceNameInput,
} from './errors';

describe('features/account/errors', () => {
  it('maps every wire ErrorCode to non-empty two-part copy and distinguishes all six unauthorized contexts', () => {
    expect(ALL_WIRE_ERROR_CODES.length).toBeGreaterThanOrEqual(14);
    for (const code of ALL_WIRE_ERROR_CODES) {
      const text = errorCopy(code);
      expect(text.length, `empty copy for ${code}`).toBeGreaterThan(10);
      expect(text).not.toContain(code);
    }

    const unauthorizedMessages = UNAUTHORIZED_CONTEXTS.map((ctx) => errorCopy('unauthorized', ctx));
    expect(UNAUTHORIZED_CONTEXTS).toEqual([
      'login',
      'recoverStart',
      'verifyKit',
      'recoverFinish',
      'reauth',
      'session',
    ]);
    // All 6 unauthorized contexts have distinct, context-specific user-facing copy.
    expect(new Set(unauthorizedMessages).size).toBe(6);
    expect(errorCopy('unauthorized', 'login')).toBe("Username or passphrase wasn't recognised.");
    expect(errorCopy('unauthorized', 'recoverStart')).toBe(
      "Username or recovery key wasn't recognised.",
    );
    expect(errorCopy('unauthorized', 'verifyKit')).toBe(
      "That recovery key didn't match this account.",
    );
    expect(errorCopy('unauthorized', 'recoverFinish')).toBe(
      'Recovery session expired. Start recovery again.',
    );
    expect(errorCopy('unauthorized', 'reauth')).toBe("Current passphrase wasn't recognised.");
    expect(errorCopy('unauthorized', 'session')).toBe(
      'Your session ended. Sign in again to resume syncing.',
    );
  });

  it('formats Retry-After lockout durations for 0, 60, 900, 3600, and missing/invalid values', () => {
    expect(lockoutCopy(0)).toBe('Too many attempts. Try again in 1 minute.');
    expect(lockoutCopy(60)).toBe('Too many attempts. Try again in 1 minute.');
    expect(lockoutCopy(61)).toBe('Too many attempts. Try again in 2 minutes.');
    expect(lockoutCopy(900)).toBe('Too many attempts. Try again in 15 minutes.');
    expect(lockoutCopy(3600)).toBe('Too many attempts. Try again in 60 minutes.');
    expect(lockoutCopy(null)).toBe('Too many attempts. Try again in a few minutes.');
    expect(lockoutCopy(undefined)).toBe('Too many attempts. Try again in a few minutes.');
    expect(lockoutCopy(-5)).toBe('Too many attempts. Try again in a few minutes.');
    expect(lockoutCopy(Number.NaN)).toBe('Too many attempts. Try again in a few minutes.');
    expect(errorCopy('rate_limited', 'login', 900)).toBe(
      'Too many attempts. Try again in 15 minutes.',
    );
  });

  it('covers every username and passphrase validation reason', () => {
    const usernameReasons = [
      'empty',
      'too_short',
      'too_long',
      'invalid_characters',
      'invalid_separators',
      'reserved',
    ] as const;
    const usernameCopies = usernameReasons.map((r) => usernameErrorCopy(r));
    expect(new Set(usernameCopies).size).toBe(6);

    const passphraseReasons = [
      'tooShort',
      'tooLong',
      'common',
      'containsUsername',
      'repeated',
      'unavailable',
    ] as const;
    const passphraseCopies = passphraseReasons.map((r) => passphraseReasonCopy(r));
    expect(new Set(passphraseCopies).size).toBe(6);
  });

  it('validates device names by Unicode code points (100 with emoji pass; 101, blank, and control chars fail)', () => {
    // 99 ASCII + 1 multi-byte emoji = 100 code points (> 100 UTF-16 code units!)
    const hundredCodePoints = `${'a'.repeat(99)}🏋`;
    expect(Array.from(hundredCodePoints)).toHaveLength(100);
    expect(hundredCodePoints.length).toBeGreaterThan(100);
    expect(validateDeviceNameInput(hundredCodePoints)).toEqual({
      ok: true,
      deviceName: hundredCodePoints,
    });

    const hundredAndOne = `${'a'.repeat(100)}🏋`;
    expect(Array.from(hundredAndOne)).toHaveLength(101);
    expect(validateDeviceNameInput(hundredAndOne)).toMatchObject({ ok: false });

    expect(validateDeviceNameInput('   ')).toEqual({
      ok: false,
      error: 'Enter a name for this device.',
    });
    expect(validateDeviceNameInput('Phone\u0007')).toEqual({
      ok: false,
      error: "Device names can't include control characters.",
    });
    expect(validateDeviceNameInput('Laptop\u0085')).toEqual({
      ok: false,
      error: "Device names can't include control characters.",
    });

    expect(inferDefaultDeviceName('Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X)')).toBe(
      'iPhone',
    );
    expect(
      inferDefaultDeviceName(
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131.0.0.0 Safari/537.36',
      ),
    ).toBe('Windows Chrome');
  });

  it('maps every AccountFailure code and logs unknown runtime codes safely', () => {
    expect(accountFailureCopy({ ok: false, error: 'offline' })).toBe(OFFLINE_ACTION_COPY);
    expect(accountFailureCopy({ ok: false, error: 'credentials' }, 'login')).toBe(
      "Username or passphrase wasn't recognised.",
    );
    expect(accountFailureCopy({ ok: false, error: 'credentials' }, 'reauth')).toBe(
      "Current passphrase wasn't recognised.",
    );
    expect(accountFailureCopy({ ok: false, error: 'wrongKey' }, 'verifyKit')).toBe(
      "That recovery key didn't match this account.",
    );
    expect(accountFailureCopy({ ok: false, error: 'wrongKey' }, 'recoverStart')).toBe(
      "Username or recovery key wasn't recognised.",
    );
    expect(accountFailureCopy({ ok: false, error: 'expired' }, 'recoverStart')).toBe(
      'Recovery session expired. Start recovery again.',
    );
    expect(accountFailureCopy({ ok: false, error: 'payloadTooLarge' })).toBe(
      errorCopy('payload_too_large'),
    );
    expect(accountFailureCopy({ ok: false, error: 'forbidden' })).toBe(errorCopy('forbidden'));
    expect(accountFailureCopy({ ok: false, error: 'updateRequired' })).toBe(
      errorCopy('update_required'),
    );
    expect(accountFailureCopy({ ok: false, error: 'invalidInput' })).toBe(errorCopy('bad_request'));
    expect(accountFailureCopy({ ok: false, error: 'signupClosed' })).toBe(
      errorCopy('signup_closed'),
    );
    expect(accountFailureCopy({ ok: false, error: 'usernameTaken' })).toBe(
      errorCopy('username_taken'),
    );
    expect(accountFailureCopy({ ok: false, error: 'notFound' })).toBe(errorCopy('not_found'));
    expect(accountFailureCopy({ ok: false, error: 'notSignedIn' })).toBe(
      errorCopy('unauthorized', 'session'),
    );
    expect(accountFailureCopy({ ok: false, error: 'rateLimited', retryAfterSec: 120 })).toBe(
      'Too many attempts. Try again in 2 minutes.',
    );
    expect(
      accountFailureCopy({ ok: false, error: 'weakPassphrase', reason: 'containsUsername' }),
    ).toContain('username');

    resetLog();
    const unknownFailure = { ok: false, error: 'future_code' } as unknown as AccountFailure;
    expect(accountFailureCopy(unknownFailure)).toBe(errorCopy('server_error'));
    expect(pendingLogEntries()).toContainEqual(
      expect.objectContaining({
        level: 'warn',
        area: 'account',
        code: 'error.unknownAccountCode',
      }),
    );
    resetLog();
  });
});
