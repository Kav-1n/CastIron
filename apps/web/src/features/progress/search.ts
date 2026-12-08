/**
 * `/progress*` search params as plain parsers. Each screen parses `useSearch()` with one of them; they never throw
 * and return every key the route owns, `undefined` when the value is missing or invalid, so a hand-edited link still
 * opens the page. Typed values are accepted too: `?range=30` arrives as the number 30. (The route table holds no
 * parser, to keep the initial route small.)
 */
import { addDays, isDay, startOfWeek, type Day, type WeekStart } from '@/lib/dates';

/** The longest string a parser keeps from the URL. */
export const MAX_PARAM_LENGTH = 200;

export const STRENGTH_RANGES = ['3m', '6m', '1y', 'all'] as const;
export type StrengthRange = (typeof STRENGTH_RANGES)[number];
export const DEFAULT_STRENGTH_RANGE: StrengthRange = '6m';

export const EXERCISE_METRICS = ['e1rm', 'topSet', 'volume'] as const;
export type ExerciseMetric = (typeof EXERCISE_METRICS)[number];
export const DEFAULT_EXERCISE_METRIC: ExerciseMetric = 'e1rm';

export const VOLUME_MODES = ['volume', 'freshness'] as const;
export type VolumeMode = (typeof VOLUME_MODES)[number];
export const DEFAULT_VOLUME_MODE: VolumeMode = 'volume';

export const NUTRITION_RANGES = [7, 30, 90] as const;
export type NutritionRange = (typeof NUTRITION_RANGES)[number];
export const DEFAULT_NUTRITION_RANGE: NutritionRange = 30;

export interface StrengthSearch {
  readonly range?: StrengthRange | undefined;
}
export interface ExerciseSearch {
  readonly metric?: ExerciseMetric | undefined;
  readonly range?: StrengthRange | undefined;
}
export interface VolumeSearch {
  readonly mode?: VolumeMode | undefined;
  readonly week?: Day | undefined;
}
export interface NutritionSearch {
  readonly range?: NutritionRange | undefined;
}

/** A string param from the URL: a string, or a finite number or boolean written as one. Capped at 200 characters. */
function asString(value: unknown): string | undefined {
  if (typeof value === 'string') return value.slice(0, MAX_PARAM_LENGTH);
  if (typeof value === 'number' && Number.isFinite(value)) return String(value);
  if (typeof value === 'boolean') return String(value);
  return undefined;
}

function oneOf<T extends string>(values: readonly T[], value: unknown): T | undefined {
  const text = asString(value);
  return text !== undefined && (values as readonly string[]).includes(text)
    ? (text as T)
    : undefined;
}

export function validateStrengthSearch(search: Record<string, unknown>): StrengthSearch {
  return { range: oneOf(STRENGTH_RANGES, search['range']) };
}

export function validateExerciseSearch(search: Record<string, unknown>): ExerciseSearch {
  return {
    metric: oneOf(EXERCISE_METRICS, search['metric']),
    range: oneOf(STRENGTH_RANGES, search['range']),
  };
}

export function validateVolumeSearch(search: Record<string, unknown>): VolumeSearch {
  const week = asString(search['week']);
  return {
    mode: oneOf(VOLUME_MODES, search['mode']),
    week: week !== undefined && isDay(week) ? week : undefined,
  };
}

export function validateNutritionSearch(search: Record<string, unknown>): NutritionSearch {
  const text = asString(search['range']);
  const n = text === undefined ? NaN : Number(text);
  return { range: NUTRITION_RANGES.find((r) => r === n) };
}

/**
 * The week a `?week=` value shows: it snaps to the week containing the day (aligned to `weekStart`), and a week in
 * the future clamps to the current one. No `?week=` is the current week.
 */
export function resolveWeek(week: Day | undefined, today: Day, weekStart: WeekStart): Day {
  const current = startOfWeek(today, weekStart);
  if (week === undefined) return current;
  const snapped = startOfWeek(week, weekStart);
  return snapped > current ? current : snapped;
}

/** The previous or next week's start, from an aligned week start. */
export function shiftWeek(week: Day, weeks: number): Day {
  return addDays(week, weeks * 7);
}

export function strengthHref(range: StrengthRange = DEFAULT_STRENGTH_RANGE): string {
  return range === DEFAULT_STRENGTH_RANGE
    ? '/progress/strength'
    : `/progress/strength?range=${range}`;
}

/** An exercise id as one path segment (`fx:back-squat` has a colon). */
export function exercisePath(id: string): string {
  return `/progress/exercise/${encodeURIComponent(id)}`;
}

export function exerciseHref(
  id: string,
  state: {
    readonly metric?: ExerciseMetric | undefined;
    readonly range?: StrengthRange | undefined;
  } = {},
): string {
  const params: string[] = [];
  if (state.metric && state.metric !== DEFAULT_EXERCISE_METRIC)
    params.push(`metric=${state.metric}`);
  if (state.range && state.range !== DEFAULT_STRENGTH_RANGE) params.push(`range=${state.range}`);
  return params.length > 0 ? `${exercisePath(id)}?${params.join('&')}` : exercisePath(id);
}

export function volumeHref(
  state: { readonly mode?: VolumeMode | undefined; readonly week?: Day | undefined } = {},
): string {
  const params: string[] = [];
  if (state.mode && state.mode !== DEFAULT_VOLUME_MODE) params.push(`mode=${state.mode}`);
  if (state.week) params.push(`week=${state.week}`);
  return params.length > 0 ? `/progress/volume?${params.join('&')}` : '/progress/volume';
}

export function nutritionHref(range: NutritionRange = DEFAULT_NUTRITION_RANGE): string {
  return range === DEFAULT_NUTRITION_RANGE
    ? '/progress/nutrition'
    : `/progress/nutrition?range=${range}`;
}

const EXERCISE_ID_RE = /^(fx|custom):\S{1,160}$/;

/** The exercise id a `/progress/exercise/$id` link names, or `null` for one that cannot be an exercise id. */
export function parseExerciseId(raw: string): string | null {
  return EXERCISE_ID_RE.test(raw) ? raw : null;
}
