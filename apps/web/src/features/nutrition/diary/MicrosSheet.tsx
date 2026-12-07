/**
 * The micros drawer (NU-7): the nutrients chosen in Settings → Diary, summed over the day from `nutritionDaily`
 * (the same sums as the day header), with honest gaps.
 */
import { Link } from '@tanstack/react-router';
import type { SettingsValue } from '@/db';
import { Sheet } from '@/ui/Dialog';
import { LoadingSkeleton } from '@/ui/Feedback';
import type { DaySums } from '../format';
import { microRows, referencesFor } from './micros';

export interface MicrosSheetProps {
  readonly isOpen: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
  readonly day: string;
  readonly dayLabel: string;
  /** The day's sums; null while they are first computed. */
  readonly sums: DaySums | null;
  readonly settings: SettingsValue;
  readonly energyTargetKcal: number | null;
}

export const NO_REFERENCES_TEXT =
  'Reference amounts need your birth month and sex in your profile, and apply to adults only.';

export function MicrosSheet({
  isOpen,
  onOpenChange,
  day,
  dayLabel,
  sums,
  settings,
  energyTargetKcal,
}: MicrosSheetProps) {
  const references = referencesFor(settings.profile, day, energyTargetKcal);
  const rows = sums === null ? null : microRows(sums, settings.diary.microsShown, references);
  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title="Micronutrients"
      description={dayLabel}
      desktopMode="drawer"
    >
      <div className="flex flex-col gap-4">
        {references === null ? (
          <p className="text-[length:var(--text-sm)] text-fg-muted">{NO_REFERENCES_TEXT}</p>
        ) : null}
        {rows === null ? (
          <LoadingSkeleton lines={4} label="Loading micronutrients" />
        ) : rows.length === 0 ? (
          <p className="text-[length:var(--text-sm)] text-fg-muted">
            No micronutrients are chosen. Pick the ones to show in Settings.
          </p>
        ) : (
          <dl className="flex flex-col divide-y divide-line-subtle">
            {rows.map((row) => (
              // Only dt/dd children directly inside each group div, as HTML and axe require.
              <div
                key={row.key}
                className="grid grid-cols-[1fr_auto] items-baseline gap-x-3 gap-y-0.5 py-2"
                data-testid="micro-row"
              >
                <dt className="font-medium text-fg">{row.label}</dt>
                <dd className="text-right tabular-nums text-fg">{row.text}</dd>
                {row.missing ? (
                  <dd className="col-span-2 text-[length:var(--text-sm)] text-fg-muted">
                    {row.missing}
                  </dd>
                ) : null}
                {row.reference ? (
                  <dd className="col-span-2 text-[length:var(--text-xs)] text-fg-muted">
                    {row.reference}
                  </dd>
                ) : null}
              </div>
            ))}
          </dl>
        )}
        <Link
          to="/settings/$section"
          params={{ section: 'diary' }}
          className="inline-flex min-h-11 items-center self-start rounded-[var(--radius-md)] px-2 font-medium text-accent-text underline-offset-4 hover:underline"
        >
          Choose nutrients in Settings
        </Link>
      </div>
    </Sheet>
  );
}
