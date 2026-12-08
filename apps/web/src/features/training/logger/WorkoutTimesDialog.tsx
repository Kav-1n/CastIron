/**
 * Dialog / phone Sheet for editing a workout's start and end times (`TR-13`,
 * `docs/task-specs/HV-1.md` deliverable 2).
 *
 * - Completed workout: `Date`, `Start time`, `End time` (local time), `"Ends the next day"` hint
 *   when end clock time is earlier than start clock time, and live `Duration` summary line.
 * - Active workout: `Start time` only (on `workout.day`).
 * - Inline field errors tied via `aria-describedby` (`TextField` + `FieldError`), with `Save`
 *   disabled (`isDisabled`) while invalid or saving. `isDisabled` dates from the K33 workaround;
 *   K33 is fixed (`ui/Button` now keeps a pending state locally, so `isPending` would also work),
 *   and the disabled state is kept because it also covers the invalid case.
 */
import { useId, useLayoutEffect, useState, type SyntheticEvent } from 'react';
import type { Day, TableRecord } from '@castiron/core/schema';
import { formatDayHeading } from '@/lib/dates';
import { formatDuration } from '@/lib/format';
import { Button } from '@/ui/Button';
import { Sheet } from '@/ui/Dialog';
import { TextField } from '@/ui/TextField';
import { HISTORY_COPY } from '../history/copy';
import {
  formatLocalDateInput,
  formatLocalTimeInput,
  parseClockTime,
  resolveActiveWorkoutTimes,
  resolveCompletedWorkoutTimes,
} from '../history/workoutTimes';

export interface WorkoutTimesPatch {
  readonly day: Day;
  readonly startedAt: number;
  readonly endedAt: number | null;
}

export interface WorkoutTimesDialogProps {
  readonly isOpen: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
  readonly workout: TableRecord<'workouts'>;
  readonly onSave: (patch: WorkoutTimesPatch) => Promise<boolean>;
  readonly opener?: HTMLElement | undefined;
  /** Optional wall-clock override for deterministic tests; defaults to `Date.now()`. */
  readonly now?: number | undefined;
}

export function WorkoutTimesDialog({
  isOpen,
  onOpenChange,
  workout,
  onSave,
  opener,
  now: nowProp,
}: WorkoutTimesDialogProps) {
  const formId = useId();
  const isCompleted = workout.status === 'completed';

  const [wasOpen, setWasOpen] = useState(false);
  const [date, setDate] = useState<string>(() => formatLocalDateInput(workout.startedAt));
  const [startTime, setStartTime] = useState<string>(() => formatLocalTimeInput(workout.startedAt));
  const [endTime, setEndTime] = useState<string>(() =>
    workout.endedAt !== null
      ? formatLocalTimeInput(workout.endedAt)
      : formatLocalTimeInput(workout.startedAt),
  );
  const [saving, setSaving] = useState(false);
  // `null` from the moment the dialog opens until the layout effect below has read the clock (K58).
  const [nowMs, setNowMs] = useState<number | null>(() => Date.now());

  // Reset drafts cleanly each time the dialog transitions from closed to open.
  if (isOpen && !wasOpen) {
    setWasOpen(true);
    setDate(formatLocalDateInput(workout.startedAt));
    setStartTime(formatLocalTimeInput(workout.startedAt));
    setEndTime(
      workout.endedAt !== null
        ? formatLocalTimeInput(workout.endedAt)
        : formatLocalTimeInput(workout.startedAt),
    );
    setSaving(false);
    // The clock from the last time the dialog was open (or from mount) is stale: a workout that ended after it would
    // read as ending in the future. Forget it now; the layout effect below reads the clock before the first paint.
    setNowMs(null);
  } else if (!isOpen && wasOpen) {
    setWasOpen(false);
  }

  // Read the clock before the opened dialog is first painted, then keep it fresh while it stays open.
  useLayoutEffect(() => {
    if (!isOpen || nowProp !== undefined) return;
    // Reading the wall clock is the external-system sync this effect exists for; doing it in a timeout (the old code)
    // let the first paint show the stale clock. The re-render this causes runs before the browser paints.
    // eslint-disable-next-line react-hooks/set-state-in-effect -- synchronous on purpose: see above (K58)
    setNowMs(Date.now());
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 15_000);
    return () => {
      window.clearInterval(timer);
    };
  }, [isOpen, nowProp]);

  // Until the clock has been read nothing counts as a future time, so the first render after opening shows neither
  // a "can't be in the future" error nor a disabled Save; the layout effect re-validates before the first paint.
  const effectiveNow = nowProp ?? nowMs ?? Number.POSITIVE_INFINITY;

  const completedResolution = isCompleted
    ? resolveCompletedWorkoutTimes({
        date,
        startTime,
        endTime,
        now: effectiveNow,
        originalStartedAt: workout.startedAt,
        originalEndedAt: workout.endedAt,
      })
    : null;

  const activeResolution = !isCompleted
    ? resolveActiveWorkoutTimes({
        workoutDay: workout.day,
        startTime,
        now: effectiveNow,
        originalStartedAt: workout.startedAt,
      })
    : null;

  const isValid = isCompleted
    ? completedResolution !== null && completedResolution.ok
    : activeResolution !== null && activeResolution.ok;

  const dateError =
    completedResolution && !completedResolution.ok && completedResolution.field === 'date'
      ? completedResolution.message
      : null;

  const startError = isCompleted
    ? completedResolution && !completedResolution.ok && completedResolution.field === 'startTime'
      ? completedResolution.message
      : null
    : activeResolution && !activeResolution.ok
      ? activeResolution.message
      : null;

  const endError =
    completedResolution && !completedResolution.ok && completedResolution.field === 'endTime'
      ? completedResolution.message
      : null;

  const handleClose = () => {
    if (saving) return;
    onOpenChange(false);
  };

  const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (saving) return;

    const submitNow = nowProp ?? Date.now();
    if (isCompleted) {
      const check = resolveCompletedWorkoutTimes({
        date,
        startTime,
        endTime,
        now: submitNow,
        originalStartedAt: workout.startedAt,
        originalEndedAt: workout.endedAt,
      });
      if (!check.ok) return;
      setSaving(true);
      try {
        const ok = await onSave({
          day: check.day,
          startedAt: check.startedAt,
          endedAt: check.endedAt,
        });
        if (ok) {
          onOpenChange(false);
        }
      } finally {
        setSaving(false);
      }
      return;
    }

    const activeCheck = resolveActiveWorkoutTimes({
      workoutDay: workout.day,
      startTime,
      now: submitNow,
      originalStartedAt: workout.startedAt,
    });
    if (!activeCheck.ok) return;
    setSaving(true);
    try {
      const ok = await onSave({
        day: workout.day,
        startedAt: activeCheck.startedAt,
        endedAt: null,
      });
      if (ok) {
        onOpenChange(false);
      }
    } finally {
      setSaving(false);
    }
  };

  const subtitle = isCompleted
    ? workout.name || HISTORY_COPY.fallbackWorkoutName
    : `${workout.name || HISTORY_COPY.fallbackWorkoutName} · ${formatDayHeading(workout.day)}`;

  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && saving) return;
        onOpenChange(nextOpen);
      }}
      title={HISTORY_COPY.editTimes}
      description={subtitle}
      {...(opener !== undefined ? { opener } : {})}
      footer={
        <>
          <Button variant="ghost" isDisabled={saving} onPress={handleClose}>
            {HISTORY_COPY.cancelAction}
          </Button>
          <Button type="submit" form={formId} variant="primary" isDisabled={!isValid || saving}>
            {HISTORY_COPY.saveAction}
          </Button>
        </>
      }
    >
      <form
        id={formId}
        noValidate
        onSubmit={(event) => {
          void handleSubmit(event);
        }}
        className="flex flex-col gap-4"
      >
        {isCompleted ? (
          <>
            <TextField
              label={HISTORY_COPY.dateLabel}
              type="date"
              value={date}
              onChange={(val) => {
                setDate(val);
                if (nowProp === undefined) setNowMs(Date.now());
              }}
              {...(dateError ? { errorMessage: dateError } : {})}
            />
            <div className="grid grid-cols-1 gap-3 min-[360px]:grid-cols-2">
              <TextField
                label={HISTORY_COPY.startTimeLabel}
                type="time"
                value={startTime}
                onChange={(val) => {
                  setStartTime(val);
                  if (nowProp === undefined) setNowMs(Date.now());
                }}
                onBlur={() => {
                  const parsed = parseClockTime(startTime);
                  if (parsed && parsed.normalized !== startTime) {
                    setStartTime(parsed.normalized);
                  }
                }}
                {...(startError ? { errorMessage: startError } : {})}
                className="min-w-0"
              />
              <TextField
                label={HISTORY_COPY.endTimeLabel}
                type="time"
                value={endTime}
                onChange={(val) => {
                  setEndTime(val);
                  if (nowProp === undefined) setNowMs(Date.now());
                }}
                onBlur={() => {
                  const parsed = parseClockTime(endTime);
                  if (parsed && parsed.normalized !== endTime) {
                    setEndTime(parsed.normalized);
                  }
                }}
                {...(completedResolution?.endsNextDay
                  ? { description: HISTORY_COPY.endsNextDayHint }
                  : {})}
                {...(endError ? { errorMessage: endError } : {})}
                className="min-w-0"
              />
            </div>
            <div className="flex items-center justify-between rounded-[var(--radius-md)] border border-line-subtle bg-surface-sunken px-3 py-2.5 text-[length:var(--text-sm)]">
              <span className="text-fg-muted">{HISTORY_COPY.durationLabel}</span>
              <span
                className="font-semibold tabular-nums text-fg"
                data-testid="workout-times-duration"
              >
                {completedResolution && completedResolution.durationSec !== null
                  ? formatDuration(completedResolution.durationSec, 'summary')
                  : HISTORY_COPY.durationPlaceholder}
              </span>
            </div>
          </>
        ) : (
          <TextField
            label={HISTORY_COPY.startTimeLabel}
            type="time"
            value={startTime}
            onChange={(val) => {
              setStartTime(val);
              if (nowProp === undefined) setNowMs(Date.now());
            }}
            onBlur={() => {
              const parsed = parseClockTime(startTime);
              if (parsed && parsed.normalized !== startTime) {
                setStartTime(parsed.normalized);
              }
            }}
            {...(startError ? { errorMessage: startError } : {})}
          />
        )}
      </form>
    </Sheet>
  );
}
