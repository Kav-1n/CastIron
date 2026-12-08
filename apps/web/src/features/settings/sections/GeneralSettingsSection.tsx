/**
 * Settings > Units & Display (`id: 'general'`, B8 deliverable 2, `screens/account-settings-data.md` §1).
 *
 * Synced preferences (`settings.units`, `settings.training.weekStart`) save through `@/db` with a
 * serialized write chain, `"Saved"` status indicator, and `ReadOnlyGuard`. Device-local accessibility
 * preferences (`castiron.shortcuts.enabled` and `castiron.toast.persist`) stay in `localStorage` via
 * `@/lib/storage` and `@/ui/Toast` (never importing `app/commands.tsx`).
 */
import { useEffect, useId, useRef, useState, useSyncExternalStore } from 'react';
import { Link } from '@tanstack/react-router';
import {
  SINGLETON_IDS,
  type EnergyUnit,
  type LengthUnit,
  type MassUnit,
  type TrainingPrefs,
  type UnitPrefs,
  type VolumeUnit,
} from '@castiron/core/schema';
import { Target } from 'lucide-react';
import { getSettings, isReadOnlyRecord, put, useRecord, useSettings } from '@/db';
import { readBooleanStorage, subscribeDeviceKey, writeBooleanStorage } from '@/lib/storage';
import {
  getThemePreference,
  setThemePreference,
  subscribeTheme,
  type ThemePreference,
} from '@/lib/theme';
import { requestUpdateCheck } from '@/lib/updateStatus';
import { ReadOnlyGuard } from '@/ui/Banner';
import { Card, ListGroup, ListRowContent } from '@/ui/Card';
import { SegmentedControl, type SegmentedOption } from '@/ui/RadioGroup';
import { Switch } from '@/ui/Switch';
import { useToastPersistence } from '@/ui/Toast';
import { SETTINGS_COPY } from '../copy';

const THEME_OPTIONS: readonly SegmentedOption<ThemePreference>[] = [
  { value: 'system', label: SETTINGS_COPY.appearanceSystem },
  { value: 'light', label: SETTINGS_COPY.appearanceLight },
  { value: 'dark', label: SETTINGS_COPY.appearanceDark },
];

const MASS_OPTIONS: readonly SegmentedOption<MassUnit>[] = [
  { value: 'kg', label: 'Kilograms (kg)' },
  { value: 'lb', label: 'Pounds (lb)' },
];

const LENGTH_OPTIONS: readonly SegmentedOption<LengthUnit>[] = [
  { value: 'cm', label: 'Centimetres (cm)' },
  { value: 'in', label: 'Inches (in)' },
];

const VOLUME_OPTIONS: readonly SegmentedOption<VolumeUnit>[] = [
  { value: 'ml', label: 'Millilitres (ml)' },
  { value: 'floz', label: 'Fluid ounces (fl oz)' },
];

const ENERGY_OPTIONS: readonly SegmentedOption<EnergyUnit>[] = [
  { value: 'kcal', label: 'Calories (kcal)' },
  { value: 'kj', label: 'Kilojoules (kJ)' },
];

type WeekStartOption = '0' | '1';

const WEEK_START_OPTIONS: readonly SegmentedOption<WeekStartOption>[] = [
  { value: '1', label: 'Monday' },
  { value: '0', label: 'Sunday' },
];

function getShortcutsSnapshot(): boolean {
  return readBooleanStorage('castiron.shortcuts.enabled', true);
}

function subscribeShortcuts(listener: () => void): () => void {
  return subscribeDeviceKey('castiron.shortcuts.enabled', listener);
}

function subscribeThemePreference(listener: () => void): () => void {
  return subscribeTheme(() => {
    listener();
  });
}

export function GeneralSettingsSection() {
  const settings = useSettings();
  const settingsRow = useRecord('settings', SINGLETON_IDS.settings);
  const isReadOnly = Boolean(settingsRow && isReadOnlyRecord('settings', settingsRow));

  const themePreference = useSyncExternalStore<ThemePreference>(
    subscribeThemePreference,
    getThemePreference,
    () => 'system',
  );
  const shortcutsEnabled = useSyncExternalStore(
    subscribeShortcuts,
    getShortcutsSnapshot,
    () => true,
  );
  const [persistUndo, setPersistUndo] = useToastPersistence();

  const [savedNotice, setSavedNotice] = useState(false);
  const [updateMessage, setUpdateMessage] = useState<string | null>(null);
  const massLabelId = useId();
  const lengthLabelId = useId();
  const volumeLabelId = useId();
  const energyLabelId = useId();
  const weekStartLabelId = useId();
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

  const patchUnits = (patch: Partial<UnitPrefs>) =>
    enqueueWrite(async () => {
      const current = await getSettings();
      await put('settings', {
        ...current,
        units: { ...current.units, ...patch },
      });
      flashSaved();
    });

  const patchTraining = (patch: Partial<TrainingPrefs>) =>
    enqueueWrite(async () => {
      const current = await getSettings();
      await put('settings', {
        ...current,
        training: { ...current.training, ...patch },
      });
      flashSaved();
    });

  const handleCheckUpdate = () => {
    setUpdateMessage(null);
    void requestUpdateCheck().then((outcome) => {
      setUpdateMessage(SETTINGS_COPY.updateCheck[outcome]);
    });
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="flex min-h-[20px] items-center justify-end">
        {/* Always mounted, so a screen reader announces the first message too; empty it takes no space. */}
        <span
          role="status"
          className={`text-[length:var(--text-xs)] font-medium text-fg-muted${updateMessage ? ' mr-3' : ''}`}
        >
          {updateMessage}
        </span>
        {savedNotice ? (
          <span
            role="status"
            className="text-[length:var(--text-xs)] font-medium text-success-text"
          >
            Saved
          </span>
        ) : null}
      </div>

      <Card title={SETTINGS_COPY.appearanceTitle}>
        <div className="flex flex-col gap-1.5">
          <SegmentedControl
            aria-label={SETTINGS_COPY.appearanceTitle}
            options={THEME_OPTIONS}
            value={themePreference}
            onChange={(next) => {
              setThemePreference(next);
              flashSaved();
            }}
          />
          <p className="m-0 text-[length:var(--text-xs)] text-fg-muted">
            {SETTINGS_COPY.appearanceDescription}
          </p>
        </div>
      </Card>

      <ReadOnlyGuard isReadOnly={isReadOnly} onCheckUpdate={handleCheckUpdate}>
        <div className="flex flex-col gap-4">
          <Card title="Measurement units">
            <div className="flex flex-col gap-4">
              <div className="flex flex-col gap-1.5">
                <span id={massLabelId} className="text-[length:var(--text-sm)] font-medium text-fg">
                  Weight &amp; mass
                </span>
                <SegmentedControl
                  aria-labelledby={massLabelId}
                  options={MASS_OPTIONS}
                  value={settings.units.mass}
                  onChange={(mass) => {
                    void patchUnits({ mass });
                  }}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <span
                  id={lengthLabelId}
                  className="text-[length:var(--text-sm)] font-medium text-fg"
                >
                  Height &amp; body measurements
                </span>
                <SegmentedControl
                  aria-labelledby={lengthLabelId}
                  options={LENGTH_OPTIONS}
                  value={settings.units.length}
                  onChange={(length) => {
                    void patchUnits({ length });
                  }}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <span
                  id={volumeLabelId}
                  className="text-[length:var(--text-sm)] font-medium text-fg"
                >
                  Water &amp; liquids
                </span>
                <SegmentedControl
                  aria-labelledby={volumeLabelId}
                  options={VOLUME_OPTIONS}
                  value={settings.units.volume}
                  onChange={(volume) => {
                    void patchUnits({ volume });
                  }}
                />
              </div>

              <div className="flex flex-col gap-1.5">
                <span
                  id={energyLabelId}
                  className="text-[length:var(--text-sm)] font-medium text-fg"
                >
                  Energy
                </span>
                <SegmentedControl
                  aria-labelledby={energyLabelId}
                  options={ENERGY_OPTIONS}
                  value={settings.units.energy}
                  onChange={(energy) => {
                    void patchUnits({ energy });
                  }}
                />
              </div>
            </div>
          </Card>

          <Card title="Calendar">
            <div className="flex flex-col gap-1.5">
              <span
                id={weekStartLabelId}
                className="text-[length:var(--text-sm)] font-medium text-fg"
              >
                Week starts on
              </span>
              <SegmentedControl
                aria-labelledby={weekStartLabelId}
                options={WEEK_START_OPTIONS}
                value={String(settings.training.weekStart) as WeekStartOption}
                onChange={(raw) => {
                  void patchTraining({ weekStart: raw === '0' ? 0 : 1 });
                }}
              />
            </div>
          </Card>
        </div>
      </ReadOnlyGuard>

      <Card title="On this device">
        <div className="flex flex-col gap-4">
          <Switch
            isSelected={shortcutsEnabled}
            onChange={(next) => {
              writeBooleanStorage('castiron.shortcuts.enabled', next);
              flashSaved();
            }}
            description="Turns off single-character shortcuts and g-chords while keeping Cmd/Ctrl+K, Cmd/Ctrl+Enter, Cmd/Ctrl+Z and Escape active."
          >
            Keyboard shortcuts
          </Switch>

          <Switch
            isSelected={persistUndo}
            onChange={(next) => {
              setPersistUndo(next);
              flashSaved();
            }}
            description="Keeps undo notifications visible until you dismiss them instead of closing after 8 seconds."
          >
            Keep undo messages until I dismiss them
          </Switch>
        </div>
      </Card>

      <ListGroup title="Related">
        <Link
          to="/targets"
          className="block text-inherit no-underline hover:bg-surface-interactive"
        >
          <ListRowContent
            title="Targets & goals"
            subtitle="Daily energy, macros and weekly rate"
            leadingIcon={<Target className="h-5 w-5" />}
            showChevron
          />
        </Link>
      </ListGroup>
    </div>
  );
}
