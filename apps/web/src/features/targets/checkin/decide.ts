/**
 * The writes of the weekly check-in. Every user action is ONE write through `@/db` (`put`, `putMany` or `remove`), and
 * every refusal of the core (`decideCheckIn` returning `unsafe`) is reported before anything is written.
 */
import { decideCheckIn, proposeCheckIn, type CheckInInput } from '@castiron/core/nutrition';
import { SINGLETON_IDS } from '@castiron/core/schema';
import { getTargets, isReadOnlyRecord, listAll, put, putMany, remove } from '@/db';
import { latestAdaptive, sortedLive } from './schedule';
import type { CheckInProposal } from '@castiron/core/nutrition';

export type DecisionChoice = 'accept' | 'keepCurrent';
export type UnsafeReasons = readonly string[];

export type DecisionOutcome =
  | { readonly status: 'saved'; readonly id: string; readonly undo: () => Promise<void> }
  | { readonly status: 'unsafe'; readonly reasons: UnsafeReasons }
  /** Nothing to write: no earlier targets to keep, or the proposal is not `ok`. */
  | { readonly status: 'unavailable' };

/** The record of an `ok` decision. `status` is the decision's own tag, not a field of the stored record. */
function recordOf(
  decision: Extract<ReturnType<typeof decideCheckIn>, { status: 'ok' }>,
  note: string,
) {
  return {
    id: crypto.randomUUID(),
    effectiveFrom: decision.effectiveFrom,
    kind: decision.kind,
    goal: decision.goal,
    targets: { ...decision.targets },
    tdee: { ...decision.tdee },
    inputs: decision.inputs,
    note,
  };
}

/** Accept the proposal, or keep the current targets, as one new check-in record. */
export async function commitDecision(
  proposal: CheckInProposal,
  choice: DecisionChoice,
  note: string,
): Promise<DecisionOutcome> {
  const decision = decideCheckIn(proposal, choice);
  if (decision === null) return { status: 'unavailable' };
  if (decision.status === 'unsafe') return { status: 'unsafe', reasons: decision.reasons };
  if (decision.status !== 'ok') return { status: 'unavailable' };
  const record = recordOf(decision, note);
  await put('checkIns', record);
  return {
    status: 'saved',
    id: record.id,
    undo: async () => {
      await remove('checkIns', record.id);
    },
  };
}

/**
 * TG-7 "Switch to maintain": a `goalChange` check-in and the targets row's new goal in ONE `putMany`; one Undo
 * `putMany` removes the check-in and puts the old targets row back.
 */
export async function commitSwitchToMaintain(
  input: CheckInInput,
  note: string,
): Promise<DecisionOutcome> {
  const proposal = proposeCheckIn({ ...input, goal: 'maintain', goalChange: true });
  const decision = decideCheckIn(proposal, 'accept');
  if (decision === null) return { status: 'unavailable' };
  if (decision.status === 'unsafe') return { status: 'unsafe', reasons: decision.reasons };
  if (decision.status !== 'ok') return { status: 'unavailable' };
  const current = await getTargets();
  const record = recordOf(decision, note);
  await putMany([
    { op: 'put', table: 'checkIns', record },
    {
      op: 'put',
      table: 'targets',
      record: { ...current, goal: 'maintain', id: SINGLETON_IDS.targets },
    },
  ]);
  return {
    status: 'saved',
    id: record.id,
    undo: async () => {
      await putMany([
        { op: 'remove', table: 'checkIns', id: record.id },
        { op: 'put', table: 'targets', record: { ...current, id: SINGLETON_IDS.targets } },
      ]);
    },
  };
}

export type UndoLastResult = 'removed' | 'none' | 'readOnly';

/**
 * Remove only the latest live `adaptive` check-in: never the `initial` record and never a goal change. A record
 * written by a newer app version (`v: 2`) is read-only and is left alone.
 */
export async function undoLastCheckIn(): Promise<UndoLastResult> {
  const latest = latestAdaptive(sortedLive(await listAll('checkIns')));
  if (latest === null) return 'none';
  if (isReadOnlyRecord('checkIns', latest)) return 'readOnly';
  await remove('checkIns', latest.id);
  return 'removed';
}
