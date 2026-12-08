/**
 * One exercise card inside the Workout Logger (`WorkoutLoggerPage`).
 *
 * Manages:
 * - Planned rows computed on demand from `prefillExerciseSlot` with reserved order identity
 *   (`(i + 1) * ORDER_STEP`; extra rows via `nextAppendOrder`), merged and sorted with stored sets
 *   so rows never jump or duplicate when completed, edited, or changed to warm-up (fix round item 3).
 * - Dismissed planned orders persisted in local `meta` per workout so dismissals survive reloads.
 * - Per-row serialized write queue reading live IndexedDB state before merging so blur + click ✓,
 *   Mod+Enter, and mobile keypad commits produce exactly one record with zero dropped edits (items 1 & 2).
 * - Rest timer starts ONLY when the set write succeeds (item 5).
 * - Warm-up generation via core `warmupSets` placed strictly before the first visible row (planned or
 *   stored), written in ONE `putMany` with ONE Undo (items 3 & 8).
 * - Catalog loading skeleton + neutral accessible name (`Exercise N`) while loading, and humanized
 *   id fallback when missing after load (item 9).
 */
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Calculator,
  Flame,
  GripVertical,
  History,
  MoreHorizontal,
  Plus,
} from 'lucide-react';
import {
  SLOT_NOTE_MAX,
  toKg,
  type DistanceUnit,
  type MassUnit,
  type Measure,
  type SetKind,
  type TableRecord,
  type WorkoutExercise,
} from '@castiron/core/schema';
import { warmupSets } from '@castiron/core/training';
import { kgToLb, lbToKg, roundKg, roundLb } from '@castiron/core/units';
import {
  getRecord,
  listByIndex,
  put,
  putMany,
  remove,
  restore,
  upsertByKey,
  useSettings,
  type PutInput,
  type WriteOp,
} from '@/db';
import { Banner } from '@/ui/Banner';
import { Button, IconButton } from '@/ui/Button';
import { LoadingSkeleton } from '@/ui/Feedback';
import { ActionMenu, type ActionMenuItem } from '@/ui/Menu';
import { TextAreaField } from '@/ui/TextField';
import { pushToast } from '@/ui/Toast';
import { setToPutInput } from '../actions';
import { ExerciseGlyphBadge } from '../components/MovementGlyph';
import { RestPresetControl } from '../components/RestPresetControl';
import { EQUIPMENT_LABELS, MUSCLE_LABELS, TRAINING_COPY } from '../copy';
import {
  getLastSessionSets,
  humanizeExerciseId,
  resolveExerciseIncrement,
  type ExerciseRecord,
} from '../data';
import { REST_CONTROL_COPY } from '../routines/copy';
import {
  dismissPlannedOrder,
  removeSetAndDismissOrder,
  undismissPlannedOrder,
  useDismissedOrders,
} from './dismissedOrders';
import { LOGGER_COPY } from './copy';
import { nextAppendOrder, reservedOrderForIndex, warmupOrdersBefore } from './order';
import { matchPreviousSet, prefillExerciseSlot, type PlannedRowPrefill } from './prefill';
import { evaluateSupersetStep, resolveRestDurationSec, unlockRestAudio } from './restTimer';
import { SetRow, type EditableCellField, type SetRowValues } from './SetRow';
import { computeRpeBackoffLoad, topWorkingLoadOfSets } from '../progression/engine';
import { PROGRAM_COPY } from '../progression/copy';
import { SuggestionBanner } from '../progression/SuggestionBanner';

export interface DisplaySetRow {
  readonly rowId: string;
  readonly rowKey: string;
  readonly order: number;
  readonly stored: TableRecord<'sets'> | null;
  readonly values: SetRowValues;
  readonly isSuggested: boolean;
  readonly workingIndex: number;
  readonly kindIndex: number;
  readonly prevIndex: number;
}

export interface RowWriteResult {
  readonly ok: boolean;
  readonly setId?: string;
  readonly record?: TableRecord<'sets'>;
}

export interface SlotKeypadController {
  readonly getRow: (rowId: string, rowOrder: number) => DisplaySetRow | null;
  readonly commitDraft: (
    rowId: string,
    rowOrder: number,
    patch: Partial<SetRowValues>,
    complete?: boolean,
  ) => Promise<RowWriteResult>;
  readonly completeFirstUnchecked: () => Promise<RowWriteResult>;
}

function getCurrentTimestampMs(): number {
  return Date.now();
}

export interface ExerciseSlotCardProps {
  readonly workout: TableRecord<'workouts'>;
  readonly slot: WorkoutExercise;
  readonly slotIndex: number;
  readonly totalSlots: number;
  readonly exercise: ExerciseRecord | null;
  readonly exerciseLoading?: boolean;
  readonly pref: TableRecord<'exercisePrefs'> | null;
  readonly storedSets: readonly TableRecord<'sets'>[];
  readonly progressionRule?: 'double' | 'linear' | 'rpe' | 'none';
  readonly progressionIncrement?: Measure<MassUnit> | null;
  readonly massUnit: MassUnit;
  readonly distanceUnit: DistanceUnit;
  readonly isCoarsePointer: boolean;
  readonly isFocused: boolean;
  readonly activeKeypadTarget: { readonly rowId: string; readonly field: EditableCellField } | null;
  readonly readOnly: boolean;
  readonly locale?: string;
  readonly onFocusSlot: () => void;
  readonly onMoveSlot: (direction: 'up' | 'down') => void;
  readonly onDragStartSlot?: () => void;
  readonly onDropOnSlot?: () => void;
  readonly onOpenReplace: (opener: HTMLElement | null) => void;
  /**
   * Opens this exercise's history (Q3-3-5): from the options menu and from the exercise name, at
   * every width (the desktop inspector is not the only path any more).
   */
  readonly onOpenHistory?: (opener: HTMLElement | null) => void;
  readonly onToggleSuperset: () => void;
  readonly onUpdateSlotMeta: (
    patch: Partial<Pick<WorkoutExercise, 'notes' | 'restSec'>>,
  ) => Promise<boolean>;
  readonly onRemoveSlot: () => void;
  readonly onOpenPlates: (
    target: Measure<MassUnit>,
    onApply: (w: Measure<MassUnit>) => void,
  ) => void;
  readonly onOpenKeypad: (
    row: DisplaySetRow,
    field: EditableCellField,
    opener: HTMLElement | null,
  ) => void;
  readonly onRegisterController?: (
    slotKey: string,
    controller: SlotKeypadController | null,
  ) => void;
  readonly onSetCompleted: (
    slotKey: string,
    exercise: ExerciseRecord | null,
    completed: boolean,
  ) => void;
  readonly onWriteError: (err: unknown) => void;
  /**
   * Reports how many working (non-warm-up) rows the card shows, planned or logged, so the KPI strip
   * can show "done / planned" (UI-refresh B4). Called with `null` when the card unmounts.
   */
  readonly onWorkingRowCount?: (slotKey: string, count: number | null) => void;
}

interface ExtraPlannedEntry {
  readonly order: number;
  readonly prefill: PlannedRowPrefill;
}

function toSetPutInput(
  workoutId: string,
  slot: WorkoutExercise,
  order: number,
  values: SetRowValues,
  id: string = crypto.randomUUID(),
): PutInput<'sets'> {
  return {
    id,
    workoutId,
    exerciseKey: slot.key,
    exerciseId: slot.exerciseId,
    order,
    kind: values.kind,
    weight: values.weight,
    reps: values.reps,
    rir: values.rir,
    rpe: values.rpe,
    durationSec: values.durationSec,
    distance: values.distance,
    side: null,
    completedAt: values.completedAt,
    pain: values.pain,
    note: '',
  };
}

export function ExerciseSlotCard({
  workout,
  slot,
  slotIndex,
  totalSlots,
  exercise,
  exerciseLoading = false,
  pref,
  storedSets,
  progressionRule,
  progressionIncrement = null,
  massUnit,
  distanceUnit,
  isCoarsePointer,
  isFocused,
  activeKeypadTarget,
  readOnly,
  locale,
  onFocusSlot,
  onMoveSlot,
  onDragStartSlot,
  onDropOnSlot,
  onOpenReplace,
  onOpenHistory,
  onToggleSuperset,
  onUpdateSlotMeta,
  onRemoveSlot,
  onOpenPlates,
  onOpenKeypad,
  onRegisterController,
  onSetCompleted,
  onWriteError,
  onWorkingRowCount,
}: ExerciseSlotCardProps) {
  const settings = useSettings();
  const effortMode = settings.training.effort;

  const [lastSessionSets, setLastSessionSets] = useState<TableRecord<'sets'>[]>([]);
  const [extraPlanned, setExtraPlanned] = useState<ExtraPlannedEntry[]>([]);
  const dismissedOrders = useDismissedOrders(workout.id, slot.key);
  const [editingNote, setEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState(slot.notes);
  const [prevSlotNotes, setPrevSlotNotes] = useState(slot.notes);
  if (prevSlotNotes !== slot.notes) {
    setPrevSlotNotes(slot.notes);
    setNoteDraft(slot.notes);
  }

  const fallbackRestSec = resolveRestDurationSec({
    restClass: exercise?.restClass ?? 'compound',
    slotRestSec: null,
    prefRestSec: pref?.restSec ?? null,
    restDefaults: settings.restDefaults,
  });
  const [restMenuOpen, setRestMenuOpen] = useState(false);
  const supersetStep = useMemo(
    () => evaluateSupersetStep(workout.exercises, slot.key),
    [workout.exercises, slot.key],
  );
  const restRowNote =
    slot.supersetGroup !== null && !supersetStep.shouldStartRest
      ? REST_CONTROL_COPY.supersetAfterRoundNote
      : undefined;

  // Per-row serialized write queue (keyed by order), plannedRowId -> created set UUID map,
  // and non-reserved orders freed by delete so Add set never reuses an order that Undo can restore.
  const rowWriteQueueRef = useRef<Map<string, Promise<unknown>>>(new Map());
  const plannedToStoredIdRef = useRef<Map<string, string>>(new Map());
  const retiredOrdersRef = useRef<Set<number>>(new Set());

  useEffect(() => {
    let active = true;
    // Past workouts use the latest completed session strictly before this workout's startedAt (item 12).
    const beforeStartedAt = workout.status === 'completed' ? workout.startedAt : undefined;
    getLastSessionSets(slot.exerciseId, workout.id, beforeStartedAt)
      .then((rows) => {
        if (active) setLastSessionSets(rows);
      })
      .catch(() => {
        if (active) setLastSessionSets([]);
      });
    return () => {
      active = false;
    };
  }, [slot.exerciseId, workout.id, workout.startedAt, workout.status]);

  const trackingMode = exercise?.trackingMode ?? 'weightReps';
  const loadType = exercise?.loadType ?? 'barbell';
  const neutralName = `Exercise ${String(slotIndex + 1)}`;
  const showNameSkeleton = exercise === null && exerciseLoading;
  const nameHintId = useId();
  const menuWrapRef = useRef<HTMLDivElement>(null);
  // The accent outline marks the exercise in progress, so a finished workout shows none (Q3-3-23).
  const showCurrentOutline = isFocused && workout.status === 'active';
  const accessibleName =
    exercise?.name ?? (showNameSkeleton ? neutralName : humanizeExerciseId(slot.exerciseId));

  const sortedStored = useMemo(
    () => [...storedSets].filter((s) => !s.deleted).sort((a, b) => a.order - b.order),
    [storedSets],
  );

  // Apply RPE backoff to remaining unchecked working rows after a logged top-set RPE when rule === 'rpe'.
  const rpeBackoffLoad = useMemo(() => {
    if (progressionRule !== 'rpe' || !exercise) return null;
    const firstCompletedWorking = sortedStored.find(
      (s) => s.completedAt !== null && s.kind === 'working' && s.weight !== null,
    );
    if (!firstCompletedWorking || firstCompletedWorking.weight === null) return null;
    const loggedRpe =
      firstCompletedWorking.rpe !== null
        ? firstCompletedWorking.rpe
        : firstCompletedWorking.rir !== null
          ? Number((10 - firstCompletedWorking.rir).toPrecision(4))
          : null;
    if (loggedRpe === null) return null;
    return computeRpeBackoffLoad({
      slot,
      rule: progressionRule,
      topLoad: firstCompletedWorking.weight,
      loggedRpe,
      exercise,
      pref,
      settings,
      incrementOverride: progressionIncrement,
    });
  }, [exercise, pref, progressionIncrement, progressionRule, settings, slot, sortedStored]);

  const lastTopWorkingLoad = useMemo(
    () => topWorkingLoadOfSets(lastSessionSets),
    [lastSessionSets],
  );

  const basePlanned = useMemo(
    () =>
      prefillExerciseSlot({
        slot,
        trackingMode,
        lastSessionSets,
        rpeBackoffLoad,
      }),
    [lastSessionSets, rpeBackoffLoad, slot, trackingMode],
  );

  const basePlannedEntries = useMemo(
    () =>
      basePlanned.map((prefill, idx) => ({
        order: reservedOrderForIndex(idx),
        prefill,
      })),
    [basePlanned],
  );

  const baseReservedOrders = useMemo(
    () => new Set(basePlannedEntries.map((entry) => entry.order)),
    [basePlannedEntries],
  );

  // Stable reserved index (counted within each set kind) and reserved counts per kind so
  // deleting/dismissing or changing kind on an earlier row never shifts or repeats the
  // Previous column on remaining reserved or non-reserved rows.
  const { reservedPrevIndexByOrder, reservedCountByKind } = useMemo(() => {
    const indexByOrder = new Map<number, { readonly kind: SetKind; readonly index: number }>();
    const counts = new Map<SetKind, number>();
    for (const entry of basePlannedEntries) {
      const idx = counts.get(entry.prefill.kind) ?? 0;
      counts.set(entry.prefill.kind, idx + 1);
      indexByOrder.set(entry.order, { kind: entry.prefill.kind, index: idx });
    }
    return { reservedPrevIndexByOrder: indexByOrder, reservedCountByKind: counts };
  }, [basePlannedEntries]);
  // Merge stored sets + visible planned rows (hiding any planned order already backed by a live
  // stored set of ANY kind or dismissed in local meta), then sort together by `order` ascending.
  const displayRows = useMemo<DisplaySetRow[]>(() => {
    const storedOrders = new Set(sortedStored.map((s) => s.order));

    type RawRow = {
      readonly rowId: string;
      readonly order: number;
      readonly stored: TableRecord<'sets'> | null;
      readonly values: SetRowValues;
      readonly isSuggested: boolean;
    };

    const combined: RawRow[] = [];

    for (const s of sortedStored) {
      combined.push({
        rowId: s.id,
        order: s.order,
        stored: s,
        values: {
          kind: s.kind,
          weight: s.weight,
          reps: s.reps,
          rir: s.rir,
          rpe: s.rpe,
          durationSec: s.durationSec,
          distance: s.distance,
          completedAt: s.completedAt,
          pain: s.pain,
        },
        isSuggested: false,
      });
    }

    const seenPlannedOrders = new Set<number>();
    for (const entry of [...basePlannedEntries, ...extraPlanned]) {
      if (seenPlannedOrders.has(entry.order)) continue;
      seenPlannedOrders.add(entry.order);
      if (storedOrders.has(entry.order) || dismissedOrders.has(entry.order)) continue;
      combined.push({
        rowId: `planned-${slot.key}-${String(entry.order)}`,
        order: entry.order,
        stored: null,
        values: {
          kind: entry.prefill.kind,
          weight: entry.prefill.weight,
          reps: entry.prefill.reps,
          rir: entry.prefill.rir,
          rpe: entry.prefill.rpe,
          durationSec: entry.prefill.durationSec,
          distance: entry.prefill.distance,
          completedAt: null,
          pain: false,
        },
        isSuggested: true,
      });
    }

    combined.sort((a, b) => a.order - b.order || a.rowId.localeCompare(b.rowId));

    let workingCounter = 0;
    const kindCounts = new Map<SetKind, number>();
    const nonReservedKindCounts = new Map<SetKind, number>();
    const seenOrders = new Set<number>();
    return combined.map((item) => {
      if (item.values.kind === 'working') workingCounter += 1;
      const kIdx = kindCounts.get(item.values.kind) ?? 0;
      kindCounts.set(item.values.kind, kIdx + 1);
      // Rows on reserved orders keep their stable reserved index when their kind matches.
      // Rows outside the reserved range (or whose kind diverged from the reserved slot) start
      // after all reserved entries of that kind so they never repeat a reserved row's Previous.
      const reserved = reservedPrevIndexByOrder.get(item.order);
      let prevIndex: number;
      if (reserved && reserved.kind === item.values.kind) {
        prevIndex = reserved.index;
      } else {
        const nonReservedIdx = nonReservedKindCounts.get(item.values.kind) ?? 0;
        nonReservedKindCounts.set(item.values.kind, nonReservedIdx + 1);
        prevIndex = (reservedCountByKind.get(item.values.kind) ?? 0) + nonReservedIdx;
      }
      // Keep `${slot.key}:${item.order}` for the first row at an order so a planned row
      // transitioning to a stored set never remounts; disambiguate duplicate-order rows
      // (e.g. offline Add set on two devices) with the stored id.
      const isDuplicateOrder = seenOrders.has(item.order);
      seenOrders.add(item.order);
      const rowKey = isDuplicateOrder
        ? `${slot.key}:${String(item.order)}:${item.stored ? item.stored.id : item.rowId}`
        : `${slot.key}:${String(item.order)}`;
      return {
        ...item,
        rowKey,
        workingIndex: workingCounter,
        kindIndex: kIdx,
        prevIndex,
      };
    });
  }, [
    basePlannedEntries,
    dismissedOrders,
    extraPlanned,
    reservedCountByKind,
    reservedPrevIndexByOrder,
    slot.key,
    sortedStored,
  ]);

  const workingRowCount = useMemo(
    () => displayRows.filter((row) => row.values.kind !== 'warmup').length,
    [displayRows],
  );
  useEffect(() => {
    if (!onWorkingRowCount) return undefined;
    onWorkingRowCount(slot.key, workingRowCount);
    return () => {
      onWorkingRowCount(slot.key, null);
    };
  }, [onWorkingRowCount, slot.key, workingRowCount]);

  /**
   * Serializes all writes for a given row (keyed by its order) and reads the latest stored
   * record from IndexedDB before merging `patch`. Returns `{ ok, setId, record }` so callers
   * know whether the write succeeded and the created set id (items 1, 2, 5).
   */
  const enqueueRowWrite = (
    target: {
      readonly rowId: string;
      readonly order: number;
      readonly fallbackValues: SetRowValues;
    },
    patch: Partial<SetRowValues>,
  ): Promise<RowWriteResult> => {
    const queueKey = String(target.order);
    const prev = rowWriteQueueRef.current.get(queueKey) ?? Promise.resolve();

    const task: Promise<RowWriteResult> = prev
      .catch(() => undefined)
      .then(async (): Promise<RowWriteResult> => {
        try {
          const isPlannedId = target.rowId.startsWith('planned-');
          const mappedId = isPlannedId
            ? plannedToStoredIdRef.current.get(target.rowId)
            : target.rowId;

          let existing: TableRecord<'sets'> | undefined;
          if (mappedId) {
            const fetched = await getRecord('sets', mappedId);
            if (fetched && !fetched.deleted) {
              existing = fetched;
            }
          }
          if (!existing) {
            const workoutSets = await listByIndex('sets', 'workoutId', { equals: workout.id });
            existing = workoutSets.find(
              (s) => !s.deleted && s.exerciseKey === slot.key && s.order === target.order,
            );
          }

          if (existing) {
            const nextInput: PutInput<'sets'> = {
              ...setToPutInput(existing),
              ...(patch.kind !== undefined ? { kind: patch.kind } : {}),
              ...(patch.weight !== undefined ? { weight: patch.weight } : {}),
              ...(patch.reps !== undefined ? { reps: patch.reps } : {}),
              ...(patch.rir !== undefined ? { rir: patch.rir } : {}),
              ...(patch.rpe !== undefined ? { rpe: patch.rpe } : {}),
              ...(patch.durationSec !== undefined ? { durationSec: patch.durationSec } : {}),
              ...(patch.distance !== undefined ? { distance: patch.distance } : {}),
              ...(patch.completedAt !== undefined ? { completedAt: patch.completedAt } : {}),
              ...(patch.pain !== undefined ? { pain: patch.pain } : {}),
            };
            const written = await put('sets', nextInput);
            if (isPlannedId) {
              plannedToStoredIdRef.current.set(target.rowId, written.id);
            }
            return { ok: true, setId: written.id, record: written };
          }

          const merged: SetRowValues = { ...target.fallbackValues, ...patch };
          const newRecord = toSetPutInput(workout.id, slot, target.order, merged);
          const written = await put('sets', newRecord);
          if (isPlannedId) {
            plannedToStoredIdRef.current.set(target.rowId, written.id);
          }
          return { ok: true, setId: written.id, record: written };
        } catch (err) {
          onWriteError(err);
          return { ok: false };
        }
      });

    rowWriteQueueRef.current.set(queueKey, task);
    return task;
  };

  const handlePatchRow = (
    row: DisplaySetRow,
    patch: Partial<SetRowValues>,
  ): Promise<RowWriteResult> =>
    enqueueRowWrite({ rowId: row.rowId, order: row.order, fallbackValues: row.values }, patch);

  const handleToggleComplete = async (
    row: DisplaySetRow,
    completed: boolean,
    pendingPatch?: Partial<SetRowValues>,
  ): Promise<RowWriteResult> => {
    // Unlock Web Audio synchronously inside the user gesture for iOS Safari.
    if (completed && settings.training.sound) {
      unlockRestAudio();
    }
    const patch: Partial<SetRowValues> = {
      ...pendingPatch,
      completedAt: completed ? getCurrentTimestampMs() : null,
    };
    // Persist the set FIRST so `put('sets')` never contends on `meta` with `startRestTimer`.
    const res = await enqueueRowWrite(
      { rowId: row.rowId, order: row.order, fallbackValues: row.values },
      patch,
    );
    // Start rest timer ONLY when writing the set succeeded (item 5).
    if (res.ok) {
      onSetCompleted(slot.key, exercise, completed);
    }
    return res;
  };

  // Expose live controller to WorkoutLoggerPage for draft-only keypad commits and palette commands.
  const latestControllerRef = useRef<SlotKeypadController>({
    getRow: () => null,
    commitDraft: () => Promise.resolve({ ok: false }),
    completeFirstUnchecked: () => Promise.resolve({ ok: false }),
  });

  useLayoutEffect(() => {
    const findRow = (rowId: string, rowOrder: number): DisplaySetRow | null => {
      const mapped = plannedToStoredIdRef.current.get(rowId);
      return (
        displayRows.find((r) => r.rowId === rowId) ??
        (mapped ? displayRows.find((r) => r.rowId === mapped) : undefined) ??
        displayRows.find((r) => r.order === rowOrder) ??
        null
      );
    };

    latestControllerRef.current = {
      getRow: findRow,
      commitDraft: async (rowId, rowOrder, patch, complete) => {
        const current = findRow(rowId, rowOrder);
        const fallbackValues: SetRowValues = current?.values ?? {
          kind: 'working',
          weight: null,
          reps: null,
          rir: null,
          rpe: null,
          durationSec: null,
          distance: null,
          completedAt: null,
          pain: false,
        };
        const targetRow: DisplaySetRow = current ?? {
          rowId,
          rowKey: `${slot.key}:${String(rowOrder)}`,
          order: rowOrder,
          stored: null,
          values: fallbackValues,
          isSuggested: rowId.startsWith('planned-'),
          workingIndex: 1,
          kindIndex: 0,
          prevIndex: 0,
        };
        if (complete) {
          return handleToggleComplete(targetRow, true, patch);
        }
        return enqueueRowWrite(
          { rowId: targetRow.rowId, order: targetRow.order, fallbackValues: targetRow.values },
          patch,
        );
      },
      completeFirstUnchecked: async () => {
        const nextRow = displayRows.find((r) => r.values.completedAt === null);
        if (!nextRow) return { ok: false };
        return handleToggleComplete(nextRow, true);
      },
    };
  });

  useEffect(() => {
    if (!onRegisterController) return;
    const proxy: SlotKeypadController = {
      getRow: (rowId, rowOrder) => latestControllerRef.current.getRow(rowId, rowOrder),
      commitDraft: (rowId, rowOrder, patch, complete) =>
        latestControllerRef.current.commitDraft(rowId, rowOrder, patch, complete),
      completeFirstUnchecked: () => latestControllerRef.current.completeFirstUnchecked(),
    };
    onRegisterController(slot.key, proxy);
    return () => {
      onRegisterController(slot.key, null);
    };
  }, [onRegisterController, slot.key]);

  const handleFlagPain = async (row?: DisplaySetRow) => {
    try {
      if (row) {
        const res = await handlePatchRow(row, { pain: true });
        if (!res.ok) return;
      }
      await upsertByKey('exercisePrefs', slot.exerciseId, {
        progressionPaused: true,
        pausedReason: 'pain',
      });
      pushToast({
        variant: 'neutral',
        message: `Progression paused for ${accessibleName}`,
      });
    } catch (err) {
      onWriteError(err);
    }
  };

  const handleDeleteRow = async (row: DisplaySetRow) => {
    if (!row.stored) {
      setExtraPlanned((prev) => prev.filter((item) => item.order !== row.order));
      if (baseReservedOrders.has(row.order)) {
        try {
          await dismissPlannedOrder(workout.id, slot.key, row.order);
        } catch (err) {
          onWriteError(err);
        }
      }
      return;
    }
    try {
      const removedOrder = row.stored.order;
      const wasReserved = baseReservedOrders.has(removedOrder);
      if (!wasReserved) {
        retiredOrdersRef.current.add(removedOrder);
      }
      // A reserved suggestion's delete and its dismissal commit together (one transaction).
      const ref = wasReserved
        ? await removeSetAndDismissOrder(workout.id, slot.key, row.stored.id, removedOrder)
        : await remove('sets', row.stored.id);
      if (!wasReserved) {
        setExtraPlanned((prev) => prev.filter((item) => item.order !== removedOrder));
      }
      pushToast({
        variant: 'undo',
        message: 'Set deleted',
        action: {
          label: 'Undo',
          onAction: async () => {
            await restore(ref.table, ref.id);
            if (wasReserved) {
              await undismissPlannedOrder(workout.id, slot.key, removedOrder);
            }
          },
        },
      });
    } catch (err) {
      onWriteError(err);
    }
  };

  const handleAddSet = () => {
    const last = displayRows.at(-1);
    const copy: PlannedRowPrefill = last
      ? {
          kind: last.values.kind === 'warmup' ? 'working' : last.values.kind,
          weight: last.values.weight,
          reps: last.values.reps,
          rir: last.values.rir,
          rpe: last.values.rpe,
          durationSec: last.values.durationSec,
          distance: last.values.distance,
        }
      : {
          kind: 'working',
          weight: null,
          reps: null,
          rir: null,
          rpe: null,
          durationSec: null,
          distance: null,
        };
    const nextOrder = nextAppendOrder([
      ...displayRows.map((r) => r.order),
      ...basePlannedEntries.map((b) => b.order),
      ...extraPlanned.map((e) => e.order),
      ...retiredOrdersRef.current,
    ]);
    setExtraPlanned((prev) => [...prev, { order: nextOrder, prefill: copy }]);
  };

  const handleGenerateWarmups = async () => {
    const firstWorking = displayRows.find((r) => r.values.kind !== 'warmup');
    if (!firstWorking || !firstWorking.values.weight || firstWorking.values.weight.value <= 0) {
      pushToast({
        variant: 'neutral',
        message: 'Enter a working weight first to generate warm-up sets.',
      });
      return;
    }
    const loadKg = toKg(firstWorking.values.weight);
    const unit = firstWorking.values.weight.unit;
    const chosenBar =
      (pref?.barId ? settings.equipment.bars.find((b) => b.id === pref.barId) : undefined) ??
      settings.equipment.bars[0];
    const barKg = loadType === 'barbell' && chosenBar ? toKg(chosenBar.weight) : 0;
    const incInUnit = resolveExerciseIncrement(exercise, pref, unit);
    const incrementKg = unit === 'kg' ? incInUnit : lbToKg(incInUnit);
    const kind =
      loadType === 'barbell' ? 'barbell' : loadType === 'dumbbell' ? 'dumbbell' : 'machine';
    const workingReps = Math.max(1, firstWorking.values.reps ?? 5);

    const generated = warmupSets({
      loadKg,
      barKg,
      incrementKg: Math.max(0.5, incrementKg),
      kind,
      workingReps,
    });

    if (!generated || generated.length === 0) {
      pushToast({
        variant: 'neutral',
        message: 'Working weight is light enough that no extra warm-up sets are needed.',
      });
      return;
    }

    // Place warm-ups strictly before the FIRST visible row (planned or stored) (item 3).
    const firstVisibleOrder = displayRows[0]?.order ?? null;
    const warmupOrders = warmupOrdersBefore(firstVisibleOrder, generated.length);
    const ids: string[] = [];
    const ops: WriteOp[] = generated.map((item, idx) => {
      const id = crypto.randomUUID();
      ids.push(id);
      const valInUnit = unit === 'kg' ? roundKg(item.loadKg) : roundLb(kgToLb(item.loadKg));
      return {
        op: 'put',
        table: 'sets',
        record: toSetPutInput(
          workout.id,
          slot,
          warmupOrders[idx] ?? 0,
          {
            kind: 'warmup',
            weight: { value: valInUnit, unit },
            reps: item.reps,
            rir: null,
            rpe: null,
            durationSec: null,
            distance: null,
            completedAt: null,
            pain: false,
          },
          id,
        ),
      };
    });

    try {
      await putMany(ops);
      pushToast({
        variant: 'undo',
        message: `Added ${String(generated.length)} warm-up ${generated.length === 1 ? 'set' : 'sets'}`,
        action: {
          label: 'Undo',
          onAction: async () => {
            await putMany(ids.map((id): WriteOp => ({ op: 'remove', table: 'sets', id })));
          },
        },
      });
    } catch (err) {
      onWriteError(err);
    }
  };

  const usesPlates = loadType === 'barbell' || loadType === 'plateLoaded';

  const openPlatesForSlot = () => {
    const targetRow =
      displayRows.find((r) => r.values.completedAt === null && r.values.weight !== null) ??
      displayRows.find((r) => r.values.weight !== null) ??
      displayRows[0];
    const initial: Measure<MassUnit> = targetRow?.values.weight ?? {
      value: massUnit === 'kg' ? 60 : 135,
      unit: massUnit,
    };
    onOpenPlates(initial, (applied) => {
      if (targetRow) {
        void handlePatchRow(targetRow, { weight: applied });
      }
    });
  };

  const menuItems: readonly ActionMenuItem[] = [
    ...(onOpenHistory && exercise
      ? [
          {
            id: 'history',
            label: LOGGER_COPY.history.menuItem,
            icon: <History className="h-4 w-4" />,
          },
        ]
      : []),
    {
      id: 'move-up',
      label: 'Move up',
      icon: <ArrowUp className="h-4 w-4" />,
      isDisabled: slotIndex === 0,
    },
    {
      id: 'move-down',
      label: 'Move down',
      icon: <ArrowDown className="h-4 w-4" />,
      isDisabled: slotIndex === totalSlots - 1,
    },
    { id: 'replace', label: 'Replace exercise' },
    {
      id: 'superset',
      label: slot.supersetGroup ? 'Remove from superset' : 'Group into superset',
    },
    { id: 'rest', label: 'Rest timer duration' },
    { id: 'note', label: slot.notes ? 'Edit note' : 'Add note' },
    { id: 'pain', label: 'Flag pain / discomfort' },
    { id: 'remove', label: 'Remove exercise', destructive: true },
  ];

  const handleMenuAction = (id: string) => {
    // The menu item unmounts with the menu, so focus returns to the options trigger instead.
    if (id === 'history') onOpenHistory?.(menuWrapRef.current?.querySelector('button') ?? null);
    else if (id === 'move-up') onMoveSlot('up');
    else if (id === 'move-down') onMoveSlot('down');
    else if (id === 'replace')
      onOpenReplace(document.activeElement instanceof HTMLElement ? document.activeElement : null);
    else if (id === 'superset') onToggleSuperset();
    else if (id === 'rest') {
      window.setTimeout(() => {
        setRestMenuOpen(true);
      }, 0);
    } else if (id === 'note') setEditingNote((prev) => !prev);
    else if (id === 'pain') void handleFlagPain();
    else if (id === 'remove') onRemoveSlot();
  };

  const isSingleCol = trackingMode === 'reps' || trackingMode === 'time';
  const primaryMuscle = exercise?.primaryMuscles[0];
  const subtitle = exercise
    ? LOGGER_COPY.exerciseSubtitle([
        ...(primaryMuscle ? [MUSCLE_LABELS[primaryMuscle]] : []),
        EQUIPMENT_LABELS[exercise.equipment],
      ])
    : '';

  return (
    <section
      data-ui="card"
      data-slot-key={slot.key}
      aria-label={accessibleName}
      draggable={!readOnly}
      onDragStart={() => {
        onDragStartSlot?.();
      }}
      onDragOver={(e) => {
        if (!readOnly) e.preventDefault();
      }}
      onDrop={(e) => {
        e.preventDefault();
        if (!readOnly) onDropOnSlot?.();
      }}
      onClick={onFocusSlot}
      data-focused={isFocused ? 'true' : undefined}
      className={`flex flex-col gap-1.5 rounded-[var(--radius-md)] border bg-surface-raised pb-2 shadow-[var(--shadow-sm)] ${showCurrentOutline ? 'border-accent outline-2 -outline-offset-2 outline-accent' : 'border-line-subtle'}`}
    >
      {/* Banded header: grip, glyph disc, name + subtitle, options (UI-refresh B1, B6) */}
      <div className="@container flex items-start gap-2 rounded-t-[calc(var(--radius-md)-1px)] border-b border-line-subtle bg-surface-sunken px-3 py-2.5">
        {!readOnly && totalSlots > 1 ? (
          <span
            aria-hidden="true"
            title="Drag to reorder"
            className="-ml-1 mt-0.5 inline-flex shrink-0 cursor-grab text-fg-tertiary"
          >
            <GripVertical className="h-5 w-5" />
          </span>
        ) : null}
        {/* 40 px decorative disc; the -3 px block margins let it sit in the band padding so the
            band stays 56 px tall (the two-line name block is 35 px) and the 7th set row keeps its place.
            Below an 8rem band (320 or 340 px with 200% text) it steps aside so the name breaks only
            between words: 360 px with 200% text measures 8.19rem and keeps it (B11 review M1). */}
        {exercise ? (
          <ExerciseGlyphBadge
            exercise={exercise}
            size={40}
            className="-my-[3px] @max-[8rem]:hidden"
          />
        ) : (
          <span
            aria-hidden="true"
            className="-my-[3px] h-10 w-10 shrink-0 rounded-full border border-line bg-surface-sunken @max-[8rem]:hidden"
          />
        )}
        <div className="flex min-w-0 flex-1 flex-col gap-0.5">
          <div className="flex min-w-0 flex-wrap items-center gap-x-1.5 gap-y-1">
            {slot.supersetGroup ? (
              <span className="inline-flex items-center rounded-[var(--radius-full)] bg-accent-soft px-2 py-0.5 text-[length:var(--text-xs)] font-bold text-accent-text">
                SS {slot.supersetGroup}
              </span>
            ) : null}
            <h2 className="m-0 min-w-0 text-[0.96875rem] font-bold leading-tight text-fg [overflow-wrap:anywhere]">
              {showNameSkeleton ? (
                <>
                  <span className="sr-only">{neutralName}</span>
                  <LoadingSkeleton className="h-5 w-44" label={`Loading ${neutralName}`} />
                </>
              ) : onOpenHistory && exercise ? (
                // The name opens the history too (Q3-3-5). It stays the button's whole name, so the
                // heading still reads as the exercise; the 44 px hit area comes from ::before.
                <button
                  type="button"
                  aria-haspopup="dialog"
                  aria-describedby={nameHintId}
                  data-ui="exercise-name-history"
                  className="relative m-0 cursor-pointer rounded-[var(--radius-xs)] border-0 bg-transparent p-0 text-left font-[inherit] text-inherit leading-[inherit] [overflow-wrap:anywhere] decoration-line-control underline-offset-2 before:absolute before:inset-x-0 before:top-1/2 before:min-h-[44px] before:h-full before:-translate-y-1/2 before:content-[''] hover:underline"
                  onClick={(e) => {
                    onOpenHistory(e.currentTarget);
                  }}
                >
                  {accessibleName}
                </button>
              ) : (
                accessibleName
              )}
            </h2>
            {onOpenHistory && exercise && !showNameSkeleton ? (
              <span id={nameHintId} hidden>
                {LOGGER_COPY.history.nameHint}
              </span>
            ) : null}
            {exercise?.archived ? (
              <span className="rounded-[var(--radius-full)] bg-surface-raised px-2 py-0.5 text-[length:var(--text-xs)] text-fg-muted">
                Archived
              </span>
            ) : null}
          </div>
          {subtitle ? (
            <p className="m-0 text-[length:var(--text-xs)] leading-tight text-fg-tertiary">
              {subtitle}
            </p>
          ) : null}
        </div>

        {!readOnly ? (
          <div ref={menuWrapRef} className="-my-1.5 -mr-2 shrink-0">
            <ActionMenu
              trigger={
                <IconButton aria-label={`${accessibleName} options`}>
                  <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
                </IconButton>
              }
              items={menuItems}
              onAction={handleMenuAction}
            />
          </div>
        ) : null}
      </div>

      {/* Visible rest-timer row directly under the exercise header (TR-14). The 44 px trigger
          overhangs the card gaps (negative block margin) so the row costs less height. */}
      <RestPresetControl
        value={slot.restSec}
        defaultRestSec={fallbackRestSec}
        exerciseName={accessibleName}
        isDisabled={readOnly}
        isOpen={restMenuOpen}
        onOpenChange={setRestMenuOpen}
        onChange={(restSec) => onUpdateSlotMeta({ restSec })}
        variant="row"
        className="-my-1.5 px-1"
        {...(restRowNote ? { note: restRowNote } : {})}
      />

      {slot.notes && !editingNote ? (
        <p className="m-0 px-3 text-[length:var(--text-xs)] text-fg-muted [overflow-wrap:anywhere]">
          {slot.notes}
        </p>
      ) : null}

      {/* Progression paused banner (PG-6) */}
      {pref?.progressionPaused ? (
        <div className="px-3">
          <Banner variant="warning">
            {pref.pausedReason === 'manual'
              ? PROGRAM_COPY.manualPausedBanner(accessibleName)
              : TRAINING_COPY.painPausedBanner(accessibleName)}
          </Banner>
        </div>
      ) : null}

      {/* Progression suggestion reason banner (PG-4, B6b-1 deliverable 5) */}
      {!pref?.progressionPaused && slot.target.suggestion ? (
        <div className="px-3">
          <SuggestionBanner
            suggestion={slot.target.suggestion}
            lastTopLoad={lastTopWorkingLoad}
            plannedSets={slot.target.sets}
            massUnit={massUnit}
            {...(locale ? { locale } : {})}
          />
        </div>
      ) : null}

      {/* Inline slot note editor (with character counter near 500-char K17 limit) */}
      {editingNote ? (
        <div className="mx-3 flex flex-col gap-2 rounded-[var(--radius-md)] border border-line-subtle bg-surface-sunken p-3">
          <TextAreaField
            label="Exercise note"
            value={noteDraft}
            onChange={(val) => {
              setNoteDraft(val.slice(0, SLOT_NOTE_MAX));
            }}
            maxLength={SLOT_NOTE_MAX}
            rows={2}
            description={`${String(noteDraft.length)} / ${String(SLOT_NOTE_MAX)} characters`}
          />
          <div className="flex items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              onPress={() => {
                void (async () => {
                  const ok = await onUpdateSlotMeta({ notes: noteDraft.trim() });
                  if (ok) setEditingNote(false);
                })();
              }}
            >
              Save note
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onPress={() => {
                setNoteDraft(slot.notes);
                setEditingNote(false);
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : null}

      {/* Set rows inside normative `.set-list` container; the 8 px wrapper padding leaves room for
          the completed-row bar, which hangs 4 px left of the list. */}
      <div className="px-2">
        <div className="set-list">
          <div
            className="set-list-header"
            data-effort={effortMode}
            data-cols={isSingleCol ? 'single' : 'double'}
            aria-hidden="true"
          >
            <span className="text-center">{LOGGER_COPY.setHeader.set}</span>
            <span className="set-header-prev text-center">{LOGGER_COPY.setHeader.previous}</span>
            {trackingMode === 'weightReps' ? (
              <>
                <span className="text-center">{massUnit}</span>
                <span className="text-center">{LOGGER_COPY.setHeader.reps}</span>
              </>
            ) : trackingMode === 'reps' ? (
              <span className="text-center">{LOGGER_COPY.setHeader.reps}</span>
            ) : trackingMode === 'time' ? (
              <span className="text-center">{LOGGER_COPY.setHeader.time}</span>
            ) : trackingMode === 'distanceTime' ? (
              <>
                <span className="text-center">{distanceUnit}</span>
                <span className="text-center">{LOGGER_COPY.setHeader.time}</span>
              </>
            ) : (
              <>
                <span className="text-center">{massUnit}</span>
                <span className="text-center">{LOGGER_COPY.setHeader.time}</span>
              </>
            )}
            {effortMode !== 'off' ? (
              <span className="set-header-rir text-center">{effortMode.toUpperCase()}</span>
            ) : null}
            <span className="text-center">{LOGGER_COPY.setHeader.done}</span>
          </div>

          {displayRows.map((row) => {
            const prev = matchPreviousSet(lastSessionSets, row.values.kind, row.prevIndex);
            return (
              <SetRow
                key={row.rowKey}
                rowId={row.rowId}
                workingIndex={row.workingIndex}
                exerciseName={accessibleName}
                values={row.values}
                isSuggested={row.isSuggested}
                previousSet={prev}
                trackingMode={trackingMode}
                loadType={loadType}
                effortMode={effortMode}
                massUnit={massUnit}
                distanceUnit={distanceUnit}
                isCoarsePointer={isCoarsePointer}
                activeField={
                  activeKeypadTarget?.rowId === row.rowId ? activeKeypadTarget.field : null
                }
                readOnly={readOnly}
                canDelete={displayRows.length > 1 || row.stored !== null}
                {...(locale ? { locale } : {})}
                onFocusRow={onFocusSlot}
                onPatch={(patch) => {
                  void handlePatchRow(row, patch);
                }}
                onToggleComplete={(completed, pendingPatch) => {
                  void handleToggleComplete(row, completed, pendingPatch);
                }}
                onCopyPrevious={() => {
                  if (!prev) return;
                  void handlePatchRow(row, {
                    weight: prev.weight,
                    reps: prev.reps,
                    rir: prev.rir,
                    rpe: prev.rpe,
                    durationSec: prev.durationSec,
                    distance: prev.distance,
                  });
                }}
                onFlagPain={() => {
                  void handleFlagPain(row);
                }}
                onDelete={() => {
                  void handleDeleteRow(row);
                }}
                onOpenKeypad={(field, opener) => {
                  onOpenKeypad(row, field, opener);
                }}
              />
            );
          })}
        </div>
      </div>

      {/* Footer: a bordered Add set that takes the free width, then Warm-ups and Plates on the same
          row (one row saves a set row of height at 390 px; they wrap under it when narrow) */}
      {!readOnly ? (
        <div className="flex flex-wrap items-center gap-1 px-2">
          <Button
            variant="secondary"
            size="sm"
            leadingIcon={<Plus className="h-4 w-4" />}
            onPress={handleAddSet}
            className="flex-[1_1_7rem]"
          >
            Add set
          </Button>
          {trackingMode === 'weightReps' &&
          (loadType === 'barbell' ||
            loadType === 'dumbbell' ||
            loadType === 'stack' ||
            loadType === 'plateLoaded') ? (
            <Button
              variant="ghost"
              size="sm"
              leadingIcon={<Flame className="h-4 w-4" />}
              onPress={() => {
                void handleGenerateWarmups();
              }}
            >
              Warm-ups
            </Button>
          ) : null}
          {usesPlates ? (
            <Button
              variant="ghost"
              size="sm"
              leadingIcon={<Calculator className="h-4 w-4" />}
              onPress={openPlatesForSlot}
            >
              Plates
            </Button>
          ) : null}
        </div>
      ) : null}
    </section>
  );
}
