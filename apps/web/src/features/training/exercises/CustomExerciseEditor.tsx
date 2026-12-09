/**
 * Custom Exercise Editor (PRD TR-2, B6a deliverable 4, `screens/train.md` Route 6).
 *
 * Creates or edits a `customExercises` record, validated against B1's schema.
 * Supports archiving (`archived: true`) with Undo instead of hard delete so past workouts keep names.
 */
import {
  useEffect,
  useId,
  useRef,
  useState,
  useSyncExternalStore,
  type SyntheticEvent,
} from 'react';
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
import { Switch } from '@/ui/Switch';
import { TextField } from '@/ui/TextField';
import { pushToast } from '@/ui/Toast';
import { ToggleButton } from '@/ui/ToggleButton';
import { ExerciseGlyphBadge } from '../components/MovementGlyph';
import { MuscleMap } from '../components/MuscleMap';
import { useActiveWorkout } from '../data';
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

const CUSTOM_EXERCISE_COPY = {
  musclesHint: 'Pick at least one primary muscle. A muscle is either primary or secondary.',
  primaryHint: 'The muscles that do most of the work. They count as a full set in weekly volume.',
  secondaryHint: 'Optional helpers. They count as half a set.',
  previewTitle: 'Preview',
  previewUnnamed: 'Your exercise',
  previewNoMuscles: 'Pick muscles to see them on the map.',
} as const;

/** The desktop breakpoint (`ia.md` §1.3, SplitPane): the preview pane mounts only from here. */
const WIDE_QUERY = '(min-width: 1024px)';

function subscribeWide(onChange: () => void): () => void {
  if (typeof window.matchMedia !== 'function') return () => undefined;
  const list = window.matchMedia(WIDE_QUERY);
  list.addEventListener('change', onChange);
  return () => {
    list.removeEventListener('change', onChange);
  };
}

/** True from 1024 px. The preview (and the muscle map's canvas chunk) then never loads on phones. */
function useWideLayout(): boolean {
  return useSyncExternalStore(
    subscribeWide,
    () => typeof window.matchMedia === 'function' && window.matchMedia(WIDE_QUERY).matches,
    () => false,
  );
}

/**
 * One muscle list as chips (Q3-3-17), like the add-exercise filters: each muscle is a toggle button, and the
 * group's visible label names the list for screen readers ("Primary, group" then "Chest, toggle button").
 */
function MuscleChipPicker({
  label,
  description,
  selected,
  onToggle,
}: {
  readonly label: string;
  readonly description: string;
  readonly selected: readonly Muscle[];
  readonly onToggle: (muscle: Muscle, selected: boolean) => void;
}) {
  const labelId = useId();
  const descriptionId = useId();
  return (
    <div
      role="group"
      aria-labelledby={labelId}
      aria-describedby={descriptionId}
      className="flex flex-col gap-2"
    >
      <div className="flex flex-col gap-0.5">
        <h3 id={labelId} className="m-0 text-[length:var(--text-base)] font-semibold text-fg">
          {label}
          {selected.length > 0 ? (
            <span className="font-normal text-fg-muted"> · {String(selected.length)} selected</span>
          ) : null}
        </h3>
        <p id={descriptionId} className="m-0 text-[length:var(--text-sm)] text-fg-muted">
          {description}
        </p>
      </div>
      <div className="flex flex-wrap gap-2">
        {MUSCLES.map((muscle) => (
          <ToggleButton
            key={muscle}
            isSelected={selected.includes(muscle)}
            onChange={(isSelected) => {
              onToggle(muscle, isSelected);
            }}
            className="px-3 text-[length:var(--text-sm)]"
          >
            {MUSCLE_LABELS[muscle]}
          </ToggleButton>
        ))}
      </div>
    </div>
  );
}

/** The right pane from 1024 px: the movement glyph the library will show, and the muscle map of the picks. */
function CustomExercisePreview({
  name,
  equipment,
  trackingMode,
  primary,
  secondary,
}: {
  readonly name: string;
  readonly equipment: Equipment;
  readonly trackingMode: TrackingMode;
  readonly primary: readonly Muscle[];
  readonly secondary: readonly Muscle[];
}) {
  const trimmed = name.trim();
  const firstPrimary = primary[0];
  return (
    <aside
      aria-label={CUSTOM_EXERCISE_COPY.previewTitle}
      className="min-w-0 @[52rem]:sticky @[52rem]:top-24"
    >
      <Card title={CUSTOM_EXERCISE_COPY.previewTitle}>
        <div className="flex flex-col gap-4">
          <div className="flex min-w-0 items-center gap-3">
            <ExerciseGlyphBadge
              exercise={{ movementPattern: null, primaryMuscles: primary, trackingMode }}
              size={56}
            />
            <div className="flex min-w-0 flex-col gap-0.5">
              <span
                className={`text-[length:var(--text-base)] font-semibold wrap-anywhere ${trimmed ? 'text-fg' : 'text-fg-muted'}`}
              >
                {trimmed || CUSTOM_EXERCISE_COPY.previewUnnamed}
              </span>
              <span className="text-[length:var(--text-sm)] text-fg-muted">
                {EQUIPMENT_LABELS[equipment]}
                {firstPrimary !== undefined ? ` · ${MUSCLE_LABELS[firstPrimary]}` : ''}
              </span>
            </div>
          </div>
          <MuscleMap mode="roles" primary={primary} secondary={secondary} />
          {primary.length === 0 && secondary.length === 0 ? (
            <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
              {CUSTOM_EXERCISE_COPY.previewNoMuscles}
            </p>
          ) : null}
        </div>
      </Card>
    </aside>
  );
}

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
  // Counts failed submits, so a second tap with the same invalid fields brings the message back into view too.
  const [errorSeq, setErrorSeq] = useState(0);
  const [saving, setSaving] = useState(false);
  const wide = useWideLayout();
  const errorRef = useRef<HTMLDivElement>(null);
  // On phones the floating workout bar sits just above the tab bar, where a sticky action bar would ride under it.
  const workoutActive = Boolean(useActiveWorkout());

  const fail = (message: string) => {
    setErrorMessage(message);
    setErrorSeq((n) => n + 1);
  };

  // Create sits at the bottom, so bring the message at the top into view on every failed submit.
  useEffect(() => {
    if (errorMessage === null || errorSeq === 0) return;
    const banner = errorRef.current;
    // jsdom has no scrollIntoView; browsers all do.
    if (banner && 'scrollIntoView' in banner) banner.scrollIntoView({ block: 'nearest' });
  }, [errorMessage, errorSeq]);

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
      fail('Name and at least one primary muscle are required.');
      return;
    }
    if (trimmedName.length > NAME_MAX) {
      fail(`Exercise name can be at most ${String(NAME_MAX)} characters.`);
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
        fail('Enter a positive number for default increment.');
        return;
      }
      increment = { value: parsed.value, unit: existing?.increment?.unit ?? massUnit };
    }

    let bodyweightFraction = 0;
    if (loadType === 'bodyweight') {
      const parsed = parseDecimal(bwFractionText, { decimalSeparator: sep, allowNegative: false });
      if (!parsed.ok || parsed.value < 0 || parsed.value > 1) {
        fail('Bodyweight fraction must be between 0 and 1.');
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
      fail(validation.error.issues[0]?.message ?? 'Please check the fields above.');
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
      fail('Could not save this exercise. Check storage and try again.');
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

  const fieldsCard = (
    // No card title (Q3-3-17): the page header already says "New custom exercise".
    <Card>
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
  );

  const musclesCard = (
    <Card title="Muscles">
      <div className="flex flex-col gap-5">
        <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
          {CUSTOM_EXERCISE_COPY.musclesHint}
        </p>
        <MuscleChipPicker
          label="Primary"
          description={CUSTOM_EXERCISE_COPY.primaryHint}
          selected={primaryMuscles}
          onToggle={togglePrimary}
        />
        <MuscleChipPicker
          label="Secondary"
          description={CUSTOM_EXERCISE_COPY.secondaryHint}
          selected={secondaryMuscles}
          onToggle={toggleSecondary}
        />
      </div>
    </Card>
  );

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

        <div ref={errorRef} className="scroll-mt-24 empty:hidden">
          {errorMessage ? (
            <Banner variant="danger" title="Check exercise details">
              {errorMessage}
            </Banner>
          ) : null}
        </div>

        {/* From 1024 px a preview pane sits beside the form (Q3-3-17); where the column is too narrow for it
            (editing inside the 760 px detail column) it stacks under the form instead. */}
        <div className="@container">
          <div className="grid grid-cols-1 gap-4 @[52rem]:grid-cols-[minmax(0,1fr)_18rem] @[52rem]:items-start @[52rem]:gap-6">
            <div className="flex min-w-0 flex-col gap-4">
              {fieldsCard}
              {musclesCard}
            </div>
            {wide ? (
              <CustomExercisePreview
                name={name}
                equipment={equipment}
                trackingMode={trackingMode}
                primary={primaryMuscles}
                secondary={secondaryMuscles}
              />
            ) : null}
          </div>
        </div>

        {/* The editors' sticky action bar: it rides above the tab bar on phones and at the bottom of the window on
            desktop, with the main action last (on the right). While a workout runs, phones show the floating workout
            bar in that place, so there the actions simply end the form (the shell keeps room for the bar under it)
            instead of riding under the bar. From 1024 px the bar floats bottom-right (380 px wide, 24 px in), so the
            actions stay sticky and keep clear of it on the right. */}
        <div
          data-testid="custom-exercise-actions"
          className={`${workoutActive ? 'lg:sticky lg:pr-[calc(380px+2.25rem)]' : 'sticky lg:px-6'} bottom-[calc(var(--tabbar-h)+var(--safe-bottom))] z-[var(--z-sticky)] -mx-4 flex flex-wrap items-center gap-2 border-t border-line-subtle bg-surface px-4 py-3 lg:bottom-0 lg:-mx-6 lg:pl-6`}
        >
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
          <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
            <Button variant="secondary" onPress={onCancel}>
              Cancel
            </Button>
            <Button type="submit" variant="primary" isDisabled={saving}>
              {existing ? 'Save changes' : 'Create exercise'}
            </Button>
          </div>
        </div>
      </form>
    </ReadOnlyGuard>
  );
}
