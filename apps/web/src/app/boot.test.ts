import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  getBootSnapshot,
  getDb,
  getMeta,
  readDiagnostics,
  setMeta,
  type RestTimerMeta,
} from '@/db';
import { setLogSink, type LogEntry } from '@/lib/log';
import { put } from '../db/write.ts';
import { resetDatabase, water } from '../db/test/helpers.ts';
import { boot, installWindowErrorLogging, resetBootForTests } from './boot.ts';

let logs: LogEntry[];

beforeEach(async () => {
  await resetDatabase();
  resetBootForTests();
  logs = [];
  setLogSink((e) => {
    logs.push(e);
  });
});

afterEach(async () => {
  vi.useRealTimers();
  await resetDatabase();
});

const TIMER: RestTimerMeta = {
  workoutId: '00000000-0000-4000-8000-0000000000aa',
  exerciseKey: '00000000-0000-4000-8000-0000000000bb',
  startedAt: 1_800_000_000_000,
  endsAt: 1_800_000_090_000,
  durationSec: 90,
  pausedRemainingSec: null,
};

/** What boot's diagnostics sink stored, oldest first. */
async function stored(): Promise<{ level: string; area: string; code: string; data: unknown }[]> {
  const rows = await readDiagnostics({ limit: 500 }, getDb());
  return rows.reverse().map(({ level, area, code, data }) => ({ level, area, code, data }));
}

async function codes(): Promise<string[]> {
  return (await stored()).map((e) => `${e.area}:${e.code}`);
}

describe('boot', () => {
  it('opens the database, creates meta and fills the boot snapshot before resolving', async () => {
    const { snapshot, idleDone } = await boot({ appVersion: '1.0.0' });
    const db = getDb();
    expect(db.isOpen()).toBe(true);
    expect(await getMeta(db, 'nodeId')).toMatch(/^[0-9a-f]{16}$/);
    expect(await getMeta(db, 'clock')).toEqual(expect.any(String));
    expect(snapshot).toEqual({ settings: getBootSnapshot().settings, hasSyncedRecords: false });
    expect(getBootSnapshot()).toBe(snapshot);
    expect(await codes()).toContain('boot:ready');
    await idleDone;
  });

  it('reports a used device in the snapshot', async () => {
    const db = getDb();
    await db.open();
    await put('waterLogs', water());
    const { snapshot, idleDone } = await boot({ appVersion: '1.0.0' });
    expect(snapshot.hasSyncedRecords).toBe(true);
    await idleDone;
  });

  it('runs the idle steps in order: rest timer, catalog, housekeeping', async () => {
    const db = getDb();
    await db.open();
    await setMeta(db, 'restTimer', TIMER);
    const order: string[] = [];
    const { idleDone } = await boot({
      appVersion: '1.0.0',
      idleTimeout: 10,
      restoreRestTimer: (timer) => {
        expect(timer).toEqual(TIMER);
        order.push('restTimer');
      },
      loadCatalog: async () => {
        expect(await getMeta(db, 'housekeepingAt')).toBeUndefined();
        order.push('catalog');
      },
    });
    expect(order).toEqual([]);
    await idleDone;
    expect(order).toEqual(['restTimer', 'catalog']);
    expect(await getMeta(db, 'housekeepingAt')).toEqual(expect.any(Number));
    expect(await getMeta(db, 'lastAppVersion')).toBe('1.0.0');
  });

  it('skips the rest-timer hook when no timer is stored', async () => {
    const restoreRestTimer = vi.fn();
    const { idleDone } = await boot({ appVersion: '1.0.0', idleTimeout: 10, restoreRestTimer });
    await idleDone;
    expect(restoreRestTimer).not.toHaveBeenCalled();
  });

  it('logs a failed idle step by code and still runs the next one', async () => {
    const { idleDone } = await boot({
      appVersion: '1.0.0',
      idleTimeout: 10,
      loadCatalog: () => Promise.reject(new TypeError('offline: secret food name')),
    });
    await idleDone;
    const lines = await stored();
    expect(lines).toContainEqual({
      level: 'error',
      area: 'boot',
      code: 'catalog.failed',
      data: { error: 'TypeError' },
    });
    expect(JSON.stringify(lines)).not.toContain('secret');
    expect(await getMeta(getDb(), 'housekeepingAt')).toEqual(expect.any(Number));
  });

  it('cancels the idle steps that have not started', async () => {
    const loadCatalog = vi.fn(() => Promise.resolve());
    const { idleDone, cancelIdle } = await boot({
      appVersion: '1.0.0',
      idleTimeout: 10,
      loadCatalog,
    });
    cancelIdle();
    await idleDone;
    expect(loadCatalog).not.toHaveBeenCalled();
    expect(await getMeta(getDb(), 'housekeepingAt')).toBeUndefined();
  });

  it('logs open.failed and rejects when the database cannot be opened', async () => {
    const failure = new DOMException('IndexedDB is broken', 'InvalidStateError');
    const open = vi.spyOn(getDb(), 'open').mockRejectedValue(failure);
    await expect(boot({ appVersion: '1.0.0' })).rejects.toBe(failure);
    open.mockRestore();
    // The line waits in the diagnostics queue and lands once the database opens.
    const lines = await stored();
    expect(lines).toContainEqual({
      level: 'error',
      area: 'boot',
      code: 'open.failed',
      data: { error: 'InvalidStateError' },
    });
    expect(await codes()).not.toContain('boot:ready');
  });
});

describe('installWindowErrorLogging', () => {
  it('logs uncaught errors and rejections by code, never their message, and installs once', () => {
    const target = new EventTarget() as unknown as Window;
    const add = vi.spyOn(target, 'addEventListener');
    installWindowErrorLogging(target);
    installWindowErrorLogging(target);
    expect(add).toHaveBeenCalledTimes(2);

    const error = new Event('error') as Event & { error: unknown };
    error.error = new RangeError('user typed this');
    target.dispatchEvent(error);
    const rejection = new Event('unhandledrejection') as Event & { reason: unknown };
    rejection.reason = new SyntaxError('and this');
    target.dispatchEvent(rejection);

    expect(logs.map((e) => [e.area, e.code, e.data])).toEqual([
      ['window', 'error', { error: 'RangeError' }],
      ['window', 'unhandledrejection', { error: 'SyntaxError' }],
    ]);
    expect(JSON.stringify(logs)).not.toContain('typed');
  });

  it('does nothing without a window', () => {
    expect(() => {
      installWindowErrorLogging(null);
    }).not.toThrow();
  });
});
