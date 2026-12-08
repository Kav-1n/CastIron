/** The Today card of a due weekly check-in (`checkin.due`, order 10). Renders nothing unless the check-in is due. */
import { Card } from '@/ui/Card';
import { Button } from '@/ui/Button';
import { useGoTo } from '../nav';
import { useCheckInDue } from './due';

export function CheckInDueCard() {
  const due = useCheckInDue();
  const goTo = useGoTo();
  if (!due) return null;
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
