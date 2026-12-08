import { describe, expect, it } from 'vitest';
import { REST_DEFAULTS_SEC, type ExerciseId, type PlannedSet } from '@castiron/core/schema';
import {
  createRoutineRestResolver,
  estimateRoutineDurationSec,
  type EstimateRoutineSlot,
} from './estimate';

function makeSet(
  kind: PlannedSet['kind'] = 'working',
  durationSec: number | null = null,
): Pick<PlannedSet, 'kind' | 'durationSec'> {
  return { kind, durationSec };
}

function makeSlot(
  overrides: Partial<EstimateRoutineSlot> & { readonly exerciseId?: ExerciseId } = {},
): EstimateRoutineSlot {
  return {
    exerciseId: overrides.exerciseId ?? 'fx:Barbell_Bench_Press_-_Medium_Grip',
    supersetGroup: overrides.supersetGroup ?? null,
    restSec: overrides.restSec ?? null,
    sets: overrides.sets ?? [makeSet(), makeSet(), makeSet()],
  };
}

describe('estimateRoutineDurationSec (PG-9)', () => {
  it('returns null when the routine has no exercises or no planned sets', () => {
    expect(estimateRoutineDurationSec([], { restFor: () => 120 })).toBeNull();
    expect(
      estimateRoutineDurationSec([makeSlot({ sets: [] }), makeSlot({ sets: [] })], {
        restFor: () => 120,
      }),
    ).toBeNull();
  });

  it('enforces the 5-minute (300 s) minimum for very short routines', () => {
    // 1 slot setup (60s) + 1 set (45s) + no rest after last set = 105s -> clamped to 300s (5 min)
    const result = estimateRoutineDurationSec([makeSlot({ sets: [makeSet()] })], {
      restFor: () => 0,
    });
    expect(result).toBe(300);
  });

  it('computes plain sets with 45 s default work, 60 s setup per slot, and no rest after the last set', () => {
    // 1 slot: 60s setup + 4 * 45s work (180s) + 3 * 120s rest (360s, no rest after set 4) = 600s = 10 min
    const exact10 = estimateRoutineDurationSec(
      [makeSlot({ sets: [makeSet(), makeSet(), makeSet(), makeSet()] })],
      { restFor: () => 120 },
    );
    expect(exact10).toBe(600);

    // Proof that "no rest after the routine's last set" is applied:
    // 1 slot, 2 sets, rest = 270s:
    // setup 60 + work 90 + 1 rest (270) = 420s (7 min) -> rounds to 5 min (300s).
    // If a trailing rest after set 2 were added: 690s (11.5 min) -> would round to 10 min (600s).
    const noTrailingRest = estimateRoutineDurationSec(
      [makeSlot({ sets: [makeSet(), makeSet()] })],
      { restFor: () => 270 },
    );
    expect(noTrailingRest).toBe(300);
  });

  it('uses planned set durationSec for work when positive and falls back to 45 s otherwise', () => {
    // 1 slot: 60s setup + (180s + 180s + 45s) work + 2 * 60s rest = 585s -> rounds to 10 min (600s)
    const result = estimateRoutineDurationSec(
      [
        makeSlot({
          sets: [makeSet('working', 180), makeSet('working', 180), makeSet('working', 0)],
        }),
      ],
      { restFor: () => 60 },
    );
    expect(result).toBe(600);

    // Without durationSec (3 * 45s = 135s work): 60 + 135 + 120 = 315s -> rounds to 5 min (300s)
    const defaultWork = estimateRoutineDurationSec(
      [makeSlot({ sets: [makeSet(), makeSet(), makeSet()] })],
      { restFor: () => 60 },
    );
    expect(defaultWork).toBe(300);
  });

  it('caps warm-up set rest at 60 s while preserving shorter or Off rest', () => {
    // 1 slot: 2 warmups + 2 working sets, slot rest = 300s
    // Setup: 60s
    // Work: 4 * 45 = 180s
    // Rests: warmup1 -> min(300, 60) = 60, warmup2 -> 60, working1 -> 300, working2 -> 0 (last set)
    // Total: 60 + 180 + 420 = 660s (11 min) -> rounds to 10 min (600s)
    // (Without warm-up cap: 60 + 180 + 900 = 1140s -> 20 min = 1200s)
    const capped = estimateRoutineDurationSec(
      [
        makeSlot({
          sets: [makeSet('warmup'), makeSet('warmup'), makeSet('working'), makeSet('working')],
        }),
      ],
      { restFor: () => 300 },
    );
    expect(capped).toBe(600);

    // Shorter rest (30s) on warm-ups stays 30s (not raised to 60s):
    // 6 warmups + 1 working: setup 60 + work 7*45 (315) + 6*30 (180) = 555s -> 10 min (600s)
    // vs if warmups were forced to 60s: 60 + 315 + 360 = 735s -> 10 min; use 9 warmups to separate:
    // 9 warmups + 1 working:
    // with 30s rest: 60 + 450 + 270 = 780s (13 min) -> 15 min (900s)
    // with 60s rest: 60 + 450 + 540 = 1050s (17.5 min) -> 20 min (1200s)
    const shorter = estimateRoutineDurationSec(
      [
        makeSlot({
          sets: [
            makeSet('warmup'),
            makeSet('warmup'),
            makeSet('warmup'),
            makeSet('warmup'),
            makeSet('warmup'),
            makeSet('warmup'),
            makeSet('warmup'),
            makeSet('warmup'),
            makeSet('warmup'),
            makeSet('working'),
          ],
        }),
      ],
      { restFor: () => 30 },
    );
    expect(shorter).toBe(900);
  });

  it('gives 0 rest when Off (0) is resolved', () => {
    // 2 slots, 5 sets each, rest = 0:
    // Setup: 2 * 60 = 120s
    // Work: 10 * 45 = 450s
    // Rest: 0
    // Total: 570s (9.5 min) -> rounds to 10 min (600s)
    const result = estimateRoutineDurationSec(
      [
        makeSlot({
          restSec: 0,
          sets: [makeSet(), makeSet(), makeSet(), makeSet(), makeSet()],
        }),
        makeSlot({
          restSec: 0,
          sets: [makeSet(), makeSet(), makeSet(), makeSet(), makeSet()],
        }),
      ],
      { restFor: (slot) => slot.restSec ?? 120 },
    );
    expect(result).toBe(600);
  });

  it('adds 60 s setup per slot with planned sets', () => {
    // 6 slots, 1 set each, rest = 0:
    // Setup: 6 * 60 = 360s, Work: 6 * 45 = 270s -> Total: 630s (10.5 min) -> rounds to 10 min (600s)
    // 8 slots, 1 set each, rest = 0:
    // Setup: 8 * 60 = 480s, Work: 8 * 45 = 360s -> Total: 840s (14 min) -> rounds to 15 min (900s)
    const sixSlots = Array.from({ length: 6 }, () => makeSlot({ sets: [makeSet()] }));
    const eightSlots = Array.from({ length: 8 }, () => makeSlot({ sets: [makeSet()] }));
    expect(estimateRoutineDurationSec(sixSlots, { restFor: () => 0 })).toBe(600);
    expect(estimateRoutineDurationSec(eightSlots, { restFor: () => 0 })).toBe(900);
  });

  it('rounds to the nearest 5 minutes (300 s) at exact midpoint boundaries', () => {
    // 449 s (7m 29s) -> 300 s (5 min); 450 s (7m 30s) -> 600 s (10 min)
    // 1 slot setup (60) + 1 set work (45) + 1 rest + 1 set work (durationSec)
    // 60 + 45 + 100 + 244 = 449 -> 300
    expect(
      estimateRoutineDurationSec(
        [makeSlot({ sets: [makeSet('working', 45), makeSet('working', 244)] })],
        { restFor: () => 100 },
      ),
    ).toBe(300);

    // 60 + 45 + 100 + 245 = 450 -> 600
    expect(
      estimateRoutineDurationSec(
        [makeSlot({ sets: [makeSet('working', 45), makeSet('working', 245)] })],
        { restFor: () => 100 },
      ),
    ).toBe(600);

    // 749 s -> 600 s; 750 s -> 900 s
    expect(
      estimateRoutineDurationSec(
        [makeSlot({ sets: [makeSet('working', 45), makeSet('working', 544)] })],
        { restFor: () => 100 },
      ),
    ).toBe(600);
    expect(
      estimateRoutineDurationSec(
        [makeSlot({ sets: [makeSet('working', 45), makeSet('working', 545)] })],
        { restFor: () => 100 },
      ),
    ).toBe(900);
  });

  it('schedules superset rounds in routine order, uses the last active member rest, and drops finished members', () => {
    // Superset A:
    // - Slot 1: 3 working sets, rest = 240s
    // - Slot 2: 2 working sets, rest = 60s
    // Followed by:
    // - Slot 3 (plain): 1 working set, rest = 120s
    //
    // Rounds for Superset A:
    // - Round 0: Slot1(45s, 0 rest) -> Slot2(45s, 60s rest)
    // - Round 1: Slot1(45s, 0 rest) -> Slot2(45s, 60s rest)
    // - Round 2 (Slot2 dropped out): Slot1(45s, 240s rest — Slot1 is now last active member, and Slot3 follows)
    // Slot 3:
    // - Set 0: 45s, 0 rest (routine's last set)
    //
    // Setup: 3 * 60 = 180s
    // Work: 6 * 45 = 270s
    // Rest: 60 + 60 + 240 = 360s
    // Total: 180 + 270 + 360 = 810s (13.5 min) -> rounds to 15 min (900s)
    const slots: EstimateRoutineSlot[] = [
      makeSlot({
        exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
        supersetGroup: 'A',
        restSec: 240,
        sets: [makeSet(), makeSet(), makeSet()],
      }),
      makeSlot({
        exerciseId: 'fx:Barbell_Row',
        supersetGroup: 'A',
        restSec: 60,
        sets: [makeSet(), makeSet()],
      }),
      makeSlot({
        exerciseId: 'fx:Barbell_Curl',
        supersetGroup: null,
        restSec: 120,
        sets: [makeSet()],
      }),
    ];

    const result = estimateRoutineDurationSec(slots, {
      restFor: (slot) => slot.restSec ?? 120,
    });
    expect(result).toBe(900);

    // Compare to the SAME exercises without superset (Slot1 has 3*240 = 720s rest, Slot2 has 2*60 = 120s):
    // Setup 180 + Work 270 + Rest 840 = 1290s (21.5 min) -> 20 min (1200s)
    const nonSuperset = estimateRoutineDurationSec(
      slots.map((s) => ({ ...s, supersetGroup: null })),
      { restFor: (slot) => slot.restSec ?? 120 },
    );
    expect(nonSuperset).toBe(1200);
  });

  it('resolves rest via slot override -> exercise preference -> rest-class default (including 0 = Off)', () => {
    const benchId: ExerciseId = 'fx:Barbell_Bench_Press_-_Medium_Grip';
    const curlId: ExerciseId = 'fx:Barbell_Curl';
    const squatId: ExerciseId = 'fx:Barbell_Squat';

    const restFor = createRoutineRestResolver({
      exercisesById: new Map([
        [benchId, { restClass: 'compound' }],
        [curlId, { restClass: 'isolation' }],
        [squatId, { restClass: 'heavyCompound' }],
      ]),
      prefsById: new Map([
        [benchId, { restSec: 150 }],
        [curlId, { restSec: 45 }],
      ]),
      restDefaults: {
        ...REST_DEFAULTS_SEC,
        heavyCompound: 210,
        compound: 120,
        isolation: 75,
      },
    });

    // Slot override wins over preference and default (including 0 = Off)
    expect(restFor(makeSlot({ exerciseId: benchId, restSec: 90 }))).toBe(90);
    expect(restFor(makeSlot({ exerciseId: benchId, restSec: 0 }))).toBe(0);
    // Null slot falls back to exercisePrefs.restSec
    expect(restFor(makeSlot({ exerciseId: benchId, restSec: null }))).toBe(150);
    expect(restFor(makeSlot({ exerciseId: curlId, restSec: null }))).toBe(45);
    // Missing pref falls back to settings.restDefaults[restClass]
    expect(restFor(makeSlot({ exerciseId: squatId, restSec: null }))).toBe(210);
    // Unknown exercise falls back to compound default
    expect(restFor(makeSlot({ exerciseId: 'fx:Unknown_Lift', restSec: null }))).toBe(120);
  });
});
