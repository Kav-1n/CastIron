/**
 * Workout Finish Summary Sheet (PRD TR-9, PR-1; B6a deliverable 11 & 20).
 *
 * Shows:
 * - duration, working sets, total volume in user's unit (`workoutStats`);
 * - PRs hit against history before this workout (`workoutPrs`);
 * - muscles worked on `MuscleMap`;
 * - Strength Score before → after (`toScoredSets` + `strengthScore` + `compareStrengthScores`),
 *   naming newly scored groups, showing `"Building · n/5 groups"` below 5/5 coverage, or calmly
 *   linking to `/targets` when equation sex or bodyweight is missing;
 * - `"Save as new routine"` guarded by `canSaveWorkoutAsRoutine` (≤ 30 slots & `worstCaseWorkoutBytes`).
 */
import { Fragment, useEffect, useMemo, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { Trophy } from 'lucide-react';
import type { ExerciseId, Muscle, TableRecord } from '@castiron/core/schema';
import {
  compareStrengthScores,
  strengthScore,
  workoutPrs,
  workoutStats,
  type HistorySet,
} from '@castiron/core/training';
import { listAll, listByIndex, useRecord, useSettings } from '@/db';
import { formatDuration, formatMass, formatNumber, formatSignedNumber } from '@/lib/format';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { Sheet } from '@/ui/Dialog';
import { LoadingSkeleton } from '@/ui/Feedback';
import { announcePolite, dismissToast, pushToast } from '@/ui/Toast';
import { MuscleMap } from '../components/MuscleMap';
import { CAPS_LABEL } from '../components/look';
import { STRENGTH_GROUP_LABELS, STRENGTH_LEVEL_LABELS } from '../copy';
import {
  buildTrendWeightLookup,
  exerciseToInfo,
  useAllExercises,
  useExercisePrefsMap,
  type ExerciseRecord,
} from '../data';
import { toScoredSets, type ExerciseInfo, type WorkoutScoreInfo } from '../strength';
import {
  computeSessionTotals,
  resolveWorkoutBodyweightKg,
  toWorkoutHistorySet,
} from '../sessionTotals';
import { UPDATE_ROUTINE_COPY } from '../progression/copy';
import {
  canUpdateRoutineTemplate,
  isRoutineUpdatable,
  updateRoutineTemplate,
} from '../progression/updateRoutineTemplate';
import { ShareSummaryButton } from '../share/ShareSummaryButton';
import { canSaveWorkoutAsRoutine, saveWorkoutAsRoutine } from './saveAsRoutine';
import { buildSessionComparison } from './sessionComparisonModel';
import { SessionComparison } from './SessionComparison';

export interface FinishSummarySheetProps {
  readonly isOpen: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
  readonly workout: TableRecord<'workouts'>;
  readonly sets: readonly TableRecord<'sets'>[];
  readonly onDone: () => void;
}

interface SummaryData {
  readonly priorWorkouts: readonly TableRecord<'workouts'>[];
  readonly allSets: readonly TableRecord<'sets'>[];
  readonly weightMetrics: readonly TableRecord<'bodyMetrics'>[];
  readonly loadedAt: number;
}

export function FinishSummarySheet({
  isOpen,
  onOpenChange,
  workout,
  sets,
  onDone,
}: FinishSummarySheetProps) {
  const settings = useSettings();
  const massUnit = settings.units.mass;
  const { byId: exercisesById } = useAllExercises();
  const prefsMap = useExercisePrefsMap();

  const [data, setData] = useState<SummaryData | null>(null);
  const [savingRoutine, setSavingRoutine] = useState(false);
  const [savedWorkoutId, setSavedWorkoutId] = useState<string | null>(null);
  const routineSaved = savedWorkoutId === workout.id;

  // B6b-2 TR-9: "Update routine template" state for live, non-archived, writable source routines
  // (hidden for deload workouts so reduced sets/loads are never written back to the template).
  const linkedRoutine = useRecord('routines', workout.routineId);
  const canShowUpdateRoutine = !workout.isDeload && isRoutineUpdatable(linkedRoutine);
  const [updatingRoutine, setUpdatingRoutine] = useState(false);
  const [updatedRoutineState, setUpdatedRoutineState] = useState<{
    readonly workoutId: string;
    readonly runUndo: () => Promise<void>;
  } | null>(null);
  const routineUpdated = updatedRoutineState?.workoutId === workout.id;

  useEffect(() => {
    if (!isOpen) return;
    let active = true;
    // Separate parallel single-store reads (K25).
    Promise.all([
      listAll('workouts'),
      listAll('sets'),
      listByIndex('bodyMetrics', '[kind+loggedAt]', {
        between: [
          ['weight', 0],
          ['weight', Number.MAX_SAFE_INTEGER],
        ],
      }),
    ])
      .then(([allWorkouts, allSets, weightMetrics]) => {
        if (!active) return;
        const priorWorkouts = allWorkouts.filter(
          (w) => !w.deleted && w.status === 'completed' && w.id !== workout.id,
        );
        setData({ priorWorkouts, allSets, weightMetrics, loadedAt: Date.now() });
      })
      .catch(() => {
        if (active) {
          setData({ priorWorkouts: [], allSets: [], weightMetrics: [], loadedAt: Date.now() });
        }
      });
    return () => {
      active = false;
    };
  }, [isOpen, workout.id]);

  const routineCheck = useMemo(() => canSaveWorkoutAsRoutine(workout, sets), [sets, workout]);
  const updateRoutineCheck = useMemo(
    () => (canShowUpdateRoutine ? canUpdateRoutineTemplate(linkedRoutine, workout, sets) : null),
    [canShowUpdateRoutine, linkedRoutine, sets, workout],
  );

  const computed = useMemo(() => {
    if (!data) return null;
    const { bodyweightKgOn, latest } = buildTrendWeightLookup(data.weightMetrics);
    const workoutBwKg = resolveWorkoutBodyweightKg(workout, bodyweightKgOn);

    const currentHistory: HistorySet[] = [];
    for (const s of sets) {
      const h = toWorkoutHistorySet(s, exercisesById, workoutBwKg);
      if (h) currentHistory.push(h);
    }

    const priorById = new Map<string, TableRecord<'workouts'>>();
    for (const w of data.priorWorkouts) {
      // Only history strictly before this workout's start counts as prior for PRs and "before" score.
      if (w.startedAt <= workout.startedAt) {
        priorById.set(w.id, w);
      }
    }

    const previousHistory: HistorySet[] = [];
    for (const s of data.allSets) {
      if (s.workoutId === workout.id) continue;
      const pw = priorById.get(s.workoutId);
      if (!pw) continue;
      const pwBw = resolveWorkoutBodyweightKg(pw, bodyweightKgOn);
      const h = toWorkoutHistorySet(s, exercisesById, pwBw);
      if (h) previousHistory.push(h);
    }

    const stats = workoutStats({
      startedAt: workout.startedAt,
      endedAt: workout.endedAt ?? data.loadedAt,
      sets: currentHistory,
    });
    const currentTotals = computeSessionTotals(workout, sets, {
      exercisesById,
      bodyweightKgOn,
      fallbackEndedAt: data.loadedAt,
    });
    const prs = workoutPrs(currentHistory, previousHistory);
    const comparison = buildSessionComparison({
      workout,
      currentSets: sets,
      priorWorkouts: data.priorWorkouts,
      allSets: data.allSets,
      exercisesById,
      bodyweightKgOn,
      fallbackEndedAt: data.loadedAt,
      massUnit,
    });

    // Muscles worked (primary & secondary across exercises with at least 1 completed working set).
    const primaryMuscles = new Set<Muscle>();
    const secondaryMuscles = new Set<Muscle>();
    const doneExIds = new Set(
      sets
        .filter((s) => !s.deleted && s.completedAt !== null && s.kind !== 'warmup')
        .map((s) => s.exerciseId),
    );
    for (const exId of doneExIds) {
      const ex = exercisesById.get(exId);
      if (!ex) continue;
      for (const m of ex.primaryMuscles) primaryMuscles.add(m);
      for (const m of ex.secondaryMuscles) {
        if (!primaryMuscles.has(m)) secondaryMuscles.add(m);
      }
    }

    // Strength Score before → after using the single exported `toScoredSets` mapping.
    const exerciseInfoMap = new Map<ExerciseId, ExerciseInfo>();
    for (const [id, ex] of exercisesById) {
      exerciseInfoMap.set(id, exerciseToInfo(ex));
    }

    const eqSex = settings.profile.equationSex;
    const scoreBwKg = latest?.weightKg ?? workoutBwKg;
    const canScore =
      (eqSex === 'male' || eqSex === 'female') &&
      scoreBwKg !== null &&
      Number.isFinite(scoreBwKg) &&
      scoreBwKg > 0;

    let beforeScore: ReturnType<typeof strengthScore> = null;
    let afterScore: ReturnType<typeof strengthScore> = null;
    let scoreDelta: ReturnType<typeof compareStrengthScores> = null;

    if (canScore) {
      const priorWorkoutMap = new Map<string, WorkoutScoreInfo>();
      for (const [id, w] of priorById) {
        priorWorkoutMap.set(id, {
          day: w.day,
          status: w.status,
          bodyweight: w.bodyweight,
          deleted: w.deleted,
        });
      }
      const afterWorkoutMap = new Map<string, WorkoutScoreInfo>(priorWorkoutMap);
      afterWorkoutMap.set(workout.id, {
        day: workout.day,
        status: 'completed',
        bodyweight: workout.bodyweight,
        deleted: false,
      });

      const beforeScoredSets = toScoredSets(
        data.allSets.filter((s) => s.workoutId !== workout.id),
        {
          exercises: exerciseInfoMap,
          prefs: prefsMap,
          bodyweightKgOn,
          workouts: priorWorkoutMap,
        },
      );
      const afterScoredSets = toScoredSets(
        [...data.allSets.filter((s) => s.workoutId !== workout.id), ...sets],
        {
          exercises: exerciseInfoMap,
          prefs: prefsMap,
          bodyweightKgOn,
          workouts: afterWorkoutMap,
        },
      );

      beforeScore = strengthScore({
        sets: beforeScoredSets,
        today: workout.day,
        bodyweightKg: scoreBwKg,
        equationSex: eqSex,
      });
      afterScore = strengthScore({
        sets: afterScoredSets,
        today: workout.day,
        bodyweightKg: scoreBwKg,
        equationSex: eqSex,
      });
      scoreDelta = compareStrengthScores(beforeScore, afterScore);
    }

    return {
      stats,
      currentTotals,
      prs,
      comparison,
      primaryMuscles: [...primaryMuscles],
      secondaryMuscles: [...secondaryMuscles],
      canScore,
      missingSex: eqSex !== 'male' && eqSex !== 'female',
      missingBw: scoreBwKg === null,
      beforeScore,
      afterScore,
      scoreDelta,
    };
  }, [data, exercisesById, massUnit, prefsMap, sets, settings.profile.equationSex, workout]);

  const handleSaveRoutine = async () => {
    if (!routineCheck.ok || savingRoutine || routineSaved) return;
    setSavingRoutine(true);
    try {
      const saved = await saveWorkoutAsRoutine(workout, sets);
      setSavedWorkoutId(workout.id);
      pushToast({ variant: 'success', message: `Saved routine "${saved.name}"` });
    } catch (err) {
      pushToast({
        variant: 'error',
        message: err instanceof Error ? err.message : 'Could not save routine.',
      });
    } finally {
      setSavingRoutine(false);
    }
  };

  const handleUpdateRoutine = async () => {
    if (!canShowUpdateRoutine || !updateRoutineCheck?.ok || updatingRoutine || routineUpdated) {
      return;
    }
    setUpdatingRoutine(true);
    try {
      const { updated, undo } = await updateRoutineTemplate(linkedRoutine, workout, sets);
      const msg = UPDATE_ROUTINE_COPY.updatedToast(updated.name);
      let undone = false;
      let toastId = '';
      const runUndo = async () => {
        if (undone) return;
        undone = true;
        await undo();
        if (toastId) dismissToast(toastId);
        setUpdatedRoutineState(null);
        announcePolite(UPDATE_ROUTINE_COPY.restoredToast(updated.name));
      };
      setUpdatedRoutineState({ workoutId: workout.id, runUndo });
      announcePolite(msg);
      toastId = pushToast({
        variant: 'undo',
        message: msg,
        action: {
          label: 'Undo',
          onAction: runUndo,
        },
      });
    } catch (err) {
      pushToast({
        variant: 'error',
        message: err instanceof Error ? err.message : 'Could not update routine.',
      });
    } finally {
      setUpdatingRoutine(false);
    }
  };

  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title="Workout complete"
      description={workout.name || 'Workout'}
      footer={
        <div className="flex w-full flex-wrap items-center justify-between gap-2">
          <ShareSummaryButton
            workout={workout}
            sets={sets}
            exercisesById={exercisesById}
            prCount={computed?.prs.length}
          />
          <Button variant="primary" onPress={onDone}>
            Done
          </Button>
        </div>
      }
    >
      {!computed ? (
        // The summary always fills the sheet, so the placeholder reserves the sheet's full height:
        // the sheet opens at its final size instead of growing when the numbers arrive (K40, Q3-3-15).
        <LoadingSkeleton
          lines={5}
          label="Computing workout summary"
          className="min-h-[100dvh] w-full"
        />
      ) : (
        <div className="flex flex-col gap-4">
          {/* Core metrics */}
          {/* Cells wrap instead of a fixed three-column grid: with 200% text the caps labels would
              be clipped in thirds of a phone sheet. The last cell grows to fill its row, so the
              hairline grid never shows a hole. */}
          <dl className="m-0 flex flex-wrap gap-px overflow-clip rounded-[var(--radius-md)] border border-line-subtle bg-line-subtle">
            <div className="flex min-w-0 flex-[1_1_5.5rem] flex-col gap-1 bg-surface-sunken px-3 py-2.5">
              <dt className={CAPS_LABEL}>Duration</dt>
              <dd className="m-0 text-[length:var(--text-lg)] leading-tight font-bold tracking-tight text-fg tabular-nums [overflow-wrap:anywhere]">
                {computed.stats ? formatDuration(computed.stats.durationSec, 'summary') : '0 min'}
              </dd>
            </div>
            <div className="flex min-w-0 flex-[1_1_5.5rem] flex-col gap-1 bg-surface-sunken px-3 py-2.5">
              <dt className={CAPS_LABEL}>Working sets</dt>
              <dd className="m-0 text-[length:var(--text-lg)] leading-tight font-bold tracking-tight text-fg tabular-nums [overflow-wrap:anywhere]">
                {computed.stats ? computed.stats.workingSetCount : 0}
              </dd>
            </div>
            <div className="flex min-w-0 flex-[1_1_5.5rem] flex-col gap-1 bg-surface-sunken px-3 py-2.5">
              <dt className={CAPS_LABEL}>Volume</dt>
              <dd className="m-0 text-[length:var(--text-lg)] leading-tight font-bold tracking-tight text-fg tabular-nums [overflow-wrap:anywhere]">
                {computed.currentTotals.volumeKg != null
                  ? formatMass(computed.currentTotals.volumeKg, massUnit, { precision: 'load' })
                  : '—'}
              </dd>
            </div>
          </dl>

          {/* Strength Score change, right under the totals so it is above the fold at 390 (Q3-3-24) */}
          <section
            aria-label="Strength Score"
            className="flex flex-col gap-2 rounded-[var(--radius-md)] border border-line-subtle bg-surface-raised p-3"
          >
            <h3 className={CAPS_LABEL}>Strength Score</h3>
            {!computed.canScore ? (
              <Banner variant="info">
                {/* Breaks a long word only when it can't fit (320 px with 200% text). */}
                <p className="m-0 min-w-0 [overflow-wrap:anywhere]">
                  Add your{' '}
                  {computed.missingSex && computed.missingBw
                    ? 'equation sex and body weight'
                    : computed.missingSex
                      ? 'equation sex'
                      : 'body weight'}{' '}
                  to see your Strength Score estimate.{' '}
                  <Link
                    to="/targets"
                    className="font-semibold text-accent-text underline"
                    onClick={() => {
                      onOpenChange(false);
                    }}
                  >
                    Update profile in Targets
                  </Link>
                </p>
              </Banner>
            ) : computed.afterScore ? (
              <div className="flex flex-col gap-1.5">
                {computed.afterScore.complete ? (
                  <p className="m-0 text-[length:var(--text-lg)] font-bold text-fg tabular-nums">
                    {formatNumber(Math.round(computed.beforeScore?.overall ?? 0), {
                      maximumFractionDigits: 0,
                    })}{' '}
                    →{' '}
                    {formatNumber(Math.round(computed.afterScore.overall), {
                      maximumFractionDigits: 0,
                    })}
                    {computed.afterScore.level
                      ? ` · ${STRENGTH_LEVEL_LABELS[computed.afterScore.level]}`
                      : ''}
                    {computed.scoreDelta && Math.round(computed.scoreDelta.overallDelta) !== 0
                      ? ` (${formatSignedNumber(Math.round(computed.scoreDelta.overallDelta), {
                          maximumFractionDigits: 0,
                        })})`
                      : ''}
                  </p>
                ) : (
                  <p className="m-0 text-[length:var(--text-base)] font-semibold text-fg tabular-nums">
                    Building · {computed.afterScore.coverage.scored}/
                    {computed.afterScore.coverage.total} groups
                    {' · '}
                    {formatNumber(Math.round(computed.beforeScore?.overall ?? 0), {
                      maximumFractionDigits: 0,
                    })}{' '}
                    →{' '}
                    {formatNumber(Math.round(computed.afterScore.overall), {
                      maximumFractionDigits: 0,
                    })}
                  </p>
                )}

                {computed.scoreDelta && computed.scoreDelta.newGroups.length > 0 ? (
                  <ul className="m-0 flex list-none flex-col gap-0.5 p-0 text-[length:var(--text-sm)] text-success-text">
                    {computed.scoreDelta.newGroups.map((group) => (
                      <li key={group}>
                        {STRENGTH_GROUP_LABELS[group]} now counts toward your score
                      </li>
                    ))}
                  </ul>
                ) : null}
              </div>
            ) : null}
          </section>

          {/* Session comparison (TR-15) */}
          <SessionComparison model={computed.comparison} massUnit={massUnit} />

          {/* PRs hit */}
          {computed.prs.length > 0 ? (
            <section
              aria-label="Personal records"
              className="flex flex-col gap-2 rounded-[var(--radius-md)] border border-line-subtle bg-surface-raised p-3"
            >
              <h3 className={`inline-flex items-center gap-1.5 ${CAPS_LABEL}`}>
                <Trophy className="h-3.5 w-3.5 text-success-text" aria-hidden="true" />
                Personal records ({computed.prs.length})
              </h3>
              <ul className="m-0 flex list-none flex-col gap-1.5 p-0">
                {computed.prs.map((pr) => {
                  const ex: ExerciseRecord | undefined = exercisesById.get(pr.exerciseId);
                  // `value` keeps its number and unit on one line (Q3-3-24); labels and the
                  // "(est.)" suffix may wrap, so a badge still reflows at 320 px with 200% text.
                  const badges: { label: string; value: string; suffix?: string }[] = [];
                  if (pr.e1rmKg !== null) {
                    badges.push({
                      label: 'e1RM',
                      value: formatMass(pr.e1rmKg, massUnit, { precision: 'e1rm' }),
                      suffix: '(est.)',
                    });
                  }
                  const topLoadAtReps = pr.loadAtReps.at(-1);
                  if (topLoadAtReps) {
                    badges.push({
                      label: `${String(topLoadAtReps.reps)}RM`,
                      value: formatMass(topLoadAtReps.loadKg, massUnit, { precision: 'load' }),
                    });
                  }
                  if (pr.volumeKg !== null) {
                    badges.push({
                      label: 'Set vol',
                      value: formatMass(pr.volumeKg, massUnit, { precision: 'load' }),
                    });
                  }
                  return (
                    <li
                      key={pr.exerciseId}
                      className="flex flex-wrap items-center justify-between gap-1 text-[length:var(--text-sm)]"
                    >
                      <span className="font-semibold text-fg">{ex?.name ?? pr.exerciseId}</span>
                      <span className="font-semibold text-success-text tabular-nums">
                        {badges.map((badge, i) => (
                          <Fragment key={badge.label}>
                            {i > 0 ? ' · ' : null}
                            {badge.label} <span className="whitespace-nowrap">{badge.value}</span>
                            {badge.suffix ? ` ${badge.suffix}` : null}
                          </Fragment>
                        ))}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ) : null}

          {/* Muscles worked */}
          {computed.primaryMuscles.length > 0 || computed.secondaryMuscles.length > 0 ? (
            <section aria-label="Muscles worked" className="flex flex-col gap-2">
              <h3 className={CAPS_LABEL}>Muscles worked</h3>
              <MuscleMap
                mode="roles"
                primary={computed.primaryMuscles}
                secondary={computed.secondaryMuscles}
              />
            </section>
          ) : null}

          {/* Routine template actions (TR-9) */}
          <section
            aria-label="Routine actions"
            className="flex flex-col gap-2 border-t border-line-subtle pt-3"
          >
            <div className="flex flex-wrap items-start gap-2">
              {canShowUpdateRoutine && updateRoutineCheck ? (
                <div className="flex flex-col gap-0.5">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      variant="secondary"
                      size="sm"
                      isDisabled={!updateRoutineCheck.ok || routineUpdated || updatingRoutine}
                      onPress={() => {
                        void handleUpdateRoutine();
                      }}
                    >
                      {routineUpdated
                        ? UPDATE_ROUTINE_COPY.updatedLabel
                        : UPDATE_ROUTINE_COPY.buttonLabel}
                    </Button>
                    {routineUpdated ? (
                      <Button
                        variant="ghost"
                        size="sm"
                        onPress={() => {
                          void updatedRoutineState.runUndo();
                        }}
                      >
                        Undo
                      </Button>
                    ) : null}
                  </div>
                  {!updateRoutineCheck.ok ? (
                    <span className="max-w-[280px] text-[length:var(--text-xs)] text-fg-muted">
                      {updateRoutineCheck.reason}
                    </span>
                  ) : null}
                  {workout.gymAdapt !== null ? (
                    <span className="max-w-[280px] text-[length:var(--text-xs)] text-fg-muted">
                      {UPDATE_ROUTINE_COPY.gymAdaptNote}
                    </span>
                  ) : null}
                </div>
              ) : null}

              <div className="flex flex-col gap-0.5">
                <Button
                  variant="secondary"
                  size="sm"
                  isDisabled={!routineCheck.ok || routineSaved || savingRoutine}
                  onPress={() => {
                    void handleSaveRoutine();
                  }}
                >
                  {routineSaved ? 'Routine saved' : 'Save as new routine'}
                </Button>
                {!routineCheck.ok ? (
                  <span className="max-w-[280px] text-[length:var(--text-xs)] text-fg-muted">
                    {routineCheck.reason}
                  </span>
                ) : null}
              </div>
            </div>
          </section>
        </div>
      )}
    </Sheet>
  );
}
