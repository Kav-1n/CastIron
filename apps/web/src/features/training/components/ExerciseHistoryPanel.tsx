/**
 * ExerciseHistoryPanel (B6a deliverable 16, `screens/train.md`).
 *
 * Displays the last 3 completed sessions, personal records, and best e1RM (labelled as estimate)
 * from the `exerciseStats` derived cache. Shown in the desktop logger inspector and on exercise detail.
 */
import { useSettings } from '@/db';
import { formatDayHeading } from '@/lib/dates';
import { formatDistance, formatDuration, formatMass, formatMeasureMass } from '@/lib/format';
import { LoadingSkeleton } from '@/ui/Feedback';
import { useExerciseStats, type ExerciseSessionSummary } from '../stats';

export interface ExerciseHistoryPanelProps {
  readonly exerciseId: string;
  readonly className?: string;
}

function formatSessionSets(session: ExerciseSessionSummary): string {
  return session.sets
    .map((s) => {
      if (s.weight !== null && s.reps !== null) {
        return `${formatMeasureMass(s.weight)} × ${String(s.reps)}`;
      }
      if (s.reps !== null) {
        return `${String(s.reps)} reps`;
      }
      if (s.distance !== null && s.durationSec !== null) {
        const meters =
          s.distance.unit === 'm'
            ? s.distance.value
            : s.distance.unit === 'km'
              ? s.distance.value * 1000
              : s.distance.value * 1609.344;
        return `${formatDistance(meters, s.distance.unit)} · ${formatDuration(s.durationSec, 'countdown')}`;
      }
      if (s.durationSec !== null) {
        return formatDuration(s.durationSec, 'countdown');
      }
      return 'Logged';
    })
    .join(', ');
}

export function ExerciseHistoryPanel({ exerciseId, className = '' }: ExerciseHistoryPanelProps) {
  const settings = useSettings();
  const massUnit = settings.units.mass;
  const statsState = useExerciseStats(exerciseId);

  if (statsState.status === 'loading' || statsState.status === 'computing') {
    return (
      <div className={`flex flex-col gap-3 ${className}`.trim()}>
        <LoadingSkeleton lines={3} label="Loading exercise history" />
      </div>
    );
  }

  const stats = statsState.value;

  if (!stats || stats.recentSessions.length === 0) {
    return (
      <div className={`flex flex-col gap-1 ${className}`.trim()}>
        <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
          No completed sessions recorded for this exercise yet.
        </p>
      </div>
    );
  }

  const bestAtReps = [...stats.loadAtReps].sort((a, b) => b.loadKg - a.loadKg).slice(0, 3);

  return (
    <div className={`flex flex-col gap-4 ${className}`.trim()}>
      <div className="flex flex-col gap-2">
        <h3 className="m-0 text-[length:var(--text-sm)] font-semibold text-fg">Personal records</h3>
        <dl className="m-0 grid grid-cols-2 gap-2">
          <div className="rounded-[var(--radius-md)] border border-line-subtle bg-surface-sunken p-2.5">
            <dt className="text-[length:var(--text-xs)] text-fg-muted">Best e1RM (est.)</dt>
            <dd className="m-0 mt-0.5 text-[length:var(--text-base)] font-semibold text-fg">
              {stats.maxE1rmKg !== null
                ? formatMass(stats.maxE1rmKg, massUnit, { precision: 'e1rm' })
                : '—'}
            </dd>
          </div>
          <div className="rounded-[var(--radius-md)] border border-line-subtle bg-surface-sunken p-2.5">
            <dt className="text-[length:var(--text-xs)] text-fg-muted">Heaviest load</dt>
            <dd className="m-0 mt-0.5 text-[length:var(--text-base)] font-semibold text-fg">
              {stats.maxLoadKg !== null
                ? formatMass(stats.maxLoadKg, massUnit, { precision: 'load' })
                : '—'}
            </dd>
          </div>
          {stats.maxSetVolumeKg !== null ? (
            <div className="col-span-2 rounded-[var(--radius-md)] border border-line-subtle bg-surface-sunken p-2.5">
              <dt className="text-[length:var(--text-xs)] text-fg-muted">Best set volume</dt>
              <dd className="m-0 mt-0.5 text-[length:var(--text-base)] font-semibold text-fg">
                {formatMass(stats.maxSetVolumeKg, massUnit, { precision: 'load' })}
              </dd>
            </div>
          ) : null}
        </dl>
        {bestAtReps.length > 0 ? (
          <div className="flex flex-wrap gap-1.5">
            {bestAtReps.map((entry) => (
              <span
                key={entry.reps}
                className="inline-flex items-center rounded-[var(--radius-full)] border border-line-subtle bg-surface-sunken px-2.5 py-0.5 text-[length:var(--text-xs)] text-fg-muted"
              >
                Best {entry.reps}RM:{' '}
                <strong className="ml-1 font-semibold text-fg">
                  {formatMass(entry.loadKg, massUnit, { precision: 'load' })}
                </strong>
              </span>
            ))}
          </div>
        ) : null}
      </div>

      <div className="flex flex-col gap-2">
        <h3 className="m-0 text-[length:var(--text-sm)] font-semibold text-fg">
          Last {stats.recentSessions.length}{' '}
          {stats.recentSessions.length === 1 ? 'session' : 'sessions'}
        </h3>
        <ul className="m-0 flex list-none flex-col gap-2 p-0">
          {stats.recentSessions.map((session) => (
            <li
              key={session.workoutId}
              className="flex flex-col gap-0.5 rounded-[var(--radius-md)] border border-line-subtle bg-surface-sunken px-3 py-2"
            >
              <span className="text-[length:var(--text-xs)] font-medium text-fg-muted">
                {formatDayHeading(session.day)} · {session.workoutName}
              </span>
              <span className="text-[length:var(--text-sm)] text-fg">
                {formatSessionSets(session)}
              </span>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
