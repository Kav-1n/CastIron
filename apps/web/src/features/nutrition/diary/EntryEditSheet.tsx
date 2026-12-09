/**
 * The entry sheet (NU-2): change the amount and unit (nutrition rescales live from the entry's own snapshot, so it
 * works offline and never looks the food up again), the time, section, day and note; delete with Undo. Quick-add
 * entries edit their typed numbers instead. An entry saved by a newer app version opens read-only.
 */
import { useState, type ReactNode } from 'react';
import { Trash2 } from 'lucide-react';
import { snapshotLoggable, type LoggableFood } from '@castiron/core/nutrition';
import { NOTE_MAX, type DiaryEntryFields, type EnergyUnit } from '@castiron/core/schema';
import { kcalToKj } from '@castiron/core/units';
import { isReadOnlyRecord, type PutInput } from '@/db';
import { formatDayHeading, type Day } from '@/lib/dates';
import { ReadOnlyGuard } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { Sheet } from '@/ui/Dialog';
import { Select } from '@/ui/Select';
import { TextAreaField, TextField } from '@/ui/TextField';
import {
  NO_SECTION_KEY,
  entryFieldsOf,
  sectionIdOfKey,
  sectionPickerOptions,
  snapshotFields,
  updateEntry,
  type DiaryEntryRecord,
  type DiarySection,
} from '../data';
import { EntryBadgeNotes, entryBadgeKinds } from '../components/EntryBadges';
import { ProvenancePill } from '../components/ProvenancePill';
import { clockText, normalizeClockText, parseClock, type Clock } from '../clock';
import { isEnergyDerived } from '../format';
import { formatInputNumber } from '../numbers';
import { QuickAddForm, type QuickAddSubmit } from '../add/QuickAddForm';
import { EMPTY_QUICK_ADD, type QuickAddDraft } from '../add/quickAdd';
import { ServingFields, useServingDraft } from '../add/ServingFields';
import { nearbyDays } from './DayPickerDialog';
import { OTHER_SECTION_NAME } from './EntryList';

export const TIME_ERROR_TEXT = 'Enter a time as hours and minutes, for example 08:30 or 19:05.';

/** The epoch ms of `day` at `clock`, local time. */
export function loggedAtFor(day: Day, clock: Clock): number {
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(y, m - 1, d, clock.hours, clock.minutes).getTime();
}

/** The typed numbers of a quick-add entry, as the quick-add form shows them. */
export function quickDraftOf(
  entry: DiaryEntryRecord,
  energyUnit: EnergyUnit,
  locale?: string,
): QuickAddDraft {
  const number = (value: number | undefined): string =>
    value === undefined ? '' : formatInputNumber(value, locale);
  const kcal = entry.totals['energyKcal'];
  const energy =
    kcal === undefined || isEnergyDerived(entry)
      ? ''
      : number(energyUnit === 'kj' ? kcalToKj(kcal) : kcal);
  return {
    ...EMPTY_QUICK_ADD,
    energy,
    proteinG: number(entry.totals['proteinG']),
    carbsG: number(entry.totals['carbsG']),
    fatG: number(entry.totals['fatG']),
    label: entry.name === 'Quick add' ? '' : entry.name,
  };
}

interface Details {
  readonly day: Day;
  readonly time: string;
  readonly note: string;
}

interface DetailFieldsProps {
  readonly details: Details;
  readonly onChange: (details: Details) => void;
  readonly today: Day;
  readonly showErrors: boolean;
}

function DetailFields({ details, onChange, today, showErrors }: DetailFieldsProps) {
  const timeInvalid = showErrors && parseClock(details.time) === null;
  return (
    <div className="flex flex-col gap-3">
      <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
        <TextField
          label="Time"
          description="For example 13:30 or 1:30 PM"
          value={details.time}
          onChange={(time) => {
            onChange({ ...details, time });
          }}
          onBlur={() => {
            const time = normalizeClockText(details.time);
            if (time !== details.time) onChange({ ...details, time });
          }}
          isInvalid={timeInvalid}
          {...(timeInvalid ? { errorMessage: TIME_ERROR_TEXT } : {})}
        />
        <Select
          label="Day"
          options={nearbyDays(details.day, true).map((item) => ({
            id: item,
            label: formatDayHeading(item, { today, style: 'short' }),
          }))}
          selectedKey={details.day}
          onSelectionChange={(day) => {
            onChange({ ...details, day });
          }}
        />
      </div>
      <TextAreaField
        label="Note (optional)"
        rows={2}
        maxLength={NOTE_MAX}
        value={details.note}
        onChange={(note) => {
          onChange({ ...details, note });
        }}
      />
    </div>
  );
}

interface EditorProps {
  readonly entry: DiaryEntryRecord;
  readonly sections: readonly DiarySection[];
  readonly today: Day;
  readonly energyUnit: EnergyUnit;
  readonly numbersLight: boolean;
  readonly locale?: string;
  readonly isReadOnly: boolean;
  readonly onSaved: () => void;
  readonly onDelete: () => void;
  readonly extraActions?: ReactNode;
}

/** The user's sections, plus "Other" when the entry's section was removed, so the picker shows where it is. */
function sectionsWithOther(
  sections: readonly DiarySection[],
  sectionId: string | null,
): DiarySection[] {
  if (sectionId === null || sections.some((section) => section.id === sectionId))
    return [...sections];
  return [...sections, { id: sectionId, name: OTHER_SECTION_NAME, startsAt: '00:00' }];
}

function sectionOptions(sections: readonly DiarySection[], sectionId: string | null) {
  return sectionPickerOptions(sectionsWithOther(sections, sectionId), sectionId === null);
}

function placement(details: Details, sectionId: string | null) {
  const clock = parseClock(details.time);
  if (!clock) return null;
  return {
    day: details.day,
    loggedAt: loggedAtFor(details.day, clock),
    sectionId,
    note: details.note.trim(),
  };
}

function DeleteButton({
  onDelete,
  isDisabled,
}: {
  readonly onDelete: () => void;
  readonly isDisabled: boolean;
}) {
  return (
    <Button
      variant="danger"
      leadingIcon={<Trash2 aria-hidden="true" className="size-4" />}
      onPress={onDelete}
      isDisabled={isDisabled}
    >
      Delete
    </Button>
  );
}

/** Delete, then any caller actions (B5b-2's "Fix food values"), on the left of the editor's button row. */
function SecondaryActions({
  onDelete,
  isDisabled,
  extraActions,
  className = '',
}: {
  readonly onDelete: () => void;
  readonly isDisabled: boolean;
  readonly extraActions?: ReactNode;
  readonly className?: string;
}) {
  return (
    <span className={`flex flex-wrap items-center gap-2 ${className}`}>
      <DeleteButton onDelete={onDelete} isDisabled={isDisabled} />
      {extraActions}
    </span>
  );
}

function FoodEntryEditor({
  entry,
  food,
  sections,
  today,
  energyUnit,
  numbersLight,
  locale,
  isReadOnly,
  onSaved,
  onDelete,
  extraActions,
}: EditorProps & { readonly food: LoggableFood }) {
  const draft = useServingDraft(
    food,
    { qty: entry.qty, unit: entry.unit, portionLabel: entry.portionLabel },
    locale,
  );
  const [details, setDetails] = useState<Details>({
    day: entry.day,
    time: clockText(entry.loggedAt),
    note: entry.note,
  });
  const [sectionId, setSectionId] = useState<string | null>(entry.sectionId);
  const [showErrors, setShowErrors] = useState(false);
  const [isPending, setPending] = useState(false);

  const save = async (): Promise<void> => {
    const where = placement(details, sectionId);
    if (!draft.snapshot || !where) {
      setShowErrors(true);
      return;
    }
    setPending(true);
    const next: PutInput<'diaryEntries'> = {
      ...entryFieldsOf(entry),
      ...snapshotFields(draft.snapshot),
      ...where,
    };
    const ok = await updateEntry(next);
    setPending(false);
    if (ok) onSaved();
  };

  return (
    <form
      className="flex flex-col gap-4"
      aria-label={`Edit ${entry.name}`}
      noValidate
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <ServingFields
        draft={draft}
        energyUnit={energyUnit}
        numbersLight={numbersLight}
        showErrors={showErrors || draft.qtyText !== ''}
        {...(locale ? { locale } : {})}
      />
      {sections.length > 0 || entry.sectionId !== null ? (
        <Select
          label="Section"
          options={sectionOptions(sections, entry.sectionId)}
          selectedKey={sectionId ?? NO_SECTION_KEY}
          onSelectionChange={(key) => {
            setSectionId(sectionIdOfKey(key));
          }}
        />
      ) : null}
      <DetailFields details={details} onChange={setDetails} today={today} showErrors={showErrors} />
      <div
        data-entry-sheet-footer=""
        className="sticky -bottom-4 z-[var(--z-sticky)] -mx-5 -mb-4 flex flex-wrap items-center justify-end gap-2 border-t border-line-subtle bg-surface-overlay px-5 py-3 pb-[max(0.75rem,var(--safe-bottom))]"
      >
        <SecondaryActions
          onDelete={onDelete}
          isDisabled={isReadOnly}
          extraActions={extraActions}
          className="mr-auto"
        />
        <Button type="submit" variant="primary" isDisabled={isReadOnly || isPending}>
          Save
        </Button>
      </div>
    </form>
  );
}

function QuickEntryEditor({
  entry,
  sections,
  today,
  energyUnit,
  numbersLight,
  locale,
  isReadOnly,
  onSaved,
  onDelete,
  extraActions,
}: EditorProps) {
  const [details, setDetails] = useState<Details>({
    day: entry.day,
    time: clockText(entry.loggedAt),
    note: entry.note,
  });
  const [showErrors, setShowErrors] = useState(false);

  const save = async ({ snapshot, energyDerived, sectionId }: QuickAddSubmit): Promise<boolean> => {
    const where = placement(details, sectionId);
    if (!where) {
      setShowErrors(true);
      return false;
    }
    // Drop the old energyDerived marker (re-added below when it still holds); keep every other flag, known or not.
    const flags = Object.fromEntries(
      Object.entries(entry.flags).filter(([key]) => key !== 'energyDerived'),
    ) as DiaryEntryFields['flags'];
    const next: PutInput<'diaryEntries'> = {
      ...entryFieldsOf(entry),
      ...snapshotFields(snapshot),
      ...where,
      name: snapshot.name,
      flags: { ...flags, ...(energyDerived ? { energyDerived: true } : {}) },
    };
    const ok = await updateEntry(next);
    if (ok) onSaved();
    return ok;
  };

  return (
    <QuickAddForm
      mode="edit"
      sections={sectionsWithOther(sections, entry.sectionId)}
      sectionId={entry.sectionId}
      energyUnit={energyUnit}
      numbersLight={numbersLight}
      initial={quickDraftOf(entry, energyUnit, locale)}
      submitLabel="Save"
      autoFocus={false}
      stickyFooter
      onSubmit={save}
      extraFields={
        <DetailFields
          details={details}
          onChange={setDetails}
          today={today}
          showErrors={showErrors}
        />
      }
      secondaryActions={
        <SecondaryActions onDelete={onDelete} isDisabled={isReadOnly} extraActions={extraActions} />
      }
      {...(locale ? { locale } : {})}
    />
  );
}

export interface EntryEditSheetProps {
  readonly entry: DiaryEntryRecord | null;
  readonly isOpen: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
  readonly opener: HTMLElement | null;
  readonly sections: readonly DiarySection[];
  readonly today: Day;
  readonly energyUnit: EnergyUnit;
  readonly numbersLight: boolean;
  readonly locale?: string;
  /** Delete was chosen: the sheet closes without returning focus, and the diary deletes and moves focus. */
  readonly onDelete: (entry: DiaryEntryRecord) => void;
  /** Extra buttons beside Delete in both editors (B5b-2 passes "Fix food values" here). */
  readonly extraActions?: ReactNode;
  /** A notice above the editor, below the badges (B5b-2 passes the \"Check the label\" warning here). */
  readonly banner?: ReactNode;
}

export function EntryEditSheet({
  entry,
  isOpen,
  onOpenChange,
  opener,
  sections,
  today,
  energyUnit,
  numbersLight,
  locale,
  onDelete,
  extraActions,
  banner,
}: EntryEditSheetProps) {
  const [deletedId, setDeletedId] = useState<string | null>(null);
  if (!entry) return null;
  const isReadOnly = isReadOnlyRecord('diaryEntries', entry);
  const food = snapshotLoggable(entry);
  const kinds = entryBadgeKinds(entry.flags);
  const editorProps: EditorProps = {
    entry,
    sections,
    today,
    energyUnit,
    numbersLight,
    ...(locale ? { locale } : {}),
    isReadOnly,
    ...(extraActions ? { extraActions } : {}),
    onSaved: () => {
      onOpenChange(false);
    },
    onDelete: () => {
      setDeletedId(entry.id);
      onOpenChange(false);
      onDelete(entry);
    },
  };

  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={entry.name}
      {...(entry.brand ? { description: entry.brand } : {})}
      desktopMode="drawer"
      opener={opener}
      closeFocusMode={deletedId === entry.id ? 'none' : 'opener'}
    >
      <div className="flex flex-col gap-4" data-testid="entry-sheet">
        <div className="flex flex-wrap items-center gap-2">
          <ProvenancePill source={entry.source} />
          {entry.group ? (
            <span className="text-[length:var(--text-sm)] text-fg-muted">{`Part of ${entry.group.label}`}</span>
          ) : null}
        </div>
        <EntryBadgeNotes kinds={kinds} />
        {banner}
        <ReadOnlyGuard isReadOnly={isReadOnly}>
          {food ? (
            <FoodEntryEditor key={entry.id} food={food} {...editorProps} />
          ) : (
            <QuickEntryEditor key={entry.id} {...editorProps} />
          )}
        </ReadOnlyGuard>
      </div>
    </Sheet>
  );
}
