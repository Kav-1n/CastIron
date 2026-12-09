/**
 * The custom-food editor (`/food/library/foods/$id`, FD-4 and FD-5): create, edit, archive and restore, and the
 * "Fix → save as my food" creator (prefilled, optionally re-pointing the diary entry that raised the flag).
 *
 * The form's rules live in `foodForm.ts`; this file holds the state and the actions. One user action is one write:
 * Save is one `put` (or one `putMany` when it also fixes an entry), and a message, a navigation or a dropped draft
 * follows only after the write resolved.
 */
import { useEffect, useMemo, useRef, useState, type SyntheticEvent } from 'react';
import { useLocation, useNavigate } from '@tanstack/react-router';
import type { CustomFood } from '@castiron/core/schema';
import { isReadOnlyRecord, useSettings, type PutInput } from '@/db';
import { formatEnergy } from '@/lib/format';
import { Banner, ReadOnlyGuard } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { pushToast } from '@/ui/Toast';
import { readDecimal } from '../../numbers';
import { safeReturnTo, RETURN_TO_MAX } from '../../returnTo';
import { useCurrentDay } from '../../useCurrentDay';
import { LIBRARY_COPY } from '../copy';
import { archiveItem, saveFoodFixingEntry, saveItem, unarchiveItem } from '../data';
import { EditorLoading, EditorShell, NotFoundPanel, type EditorHeaderConfig } from '../EditorShell';
import { backLinkForReturnTo, libraryHref } from '../href';
import { fitsRecord } from '../size';
import { useLibraryRecord, useLibraryRecords } from '../useLibrary';
import type { FoodsSearch } from '../search';
import { barcodeText, parseBarcode } from './barcode';
import { dropDraft, recallDraft, rememberDraft } from './draftStore';
import { FoodFields, type DraftUpdate } from './FoodFields';
import {
  derivedEnergyKcal,
  draftFromFood,
  emptyDraft,
  switchMode,
  validateFood,
  type EntryMode,
  type FoodDraft,
  type FormContext,
} from './foodForm';
import { draftFromPrefill, fillEmpty, readPrefill } from './prefill';

const FORM_ID = 'custom-food-form';
/** The draft of a form is kept under the route path of that form (`new` or the food's id) while the scanner is open. */
const draftKeyOf = (stored: CustomFood | null): string =>
  `/food/library/foods/${stored?.id ?? 'new'}`;
const PROBE_ID = '00000000-0000-4000-8000-000000000000';

export interface FoodEditorProps {
  readonly id: string;
  readonly search: FoodsSearch;
  readonly header?: EditorHeaderConfig;
  /** Leaves the editor: to `to` (a safe in-app path) or back to the list. */
  readonly onClose: (to?: string) => void;
}

const DEFAULT_FOOD_HEADER: EditorHeaderConfig = {
  headingLevel: 1,
  backHref: '/food/library/foods',
  backLabel: LIBRARY_COPY.backLabel.foods,
  backAriaLabel: LIBRARY_COPY.backAria.foods,
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === 'object' && value !== null && !Array.isArray(value);

export function FoodEditor({ id, search, header = DEFAULT_FOOD_HEADER, onClose }: FoodEditorProps) {
  const isNew = id === 'new';
  const stored = useLibraryRecord('customFoods', isNew ? null : id);
  if (!isNew && stored === undefined) {
    return <EditorLoading {...header} />;
  }
  if (!isNew && stored === null) {
    return <NotFoundPanel {...header} onBack={onClose} />;
  }
  return (
    <FoodForm
      stored={isNew ? null : (stored ?? null)}
      search={search}
      header={header}
      onClose={onClose}
    />
  );
}

function FoodForm({
  stored,
  search,
  header,
  onClose,
}: {
  readonly stored: CustomFood | null;
  readonly search: FoodsSearch;
  readonly header: EditorHeaderConfig;
  readonly onClose: (to?: string) => void;
}) {
  const settings = useSettings();
  const navigate = useNavigate();
  const today = useCurrentDay();
  const foods = useLibraryRecords('customFoods');
  const locationState: unknown = useLocation({ select: (location) => location.state });
  const energyUnit = settings.units.energy;
  const numbersLight = settings.wellbeing.numbersLight;
  const ctx: FormContext = useMemo(
    () => ({ energyUnit, numbersLight }),
    [energyUnit, numbersLight],
  );

  const draftKey = draftKeyOf(stored);

  // The starting draft: the draft kept across a scan (a valid ?barcode= goes on top of it), else a stored food, else a
  // prefill, else empty. Without a kept draft, ?barcode= only fills an empty Barcode field.
  const [draft, setDraft] = useState<FoodDraft>(() => {
    const kept = recallDraft(draftKey);
    if (kept) {
      const scanned = search.barcode === undefined ? null : parseBarcode(search.barcode);
      return scanned?.ok === true && scanned.gtin14 !== null
        ? { ...kept, barcode: barcodeText(scanned.gtin14) }
        : kept;
    }
    if (stored) return fillEmpty(draftFromFood(stored, ctx), { barcode: search.barcode });
    const prefill = readPrefill(
      isRecord(locationState) ? locationState['prefillCustomFood'] : undefined,
    );
    const base = prefill ? draftFromPrefill(prefill, ctx) : emptyDraft();
    return fillEmpty(base, { name: search.name, barcode: search.barcode });
  });
  useEffect(() => {
    // The kept draft is used once (the round trip through the scanner); a later visit starts clean. Dropped here, not
    // in the initializer, so StrictMode's second render still finds it.
    dropDraft(draftKey);
  }, [draftKey]);

  const [showErrors, setShowErrors] = useState(false);
  const [saving, setSaving] = useState(false);
  const form = useRef<HTMLFormElement | null>(null);
  const update: DraftUpdate = (change) => {
    setDraft(change);
  };

  const readOnly = stored !== null && isReadOnlyRecord('customFoods', stored);
  const result = useMemo(() => validateFood(draft, ctx, stored), [draft, ctx, stored]);
  const fits = useMemo(() => {
    if (!result.fields) return true;
    return fitsRecord('customFoods', { ...result.fields, id: stored?.id ?? PROBE_ID } as never);
  }, [result.fields, stored]);

  const barcode = parseBarcode(draft.barcode);
  const duplicate =
    barcode.ok && barcode.gtin14 !== null
      ? foods?.find(
          (food) => food.id !== stored?.id && !food.archived && food.barcode === barcode.gtin14,
        )
      : undefined;

  const derivedText = useMemo(() => {
    if (numbersLight || (draft.nutrients.energy ?? '').trim() !== '') return null;
    const per100 = derivedEnergyKcal(draft, ctx);
    if (per100 === null) return null;
    let shown = per100;
    if (draft.mode === 'serving') {
      const size = readDecimal(draft.servingSize, { positive: true });
      if (!size.ok) return null;
      shown = (per100 * size.value) / 100;
    }
    return `${LIBRARY_COPY.energyCalculated}: ${formatEnergy(shown, energyUnit)}`;
  }, [draft, ctx, energyUnit, numbersLight]);

  const onModeChange = (mode: EntryMode): void => {
    setDraft((current) => switchMode(current, mode, ctx));
  };

  const returnTo = safeReturnTo(search.returnTo);

  const onScan = (): void => {
    rememberDraft(draftKey, draft);
    // Come back to this same form: a stored food keeps its id (and q and archived); the creator keeps its fixEntryId
    // and outer returnTo, and a URL the scanner would refuse drops the latter.
    let back: string;
    if (stored) {
      back = libraryHref('foods', stored.id, { q: search.q, archived: search.archived });
    } else {
      back = libraryHref('foods', 'new', {
        fixEntryId: search.fixEntryId,
        returnTo: search.returnTo,
      });
      if (back.length > RETURN_TO_MAX)
        back = libraryHref('foods', 'new', { fixEntryId: search.fixEntryId });
    }
    void navigate({ href: `/food/${today}/scan?returnTo=${encodeURIComponent(back)}` });
  };

  const submit = (event: SyntheticEvent): void => {
    event.preventDefault();
    setShowErrors(true);
    if (saving || readOnly) return;
    if (!result.fields) {
      requestAnimationFrame(() => {
        form.current?.querySelector<HTMLElement>('[aria-invalid="true"]')?.focus();
      });
      return;
    }
    if (!fits) return;
    const record = {
      ...result.fields,
      id: stored?.id ?? crypto.randomUUID(),
    } as PutInput<'customFoods'>;
    const name = draft.name.trim();
    setSaving(true);
    const write = stored
      ? saveItem('customFoods', record).then((ok) => {
          if (ok) pushToast({ message: LIBRARY_COPY.savedFood(name), variant: 'success' });
          return ok;
        })
      : search.fixEntryId !== undefined
        ? saveFoodFixingEntry(record, search.fixEntryId)
        : saveItem('customFoods', record).then((ok) => {
            if (ok) pushToast({ message: LIBRARY_COPY.savedFood(name), variant: 'success' });
            return ok;
          });
    void write.then((ok) => {
      setSaving(false);
      if (!ok) return;
      dropDraft(draftKey);
      onClose(stored ? undefined : (returnTo ?? undefined));
    });
  };

  const cancel = (): void => {
    dropDraft(draftKey);
    onClose(stored ? undefined : (returnTo ?? undefined));
  };

  const title = stored ? stored.name : LIBRARY_COPY.foodNew;
  const returnBack = !stored && returnTo ? backLinkForReturnTo(returnTo) : null;
  const backHref = returnBack && returnTo ? returnTo : header.backHref;
  const backLabel = returnBack ? returnBack.label : header.backLabel;
  const backAriaLabel = returnBack ? returnBack.ariaLabel : header.backAriaLabel;
  const kj = energyUnit === 'kj';
  const tooLarge = result.fields !== null && !fits;

  return (
    <EditorShell
      {...header}
      backHref={backHref}
      backLabel={backLabel}
      backAriaLabel={backAriaLabel}
      title={title}
      formId={FORM_ID}
      isSaveDisabled={saving || readOnly || tooLarge}
      onBack={cancel}
      onLeave={() => {
        dropDraft(draftKey);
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
          <FoodFields
            draft={draft}
            update={update}
            errors={showErrors ? result.errors : {}}
            numbersLight={numbersLight}
            energyLabel={kj ? LIBRARY_COPY.energyLabelKj : LIBRARY_COPY.energyLabelKcal}
            energySuffix={kj ? 'kJ' : 'kcal'}
            derivedText={derivedText}
            duplicateOf={duplicate?.name ?? null}
            onModeChange={onModeChange}
            onScan={onScan}
            canAddPortion={!tooLarge}
          />
        </ReadOnlyGuard>
        {tooLarge ? (
          <p role="alert" className="m-0 text-[length:var(--text-sm)] text-danger-text">
            {LIBRARY_COPY.foodTooLarge}
          </p>
        ) : null}
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="ghost" onPress={cancel}>
            {LIBRARY_COPY.cancel}
          </Button>
          {stored && !readOnly ? (
            <Button
              variant="secondary"
              className="ms-auto"
              isDisabled={saving}
              onPress={() => {
                if (stored.archived) {
                  void unarchiveItem('customFoods', stored, LIBRARY_COPY.restoredItem(stored.name));
                } else {
                  void archiveItem(
                    'customFoods',
                    stored,
                    LIBRARY_COPY.archivedFood(stored.name),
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
