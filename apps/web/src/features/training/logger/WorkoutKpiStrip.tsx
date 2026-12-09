/**
 * Sticky workout KPI strip under the logger header (UI-refresh B4, Graphite Grid).
 *
 * - Duration, Volume and Sets in one `--radius-lg` frame with hairline dividers.
 * - Volume and the done count come from `useWorkoutKpiTotals`, the finish summary's own mapping,
 *   so the strip and the summary always agree.
 * - The 1 s duration tick lives in `ElapsedValue` only: neither the logger page nor the rest of
 *   the strip re-renders each second. The strip is not a live region (a ticking clock would flood
 *   screen readers); the value is read when the user reaches it.
 * - Below a 20rem container (320 px, or 390 px with 200% text) the three items stack as
 *   label/value rows instead of squeezing. A value never breaks inside itself ("24:16" stays one
 *   word, "1,312.5 kg" keeps its unit): in a stacked row the value wraps under its label instead
 *   (Q3-3-10).
 * - The strip is what makes the logger header tall with large text, so it also decides whether that header may stick
 *   (`useStickyFit`, K81): sticky while the header takes at most a third of the viewport, scrolling with the page
 *   when it would take more (320x568 at 200% text), so the sets keep the screen.
 */
import { memo, useEffect, useRef, useState } from 'react';
import type { ExerciseId, MassUnit, TableRecord } from '@castiron/core/schema';
import { formatDuration, formatMass, formatNumber } from '@/lib/format';
import { CAPS_LABEL } from '../components/look';
import type { ExerciseRecord } from '../data';
import { KPI_COPY } from './copy';
import { useStickyFit } from './stickyFit';
import { useWorkoutKpiTotals } from './workoutKpis';

export interface WorkoutKpiStripProps {
  readonly workout: TableRecord<'workouts'>;
  readonly sets: readonly TableRecord<'sets'>[];
  readonly exercisesById: ReadonlyMap<ExerciseId, ExerciseRecord>;
  readonly massUnit: MassUnit;
  /** Working (non-warm-up) rows the cards show, planned or logged. */
  readonly plannedWorkingSets: number;
}

const ITEM =
  'flex min-w-0 flex-1 flex-col gap-px px-3 py-1 @max-[20rem]:flex-row @max-[20rem]:flex-wrap @max-[20rem]:items-baseline @max-[20rem]:justify-between @max-[20rem]:gap-x-3';
const DIVIDER = 'border-l border-line-subtle @max-[20rem]:border-l-0 @max-[20rem]:border-t';
// Colour is per item (Duration accent, the others fg): a shared `text-fg` here would fight
// `text-accent-text` in Tailwind v4, where the stylesheet order, not the class order, decides.
const VALUE = 'm-0 text-[1.0625rem] font-bold leading-[1.15] tabular-nums whitespace-nowrap';

/** Ticks once a second while the workout is active; isolated so only this text re-renders. */
const ElapsedValue = memo(function ElapsedValue({ startedAt }: { readonly startedAt: number }) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  useEffect(() => {
    const timer = window.setInterval(() => {
      setNowMs(Date.now());
    }, 1000);
    return () => {
      window.clearInterval(timer);
    };
  }, []);
  const elapsedSec = Math.max(0, Math.floor((nowMs - startedAt) / 1000));
  return <>{formatDuration(elapsedSec, 'elapsed')}</>;
});

export function WorkoutKpiStrip({
  workout,
  sets,
  exercisesById,
  massUnit,
  plannedWorkingSets,
}: WorkoutKpiStripProps) {
  const totals = useWorkoutKpiTotals(workout, sets, exercisesById);
  const rootRef = useRef<HTMLDivElement | null>(null);
  useStickyFit(rootRef);
  const isActive = workout.status === 'active';
  // Same formatting as the finish summary's metrics, so the figures match character for character.
  const done = formatNumber(totals.workingSetsDone);
  const total = formatNumber(Math.max(plannedWorkingSets, totals.workingSetsDone));

  return (
    <div
      ref={rootRef}
      role="group"
      aria-label={KPI_COPY.label}
      className="@container"
      data-ui="kpi-strip"
    >
      <dl className="m-0 flex rounded-[var(--radius-lg)] border border-line-subtle bg-surface-raised @max-[20rem]:flex-col">
        <div className={ITEM}>
          <dt className={CAPS_LABEL}>{KPI_COPY.duration}</dt>
          <dd className={`${VALUE} text-accent-text`}>
            {isActive ? (
              // Keyed on startedAt: an edit in the workout times dialog remounts the clock, so the
              // new elapsed time shows at once instead of on the next tick.
              <ElapsedValue key={workout.startedAt} startedAt={workout.startedAt} />
            ) : (
              formatDuration(
                workout.endedAt !== null
                  ? Math.max(0, Math.floor((workout.endedAt - workout.startedAt) / 1000))
                  : 0,
                'summary',
              )
            )}
          </dd>
        </div>
        <div className={`${ITEM} ${DIVIDER}`}>
          <dt className={CAPS_LABEL}>{KPI_COPY.volume}</dt>
          <dd className={`${VALUE} text-fg`}>
            {totals.volumeKg !== null
              ? formatMass(totals.volumeKg, massUnit, { precision: 'load' })
              : KPI_COPY.emptyValue}
          </dd>
        </div>
        <div className={`${ITEM} ${DIVIDER}`}>
          <dt className={CAPS_LABEL}>{KPI_COPY.sets}</dt>
          <dd className={`${VALUE} text-fg`}>
            <span aria-hidden="true">{KPI_COPY.setsVisible(done, total)}</span>
            <span className="sr-only">{KPI_COPY.setsSpoken(done, total)}</span>
          </dd>
        </div>
      </dl>
    </div>
  );
}
