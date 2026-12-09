/**
 * The 12-week training calendar (PR-7): an SVG grid of workout days, a plain summary, a week-level table and, on
 * desktop, the recent personal records. Days come from the cached `workoutDays`.
 */
import { useEffect, useMemo, useState } from 'react';
import { useSettings } from '@/db';
import { formatMass } from '@/lib/format';
import { addDays, dateFromDay, startOfWeek, type Day } from '@/lib/dates';
import { Card } from '@/ui/Card';
import { useWeeklyVolume } from '../derived';
import { DataTable } from '../DataTable';
import { DerivedGate, MUTED_CLASS, useLocale, useToday } from '../chrome';
import { COPY } from '../copy';
import { PR_WEEKS } from './recentPrs';
import { useRecentPrs } from './useRecentPrs';

const CELL = 14;
const GAP = 4;
const DAYS_IN_WEEK = 7;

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

/** True from the `lg` breakpoint up. Without `matchMedia` (tests) it is true. */
function useDesktop(): boolean {
  const query = '(min-width: 1024px)';
  const [matches, setMatches] = useState(() =>
    typeof window === 'undefined' || typeof window.matchMedia !== 'function'
      ? true
      : window.matchMedia(query).matches,
  );
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return undefined;
    const media = window.matchMedia(query);
    const onChange = () => {
      setMatches(media.matches);
    };
    media.addEventListener('change', onChange);
    return () => {
      media.removeEventListener('change', onChange);
    };
  }, []);
  return matches;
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
  const width = PR_WEEKS * (CELL + GAP) - GAP;
  const height = DAYS_IN_WEEK * (CELL + GAP) - GAP;
  const desktop = useDesktop();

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
        {model.columns.map((column, c) =>
          column.map((cell, r) =>
            cell === null ? null : (
              <g
                key={cell.day}
                transform={`translate(${String(c * (CELL + GAP))} ${String(r * (CELL + GAP))})`}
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
      {desktop ? <RecentPrs today={today} /> : null}
    </>
  );
}

function RecentPrs({ today }: { readonly today: Day }) {
  const locale = useLocale();
  const unit = useSettings().units.mass;
  const prs = useRecentPrs(today, true);
  const dateFmt = useMemo(
    () => new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }),
    [locale],
  );
  if (prs === undefined) return null;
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
      {prs.length === 0 ? (
        <p className={MUTED_CLASS}>{COPY.overview.recentPrsEmpty}</p>
      ) : (
        <ul className="m-0 flex list-none flex-col gap-1 p-0">
          {prs.map((pr) => (
            <li key={`${pr.exerciseId}-${pr.day}`} className="text-[length:var(--text-sm)] text-fg">
              {COPY.overview.prLine(
                pr.name,
                `${formatMass(pr.e1rmKg, unit, { precision: 'e1rm', locale })} ${COPY.overview.prEst} · ${dateFmt.format(dateFromDay(pr.day))}`,
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
