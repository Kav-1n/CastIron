/**
 * `data:exercises` — builds `/data/exercises.<hash>.json` from `yuhonas/free-exercise-db` metadata
 * at a pinned commit, curated with `tools/data/curation/exercises.csv` and expanded with
 * `tools/data/curation/additions.csv` (ARCHITECTURE §11.1, §11.4; ADR-0006 §4).
 *
 * No upstream photos or videos are included (ADR-0006 §4).
 */
import { readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import {
  Anchor,
  CatalogExercise,
  CatalogExercisesFile,
  EXERCISE_ID_RE,
  Equipment,
  ExerciseForce,
  ExerciseLevel,
  ExerciseMechanic,
  LoadType,
  MovementPattern,
  Muscle,
  RestClass,
  TrackingMode,
} from '@castiron/core/schema';
import {
  SUBSTITUTION_CHAINS,
  TEMPLATE_EXERCISE_IDS,
  missingChainIds,
  unreachableChainMembers,
} from '@castiron/core/training';
import { parseCsvStringRecords } from './lib/csv.ts';
import {
  type WrittenBundle,
  round3,
  writeHashedBundle,
  writeReportFile,
} from './lib/deterministic.ts';
import { CURATION_DIR, PUBLIC_DATA_DIR, REPORTS_DIR } from './lib/paths.ts';
import { ensureCachedSource } from './lib/sources.ts';
import { refreshStandaloneManifest } from './manifest.ts';
import {
  type NeedsAuditSummary,
  applyNeedsAndAudit,
  assertNoUnresolvedInstructionHits,
  parseNeedsCsv,
} from './needs.ts';
import {
  computeFallbackReport,
  computeMovementPatternBreakdown,
  computeNeedsBreakdown,
  computeSubstitutionPreview,
} from './substitution-report.ts';

export interface UpstreamExercise {
  readonly id: string;
  readonly name: string;
  readonly force: string | null;
  readonly level: string;
  readonly mechanic: string | null;
  readonly equipment: string | null;
  readonly primaryMuscles: readonly string[];
  readonly secondaryMuscles: readonly string[];
  readonly instructions: readonly string[];
  readonly category: string;
}

const MUSCLE_MAP: Readonly<Record<string, Muscle>> = {
  abdominals: 'abdominals',
  abductors: 'abductors',
  adductors: 'adductors',
  biceps: 'biceps',
  calves: 'calves',
  chest: 'chest',
  forearms: 'forearms',
  glutes: 'glutes',
  hamstrings: 'hamstrings',
  lats: 'lats',
  'lower back': 'lower-back',
  'lower-back': 'lower-back',
  'middle back': 'middle-back',
  'middle-back': 'middle-back',
  neck: 'neck',
  quadriceps: 'quadriceps',
  shoulders: 'shoulders',
  traps: 'traps',
  triceps: 'triceps',
};

const LOWER_BODY_MUSCLES = new Set<Muscle>([
  'quadriceps',
  'hamstrings',
  'glutes',
  'calves',
  'adductors',
  'abductors',
]);

/**
 * Heuristic plural-tolerant name regexes for movement-pattern classification in `inferDefaults`
 * (`yuhonas/free-exercise-db` has no movement-pattern field, and upstream names mix singular and
 * plural words such as "Step Ups", "Bench Dips", "Rows", and "Swings"). Curation overrides in
 * `curation/exercises.csv` correct lifts whose names or primary muscles mislead these heuristics.
 */
export const PATTERN_NAME_REGEXES = Object.freeze({
  lunge: /\b(lunges?|split squats?|step-ups?|step ups?)\b/i,
  squat: /\b(squats?|leg press(es)?|thrusters?)\b/i,
  hinge:
    /\b(deadlifts?|good mornings?|hip thrusts?|(glute|hip) bridges?|hyperextensions?|pull-throughs?|pull throughs?|swings?|cleans?|snatch(es)?)\b/i,
  verticalPull: /\b(pulldowns?|pull-ups?|pullups?|chin-ups?|chins?)\b/i,
  horizontalPull: /\brows?\b/i,
  verticalPush:
    /\b(shoulder press(es)?|military press(es)?|overhead press(es)?|push press(es)?|arnold|jerks?|handstand)\b/i,
  horizontalPush: /\b(bench press(es)?|push-ups?|pushups?|dips?|chest press(es)?)\b/i,
});

function mapMuscle(raw: string): Muscle {
  const mapped = MUSCLE_MAP[raw.trim().toLowerCase()];
  if (mapped === undefined) {
    throw new Error(`Unknown muscle "${raw}"`);
  }
  return mapped;
}

function mapEquipment(rawEquipment: string | null, id: string, name: string): Equipment {
  if (/^Smith_/i.test(id) || /\bsmith\b/i.test(name)) {
    return 'smith';
  }
  switch ((rawEquipment ?? 'body only').trim().toLowerCase()) {
    case 'barbell':
      return 'barbell';
    case 'e-z curl bar':
      return 'ezBar';
    case 'dumbbell':
      return 'dumbbell';
    case 'kettlebells':
      return 'kettlebell';
    case 'cable':
      return 'cable';
    case 'machine':
      return 'machine';
    case 'bands':
      return 'band';
    case 'body only':
      return 'bodyweight';
    case 'exercise ball':
    case 'foam roll':
    case 'medicine ball':
    case 'other':
      return 'other';
    default:
      throw new Error(`Unknown upstream equipment "${String(rawEquipment)}" on ${id}`);
  }
}

function inferUnilateral(name: string): boolean {
  return /\b(one-arm|one arm|single-arm|single arm|one-leg|one leg|single-leg|single leg|alternat|unilateral)\b/i.test(
    name,
  );
}

/**
 * Heuristic name matcher for exercises whose load is "body weight plus added weight": pull-ups,
 * chin-ups (including the bare words "chin" and "chins" used by some upstream names) and dips,
 * singular or plural. It is applied only to exercises whose effective equipment is `bodyweight`
 * (see `inferDefaults`) and then yields `loadType: 'bodyweight'`, `trackingMode: 'weightReps'`
 * and `bodyweightFraction: 1`.
 *
 * The negative lookahead keeps three families out: bench dips (the trailing word boundary is
 * deliberately absent so "Bench Dips" is excluded too; they are tracked as plain reps), chin
 * crunches (a core exercise hung from a bar) and stretches that merely mention a chin. Curated
 * rows in `curation/exercises.csv` always win over this heuristic.
 */
export const WEIGHTED_BODYWEIGHT_NAME_HEURISTIC =
  /^(?!.*(?:bench dip|crunch|stretch)).*\b(?:pull-ups?|pullups?|chin-ups?|chins?|dips?)\b/i;

function inferDefaults(
  raw: UpstreamExercise,
  equipment: Equipment,
  primaryMuscles: readonly Muscle[],
  mechanic: ExerciseMechanic | null,
  force: ExerciseForce | null,
  effectiveEquipment: Equipment = equipment,
): {
  loadType: LoadType;
  trackingMode: TrackingMode;
  movementPattern: MovementPattern;
  restClass: RestClass;
  defaultIncrement: { kg: number; lb: number };
  bodyweightFraction: number;
} {
  const category = raw.category.trim().toLowerCase();
  const name = raw.name;
  const rawEq = (raw.equipment ?? '').trim().toLowerCase();

  if (category === 'stretching' || rawEq === 'foam roll' || /\bsmr\b/i.test(name)) {
    return {
      loadType: 'none',
      trackingMode: 'time',
      movementPattern: 'mobility',
      restClass: 'highRep',
      defaultIncrement: { kg: 0, lb: 0 },
      bodyweightFraction: 0,
    };
  }

  if (category === 'cardio') {
    return {
      loadType: 'none',
      trackingMode: 'distanceTime',
      movementPattern: 'conditioning',
      restClass: 'highRep',
      defaultIncrement: { kg: 0, lb: 0 },
      bodyweightFraction: 0,
    };
  }

  if (force === 'static' && /\b(plank|hold|isometric|wall sit|bridge)\b/i.test(name)) {
    return {
      loadType: 'none',
      trackingMode: 'time',
      movementPattern: primaryMuscles[0] === 'abdominals' ? 'core' : 'mobility',
      restClass: 'highRep',
      defaultIncrement: { kg: 0, lb: 0 },
      bodyweightFraction: 0,
    };
  }

  if (/\b(farmer|yoke|walk|carry|prowler|sled)\b/i.test(name) && category === 'strongman') {
    const loadType: LoadType =
      equipment === 'dumbbell' ? 'dumbbell' : equipment === 'barbell' ? 'barbell' : 'plateLoaded';
    return {
      loadType,
      trackingMode: 'weightTime',
      movementPattern: 'carry',
      restClass: 'compound',
      defaultIncrement: { kg: 2.5, lb: 5 },
      bodyweightFraction: 0,
    };
  }

  // Movement pattern
  let movementPattern: MovementPattern;
  const firstPrimary = primaryMuscles[0] ?? 'chest';
  if (category === 'plyometrics' && (equipment === 'bodyweight' || equipment === 'other')) {
    movementPattern = 'conditioning';
  } else if (PATTERN_NAME_REGEXES.lunge.test(name)) {
    movementPattern = 'lunge';
  } else if (PATTERN_NAME_REGEXES.squat.test(name)) {
    movementPattern = 'squat';
  } else if (PATTERN_NAME_REGEXES.hinge.test(name)) {
    movementPattern = 'hinge';
  } else if (firstPrimary === 'abdominals') {
    movementPattern = 'core';
  } else if (mechanic === 'isolation') {
    movementPattern = LOWER_BODY_MUSCLES.has(firstPrimary) ? 'isolationLower' : 'isolationUpper';
  } else if (primaryMuscles.includes('lats') || PATTERN_NAME_REGEXES.verticalPull.test(name)) {
    movementPattern = 'verticalPull';
  } else if (
    primaryMuscles.includes('middle-back') ||
    primaryMuscles.includes('traps') ||
    PATTERN_NAME_REGEXES.horizontalPull.test(name)
  ) {
    movementPattern = 'horizontalPull';
  } else if (primaryMuscles.includes('shoulders') || PATTERN_NAME_REGEXES.verticalPush.test(name)) {
    movementPattern = 'verticalPush';
  } else if (primaryMuscles.includes('chest') || PATTERN_NAME_REGEXES.horizontalPush.test(name)) {
    movementPattern = 'horizontalPush';
  } else if (LOWER_BODY_MUSCLES.has(firstPrimary)) {
    movementPattern = mechanic === 'compound' ? 'squat' : 'isolationLower';
  } else if (mechanic === 'compound') {
    movementPattern = force === 'push' ? 'horizontalPush' : 'horizontalPull';
  } else {
    movementPattern = 'isolationUpper';
  }

  // Tracking mode, loadType & bodyweightFraction
  // `effectiveEquipment` is the equipment after curation overrides, so a bar exercise that
  // curation reclassifies from `other` to `bodyweight` gets the same weighted tracking.
  const isWeightedDipOrPullup =
    effectiveEquipment === 'bodyweight' && WEIGHTED_BODYWEIGHT_NAME_HEURISTIC.test(name);

  let loadType: LoadType;
  let trackingMode: TrackingMode;
  let bodyweightFraction = 0;

  switch (equipment) {
    case 'barbell':
    case 'ezBar':
      loadType = 'barbell';
      trackingMode = 'weightReps';
      break;
    case 'dumbbell':
    case 'kettlebell':
      loadType = 'dumbbell';
      trackingMode = 'weightReps';
      break;
    case 'cable':
      loadType = 'stack';
      trackingMode = 'weightReps';
      break;
    case 'smith':
      loadType = 'plateLoaded';
      trackingMode = 'weightReps';
      break;
    case 'machine':
      loadType = /\b(leg press|hack squat|calf press|t-bar|leverage)\b/i.test(name)
        ? 'plateLoaded'
        : 'stack';
      trackingMode = 'weightReps';
      break;
    case 'bodyweight':
      if (isWeightedDipOrPullup) {
        loadType = 'bodyweight';
        trackingMode = 'weightReps';
        bodyweightFraction = 1;
      } else {
        loadType = 'none';
        trackingMode = 'reps';
        bodyweightFraction = /\b(push-up|pushup)\b/i.test(name) ? 0.65 : 0;
      }
      break;
    case 'band':
      loadType = 'none';
      trackingMode = 'reps';
      break;
    case 'other':
      if (isWeightedDipOrPullup) {
        loadType = 'bodyweight';
        trackingMode = 'weightReps';
        bodyweightFraction = 1;
      } else if (
        category === 'strongman' ||
        /\b(weighted|trap bar|rickshaw|axle|car|sled)\b/i.test(name)
      ) {
        loadType = 'plateLoaded';
        trackingMode = 'weightReps';
      } else {
        loadType = 'none';
        trackingMode = 'reps';
      }
      break;
  }

  // Default increment (science.md §10)
  let defaultIncrement: { kg: number; lb: number };
  if (loadType === 'none') {
    defaultIncrement = { kg: 0, lb: 0 };
  } else if (equipment === 'machine' && loadType === 'stack') {
    defaultIncrement = { kg: 5, lb: 10 };
  } else if (loadType === 'plateLoaded' && LOWER_BODY_MUSCLES.has(firstPrimary)) {
    defaultIncrement = { kg: 5, lb: 10 };
  } else if (movementPattern === 'isolationUpper') {
    defaultIncrement = { kg: 1.25, lb: 2.5 };
  } else {
    defaultIncrement = { kg: 2.5, lb: 5 };
  }

  // Rest class (science.md §11)
  let restClass: RestClass;
  if (loadType === 'none') {
    restClass = movementPattern === 'core' ? 'isolation' : 'highRep';
  } else if (
    equipment === 'barbell' &&
    (movementPattern === 'squat' ||
      movementPattern === 'hinge' ||
      movementPattern === 'horizontalPush' ||
      movementPattern === 'verticalPush' ||
      movementPattern === 'horizontalPull')
  ) {
    restClass = 'heavyCompound';
  } else if (
    movementPattern === 'isolationUpper' ||
    movementPattern === 'isolationLower' ||
    movementPattern === 'core'
  ) {
    restClass = 'isolation';
  } else {
    restClass = 'compound';
  }

  return {
    loadType,
    trackingMode,
    movementPattern,
    restClass,
    defaultIncrement,
    bodyweightFraction,
  };
}

function splitPipeList(raw: string): string[] {
  const trimmed = raw.trim();
  if (trimmed.length === 0) return [];
  return trimmed
    .split('|')
    .map((s) => s.trim())
    .filter((s) => s.length > 0);
}

function cleanInstructions(
  lines: readonly string[],
  fullId: string,
  exerciseName: string,
): string[] {
  const cleaned = lines.map((l) => l.trim()).filter((l) => l.length > 0);
  if (cleaned.length === 0) {
    throw new Error(`Exercise "${fullId}" ("${exerciseName}") has no instructions`);
  }
  return cleaned;
}

export interface ExercisesBuildResult {
  readonly upstreamCount: number;
  readonly overridesApplied: number;
  readonly additionsCount: number;
  readonly invalidIdMismatches: string[];
  readonly exercises: CatalogExercise[];
  readonly needsAudit: NeedsAuditSummary;
}

export async function transformExercisesCatalog(
  upstream: readonly UpstreamExercise[],
  overridesCsvText: string,
  additionsCsvText: string,
  needsCsvText?: string,
): Promise<ExercisesBuildResult> {
  const { records: overrideRows } = await parseCsvStringRecords(overridesCsvText);
  const { records: additionRows } = await parseCsvStringRecords(additionsCsvText);

  const overridesById = new Map<string, Record<string, string>>();
  for (const row of overrideRows) {
    const rawId = (row.id ?? '').trim();
    if (rawId.length === 0) continue;
    const normId = rawId.startsWith('fx:') ? rawId.slice(3) : rawId;
    if (overridesById.has(normId)) {
      throw new Error(`Duplicate exercise override id "${normId}" in curation/exercises.csv`);
    }
    overridesById.set(normId, row);
  }

  const invalidIdMismatches: string[] = [];
  const seenIds = new Set<string>();
  const upstreamInstructionsById = new Map<string, readonly string[]>();
  const exercises: CatalogExercise[] = [];
  let overridesApplied = 0;

  for (const raw of upstream) {
    const fullId = `fx:${raw.id}`;
    if (!EXERCISE_ID_RE.test(fullId)) {
      invalidIdMismatches.push(fullId);
    }
    if (seenIds.has(fullId)) {
      throw new Error(`Duplicate upstream exercise id "${fullId}"`);
    }
    seenIds.add(fullId);
    upstreamInstructionsById.set(fullId, raw.instructions);

    const primaryMuscles: Muscle[] = [];
    const primarySet = new Set<Muscle>();
    for (const m of raw.primaryMuscles) {
      const mapped = mapMuscle(m);
      if (!primarySet.has(mapped)) {
        primarySet.add(mapped);
        primaryMuscles.push(mapped);
      }
    }

    const secondaryMuscles: Muscle[] = [];
    const secondarySet = new Set<Muscle>();
    for (const m of raw.secondaryMuscles) {
      const mapped = mapMuscle(m);
      if (!primarySet.has(mapped) && !secondarySet.has(mapped)) {
        secondarySet.add(mapped);
        secondaryMuscles.push(mapped);
      }
    }

    const level = ExerciseLevel.parse(raw.level.trim().toLowerCase());
    const mechanic =
      raw.mechanic === null || raw.mechanic.trim() === ''
        ? null
        : ExerciseMechanic.parse(raw.mechanic.trim().toLowerCase());
    const force =
      raw.force === null || raw.force.trim() === ''
        ? null
        : ExerciseForce.parse(raw.force.trim().toLowerCase());

    const baseEquipment = mapEquipment(raw.equipment, raw.id, raw.name);
    const ov = overridesById.get(raw.id);
    const overrideEquipment =
      ov?.equipment && ov.equipment.trim() !== '' ? Equipment.parse(ov.equipment.trim()) : null;
    const defaults = inferDefaults(
      raw,
      baseEquipment,
      primaryMuscles,
      mechanic,
      force,
      overrideEquipment ?? baseEquipment,
    );

    if (ov !== undefined) {
      overridesApplied++;
    }

    const name = ov?.name && ov.name.trim() !== '' ? ov.name.trim() : raw.name.trim();
    const aliases = ov?.aliases ? splitPipeList(ov.aliases) : [];
    const equipment = overrideEquipment ?? baseEquipment;
    const loadType =
      ov?.loadType && ov.loadType.trim() !== ''
        ? LoadType.parse(ov.loadType.trim())
        : defaults.loadType;
    const trackingMode =
      ov?.trackingMode && ov.trackingMode.trim() !== ''
        ? TrackingMode.parse(ov.trackingMode.trim())
        : defaults.trackingMode;
    const movementPattern =
      ov?.movementPattern && ov.movementPattern.trim() !== ''
        ? MovementPattern.parse(ov.movementPattern.trim())
        : defaults.movementPattern;
    const unilateral =
      ov?.unilateral && ov.unilateral.trim() !== ''
        ? ov.unilateral.trim() === 'true'
        : inferUnilateral(raw.name);
    const anchor = ov?.anchor && ov.anchor.trim() !== '' ? Anchor.parse(ov.anchor.trim()) : null;
    const kx = ov?.kx && ov.kx.trim() !== '' ? round3(Number(ov.kx.trim())) : null;
    const restClass =
      ov?.restClass && ov.restClass.trim() !== ''
        ? RestClass.parse(ov.restClass.trim())
        : defaults.restClass;
    const defaultIncrement = {
      kg:
        ov?.defaultIncrementKg && ov.defaultIncrementKg.trim() !== ''
          ? round3(Number(ov.defaultIncrementKg.trim()))
          : defaults.defaultIncrement.kg,
      lb:
        ov?.defaultIncrementLb && ov.defaultIncrementLb.trim() !== ''
          ? round3(Number(ov.defaultIncrementLb.trim()))
          : defaults.defaultIncrement.lb,
    };
    const bodyweightFraction =
      ov?.bodyweightFraction && ov.bodyweightFraction.trim() !== ''
        ? round3(Number(ov.bodyweightFraction.trim()))
        : defaults.bodyweightFraction;
    const instructions =
      ov?.instructions && ov.instructions.trim() !== ''
        ? splitPipeList(ov.instructions)
        : cleanInstructions(raw.instructions, fullId, name);

    exercises.push(
      CatalogExercise.parse({
        id: fullId,
        name,
        aliases,
        equipment,
        loadType,
        trackingMode,
        movementPattern,
        primaryMuscles,
        secondaryMuscles,
        unilateral,
        anchor,
        kx,
        restClass,
        defaultIncrement,
        bodyweightFraction,
        instructions,
        level,
        mechanic,
        force,
      }),
    );
  }

  if (overridesApplied !== overridesById.size) {
    const upstreamIds = new Set(upstream.map((u) => u.id));
    const unmatched = [...overridesById.keys()].filter((id) => !upstreamIds.has(id));
    throw new Error(`Unmatched override ids in curation/exercises.csv: ${unmatched.join(', ')}`);
  }

  // Append Castiron additions (`fx:cs-<slug>`)
  for (const row of additionRows) {
    const slug = (row.slug ?? '').trim();
    if (slug.length === 0) continue;
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug)) {
      throw new Error(`Invalid addition slug "${slug}" in curation/additions.csv`);
    }
    const fullId = `fx:cs-${slug}`;
    if (seenIds.has(fullId)) {
      throw new Error(`Duplicate exercise id "${fullId}" in curation/additions.csv`);
    }
    seenIds.add(fullId);

    const primaryMuscles = splitPipeList(row.primaryMuscles ?? '').map(mapMuscle);
    const primarySet = new Set(primaryMuscles);
    const secondaryMuscles = splitPipeList(row.secondaryMuscles ?? '')
      .map(mapMuscle)
      .filter((m) => !primarySet.has(m));

    const additionName = (row.name ?? '').trim();
    const additionInstructions = cleanInstructions(
      splitPipeList(row.instructions ?? ''),
      fullId,
      additionName,
    );

    exercises.push(
      CatalogExercise.parse({
        id: fullId,
        name: additionName,
        aliases: splitPipeList(row.aliases ?? ''),
        equipment: Equipment.parse((row.equipment ?? '').trim()),
        loadType: LoadType.parse((row.loadType ?? '').trim()),
        trackingMode: TrackingMode.parse((row.trackingMode ?? '').trim()),
        movementPattern: MovementPattern.parse((row.movementPattern ?? '').trim()),
        primaryMuscles,
        secondaryMuscles,
        unilateral: (row.unilateral ?? '').trim() === 'true',
        anchor: row.anchor && row.anchor.trim() !== '' ? Anchor.parse(row.anchor.trim()) : null,
        kx: row.kx && row.kx.trim() !== '' ? round3(Number(row.kx.trim())) : null,
        restClass: RestClass.parse((row.restClass ?? '').trim()),
        defaultIncrement: {
          kg: round3(Number((row.defaultIncrementKg ?? '0').trim())),
          lb: round3(Number((row.defaultIncrementLb ?? '0').trim())),
        },
        bodyweightFraction: round3(Number((row.bodyweightFraction ?? '0').trim())),
        instructions: additionInstructions,
        level: ExerciseLevel.parse((row.level ?? '').trim()),
        mechanic:
          row.mechanic && row.mechanic.trim() !== ''
            ? ExerciseMechanic.parse(row.mechanic.trim())
            : null,
        force: row.force && row.force.trim() !== '' ? ExerciseForce.parse(row.force.trim()) : null,
      }),
    );
  }

  exercises.sort((a, b) => (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const needsOverrides =
    needsCsvText !== undefined ? parseNeedsCsv(needsCsvText, seenIds) : new Map();
  const { exercises: exercisesWithNeeds, audit: needsAudit } = applyNeedsAndAudit(
    exercises,
    needsOverrides,
    upstreamInstructionsById,
  );
  if (needsCsvText !== undefined) {
    assertNoUnresolvedInstructionHits(needsAudit);
  }
  const validatedExercises = exercisesWithNeeds.map((ex) => CatalogExercise.parse(ex));

  return {
    upstreamCount: upstream.length,
    overridesApplied,
    additionsCount: validatedExercises.length - upstream.length,
    invalidIdMismatches,
    exercises: validatedExercises,
    needsAudit,
  };
}

/**
 * Verifies that every exercise in `templateIds` and `chains` (heads and members) is present in
 * `exercises` and that no chain member is unreachable (its equipment + `needs` is a superset of its
 * head's). Throws an Error listing every offending id or `head -> member` pair.
 */
export function assertValidSubstitutionCatalog(
  exercises: readonly CatalogExercise[],
  chains: Readonly<Record<string, readonly string[]>> = SUBSTITUTION_CHAINS,
  templateIds: readonly string[] = TEMPLATE_EXERCISE_IDS,
): void {
  const lookup = new Map<string, CatalogExercise>(exercises.map((e) => [e.id, e]));
  const missingTemplates = [...new Set(templateIds.filter((id) => !lookup.has(id)))].sort((a, b) =>
    a < b ? -1 : a > b ? 1 : 0,
  );
  const missingChains = missingChainIds(chains, (id) => lookup.has(id));
  const unreachable = unreachableChainMembers(chains, lookup);

  if (missingTemplates.length === 0 && missingChains.length === 0 && unreachable.length === 0) {
    return;
  }

  const parts: string[] = [];
  if (missingTemplates.length > 0) {
    parts.push(`missing template ids (${missingTemplates.length}): ${missingTemplates.join(', ')}`);
  }
  if (missingChains.length > 0) {
    parts.push(`missing chain ids (${missingChains.length}): ${missingChains.join(', ')}`);
  }
  if (unreachable.length > 0) {
    const pairs = unreachable.map((u) => `${u.head} -> ${u.member}`);
    parts.push(`unreachable chain members (${pairs.length}): ${pairs.join(', ')}`);
  }
  throw new Error(`Substitution catalog guard failed — ${parts.join('; ')}`);
}

export async function buildExercises(
  options: {
    outDir?: string;
    reportsDir?: string;
    cacheDir?: string;
    curationDir?: string;
    updateManifest?: boolean;
  } = {},
): Promise<WrittenBundle & { count: number }> {
  const outDir = options.outDir ?? PUBLIC_DATA_DIR;
  const reportsDir = options.reportsDir ?? REPORTS_DIR;
  const curationDir = options.curationDir ?? CURATION_DIR;

  const { path: jsonPath, source } = await ensureCachedSource('free-exercise-db', {
    ...(options.cacheDir !== undefined ? { cacheDir: options.cacheDir } : {}),
  });

  const [rawJson, overridesCsv, additionsCsv, needsCsv] = await Promise.all([
    readFile(jsonPath, 'utf8'),
    readFile(path.join(curationDir, 'exercises.csv'), 'utf8'),
    readFile(path.join(curationDir, 'additions.csv'), 'utf8'),
    readFile(path.join(curationDir, 'needs.csv'), 'utf8'),
  ]);

  const upstream = JSON.parse(rawJson) as UpstreamExercise[];
  const built = await transformExercisesCatalog(upstream, overridesCsv, additionsCsv, needsCsv);

  if (built.invalidIdMismatches.length > 0) {
    throw new Error(
      `Upstream exercise IDs failed EXERCISE_ID_RE: ${built.invalidIdMismatches.join(', ')}`,
    );
  }

  assertValidSubstitutionCatalog(built.exercises);

  const commit = source.commit;
  if (commit === undefined) {
    throw new Error('Missing commit hash on free-exercise-db in sources.json');
  }

  const payload = CatalogExercisesFile.parse({
    format: 1,
    source: {
      repo: 'yuhonas/free-exercise-db',
      commit,
    },
    count: built.exercises.length,
    exercises: built.exercises,
  });

  const written = await writeHashedBundle(outDir, 'exercises', payload);

  const byAnchor: Record<string, number> = {};
  const byTrackingMode: Record<string, number> = {};
  const byLoadType: Record<string, number> = {};
  for (const ex of payload.exercises) {
    if (ex.anchor !== null) {
      byAnchor[ex.anchor] = (byAnchor[ex.anchor] ?? 0) + 1;
    }
    byTrackingMode[ex.trackingMode] = (byTrackingMode[ex.trackingMode] ?? 0) + 1;
    byLoadType[ex.loadType] = (byLoadType[ex.loadType] ?? 0) + 1;
  }

  await writeReportFile(reportsDir, 'exercises', {
    script: 'exercises',
    source: {
      repo: 'yuhonas/free-exercise-db',
      commit,
      url: source.url,
      sha256: source.sha256,
    },
    inputCount: built.upstreamCount,
    curation: {
      overridesApplied: built.overridesApplied,
      additionsCount: built.additionsCount,
      exerciseIdRegexMismatches: built.invalidIdMismatches.length,
    },
    outputCount: payload.count,
    dropped: {},
    breakdown: {
      byAnchor,
      byLoadType,
      byMovementPattern: computeMovementPatternBreakdown(payload.exercises),
      byNeeds: computeNeedsBreakdown(payload.exercises),
      byTrackingMode,
    },
    needsAudit: {
      changed: built.needsAudit.changed,
      confirmed: built.needsAudit.confirmed,
      ruleHits: built.needsAudit.ruleHits,
      unresolvedInstructionHits: built.needsAudit.unresolvedInstructionHits,
      unresolvedUpstreamInstructionHits: built.needsAudit.unresolvedUpstreamInstructionHits,
    },
    substitutionPreview: computeSubstitutionPreview(payload.exercises),
    fallback: computeFallbackReport(payload.exercises),
    output: {
      filename: written.filename,
      sha256: written.sha256,
      sizes: written.sizes,
    },
  });

  if (options.updateManifest !== false) {
    await refreshStandaloneManifest({
      outDir,
      reportsDir,
      preferredSource: written.previousManifestSource,
      scriptName: 'exercises',
    });
  }

  return { ...written, count: payload.count };
}

if (process.argv[1] !== undefined && fileURLToPath(import.meta.url) === process.argv[1]) {
  const res = await buildExercises();
  console.log(
    `[data:exercises] wrote ${res.filename} (${res.count} exercises, ${res.sizes.brotliBytes} B Brotli)`,
  );
}
