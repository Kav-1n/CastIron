/**
 * Quick add (NU-4): energy and macros without a food. Energy is focused first (Protein in numbers-light, where energy
 * is never shown); Cmd/Ctrl+Enter adds from any field. When only macros are typed, energy is worked out from them and
 * the entry is marked "from macros". A soft warning never blocks: the button becomes "Add as typed".
 *
 * B5c reuses this form for its review step (`initial`, `submitLabel`), so it owns no write.
 */
import { useState, type SyntheticEvent, type KeyboardEvent, type ReactNode } from 'react';
import type { EnergyUnit, NutritionSnapshot } from '@castiron/core/schema';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { Select } from '@/ui/Select';
import { TextField } from '@/ui/TextField';
import { sectionName, type DiarySection } from '../data';
import {
  EMPTY_QUICK_ADD,
  checkQuickAdd,
  derivedHelper,
  type QuickAddDraft,
  type QuickAddField,
} from './quickAdd';

export interface QuickAddSubmit {
  readonly snapshot: NutritionSnapshot;
  readonly energyDerived: boolean;
  readonly sectionId: string | null;
}

export interface QuickAddFormProps {
  readonly sections: readonly DiarySection[];
  readonly sectionId: string | null;
  readonly energyUnit: EnergyUnit;
  readonly numbersLight: boolean;
  readonly locale?: string;
  readonly initial?: QuickAddDraft;
  /** Defaults to "Add to {section}". */
  readonly submitLabel?: string;
  readonly isPending?: boolean;
  /** Resolve true when the entry was saved; the form then clears for the next one. */
  readonly onSubmit: (value: QuickAddSubmit) => Promise<boolean> | boolean;
  readonly onCancel?: () => void;
  readonly autoFocus?: boolean;
  /** `edit` (the entry sheet, B5c's review) words the buttons as Save rather than Add. */
  readonly mode?: 'add' | 'edit';
  /** More fields shown above the buttons, for example the entry sheet's time, day and note. */
  readonly extraFields?: ReactNode;
  /** More buttons at the start of the button row, for example Delete. */
  readonly secondaryActions?: ReactNode;
}

export function energyFieldLabel(unit: EnergyUnit): string {
  return unit === 'kj' ? 'Energy (kJ)' : 'Calories (kcal)';
}

export function QuickAddForm({
  sections,
  sectionId,
  energyUnit,
  numbersLight,
  locale,
  initial = EMPTY_QUICK_ADD,
  submitLabel,
  isPending = false,
  onSubmit,
  onCancel,
  autoFocus = true,
  mode = 'add',
  extraFields,
  secondaryActions,
}: QuickAddFormProps) {
  const [draft, setDraft] = useState<QuickAddDraft>(initial);
  const [section, setSection] = useState<string | null>(sectionId ?? sections[0]?.id ?? null);
  const [submitted, setSubmitted] = useState(false);
  /** The draft the user already saw a warning for; adding it again means "as typed". */
  const [warnedFor, setWarnedFor] = useState<QuickAddDraft | null>(null);
  const options = { energyUnit, numbersLight, ...(locale ? { locale } : {}) };
  const result = checkQuickAdd(draft, options);
  const helper = derivedHelper(draft, options);
  const warningShown = warnedFor === draft && result.ok && result.warningText !== null;
  const errors: Partial<Record<QuickAddField, string>> =
    submitted && !result.ok ? result.fieldErrors : {};
  const formError = submitted && !result.ok ? result.formError : null;

  const set = (field: QuickAddField) => (value: string) => {
    setDraft((current) => ({ ...current, [field]: value }));
  };

  const submit = async (event?: SyntheticEvent): Promise<void> => {
    event?.preventDefault();
    setSubmitted(true);
    if (!result.ok) return;
    if (result.warningText !== null && warnedFor !== draft) {
      setWarnedFor(draft);
      return;
    }
    const saved = await onSubmit({
      snapshot: result.snapshot,
      energyDerived: result.energyDerived,
      sectionId: section,
    });
    if (saved) {
      setDraft(EMPTY_QUICK_ADD);
      setSubmitted(false);
      setWarnedFor(null);
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLFormElement>): void => {
    if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
      event.preventDefault();
      void submit();
    }
  };

  const fieldError = (field: QuickAddField) => {
    const message = errors[field];
    return message ? { isInvalid: true, errorMessage: message } : {};
  };

  return (
    <form
      className="flex flex-col gap-4"
      aria-label="Quick add"
      noValidate
      onSubmit={(event) => {
        void submit(event);
      }}
      onKeyDown={onKeyDown}
    >
      {formError ? (
        <p role="alert" className="text-[length:var(--text-sm)] text-danger-text">
          {formError}
        </p>
      ) : null}
      {numbersLight ? null : (
        <TextField
          label={energyFieldLabel(energyUnit)}
          inputMode="decimal"
          value={draft.energy}
          onChange={set('energy')}
          autoFocus={autoFocus}
          {...(helper ? { description: helper } : {})}
          {...fieldError('energy')}
        />
      )}
      <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-3">
        <TextField
          label="Protein (g)"
          inputMode="decimal"
          value={draft.proteinG}
          onChange={set('proteinG')}
          autoFocus={autoFocus && numbersLight}
          {...fieldError('proteinG')}
        />
        <TextField
          label="Carbs (g)"
          inputMode="decimal"
          value={draft.carbsG}
          onChange={set('carbsG')}
          {...fieldError('carbsG')}
        />
        <TextField
          label="Fat (g)"
          inputMode="decimal"
          value={draft.fatG}
          onChange={set('fatG')}
          {...fieldError('fatG')}
        />
      </div>
      <TextField
        label="Label (optional)"
        description="For example, Office cake"
        value={draft.label}
        onChange={set('label')}
        {...fieldError('label')}
      />
      {sections.length > 0 ? (
        <Select
          label="Section"
          options={sections.map((item) => ({ id: item.id, label: item.name }))}
          selectedKey={section}
          onSelectionChange={setSection}
        />
      ) : null}
      {extraFields}
      {warningShown ? (
        <Banner variant="warning" title="Double-check these numbers">
          {result.warningText}
        </Banner>
      ) : null}
      <div className="flex flex-wrap items-center justify-end gap-2">
        {secondaryActions}
        <span className="mr-auto hidden text-[length:var(--text-xs)] text-fg-muted min-[700px]:inline">
          {`Ctrl+Enter or ⌘+Enter to ${mode === 'edit' ? 'save' : 'add'}`}
        </span>
        {onCancel ? (
          <Button variant="ghost" onPress={onCancel}>
            Cancel
          </Button>
        ) : null}
        <Button type="submit" variant="primary" isPending={isPending}>
          {warningShown
            ? mode === 'edit'
              ? 'Save as typed'
              : 'Add as typed'
            : (submitLabel ?? `Add to ${sectionName(sections, section)}`)}
        </Button>
      </div>
    </form>
  );
}
