import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  RESERVED_USERNAMES,
  USERNAME_MAX_LENGTH,
  checkUsername,
  normalizeUsername,
} from './username.ts';

describe('normalizeUsername', () => {
  it('trims, applies NFKC and lowercases', () => {
    expect(normalizeUsername('  Alice ')).toBe('alice');
    expect(normalizeUsername('ＡＬＩＣＥ')).toBe('alice'); // fullwidth
    expect(normalizeUsername('ﬁona')).toBe('fiona'); // ligature
    expect(normalizeUsername('bob²')).toBe('bob2'); // superscript
    expect(normalizeUsername('\u309b')).toBe('\u3099'); // NFKC expands to space + mark; the space is trimmed
  });

  it('is idempotent', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 40, unit: 'grapheme' }), (s) => {
        const once = normalizeUsername(s);
        expect(normalizeUsername(once)).toBe(once);
      }),
    );
  });
});

describe('checkUsername', () => {
  it('accepts valid names and returns the normalized form', () => {
    expect(checkUsername('Alice')).toEqual({ ok: true, username: 'alice' });
    expect(checkUsername('lifter_42')).toEqual({ ok: true, username: 'lifter_42' });
    expect(checkUsername('a.b-c_d')).toEqual({ ok: true, username: 'a.b-c_d' });
    expect(checkUsername('abc')).toEqual({ ok: true, username: 'abc' });
    expect(checkUsername('a'.repeat(USERNAME_MAX_LENGTH))).toMatchObject({ ok: true });
  });

  it('treats compatibility look-alikes as the same account', () => {
    expect(checkUsername('ＢＯＢ_1')).toEqual(checkUsername('bob_1'));
  });

  it('rejects empty and whitespace-only input', () => {
    expect(checkUsername('')).toEqual({ ok: false, reason: 'empty' });
    expect(checkUsername('   \t ')).toEqual({ ok: false, reason: 'empty' });
    expect(checkUsername('\u3000')).toEqual({ ok: false, reason: 'empty' }); // ideographic space
  });

  it('rejects whitespace inside, other scripts and invisible characters', () => {
    expect(checkUsername('ali ce')).toEqual({ ok: false, reason: 'invalid_characters' });
    expect(checkUsername('аlice')).toEqual({ ok: false, reason: 'invalid_characters' }); // Cyrillic а
    expect(checkUsername('alic\u200de')).toEqual({ ok: false, reason: 'invalid_characters' }); // ZWJ
    expect(checkUsername('ali\u00adce')).toEqual({ ok: false, reason: 'invalid_characters' }); // soft hyphen
    expect(checkUsername('al!ce')).toEqual({ ok: false, reason: 'invalid_characters' });
  });

  it('enforces the length bounds after normalization', () => {
    expect(checkUsername('ab')).toEqual({ ok: false, reason: 'too_short' });
    expect(checkUsername('a'.repeat(USERNAME_MAX_LENGTH + 1))).toEqual({
      ok: false,
      reason: 'too_long',
    });
    expect(checkUsername('a'.repeat(129))).toEqual({ ok: false, reason: 'too_long' });
  });

  it('rejects leading, trailing and doubled separators', () => {
    for (const name of ['.alice', 'alice.', '_alice', 'alice-', 'al..ice', 'al_-ice', 'a__b']) {
      expect(checkUsername(name), name).toEqual({ ok: false, reason: 'invalid_separators' });
    }
  });

  it('rejects reserved names in any form', () => {
    expect(checkUsername('Admin')).toEqual({ ok: false, reason: 'reserved' });
    expect(checkUsername('ＳＵＰＰＯＲＴ')).toEqual({ ok: false, reason: 'reserved' });
    for (const name of RESERVED_USERNAMES) expect(checkUsername(name).ok).toBe(false);
  });

  it('only ever accepts names in the allowed alphabet, within the bounds', () => {
    fc.assert(
      fc.property(fc.string({ maxLength: 40 }), (s) => {
        const result = checkUsername(s);
        if (result.ok) {
          expect(result.username).toMatch(/^[a-z0-9](?:[a-z0-9]|[._-](?=[a-z0-9]))*$/);
          expect(result.username.length).toBeGreaterThanOrEqual(3);
          expect(result.username.length).toBeLessThanOrEqual(USERNAME_MAX_LENGTH);
          expect(checkUsername(result.username)).toEqual(result);
        }
      }),
    );
  });
});
