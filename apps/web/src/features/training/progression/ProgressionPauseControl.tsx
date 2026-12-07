/**
 * Manual progression pause/resume control for Exercise Preferences (PRD PG-6; B6b-1 deliverable 5).
 *
 * Writes `progressionPaused` and `pausedReason` together (`g:pause` write group):
 * - Pause: `{ progressionPaused: true, pausedReason: 'manual' }`
 * - Resume: `{ progressionPaused: false, pausedReason: null }`
 *
 * Uses a `Switch` so the top paused warning banner remains the single `"Resume progression"` button
 * for both `pain` and `manual` pauses (B6a compatibility + single Resume action).
 */
import { useState } from 'react';
import type { ExerciseId, TableRecord } from '@castiron/core/schema';
import { upsertByKey } from '@/db';
import { Switch } from '@/ui/Switch';
import { pushToast } from '@/ui/Toast';
import { PROGRAM_COPY } from './copy';

export interface ProgressionPauseControlProps {
  readonly exerciseId: ExerciseId;
  readonly exerciseName: string;
  readonly pref: TableRecord<'exercisePrefs'> | null | undefined;
  readonly isDisabled?: boolean;
}

export function ProgressionPauseControl({
  exerciseId,
  exerciseName,
  pref,
  isDisabled = false,
}: ProgressionPauseControlProps) {
  const [busy, setBusy] = useState(false);
  const isPaused = pref?.progressionPaused === true;

  const handleChange = async (nextPaused: boolean) => {
    if (busy || isDisabled) return;
    setBusy(true);
    try {
      if (nextPaused) {
        await upsertByKey('exercisePrefs', exerciseId, {
          progressionPaused: true,
          pausedReason: 'manual',
        });
        pushToast({ variant: 'neutral', message: PROGRAM_COPY.manualPausedToast(exerciseName) });
      } else {
        await upsertByKey('exercisePrefs', exerciseId, {
          progressionPaused: false,
          pausedReason: null,
        });
        pushToast({ variant: 'success', message: PROGRAM_COPY.manualResumedToast(exerciseName) });
      }
    } finally {
      setBusy(false);
    }
  };

  const description = isPaused
    ? pref.pausedReason === 'pain'
      ? 'Paused after a pain flag.'
      : 'Paused manually — targets will not step up until resumed.'
    : PROGRAM_COPY.manualPauseDescription;

  return (
    <div className="border-t border-line-subtle pt-3">
      <Switch
        isSelected={isPaused}
        isDisabled={busy || isDisabled}
        description={description}
        onChange={(next) => {
          void handleChange(next);
        }}
      >
        {PROGRAM_COPY.manualPauseAction}
      </Switch>
    </div>
  );
}
