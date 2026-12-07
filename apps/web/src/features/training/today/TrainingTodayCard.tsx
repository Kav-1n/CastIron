/**
 * Today's Workout card contributed to `/today` (order 30, B6a deliverable 17, `screens/today.md`).
 *
 * - When a workout is active: `"Workout in progress · <name> (<elapsed>)"` with `"Resume workout"`.
 * - Otherwise: `"Start empty workout"` CTA + last completed workout's summary.
 * - Unchanged in Numbers-light mode (WB-2: weights lifted and sessions stay visible; no burn estimates).
 */
import { useEffect, useState } from 'react';
import { Link, useNavigate } from '@tanstack/react-router';
import { Play, Plus } from 'lucide-react';
import { isReadOnlyRecord } from '@/db';
import { formatDayHeading } from '@/lib/dates';
import { formatDuration } from '@/lib/format';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { LoadingSkeleton } from '@/ui/Feedback';
import { startEmptyWorkout } from '../actions';
import { useActiveWorkout, useCompletedWorkouts } from '../data';

export function TrainingTodayCard() {
  const navigate = useNavigate();
  const activeWorkout = useActiveWorkout();
  const completedWorkouts = useCompletedWorkouts();
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [starting, setStarting] = useState(false);

  useEffect(() => {
    if (!activeWorkout) return;
    const id = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => {
      window.clearInterval(id);
    };
  }, [activeWorkout]);

  if (activeWorkout === undefined || completedWorkouts === undefined) {
    return (
      <Card title="Today's workout">
        <LoadingSkeleton lines={2} label="Loading workout status" />
      </Card>
    );
  }

  const headerAction = (
    <Link
      to="/train"
      className="inline-flex min-h-[44px] items-center rounded-[var(--radius-md)] px-2 text-[length:var(--text-sm)] font-semibold text-accent-text no-underline hover:bg-surface-interactive"
    >
      Train
    </Link>
  );

  if (activeWorkout) {
    const elapsedSec = Math.max(0, Math.floor((nowMs - activeWorkout.startedAt) / 1000));
    const readOnly = isReadOnlyRecord('workouts', activeWorkout);
    return (
      <Card title="Today's workout" variant="highlight" headerAction={headerAction}>
        <div className="flex flex-col gap-3">
          {readOnly ? <Banner variant="readonly">Update Castiron to edit this</Banner> : null}
          <p className="m-0 text-[length:var(--text-base)] font-semibold text-fg">
            Workout in progress · {activeWorkout.name || 'Workout'} (
            {formatDuration(elapsedSec, 'elapsed')})
          </p>
          <div>
            <Button
              variant="primary"
              leadingIcon={<Play className="h-4 w-4" />}
              onPress={() => {
                void navigate({
                  to: '/train/workout/$id',
                  params: { id: activeWorkout.id },
                });
              }}
            >
              Resume workout
            </Button>
          </div>
        </div>
      </Card>
    );
  }

  const last = completedWorkouts[0] ?? null;
  const lastDuration =
    last && last.endedAt !== null ? Math.max(0, (last.endedAt - last.startedAt) / 1000) : 0;

  return (
    <Card title="Today's workout" headerAction={headerAction}>
      <div className="flex flex-col gap-3">
        {last ? (
          <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
            Last session: <strong className="text-fg">{last.name || 'Workout'}</strong> ·{' '}
            {formatDayHeading(last.day)} · {formatDuration(lastDuration, 'summary')}
          </p>
        ) : (
          <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
            Ready to train. Start an empty workout whenever you&apos;re set.
          </p>
        )}
        <div>
          <Button
            variant="primary"
            isDisabled={starting}
            leadingIcon={<Plus className="h-4 w-4" />}
            onPress={() => {
              void (async () => {
                setStarting(true);
                try {
                  const created = await startEmptyWorkout();
                  void navigate({
                    to: '/train/workout/$id',
                    params: { id: created.id },
                  });
                } finally {
                  setStarting(false);
                }
              })();
            }}
          >
            Start empty workout
          </Button>
        </div>
      </div>
    </Card>
  );
}
