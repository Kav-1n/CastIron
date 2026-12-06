import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  errorCode,
  log,
  pendingLogEntries,
  REDACTED,
  resetLog,
  sanitizeLogData,
  SENSITIVE_LOG_KEYS,
  setLogSink,
  type LogEntry,
} from './log.ts';

afterEach(() => {
  resetLog();
});

describe('sanitizeLogData', () => {
  it('keeps numbers, booleans, null and code-like strings', () => {
    expect(
      sanitizeLogData({
        count: 3,
        ok: true,
        none: null,
        code: 'QuotaExceededError',
        id: '0b5f7c2e-6d1a-4c55-9a0e-2f4b7c1d9e3a',
        day: '2026-12-06',
        key: 'usda:171705',
      }),
    ).toEqual({
      count: 3,
      ok: true,
      none: null,
      code: 'QuotaExceededError',
      id: '0b5f7c2e-6d1a-4c55-9a0e-2f4b7c1d9e3a',
      day: '2026-12-06',
      key: 'usda:171705',
    });
  });

  it('redacts free text and drops objects, arrays, functions and undefined', () => {
    expect(
      sanitizeLogData({
        food: 'Chicken breast, roasted',
        note: 'felt great today',
        nested: { a: 1 },
        list: [1, 2],
        fn: () => 1,
        missing: undefined,
      }),
    ).toEqual({ food: REDACTED, note: REDACTED });
  });

  it('maps non-finite numbers to null and bigints to numbers', () => {
    expect(sanitizeLogData({ a: Number.NaN, b: Infinity, c: 5n })).toEqual({
      a: null,
      b: null,
      c: 5,
    });
  });

  it('drops bad keys, caps the key count and rejects non-objects', () => {
    expect(sanitizeLogData({ 'bad key': 1, __proto__x: 2, _x: 3 })).toBeNull();
    const many = Object.fromEntries(Array.from({ length: 30 }, (_, i) => [`k${String(i)}`, i]));
    expect(Object.keys(sanitizeLogData(many) ?? {})).toHaveLength(16);
    expect(sanitizeLogData(null)).toBeNull();
    expect(sanitizeLogData([1])).toBeNull();
    expect(sanitizeLogData('x')).toBeNull();
    expect(sanitizeLogData({})).toBeNull();
  });

  it('redacts single-token values under sensitive keys (B4a review, issue 7)', () => {
    expect(sanitizeLogData({ username: 'lifter_42', note: 'sick', ip: '192.168.1.1' })).toEqual({
      username: REDACTED,
      note: REDACTED,
      ip: REDACTED,
    });
  });

  it('redacts every sensitive key whatever the value type and the key case', () => {
    for (const key of SENSITIVE_LOG_KEYS) {
      for (const value of ['x', 42, true, null, { a: 1 }, [1]]) {
        expect(sanitizeLogData({ [key]: value })).toEqual({ [key]: REDACTED });
        expect(sanitizeLogData({ [key.toUpperCase()]: value })).toEqual({
          [key.toUpperCase()]: REDACTED,
        });
      }
    }
    expect(sanitizeLogData({ name: undefined, error: 'RangeError' })).toEqual({
      error: 'RangeError',
    });
  });
});

describe('errorCode', () => {
  it('returns the error name, never the message', () => {
    expect(errorCode(new DOMException('secret food', 'QuotaExceededError'))).toBe(
      'QuotaExceededError',
    );
    expect(errorCode(new TypeError('x'))).toBe('TypeError');
    expect(errorCode({ name: 'ConstraintError' })).toBe('ConstraintError');
    expect(errorCode({ name: 'has spaces in it' })).toBe('Error');
    expect(errorCode({ name: 42 })).toBe('Error');
    expect(errorCode('boom')).toBe('unknown');
    expect(errorCode(null)).toBe('unknown');
  });
});

describe('log', () => {
  it('buffers lines until a sink registers, then flushes them in order', () => {
    log('info', 'db', 'one', { n: 1 });
    log('warn', 'db', 'two');
    expect(pendingLogEntries().map((e) => e.code)).toEqual(['one', 'two']);
    const seen: LogEntry[] = [];
    setLogSink((entry) => seen.push(entry));
    expect(seen.map((e) => [e.level, e.code, e.data])).toEqual([
      ['info', 'one', { n: 1 }],
      ['warn', 'two', null],
    ]);
    expect(pendingLogEntries()).toEqual([]);
    log('error', 'db', 'three');
    expect(seen).toHaveLength(3);
  });

  it('caps the buffer at 100 lines, keeping the newest', () => {
    for (let i = 0; i < 150; i++) log('debug', 'x', 'line', { i });
    const pending = pendingLogEntries();
    expect(pending).toHaveLength(100);
    expect(pending[0]?.data).toEqual({ i: 50 });
  });

  it('sanitizes the area, code and level', () => {
    const seen: LogEntry[] = [];
    setLogSink((entry) => seen.push(entry));
    log('loud' as never, 'my area', 'some code!', { text: 'hello world' });
    expect(seen[0]).toMatchObject({
      level: 'info',
      area: 'invalid',
      code: 'invalid',
      data: { text: REDACTED },
    });
  });

  it('never throws when the sink throws, during flush or later', () => {
    log('info', 'a', 'b');
    const sink = vi.fn(() => {
      throw new Error('sink down');
    });
    expect(() => {
      setLogSink(sink);
    }).not.toThrow();
    expect(() => {
      log('info', 'a', 'c');
    }).not.toThrow();
    expect(sink).toHaveBeenCalledTimes(2);
  });

  it('buffers again after the sink is removed', () => {
    setLogSink(() => undefined);
    setLogSink(null);
    log('info', 'a', 'b');
    expect(pendingLogEntries()).toHaveLength(1);
  });
});
