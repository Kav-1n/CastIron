/**
 * Onboarding `program` step component (`ON-3`, PG-8; `screens/onboarding.md` Route 2 step 5).
 *
 * Loaded lazily through `features/onboarding/slots.ts` so zero template or checklist code
 * reaches the initial route bundle.
 */
import { useEffect, useMemo, useRef, useState } from 'react';
import { ChevronDown, ChevronUp } from 'lucide-react';
import type { GymProfile, ProgramTemplate } from '@castiron/core/schema';
import {
  canonicalGym,
  GYM_PRESET_IDS,
  GYM_PRESETS,
  presetOf,
  type GymPresetId,
} from '@castiron/core/training';
import type { OnboardingStepProps } from '@/features/onboarding';
import { Button } from '@/ui/Button';
import { SegmentedControl } from '@/ui/RadioGroup';
import { ToggleButton } from '@/ui/ToggleButton';
import { GymEquipmentChecklist } from '../components/GymEquipmentChecklist';
import { GYM_PRESET_LABELS } from '../copy';
import { useGyms, useSubstitutionLookup } from '../gyms';
import { PG8_PROGRAM_COPY, PROGRAM_COPY } from '../progression/copy';
import {
  evaluateTemplateForGym,
  recommendTemplateForGym,
  type ExperienceLevel,
  type TemplateGymEvaluation,
  type TrainingDaysChoice,
} from './adapt';
import { normalizeOnboardingProgramDraft, type OnboardingProgramDraft } from './onboarding';
import { ORDERED_PROGRAM_TEMPLATES } from './templates';

const EXPERIENCE_OPTIONS: readonly { readonly value: ExperienceLevel; readonly label: string }[] = [
  { value: 'beginner', label: 'New to lifting' },
  { value: 'intermediate', label: 'Intermediate' },
  { value: 'experienced', label: 'Experienced' },
];

const DAYS_OPTIONS: readonly { readonly value: '3' | '4' | '6'; readonly label: string }[] = [
  { value: '3', label: '3' },
  { value: '4', label: '4' },
  { value: '6', label: '6' },
];

export function ProgramOnboardingStep({ value, onChange, setValid }: OnboardingStepProps) {
  const { active: currentActiveGym } = useGyms();
  const lookup = useSubstitutionLookup();
  const [showCustomize, setShowCustomize] = useState(false);

  const draft = useMemo(() => normalizeOnboardingProgramDraft(value), [value]);

  const previewGym = useMemo<GymProfile>(() => {
    const matched = presetOf({ equipment: draft.equipment, apparatus: draft.apparatus });
    const name = matched ? GYM_PRESET_LABELS[matched] : currentActiveGym.name;
    return canonicalGym({
      id: currentActiveGym.id,
      name,
      equipment: [...draft.equipment],
      apparatus: [...draft.apparatus],
    });
  }, [currentActiveGym.id, currentActiveGym.name, draft.apparatus, draft.equipment]);

  const evaluations = useMemo<Record<ProgramTemplate, TemplateGymEvaluation>>(() => {
    return {
      fullBody3: evaluateTemplateForGym('fullBody3', previewGym, lookup),
      upperLower4: evaluateTemplateForGym('upperLower4', previewGym, lookup),
      ppl6: evaluateTemplateForGym('ppl6', previewGym, lookup),
      '531': evaluateTemplateForGym('531', previewGym, lookup),
      gzclp: evaluateTemplateForGym('gzclp', previewGym, lookup),
    };
  }, [lookup, previewGym]);

  const recommendedId = useMemo(
    () => recommendTemplateForGym(draft.experience, draft.daysPerWeek, evaluations),
    [draft.daysPerWeek, draft.experience, evaluations],
  );

  // If the currently stored template becomes disabled by equipment, fall back cleanly to recommendedId.
  const activeTemplateId: ProgramTemplate = evaluations[draft.templateId].offered
    ? draft.templateId
    : recommendedId;

  const isValid = evaluations[activeTemplateId].offered;
  const lastValidRef = useRef<boolean | null>(null);
  useEffect(() => {
    if (lastValidRef.current === isValid) return;
    lastValidRef.current = isValid;
    setValid(isValid);
  }, [isValid, setValid]);

  const emitDraft = (patch: Partial<OnboardingProgramDraft>) => {
    const merged: OnboardingProgramDraft = {
      ...draft,
      ...patch,
    };
    const nextGym: GymProfile = canonicalGym({
      id: currentActiveGym.id,
      name: merged.presetId !== null ? GYM_PRESET_LABELS[merged.presetId] : currentActiveGym.name,
      equipment: [...merged.equipment],
      apparatus: [...merged.apparatus],
    });
    const nextEvals: Record<ProgramTemplate, TemplateGymEvaluation> = {
      fullBody3: evaluateTemplateForGym('fullBody3', nextGym, lookup),
      upperLower4: evaluateTemplateForGym('upperLower4', nextGym, lookup),
      ppl6: evaluateTemplateForGym('ppl6', nextGym, lookup),
      '531': evaluateTemplateForGym('531', nextGym, lookup),
      gzclp: evaluateTemplateForGym('gzclp', nextGym, lookup),
    };
    const autoRec = recommendTemplateForGym(merged.experience, merged.daysPerWeek, nextEvals);
    const chosenTemplate: ProgramTemplate =
      patch.templateId !== undefined
        ? patch.templateId
        : patch.experience !== undefined ||
            patch.daysPerWeek !== undefined ||
            patch.equipment !== undefined ||
            patch.apparatus !== undefined ||
            patch.presetId !== undefined
          ? autoRec
          : nextEvals[merged.templateId].offered
            ? merged.templateId
            : autoRec;

    onChange({
      ...merged,
      templateId: chosenTemplate,
    });
  };

  const handleSelectPreset = (presetId: GymPresetId) => {
    const preset = GYM_PRESETS[presetId];
    emitDraft({
      presetId,
      equipment: [...preset.equipment],
      apparatus: [...preset.apparatus],
    });
  };

  const recommendedEval = evaluations[recommendedId];
  const otherTemplates = ORDERED_PROGRAM_TEMPLATES.filter((t) => t.id !== recommendedId);

  return (
    <div className="flex flex-col gap-5">
      <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
        Tell us your experience, days per week, and equipment. We&apos;ll fit a starter program to
        what you have — you can change or build your own anytime.
      </p>

      {/* Row 1: Experience */}
      <div className="flex flex-col gap-1.5">
        <span className="text-[length:var(--text-sm)] font-medium text-fg">Experience</span>
        <SegmentedControl<ExperienceLevel>
          aria-label="Experience"
          options={EXPERIENCE_OPTIONS}
          value={draft.experience}
          onChange={(experience) => {
            emitDraft({ experience });
          }}
        />
      </div>

      {/* Row 2: Days per week */}
      <div className="flex flex-col gap-1.5">
        <span className="text-[length:var(--text-sm)] font-medium text-fg">Days per week</span>
        <SegmentedControl<'3' | '4' | '6'>
          aria-label="Days per week"
          options={DAYS_OPTIONS}
          value={String(draft.daysPerWeek) as '3' | '4' | '6'}
          onChange={(val) => {
            emitDraft({ daysPerWeek: Number(val) as TrainingDaysChoice });
          }}
        />
      </div>

      {/* Row 3: Equipment presets + Customize equipment disclosure */}
      <div className="flex flex-col gap-2">
        <span className="text-[length:var(--text-sm)] font-medium text-fg">Equipment</span>
        <div role="group" aria-label="Equipment preset" className="flex flex-wrap gap-2">
          {GYM_PRESET_IDS.map((presetId) => (
            <ToggleButton
              key={presetId}
              isSelected={draft.presetId === presetId}
              onChange={() => {
                handleSelectPreset(presetId);
              }}
            >
              {GYM_PRESET_LABELS[presetId]}
            </ToggleButton>
          ))}
        </div>

        <div>
          <Button
            variant="ghost"
            size="sm"
            aria-expanded={showCustomize}
            trailingIcon={
              showCustomize ? (
                <ChevronUp className="h-4 w-4" aria-hidden="true" />
              ) : (
                <ChevronDown className="h-4 w-4" aria-hidden="true" />
              )
            }
            onPress={() => {
              setShowCustomize((prev) => !prev);
            }}
          >
            {PG8_PROGRAM_COPY.customizeEquipment}
          </Button>
        </div>

        {showCustomize ? (
          <div className="rounded-[var(--radius-md)] border border-line-subtle bg-surface-sunken p-3">
            <GymEquipmentChecklist
              value={{ equipment: draft.equipment, apparatus: draft.apparatus }}
              onChange={(next) => {
                const matched = presetOf(next);
                emitDraft({
                  presetId: matched,
                  equipment: next.equipment,
                  apparatus: next.apparatus,
                });
              }}
            />
          </div>
        ) : null}
      </div>

      {/* Recommended template card with swap & left-out preview */}
      <section aria-labelledby="recommended-program-heading" className="flex flex-col gap-2">
        <h2
          id="recommended-program-heading"
          className="m-0 text-[length:var(--text-base)] font-semibold text-fg"
        >
          Recommended for you
        </h2>

        <div
          className={`flex flex-col gap-3 rounded-[var(--radius-lg)] border p-4 transition-colors ${
            activeTemplateId === recommendedId
              ? 'border-accent bg-surface-selected'
              : 'border-line-subtle bg-surface-raised'
          }`}
        >
          <div className="flex flex-wrap items-start justify-between gap-2">
            <div className="flex min-w-[min(12rem,100%)] flex-1 flex-col gap-0.5">
              <span className="text-[length:var(--text-base)] font-semibold text-fg">
                {recommendedEval.spec.name}
              </span>
              <span className="text-[length:var(--text-xs)] text-fg-muted">
                {recommendedEval.spec.daysPerWeek} days/wk ·{' '}
                {recommendedEval.routines.map((r) => r.name).join(' · ')}
              </span>
            </div>
            <Button
              variant={activeTemplateId === recommendedId ? 'soft' : 'secondary'}
              size="sm"
              aria-pressed={activeTemplateId === recommendedId}
              onPress={() => {
                emitDraft({ templateId: recommendedId });
              }}
            >
              {activeTemplateId === recommendedId ? 'Selected' : 'Select'}
            </Button>
          </div>

          <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
            {recommendedEval.spec.summary}
          </p>

          <p className="m-0 text-[length:var(--text-xs)] font-medium text-accent-text">
            {recommendedEval.fitLine}
          </p>

          {recommendedId === '531' ? (
            <p className="m-0 text-[length:var(--text-xs)] text-fg-muted">
              {PROGRAM_COPY.onboardingDefault531Note}
            </p>
          ) : recommendedId === 'gzclp' ? (
            <p className="m-0 text-[length:var(--text-xs)] text-fg-muted">
              {PROGRAM_COPY.onboardingDefaultGzclpNote}
            </p>
          ) : null}

          {recommendedEval.allSwaps.length > 0 ? (
            <div className="flex flex-col gap-1 rounded-[var(--radius-md)] border border-line-subtle bg-surface-sunken p-2.5">
              <span className="text-[length:var(--text-xs)] font-semibold text-fg-muted">
                Swaps for {previewGym.name}
              </span>
              <ul className="m-0 flex list-none flex-col gap-0.5 p-0 text-[length:var(--text-xs)] text-fg">
                {recommendedEval.allSwaps.map((s, i) => (
                  <li key={`${s.slotKey}-${String(i)}`}>
                    {PG8_PROGRAM_COPY.swapPreviewLine(s.fromName, s.toName)}
                  </li>
                ))}
              </ul>
            </div>
          ) : null}

          {recommendedEval.allLeftOutNames.length > 0 ? (
            <p className="m-0 text-[length:var(--text-xs)] text-fg-muted">
              {PG8_PROGRAM_COPY.leftOutList(previewGym.name, recommendedEval.allLeftOutNames)}
            </p>
          ) : null}
        </div>
      </section>

      {/* Other templates */}
      <section aria-labelledby="other-programs-heading" className="flex flex-col gap-2">
        <h2
          id="other-programs-heading"
          className="m-0 text-[length:var(--text-sm)] font-semibold text-fg-muted"
        >
          Other starter programs
        </h2>

        <div className="flex flex-col gap-2">
          {otherTemplates.map((spec) => {
            const ev = evaluations[spec.id];
            const selected = activeTemplateId === spec.id;
            return (
              <div
                key={spec.id}
                className={`flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border p-3 ${
                  selected
                    ? 'border-accent bg-surface-selected'
                    : ev.offered
                      ? 'border-line-subtle bg-surface-raised'
                      : 'border-line-subtle bg-surface-sunken'
                }`}
              >
                <div className="flex min-w-[min(12rem,100%)] flex-1 flex-col gap-0.5">
                  <span
                    className={`text-[length:var(--text-sm)] font-semibold ${
                      ev.offered ? 'text-fg' : 'text-fg-disabled'
                    }`}
                  >
                    {spec.name}
                  </span>
                  <span
                    className={`text-[length:var(--text-xs)] ${
                      ev.offered ? 'text-fg-muted' : 'text-fg-disabled'
                    }`}
                  >
                    {spec.daysPerWeek} days/wk · {spec.progressionSummary}
                  </span>
                  <span
                    className={`text-[length:var(--text-xs)] font-medium ${
                      ev.offered ? 'text-accent-text' : 'text-warning-text'
                    }`}
                  >
                    {ev.fitLine}
                  </span>
                  {ev.offered && spec.id === '531' ? (
                    <span className="text-[length:var(--text-xs)] text-fg-muted">
                      {PROGRAM_COPY.onboardingDefault531Note}
                    </span>
                  ) : ev.offered && spec.id === 'gzclp' ? (
                    <span className="text-[length:var(--text-xs)] text-fg-muted">
                      {PROGRAM_COPY.onboardingDefaultGzclpNote}
                    </span>
                  ) : null}
                </div>

                <Button
                  variant={selected ? 'soft' : 'secondary'}
                  size="sm"
                  isDisabled={!ev.offered}
                  aria-pressed={selected}
                  onPress={() => {
                    if (ev.offered) {
                      emitDraft({ templateId: spec.id });
                    }
                  }}
                >
                  {selected ? 'Selected' : 'Select'}
                </Button>
              </div>
            );
          })}
        </div>
      </section>
    </div>
  );
}
