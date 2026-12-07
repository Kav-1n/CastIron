/**
 * Diary writes (B5a). Every write goes through `@/db`; each user action is one `put`/`putMany` and, where the
 * action can be regretted, one Undo toast that reverses exactly that write (D1 `content.md` §4, Undo ≥ 5 s).
 */
import type {
  DiaryEntry,
  DiaryEntryFields,
  DiaryEntryGroup,
  NutritionSnapshot,
  SavedMealFields,
  SnapshotItem,
  VolumeUnit,
  WaterLogFields,
} from '@castiron/core/schema';
import { MAX_RECORD_BYTES, SAVED_MEAL_ITEMS_MAX } from '@castiron/core/schema';
import { canonicalByteLength } from '@castiron/core/sync';
import { flOzToMl } from '@castiron/core/units';
import type { ActionContext } from '@/app/contributions';
import {
  getSettings,
  put,
  putMany,
  upsertByKey,
  type PutInput,
  type SettingsValue,
  type WriteOp,
} from '@/db';
import { formatVolume } from '@/lib/format';
import { errorCode, log } from '@/lib/log';
import type { Day } from '@/lib/dates';
import { DEFAULT_UNDO_DURATION_MS, pushToast } from '@/ui/Toast';
import { foodCount } from './format';

export const SAVE_FAILED_MESSAGE = "Couldn't save entry. Try again.";

/** The bytes a stored record's envelope (version, clocks, timestamps) adds on top of its fields. */
export const ENVELOPE_ALLOWANCE_BYTES = 1_024;

export type DiaryEntryRecord = DiaryEntry;
export type DiarySettings = SettingsValue['diary'];
export type DiarySection = DiarySettings['sections'][number];

/** Flags B5a adds to `flags`: `energyDerived` marks energy worked out from macros (proposed for core). */
export interface EntryFlags {
  readonly checkLabel: boolean;
  readonly estimated: boolean;
  readonly energyDerived?: boolean;
}

export interface EntryPlacement {
  readonly day: Day;
  readonly sectionId: string | null;
  readonly loggedAt: number;
  readonly group?: DiaryEntryGroup | null;
  readonly note?: string;
  readonly flags?: Partial<EntryFlags>;
}

function newId(): string {
  return crypto.randomUUID();
}

/** The snapshot fields of a snapshot-bearing record (entry, saved-meal item), every field explicit. */
export function snapshotFields(snapshot: NutritionSnapshot): NutritionSnapshot {
  return {
    foodKey: snapshot.foodKey,
    source: snapshot.source,
    name: snapshot.name,
    brand: snapshot.brand,
    qty: snapshot.qty,
    unit: snapshot.unit,
    portionLabel: snapshot.portionLabel,
    per: snapshot.per,
    resolvedQty: snapshot.resolvedQty,
    portions: snapshot.portions,
    totals: snapshot.totals,
  };
}

/** A full diary-entry write for `snapshot` at `placement`, with a new id unless one is given. */
export function entryInput(
  snapshot: NutritionSnapshot,
  placement: EntryPlacement,
  id: string = newId(),
): PutInput<'diaryEntries'> {
  const flags: DiaryEntryFields['flags'] = {
    checkLabel: placement.flags?.checkLabel ?? false,
    estimated: placement.flags?.estimated ?? false,
    ...(placement.flags?.energyDerived ? { energyDerived: true } : {}),
  };
  const fields: DiaryEntryFields = {
    ...snapshotFields(snapshot),
    day: placement.day,
    loggedAt: placement.loggedAt,
    sectionId: placement.sectionId,
    group: placement.group ?? null,
    note: placement.note ?? '',
    flags,
  };
  return { ...fields, id };
}

const ENVELOPE_KEYS: ReadonlySet<string> = new Set([
  'v',
  'fieldHlc',
  'hlc',
  'deleted',
  'updatedAt',
]);

/**
 * The writable fields of a stored entry (envelope removed), so it can be re-put with changes. Fields this build
 * doesn't know (written by a newer client) are kept, never dropped.
 */
export function entryFieldsOf(entry: DiaryEntry): PutInput<'diaryEntries'> {
  return Object.fromEntries(
    Object.entries(entry).filter(([key]) => !ENVELOPE_KEYS.has(key)),
  ) as PutInput<'diaryEntries'>;
}

function reportFailure(error: unknown): void {
  pushToast({ message: SAVE_FAILED_MESSAGE, variant: 'error' });
  log('warn', 'nutrition', 'write.failed', { error: errorCode(error) });
}

function undoToast(message: string, undo: () => Promise<unknown>): void {
  pushToast({
    message,
    variant: 'undo',
    durationMs: DEFAULT_UNDO_DURATION_MS,
    action: {
      label: 'Undo',
      onAction: () => {
        undo().catch(reportFailure);
      },
    },
  });
}

async function attempt(work: () => Promise<void>): Promise<boolean> {
  try {
    await work();
    return true;
  } catch (error) {
    reportFailure(error);
    return false;
  }
}

function removeOps(ids: readonly string[]): WriteOp[] {
  return ids.map((id) => ({ op: 'remove', table: 'diaryEntries', id }) as const);
}

function putOps(records: readonly PutInput<'diaryEntries'>[]): WriteOp[] {
  return records.map((record) => ({ op: 'put', table: 'diaryEntries', record }) as const);
}

/** "Breakfast" for a section id, or "your diary" in timeline mode. */
export function sectionName(sections: readonly DiarySection[], sectionId: string | null): string {
  return sections.find((section) => section.id === sectionId)?.name ?? 'your diary';
}

/** The Section picker's key for an entry with no section (logged in Timeline mode). Section ids are UUIDs. */
export const NO_SECTION_KEY = 'no-section';
export const NO_SECTION_TEXT = 'No section';

/**
 * The Section picker's options. `withNone` adds "No section" first, so editing a Timeline entry keeps it out of
 * every section unless the user picks one.
 */
export function sectionPickerOptions(
  sections: readonly DiarySection[],
  withNone: boolean,
): { id: string; label: string }[] {
  const options = sections.map((section) => ({ id: section.id, label: section.name }));
  return withNone ? [{ id: NO_SECTION_KEY, label: NO_SECTION_TEXT }, ...options] : options;
}

/** The section id for a picker key: "No section" is null. */
export function sectionIdOfKey(key: string | null): string | null {
  return key === null || key === NO_SECTION_KEY ? null : key;
}

/**
 * The section for a time of day: the latest section whose `startsAt` (HH:MM) is at or before it, wrapping to the
 * last section before the first one starts (a 02:00 snack belongs to the evening's section). Null without sections.
 */
export function sectionAt(sections: readonly DiarySection[], epochMs: number): string | null {
  if (sections.length === 0) return null;
  const date = new Date(epochMs);
  const now = `${String(date.getHours()).padStart(2, '0')}:${String(date.getMinutes()).padStart(2, '0')}`;
  const sorted = [...sections].sort((a, b) => a.startsAt.localeCompare(b.startsAt));
  let current = sorted[sorted.length - 1];
  for (const section of sorted) {
    if (section.startsAt <= now) current = section;
  }
  return current?.id ?? null;
}

/** Logs snapshots in one write with one Undo. Resolves to the new entry ids, or null when the write failed. */
export async function logEntries(
  items: readonly { readonly snapshot: NutritionSnapshot; readonly placement: EntryPlacement }[],
  where: string,
): Promise<string[] | null> {
  if (items.length === 0) return [];
  const records = items.map((item) => entryInput(item.snapshot, item.placement));
  const ids = records.map((record) => record.id);
  const ok = await attempt(async () => {
    await putMany(putOps(records));
  });
  if (!ok) return null;
  const [first] = items;
  const message =
    items.length === 1 && first
      ? `Added ${first.snapshot.name} to ${where}`
      : `Added ${foodCount(items.length)} to ${where}`;
  undoToast(message, () => putMany(removeOps(ids)));
  return ids;
}

/** Rewrites one entry (edit sheet). No toast: the sheet's own Save is the confirmation. */
export async function updateEntry(next: PutInput<'diaryEntries'>): Promise<boolean> {
  return attempt(async () => {
    await put('diaryEntries', next);
  });
}

/** Deletes entries in one write; Undo restores them all. */
export async function deleteEntries(
  entries: readonly Pick<DiaryEntry, 'id' | 'name'>[],
): Promise<boolean> {
  if (entries.length === 0) return true;
  const ids = entries.map((entry) => entry.id);
  const ok = await attempt(async () => {
    await putMany(removeOps(ids));
  });
  if (!ok) return false;
  const [first] = entries;
  const message =
    entries.length === 1 && first
      ? `Deleted ${first.name}. Press Undo to restore.`
      : `Deleted ${foodCount(entries.length)}. Press Undo to restore.`;
  undoToast(message, () =>
    putMany(ids.map((id) => ({ op: 'restore', table: 'diaryEntries', id }) as const)),
  );
  return true;
}

/** Moves entries to another day and/or section in one write; Undo puts them back. */
export async function moveEntries(
  entries: readonly DiaryEntry[],
  to: { readonly day: Day; readonly sectionId: string | null },
  where: string,
): Promise<boolean> {
  if (entries.length === 0) return true;
  const before = entries.map(entryFieldsOf);
  const after = before.map((fields) => ({ ...fields, day: to.day, sectionId: to.sectionId }));
  const ok = await attempt(async () => {
    await putMany(putOps(after));
  });
  if (!ok) return false;
  undoToast(`Moved ${foodCount(entries.length)} to ${where}`, () => putMany(putOps(before)));
  return true;
}

/** The time of day of `loggedAt`, carried onto `day` (copying keeps "breakfast at 8:05"). */
export function shiftToDay(loggedAt: number, day: Day): number {
  const source = new Date(loggedAt);
  const [y, m, d] = day.split('-').map(Number) as [number, number, number];
  return new Date(
    y,
    m - 1,
    d,
    source.getHours(),
    source.getMinutes(),
    source.getSeconds(),
    source.getMilliseconds(),
  ).getTime();
}

/** Copies entries (new ids) to `to.day`, keeping each section unless `to.sectionId` is given; one Undo. */
export async function copyEntries(
  entries: readonly DiaryEntry[],
  to: { readonly day: Day; readonly sectionId?: string | null },
  where: string,
): Promise<string[] | null> {
  if (entries.length === 0) return [];
  const groupIds = new Map<string, string>();
  const copiedGroupId = (sourceId: string): string => {
    let id = groupIds.get(sourceId);
    if (id === undefined) {
      id = newId();
      groupIds.set(sourceId, id);
    }
    return id;
  };
  const records = entries.map((entry) => {
    const fields = entryFieldsOf(entry);
    const group = entry.group
      ? { id: copiedGroupId(entry.group.id), label: entry.group.label }
      : null;
    return {
      ...fields,
      id: newId(),
      day: to.day,
      sectionId: to.sectionId === undefined ? entry.sectionId : to.sectionId,
      loggedAt: shiftToDay(entry.loggedAt, to.day),
      group,
    };
  });
  const ids = records.map((record) => record.id);
  const ok = await attempt(async () => {
    await putMany(putOps(records));
  });
  if (!ok) return null;
  undoToast(`Copied ${foodCount(entries.length)} to ${where}`, () => putMany(removeOps(ids)));
  return ids;
}

/** Logs water with one Undo ("+250 ml water added"). */
export async function logWater(
  day: Day,
  amount: { readonly value: number; readonly unit: VolumeUnit },
  displayUnit: VolumeUnit,
  loggedAt: number = Date.now(),
): Promise<string | null> {
  const id = newId();
  const fields: WaterLogFields = {
    day,
    loggedAt,
    amount: { value: amount.value, unit: amount.unit },
  };
  const ok = await attempt(async () => {
    await put('waterLogs', { ...fields, id });
  });
  if (!ok) return null;
  const ml = amount.unit === 'floz' ? flOzToMl(amount.value) : amount.value;
  undoToast(`+${formatVolume(ml, displayUnit)} water added`, () =>
    putMany([{ op: 'remove', table: 'waterLogs', id }]),
  );
  return id;
}

/**
 * The + Water quick action: logs the first water preset on `day`. With no preset there is nothing to log, so it
 * opens the diary (where the water panel lives) and returns false.
 */
export async function logDefaultWater(
  day: Day,
  navigate: ActionContext['navigate'],
): Promise<boolean> {
  const settings = await getSettings();
  const [preset] = settings.diary.waterPresets;
  if (!preset) {
    await navigate(`/food/${day}`);
    return false;
  }
  return (await logWater(day, preset, settings.units.volume)) !== null;
}

/** Removes one water log with Undo. */
export async function removeWater(id: string, label: string): Promise<boolean> {
  const ok = await attempt(async () => {
    await putMany([{ op: 'remove', table: 'waterLogs', id }]);
  });
  if (ok) {
    undoToast(`Removed ${label} water. Press Undo to restore.`, () =>
      putMany([{ op: 'restore', table: 'waterLogs', id }]),
    );
  }
  return ok;
}

/** Marks a day complete (true), incomplete (false) or automatic (null). */
export async function setDayStatus(day: Day, complete: boolean | null): Promise<boolean> {
  return attempt(async () => {
    await upsertByKey('dayStatus', day, { complete });
  });
}

export type SaveMealProblem = 'empty' | 'tooMany' | 'tooLarge';

export const SAVE_MEAL_PROBLEM_TEXT: Readonly<Record<SaveMealProblem, string>> = {
  empty: 'Select at least one food to save as a meal.',
  tooMany: `A saved meal holds up to ${SAVED_MEAL_ITEMS_MAX} items.`,
  // B5b-2 (`docs/task-specs/B5b-2.md`) uses the same words for its saved-meal editor.
  tooLarge: 'This saved meal is over the 40 KB sync limit. Split it into two smaller meals.',
};

/** The saved-meal record for entries; items keep each entry's snapshot with a fresh id. */
export function mealFields(
  name: string,
  entries: readonly NutritionSnapshot[],
  sectionHint: string | null,
): SavedMealFields {
  const items: SnapshotItem[] = entries.map((entry) => ({ ...snapshotFields(entry), id: newId() }));
  return { name, items, sectionHint, archived: false };
}

/**
 * Why `entries` cannot become one saved meal, or null when they can: at most `SAVED_MEAL_ITEMS_MAX` items, and the
 * record (plus an envelope allowance) within `MAX_RECORD_BYTES`.
 */
export function saveMealProblem(entries: readonly NutritionSnapshot[]): SaveMealProblem | null {
  if (entries.length === 0) return 'empty';
  if (entries.length > SAVED_MEAL_ITEMS_MAX) return 'tooMany';
  const probe = { ...mealFields('x'.repeat(200), entries, null), id: newId() };
  if (canonicalByteLength(probe) + ENVELOPE_ALLOWANCE_BYTES > MAX_RECORD_BYTES) return 'tooLarge';
  return null;
}

/** Saves entries as a meal. Writes nothing when {@link saveMealProblem} reports a problem. */
export async function saveMeal(
  name: string,
  entries: readonly NutritionSnapshot[],
  sectionHint: string | null,
): Promise<string | null> {
  if (saveMealProblem(entries) !== null) return null;
  const id = newId();
  const ok = await attempt(async () => {
    await put('savedMeals', { ...mealFields(name, entries, sectionHint), id });
  });
  if (!ok) return null;
  pushToast({ message: `Saved meal ${name}`, variant: 'success' });
  return id;
}

/** Writes `settings.diary` with a patch; the rest of settings is kept as stored. */
export async function updateDiarySettings(
  settings: SettingsValue,
  patch: Partial<DiarySettings>,
): Promise<boolean> {
  const next = { ...settings, diary: { ...settings.diary, ...patch } };
  return attempt(async () => {
    await put('settings', next as unknown as PutInput<'settings'>);
  });
}
