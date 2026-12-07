import { useEffect, useId, useMemo, useRef, useState, type SyntheticEvent } from 'react';
import { NOTE_MAX, normalizeText, type BodyMetricKind } from '@castiron/core/schema';
import { useSettings } from '@/db';
import { todayDay } from '@/lib/dates';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { Sheet } from '@/ui/Dialog';
import { Select } from '@/ui/Select';
import { Checkbox } from '@/ui/Switch';
import { TextField } from '@/ui/TextField';
import { getWeightTrend, useBodyMetrics, type BodyMetricRow } from './data';
import {
  KIND_LABELS,
  MEASURE_KINDS,
  checkOutlier,
  entryErrorMessage,
  formatForInput,
  loggedAtOf,
  parseEntry,
  timeInputOf,
  unitForKind,
  valueInUnit,
  type MeasureKind,
  type OutlierCheck,
} from './entry';
import { deviceLocale } from './locale';
import { estimateNavy, navyEligibility, navyPctText } from './navyAssist';
import { announceSaved, saveMetric } from './writes';
import { outlierMessage } from './text';

export type SheetMode = 'weight' | 'measure';

export interface MetricSheetProps {
  readonly isOpen: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
  readonly mode: SheetMode;
  /** The kind a new measurement starts on. */
  readonly initialKind?: MeasureKind;
  /** The row being edited (a weigh-in or a measurement), or none for a new entry. */
  readonly editing?: BodyMetricRow | undefined;
  readonly opener?: HTMLElement | null;
}

const NUMBERS_LIGHT_OUTLIER =
  'This weigh-in is quite different from your recent trend. Is this right, or would you like to exclude it from your trend?';

/** Copy of the Navy estimate failures, by the field to look at. */
const NAVY_ERRORS = {
  waist: 'Enter your waist to estimate.',
  neck: 'Enter your neck to estimate.',
  hips: 'Enter your hips to estimate.',
  result: "Those measurements don't give a usable estimate. Check them and try again.",
} as const;

const SUFFIX: Readonly<Record<string, string>> = {
  percent: '%',
  kg: 'kg',
  lb: 'lb',
  cm: 'cm',
  in: 'in',
};

/**
 * The log sheet for a weigh-in (BD-1) or a measurement (BD-2). It mounts only while open, so each opening starts
 * from fresh form state. Saving never blocks on the network: it writes through `put` into the local database.
 */
export function MetricSheet({
  isOpen,
  onOpenChange,
  mode,
  initialKind = 'bodyFat',
  editing,
  opener,
}: MetricSheetProps) {
  const settings = useSettings();
  const locale = deviceLocale();
  const units = settings.units;
  const numbersLight = settings.wellbeing.numbersLight;
  const rows = useBodyMetrics();
  const formId = useId();

  const [kind, setKind] = useState<BodyMetricKind>(
    editing ? editing.kind : mode === 'weight' ? 'weight' : initialKind,
  );
  const entryUnit = unitForKind(kind, units);
  const [valueText, setValueText] = useState(() =>
    editing ? formatForInput(valueInUnit(editing, entryUnit), locale) : '',
  );
  const [day, setDay] = useState(() => editing?.day ?? todayDay());
  const [time, setTime] = useState(() => timeInputOf(editing?.loggedAt ?? Date.now()));
  const [note, setNote] = useState(editing?.note ?? '');
  const [exclude, setExclude] = useState(editing?.excludeFromTrend ?? false);
  const [error, setError] = useState<string | null>(null);
  const [noteError, setNoteError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const [outlier, setOutlier] = useState<OutlierCheck | null>(null);
  const [saving, setSaving] = useState(false);

  const isWeight = kind === 'weight';
  const title =
    mode === 'weight'
      ? editing
        ? 'Edit weigh-in'
        : 'Log weigh-in'
      : editing
        ? `Edit ${KIND_LABELS[kind].toLowerCase()}`
        : 'Log measurement';

  const close = () => {
    onOpenChange(false);
  };

  // Focus the value field once the sheet has mounted. utoFocus on the field makes React Aria wait for the sheet
  // to become visible (about 600 ms, with the sheet still at opacity 0), so focus it directly instead.
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const form = document.getElementById(formId);
      form?.querySelector<HTMLInputElement>('input:not([type="hidden"])')?.focus();
    });
    return () => {
      cancelAnimationFrame(frame);
    };
  }, [formId]);

  /** Writes the entry. `forceExclude` is the outlier prompt's "Save & exclude from trend". */
  async function commit(value: number, forceExclude: boolean) {
    const loggedAt = loggedAtOf(day, time);
    if (loggedAt === null) {
      setError(null);
      setFormError('Pick a valid date and time.');
      return;
    }
    setSaving(true);
    setFormError(null);
    try {
      const saved = await saveMetric({
        ...(editing ? { id: editing.id } : {}),
        kind,
        value,
        unit: entryUnit,
        day,
        time,
        note,
        excludeFromTrend: isWeight ? exclude || forceExclude : false,
      });
      announceSaved(saved, {
        numbersLight,
        units,
        locale,
        ...(editing ? { previous: editing } : {}),
      });
      close();
    } catch {
      setSaving(false);
      setFormError("Couldn't save this. Nothing was changed — try again.");
    }
  }

  async function onSubmit(event: SyntheticEvent<HTMLFormElement>) {
    event.preventDefault();
    if (saving) return;
    const parsed = parseEntry(kind, valueText, entryUnit, locale);
    if (!parsed.ok) {
      setError(entryErrorMessage(kind, parsed.error, entryUnit, locale));
      return;
    }
    setError(null);
    if (normalizeText(note).length > NOTE_MAX) {
      setNoteError(`Keep the note under ${NOTE_MAX.toLocaleString(locale)} characters.`);
      return;
    }
    setNoteError(null);
    if (day > todayDay()) {
      setFormError('Pick today or an earlier day.');
      return;
    }
    const changed =
      !editing || valueInUnit(editing, entryUnit) !== parsed.value || editing.kind !== kind;
    if (isWeight && !exclude && changed) {
      setSaving(true);
      let latestTrendKg: number | undefined;
      try {
        latestTrendKg = (await getWeightTrend()).points.at(-1)?.trendKg;
      } catch {
        latestTrendKg = undefined;
      }
      setSaving(false);
      const check = checkOutlier(parsed.value, entryUnit, latestTrendKg);
      if (check) {
        setOutlier(check);
        return;
      }
    }
    await commit(parsed.value, false);
  }

  const parsedForPrompt = parseEntry(kind, valueText, entryUnit, locale);

  const footer = outlier ? (
    <>
      <Button
        variant="ghost"
        onPress={() => {
          setOutlier(null);
        }}
        isDisabled={saving}
      >
        Edit value
      </Button>
      <Button
        variant="secondary"
        isDisabled={saving || !parsedForPrompt.ok}
        onPress={() => parsedForPrompt.ok && void commit(parsedForPrompt.value, true)}
      >
        Save &amp; exclude from trend
      </Button>
      <Button
        variant="primary"
        isDisabled={saving || !parsedForPrompt.ok}
        onPress={() => parsedForPrompt.ok && void commit(parsedForPrompt.value, false)}
      >
        Save normally
      </Button>
    </>
  ) : (
    <>
      <Button variant="ghost" onPress={close} isDisabled={saving}>
        Cancel
      </Button>
      <Button type="submit" form={formId} variant="primary" isDisabled={saving}>
        Save
      </Button>
    </>
  );

  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={title}
      {...(opener !== undefined ? { opener } : {})}
      footer={footer}
    >
      {outlier ? (
        <OutlierPrompt
          message={
            numbersLight ? NUMBERS_LIGHT_OUTLIER : outlierMessage(outlier, units.mass, locale)
          }
        />
      ) : (
        <form
          id={formId}
          onSubmit={(e) => void onSubmit(e)}
          noValidate
          className="flex flex-col gap-4"
        >
          {mode === 'measure' && !editing ? (
            <Select
              label="Measurement"
              options={MEASURE_KINDS.map((k) => ({ id: k, label: KIND_LABELS[k] }))}
              selectedKey={kind as MeasureKind}
              onSelectionChange={(key) => {
                setKind(key);
                setError(null);
                setValueText('');
              }}
            />
          ) : null}
          <TextField
            label={KIND_LABELS[kind]}
            value={valueText}
            onChange={(next) => {
              setValueText(next);
              if (error) setError(null);
            }}
            inputMode="decimal"
            autoComplete="off"
            trailingSuffix={<UnitSuffix unit={entryUnit} />}
            {...(error ? { errorMessage: error } : {})}
          />
          {kind === 'bodyFat' ? (
            <NavyAssist
              unit={units.length}
              rows={rows}
              onUse={(pct) => {
                setValueText(formatForInput(pct, locale));
                setNote((current) => (current.trim() === '' ? 'US Navy estimate' : current));
                setError(null);
              }}
            />
          ) : null}
          <div className="grid grid-cols-2 gap-3">
            <TextField label="Date" type="date" value={day} onChange={setDay} />
            <TextField label="Time" type="time" value={time} onChange={setTime} />
          </div>
          <TextField
            label="Note (optional)"
            value={note}
            onChange={(next) => {
              setNote(next);
              if (noteError) setNoteError(null);
            }}
            {...(noteError ? { errorMessage: noteError } : {})}
          />
          {isWeight ? (
            <Checkbox isSelected={exclude} onChange={setExclude}>
              Exclude from trend
            </Checkbox>
          ) : null}
          {formError ? <Banner variant="danger">{formError}</Banner> : null}
        </form>
      )}
    </Sheet>
  );
}

function UnitSuffix({ unit }: { readonly unit: string }) {
  return <span className="text-fg-muted">{SUFFIX[unit] ?? unit}</span>;
}

function OutlierPrompt({ message }: { readonly message: string }) {
  const ref = useRef<HTMLDivElement | null>(null);
  useEffect(() => {
    ref.current?.focus();
  }, []);
  return (
    <div
      ref={ref}
      tabIndex={-1}
      role="group"
      aria-label="Check this weigh-in"
      data-testid="outlier-prompt"
      className="outline-none"
    >
      <Banner variant="info">{message}</Banner>
    </div>
  );
}

function latestInUnit(
  rows: readonly BodyMetricRow[] | undefined,
  kind: BodyMetricKind,
  locale: string | undefined,
  unit: ReturnType<typeof unitForKind>,
): string {
  const row = rows?.filter((r) => r.kind === kind).at(-1);
  return row ? formatForInput(valueInUnit(row, unit), locale) : '';
}

interface NavyAssistProps {
  readonly unit: 'cm' | 'in';
  readonly rows: readonly BodyMetricRow[] | undefined;
  readonly onUse: (pct: number) => void;
}

/**
 * "Estimate from waist, neck and hips" (BD-2, Should). Offered only when the profile allows it; the result goes
 * into the body-fat field only after the user chooses to use it, and they still press Save.
 */
function NavyAssist({ unit, rows, onUse }: NavyAssistProps) {
  const settings = useSettings();
  const locale = deviceLocale();
  const eligibility = useMemo(
    () => navyEligibility(settings.profile, todayDay()),
    [settings.profile],
  );
  const [open, setOpen] = useState(false);
  const [waist, setWaist] = useState('');
  const [neck, setNeck] = useState('');
  const [hips, setHips] = useState('');
  const [message, setMessage] = useState<string | null>(null);
  const [pct, setPct] = useState<number | null>(null);

  if (!eligibility.eligible) return null;

  const openAssist = () => {
    setWaist(latestInUnit(rows, 'waist', locale, unit));
    setNeck(latestInUnit(rows, 'neck', locale, unit));
    setHips(latestInUnit(rows, 'hips', locale, unit));
    setMessage(null);
    setPct(null);
    setOpen(true);
  };

  if (!open) {
    return (
      <div>
        <Button variant="soft" onPress={openAssist}>
          Estimate from waist, neck and hips
        </Button>
      </div>
    );
  }

  const run = () => {
    const result = estimateNavy(eligibility, { waist, neck, hips }, unit, locale);
    if (result.ok) {
      setMessage(null);
      setPct(result.pct);
    } else {
      setPct(null);
      setMessage(NAVY_ERRORS[result.error]);
    }
  };

  return (
    <fieldset
      className="m-0 flex flex-col gap-3 rounded-[var(--radius-md)] border border-line-subtle p-3"
      data-testid="navy-assist"
    >
      <legend className="px-1 text-[length:var(--text-sm)] font-medium text-fg">
        Estimate from waist, neck and hips
      </legend>
      <TextField
        label={`Waist (${unit})`}
        value={waist}
        onChange={setWaist}
        inputMode="decimal"
        autoComplete="off"
      />
      <TextField
        label={`Neck (${unit})`}
        value={neck}
        onChange={setNeck}
        inputMode="decimal"
        autoComplete="off"
      />
      {eligibility.needsHips ? (
        <TextField
          label={`Hips (${unit})`}
          value={hips}
          onChange={setHips}
          inputMode="decimal"
          autoComplete="off"
        />
      ) : null}
      {message ? (
        <p role="alert" className="m-0 text-[length:var(--text-sm)] text-danger-text">
          {message}
        </p>
      ) : null}
      {pct !== null ? (
        <p role="status" className="m-0 text-[length:var(--text-sm)] text-fg">
          {`Estimate: ${navyPctText(pct, locale)}%. This is a rough US Navy estimate from tape measurements, not a measured value.`}
        </p>
      ) : null}
      <div className="flex flex-wrap gap-2">
        <Button variant="secondary" onPress={run}>
          Estimate
        </Button>
        {pct !== null ? (
          <Button
            variant="primary"
            onPress={() => {
              onUse(pct);
              setOpen(false);
            }}
          >
            {`Use ${navyPctText(pct, locale)}%`}
          </Button>
        ) : null}
        <Button
          variant="ghost"
          onPress={() => {
            setOpen(false);
          }}
        >
          Cancel estimate
        </Button>
      </div>
    </fieldset>
  );
}
