/**
 * The recipe editor (`/food/library/recipes/$id`, FD-6): name, servings, optional cooked weight, ingredients added
 * through the shared picker, a live nutrition preview, Save, Save and log, and Archive.
 *
 * The preview, the recipe's logged entries and the diary all use core's `recipeTotals`, so they agree. Editing a
 * recipe never rewrites past diary entries (each holds its own snapshot); the banner says so.
 */
import { useMemo, useRef, useState, type SyntheticEvent } from 'react';
import { recipeLoggable } from '@castiron/core/nutrition';
import { RECIPE_INGREDIENTS_MAX, type Recipe, type SnapshotItem } from '@castiron/core/schema';
import { isReadOnlyRecord, useSettings, type PutInput } from '@/db';
import { Banner, ReadOnlyGuard } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { LoadingSkeleton } from '@/ui/Feedback';
import { TextAreaField, TextField } from '@/ui/TextField';
import { pushToast } from '@/ui/Toast';
import { totalsLine } from '../../components/MacroSummary';
import { NUTRIENT_LABEL, SUMMARY_KEYS } from '../../format';
import { sectionAt, sectionName } from '../../data';
import { useCurrentDay } from '../../useCurrentDay';
import { LIBRARY_COPY } from '../copy';
import { archiveItem, saveItem, saveRecipeAndLog, unarchiveItem } from '../data';
import { EditorShell, NotFoundPanel, type EditorHeaderConfig } from '../EditorShell';
import { fieldsOf } from '../fields';
import { ItemsSection } from '../ItemsSection';
import { fitsRecord } from '../size';
import { useLibraryRecord } from '../useLibrary';
import {
  draftFromRecipe,
  emptyRecipeDraft,
  previewRecipe,
  recipeRecordFields,
  validateRecipe,
  type RecipeDraft,
} from './recipeForm';

const FORM_ID = 'recipe-form';

export interface RecipeEditorProps {
  readonly id: string;
  readonly header?: EditorHeaderConfig;
  readonly onClose: (to?: string) => void;
}

const DEFAULT_RECIPE_HEADER: EditorHeaderConfig = {
  headingLevel: 1,
  backHref: '/food/library/recipes',
  backLabel: LIBRARY_COPY.backLabel.recipes,
  backAriaLabel: LIBRARY_COPY.backAria.recipes,
};

export function RecipeEditor({ id, header = DEFAULT_RECIPE_HEADER, onClose }: RecipeEditorProps) {
  const isNew = id === 'new';
  const stored = useLibraryRecord('recipes', isNew ? null : id);
  if (!isNew && stored === undefined) {
    return (
      <div className="px-4 lg:px-0">
        <LoadingSkeleton lines={6} />
      </div>
    );
  }
  if (!isNew && stored === null) return <NotFoundPanel {...header} onBack={onClose} />;
  return <RecipeForm stored={isNew ? null : (stored ?? null)} header={header} onClose={onClose} />;
}

function RecipeForm({
  stored,
  header,
  onClose,
}: {
  readonly stored: Recipe | null;
  readonly header: EditorHeaderConfig;
  readonly onClose: (to?: string) => void;
}) {
  const settings = useSettings();
  const today = useCurrentDay();
  const energyUnit = settings.units.energy;
  const numbersLight = settings.wellbeing.numbersLight;
  const [newId] = useState(() => crypto.randomUUID());
  const recipeId = stored?.id ?? newId;
  const [draft, setDraft] = useState<RecipeDraft>(() =>
    stored ? draftFromRecipe(stored) : emptyRecipeDraft(),
  );
  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const form = useRef<HTMLFormElement | null>(null);

  const readOnly = stored !== null && isReadOnlyRecord('recipes', stored);
  const result = useMemo(() => validateRecipe(draft, undefined, stored), [draft, stored]);
  const preview = useMemo(() => previewRecipe(draft), [draft]);

  // The size guard measures the record Save writes: both come from `recipeRecordFields`. A growing edit is probed
  // with the typed servings and cooked weight (stand-ins only while they do not parse).
  const fitsWith = (ingredients: readonly SnapshotItem[]): boolean =>
    fitsRecord('recipes', {
      ...recipeRecordFields({ ...draft, ingredients }, undefined, stored),
      id: recipeId,
    } as never);
  const fits = fitsWith(draft.ingredients);
  const blocked = saving || readOnly || !fits;

  const loggable = useMemo(() => {
    if (!result.fields) return null;
    return recipeLoggable({ ...result.fields, id: recipeId } as PutInput<'recipes'>);
  }, [result.fields, recipeId]);

  const sections = settings.diary.sections;

  const save = (andLog: boolean): void => {
    setShowErrors(true);
    if (saving || readOnly) return;
    if (!result.fields) {
      requestAnimationFrame(() => {
        form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      });
      return;
    }
    if (!fits) return;
    const record = { ...result.fields, id: recipeId } as PutInput<'recipes'>;
    const name = draft.name.trim();
    setSaving(true);
    const loggedAt = Date.now();
    const sectionId = settings.diary.mode === 'timeline' ? null : sectionAt(sections, loggedAt);
    const where = sectionName(sections, sectionId);
    const write =
      andLog && loggable
        ? saveRecipeAndLog(
            record,
            stored ? fieldsOf<'recipes'>(stored) : null,
            { day: today, sectionId, loggedAt },
            where,
          )
        : saveItem('recipes', record).then((ok) => {
            if (ok) pushToast({ message: LIBRARY_COPY.savedRecipe(name), variant: 'success' });
            return ok;
          });
    void write.then((ok) => {
      setSaving(false);
      if (ok) onClose();
    });
  };

  const submit = (event: SyntheticEvent): void => {
    event.preventDefault();
    save(false);
  };

  const errors = showErrors ? result.errors : {};
  const title = stored ? stored.name : LIBRARY_COPY.recipeNew;
  const sectionHeadingLevel: 2 | 3 = header.headingLevel === 1 ? 2 : 3;
  const SectionHeading = sectionHeadingLevel === 2 ? 'h2' : 'h3';
  // A calm note per nutrient some ingredient has no data for (never energy in Numbers-light).
  const visibleMissing = preview
    ? SUMMARY_KEYS.filter(
        (key) => (preview.missing[key] ?? 0) > 0 && !(numbersLight && key === 'energyKcal'),
      ).map((key) =>
        LIBRARY_COPY.missingNote(preview.missing[key] ?? 0, NUTRIENT_LABEL[key].toLowerCase()),
      )
    : [];

  return (
    <EditorShell
      {...header}
      title={title}
      formId={FORM_ID}
      isSaveDisabled={blocked}
      saveLabel={LIBRARY_COPY.saveRecipe}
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
              label={LIBRARY_COPY.nameLabel}
              value={draft.name}
              autoComplete="off"
              onChange={(name) => {
                setDraft((current) => ({ ...current, name }));
              }}
              {...(errors['name'] ? { errorMessage: errors['name'] } : {})}
            />
            <div className="grid grid-cols-1 gap-3 min-[560px]:grid-cols-2 min-[560px]:items-end">
              <TextField
                label={LIBRARY_COPY.servingsLabel}
                inputMode="decimal"
                value={draft.servings}
                onChange={(servings) => {
                  setDraft((current) => ({ ...current, servings }));
                }}
                {...(errors['servings'] ? { errorMessage: errors['servings'] } : {})}
              />
              <TextField
                label={LIBRARY_COPY.cookedWeightLabel}
                description={LIBRARY_COPY.cookedWeightHelp}
                inputMode="decimal"
                value={draft.cookedWeight}
                onChange={(cookedWeight) => {
                  setDraft((current) => ({ ...current, cookedWeight }));
                }}
                {...(errors['cookedWeight'] ? { errorMessage: errors['cookedWeight'] } : {})}
              />
            </div>
            <ItemsSection
              heading={LIBRARY_COPY.ingredientsHeading}
              headingLevel={sectionHeadingLevel}
              items={draft.ingredients}
              onChange={(change) => {
                setDraft((current) => ({ ...current, ingredients: change(current.ingredients) }));
              }}
              max={RECIPE_INGREDIENTS_MAX}
              addLabel={LIBRARY_COPY.addIngredient}
              pickerTitle={LIBRARY_COPY.pickerTitleIngredient}
              emptyText={LIBRARY_COPY.noIngredients}
              fullText={LIBRARY_COPY.recipeFull}
              tooLargeText={LIBRARY_COPY.recipeTooLarge}
              fits={fitsWith}
              excludeKeys={[`recipe:${recipeId}`]}
              error={errors['ingredients']}
              energyUnit={energyUnit}
              numbersLight={numbersLight}
            />
            {preview ? (
              <section
                aria-label={LIBRARY_COPY.previewHeading}
                data-testid="recipe-preview"
                className="flex flex-col gap-2 rounded-[var(--radius-md)] border border-line-subtle bg-surface-raised p-4"
              >
                <SectionHeading className="m-0 text-[length:var(--text-base)] font-semibold text-fg">
                  {LIBRARY_COPY.previewHeading}
                </SectionHeading>
                <p className="m-0 text-[length:var(--text-sm)] text-fg">
                  <span className="font-medium">{LIBRARY_COPY.perServingHeadingPreview}: </span>
                  {totalsLine(preview.perServing, energyUnit, numbersLight)}
                </p>
                {preview.per100Cooked ? (
                  <p className="m-0 text-[length:var(--text-sm)] text-fg">
                    <span className="font-medium">{LIBRARY_COPY.per100CookedHeading}: </span>
                    {totalsLine(preview.per100Cooked, energyUnit, numbersLight)}
                  </p>
                ) : null}
                {visibleMissing.map((text) => (
                  <p key={text} className="m-0 text-[length:var(--text-sm)] text-fg-muted">
                    {text}
                  </p>
                ))}
              </section>
            ) : null}
            <TextAreaField
              label={LIBRARY_COPY.notesLabel}
              value={draft.notes}
              rows={3}
              onChange={(notes) => {
                setDraft((current) => ({ ...current, notes }));
              }}
              {...(errors['notes'] ? { errorMessage: errors['notes'] } : {})}
            />
          </div>
        </ReadOnlyGuard>
        {result.fields && !loggable && !readOnly ? (
          <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
            {LIBRARY_COPY.ingredientNotLoggable}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          <Button
            variant="secondary"
            isDisabled={blocked || loggable === null}
            onPress={() => {
              save(true);
            }}
          >
            {LIBRARY_COPY.saveAndLog}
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
                  void unarchiveItem('recipes', stored, LIBRARY_COPY.restoredItem(stored.name));
                } else {
                  void archiveItem(
                    'recipes',
                    stored,
                    LIBRARY_COPY.archivedRecipe(stored.name),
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
