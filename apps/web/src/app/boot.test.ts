import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { cleanup, render, screen } from '@testing-library/react';
import {
  getBootSnapshot,
  getDb,
  getMeta,
  readDiagnostics,
  setMeta,
  type RestTimerMeta,
} from '@/db';
import { log, setLogSink, type LogEntry } from '@/lib/log';
import { SINGLETON_IDS, type TableRecord } from '@castiron/core/schema';
import { put, type PutInput } from '../db/write.ts';
import { resetDatabase, water } from '../db/test/helpers.ts';
import {
  boot,
  consumeTodayNoticeHints,
  installWindowErrorLogging,
  resetBootForTests,
} from './boot.ts';
import { CardErrorBoundary, ErrorBoundary, setDiagnosticsLogger } from './ErrorBoundary.tsx';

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
  cleanup();
  setDiagnosticsLogger(null);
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

  it('Zod-checks the stored settings row at idle and reports it in boot/settings.checked', async () => {
    const first = await boot({ appVersion: '1.0.0', idleTimeout: 10 });
    // Validation is not part of the first render: boot/ready no longer waits for it (B4c).
    expect((await stored()).find((e) => e.code === 'ready')?.data).toEqual({
      hasSyncedRecords: false,
    });
    await first.idleDone;
    expect((await stored()).find((e) => e.code === 'settings.checked')).toEqual({
      level: 'info',
      area: 'boot',
      code: 'settings.checked',
      data: { settings: 'none' },
    });

    await put('settings', {
      id: SINGLETON_IDS.settings,
      units: { mass: 'lb', length: 'in', volume: 'floz', energy: 'kcal' },
    } as unknown as PutInput<'settings'>);
    const second = await boot({ appVersion: '1.0.0', idleTimeout: 10 });
    expect(second.snapshot.settings.units.mass).toBe('lb');
    await second.idleDone;
    expect((await stored()).filter((e) => e.code === 'settings.checked').at(-1)?.data).toEqual({
      settings: 'valid',
    });
  });

  it('logs an invalid settings row by code and still boots with it', async () => {
    const db = getDb();
    await db.open();
    const row = { id: SINGLETON_IDS.settings, units: 'not an object, typed by the user' };
    await db.settings.put(row as unknown as TableRecord<'settings'>);
    const { idleDone } = await boot({ appVersion: '1.0.0', idleTimeout: 10 });
    await idleDone;
    const lines = await stored();
    expect(lines).toContainEqual({
      level: 'warn',
      area: 'boot',
      code: 'settings.invalid',
      data: { error: 'RecordParseError' },
    });
    expect(lines.find((e) => e.code === 'settings.checked')?.data).toEqual({ settings: 'invalid' });
    expect(JSON.stringify(lines)).not.toContain('typed by the user');
  });

  it('runs the idle steps in order: rest timer, settings check, catalog, sync, housekeeping', async () => {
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
        log('info', 'test', 'restTimer');
      },
      loadCatalog: async () => {
        expect(await getMeta(db, 'housekeepingAt')).toBeUndefined();
        order.push('catalog');
        log('info', 'test', 'catalog');
      },
      startSync: async () => {
        expect(await getMeta(db, 'housekeepingAt')).toBeUndefined();
        order.push('sync');
        log('info', 'test', 'sync');
      },
    });
    expect(order).toEqual([]);
    await idleDone;
    expect(order).toEqual(['restTimer', 'catalog', 'sync']);
    expect(await getMeta(db, 'housekeepingAt')).toEqual(expect.any(Number));
    expect(await getMeta(db, 'lastAppVersion')).toBe('1.0.0');
    const steps = new Set([
      'boot:ready',
      'test:restTimer',
      'boot:settings.checked',
      'test:catalog',
      'test:sync',
    ]);
    expect((await codes()).filter((c) => steps.has(c) || c === 'housekeeping:done')).toEqual([
      'boot:ready',
      'test:restTimer',
      'boot:settings.checked',
      'test:catalog',
      'test:sync',
      'housekeeping:done',
    ]);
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

  it('starts sync at idle after the catalog step and before housekeeping', async () => {
    const db = getDb();
    const order: string[] = [];
    const { idleDone } = await boot({
      appVersion: '1.0.0',
      idleTimeout: 10,
      loadCatalog: () => {
        order.push('catalog');
        return Promise.resolve();
      },
      startSync: async (appVersion) => {
        expect(appVersion).toBe('1.0.0');
        expect(await getMeta(db, 'housekeepingAt')).toBeUndefined();
        order.push('sync');
      },
    });
    expect(order).toEqual([]);
    await idleDone;
    expect(order).toEqual(['catalog', 'sync']);
    expect(await getMeta(db, 'housekeepingAt')).toEqual(expect.any(Number));
  });

  it('logs a failed sync start as boot/sync.failed and still runs housekeeping', async () => {
    const { idleDone } = await boot({
      appVersion: '1.0.0',
      idleTimeout: 10,
      startSync: () => Promise.reject(new RangeError('user secret')),
    });
    await idleDone;
    const lines = await stored();
    expect(lines).toContainEqual({
      level: 'error',
      area: 'boot',
      code: 'sync.failed',
      data: { error: 'RangeError' },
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
    expect(await codes()).not.toContain('boot:settings.checked');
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

  it("sends errors caught by U1's error boundaries to diagnostics as codes, never their message", async () => {
    const { idleDone, cancelIdle } = await boot({ appVersion: '1.0.0' });
    cancelIdle();
    await idleDone;
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const Thrower = (): never => {
      throw new RangeError('secret meal name');
    };
    render(
      createElement(
        'div',
        null,
        createElement(ErrorBoundary, { area: 'app', children: createElement(Thrower) }),
        createElement(CardErrorBoundary, { cardId: 'water', children: createElement(Thrower) }),
      ),
    );
    quiet.mockRestore();
    expect(screen.getAllByRole('alert')).toHaveLength(2);
    const lines = await stored();
    expect(lines).toContainEqual({
      level: 'error',
      area: 'app',
      code: 'react_error_boundary',
      data: { error: 'RangeError' },
    });
    expect(lines).toContainEqual({
      level: 'error',
      area: 'today.water',
      code: 'react_error_boundary',
      data: { error: 'RangeError' },
    });
    expect(JSON.stringify(lines)).not.toContain('secret');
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

describe('boot Today notice hints timeout and consumption', () => {
  it('renders without hints when noticeHints computation hangs past 300 ms and swallows late rejections', async () => {
    const noticeHintsMod = await import('@/features/today/noticeHints');
    let rejectLate!: (err: unknown) => void;
    const spy = vi.spyOn(noticeHintsMod, 'computeTodayNoticeHints').mockImplementation(
      () =>
        new Promise<never>((_resolve, reject) => {
          rejectLate = reject;
        }),
    );
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason);
    };
    process.on('unhandledRejection', onUnhandled);
    try {
      performance.clearMarks('castiron:hints-timeout');
      window.history.replaceState(null, '', '/today');
      const { idleDone, cancelIdle } = await boot({ appVersion: '1.0.0' });
      cancelIdle();
      await idleDone;
      expect(consumeTodayNoticeHints().size).toBe(0);
      expect(performance.getEntriesByName('castiron:hints-timeout').length).toBe(1);

      // Late rejection after the timeout lost must not trigger an unhandled rejection.
      rejectLate(new Error('network stalled'));
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(unhandled).toEqual([]);
    } finally {
      performance.clearMarks('castiron:hints-timeout');
      spy.mockRestore();
      process.off('unhandledRejection', onUnhandled);
      window.history.replaceState(null, '', '/');
    }
  });

  it('does not record castiron:hints-timeout when noticeHints resolves legitimately empty', async () => {
    const noticeHintsMod = await import('@/features/today/noticeHints');
    const spy = vi.spyOn(noticeHintsMod, 'computeTodayNoticeHints').mockResolvedValue(new Set());
    performance.clearMarks('castiron:hints-timeout');
    window.history.replaceState(null, '', '/today');
    try {
      const { idleDone, cancelIdle } = await boot({ appVersion: '1.0.0' });
      cancelIdle();
      await idleDone;
      expect(consumeTodayNoticeHints().size).toBe(0);
      expect(performance.getEntriesByName('castiron:hints-timeout').length).toBe(0);
    } finally {
      performance.clearMarks('castiron:hints-timeout');
      spy.mockRestore();
      window.history.replaceState(null, '', '/');
    }
  });

  it('consumes boot notice hints on first mount so later Today visits receive an empty set', async () => {
    const noticeHintsMod = await import('@/features/today/noticeHints');
    const spy = vi
      .spyOn(noticeHintsMod, 'computeTodayNoticeHints')
      .mockResolvedValue(new Set(['targets.setup'] as const));
    window.history.replaceState(null, '', '/today');
    try {
      const { idleDone, cancelIdle } = await boot({ appVersion: '1.0.0' });
      cancelIdle();
      await idleDone;
      expect(consumeTodayNoticeHints().has('targets.setup')).toBe(true);
      await Promise.resolve();
      expect(consumeTodayNoticeHints().size).toBe(0);
    } finally {
      spy.mockRestore();
      window.history.replaceState(null, '', '/');
    }
  });

  it('attaches rejection handler at creation so an early noticeHints import rejection never fires unhandledrejection (N3)', async () => {
    const unhandled: unknown[] = [];
    const onUnhandled = (reason: unknown) => {
      unhandled.push(reason);
    };
    process.on('unhandledRejection', onUnhandled);
    window.history.replaceState(null, '', '/today');
    try {
      vi.resetModules();
      vi.doMock('@/features/today/noticeHints', () => {
        throw new TypeError('early chunk 404');
      });
      const freshBoot = await import('./boot.ts');
      freshBoot.resetBootForTests();
      const { idleDone, cancelIdle } = await freshBoot.boot({ appVersion: '1.0.0' });
      cancelIdle();
      await idleDone;
      expect(freshBoot.consumeTodayNoticeHints().size).toBe(0);
      await new Promise((resolve) => setTimeout(resolve, 20));
      expect(unhandled).toEqual([]);
    } finally {
      vi.doUnmock('@/features/today/noticeHints');
      vi.resetModules();
      process.off('unhandledRejection', onUnhandled);
      window.history.replaceState(null, '', '/');
    }
  });
});

describe('boot Today preload (PERF-START)', () => {
  async function bootAt(path: string, preloadToday: () => void): Promise<void> {
    window.history.replaceState(null, '', path);
    try {
      const { idleDone, cancelIdle } = await boot({ appVersion: '1.0.0', preloadToday });
      cancelIdle();
      await idleDone;
    } finally {
      window.history.replaceState(null, '', '/');
    }
  }

  it('starts the preload on / and /today only', async () => {
    const preloadToday = vi.fn();
    await bootAt('/body', preloadToday);
    expect(preloadToday).not.toHaveBeenCalled();
    await bootAt('/today', preloadToday);
    await bootAt('/', preloadToday);
    expect(preloadToday).toHaveBeenCalledTimes(2);
  });

  it('passes the predicted notices to a second preload', async () => {
    const noticeHintsMod = await import('@/features/today/noticeHints');
    const spy = vi
      .spyOn(noticeHintsMod, 'computeTodayNoticeHints')
      .mockResolvedValue(new Set(['targets.setup'] as const));
    const preloadToday = vi.fn();
    try {
      await bootAt('/today', preloadToday);
      expect(preloadToday.mock.calls).toEqual([[undefined], [new Set(['targets.setup'])]]);
    } finally {
      spy.mockRestore();
    }
  });

  it('boots when the preload throws, and logs its code', async () => {
    await bootAt('/today', () => {
      throw new TypeError('private detail');
    });
    await vi.waitFor(async () => {
      expect(await codes()).toEqual(expect.arrayContaining(['boot:preload.failed', 'boot:ready']));
    });
    expect(JSON.stringify(await stored())).not.toContain('private detail');
  });
});
