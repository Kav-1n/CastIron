/**
 * Exercise detail panel (PRD TR-1, TR-2, PG-6, PG-8; B6a deliverables 3, 4, 16, 21).
 *
 * Shows `ExerciseHistoryPanel` first (NAV-D P5), then MuscleMap, equipment & load type in plain words,
 * numbered instructions, and Exercise preferences persisted via `upsertByKey('exercisePrefs', ...)`.
 */
import { useState } from 'react';
import { decimalSeparatorFor, parseDecimal } from '@castiron/core/text';
import { fitsGym, missingFor } from '@castiron/core/training';
import { upsertByKey, useRecord, useSettings } from '@/db';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { NumberField } from '@/ui/NumberField';
import { Select, type SelectOption } from '@/ui/Select';
import { TextAreaField, TextField } from '@/ui/TextField';
import { pushToast } from '@/ui/Toast';
import { ExerciseHistoryPanel } from '../components/ExerciseHistoryPanel';
import { MuscleMap } from '../components/MuscleMap';
import { ExerciseGlyphBadge } from '../components/MovementGlyph';
import {
  EQUIPMENT_LABELS,
  formatNeedsLine,
  LOAD_TYPE_LABELS,
  REST_CLASS_LABELS,
  TRACKING_MODE_LABELS,
  TRAINING_COPY,
} from '../copy';
import { useExercisePref, type ExerciseRecord } from '../data';
import { useGyms } from '../gyms';
import { PROGRAM_COPY } from '../progression/copy';
import { ProgressionPauseControl } from '../progression/ProgressionPauseControl';
import { CustomExerciseEditor } from './CustomExerciseEditor';

export interface ExerciseDetailViewProps {
  readonly exercise: ExerciseRecord;
  readonly onEdited?: () => void;
  /** Render the exercise name as an `h2` in the hero (used by the desktop split pane; K85). */
  readonly showTitle?: boolean;
}

const HERO_TITLE_CLASS = [
  'm-0 min-w-0 text-[length:var(--text-xl)] font-bold leading-tight',
  'tracking-[var(--tracking-tight)] text-fg wrap-anywhere',
].join(' ');

export function ExerciseDetailView({
  exercise,
  onEdited,
  showTitle = false,
}: ExerciseDetailViewProps) {
  const settings = useSettings();
  const { active: activeGym } = useGyms();
  const pref = useExercisePref(exercise.id);
  const customRecord = useRecord('customExercises', exercise.customRecordId);

  const [editingCustom, setEditingCustom] = useState(false);

  const sep = decimalSeparatorFor();
  const massUnit = settings.units.mass;

  const prefSyncKey = `${exercise.id}:${String(pref?.updatedAt ?? 'none')}:${String(settings.restDefaults[exercise.restClass])}`;
  const [prevPrefSyncKey, setPrevPrefSyncKey] = useState(prefSyncKey);

  const [restSec, setRestSec] = useState<number>(
    pref?.restSec ?? settings.restDefaults[exercise.restClass],
  );
  const [useCustomRest, setUseCustomRest] = useState<boolean>(pref?.restSec != null);
  const [incrementText, setIncrementText] = useState<string>(
    pref?.increment
      ? new Intl.NumberFormat(undefined, { useGrouping: false, maximumFractionDigits: 2 }).format(
          pref.increment.value,
        )
      : '',
  );
  const [barId, setBarId] = useState<string>(pref?.barId ?? 'default');
  const [notes, setNotes] = useState<string>(pref?.notes ?? '');
  const [prefError, setPrefError] = useState<string | null>(null);

  if (prevPrefSyncKey !== prefSyncKey) {
    setPrevPrefSyncKey(prefSyncKey);
    setRestSec(pref?.restSec ?? settings.restDefaults[exercise.restClass]);
    setUseCustomRest(pref?.restSec != null);
    setIncrementText(
      pref?.increment
        ? new Intl.NumberFormat(undefined, { useGrouping: false, maximumFractionDigits: 2 }).format(
            pref.increment.value,
          )
        : '',
    );
    setBarId(pref?.barId ?? 'default');
    setNotes(pref?.notes ?? '');
    setPrefError(null);
  }

  if (editingCustom && exercise.isCustom && customRecord) {
    return (
      <CustomExerciseEditor
        existing={customRecord}
        readOnly={exercise.readOnly}
        onSaved={() => {
          setEditingCustom(false);
          onEdited?.();
        }}
        onArchived={() => {
          setEditingCustom(false);
          onEdited?.();
        }}
        onCancel={() => {
          setEditingCustom(false);
        }}
      />
    );
  }

  const fits = fitsGym(exercise, activeGym);
  const needsLine = fits ? '' : formatNeedsLine(missingFor(exercise, activeGym));

  const barOptions: readonly SelectOption[] = [
    { id: 'default', label: 'Default gym bar' },
    ...settings.equipment.bars.map((bar) => ({
      id: bar.id,
      label: `${bar.name} (${String(bar.weight.value)} ${bar.weight.unit})`,
    })),
  ];

  const handleSavePrefs = async () => {
    let parsedIncrement: { value: number; unit: typeof massUnit } | null = null;
    if (incrementText.trim().length > 0) {
      const res = parseDecimal(incrementText, { decimalSeparator: sep, allowNegative: false });
      if (!res.ok || res.value <= 0) {
        setPrefError('Enter a positive load increment or leave it blank for default.');
        return;
      }
      parsedIncrement = { value: res.value, unit: massUnit };
    }

    setPrefError(null);
    await upsertByKey('exercisePrefs', exercise.id, {
      restSec: useCustomRest ? Math.max(0, Math.min(3600, Math.round(restSec))) : null,
      increment: parsedIncrement,
      barId: barId === 'default' ? null : barId,
      notes: notes.trim(),
    });
    pushToast({ variant: 'success', message: 'Exercise preferences saved' });
  };

  const handleResumeProgression = async () => {
    await upsertByKey('exercisePrefs', exercise.id, {
      progressionPaused: false,
      pausedReason: null,
    });
    pushToast({ variant: 'success', message: `Progression resumed for ${exercise.name}` });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="flex min-w-0 items-start gap-3">
          <ExerciseGlyphBadge exercise={exercise} size={56} />
          {/* The detail page header carries the name as h1 (Q3-3-18); the split pane passes showTitle
              so the hero renders the exercise name as an h2 (K85). */}
          <div className="flex min-w-0 flex-col justify-center gap-1 self-center">
            <div className="flex flex-wrap items-center gap-2 empty:hidden">
              {showTitle ? <h2 className={HERO_TITLE_CLASS}>{exercise.name}</h2> : null}
              {exercise.isCustom ? (
                <span className="inline-flex items-center rounded-[var(--radius-full)] border border-line-subtle bg-accent-soft px-2.5 py-0.5 text-[length:var(--text-xs)] font-semibold text-accent-text">
                  Custom
                </span>
              ) : null}
              {exercise.archived ? (
                <span className="inline-flex items-center rounded-[var(--radius-full)] border border-line-subtle bg-surface-sunken px-2.5 py-0.5 text-[length:var(--text-xs)] font-semibold text-fg-muted">
                  Archived
                </span>
              ) : null}
            </div>
            {exercise.aliases.length > 0 ? (
              <p className="m-0 text-[length:var(--text-sm)] text-fg-muted wrap-anywhere">
                Also known as: {exercise.aliases.join(', ')}
              </p>
            ) : null}
            {needsLine ? (
              <p className="m-0 text-[length:var(--text-sm)] text-warning-text">{needsLine}</p>
            ) : null}
          </div>
        </div>

        {exercise.isCustom && customRecord ? (
          <Button
            variant="secondary"
            size="sm"
            onPress={() => {
              setEditingCustom(true);
            }}
          >
            Edit exercise
          </Button>
        ) : null}
      </div>

      {exercise.isCustom ? (
        <Banner variant="info">{TRAINING_COPY.customExerciseStrengthNote}</Banner>
      ) : null}

      {pref?.progressionPaused ? (
        <Banner
          variant="warning"
          title="Progression paused"
          actions={
            <Button
              variant="secondary"
              size="sm"
              onPress={() => {
                void handleResumeProgression();
              }}
            >
              Resume progression
            </Button>
          }
        >
          {pref.pausedReason === 'manual'
            ? PROGRAM_COPY.manualPausedBanner(exercise.name)
            : TRAINING_COPY.painPausedBanner(exercise.name)}
        </Banner>
      ) : null}

      <Card title="History & PRs">
        <ExerciseHistoryPanel exerciseId={exercise.id} />
      </Card>

      <Card title="Muscles & setup">
        <div className="flex flex-col gap-4">
          <MuscleMap
            mode="roles"
            primary={exercise.primaryMuscles}
            secondary={exercise.secondaryMuscles}
          />
          {/* Setup facts as sunken tiles; rem-based columns drop to one at 200 % text on narrow phones. */}
          <dl className="m-0 grid grid-cols-[repeat(auto-fit,minmax(min(8.5rem,100%),1fr))] gap-2 border-t border-line-subtle pt-3">
            {(
              [
                ['Equipment', EQUIPMENT_LABELS[exercise.equipment]],
                ['Load type', LOAD_TYPE_LABELS[exercise.loadType]],
                ['Tracking', TRACKING_MODE_LABELS[exercise.trackingMode]],
                ['Rest class', REST_CLASS_LABELS[exercise.restClass]],
              ] as const
            ).map(([term, value]) => (
              <div
                key={term}
                className="flex min-w-0 flex-col gap-0.5 rounded-[var(--radius-sm)] bg-surface-sunken px-3 py-2"
              >
                <dt className="text-[length:var(--text-xs)] font-medium text-fg-muted">{term}</dt>
                <dd className="m-0 text-[length:var(--text-sm)] font-semibold text-fg wrap-anywhere">
                  {value}
                </dd>
              </div>
            ))}
          </dl>
        </div>
      </Card>

      {exercise.instructions.length > 0 ? (
        <Card title="Instructions">
          <ol className="m-0 flex flex-col gap-2 pl-5 text-[length:var(--text-sm)] leading-relaxed text-fg">
            {exercise.instructions.map((step, i) => (
              <li key={i}>{step}</li>
            ))}
          </ol>
        </Card>
      ) : null}

      <Card title="Exercise preferences">
        <div className="flex flex-col gap-4">
          {prefError ? <Banner variant="danger">{prefError}</Banner> : null}

          <div className="flex flex-col gap-2">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[length:var(--text-sm)] font-medium text-fg">
                Custom rest timer
              </span>
              <Button
                variant="ghost"
                size="sm"
                onPress={() => {
                  setUseCustomRest((prev) => !prev);
                }}
              >
                {useCustomRest ? 'Use class default' : 'Set override'}
              </Button>
            </div>
            {useCustomRest ? (
              <NumberField
                label="Rest timer (seconds)"
                value={restSec}
                onChange={setRestSec}
                minValue={0}
                maxValue={3600}
                step={15}
                unit="s"
                formatOptions={{ useGrouping: false }}
              />
            ) : (
              <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
                Using {REST_CLASS_LABELS[exercise.restClass].toLowerCase()} default (
                {settings.restDefaults[exercise.restClass]} s).
              </p>
            )}
          </div>

          <TextField
            label={`Load increment (${massUnit}, optional)`}
            inputMode="decimal"
            value={incrementText}
            onChange={setIncrementText}
            placeholder={String(
              exercise.defaultIncrement[massUnit] || (massUnit === 'kg' ? 2.5 : 5),
            )}
          />

          {exercise.loadType === 'barbell' || exercise.loadType === 'plateLoaded' ? (
            <Select
              label="Default bar"
              options={barOptions}
              selectedKey={barId}
              onSelectionChange={setBarId}
            />
          ) : null}

          <TextAreaField
            label="Exercise notes"
            value={notes}
            onChange={setNotes}
            placeholder="Grip width, seat pin number, cues…"
            rows={3}
          />

          <ProgressionPauseControl
            exerciseId={exercise.id}
            exerciseName={exercise.name}
            pref={pref}
            isDisabled={exercise.readOnly}
          />

          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="primary"
              onPress={() => {
                void handleSavePrefs();
              }}
            >
              Save preferences
            </Button>
          </div>
        </div>
      </Card>
    </div>
  );
}
