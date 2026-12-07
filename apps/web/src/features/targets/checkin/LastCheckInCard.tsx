/** The "already checked in this week" card: the last decision, the next due date and "Undo last check-in". */
import { useRef, useState } from 'react';
import type { EnergyUnit } from '@castiron/core/schema';
import { isReadOnlyRecord } from '@/db';
import { formatEnergy } from '@/lib/format';
import { Button } from '@/ui/Button';
import { AlertDialog } from '@/ui/Dialog';
import { announcePolite } from '@/ui/Toast';
import { READ_ONLY_NOTICE } from '../copy';
import { plainDay, UNDO_ERROR_COPY } from './copy';
import { undoLastCheckIn } from './decide';
import type { CheckInRecord } from './schedule';
import { TitledCard } from './TitledCard';

function decisionOf(record: CheckInRecord): 'accept' | 'keepCurrent' {
  const inputs: unknown = record.inputs;
  if (typeof inputs === 'object' && inputs !== null && 'decision' in inputs) {
    return inputs.decision === 'keepCurrent' ? 'keepCurrent' : 'accept';
  }
  return 'accept';
}

/** `Accepted · 2,260 kcal` or `Kept current · 2,260 kcal`. */
export function lastCheckInText(record: CheckInRecord, unit: EnergyUnit): string {
  const label = decisionOf(record) === 'keepCurrent' ? 'Kept current' : 'Accepted';
  return `Last check-in: ${plainDay(record.effectiveFrom)} (${label} · ${formatEnergy(record.targets.energyKcal, unit)})`;
}

export interface LastCheckInCardProps {
  readonly last: CheckInRecord;
  readonly nextDay: string | null;
  readonly energyUnit: EnergyUnit;
  /** Called after the undo wrote, so the page can put focus somewhere that still exists. */
  readonly onUndone: () => void;
}

export function LastCheckInCard({ last, nextDay, energyUnit, onUndone }: LastCheckInCardProps) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const busyRef = useRef(false);
  const readOnly = isReadOnlyRecord('checkIns', last);

  const confirm = async () => {
    if (busyRef.current) return;
    busyRef.current = true;
    setBusy(true);
    setFailed(false);
    try {
      const result = await undoLastCheckIn();
      setOpen(false);
      if (result === 'removed') {
        announcePolite('Last check-in undone');
        onUndone();
      } else {
        announcePolite('There is no check-in to undo.');
      }
    } catch {
      setFailed(true);
    } finally {
      busyRef.current = false;
      setBusy(false);
    }
  };

  return (
    <TitledCard title="You're checked in for this week">
      <p className="m-0 text-[length:var(--text-base)] text-fg">
        {lastCheckInText(last, energyUnit)}
      </p>
      {nextDay === null ? null : (
        <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
          Next check-in: {plainDay(nextDay)}
        </p>
      )}
      {failed && !open ? (
        <p role="alert" className="m-0 text-[length:var(--text-sm)] text-danger-text">
          {UNDO_ERROR_COPY}
        </p>
      ) : null}
      {readOnly ? (
        <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">{READ_ONLY_NOTICE}</p>
      ) : (
        <div>
          <Button
            variant="secondary"
            onPress={() => {
              setOpen(true);
            }}
          >
            Undo last check-in
          </Button>
        </div>
      )}
      <AlertDialog
        isOpen={open}
        onOpenChange={(next) => {
          if (!busy) setOpen(next);
        }}
        title="Undo last check-in?"
        footer={
          <>
            <Button
              variant="ghost"
              isDisabled={busy}
              onPress={() => {
                setOpen(false);
              }}
            >
              Cancel
            </Button>
            <Button variant="danger" isDisabled={busy} onPress={() => void confirm()}>
              Undo last check-in
            </Button>
          </>
        }
      >
        <p className="m-0">Your targets go back to what they were before this check-in.</p>
        {failed ? (
          <p role="alert" className="m-0 mt-2 text-danger-text">
            {UNDO_ERROR_COPY}
          </p>
        ) : null}
      </AlertDialog>
    </TitledCard>
  );
}
