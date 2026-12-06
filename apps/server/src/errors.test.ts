import { describe, expect, it, vi } from 'vitest';
import { ERROR_STATUS } from '@castiron/core/sync';
import { ApiError, errorResponse, rateLimited } from './errors.ts';
import { consoleLogger } from './log.ts';
import { LOCK_BASE_MS, LOCK_MAX_MS, SyncLimiter, lockDuration } from './rate-limit.ts';

describe('lockDuration', () => {
  it('doubles from 15 minutes and caps at 24 hours', () => {
    expect([1, 2, 3, 4].map(lockDuration)).toEqual([1, 2, 4, 8].map((x) => x * LOCK_BASE_MS));
    expect(lockDuration(0)).toBe(LOCK_BASE_MS);
    expect(lockDuration(20)).toBe(LOCK_MAX_MS);
  });
});

describe('SyncLimiter', () => {
  it('counts per user per fixed minute', () => {
    const limiter = new SyncLimiter(2);
    const t = 60_000 * 1000;
    expect(limiter.take('a', t)).toBe(0);
    expect(limiter.take('a', t + 1)).toBe(0);
    expect(limiter.take('a', t + 10_000)).toBe(50_000);
    expect(limiter.take('b', t + 10_000)).toBe(0);
    expect(limiter.take('a', t + 60_000)).toBe(0);
  });

  it('forgets old windows once it tracks many users', () => {
    const limiter = new SyncLimiter(1);
    for (let i = 0; i <= 10_001; i++) limiter.take(`u${String(i)}`, 0);
    expect(limiter.take('u0', 60_000)).toBe(0);
    expect(limiter.take('late', 60_000)).toBe(0);
  });
});

describe('error envelope (§8.1)', () => {
  it.each(Object.entries(ERROR_STATUS))('maps %s to HTTP %i', async (code, status) => {
    const res = errorResponse(new ApiError(code as keyof typeof ERROR_STATUS, 'msg'));
    expect(res.status).toBe(status);
    expect(await res.json()).toEqual({ error: { code, message: 'msg' } });
  });

  it('adds extra fields at the top level and headers to the response', async () => {
    const res = errorResponse(
      new ApiError('gone', 'resync', { extra: { minValidSeq: 4 }, headers: { 'X-Test': '1' } }),
    );
    expect(await res.json()).toEqual({
      error: { code: 'gone', message: 'resync' },
      minValidSeq: 4,
    });
    expect(res.headers.get('X-Test')).toBe('1');
    expect(res.headers.get('Content-Type')).toContain('application/json');
  });

  it('rounds Retry-After up to whole seconds, at least 1', () => {
    expect(rateLimited(1).headers['Retry-After']).toBe('1');
    expect(rateLimited(1500).headers['Retry-After']).toBe('2');
    expect(rateLimited(-5).headers['Retry-After']).toBe('1');
  });
});

describe('consoleLogger', () => {
  it('writes info to stdout and warnings and errors to stderr, as JSON lines', () => {
    const log = vi.spyOn(console, 'log').mockImplementation(() => undefined);
    const error = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    try {
      consoleLogger({ level: 'info', event: 'login', userId: 'u1' });
      consoleLogger({ level: 'warn', event: 'rate_limited' });
      consoleLogger({ level: 'error', event: 'unhandled_error' });
      expect(log).toHaveBeenCalledTimes(1);
      expect(error).toHaveBeenCalledTimes(2);
      const line = JSON.parse(String(log.mock.calls[0]?.[0])) as Record<string, unknown>;
      expect(line).toMatchObject({ level: 'info', event: 'login', userId: 'u1' });
      expect(typeof line['time']).toBe('string');
    } finally {
      log.mockRestore();
      error.mockRestore();
    }
  });
});
