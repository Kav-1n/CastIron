/**
 * Routine editor panel (PRD PG-1, PG-7; `screens/train.md` Route 4; B6b-1 deliverable 2).
 *
 * Used inside `/train/routines/$id` (mobile & direct deep link) and the right pane of `/train/routines`
 * on desktop. Enforces:
 * - Name (`1..200`), Folder (`0..200`), Notes (`≤ 2,000`), up to 30 reorderable `RoutineExercise` slots
 * - Planned sets (up to 20) following `trackingMode`, including positive `distance` (`m | km | mi`)
 *   on `distanceTime` exercises, and RPE (`10 - rir`) ↔ stored `PlannedSet.rir` when `effort === 'rpe'`
 * - K17 worst-case size guard before every growing edit and before Save (single source: `worstCaseWorkoutBytes`)
 * - `ReadOnlyGuard` (`v > known`) keeping `Start` active if readable
 * - Session Volume & Muscle Preview panel (`VolumePreviewPanel`)
 */
import { Fragment, useEffect, useId, useMemo, useRef, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import {
  ArrowDown,
  ArrowUp,
  ChevronDown,
  ChevronRight,
  GripVertical,
  Play,
  Plus,
  Trash2,
} from 'lucide-react';
import {
  NAME_MAX,
  NOTE_MAX,
  PLANNED_SETS_MAX,
  ROUTINE_EXERCISES_MAX,
  SLOT_NOTE_MAX,
  type DistanceUnit,
  type PlannedSet,
  type ProgressionRule,
  type RoutineExercise,
  type SetKind,
  type TableRecord,
} from '@castiron/core/schema';
import { decimalSeparatorFor, parseDecimal } from '@castiron/core/text';
import { isReadOnlyRecord, put, useSettings, type PutInput } from '@/db';
import { formatDuration, formatNumber } from '@/lib/format';
import { Banner, ReadOnlyGuard } from '@/ui/Banner';
import { Button, IconButton } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { AlertDialog } from '@/ui/Dialog';
import { NumberField } from '@/ui/NumberField';
import { Select, type SelectOption } from '@/ui/Select';
import { SplitPane } from '@/ui/SplitPane';
import { TextAreaField, TextField } from '@/ui/TextField';
import { pushToast } from '@/ui/Toast';
import { CAPS_LABEL, QUIET_DISABLED_ICON } from '../components/look';
import { ExerciseGlyphBadge } from '../components/MovementGlyph';
import { RestPresetControl } from '../components/RestPresetControl';
import {
  humanizeExerciseId,
  useAllExercises,
  useExercisePrefsMap,
  type ExerciseRecord,
} from '../data';
import { AddExerciseSheet } from '../logger/AddExerciseSheet';
import { resolveRestDurationSec } from '../logger/restTimer';
import { PROGRESSION_RULE_LABELS, ROUTINE_COPY } from '../progression/copy';
import { REST_CONTROL_COPY } from './copy';
import { computeRoutineMuscleVolume } from './data';
import { createRoutineRestResolver, estimateRoutineDurationSec } from './estimate';
import { validateRoutineSizeGuard } from './sizeGuard';
import { VolumePreviewPanel } from './VolumePreviewPanel';

export interface RoutineEditorViewProps {
  /** Existing routine to edit, or `null` when creating a new routine. */
  readonly existing: TableRecord<'routines'> | null;
  readonly existingFolders: readonly string[];
  readonly activeWorkoutId?: string | null;
  readonly onSaved: (saved: TableRecord<'routines'>) => void;
  readonly onStart?: (routine: TableRecord<'routines'>, opener: HTMLElement | null) => void;
  readonly onResume?: (workoutId: string) => void;
  readonly onCancel?: () => void;
  readonly onEstimateChange?: (estimateSec: number | null) => void;
  readonly headingLevel?: 2 | 3;
  /**
   * `aside` puts the volume preview in a 420 px right pane from 1024 px (design README §2 #9, `ia.md` §1.3);
   * use it where the editor has the page's full width. `inline` (the default) stacks it after the exercises,
   * for narrow hosts such as the routines list's detail pane.
   */
  readonly previewPlacement?: 'inline' | 'aside';
}

const SET_KIND_OPTIONS: readonly SelectOption[] = [
  { id: 'working', label: 'Working' },
  { id: 'warmup', label: 'Warm-up' },
  { id: 'drop', label: 'Drop' },
  { id: 'failure', label: 'Failure' },
];

const PROGRESSION_RULE_OPTIONS: readonly SelectOption[] = [
  { id: 'double', label: PROGRESSION_RULE_LABELS.double },
  { id: 'linear', label: PROGRESSION_RULE_LABELS.linear },
  { id: 'rpe', label: PROGRESSION_RULE_LABELS.rpe },
  { id: 'none', label: PROGRESSION_RULE_LABELS.none },
];

const DISTANCE_UNIT_OPTIONS: readonly SelectOption[] = [
  { id: 'm', label: 'm' },
  { id: 'km', label: 'km' },
  { id: 'mi', label: 'mi' },
];

function formatNumDraft(value: number | null | undefined, maxFractionDigits = 2): string {
  if (value === null || value === undefined || !Number.isFinite(value)) return '';
  return new Intl.NumberFormat(undefined, {
    useGrouping: false,
    maximumFractionDigits: maxFractionDigits,
  }).format(value);
}

interface DecimalDraftFieldProps {
  readonly label: string;
  readonly value: number | null;
  readonly placeholder?: string;
  readonly isDisabled?: boolean;
  readonly allowNegative?: boolean;
  readonly decimalSeparator: '.' | ',';
  readonly maxFractionDigits?: number;
  readonly onCommit: (next: number | null, rawText: string) => void;
}

/** Keeps free-typed decimal text (e.g. "0.5", "8,5") stable while typing, syncing on external changes. */
function DecimalDraftField({
  label,
  value,
  placeholder,
  isDisabled = false,
  allowNegative = false,
  decimalSeparator,
  maxFractionDigits = 2,
  onCommit,
}: DecimalDraftFieldProps) {
  const externalText = formatNumDraft(value, maxFractionDigits);
  const [text, setText] = useState(externalText);
  const [prevExternal, setPrevExternal] = useState(externalText);
  if (prevExternal !== externalText) {
    setPrevExternal(externalText);
    setText(externalText);
  }

  return (
    <TextField
      label={label}
      inputMode="decimal"
      isDisabled={isDisabled}
      value={text}
      {...(placeholder ? { placeholder } : {})}
      onChange={(next) => {
        setText(next);
        const trimmed = next.trim();
        if (trimmed.length === 0) {
          onCommit(null, trimmed);
          return;
        }
        const parsed = parseDecimal(trimmed, { decimalSeparator, allowNegative });
        if (parsed.ok) {
          onCommit(parsed.value, trimmed);
        }
      }}
      onBlur={() => {
        const trimmed = text.trim();
        if (trimmed.length === 0) {
          onCommit(null, '');
          return;
        }
        const parsed = parseDecimal(trimmed, { decimalSeparator, allowNegative });
        if (parsed.ok) {
          onCommit(parsed.value, trimmed);
        } else {
          onCommit(Number.NaN, trimmed);
        }
      }}
    />
  );
}

const SET_KIND_LABELS: Readonly<Record<SetKind, string>> = {
  working: 'Working',
  warmup: 'Warm-up',
  drop: 'Drop',
  failure: 'Failure',
};

function setRowKey(slotKey: string, setIdx: number): string {
  return `${slotKey}:${String(setIdx)}`;
}

/** The one-line summary of a planned set (kind · load · reps · effort), shown on its collapsed row. */
export function plannedSetSummary(
  ps: PlannedSet,
  trackingMode: ExerciseRecord['trackingMode'],
  effortMode: 'rir' | 'rpe' | 'off',
): string[] {
  const parts: string[] = [SET_KIND_LABELS[ps.kind]];
  const num = (n: number) => formatNumber(n, { maximumFractionDigits: 2, useGrouping: false });
  if (trackingMode === 'weightReps' || trackingMode === 'weightTime') {
    parts.push(ps.load ? `${num(ps.load.value)} ${ps.load.unit}` : 'Auto load');
  }
  if ((trackingMode === 'weightReps' || trackingMode === 'reps') && ps.reps) {
    parts.push(
      ps.reps.min === ps.reps.max
        ? `${num(ps.reps.min)} reps`
        : `${num(ps.reps.min)}\u2013${num(ps.reps.max)} reps`,
    );
  }
  if (trackingMode === 'distanceTime' && ps.distance) {
    parts.push(`${num(ps.distance.value)} ${ps.distance.unit}`);
  }
  if (
    (trackingMode === 'time' || trackingMode === 'distanceTime' || trackingMode === 'weightTime') &&
    ps.durationSec !== null
  ) {
    parts.push(formatDuration(ps.durationSec));
  }
  if (effortMode !== 'off' && ps.rir !== null) {
    parts.push(
      effortMode === 'rpe'
        ? `RPE ${num(Number((10 - ps.rir).toPrecision(4)))}`
        : `RIR ${num(ps.rir)}`,
    );
  }
  return parts;
}

function defaultPlannedSetForMode(
  trackingMode: ExerciseRecord['trackingMode'],
  defaultDistanceUnit: DistanceUnit,
): PlannedSet {
  if (trackingMode === 'distanceTime') {
    return {
      kind: 'working',
      reps: null,
      load: null,
      rir: null,
      durationSec: 60,
      distance: { value: defaultDistanceUnit === 'm' ? 400 : 1, unit: defaultDistanceUnit },
    };
  }
  if (trackingMode === 'time') {
    return {
      kind: 'working',
      reps: null,
      load: null,
      rir: null,
      durationSec: 60,
      distance: null,
    };
  }
  if (trackingMode === 'weightTime') {
    return {
      kind: 'working',
      reps: null,
      load: null,
      rir: null,
      durationSec: 45,
      distance: null,
    };
  }
  return {
    kind: 'working',
    reps: { min: 8, max: 12 },
    load: null,
    rir: 2,
    durationSec: null,
    distance: null,
  };
}

export function RoutineEditorView({
  existing,
  existingFolders,
  activeWorkoutId = null,
  onSaved,
  onStart,
  onResume,
  onCancel,
  onEstimateChange,
  headingLevel = 2,
  previewPlacement = 'inline',
}: RoutineEditorViewProps) {
  const idPrefix = useId();
  const navigate = useNavigate();
  const settings = useSettings();
  const massUnit = settings.units.mass;
  const effortMode = settings.training.effort;
  const defaultDistanceUnit: DistanceUnit = settings.units.length === 'in' ? 'mi' : 'km';
  const sep = decimalSeparatorFor();
  const { byId: exercisesById } = useAllExercises();
  const prefsMap = useExercisePrefsMap();

  const readOnly = existing !== null && isReadOnlyRecord('routines', existing);

  const syncKey = existing ? `${existing.id}:${existing.hlc}` : 'new';
  const [prevSyncKey, setPrevSyncKey] = useState(syncKey);

  const [name, setName] = useState(existing?.name ?? '');
  const [folder, setFolder] = useState(existing?.folder ?? '');
  const [notes, setNotes] = useState(existing?.notes ?? '');
  const [slots, setSlots] = useState<RoutineExercise[]>(() =>
    existing
      ? existing.exercises.map((slot) => ({
          ...slot,
          sets: slot.sets.map((s) => ({ ...s })),
          progression: { ...slot.progression },
        }))
      : [],
  );
  // Remembers each set row's last distance unit so clearing & retyping a value never silently changes its unit.
  const [distanceUnits, setDistanceUnits] = useState<Record<string, DistanceUnit>>(() => {
    const init: Record<string, DistanceUnit> = {};
    if (existing) {
      for (const slot of existing.exercises) {
        slot.sets.forEach((s, idx) => {
          if (s.distance) init[`${slot.key}:${String(idx)}`] = s.distance.unit;
        });
      }
    }
    return init;
  });

  // Raw increment strings per slot key so free-typed decimal text stays intact until blur/save.
  const [incrementTexts, setIncrementTexts] = useState<Record<string, string>>(() => {
    const map: Record<string, string> = {};
    for (const slot of existing?.exercises ?? []) {
      map[slot.key] = slot.progression.increment
        ? formatNumDraft(slot.progression.increment.value, 2)
        : '';
    }
    return map;
  });
  const [dirty, setDirty] = useState(false);
  const [nameError, setNameError] = useState<string | null>(null);
  const [slotErrors, setSlotErrors] = useState<Record<string, string>>({});
  const [saveError, setSaveError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [showVolumePreview, setShowVolumePreview] = useState(true);
  const [pendingLeave, setPendingLeave] = useState<
    null | { readonly kind: 'cancel' } | { readonly kind: 'exercise'; readonly exerciseId: string }
  >(null);
  const discardDialogOpen = pendingLeave !== null;
  const [pickerState, setPickerState] = useState<{
    readonly open: boolean;
    readonly mode: 'add' | 'replace';
    readonly replaceKey: string | null;
    readonly opener: HTMLElement | null;
  }>({ open: false, mode: 'add', replaceKey: null, opener: null });
  const [fitsOnly, setFitsOnly] = useState(false);
  // Planned-set rows whose full fields are open (`slotKey:setIdx`). Rows start collapsed (Q3-3-8).
  const [openSetRows, setOpenSetRows] = useState<ReadonlySet<string>>(() => new Set());
  const dragIndexRef = useRef<number | null>(null);

  if (prevSyncKey !== syncKey) {
    const sameRoutine = prevSyncKey.split(':')[0] === syncKey.split(':')[0];
    setPrevSyncKey(syncKey);
    // Open set rows belong to one routine (Q3F-3b review m-3): another routine starts with every row collapsed. A
    // new version of the same routine (after Save or a sync) keeps the rows that still exist open.
    setOpenSetRows((prev) => {
      if (!sameRoutine || prev.size === 0) return new Set();
      const exists = new Set(
        (existing?.exercises ?? []).flatMap((slot) =>
          slot.sets.map((_, idx) => setRowKey(slot.key, idx)),
        ),
      );
      return new Set([...prev].filter((key) => exists.has(key)));
    });
    setName(existing?.name ?? '');
    setFolder(existing?.folder ?? '');
    setNotes(existing?.notes ?? '');
    setSlots(
      existing
        ? existing.exercises.map((slot) => ({
            ...slot,
            sets: slot.sets.map((s) => ({ ...s })),
            progression: { ...slot.progression },
          }))
        : [],
    );
    const nextInc: Record<string, string> = {};
    for (const slot of existing?.exercises ?? []) {
      nextInc[slot.key] = slot.progression.increment
        ? formatNumDraft(slot.progression.increment.value, 2)
        : '';
    }
    setIncrementTexts(nextInc);
    setDirty(false);
    setNameError(null);
    setSlotErrors({});
    setSaveError(null);
  }

  const sizeCandidate = useMemo(
    () => ({
      ...(existing ? { id: existing.id } : {}),
      name: name.trim() || 'Routine',
      folder: folder.trim(),
      notes: notes.trim(),
      archived: existing?.archived ?? false,
      exercises: slots,
    }),
    [existing, folder, name, notes, slots],
  );

  const currentSizeGuard = useMemo(() => validateRoutineSizeGuard(sizeCandidate), [sizeCandidate]);
  // A synced or older record can carry a planned distance <= 0, which the schema check above refuses. Save stays
  // available then: its own check names the problem and opens the rows to fix (Q3F-3b review m-3), where a disabled
  // Save would leave those fields hidden in collapsed rows.
  const hasInvalidStoredDistance = useMemo(
    () =>
      slots.some(
        (slot) =>
          exercisesById.get(slot.exerciseId)?.trackingMode === 'distanceTime' &&
          slot.sets.some((ps) => ps.distance !== null && !(ps.distance.value > 0)),
      ),
    [exercisesById, slots],
  );
  const saveBlockedByGuard =
    !currentSizeGuard.ok &&
    !(currentSizeGuard.code === 'invalidSchema' && hasInvalidStoredDistance);

  const canAddExerciseGuard = useMemo(() => {
    if (slots.length >= ROUTINE_EXERCISES_MAX) {
      return { ok: false as const, reason: ROUTINE_COPY.maxExercises };
    }
    const probeSlot: RoutineExercise = {
      key: 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
      exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
      supersetGroup: null,
      restSec: null,
      notes: '',
      sets: [
        {
          kind: 'working',
          reps: { min: 8, max: 12 },
          load: null,
          rir: 2,
          durationSec: null,
          distance: null,
        },
      ],
      progression: { rule: 'double', increment: null },
    };
    const res = validateRoutineSizeGuard({
      ...sizeCandidate,
      exercises: [...slots, probeSlot],
    });
    return res.ok ? { ok: true as const } : { ok: false as const, reason: res.reason };
  }, [sizeCandidate, slots]);

  const sessionVolume = useMemo(
    () => computeRoutineMuscleVolume(slots, exercisesById),
    [exercisesById, slots],
  );

  const restForSlot = useMemo(
    () =>
      createRoutineRestResolver({
        exercisesById,
        prefsById: prefsMap,
        restDefaults: settings.restDefaults,
      }),
    [exercisesById, prefsMap, settings.restDefaults],
  );

  const estimatedDurationSec = useMemo(
    () => estimateRoutineDurationSec(slots, { restFor: restForSlot }),
    [restForSlot, slots],
  );

  useEffect(() => {
    onEstimateChange?.(estimatedDurationSec);
  }, [estimatedDurationSec, onEstimateChange]);

  const updateSlot = (slotKey: string, updater: (slot: RoutineExercise) => RoutineExercise) => {
    setSlots((prev) => prev.map((s) => (s.key === slotKey ? updater(s) : s)));
    setDirty(true);
    setSaveError(null);
  };

  const handleAddExercise = (ex: ExerciseRecord) => {
    const newSlot: RoutineExercise = {
      key: crypto.randomUUID(),
      exerciseId: ex.id,
      supersetGroup: null,
      restSec: null,
      notes: '',
      sets: Array.from({ length: 3 }, () =>
        defaultPlannedSetForMode(ex.trackingMode, defaultDistanceUnit),
      ),
      progression: { rule: 'double', increment: null },
    };
    const check = validateRoutineSizeGuard({
      ...sizeCandidate,
      exercises: [...slots, newSlot],
    });
    if (!check.ok) {
      setSaveError(check.reason);
      return;
    }
    setSlots((prev) => [...prev, newSlot]);
    setIncrementTexts((prev) => ({ ...prev, [newSlot.key]: '' }));
    setDirty(true);
    setSaveError(null);
  };

  const handleReplaceExercise = (slotKey: string, ex: ExerciseRecord) => {
    updateSlot(slotKey, (slot) => ({
      ...slot,
      exerciseId: ex.id,
      sets:
        slot.sets.length > 0
          ? slot.sets
          : [defaultPlannedSetForMode(ex.trackingMode, defaultDistanceUnit)],
    }));
  };

  const handleMoveSlot = (fromIdx: number, toIdx: number) => {
    if (toIdx < 0 || toIdx >= slots.length || fromIdx === toIdx) return;
    setSlots((prev) => {
      const next = [...prev];
      const [moved] = next.splice(fromIdx, 1);
      if (moved) next.splice(toIdx, 0, moved);
      return next;
    });
    setDirty(true);
  };

  const handleRemoveSlot = (slotKey: string) => {
    setSlots((prev) => prev.filter((s) => s.key !== slotKey));
    // Forget the removed slot's open rows and its error, so nothing stale points at it.
    setOpenSetRows((prev) => new Set([...prev].filter((key) => !key.startsWith(`${slotKey}:`))));
    setSlotErrors((prev) =>
      Object.fromEntries(Object.entries(prev).filter(([k]) => k !== slotKey)),
    );
    setDirty(true);
    setSaveError(null);
  };

  const checkCanAddSetForSlot = (
    slot: RoutineExercise,
    trackingMode: ExerciseRecord['trackingMode'],
  ): { readonly ok: true } | { readonly ok: false; readonly reason: string } => {
    if (slot.sets.length >= PLANNED_SETS_MAX) {
      return { ok: false, reason: ROUTINE_COPY.maxPlannedSets };
    }
    const last = slot.sets[slot.sets.length - 1];
    const nextSet: PlannedSet = last
      ? {
          ...last,
          reps: last.reps ? { ...last.reps } : null,
          load: last.load ? { ...last.load } : null,
          distance: last.distance ? { ...last.distance } : null,
        }
      : defaultPlannedSetForMode(trackingMode, defaultDistanceUnit);

    const nextSlots = slots.map((s) =>
      s.key === slot.key ? { ...s, sets: [...s.sets, nextSet] } : s,
    );
    const check = validateRoutineSizeGuard({ ...sizeCandidate, exercises: nextSlots });
    return check.ok ? { ok: true } : { ok: false, reason: check.reason };
  };

  const toggleSetRow = (slot: RoutineExercise, rowKey: string) => {
    const closing = openSetRows.has(rowKey);
    setOpenSetRows((prev) => {
      const next = new Set(prev);
      if (next.has(rowKey)) next.delete(rowKey);
      else next.add(rowKey);
      return next;
    });
    // Closing a row discards its unsaved field drafts. A distance error raised by such a draft no longer describes
    // anything once the saved sets are all valid and no other row of the slot is open (its draft may be the one at
    // fault), so it goes with the draft (Q3F-3b review m-3).
    const otherRowOpen = [...openSetRows].some(
      (key) => key !== rowKey && key.startsWith(`${slot.key}:`),
    );
    if (
      closing &&
      !otherRowOpen &&
      slot.sets.every((ps) => ps.distance === null || ps.distance.value > 0)
    ) {
      setSlotErrors((prev) =>
        prev[slot.key] === ROUTINE_COPY.invalidDistance
          ? Object.fromEntries(Object.entries(prev).filter(([k]) => k !== slot.key))
          : prev,
      );
    }
  };

  const handleAddSet = (slot: RoutineExercise, trackingMode: ExerciseRecord['trackingMode']) => {
    const guard = checkCanAddSetForSlot(slot, trackingMode);
    if (!guard.ok) {
      setSaveError(guard.reason);
      return;
    }
    // A new set opens so its fields can be edited at once.
    setOpenSetRows((prev) => new Set(prev).add(setRowKey(slot.key, slot.sets.length)));
    const last = slot.sets[slot.sets.length - 1];
    const nextSet: PlannedSet = last
      ? {
          ...last,
          reps: last.reps ? { ...last.reps } : null,
          load: last.load ? { ...last.load } : null,
          distance: last.distance ? { ...last.distance } : null,
        }
      : defaultPlannedSetForMode(trackingMode, defaultDistanceUnit);
    updateSlot(slot.key, (s) => ({ ...s, sets: [...s.sets, nextSet] }));
  };

  const handleUpdateSet = (
    slotKey: string,
    setIdx: number,
    updater: (ps: PlannedSet) => PlannedSet,
  ) => {
    updateSlot(slotKey, (s) => ({
      ...s,
      sets: s.sets.map((ps, idx) => (idx === setIdx ? updater(ps) : ps)),
    }));
  };

  const handleRemoveSet = (slotKey: string, setIdx: number) => {
    // Rows after the removed one move up by one; keep their open state with them.
    setOpenSetRows((prev) => {
      const next = new Set<string>();
      for (const key of prev) {
        const sep = key.lastIndexOf(':');
        const idx = Number(key.slice(sep + 1));
        if (key.slice(0, sep) !== slotKey || idx < setIdx) next.add(key);
        else if (idx > setIdx) next.add(setRowKey(slotKey, idx - 1));
      }
      return next;
    });
    updateSlot(slotKey, (s) => ({
      ...s,
      sets: s.sets.filter((_, idx) => idx !== setIdx),
    }));
  };

  const handleSave = async () => {
    if (readOnly || saving) return;
    const trimmedName = name.trim();
    if (trimmedName.length === 0) {
      setNameError(ROUTINE_COPY.nameRequired);
      return;
    }
    setNameError(null);

    const nextErrors: Record<string, string> = {};
    const invalidRows: string[] = [];
    const finalizedSlots: RoutineExercise[] = slots.map((slot) => {
      const ex = exercisesById.get(slot.exerciseId);
      const mode = ex?.trackingMode ?? 'weightReps';
      const rawInc = (incrementTexts[slot.key] ?? '').trim();
      let inc = slot.progression.increment;
      if (rawInc.length === 0) {
        inc = null;
      } else {
        const parsed = parseDecimal(rawInc, { decimalSeparator: sep, allowNegative: false });
        if (!parsed.ok || parsed.value <= 0) {
          nextErrors[slot.key] = 'Enter a positive load increment or leave it blank.';
        } else {
          inc = { value: parsed.value, unit: massUnit };
        }
      }

      if (mode === 'distanceTime') {
        slot.sets.forEach((ps, idx) => {
          if (ps.distance !== null && !(ps.distance.value > 0)) {
            nextErrors[slot.key] = ROUTINE_COPY.invalidDistance;
            invalidRows.push(setRowKey(slot.key, idx));
          }
        });
      }

      return {
        ...slot,
        notes: slot.notes.slice(0, SLOT_NOTE_MAX),
        progression: {
          rule: slot.progression.rule,
          increment: inc,
        },
      };
    });

    if (Object.keys(nextErrors).length > 0) {
      setSlotErrors(nextErrors);
      // Open every set row with an invalid distance, so its field is there to fix (Q3F-3b review m-3).
      if (invalidRows.length > 0) setOpenSetRows((prev) => new Set([...prev, ...invalidRows]));
      return;
    }
    setSlotErrors({});

    const record: PutInput<'routines'> = {
      id: existing?.id ?? crypto.randomUUID(),
      name: trimmedName.slice(0, NAME_MAX),
      folder: folder.trim().slice(0, NAME_MAX),
      notes: notes.trim().slice(0, NOTE_MAX),
      archived: existing?.archived ?? false,
      exercises: finalizedSlots,
    };

    const guard = validateRoutineSizeGuard(record);
    if (!guard.ok) {
      setSaveError(guard.reason);
      return;
    }

    setSaving(true);
    setSaveError(null);
    try {
      const saved = await put('routines', record);
      setDirty(false);
      pushToast({ variant: 'success', message: `Saved ${saved.name}` });
      onSaved(saved);
    } catch (err) {
      setSaveError(err instanceof Error ? err.message : 'Could not save routine.');
    } finally {
      setSaving(false);
    }
  };

  const handleRequestCancel = () => {
    if (dirty) {
      setPendingLeave({ kind: 'cancel' });
    } else {
      onCancel?.();
    }
  };

  const hasPlannedSet = slots.some((slot) => slot.sets.length > 0);
  // Until the routine has a set the panel shows its empty hint and there is nothing to hide (Q3-3-31).
  const previewPanel =
    showVolumePreview || !hasPlannedSet ? (
      <VolumePreviewPanel
        mode="session"
        title="Session volume & muscle preview"
        volumes={sessionVolume}
        estimatedDurationSec={estimatedDurationSec}
        headingLevel={headingLevel}
      />
    ) : null;

  // Details, then exercises; the preview follows them, or sits in the right pane (Q3-3-8).
  const editorBody = (
    <ReadOnlyGuard isReadOnly={readOnly}>
      <div className="flex flex-col gap-4">
        <Card title="Routine details" headingLevel={headingLevel}>
          <div className="flex flex-col gap-3">
            <TextField
              label="Routine name"
              value={name}
              maxLength={NAME_MAX}
              isRequired
              isDisabled={readOnly}
              placeholder="e.g. Upper A"
              {...(nameError ? { errorMessage: nameError } : {})}
              onChange={(val) => {
                setName(val.slice(0, NAME_MAX));
                setDirty(true);
                if (nameError) setNameError(null);
              }}
            />

            <div className="flex flex-col gap-1.5">
              <TextField
                label="Folder (optional)"
                value={folder}
                maxLength={NAME_MAX}
                isDisabled={readOnly}
                placeholder="Leave blank for ungrouped"
                onChange={(val) => {
                  setFolder(val.slice(0, NAME_MAX));
                  setDirty(true);
                }}
              />
              {existingFolders.length > 0 && !readOnly ? (
                <div className="flex flex-wrap gap-1.5" aria-label="Existing folders">
                  {existingFolders.map((f) => (
                    <Button
                      key={f}
                      variant={folder === f ? 'soft' : 'ghost'}
                      size="sm"
                      onPress={() => {
                        setFolder(f);
                        setDirty(true);
                      }}
                    >
                      {f}
                    </Button>
                  ))}
                  {folder.length > 0 ? (
                    <Button
                      variant="ghost"
                      size="sm"
                      onPress={() => {
                        setFolder('');
                        setDirty(true);
                      }}
                    >
                      Clear folder
                    </Button>
                  ) : null}
                </div>
              ) : null}
            </div>

            <TextAreaField
              label="Notes (optional)"
              value={notes}
              maxLength={NOTE_MAX}
              isDisabled={readOnly}
              rows={2}
              placeholder="Warm-up cues, focus, or timing notes…"
              {...(notes.length >= NOTE_MAX - 200
                ? { description: `${String(notes.length)} / ${String(NOTE_MAX)} characters` }
                : {})}
              onChange={(val) => {
                setNotes(val.slice(0, NOTE_MAX));
                setDirty(true);
              }}
            />
          </div>
        </Card>

        {/* Exercise slots */}
        <div className="flex flex-col gap-3">
          {slots.map((slot, slotIdx) => {
            const ex = exercisesById.get(slot.exerciseId) ?? null;
            const exName = ex?.name ?? humanizeExerciseId(slot.exerciseId);
            const mode = ex?.trackingMode ?? 'weightReps';
            const addSetCheck = checkCanAddSetForSlot(slot, mode);
            const slotErr = slotErrors[slot.key];

            return (
              <section
                key={slot.key}
                aria-label={exName}
                draggable={!readOnly}
                onDragStart={() => {
                  dragIndexRef.current = slotIdx;
                }}
                onDragOver={(e) => {
                  if (!readOnly) e.preventDefault();
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  if (!readOnly && dragIndexRef.current !== null) {
                    handleMoveSlot(dragIndexRef.current, slotIdx);
                    dragIndexRef.current = null;
                  }
                }}
                className="flex flex-col gap-3 rounded-[var(--radius-md)] border border-line-subtle bg-surface-raised p-3 sm:p-4"
              >
                {/* Banded header, as in the logger's exercise card: sunken, hairline under it. */}
                <div className="-mx-3 -mt-3 flex flex-wrap items-center justify-between gap-2 rounded-t-[calc(var(--radius-md)-1px)] border-b border-line-subtle bg-surface-sunken px-3 py-1.5 sm:-mx-4 sm:-mt-4">
                  {/* The name takes the full row once the actions don't fit beside 14rem of it (Q3-3-8). */}
                  <div className="flex min-w-0 flex-[1_1_14rem] items-center gap-2">
                    {!readOnly && slots.length > 1 ? (
                      <span
                        aria-hidden="true"
                        title="Drag to reorder"
                        className="inline-flex cursor-grab text-fg-tertiary"
                      >
                        <GripVertical className="h-5 w-5" />
                      </span>
                    ) : null}
                    {ex ? <ExerciseGlyphBadge exercise={ex} size={32} /> : null}
                    <h3
                      className={[
                        'm-0 flex min-w-0 flex-1 flex-wrap items-center gap-x-1.5',
                        'text-[0.96875rem] font-bold leading-tight text-fg [overflow-wrap:anywhere]',
                      ].join(' ')}
                    >
                      <span className="shrink-0 text-fg-tertiary tabular-nums">{slotIdx + 1}.</span>
                      <Link
                        to="/train/exercises/$id"
                        params={{ id: slot.exerciseId }}
                        draggable={false}
                        onClick={(event) => {
                          if (
                            !dirty ||
                            event.defaultPrevented ||
                            event.button !== 0 ||
                            event.metaKey ||
                            event.ctrlKey ||
                            event.shiftKey ||
                            event.altKey
                          ) {
                            return;
                          }
                          event.preventDefault();
                          setPendingLeave({ kind: 'exercise', exerciseId: slot.exerciseId });
                        }}
                        className={[
                          'inline-flex min-h-[44px] min-w-0 items-center rounded-sm text-fg',
                          'underline decoration-line-strong underline-offset-[3px] outline-none',
                          'hover:text-accent-text hover:decoration-accent-text',
                          'focus-visible:ring-2 focus-visible:ring-focus',
                        ].join(' ')}
                      >
                        {exName}
                      </Link>
                    </h3>
                  </div>

                  {!readOnly ? (
                    <div className="ml-auto flex flex-wrap items-center gap-1">
                      <IconButton
                        aria-label={`Move ${exName} up`}
                        className={QUIET_DISABLED_ICON}
                        isDisabled={slotIdx === 0}
                        onPress={() => {
                          handleMoveSlot(slotIdx, slotIdx - 1);
                        }}
                      >
                        <ArrowUp className="h-4 w-4" aria-hidden="true" />
                      </IconButton>
                      <IconButton
                        aria-label={`Move ${exName} down`}
                        className={QUIET_DISABLED_ICON}
                        isDisabled={slotIdx === slots.length - 1}
                        onPress={() => {
                          handleMoveSlot(slotIdx, slotIdx + 1);
                        }}
                      >
                        <ArrowDown className="h-4 w-4" aria-hidden="true" />
                      </IconButton>
                      <Button
                        variant="ghost"
                        size="sm"
                        onPress={(e) => {
                          setPickerState({
                            open: true,
                            mode: 'replace',
                            replaceKey: slot.key,
                            opener: e.target instanceof HTMLElement ? e.target : null,
                          });
                        }}
                      >
                        Swap
                      </Button>
                      <IconButton
                        aria-label={`Remove ${exName}`}
                        onPress={() => {
                          handleRemoveSlot(slot.key);
                        }}
                      >
                        <Trash2 className="h-4 w-4 text-danger-text" aria-hidden="true" />
                      </IconButton>
                    </div>
                  ) : null}
                </div>

                {slotErr ? <Banner variant="danger">{slotErr}</Banner> : null}

                {/* Progression rule, increment, rest override, superset */}
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  <Select
                    label="Progression rule"
                    options={PROGRESSION_RULE_OPTIONS}
                    selectedKey={slot.progression.rule}
                    isDisabled={readOnly}
                    onSelectionChange={(key) => {
                      updateSlot(slot.key, (s) => ({
                        ...s,
                        progression: { ...s.progression, rule: key as ProgressionRule },
                      }));
                    }}
                  />

                  <TextField
                    label={`Load increment (${massUnit}, optional)`}
                    inputMode="decimal"
                    isDisabled={readOnly || slot.progression.rule === 'none'}
                    value={incrementTexts[slot.key] ?? ''}
                    placeholder="Exercise default"
                    onChange={(val) => {
                      setIncrementTexts((prev) => ({ ...prev, [slot.key]: val }));
                      setDirty(true);
                    }}
                  />

                  <TextField
                    label="Superset label (optional)"
                    maxLength={40}
                    isDisabled={readOnly}
                    value={slot.supersetGroup ?? ''}
                    placeholder="e.g. A"
                    onChange={(val) => {
                      const trimmed = val.trim().slice(0, 40);
                      updateSlot(slot.key, (s) => ({
                        ...s,
                        supersetGroup: trimmed.length > 0 ? trimmed : null,
                      }));
                    }}
                  />

                  <RestPresetControl
                    value={slot.restSec}
                    defaultRestSec={resolveRestDurationSec({
                      restClass: ex?.restClass ?? 'compound',
                      slotRestSec: null,
                      prefRestSec: prefsMap.get(slot.exerciseId)?.restSec ?? null,
                      restDefaults: settings.restDefaults,
                    })}
                    exerciseName={exName}
                    isDisabled={readOnly}
                    variant="field"
                    fieldLabel={REST_CONTROL_COPY.fieldLabel}
                    onChange={(nextRestSec) => {
                      updateSlot(slot.key, (s) => ({
                        ...s,
                        restSec: nextRestSec,
                      }));
                    }}
                  />
                </div>

                <TextAreaField
                  label="Slot notes (optional)"
                  value={slot.notes}
                  maxLength={SLOT_NOTE_MAX}
                  isDisabled={readOnly}
                  rows={2}
                  placeholder="Tempo, pause, grip or setup cue…"
                  {...(slot.notes.length >= SLOT_NOTE_MAX - 100
                    ? {
                        description: `${String(slot.notes.length)} / ${String(SLOT_NOTE_MAX)} characters`,
                      }
                    : {})}
                  onChange={(val) => {
                    updateSlot(slot.key, (s) => ({
                      ...s,
                      notes: val.slice(0, SLOT_NOTE_MAX),
                    }));
                  }}
                />

                {/* Planned sets: one summary row per set; tapping a row opens its full fields (Q3-3-8). */}
                <div className="flex flex-col gap-2">
                  <span className={`${CAPS_LABEL} tabular-nums`}>
                    Planned sets ({slot.sets.length} / {PLANNED_SETS_MAX})
                  </span>

                  <ol className="m-0 flex list-none flex-col gap-1.5 p-0">
                    {slot.sets.map((ps, setIdx) => {
                      const effortLabel = effortMode === 'rpe' ? 'Target RPE' : 'Target RIR';
                      const rowKey = setRowKey(slot.key, setIdx);
                      const isOpen = readOnly || openSetRows.has(rowKey);
                      const panelId = `${idPrefix}-${rowKey}`;
                      const setNumber = String(setIdx + 1);

                      return (
                        <li
                          key={`${slot.key}-set-${String(setIdx)}`}
                          className="rounded-[var(--radius-sm)] border border-line-subtle bg-surface-sunken"
                        >
                          <div className="flex items-center gap-1">
                            {/* The button wraps: when the row is too narrow for "Set N" and the summary side by side
                                (200% text, 320 px), the summary drops onto its own line below "Set N" instead of
                                running into Remove set (Q3F-3b review M-1). */}
                            <button
                              type="button"
                              aria-expanded={isOpen}
                              {...(isOpen ? { 'aria-controls': panelId } : {})}
                              onClick={() => {
                                toggleSetRow(slot, rowKey);
                              }}
                              className="flex min-h-[44px] min-w-0 flex-1 cursor-pointer flex-wrap items-center gap-x-2 gap-y-0.5 rounded-[var(--radius-sm)] py-1.5 pr-1 pl-2.5 text-left text-fg outline-none focus-visible:ring-2 focus-visible:ring-focus disabled:cursor-default"
                            >
                              <span className="inline-flex shrink-0 items-center gap-2 text-[length:var(--text-sm)] font-semibold tabular-nums">
                                {isOpen ? (
                                  <ChevronDown
                                    className="h-4 w-4 shrink-0 text-fg-muted"
                                    aria-hidden="true"
                                  />
                                ) : (
                                  <ChevronRight
                                    className="h-4 w-4 shrink-0 text-fg-muted"
                                    aria-hidden="true"
                                  />
                                )}
                                <span>
                                  Set {setNumber}
                                  <span className="sr-only">,</span>
                                </span>
                              </span>
                              <span className="min-w-0 flex-[1_1_8rem] text-[length:var(--text-sm)] text-fg-muted tabular-nums [overflow-wrap:anywhere]">
                                {/* Each part stays whole ("RIR 2", "8–12 reps") and carries its own trailing " ·", so a
                                    line breaks only between parts and never leaves a separator alone on a line. */}
                                {plannedSetSummary(ps, mode, effortMode).map(
                                  (part, partIdx, parts) => (
                                    <Fragment key={partIdx}>
                                      {partIdx > 0 ? ' ' : null}
                                      <span className="whitespace-nowrap">
                                        {part}
                                        {partIdx < parts.length - 1 ? ' ·' : null}
                                      </span>
                                    </Fragment>
                                  ),
                                )}
                              </span>
                            </button>
                            {!readOnly ? (
                              <IconButton
                                aria-label={`Remove set ${setNumber} from ${exName}`}
                                onPress={() => {
                                  handleRemoveSet(slot.key, setIdx);
                                }}
                              >
                                <Trash2 className="h-4 w-4 text-fg-muted" aria-hidden="true" />
                              </IconButton>
                            ) : null}
                          </div>

                          {isOpen ? (
                            <div
                              id={panelId}
                              role="group"
                              aria-label={`Set ${setNumber} of ${exName}`}
                              className="grid grid-cols-[repeat(auto-fill,minmax(min(100%,8.5rem),1fr))] items-end gap-3 border-t border-line-subtle p-2.5"
                            >
                              <Select
                                label={`Set ${setNumber} kind`}
                                options={SET_KIND_OPTIONS}
                                selectedKey={ps.kind}
                                isDisabled={readOnly}
                                onSelectionChange={(key) => {
                                  handleUpdateSet(slot.key, setIdx, (prev) => ({
                                    ...prev,
                                    kind: key as SetKind,
                                  }));
                                }}
                              />

                              {mode === 'weightReps' || mode === 'weightTime' ? (
                                <DecimalDraftField
                                  label={`Load (${massUnit})`}
                                  value={ps.load?.value ?? null}
                                  placeholder="Auto"
                                  isDisabled={readOnly}
                                  allowNegative={ex?.loadType === 'bodyweight'}
                                  decimalSeparator={sep}
                                  onCommit={(val) => {
                                    if (val === null) {
                                      handleUpdateSet(slot.key, setIdx, (prev) => ({
                                        ...prev,
                                        load: null,
                                      }));
                                    } else if (Number.isFinite(val)) {
                                      handleUpdateSet(slot.key, setIdx, (prev) => ({
                                        ...prev,
                                        load: { value: val, unit: massUnit },
                                      }));
                                    }
                                  }}
                                />
                              ) : null}

                              {mode === 'weightReps' || mode === 'reps' ? (
                                <>
                                  <NumberField
                                    label="Min reps"
                                    size="compact"
                                    isDisabled={readOnly}
                                    value={ps.reps?.min ?? 8}
                                    minValue={1}
                                    maxValue={1000}
                                    step={1}
                                    formatOptions={{ useGrouping: false }}
                                    onChange={(val) => {
                                      const min = Math.max(1, Math.min(1000, Math.round(val)));
                                      handleUpdateSet(slot.key, setIdx, (prev) => ({
                                        ...prev,
                                        reps: { min, max: Math.max(min, prev.reps?.max ?? min) },
                                      }));
                                    }}
                                  />
                                  <NumberField
                                    label="Max reps"
                                    size="compact"
                                    isDisabled={readOnly}
                                    value={ps.reps?.max ?? ps.reps?.min ?? 12}
                                    minValue={1}
                                    maxValue={1000}
                                    step={1}
                                    formatOptions={{ useGrouping: false }}
                                    onChange={(val) => {
                                      const max = Math.max(1, Math.min(1000, Math.round(val)));
                                      handleUpdateSet(slot.key, setIdx, (prev) => ({
                                        ...prev,
                                        reps: { min: Math.min(max, prev.reps?.min ?? max), max },
                                      }));
                                    }}
                                  />
                                </>
                              ) : null}

                              {mode === 'distanceTime' ? (
                                <>
                                  <DecimalDraftField
                                    label="Distance"
                                    value={ps.distance?.value ?? null}
                                    placeholder="e.g. 5"
                                    isDisabled={readOnly}
                                    decimalSeparator={sep}
                                    onCommit={(val, raw) => {
                                      if (val === null && raw === '') {
                                        handleUpdateSet(slot.key, setIdx, (prev) => ({
                                          ...prev,
                                          distance: null,
                                        }));
                                        setSlotErrors((prev) =>
                                          Object.fromEntries(
                                            Object.entries(prev).filter(([k]) => k !== slot.key),
                                          ),
                                        );
                                        return;
                                      }
                                      if (val !== null && Number.isFinite(val) && val > 0) {
                                        const rememberedUnit =
                                          distanceUnits[`${slot.key}:${String(setIdx)}`];
                                        handleUpdateSet(slot.key, setIdx, (prev) => ({
                                          ...prev,
                                          distance: {
                                            value: val,
                                            unit:
                                              prev.distance?.unit ??
                                              rememberedUnit ??
                                              defaultDistanceUnit,
                                          },
                                        }));
                                        setSlotErrors((prev) =>
                                          Object.fromEntries(
                                            Object.entries(prev).filter(([k]) => k !== slot.key),
                                          ),
                                        );
                                      } else {
                                        setSlotErrors((prev) => ({
                                          ...prev,
                                          [slot.key]: ROUTINE_COPY.invalidDistance,
                                        }));
                                      }
                                    }}
                                  />
                                  <Select
                                    label="Unit"
                                    options={DISTANCE_UNIT_OPTIONS}
                                    selectedKey={
                                      ps.distance?.unit ??
                                      distanceUnits[`${slot.key}:${String(setIdx)}`] ??
                                      defaultDistanceUnit
                                    }
                                    isDisabled={readOnly}
                                    onSelectionChange={(key) => {
                                      const nextUnit = key as DistanceUnit;
                                      setDistanceUnits((prev) => ({
                                        ...prev,
                                        [`${slot.key}:${String(setIdx)}`]: nextUnit,
                                      }));
                                      handleUpdateSet(slot.key, setIdx, (prev) => ({
                                        ...prev,
                                        distance: prev.distance
                                          ? { value: prev.distance.value, unit: nextUnit }
                                          : { value: nextUnit === 'm' ? 400 : 1, unit: nextUnit },
                                      }));
                                    }}
                                  />
                                </>
                              ) : null}

                              {mode === 'time' ||
                              mode === 'distanceTime' ||
                              mode === 'weightTime' ? (
                                <NumberField
                                  label="Duration (s)"
                                  size="compact"
                                  isDisabled={readOnly}
                                  value={ps.durationSec ?? 0}
                                  minValue={0}
                                  maxValue={86400}
                                  step={15}
                                  unit="s"
                                  formatOptions={{ useGrouping: false }}
                                  onChange={(val) => {
                                    handleUpdateSet(slot.key, setIdx, (prev) => ({
                                      ...prev,
                                      durationSec: Math.max(0, Math.round(val)),
                                    }));
                                  }}
                                />
                              ) : null}

                              {effortMode !== 'off' ? (
                                <DecimalDraftField
                                  label={effortLabel}
                                  value={
                                    ps.rir === null
                                      ? null
                                      : effortMode === 'rpe'
                                        ? Number((10 - ps.rir).toPrecision(4))
                                        : ps.rir
                                  }
                                  placeholder="—"
                                  isDisabled={readOnly}
                                  decimalSeparator={sep}
                                  maxFractionDigits={1}
                                  onCommit={(val) => {
                                    if (val === null) {
                                      handleUpdateSet(slot.key, setIdx, (prev) => ({
                                        ...prev,
                                        rir: null,
                                      }));
                                      return;
                                    }
                                    if (!Number.isFinite(val)) return;
                                    if (effortMode === 'rpe') {
                                      if (val >= 1 && val <= 10) {
                                        const storedRir = Number((10 - val).toPrecision(4));
                                        handleUpdateSet(slot.key, setIdx, (prev) => ({
                                          ...prev,
                                          rir: storedRir,
                                        }));
                                      }
                                    } else if (val >= 0 && val <= 10) {
                                      handleUpdateSet(slot.key, setIdx, (prev) => ({
                                        ...prev,
                                        rir: val,
                                      }));
                                    }
                                  }}
                                />
                              ) : null}
                            </div>
                          ) : null}
                        </li>
                      );
                    })}
                  </ol>

                  {!readOnly ? (
                    <div className="flex flex-col gap-1">
                      <div>
                        <Button
                          variant="soft"
                          size="sm"
                          leadingIcon={<Plus className="h-4 w-4" />}
                          isDisabled={!addSetCheck.ok}
                          onPress={() => {
                            handleAddSet(slot, mode);
                          }}
                        >
                          Add planned set
                        </Button>
                      </div>
                      {!addSetCheck.ok ? (
                        <p className="m-0 text-[length:var(--text-xs)] text-warning-text">
                          {addSetCheck.reason}
                        </p>
                      ) : null}
                    </div>
                  ) : null}
                </div>
              </section>
            );
          })}

          {!readOnly ? (
            <div className="flex flex-col gap-1">
              <div>
                <Button
                  variant="secondary"
                  leadingIcon={<Plus className="h-4 w-4" />}
                  isDisabled={!canAddExerciseGuard.ok}
                  onPress={(e) => {
                    setPickerState({
                      open: true,
                      mode: 'add',
                      replaceKey: null,
                      opener: e.target instanceof HTMLElement ? e.target : null,
                    });
                  }}
                >
                  Add exercise
                </Button>
              </div>
              {!canAddExerciseGuard.ok ? (
                <p className="m-0 text-[length:var(--text-xs)] text-warning-text">
                  {canAddExerciseGuard.reason}
                </p>
              ) : null}
            </div>
          ) : null}
        </div>
      </div>
    </ReadOnlyGuard>
  );

  return (
    <div className="flex flex-col gap-4">
      {/* Top action bar — Start stays active even on read-only (v > known) routines */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {existing && onStart ? (
            activeWorkoutId && onResume ? (
              <Button
                variant="secondary"
                size="sm"
                leadingIcon={<Play className="h-4 w-4" />}
                onPress={() => {
                  onResume(activeWorkoutId);
                }}
              >
                Resume workout
              </Button>
            ) : (
              <Button
                variant="secondary"
                size="sm"
                leadingIcon={<Play className="h-4 w-4" />}
                onPress={(e) => {
                  onStart(existing, e.target instanceof HTMLElement ? e.target : null);
                }}
              >
                Start
              </Button>
            )
          ) : null}
          {hasPlannedSet ? (
            <Button
              variant="ghost"
              size="sm"
              onPress={() => {
                setShowVolumePreview((prev) => !prev);
              }}
            >
              {showVolumePreview ? 'Hide volume preview' : 'Show volume preview'}
            </Button>
          ) : null}
        </div>

        <div className="flex min-w-0 flex-wrap items-center gap-2">
          {onCancel ? (
            <Button variant="ghost" size="sm" onPress={handleRequestCancel}>
              Cancel
            </Button>
          ) : null}
          {!readOnly ? (
            <Button
              variant="primary"
              size="sm"
              isDisabled={saving || saveBlockedByGuard}
              onPress={() => {
                void handleSave();
              }}
            >
              Save routine
            </Button>
          ) : null}
        </div>
      </div>

      {!currentSizeGuard.ok ? <Banner variant="warning">{currentSizeGuard.reason}</Banner> : null}
      {saveError && currentSizeGuard.ok ? <Banner variant="danger">{saveError}</Banner> : null}

      {previewPanel === null ? (
        editorBody
      ) : previewPlacement === 'aside' ? (
        <SplitPane variant="main-inspector" primary={editorBody} secondary={previewPanel} />
      ) : (
        <>
          {editorBody}
          {previewPanel}
        </>
      )}

      <AddExerciseSheet
        isOpen={pickerState.open}
        onOpenChange={(open) => {
          setPickerState((prev) => ({ ...prev, open }));
        }}
        mode={pickerState.mode}
        targetExercise={
          pickerState.replaceKey
            ? (exercisesById.get(
                slots.find((s) => s.key === pickerState.replaceKey)?.exerciseId ?? '',
              ) ?? null)
            : null
        }
        excludeIds={[]}
        fitsOnly={fitsOnly}
        onFitsOnlyChange={setFitsOnly}
        opener={pickerState.opener}
        onPick={(ex) => {
          if (pickerState.mode === 'replace' && pickerState.replaceKey) {
            handleReplaceExercise(pickerState.replaceKey, ex);
          } else {
            handleAddExercise(ex);
          }
        }}
      />

      <AlertDialog
        isOpen={discardDialogOpen}
        onOpenChange={(open) => {
          if (!open) setPendingLeave(null);
        }}
        title={ROUTINE_COPY.unsavedChangesTitle}
        footer={
          <>
            <Button
              variant="secondary"
              onPress={() => {
                setPendingLeave(null);
              }}
            >
              Keep editing
            </Button>
            <Button
              variant="danger"
              onPress={() => {
                const target = pendingLeave;
                setPendingLeave(null);
                if (target?.kind === 'exercise') {
                  void navigate({
                    to: '/train/exercises/$id',
                    params: { id: target.exerciseId },
                  });
                } else {
                  onCancel?.();
                }
              }}
            >
              Discard changes
            </Button>
          </>
        }
      >
        <p className="m-0">{ROUTINE_COPY.unsavedChangesBody}</p>
      </AlertDialog>
    </div>
  );
}
