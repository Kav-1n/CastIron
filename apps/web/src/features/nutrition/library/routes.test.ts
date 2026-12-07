import { describe, expect, it } from 'vitest';
import { RETURN_TO_MAX } from '../returnTo';
import { LIBRARY_PARAM_MAX, isLibraryId, isUuid, parseFoodsSearch, parseLibraryListSearch } from './routes';

const UUID = '11111111-1111-4111-8111-111111111111';

describe('isLibraryId / isUuid', () => {
  it('accepts new and a UUID only', () => {
    expect(isLibraryId('new')).toBe(true);
    expect(isLibraryId(UUID)).toBe(true);
    expect(isLibraryId(UUID.toUpperCase())).toBe(true);
    expect(isUuid('new')).toBe(false);
  });

  it.each(['', 'NEW', 'newer', 'not-a-uuid', `${UUID}x`, `${UUID}/..`, '../x', '%2e%2e', 7, null, undefined])(
    'refuses %j',
    (value) => {
      expect(isLibraryId(value)).toBe(false);
    },
  );
});

describe('parseLibraryListSearch', () => {
  it('keeps q and archived=1', () => {
    expect(parseLibraryListSearch({ q: 'oat', archived: '1' })).toEqual({ q: 'oat', archived: '1' });
  });

  it('ignores every other archived value', () => {
    for (const archived of ['2', '0', 'true', '', 1.5, [], {}]) {
      expect(parseLibraryListSearch({ archived }).archived).toBeUndefined();
    }
  });

  it('reads the number the router may have parsed from the URL', () => {
    expect(parseLibraryListSearch({ archived: 1 }).archived).toBe('1');
    expect(parseLibraryListSearch({ q: 12 }).q).toBe('12');
  });

  it('caps long text and drops non-text', () => {
    expect(parseLibraryListSearch({ q: 'a'.repeat(LIBRARY_PARAM_MAX + 50) }).q).toHaveLength(LIBRARY_PARAM_MAX);
    expect(parseLibraryListSearch({ q: { x: 1 } }).q).toBeUndefined();
    expect(parseLibraryListSearch({ q: '' }).q).toBeUndefined();
  });

  it('never throws on junk', () => {
    expect(() => parseLibraryListSearch({ q: Symbol('x'), archived: () => 1 })).not.toThrow();
  });
});

describe('parseFoodsSearch', () => {
  it('keeps digits-only barcodes and drops the rest', () => {
    expect(parseFoodsSearch({ barcode: '5000112637922' }).barcode).toBe('5000112637922');
    for (const barcode of ['50001a', '5000 1126', '-5', '', '1'.repeat(33)]) {
      expect(parseFoodsSearch({ barcode }).barcode).toBeUndefined();
    }
  });

  it('keeps a UUID fixEntryId and drops anything else', () => {
    expect(parseFoodsSearch({ fixEntryId: UUID }).fixEntryId).toBe(UUID);
    expect(parseFoodsSearch({ fixEntryId: 'abc' }).fixEntryId).toBeUndefined();
    expect(parseFoodsSearch({ fixEntryId: `${UUID}; drop` }).fixEntryId).toBeUndefined();
  });

  it('keeps a safe returnTo and never decodes it', () => {
    expect(parseFoodsSearch({ returnTo: '/food/2026-01-02' }).returnTo).toBe('/food/2026-01-02');
    expect(parseFoodsSearch({ returnTo: '/food/a%2F%2Fb' }).returnTo).toBe('/food/a%2F%2Fb');
  });

  it.each(['//evil.example', 'https://evil.example', '/food//x', '/food/\\evil', '/food/a b', '/foo/bar', 'javascript:1', 7])(
    'drops the returnTo %j',
    (returnTo) => {
      expect(parseFoodsSearch({ returnTo }).returnTo).toBeUndefined();
    },
  );

  it('keeps 512 characters of returnTo and drops 513', () => {
    const exact = `/food/${'a'.repeat(RETURN_TO_MAX - 6)}`;
    expect(exact).toHaveLength(RETURN_TO_MAX);
    expect(parseFoodsSearch({ returnTo: exact }).returnTo).toBe(exact);
    expect(parseFoodsSearch({ returnTo: `${exact}a` }).returnTo).toBeUndefined();
  });

  it('caps name and carries the list params', () => {
    const parsed = parseFoodsSearch({ name: 'n'.repeat(500), q: 'x', archived: '1' });
    expect(parsed.name).toHaveLength(LIBRARY_PARAM_MAX);
    expect(parsed).toMatchObject({ q: 'x', archived: '1' });
  });
});
