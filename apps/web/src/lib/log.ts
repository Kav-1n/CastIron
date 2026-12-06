/**
 * Diagnostics logging (ARCHITECTURE §17).
 *
 * `log(level, area, code, data?)` records one structured line. `db/diagnostics.ts` registers the persistent sink at
 * boot with {@link setLogSink}, so `lib/` never imports `db/` (§2.1); until then lines wait in a small buffer.
 *
 * Privacy: a line holds only codes, numbers, booleans and ids. Every argument is sanitized here: strings with spaces
 * or other free-form characters are replaced with `'[redacted]'`, nested objects are dropped, and the value of every
 * key in {@link SENSITIVE_LOG_KEYS} (`username`, `note`, `ip`, …) is replaced with `'[redacted]'` whatever its type.
 * The string check alone only blocks multi-word prose: a single-token username, note, key or address would pass it,
 * which is why sensitive keys are denylisted by name. Callers still pass only codes, numbers and ids.
 */

export type LogLevel = 'debug' | 'info' | 'warn' | 'error';

/** A value allowed in `data`: a finite number, a boolean, `null` or a code/id string. */
export type LogValue = number | boolean | string | null;

/** `data` of a line: a flat map of codes, numbers and ids. */
export type LogData = Readonly<Record<string, LogValue>>;

/** One sanitized line, as a sink receives it. */
export interface LogEntry {
  readonly at: number;
  readonly level: LogLevel;
  readonly area: string;
  readonly code: string;
  readonly data: LogData | null;
}

export type LogSink = (entry: LogEntry) => void;

export const LOG_LEVELS: readonly LogLevel[] = ['debug', 'info', 'warn', 'error'];

/** Areas and codes: short identifiers such as `db`, `sync.push`, `catalog:fetch` or `QuotaExceededError`. */
const CODE_RE = /^[A-Za-z0-9_.:-]{1,64}$/;
/**
 * Strings kept in `data`: codes (as above) and ids such as UUIDs, HLCs, days and food keys. Spaces are not
 * allowed, so multi-word free text never passes; single-token values do, so sensitive keys are denylisted below.
 */
const DATA_STRING_RE = /^[A-Za-z0-9_.:/+-]{1,80}$/;
const DATA_KEY_RE = /^[A-Za-z][A-Za-z0-9_]{0,31}$/;
const MAX_DATA_KEYS = 16;
const BUFFER_MAX = 100;

export const REDACTED = '[redacted]';

/**
 * `data` keys whose values are always replaced with {@link REDACTED}, whatever their type (matched by exact name,
 * case-insensitively): credentials, network identity and user-entered text. Error class names go under `error`
 * (see {@link errorCode}), never `name`.
 */
export const SENSITIVE_LOG_KEYS: readonly string[] = [
  'username',
  'user',
  'email',
  'passphrase',
  'password',
  'recoveryKey',
  'token',
  'cookie',
  'salt',
  'authKey',
  'ip',
  'name',
  'note',
  'notes',
  'brand',
  'query',
  'search',
  'text',
  'title',
  'label',
  'description',
  'comment',
  'body',
  'content',
  'message',
  'stack',
  'url',
];
const SENSITIVE_KEYS = new Set(SENSITIVE_LOG_KEYS.map((key) => key.toLowerCase()));

let sink: LogSink | null = null;
let buffer: LogEntry[] = [];

function sanitizeCode(value: string): string {
  return CODE_RE.test(value) ? value : 'invalid';
}

function sanitizeValue(value: unknown): LogValue | undefined {
  if (value === null) return null;
  switch (typeof value) {
    case 'number':
      return Number.isFinite(value) ? value : null;
    case 'boolean':
      return value;
    case 'string':
      return DATA_STRING_RE.test(value) ? value : REDACTED;
    case 'bigint':
      return Number(value);
    default:
      // Objects, arrays, functions and undefined never reach diagnostics.
      return undefined;
  }
}

/** Keeps only flat, privacy-safe values. Exported for tests and for sinks that receive foreign input. */
export function sanitizeLogData(data: unknown): LogData | null {
  if (typeof data !== 'object' || data === null || Array.isArray(data)) return null;
  const out: Record<string, LogValue> = {};
  let count = 0;
  for (const [key, value] of Object.entries(data)) {
    if (count >= MAX_DATA_KEYS) break;
    if (!DATA_KEY_RE.test(key)) continue;
    if (value === undefined) continue;
    const clean = SENSITIVE_KEYS.has(key.toLowerCase()) ? REDACTED : sanitizeValue(value);
    if (clean === undefined) continue;
    out[key] = clean;
    count += 1;
  }
  return count === 0 ? null : out;
}

/**
 * The code to log for a caught error: its `name` (for example `QuotaExceededError`, `ConstraintError`,
 * `RecordParseError`). The message is never logged, because it can quote user content.
 */
export function errorCode(err: unknown): string {
  if (err instanceof Error || (typeof err === 'object' && err !== null && 'name' in err)) {
    const name: unknown = err.name;
    if (typeof name === 'string' && CODE_RE.test(name)) return name;
    return 'Error';
  }
  return 'unknown';
}

function consoleEnabled(): boolean {
  return import.meta.env.DEV && import.meta.env.MODE !== 'test';
}

/** Records one line. Never throws. */
export function log(
  level: LogLevel,
  area: string,
  code: string,
  data?: Record<string, unknown>,
): void {
  const entry: LogEntry = {
    at: Date.now(),
    level: LOG_LEVELS.includes(level) ? level : 'info',
    area: sanitizeCode(area),
    code: sanitizeCode(code),
    data: data === undefined ? null : sanitizeLogData(data),
  };
  if (consoleEnabled()) {
    const method = entry.level === 'debug' ? 'debug' : entry.level;
    console[method](`[${entry.area}] ${entry.code}`, entry.data ?? '');
  }
  if (sink === null) {
    buffer.push(entry);
    if (buffer.length > BUFFER_MAX) buffer = buffer.slice(-BUFFER_MAX);
    return;
  }
  try {
    sink(entry);
  } catch {
    // A failing sink must never break the caller.
  }
}

/**
 * Registers the persistent sink (or removes it with `null`). Lines logged before registration are flushed into the
 * new sink in order.
 */
export function setLogSink(next: LogSink | null): void {
  sink = next;
  if (next === null) return;
  const pending = buffer;
  buffer = [];
  for (const entry of pending) {
    try {
      next(entry);
    } catch {
      // Ignore: see log().
    }
  }
}

/** Lines waiting for a sink. For tests. */
export function pendingLogEntries(): readonly LogEntry[] {
  return buffer;
}

/** Drops the sink and the buffer. For tests. */
export function resetLog(): void {
  sink = null;
  buffer = [];
}
