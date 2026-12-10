/**
 * The fields of the custom-food form. Controlled by the editor's draft; shows the errors it is given (the editor
 * decides when they appear). Every number is typed text (`inputMode="decimal"`) in the locale's decimal separator, and
 * every error is wired to its field through the shared `TextField` (`aria-describedby`, `aria-invalid`).
 */
import { Plus, ScanBarcode, X } from 'lucide-react';
import { PORTIONS_MAX } from '@castiron/core/schema';
import { Banner } from '@/ui/Banner';
import { Button, IconButton } from '@/ui/Button';
import { SegmentedControl, SegmentedControlRow } from '@/ui/RadioGroup';
import { Select } from '@/ui/Select';
import { TextAreaField, TextField } from '@/ui/TextField';
import { LIBRARY_COPY, NUTRIENT_FIELD } from '../copy';
import {
  MAIN_KEYS,
  MORE_KEYS,
  errorKey,
  newRowKey,
  type BasisUnit,
  type EntryMode,
  type FoodDraft,
  type FoodErrors,
  type FormKey,
} from './foodForm';

export type DraftUpdate = (update: (draft: FoodDraft) => FoodDraft) => void;

export interface FoodFieldsProps {
  readonly draft: FoodDraft;
  readonly update: DraftUpdate;
  readonly errors: FoodErrors;
  readonly numbersLight: boolean;
  readonly energyLabel: string;
  readonly energySuffix: string;
  /** "Calculated from macros: 250 kcal" (or null: nothing to say). */
  readonly derivedText: string | null;
  /** The name of another custom food that uses the typed barcode, if any. */
  readonly duplicateOf: string | null;
  readonly onModeChange: (mode: EntryMode) => void;
  readonly onScan: () => void;
  readonly canAddPortion: boolean;
}

const MODE_OPTIONS = [
  { value: 'serving', label: LIBRARY_COPY.modeServing },
  { value: 'per100', label: LIBRARY_COPY.modePer100 },
] as const;

const UNIT_OPTIONS = [
  { id: 'g', label: LIBRARY_COPY.unitG },
  { id: 'ml', label: LIBRARY_COPY.unitMl },
] as const;

function NutrientField({
  nutrientKey,
  label,
  suffix,
  draft,
  update,
  errors,
}: {
  readonly nutrientKey: FormKey;
  readonly label: string;
  readonly suffix: string;
  readonly draft: FoodDraft;
  readonly update: DraftUpdate;
  readonly errors: FoodErrors;
}) {
  const error = errors[errorKey.nutrient(nutrientKey)] ?? errors[nutrientKey];
  const isMacro = nutrientKey === 'proteinG' || nutrientKey === 'carbsG' || nutrientKey === 'fatG';
  return (
    <TextField
      label={label}
      inputMode="decimal"
      trailingSuffix={suffix}
      value={draft.nutrients[nutrientKey] ?? ''}
      onChange={(text) => {
        update((current) => ({
          ...current,
          nutrients: { ...current.nutrients, [nutrientKey]: text },
          macrosEdited: current.macrosEdited || isMacro,
        }));
      }}
      {...(error ? { errorMessage: error } : {})}
    />
  );
}

export function FoodFields({
  draft,
  update,
  errors,
  numbersLight,
  energyLabel,
  energySuffix,
  derivedText,
  duplicateOf,
  onModeChange,
  onScan,
  canAddPortion,
}: FoodFieldsProps) {
  const set =
    <K extends keyof FoodDraft>(key: K) =>
    (value: FoodDraft[K]): void => {
      update((current) => ({ ...current, [key]: value }));
    };
  const per100 = draft.mode === 'per100';
  // In label mode the serving size is portions[0], so one row fewer is left for the extra portions.
  const atPortionLimit = draft.portions.length >= (per100 ? PORTIONS_MAX : PORTIONS_MAX - 1);
  const unitText = draft.unit === 'ml' ? LIBRARY_COPY.unitMl : LIBRARY_COPY.unitG;
  const energyError = errors['energy'] ?? errors[errorKey.nutrient('energy')];

  return (
    <div className="flex flex-col gap-5">
      <div className="grid grid-cols-1 gap-3 min-[560px]:grid-cols-2">
        <TextField
          label={LIBRARY_COPY.nameLabel}
          value={draft.name}
          onChange={set('name')}
          autoComplete="off"
          {...(errors['name'] ? { errorMessage: errors['name'] } : {})}
        />
        <TextField
          label={LIBRARY_COPY.brandLabel}
          value={draft.brand}
          onChange={set('brand')}
          autoComplete="off"
          {...(errors['brand'] ? { errorMessage: errors['brand'] } : {})}
        />
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-end gap-2">
          <TextField
            className="min-w-0 flex-1"
            label={LIBRARY_COPY.barcodeLabel}
            description={LIBRARY_COPY.barcodeHelp}
            inputMode="numeric"
            value={draft.barcode}
            onChange={set('barcode')}
            autoComplete="off"
            {...(errors['barcode'] ? { errorMessage: errors['barcode'] } : {})}
          />
          <Button
            variant="secondary"
            aria-label={LIBRARY_COPY.scanLabel}
            leadingIcon={<ScanBarcode aria-hidden="true" className="size-5" />}
            onPress={onScan}
          >
            {LIBRARY_COPY.scan}
          </Button>
        </div>
        {duplicateOf !== null ? (
          <Banner variant="info">{LIBRARY_COPY.barcodeDuplicate(duplicateOf)}</Banner>
        ) : null}
      </div>

      <div className="flex flex-col gap-3">
        <SegmentedControlRow>
          <SegmentedControl
            aria-label={LIBRARY_COPY.entryMode}
            options={MODE_OPTIONS}
            value={draft.mode}
            onChange={onModeChange}
          />
        </SegmentedControlRow>
        <div className="grid grid-cols-1 gap-3 min-[560px]:grid-cols-2">
          {per100 ? null : (
            <TextField
              label={LIBRARY_COPY.servingSize}
              inputMode="decimal"
              trailingSuffix={unitText}
              value={draft.servingSize}
              onChange={set('servingSize')}
              {...(errors['servingSize'] ? { errorMessage: errors['servingSize'] } : {})}
            />
          )}
          <Select<BasisUnit>
            label={LIBRARY_COPY.unitLabel}
            options={UNIT_OPTIONS}
            selectedKey={draft.unit}
            onSelectionChange={set('unit')}
          />
          {per100 ? null : (
            <TextField
              label={LIBRARY_COPY.householdLabel}
              description={LIBRARY_COPY.householdHelp}
              value={draft.household}
              onChange={set('household')}
              autoComplete="off"
              {...(errors['household'] ? { errorMessage: errors['household'] } : {})}
            />
          )}
        </div>
      </div>

      <fieldset className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
        <legend className="mb-1 p-0 text-[length:var(--text-base)] font-semibold text-fg">
          {per100 ? `Nutrition per 100 ${draft.unit}` : LIBRARY_COPY.perServingHeading}
        </legend>
        {numbersLight ? null : (
          <div className="flex flex-col gap-1.5">
            <TextField
              label={energyLabel}
              inputMode="decimal"
              trailingSuffix={energySuffix}
              value={draft.nutrients.energy ?? ''}
              onChange={(text) => {
                update((current) => ({
                  ...current,
                  nutrients: { ...current.nutrients, energy: text },
                }));
              }}
              {...(energyError ? { errorMessage: energyError } : {})}
            />
            {derivedText !== null ? (
              <p
                className="m-0 text-[length:var(--text-sm)] text-fg-muted"
                data-testid="energy-derived"
              >
                {derivedText}
              </p>
            ) : null}
          </div>
        )}
        {numbersLight && energyError ? (
          <p role="alert" className="m-0 text-[length:var(--text-sm)] text-danger-text">
            {energyError}
          </p>
        ) : null}
        <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
          {MAIN_KEYS.map((key) => (
            <NutrientField
              key={key}
              nutrientKey={key}
              label={NUTRIENT_FIELD[key]?.label ?? key}
              suffix={NUTRIENT_FIELD[key]?.unit ?? ''}
              draft={draft}
              update={update}
              errors={errors}
            />
          ))}
        </div>
        <details className="rounded-[var(--radius-md)] border border-line-subtle px-3 py-2">
          <summary className="min-h-[44px] cursor-pointer py-2.5 text-[length:var(--text-sm)] font-medium text-fg">
            {LIBRARY_COPY.moreNutrients}
          </summary>
          <div className="grid grid-cols-1 gap-3 pt-2 pb-2 min-[420px]:grid-cols-2">
            {MORE_KEYS.map((key) => (
              <NutrientField
                key={key}
                nutrientKey={key}
                label={NUTRIENT_FIELD[key]?.label ?? key}
                suffix={NUTRIENT_FIELD[key]?.unit ?? ''}
                draft={draft}
                update={update}
                errors={errors}
              />
            ))}
          </div>
        </details>
      </fieldset>

      <TextField
        label={LIBRARY_COPY.densityLabel}
        description={LIBRARY_COPY.densityHelp}
        inputMode="decimal"
        value={draft.gPerMl}
        onChange={set('gPerMl')}
        {...(errors['gPerMl'] ? { errorMessage: errors['gPerMl'] } : {})}
      />

      <fieldset className="m-0 flex min-w-0 flex-col gap-3 border-0 p-0">
        <legend className="mb-1 p-0 text-[length:var(--text-base)] font-semibold text-fg">
          {LIBRARY_COPY.portionsHeading}
        </legend>
        {draft.portions.map((row, index) => (
          <div key={row.key} className="flex items-start gap-2">
            <TextField
              className="min-w-0 flex-1"
              label={`${LIBRARY_COPY.portionLabelLabel} ${String(index + 1)}`}
              value={row.label}
              onChange={(text) => {
                update((current) => ({
                  ...current,
                  portions: current.portions.map((item) =>
                    item.key === row.key ? { ...item, label: text } : item,
                  ),
                }));
              }}
              autoComplete="off"
              {...(errors[errorKey.portionLabel(row.key)]
                ? { errorMessage: errors[errorKey.portionLabel(row.key)] }
                : {})}
            />
            <TextField
              className="w-32 shrink-0"
              label={LIBRARY_COPY.portionAmountLabel(draft.unit === 'ml' ? 'ml' : 'g')}
              inputMode="decimal"
              value={row.amount}
              onChange={(text) => {
                update((current) => ({
                  ...current,
                  portions: current.portions.map((item) =>
                    item.key === row.key ? { ...item, amount: text } : item,
                  ),
                }));
              }}
              {...(errors[errorKey.portionAmount(row.key)]
                ? { errorMessage: errors[errorKey.portionAmount(row.key)] }
                : {})}
            />
            <IconButton
              className="mt-6"
              aria-label={LIBRARY_COPY.removePortion(row.label)}
              onPress={() => {
                update((current) => ({
                  ...current,
                  portions: current.portions.filter((item) => item.key !== row.key),
                }));
              }}
            >
              <X aria-hidden="true" className="size-5" />
            </IconButton>
          </div>
        ))}
        {errors['portions'] ? (
          <p role="alert" className="m-0 text-[length:var(--text-sm)] text-danger-text">
            {errors['portions']}
          </p>
        ) : null}
        <div className="flex flex-col items-start gap-1">
          <Button
            variant="secondary"
            leadingIcon={<Plus aria-hidden="true" className="size-5" />}
            isDisabled={!canAddPortion || atPortionLimit}
            onPress={() => {
              update((current) => ({
                ...current,
                portions: [...current.portions, { key: newRowKey(), label: '', amount: '' }],
              }));
            }}
          >
            {LIBRARY_COPY.addPortion}
          </Button>
          {atPortionLimit ? (
            <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
              {draft.mode === 'serving'
                ? LIBRARY_COPY.portionsMaxWithServing
                : LIBRARY_COPY.portionsMax}
            </p>
          ) : null}
        </div>
      </fieldset>

      <TextAreaField
        label={LIBRARY_COPY.notesLabel}
        value={draft.notes}
        onChange={set('notes')}
        rows={3}
        {...(errors['notes'] ? { errorMessage: errors['notes'] } : {})}
      />
    </div>
  );
}
