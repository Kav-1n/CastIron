/**
 * Property-based sync simulation (ARCHITECTURE §7.7, §14): 2 to 4 fake-indexeddb devices against the reference
 * server, each with up to ±3 days of clock skew, random writes and deletes on a small id pool, and syncs with faults:
 * a crash after the pending batch was persisted but before it was sent, a response lost after the server applied
 * the push, a push delivered twice, an edit of a record while its push is in flight, and a pull cut off between
 * pages. Every sync runs a fresh engine (a restart), so nothing carries over in memory.
 *
 * Checked: §7.7 invariant 1 (every acknowledged write survives: each unit ends at the value of its highest-HLC write)
 * and 2 (identical canonical JSON, empty outboxes) after a fault-free round; 3 (a duplicated push changes nothing on
 * the server; re-pulling every page from 0 changes nothing on a device); 4 (`meta.clock` never decreases); 5 (the
 * cursor never passes the server's seq or a record the device has not applied).
 *
 * The run is seeded: set SYNC_SIM_SEED to replay a failure (fast-check prints the seed and the shrunk case).
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import fc from 'fast-check';
import { canonicalJson } from '@castiron/core/sync';
import { getMeta } from '../db/meta.ts';
import { SYNCED_TABLES, syncedTable, type CastironDb } from '../db/schema.ts';
import { put, remove } from '../db/write.ts';
import { resetDatabase, testId, water } from '../db/test/helpers.ts';
import { getCursor, setCursor } from './state.ts';
import { resetSyncStatusForTests } from './status.ts';
import {
  disposeDevices,
  engineFor,
  makeDevice,
  signInDirect,
  signUpDirect,
  type Device,
} from './test/harness.ts';
import { createReferenceServer, type ReferenceServer } from './test/referenceServer.ts';

const DAY = 86_400_000;
const SEED = Number(process.env['SYNC_SIM_SEED'] ?? 20261207);
const NUM_RUNS = Number(process.env['SYNC_SIM_RUNS'] ?? 100);
const USER = 'simulated';
const UNITS = ['amount', 'deleted'] as const;

type Fault = 'none' | 'crash' | 'drop' | 'dup' | 'editMidPush' | 'cutPull';
type Action =
  | { readonly kind: 'write'; readonly dev: number; readonly id: number; readonly value: number }
  | { readonly kind: 'delete'; readonly dev: number; readonly id: number }
  | { readonly kind: 'sync'; readonly dev: number; readonly fault: Fault }
  | { readonly kind: 'advance'; readonly ms: number };

interface Scenario {
  readonly skews: readonly number[];
  readonly actions: readonly Action[];
}

/** How often each fault actually fired (not just was drawn), over the whole property run. */
const fired: Record<Exclude<Fault, 'none'> | 'skewOver24h', number> = {
  crash: 0,
  drop: 0,
  dup: 0,
  editMidPush: 0,
  cutPull: 0,
  skewOver24h: 0,
};

const actionArb: fc.Arbitrary<Action> = fc.oneof(
  {
    weight: 4,
    arbitrary: fc.record({
      kind: fc.constant('write' as const),
      dev: fc.nat(3),
      id: fc.nat(2),
      value: fc.integer({ min: 1, max: 5000 }),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({ kind: fc.constant('delete' as const), dev: fc.nat(3), id: fc.nat(2) }),
  },
  {
    weight: 4,
    arbitrary: fc.record({
      kind: fc.constant('sync' as const),
      dev: fc.nat(3),
      fault: fc.constantFrom<Fault>('none', 'crash', 'drop', 'dup', 'editMidPush', 'cutPull'),
    }),
  },
  {
    weight: 1,
    arbitrary: fc.record({
      kind: fc.constant('advance' as const),
      ms: fc.integer({ min: 1, max: 6 * 3_600_000 }),
    }),
  },
);

const scenarioArb: fc.Arbitrary<Scenario> = fc.integer({ min: 2, max: 4 }).chain((n) =>
  fc.record({
    skews: fc.array(fc.integer({ min: -3 * DAY, max: 3 * DAY }), { minLength: n, maxLength: n }),
    actions: fc.array(actionArb, { minLength: 6, maxLength: 24 }),
  }),
);

async function data(db: CastironDb): Promise<string> {
  const out: Record<string, unknown[]> = {};
  for (const table of SYNCED_TABLES) {
    const rows = await syncedTable(db, table).toArray();
    if (rows.length > 0) out[table] = rows.sort((a, b) => (a.id < b.id ? -1 : 1));
  }
  return canonicalJson(out);
}

function serverSnapshot(server: ReferenceServer): string {
  const user = server.user(USER);
  const records = [...server.records(USER)].sort(([a], [b]) => (a < b ? -1 : 1));
  return canonicalJson({
    seq: user?.seq ?? -1,
    records: records.map(([id, r]) => [id, r.seq, r.blob]),
  });
}

interface SimDevice {
  readonly device: Device;
  readonly skew: number;
  fault: Fault;
  pulls: number;
  lastClock: string;
}

type Stored = Record<string, unknown> & { readonly fieldHlc: Record<string, string> };

async function runScenario(scenario: Scenario): Promise<void> {
  let base = Date.parse('2026-12-07T12:00:00Z');
  const server = createReferenceServer({ pullLimit: 2 });
  const ids = [testId(), testId(), testId()];
  const sims: SimDevice[] = [];
  /** `${id}|${unit}` → HLC → canonical value of every local write of that unit. */
  const stamps = new Map<string, Map<string, string>>();
  /** Problems found inside the fetch wrapper, where a throw would just look like a network error. */
  const violations: string[] = [];
  let editValue = 7000;

  const setClock = (sim: SimDevice) => {
    vi.setSystemTime(base + sim.skew);
  };

  async function track(sim: SimDevice, id: string): Promise<void> {
    const stored = (await sim.device.db.waterLogs.get(id)) as unknown as Stored | undefined;
    if (stored === undefined) return;
    for (const unit of UNITS) {
      const hlc = stored.fieldHlc[unit];
      if (hlc === undefined) {
        violations.push(`${id} has no ${unit} stamp`);
        continue;
      }
      const key = `${id}|${unit}`;
      const seen = stamps.get(key) ?? new Map<string, string>();
      stamps.set(key, seen);
      const value = canonicalJson(stored[unit]);
      const before = seen.get(hlc);
      if (before !== undefined && before !== value) {
        violations.push(`${key} stamp ${hlc} has two values`);
      }
      seen.set(hlc, value);
    }
  }

  async function write(sim: SimDevice, id: string, value: number): Promise<void> {
    await put('waterLogs', water({ amount: { value, unit: 'ml' } }, id), sim.device.db);
    await track(sim, id);
  }

  function wrap(sim: () => SimDevice) {
    return (inner: Device['client']['fetch']): Device['client']['fetch'] =>
      async (input, init) => {
        const s = sim();
        const isPush = input.startsWith('/api/sync/push');
        if (isPush && s.fault === 'crash') {
          // The batch is persisted; the process dies before the request leaves.
          s.fault = 'none';
          fired.crash += 1;
          throw new TypeError('Failed to fetch');
        }
        if (isPush && s.fault === 'editMidPush') {
          s.fault = 'none';
          const body = JSON.parse(typeof init.body === 'string' ? init.body : '{}') as {
            changes: { id: string }[];
          };
          const id = body.changes[0]?.id;
          if (id !== undefined) {
            editValue += 1;
            await write(s, id, editValue);
            fired.editMidPush += 1;
          }
        }
        if (input.startsWith('/api/sync/pull') && s.fault === 'cutPull') {
          s.pulls += 1;
          if (s.pulls >= 2) {
            s.fault = 'none';
            fired.cutPull += 1;
            throw new TypeError('Failed to fetch');
          }
        }
        const response = await inner(input, init);
        if (isPush && s.fault === 'drop' && response.ok) {
          s.fault = 'none';
          fired.drop += 1;
          throw new TypeError('Failed to fetch');
        }
        if (isPush && s.fault === 'dup' && response.ok) {
          s.fault = 'none';
          const before = serverSnapshot(server);
          const again = await inner(input, init);
          if (serverSnapshot(server) !== before)
            violations.push('a replayed push changed the server');
          if (again.status !== response.status)
            violations.push('a replayed push got another status');
          fired.dup += 1;
          return again;
        }
        return response;
      };
  }

  async function checkClockAndCursor(sim: SimDevice): Promise<void> {
    const { db } = sim.device;
    const clock = (await getMeta(db, 'clock')) ?? '';
    expect(clock >= sim.lastClock, `${sim.device.name} clock went back`).toBe(true);
    sim.lastClock = clock;
    const cursor = await getCursor(db);
    expect(cursor).toBeLessThanOrEqual(server.user(USER)?.seq ?? 0);
    for (const [id, record] of server.records(USER)) {
      if (record.seq > cursor) continue;
      const applied = await db.recordSeq.get(id);
      expect(applied?.seq ?? -1, `${sim.device.name} cursor passed ${id}`).toBeGreaterThanOrEqual(
        record.seq,
      );
    }
  }

  async function syncOnce(sim: SimDevice, fault: Fault): Promise<void> {
    setClock(sim);
    sim.fault = fault;
    sim.pulls = 0;
    // A fresh engine each time: a crash or restart keeps nothing in memory, only what is in the database.
    const engine = engineFor(sim.device);
    engine.start();
    await engine.requestSync();
    await engine.stop();
    sim.device.engine = null;
    sim.fault = 'none';
    expect(violations).toEqual([]);
    await checkClockAndCursor(sim);
  }

  try {
    for (const [i, skew] of scenario.skews.entries()) {
      let self: SimDevice | null = null;
      const device = await makeDevice(server, `d${String(i)}`, {
        wrapFetch: wrap(() => self as unknown as SimDevice),
      });
      self = { device, skew, fault: 'none', pulls: 0, lastClock: '' };
      sims.push(self);
    }
    if (Math.max(...scenario.skews) - Math.min(...scenario.skews) > DAY) fired.skewOver24h += 1;
    const [first, ...rest] = sims as [SimDevice, ...SimDevice[]];
    setClock(first);
    const account = await signUpDirect(first.device, USER);
    for (const sim of rest) {
      setClock(sim);
      await signInDirect(sim.device, account, { merge: false });
    }

    for (const action of scenario.actions) {
      if (action.kind === 'advance') {
        base += action.ms;
        continue;
      }
      const sim = sims[action.dev % sims.length] as SimDevice;
      const id = action.kind === 'sync' ? '' : (ids[action.id] as string);
      setClock(sim);
      if (action.kind === 'write') {
        await write(sim, id, action.value);
      } else if (action.kind === 'delete') {
        const stored = await sim.device.db.waterLogs.get(id);
        if (stored !== undefined && !stored.deleted) {
          await remove('waterLogs', id, sim.device.db);
          await track(sim, id);
        }
      } else {
        await syncOnce(sim, action.fault);
        continue;
      }
      expect(violations).toEqual([]);
      await checkClockAndCursor(sim);
    }

    // Nobody writes any more and the network is good: three rounds reach every device (push, pull, merged winners).
    for (let round = 0; round < 3; round += 1) {
      base += 60_000;
      for (const sim of sims) await syncOnce(sim, 'none');
    }
    const expected = await data(first.device.db);
    for (const sim of sims) {
      // Invariant 2: convergence.
      expect(await data(sim.device.db), `${sim.device.name} diverged`).toBe(expected);
      expect(await sim.device.db.outbox.count(), `${sim.device.name} outbox`).toBe(0);
      // Invariant 1: each unit holds the value of its highest-HLC write, on every device.
      for (const [key, seen] of stamps) {
        const [id, unit] = key.split('|') as [string, string];
        const winner = [...seen.keys()].sort().at(-1) ?? '';
        const stored = (await sim.device.db.waterLogs.get(id)) as unknown as Stored | undefined;
        expect(stored?.fieldHlc[unit], `${sim.device.name} ${key} stamp`).toBe(winner);
        expect(canonicalJson(stored?.[unit]), `${sim.device.name} ${key} value`).toBe(
          seen.get(winner),
        );
      }
    }
    // Invariant 3: pulling every page again from 0 (with and without the per-record seqs) changes nothing.
    for (const [i, sim] of sims.entries()) {
      if (i % 2 === 1) await sim.device.db.recordSeq.clear();
      await setCursor(sim.device.db, 0);
      await syncOnce(sim, 'none');
      expect(await data(sim.device.db), `${sim.device.name} changed on a re-pull`).toBe(expected);
      expect(await sim.device.db.outbox.count()).toBe(0);
    }
  } finally {
    for (const sim of sims) {
      await sim.device.engine?.stop();
      sim.device.engine = null;
    }
    await disposeDevices(sims.map((s) => s.device));
    resetSyncStatusForTests();
  }
}

beforeEach(async () => {
  await resetDatabase();
  resetSyncStatusForTests();
});
afterEach(() => {
  vi.useRealTimers();
});

describe('sync simulation (§7.7 invariants under faults)', () => {
  it('converges with no lost write under skew, crashes, lost and duplicated responses', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    await fc.assert(fc.asyncProperty(scenarioArb, runScenario), {
      seed: SEED,
      numRuns: NUM_RUNS,
      endOnFailure: process.env['SYNC_SIM_SHRINK'] !== '1',
    });
    // The faults really happened, not just were drawn.
    for (const [name, count] of Object.entries(fired)) {
      expect(count, `${name} never fired`).toBeGreaterThan(0);
    }
  }, 180_000);
});
