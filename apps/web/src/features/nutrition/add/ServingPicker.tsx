/**
 * The serving picker (Add Food, B5b library and scan): amount, quick multiples, unit, a live preview, the section, and
 * one primary button, "Add to Lunch". It owns no write: `onSubmit` receives the snapshot and the chosen section.
 */
import { useState, type SyntheticEvent } from 'react';
import type { LoggableFood, ServingChoice } from '@castiron/core/nutrition';
import type { EnergyUnit, NutritionSnapshot } from '@castiron/core/schema';
import { Button } from '@/ui/Button';
import { Select } from '@/ui/Select';
import { sectionName, type DiarySection } from '../data';
import { ProvenancePill } from '../components/ProvenancePill';
import { ServingFields, useServingDraft } from './ServingFields';

export interface ServingPickerProps {
  readonly food: LoggableFood;
  readonly initial: ServingChoice;
  /** The diary sections; empty in timeline mode, where no section is asked for. */
  readonly sections: readonly DiarySection[];
  readonly sectionId: string | null;
  readonly energyUnit: EnergyUnit;
  readonly numbersLight: boolean;
  readonly locale?: string;
  readonly isPending?: boolean;
  readonly onSubmit: (snapshot: NutritionSnapshot, sectionId: string | null) => void;
  readonly onCancel: () => void;
}

export function ServingPicker({
  food,
  initial,
  sections,
  sectionId,
  energyUnit,
  numbersLight,
  locale,
  isPending = false,
  onSubmit,
  onCancel,
}: ServingPickerProps) {
  const draft = useServingDraft(food, initial, locale);
  const [section, setSection] = useState<string | null>(sectionId ?? sections[0]?.id ?? null);
  const [showErrors, setShowErrors] = useState(false);
  const where = sectionName(sections, section);

  const submit = (event?: SyntheticEvent): void => {
    event?.preventDefault();
    if (!draft.snapshot) {
      setShowErrors(true);
      return;
    }
    onSubmit(draft.snapshot, section);
  };

  return (
    <form className="flex flex-col gap-4" onSubmit={submit} aria-label={`Serving of ${food.name}`}>
      <div className="flex flex-col gap-1">
        <div className="flex flex-wrap items-center gap-2">
          <h3 className="text-[length:var(--text-lg)] font-semibold text-fg">{food.name}</h3>
          <ProvenancePill source={food.source} />
        </div>
        {food.brand ? (
          <p className="text-[length:var(--text-sm)] text-fg-muted">{food.brand}</p>
        ) : null}
      </div>
      <ServingFields
        draft={draft}
        energyUnit={energyUnit}
        numbersLight={numbersLight}
        showErrors={showErrors || draft.qtyText !== ''}
        {...(locale ? { locale } : {})}
      />
      {sections.length > 0 ? (
        <Select
          label="Section"
          options={sections.map((item) => ({ id: item.id, label: item.name }))}
          selectedKey={section}
          onSelectionChange={setSection}
        />
      ) : null}
      <div className="flex flex-wrap justify-end gap-2">
        <Button variant="ghost" onPress={onCancel}>
          Cancel
        </Button>
        <Button type="submit" variant="primary" isPending={isPending}>
          {`Add to ${where}`}
        </Button>
      </div>
    </form>
  );
}
