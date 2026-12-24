/** The Today card of a due weekly check-in (`checkin.due`, order 10). Renders nothing unless the check-in is due. */
import { useSettingsRead, useTargetsRead } from '@/db';
import { useReleaseTodayNotice, useTodayCardReady } from '@/lib/quietLazy';
import { useCurrentDay } from '@/lib/useCurrentDay';
import { Card } from '@/ui/Card';
import { Button } from '@/ui/Button';
import { useGoTo } from '../nav';
import { useCheckInSchedule } from './due';

export function CheckInDueCard() {
  const today = useCurrentDay();
  const schedule = useCheckInSchedule(today);
  const goTo = useGoTo();
  const settingsRead = useSettingsRead();
  const targetsRead = useTargetsRead();
  const read = schedule !== undefined && settingsRead && targetsRead;
  useReleaseTodayNotice(read && !schedule.due);
  useTodayCardReady(read);
  if (!schedule?.due) return null;
  return (
    <Card title="Your weekly check-in is ready">
      <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
        See what changed this week and choose your targets for the days ahead.
      </p>
      <div>
        <Button
          variant="primary"
          onPress={() => {
            goTo('/check-in');
          }}
        >
          Review
        </Button>
      </div>
    </Card>
  );
}
