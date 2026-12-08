/**
 * Custom Exercise Editor (PRD TR-2, B6a deliverable 4, `screens/train.md` Route 6).
 *
 * Creates or edits a `customExercises` record, validated against B1's schema.
 * Supports archiving (`archived: true`) with Undo instead of hard delete so past workouts keep names.
 */
import { useState, type SyntheticEvent } from 'react';
import {
  ALIASES_MAX,
  CustomExerciseFields,
  EQUIPMENT,
  LOAD_TYPES,
  MUSCLES,
  NAME_MAX,
  REST_CLASSES,
  TRACKING_MODES,
  type Equipment,
  type LoadType,
  type Muscle,
  type RestClass,
  type TableRecord,
  type TrackingMode,
} from '@castiron/core/schema';
import { decimalSeparatorFor, parseDecimal } from '@castiron/core/text';
import { put, useSettings } from '@/db';
import { Banner, ReadOnlyGuard } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { Select, type SelectOption } from '@/ui/Select';
import { Checkbox, Switch } from '@/ui/Switch';
import { TextField } from '@/ui/TextField';
import { pushToast } from '@/ui/Toast';
import {
  EQUIPMENT_LABELS,
  LOAD_TYPE_LABELS,
  MUSCLE_LABELS,
  REST_CLASS_LABELS,
  TRACKING_MODE_LABELS,
  TRAINING_COPY,
} from '../copy';

export interface CustomExerciseEditorProps {
  readonly existing?: TableRecord<'customExercises'> | null;
  readonly readOnly?: boolean;
  readonly onSaved: (record: TableRecord<'customExercises'>) => void;
  readonly onCancel: () => void;
  readonly onArchived?: (record: TableRecord<'customExercises'>) => void;
}

const EQUIPMENT_OPTIONS: readonly SelectOption<Equipment>[] = EQUIPMENT.map((id) => ({
  id,
  label: EQUIPMENT_LABELS[id],
}));

const LOAD_TYPE_OPTIONS: readonly SelectOption<LoadType>[] = LOAD_TYPES.map((id) => ({
  id,
  label: LOAD_TYPE_LABELS[id],
}));

const TRACKING_MODE_OPTIONS: readonly SelectOption<TrackingMode>[] = TRACKING_MODES.map((id) => ({
  id,
  label: TRACKING_MODE_LABELS[id],
}));

const REST_CLASS_OPTIONS: readonly SelectOption<RestClass>[] = REST_CLASSES.map((id) => ({
  id,
  label: REST_CLASS_LABELS[id],
}));

function formatNumberDraft(value: number): string {
  return new Intl.NumberFormat(undefined, { useGrouping: false, maximumFractionDigits: 2 }).format(
    value,
  );
}

export function CustomExerciseEditor({
  existing = null,
  readOnly = false,
  onSaved,
  onCancel,
  onArchived,
}: CustomExerciseEditorProps) {
  const settings = useSettings();
  const massUnit = settings.units.mass;
  const sep = decimalSeparatorFor();

  const [name, setName] = useState(existing?.name ?? '');
  const [aliasesText, setAliasesText] = useState(existing?.aliases.join(', ') ?? '');
  const [equipment, setEquipment] = useState<Equipment>(existing?.equipment ?? 'barbell');
  const [loadType, setLoadType] = useState<LoadType>(existing?.loadType ?? 'barbell');
  const [trackingMode, setTrackingMode] = useState<TrackingMode>(
    existing?.trackingMode ?? 'weightReps',
  );
  const [primaryMuscles, setPrimaryMuscles] = useState<Muscle[]>(
    existing ? [...existing.muscles.primary] : [],
  );
  const [secondaryMuscles, setSecondaryMuscles] = useState<Muscle[]>(
    existing ? [...existing.muscles.secondary] : [],
  );
  const [unilateral, setUnilateral] = useState(existing?.unilateral ?? false);
  const [incrementText, setIncrementText] = useState(
    existing?.increment ? formatNumberDraft(existing.increment.value) : '',
  );
  const [bwFractionText, setBwFractionText] = useState(
    existing && existing.bodyweightFraction > 0
      ? formatNumberDraft(existing.bodyweightFraction)
      : '1',
  );
  const [restClass, setRestClass] = useState<RestClass>(existing?.restClass ?? 'compound');

  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const togglePrimary = (muscle: Muscle, selected: boolean) => {
    if (selected) {
      setPrimaryMuscles((prev) => (prev.includes(muscle) ? prev : [...prev, muscle]));
      setSecondaryMuscles((prev) => prev.filter((m) => m !== muscle));
    } else {
      setPrimaryMuscles((prev) => prev.filter((m) => m !== muscle));
    }
  };

  const toggleSecondary = (muscle: Muscle, selected: boolean) => {
    if (selected) {
      setSecondaryMuscles((prev) => (prev.includes(muscle) ? prev : [...prev, muscle]));
      setPrimaryMuscles((prev) => prev.filter((m) => m !== muscle));
    } else {
      setSecondaryMuscles((prev) => prev.filter((m) => m !== muscle));
    }
  };

  const handleSubmit = async (event: SyntheticEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (readOnly || saving) return;

    const trimmedName = name.trim();
    if (trimmedName.length === 0 || primaryMuscles.length === 0) {
      setErrorMessage('Name and at least one primary muscle are required.');
      return;
    }
    if (trimmedName.length > NAME_MAX) {
      setErrorMessage(`Exercise name can be at most ${String(NAME_MAX)} characters.`);
      return;
    }

    const aliases = aliasesText
      .split(',')
      .map((s) => s.trim())
      .filter((s) => s.length > 0)
      .slice(0, ALIASES_MAX);

    let increment: { value: number; unit: typeof massUnit } | null = null;
    if (incrementText.trim().length > 0) {
      const parsed = parseDecimal(incrementText, { decimalSeparator: sep, allowNegative: false });
      if (!parsed.ok || parsed.value <= 0) {
        setErrorMessage('Enter a positive number for default increment.');
        return;
      }
      increment = { value: parsed.value, unit: existing?.increment?.unit ?? massUnit };
    }

    let bodyweightFraction = 0;
    if (loadType === 'bodyweight') {
      const parsed = parseDecimal(bwFractionText, { decimalSeparator: sep, allowNegative: false });
      if (!parsed.ok || parsed.value < 0 || parsed.value > 1) {
        setErrorMessage('Bodyweight fraction must be between 0 and 1.');
        return;
      }
      bodyweightFraction = parsed.value;
    }

    const fields = {
      name: trimmedName,
      aliases,
      equipment,
      loadType,
      trackingMode,
      muscles: { primary: primaryMuscles, secondary: secondaryMuscles },
      unilateral,
      increment,
      bodyweightFraction,
      restClass,
      archived: existing?.archived ?? false,
    };

    const validation = CustomExerciseFields.safeParse(fields);
    if (!validation.success) {
      setErrorMessage(validation.error.issues[0]?.message ?? 'Please check the fields above.');
      return;
    }

    setErrorMessage(null);
    setSaving(true);
    try {
      const saved = await put('customExercises', {
        id: existing?.id ?? crypto.randomUUID(),
        ...fields,
      });
      pushToast({
        variant: 'success',
        message: existing ? `Updated ${saved.name}` : `Created ${saved.name}`,
      });
      onSaved(saved);
    } catch {
      setErrorMessage('Could not save this exercise. Check storage and try again.');
    } finally {
      setSaving(false);
    }
  };

  const handleArchiveToggle = async () => {
    if (!existing || readOnly) return;
    const nextArchived = !existing.archived;
    const baseRecord = {
      id: existing.id,
      name: existing.name,
      aliases: existing.aliases,
      equipment: existing.equipment,
      loadType: existing.loadType,
      trackingMode: existing.trackingMode,
      muscles: existing.muscles,
      unilateral: existing.unilateral,
      increment: existing.increment,
      bodyweightFraction: existing.bodyweightFraction,
      restClass: existing.restClass,
    };
    const updated = await put('customExercises', { ...baseRecord, archived: nextArchived });
    pushToast({
      variant: 'undo',
      message: nextArchived ? `Archived ${existing.name}` : `Restored ${existing.name}`,
      action: {
        label: 'Undo',
        onAction: async () => {
          await put('customExercises', { ...baseRecord, archived: existing.archived });
        },
      },
    });
    onArchived?.(updated);
  };

  return (
    <ReadOnlyGuard isReadOnly={readOnly}>
      <form
        onSubmit={(e) => {
          void handleSubmit(e);
        }}
        className="flex flex-col gap-4"
        noValidate
      >
        <Banner variant="info">{TRAINING_COPY.customExerciseStrengthNote}</Banner>

        {errorMessage ? (
          <Banner variant="danger" title="Check exercise details">
            {errorMessage}
          </Banner>
        ) : null}

        <Card title={existing ? 'Edit custom exercise' : 'New custom exercise'}>
          <div className="flex flex-col gap-4">
            <TextField
              label="Name"
              value={name}
              onChange={setName}
              isRequired
              maxLength={NAME_MAX}
              placeholder="e.g. Deficit Seal Row"
              description={`${String(name.length)} / ${String(NAME_MAX)} characters`}
            />

            <TextField
              label="Aliases (optional)"
              value={aliasesText}
              onChange={setAliasesText}
              placeholder="Comma-separated search names"
              description={`Up to ${String(ALIASES_MAX)} alternative names for search.`}
            />

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <Select
                label="Equipment"
                options={EQUIPMENT_OPTIONS}
                selectedKey={equipment}
                onSelectionChange={setEquipment}
              />
              <Select
                label="Load type"
                options={LOAD_TYPE_OPTIONS}
                selectedKey={loadType}
                onSelectionChange={setLoadType}
              />
              <Select
                label="Tracking mode"
                options={TRACKING_MODE_OPTIONS}
                selectedKey={trackingMode}
                onSelectionChange={setTrackingMode}
              />
              <Select
                label="Rest class"
                options={REST_CLASS_OPTIONS}
                selectedKey={restClass}
                onSelectionChange={setRestClass}
              />
            </div>

            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <TextField
                label={`Default increment (${existing?.increment?.unit ?? massUnit}, optional)`}
                inputMode="decimal"
                value={incrementText}
                onChange={setIncrementText}
                placeholder={massUnit === 'kg' ? '2.5' : '5'}
              />

              {loadType === 'bodyweight' ? (
                <TextField
                  label="Bodyweight fraction (0–1)"
                  inputMode="decimal"
                  value={bwFractionText}
                  onChange={setBwFractionText}
                  description="Share of your bodyweight moved, e.g. 1 for pull-ups or 0.65 for push-ups."
                />
              ) : null}
            </div>

            <Switch
              isSelected={unilateral}
              onChange={setUnilateral}
              description="Performed one arm or leg at a time."
            >
              Unilateral exercise
            </Switch>
          </div>
        </Card>

        <Card title="Primary muscles">
          <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
            {MUSCLES.map((muscle) => (
              <Checkbox
                key={`primary-${muscle}`}
                isSelected={primaryMuscles.includes(muscle)}
                onChange={(selected) => {
                  togglePrimary(muscle, selected);
                }}
              >
                {MUSCLE_LABELS[muscle]}
              </Checkbox>
            ))}
          </div>
        </Card>

        <Card title="Secondary muscles (optional)">
          <div className="grid grid-cols-2 gap-1 sm:grid-cols-3">
            {MUSCLES.map((muscle) => (
              <Checkbox
                key={`secondary-${muscle}`}
                isSelected={secondaryMuscles.includes(muscle)}
                onChange={(selected) => {
                  toggleSecondary(muscle, selected);
                }}
              >
                {MUSCLE_LABELS[muscle]}
              </Checkbox>
            ))}
          </div>
        </Card>

        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Button type="submit" variant="primary" isDisabled={saving}>
              {existing ? 'Save changes' : 'Create exercise'}
            </Button>
            <Button variant="secondary" onPress={onCancel}>
              Cancel
            </Button>
          </div>

          {existing ? (
            <Button
              variant="ghost"
              onPress={() => {
                void handleArchiveToggle();
              }}
            >
              {existing.archived ? 'Restore exercise' : 'Archive exercise'}
            </Button>
          ) : null}
        </div>
      </form>
    </ReadOnlyGuard>
  );
}
