/**
 * Quick add (NU-4): energy and macros without a food. Energy is focused first (Protein in numbers-light, where energy
 * is never shown); Cmd/Ctrl+Enter adds from any field. When only macros are typed, energy is worked out from them and
 * the entry is marked "from macros". A soft warning shows live under Energy while typing and never blocks: the first
 * press of Add saves the numbers as typed.
 *
 * B5c reuses this form for its review step (`initial`, `submitLabel`), so it owns no write.
 */
import { useState, type SyntheticEvent, type KeyboardEvent, type ReactNode } from 'react';
import type { EnergyUnit, NutritionSnapshot } from '@castiron/core/schema';
import { Button } from '@/ui/Button';
import { Select } from '@/ui/Select';
import { TextField } from '@/ui/TextField';
import {
  NO_SECTION_KEY,
  sectionIdOfKey,
  sectionName,
  sectionPickerOptions,
  type DiarySection,
} from '../data';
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
  readonly onSectionChange?: (sectionId: string | null) => void;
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
  /** Pin the action row to the bottom of a scrolling Sheet body (`EntryEditSheet`, Q3-2-11). */
  readonly stickyFooter?: boolean;
}

export function energyFieldLabel(unit: EnergyUnit): string {
  return unit === 'kj' ? 'Energy (kJ)' : 'Calories (kcal)';
}

export function QuickAddForm({
  sections,
  sectionId,
  onSectionChange,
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
  stickyFooter = false,
}: QuickAddFormProps) {
  const [draft, setDraft] = useState<QuickAddDraft>(initial);
  // Editing keeps the entry where it is, including "No section" for a Timeline entry; adding defaults to a section.
  const withNone = mode === 'edit' && sectionId === null;
  const [section, setSection] = useState<string | null>(
    withNone ? null : (sectionId ?? sections[0]?.id ?? null),
  );
  // Keep local section aligned if the parent changes `sectionId` without remounting and dropping typed inputs (Q3F-2 F6).
  const [prevSectionId, setPrevSectionId] = useState<string | null>(sectionId);
  if (sectionId !== prevSectionId) {
    setPrevSectionId(sectionId);
    setSection(withNone ? null : (sectionId ?? sections[0]?.id ?? null));
  }
  const [submitted, setSubmitted] = useState(false);
  const options = { energyUnit, numbersLight, ...(locale ? { locale } : {}) };
  const result = checkQuickAdd(draft, options);
  const helper = derivedHelper(draft, options);
  /** Energy warnings only: numbers-light never shows energy, so it never warns about it. */
  const warningText = !numbersLight && result.ok ? result.warningText : null;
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
    const saved = await onSubmit({
      snapshot: result.snapshot,
      energyDerived: result.energyDerived,
      sectionId: section,
    });
    if (saved) {
      setDraft(EMPTY_QUICK_ADD);
      setSubmitted(false);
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
      className="flex flex-col gap-3"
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
        <div className="flex flex-col gap-2">
          <TextField
            label={energyFieldLabel(energyUnit)}
            inputMode="decimal"
            value={draft.energy}
            onChange={set('energy')}
            autoFocus={autoFocus}
            {...(helper ? { description: helper } : {})}
            {...fieldError('energy')}
          />
          {/* Always mounted so screen readers hear the warning when it appears (food.md Route 3). */}
          <p
            aria-live="polite"
            data-quick-add-warning
            className={
              warningText
                ? 'rounded-md bg-warning-soft px-3 py-2 text-[length:var(--text-sm)] text-warning-text'
                : 'sr-only'
            }
          >
            {warningText ?? ''}
          </p>
        </div>
      )}
      <div className="grid grid-cols-1 gap-2 min-[360px]:grid-cols-3">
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
          options={sectionPickerOptions(sections, withNone)}
          selectedKey={section ?? (withNone ? NO_SECTION_KEY : null)}
          onSelectionChange={(key) => {
            const next = sectionIdOfKey(key);
            setSection(next);
            onSectionChange?.(next);
          }}
        />
      ) : null}
      {extraFields}
      <div
        {...(stickyFooter ? { 'data-entry-sheet-footer': '' } : {})}
        className={
          stickyFooter
            ? 'sticky -bottom-4 z-[var(--z-sticky)] -mx-5 -mb-4 flex flex-wrap items-center justify-end gap-2 border-t border-line-subtle bg-surface-overlay px-5 py-3 pb-[max(0.75rem,var(--safe-bottom))]'
            : 'flex flex-wrap items-center justify-end gap-2'
        }
      >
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
          {submitLabel ?? `Add to ${sectionName(sections, section)}`}
        </Button>
      </div>
    </form>
  );
}
