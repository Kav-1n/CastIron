/**
 * One exercise card inside the Workout Logger (`WorkoutLoggerPage`).
 *
 * Manages:
 * - Planned rows computed on demand from `prefillExerciseSlot` (never stored until edited or completed).
 * - Stored `sets` records matched cleanly to rows, with 1-tap completion writing immediately.
 * - Previous column matched by kind index via `matchPreviousSet`.
 * - Warm-up generation via core `warmupSets` in ONE `putMany` with ONE Undo.
 * - Exercise `•••` menu: Move up, Move down (plus drag handle), Replace, Superset group/ungroup,
 *   Rest timer override, Add/Edit note (with character counter near 500 chars), Flag pain, Remove exercise.
 */
import { useEffect, useMemo, useState } from 'react';
import {
  ArrowDown,
  ArrowUp,
  Calculator,
  Flame,
  GripVertical,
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
import { kgToLb, roundKg, roundLb } from '@castiron/core/units';
import {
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
import { ActionMenu, type ActionMenuItem } from '@/ui/Menu';
import { NumberField } from '@/ui/NumberField';
import { TextAreaField } from '@/ui/TextField';
import { pushToast } from '@/ui/Toast';
import { setToPutInput } from '../actions';
import { TRAINING_COPY } from '../copy';
import { getLastSessionSets, resolveExerciseIncrement, type ExerciseRecord } from '../data';
import { insertOrderWithRebalance } from './order';
import { matchPreviousSet, prefillExerciseSlot, type PlannedRowPrefill } from './prefill';
import { unlockRestAudio } from './restTimer';
import { SetRow, type EditableCellField, type SetRowValues } from './SetRow';

export interface DisplaySetRow {
  readonly rowId: string;
  readonly stored: TableRecord<'sets'> | null;
  readonly values: SetRowValues;
  readonly isSuggested: boolean;
  readonly workingIndex: number;
  readonly kindIndex: number;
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
  readonly pref: TableRecord<'exercisePrefs'> | null;
  readonly storedSets: readonly TableRecord<'sets'>[];
  readonly massUnit: MassUnit;
  readonly distanceUnit: DistanceUnit;
  readonly isCoarsePointer: boolean;
  readonly isFocused: boolean;
  readonly activeKeypadTarget: { readonly rowId: string; readonly field: EditableCellField } | null;
  readonly readOnly: boolean;
  readonly onFocusSlot: () => void;
  readonly onMoveSlot: (direction: 'up' | 'down') => void;
  readonly onDragStartSlot?: () => void;
  readonly onDropOnSlot?: () => void;
  readonly onOpenReplace: (opener: HTMLElement | null) => void;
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
    commitPatch: (patch: Partial<SetRowValues>) => Promise<void>,
    commitComplete: (completed: boolean) => Promise<void>,
  ) => void;
  readonly onSetCompleted: (
    slotKey: string,
    exercise: ExerciseRecord | null,
    completed: boolean,
  ) => void;
  readonly onWriteError: (err: unknown) => void;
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
  pref,
  storedSets,
  massUnit,
  distanceUnit,
  isCoarsePointer,
  isFocused,
  activeKeypadTarget,
  readOnly,
  onFocusSlot,
  onMoveSlot,
  onDragStartSlot,
  onDropOnSlot,
  onOpenReplace,
  onToggleSuperset,
  onUpdateSlotMeta,
  onRemoveSlot,
  onOpenPlates,
  onOpenKeypad,
  onSetCompleted,
  onWriteError,
}: ExerciseSlotCardProps) {
  const settings = useSettings();
  const effortMode = settings.training.effort;

  const [lastSessionSets, setLastSessionSets] = useState<TableRecord<'sets'>[]>([]);
  const [extraPlanned, setExtraPlanned] = useState<PlannedRowPrefill[]>([]);
  const [dismissedPlannedCount, setDismissedPlannedCount] = useState(0);
  const [editingNote, setEditingNote] = useState(false);
  const [noteDraft, setNoteDraft] = useState(slot.notes);
  const [prevSlotNotes, setPrevSlotNotes] = useState(slot.notes);
  if (prevSlotNotes !== slot.notes) {
    setPrevSlotNotes(slot.notes);
    setNoteDraft(slot.notes);
  }

  const effectiveDefaultRest =
    slot.restSec ?? pref?.restSec ?? settings.restDefaults[exercise?.restClass ?? 'compound'];
  const [editingRest, setEditingRest] = useState(false);
  const [restDraft, setRestDraft] = useState<number>(effectiveDefaultRest);
  const [prevEffectiveRest, setPrevEffectiveRest] = useState<number>(effectiveDefaultRest);
  if (prevEffectiveRest !== effectiveDefaultRest) {
    setPrevEffectiveRest(effectiveDefaultRest);
    setRestDraft(effectiveDefaultRest);
  }

  useEffect(() => {
    let active = true;
    getLastSessionSets(slot.exerciseId, workout.id)
      .then((rows) => {
        if (active) setLastSessionSets(rows);
      })
      .catch(() => {
        if (active) setLastSessionSets([]);
      });
    return () => {
      active = false;
    };
  }, [slot.exerciseId, workout.id]);

  const trackingMode = exercise?.trackingMode ?? 'weightReps';
  const loadType = exercise?.loadType ?? 'barbell';
  const displayName = exercise?.name ?? slot.exerciseId;

  const basePlanned = useMemo(
    () =>
      prefillExerciseSlot({
        slot,
        trackingMode,
        lastSessionSets,
      }),
    [lastSessionSets, slot, trackingMode],
  );

  // Merge stored sets + remaining unpersisted planned rows.
  // Once stored sets cover N working rows, only planned rows beyond N stay visible.
  const displayRows = useMemo<DisplaySetRow[]>(() => {
    const sortedStored = [...storedSets]
      .filter((s) => !s.deleted)
      .sort((a, b) => a.order - b.order);

    const storedNonWarmupCount = sortedStored.filter((s) => s.kind !== 'warmup').length;
    const allPlanned = [...basePlanned, ...extraPlanned];
    const remainingPlanned = allPlanned.slice(storedNonWarmupCount + dismissedPlannedCount);

    const rows: DisplaySetRow[] = [];
    let workingCounter = 0;
    const kindCounts = new Map<SetKind, number>();

    const pushRow = (
      rowId: string,
      stored: TableRecord<'sets'> | null,
      values: SetRowValues,
      isSuggested: boolean,
    ) => {
      if (values.kind === 'working') workingCounter += 1;
      const kIdx = kindCounts.get(values.kind) ?? 0;
      kindCounts.set(values.kind, kIdx + 1);
      rows.push({
        rowId,
        stored,
        values,
        isSuggested,
        workingIndex: workingCounter,
        kindIndex: kIdx,
      });
    };

    for (const s of sortedStored) {
      pushRow(
        s.id,
        s,
        {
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
        false,
      );
    }

    remainingPlanned.forEach((planned, idx) => {
      pushRow(
        `planned-${slot.key}-${String(storedNonWarmupCount + dismissedPlannedCount + idx)}`,
        null,
        {
          kind: planned.kind,
          weight: planned.weight,
          reps: planned.reps,
          rir: planned.rir,
          rpe: planned.rpe,
          durationSec: planned.durationSec,
          distance: planned.distance,
          completedAt: null,
          pain: false,
        },
        true,
      );
    });

    return rows;
  }, [basePlanned, dismissedPlannedCount, extraPlanned, slot.key, storedSets]);

  const sortedStored = useMemo(
    () => [...storedSets].filter((s) => !s.deleted).sort((a, b) => a.order - b.order),
    [storedSets],
  );

  const persistRow = async (row: DisplaySetRow, nextValues: SetRowValues): Promise<void> => {
    try {
      if (row.stored) {
        await put('sets', {
          ...setToPutInput(row.stored),
          kind: nextValues.kind,
          weight: nextValues.weight,
          reps: nextValues.reps,
          rir: nextValues.rir,
          rpe: nextValues.rpe,
          durationSec: nextValues.durationSec,
          distance: nextValues.distance,
          completedAt: nextValues.completedAt,
          pain: nextValues.pain,
        });
      } else {
        const { newOrder, rebalanced } = insertOrderWithRebalance(
          sortedStored.map((s) => ({ id: s.id, order: s.order })),
          sortedStored.length,
        );
        const newRecord = toSetPutInput(workout.id, slot, newOrder, nextValues);
        if (rebalanced.length === 0) {
          await put('sets', newRecord);
        } else {
          const ops: WriteOp[] = [];
          for (const item of rebalanced) {
            const orig = sortedStored.find((s) => s.id === item.id);
            if (orig) {
              ops.push({
                op: 'put',
                table: 'sets',
                record: { ...setToPutInput(orig), order: item.order },
              });
            }
          }
          ops.push({ op: 'put', table: 'sets', record: newRecord });
          await putMany(ops);
        }
      }
    } catch (err) {
      onWriteError(err);
    }
  };

  const handlePatchRow = async (row: DisplaySetRow, patch: Partial<SetRowValues>) => {
    const next: SetRowValues = { ...row.values, ...patch };
    await persistRow(row, next);
  };

  const handleToggleComplete = async (row: DisplaySetRow, completed: boolean) => {
    // Unlock Web Audio synchronously inside the user gesture for iOS Safari.
    if (completed && settings.training.sound) {
      unlockRestAudio();
    }
    const next: SetRowValues = {
      ...row.values,
      completedAt: completed ? getCurrentTimestampMs() : null,
    };
    // Persist the set FIRST so `put('sets')` never contends on `meta` with `startRestTimer`.
    await persistRow(row, next);
    onSetCompleted(slot.key, exercise, completed);
  };

  const handleFlagPain = async (row?: DisplaySetRow) => {
    try {
      if (row) {
        await persistRow(row, { ...row.values, pain: true });
      }
      await upsertByKey('exercisePrefs', slot.exerciseId, {
        progressionPaused: true,
        pausedReason: 'pain',
      });
      pushToast({
        variant: 'neutral',
        message: `Progression paused for ${displayName}`,
      });
    } catch (err) {
      onWriteError(err);
    }
  };

  const handleDeleteRow = async (row: DisplaySetRow) => {
    if (!row.stored) {
      setDismissedPlannedCount((c) => c + 1);
      return;
    }
    try {
      const ref = await remove('sets', row.stored.id);
      pushToast({
        variant: 'undo',
        message: 'Set deleted',
        action: {
          label: 'Undo',
          onAction: async () => {
            await restore(ref.table, ref.id);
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
    setExtraPlanned((prev) => [...prev, copy]);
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
    const incrementKg = unit === 'kg' ? incInUnit : incInUnit * 0.45359237;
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

    const firstOrder = sortedStored[0]?.order ?? 1000;
    const startOrder = firstOrder - (generated.length + 1) * 100;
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
          startOrder + idx * 100,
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
    if (id === 'move-up') onMoveSlot('up');
    else if (id === 'move-down') onMoveSlot('down');
    else if (id === 'replace')
      onOpenReplace(document.activeElement instanceof HTMLElement ? document.activeElement : null);
    else if (id === 'superset') onToggleSuperset();
    else if (id === 'rest') setEditingRest((prev) => !prev);
    else if (id === 'note') setEditingNote((prev) => !prev);
    else if (id === 'pain') void handleFlagPain();
    else if (id === 'remove') onRemoveSlot();
  };

  const isSingleCol = trackingMode === 'reps' || trackingMode === 'time';

  return (
    <section
      data-ui="card"
      data-slot-key={slot.key}
      aria-label={displayName}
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
      className={`flex flex-col gap-3 rounded-[var(--radius-lg)] border bg-surface-raised p-3 shadow-[var(--shadow-sm)] sm:p-4 ${isFocused ? 'border-accent' : 'border-line-subtle'}`}
    >
      {/* Card Header */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 flex-1 items-start gap-2">
          {!readOnly && totalSlots > 1 ? (
            <span
              aria-hidden="true"
              title="Drag to reorder"
              className="mt-1 inline-flex cursor-grab text-fg-tertiary"
            >
              <GripVertical className="h-5 w-5" />
            </span>
          ) : null}
          <div className="flex min-w-0 flex-col gap-0.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {slot.supersetGroup ? (
                <span className="inline-flex items-center rounded-[var(--radius-full)] bg-accent-soft px-2 py-0.5 text-[length:var(--text-xs)] font-bold text-accent-text">
                  SS {slot.supersetGroup}
                </span>
              ) : null}
              <h2 className="m-0 break-words text-[length:var(--text-lg)] font-semibold leading-snug text-fg">
                {displayName}
              </h2>
              {exercise?.archived ? (
                <span className="rounded-[var(--radius-full)] bg-surface-sunken px-2 py-0.5 text-[length:var(--text-xs)] text-fg-muted">
                  Archived
                </span>
              ) : null}
            </div>
            {slot.notes && !editingNote ? (
              <p className="m-0 text-[length:var(--text-xs)] text-fg-muted">{slot.notes}</p>
            ) : null}
          </div>
        </div>

        {!readOnly ? (
          <ActionMenu
            trigger={
              <IconButton aria-label={`${displayName} options`}>
                <MoreHorizontal className="h-5 w-5" aria-hidden="true" />
              </IconButton>
            }
            items={menuItems}
            onAction={handleMenuAction}
          />
        ) : null}
      </div>

      {/* Pain paused banner (PG-6) */}
      {pref?.progressionPaused ? (
        <Banner variant="warning">{TRAINING_COPY.painPausedBanner(displayName)}</Banner>
      ) : null}

      {/* Inline slot note editor (with character counter near 500-char K17 limit) */}
      {editingNote ? (
        <div className="flex flex-col gap-2 rounded-[var(--radius-md)] border border-line-subtle bg-surface-sunken p-3">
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

      {/* Inline rest override editor */}
      {editingRest ? (
        <div className="flex flex-col gap-2 rounded-[var(--radius-md)] border border-line-subtle bg-surface-sunken p-3">
          <NumberField
            label="Rest timer for this exercise (seconds)"
            value={restDraft}
            onChange={setRestDraft}
            minValue={0}
            maxValue={3600}
            step={15}
            unit="s"
            formatOptions={{ useGrouping: false }}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              size="sm"
              onPress={() => {
                void (async () => {
                  const ok = await onUpdateSlotMeta({
                    restSec: Math.max(0, Math.min(3600, Math.round(restDraft))),
                  });
                  if (ok) setEditingRest(false);
                })();
              }}
            >
              Save rest
            </Button>
            <Button
              variant="secondary"
              size="sm"
              onPress={() => {
                void (async () => {
                  const ok = await onUpdateSlotMeta({ restSec: null });
                  if (ok) setEditingRest(false);
                })();
              }}
            >
              Use default
            </Button>
            <Button
              variant="ghost"
              size="sm"
              onPress={() => {
                setEditingRest(false);
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      ) : null}

      {/* Set rows inside normative `.set-list` container */}
      <div className="set-list">
        <div
          className="set-list-header"
          data-effort={effortMode}
          data-cols={isSingleCol ? 'single' : 'double'}
          aria-hidden="true"
        >
          <span className="text-center">Set</span>
          <span className="set-header-prev text-center">Prev</span>
          {trackingMode === 'weightReps' ? (
            <>
              <span className="text-center">{massUnit}</span>
              <span className="text-center">Reps</span>
            </>
          ) : trackingMode === 'reps' ? (
            <span className="text-center">Reps</span>
          ) : trackingMode === 'time' ? (
            <span className="text-center">Time</span>
          ) : trackingMode === 'distanceTime' ? (
            <>
              <span className="text-center">{distanceUnit}</span>
              <span className="text-center">Time</span>
            </>
          ) : (
            <>
              <span className="text-center">{massUnit}</span>
              <span className="text-center">Time</span>
            </>
          )}
          {effortMode !== 'off' ? (
            <span className="set-header-rir text-center">{effortMode.toUpperCase()}</span>
          ) : null}
          <span className="text-center">✓</span>
        </div>

        {displayRows.map((row) => {
          const prev = matchPreviousSet(lastSessionSets, row.values.kind, row.kindIndex);
          return (
            <SetRow
              key={row.rowId}
              rowId={row.rowId}
              workingIndex={row.workingIndex}
              exerciseName={displayName}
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
              onFocusRow={onFocusSlot}
              onPatch={(patch) => {
                void handlePatchRow(row, patch);
              }}
              onToggleComplete={(completed) => {
                void handleToggleComplete(row, completed);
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
                onOpenKeypad(
                  row,
                  field,
                  opener,
                  (patch) => handlePatchRow(row, patch),
                  (completed) => handleToggleComplete(row, completed),
                );
              }}
            />
          );
        })}
      </div>

      {/* Footer actions */}
      {!readOnly ? (
        <div className="flex flex-wrap items-center gap-2 pt-1">
          <Button
            variant="soft"
            size="sm"
            leadingIcon={<Plus className="h-4 w-4" />}
            onPress={handleAddSet}
          >
            Add set
          </Button>
          {trackingMode === 'weightReps' &&
          (loadType === 'barbell' ||
            loadType === 'dumbbell' ||
            loadType === 'stack' ||
            loadType === 'plateLoaded') ? (
            <Button
              variant="secondary"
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
              variant="secondary"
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
