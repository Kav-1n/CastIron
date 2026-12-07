import { describe, expect, it } from 'vitest';
import { z } from '@castiron/core/schema';
import { RETURN_TO_MAX, returnToSearchField, safeReturnTo } from './returnTo.ts';

describe('safeReturnTo', () => {
  it.each([
    '/food/2026-12-06',
    '/food/library/foods/new?fixEntryId=x&returnTo=%2Ffood%2F2026-12-06',
  ])('accepts %s unchanged', (value) => {
    expect(safeReturnTo(value)).toBe(value);
  });

  it.each([
    ['protocol-relative', '//evil.example'],
    ['absolute URL', 'https://evil.example'],
    ['backslash', '/food/\\evil'],
    ['double slash', '/food//x'],
    ['space', '/food/a b'],
    ['tab', '/food/a\tb'],
    ['newline', '/food/a\nb'],
    ['control character', '/food/a\u0007b'],
    ['C1 control character', '/food/a\u0085b'],
    ['no-break space', '/food/a\u00a0b'],
    ['other path', '/today'],
    ['bare prefix without slash', '/food'],
    ['too long', `/food/${'a'.repeat(RETURN_TO_MAX - 5)}`],
  ])('rejects %s', (_name, value) => {
    expect(safeReturnTo(value)).toBeNull();
  });

  it('accepts exactly 512 characters', () => {
    const value = `/food/${'a'.repeat(RETURN_TO_MAX - 6)}`;
    expect(value).toHaveLength(512);
    expect(safeReturnTo(value)).toBe(value);
  });

  it.each([undefined, null, 42, {}, ['/food/x']])('rejects the non-string %j', (value) => {
    expect(safeReturnTo(value)).toBeNull();
  });
});

describe('returnToSearchField', () => {
  const schema = z.object({ returnTo: returnToSearchField });
  it('passes a safe value and drops anything else', () => {
    expect(schema.parse({ returnTo: '/food/2026-12-06' })).toEqual({
      returnTo: '/food/2026-12-06',
    });
    expect(schema.parse({ returnTo: '//evil.example' }).returnTo).toBeUndefined();
    expect(schema.parse({}).returnTo).toBeUndefined();
  });
});
