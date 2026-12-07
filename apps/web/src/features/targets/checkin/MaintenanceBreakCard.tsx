/** TG-7: after twelve continuous weeks in a deficit, offer a maintenance break (a kind nudge, never a rule). */
import { useRef, useState } from 'react';
import type { CheckInInput } from '@castiron/core/nutrition';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { pushToast } from '@/ui/Toast';
import { BREAK_COPY, SAVE_ERROR_COPY, unsafeLine } from './copy';
import { commitSwitchToMaintain } from './decide';

export interface MaintenanceBreakCardProps {
  readonly input: CheckInInput;
  /** Called after the switch wrote (the card is gone by then), so the page can keep focus on a live element. */
  readonly onSwitched: () => void;
}

export function MaintenanceBreakCard({ input, onSwitched }: MaintenanceBreakCardProps) {
  const [hidden, setHidden] = useState(false);
  const [busy, setBusy] = useState(false);
  const [lines, setLines] = useState<readonly string[]>([]);
  const [failed, setFailed] = useState(false);
  const busyRef = useRef(false);
  if (hidden) return null;

  const switchToMaintain = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setLines([]);
    setFailed(false);
    try {
      const outcome = await commitSwitchToMaintain(input, '');
      if (outcome.status === 'unsafe') {
        setLines(outcome.reasons.map(unsafeLine));
        return;
      }
      if (outcome.status === 'unavailable') {
        setFailed(true);
        return;
      }
      pushToast({
        message: 'Switched to Maintain',
        variant: 'undo',
        durationMs: 8000,
        action: {
          label: 'Undo',
          onAction: async () => {
            try {
              await outcome.undo();
            } catch {
              pushToast({ message: SAVE_ERROR_COPY, variant: 'error' });
            }
          },
        },
      });
      onSwitched();
    } catch {
      setFailed(true);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <Card title="Maintenance break">
      <p className="m-0 text-[length:var(--text-base)] text-fg">{BREAK_COPY}</p>
      {lines.map((line) => (
        <p key={line} role="alert" className="m-0 text-[length:var(--text-sm)] text-danger-text">
          {line}
        </p>
      ))}
      {failed ? (
        <p role="alert" className="m-0 text-[length:var(--text-sm)] text-danger-text">
          {SAVE_ERROR_COPY}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="primary" isDisabled={busy} onPress={() => void switchToMaintain()}>
          Switch to maintain
        </Button>
        <Button
          variant="ghost"
          isDisabled={busy}
          onPress={() => {
            setHidden(true);
          }}
        >
          Continue current goal
        </Button>
      </div>
    </Card>
  );
}
