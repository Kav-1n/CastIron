/**
 * Session & Weekly Muscle Volume Preview panel (PRD PG-1, PG-2; `screens/train.md` Routes 4 & 5).
 *
 * Uses B6a's `MuscleMap` in `heat` mode alongside an accessible muscle-volume list compared
 * against `@castiron/core/training`'s `VOLUME_RULE.greenBand` ([6, 20] hard sets/week).
 * Warm heat fills follow standard fitness-app colours while the copy and band indicators stay calm.
 */
import { useMemo } from 'react';
import type { Muscle } from '@castiron/core/schema';
import { VOLUME_RULE } from '@castiron/core/training';
import { formatDuration, formatNumber } from '@/lib/format';
import { Card } from '@/ui/Card';
import { MuscleMap } from '../components/MuscleMap';
import { MUSCLE_LABELS } from '../copy';
import { CAPS_LABEL } from '../components/look';
import { ROUTINE_ESTIMATE_COPY } from './copy';

export interface VolumePreviewPanelProps {
  readonly mode: 'session' | 'weekly';
  readonly title: string;
  readonly volumes: Readonly<Partial<Record<Muscle, number>>>;
  readonly estimatedDurationSec?: number | null;
  readonly headingLevel?: 2 | 3;
  readonly locale?: string;
}

const [GREEN_MIN, GREEN_MAX] = VOLUME_RULE.greenBand;

function weeklyBandLabel(sets: number): {
  readonly label: string;
  readonly toneClass: string;
} {
  if (sets < GREEN_MIN) {
    return { label: `Below ${String(GREEN_MIN)}`, toneClass: 'text-fg-muted' };
  }
  if (sets <= GREEN_MAX) {
    return {
      label: `${String(GREEN_MIN)}–${String(GREEN_MAX)} target`,
      toneClass: 'text-success-text',
    };
  }
  return { label: `Above ${String(GREEN_MAX)}`, toneClass: 'text-accent-text' };
}

export function VolumePreviewPanel({
  mode,
  title,
  volumes,
  estimatedDurationSec = null,
  headingLevel = 2,
  locale,
}: VolumePreviewPanelProps) {
  const entries = useMemo(() => {
    const list: { readonly muscle: Muscle; readonly sets: number }[] = [];
    for (const [m, count] of Object.entries(volumes)) {
      if (typeof count === 'number' && count > 0) {
        list.push({ muscle: m as Muscle, sets: count });
      }
    }
    return list.sort((a, b) => b.sets - a.sets || a.muscle.localeCompare(b.muscle));
  }, [volumes]);

  const intensities = useMemo(() => {
    const cap = mode === 'weekly' ? GREEN_MAX : 8;
    const out: Partial<Record<Muscle, number>> = {};
    for (const item of entries) {
      out[item.muscle] = Math.min(1, item.sets / cap);
    }
    return out;
  }, [entries, mode]);

  const totalHardSets = useMemo(() => entries.reduce((sum, item) => sum + item.sets, 0), [entries]);

  return (
    <Card title={title} headingLevel={headingLevel}>
      {estimatedDurationSec != null && estimatedDurationSec > 0 ? (
        <div className="mb-3 flex flex-wrap items-baseline justify-between gap-2 rounded-[var(--radius-sm)] bg-surface-sunken px-3 py-2">
          <span className={CAPS_LABEL}>{ROUTINE_ESTIMATE_COPY.label}</span>
          <span className="text-[1.0625rem] font-bold leading-tight text-fg tabular-nums">
            {ROUTINE_ESTIMATE_COPY.aboutDuration(formatDuration(estimatedDurationSec, 'summary'))}
          </span>
        </div>
      ) : null}
      {entries.length === 0 ? (
        <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
          Add exercises with working sets to preview muscle volume.
        </p>
      ) : (
        <div className="flex flex-col gap-4">
          <p className="m-0 text-[length:var(--text-xs)] text-fg-tertiary">
            {mode === 'weekly'
              ? `Weekly hard sets per muscle (secondary muscles count ${String(VOLUME_RULE.secondaryShare)}×). Typical productive band: ${String(GREEN_MIN)}–${String(GREEN_MAX)} sets/week.`
              : `Session hard sets per muscle (secondary muscles count ${String(VOLUME_RULE.secondaryShare)}×). Total weighted sets: ${formatNumber(totalHardSets, { maximumFractionDigits: 1, ...(locale ? { locale } : {}) })}.`}
          </p>

          <MuscleMap mode="heat" heat={intensities} />

          <ul
            aria-label={title}
            className="m-0 flex list-none flex-col divide-y divide-line-subtle p-0"
          >
            {entries.map(({ muscle, sets }) => {
              const setsText = formatNumber(sets, {
                maximumFractionDigits: 1,
                ...(locale ? { locale } : {}),
              });
              const band = mode === 'weekly' ? weeklyBandLabel(sets) : null;
              // A graphite bar of the muscle's share of the busiest muscle; decorative, the set
              // count beside it carries the value. The bar is 56 px and the count and band have
              // minimum widths that fit their text, so the group is one width on every row and
              // every bar starts at the same x whatever the band says (Q3-3-20). At 200% text the
              // row wraps: the group drops under the name and, where the three no longer fit on
              // one line (320 px), the band moves to its own line; the bar keeps its 56 px. The
              // name keeps its longest word (no min-w-0): where name and group do not fit side by
              // side the group drops under the name, still right-aligned, instead of the bar
              // drawing over the name ("Quadriceps" at 320 px).
              const share = Math.max(0.04, sets / (entries[0]?.sets ?? sets));
              return (
                <li
                  key={muscle}
                  className="flex min-h-[36px] flex-wrap items-center gap-x-3 gap-y-1 py-1.5 text-[length:var(--text-sm)]"
                >
                  <span className="flex-1 break-words font-semibold text-fg">
                    {MUSCLE_LABELS[muscle]}
                  </span>
                  <span className="ml-auto flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums">
                    <span
                      aria-hidden="true"
                      className="h-1.5 w-[56px] shrink-0 overflow-hidden rounded-full bg-surface-sunken forced-colors:hidden"
                    >
                      <span
                        className="block h-full rounded-full bg-line-control"
                        style={{ width: `${String(Math.round(share * 100))}%` }}
                      />
                    </span>
                    <span className="min-w-[4.5rem] text-right text-fg">
                      {setsText} {sets === 1 ? 'set' : 'sets'}
                    </span>
                    {band ? (
                      <span
                        className={`min-w-[5.5rem] text-[length:var(--text-xs)] ${band.toneClass}`}
                      >
                        {band.label}
                      </span>
                    ) : null}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      )}
    </Card>
  );
}
