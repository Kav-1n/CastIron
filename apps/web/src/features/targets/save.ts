/**
 * Save for the targets editor (TG-1, TG-4): ONE `putMany` of the targets (a full put), the check-in and, when the
 * "Your details" answers changed, the settings and a first weight row. Undo is one `putMany` that restores the
 * previous values and removes what the save added.
 */
import { decideCheckIn, type CheckInInput } from '@castiron/core/nutrition';
import { SINGLETON_IDS, type SettingsFields, type TargetsFields } from '@castiron/core/schema';
import { getSettings, getTargets, putMany, type WriteOp } from '@/db';
import { birthYearMonth, type ProfileDraft } from './fields/profile';
import { mergeDraftIntoTargets, proposeForSave, type TargetsDraft } from './proposal';

export interface SaveTargetsArgs {
  readonly draft: TargetsDraft;
  /** The live input (stored data, the draft and the profile answers overlaid); `goalChange` is set by the overlay. */
  readonly input: CheckInInput;
  /** The profile answers to write, or `null` when the user did not change them. */
  readonly profile: ProfileDraft | null;
  /** A weight to log as the first weigh-in (only when there was none), canonical kg. */
  readonly weightKg: number | null;
  readonly today: string;
  /** Test seam; defaults to `Date.now`. */
  readonly now?: () => number;
}

export interface SaveTargetsResult {
  /** The check-in the save wrote, `null` for mode Off or when the proposal wrote none. */
  readonly checkInId: string | null;
  /** Restores the previous values in one `putMany`. */
  readonly undo: () => Promise<void>;
}

/** The settings with the profile answers of `draft` written over the current ones. */
export function settingsWithProfile(current: SettingsFields, draft: ProfileDraft): SettingsFields {
  return {
    ...current,
    profile: {
      ...current.profile,
      equationSex: draft.equationSex,
      birthYearMonth: birthYearMonth(draft),
      heightCm: draft.heightCm,
      activityPal: draft.activityPal,
    },
  };
}

export async function saveTargets(args: SaveTargetsArgs): Promise<SaveTargetsResult> {
  const { draft, input, profile, weightKg, today } = args;
  const now = (args.now ?? Date.now)();
  const [currentTargets, currentSettings] = await Promise.all([getTargets(), getSettings()]);

  const merged: TargetsFields = mergeDraftIntoTargets(currentTargets, draft);
  const ops: WriteOp[] = [
    { op: 'put', table: 'targets', record: { ...merged, id: SINGLETON_IDS.targets } },
  ];
  const undoOps: WriteOp[] = [
    { op: 'put', table: 'targets', record: { ...currentTargets, id: SINGLETON_IDS.targets } },
  ];

  let checkInId: string | null = null;
  if (draft.mode !== 'off') {
    const { proposal } = proposeForSave(input);
    const decision = decideCheckIn(proposal, 'accept');
    if (decision !== null && decision.status === 'ok') {
      const { effectiveFrom, kind, goal, targets, tdee, inputs } = decision;
      checkInId = crypto.randomUUID();
      ops.push({
        op: 'put',
        table: 'checkIns',
        record: {
          id: checkInId,
          effectiveFrom,
          kind,
          goal,
          targets: { ...targets },
          tdee: { ...tdee },
          inputs,
          note: '',
        },
      });
      undoOps.push({ op: 'remove', table: 'checkIns', id: checkInId });
    }
  }

  if (profile !== null) {
    ops.push({
      op: 'put',
      table: 'settings',
      record: { ...settingsWithProfile(currentSettings, profile), id: SINGLETON_IDS.settings },
    });
    undoOps.push({
      op: 'put',
      table: 'settings',
      record: { ...currentSettings, id: SINGLETON_IDS.settings },
    });
  }

  if (weightKg !== null) {
    const id = crypto.randomUUID();
    ops.push({
      op: 'put',
      table: 'bodyMetrics',
      record: {
        id,
        kind: 'weight',
        day: today,
        loggedAt: now,
        measure: { value: weightKg, unit: 'kg' },
        note: '',
        excludeFromTrend: false,
      },
    });
    undoOps.push({ op: 'remove', table: 'bodyMetrics', id });
  }

  await putMany(ops);
  return {
    checkInId,
    undo: async () => {
      await putMany(undoOps);
    },
  };
}
