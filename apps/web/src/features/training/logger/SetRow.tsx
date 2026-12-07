/**
 * SetRow component (PRD TR-3, TR-5, TR-6, TR-7, PG-6; `components.md` §4.5).
 *
 * Renders inside a `.set-list` container with `setRow.css` stages 0–3.
 * - Supports all tracking modes: `weightReps`, `reps`, `time`, `distanceTime`, `weightTime`.
 * - Supports `rir`, `rpe`, and `off` effort display.
 * - Supports bodyweight signed loads (`+added` / `−assist`) and inline duration stopwatch.
 * - On coarse pointers, tapping numeric cells opens the docked `WorkoutNumberPad` (no OS keyboard).
 * - On desktop, cells are inline inputs parsed with `parseDecimal` / `decimalSeparatorFor` and
 *   formatted with `Intl.NumberFormat(..., { useGrouping: false })`.
 */
import { useEffect, useRef, useState, type KeyboardEvent } from 'react';
import {
  Button as AriaButton,
  Menu,
  MenuItem,
  MenuTrigger,
  Popover,
  type Key,
} from 'react-aria-components';
import { AlertTriangle, Play, Square } from 'lucide-react';
import type {
  DistanceUnit,
  Load,
  LoadType,
  MassUnit,
  SetKind,
  TableRecord,
  TrackingMode,
} from '@castiron/core/schema';
import { decimalSeparatorFor, parseDecimal } from '@castiron/core/text';
import { formatDuration, formatNumber, MINUS_SIGN } from '@/lib/format';
import { SetCompleteSwitch } from '@/ui/Switch';
import './setRow.css';

export type EditableCellField = 'weight' | 'reps' | 'effort' | 'duration' | 'distance';

export interface SetRowValues {
  readonly kind: SetKind;
  readonly weight: Load | null;
  readonly reps: number | null;
  readonly rir: number | null;
  readonly rpe: number | null;
  readonly durationSec: number | null;
  readonly distance: TableRecord<'sets'>['distance'];
  readonly completedAt: number | null;
  readonly pain: boolean;
}

export interface SetRowProps {
  /** Stable identifier (stored set id or synthetic planned key). */
  readonly rowId: string;
  /** 1-based display index among working sets (or badge label). */
  readonly workingIndex: number;
  readonly exerciseName: string;
  readonly values: SetRowValues;
  /** True when the row has not been persisted yet (planned / suggested). */
  readonly isSuggested: boolean;
  readonly previousSet: TableRecord<'sets'> | null;
  readonly trackingMode: TrackingMode;
  readonly loadType: LoadType;
  readonly effortMode: 'rir' | 'rpe' | 'off';
  readonly massUnit: MassUnit;
  readonly distanceUnit: DistanceUnit;
  readonly isCoarsePointer: boolean;
  readonly activeField?: EditableCellField | null;
  readonly readOnly?: boolean;
  readonly canDelete: boolean;
  readonly onPatch: (patch: Partial<SetRowValues>) => void;
  readonly onToggleComplete: (completed: boolean) => void;
  readonly onCopyPrevious: () => void;
  readonly onFlagPain: () => void;
  readonly onDelete: () => void;
  readonly onOpenKeypad?: (field: EditableCellField, opener: HTMLElement | null) => void;
  readonly onFocusRow?: () => void;
  readonly locale?: string;
}

/** Parses `m:ss`, `h:mm:ss`, or raw seconds into a non-negative finite number of seconds. */
export function parseDurationInput(text: string): number | null {
  const trimmed = text.trim();
  if (trimmed.length === 0) return null;
  if (trimmed.includes(':')) {
    const parts = trimmed.split(':');
    if (parts.length < 2 || parts.length > 3) return null;
    const nums = parts.map((p) => Number(p));
    if (nums.some((n) => !Number.isFinite(n) || n < 0 || !Number.isInteger(n))) return null;
    if (parts.length === 2) {
      const [m = 0, s = 0] = nums;
      if (s >= 60) return null;
      return m * 60 + s;
    }
    const [h = 0, m = 0, s = 0] = nums;
    if (m >= 60 || s >= 60) return null;
    return h * 3600 + m * 60 + s;
  }
  const parsed = Number(trimmed);
  if (!Number.isFinite(parsed) || parsed < 0) return null;
  return Math.round(parsed);
}

function formatUnGrouped(value: number, maxFractionDigits: number, locale?: string): string {
  return new Intl.NumberFormat(locale, {
    useGrouping: false,
    maximumFractionDigits: maxFractionDigits,
  }).format(Object.is(value, -0) ? 0 : value);
}

function formatPreviousText(
  prev: TableRecord<'sets'> | null,
  trackingMode: TrackingMode,
  loadType: LoadType,
  locale?: string,
): string {
  if (!prev) return '—';
  if (trackingMode === 'weightReps') {
    const w = prev.weight;
    const r = prev.reps;
    if (w !== null && r !== null) {
      const wStr = formatNumber(w.value, {
        maximumFractionDigits: 2,
        ...(locale ? { locale } : {}),
      });
      if (loadType === 'bodyweight') {
        const prefix = w.value < 0 ? `BW ${wStr}` : w.value > 0 ? `BW +${wStr}` : 'BW';
        return `${prefix}×${String(r)}`;
      }
      return `${wStr}×${String(r)}`;
    }
    if (r !== null) return `${String(r)} reps`;
    return '—';
  }
  if (trackingMode === 'reps') {
    return prev.reps !== null ? `${String(prev.reps)} reps` : '—';
  }
  if (trackingMode === 'time') {
    return prev.durationSec !== null ? formatDuration(prev.durationSec, 'countdown') : '—';
  }
  if (trackingMode === 'distanceTime') {
    const dStr = prev.distance
      ? `${formatNumber(prev.distance.value, { maximumFractionDigits: 2, ...(locale ? { locale } : {}) })}${prev.distance.unit}`
      : '';
    const tStr = prev.durationSec !== null ? formatDuration(prev.durationSec, 'countdown') : '';
    return [dStr, tStr].filter(Boolean).join(' · ') || '—';
  }
  // weightTime
  const wStr = prev.weight
    ? formatNumber(prev.weight.value, { maximumFractionDigits: 2, ...(locale ? { locale } : {}) })
    : '';
  const tStr = prev.durationSec !== null ? formatDuration(prev.durationSec, 'countdown') : '';
  return [wStr, tStr].filter(Boolean).join(' × ') || '—';
}

function badgeSymbol(kind: SetKind, workingIndex: number): string {
  switch (kind) {
    case 'warmup':
      return 'W';
    case 'drop':
      return 'D';
    case 'failure':
      return 'F';
    case 'working':
      return String(workingIndex);
  }
}

function kindLabel(kind: SetKind, workingIndex: number): string {
  switch (kind) {
    case 'warmup':
      return 'Warm-up set';
    case 'drop':
      return 'Drop set';
    case 'failure':
      return 'Failure set';
    case 'working':
      return `Set ${String(workingIndex)}`;
  }
}

export function SetRow({
  rowId,
  workingIndex,
  exerciseName,
  values,
  isSuggested,
  previousSet,
  trackingMode,
  loadType,
  effortMode,
  massUnit,
  distanceUnit,
  isCoarsePointer,
  activeField = null,
  readOnly = false,
  canDelete,
  onPatch,
  onToggleComplete,
  onCopyPrevious,
  onFlagPain,
  onDelete,
  onOpenKeypad,
  onFocusRow,
  locale,
}: SetRowProps) {
  const isCompleted = values.completedAt !== null;
  const allowNegativeWeight = loadType === 'bodyweight';
  const showEffort = effortMode !== 'off';
  const isSingleCol = trackingMode === 'reps' || trackingMode === 'time';

  const sep = decimalSeparatorFor(locale);
  const weightUnit = values.weight?.unit ?? massUnit;

  // Local draft strings for desktop inline inputs (never drop invalid user text silently).
  const formatWeightDraft = () =>
    values.weight !== null ? formatUnGrouped(values.weight.value, 2, locale) : '';
  const formatRepsDraft = () =>
    values.reps !== null ? formatUnGrouped(values.reps, 0, locale) : '';
  const formatEffortDraft = () => {
    const val = effortMode === 'rpe' ? values.rpe : values.rir;
    return val !== null ? formatUnGrouped(val, 1, locale) : '';
  };
  const formatDurationDraft = () =>
    values.durationSec !== null ? formatDuration(values.durationSec, 'countdown') : '';
  const formatDistanceDraft = () =>
    values.distance !== null ? formatUnGrouped(values.distance.value, 2, locale) : '';

  const [weightText, setWeightText] = useState(formatWeightDraft);
  const [repsText, setRepsText] = useState(formatRepsDraft);
  const [effortText, setEffortText] = useState(formatEffortDraft);
  const [durationText, setDurationText] = useState(formatDurationDraft);
  const [distanceText, setDistanceText] = useState(formatDistanceDraft);

  const [weightInvalid, setWeightInvalid] = useState(false);
  const [repsInvalid, setRepsInvalid] = useState(false);
  const [effortInvalid, setEffortInvalid] = useState(false);
  const [durationInvalid, setDurationInvalid] = useState(false);
  const [distanceInvalid, setDistanceInvalid] = useState(false);

  const weightSyncKey = `${values.weight ? `${String(values.weight.value)}:${values.weight.unit}` : 'null'}:${locale ?? ''}`;
  const repsSyncKey = `${String(values.reps)}:${locale ?? ''}`;
  const effortSyncKey = `${String(values.rir)}:${String(values.rpe)}:${effortMode}:${locale ?? ''}`;
  const durationSyncKey = String(values.durationSec);
  const distanceSyncKey = `${values.distance ? `${String(values.distance.value)}:${values.distance.unit}` : 'null'}:${locale ?? ''}`;

  const [prevWeightKey, setPrevWeightKey] = useState(weightSyncKey);
  const [prevRepsKey, setPrevRepsKey] = useState(repsSyncKey);
  const [prevEffortKey, setPrevEffortKey] = useState(effortSyncKey);
  const [prevDurationKey, setPrevDurationKey] = useState(durationSyncKey);
  const [prevDistanceKey, setPrevDistanceKey] = useState(distanceSyncKey);

  // Sync drafts when external values change (e.g. Copy Previous, Plate Sheet, NumberPad, Undo).
  if (prevWeightKey !== weightSyncKey) {
    setPrevWeightKey(weightSyncKey);
    setWeightText(formatWeightDraft());
    setWeightInvalid(false);
  }
  if (prevRepsKey !== repsSyncKey) {
    setPrevRepsKey(repsSyncKey);
    setRepsText(formatRepsDraft());
    setRepsInvalid(false);
  }
  if (prevEffortKey !== effortSyncKey) {
    setPrevEffortKey(effortSyncKey);
    setEffortText(formatEffortDraft());
    setEffortInvalid(false);
  }
  if (prevDurationKey !== durationSyncKey) {
    setPrevDurationKey(durationSyncKey);
    setDurationText(formatDurationDraft());
    setDurationInvalid(false);
  }
  if (prevDistanceKey !== distanceSyncKey) {
    setPrevDistanceKey(distanceSyncKey);
    setDistanceText(formatDistanceDraft());
    setDistanceInvalid(false);
  }

  // Inline stopwatch for timed tracking modes (TR-7).
  const [stopwatchRunning, setStopwatchRunning] = useState(false);
  const stopwatchStartRef = useRef<number>(0);
  const stopwatchBaseRef = useRef<number>(0);

  useEffect(() => {
    if (!stopwatchRunning) return;
    const id = window.setInterval(() => {
      const elapsed =
        stopwatchBaseRef.current + Math.floor((Date.now() - stopwatchStartRef.current) / 1000);
      setDurationText(formatDuration(elapsed, 'countdown'));
    }, 500);
    return () => {
      window.clearInterval(id);
    };
  }, [stopwatchRunning]);

  const toggleStopwatch = () => {
    if (readOnly) return;
    if (stopwatchRunning) {
      const total =
        stopwatchBaseRef.current +
        Math.max(1, Math.round((Date.now() - stopwatchStartRef.current) / 1000));
      setStopwatchRunning(false);
      onPatch({ durationSec: total });
    } else {
      stopwatchBaseRef.current = values.durationSec ?? 0;
      stopwatchStartRef.current = Date.now();
      setStopwatchRunning(true);
    }
  };

  const commitWeight = (raw: string) => {
    const res = parseDecimal(raw, { decimalSeparator: sep, allowNegative: allowNegativeWeight });
    if (!res.ok) {
      if (res.error === 'empty') {
        setWeightInvalid(false);
        if (values.weight !== null) onPatch({ weight: null });
      } else {
        setWeightInvalid(true);
      }
      return;
    }
    setWeightInvalid(false);
    onPatch({ weight: { value: res.value, unit: weightUnit } });
  };

  const commitReps = (raw: string) => {
    const res = parseDecimal(raw, { decimalSeparator: sep, allowNegative: false });
    if (!res.ok) {
      if (res.error === 'empty') {
        setRepsInvalid(false);
        if (values.reps !== null) onPatch({ reps: null });
      } else {
        setRepsInvalid(true);
      }
      return;
    }
    const rounded = Math.round(res.value);
    if (!Number.isInteger(res.value) || rounded < 0 || rounded > 1000) {
      setRepsInvalid(true);
      return;
    }
    setRepsInvalid(false);
    onPatch({ reps: rounded });
  };

  const commitEffort = (raw: string) => {
    const res = parseDecimal(raw, { decimalSeparator: sep, allowNegative: false });
    if (!res.ok) {
      if (res.error === 'empty') {
        setEffortInvalid(false);
        onPatch(effortMode === 'rpe' ? { rpe: null } : { rir: null });
      } else {
        setEffortInvalid(true);
      }
      return;
    }
    if (effortMode === 'rpe') {
      if (res.value < 1 || res.value > 10) {
        setEffortInvalid(true);
        return;
      }
      setEffortInvalid(false);
      onPatch({ rpe: res.value });
    } else {
      if (res.value < 0 || res.value > 10) {
        setEffortInvalid(true);
        return;
      }
      setEffortInvalid(false);
      onPatch({ rir: res.value });
    }
  };

  const commitDuration = (raw: string) => {
    const trimmed = raw.trim();
    if (trimmed.length === 0) {
      setDurationInvalid(false);
      if (values.durationSec !== null) onPatch({ durationSec: null });
      return;
    }
    const sec = parseDurationInput(trimmed);
    if (sec === null || sec > 86_400) {
      setDurationInvalid(true);
      return;
    }
    setDurationInvalid(false);
    onPatch({ durationSec: sec });
  };

  const commitDistance = (raw: string) => {
    const res = parseDecimal(raw, { decimalSeparator: sep, allowNegative: false });
    if (!res.ok) {
      if (res.error === 'empty') {
        setDistanceInvalid(false);
        if (values.distance !== null) onPatch({ distance: null });
      } else {
        setDistanceInvalid(true);
      }
      return;
    }
    setDistanceInvalid(false);
    const unit = values.distance?.unit ?? distanceUnit;
    onPatch({ distance: { value: res.value, unit } });
  };

  const handleCellKeyDown = (event: KeyboardEvent<HTMLInputElement>, commit: () => void) => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      commit();
      onToggleComplete(!isCompleted);
      return;
    }
    if (event.key === 'Enter') {
      event.preventDefault();
      commit();
      // Move focus to the next focusable input or switch in this row.
      const row = event.currentTarget.closest('[data-ui="set-row"]');
      if (row) {
        const focusables = [...row.querySelectorAll<HTMLElement>('input:not([disabled])')];
        const idx = focusables.indexOf(event.currentTarget);
        const next = focusables[idx + 1];
        if (next) next.focus();
      }
    }
  };

  const handleBadgeAction = (key: Key) => {
    const action = String(key);
    if (action === 'warmup' || action === 'working' || action === 'drop' || action === 'failure') {
      onPatch({ kind: action });
    } else if (action === 'pain') {
      onFlagPain();
    } else if (action === 'delete') {
      onDelete();
    }
  };

  const prevText = formatPreviousText(previousSet, trackingMode, loadType, locale);
  const setDesc = kindLabel(values.kind, workingIndex);

  const completeAriaLabel = (() => {
    const parts: string[] = [
      isCompleted ? `Mark ${setDesc} incomplete` : `Complete ${setDesc}`,
      exerciseName,
    ];
    if (values.weight !== null) {
      parts.push(`${formatUnGrouped(values.weight.value, 2, locale)} ${values.weight.unit}`);
    }
    if (values.reps !== null) {
      parts.push(`${String(values.reps)} reps`);
    }
    if (values.durationSec !== null) {
      parts.push(formatDuration(values.durationSec, 'countdown'));
    }
    return parts.join(', ');
  })();

  const weightDisplay =
    values.weight !== null
      ? loadType === 'bodyweight' && values.weight.value < 0
        ? `${MINUS_SIGN}${formatUnGrouped(Math.abs(values.weight.value), 2, locale)}`
        : loadType === 'bodyweight' && values.weight.value > 0
          ? `+${formatUnGrouped(values.weight.value, 2, locale)}`
          : formatUnGrouped(values.weight.value, 2, locale)
      : loadType === 'bodyweight'
        ? 'BW'
        : '—';

  const renderWeightCell = () => {
    const ariaLabel = `${setDesc} weight in ${weightUnit}${isSuggested && values.weight ? `, suggested ${formatUnGrouped(values.weight.value, 2, locale)}` : ''}`;
    if (isCoarsePointer) {
      const buttonLabel = `${setDesc} weight in ${weightUnit}, ${weightDisplay}${isSuggested && values.weight ? ' suggested' : ''}`;
      return (
        <button
          type="button"
          disabled={readOnly}
          data-cell-field="weight"
          data-suggested={isSuggested ? 'true' : undefined}
          data-active={activeField === 'weight' ? 'true' : undefined}
          aria-label={buttonLabel}
          onClick={(e) => {
            onFocusRow?.();
            onOpenKeypad?.('weight', e.currentTarget);
          }}
          className="set-row-cell set-row-weight cursor-pointer"
        >
          {weightDisplay}
        </button>
      );
    }
    return (
      <input
        type="text"
        inputMode="decimal"
        disabled={readOnly}
        data-cell-field="weight"
        data-suggested={isSuggested ? 'true' : undefined}
        data-invalid={weightInvalid ? 'true' : undefined}
        aria-invalid={weightInvalid || undefined}
        aria-label={ariaLabel}
        placeholder={loadType === 'bodyweight' ? 'BW' : '0'}
        value={weightText}
        onFocus={() => {
          onFocusRow?.();
        }}
        onChange={(e) => {
          setWeightText(e.target.value);
          setWeightInvalid(false);
        }}
        onBlur={() => {
          commitWeight(weightText);
        }}
        onKeyDown={(e) => {
          handleCellKeyDown(e, () => {
            commitWeight(weightText);
          });
        }}
        className="set-row-cell set-row-weight"
      />
    );
  };

  const renderRepsCell = () => {
    const ariaLabel = `${setDesc} reps${isSuggested && values.reps !== null ? `, suggested ${String(values.reps)}` : ''}`;
    if (isCoarsePointer) {
      const repsDisplay = values.reps !== null ? String(values.reps) : '—';
      const buttonLabel = `${setDesc} reps, ${repsDisplay}${isSuggested && values.reps !== null ? ' suggested' : ''}`;
      return (
        <button
          type="button"
          disabled={readOnly}
          data-cell-field="reps"
          data-suggested={isSuggested ? 'true' : undefined}
          data-active={activeField === 'reps' ? 'true' : undefined}
          aria-label={buttonLabel}
          onClick={(e) => {
            onFocusRow?.();
            onOpenKeypad?.('reps', e.currentTarget);
          }}
          className="set-row-cell set-row-reps cursor-pointer"
        >
          {values.reps !== null ? String(values.reps) : '—'}
        </button>
      );
    }
    return (
      <input
        type="text"
        inputMode="numeric"
        disabled={readOnly}
        data-cell-field="reps"
        data-suggested={isSuggested ? 'true' : undefined}
        data-invalid={repsInvalid ? 'true' : undefined}
        aria-invalid={repsInvalid || undefined}
        aria-label={ariaLabel}
        placeholder="0"
        value={repsText}
        onFocus={() => {
          onFocusRow?.();
        }}
        onChange={(e) => {
          setRepsText(e.target.value);
          setRepsInvalid(false);
        }}
        onBlur={() => {
          commitReps(repsText);
        }}
        onKeyDown={(e) => {
          handleCellKeyDown(e, () => {
            commitReps(repsText);
          });
        }}
        className="set-row-cell set-row-reps"
      />
    );
  };

  const renderDurationCell = () => {
    const ariaLabel = `${setDesc} duration (m:ss)`;
    return (
      <div className="flex min-w-0 items-center gap-1">
        <input
          type="text"
          inputMode="text"
          disabled={readOnly}
          data-cell-field="duration"
          data-invalid={durationInvalid ? 'true' : undefined}
          aria-invalid={durationInvalid || undefined}
          aria-label={ariaLabel}
          placeholder="0:00"
          value={durationText}
          onFocus={() => {
            onFocusRow?.();
          }}
          onChange={(e) => {
            setDurationText(e.target.value);
            setDurationInvalid(false);
          }}
          onBlur={() => {
            commitDuration(durationText);
          }}
          onKeyDown={(e) => {
            handleCellKeyDown(e, () => {
              commitDuration(durationText);
            });
          }}
          className="set-row-cell set-row-reps min-w-0 flex-1"
        />
        {!readOnly ? (
          <button
            type="button"
            aria-label={
              stopwatchRunning ? `Stop stopwatch for ${setDesc}` : `Start stopwatch for ${setDesc}`
            }
            onClick={toggleStopwatch}
            className="inline-flex h-[44px] w-[44px] shrink-0 items-center justify-center rounded-[var(--radius-sm)] border border-line-control bg-surface-interactive text-fg hover:bg-surface-interactive-hover cursor-pointer"
          >
            {stopwatchRunning ? (
              <Square className="h-3.5 w-3.5 text-accent-text" aria-hidden="true" />
            ) : (
              <Play className="h-3.5 w-3.5" aria-hidden="true" />
            )}
          </button>
        ) : null}
      </div>
    );
  };

  const renderDistanceCell = () => {
    const unit = values.distance?.unit ?? distanceUnit;
    const ariaLabel = `${setDesc} distance in ${unit}`;
    return (
      <input
        type="text"
        inputMode="decimal"
        disabled={readOnly}
        data-cell-field="distance"
        data-invalid={distanceInvalid ? 'true' : undefined}
        aria-invalid={distanceInvalid || undefined}
        aria-label={ariaLabel}
        placeholder={unit}
        value={distanceText}
        onFocus={() => {
          onFocusRow?.();
        }}
        onChange={(e) => {
          setDistanceText(e.target.value);
          setDistanceInvalid(false);
        }}
        onBlur={() => {
          commitDistance(distanceText);
        }}
        onKeyDown={(e) => {
          handleCellKeyDown(e, () => {
            commitDistance(distanceText);
          });
        }}
        className="set-row-cell set-row-weight"
      />
    );
  };

  const renderEffortCell = () => {
    if (!showEffort) return null;
    const label = effortMode === 'rpe' ? 'RPE' : 'RIR';
    const current = effortMode === 'rpe' ? values.rpe : values.rir;
    const ariaLabel = `${setDesc} ${label}`;
    if (isCoarsePointer) {
      const effortDisplay = current !== null ? formatUnGrouped(current, 1, locale) : '—';
      return (
        <button
          type="button"
          disabled={readOnly}
          data-cell-field="effort"
          data-active={activeField === 'effort' ? 'true' : undefined}
          aria-label={`${setDesc} ${label}, ${effortDisplay}`}
          onClick={(e) => {
            onFocusRow?.();
            onOpenKeypad?.('effort', e.currentTarget);
          }}
          className="set-row-cell set-row-rir cursor-pointer"
        >
          {current !== null ? formatUnGrouped(current, 1, locale) : '—'}
        </button>
      );
    }
    return (
      <input
        type="text"
        inputMode="decimal"
        disabled={readOnly}
        data-cell-field="effort"
        data-invalid={effortInvalid ? 'true' : undefined}
        aria-invalid={effortInvalid || undefined}
        aria-label={ariaLabel}
        placeholder="—"
        value={effortText}
        onFocus={() => {
          onFocusRow?.();
        }}
        onChange={(e) => {
          setEffortText(e.target.value);
          setEffortInvalid(false);
        }}
        onBlur={() => {
          commitEffort(effortText);
        }}
        onKeyDown={(e) => {
          handleCellKeyDown(e, () => {
            commitEffort(effortText);
          });
        }}
        className="set-row-cell set-row-rir"
      />
    );
  };

  return (
    <div
      data-ui="set-row"
      data-row-id={rowId}
      data-completed={isCompleted ? 'true' : 'false'}
      data-effort={showEffort ? effortMode : 'off'}
      data-cols={isSingleCol ? 'single' : 'double'}
      className="set-row"
    >
      <div className="set-row-badge">
        <MenuTrigger>
          <AriaButton
            isDisabled={readOnly}
            data-ui="control"
            aria-label={`${setDesc} options${values.pain ? ', pain flagged' : ''}`}
            className={`relative inline-flex h-[44px] w-[44px] items-center justify-center rounded-[var(--radius-sm)] border text-[length:var(--text-sm)] font-bold cursor-pointer ${values.kind === 'warmup' ? 'border-info bg-info-soft text-info-text' : values.pain ? 'border-warning bg-warning-soft text-warning-text' : 'border-line-control bg-surface-interactive text-fg hover:bg-surface-interactive-hover'}`}
          >
            <span>{badgeSymbol(values.kind, workingIndex)}</span>
            {values.pain ? (
              <AlertTriangle
                className="absolute top-1 right-1 h-3 w-3 text-warning-text"
                aria-hidden="true"
              />
            ) : null}
          </AriaButton>
          <Popover
            placement="bottom start"
            offset={4}
            className="z-[var(--z-sheet)] min-w-[200px] rounded-[var(--radius-md)] border border-line bg-surface-overlay p-1 shadow-[var(--shadow-lg)] outline-none"
          >
            <Menu
              aria-label={`${setDesc} type and actions`}
              onAction={handleBadgeAction}
              className="outline-none"
            >
              <MenuItem
                id="working"
                className="flex min-h-[44px] items-center rounded-[var(--radius-sm)] px-3 py-2 text-[length:var(--text-base)] text-fg outline-none cursor-pointer data-[focused]:bg-surface-interactive"
              >
                Working set
              </MenuItem>
              <MenuItem
                id="warmup"
                className="flex min-h-[44px] items-center rounded-[var(--radius-sm)] px-3 py-2 text-[length:var(--text-base)] text-fg outline-none cursor-pointer data-[focused]:bg-surface-interactive"
              >
                Warm-up (W)
              </MenuItem>
              <MenuItem
                id="drop"
                className="flex min-h-[44px] items-center rounded-[var(--radius-sm)] px-3 py-2 text-[length:var(--text-base)] text-fg outline-none cursor-pointer data-[focused]:bg-surface-interactive"
              >
                Drop set (D)
              </MenuItem>
              <MenuItem
                id="failure"
                className="flex min-h-[44px] items-center rounded-[var(--radius-sm)] px-3 py-2 text-[length:var(--text-base)] text-fg outline-none cursor-pointer data-[focused]:bg-surface-interactive"
              >
                Failure set (F)
              </MenuItem>
              <MenuItem
                id="pain"
                className="flex min-h-[44px] items-center rounded-[var(--radius-sm)] px-3 py-2 text-[length:var(--text-base)] text-warning-text outline-none cursor-pointer data-[focused]:bg-surface-interactive"
              >
                Flag pain / discomfort
              </MenuItem>
              {canDelete ? (
                <MenuItem
                  id="delete"
                  className="flex min-h-[44px] items-center rounded-[var(--radius-sm)] px-3 py-2 text-[length:var(--text-base)] text-danger-text outline-none cursor-pointer data-[focused]:bg-surface-interactive"
                >
                  Delete set
                </MenuItem>
              ) : null}
            </Menu>
          </Popover>
        </MenuTrigger>
      </div>

      <button
        type="button"
        disabled={readOnly || previousSet === null}
        aria-label={
          previousSet
            ? `Copy previous ${prevText} into ${setDesc}`
            : `No previous record for ${setDesc}`
        }
        onClick={onCopyPrevious}
        className={`set-row-prev ${previousSet && !readOnly ? 'cursor-pointer hover:text-fg' : 'cursor-default'}`}
      >
        {prevText}
      </button>

      {trackingMode === 'weightReps' ? (
        <>
          {renderWeightCell()}
          {renderRepsCell()}
        </>
      ) : trackingMode === 'reps' ? (
        renderRepsCell()
      ) : trackingMode === 'time' ? (
        renderDurationCell()
      ) : trackingMode === 'distanceTime' ? (
        <>
          {renderDistanceCell()}
          {renderDurationCell()}
        </>
      ) : (
        <>
          {renderWeightCell()}
          {renderDurationCell()}
        </>
      )}

      {renderEffortCell()}

      <div className="set-row-check">
        <SetCompleteSwitch
          checked={isCompleted}
          disabled={readOnly}
          aria-label={completeAriaLabel}
          onChange={onToggleComplete}
        />
      </div>
    </div>
  );
}
