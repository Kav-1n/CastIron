/**
 * The check-in proposal for today, computed off the render path: `proposeCheckIn(await buildCheckInInput(today))`.
 * `previousTdee` and `previousTargets` come from `buildCheckInInput` and are never overridden (the clamp and the
 * weekly limits count from the published values).
 */
import { useCallback, useEffect, useState } from 'react';
import { proposeCheckIn, type CheckInInput, type CheckInProposal } from '@castiron/core/nutrition';
import { useMeta } from '@/db';
import { buildCheckInInput } from '../checkInInput';

/** The tables whose version bumps invalidate the proposal. */
export const PROPOSAL_TABLES = [
  'bodyMetrics',
  'diaryEntries',
  'dayStatus',
  'checkIns',
  'targets',
  'settings',
] as const;

export interface ProposalData {
  readonly input: CheckInInput;
  readonly proposal: CheckInProposal;
  /** The same check-in with the balanced preset, computed only when a custom split no longer fits. */
  readonly fallback: CheckInProposal | null;
  /** How long building the input and proposing took, in ms. */
  readonly computeMs: number;
}

/** The proposal and the balanced fallback for `input`: the whole pure part of the work. */
export function proposeWithFallback(input: CheckInInput): {
  proposal: CheckInProposal;
  fallback: CheckInProposal | null;
} {
  const proposal = proposeCheckIn(input);
  const fallback =
    proposal.status === 'invalid' && 'reason' in proposal && proposal.reason === 'customSplit'
      ? proposeCheckIn({ ...input, macros: { ...input.macros, preset: 'balanced' } })
      : null;
  return { proposal, fallback };
}

export type ProposalState =
  | { readonly status: 'loading' }
  | { readonly status: 'error' }
  | ({ readonly status: 'ready' } & ProposalData);

const LOADING: ProposalState = { status: 'loading' };

export function useProposal(today: string): { state: ProposalState; retry: () => void } {
  const versions = useMeta('tableVersions');
  const [state, setState] = useState<ProposalState>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);
  const versionsKey =
    versions === undefined ? null : PROPOSAL_TABLES.map((table) => versions[table] ?? 0).join(',');

  useEffect(() => {
    if (versionsKey === null) return;
    let cancelled = false;
    const started = performance.now();
    buildCheckInInput(today).then(
      (input) => {
        if (cancelled) return;
        const { proposal, fallback } = proposeWithFallback(input);
        setState({
          status: 'ready',
          input,
          proposal,
          fallback,
          computeMs: performance.now() - started,
        });
      },
      () => {
        if (!cancelled) setState({ status: 'error' });
      },
    );
    return () => {
      cancelled = true;
    };
  }, [today, versionsKey, attempt]);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    setAttempt((count) => count + 1);
  }, []);
  // A proposal built for an earlier day (the page was open at midnight) is never offered: Accept would stamp that day.
  const current: ProposalState =
    state.status === 'ready' && state.input.today !== today ? LOADING : state;
  return { state: current, retry };
}
