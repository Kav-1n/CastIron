/**
 * Which screen state the weekly check-in shows (TG-2, TG-3, WB-2, WB-4). Pure: the page passes the proposal, the
 * input it was built from, the tdee cache value and the Numbers-light flag, and reads one `kind` back.
 */
import type { adaptiveTdee, CheckInInput, CheckInProposal } from '@castiron/core/nutrition';

export type OkProposal = Extract<CheckInProposal, { status: 'ok' }>;
export type HoldProposal = Extract<CheckInProposal, { status: 'hold' }>;
/** What the `tdee:{day}` cache stores: `adaptiveTdee`'s result (`null` for an incomplete profile). */
export type TdeeValue = ReturnType<typeof adaptiveTdee>;

export interface WarmUpData {
  readonly coverage: {
    readonly days: number;
    readonly weighInDays: number;
    readonly completeDays: number;
  };
  /** Days of logging still needed; `null` when only the proposal's own numbers are known. */
  readonly daysNeeded: number | null;
  readonly confidence: 'initial' | 'held';
}

export type CheckInView =
  | { readonly kind: 'paused' }
  | { readonly kind: 'notAdaptive' }
  | { readonly kind: 'incompleteProfile' }
  | { readonly kind: 'needsWeight' }
  | { readonly kind: 'underAge' }
  | { readonly kind: 'lowBmi' }
  /** Pregnancy or lactation: `proposal` is the `ok` formula-based proposal, or `null` for status `lifeStage`. */
  | { readonly kind: 'lifeStage'; readonly proposal: OkProposal | null }
  | { readonly kind: 'warmUp'; readonly data: WarmUpData | null }
  | {
      readonly kind: 'invalid';
      readonly reason: 'customSplit';
      readonly energyKcal: number;
      readonly minimumKcal: number;
      /** The same proposal with the balanced preset, when that one is `ok`; Accept commits it. */
      readonly fallback: OkProposal | null;
    }
  | { readonly kind: 'invalid'; readonly reason: 'generic' }
  | { readonly kind: 'ok'; readonly proposal: OkProposal };

/**
 * The counts and `daysNeeded` of the warm-up screen. They come from `proposal.adaptive` when the proposal itself is
 * `hold`, else from the `tdee` cache (an `ok` proposal's `inputs.adaptive` has no `daysNeeded`). While the cache is
 * still computing, the `ok` proposal's own coverage is shown without a days-needed line.
 */
export function warmUpData(
  proposal: HoldProposal | OkProposal,
  tdee: TdeeValue | undefined,
): WarmUpData | null {
  if (proposal.status === 'hold') {
    const { coverage, daysNeeded, confidence } = proposal.adaptive;
    return { coverage, daysNeeded, confidence };
  }
  if (tdee?.status === 'hold') {
    return { coverage: tdee.coverage, daysNeeded: tdee.daysNeeded, confidence: tdee.confidence };
  }
  const adaptive = proposal.inputs.adaptive;
  if (adaptive?.status === 'hold') {
    return {
      coverage: adaptive.coverage,
      daysNeeded: null,
      confidence: adaptive.confidence === 'held' ? 'held' : 'initial',
    };
  }
  return null;
}

/** Whether an `ok` proposal is a warm-up: the adaptive estimate is not ready yet. */
export function isWarmUp(proposal: CheckInProposal): proposal is HoldProposal | OkProposal {
  if (proposal.status === 'hold') return true;
  return proposal.status === 'ok' && proposal.inputs.adaptive?.status === 'hold';
}

export interface ClassifyArgs {
  readonly input: CheckInInput;
  readonly proposal: CheckInProposal;
  /** The balanced-preset proposal, computed only for an invalid custom split. */
  readonly fallback: CheckInProposal | null;
  readonly numbersLight: boolean;
  readonly tdee: TdeeValue | undefined;
}

export function classify({
  input,
  proposal,
  fallback,
  numbersLight,
  tdee,
}: ClassifyArgs): CheckInView {
  if (numbersLight) return { kind: 'paused' };
  if (input.mode !== 'adaptive' || proposal.status === 'tracking') return { kind: 'notAdaptive' };
  if (!Number.isFinite(input.profile.heightCm) || !Number.isFinite(input.profile.ageYears)) {
    return { kind: 'incompleteProfile' };
  }
  if (!Number.isFinite(input.activityPal)) return { kind: 'incompleteProfile' };
  if (!Number.isFinite(input.trendWeightKg)) return { kind: 'needsWeight' };
  switch (proposal.status) {
    case 'adultTargetsOnly':
      return { kind: 'underAge' };
    case 'lowBmi':
      return { kind: 'lowBmi' };
    case 'lifeStage':
      return { kind: 'lifeStage', proposal: null };
    case 'hold':
      return { kind: 'warmUp', data: warmUpData(proposal, tdee) };
    case 'invalid':
      if ('reason' in proposal && proposal.reason === 'customSplit') {
        return {
          kind: 'invalid',
          reason: 'customSplit',
          energyKcal: proposal.energyKcal,
          minimumKcal: proposal.minimumKcal,
          fallback: fallback?.status === 'ok' ? fallback : null,
        };
      }
      return { kind: 'invalid', reason: 'generic' };
    case 'ok':
      if (proposal.adaptiveSuspended === 'lifeStage') return { kind: 'lifeStage', proposal };
      return isWarmUp(proposal)
        ? { kind: 'warmUp', data: warmUpData(proposal, tdee) }
        : { kind: 'ok', proposal };
    default:
      // `ackRequired` only follows a manual target; adaptive mode never reaches it.
      return { kind: 'invalid', reason: 'generic' };
  }
}
