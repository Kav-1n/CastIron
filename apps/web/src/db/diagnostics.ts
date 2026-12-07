/**
 * The diagnostics ring (§17): the persistent sink for `lib/log.ts`, plus the read and clear helpers B8 uses.
 *
 * Writes are batched on a timer and run outside any caller transaction (`Dexie.ignoreTransaction`), so logging
 * inside a write never joins, delays or aborts it. The ring keeps the newest {@link DIAGNOSTICS_MAX} rows. The
 * sink swallows its own failures (logging a logging failure would loop).
 */
import Dexie from 'dexie';
import { setLogSink, type LogEntry, type LogLevel } from '../lib/log.ts';
import { getDb } from './open.ts';
import type { CastironDb, DiagnosticRow } from './schema.ts';

export const DIAGNOSTICS_MAX = 500;
/** Trim after this many flushed rows (housekeeping also trims daily). */
const TRIM_EVERY = 50;
const FLUSH_DELAY_MS = 250;

let queue: DiagnosticRow[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;
let sinkDb: CastironDb | null = null;
let sinceTrim = 0;
let flushing: Promise<void> = Promise.resolve();

/** Deletes the oldest rows beyond `max`. Returns how many were deleted. */
export async function trimDiagnostics(
  db: CastironDb = getDb(),
  max: number = DIAGNOSTICS_MAX,
): Promise<number> {
  return Dexie.ignoreTransaction(async () => {
    const count = await db.diagnostics.count();
    if (count <= max) return 0;
    const old = await db.diagnostics
      .orderBy('seq')
      .limit(count - max)
      .primaryKeys();
    await db.diagnostics.bulkDelete(old);
    return old.length;
  });
}

async function writeBatch(db: CastironDb, rows: DiagnosticRow[]): Promise<void> {
  try {
    await Dexie.ignoreTransaction(() => db.diagnostics.bulkAdd(rows));
    sinceTrim += rows.length;
    if (sinceTrim >= TRIM_EVERY) {
      sinceTrim = 0;
      await trimDiagnostics(db);
    }
  } catch {
    // Diagnostics are best-effort: a closed database or a full disk must not surface here.
  }
}

/** Writes the queued lines now. Resolves when they are stored (or dropped on failure). */
export function flushDiagnostics(): Promise<void> {
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
  const db = sinkDb;
  const rows = queue;
  queue = [];
  if (db !== null && rows.length > 0) {
    flushing = flushing.then(() => writeBatch(db, rows));
  }
  return flushing;
}

function enqueue(entry: LogEntry): void {
  queue.push({
    at: entry.at,
    level: entry.level,
    area: entry.area,
    code: entry.code,
    data: entry.data,
  });
  if (queue.length > DIAGNOSTICS_MAX) queue = queue.slice(-DIAGNOSTICS_MAX);
  timer ??= setTimeout(() => {
    timer = null;
    void flushDiagnostics();
  }, FLUSH_DELAY_MS);
}

/**
 * Registers the diagnostics store as the `log()` sink (boot does this). Lines logged earlier are flushed in.
 * Returns a function that unregisters it.
 */
export function registerDiagnosticsSink(db: CastironDb = getDb()): () => void {
  sinkDb = db;
  setLogSink(enqueue);
  return () => {
    setLogSink(null);
    void flushDiagnostics().then(() => {
      if (sinkDb === db) sinkDb = null;
    });
  };
}

export interface ReadDiagnosticsOptions {
  readonly limit: number;
  readonly level?: LogLevel;
  readonly area?: string;
}

/** The newest lines first, optionally of one level and area. Pending lines are flushed first. */
export async function readDiagnostics(
  options: ReadDiagnosticsOptions,
  db: CastironDb = getDb(),
): Promise<DiagnosticRow[]> {
  await flushDiagnostics();
  const { limit, level, area } = options;
  return db.diagnostics
    .orderBy('seq')
    .reverse()
    .filter(
      (r) => (level === undefined || r.level === level) && (area === undefined || r.area === area),
    )
    .limit(Math.max(0, Math.floor(limit)))
    .toArray();
}

/** Deletes every line, including pending ones. */
export async function clearDiagnostics(db: CastironDb = getDb()): Promise<void> {
  queue = [];
  await flushing;
  await db.diagnostics.clear();
}

/** Drops pending state. For tests. */
export function resetDiagnosticsForTests(): void {
  if (timer !== null) clearTimeout(timer);
  timer = null;
  queue = [];
  sinkDb = null;
  sinceTrim = 0;
  flushing = Promise.resolve();
}
