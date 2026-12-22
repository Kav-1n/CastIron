/**
 * Settings → Diary: view mode, sections (add, rename, set start time, reorder, remove; 1–12), Remaining vs Consumed,
 * the micronutrients shown in the drawer, and water presets (up to 8). Each change is saved at once with one settings
 * write; a field only saves when its value is valid.
 */
import { useState, type SyntheticEvent } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2, X } from 'lucide-react';
import {
  DIARY_SECTIONS_MAX,
  MICROS_SHOWN_MAX,
  NAME_MAX,
  WATER_PRESETS_MAX,
} from '@castiron/core/schema';
import { mlToFlOz } from '@castiron/core/units';
import { useSettings, type SettingsValue } from '@/db';
import { formatVolume } from '@/lib/format';
import { Button, IconButton } from '@/ui/Button';
import { SegmentedControl, SegmentedControlRow } from '@/ui/RadioGroup';
import { Checkbox, Switch } from '@/ui/Switch';
import { TextField } from '@/ui/TextField';
import { announcePolite } from '@/ui/Toast';
import { updateDiarySettings, type DiarySection, type DiarySettings } from '../data';
import { WATER_ML_MAX, waterMl } from '../diary/WaterPanel';
import { MICRO_KEYS, microLabel } from '../diary/micros';
import { normalizeClockText, parseClock } from '../clock';
import { readDecimal } from '../numbers';
import { DESKTOP_QUERY, useMediaQuery } from '../useMediaQuery';

/** Settings shows "Diary" as the page h1 on iPhone and as an h2 under "Settings" on desktop; groups sit one below. */
type GroupHeading = 'h2' | 'h3';

export const SECTION_NAME_ERROR = 'Give the section a name.';
export const SECTION_TIME_ERROR = 'Enter a start time as hours and minutes, for example 07:30.';

/** The start time for a new section: an hour after the latest one, capped at 23:00. */
export function nextStartsAt(sections: readonly DiarySection[]): string {
  const latest = sections.reduce(
    (max, section) => (section.startsAt > max ? section.startsAt : max),
    '00:00',
  );
  const hour = Math.min(23, Number(latest.slice(0, 2)) + 1);
  return `${String(hour).padStart(2, '0')}:00`;
}

/** Moves the item at `from` by `delta` places; out-of-range moves return the list unchanged. */
export function moveItem<T>(items: readonly T[], from: number, delta: number): T[] {
  const to = from + delta;
  if (from < 0 || from >= items.length || to < 0 || to >= items.length) return [...items];
  const next = [...items];
  const [item] = next.splice(from, 1);
  if (item !== undefined) next.splice(to, 0, item);
  return next;
}

function SectionRow({
  section,
  index,
  count,
  onChange,
  onMove,
  onRemove,
}: {
  readonly section: DiarySection;
  readonly index: number;
  readonly count: number;
  readonly onChange: (next: DiarySection) => void;
  readonly onMove: (delta: number) => void;
  readonly onRemove: () => void;
}) {
  const [name, setName] = useState(section.name);
  const [time, setTime] = useState(section.startsAt);
  const nameError = name.trim() === '' ? SECTION_NAME_ERROR : null;
  const timeError = parseClock(time) === null ? SECTION_TIME_ERROR : null;

  return (
    <li
      className="flex flex-col gap-2 rounded-[var(--radius-md)] border border-line-subtle p-3"
      data-testid="diary-section-row"
    >
      <div className="flex flex-wrap items-start gap-2">
        <TextField
          label="Section name"
          value={name}
          maxLength={NAME_MAX}
          onChange={setName}
          onBlur={() => {
            const trimmed = name.trim();
            if (!nameError && trimmed !== section.name) onChange({ ...section, name: trimmed });
          }}
          isInvalid={nameError !== null}
          {...(nameError ? { errorMessage: nameError } : {})}
          className="min-w-[10rem] flex-1"
        />
        <TextField
          label="Starts at"
          value={time}
          maxLength={12}
          onChange={setTime}
          onBlur={() => {
            if (timeError) return;
            const startsAt = normalizeClockText(time);
            setTime(startsAt);
            if (startsAt !== section.startsAt) onChange({ ...section, startsAt });
          }}
          isInvalid={timeError !== null}
          {...(timeError ? { errorMessage: timeError } : {})}
          className="w-28"
        />
      </div>
      <div className="flex flex-wrap gap-1">
        <IconButton
          aria-label={`Move ${section.name} up`}
          isDisabled={index === 0}
          onPress={() => {
            onMove(-1);
          }}
        >
          <ArrowUp aria-hidden="true" className="size-5" />
        </IconButton>
        <IconButton
          aria-label={`Move ${section.name} down`}
          isDisabled={index === count - 1}
          onPress={() => {
            onMove(1);
          }}
        >
          <ArrowDown aria-hidden="true" className="size-5" />
        </IconButton>
        <IconButton
          aria-label={`Remove ${section.name}`}
          isDisabled={count <= 1}
          onPress={onRemove}
        >
          <Trash2 aria-hidden="true" className="size-5" />
        </IconButton>
      </div>
    </li>
  );
}

function WaterPresets({
  settings,
  save,
  Heading,
}: {
  readonly settings: SettingsValue;
  readonly save: (patch: Partial<DiarySettings>) => void;
  readonly Heading: GroupHeading;
}) {
  const display = settings.units.volume;
  const presets = settings.diary.waterPresets;
  const [text, setText] = useState('');
  const [showError, setShowError] = useState(false);
  const max = display === 'floz' ? mlToFlOz(WATER_ML_MAX) : WATER_ML_MAX;
  const read = readDecimal(text, { positive: true, max });
  const unitLabel = display === 'floz' ? 'fl oz' : 'ml';
  const full = presets.length >= WATER_PRESETS_MAX;

  const add = (event?: SyntheticEvent): void => {
    event?.preventDefault();
    if (!read.ok) {
      setShowError(true);
      return;
    }
    save({ waterPresets: [...presets, { value: read.value, unit: display }] });
    announcePolite(
      `Added ${formatVolume(waterMl({ value: read.value, unit: display }), display)} preset`,
    );
    setText('');
    setShowError(false);
  };

  return (
    <section aria-labelledby="diary-water-presets" className="flex flex-col gap-3">
      <Heading
        id="diary-water-presets"
        className="text-[length:var(--text-base)] font-semibold text-fg"
      >
        Water presets
      </Heading>
      {presets.length === 0 ? (
        <p className="text-[length:var(--text-sm)] text-fg-muted">
          No presets. Add one for one-tap water logging.
        </p>
      ) : (
        <ul className="m-0 flex list-none flex-wrap gap-2 p-0" aria-label="Water presets">
          {presets.map((preset, index) => {
            const label = formatVolume(waterMl(preset), display);
            return (
              <li
                key={`${String(preset.value)}-${preset.unit}-${String(index)}`}
                className="flex items-center gap-1 rounded-[var(--radius-full)] border border-line-subtle pl-3"
              >
                <span className="text-fg">{label}</span>
                <IconButton
                  aria-label={`Remove ${label} preset`}
                  onPress={() => {
                    save({ waterPresets: presets.filter((_, i) => i !== index) });
                  }}
                >
                  <X aria-hidden="true" className="size-4" />
                </IconButton>
              </li>
            );
          })}
        </ul>
      )}
      <form className="flex flex-wrap items-end gap-2" onSubmit={add}>
        <TextField
          label={`New preset (${unitLabel})`}
          value={text}
          inputMode="decimal"
          onChange={setText}
          isDisabled={full}
          isInvalid={showError && !read.ok}
          {...(showError && !read.ok
            ? {
                errorMessage: `Enter an amount above 0, up to ${formatVolume(WATER_ML_MAX, display)}.`,
              }
            : {})}
          {...(full ? { description: `Up to ${String(WATER_PRESETS_MAX)} presets.` } : {})}
          className="w-40"
        />
        <Button
          type="submit"
          variant="secondary"
          isDisabled={full}
          leadingIcon={<Plus aria-hidden="true" className="size-4" />}
        >
          Add preset
        </Button>
      </form>
    </section>
  );
}

export function DiarySettingsSection() {
  const settings = useSettings();
  const diary = settings.diary;
  const save = (patch: Partial<DiarySettings>): void => {
    void updateDiarySettings(settings, patch);
  };
  const sections = diary.sections;
  const shown = new Set(diary.microsShown);
  const Heading: GroupHeading = useMediaQuery(DESKTOP_QUERY) ? 'h3' : 'h2';

  return (
    <div className="flex flex-col gap-6" data-testid="diary-settings">
      <section aria-labelledby="diary-view" className="flex flex-col gap-3">
        <Heading id="diary-view" className="text-[length:var(--text-base)] font-semibold text-fg">
          View
        </Heading>
        <SegmentedControlRow>
          <SegmentedControl<DiarySettings['mode']>
            aria-label="Diary view"
            options={[
              { value: 'sections', label: 'Sections' },
              { value: 'timeline', label: 'Timeline' },
            ]}
            value={diary.mode}
            onChange={(mode) => {
              save({ mode });
            }}
          />
        </SegmentedControlRow>
        <Switch
          isSelected={diary.showRemaining}
          onChange={(showRemaining) => {
            save({ showRemaining });
          }}
          description="Off shows what you've had so far instead."
        >
          Show what's left of each target
        </Switch>
      </section>

      <section aria-labelledby="diary-sections" className="flex flex-col gap-3">
        <Heading
          id="diary-sections"
          className="text-[length:var(--text-base)] font-semibold text-fg"
        >
          Sections
        </Heading>
        <p className="text-[length:var(--text-sm)] text-fg-muted">
          New entries go to the section whose start time has most recently passed. Entries in a
          removed section stay in your diary under Other.
        </p>
        <ol className="m-0 flex list-none flex-col gap-2 p-0" aria-label="Diary sections">
          {sections.map((section, index) => (
            <SectionRow
              key={section.id}
              section={section}
              index={index}
              count={sections.length}
              onChange={(next) => {
                save({ sections: sections.map((item) => (item.id === next.id ? next : item)) });
              }}
              onMove={(delta) => {
                save({ sections: moveItem(sections, index, delta) });
                announcePolite(
                  `${section.name} moved to position ${String(index + delta + 1)} of ${String(sections.length)}`,
                );
              }}
              onRemove={() => {
                save({ sections: sections.filter((item) => item.id !== section.id) });
                announcePolite(`${section.name} removed`);
              }}
            />
          ))}
        </ol>
        <div>
          <Button
            variant="secondary"
            isDisabled={sections.length >= DIARY_SECTIONS_MAX}
            leadingIcon={<Plus aria-hidden="true" className="size-4" />}
            onPress={() => {
              const name = `Section ${String(sections.length + 1)}`;
              save({
                sections: [
                  ...sections,
                  { id: crypto.randomUUID(), name, startsAt: nextStartsAt(sections) },
                ],
              });
              announcePolite(`${name} added`);
            }}
          >
            Add section
          </Button>
          {sections.length >= DIARY_SECTIONS_MAX ? (
            <p className="mt-1 text-[length:var(--text-sm)] text-fg-muted">{`Up to ${String(DIARY_SECTIONS_MAX)} sections.`}</p>
          ) : null}
        </div>
      </section>

      <fieldset className="m-0 flex flex-col gap-1 border-0 p-0">
        <legend className="mb-2 text-[length:var(--text-base)] font-semibold text-fg">
          Micronutrients in the drawer
        </legend>
        <div className="grid grid-cols-1 gap-x-4 sm:grid-cols-2">
          {MICRO_KEYS.map((key) => (
            <Checkbox
              key={key}
              isSelected={shown.has(key)}
              isDisabled={!shown.has(key) && shown.size >= MICROS_SHOWN_MAX}
              onChange={(selected) => {
                save({
                  microsShown: selected
                    ? [...diary.microsShown, key]
                    : diary.microsShown.filter((item) => item !== key),
                });
              }}
            >
              {microLabel(key)}
            </Checkbox>
          ))}
        </div>
      </fieldset>

      <WaterPresets settings={settings} save={save} Heading={Heading} />
    </div>
  );
}

export default DiarySettingsSection;
