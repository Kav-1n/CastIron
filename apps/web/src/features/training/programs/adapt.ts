/**
 * Pure gym-adaptation, template coverage/fit evaluation, onboarding recommendation, and
 * `programTemplateOps` builder (PRD PG-2, PG-8, ON-3; B6b-1 deliverables 3 & 6).
 *
 * Pure and deterministic: no Dexie reads/writes, no network calls.
 */
import type {
  Day,
  GymProfile,
  MassUnit,
  PlannedSet,
  ProgramSchedule,
  ProgramTemplate,
  RoutineExercise,
  TableRecord,
} from '@castiron/core/schema';
import {
  BARBELL_PROGRAM_REQUIREMENT,
  bodyweightRepTarget,
  fitRoutineToGym,
  fitsGym,
  meetsRequirement,
  missingFor,
  type GymLike,
  type MissingKit,
  type SubstitutionCandidate,
  type SubstitutionReason,
} from '@castiron/core/training';
import type { PutInput, WriteOp } from '@/db';
import { formatNeedsLine } from '../copy';
import { PG8_PROGRAM_COPY } from '../progression/copy';
import {
  default531TrainingMaxes,
  defaultGzclpState,
  type SchemeState531,
  type SchemeStateGzclp,
} from '../progression/schemes';
import { buildPlannedSets, PROGRAM_TEMPLATE_SPECS, type ProgramTemplateSpec } from './templates';

/** Extended candidate with optional `trackingMode` (catalog rows always have it). */
export interface AdaptCandidate extends SubstitutionCandidate {
  readonly trackingMode?: 'weightReps' | 'reps' | 'time' | 'distanceTime' | 'weightTime';
}

export interface SlotSwapDetail {
  readonly slotKey: string;
  readonly slotIndex: number;
  readonly fromId: string;
  readonly fromName: string;
  readonly toId: string;
  readonly toName: string;
  readonly reason: SubstitutionReason;
}

export interface LeftOutSlotDetail {
  readonly slotKey: string;
  readonly slotIndex: number;
  readonly exerciseId: string;
  readonly exerciseName: string;
  readonly missing: MissingKit;
}

export interface AdaptRoutineSlotsResult {
  readonly slots: RoutineExercise[];
  readonly swaps: readonly SlotSwapDetail[];
  readonly leftOut: readonly LeftOutSlotDetail[];
  readonly swappedKeys: readonly string[];
  readonly leftOutKeys: readonly string[];
  readonly keptCount: number;
  readonly originalCount: number;
}

function candidateTrackingMode(candidate: AdaptCandidate | undefined): string {
  if (!candidate) return 'weightReps';
  if (candidate.trackingMode) return candidate.trackingMode;
  if (candidate.equipment === 'bodyweight' && candidate.loadType === 'none') return 'reps';
  return 'weightReps';
}

function isTimeOrDistanceMode(mode: string): boolean {
  return mode === 'time' || mode === 'distanceTime' || mode === 'weightTime';
}

function slotNeedsLoadOrReps(
  slot: RoutineExercise,
  fromCandidate: AdaptCandidate | undefined,
): boolean {
  const mode = candidateTrackingMode(fromCandidate);
  if (mode === 'weightReps' || mode === 'reps') return true;
  return slot.sets.some((s) => s.reps !== null || s.load !== null);
}

function candidateName(id: string, lookup: ReadonlyMap<string, SubstitutionCandidate>): string {
  return lookup.get(id)?.name ?? id.replace(/^fx:/, '').replace(/_/g, ' ');
}

/**
 * Fits a routine's `RoutineExercise[]` slots to `gym` per B6b-1 deliverable 3:
 * - Replaced slots keep `key`, `supersetGroup`, `notes`; set `restSec: null`;
 * - Keep sets' count, `kind`, rep ranges, `rir`, `durationSec`, with `load: null`;
 * - Keep `progression.rule` with `increment: null`;
 * - When a `weightReps` slot gets a `reps` substitute (bodyweight move), working sets' `reps`
 *   become `bodyweightRepTarget(firstWorking.reps?.min)` and `progression.rule` becomes `'double'`;
 * - When the substitute is tracked by time/distance for a non-time slot, the slot counts as unfit;
 * - Unfit slots are omitted from `slots` and listed in `leftOut`.
 */
export function adaptRoutineSlotsToGym(
  slots: readonly RoutineExercise[],
  gym: GymLike | null,
  lookup: ReadonlyMap<string, SubstitutionCandidate>,
): AdaptRoutineSlotsResult {
  if (gym === null || slots.length === 0 || lookup.size === 0) {
    return {
      slots: slots.map((s) => ({ ...s })),
      swaps: [],
      leftOut: [],
      swappedKeys: [],
      leftOutKeys: [],
      keptCount: slots.length,
      originalCount: slots.length,
    };
  }

  const fit = fitRoutineToGym(slots, gym, lookup);
  const replacementByIndex = new Map(fit.replacements.map((r) => [r.slotIndex, r]));
  const unfitSet = new Set(fit.unfit);

  const adaptedSlots: RoutineExercise[] = [];
  const swaps: SlotSwapDetail[] = [];
  const leftOut: LeftOutSlotDetail[] = [];
  const swappedKeys: string[] = [];
  const leftOutKeys: string[] = [];

  for (let i = 0; i < slots.length; i += 1) {
    const slot = slots[i];
    if (!slot) continue;
    const fromCandidate = lookup.get(slot.exerciseId) as AdaptCandidate | undefined;

    if (unfitSet.has(i)) {
      leftOut.push({
        slotKey: slot.key,
        slotIndex: i,
        exerciseId: slot.exerciseId,
        exerciseName: candidateName(slot.exerciseId, lookup),
        missing: fromCandidate ? missingFor(fromCandidate, gym) : { equipment: [], apparatus: [] },
      });
      leftOutKeys.push(slot.key);
      continue;
    }

    const rep = replacementByIndex.get(i);
    if (!rep) {
      adaptedSlots.push({ ...slot });
      continue;
    }

    const toCandidate = lookup.get(rep.to) as AdaptCandidate | undefined;
    const toMode = candidateTrackingMode(toCandidate);
    const fromMode = candidateTrackingMode(fromCandidate);

    // If a substitute is tracked by time or distance and cannot hold a weightReps/reps slot's sets,
    // treat the slot as unfit instead (B6b-1 deliverable 3).
    if (isTimeOrDistanceMode(toMode) && slotNeedsLoadOrReps(slot, fromCandidate)) {
      leftOut.push({
        slotKey: slot.key,
        slotIndex: i,
        exerciseId: slot.exerciseId,
        exerciseName: candidateName(slot.exerciseId, lookup),
        missing: fromCandidate ? missingFor(fromCandidate, gym) : { equipment: [], apparatus: [] },
      });
      leftOutKeys.push(slot.key);
      continue;
    }

    const becomesBodyweightReps = fromMode === 'weightReps' && toMode === 'reps';
    const firstWorking = slot.sets.find((s) => s.kind === 'working');
    const bwTarget = becomesBodyweightReps
      ? bodyweightRepTarget(firstWorking?.reps?.min ?? null)
      : null;

    const nextSets: PlannedSet[] = slot.sets.map((s) => ({
      kind: s.kind,
      reps:
        becomesBodyweightReps && s.kind === 'working' && bwTarget
          ? { min: bwTarget.min, max: bwTarget.max }
          : s.reps
            ? { min: s.reps.min, max: s.reps.max }
            : null,
      load: null,
      rir: s.rir,
      durationSec: s.durationSec,
      distance: s.distance,
    }));

    const nextSlot: RoutineExercise = {
      key: slot.key,
      exerciseId: rep.to,
      supersetGroup: slot.supersetGroup,
      restSec: null,
      notes: slot.notes,
      sets: nextSets,
      progression: {
        rule: becomesBodyweightReps ? 'double' : slot.progression.rule,
        increment: null,
      },
    };

    adaptedSlots.push(nextSlot);
    swaps.push({
      slotKey: slot.key,
      slotIndex: i,
      fromId: rep.from,
      fromName: candidateName(rep.from, lookup),
      toId: rep.to,
      toName: candidateName(rep.to, lookup),
      reason: rep.reason,
    });
    swappedKeys.push(slot.key);
  }

  return {
    slots: adaptedSlots,
    swaps,
    leftOut,
    swappedKeys,
    leftOutKeys,
    keptCount: adaptedSlots.length,
    originalCount: slots.length,
  };
}

/** Lists every slot in a routine that does not fit `gym`, with its `MissingKit`. */
export function findUnfittingRoutineSlots(
  slots: readonly RoutineExercise[],
  gym: GymLike | null,
  lookup: ReadonlyMap<string, SubstitutionCandidate>,
): {
  readonly slotKey: string;
  readonly exerciseId: string;
  readonly exerciseName: string;
  readonly missing: MissingKit;
}[] {
  if (gym === null) return [];
  const unfitting: {
    readonly slotKey: string;
    readonly exerciseId: string;
    readonly exerciseName: string;
    readonly missing: MissingKit;
  }[] = [];
  for (const slot of slots) {
    const candidate = lookup.get(slot.exerciseId);
    if (!candidate) continue;
    if (!fitsGym(candidate, gym)) {
      unfitting.push({
        slotKey: slot.key,
        exerciseId: slot.exerciseId,
        exerciseName: candidate.name,
        missing: missingFor(candidate, gym),
      });
    }
  }
  return unfitting;
}

// ----------------------------------------------------------------------------------------------------------
// Template evaluation & coverage (deliverable 3)
// ----------------------------------------------------------------------------------------------------------

export interface EvaluatedTemplateRoutine {
  readonly name: string;
  readonly notes: string;
  readonly adapted: AdaptRoutineSlotsResult;
  readonly passesCoverage: boolean;
}

export interface TemplateGymEvaluation {
  readonly templateId: ProgramTemplate;
  readonly spec: ProgramTemplateSpec;
  readonly offered: boolean;
  readonly disabledReason: string | null;
  readonly fitLine: string;
  readonly routines: readonly EvaluatedTemplateRoutine[];
  readonly totalSwaps: number;
  readonly totalLeftOut: number;
  readonly allSwaps: readonly SlotSwapDetail[];
  readonly allLeftOutNames: readonly string[];
}

function missingBarbellKit(gym: GymLike): MissingKit {
  return {
    equipment: BARBELL_PROGRAM_REQUIREMENT.equipment.filter(
      (item) => !gym.equipment.includes(item),
    ),
    apparatus: BARBELL_PROGRAM_REQUIREMENT.apparatus.filter(
      (item) => !gym.apparatus.includes(item),
    ),
  };
}

/**
 * Evaluates a starter template against `gym` on `lookup`:
 * - `531` and `gzclp` require `BARBELL_PROGRAM_REQUIREMENT`, else disabled with `"Needs …"`.
 * - Every routine must keep ≥ `Math.ceil(originalCount / 2)` slots; else disabled with
 *   `"Not enough exercises for <gym>"` (except `fullBody3`, which is never disabled).
 * - Builds the verbatim PG-8 `fitLine`, unique swap list, and unique left-out names.
 */
export function evaluateTemplateForGym(
  templateId: ProgramTemplate,
  gym: GymProfile,
  lookup: ReadonlyMap<string, SubstitutionCandidate>,
  locale?: string,
): TemplateGymEvaluation {
  const spec = PROGRAM_TEMPLATE_SPECS[templateId];
  const barbellOk = !spec.requiresBarbellKit || meetsRequirement(gym, BARBELL_PROGRAM_REQUIREMENT);

  const routines: EvaluatedTemplateRoutine[] = spec.routines.map((routineSpec, rIdx) => {
    const rawSlots: RoutineExercise[] = routineSpec.slots.map((slotSpec, sIdx) => ({
      key: `00000000-0000-4000-8000-${String(rIdx).padStart(4, '0')}${String(sIdx).padStart(8, '0')}`,
      exerciseId: slotSpec.exerciseId,
      supersetGroup: null,
      restSec: null,
      notes: slotSpec.notes ?? '',
      sets: buildPlannedSets(slotSpec),
      progression: { rule: slotSpec.rule, increment: null },
    }));
    const adapted = adaptRoutineSlotsToGym(rawSlots, gym, lookup);
    const minKept = Math.ceil(adapted.originalCount / 2);
    return {
      name: routineSpec.name,
      notes: routineSpec.notes,
      adapted,
      passesCoverage: adapted.keptCount >= minKept,
    };
  });

  const allPassCoverage = routines.every((r) => r.passesCoverage);
  let offered = true;
  let disabledReason: string | null = null;

  if (!barbellOk) {
    offered = false;
    disabledReason = formatNeedsLine(missingBarbellKit(gym));
  } else if (!allPassCoverage && !spec.neverDisabled) {
    offered = false;
    disabledReason = PG8_PROGRAM_COPY.disabledNotEnough(gym.name);
  }

  const allSwaps: SlotSwapDetail[] = [];
  const leftOutNameSet = new Set<string>();
  let totalSwaps = 0;
  let totalLeftOut = 0;

  for (const r of routines) {
    totalSwaps += r.adapted.swaps.length;
    totalLeftOut += r.adapted.leftOut.length;
    for (const s of r.adapted.swaps) allSwaps.push(s);
    for (const lo of r.adapted.leftOut) leftOutNameSet.add(lo.exerciseName);
  }

  const fitLine =
    disabledReason ?? PG8_PROGRAM_COPY.fitLine(gym.name, totalSwaps, totalLeftOut, locale);

  return {
    templateId,
    spec,
    offered,
    disabledReason,
    fitLine,
    routines,
    totalSwaps,
    totalLeftOut,
    allSwaps,
    allLeftOutNames: [...leftOutNameSet],
  };
}

// ----------------------------------------------------------------------------------------------------------
// Onboarding ON-3 recommendation & fallback (deliverable 3)
// ----------------------------------------------------------------------------------------------------------

export type ExperienceLevel = 'beginner' | 'intermediate' | 'experienced';
export type TrainingDaysChoice = 3 | 4 | 6;

/**
 * Pure recommendation cell before equipment fallback (B6b-1 deliverable 3):
 * - 3 days → `fullBody3`
 * - 6 days → `ppl6`
 * - 4 days: beginner → `gzclp`, intermediate → `upperLower4`, experienced → `531`
 */
export function baseRecommendedTemplate(
  experience: ExperienceLevel,
  daysPerWeek: TrainingDaysChoice,
): ProgramTemplate {
  if (daysPerWeek === 3) return 'fullBody3';
  if (daysPerWeek === 6) return 'ppl6';
  if (experience === 'beginner') return 'gzclp';
  if (experience === 'experienced') return '531';
  return 'upperLower4';
}

/**
 * Applies the PG-8 fallback rule (B6b-1 deliverable 3):
 * when the chosen equipment disables the recommended template, recommend `upperLower4` if offered,
 * else `fullBody3` (which is never disabled).
 */
export function recommendTemplateForGym(
  experience: ExperienceLevel,
  daysPerWeek: TrainingDaysChoice,
  evaluations: Readonly<Record<ProgramTemplate, TemplateGymEvaluation>>,
): ProgramTemplate {
  const ideal = baseRecommendedTemplate(experience, daysPerWeek);
  if (evaluations[ideal].offered) return ideal;
  if (evaluations.upperLower4.offered) return 'upperLower4';
  return 'fullBody3';
}

// ----------------------------------------------------------------------------------------------------------
// Pure `programTemplateOps` (exported from `features/training/index.ts`, used by ON-3 & /train/programs)
// ----------------------------------------------------------------------------------------------------------

export interface ProgramTemplateOpsInput {
  readonly templateId: ProgramTemplate;
  readonly startDay: Day;
  readonly gym: GymProfile;
  readonly lookup: ReadonlyMap<string, SubstitutionCandidate>;
  /** Currently active program (if any), which will be ended (`active: false, endedDay: startDay`). */
  readonly activeProgram: TableRecord<'programs'> | null;
  /** Optional overrides (name, schedule, deloadEveryWeeks, schemeState, massUnit). */
  readonly name?: string;
  readonly schedule?: ProgramSchedule;
  readonly deloadEveryWeeks?: number | null;
  readonly schemeState?: SchemeState531 | SchemeStateGzclp | Record<string, unknown>;
  readonly massUnit?: MassUnit;
  /** Optional ID generator for deterministic tests. */
  readonly nextId?: () => string;
}

export interface ProgramTemplateOpsResult {
  readonly ops: readonly WriteOp[];
  readonly programId: string;
  readonly routineIds: readonly string[];
  readonly evaluation: TemplateGymEvaluation;
}

/**
 * Pure builder producing all `WriteOp[]` to instantiate a starter template fitted to `gym`,
 * ending any previously active program in the same `putMany` (single-active-program invariant).
 * Performs NO IndexedDB reads or writes itself.
 */
export function programTemplateOps(input: ProgramTemplateOpsInput): ProgramTemplateOpsResult {
  const nextId = input.nextId ?? (() => crypto.randomUUID());
  const evaluation = evaluateTemplateForGym(input.templateId, input.gym, input.lookup);
  const spec = evaluation.spec;
  const massUnit: MassUnit = input.massUnit ?? 'kg';

  const ops: WriteOp[] = [];
  const routineIds: string[] = [];

  // End any currently active program first so at most one program is active.
  if (input.activeProgram && input.activeProgram.active) {
    const prev = input.activeProgram;
    ops.push({
      op: 'put',
      table: 'programs',
      record: {
        id: prev.id,
        name: prev.name,
        templateId: prev.templateId,
        routineIds: prev.routineIds,
        schedule: prev.schedule,
        startDay: prev.startDay,
        deloadEveryWeeks: prev.deloadEveryWeeks,
        active: false,
        endedDay: input.startDay,
        schemeState: prev.schemeState,
      },
    });
  }

  for (const routineEval of evaluation.routines) {
    const routineId = nextId();
    routineIds.push(routineId);
    const exercises: RoutineExercise[] = routineEval.adapted.slots.map((slot) => ({
      ...slot,
      key: nextId(),
    }));
    const record: PutInput<'routines'> = {
      id: routineId,
      name: routineEval.name,
      folder: input.name?.trim() || spec.name,
      notes: routineEval.notes,
      archived: false,
      exercises,
    };
    ops.push({ op: 'put', table: 'routines', record });
  }

  const defaultScheme: Record<string, unknown> =
    input.templateId === '531'
      ? {
          kind: '531',
          cycle: 1,
          trainingMaxes: default531TrainingMaxes(massUnit),
          completedWeek3Lifts: [],
        }
      : input.templateId === 'gzclp'
        ? { ...defaultGzclpState(massUnit) }
        : {};

  const schemeState = input.schemeState ? { ...input.schemeState } : defaultScheme;
  const programId = nextId();
  const programRecord: PutInput<'programs'> = {
    id: programId,
    name: input.name?.trim() || spec.name,
    templateId: input.templateId,
    routineIds,
    schedule: input.schedule ?? spec.defaultSchedule,
    startDay: input.startDay,
    deloadEveryWeeks:
      input.deloadEveryWeeks !== undefined ? input.deloadEveryWeeks : spec.defaultDeloadEveryWeeks,
    active: true,
    endedDay: null,
    schemeState,
  };
  ops.push({ op: 'put', table: 'programs', record: programRecord });

  return { ops, programId, routineIds, evaluation };
}

// ----------------------------------------------------------------------------------------------------------
// Whole-program gym adaptation preview (deliverable 6)
// ----------------------------------------------------------------------------------------------------------

export interface ProgramAdaptPreview {
  readonly unfittingSlotCount: number;
  readonly totalSwaps: number;
  readonly totalLeftOut: number;
  readonly swaps: readonly (SlotSwapDetail & { readonly routineName: string })[];
  readonly leftOut: readonly (LeftOutSlotDetail & { readonly routineName: string })[];
  readonly adaptedRoutines: readonly {
    readonly previous: TableRecord<'routines'>;
    readonly next: PutInput<'routines'>;
  }[];
}

/**
 * Computes what `Adapt program` would do across every unique routine in `program.routineIds`,
 * without writing anything. Used by both the Hub program notice (`See changes` & `Adapt program`)
 * and `/train/programs/$id`.
 */
export function previewProgramAdaptForGym(
  program: Pick<TableRecord<'programs'>, 'routineIds'>,
  routinesById: ReadonlyMap<string, TableRecord<'routines'>>,
  gym: GymLike,
  lookup: ReadonlyMap<string, SubstitutionCandidate>,
): ProgramAdaptPreview {
  const uniqueIds = [...new Set(program.routineIds)];
  let unfittingSlotCount = 0;
  let totalSwaps = 0;
  let totalLeftOut = 0;
  const swaps: (SlotSwapDetail & { readonly routineName: string })[] = [];
  const leftOut: (LeftOutSlotDetail & { readonly routineName: string })[] = [];
  const adaptedRoutines: {
    readonly previous: TableRecord<'routines'>;
    readonly next: PutInput<'routines'>;
  }[] = [];

  for (const rId of uniqueIds) {
    const routine = routinesById.get(rId);
    if (!routine || routine.deleted) continue;
    const unfitting = findUnfittingRoutineSlots(routine.exercises, gym, lookup);
    if (unfitting.length === 0) continue;
    unfittingSlotCount += unfitting.length;

    const result = adaptRoutineSlotsToGym(routine.exercises, gym, lookup);
    totalSwaps += result.swaps.length;
    totalLeftOut += result.leftOut.length;
    for (const s of result.swaps) swaps.push({ ...s, routineName: routine.name });
    for (const lo of result.leftOut) leftOut.push({ ...lo, routineName: routine.name });

    adaptedRoutines.push({
      previous: routine,
      next: {
        id: routine.id,
        name: routine.name,
        folder: routine.folder,
        notes: routine.notes,
        archived: routine.archived,
        exercises: result.slots,
      },
    });
  }

  return {
    unfittingSlotCount,
    totalSwaps,
    totalLeftOut,
    swaps,
    leftOut,
    adaptedRoutines,
  };
}
