import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { resetLog, setLogSink, type LogEntry } from '../lib/log.ts';
import {
  parseCatalogWorkerReply,
  runCatalogLoadInWorker,
  type CatalogWorkerPort,
} from './catalogWorker.ts';

type Listener = (event: Event) => void;

/** A fake `Worker`: records what the client posts and lets a test dispatch the worker's events. */
class FakeWorker implements CatalogWorkerPort {
  readonly posted: unknown[] = [];
  terminated = 0;
  private readonly listeners = new Map<string, Listener[]>();
  private readonly onPost: ((worker: FakeWorker) => void) | undefined;

  constructor(onPost?: (worker: FakeWorker) => void) {
    this.onPost = onPost;
  }

  postMessage(message: unknown): void {
    this.posted.push(message);
    this.onPost?.(this);
  }

  addEventListener(type: string, listener: Listener): void {
    this.listeners.set(type, [...(this.listeners.get(type) ?? []), listener]);
  }

  terminate(): void {
    this.terminated += 1;
  }

  reply(data: unknown): void {
    this.dispatch('message', new MessageEvent('message', { data }));
  }

  dispatch(type: string, event: Event): void {
    for (const listener of this.listeners.get(type) ?? []) listener(event);
  }
}

let logs: LogEntry[];

beforeEach(() => {
  logs = [];
  setLogSink((entry) => {
    logs.push(entry);
  });
});

afterEach(() => {
  resetLog();
  vi.unstubAllGlobals();
});

const ENTRY: LogEntry = {
  at: 1,
  level: 'info',
  area: 'catalog',
  code: 'updated',
  data: { validated: 2, foods: 3 },
};

describe('runCatalogLoadInWorker', () => {
  it('posts one load request and resolves with the worker result, then terminates it', async () => {
    const worker = new FakeWorker((w) => {
      queueMicrotask(() => {
        w.reply({ type: 'done', result: 'updated' });
      });
    });
    expect(await runCatalogLoadInWorker(() => worker)).toBe('updated');
    expect(worker.posted).toEqual([{ type: 'load' }]);
    expect(worker.terminated).toBe(1);
  });

  it("re-logs the worker's log lines in this context", async () => {
    const worker = new FakeWorker((w) => {
      queueMicrotask(() => {
        w.reply({ type: 'log', entry: ENTRY });
        w.reply({ type: 'log', entry: { ...ENTRY, level: 'warn', code: 'failed', data: null } });
        w.reply({ type: 'done', result: 'failed' });
      });
    });
    expect(await runCatalogLoadInWorker(() => worker)).toBe('failed');
    expect(logs).toMatchObject([
      { level: 'info', area: 'catalog', code: 'updated', data: { validated: 2, foods: 3 } },
      { level: 'warn', area: 'catalog', code: 'failed', data: null },
    ]);
  });

  it('ignores malformed messages and anything after the result', async () => {
    const worker = new FakeWorker((w) => {
      queueMicrotask(() => {
        w.reply(null);
        w.reply({ type: 'done', result: 'maybe' });
        w.reply({ type: 'log', entry: { level: 'loud', area: 'catalog', code: 'x', data: null } });
        w.reply({ type: 'done', result: 'unchanged' });
        w.reply({ type: 'done', result: 'updated' });
        w.reply({ type: 'log', entry: ENTRY });
      });
    });
    expect(await runCatalogLoadInWorker(() => worker)).toBe('unchanged');
    expect(logs).toEqual([]);
    expect(worker.terminated).toBe(1);
  });

  it('resolves null and logs when the worker errors before its result', async () => {
    const worker = new FakeWorker((w) => {
      queueMicrotask(() => {
        w.dispatch('error', new Event('error', { cancelable: true }));
      });
    });
    expect(await runCatalogLoadInWorker(() => worker)).toBeNull();
    expect(worker.terminated).toBe(1);
    expect(logs).toMatchObject([
      { level: 'warn', code: 'worker.failed', data: { reason: 'error' } },
    ]);
  });

  it('resolves null on a message that cannot be deserialized', async () => {
    const worker = new FakeWorker((w) => {
      queueMicrotask(() => {
        w.dispatch('messageerror', new MessageEvent('messageerror'));
      });
    });
    expect(await runCatalogLoadInWorker(() => worker)).toBeNull();
    expect(logs).toMatchObject([{ code: 'worker.failed', data: { reason: 'message' } }]);
  });

  it('resolves null when the worker cannot be created', async () => {
    const result = await runCatalogLoadInWorker(() => {
      throw new Error('blocked by CSP');
    });
    expect(result).toBeNull();
    expect(logs).toMatchObject([{ code: 'worker.failed', data: { reason: 'start' } }]);
  });

  it('resolves null when the request cannot be posted', async () => {
    const worker = new FakeWorker(() => {
      throw new Error('DataCloneError');
    });
    expect(await runCatalogLoadInWorker(() => worker)).toBeNull();
    expect(worker.terminated).toBe(1);
  });

  it('resolves null without a Worker constructor, logging nothing', async () => {
    vi.stubGlobal('Worker', undefined);
    expect(await runCatalogLoadInWorker()).toBeNull();
    expect(logs).toEqual([]);
  });
});

describe('parseCatalogWorkerReply', () => {
  it('accepts the two replies and rejects anything else', () => {
    expect(parseCatalogWorkerReply({ type: 'done', result: 'updated' })).toEqual({
      type: 'done',
      result: 'updated',
    });
    expect(parseCatalogWorkerReply({ type: 'log', entry: ENTRY })).toEqual({
      type: 'log',
      entry: ENTRY,
    });
    for (const value of [
      undefined,
      'done',
      { type: 'done' },
      { type: 'log', entry: null },
      { type: 'log', entry: { ...ENTRY, area: 7 } },
      { type: 'log', entry: { ...ENTRY, data: undefined } },
      { type: 'load' },
    ]) {
      expect(parseCatalogWorkerReply(value)).toBeNull();
    }
  });
});
