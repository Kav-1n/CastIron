/**
 * Reusable `"Share summary card"` button for `FinishSummarySheet` and completed `WorkoutLoggerPage`
 * (PRD TR-11, WB-1, WB-2).
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { Share2 } from 'lucide-react';
import { toKg, type ExerciseId, type TableRecord } from '@castiron/core/schema';
import { workoutPrs, type HistorySet } from '@castiron/core/training';
import { listAll, listByIndex, useSettings } from '@/db';
import { Button } from '@/ui/Button';
import { announcePolite, pushToast } from '@/ui/Toast';
import { buildTrendWeightLookup, exerciseToInfo, type ExerciseRecord } from '../data';
import { resolveSetLoadKg } from '../strength';
import { SHARE_CARD_COPY } from './copy';
import { deliverShareCardPng } from './deliverShareCard';
import { renderShareCardPng } from './renderShareCard';
import { buildShareCardData } from './shareCardData';

export interface ShareSummaryButtonProps {
  readonly workout: TableRecord<'workouts'>;
  readonly sets: readonly TableRecord<'sets'>[];
  readonly exercisesById: ReadonlyMap<ExerciseId, ExerciseRecord>;
  /** When already computed (e.g. inside `FinishSummarySheet`), avoids re-querying history for PR count. */
  readonly prCount?: number | undefined;
  readonly variant?: 'primary' | 'secondary' | 'ghost';
  readonly size?: 'sm' | 'md' | 'lg';
  /**
   * Show only "Share" below the `sm` breakpoint, for a crowded page header (NAV-B n-1). The accessible name stays
   * "Share summary card", which starts with the visible word (WCAG 2.5.3).
   */
  readonly compactLabel?: boolean;
}

/** The visible label in compact mode: the first word of `SHARE_CARD_COPY.buttonLabel`. */
const COMPACT_VISIBLE = 'Share';
const COMPACT_REST = SHARE_CARD_COPY.buttonLabel.slice(COMPACT_VISIBLE.length);

async function computePrCountOnDemand(
  workout: TableRecord<'workouts'>,
  sets: readonly TableRecord<'sets'>[],
  exercisesById: ReadonlyMap<ExerciseId, ExerciseRecord>,
): Promise<number> {
  // Separate parallel single-store reads (K25).
  const [allWorkouts, allSets, weightMetrics] = await Promise.all([
    listAll('workouts'),
    listAll('sets'),
    listByIndex('bodyMetrics', '[kind+loggedAt]', {
      between: [
        ['weight', 0],
        ['weight', Number.MAX_SAFE_INTEGER],
      ],
    }),
  ]);

  const { bodyweightKgOn } = buildTrendWeightLookup(weightMetrics);
  const toHistorySet = (s: TableRecord<'sets'>, bwKg: number | null): HistorySet | null => {
    if (s.deleted || s.completedAt === null) return null;
    const ex = exercisesById.get(s.exerciseId);
    const loadKg = ex
      ? resolveSetLoadKg(s, exerciseToInfo(ex), bwKg, { doublePerHandDumbbell: false })
      : s.weight
        ? toKg(s.weight)
        : null;
    return {
      exerciseId: s.exerciseId,
      loadKg,
      reps: s.reps,
      rir: s.rir,
      rpe: s.rpe,
      kind: s.kind,
      completedAt: s.completedAt,
    };
  };

  const workoutBwKg =
    workout.bodyweight !== null ? toKg(workout.bodyweight) : bodyweightKgOn(workout.day);
  const currentHistory: HistorySet[] = [];
  for (const s of sets) {
    const h = toHistorySet(s, workoutBwKg);
    if (h) currentHistory.push(h);
  }

  const priorById = new Map<string, TableRecord<'workouts'>>();
  for (const w of allWorkouts) {
    if (
      !w.deleted &&
      w.status === 'completed' &&
      w.id !== workout.id &&
      w.startedAt <= workout.startedAt
    ) {
      priorById.set(w.id, w);
    }
  }

  const previousHistory: HistorySet[] = [];
  for (const s of allSets) {
    if (s.workoutId === workout.id) continue;
    const pw = priorById.get(s.workoutId);
    if (!pw) continue;
    const pwBw = pw.bodyweight !== null ? toKg(pw.bodyweight) : bodyweightKgOn(pw.day);
    const h = toHistorySet(s, pwBw);
    if (h) previousHistory.push(h);
  }

  return workoutPrs(currentHistory, previousHistory).length;
}

export function ShareSummaryButton({
  workout,
  sets,
  exercisesById,
  prCount,
  variant = 'secondary',
  size = 'sm',
  compactLabel = false,
}: ShareSummaryButtonProps) {
  const settings = useSettings();
  const [busy, setBusy] = useState(false);
  const preparedRef = useRef<{ readonly blob: Blob; readonly title: string } | null>(null);
  const preparePromiseRef = useRef<Promise<{
    readonly blob: Blob;
    readonly title: string;
  } | null> | null>(null);

  const buildPreparedCard = useCallback(async () => {
    const resolvedPrCount =
      prCount !== undefined ? prCount : await computePrCountOnDemand(workout, sets, exercisesById);
    const data = buildShareCardData({
      workout,
      sets,
      exercisesById,
      prCount: resolvedPrCount,
      massUnit: settings.units.mass,
      distanceUnit: settings.units.length === 'in' ? 'mi' : 'km',
    });
    const { blob } = await renderShareCardPng(data);
    return { blob, title: data.workoutName };
  }, [exercisesById, prCount, sets, settings.units.length, settings.units.mass, workout]);

  // Live queries hand back new `workout` / `sets` / `exercisesById` objects on unrelated writes, so the
  // pre-render is keyed on stable ids and `hlc` stamps (strictly monotonic per write, unlike the 1 ms `updatedAt`)
  // plus the other card inputs instead. `loadType` is in the exercise key because the card formats bodyweight sets.
  const prepareKey = useMemo(() => {
    const setsKey = sets.map((s) => `${s.id}@${s.hlc}`).join(',');
    const exercisesKey = [...new Set(sets.map((s) => s.exerciseId))]
      .map((id) => {
        const exercise = exercisesById.get(id);
        return `${id}=${exercise?.name ?? ''}:${exercise?.loadType ?? ''}`;
      })
      .join(',');
    return [
      `${workout.id}@${workout.hlc}`,
      setsKey,
      exercisesKey,
      prCount ?? 'auto',
      settings.units.mass,
      settings.units.length,
    ].join('|');
  }, [exercisesById, prCount, sets, settings.units.length, settings.units.mass, workout]);

  const buildPreparedCardRef = useRef(buildPreparedCard);
  useEffect(() => {
    buildPreparedCardRef.current = buildPreparedCard;
  });

  // Pre-render the PNG on mount so tapping Share calls navigator.share synchronously within user activation.
  useEffect(() => {
    let cancelled = false;
    preparedRef.current = null;
    const task = buildPreparedCardRef
      .current()
      .then((card) => {
        if (!cancelled) preparedRef.current = card;
        return card;
      })
      .catch(() => null);
    preparePromiseRef.current = task;
    return () => {
      cancelled = true;
    };
  }, [prepareKey]);

  const handleShare = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const prepared =
        preparedRef.current ?? (await preparePromiseRef.current) ?? (await buildPreparedCard());
      const result = await deliverShareCardPng({
        blob: prepared.blob,
        day: workout.day,
        title: prepared.title,
      });
      if (result.method === 'shared') {
        announcePolite(SHARE_CARD_COPY.sharedToast);
        pushToast({ variant: 'success', message: SHARE_CARD_COPY.sharedToast });
      } else if (result.method === 'downloaded') {
        announcePolite(SHARE_CARD_COPY.downloadedToast);
        pushToast({ variant: 'success', message: SHARE_CARD_COPY.downloadedToast });
      }
      // `cancelled` does nothing (user intentionally dismissed native share sheet).
    } catch {
      pushToast({ variant: 'error', message: SHARE_CARD_COPY.failedToast });
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button
      variant={variant}
      size={size}
      isDisabled={busy}
      leadingIcon={<Share2 className="h-4 w-4" />}
      onPress={() => {
        void handleShare();
      }}
      {...(compactLabel ? { 'aria-label': SHARE_CARD_COPY.buttonLabel } : {})}
    >
      {compactLabel ? (
        <>
          {COMPACT_VISIBLE}
          <span className="hidden sm:inline" data-testid="share-label-rest">
            {COMPACT_REST}
          </span>
        </>
      ) : (
        SHARE_CARD_COPY.buttonLabel
      )}
    </Button>
  );
}
