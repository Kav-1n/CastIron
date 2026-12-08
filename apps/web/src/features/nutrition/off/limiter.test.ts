import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createOffLimiter, OFF_MIN_INTERVAL_MS } from './limiter';

describe('createOffLimiter', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-12-07T12:00:00Z'));
  });
  afterEach(() => {
    vi.useRealTimers();
  });

  it('uses a 6 second window', () => {
    expect(OFF_MIN_INTERVAL_MS).toBe(6000);
  });

  it('starts the first request at once and queues the second for the rest of the window', async () => {
    const limiter = createOffLimiter();
    const starts: string[] = [];
    const first = limiter.run(() => {
      starts.push('a');
      return Promise.resolve(1);
    });
    await expect(first).resolves.toEqual({ status: 'done', value: 1 });
    const onWait = vi.fn();
    const second = limiter.run(
      () => {
        starts.push('b');
        return Promise.resolve(2);
      },
      { onWait },
    );
    expect(starts).toEqual(['a']);
    expect(onWait).toHaveBeenCalledWith(6000);
    expect(limiter.queued).toBe(1);
    await vi.advanceTimersByTimeAsync(5999);
    expect(starts).toEqual(['a']);
    await vi.advanceTimersByTimeAsync(1);
    await expect(second).resolves.toEqual({ status: 'done', value: 2 });
    expect(starts).toEqual(['a', 'b']);
    expect(limiter.queued).toBe(0);
  });

  it('spaces three queued requests 6 seconds apart and never drops one', async () => {
    const limiter = createOffLimiter();
    const at: number[] = [];
    const t0 = Date.now();
    const run = (): Promise<unknown> =>
      limiter.run(() => {
        at.push(Date.now() - t0);
        return Promise.resolve(null);
      });
    const all = Promise.all([run(), run(), run()]);
    await vi.advanceTimersByTimeAsync(12_000);
    await all;
    expect(at).toEqual([0, 6000, 12_000]);
  });

  it('a newer search replaces a queued one; the older resolves as superseded', async () => {
    const limiter = createOffLimiter();
    await limiter.run(() => Promise.resolve(0));
    const ran: string[] = [];
    const older = limiter.run(() => Promise.resolve(ran.push('old')), { supersede: 'search' });
    const newer = limiter.run(() => Promise.resolve(ran.push('new')), { supersede: 'search' });
    await expect(older).resolves.toEqual({ status: 'superseded' });
    await vi.advanceTimersByTimeAsync(6000);
    await expect(newer).resolves.toMatchObject({ status: 'done' });
    expect(ran).toEqual(['new']);
  });

  it('a product lookup is never superseded by a search', async () => {
    const limiter = createOffLimiter();
    await limiter.run(() => Promise.resolve(0));
    const product = limiter.run(() => Promise.resolve('product'));
    const search = limiter.run(() => Promise.resolve('search'), { supersede: 'search' });
    await vi.advanceTimersByTimeAsync(12_000);
    await expect(product).resolves.toEqual({ status: 'done', value: 'product' });
    await expect(search).resolves.toEqual({ status: 'done', value: 'search' });
  });

  it('aborting a queued request removes it and stops the timer when the queue empties', async () => {
    const limiter = createOffLimiter();
    await limiter.run(() => Promise.resolve(0));
    const controller = new AbortController();
    const task = vi.fn(() => Promise.resolve(1));
    const queued = limiter.run(task, { signal: controller.signal });
    controller.abort();
    await expect(queued).resolves.toEqual({ status: 'superseded' });
    expect(limiter.queued).toBe(0);
    expect(vi.getTimerCount()).toBe(0);
    await vi.advanceTimersByTimeAsync(10_000);
    expect(task).not.toHaveBeenCalled();
  });

  it('a request aborted before it is queued resolves as superseded without running', async () => {
    const limiter = createOffLimiter();
    const controller = new AbortController();
    controller.abort();
    const task = vi.fn(() => Promise.resolve(1));
    await expect(limiter.run(task, { signal: controller.signal })).resolves.toEqual({
      status: 'superseded',
    });
    expect(task).not.toHaveBeenCalled();
  });

  it('rejects when the task rejects, and reports the remaining wait', async () => {
    const limiter = createOffLimiter();
    await expect(limiter.run(() => Promise.reject(new Error('boom')))).rejects.toThrow('boom');
    expect(limiter.waitMs()).toBe(6000);
    await vi.advanceTimersByTimeAsync(2500);
    expect(limiter.waitMs()).toBe(3500);
  });
});
