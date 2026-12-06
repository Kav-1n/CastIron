import { describe, expect, it } from 'vitest';
import fc from 'fast-check';
import { hlcArb, nodeIdArb } from '../testing/arbitraries.ts';
import {
  compareHlc,
  formatHlc,
  FUTURE_HLC_TOLERANCE_MS,
  HLC_MAX_MS,
  HlcError,
  initialClock,
  maxHlc,
  parseHlc,
  recv,
  succ,
  tick,
  withNodeId,
} from './hlc.ts';

const NODE = '0123456789abcdef';
const OTHER = 'fedcba9876543210';
const T0 = 1_765_000_000_000;

/** Runs `fn`, which must throw an HlcError, and returns the error. */
function catchHlcError(fn: () => unknown): HlcError {
  try {
    fn();
  } catch (error) {
    if (error instanceof HlcError) return error;
    throw error;
  }
  throw new Error('expected an HlcError');
}

describe('parseHlc / formatHlc', () => {
  it('round-trip every well-formed HLC', () => {
    fc.assert(
      fc.property(hlcArb, (hlc) => {
        expect(formatHlc(parseHlc(hlc))).toBe(hlc);
      }),
    );
  });

  it('pad and lowercase the parts', () => {
    expect(formatHlc({ ms: 5, counter: 0xab, nodeId: NODE })).toBe(`0000000000005-00ab-${NODE}`);
    expect(parseHlc(`1765000000000-ffff-${NODE}`)).toEqual({
      ms: T0,
      counter: 0xffff,
      nodeId: NODE,
    });
  });

  it('reject malformed input', () => {
    for (const bad of [
      '',
      `1765000000000-FFFF-${NODE}`,
      `176500000000-0000-${NODE}`,
      `1765000000000-0000-xyz`,
    ]) {
      expect(() => parseHlc(bad)).toThrow(HlcError);
    }
    expect(() => formatHlc({ ms: -1, counter: 0, nodeId: NODE })).toThrow(/ms out of range/);
    expect(() => formatHlc({ ms: HLC_MAX_MS + 1, counter: 0, nodeId: NODE })).toThrow(HlcError);
    expect(() => formatHlc({ ms: 1.5, counter: 0, nodeId: NODE })).toThrow(HlcError);
    expect(() => formatHlc({ ms: 0, counter: 0x10000, nodeId: NODE })).toThrow(
      /counter out of range/,
    );
    expect(() => formatHlc({ ms: 0, counter: -1, nodeId: NODE })).toThrow(HlcError);
    expect(() => formatHlc({ ms: 0, counter: 0, nodeId: 'ABCDEF0123456789' })).toThrow(/node id/);
  });

  it('give every malformed-input error the reason malformed', () => {
    const throwers: (() => unknown)[] = [
      () => parseHlc('junk'),
      () => formatHlc({ ms: HLC_MAX_MS + 1, counter: 0, nodeId: NODE }),
      () => formatHlc({ ms: 0, counter: 0x10000, nodeId: NODE }),
      () => formatHlc({ ms: 0, counter: 0, nodeId: 'x' }),
      () => tick(initialClock(NODE), -1),
      () => recv(initialClock(NODE), 'bad', T0),
      () => succ(initialClock(NODE), 'nope'),
    ];
    for (const thrower of throwers) expect(catchHlcError(thrower).reason).toBe('malformed');
  });

  it('hlcArb leaves headroom: its ms is always below HLC_MAX_MS', () => {
    fc.assert(
      fc.property(hlcArb, (hlc) => {
        expect(parseHlc(hlc).ms).toBeLessThan(HLC_MAX_MS);
      }),
    );
  });

  it('order HLCs as clock order: string order equals (ms, counter, nodeId) order', () => {
    fc.assert(
      fc.property(hlcArb, hlcArb, (a, b) => {
        const pa = parseHlc(a);
        const pb = parseHlc(b);
        const expected =
          pa.ms !== pb.ms
            ? Math.sign(pa.ms - pb.ms)
            : pa.counter !== pb.counter
              ? Math.sign(pa.counter - pb.counter)
              : pa.nodeId < pb.nodeId
                ? -1
                : pa.nodeId > pb.nodeId
                  ? 1
                  : 0;
        expect(compareHlc(a, b)).toBe(expected);
        expect(maxHlc(a, b)).toBe(expected >= 0 ? a : b);
      }),
    );
  });
});

describe('tick', () => {
  it('jumps to now when now is ahead of the clock', () => {
    expect(tick(initialClock(NODE), T0)).toBe(`1765000000000-0000-${NODE}`);
  });

  it('bumps the counter when now is not ahead (same ms or a clock that went backwards)', () => {
    const clock = `1765000000000-0004-${NODE}`;
    expect(tick(clock, T0)).toBe(`1765000000000-0005-${NODE}`);
    expect(tick(clock, T0 - 60_000)).toBe(`1765000000000-0005-${NODE}`);
  });

  it('carries a counter past ffff into ms + 1', () => {
    expect(tick(`1765000000000-ffff-${NODE}`, T0)).toBe(`1765000000001-0000-${NODE}`);
  });

  it('throws on overflow past the 13-digit maximum', () => {
    expect(() => tick(`${String(HLC_MAX_MS)}-ffff-${NODE}`, 0)).toThrow(/overflow/);
    expect(catchHlcError(() => tick(`${String(HLC_MAX_MS)}-ffff-${NODE}`, 0)).reason).toBe(
      'overflow',
    );
  });

  it('rejects a bad now', () => {
    for (const now of [-1, 1.5, Number.NaN, HLC_MAX_MS + 1]) {
      expect(() => tick(initialClock(NODE), now)).toThrow(HlcError);
    }
  });

  it('is strictly monotonic under any now sequence, including backwards jumps and counter overflow', () => {
    const nowArb = fc.oneof(
      fc.integer({ min: 0, max: 4_102_444_800_000 }),
      fc.integer({ min: T0 - 5, max: T0 + 5 }),
    );
    fc.assert(
      fc.property(
        fc.integer({ min: T0 - 3, max: T0 + 3 }),
        fc.integer({ min: 0xfff0, max: 0xffff }),
        fc.array(nowArb, { minLength: 1, maxLength: 60 }),
        (startMs, startCounter, nows) => {
          let clock = formatHlc({ ms: startMs, counter: startCounter, nodeId: NODE });
          for (const now of nows) {
            const next = tick(clock, now);
            expect(next > clock).toBe(true);
            expect(parseHlc(next).ms).toBeGreaterThanOrEqual(Math.min(now, parseHlc(clock).ms));
            clock = next;
          }
        },
      ),
    );
  });

  it('stays monotonic when ticks and recvs interleave', () => {
    fc.assert(
      fc.property(
        fc.array(fc.tuple(fc.boolean(), fc.integer({ min: T0 - 1000, max: T0 + 1000 }), hlcArb), {
          maxLength: 40,
        }),
        (steps) => {
          let clock = initialClock(NODE);
          for (const [isTick, now, remote] of steps) {
            const next = isTick ? tick(clock, now) : recv(clock, remote, now).clock;
            if (isTick) expect(next > clock).toBe(true);
            else expect(next >= clock).toBe(true);
            expect(parseHlc(next).nodeId).toBe(NODE);
            clock = next;
          }
        },
      ),
    );
  });
});

describe('recv', () => {
  const clock = `1765000000000-0003-${NODE}`;

  it('adopts a larger remote HLC with our node id', () => {
    expect(recv(clock, `1765000000500-0007-${OTHER}`, T0)).toEqual({
      clock: `1765000000500-0007-${NODE}`,
      future: false,
    });
  });

  it('keeps the clock for a smaller or equal remote HLC', () => {
    expect(recv(clock, `1764999999999-ffff-${OTHER}`, T0)).toEqual({ clock, future: false });
    expect(recv(clock, clock, T0)).toEqual({ clock, future: false });
    // Larger only by node id: (ms, counter) are equal, so the clock stays ours.
    expect(recv(clock, `1765000000000-0003-ffffffffffffffff`, T0)).toEqual({
      clock,
      future: false,
    });
  });

  it('accepts a remote HLC exactly 24 h ahead, and flags one beyond as future without adopting it', () => {
    const edge = formatHlc({ ms: T0 + FUTURE_HLC_TOLERANCE_MS, counter: 0, nodeId: OTHER });
    expect(recv(clock, edge, T0)).toEqual({
      clock: formatHlc({ ms: T0 + FUTURE_HLC_TOLERANCE_MS, counter: 0, nodeId: NODE }),
      future: false,
    });
    const beyond = formatHlc({ ms: T0 + FUTURE_HLC_TOLERANCE_MS + 1, counter: 0, nodeId: OTHER });
    expect(recv(clock, beyond, T0)).toEqual({ clock, future: true });
  });

  it('rejects malformed input', () => {
    expect(() => recv(clock, 'bad', T0)).toThrow(HlcError);
    expect(() => recv(clock, clock, -5)).toThrow(HlcError);
  });
});

describe('succ', () => {
  it('is the next counter on the given node, without carry', () => {
    expect(succ(`1765000000000-0003-${OTHER}`, NODE)).toBe(`1765000000000-0004-${NODE}`);
  });

  it('carries into ms + 1', () => {
    expect(succ(`1765000000000-ffff-${OTHER}`, NODE)).toBe(`1765000000001-0000-${NODE}`);
  });

  it('is always larger than its input', () => {
    fc.assert(
      fc.property(hlcArb, nodeIdArb, (h, node) => {
        expect(succ(h, node) > h).toBe(true);
      }),
    );
  });

  it('throws an overflow HlcError past the 13-digit maximum', () => {
    const error = catchHlcError(() => succ(`${String(HLC_MAX_MS)}-ffff-${OTHER}`, NODE));
    expect(error.reason).toBe('overflow');
    // The largest ms with a full counter still has one step: hlcArb draws ms below HLC_MAX_MS for this headroom.
    expect(succ(`${String(HLC_MAX_MS - 1)}-ffff-${OTHER}`, NODE)).toBe(
      `${String(HLC_MAX_MS)}-0000-${NODE}`,
    );
  });

  it('rejects a bad node id', () => {
    expect(() => succ(`1765000000000-0003-${OTHER}`, 'nope')).toThrow(HlcError);
  });
});

describe('initialClock / withNodeId', () => {
  it('starts at zero', () => {
    expect(initialClock(NODE)).toBe(`0000000000000-0000-${NODE}`);
    expect(() => initialClock('x')).toThrow(HlcError);
  });

  it('swaps the node id only', () => {
    expect(withNodeId(`1765000000000-0003-${OTHER}`, NODE)).toBe(`1765000000000-0003-${NODE}`);
  });
});
