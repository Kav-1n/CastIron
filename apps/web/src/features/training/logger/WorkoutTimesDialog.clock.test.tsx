/**
 * K58: the dialog read the clock at mount and refreshed it in a `setTimeout(0)` after opening, so a workout that ended
 * after the mount rendered one frame with "The end can't be in the future." and a disabled Save (axe then read the
 * disabled colours mid-transition). The clock is now read before the opened dialog's first paint.
 */
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { getRecord, put } from '@/db';
import { HISTORY_COPY } from '../history/copy';
import { formatLocalDateInput } from '../history/workoutTimes';
import { makeUuid, makeWorkoutInput, resetTrainingTestDb } from '../test/fixtures';
import { WorkoutTimesDialog } from './WorkoutTimesDialog';

const MOUNT = new Date(2026, 5, 15, 12, 0, 0, 0).getTime();
const STARTED = MOUNT - 3_600_000;
/** Ends ten minutes after the dialog mounted: in the future for a clock read at mount. */
const ENDED = MOUNT + 600_000;
const LATER = MOUNT + 1_200_000;

describe('WorkoutTimesDialog clock (K58)', () => {
  beforeEach(async () => {
    await resetTrainingTestDb();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it('opens with Save enabled and never shows the future-end error when the workout ended after the mount', async () => {
    const id = makeUuid();
    await put(
      'workouts',
      makeWorkoutInput({
        id,
        day: formatLocalDateInput(STARTED),
        startedAt: STARTED,
        endedAt: ENDED,
        status: 'completed',
      }),
    );
    const workout = await getRecord('workouts', id);
    if (!workout) throw new Error('seeded workout missing');

    vi.useFakeTimers({
      now: MOUNT,
      shouldAdvanceTime: true,
      toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval', 'Date'],
    });

    const props = { onOpenChange: () => undefined, workout, onSave: () => Promise.resolve(true) };
    const { rerender } = render(<WorkoutTimesDialog isOpen={false} {...props} />);

    // Time passes while the dialog stays closed; the workout's end is now in the past.
    vi.setSystemTime(LATER);

    // Records every change to the page, so a frame that was rendered and replaced still counts.
    const seen: string[] = [];
    const collect = (records: MutationRecord[]) => {
      for (const record of records) {
        if (record.type === 'attributes' && record.oldValue !== null) {
          const name = record.attributeName ?? '';
          if (name === 'disabled' || name === 'data-disabled') seen.push(`${name} was set`);
        }
        for (const node of record.addedNodes) {
          if (node.textContent?.includes(HISTORY_COPY.endInFutureError))
            seen.push('future-end error');
        }
      }
    };
    const observer = new MutationObserver(collect);
    observer.observe(document.body, {
      subtree: true,
      childList: true,
      attributes: true,
      attributeOldValue: true,
    });

    rerender(<WorkoutTimesDialog isOpen {...props} />);
    await screen.findByRole('dialog', { name: HISTORY_COPY.editTimes });
    collect(observer.takeRecords());
    observer.disconnect();

    expect(screen.getByRole('button', { name: HISTORY_COPY.saveAction })).toBeEnabled();
    expect(screen.queryByText(HISTORY_COPY.endInFutureError)).not.toBeInTheDocument();
    expect(seen).toEqual([]);
  });
});
