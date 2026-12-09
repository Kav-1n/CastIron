/**
 * The onboarding finish (ON-2, TG-1): the plan the summary shows and the ONE `putMany` that writes it.
 *
 * Plan: a proposal from the stored data overlaid with the draft (the `initial` check-in kind; a re-run passes
 * `goalChange` and the previous values). Finish: one settings put (merged over the current record), one targets put
 * (merged over the current record), one weight row, one check-in when the proposal is ok, and every slot's ops.
 * Any thrown error aborts before anything is written.
 */
import { decideCheckIn, waterTargetMl, type CheckInProposal } from '@castiron/core/nutrition';
import { SINGLETON_IDS, type SettingsFields, type TargetsFields } from '@castiron/core/schema';
import { getDayTargets, getSettings, getTargets, putMany, type WriteOp } from '@/db';
import { assessProfile, loadTargetsKit } from '@/features/targets';
import { todayDay, weekdayOf } from '@/lib/dates';
import { wantsTargets, type OnboardingDraft } from './draft';
import { goalRestriction, shownGoal } from './goal';
import { onboardingSteps, type OnboardingStepSlot } from './slots';
import { visibleSteps } from './stepList';

export const SETUP_FAILED_NOTICE = "Setup couldn't be saved. Your answers are kept, so try again.";

export interface OnboardingPlan {
  readonly settings: SettingsFields;
  readonly targets: TargetsFields;
  /** `null` when the draft asks for no targets (skipped profile or goal, or "Just track"). */
  readonly proposal: CheckInProposal | null;
  readonly mode: TargetsFields['mode'];
  readonly goal: TargetsFields['goal'];
  readonly waterMl: number | null;
  /** The setup has run before and a check-in exists for today. */
  readonly rerun: boolean;
  readonly today: string;
}

/** Reads the stored data and works out what a finish would write. Writes nothing. */
export async function planOnboarding(
  draft: OnboardingDraft,
  today: string = todayDay(),
): Promise<OnboardingPlan> {
  const [settings, targets] = await Promise.all([getSettings(), getTargets()]);
  const dayTargets = settings.onboardingCompletedAt === null ? null : await getDayTargets(today);
  const rerun = dayTargets !== null;

  let proposal: CheckInProposal | null = null;
  // The effective goal: a draft that became restricted after Lose or Gain was picked means Maintain.
  const restriction = goalRestriction(draft, today);
  const effectiveGoal = shownGoal(draft, today);
  const showGoalWeight = restriction === null && effectiveGoal !== 'track';
  const effectiveGoalWeightKg = showGoalWeight ? draft.goalWeightKg : null;
  const effectiveMacroPreset = restriction === 'under18' ? 'balanced' : draft.macroPreset;
  const assessment = assessProfile(draft.profile, today);
  const macros = { preset: effectiveMacroPreset, custom: null, leanMassMode: false } as const;
  const profileReadyForProposal = assessment.valid || assessment.under18 || assessment.under13;
  if (wantsTargets(draft) && profileReadyForProposal) {
    const kit = await loadTargetsKit();
    const base = await kit.buildCheckInInput(today);
    const overlaid = kit.applyProfileDraft(base, draft.profile, today, { useDraftWeight: true });
    const goal = effectiveGoal;
    const input = {
      ...overlaid,
      mode: 'adaptive' as const,
      goal,
      ratePctPerWeek: draft.ratePctPerWeek,
      goalWeightKg: effectiveGoalWeightKg,
      macros,
      belowFloorAck: false,
      manual: null,
      ...(rerun
        ? {
            goalChange: true,
            previousTdee: dayTargets.checkIn.tdee,
            previousTargets: dayTargets.base,
          }
        : { goalChange: false, previousTdee: null, previousTargets: null }),
    };
    proposal = kit.proposeForSave(input).proposal;
  }

  const on = proposal?.status === 'ok';
  const mode = on ? 'adaptive' : 'off';
  const goal = on ? effectiveGoal : 'track';
  const waterMl = on
    ? waterTargetMl({
        equationSex: draft.profile.equationSex ?? 'neither',
        lifeStage: draft.profile.lifeStage,
        trainingHours: 0,
      })
    : null;
  return { settings, targets, proposal, mode, goal, waterMl, rerun, today };
}

export interface FinishOptions {
  /** Test seams. */
  readonly now?: () => number;
  readonly slots?: readonly OnboardingStepSlot[];
}

/** Active slots for this draft's focus: drops hidden steps (e.g. `program` under `nutrition` focus). */
function activeSlotsForDraft(
  draft: OnboardingDraft,
  slots: readonly OnboardingStepSlot[],
): readonly OnboardingStepSlot[] {
  const visible = new Set<string>(visibleSteps(slots, draft.focus));
  return slots.filter((slot) => visible.has(slot.id));
}

/** Settings after the slots' patches, in array order. Throws when a patch throws. */
export function settingsWithSlotPatches(
  current: SettingsFields,
  draft: OnboardingDraft,
  slots: readonly OnboardingStepSlot[],
): SettingsFields {
  let merged = current;
  for (const slot of activeSlotsForDraft(draft, slots)) {
    const patch = slot.settingsPatch?.(draft.slots[slot.id], merged);
    if (patch !== undefined) merged = { ...merged, ...patch };
  }
  return merged;
}

async function slotOps(
  draft: OnboardingDraft,
  slots: readonly OnboardingStepSlot[],
): Promise<readonly WriteOp[]> {
  const ops: WriteOp[] = [];
  for (const slot of activeSlotsForDraft(draft, slots)) {
    if (slot.commit === undefined) continue;
    const slotWrites = await slot.commit(draft.slots[slot.id], { units: draft.units });
    for (const op of slotWrites) {
      if (op.table === 'settings' || op.table === 'targets') {
        throw new Error(
          `Onboarding step "${slot.id}" may not write ${op.table}; use settingsPatch.`,
        );
      }
      ops.push(op);
    }
  }
  return ops;
}

/** The settings and targets of "Skip setup" (Welcome): completed, tracking only. */
export async function skipSetup(now: () => number = Date.now): Promise<void> {
  const [settings, targets] = await Promise.all([getSettings(), getTargets()]);
  await putMany([
    {
      op: 'put',
      table: 'settings',
      record: { ...settings, id: SINGLETON_IDS.settings, onboardingCompletedAt: now() },
    },
    {
      op: 'put',
      table: 'targets',
      record: { ...targets, id: SINGLETON_IDS.targets, mode: 'off', goal: 'track' },
    },
  ]);
}

/** Writes the plan in ONE `putMany`. Resolves with the plan that was written. */
export async function finishOnboarding(
  draft: OnboardingDraft,
  options: FinishOptions = {},
): Promise<OnboardingPlan> {
  const now = (options.now ?? Date.now)();
  const slots = options.slots ?? onboardingSteps;
  const plan = await planOnboarding(draft);
  const { today, proposal } = plan;

  // Everything that can throw runs before the single write.
  const patched = settingsWithSlotPatches(plan.settings, draft, slots);
  const extra = await slotOps(draft, slots);
  const kit = await loadTargetsKit();

  const withProfile = draft.skippedProfile
    ? patched
    : kit.settingsWithProfile(patched, draft.profile);
  const settings: SettingsFields = {
    ...withProfile,
    profile: draft.skippedProfile
      ? withProfile.profile
      : { ...withProfile.profile, lifeStage: draft.profile.lifeStage },
    wellbeing: { ...withProfile.wellbeing, numbersLight: draft.numbersLight },
    // The choices the user saw, including the locale defaults of a skipped Units step.
    units: { ...withProfile.units, ...draft.units },
    onboardingCompletedAt: now,
  };

  const restriction = goalRestriction(draft, today);
  const showGoalWeight = restriction === null && plan.goal !== 'track';
  const effectiveGoalWeightKg = showGoalWeight ? draft.goalWeightKg : null;
  const effectiveMacroPreset = restriction === 'under18' ? 'balanced' : draft.macroPreset;

  const targets: TargetsFields =
    plan.mode === 'off'
      ? {
          ...plan.targets,
          mode: 'off',
          goal: 'track',
          goalWeight: effectiveGoalWeightKg === null ? null : plan.targets.goalWeight,
          waterMl: null,
          belowFloorAck: false,
        }
      : {
          ...plan.targets,
          mode: plan.mode,
          goal: plan.goal,
          ratePctPerWeek: draft.ratePctPerWeek,
          goalWeight:
            effectiveGoalWeightKg === null ? null : { value: effectiveGoalWeightKg, unit: 'kg' },
          macros: { preset: effectiveMacroPreset, custom: null, leanMassMode: false },
          checkInWeekday: weekdayOf(today),
          waterMl: plan.waterMl,
          belowFloorAck: false,
        };

  const ops: WriteOp[] = [
    { op: 'put', table: 'settings', record: { ...settings, id: SINGLETON_IDS.settings } },
    { op: 'put', table: 'targets', record: { ...targets, id: SINGLETON_IDS.targets } },
  ];
  if (!draft.skippedProfile && draft.profile.weightKg !== null) {
    ops.push({
      op: 'put',
      table: 'bodyMetrics',
      record: {
        id: crypto.randomUUID(),
        kind: 'weight',
        day: today,
        loggedAt: now,
        measure: { value: draft.profile.weightKg, unit: 'kg' },
        note: '',
        excludeFromTrend: false,
      },
    });
  }
  if (proposal !== null) {
    const decision = decideCheckIn(proposal, 'accept');
    if (decision?.status === 'ok') {
      const { effectiveFrom, kind, goal, targets: dayTargets, tdee, inputs } = decision;
      ops.push({
        op: 'put',
        table: 'checkIns',
        record: {
          id: crypto.randomUUID(),
          effectiveFrom,
          kind,
          goal,
          targets: { ...dayTargets },
          tdee: { ...tdee },
          inputs,
          note: '',
        },
      });
    }
  }
  ops.push(...extra);
  await putMany(ops);
  return plan;
}
