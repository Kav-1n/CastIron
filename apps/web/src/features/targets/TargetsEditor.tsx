/**
 * The targets editor (TG-1, TG-4, TG-5, TG-6, WB-3, WB-4, WB-6): every control of the Targets screen over one draft,
 * a live preview from `proposeCheckIn`, the safety guards that come from its statuses and ONE Save.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type FocusEvent } from 'react';
import { bmi } from '@castiron/core/body';
import { waterTargetMl, type CheckInInput } from '@castiron/core/nutrition';
import type { SettingsFields, TargetsFields } from '@castiron/core/schema';
import { useSettings } from '@/db';
import { formatEnergy, formatMacro } from '@/lib/format';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { SplitPane } from '@/ui/SplitPane';
import { Checkbox } from '@/ui/Switch';
import { announcePolite, pushToast } from '@/ui/Toast';
import { buildCheckInInput } from './checkInInput';
import {
  ACTIVITY_LEVEL_UNUSED_NOTE,
  BELOW_BMR_NOTICE,
  LOW_BMI_NOTICE,
  READ_ONLY_NOTICE,
  UNDER_18_NOTICE,
  WARNING_COPY,
  WB6_DISCLAIMER,
} from './copy';
import { ProfileFields } from './fields/ProfileFields';
import { assessProfile, profileDraftFromSettings, type ProfileDraft } from './fields/profile';
import {
  applyProfileDraft,
  applyTargetsDraft,
  customSplitWarningKcal,
  proposeForSave,
  targetGuards,
  type TargetsDraft,
  targetsDraftFrom,
} from './proposal';
import { saveTargets, UnsafeTargetsError, type UnsafeReason } from './save';
import {
  DEFAULT_CUSTOM,
  MacrosSection,
  ManualSection,
  defaultFiberG,
  manualInputsFrom,
  manualTargetsFrom,
  proteinBasis,
  type CustomInputs,
  type ManualInputs,
} from './sections/ManualMacroSections';
import { GoalSection, INCOMPLETE_PROFILE_NOTICE, ModeSection } from './sections/ModeGoalSections';
import { ScheduleSection, WaterSection } from './sections/ScheduleSections';
import { lifeStageIncrementKcal } from './fields/lifeStage';
import { TargetsPreview, type TargetsPreviewMath } from './TargetsPreview';
import { userFloorKcal } from './wellbeing/floor';
import { useNumbersLight } from './wellbeing/useNumbersLight';

/** Everything the loader read once, so the draft starts from stored data and never from defaults. */
export interface LoadedTargets {
  readonly base: CheckInInput;
  readonly targets: TargetsFields;
  readonly settings: SettingsFields;
  /** A newer-version record: shown, never written. */
  readonly readOnly: boolean;
  readonly hasTrendWeight: boolean;
  readonly hasBodyFat: boolean;
}

export { LOW_BMI_NOTICE, READ_ONLY_NOTICE, WB6_DISCLAIMER };
export const NUMBERS_LIGHT_TARGETS_NOTICE =
  'Weekly check-ins are paused while Numbers-light is on. Turn it off in Settings to resume.';
export const SAVE_FAILED_NOTICE = "Targets couldn't be saved. Your changes are kept, so try again.";
const INVALID_NOTICE =
  "Castiron couldn't compute targets from your current data. Check your details above.";
const MANUAL_INVALID_NOTICE =
  'Enter energy, protein, carbs, fat and fiber as numbers of 0 or more to save manual targets.';
const CUSTOM_INVALID_NOTICE = 'Enter protein and fat for your custom split, or choose a preset.';
const FIELDS_INVALID_NOTICE = 'Fix the highlighted fields to save your targets.';
const K22_NOTICE =
  "Your custom split doesn't fit your current energy target, so Castiron is using Balanced for now.";
export const BELOW_FLOOR_ACK_LABEL = 'I understand and want to use this target';
/** The below-floor warning without its figure, for Numbers-light (WB-2: no energy number is shown). */
const BELOW_FLOOR_NUMBERS_LIGHT_NOTICE =
  'This target is lower than the general safe floor. Very low energy targets carry health risks and should only be used under clinician supervision.';
const UNSAFE_COPY: Readonly<Record<UnsafeReason, string>> = {
  adultTargetsOnly: UNDER_18_NOTICE,
  invalidTargets: INVALID_NOTICE,
  belowMinimum:
    'This target is below the safe minimum, so Castiron didn’t save it. Raise it to save.',
  lifeStage:
    'While pregnant or breastfeeding, energy targets can’t go below the formula estimate, so Castiron didn’t save this. Raise your energy target to save.',
  adaptiveOnly: 'Keeping your current targets only works in Adaptive mode.',
};

/**
 * The draft after the guards: under 18 is Off, pregnancy or lactation is Maintain, Numbers-light is Maintain (the mode
 * hides the weekly rate and goal weight, WB-2), a directional mode never tracks. Nothing stored is rewritten until Save.
 */
function normalize(
  draft: TargetsDraft,
  under18: boolean,
  lifeStage: boolean,
  numbersLight: boolean,
): TargetsDraft {
  if (under18 || draft.mode === 'off') return { ...draft, mode: 'off', goal: 'track' };
  let goal = draft.goal === 'track' ? 'maintain' : draft.goal;
  if (lifeStage || numbersLight) goal = 'maintain';
  return { ...draft, goal };
}

function customFrom(macros: TargetsDraft['macros']): CustomInputs {
  return macros.custom == null
    ? { ...DEFAULT_CUSTOM }
    : { proteinGPerKg: macros.custom.proteinGPerKg, fatPct: macros.custom.fatPct };
}

export interface TargetsEditorProps {
  readonly loaded: LoadedTargets;
  readonly today: string;
}

export function TargetsEditor({ loaded, today }: TargetsEditorProps) {
  const { targets, settings: loadedSettings, readOnly, hasTrendWeight, hasBodyFat } = loaded;
  const [base, setBase] = useState(loaded.base);
  const { units } = useSettings();
  const numbersLight = useNumbersLight();
  const detailsSectionRef = useRef<HTMLDivElement>(null);
  const previewSectionRef = useRef<HTMLDivElement>(null);
  const saveButtonRef = useRef<HTMLButtonElement>(null);
  const mobileSummaryRef = useRef<HTMLDivElement>(null);
  const [mobileSummarySticky, setMobileSummarySticky] = useState(true);

  const [initial] = useState(() => ({
    draft: targetsDraftFrom(targets),
    profile: profileDraftFromSettings(loadedSettings.profile),
    manual: manualInputsFrom(targets.manual),
    custom: customFrom(targets.macros),
  }));
  const committed = useRef(initial);
  const weightLogged = useRef(false);
  const fiberTouched = useRef(targets.manual !== null);

  const [draft, setDraft] = useState<TargetsDraft>(initial.draft);
  const [profile, setProfile] = useState<ProfileDraft>(initial.profile);
  const [profileTouched, setProfileTouched] = useState(false);
  const [manualInputs, setManualInputs] = useState<ManualInputs>(initial.manual);
  const [custom, setCustom] = useState<CustomInputs>(initial.custom);
  const [understood, setUnderstood] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saveFailed, setSaveFailed] = useState(false);
  const [unsafeReasons, setUnsafeReasons] = useState<readonly UnsafeReason[]>([]);
  /** Fields whose typed text is empty or invalid, so Save stays off until they are fixed. */
  const [invalidFields, setInvalidFields] = useState<ReadonlySet<'shift' | 'water'>>(new Set());

  // ---- derived: the guards, the effective draft, the live input and the proposal ----
  const profileInput = useMemo(
    () => applyProfileDraft(base, profile, today),
    [base, profile, today],
  );
  const guards = useMemo(() => targetGuards(profileInput), [profileInput]);
  const assessment = assessProfile(profile, today, { requireWeight: !hasTrendWeight });
  const customValue = useMemo(
    () =>
      custom.proteinGPerKg !== null && custom.fatPct !== null
        ? { proteinGPerKg: custom.proteinGPerKg, fatPct: custom.fatPct }
        : null,
    [custom],
  );
  const finalDraft = useMemo<TargetsDraft>(() => {
    const effective = normalize(draft, guards.under18, guards.lifeStage, numbersLight);
    const manual = effective.mode === 'manual' ? manualTargetsFrom(manualInputs) : effective.manual;
    const macros: TargetsDraft['macros'] =
      effective.macros.preset === 'custom'
        ? { ...effective.macros, custom: customValue }
        : effective.macros;
    return { ...effective, manual, macros };
  }, [draft, guards.under18, guards.lifeStage, numbersLight, manualInputs, customValue]);
  const input = useMemo(
    () => applyTargetsDraft(profileInput, finalDraft),
    [profileInput, finalDraft],
  );
  const { proposal, fellBackToBalanced } = useMemo(() => proposeForSave(input), [input]);
  const previewTargets = proposal.status === 'ok' ? proposal.targets : null;

  const floorKcal = userFloorKcal({ profile: { equationSex: profile.equationSex } });
  const isDisabled = readOnly || saving;
  const directionalMode = finalDraft.mode === 'adaptive' || finalDraft.mode === 'static';
  const activityUnused = finalDraft.mode === 'static' && finalDraft.staticExercise === 'addBack50';
  const profileComplete = assessment.valid;

  const previewMath: TargetsPreviewMath | null =
    directionalMode && proposal.status === 'ok'
      ? {
          source: proposal.tdee.source,
          equation: proposal.inputs.basal.equation,
          bmrKcal: proposal.inputs.basal.kcal,
          tdeeKcal: proposal.tdee.estimateKcal,
          sdKcal: proposal.tdee.sdKcal,
          goal: proposal.inputs.goal.goal,
          ratePctPerWeek: proposal.inputs.goalResult.ratePctPerWeek,
          goalDeltaKcal: proposal.inputs.goalResult.deltaKcal,
          lifeStageIncrementKcal: lifeStageIncrementKcal(profile.lifeStage),
          macroPreset: proposal.inputs.macroInput?.preset ?? finalDraft.macros.preset,
        }
      : null;

  const focusDetails = useCallback(() => {
    const container = detailsSectionRef.current;
    if (!container) return;
    const reduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (typeof container.scrollIntoView === 'function') {
      container.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    }
    const target =
      document.getElementById('targets-birth-year') ??
      document.getElementById('targets-height') ??
      document.getElementById('targets-height-ft') ??
      container.querySelector<HTMLElement>('input, button, select');
    target?.focus();
  }, []);

  useEffect(() => {
    const el = mobileSummaryRef.current;
    if (!el || typeof window === 'undefined') return undefined;
    const root = document.documentElement;
    const previousScrollPaddingTop = root.style.scrollPaddingTop;

    const updateSticky = () => {
      const height = el.getBoundingClientRect().height;
      // Drop sticky when the bar would take more than 20% of a short/zoomed viewport (WCAG 2.4.11).
      const maxStickyHeight = Math.floor(window.innerHeight * 0.2);
      const shouldStick = height > 0 && height <= maxStickyHeight;
      setMobileSummarySticky((current) => (current === shouldStick ? current : shouldStick));
      // Keep focused fields (Tab, Shift+Tab, programmatic focus, scrollIntoView) clear of the sticky bar (WCAG 2.4.11).
      root.style.scrollPaddingTop = shouldStick
        ? `${String(Math.ceil(height) + 16)}px`
        : previousScrollPaddingTop;
    };

    updateSticky();
    const observer =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(updateSticky);
    observer?.observe(el);
    window.addEventListener('resize', updateSticky);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', updateSticky);
      root.style.scrollPaddingTop = previousScrollPaddingTop;
    };
  }, []);

  const ensureFocusedVisible = useCallback((event: FocusEvent<HTMLDivElement>) => {
    const target = event.target as HTMLElement | null;
    if (!target || typeof window === 'undefined') return;
    const adjust = () => {
      if (document.activeElement !== target) return;
      const bar = mobileSummaryRef.current;
      const isSticky = bar !== null && getComputedStyle(bar).position === 'sticky';
      const visible =
        target instanceof HTMLInputElement &&
        (target.type === 'radio' || target.type === 'checkbox')
          ? (target.closest('label') ?? target)
          : target;
      const rect = visible.getBoundingClientRect();
      const clearance = isSticky ? bar.getBoundingClientRect().bottom + 12 : 0;
      if (rect.top < clearance) {
        window.scrollBy({ top: rect.top - (isSticky ? clearance : 12), behavior: 'auto' });
      }
    };
    adjust();
    window.requestAnimationFrame(adjust);
  }, []);

  const focusPreview = useCallback(() => {
    const saveButton = saveButtonRef.current;
    const container = previewSectionRef.current;
    const reduced =
      typeof window !== 'undefined' &&
      typeof window.matchMedia === 'function' &&
      window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (saveButton && !saveButton.disabled) {
      saveButton.focus({ preventScroll: true });
      if (typeof saveButton.scrollIntoView === 'function') {
        saveButton.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'center' });
      }
      return;
    }
    if (!container) return;
    if (typeof container.scrollIntoView === 'function') {
      container.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
    }
    const target = container.querySelector<HTMLElement>(
      'button:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])',
    );
    target?.focus({ preventScroll: true });
  }, []);

  // ---- messages ----
  const blockers: string[] = [];
  const warnings: string[] = [];
  let goalWeightError: string | undefined;
  const belowFloor =
    finalDraft.mode === 'manual' &&
    manualInputs.energyKcal !== null &&
    manualInputs.energyKcal < floorKcal;
  if (assessment.under13) blockers.push('Castiron is designed for people aged 13 and older.');
  const shiftInvalid = invalidFields.has('shift') && finalDraft.trainingDayShift.enabled;
  const waterInvalid = invalidFields.has('water') && finalDraft.waterMl !== null;
  if (shiftInvalid || waterInvalid) blockers.push(FIELDS_INVALID_NOTICE);
  if (finalDraft.mode !== 'off') {
    if (
      finalDraft.macros.preset === 'custom' &&
      customValue === null &&
      finalDraft.mode !== 'manual'
    ) {
      blockers.push(CUSTOM_INVALID_NOTICE);
    } else if (directionalMode && !profileComplete) {
      blockers.push(INCOMPLETE_PROFILE_NOTICE);
    } else if (proposal.status === 'lifeStage') {
      blockers.push(
        numbersLight || !('minimumKcal' in proposal) || typeof proposal.minimumKcal !== 'number'
          ? 'While pregnant or breastfeeding, energy targets can’t go below the formula estimate. Raise your energy target to save.'
          : `While pregnant or breastfeeding, energy targets can’t go below ${formatEnergy(proposal.minimumKcal, units.energy)} a day. Raise your energy target to save.`,
      );
    } else if (proposal.status === 'lowBmi') {
      goalWeightError = LOW_BMI_NOTICE;
      blockers.push(LOW_BMI_NOTICE);
    } else if (proposal.status === 'ackRequired') {
      blockers.push(
        numbersLight
          ? 'Confirm the target below to save it.'
          : `Confirm that you want a target below ${formatEnergy(floorKcal, units.energy)} a day, or keep the safe floor.`,
      );
    } else if (proposal.status === 'invalid') {
      const reason = 'reason' in proposal ? proposal.reason : 'manualTargets';
      blockers.push(
        finalDraft.mode === 'manual' && reason === 'manualTargets'
          ? MANUAL_INVALID_NOTICE
          : INVALID_NOTICE,
      );
    } else if (proposal.status !== 'ok') {
      blockers.push(INVALID_NOTICE);
    } else {
      for (const warning of proposal.warnings) warnings.push(WARNING_COPY[warning]);
      if (proposal.belowBmr) warnings.push(BELOW_BMR_NOTICE);
    }
  }

  const fitMinimumKcal =
    finalDraft.mode !== 'off' && finalDraft.macros.preset === 'custom' && customValue !== null
      ? customSplitWarningKcal(input, proposal)
      : null;
  const fitWarning =
    fitMinimumKcal === null
      ? null
      : numbersLight
        ? "This split doesn't fit your energy target. Lower protein or fat, or choose a preset."
        : `This split needs at least ${formatEnergy(fitMinimumKcal, units.energy)}/day. Lower protein or fat, or choose a preset.`;

  // ---- handlers ----
  const patchDraft = useCallback((patch: Partial<TargetsDraft>) => {
    setDraft((current) => ({ ...current, ...patch }));
    setSaveFailed(false);
  }, []);

  const onMode = (mode: TargetsDraft['mode']) => {
    setDraft((current) => ({
      ...current,
      mode,
      goal: mode === 'off' ? current.goal : current.goal === 'track' ? 'maintain' : current.goal,
      belowFloorAck: mode === 'manual' ? current.belowFloorAck : false,
    }));
    if (mode === 'manual' && manualInputs.energyKcal === null && previewTargets !== null) {
      setManualInputs({
        energyKcal: previewTargets.energyKcal,
        proteinG: previewTargets.proteinG,
        carbsG: previewTargets.carbsG,
        fatG: previewTargets.fatG,
        fiberG: previewTargets.fiberG,
      });
    }
    setSaveFailed(false);
  };

  const onManual = (patch: Partial<ManualInputs>) => {
    setManualInputs((current) => {
      const next = { ...current, ...patch };
      if ('energyKcal' in patch && !fiberTouched.current && next.energyKcal !== null) {
        next.fiberG = defaultFiberG(next.energyKcal);
      }
      return next;
    });
    if ('fiberG' in patch) fiberTouched.current = true;
    if ('energyKcal' in patch) {
      setUnderstood(false);
      patchDraft({ belowFloorAck: false });
    }
    setSaveFailed(false);
  };

  const onProfile = (next: ProfileDraft) => {
    setProfile(next);
    setProfileTouched(true);
    setSaveFailed(false);
  };

  const defaultWaterMl = waterTargetMl({
    equationSex: profile.equationSex ?? 'neither',
    lifeStage: profile.lifeStage,
    trainingHours: 0,
  });

  const restore = (state: typeof initial) => {
    setDraft(state.draft);
    setProfile(state.profile);
    setManualInputs(state.manual);
    setCustom(state.custom);
    setProfileTouched(false);
    setUnderstood(false);
    setUnsafeReasons([]);
    setInvalidFields(new Set());
  };

  const onFieldInvalid = (field: 'shift' | 'water', invalid: boolean) => {
    setInvalidFields((current) => {
      if (current.has(field) === invalid) return current;
      const next = new Set(current);
      if (invalid) next.add(field);
      else next.delete(field);
      return next;
    });
    setSaveFailed(false);
  };

  /** After a write the stored check-ins changed, so the next save must start from them (its previous targets). */
  const refreshBase = async () => {
    try {
      setBase(await buildCheckInInput(today));
    } catch {
      // Keep the last base: the write itself succeeded, and a later save re-reads the stored targets anyway.
    }
  };

  const onSave = async () => {
    if (readOnly || blockers.length > 0 || saving) return;
    setSaving(true);
    setSaveFailed(false);
    setUnsafeReasons([]);
    const previous = committed.current;
    const logWeight =
      profileTouched && !hasTrendWeight && !weightLogged.current ? profile.weightKg : null;
    try {
      const result = await saveTargets({
        draft: finalDraft,
        input,
        profile: profileTouched ? profile : null,
        weightKg: logWeight,
        today,
      });
      committed.current = { draft: finalDraft, profile, manual: manualInputs, custom };
      if (logWeight !== null) weightLogged.current = true;
      setProfileTouched(false);
      await refreshBase();
      pushToast({
        message: 'Targets updated',
        variant: 'undo',
        durationMs: 8000,
        action: {
          label: 'Undo',
          onAction: () => {
            void result.undo().then(() => {
              committed.current = previous;
              if (logWeight !== null) weightLogged.current = false;
              restore(previous);
              void refreshBase();
              announcePolite('Targets restored');
            });
          },
        },
      });
      announcePolite('Targets updated');
    } catch (error) {
      if (error instanceof UnsafeTargetsError) {
        // The core refused: nothing was written. Say why instead of offering a retry that cannot work.
        setUnsafeReasons(error.reasons);
      } else {
        // Any failed write (a record over the sync limit included) keeps the draft and offers a retry.
        setSaveFailed(true);
      }
    } finally {
      setSaving(false);
    }
  };

  const trendWeightKg = profileInput.trendWeightKg;
  const bmiValue = bmi(profileInput.profile.weightKg, profileInput.profile.heightCm) ?? 0;
  const basis = proteinBasis({
    leanMassMode: finalDraft.macros.leanMassMode,
    bodyFatPct: profileInput.profile.bodyFatPct ?? null,
    bmi: bmiValue,
  });
  const showGoal = guards.under18 || finalDraft.mode !== 'off';
  const showMacros = directionalMode;
  const volumeUnit = units.volume === 'floz' ? 'floz' : 'ml';
  const gramsLabel = (grams: number) => formatMacro(grams);
  const sectionProps = { draft: finalDraft, onDraft: patchDraft, isDisabled, numbersLight };
  const emptyPreview =
    guards.under18 || finalDraft.mode === 'off'
      ? 'Tracking only. Hides target and remaining bars across Today and Diary.'
      : 'Targets appear here once your details are complete.';

  const form = (
    <div className="flex flex-col gap-4" onFocusCapture={ensureFocusedVisible}>
      {readOnly ? <Banner variant="readonly">{READ_ONLY_NOTICE}</Banner> : null}
      {numbersLight ? <Banner variant="info">{NUMBERS_LIGHT_TARGETS_NOTICE}</Banner> : null}
      <Card title="Target mode">
        <ModeSection
          {...sectionProps}
          guards={guards}
          profileComplete={profileComplete}
          onMode={onMode}
        />
      </Card>
      {showGoal ? (
        <Card title="Goal">
          <GoalSection
            {...sectionProps}
            guards={guards}
            massUnit={units.mass}
            trendWeightKg={trendWeightKg}
            {...(goalWeightError === undefined ? {} : { goalWeightError })}
          />
        </Card>
      ) : null}
      {finalDraft.mode === 'manual' ? (
        <Card title="Manual targets">
          <ManualSection
            inputs={manualInputs}
            onChange={onManual}
            energyUnit={units.energy}
            isDisabled={isDisabled}
            numbersLight={numbersLight}
          />
          {belowFloor ? (
            <Banner
              variant="warning"
              actions={
                finalDraft.belowFloorAck ? null : (
                  <>
                    <Button
                      variant="secondary"
                      isDisabled={isDisabled || !understood}
                      onPress={() => {
                        patchDraft({ belowFloorAck: true });
                      }}
                    >
                      Use this target
                    </Button>
                    <Button
                      variant="ghost"
                      isDisabled={isDisabled}
                      onPress={() => {
                        setUnderstood(false);
                        onManual({ energyKcal: floorKcal });
                      }}
                    >
                      Keep safe floor
                    </Button>
                  </>
                )
              }
            >
              <div className="flex flex-col gap-2">
                <p>
                  {numbersLight
                    ? BELOW_FLOOR_NUMBERS_LIGHT_NOTICE
                    : `This target is below the general floor of ${formatEnergy(floorKcal, units.energy)}/day. Very low energy targets carry health risks and should only be used under clinician supervision.`}
                </p>
                {finalDraft.belowFloorAck ? null : (
                  <Checkbox
                    isSelected={understood}
                    isDisabled={isDisabled}
                    onChange={setUnderstood}
                  >
                    {BELOW_FLOOR_ACK_LABEL}
                  </Checkbox>
                )}
              </div>
            </Banner>
          ) : null}
        </Card>
      ) : null}
      {showMacros ? (
        <Card title="Macros">
          <MacrosSection
            {...sectionProps}
            hasBodyFat={hasBodyFat}
            basis={basis}
            custom={custom}
            onCustom={(next) => {
              setCustom((current) => ({ ...current, ...next }));
              setSaveFailed(false);
            }}
            grams={previewTargets}
            gramsLabel={gramsLabel}
            fitWarning={fitWarning}
            onPreset={(preset) => {
              patchDraft({ macros: { ...draft.macros, preset } });
            }}
          />
        </Card>
      ) : null}
      <Card title="Schedule">
        <ScheduleSection
          {...sectionProps}
          canShift={finalDraft.mode !== 'off'}
          onInvalid={onFieldInvalid}
        />
      </Card>
      <Card title="Water">
        <WaterSection
          waterMl={finalDraft.waterMl}
          defaultMl={defaultWaterMl ?? 0}
          volumeUnit={volumeUnit}
          isDisabled={isDisabled}
          onInvalid={onFieldInvalid}
          onChange={(ml) => {
            patchDraft({ waterMl: ml });
          }}
        />
      </Card>
      <div ref={detailsSectionRef}>
        <Card title="Your details">
          <ProfileFields
            value={profile}
            onChange={onProfile}
            units={{ mass: units.mass, length: units.length, energy: units.energy }}
            today={today}
            numbersLight={numbersLight}
            showWeight={!hasTrendWeight}
            showLifeStage={false}
            isDisabled={isDisabled}
            idPrefix="targets"
            {...(activityUnused ? { activityDescription: ACTIVITY_LEVEL_UNUSED_NOTE } : {})}
          />
        </Card>
      </div>
    </div>
  );

  const preview = (
    <div ref={previewSectionRef}>
      <Card title="Your targets">
        <div className="flex flex-col gap-3">
          {fellBackToBalanced ? (
            <Banner
              variant="info"
              actions={
                <Button
                  variant="secondary"
                  onPress={() => {
                    document.getElementById('targets-custom-protein')?.focus();
                  }}
                >
                  Edit split
                </Button>
              }
            >
              {K22_NOTICE}
            </Banner>
          ) : null}
          <TargetsPreview
            targets={previewTargets}
            energyUnit={units.energy}
            numbersLight={numbersLight}
            emptyText={emptyPreview}
            math={previewMath}
          />
          {blockers.map((text) => (
            <Banner
              key={text}
              variant="warning"
              {...(text === INCOMPLETE_PROFILE_NOTICE
                ? {
                    actions: (
                      <Button variant="secondary" size="sm" onPress={focusDetails}>
                        Complete details
                      </Button>
                    ),
                  }
                : {})}
            >
              {text}
            </Banner>
          ))}
          {warnings.map((text) => (
            <p key={text} className="m-0 text-[length:var(--text-sm)] text-warning-text">
              {text}
            </p>
          ))}
          {unsafeReasons.length > 0 ? (
            <Banner variant="danger">
              <ul className="m-0 flex list-none flex-col gap-1 p-0">
                {unsafeReasons.map((reason) => (
                  <li key={reason}>{UNSAFE_COPY[reason]}</li>
                ))}
              </ul>
            </Banner>
          ) : null}
          {saveFailed ? (
            <Banner
              variant="danger"
              actions={
                <Button
                  variant="secondary"
                  onPress={() => {
                    void onSave();
                  }}
                >
                  Try again
                </Button>
              }
            >
              {SAVE_FAILED_NOTICE}
            </Banner>
          ) : null}
          <Button
            ref={saveButtonRef}
            variant="primary"
            size="lg"
            isDisabled={isDisabled || blockers.length > 0}
            onPress={() => {
              void onSave();
            }}
          >
            {saving ? 'Saving…' : 'Save targets'}
          </Button>
          <p className="m-0 text-[length:var(--text-xs)] text-fg-muted">{WB6_DISCLAIMER}</p>
        </div>
      </Card>
    </div>
  );

  const mobileSummary = (
    <div
      ref={mobileSummaryRef}
      data-testid="targets-mobile-summary"
      data-sticky={mobileSummarySticky ? 'true' : 'false'}
      className={`${mobileSummarySticky ? 'sticky top-0 z-[var(--z-sticky)]' : 'static'} w-full @container rounded-[var(--radius-md)] border border-line-subtle bg-surface-raised px-3 py-2 shadow-[var(--shadow-sm)] lg:hidden`}
    >
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1.5">
        <div className="min-w-[min(8rem,100%)] flex-1" aria-hidden="true">
          <p className="m-0 hidden text-[length:var(--text-xs)] font-semibold text-fg-muted @[18rem]:block">
            Proposed targets
          </p>
          {previewTargets !== null ? (
            <div className="flex min-w-0 flex-col gap-0.5 tabular-nums">
              {numbersLight ? null : (
                <span className="truncate whitespace-nowrap text-[length:var(--text-base)] font-semibold text-fg">
                  {formatEnergy(previewTargets.energyKcal, units.energy)}
                </span>
              )}
              <span
                className={
                  numbersLight
                    ? 'truncate whitespace-nowrap text-[length:var(--text-sm)] font-medium text-fg'
                    : 'hidden truncate whitespace-nowrap text-[length:var(--text-xs)] text-fg-muted @[18rem]:block'
                }
              >
                P {formatMacro(previewTargets.proteinG)} · C {formatMacro(previewTargets.carbsG)} ·
                F {formatMacro(previewTargets.fatG)}
                {numbersLight ? ` · Fiber ${formatMacro(previewTargets.fiberG)}` : ''}
              </span>
            </div>
          ) : (
            <p className="m-0 truncate whitespace-nowrap text-[length:var(--text-sm)] font-medium text-fg">
              {guards.under18 || finalDraft.mode === 'off'
                ? 'Targets off'
                : 'Complete details to calculate'}
            </p>
          )}
        </div>
        <Button
          variant="secondary"
          size="sm"
          onPress={focusPreview}
          className="shrink-0 whitespace-nowrap"
        >
          Review &amp; save
        </Button>
      </div>
    </div>
  );

  return (
    <div className="flex flex-col gap-4">
      {mobileSummary}
      <SplitPane primary={form} secondary={preview} />
    </div>
  );
}
