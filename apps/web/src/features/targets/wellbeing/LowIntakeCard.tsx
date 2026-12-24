import { useId, useState } from 'react';
import { ExternalLink } from 'lucide-react';
import { getSettings, put, useNutritionDaily, useSettings, useSettingsRead } from '@/db';
import { addDays, todayDay } from '@/lib/dates';
import { useTodayCardReady } from '@/lib/quietLazy';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { announcePolite } from '@/ui/Toast';
import { formatUserFloor, userFloorKcal } from './floor';
import {
  LOW_INTAKE_WINDOW_DAYS,
  isLowIntake,
  isSnoozed,
  snoozeLowIntake,
  useDeviceString,
} from './lowIntake';
import { SUPPORT_RESOURCES } from './resources';

/**
 * The WB-5 check-in card. Shows when the 7-day average has been below the user's own floor for two weeks; it never
 * lists another floor, never judges, and shows no number in Numbers-light.
 */
export function LowIntakeCard() {
  const settings = useSettings();
  const [today] = useState(() => todayDay());
  const snoozedUntil = useDeviceString('castiron.lowIntake.snoozedUntil');
  const daily = useNutritionDaily(addDays(today, -(LOW_INTAKE_WINDOW_DAYS - 1)), today, {
    firstAtOnce: true,
  });
  const days = daily.value;
  const settingsRead = useSettingsRead();
  const [resourcesOpen, setResourcesOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const resourcesId = useId();
  const numbersLight = settings.wellbeing.numbersLight;
  const shown =
    days !== undefined &&
    !isSnoozed(snoozedUntil, today) &&
    isLowIntake(today, days, userFloorKcal(settings));
  useTodayCardReady(shown && daily.status !== 'stale' && settingsRead);

  if (!shown) return null;

  const turnOnNumbersLight = async () => {
    setBusy(true);
    try {
      const current = await getSettings();
      await put('settings', {
        ...current,
        wellbeing: { ...current.wellbeing, numbersLight: true },
      });
      announcePolite('Numbers-light mode is on.');
    } finally {
      setBusy(false);
    }
  };

  const body = numbersLight
    ? `Your food log has been lower than our general minimum for two weeks. If you're eating less than you mean to, or tracking feels stressful, talking with someone can help.`
    : `Your 7-day average has been below ${formatUserFloor(settings)} for two weeks. If you're eating less than intended or tracking feels stressful, you can pause calorie numbers in Numbers-light mode or talk with someone who can help.`;

  return (
    <Card title="Checking in on your intake" variant="default">
      <p className="m-0 text-[length:var(--text-base)] leading-relaxed text-fg">{body}</p>
      <div className="flex flex-wrap gap-2">
        {numbersLight ? null : (
          <Button variant="secondary" isDisabled={busy} onPress={() => void turnOnNumbersLight()}>
            Turn on Numbers-light mode
          </Button>
        )}
        <Button
          variant="secondary"
          aria-expanded={resourcesOpen}
          aria-controls={resourcesId}
          onPress={() => {
            setResourcesOpen((open) => !open);
          }}
        >
          Support resources
        </Button>
        <Button
          variant="ghost"
          onPress={() => {
            snoozeLowIntake(today);
            announcePolite('Dismissed. This check-in returns in two weeks if it still applies.');
          }}
        >
          Dismiss
        </Button>
      </div>
      {resourcesOpen ? (
        <ul id={resourcesId} className="m-0 flex list-none flex-col gap-1 p-0">
          {SUPPORT_RESOURCES.map((resource) => (
            <li key={resource.id}>
              <a
                href={resource.url}
                target="_blank"
                rel="noopener noreferrer"
                className="flex min-h-[44px] items-center gap-2 rounded-[var(--radius-md)] px-2 text-accent-text underline underline-offset-2"
              >
                <span>
                  {resource.name}
                  <span className="text-fg-muted"> · {resource.region}</span>
                </span>
                <ExternalLink className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="sr-only">(opens in a new tab)</span>
              </a>
            </li>
          ))}
        </ul>
      ) : null}
    </Card>
  );
}
