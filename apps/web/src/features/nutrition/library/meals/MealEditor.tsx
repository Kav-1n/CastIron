/**
 * The saved-meal editor (`/food/library/meals/$id`, FD-7): name, optional default section, the items (shared picker
 * and list), a nutrition preview, Save, Log meal now and Archive. `[Log meal now]` writes one diary entry per item in
 * one write with one Undo, and stays available when the record is read-only (it only reads the meal).
 */
import { useMemo, useRef, useState, type SyntheticEvent } from 'react';
import { SAVED_MEAL_ITEMS_MAX, type SavedMeal, type SnapshotItem } from '@castiron/core/schema';
import { isReadOnlyRecord, useSettings, type PutInput } from '@/db';
import { Banner, ReadOnlyGuard } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { LoadingSkeleton } from '@/ui/Feedback';
import { Select } from '@/ui/Select';
import { TextField } from '@/ui/TextField';
import { pushToast } from '@/ui/Toast';
import { totalsLine } from '../../components/MacroSummary';
import { NO_SECTION_KEY, sectionAt, sectionIdOfKey, sectionPickerOptions } from '../../data';
import { foodCount, summarize } from '../../format';
import { useCurrentDay } from '../../useCurrentDay';
import { LIBRARY_COPY } from '../copy';
import { archiveItem, logMealNow, saveItem, unarchiveItem } from '../data';
import { EditorShell, NotFoundPanel, type EditorHeaderConfig } from '../EditorShell';
import { ItemsSection } from '../ItemsSection';
import { fitsRecord } from '../size';
import { useLibraryRecord } from '../useLibrary';
import {
  draftFromMeal,
  effectiveHint,
  emptyMealDraft,
  mealRecordFields,
  validateMeal,
  type MealDraft,
} from './mealForm';

const FORM_ID = 'saved-meal-form';

export interface MealEditorProps {
  readonly id: string;
  readonly header?: EditorHeaderConfig;
  readonly onClose: (to?: string) => void;
}

const DEFAULT_MEAL_HEADER: EditorHeaderConfig = {
  headingLevel: 1,
  backHref: '/food/library/meals',
  backLabel: LIBRARY_COPY.backLabel.meals,
  backAriaLabel: LIBRARY_COPY.backAria.meals,
};

export function MealEditor({ id, header = DEFAULT_MEAL_HEADER, onClose }: MealEditorProps) {
  const isNew = id === 'new';
  const stored = useLibraryRecord('savedMeals', isNew ? null : id);
  if (!isNew && stored === undefined) {
    return (
      <div className="px-4 lg:px-0">
        <LoadingSkeleton lines={6} />
      </div>
    );
  }
  if (!isNew && stored === null) return <NotFoundPanel {...header} onBack={onClose} />;
  return <MealForm stored={isNew ? null : (stored ?? null)} header={header} onClose={onClose} />;
}

function MealForm({
  stored,
  header,
  onClose,
}: {
  readonly stored: SavedMeal | null;
  readonly header: EditorHeaderConfig;
  readonly onClose: (to?: string) => void;
}) {
  const settings = useSettings();
  const today = useCurrentDay();
  const energyUnit = settings.units.energy;
  const numbersLight = settings.wellbeing.numbersLight;
  const sections = settings.diary.sections;
  const timeline = settings.diary.mode === 'timeline';
  const [newId] = useState(() => crypto.randomUUID());
  const mealId = stored?.id ?? newId;
  const [draft, setDraft] = useState<MealDraft>(() =>
    stored ? draftFromMeal(stored) : emptyMealDraft(),
  );
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const [logging, setLogging] = useState(false);
  const form = useRef<HTMLFormElement | null>(null);

  const readOnly = stored !== null && isReadOnlyRecord('savedMeals', stored);
  const result = useMemo(() => validateMeal(draft, stored), [draft, stored]);
  const totals = useMemo(() => summarize(draft.items), [draft.items]);

  // The size guard measures the record Save writes: both come from `mealRecordFields`.
  const fitsWith = (items: readonly SnapshotItem[]): boolean =>
    fitsRecord('savedMeals', {
      ...mealRecordFields({ ...draft, items }, stored),
      id: mealId,
    } as never);
  const fits = fitsWith(draft.items);
  const blocked = saving || readOnly || !fits;

  const hint = effectiveHint(draft.sectionHint, sections);
  const options = sectionPickerOptions(sections, true).map((option) =>
    option.id === NO_SECTION_KEY ? { ...option, label: LIBRARY_COPY.noSectionHint } : option,
  );

  const save = (): void => {
    setShowErrors(true);
    if (saving || readOnly) return;
    if (!result.fields) {
      requestAnimationFrame(() => {
        form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      });
      return;
    }
    if (!fits) return;
    const name = draft.name.trim();
    setSaving(true);
    void saveItem('savedMeals', { ...result.fields, id: mealId } as PutInput<'savedMeals'>).then(
      (ok) => {
        setSaving(false);
        if (!ok) return;
        pushToast({ message: LIBRARY_COPY.savedMeal(name), variant: 'success' });
        onClose();
      },
    );
  };

  const submit = (event: SyntheticEvent): void => {
    event.preventDefault();
    save();
  };

  const logNow = (): void => {
    if (logging || draft.items.length === 0) return;
    setLogging(true);
    const sectionId = timeline ? null : (hint ?? sectionAt(sections, Date.now()));
    void logMealNow(
      {
        name: draft.name.trim() === '' ? (stored?.name ?? '') : draft.name.trim(),
        items: draft.items,
      },
      { day: today, sectionId, loggedAt: Date.now() },
    ).then(() => {
      setLogging(false);
    });
  };

  const errors = showErrors ? result.errors : {};
  const title = stored ? stored.name : LIBRARY_COPY.mealNew;
  const sectionHeadingLevel: 2 | 3 = header.headingLevel === 1 ? 2 : 3;
  const SectionHeading = sectionHeadingLevel === 2 ? 'h2' : 'h3';

  return (
    <EditorShell
      {...header}
      title={title}
      formId={FORM_ID}
      isSaveDisabled={blocked}
      onBack={() => {
        onClose();
      }}
    >
      <form
        id={FORM_ID}
        ref={form}
        noValidate
        onSubmit={submit}
        className="flex flex-col gap-5"
        aria-label={title}
      >
        {stored ? <Banner variant="info">{LIBRARY_COPY.editNote}</Banner> : null}
        <ReadOnlyGuard isReadOnly={readOnly}>
          <div className="flex flex-col gap-5">
            <TextField
              label={LIBRARY_COPY.mealNameLabel}
              value={draft.name}
              autoComplete="off"
              onChange={(name) => {
                setDraft((current) => ({ ...current, name }));
              }}
              {...(errors['name'] ? { errorMessage: errors['name'] } : {})}
            />
            {timeline ? null : (
              <Select
                label={LIBRARY_COPY.sectionHintLabel}
                options={options}
                selectedKey={hint ?? NO_SECTION_KEY}
                onSelectionChange={(key) => {
                  setDraft((current) => ({ ...current, sectionHint: sectionIdOfKey(key) }));
                }}
              />
            )}
            <ItemsSection
              heading={LIBRARY_COPY.itemsHeading}
              headingLevel={sectionHeadingLevel}
              items={draft.items}
              onChange={(change) => {
                setDraft((current) => ({ ...current, items: change(current.items) }));
              }}
              max={SAVED_MEAL_ITEMS_MAX}
              addLabel={LIBRARY_COPY.addFood}
              pickerTitle={LIBRARY_COPY.pickerTitleFood}
              emptyText={LIBRARY_COPY.noItems}
              fullText={LIBRARY_COPY.mealFull}
              tooLargeText={LIBRARY_COPY.mealTooLarge}
              fits={fitsWith}
              error={errors['items']}
              energyUnit={energyUnit}
              numbersLight={numbersLight}
            />
          </div>
        </ReadOnlyGuard>
        {draft.items.length > 0 ? (
          <section
            aria-label={LIBRARY_COPY.previewHeading}
            data-testid="meal-preview"
            className="flex flex-col gap-1 rounded-[var(--radius-md)] border border-line-subtle bg-surface-raised p-4"
          >
            <SectionHeading className="m-0 text-[length:var(--text-base)] font-semibold text-fg">
              {LIBRARY_COPY.previewHeading}
            </SectionHeading>
            <p className="m-0 text-[length:var(--text-sm)] text-fg">
              {foodCount(draft.items.length)} · {totalsLine(totals, energyUnit, numbersLight)}
            </p>
          </section>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            isDisabled={logging || draft.items.length === 0}
            onPress={logNow}
          >
            {LIBRARY_COPY.logMealNow}
          </Button>
          <Button
            variant="ghost"
            onPress={() => {
              onClose();
            }}
          >
            {LIBRARY_COPY.cancel}
          </Button>
          {stored && !readOnly ? (
            <Button
              variant="secondary"
              className="ms-auto"
              isDisabled={saving}
              onPress={() => {
                if (stored.archived) {
                  void unarchiveItem('savedMeals', stored, LIBRARY_COPY.restoredItem(stored.name));
                } else {
                  void archiveItem(
                    'savedMeals',
                    stored,
                    LIBRARY_COPY.archivedMeal(stored.name),
                  ).then((ok) => {
                    if (ok) onClose();
                  });
                }
              }}
            >
              {stored.archived ? LIBRARY_COPY.restore : LIBRARY_COPY.archive}
            </Button>
          ) : null}
        </div>
      </form>
    </EditorShell>
  );
}
