import { useState } from 'react';
import { useSettings } from '@/db';
import { writeStorage } from '@/lib/storage';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { useDeviceString } from './wellbeing/lowIntake';
import { useGoTo } from './nav';
export { LowIntakeCard } from './wellbeing/LowIntakeCard';

/**
 * "Finish setting up targets" (Today, order 10): shown after a skipped setup, until the profile has an equation sex or
 * the user dismisses it (device key `castiron.targetsSetup.dismissed`).
 */
export function TargetsSetupCard() {
  const settings = useSettings();
  const dismissed = useDeviceString('castiron.targetsSetup.dismissed');
  const goTo = useGoTo();
  const [hidden, setHidden] = useState(false);
  if (
    hidden ||
    dismissed !== null ||
    settings.profile.equationSex !== null ||
    settings.onboardingCompletedAt === null
  ) {
    return null;
  }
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
