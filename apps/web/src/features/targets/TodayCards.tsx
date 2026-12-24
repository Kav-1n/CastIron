import { useState } from 'react';
import { useNutritionDaily, useSettings, useSettingsRead } from '@/db';
import { addDays, todayDay } from '@/lib/dates';
import { useReleaseTodayNotice, useTodayCardReady } from '@/lib/quietLazy';
import { writeStorage } from '@/lib/storage';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { userFloorKcal } from './wellbeing/floor';
import { LowIntakeCard as InnerLowIntakeCard } from './wellbeing/LowIntakeCard';
import {
  LOW_INTAKE_WINDOW_DAYS,
  isLowIntake,
  isSnoozed,
  useDeviceString,
} from './wellbeing/lowIntake';
import { useGoTo } from './nav';

/**
 * WB-5 low-intake notice card: releases any reserved Today notice slot as soon as the live
 * query settles on not showing (snoozed or intake above floor), so no grey box waits for the
 * safety timer (N7).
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
  // Totals that failed with nothing stored: there is nothing to show, so the card is done, like one with no notice.
  const settledEmpty =
    isSnoozed(snoozedUntil, today) ||
    (days === undefined
      ? daily.status === 'error'
      : !isLowIntake(today, days, userFloorKcal(settings)));
  useReleaseTodayNotice(settledEmpty);
  // A card that will show reports itself, once its own read is done.
  useTodayCardReady(
    settingsRead && settledEmpty && (isSnoozed(snoozedUntil, today) || daily.status !== 'stale'),
  );
  return settledEmpty ? null : <InnerLowIntakeCard />;
}

/**
 * "Finish setting up targets" (Today, order 10): shown after a skipped setup, until the profile has an equation sex or
 * the user dismisses it (device key `castiron.targetsSetup.dismissed`).
 */
export function TargetsSetupCard() {
  const settings = useSettings();
  const dismissed = useDeviceString('castiron.targetsSetup.dismissed');
  const goTo = useGoTo();
  const [hidden, setHidden] = useState(false);
  const settingsRead = useSettingsRead();
  const empty =
    hidden ||
    dismissed !== null ||
    settings.profile.equationSex !== null ||
    settings.onboardingCompletedAt === null;
  useReleaseTodayNotice(empty);
  useTodayCardReady(settingsRead);
  if (empty) return null;
  return (
    <Banner
      variant="info"
      title="Finish setting up targets"
      onDismiss={() => {
        writeStorage('castiron.targetsSetup.dismissed', '1');
        setHidden(true);
      }}
      actions={
        <Button
          variant="secondary"
          onPress={() => {
            goTo('/targets');
          }}
        >
          Set up targets
        </Button>
      }
    >
      Add your height, age and activity so Castiron can suggest daily targets. You can also keep
      tracking without them.
    </Banner>
  );
}
