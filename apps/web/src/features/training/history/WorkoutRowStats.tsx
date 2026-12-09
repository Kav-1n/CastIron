/**
 * The stats line of a workout row in History and the hub's Recent workouts (`screens/train.md` Route 3:
 * `48 min · 18 sets · 1 PR`, plus the session volume; Q3-3-14).
 *
 * The set count, volume and PR count come from the `workoutSummaries` derived cache. Until it has a value the line
 * shows the duration alone, so a row never shows a wrong count while the cache computes.
 */
import type { MassUnit } from '@castiron/core/schema';
import { kgToLb } from '@castiron/core/units';
import { formatDuration, formatNumber } from '@/lib/format';
import type { WorkoutSummary } from './workoutSummaries';

/** Session volume for a row: whole kilograms or pounds (`12,450 kg`). */
export function formatRowVolume(volumeKg: number, unit: MassUnit): string {
  const raw = unit === 'lb' ? kgToLb(volumeKg) : volumeKg;
  return `${formatNumber(Math.round(raw))} ${unit}`;
}

export function formatPrCount(count: number): string {
  return `${formatNumber(count)} ${count === 1 ? 'PR' : 'PRs'}`;
}

export function WorkoutRowStats({
  durationSec,
  summary,
  massUnit,
}: {
  readonly durationSec: number;
  readonly summary: WorkoutSummary | undefined;
  readonly massUnit: MassUnit;
}) {
  const parts = [formatDuration(durationSec, 'summary')];
  if (summary !== undefined) {
    parts.push(
      `${formatNumber(summary.workingSets)} ${summary.workingSets === 1 ? 'set' : 'sets'}`,
    );
    if (summary.volumeKg !== null) parts.push(formatRowVolume(summary.volumeKg, massUnit));
  }
  const prs = summary !== undefined && summary.prCount > 0 ? formatPrCount(summary.prCount) : null;
  return (
    <span
      data-testid="workout-row-stats"
      className="text-[length:var(--text-sm)] text-fg-muted tabular-nums"
    >
      {parts.join(' · ')}
      {prs !== null ? (
        <>
          {' · '}
          <span className="font-semibold text-success-text">{prs}</span>
        </>
      ) : null}
    </span>
  );
}
