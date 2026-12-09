/**
 * Program creator / editor route (`/train/programs/$id` & `/train/programs/new?template=`,
 * PRD PG-2, PG-3, PG-8; `screens/train.md` Route 5; B6b-1 deliverables 1, 3 & 6).
 *
 * - `$id === 'new'` with valid `?template=` previews and instantiates a starter template fitted to
 *   the active gym (collecting 5/3/1 Training Maxes or GZCLP T1/T2 starting loads).
 * - `$id === 'new'` without `?template=` (or with an unknown `?template=`) creates a custom program.
 * - Live UUID edits an existing program (preserving any synced `deloadEveryWeeks` such as 8 as
 *   `"Every 8 weeks"` and offering `Adapt program` even after `Not now`).
 * - Unknown or tombstoned UUID renders `"Program not found"`.
 * - Desktop uses `SplitPane` (`1fr` editor on left + `420px` Weekly Schedule & Muscle Volume Preview).
 */
import { useMemo, useState } from 'react';
import { Link, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { ArrowDown, ArrowUp, Check, Plus, Trash2 } from 'lucide-react';
import {
  NAME_MAX,
  PROGRAM_ROUTINES_MAX,
  toKg,
  type MassUnit,
  type Measure,
  type ProgramSchedule,
  type RoutineExercise,
  type TableRecord,
} from '@castiron/core/schema';
import { decimalSeparatorFor, parseDecimal } from '@castiron/core/text';
import { kgToLb } from '@castiron/core/units';
import { isReadOnlyRecord, useRecord, useSettings, type PutInput } from '@/db';
import { formatDayHeading, isDay, todayDay } from '@/lib/dates';
import { Banner, ReadOnlyGuard } from '@/ui/Banner';
import { Button, IconButton } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { AlertDialog } from '@/ui/Dialog';
import { EmptyState, LoadingSkeleton } from '@/ui/Feedback';
import { PageHeader } from '@/ui/PageHeader';
import { SegmentedControl } from '@/ui/RadioGroup';
import { Select, type SelectOption } from '@/ui/Select';
import { SplitPane } from '@/ui/SplitPane';
import { Switch } from '@/ui/Switch';
import { TextField } from '@/ui/TextField';
import { ToggleButton } from '@/ui/ToggleButton';
import { pushToast } from '@/ui/Toast';
import { GymSwitcher } from '../components/GymSwitcher';
import { CAPS_LABEL, QUIET_DISABLED_ICON, ROW_LIST } from '../components/look';
import { useAllExercises, type ExerciseRecord } from '../data';
import { useGyms, useSubstitutionLookup } from '../gyms';
import { PG8_PROGRAM_COPY, PROGRAM_COPY } from '../progression/copy';
import {
  default531TrainingMaxes,
  defaultGzclpState,
  MAIN_LIFT_LABELS,
  MAIN_LIFTS,
  readSchemeState531,
  readSchemeStateGzclp,
  roundUnitLoad,
  type MainLift,
} from '../progression/schemes';
import { computeProgramWeeklyVolume, useRoutines } from '../routines/data';
import { VolumePreviewPanel } from '../routines/VolumePreviewPanel';
import { parseProgramDetailSearch } from '../routes';
import { instantiateProgramTemplate, saveProgramWithSingleActive } from './actions';
import { evaluateTemplateForGym } from './adapt';
import { ProgramEquipmentNotice } from './ProgramEquipmentNotice';

const WEEKDAYS = [
  { day: 1, label: 'Mon', full: 'Monday' },
  { day: 2, label: 'Tue', full: 'Tuesday' },
  { day: 3, label: 'Wed', full: 'Wednesday' },
  { day: 4, label: 'Thu', full: 'Thursday' },
  { day: 5, label: 'Fri', full: 'Friday' },
  { day: 6, label: 'Sat', full: 'Saturday' },
  { day: 0, label: 'Sun', full: 'Sunday' },
] as const;

/** Shown when the date picker was cleared (iOS Safari's Clear) or holds no valid day. */
const PROGRAM_START_DATE_REQUIRED = 'Choose a start date.';

const UNSAVED_PROGRAM_CHANGES_TITLE = 'Discard unsaved changes?';
const UNSAVED_PROGRAM_CHANGES_BODY = 'Your edits to this program have not been saved yet.';

const STANDARD_DELOAD_WEEKS = [4, 5, 6] as const;

const DAY_EXERCISE_LINK_CLASS = [
  'inline-flex min-h-[44px] min-w-0 items-center rounded-sm text-[length:var(--text-xs)]',
  'font-medium text-accent-text underline underline-offset-2 outline-none',
  '[overflow-wrap:anywhere] focus-visible:ring-2 focus-visible:ring-focus',
].join(' ');

const PROGRAM_ROUTINE_ROW_CLASS = [
  'flex flex-col gap-0.5 rounded-[var(--radius-sm)] border border-line-subtle',
  'bg-surface-sunken py-1 pr-1 pl-3',
].join(' ');

type PendingProgramLeave = { readonly kind: 'exercise'; readonly exerciseId: string } | null;

function sameStringList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((item, idx) => item === b[idx]);
}

function sameSortedNumbers(a: readonly number[], b: readonly number[]): boolean {
  if (a.length !== b.length) return false;
  const sa = [...a].sort((x, y) => x - y);
  const sb = [...b].sort((x, y) => x - y);
  return sa.every((item, idx) => item === sb[idx]);
}

/**
 * Exercise names inside a program day row (NAV-D P5): each name is a real link to
 * `/train/exercises/$id` with a 44 px hit target, non-colour underline cue, and zero nested
 * interactive controls.
 */
function ProgramDayExerciseLinks({
  dayName,
  slots,
  exercisesById,
  isDirty,
  onGuardLeave,
}: {
  readonly dayName: string;
  readonly slots: readonly RoutineExercise[];
  readonly exercisesById: ReadonlyMap<string, ExerciseRecord>;
  readonly isDirty: boolean;
  readonly onGuardLeave: (exerciseId: string) => void;
}) {
  if (slots.length === 0) return null;
  return (
    <ul
      aria-label={`${dayName} exercises`}
      className="m-0 flex list-none flex-wrap items-center gap-x-1.5 gap-y-0 p-0"
    >
      {slots.map((slot, slotIdx) => {
        const exName =
          exercisesById.get(slot.exerciseId)?.name ??
          slot.exerciseId.replace(/^fx:/, '').replace(/_/g, ' ');
        return (
          <li
            key={`${slot.key}-${String(slotIdx)}`}
            className="inline-flex min-w-0 items-center gap-1.5"
          >
            <Link
              to="/train/exercises/$id"
              params={{ id: slot.exerciseId }}
              onKeyDown={(event) => {
                if (
                  !isDirty ||
                  event.defaultPrevented ||
                  event.repeat ||
                  event.key !== 'Enter' ||
                  event.metaKey ||
                  event.ctrlKey ||
                  event.shiftKey ||
                  event.altKey
                ) {
                  return;
                }
                event.preventDefault();
                onGuardLeave(slot.exerciseId);
              }}
              onClick={(event) => {
                if (
                  !isDirty ||
                  event.defaultPrevented ||
                  event.button !== 0 ||
                  event.metaKey ||
                  event.ctrlKey ||
                  event.shiftKey ||
                  event.altKey
                ) {
                  return;
                }
                event.preventDefault();
                onGuardLeave(slot.exerciseId);
              }}
              className={DAY_EXERCISE_LINK_CLASS}
            >
              {exName}
            </Link>
            {slotIdx < slots.length - 1 ? (
              <span
                aria-hidden="true"
                className="select-none text-[length:var(--text-xs)] text-fg-tertiary"
              >
                ·
              </span>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

function formatInputNum(val: number): string {
  return new Intl.NumberFormat(undefined, {
    useGrouping: false,
    maximumFractionDigits: 2,
  }).format(val);
}

function buildDeloadOptions(currentWeeks: number | null): SelectOption[] {
  const opts: SelectOption[] = [{ id: 'off', label: 'Off' }];
  const values = new Set<number>(STANDARD_DELOAD_WEEKS);
  if (currentWeeks !== null && Number.isInteger(currentWeeks) && currentWeeks >= 1) {
    values.add(currentWeeks);
  }
  const sorted = [...values].sort((a, b) => a - b);
  for (const w of sorted) {
    opts.push({ id: String(w), label: PROGRAM_COPY.deloadEveryNWeeks(w) });
  }
  return opts;
}

function convertSchemeLoad(measure: Measure<MassUnit>, targetUnit: MassUnit): Measure<MassUnit> {
  if (measure.unit === targetUnit) return measure;
  const converted = targetUnit === 'lb' ? kgToLb(toKg(measure)) : toKg(measure);
  return {
    value: roundUnitLoad(converted, targetUnit),
    unit: targetUnit,
  };
}

function init531DraftTexts(
  existing: TableRecord<'programs'> | null,
  unit: MassUnit,
): Record<MainLift, string> {
  const existing531 = readSchemeState531(existing?.schemeState);
  const tms = existing531?.trainingMaxes ?? default531TrainingMaxes(unit);
  return {
    squat: formatInputNum(convertSchemeLoad(tms.squat, unit).value),
    bench: formatInputNum(convertSchemeLoad(tms.bench, unit).value),
    deadlift: formatInputNum(convertSchemeLoad(tms.deadlift, unit).value),
    ohp: formatInputNum(convertSchemeLoad(tms.ohp, unit).value),
  };
}

function initGzclpDraftTexts(
  existing: TableRecord<'programs'> | null,
  unit: MassUnit,
): { readonly t1: Record<MainLift, string>; readonly t2: Record<MainLift, string> } {
  const existingGzclp = readSchemeStateGzclp(existing?.schemeState) ?? defaultGzclpState(unit);
  return {
    t1: {
      squat: formatInputNum(convertSchemeLoad(existingGzclp.t1.squat.load, unit).value),
      bench: formatInputNum(convertSchemeLoad(existingGzclp.t1.bench.load, unit).value),
      deadlift: formatInputNum(convertSchemeLoad(existingGzclp.t1.deadlift.load, unit).value),
      ohp: formatInputNum(convertSchemeLoad(existingGzclp.t1.ohp.load, unit).value),
    },
    t2: {
      squat: formatInputNum(convertSchemeLoad(existingGzclp.t2.squat.load, unit).value),
      bench: formatInputNum(convertSchemeLoad(existingGzclp.t2.bench.load, unit).value),
      deadlift: formatInputNum(convertSchemeLoad(existingGzclp.t2.deadlift.load, unit).value),
      ohp: formatInputNum(convertSchemeLoad(existingGzclp.t2.ohp.load, unit).value),
    },
  };
}

export function ProgramDetailPage() {
  const rawParams: unknown = useParams({ strict: false });
  const id =
    typeof rawParams === 'object' &&
    rawParams !== null &&
    'id' in rawParams &&
    typeof rawParams.id === 'string'
      ? rawParams.id
      : undefined;

  const rawSearch: Record<string, unknown> = useSearch({ strict: false });
  const { template: templateParam } = parseProgramDetailSearch(rawSearch);

  const navigate = useNavigate();
  const settings = useSettings();
  const massUnit = settings.units.mass;
  const sep = decimalSeparatorFor();
  const today = todayDay();

  const isNew = id === 'new';
  const existing = useRecord('programs', isNew || !id ? null : id);
  const routines = useRoutines();
  const { byId: exercisesById } = useAllExercises();
  const { active: activeGym } = useGyms();
  const lookup = useSubstitutionLookup();

  const readOnly = !isNew && existing != null && isReadOnlyRecord('programs', existing);

  const templateEval = useMemo(() => {
    if (!isNew || !templateParam) return null;
    return evaluateTemplateForGym(templateParam, activeGym, lookup);
  }, [activeGym, isNew, lookup, templateParam]);

  const effectiveTemplateId = isNew ? (templateParam ?? null) : (existing?.templateId ?? null);

  const syncKey = isNew
    ? `new:${templateParam ?? 'custom'}:${massUnit}`
    : existing
      ? `${existing.id}:${existing.hlc}:${massUnit}`
      : 'loading';
  const [prevSyncKey, setPrevSyncKey] = useState(syncKey);

  const [name, setName] = useState(
    isNew ? (templateEval?.spec.name ?? '') : (existing?.name ?? ''),
  );
  const [scheduleType, setScheduleType] = useState<'weekdays' | 'rotation'>(
    isNew
      ? (templateEval?.spec.defaultSchedule.type ?? 'weekdays')
      : (existing?.schedule.type ?? 'weekdays'),
  );
  const [weekdays, setWeekdays] = useState<number[]>(() => {
    if (isNew) {
      return templateEval?.spec.defaultSchedule.type === 'weekdays'
        ? [...templateEval.spec.defaultSchedule.days]
        : [1, 3, 5];
    }
    return existing?.schedule.type === 'weekdays' ? [...existing.schedule.days] : [1, 3, 5];
  });
  const [startDay, setStartDay] = useState<string>(isNew ? today : (existing?.startDay ?? today));
  const [deloadWeeks, setDeloadWeeks] = useState<number | null>(
    isNew
      ? (templateEval?.spec.defaultDeloadEveryWeeks ?? null)
      : (existing?.deloadEveryWeeks ?? null),
  );
  const [routineIds, setRoutineIds] = useState<string[]>(
    isNew ? [] : [...(existing?.routineIds ?? [])],
  );
  const [active, setActive] = useState<boolean>(isNew ? true : (existing?.active ?? false));
  const [pickRoutineId, setPickRoutineId] = useState<string>('');

  const [tmTexts, setTmTexts] = useState<Record<MainLift, string>>(() =>
    init531DraftTexts(isNew ? null : (existing ?? null), massUnit),
  );
  const [gzclpTexts, setGzclpTexts] = useState(() =>
    initGzclpDraftTexts(isNew ? null : (existing ?? null), massUnit),
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [pendingLeave, setPendingLeave] = useState<PendingProgramLeave>(null);

  if (prevSyncKey !== syncKey) {
    setPrevSyncKey(syncKey);
    if (isNew) {
      setName(templateEval?.spec.name ?? '');
      setScheduleType(templateEval?.spec.defaultSchedule.type ?? 'weekdays');
      setWeekdays(
        templateEval?.spec.defaultSchedule.type === 'weekdays'
          ? [...templateEval.spec.defaultSchedule.days]
          : [1, 3, 5],
      );
      setStartDay(today);
      setDeloadWeeks(templateEval?.spec.defaultDeloadEveryWeeks ?? null);
      setRoutineIds([]);
      setActive(true);
      setTmTexts(init531DraftTexts(null, massUnit));
      setGzclpTexts(initGzclpDraftTexts(null, massUnit));
    } else if (existing) {
      setName(existing.name);
      setScheduleType(existing.schedule.type);
      setWeekdays(existing.schedule.type === 'weekdays' ? [...existing.schedule.days] : [1, 3, 5]);
      setStartDay(existing.startDay);
      setDeloadWeeks(existing.deloadEveryWeeks);
      setRoutineIds([...existing.routineIds]);
      setActive(existing.active);
      setTmTexts(init531DraftTexts(existing, massUnit));
      setGzclpTexts(initGzclpDraftTexts(existing, massUnit));
    }
    setErrorMsg(null);
    setPendingLeave(null);
  }

  const dirty = useMemo(() => {
    if (readOnly) return false;
    if (!isNew && !existing) return false;

    const baseName = isNew ? (templateEval?.spec.name ?? '') : (existing?.name ?? '');
    if (name !== baseName) return true;

    const baseScheduleType = isNew
      ? (templateEval?.spec.defaultSchedule.type ?? 'weekdays')
      : (existing?.schedule.type ?? 'weekdays');
    if (scheduleType !== baseScheduleType) return true;

    if (scheduleType === 'weekdays') {
      const baseWeekdays = isNew
        ? templateEval?.spec.defaultSchedule.type === 'weekdays'
          ? templateEval.spec.defaultSchedule.days
          : [1, 3, 5]
        : existing?.schedule.type === 'weekdays'
          ? existing.schedule.days
          : [1, 3, 5];
      if (!sameSortedNumbers(weekdays, baseWeekdays)) return true;
    }

    const baseStartDay = isNew ? today : (existing?.startDay ?? today);
    if (startDay !== baseStartDay) return true;

    const baseDeload = isNew
      ? (templateEval?.spec.defaultDeloadEveryWeeks ?? null)
      : (existing?.deloadEveryWeeks ?? null);
    if (deloadWeeks !== baseDeload) return true;

    if (!(isNew && templateParam)) {
      const baseRoutineIds = isNew ? [] : (existing?.routineIds ?? []);
      if (!sameStringList(routineIds, baseRoutineIds)) return true;

      const baseActive = isNew ? true : (existing?.active ?? false);
      if (active !== baseActive) return true;
    }

    if (effectiveTemplateId === '531') {
      const baseTm = init531DraftTexts(isNew ? null : (existing ?? null), massUnit);
      if (MAIN_LIFTS.some((lift) => tmTexts[lift] !== baseTm[lift])) return true;
    } else if (effectiveTemplateId === 'gzclp') {
      const baseGzclp = initGzclpDraftTexts(isNew ? null : (existing ?? null), massUnit);
      if (
        MAIN_LIFTS.some(
          (lift) =>
            gzclpTexts.t1[lift] !== baseGzclp.t1[lift] ||
            gzclpTexts.t2[lift] !== baseGzclp.t2[lift],
        )
      ) {
        return true;
      }
    }

    return false;
  }, [
    active,
    deloadWeeks,
    effectiveTemplateId,
    existing,
    gzclpTexts,
    isNew,
    massUnit,
    name,
    readOnly,
    routineIds,
    scheduleType,
    startDay,
    templateEval,
    templateParam,
    tmTexts,
    today,
    weekdays,
  ]);

  const requestExerciseLeave = (exerciseId: string) => {
    setPendingLeave({ kind: 'exercise', exerciseId });
  };

  const routinesById = useMemo(() => new Map((routines ?? []).map((r) => [r.id, r])), [routines]);

  const activeRoutineOptions = useMemo<readonly SelectOption[]>(() => {
    return (routines ?? []).filter((r) => !r.archived).map((r) => ({ id: r.id, label: r.name }));
  }, [routines]);

  const deloadOptions = useMemo(() => buildDeloadOptions(deloadWeeks), [deloadWeeks]);

  // Weekly volume preview across scheduled sessions.
  const weeklyVolumeMap = useMemo(() => {
    const slotLists: (readonly RoutineExercise[])[] =
      isNew && templateEval
        ? templateEval.routines.map((r) => r.adapted.slots)
        : routineIds
            .map((rid) => routinesById.get(rid)?.exercises)
            .filter((list): list is RoutineExercise[] => list !== undefined);

    const sessionsPerWeek =
      scheduleType === 'weekdays' ? weekdays.length : Math.min(7, slotLists.length);
    return computeProgramWeeklyVolume(slotLists, sessionsPerWeek, exercisesById);
  }, [exercisesById, isNew, routineIds, routinesById, scheduleType, templateEval, weekdays.length]);

  const toggleWeekday = (dayNum: number) => {
    setWeekdays((prev) =>
      prev.includes(dayNum) ? prev.filter((d) => d !== dayNum) : [...prev, dayNum].sort(),
    );
    setErrorMsg(null);
  };

  const parse531Scheme = (): Record<string, unknown> | null => {
    const existing531 = readSchemeState531(existing?.schemeState);
    const out: Record<MainLift, Measure<MassUnit>> = {} as Record<MainLift, Measure<MassUnit>>;
    for (const lift of MAIN_LIFTS) {
      const parsed = parseDecimal(tmTexts[lift].trim(), {
        decimalSeparator: sep,
        allowNegative: false,
      });
      if (!parsed.ok || !(parsed.value > 0)) {
        setErrorMsg(PROGRAM_COPY.positiveTrainingMaxRequired);
        return null;
      }
      out[lift] = { value: roundUnitLoad(parsed.value, massUnit), unit: massUnit };
    }
    return {
      ...(existing?.schemeState ?? {}),
      kind: '531',
      cycle: existing531?.cycle ?? 1,
      trainingMaxes: out,
      completedWeek3Lifts: existing531?.completedWeek3Lifts ?? [],
    };
  };

  const parseGzclpScheme = (): Record<string, unknown> | null => {
    const existingGzclp = readSchemeStateGzclp(existing?.schemeState);
    const t1: Record<string, unknown> = {};
    const t2: Record<string, unknown> = {};
    for (const lift of MAIN_LIFTS) {
      const p1 = parseDecimal(gzclpTexts.t1[lift].trim(), {
        decimalSeparator: sep,
        allowNegative: false,
      });
      const p2 = parseDecimal(gzclpTexts.t2[lift].trim(), {
        decimalSeparator: sep,
        allowNegative: false,
      });
      if (!p1.ok || !(p1.value > 0) || !p2.ok || !(p2.value > 0)) {
        setErrorMsg(PROGRAM_COPY.positiveStartingLoadRequired);
        return null;
      }
      const nextT1Load: Measure<MassUnit> = {
        value: roundUnitLoad(p1.value, massUnit),
        unit: massUnit,
      };
      const nextT2Load: Measure<MassUnit> = {
        value: roundUnitLoad(p2.value, massUnit),
        unit: massUnit,
      };
      const existingBase = existingGzclp?.t2[lift].baseLoad;
      t1[lift] = {
        load: nextT1Load,
        stage: existingGzclp?.t1[lift].stage ?? 0,
      };
      t2[lift] = {
        load: nextT2Load,
        stage: existingGzclp?.t2[lift].stage ?? 0,
        baseLoad: existingBase ? convertSchemeLoad(existingBase, massUnit) : nextT2Load,
      };
    }
    return {
      ...(existing?.schemeState ?? {}),
      kind: 'gzclp',
      t1,
      t2,
    };
  };

  const handleSave = async () => {
    if (readOnly || saving) return;
    const trimmedName = name.trim();
    if (trimmedName.length === 0) {
      setErrorMsg(PROGRAM_COPY.nameRequired);
      return;
    }
    if (!isDay(startDay)) {
      setErrorMsg(PROGRAM_START_DATE_REQUIRED);
      return;
    }
    if (scheduleType === 'weekdays' && weekdays.length === 0) {
      setErrorMsg(PROGRAM_COPY.selectAtLeastOneWeekday);
      return;
    }
    const schedule: ProgramSchedule =
      scheduleType === 'weekdays'
        ? { type: 'weekdays', days: [...weekdays].sort((a, b) => a - b) }
        : { type: 'rotation' };

    let nextSchemeState: Record<string, unknown> = { ...(existing?.schemeState ?? {}) };
    if (effectiveTemplateId === '531') {
      const parsed = parse531Scheme();
      if (!parsed) return;
      nextSchemeState = parsed;
    } else if (effectiveTemplateId === 'gzclp') {
      const parsed = parseGzclpScheme();
      if (!parsed) return;
      nextSchemeState = parsed;
    }

    setErrorMsg(null);
    setSaving(true);
    try {
      if (isNew && templateParam && templateEval) {
        if (!templateEval.offered) {
          setErrorMsg(
            templateEval.disabledReason ?? PG8_PROGRAM_COPY.disabledNotEnough(activeGym.name),
          );
          setSaving(false);
          return;
        }
        await instantiateProgramTemplate(templateParam, {
          startDay,
          gym: activeGym,
          name: trimmedName.slice(0, NAME_MAX),
          schedule,
          deloadEveryWeeks: deloadWeeks,
          schemeState: nextSchemeState,
        });
        pushToast({ variant: 'success', message: PROGRAM_COPY.activatedToast(trimmedName) });
        void navigate({ to: '/train' });
        return;
      }

      if (routineIds.length === 0) {
        setErrorMsg(PROGRAM_COPY.selectAtLeastOneRoutine);
        setSaving(false);
        return;
      }

      const candidate: PutInput<'programs'> = {
        id: existing?.id ?? crypto.randomUUID(),
        name: trimmedName.slice(0, NAME_MAX),
        templateId: existing?.templateId ?? null,
        routineIds: routineIds.slice(0, PROGRAM_ROUTINES_MAX),
        schedule,
        startDay,
        deloadEveryWeeks: deloadWeeks,
        active,
        endedDay: active ? null : (existing?.endedDay ?? null),
        schemeState: nextSchemeState,
      };
      await saveProgramWithSingleActive(candidate, today);
      pushToast({ variant: 'success', message: `Saved ${trimmedName}` });
      if (isNew) {
        void navigate({ to: '/train/programs/$id', params: { id: candidate.id }, replace: true });
      }
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Could not save program.');
    } finally {
      setSaving(false);
    }
  };

  if (!isNew && existing === undefined) {
    return (
      <div className="flex flex-col gap-4 p-4 lg:p-6">
        <LoadingSkeleton className="h-14 w-full" label="Loading program" />
        <LoadingSkeleton lines={5} label="Loading program details" />
      </div>
    );
  }

  if (!isNew && (!existing || existing.deleted)) {
    // The page keeps its h1 (and the way back) when the program is missing, like the routine page does.
    return (
      <div className="flex flex-col">
        <PageHeader
          sticky
          title="Program"
          backLink={{
            to: '/train/programs',
            label: 'Programs',
            ariaLabel: 'Back to Programs',
            showLabel: true,
          }}
        />
        <div className="mx-auto w-full max-w-2xl p-4 lg:p-6">
          <EmptyState
            title={PROGRAM_COPY.notFoundTitle}
            description={PROGRAM_COPY.notFoundDescription}
            action={
              <Button
                variant="secondary"
                onPress={() => {
                  void navigate({ to: '/train/programs' });
                }}
              >
                Back to programs
              </Button>
            }
          />
        </div>
      </div>
    );
  }

  const primaryEditor = (
    <div className="flex flex-col gap-4">
      {!isNew && existing ? (
        <ProgramEquipmentNotice program={existing} routinesById={routinesById} showEvenIfHidden />
      ) : null}

      {isNew && templateEval ? (
        <Card title={`Template fit for ${activeGym.name}`} headingLevel={2}>
          <div className="flex flex-col gap-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span
                className={`text-[length:var(--text-sm)] font-semibold ${
                  templateEval.offered ? 'text-success-text' : 'text-warning-text'
                }`}
              >
                {templateEval.fitLine}
              </span>
              <GymSwitcher />
            </div>

            {templateEval.allSwaps.length > 0 ? (
              <div className="flex flex-col gap-1">
                <span className={CAPS_LABEL}>Substitutions applied on start</span>
                <ul className="m-0 flex list-none flex-col gap-1 p-0 text-[length:var(--text-xs)] text-fg">
                  {templateEval.allSwaps.map((s, idx) => (
                    <li key={`${s.slotKey}-${String(idx)}`}>
                      {PG8_PROGRAM_COPY.swapPreviewLine(s.fromName, s.toName)}
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {templateEval.allLeftOutNames.length > 0 ? (
              <p className="m-0 text-[length:var(--text-xs)] text-fg-muted">
                {PG8_PROGRAM_COPY.leftOutList(activeGym.name, templateEval.allLeftOutNames)}
              </p>
            ) : null}
          </div>
        </Card>
      ) : null}

      {errorMsg ? <Banner variant="danger">{errorMsg}</Banner> : null}

      <ReadOnlyGuard isReadOnly={readOnly}>
        <div className="flex flex-col gap-4">
          <Card title="Program settings" headingLevel={2}>
            <div className="flex flex-col gap-4">
              <TextField
                label="Program name"
                value={name}
                maxLength={NAME_MAX}
                isRequired
                isDisabled={readOnly}
                placeholder="e.g. Upper/Lower 4-day"
                onChange={(val) => {
                  setName(val.slice(0, NAME_MAX));
                  setErrorMsg(null);
                }}
              />

              <div className="flex flex-col gap-2">
                <span className={CAPS_LABEL}>Schedule type</span>
                <SegmentedControl<'weekdays' | 'rotation'>
                  aria-label="Schedule type"
                  isDisabled={readOnly}
                  value={scheduleType}
                  onChange={setScheduleType}
                  options={[
                    { value: 'weekdays', label: 'Weekdays' },
                    { value: 'rotation', label: 'Rotation' },
                  ]}
                />
              </div>

              {scheduleType === 'weekdays' ? (
                <div className="flex flex-col gap-1.5">
                  <span className={CAPS_LABEL}>Training days</span>
                  <div
                    role="group"
                    aria-label="Training weekdays"
                    className="flex flex-wrap gap-1.5"
                  >
                    {WEEKDAYS.map((wd) => {
                      const selected = weekdays.includes(wd.day);
                      return (
                        <ToggleButton
                          key={wd.day}
                          isDisabled={readOnly}
                          isSelected={selected}
                          // Selected days take the solid accent fill and a check, not just a tint (Q3-3-31).
                          className="gap-1 data-[selected]:border-accent! data-[selected]:bg-accent! data-[selected]:text-fg-on-accent!"
                          onChange={() => {
                            toggleWeekday(wd.day);
                          }}
                        >
                          {selected ? (
                            <Check className="h-4 w-4 shrink-0" aria-hidden="true" />
                          ) : null}
                          {wd.label}
                        </ToggleButton>
                      );
                    })}
                  </div>
                </div>
              ) : (
                <p className="m-0 text-[length:var(--text-xs)] text-fg-muted">
                  Rotation runs your routines in order on whichever days you train.
                </p>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                {/* The native date picker (the wheel on iPhone), with the day written out under it (Q3-3-16). */}
                <TextField
                  label="Start date"
                  type="date"
                  value={startDay}
                  isDisabled={readOnly}
                  {...(isDay(startDay)
                    ? { description: formatDayHeading(startDay, { today, style: 'long' }) }
                    : {})}
                  onChange={(val) => {
                    setStartDay(val);
                    setErrorMsg(null);
                  }}
                />

                <Select
                  label="Scheduled deload"
                  options={deloadOptions}
                  selectedKey={deloadWeeks === null ? 'off' : String(deloadWeeks)}
                  isDisabled={readOnly}
                  onSelectionChange={(key) => {
                    if (key === 'off') {
                      setDeloadWeeks(null);
                    } else {
                      const n = Number(key);
                      if (Number.isInteger(n) && n >= 1) setDeloadWeeks(n);
                    }
                  }}
                />
              </div>

              {!(isNew && templateParam) ? (
                <Switch
                  isSelected={active}
                  isDisabled={readOnly}
                  onChange={setActive}
                  description="Only one program can be active at a time."
                >
                  Active program
                </Switch>
              ) : null}
            </div>
          </Card>

          {/* 5/3/1 Training Max inputs */}
          {effectiveTemplateId === '531' ? (
            <Card title={`5/3/1 Training Maxes (${massUnit})`} headingLevel={2}>
              <div className="flex flex-col gap-3">
                <p className="m-0 text-[length:var(--text-xs)] text-fg-muted">
                  Enter a positive Training Max (typically 90% of a 1RM) for each main lift. Weeks
                  1–3 run 65/75/85%, 70/80/90%, and 75/85/95%, followed by a Week 4 deload
                  (40/50/60%).
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {MAIN_LIFTS.map((lift) => (
                    <TextField
                      key={lift}
                      label={`${MAIN_LIFT_LABELS[lift]} TM (${massUnit})`}
                      inputMode="decimal"
                      isDisabled={readOnly}
                      value={tmTexts[lift]}
                      onChange={(val) => {
                        setTmTexts((prev) => ({ ...prev, [lift]: val }));
                        setErrorMsg(null);
                      }}
                    />
                  ))}
                </div>
              </div>
            </Card>
          ) : null}

          {/* GZCLP starting T1 / T2 weights */}
          {effectiveTemplateId === 'gzclp' ? (
            <Card title={`GZCLP starting weights (${massUnit})`} headingLevel={2}>
              <div className="flex flex-col gap-4">
                <p className="m-0 text-[length:var(--text-xs)] text-fg-muted">
                  T1 starts at 5×3+ and T2 starts at 3×10. Enter positive starting loads for each
                  main lift.
                </p>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {MAIN_LIFTS.map((lift) => (
                    <TextField
                      key={`t1-${lift}`}
                      label={`${MAIN_LIFT_LABELS[lift]} T1 (${massUnit})`}
                      inputMode="decimal"
                      isDisabled={readOnly}
                      value={gzclpTexts.t1[lift]}
                      onChange={(val) => {
                        setGzclpTexts((prev) => ({
                          ...prev,
                          t1: { ...prev.t1, [lift]: val },
                        }));
                        setErrorMsg(null);
                      }}
                    />
                  ))}
                </div>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                  {MAIN_LIFTS.map((lift) => (
                    <TextField
                      key={`t2-${lift}`}
                      label={`${MAIN_LIFT_LABELS[lift]} T2 (${massUnit})`}
                      inputMode="decimal"
                      isDisabled={readOnly}
                      value={gzclpTexts.t2[lift]}
                      onChange={(val) => {
                        setGzclpTexts((prev) => ({
                          ...prev,
                          t2: { ...prev.t2, [lift]: val },
                        }));
                        setErrorMsg(null);
                      }}
                    />
                  ))}
                </div>
              </div>
            </Card>
          ) : null}

          {/* Template routine preview OR editable custom routine list */}
          {isNew && templateEval ? (
            <Card title={`Routines (${String(templateEval.routines.length)})`} headingLevel={2}>
              <ul className={ROW_LIST}>
                {templateEval.routines.map((r) => (
                  <li key={r.name} className="flex flex-col gap-0.5 py-2.5">
                    <span className="text-[length:var(--text-sm)] font-bold text-fg">{r.name}</span>
                    <ProgramDayExerciseLinks
                      dayName={r.name}
                      slots={r.adapted.slots}
                      exercisesById={exercisesById}
                      isDirty={dirty}
                      onGuardLeave={requestExerciseLeave}
                    />
                  </li>
                ))}
              </ul>
            </Card>
          ) : (
            <Card
              title={`Program routines (${String(routineIds.length)} / ${String(PROGRAM_ROUTINES_MAX)})`}
              headingLevel={2}
            >
              <div className="flex flex-col gap-3">
                {routineIds.length === 0 ? (
                  <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
                    Add up to {PROGRAM_ROUTINES_MAX} routines in schedule order.
                  </p>
                ) : (
                  <ol className="m-0 flex list-none flex-col gap-2 p-0">
                    {routineIds.map((rid, idx) => {
                      const routine = routinesById.get(rid);
                      const label = routine?.name ?? 'Routine';
                      return (
                        <li key={`${rid}-${String(idx)}`} className={PROGRAM_ROUTINE_ROW_CLASS}>
                          <div className="flex min-h-[44px] items-center justify-between gap-2">
                            <span className="min-w-0 truncate text-[length:var(--text-sm)] font-semibold text-fg">
                              <span className="inline-block min-w-[1.5ch] text-fg-tertiary tabular-nums">
                                {idx + 1}.
                              </span>{' '}
                              {label}
                            </span>
                            {!readOnly ? (
                              <div className="flex items-center gap-1">
                                <IconButton
                                  aria-label={`Move ${label} up`}
                                  className={QUIET_DISABLED_ICON}
                                  isDisabled={idx === 0}
                                  onPress={() => {
                                    setRoutineIds((prev) => {
                                      const next = [...prev];
                                      const [m] = next.splice(idx, 1);
                                      if (m) next.splice(idx - 1, 0, m);
                                      return next;
                                    });
                                  }}
                                >
                                  <ArrowUp className="h-4 w-4" aria-hidden="true" />
                                </IconButton>
                                <IconButton
                                  aria-label={`Move ${label} down`}
                                  className={QUIET_DISABLED_ICON}
                                  isDisabled={idx === routineIds.length - 1}
                                  onPress={() => {
                                    setRoutineIds((prev) => {
                                      const next = [...prev];
                                      const [m] = next.splice(idx, 1);
                                      if (m) next.splice(idx + 1, 0, m);
                                      return next;
                                    });
                                  }}
                                >
                                  <ArrowDown className="h-4 w-4" aria-hidden="true" />
                                </IconButton>
                                <IconButton
                                  aria-label={`Remove ${label} from program`}
                                  onPress={() => {
                                    setRoutineIds((prev) => prev.filter((_, i) => i !== idx));
                                  }}
                                >
                                  <Trash2 className="h-4 w-4 text-danger-text" aria-hidden="true" />
                                </IconButton>
                              </div>
                            ) : null}
                          </div>
                          {routine && routine.exercises.length > 0 ? (
                            <div className="pr-2">
                              <ProgramDayExerciseLinks
                                dayName={label}
                                slots={routine.exercises}
                                exercisesById={exercisesById}
                                isDirty={dirty}
                                onGuardLeave={requestExerciseLeave}
                              />
                            </div>
                          ) : null}
                        </li>
                      );
                    })}
                  </ol>
                )}

                {!readOnly ? (
                  <div className="flex flex-wrap items-end gap-2">
                    <div className="min-w-[200px] flex-1">
                      <Select
                        label="Add routine to schedule"
                        options={activeRoutineOptions}
                        selectedKey={pickRoutineId || (activeRoutineOptions[0]?.id ?? '')}
                        isDisabled={
                          activeRoutineOptions.length === 0 ||
                          routineIds.length >= PROGRAM_ROUTINES_MAX
                        }
                        onSelectionChange={setPickRoutineId}
                      />
                    </div>
                    <Button
                      variant="secondary"
                      size="sm"
                      leadingIcon={<Plus className="h-4 w-4" />}
                      isDisabled={
                        activeRoutineOptions.length === 0 ||
                        routineIds.length >= PROGRAM_ROUTINES_MAX
                      }
                      onPress={() => {
                        const target = pickRoutineId || activeRoutineOptions[0]?.id;
                        if (target && routineIds.length < PROGRAM_ROUTINES_MAX) {
                          setRoutineIds((prev) => [...prev, target]);
                          setErrorMsg(null);
                        }
                      }}
                    >
                      Add
                    </Button>
                  </div>
                ) : null}
              </div>
            </Card>
          )}
        </div>
      </ReadOnlyGuard>

      {!readOnly ? (
        <div className="flex flex-wrap items-center justify-end gap-2">
          <Button
            variant="ghost"
            onPress={() => {
              void navigate({ to: '/train/programs' });
            }}
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            isDisabled={saving || (isNew && templateEval !== null && !templateEval.offered)}
            onPress={() => {
              void handleSave();
            }}
          >
            {isNew && templateParam ? 'Start program' : 'Save program'}
          </Button>
        </div>
      ) : null}
    </div>
  );

  const volumeInspector = (
    <VolumePreviewPanel
      mode="weekly"
      title="Weekly schedule & muscle volume"
      volumes={weeklyVolumeMap}
      headingLevel={2}
    />
  );

  return (
    <div className="flex flex-col">
      <PageHeader
        sticky
        title={
          isNew
            ? templateEval
              ? templateEval.spec.name
              : 'New custom program'
            : existing?.name || 'Program'
        }
        backLink={{
          to: '/train/programs',
          label: 'Programs',
          ariaLabel: 'Back to Programs',
          showLabel: true,
        }}
      />

      <div className="p-3 sm:p-4 lg:p-6">
        <SplitPane variant="main-inspector" primary={primaryEditor} secondary={volumeInspector} />
      </div>

      <AlertDialog
        isOpen={pendingLeave !== null}
        onOpenChange={(open) => {
          if (!open) setPendingLeave(null);
        }}
        title={UNSAVED_PROGRAM_CHANGES_TITLE}
        footer={
          <>
            <Button
              variant="secondary"
              autoFocus
              onPress={() => {
                setPendingLeave(null);
              }}
            >
              Keep editing
            </Button>
            <Button
              variant="danger"
              onPress={() => {
                const target = pendingLeave;
                setPendingLeave(null);
                if (target) {
                  void navigate({
                    to: '/train/exercises/$id',
                    params: { id: target.exerciseId },
                  });
                }
              }}
            >
              Discard changes
            </Button>
          </>
        }
      >
        <p className="m-0">{UNSAVED_PROGRAM_CHANGES_BODY}</p>
      </AlertDialog>
    </div>
  );
}
