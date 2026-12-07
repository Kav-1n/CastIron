import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  APPARATUS,
  CatalogExercise,
  CatalogExercisesFile,
  type Equipment,
  type MovementPattern,
} from '@castiron/core/schema';
import { SUBSTITUTION_CHAINS, TEMPLATE_EXERCISE_IDS, fitsGym } from '@castiron/core/training';
import {
  AUDIT_KEYWORDS,
  CURATION_DIR,
  FIXTURES_DIR,
  NEEDS_RULES,
  NOT_A_RACK,
  PATTERN_NAME_REGEXES,
  type NeedsRuleId,
  applyNeedsAndAudit,
  assertNoUnresolvedInstructionHits,
  assertValidSubstitutionCatalog,
  buildFixtures,
  canonicalNeeds,
  inferNeeds,
  needsMatchText,
  parseNeedsCsv,
  stripNotARackPhrases,
  transformExercisesCatalog,
  WEIGHTED_BODYWEIGHT_NAME_HEURISTIC,
} from './index.ts';

function sampleExercise(
  overrides: {
    id?: string;
    name?: string;
    equipment?: Equipment;
    movementPattern?: MovementPattern;
    instructions?: string[];
  } = {},
): CatalogExercise {
  return CatalogExercise.parse({
    id: overrides.id ?? 'fx:Sample_Exercise',
    name: overrides.name ?? 'Sample Exercise',
    aliases: [],
    equipment: overrides.equipment ?? 'barbell',
    loadType: 'barbell',
    trackingMode: 'weightReps',
    movementPattern: overrides.movementPattern ?? 'horizontalPush',
    primaryMuscles: ['chest'],
    secondaryMuscles: ['triceps'],
    unilateral: false,
    anchor: null,
    kx: null,
    restClass: 'compound',
    defaultIncrement: { kg: 2.5, lb: 5 },
    bodyweightFraction: 0,
    instructions: overrides.instructions ?? ['Perform the exercise under control.'],
    level: 'beginner',
    mechanic: 'compound',
    force: 'push',
  });
}

function ruleById(id: NeedsRuleId) {
  const found = NEEDS_RULES.find((r) => r.id === id);
  if (found === undefined) throw new Error(`Missing rule ${id}`);
  return found;
}

describe('[PG-8] Apparatus inference rules (NEEDS_RULES) and match text', () => {
  it('[PG-8] formats match text with display name, separator, and id words, omitting id words for additions', () => {
    expect(
      needsMatchText({
        id: 'fx:Barbell_Squat',
        name: 'Barbell Back Squat',
      }),
    ).toBe('barbell back squat | barbell squat');

    expect(
      needsMatchText({
        id: 'fx:cs-bulgarian-split-squat',
        name: 'Bulgarian Split Squat',
      }),
    ).toBe('bulgarian split squat | ');

    expect(
      needsMatchText({
        id: 'Plain_Id_No_Prefix',
        name: 'Custom Label',
      }),
    ).toBe('custom label | plain id no prefix');
  });

  it('[PG-8] unions matching rules in canonical APPARATUS order without mutating inputs', () => {
    expect(canonicalNeeds(['dipBars', 'bench', 'rack', 'bench'])).toEqual([
      'rack',
      'bench',
      'dipBars',
    ]);

    // Matches B1/B2/B3 ('bench') before K2 ('rack'); output must be ['rack', 'bench']
    const inclineBench = Object.freeze(
      sampleExercise({
        id: 'fx:Barbell_Incline_Bench_Press_-_Medium_Grip',
        name: 'Incline Barbell Bench Press',
        equipment: 'barbell',
        movementPattern: 'horizontalPush',
      }),
    );
    expect(inferNeeds(inclineBench)).toEqual(['rack', 'bench']);
  });

  it('[PG-8] tests every NEEDS_RULES entry (B1–B6, K1–K5, P1–P2, D1–D2) with matches and exclusions', () => {
    expect(NEEDS_RULES.map((r) => r.id)).toEqual([
      'B1',
      'B2',
      'B3',
      'B4',
      'B5',
      'B6',
      'K1',
      'K2',
      'K3',
      'K4',
      'K5',
      'P1',
      'P2',
      'D1',
      'D2',
    ]);

    // B1: bench keyword; excludes machine, conditioning, mobility
    const b1 = ruleById('B1');
    expect(
      b1.test(
        sampleExercise({
          id: 'fx:Bench_Dips',
          name: 'Bench Dips',
          equipment: 'bodyweight',
          movementPattern: 'horizontalPush',
        }),
      ),
    ).toBe(true);
    expect(
      b1.test(
        sampleExercise({
          id: 'fx:Machine_Bench_Press',
          name: 'Machine Bench Press',
          equipment: 'machine',
          movementPattern: 'horizontalPush',
        }),
      ),
    ).toBe(false);
    expect(
      b1.test(
        sampleExercise({
          id: 'fx:Bench_Jump',
          name: 'Bench Jump',
          equipment: 'bodyweight',
          movementPattern: 'conditioning',
        }),
      ),
    ).toBe(false);
    expect(
      b1.test(
        sampleExercise({
          id: 'fx:Bench_Stretch',
          name: 'Bench Stretch',
          equipment: 'bodyweight',
          movementPattern: 'mobility',
        }),
      ),
    ).toBe(false);

    // B2: incline/decline on FREE, cable, smith, band; excludes push-ups
    const b2 = ruleById('B2');
    expect(
      b2.test(
        sampleExercise({
          id: 'fx:Incline_Cable_Flye',
          name: 'Incline Cable Flye',
          equipment: 'cable',
          movementPattern: 'isolationUpper',
        }),
      ),
    ).toBe(true);
    expect(
      b2.test(
        sampleExercise({
          id: 'fx:Decline_Push-Up',
          name: 'Decline Push-Up',
          equipment: 'bodyweight',
          movementPattern: 'horizontalPush',
        }),
      ),
    ).toBe(false);
    expect(
      b2.test(
        sampleExercise({
          id: 'fx:Incline_Pushups_Band',
          name: 'Band Incline Pushups',
          equipment: 'band',
          movementPattern: 'horizontalPush',
        }),
      ),
    ).toBe(false);

    // B3: horizontalPush on FREE or smith; excludes floor, standing, push-up, squeeze, svend
    const b3 = ruleById('B3');
    expect(
      b3.test(
        sampleExercise({
          id: 'fx:Close-Grip_Dumbbell_Press',
          name: 'Close-Grip Dumbbell Press',
          equipment: 'dumbbell',
          movementPattern: 'horizontalPush',
        }),
      ),
    ).toBe(true);
    expect(
      b3.test(
        sampleExercise({
          id: 'fx:Dumbbell_Floor_Press',
          name: 'Dumbbell Floor Press',
          equipment: 'dumbbell',
          movementPattern: 'horizontalPush',
        }),
      ),
    ).toBe(false);
    expect(
      b3.test(
        sampleExercise({
          id: 'fx:Plyo_Kettlebell_Pushups',
          name: 'Plyo Kettlebell Pushups',
          equipment: 'kettlebell',
          movementPattern: 'horizontalPush',
        }),
      ),
    ).toBe(false);
    expect(
      b3.test(
        sampleExercise({
          id: 'fx:Squeeze_Press_Standing',
          name: 'Standing Squeeze Press',
          equipment: 'dumbbell',
          movementPattern: 'horizontalPush',
        }),
      ),
    ).toBe(false);
    expect(
      b3.test(
        sampleExercise({
          id: 'fx:Svend_Dumbbell_Press',
          name: 'Svend Dumbbell Press',
          equipment: 'dumbbell',
          movementPattern: 'horizontalPush',
        }),
      ),
    ).toBe(false);

    // B4: seated/lying/prone/supine on FREE; excludes floor, ball, on the ground
    const b4 = ruleById('B4');
    expect(
      b4.test(
        sampleExercise({
          id: 'fx:Lying_Dumbbell_Tricep_Extension',
          name: 'Lying Dumbbell Tricep Extension',
          equipment: 'dumbbell',
          movementPattern: 'isolationUpper',
        }),
      ),
    ).toBe(true);
    expect(
      b4.test(
        sampleExercise({
          id: 'fx:Lying_Ball_Press',
          name: 'Lying Dumbbell Press on Exercise Ball',
          equipment: 'dumbbell',
          movementPattern: 'isolationUpper',
        }),
      ),
    ).toBe(false);
    expect(
      b4.test(
        sampleExercise({
          id: 'fx:Lying_Ground_Curl',
          name: 'Supine Curl on the Ground',
          equipment: 'dumbbell',
          movementPattern: 'isolationUpper',
        }),
      ),
    ).toBe(false);

    // B5: hip thrust, bulgarian, rear-foot-elevated, preacher, spider curl, pullover; excludes machine
    const b5 = ruleById('B5');
    expect(
      b5.test(
        sampleExercise({
          id: 'fx:cs-bulgarian-split-squat',
          name: 'Bulgarian Split Squat',
          equipment: 'dumbbell',
          movementPattern: 'lunge',
        }),
      ),
    ).toBe(true);
    expect(
      b5.test(
        sampleExercise({
          id: 'fx:cs-machine-hip-thrust',
          name: 'Hip Thrust Machine',
          equipment: 'machine',
          movementPattern: 'hinge',
        }),
      ),
    ).toBe(false);

    // B6: decline + core
    const b6 = ruleById('B6');
    expect(
      b6.test(
        sampleExercise({
          id: 'fx:Decline_Crunch',
          name: 'Decline Crunch',
          equipment: 'bodyweight',
          movementPattern: 'core',
        }),
      ),
    ).toBe(true);
    expect(
      b6.test(
        sampleExercise({
          id: 'fx:Reverse_Crunch',
          name: 'Reverse Crunch',
          equipment: 'bodyweight',
          movementPattern: 'core',
        }),
      ),
    ).toBe(false);

    // K1: barbell squat or lunge; excludes hack, jefferson, sissy, thruster, from the floor
    const k1 = ruleById('K1');
    expect(
      k1.test(
        sampleExercise({
          id: 'fx:Barbell_Squat',
          name: 'Barbell Back Squat',
          equipment: 'barbell',
          movementPattern: 'squat',
        }),
      ),
    ).toBe(true);
    for (const excluded of [
      'Barbell Hack Squat',
      'Jefferson Squat',
      'Weighted Sissy Squat',
      'Barbell Thruster',
      'Squat From The Floor',
    ]) {
      expect(
        k1.test(
          sampleExercise({
            id: 'fx:Excluded_Squat',
            name: excluded,
            equipment: 'barbell',
            movementPattern: 'squat',
          }),
        ),
      ).toBe(false);
    }

    // K2: barbell horizontalPush or bench/floor/board press; excludes pullover
    const k2 = ruleById('K2');
    expect(
      k2.test(
        sampleExercise({
          id: 'fx:Floor_Press',
          name: 'Floor Press',
          equipment: 'barbell',
          movementPattern: 'horizontalPull',
        }),
      ),
    ).toBe(true);
    expect(
      k2.test(
        sampleExercise({
          id: 'fx:Wide-Grip_Decline_Barbell_Pullover',
          name: 'Wide-Grip Decline Barbell Pullover',
          equipment: 'barbell',
          movementPattern: 'horizontalPush',
        }),
      ),
    ).toBe(false);

    // K3: barbell verticalPush matching press/jerk keywords
    const k3 = ruleById('K3');
    expect(
      k3.test(
        sampleExercise({
          id: 'fx:Standing_Military_Press',
          name: 'Barbell Overhead Press',
          equipment: 'barbell',
          movementPattern: 'verticalPush',
        }),
      ),
    ).toBe(true);
    expect(
      k3.test(
        sampleExercise({
          id: 'fx:Landmine_Linear_Jammer',
          name: 'Landmine Linear Jammer',
          equipment: 'barbell',
          movementPattern: 'verticalPush',
        }),
      ),
    ).toBe(false);

    // K4: barbell good morning, rack pull, pin press, standing calf
    const k4 = ruleById('K4');
    expect(
      k4.test(
        sampleExercise({
          id: 'fx:Rack_Pulls',
          name: 'Rack Pulls',
          equipment: 'barbell',
          movementPattern: 'hinge',
        }),
      ),
    ).toBe(true);
    expect(
      k4.test(
        sampleExercise({
          id: 'fx:Barbell_Deadlift',
          name: 'Barbell Deadlift',
          equipment: 'barbell',
          movementPattern: 'hinge',
        }),
      ),
    ).toBe(false);

    // K5: bodyweight inverted row
    const k5 = ruleById('K5');
    expect(
      k5.test(
        sampleExercise({
          id: 'fx:Inverted_Row',
          name: 'Inverted Row',
          equipment: 'bodyweight',
          movementPattern: 'horizontalPull',
        }),
      ),
    ).toBe(true);
    expect(
      k5.test(
        sampleExercise({
          id: 'fx:Inverted_Row_with_Straps',
          name: 'Inverted Row with Straps',
          equipment: 'other',
          movementPattern: 'horizontalPull',
        }),
      ),
    ).toBe(false);

    // P1: pull-up/chin-up/muscle-up; excludes machine and chin to chest
    const p1 = ruleById('P1');
    expect(
      p1.test(
        sampleExercise({
          id: 'fx:Band_Assisted_Pull-Up',
          name: 'Band Assisted Pull-Up',
          equipment: 'band',
          movementPattern: 'verticalPull',
        }),
      ),
    ).toBe(true);
    expect(
      p1.test(
        sampleExercise({
          id: 'fx:Chin_To_Chest_Crunch',
          name: 'Chin To Chest Crunch',
          equipment: 'bodyweight',
          movementPattern: 'core',
        }),
      ),
    ).toBe(false);
    expect(
      p1.test(
        sampleExercise({
          id: 'fx:Machine_Assisted_Pullup',
          name: 'Machine Assisted Pull-Up',
          equipment: 'other',
          movementPattern: 'verticalPull',
        }),
      ),
    ).toBe(false);

    // P2: bodyweight or other hanging
    const p2 = ruleById('P2');
    expect(
      p2.test(
        sampleExercise({
          id: 'fx:Hanging_Leg_Raise',
          name: 'Hanging Leg Raise',
          equipment: 'bodyweight',
          movementPattern: 'core',
        }),
      ),
    ).toBe(true);
    expect(
      p2.test(
        sampleExercise({
          id: 'fx:Hang_Clean',
          name: 'Hanging Barbell Clean',
          equipment: 'barbell',
          movementPattern: 'hinge',
        }),
      ),
    ).toBe(false);

    // D1: bodyweight or other dips; excludes bench, machine, ring, rings, jerk, squat
    const d1 = ruleById('D1');
    expect(
      d1.test(
        sampleExercise({
          id: 'fx:Dips_-_Chest_Version',
          name: 'Chest Dip',
          equipment: 'bodyweight',
          movementPattern: 'horizontalPush',
        }),
      ),
    ).toBe(true);
    for (const excluded of ['Ring Dips', 'Bench Dips', 'Machine Dip', 'Jerk Dip Squat']) {
      expect(
        d1.test(
          sampleExercise({
            id: 'fx:Excluded_Dip',
            name: excluded,
            equipment: 'other',
            movementPattern: 'horizontalPush',
          }),
        ),
      ).toBe(false);
    }

    // D2: parallel bars
    const d2 = ruleById('D2');
    expect(
      d2.test(
        sampleExercise({
          id: 'fx:Knee_Hip_Raise_On_Parallel_Bars',
          name: 'Knee/Hip Raise On Parallel Bars',
          equipment: 'bodyweight',
          movementPattern: 'core',
        }),
      ),
    ).toBe(true);
    expect(
      d2.test(
        sampleExercise({
          id: 'fx:Plank',
          name: 'Forearm Plank',
          equipment: 'bodyweight',
          movementPattern: 'core',
        }),
      ),
    ).toBe(false);
  });
});

describe('[PG-8] curation/needs.csv parser and override application', () => {
  it('[PG-8] replaces rule results (including empty needs), canonicalizes order, and handles prototype keys safely', () => {
    const ex1 = sampleExercise({
      id: 'fx:Dumbbell_Bench_Press',
      name: 'Dumbbell Bench Press',
      equipment: 'dumbbell',
      movementPattern: 'horizontalPush',
    });
    const ex2 = sampleExercise({
      id: 'fx:Cable_Seated_Crunch',
      name: 'Cable Seated Crunch',
      equipment: 'cable',
      movementPattern: 'core',
    });
    const exCtor = sampleExercise({
      id: 'fx:constructor',
      name: 'Constructor Test Lift',
      equipment: 'barbell',
      movementPattern: 'hinge',
    });

    const validIds = new Set([ex1.id, ex2.id, exCtor.id]);
    const csv = [
      '\uFEFFid,needs,reason',
      'Dumbbell_Bench_Press,,Cleared in test',
      'Cable_Seated_Crunch,bench|rack,Out of order list canonicalized',
      'constructor,pullUpBar,Prototype key safety check',
      '',
    ].join('\r\n');

    const parsed = parseNeedsCsv(csv, validIds);
    expect(parsed.get('fx:Dumbbell_Bench_Press')?.needs).toEqual([]);
    expect(parsed.get('fx:Cable_Seated_Crunch')?.needs).toEqual(['rack', 'bench']);
    expect(parsed.get('fx:constructor')?.needs).toEqual(['pullUpBar']);
    expect(parsed.get('fx:toString')).toBeUndefined();

    const { exercises, audit } = applyNeedsAndAudit([ex1, ex2, exCtor], parsed);
    expect(exercises.map((e) => e.needs)).toEqual([[], ['rack', 'bench'], ['pullUpBar']]);
    expect(audit.changed).toEqual(['Cable_Seated_Crunch', 'Dumbbell_Bench_Press', 'constructor']);
    expect(audit.confirmed).toEqual([]);
  });

  it('[PG-8] fails with row-identifying messages on unknown id, unknown/repeated apparatus, duplicate id, empty reason, comma in reason, and bad header', () => {
    const validIds = new Set(['fx:Pullups', 'fx:Pushups']);

    expect(() => parseNeedsCsv('', validIds)).toThrow(/Empty curation\/needs\.csv/);
    expect(() => parseNeedsCsv('wrong,header\n', validIds)).toThrow(/row 1/);
    expect(() => parseNeedsCsv('id,needs,reason\nPullups,pullUpBar\n', validIds)).toThrow(
      /row 2 \("Pullups"\): expected 3 columns/,
    );
    expect(() =>
      parseNeedsCsv('id,needs,reason\nPullups,pullUpBar,Has, extra comma\n', validIds),
    ).toThrow(/row 2 \("Pullups"\): reason must not contain commas/);
    expect(() => parseNeedsCsv('id,needs,reason\n,pullUpBar,Some reason\n', validIds)).toThrow(
      /row 2: empty exercise id/,
    );
    expect(() =>
      parseNeedsCsv('id,needs,reason\nUnknown_Lift,bench,Some reason\n', validIds),
    ).toThrow(/row 2 \("Unknown_Lift"\): unknown exercise id/);
    expect(() =>
      parseNeedsCsv('id,needs,reason\nconstructor,bench,Some reason\n', validIds),
    ).toThrow(/row 2 \("constructor"\): unknown exercise id/);
    expect(() =>
      parseNeedsCsv('id,needs,reason\nfx:Pullups,pullUpBar,Prefixed id\n', validIds),
    ).toThrow(/row 2 \("fx:Pullups"\): id must not carry the "fx:" prefix/);
    expect(() =>
      parseNeedsCsv('id,needs,reason\nfx:constructor,bench,Some reason\n', validIds),
    ).toThrow(/row 2 \("fx:constructor"\): id must not carry the "fx:" prefix/);
    expect(() => parseNeedsCsv('id,needs,reason\nPullups,sled,Some reason\n', validIds)).toThrow(
      /row 2 \("Pullups"\): unknown apparatus "sled"/,
    );
    expect(() =>
      parseNeedsCsv('id,needs,reason\nPullups,bench|bench,Some reason\n', validIds),
    ).toThrow(/row 2 \("Pullups"\): repeated apparatus "bench"/);
    expect(() =>
      parseNeedsCsv(
        'id,needs,reason\nPullups,pullUpBar,First\nPullups,pullUpBar,Second\n',
        validIds,
      ),
    ).toThrow(/row 3 \("Pullups"\): duplicate exercise id/);
    expect(() => parseNeedsCsv('id,needs,reason\nPullups,pullUpBar,   \n', validIds)).toThrow(
      /row 2 \("Pullups"\): empty reason/,
    );
  });
});

describe('[PG-8] Instruction keyword audit and NOT_A_RACK phrase deletion', () => {
  it('[PG-8] strips every NOT_A_RACK whole-word phrase before the rack audit check without masking real rack hits', () => {
    expect(NOT_A_RACK).toHaveLength(11);
    for (const phrase of NOT_A_RACK) {
      const sentence = `hold the bar in ${phrase} while bracing your core.`;
      const stripped = stripNotARackPhrases(sentence);
      expect(AUDIT_KEYWORDS.rack.test(stripped), `phrase "${phrase}" should be stripped`).toBe(
        false,
      );

      const withPowerRack = `step out of the power rack in ${phrase}.`;
      expect(AUDIT_KEYWORDS.rack.test(stripNotARackPhrases(withPowerRack))).toBe(true);
    }
  });

  it('[PG-8] handles resolved hits, skips mobility exercises, respects needs.csv coverage, and fails build on unresolved hits', async () => {
    // 1. Resolved hit: bench already inferred by rule B1
    const resolvedBench = sampleExercise({
      id: 'fx:Barbell_Bench_Press_-_Medium_Grip',
      name: 'Barbell Bench Press',
      equipment: 'barbell',
      movementPattern: 'horizontalPush',
      instructions: ['Lie on a flat bench inside the power rack.'],
    });

    // 2. Mobility exercise: skipped even when instructions mention a bench and pull-up bar
    const mobilityStretch = sampleExercise({
      id: 'fx:One_Handed_Hang',
      name: 'One Handed Hang',
      equipment: 'other',
      movementPattern: 'mobility',
      instructions: ['Lie on a flat bench or hang from a pull-up bar in a squat rack.'],
    });

    // 3. Hit covered by a confirming empty needs.csv row
    const coveredByCsv = sampleExercise({
      id: 'fx:Crunches',
      name: 'Crunches',
      equipment: 'bodyweight',
      movementPattern: 'core',
      instructions: ['Lie on the floor or rest your calves on a bench.'],
    });

    // 4. Unresolved hit: cable curl mentioning a flat bench with no needs.csv entry
    const unresolvedEx = sampleExercise({
      id: 'fx:Unresolved_Cable_Curl',
      name: 'Cable Curl',
      equipment: 'cable',
      movementPattern: 'isolationUpper',
      instructions: ['Lie supine on a flat bench facing the low pulley.'],
    });

    const overrides = parseNeedsCsv(
      'id,needs,reason\nCrunches,,Floor exercise; bench is optional\n',
      new Set([resolvedBench.id, mobilityStretch.id, coveredByCsv.id, unresolvedEx.id]),
    );

    const okRun = applyNeedsAndAudit([resolvedBench, mobilityStretch, coveredByCsv], overrides);
    expect(okRun.audit.unresolvedHits).toEqual([]);
    expect(okRun.audit.confirmed).toEqual(['Crunches']);
    expect(() => {
      assertNoUnresolvedInstructionHits(okRun.audit);
    }).not.toThrow();

    const failRun = applyNeedsAndAudit(
      [resolvedBench, mobilityStretch, coveredByCsv, unresolvedEx],
      overrides,
    );
    expect(failRun.audit.unresolvedInstructionHits).toEqual({
      rack: 0,
      bench: 1,
      pullUpBar: 0,
      dipBars: 0,
    });
    expect(() => {
      assertNoUnresolvedInstructionHits(failRun.audit);
    }).toThrow(/fx:Unresolved_Cable_Curl \(bench: "bench"\)/);

    // Also verify transformExercisesCatalog fails when needsCsvText leaves an instruction hit unresolved
    await expect(
      transformExercisesCatalog(
        [
          {
            id: 'Unresolved_Rack_Deadlift',
            name: 'Unresolved Deadlift',
            force: 'pull',
            level: 'intermediate',
            mechanic: 'compound',
            equipment: 'barbell',
            primaryMuscles: ['hamstrings'],
            secondaryMuscles: ['glutes'],
            instructions: ['Set the bar inside a power rack and pull from the floor.'],
            category: 'powerlifting',
          },
        ],
        'id,name,aliases,equipment,loadType,trackingMode,movementPattern,unilateral,anchor,kx,restClass,defaultIncrementKg,defaultIncrementLb,bodyweightFraction,instructions\n',
        'slug,name,aliases,equipment,loadType,trackingMode,movementPattern,primaryMuscles,secondaryMuscles,unilateral,anchor,kx,restClass,defaultIncrementKg,defaultIncrementLb,bodyweightFraction,level,mechanic,force,instructions\n',
        'id,needs,reason\n',
      ),
    ).rejects.toThrow(/fx:Unresolved_Rack_Deadlift \(rack: "power rack"\)/);
  });

  it('[PG-8] fails the build when an apparatus keyword appears only in upstream instructions and is hidden by a curated rewrite without a needs.csv row', async () => {
    const upstreamItem = {
      id: 'Dumbbell_Flyes',
      name: 'Dumbbell Flyes',
      force: 'push' as const,
      level: 'beginner' as const,
      mechanic: 'isolation' as const,
      equipment: 'dumbbell',
      primaryMuscles: ['chest'],
      secondaryMuscles: ['shoulders'],
      instructions: [
        'Lie down on a flat bench with a dumbbell on each hand resting on top of your thighs.',
      ],
      category: 'strength',
    };
    const overridesRewritingInstructions = [
      'id,name,aliases,equipment,loadType,trackingMode,movementPattern,unilateral,anchor,kx,restClass,defaultIncrementKg,defaultIncrementLb,bodyweightFraction,instructions',
      'Dumbbell_Flyes,Flat Dumbbell Chest Fly,,,,,,,,,,,,,Lower the dumbbells in a wide arc with a soft elbow bend until you feel a stretch across your chest.|Squeeze your chest to bring the dumbbells back together.',
    ].join('\n');
    const emptyAdditions =
      'slug,name,aliases,equipment,loadType,trackingMode,movementPattern,primaryMuscles,secondaryMuscles,unilateral,anchor,kx,restClass,defaultIncrementKg,defaultIncrementLb,bodyweightFraction,level,mechanic,force,instructions\n';

    await expect(
      transformExercisesCatalog(
        [upstreamItem],
        overridesRewritingInstructions,
        emptyAdditions,
        'id,needs,reason\n',
      ),
    ).rejects.toThrow(/fx:Dumbbell_Flyes \(upstream bench: "bench"\)/);

    const resolved = await transformExercisesCatalog(
      [upstreamItem],
      overridesRewritingInstructions,
      emptyAdditions,
      'id,needs,reason\nDumbbell_Flyes,bench,Lying on a flat bench\n',
    );
    expect(resolved.exercises[0]?.needs).toEqual(['bench']);
    expect(resolved.needsAudit.unresolvedInstructionHits.bench).toBe(0);
    expect(resolved.needsAudit.unresolvedUpstreamInstructionHits.bench).toBe(0);
  });

  it('[PG-8] validates committed curation/needs.csv format and fixture exercises canonical needs', async () => {
    const needsCsv = await readFile(path.join(CURATION_DIR, 'needs.csv'), 'utf8');
    const lines = needsCsv.trim().split(/\r?\n/);
    expect(lines[0]).toBe('id,needs,reason');

    const fixtureBundle = CatalogExercisesFile.parse(
      JSON.parse(await readFile(path.join(FIXTURES_DIR, 'exercises.json'), 'utf8')),
    );
    for (const ex of fixtureBundle.exercises) {
      const canonical = APPARATUS.filter((a) => ex.needs.includes(a));
      expect(ex.needs).toEqual(canonical);
    }
  });
});

describe('[PG-8] Equipment fixes (Deliverable 5)', () => {
  it('[PG-8] applies equipment overrides to assisted machines, band pull-ups/curls, and parallel-bar raises', async () => {
    const [overridesCsv, additionsCsv, needsCsv] = await Promise.all([
      readFile(path.join(CURATION_DIR, 'exercises.csv'), 'utf8'),
      readFile(path.join(CURATION_DIR, 'additions.csv'), 'utf8'),
      readFile(path.join(CURATION_DIR, 'needs.csv'), 'utf8'),
    ]);

    const sampleUpstream = [
      {
        id: 'Band_Assisted_Pull-Up',
        name: 'Band Assisted Pull-Up',
        force: 'pull',
        level: 'beginner',
        mechanic: 'compound',
        equipment: 'other',
        primaryMuscles: ['lats'],
        secondaryMuscles: ['biceps'],
        instructions: ['Choke a band around the pull-up bar and pull your chin over the bar.'],
        category: 'strength',
      },
      {
        id: 'Seated_Band_Hamstring_Curl',
        name: 'Seated Band Hamstring Curl',
        force: 'pull',
        level: 'beginner',
        mechanic: 'isolation',
        equipment: 'other',
        primaryMuscles: ['hamstrings'],
        secondaryMuscles: [],
        instructions: ['Seat yourself on the bench and flex your knees against the band.'],
        category: 'strength',
      },
      {
        id: 'Knee_Hip_Raise_On_Parallel_Bars',
        name: 'Knee/Hip Raise On Parallel Bars',
        force: 'pull',
        level: 'beginner',
        mechanic: 'isolation',
        equipment: 'other',
        primaryMuscles: ['abdominals'],
        secondaryMuscles: [],
        instructions: ['Position your body on the vertical leg raise bench and lift your legs.'],
        category: 'strength',
      },
    ];

    const sampleIds = new Set(sampleUpstream.map((u) => u.id));
    const filteredOverrides = overridesCsv
      .split(/\r?\n/)
      .filter((line, idx) => idx === 0 || sampleIds.has(line.split(',')[0]?.trim() ?? ''))
      .join('\n');
    const filteredNeeds = needsCsv
      .split(/\r?\n/)
      .filter((line, idx) => {
        if (idx === 0) return true;
        const id = line.split(',')[0]?.trim() ?? '';
        return sampleIds.has(id) || id.startsWith('cs-');
      })
      .join('\n');

    const built = await transformExercisesCatalog(
      sampleUpstream,
      filteredOverrides,
      additionsCsv,
      filteredNeeds,
    );
    const byId = new Map(built.exercises.map((e) => [e.id, e]));

    expect(byId.get('fx:cs-assisted-pull-up-machine')).toMatchObject({
      equipment: 'machine',
      loadType: 'bodyweight',
      trackingMode: 'weightReps',
      needs: [],
    });
    expect(byId.get('fx:cs-assisted-dip-machine')).toMatchObject({
      equipment: 'machine',
      loadType: 'bodyweight',
      trackingMode: 'weightReps',
      needs: [],
    });
    expect(byId.get('fx:Band_Assisted_Pull-Up')).toMatchObject({
      equipment: 'band',
      loadType: 'none',
      trackingMode: 'reps',
      needs: ['pullUpBar'],
    });
    expect(byId.get('fx:Seated_Band_Hamstring_Curl')).toMatchObject({
      equipment: 'band',
      loadType: 'none',
      trackingMode: 'reps',
      needs: ['bench'],
    });
    expect(byId.get('fx:Knee_Hip_Raise_On_Parallel_Bars')).toMatchObject({
      equipment: 'bodyweight',
      loadType: 'none',
      trackingMode: 'reps',
      needs: ['dipBars'],
    });
  });
});

describe('[PG-8] Movement-pattern fixes (Deliverable 6)', () => {
  const EMPTY_OVERRIDES =
    'id,name,aliases,equipment,loadType,trackingMode,movementPattern,unilateral,anchor,kx,restClass,defaultIncrementKg,defaultIncrementLb,bodyweightFraction,instructions\n';
  const EMPTY_ADDITIONS =
    'slug,name,aliases,equipment,loadType,trackingMode,movementPattern,primaryMuscles,secondaryMuscles,unilateral,anchor,kx,restClass,defaultIncrementKg,defaultIncrementLb,bodyweightFraction,level,mechanic,force,instructions\n';

  it('[PG-8] classifies plural exercise names via PATTERN_NAME_REGEXES (Deliverable 6a)', async () => {
    expect(Object.keys(PATTERN_NAME_REGEXES)).toEqual([
      'lunge',
      'squat',
      'hinge',
      'verticalPull',
      'horizontalPull',
      'verticalPush',
      'horizontalPush',
    ]);

    const samples = [
      {
        id: 'Barbell_Step_Ups',
        name: 'Barbell Step Ups',
        force: 'push',
        level: 'intermediate',
        mechanic: 'compound',
        equipment: 'barbell',
        primaryMuscles: ['quadriceps'],
        secondaryMuscles: ['glutes'],
        instructions: ['Step onto the box.'],
        category: 'strength',
        expectedPattern: 'lunge',
        expectedRestClass: 'compound',
      },
      {
        id: 'Thrusters_Sample',
        name: 'Dumbbell Thrusters',
        force: 'push',
        level: 'intermediate',
        mechanic: 'compound',
        equipment: 'dumbbell',
        primaryMuscles: ['hamstrings'],
        secondaryMuscles: ['shoulders'],
        instructions: ['Squat and press overhead.'],
        category: 'strength',
        expectedPattern: 'squat',
        expectedRestClass: 'compound',
      },
      {
        id: 'Seated_Good_Mornings',
        name: 'Seated Good Mornings',
        force: 'pull',
        level: 'intermediate',
        mechanic: 'compound',
        equipment: 'barbell',
        primaryMuscles: ['lower back'],
        secondaryMuscles: ['glutes'],
        instructions: ['Hinge forward from the hips.'],
        category: 'powerlifting',
        expectedPattern: 'hinge',
        expectedRestClass: 'heavyCompound',
      },
      {
        id: 'Pull_Through',
        name: 'Pull Through',
        force: 'pull',
        level: 'beginner',
        mechanic: 'compound',
        equipment: 'cable',
        primaryMuscles: ['glutes'],
        secondaryMuscles: ['hamstrings'],
        instructions: ['Hinge at the hips holding the rope between your legs.'],
        category: 'strength',
        expectedPattern: 'hinge',
        expectedRestClass: 'compound',
      },
      {
        id: 'Physioball_Hip_Bridge',
        name: 'Physioball Hip Bridge',
        force: 'push',
        level: 'beginner',
        mechanic: 'compound',
        equipment: 'exercise ball',
        primaryMuscles: ['glutes'],
        secondaryMuscles: ['hamstrings'],
        instructions: ['Bridge your hips up on the ball.'],
        category: 'strength',
        expectedPattern: 'hinge',
        expectedRestClass: 'highRep',
      },
      {
        id: 'Mixed_Grip_Chin',
        name: 'Mixed Grip Chin',
        force: 'pull',
        level: 'intermediate',
        mechanic: 'compound',
        equipment: 'other',
        primaryMuscles: ['biceps'],
        secondaryMuscles: ['lats'],
        instructions: ['Pull your chin above the bar.'],
        category: 'strength',
        expectedPattern: 'verticalPull',
        expectedRestClass: 'highRep',
      },
      {
        id: 'Cable_Rope_Rear-Delt_Rows',
        name: 'Cable Rope Rear-Delt Rows',
        force: 'pull',
        level: 'beginner',
        mechanic: 'compound',
        equipment: 'cable',
        primaryMuscles: ['shoulders'],
        secondaryMuscles: ['middle back'],
        instructions: ['Row the rope toward your upper chest.'],
        category: 'strength',
        expectedPattern: 'horizontalPull',
        expectedRestClass: 'compound',
      },
      {
        id: 'Push_Jerks_Sample',
        name: 'Kettlebell Jerks',
        force: 'push',
        level: 'intermediate',
        mechanic: 'compound',
        equipment: 'kettlebells',
        primaryMuscles: ['triceps'],
        secondaryMuscles: ['shoulders'],
        instructions: ['Drive the bells overhead and drop underneath.'],
        category: 'olympic weightlifting',
        expectedPattern: 'verticalPush',
        expectedRestClass: 'compound',
      },
      {
        id: 'Bench_Dips',
        name: 'Bench Dips',
        force: 'push',
        level: 'beginner',
        mechanic: 'compound',
        equipment: 'body only',
        primaryMuscles: ['triceps'],
        secondaryMuscles: ['chest'],
        instructions: ['Lower your body in front of the bench and press up.'],
        category: 'strength',
        expectedPattern: 'horizontalPush',
        expectedRestClass: 'highRep',
      },
    ] as const;

    const built = await transformExercisesCatalog(samples, EMPTY_OVERRIDES, EMPTY_ADDITIONS);
    const byId = new Map(built.exercises.map((e) => [e.id, e]));
    for (const s of samples) {
      const ex = byId.get(`fx:${s.id}`);
      expect(ex?.movementPattern, `${s.id} movementPattern`).toBe(s.expectedPattern);
      expect(ex?.restClass, `${s.id} restClass`).toBe(s.expectedRestClass);
    }
  });

  it('[PG-8] classifies compound upper-body push fallback as horizontalPush while keeping pull and isolation unchanged (Deliverable 6b)', async () => {
    const samples = [
      {
        id: 'JM_Press',
        name: 'JM Press',
        force: 'push',
        level: 'intermediate',
        mechanic: 'compound',
        equipment: 'barbell',
        primaryMuscles: ['triceps'],
        secondaryMuscles: ['chest', 'shoulders'],
        instructions: ['Lower the barbell toward your upper chest and extend.'],
        category: 'powerlifting',
      },
      {
        id: 'Close-Grip_Dumbbell_Press',
        name: 'Close-Grip Dumbbell Press',
        force: 'push',
        level: 'beginner',
        mechanic: 'compound',
        equipment: 'dumbbell',
        primaryMuscles: ['triceps'],
        secondaryMuscles: ['chest'],
        instructions: ['Press the dumbbells together from chest level.'],
        category: 'strength',
      },
      {
        id: 'Drag_Curl',
        name: 'Drag Curl',
        force: 'pull',
        level: 'intermediate',
        mechanic: 'compound',
        equipment: 'barbell',
        primaryMuscles: ['biceps'],
        secondaryMuscles: ['forearms'],
        instructions: ['Drag the barbell up your torso keeping elbows back.'],
        category: 'strength',
      },
      {
        id: 'Wrist_Rotations_Sample',
        name: 'Standing Wrist Rotations',
        force: 'pull',
        level: null,
        mechanic: null,
        equipment: 'barbell',
        primaryMuscles: ['forearms'],
        secondaryMuscles: [],
        instructions: ['Rotate the wrists smoothly.'],
        category: 'strength',
      },
    ];

    const built = await transformExercisesCatalog(
      samples.map((s) => ({ ...s, level: s.level ?? 'beginner' })),
      EMPTY_OVERRIDES,
      EMPTY_ADDITIONS,
    );
    const byId = new Map(built.exercises.map((e) => [e.id, e]));

    expect(byId.get('fx:JM_Press')).toMatchObject({
      movementPattern: 'horizontalPush',
      restClass: 'heavyCompound',
      defaultIncrement: { kg: 2.5, lb: 5 },
      needs: ['rack', 'bench'],
    });
    expect(byId.get('fx:Close-Grip_Dumbbell_Press')).toMatchObject({
      movementPattern: 'horizontalPush',
      restClass: 'compound',
      defaultIncrement: { kg: 2.5, lb: 5 },
      needs: ['bench'],
    });
    expect(byId.get('fx:Drag_Curl')?.movementPattern).toBe('horizontalPull');
    expect(byId.get('fx:Wrist_Rotations_Sample')?.movementPattern).toBe('isolationUpper');
  });

  it('[PG-8] applies curation/exercises.csv movementPattern overrides with matching restClass and increments (Deliverable 6c)', async () => {
    const [overridesCsv, needsCsv] = await Promise.all([
      readFile(path.join(CURATION_DIR, 'exercises.csv'), 'utf8'),
      readFile(path.join(CURATION_DIR, 'needs.csv'), 'utf8'),
    ]);

    const samples = [
      {
        id: 'Wide-Grip_Decline_Barbell_Pullover',
        name: 'Wide-Grip Decline Barbell Pullover',
        force: 'pull',
        level: 'intermediate',
        mechanic: 'compound',
        equipment: 'barbell',
        primaryMuscles: ['chest'],
        secondaryMuscles: ['lats', 'triceps'],
        instructions: ['Lie on a decline bench and lower the barbell in an arc behind your head.'],
        category: 'strength',
      },
      {
        id: 'Calf_Press_On_The_Leg_Press_Machine',
        name: 'Calf Press On The Leg Press Machine',
        force: 'push',
        level: 'beginner',
        mechanic: 'isolation',
        equipment: 'machine',
        primaryMuscles: ['calves'],
        secondaryMuscles: [],
        instructions: ['Lower the safety bars and press with the balls of your feet.'],
        category: 'strength',
      },
      {
        id: 'Flutter_Kicks',
        name: 'Flutter Kicks',
        force: 'pull',
        level: 'beginner',
        mechanic: 'compound',
        equipment: 'body only',
        primaryMuscles: ['glutes'],
        secondaryMuscles: ['hamstrings'],
        instructions: ['On a flat bench lie facedown with hips on the edge and alternate kicks.'],
        category: 'strength',
      },
      {
        id: 'Wide_Stance_Stiff_Legs',
        name: 'Wide Stance Stiff Legs',
        force: 'pull',
        level: 'intermediate',
        mechanic: 'compound',
        equipment: 'barbell',
        primaryMuscles: ['hamstrings'],
        secondaryMuscles: ['glutes', 'lower back'],
        instructions: ['Hinge at the hips with a wide stance and neutral spine.'],
        category: 'powerlifting',
      },
    ];

    const sampleIds = new Set(samples.map((s) => s.id));
    const filteredOverrides = overridesCsv
      .split(/\r?\n/)
      .filter((line, idx) => idx === 0 || sampleIds.has(line.split(',')[0]?.trim() ?? ''))
      .join('\n');
    const filteredNeeds = needsCsv
      .split(/\r?\n/)
      .filter((line, idx) => idx === 0 || sampleIds.has(line.split(',')[0]?.trim() ?? ''))
      .join('\n');

    const built = await transformExercisesCatalog(
      samples,
      filteredOverrides,
      EMPTY_ADDITIONS,
      filteredNeeds,
    );
    const byId = new Map(built.exercises.map((e) => [e.id, e]));

    expect(byId.get('fx:Wide-Grip_Decline_Barbell_Pullover')).toMatchObject({
      movementPattern: 'isolationUpper',
      restClass: 'isolation',
      defaultIncrement: { kg: 1.25, lb: 2.5 },
      needs: ['bench'],
    });
    expect(byId.get('fx:Calf_Press_On_The_Leg_Press_Machine')).toMatchObject({
      movementPattern: 'isolationLower',
      restClass: 'isolation',
      defaultIncrement: { kg: 5, lb: 10 },
      needs: [],
    });
    expect(byId.get('fx:Flutter_Kicks')).toMatchObject({
      movementPattern: 'core',
      restClass: 'isolation',
      defaultIncrement: { kg: 0, lb: 0 },
      needs: ['bench'],
    });
    expect(byId.get('fx:Wide_Stance_Stiff_Legs')).toMatchObject({
      movementPattern: 'hinge',
      restClass: 'heavyCompound',
      defaultIncrement: { kg: 2.5, lb: 5 },
      needs: [],
    });
  });
});

describe('[PG-8] Substitution chain and template guards (Deliverables 7 & 8)', () => {
  it('[PG-8] passes on the committed fixture catalog and fails on missing chain member, missing template id, or unreachable member', async () => {
    const fixtureBundle = CatalogExercisesFile.parse(
      JSON.parse(await readFile(path.join(FIXTURES_DIR, 'exercises.json'), 'utf8')),
    );

    expect(() => {
      assertValidSubstitutionCatalog(fixtureBundle.exercises);
    }).not.toThrow();

    // 1. Missing chain member (not a template head)
    const withoutMember = fixtureBundle.exercises.filter((e) => e.id !== 'fx:Chin-Up');
    expect(() => {
      assertValidSubstitutionCatalog(withoutMember);
    }).toThrow(/missing chain ids \(1\): fx:Chin-Up/);

    // 2. Missing template id (including explicit TEMPLATE_EXERCISE_IDS check independent of chains)
    const withoutTemplate = fixtureBundle.exercises.filter((e) => e.id !== 'fx:Barbell_Squat');
    expect(() => {
      assertValidSubstitutionCatalog(withoutTemplate);
    }).toThrow(/missing template ids \(1\): fx:Barbell_Squat/);
    expect(() => {
      assertValidSubstitutionCatalog(fixtureBundle.exercises, {}, ['fx:Missing_Template_Only']);
    }).toThrow(/missing template ids \(1\): fx:Missing_Template_Only/);

    // 3. Unreachable chain member (member requires a superset of its head's kit)
    const withUnreachable = fixtureBundle.exercises.map((e) =>
      e.id === 'fx:Pushups'
        ? { ...e, equipment: 'barbell' as const, needs: ['rack' as const, 'bench' as const] }
        : e,
    );
    expect(() => {
      assertValidSubstitutionCatalog(withUnreachable);
    }).toThrow(/unreachable chain members.*fx:Barbell_Bench_Press_-_Medium_Grip -> fx:Pushups/);
  });

  it('[PG-8] fails buildFixtures when select.json lacks a chain or template exercise id', async () => {
    const { mkdtemp, rm, writeFile } = await import('node:fs/promises');
    const { tmpdir } = await import('node:os');
    const tmpDir = await mkdtemp(path.join(tmpdir(), 'castiron-b2b-guard-'));
    try {
      const selectRaw = JSON.parse(
        await readFile(path.join(FIXTURES_DIR, 'select.json'), 'utf8'),
      ) as { exerciseIds: string[] };

      const missingChainSelect = {
        ...selectRaw,
        exerciseIds: selectRaw.exerciseIds.filter((id) => id !== 'fx:Chin-Up'),
      };
      await writeFile(path.join(tmpDir, 'select.json'), JSON.stringify(missingChainSelect), 'utf8');
      await expect(
        buildFixtures({
          publicDataDir: path.join(tmpDir, 'unused-public'),
          fixturesDir: tmpDir,
          reportsDir: path.join(tmpDir, 'unused-reports'),
        }),
      ).rejects.toThrow(/missing chain ids \(1\): fx:Chin-Up/);

      const missingTemplateSelect = {
        ...selectRaw,
        exerciseIds: selectRaw.exerciseIds.filter((id) => id !== 'fx:Barbell_Squat'),
      };
      await writeFile(
        path.join(tmpDir, 'select.json'),
        JSON.stringify(missingTemplateSelect),
        'utf8',
      );
      await expect(
        buildFixtures({
          publicDataDir: path.join(tmpDir, 'unused-public'),
          fixturesDir: tmpDir,
          reportsDir: path.join(tmpDir, 'unused-reports'),
        }),
      ).rejects.toThrow(/missing template ids \(1\): fx:Barbell_Squat/);
    } finally {
      await rm(tmpDir, { recursive: true, force: true });
    }
  });
});

describe('[PG-8] B2c weighted-bodyweight heuristic and bar-exercise reclassification', () => {
  it('[PG-8] matches singular and plural pull-ups, chin-ups, bare chins and dips but not bench dips, chin crunches or chin stretches', () => {
    for (const name of [
      'Pull-Ups',
      'Pull-Up',
      'Pullups',
      'Pullup',
      'Chin-Ups',
      'Chin-Up',
      'Chins',
      'Chin',
      'Dips',
      'Dip',
      'Side To Side Chins',
      'Parallel Bar Dip',
      'Rocky Pull-Ups/Pulldowns',
      'Triceps Dip',
    ]) {
      expect(WEIGHTED_BODYWEIGHT_NAME_HEURISTIC.test(name), name).toBe(true);
    }
    for (const name of [
      'Bench Dips',
      'Bench Dip',
      'Weighted Bench Dip',
      'Gorilla Chin Crunch',
      'Chin To Chest Stretch',
      'Push-Up',
      'Bodyweight Mid Row',
      'One Handed Hang',
      'Muscle Up',
    ]) {
      expect(WEIGHTED_BODYWEIGHT_NAME_HEURISTIC.test(name), name).toBe(false);
    }
  });

  it('[PG-8] turns a partial exercises.csv row into bodyweight tracking for bar and dip-bar exercises, keeps the other cases, and fits only gyms with the apparatus', async () => {
    const [overridesCsv, additionsCsv, needsCsv] = await Promise.all([
      readFile(path.join(CURATION_DIR, 'exercises.csv'), 'utf8'),
      readFile(path.join(CURATION_DIR, 'additions.csv'), 'utf8'),
      readFile(path.join(CURATION_DIR, 'needs.csv'), 'utf8'),
    ]);
    const upstream = (
      id: string,
      name: string,
      extra: {
        equipment: string;
        category?: string;
        force?: string;
        mechanic?: string;
        primaryMuscles?: string[];
        instructions: string[];
      },
    ) => ({
      id,
      name,
      force: extra.force ?? 'pull',
      level: 'intermediate',
      mechanic: extra.mechanic ?? 'compound',
      equipment: extra.equipment,
      primaryMuscles: extra.primaryMuscles ?? ['lats'],
      secondaryMuscles: ['biceps'],
      instructions: extra.instructions,
      category: extra.category ?? 'strength',
    });
    const sampleUpstream = [
      upstream('One_Arm_Chin-Up', 'One Arm Chin-Up', {
        equipment: 'other',
        instructions: [
          'Hang from the chin-up bar with one hand and pull until the chin clears it.',
        ],
      }),
      upstream('Side_To_Side_Chins', 'Side To Side Chins', {
        equipment: 'other',
        instructions: ['Hang from the pull-up bar and pull toward one hand, then the other.'],
      }),
      upstream('Parallel_Bar_Dip', 'Parallel Bar Dip', {
        equipment: 'other',
        force: 'push',
        primaryMuscles: ['triceps'],
        instructions: ['Support yourself on the parallel bars and lower until the elbows bend.'],
      }),
      upstream('One_Handed_Hang', 'One Handed Hang', {
        equipment: 'other',
        category: 'strength',
        mechanic: 'isolation',
        instructions: ['Hold the chinup bar with one hand for a timed hang.'],
      }),
      upstream('Bodyweight_Mid_Row', 'Bodyweight Mid Row', {
        equipment: 'other',
        instructions: ['Row up from a hang on the pull-up bar.'],
      }),
      upstream('Muscle_Up', 'Muscle Up', {
        equipment: 'other',
        instructions: ['Grip the rings and pull and press above them.'],
      }),
      upstream('Weighted_Pull_Ups', 'Weighted Pull Ups', {
        equipment: 'other',
        instructions: ['Hang from the pull-up bar with a belt-mounted plate.'],
      }),
      upstream('Bench_Dips', 'Bench Dips', {
        equipment: 'body only',
        force: 'push',
        primaryMuscles: ['triceps'],
        instructions: ['Lower your hips toward the floor with hands on the bench.'],
      }),
      upstream('Gorilla_Chin_Crunch', 'Gorilla Chin Crunch', {
        equipment: 'body only',
        mechanic: 'isolation',
        primaryMuscles: ['abdominals'],
        instructions: ['Hang from the pull-up bar and curl the knees toward the chest.'],
      }),
    ];
    const sampleIds = new Set(sampleUpstream.map((u) => u.id));
    const keepRows = (csv: string, keepAdditions = false) =>
      csv
        .split(/\r?\n/)
        .filter((line, idx) => {
          if (idx === 0) return true;
          const id = line.split(',')[0]?.trim() ?? '';
          return sampleIds.has(id) || (keepAdditions && id.startsWith('cs-'));
        })
        .join('\n');

    const built = await transformExercisesCatalog(
      sampleUpstream,
      keepRows(overridesCsv),
      additionsCsv,
      keepRows(needsCsv, true),
    );
    const byId = new Map(built.exercises.map((e) => [e.id, e]));
    const weighted = {
      equipment: 'bodyweight',
      loadType: 'bodyweight',
      trackingMode: 'weightReps',
      bodyweightFraction: 1,
      defaultIncrement: { kg: 2.5, lb: 5 },
      restClass: 'compound',
    } as const;

    expect(byId.get('fx:One_Arm_Chin-Up')).toMatchObject({ ...weighted, needs: ['pullUpBar'] });
    expect(byId.get('fx:Side_To_Side_Chins')).toMatchObject({ ...weighted, needs: ['pullUpBar'] });
    expect(byId.get('fx:Parallel_Bar_Dip')).toMatchObject({ ...weighted, needs: ['dipBars'] });
    expect(byId.get('fx:One_Handed_Hang')).toMatchObject({
      equipment: 'bodyweight',
      needs: ['pullUpBar'],
    });
    // Bodyweight_Mid_Row is deliberately left as it was: it is an inverted hang with the legs
    // hooked over the bar, which is not a safe pick for a beginner training alone.
    expect(byId.get('fx:Bodyweight_Mid_Row')).toMatchObject({
      equipment: 'other',
      loadType: 'none',
      trackingMode: 'reps',
      needs: ['pullUpBar'],
    });
    // Rings, plate-loaded and bench-based or core variants stay as they were.
    expect(byId.get('fx:Muscle_Up')).toMatchObject({
      equipment: 'other',
      loadType: 'none',
      trackingMode: 'reps',
    });
    expect(byId.get('fx:Weighted_Pull_Ups')).toMatchObject({
      equipment: 'other',
      loadType: 'plateLoaded',
    });
    expect(byId.get('fx:Bench_Dips')).toMatchObject({ loadType: 'none', trackingMode: 'reps' });
    expect(byId.get('fx:Gorilla_Chin_Crunch')).toMatchObject({
      equipment: 'bodyweight',
      loadType: 'none',
      trackingMode: 'reps',
      needs: ['pullUpBar'],
    });

    const bodyweightGym = { equipment: [], apparatus: [] } as const;
    const barGym = { equipment: [], apparatus: ['pullUpBar'] } as const;
    const dipGym = { equipment: [], apparatus: ['dipBars'] } as const;
    for (const id of ['fx:One_Arm_Chin-Up', 'fx:Side_To_Side_Chins', 'fx:One_Handed_Hang']) {
      const ex = byId.get(id);
      if (ex === undefined) throw new Error(`Missing ${id}`);
      expect(fitsGym(ex, bodyweightGym), id).toBe(false);
      expect(fitsGym(ex, dipGym), id).toBe(false);
      expect(fitsGym(ex, barGym), id).toBe(true);
    }
    const dip = byId.get('fx:Parallel_Bar_Dip');
    if (dip === undefined) throw new Error('Missing Parallel_Bar_Dip');
    expect(fitsGym(dip, bodyweightGym)).toBe(false);
    expect(fitsGym(dip, barGym)).toBe(false);
    expect(fitsGym(dip, dipGym)).toBe(true);
  });

  it('[PG-8] leaves equipment-free exercises and non-bodyweight equipment on the old tracking rules', async () => {
    const built = await transformExercisesCatalog(
      [
        {
          id: 'Chin_Up_Machine_Row',
          name: 'Chin Up Machine Row',
          force: 'pull',
          level: 'beginner',
          mechanic: 'compound',
          equipment: 'machine',
          primaryMuscles: ['lats'],
          secondaryMuscles: ['biceps'],
          instructions: ['Pull the handles toward the torso.'],
          category: 'strength',
        },
      ],
      'id,name,aliases,equipment,loadType,trackingMode,movementPattern,unilateral,anchor,kx,restClass,defaultIncrementKg,defaultIncrementLb,bodyweightFraction,instructions\n',
      'slug,name,aliases,equipment,loadType,trackingMode,movementPattern,primaryMuscles,secondaryMuscles,unilateral,anchor,kx,restClass,defaultIncrementKg,defaultIncrementLb,bodyweightFraction,level,mechanic,force,instructions\n',
      'id,needs,reason\n',
    );
    expect(built.exercises.find((e) => e.id === 'fx:Chin_Up_Machine_Row')).toMatchObject({
      equipment: 'machine',
      loadType: 'stack',
      trackingMode: 'weightReps',
      bodyweightFraction: 0,
    });
  });
});

describe('[PG-8] B2c follow-up overrides for Snatch_Balance, Chair_Squat and the EZ-bar pair', () => {
  it('[PG-8] applies the committed overrides: snatch balance needs a rack, the EZ-bar pair is ezBar, the chair squat is a Smith lift', async () => {
    const [overridesCsv, needsCsv] = await Promise.all([
      readFile(path.join(CURATION_DIR, 'exercises.csv'), 'utf8'),
      readFile(path.join(CURATION_DIR, 'needs.csv'), 'utf8'),
    ]);
    const base = {
      level: 'intermediate',
      mechanic: 'compound',
      secondaryMuscles: [] as string[],
      category: 'strength',
    };
    const sampleUpstream = [
      {
        ...base,
        id: 'Snatch_Balance',
        name: 'Snatch Balance',
        force: 'push',
        equipment: 'barbell',
        primaryMuscles: ['quadriceps'],
        instructions: [
          'Start with the bar racked across the back of the shoulders in a wide grip.',
        ],
      },
      {
        ...base,
        id: 'Chair_Squat',
        name: 'Chair Squat',
        force: 'push',
        equipment: 'machine',
        primaryMuscles: ['quadriceps'],
        instructions: ['Set the bar height, unlock it and squat with the feet forward.'],
      },
      {
        ...base,
        id: 'Close-Grip_EZ_Bar_Curl',
        name: 'Close-Grip EZ Bar Curl',
        force: 'pull',
        mechanic: 'isolation',
        equipment: 'barbell',
        primaryMuscles: ['biceps'],
        instructions: ['Curl the bar with a close grip.'],
      },
      {
        ...base,
        id: 'Decline_EZ_Bar_Triceps_Extension',
        name: 'Decline EZ Bar Triceps Extension',
        force: 'push',
        mechanic: 'isolation',
        equipment: 'barbell',
        primaryMuscles: ['triceps'],
        instructions: ['Lie on the decline bench and extend the arms with the bar.'],
      },
    ];
    const sampleIds = new Set(sampleUpstream.map((u) => u.id));
    const keepRows = (csv: string) =>
      csv
        .split(/\r?\n/)
        .filter((line, idx) => idx === 0 || sampleIds.has(line.split(',')[0]?.trim() ?? ''))
        .join('\n');
    const built = await transformExercisesCatalog(
      sampleUpstream,
      keepRows(overridesCsv),
      'slug,name,aliases,equipment,loadType,trackingMode,movementPattern,primaryMuscles,secondaryMuscles,unilateral,anchor,kx,restClass,defaultIncrementKg,defaultIncrementLb,bodyweightFraction,level,mechanic,force,instructions\n',
      keepRows(needsCsv),
    );
    const byId = new Map(built.exercises.map((e) => [e.id, e]));

    expect(byId.get('fx:Snatch_Balance')).toMatchObject({ equipment: 'barbell', needs: ['rack'] });
    expect(byId.get('fx:Chair_Squat')).toMatchObject({
      equipment: 'smith',
      loadType: 'plateLoaded',
      trackingMode: 'weightReps',
      defaultIncrement: { kg: 5, lb: 10 },
      needs: [],
    });
    expect(byId.get('fx:Close-Grip_EZ_Bar_Curl')).toMatchObject({
      equipment: 'ezBar',
      loadType: 'barbell',
      trackingMode: 'weightReps',
    });
    expect(byId.get('fx:Decline_EZ_Bar_Triceps_Extension')).toMatchObject({
      equipment: 'ezBar',
      loadType: 'barbell',
      trackingMode: 'weightReps',
      needs: ['rack', 'bench'],
    });

    const chainMembers = new Set([
      ...Object.keys(SUBSTITUTION_CHAINS),
      ...Object.values(SUBSTITUTION_CHAINS).flat(),
      ...TEMPLATE_EXERCISE_IDS,
    ]);
    for (const id of byId.keys()) expect(chainMembers.has(id), id).toBe(false);
  });
});
