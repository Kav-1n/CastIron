/**
 * The micros drawer (NU-7): the nutrients chosen in Settings → Diary, summed over the day from `nutritionDaily`
 * (the same sums as the day header), with honest gaps.
 */
import { useState } from 'react';
import { Link } from '@tanstack/react-router';
import { useNutritionDaily, type SettingsValue } from '@/db';
import { Sheet } from '@/ui/Dialog';
import { ErrorState, LoadingSkeleton } from '@/ui/Feedback';
import { microRows, referencesFor, type MicroReferences } from './micros';

export interface MicrosSheetProps {
  readonly isOpen: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
  readonly day: string;
  readonly dayLabel: string;
  readonly settings: SettingsValue;
  readonly energyTargetKcal: number | null;
}

export const NO_REFERENCES_TEXT =
  'Reference amounts need your birth month and sex in your profile, and apply to adults only.';
export const MICROS_ERROR_TITLE = "Couldn't add up this day";
export const MICROS_ERROR_TEXT = 'Your entries are safe on this device. Try again.';

/** The rows, from the day's `nutritionDaily` sums (cached, so the sheet shows them at once). */
function MicrosRows({
  day,
  settings,
  references,
  onRetry,
}: {
  readonly day: string;
  readonly settings: SettingsValue;
  readonly references: MicroReferences | null;
  readonly onRetry: () => void;
}) {
  const daily = useNutritionDaily(day, day);
  const sums = daily.value?.find((item) => item.day === day);
  // A first derive that fails leaves no value and useDerived stops retrying; Try again remounts this part.
  if (daily.status === 'error' && sums === undefined) {
    return (
      <ErrorState title={MICROS_ERROR_TITLE} description={MICROS_ERROR_TEXT} onRetry={onRetry} />
    );
  }
  const rows = sums === undefined ? null : microRows(sums, settings.diary.microsShown, references);
  if (rows === null) return <LoadingSkeleton lines={4} label="Loading micronutrients" />;
  if (rows.length === 0) {
    return (
      <p className="text-[length:var(--text-sm)] text-fg-muted">
        No micronutrients are chosen. Pick the ones to show in Settings.
      </p>
    );
  }
  return (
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
            <dd className="col-span-2 text-[length:var(--text-sm)] text-fg-muted">{row.missing}</dd>
          ) : null}
          {row.reference ? (
            <dd className="col-span-2 text-[length:var(--text-xs)] text-fg-muted">
              {row.reference}
            </dd>
          ) : null}
        </div>
      ))}
    </dl>
  );
}

export function MicrosSheet({
  isOpen,
  onOpenChange,
  day,
  dayLabel,
  settings,
  energyTargetKcal,
}: MicrosSheetProps) {
  const [attempt, setAttempt] = useState(0);
  const references = referencesFor(settings.profile, day, energyTargetKcal);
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
        <MicrosRows
          key={attempt}
          day={day}
          settings={settings}
          references={references}
          onRetry={() => {
            setAttempt((value) => value + 1);
          }}
        />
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
