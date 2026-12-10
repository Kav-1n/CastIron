/**
 * Settings > Training & Rest section (`id: 'training'`, B6a deliverable 17,
 * `screens/account-settings-data.md` §3).
 *
 * Manages effort tracking (`rir | rpe | off`), auto-start rest timer, rest defaults per class,
 * screen wake lock, haptics, and sound. B6b appends the readiness prompt toggle here later.
 */
import { useEffect, useRef, useState } from 'react';
import {
  REST_CLASSES,
  type RestClass,
  type RestDefaults,
  type TrainingPrefs,
} from '@castiron/core/schema';
import { getSettings, put, useSettings } from '@/db';
import { Card } from '@/ui/Card';
import { NumberField } from '@/ui/NumberField';
import { SegmentedControl, SegmentedControlRow, type SegmentedOption } from '@/ui/RadioGroup';
import { Switch } from '@/ui/Switch';
import { REST_CLASS_LABELS } from '../copy';
import { READINESS_COPY } from '../progression/copy';

const EFFORT_OPTIONS: readonly SegmentedOption<TrainingPrefs['effort']>[] = [
  { value: 'rir', label: 'RIR' },
  { value: 'rpe', label: 'RPE' },
  { value: 'off', label: 'Off' },
];

export function TrainingSettingsSection() {
  const settings = useSettings();
  const [savedNotice, setSavedNotice] = useState(false);
  const savedTimerRef = useRef<number | null>(null);
  const writeChainRef = useRef<Promise<void>>(Promise.resolve());

  useEffect(
    () => () => {
      if (savedTimerRef.current !== null) {
        window.clearTimeout(savedTimerRef.current);
      }
    },
    [],
  );

  const flashSaved = () => {
    setSavedNotice(true);
    if (savedTimerRef.current !== null) {
      window.clearTimeout(savedTimerRef.current);
    }
    savedTimerRef.current = window.setTimeout(() => {
      savedTimerRef.current = null;
      setSavedNotice(false);
    }, 1800);
  };

  const enqueueWrite = (fn: () => Promise<void>) => {
    const next = writeChainRef.current.then(fn, fn);
    writeChainRef.current = next;
    return next;
  };

  const patchTraining = (patch: Partial<TrainingPrefs>) =>
    enqueueWrite(async () => {
      const current = await getSettings();
      await put('settings', {
        ...current,
        training: { ...current.training, ...patch },
      });
      flashSaved();
    });

  const patchRestDefault = (cls: RestClass, seconds: number) =>
    enqueueWrite(async () => {
      if (!Number.isFinite(seconds)) return;
      const clamped = Math.max(0, Math.min(3600, Math.round(seconds)));
      const current = await getSettings();
      const nextRest: RestDefaults = { ...current.restDefaults, [cls]: clamped };
      await put('settings', {
        ...current,
        restDefaults: nextRest,
      });
      flashSaved();
    });

  return (
    <div className="flex flex-col gap-4">
      <div className="flex min-h-[20px] items-center justify-end">
        {savedNotice ? (
          <span
            role="status"
            className="text-[length:var(--text-xs)] font-medium text-success-text"
          >
            Saved
          </span>
        ) : null}
      </div>

      <Card title="Effort tracking">
        <div className="flex flex-col gap-2">
          <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
            Choose whether each set row tracks Reps in Reserve (RIR), RPE, or hides the effort
            column.
          </p>
          <SegmentedControlRow>
            <SegmentedControl
              aria-label="Effort tracking mode"
              options={EFFORT_OPTIONS}
              value={settings.training.effort}
              onChange={(effort) => {
                void patchTraining({ effort });
              }}
            />
          </SegmentedControlRow>
        </div>
      </Card>

      <Card title="Rest timer">
        <div className="flex flex-col gap-4">
          <Switch
            isSelected={settings.training.autoStartRest}
            onChange={(autoStartRest) => {
              void patchTraining({ autoStartRest });
            }}
            description="Starts automatically when you check off a set (or finish a superset round)."
          >
            Auto-start rest timer
          </Switch>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            {REST_CLASSES.map((cls) => (
              <NumberField
                key={cls}
                label={REST_CLASS_LABELS[cls]}
                value={settings.restDefaults[cls]}
                onChange={(val) => {
                  void patchRestDefault(cls, val);
                }}
                minValue={0}
                maxValue={3600}
                step={15}
                unit="s"
                formatOptions={{ useGrouping: false }}
              />
            ))}
          </div>
        </div>
      </Card>

      <Card title="During a workout">
        <div className="flex flex-col gap-3">
          <Switch
            isSelected={settings.training.wakeLock}
            onChange={(wakeLock) => {
              void patchTraining({ wakeLock });
            }}
            description="Keeps screen awake during active workouts"
          >
            Screen wake lock
          </Switch>

          <Switch
            isSelected={settings.training.haptics}
            onChange={(haptics) => {
              void patchTraining({ haptics });
            }}
            description="Gentle tactile tick when rest completes, where supported."
          >
            Haptics
          </Switch>

          <Switch
            isSelected={settings.training.sound}
            onChange={(sound) => {
              void patchTraining({ sound });
            }}
            description="Short tone when the rest timer finishes while the app is open."
          >
            Rest timer sound
          </Switch>

          <Switch
            isSelected={settings.training.readinessPrompt}
            onChange={(readinessPrompt) => {
              void patchTraining({ readinessPrompt });
            }}
            description={READINESS_COPY.settingsDescription}
          >
            {READINESS_COPY.settingsLabel}
          </Switch>
        </div>
      </Card>
    </div>
  );
}
