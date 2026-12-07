/**
 * The serving picker (Add Food, B5b library and scan): amount, quick multiples, unit, a live preview, the section, and
 * one primary button, "Add to Lunch". It owns no write: `onSubmit` receives the snapshot and the chosen section.
 *
 * B5b slots: `banner` shows above the fields (scan: "Check the label" or a stale-cache note), and `headingLevel` keeps
 * the heading order of the host page (h2 under the iPhone h1, h3 under the desktop pane's h2).
 */
import { useState, type ReactNode, type SyntheticEvent } from 'react';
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
  /** The level of the food-name heading, one below the host page's title. Default 3. */
  readonly headingLevel?: 2 | 3;
  /** Shown between the food's name and the amount fields (B5b scan and library notes). */
  readonly banner?: ReactNode;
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
  headingLevel = 3,
  banner,
  onSubmit,
  onCancel,
}: ServingPickerProps) {
  const Heading = headingLevel === 2 ? 'h2' : 'h3';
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
          <Heading className="m-0 text-[length:var(--text-lg)] font-semibold break-words text-fg">
            {food.name}
          </Heading>
          <ProvenancePill source={food.source} />
        </div>
        {food.brand ? (
          <p className="text-[length:var(--text-sm)] text-fg-muted">{food.brand}</p>
        ) : null}
      </div>
      {banner}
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
        <Button type="submit" variant="primary" isDisabled={isPending}>
          {`Add to ${where}`}
        </Button>
      </div>
    </form>
  );
}
