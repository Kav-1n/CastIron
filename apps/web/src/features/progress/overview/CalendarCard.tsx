/**
 * The 12-week training calendar (PR-7): an SVG grid of workout days, a plain summary, a week-level table and, on
 * desktop, the recent personal records. Days come from the cached `workoutDays`.
 */
import { useMemo } from 'react';
import { useCatalogStatus, useSettings } from '@/db';
import { formatMass } from '@/lib/format';
import { addDays, dateFromDay, startOfWeek, type Day } from '@/lib/dates';
import { Card } from '@/ui/Card';
import { useWeeklyVolume } from '../derived';
import { DataTable } from '../DataTable';
import {
  DerivedGate,
  MUTED_CLASS,
  RouterLink,
  STANDALONE_LINK_CLASS,
  useLocale,
  useToday,
} from '../chrome';
import { COPY } from '../copy';
import { shortDayLabel } from '../dates';
import { exerciseHref } from '../search';
import { MAX_RECENT_PRS, MAX_RECENT_PRS_PHONE, PR_WEEKS } from './recentPrs';
import { useRecentPrs } from './useRecentPrs';

const CELL = 14;
const GAP = 4;
const DAYS_IN_WEEK = 7;
/** Room for the weekday letters on the left and the first week's date on top (Q3-3-28), in SVG units. */
const GUTTER = 12;
const HEADER = 12;
const LABEL_SIZE = 8;

interface WeekSummary {
  readonly week: Day;
  readonly trainedDays: number;
  readonly workouts: number;
}

export interface CalendarModel {
  /** Columns (oldest week first), each with 7 cells; a day after `today` is `null`. */
  readonly columns: readonly (readonly ({ readonly day: Day; readonly count: number } | null)[])[];
  readonly weeks: readonly WeekSummary[];
  readonly trainedDays: number;
}

/** The last 12 weeks aligned to the user's week start, ending with the current week. */
export function buildCalendar(
  workoutDays: Readonly<Record<string, number>>,
  today: Day,
  weekStart: Parameters<typeof startOfWeek>[1],
): CalendarModel {
  const lastWeek = startOfWeek(today, weekStart);
  const columns: ({ day: Day; count: number } | null)[][] = [];
  const weeks: WeekSummary[] = [];
  let trainedDays = 0;
  for (let w = PR_WEEKS - 1; w >= 0; w -= 1) {
    const week = addDays(lastWeek, -w * DAYS_IN_WEEK);
    const column: ({ day: Day; count: number } | null)[] = [];
    let trained = 0;
    let workouts = 0;
    for (let d = 0; d < DAYS_IN_WEEK; d += 1) {
      const day = addDays(week, d);
      if (day > today) {
        column.push(null);
        continue;
      }
      const count = Object.hasOwn(workoutDays, day) ? (workoutDays[day] ?? 0) : 0;
      if (count > 0) {
        trained += 1;
        workouts += count;
      }
      column.push({ day, count });
    }
    trainedDays += trained;
    columns.push(column);
    weeks.push({ week, trainedDays: trained, workouts });
  }
  return { columns, weeks, trainedDays };
}

export function CalendarCard() {
  const state = useWeeklyVolume();
  return (
    <Card title={COPY.overview.calendarCard}>
      <div data-testid="overview-calendar" className="flex flex-col gap-4">
        <DerivedGate state={state} name={COPY.overview.calendarCard}>
          {(value) => <CalendarBody workoutDays={value.workoutDays} weekStart={value.weekStart} />}
        </DerivedGate>
      </div>
    </Card>
  );
}

function CalendarBody({
  workoutDays,
  weekStart,
}: {
  readonly workoutDays: Readonly<Record<string, number>>;
  readonly weekStart: Parameters<typeof startOfWeek>[1];
}) {
  const today = useToday();
  const locale = useLocale();
  const model = useMemo(
    () => buildCalendar(workoutDays, today, weekStart),
    [workoutDays, today, weekStart],
  );
  const dayFmt = useMemo(
    () => new Intl.DateTimeFormat(locale, { weekday: 'short', month: 'short', day: 'numeric' }),
    [locale],
  );
  const weekFmt = useMemo(
    () => new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }),
    [locale],
  );
  const summary = COPY.overview.calendarSummary(model.trainedDays, PR_WEEKS);
  const width = GUTTER + PR_WEEKS * (CELL + GAP) - GAP;
  const height = HEADER + DAYS_IN_WEEK * (CELL + GAP) - GAP;
  // Row labels follow the week start ("M T W T F S S" or "S M T W T F S"), from the oldest week's days.
  const weekdayLetters = useMemo(() => {
    const fmt = new Intl.DateTimeFormat(locale, { weekday: 'narrow' });
    const first = model.weeks[0]?.week ?? today;
    return Array.from({ length: DAYS_IN_WEEK }, (_, d) =>
      fmt.format(dateFromDay(addDays(first, d))),
    );
  }, [locale, model.weeks, today]);
  const firstWeek = model.weeks[0]?.week;

  return (
    <>
      <p className="m-0 text-[length:var(--text-base)] text-fg" data-testid="calendar-summary">
        {summary}
      </p>
      <svg
        role="img"
        aria-label={COPY.overview.calendarLabel}
        viewBox={`0 0 ${String(width)} ${String(height)}`}
        className="h-auto w-full max-w-[420px]"
      >
        <title>{summary}</title>
        <g style={{ fill: 'var(--text-muted)' }} fontSize={LABEL_SIZE}>
          {firstWeek === undefined ? null : (
            <text x={GUTTER} y={LABEL_SIZE} data-testid="calendar-first-week">
              {weekFmt.format(dateFromDay(firstWeek))}
            </text>
          )}
          {weekdayLetters.map((letter, r) => (
            <text
              // Letters repeat (T, S), so the row index is the key.
              key={r}
              x={GUTTER - 4}
              y={HEADER + r * (CELL + GAP) + CELL / 2}
              textAnchor="end"
              dominantBaseline="central"
              data-testid="calendar-weekday"
            >
              {letter}
            </text>
          ))}
        </g>
        {model.columns.map((column, c) =>
          column.map((cell, r) =>
            cell === null ? null : (
              <g
                key={cell.day}
                transform={`translate(${String(GUTTER + c * (CELL + GAP))} ${String(HEADER + r * (CELL + GAP))})`}
              >
                <title>
                  {COPY.overview.calendarDay(dayFmt.format(dateFromDay(cell.day)), cell.count)}
                </title>
                <rect
                  width={CELL}
                  height={CELL}
                  rx={3}
                  style={{
                    fill:
                      cell.count > 0 ? 'var(--calendar-day-active)' : 'var(--calendar-day-empty)',
                  }}
                  stroke="var(--border-subtle)"
                  strokeWidth={0.5}
                />
                {cell.count > 0 ? (
                  <circle
                    cx={CELL / 2}
                    cy={CELL / 2}
                    r={2.5}
                    style={{ fill: 'var(--surface-raised)' }}
                  />
                ) : null}
              </g>
            ),
          ),
        )}
      </svg>
      <details
        data-testid="calendar-table"
        className="rounded-[var(--radius-md)] border border-line-subtle"
      >
        <summary className="flex min-h-[44px] cursor-pointer items-center px-3 text-[length:var(--text-sm)] font-medium text-fg">
          {COPY.overview.calendarTableToggle}
        </summary>
        <div className="px-3 pb-3">
          <DataTable
            label={COPY.overview.calendarLabel}
            rows={[...model.weeks].reverse()}
            rowKey={(row) => row.week}
            columns={[
              {
                id: 'week',
                header: COPY.overview.calendarTable.week,
                cell: (row) => weekFmt.format(dateFromDay(row.week)),
              },
              {
                id: 'days',
                header: COPY.overview.calendarTable.days,
                numeric: true,
                cell: (row) => String(row.trainedDays),
              },
              {
                id: 'workouts',
                header: COPY.overview.calendarTable.workouts,
                numeric: true,
                cell: (row) => String(row.workouts),
              },
            ]}
          />
        </div>
      </details>
      <RecentPrs today={today} />
    </>
  );
}

/**
 * Recent personal records under the calendar at every size (Q3-3-13): the newest five from `lg` up, three on a phone
 * (CSS hides the rest, so no width listener remounts it). A skeleton of the loaded height holds the space while the
 * catalog or the cached list loads.
 */
function RecentPrs({ today }: { readonly today: Day }) {
  const catalog = useCatalogStatus();
  return (
    <section
      aria-labelledby="recent-prs-title"
      data-testid="recent-prs"
      className="flex flex-col gap-2"
    >
      <h3
        id="recent-prs-title"
        className="m-0 text-[length:var(--text-base)] font-semibold text-fg"
      >
        {COPY.overview.recentPrs}
      </h3>
      {catalog.status === 'loading' ? <RecentPrsSkeleton /> : <RecentPrsList today={today} />}
    </section>
  );
}

const PR_SKELETON_ROW_CLASS = 'min-h-[44px] items-center text-[length:var(--text-sm)]';
const PR_ROW_CLASS = [
  'min-h-[44px] flex-wrap items-center gap-x-1.5',
  'text-[length:var(--text-sm)] text-fg',
].join(' ');

const PR_SKELETON_BAR_CLASS =
  'inline-block w-3/4 rounded-[var(--radius-sm)] bg-surface-sunken motion-safe:animate-pulse';

/** One row per record the list can show: three on a phone, five from `lg` up. */
function RecentPrsSkeleton() {
  return (
    <div role="status" aria-label={COPY.loading} data-testid="recent-prs-loading">
      <ul className="m-0 flex list-none flex-col p-0" aria-hidden="true">
        {Array.from({ length: MAX_RECENT_PRS }, (_, index) => {
          const vis = index >= MAX_RECENT_PRS_PHONE ? 'hidden lg:flex' : 'flex';
          return (
            <li key={index} className={`${vis} ${PR_SKELETON_ROW_CLASS}`}>
              {/* A non-breaking space gives the bar the height of one text line, as in the loaded list. */}
              <span className={PR_SKELETON_BAR_CLASS}>{'\u00a0'}</span>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

function RecentPrsList({ today }: { readonly today: Day }) {
  const locale = useLocale();
  const unit = useSettings().units.mass;
  const { prs, failed } = useRecentPrs(today);
  // A failed load is not "no records": say so, briefly, without an alarm (the rest of the card still works).
  if (failed) {
    return (
      <p className={MUTED_CLASS} data-testid="recent-prs-error">
        {COPY.overview.recentPrsError}
      </p>
    );
  }
  if (prs === undefined) return <RecentPrsSkeleton />;
  if (prs.length === 0) return <p className={MUTED_CLASS}>{COPY.overview.recentPrsEmpty}</p>;
  return (
    <ul className="m-0 flex list-none flex-col p-0">
      {prs.map((pr, index) => {
        const vis = index >= MAX_RECENT_PRS_PHONE ? 'hidden lg:flex' : 'flex';
        const mass = formatMass(pr.e1rmKg, unit, { precision: 'e1rm', locale });
        const dayText = shortDayLabel(pr.day, today, locale);
        return (
          <li key={`${pr.exerciseId}-${pr.day}`} className={`${vis} ${PR_ROW_CLASS}`}>
            <RouterLink to={exerciseHref(pr.exerciseId)} className={STANDALONE_LINK_CLASS}>
              {pr.name}
            </RouterLink>
            <span className="text-fg-muted">{`${mass} ${COPY.overview.prEst} · ${dayText}`}</span>
          </li>
        );
      })}
    </ul>
  );
}
