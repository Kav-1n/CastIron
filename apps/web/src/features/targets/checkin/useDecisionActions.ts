/**
 * Accept and Keep current: one write, then (only after it succeeded) the announcement, the Undo toast, the
 * navigation to Today and the focus on the Today heading. A refusal of the core (`unsafe`) writes nothing and is
 * shown line by line; any save failure (a record over the size limit included) shows the generic save error.
 */
import { useCallback, useRef, useState } from 'react';
import type { CheckInProposal } from '@castiron/core/nutrition';
import type { EnergyUnit } from '@castiron/core/schema';
import { formatEnergy } from '@/lib/format';
import { announcePolite, pushToast } from '@/ui/Toast';
import { useGoTo } from '../nav';
import { CHECK_IN_TITLE, NO_EARLIER_TARGETS_COPY, UNDO_ERROR_COPY, unsafeLine } from './copy';
import { commitDecision, type DecisionChoice } from './decide';
import { focusPageHeading } from './focus';

export interface DecisionActions {
  readonly busy: boolean;
  readonly note: string;
  readonly setNote: (note: string) => void;
  /** One line per reason the core refused the choice; empty when nothing was refused. */
  readonly unsafeLines: readonly string[];
  readonly saveFailed: boolean;
  readonly run: (choice: DecisionChoice, proposal: CheckInProposal) => void;
}

export function useDecisionActions(energyUnit: EnergyUnit): DecisionActions {
  const goTo = useGoTo();
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState('');
  const [unsafeLines, setUnsafeLines] = useState<readonly string[]>([]);
  const [saveFailed, setSaveFailed] = useState(false);
  const busyRef = useRef(false);

  const run = useCallback(
    (choice: DecisionChoice, proposal: CheckInProposal) => {
      if (busyRef.current) return;
      busyRef.current = true;
      setBusy(true);
      setUnsafeLines([]);
      setSaveFailed(false);
      void (async () => {
        try {
          const outcome = await commitDecision(proposal, choice, note.trim());
          if (outcome.status === 'unsafe') {
            setUnsafeLines(outcome.reasons.map(unsafeLine));
            return;
          }
          if (outcome.status === 'unavailable') {
            announcePolite(NO_EARLIER_TARGETS_COPY);
            return;
          }
          const message =
            choice === 'accept' && proposal.status === 'ok'
              ? `Targets updated to ${formatEnergy(proposal.targets.energyKcal, energyUnit)} starting today`
              : 'Kept your current targets';
          pushToast({
            message,
            variant: 'undo',
            durationMs: 8000,
            action: {
              label: 'Undo',
              onAction: async () => {
                try {
                  await outcome.undo();
                  announcePolite('Check-in undone');
                } catch {
                  pushToast({ message: UNDO_ERROR_COPY, variant: 'error' });
                }
              },
            },
          });
          goTo('/today');
          focusPageHeading({ notTitled: CHECK_IN_TITLE });
        } catch {
          setSaveFailed(true);
        } finally {
          busyRef.current = false;
          setBusy(false);
        }
      })();
    },
    [energyUnit, goTo, note],
  );

  return { busy, note, setNote, unsafeLines, saveFailed, run };
}
