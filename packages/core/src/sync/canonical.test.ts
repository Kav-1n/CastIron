import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import {
  canonicalByteLength,
  canonicalJson,
  CanonicalJsonError,
  utf8ByteLength,
} from './canonical.ts';

/** A reference implementation: recursive, with the default (code-unit) sort and JSON.stringify for leaves. */
function reference(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(reference).join(',')}]`;
  if (typeof value === 'object' && value !== null) {
    const record = value as Record<string, unknown>;
    const parts = Object.keys(record)
      .sort()
      .map((key) => `${JSON.stringify(key)}:${reference(record[key])}`);
    return `{${parts.join(',')}}`;
  }
  return JSON.stringify(value);
}

describe('canonicalJson', () => {
  it('sorts keys by UTF-16 code unit, recursively, with no whitespace', () => {
    expect(canonicalJson({ b: 1, a: { d: [3, { z: 1, y: 2 }], c: null } })).toBe(
      '{"a":{"c":null,"d":[3,{"y":2,"z":1}]},"b":1}',
    );
    // Code-unit order, not locale order: 'B' < 'a' < 'é' < '😀' (a surrogate pair) < '\uffff'.
    expect(canonicalJson({ '\uffff': 0, '😀': 0, é: 0, a: 0, B: 0 })).toBe(
      '{"B":0,"a":0,"é":0,"😀":0,"\uffff":0}',
    );
    expect(canonicalJson({ '10': 0, '9': 0 })).toBe('{"10":0,"9":0}');
  });

  it('is independent of key insertion order', () => {
    fc.assert(
      fc.property(fc.dictionary(fc.string(), fc.jsonValue({ maxDepth: 2 })), (object) => {
        const reversed = Object.fromEntries(Object.entries(object).reverse());
        expect(canonicalJson(reversed)).toBe(canonicalJson(object));
      }),
    );
  });

  it('matches a reference serializer, and parses back to the same canonical text', () => {
    fc.assert(
      fc.property(fc.jsonValue(), (value) => {
        const text = canonicalJson(value);
        expect(text).toBe(reference(value));
        expect(canonicalJson(JSON.parse(text))).toBe(text);
      }),
    );
  });

  it('writes numbers in the shortest round-trip form and -0 as 0', () => {
    expect(canonicalJson(-0)).toBe('0');
    expect(canonicalJson({ a: -0 })).toBe('{"a":0}');
    expect(canonicalJson(1.0)).toBe('1');
    expect(canonicalJson(0.1 + 0.2)).toBe('0.30000000000000004');
    expect(canonicalJson(1e21)).toBe('1e+21');
    expect(canonicalJson(1.5e-7)).toBe('1.5e-7');
    expect(canonicalJson(Number.MAX_SAFE_INTEGER)).toBe('9007199254740991');
    fc.assert(
      fc.property(fc.double({ noNaN: true, noDefaultInfinity: true }), (n) => {
        expect(Number(canonicalJson(n))).toBe(n === 0 ? 0 : n);
      }),
    );
  });

  it('escapes strings like JSON.stringify, including lone surrogates', () => {
    expect(canonicalJson('a"b\\c\n')).toBe('"a\\"b\\\\c\\n"');
    expect(canonicalJson('\ud800')).toBe('"\\ud800"');
  });

  it('accepts null-prototype objects', () => {
    const object = Object.create(null) as Record<string, unknown>;
    object['k'] = true;
    expect(canonicalJson(object)).toBe('{"k":true}');
  });

  it('keeps an own __proto__ key', () => {
    expect(canonicalJson(JSON.parse('{"__proto__":1}'))).toBe('{"__proto__":1}');
  });

  it('rejects non-JSON values with a typed error and a path', () => {
    const cases: [unknown, string][] = [
      [Number.NaN, '$'],
      [{ a: Number.POSITIVE_INFINITY }, '$.a'],
      [{ a: [1, undefined] }, '$.a[1]'],
      [{ 'a-b': () => 1 }, '$["a-b"]'],
      [Symbol('s'), '$'],
      [10n, '$'],
      [{ when: new Date(0) }, '$.when'],
      [new Map(), '$'],
      [{ [Symbol('k')]: 1 }, '$'],
      // eslint-disable-next-line no-sparse-arrays -- the sparse array is the point
      [[1, , 3], '$[1]'],
    ];
    for (const [value, path] of cases) {
      try {
        canonicalJson(value);
        expect.unreachable(`accepted ${path}`);
      } catch (error) {
        expect(error).toBeInstanceOf(CanonicalJsonError);
        expect((error as CanonicalJsonError).path).toBe(path);
      }
    }
  });

  it('rejects cycles but allows shared references', () => {
    const shared = { x: 1 };
    expect(canonicalJson({ a: shared, b: shared })).toBe('{"a":{"x":1},"b":{"x":1}}');
    const cyclic: Record<string, unknown> = {};
    cyclic['self'] = cyclic;
    expect(() => canonicalJson(cyclic)).toThrow(/circular/);
  });
});

describe('utf8ByteLength', () => {
  it('counts 1, 2, 3 and 4-byte characters', () => {
    expect(utf8ByteLength('')).toBe(0);
    expect(utf8ByteLength('a')).toBe(1);
    expect(utf8ByteLength('é')).toBe(2);
    expect(utf8ByteLength('€')).toBe(3);
    expect(utf8ByteLength('😀')).toBe(4);
    expect(utf8ByteLength('\ud800')).toBe(3);
    expect(utf8ByteLength('\ud800x')).toBe(4);
    expect(utf8ByteLength('\udc00')).toBe(3);
  });

  it('matches a per-code-point count for well-formed text', () => {
    fc.assert(
      fc.property(fc.string({ unit: 'grapheme' }), (text) => {
        let expected = 0;
        for (const char of text) {
          const cp = char.codePointAt(0) ?? 0;
          expected += cp < 0x80 ? 1 : cp < 0x800 ? 2 : cp < 0x10000 ? 3 : 4;
        }
        expect(utf8ByteLength(text)).toBe(expected);
      }),
    );
  });

  it('measures canonical JSON', () => {
    expect(canonicalByteLength({ é: 1 })).toBe(8);
  });
});
