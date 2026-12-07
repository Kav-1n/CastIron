/**
 * The hybrid logical clock (ARCHITECTURE §4.3, ADR-0007). An HLC is the string
 * `<ms: 13 digits>-<counter: 4 hex>-<nodeId: 16 hex>`, zero-padded and lowercase, so string order is clock order.
 * Every operation is pure: the caller passes `now` and stores the returned clock.
 */
import type { Hlc } from '../schema/common.ts';
import { HLC_RE } from '../schema/values.ts';

/** The largest representable millisecond value (13 digits, about the year 2286). */
export const HLC_MAX_MS = 9_999_999_999_999;
/** The largest counter value; one more carries into `ms + 1`. */
export const HLC_MAX_COUNTER = 0xffff;
/** A remote HLC further ahead of `now` than this is future-dated (§4.3): it merges but doesn't move the clock. */
export const FUTURE_HLC_TOLERANCE_MS = 24 * 60 * 60 * 1000;

/** A device's node id: 8 random bytes as 16 lowercase hex digits. */
export const NODE_ID_RE = /^[0-9a-f]{16}$/;

/** An HLC split into its parts. */
export interface HlcParts {
  readonly ms: number;
  readonly counter: number;
  readonly nodeId: string;
}

/**
 * Why an HLC operation failed: `malformed` (a bad HLC string, node id, `now` or part) or `overflow` (the clock would
 * pass {@link HLC_MAX_MS}).
 */
export type HlcErrorReason = 'malformed' | 'overflow';

/** A malformed HLC, node id or `now`, or a clock that would pass {@link HLC_MAX_MS}. */
export class HlcError extends RangeError {
  override readonly name = 'HlcError';
  readonly reason: HlcErrorReason;

  constructor(reason: HlcErrorReason, message: string) {
    super(message);
    this.reason = reason;
  }
}

/** Splits an HLC string into its parts. Throws {@link HlcError} when it is malformed. */
export function parseHlc(hlc: string): HlcParts {
  if (!HLC_RE.test(hlc)) throw new HlcError('malformed', `Malformed HLC: ${JSON.stringify(hlc)}`);
  return {
    ms: Number(hlc.slice(0, 13)),
    counter: Number.parseInt(hlc.slice(14, 18), 16),
    nodeId: hlc.slice(19),
  };
}

/** Joins parts into an HLC string. Throws {@link HlcError} when a part is out of range. */
export function formatHlc(parts: HlcParts): Hlc {
  const { ms, counter, nodeId } = parts;
  if (!Number.isSafeInteger(ms) || ms < 0 || ms > HLC_MAX_MS) {
    throw new HlcError('malformed', `HLC ms out of range: ${String(ms)}`);
  }
  if (!Number.isSafeInteger(counter) || counter < 0 || counter > HLC_MAX_COUNTER) {
    throw new HlcError('malformed', `HLC counter out of range: ${String(counter)}`);
  }
  assertNodeId(nodeId);
  return `${String(ms).padStart(13, '0')}-${counter.toString(16).padStart(4, '0')}-${nodeId}`;
}

/** Throws {@link HlcError} unless `nodeId` is 16 lowercase hex digits. */
export function assertNodeId(nodeId: string): void {
  if (!NODE_ID_RE.test(nodeId))
    throw new HlcError('malformed', `Malformed node id: ${JSON.stringify(nodeId)}`);
}

function assertNow(now: number): void {
  if (!Number.isSafeInteger(now) || now < 0 || now > HLC_MAX_MS) {
    throw new HlcError(
      'malformed',
      `now must be an integer epoch-ms in 0…${String(HLC_MAX_MS)}: ${String(now)}`,
    );
  }
}

/** Orders two HLCs: negative, zero or positive. Both must be well-formed; string order is clock order. */
export function compareHlc(a: Hlc, b: Hlc): number {
  return a < b ? -1 : a > b ? 1 : 0;
}

/** The larger of two HLCs. */
export function maxHlc(a: Hlc, b: Hlc): Hlc {
  return a >= b ? a : b;
}

/** The zero clock of a new install: `0000000000000-0000-<nodeId>`. */
export function initialClock(nodeId: string): Hlc {
  return formatHlc({ ms: 0, counter: 0, nodeId });
}

/** `(ms, counter + 1)`, carrying a counter past `ffff` into `ms + 1`. */
function increment(ms: number, counter: number, nodeId: string): Hlc {
  if (counter < HLC_MAX_COUNTER) return formatHlc({ ms, counter: counter + 1, nodeId });
  if (ms >= HLC_MAX_MS)
    throw new HlcError('overflow', 'HLC overflow: ms would pass the 13-digit maximum');
  return formatHlc({ ms: ms + 1, counter: 0, nodeId });
}

/**
 * Advances the clock for one local write (§4.3): `(now, 0)` if `now` is past the clock's ms, else
 * `(clock.ms, counter + 1)` with carry. Keeps the clock's node id. The result is always larger than `clock`, even
 * when the wall clock went backwards.
 */
export function tick(clock: Hlc, now: number): Hlc {
  assertNow(now);
  const c = parseHlc(clock);
  if (now > c.ms) return formatHlc({ ms: now, counter: 0, nodeId: c.nodeId });
  return increment(c.ms, c.counter, c.nodeId);
}

/** The result of {@link recv}. */
export interface RecvResult {
  /** The new clock: unchanged unless the remote HLC was larger and not future-dated. */
  readonly clock: Hlc;
  /**
   * True when the remote HLC is more than {@link FUTURE_HLC_TOLERANCE_MS} ahead of `now`. The caller logs
   * `hlc.future` and sets `needsAttention` (ADR-0007); the record still merges normally.
   */
  readonly future: boolean;
}

/**
 * Folds a remote HLC (from a pulled record) into the clock (§4.3): if `remote > clock` and `remote.ms ≤ now + 24 h`,
 * the clock becomes `(remote.ms, remote.counter)` with the clock's own node id; otherwise it is unchanged.
 */
export function recv(clock: Hlc, remote: Hlc, now: number): RecvResult {
  assertNow(now);
  const c = parseHlc(clock);
  const r = parseHlc(remote);
  const future = r.ms > now + FUTURE_HLC_TOLERANCE_MS;
  if (future || remote <= clock) return { clock, future };
  // `remote > clock` as strings, but on equal (ms, counter) the remote won only on node id: keep ours.
  return { clock: formatHlc({ ms: r.ms, counter: r.counter, nodeId: c.nodeId }), future };
}

/**
 * The smallest HLC after `h` for `nodeId` (§4.3): `(h.ms, h.counter + 1, nodeId)` with carry. Used for the causal
 * stamp (§4.5). It does not advance the clock.
 */
export function succ(h: Hlc, nodeId: string): Hlc {
  assertNodeId(nodeId);
  const p = parseHlc(h);
  return increment(p.ms, p.counter, nodeId);
}

/** The same clock with another node id, for example after "sign out and remove data" made a new one. */
export function withNodeId(clock: Hlc, nodeId: string): Hlc {
  const p = parseHlc(clock);
  return formatHlc({ ms: p.ms, counter: p.counter, nodeId });
}
