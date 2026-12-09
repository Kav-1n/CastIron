/**
 * Recent personal records for the Overview: the sessions of the last 12 weeks whose best e1RM beat everything the
 * exercise had before. Pure; the rows come from the caller. Each exercise's first session is its baseline, not a record.
 */
import type { TableRecord } from '@castiron/core/schema';
import type { CatalogExerciseRow } from '@/db';
import { addDays, type Day } from '@/lib/dates';
import { computeExerciseSessions } from '../exercise/sessions';
import { buildExerciseInfo } from '../strength/strengthHistory';

export interface RecentPr {
  readonly exerciseId: string;
  readonly name: string;
  readonly day: Day;
  readonly e1rmKg: number;
}

export interface RecentPrRows {
  readonly sets: readonly TableRecord<'sets'>[];
  readonly workouts: readonly TableRecord<'workouts'>[];
  readonly bodyMetrics: readonly TableRecord<'bodyMetrics'>[];
  readonly catalog: readonly CatalogExerciseRow[];
  readonly custom: readonly TableRecord<'customExercises'>[];
}

export const PR_WEEKS = 12;
export const MAX_RECENT_PRS = 5;
/** On a phone the Overview lists the newest three (Q3-3-13). */
export const MAX_RECENT_PRS_PHONE = 3;

/** The newest records within {@link PR_WEEKS} of `today`, at most {@link MAX_RECENT_PRS}. */
export function computeRecentPrs(rows: RecentPrRows, today: Day): RecentPr[] {
  return recentPrsSince(computePrEvents(rows), today);
}

/**
 * Keeps the records of the last {@link PR_WEEKS} weeks. `events` is newest first, so the window is a prefix and the
 * cached list of {@link computePrEvents} stays valid when the day changes.
 */
export function recentPrsSince(events: readonly RecentPr[], today: Day): RecentPr[] {
  const since = addDays(today, -PR_WEEKS * 7);
  return events.filter((pr) => pr.day >= since).slice(0, MAX_RECENT_PRS);
}

/**
 * Every session that beat its exercise's earlier best e1RM, newest first, at most {@link MAX_RECENT_PRS}. It does not
 * depend on the day, so the Overview caches it as a derived value and filters it by date when it renders.
 */
export function computePrEvents(rows: RecentPrRows): RecentPr[] {
  const info = buildExerciseInfo(rows.catalog, rows.custom);
  const names = new Map<string, string>();
  for (const row of rows.catalog) names.set(row.id, row.name);
  for (const row of rows.custom) if (!row.deleted) names.set(`custom:${row.id}`, row.name);

  const byExercise = new Map<string, TableRecord<'sets'>[]>();
  for (const set of rows.sets) {
    if (set.deleted || set.completedAt === null || set.kind === 'warmup') continue;
    const list = byExercise.get(set.exerciseId);
    if (list) list.push(set);
    else byExercise.set(set.exerciseId, [set]);
  }

  const prs: RecentPr[] = [];
  for (const [exerciseId, sets] of byExercise) {
    const exerciseInfo = info.get(exerciseId);
    const name = names.get(exerciseId);
    if (exerciseInfo === undefined || name === undefined) continue;
    const sessions = computeExerciseSessions(exerciseId, {
      sets,
      workouts: rows.workouts,
      bodyMetrics: rows.bodyMetrics,
      info: exerciseInfo,
    }).reverse();
    let best: number | null = null;
    for (const session of sessions) {
      const value = session.bestE1rmKg;
      if (value === null) continue;
      if (best !== null && value > best) {
        prs.push({ exerciseId, name, day: session.day, e1rmKg: value });
      }
      if (best === null || value > best) best = value;
    }
  }
  prs.sort((a, b) => (a.day === b.day ? a.name.localeCompare(b.name) : a.day < b.day ? 1 : -1));
  return prs.slice(0, MAX_RECENT_PRS);
}
