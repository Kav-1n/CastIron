/**
 * The food diary for one day (`/food/$day`, NU-1, NU-3, NU-6, NU-7, NU-8). It reads only local data: the day's entries
 * and water, the day's targets, and the derived completeness. Add Food opens beside it on desktop (≥ 1024 px) and in
 * its place on iPhone.
 */
import { Suspense, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { snapshotDensity } from '@castiron/core/nutrition';
import { Outlet, useMatches, useNavigate, useParams, useSearch } from '@tanstack/react-router';
import {
  CalendarRange,
  Ellipsis,
  ListChecks,
  Microscope,
  Plus,
  ScanBarcode,
  Zap,
} from 'lucide-react';
import {
  getTargetsRange,
  isReadOnlyRecord,
  useByDay,
  useDayTargets,
  useNutritionDaily,
  useSettings,
  useTargets,
} from '@/db';
import { addDays, formatDayHeading, type Day } from '@/lib/dates';
import { Button, IconButton } from '@/ui/Button';
import { DateStrip } from '@/ui/DateStrip';
import { EmptyState, LoadingSkeleton } from '@/ui/Feedback';
import { ActionMenu } from '@/ui/Menu';
import { PageHeader } from '@/ui/PageHeader';
import { SegmentedControl } from '@/ui/RadioGroup';
import { SplitPane } from '@/ui/SplitPane';
import { pushToast } from '@/ui/Toast';
import { retryableLazy } from '../lazyChunk';
import { useDiaryCommand } from '../commandChannel';
import { CheckLabelFixButton, CheckLabelNotice, type FixSource } from '../library/CheckLabelFix';
import { barcodeFromFoodKey } from '../library/foods/barcode';
import { MacroSummary } from '../components/MacroSummary';
import {
  copyEntries,
  deleteEntries,
  sectionAt,
  sectionName,
  updateDiarySettings,
  type DiaryEntryRecord,
} from '../data';
import { daySummary } from '../format';
import { parseDiarySearch, type DiaryMode, type FoodChildLayout } from '../routes';
import { useCurrentDay } from '../useCurrentDay';
import { DESKTOP_QUERY, useMediaQuery } from '../useMediaQuery';
import { BulkBar } from './BulkBar';
import { CompletenessPill } from './CompletenessPill';
import { DayPickerDialog } from './DayPickerDialog';
import { DIARY_ERROR_TEXT, DIARY_ERROR_TITLE, DiaryErrorBoundary } from './DiaryErrorBoundary';
import { EntryEditSheet } from './EntryEditSheet';
import { EntryList, type EntryGroup, type SectionAction } from './EntryList';
import { MicrosSheet } from './MicrosSheet';
import { WaterPanel } from './WaterPanel';
import { WEEK_STRIP_DAYS } from './weekStripModel';
import { WeekStrip } from './WeekStrip';

export { DIARY_ERROR_TEXT, DIARY_ERROR_TITLE, DiaryErrorBoundary };

/** Embedded desktop Add Food pane: lazy-loaded only at `>= 1024 px` so phone diary visits skip the chunk (Q3F-2 F5). */
const EmbeddedAddFoodPage = retryableLazy(() =>
  import('../add/AddFoodPage').then((mod) => ({ default: mod.AddFoodPage })),
);

const DESKTOP_SPLIT_CLASS =
  'min-h-full lg:-mb-8 lg:gap-0 lg:[&>div]:min-h-dvh lg:[&>div]:pb-8 lg:[&>div]:border-r lg:[&>div]:border-line-subtle lg:[&>aside]:top-0 lg:[&>aside]:max-h-dvh lg:[&>aside]:overflow-y-auto lg:[&>aside]:border-l-0 lg:[&>aside]:pl-0';
const HIDDEN_SPLIT_CLASS = 'gap-0 lg:grid-cols-1 [&>aside]:hidden';

type CopyTarget =
  { readonly kind: 'day' } | { readonly kind: 'section'; readonly group: EntryGroup };

/**
 * Moves focus after a delete: the next row in the same section, else the previous one, else the section heading
 * when that section stays rendered, else the page's `<main tabindex=-1>` (falling back to `[data-diary-heading]`).
 */
function focusAfterDelete(entryId: string): () => void {
  const rows = [...document.querySelectorAll<HTMLElement>('[data-entry-row]')];
  const index = rows.findIndex((row) => row.dataset['entryRow'] === entryId);
  const row = rows[index];
  const section = row?.dataset['section'];
  const sameSection = (candidate: HTMLElement | undefined) =>
    candidate && candidate.dataset['section'] === section ? candidate : undefined;
  const sibling = sameSection(rows[index + 1]) ?? sameSection(rows[index - 1]);
  const siblingId = sibling?.dataset['entryRow'];
  // Deleting the last entry on the day unmounts EntryList for EmptyState, and deleting the last entry
  // in the synthetic "other" section removes that group; skip a heading that is about to disappear so
  // focus never lands on a dying H2 and falls to document.body.
  const sectionKeepsHeading = section !== undefined && rows.length > 1 && section !== 'other';
  return () => {
    const target =
      (siblingId
        ? document.querySelector<HTMLElement>(`[data-entry-row="${CSS.escape(siblingId)}"] button`)
        : null) ??
      (sectionKeepsHeading
        ? document.querySelector<HTMLElement>(`[data-section-heading="${CSS.escape(section)}"]`)
        : null) ??
      document.querySelector<HTMLElement>('main[tabindex="-1"]') ??
      document.querySelector<HTMLElement>('[data-diary-heading]');
    target?.focus();
  };
}

export interface DiaryPageProps {
  readonly day: Day;
  readonly modeOverride?: DiaryMode;
}

/** The \"Check the label\" notice and \"Fix → save as my food\" action for an entry flagged by a plausibility check. */
function checkLabelSlots(
  entry: DiaryEntryRecord | null,
  day: Day,
): { readonly banner?: ReactNode; readonly extraActions?: ReactNode } {
  if (!entry || !entry.flags.checkLabel || entry.per === null) return {};
  const source: FixSource = {
    name: entry.name,
    brand: entry.brand,
    barcode: barcodeFromFoodKey(entry.foodKey),
    per: entry.per,
    portions: entry.portions,
    gPerMl: snapshotDensity(entry),
  };
  return {
    banner: <CheckLabelNotice />,
    extraActions: (
      <CheckLabelFixButton
        source={source}
        entryId={entry.id}
        returnTo={`/food/${day}`}
        isDisabled={isReadOnlyRecord('diaryEntries', entry)}
      />
    ),
  };
}

export function DiaryPage({ day, modeOverride }: DiaryPageProps) {
  const navigate = useNavigate();
  const today = useCurrentDay();
  const settings = useSettings();
  const targets = useTargets();
  const dayTargets = useDayTargets(day);
  const entries = useByDay('diaryEntries', day);
  const yesterday = addDays(day, -1);
  const yesterdayEntries = useByDay('diaryEntries', yesterday);
  const water = useByDay('waterLogs', day);
  const daily = useNutritionDaily(day, day);
  const weekFrom = addDays(day, -(WEEK_STRIP_DAYS - 1));
  const weekDaily = useNutritionDaily(weekFrom, day);
  const weekTargets = useLiveQuery(() => getTargetsRange(weekFrom, day), [weekFrom, day]);
  const weekLoading = weekDaily.value === undefined && weekDaily.status !== 'error';
  // The day's sums (header, micros) come from `nutritionDaily`, like every other screen; the section headers sum
  // their own entries with the same core rules.
  const dayRow = daily.value?.find((item) => item.day === day);
  const completeness = dayRow?.completeness;

  const diary = settings.diary;
  const mode: DiaryMode = modeOverride ?? diary.mode;
  const sections = diary.sections;
  const energyUnit = settings.units.energy;
  const numbersLight = settings.wellbeing.numbersLight;
  const dayLabel = formatDayHeading(day, { today, style: 'long' });
  // The h1 uses the short form on phones, so it never clips next to its actions (390 px).
  const isDesktopLayout = useMediaQuery(DESKTOP_QUERY);
  const headingLabel = formatDayHeading(day, {
    today,
    style: isDesktopLayout ? 'long' : 'short',
  });

  const [isSelecting, setSelecting] = useState(false);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const [editing, setEditing] = useState<{
    readonly id: string;
    readonly opener: HTMLElement;
  } | null>(null);
  const [sheetOpen, setSheetOpen] = useState(false);
  const [microsOpen, setMicrosOpen] = useState(false);
  const [copyTarget, setCopyTarget] = useState<CopyTarget | null>(null);
  const [showRemaining, setShowRemaining] = useState<boolean | null>(null);

  const go = (href: string): void => {
    void navigate({ href });
  };
  const addPath = (sectionId: string | null, tab?: string): string => {
    const params = new URLSearchParams();
    if (sectionId) params.set('section', sectionId);
    if (tab) params.set('tab', tab);
    const query = params.toString();
    return `/food/${day}/add${query ? `?${query}` : ''}`;
  };
  const defaultSection = (): string | null =>
    mode === 'timeline' ? null : sectionAt(sections, Date.now());

  const setMode = (next: DiaryMode): void => {
    go(`/food/${day}?mode=${next}`);
  };

  const copyYesterday = async (sectionId?: string | null): Promise<void> => {
    const source = (yesterdayEntries ?? []).filter(
      (entry) => sectionId === undefined || entry.sectionId === sectionId,
    );
    const name = sectionId === undefined ? null : sectionName(sections, sectionId);
    if (source.length === 0) {
      pushToast({
        message: name
          ? `Nothing was logged in ${name} the day before.`
          : 'Nothing was logged the day before.',
        variant: 'neutral',
      });
      return;
    }
    await copyEntries(source, { day }, name ? `${name}, ${dayLabel}` : dayLabel);
  };

  useDiaryCommand((command) => {
    switch (command) {
      case 'toggleMode':
        setMode(mode === 'sections' ? 'timeline' : 'sections');
        return true;
      case 'copyYesterday':
        void copyYesterday();
        return true;
      case 'openMicros':
        setMicrosOpen(true);
        return true;
      default:
        return false;
    }
  });

  // A first derive that fails leaves no value and useDerived stops retrying, so hand it to DiaryErrorBoundary: its
  // Try again remounts the page, which derives again.
  if (daily.status === 'error' && dayRow === undefined) {
    throw new Error('Failed to derive daily nutrition');
  }

  const list = entries ?? [];
  const editingEntry = editing ? (list.find((entry) => entry.id === editing.id) ?? null) : null;
  const selected = list.filter((entry) => selectedIds.has(entry.id));

  const openEntry = (entry: DiaryEntryRecord, opener: HTMLElement): void => {
    setEditing({ id: entry.id, opener });
    setSheetOpen(true);
  };

  const removeEntry = (entry: DiaryEntryRecord): void => {
    const refocus = focusAfterDelete(entry.id);
    void deleteEntries([entry]).then(() => {
      window.setTimeout(refocus, 0);
    });
  };

  const onSectionAction = (group: EntryGroup, action: SectionAction): void => {
    if (action === 'copyYesterday') void copyYesterday(group.sectionId);
    else setCopyTarget({ kind: 'section', group });
  };

  const toggleSelecting = (): void => {
    setSelecting((value) => !value);
    setSelectedIds(new Set());
  };

  const remaining = showRemaining ?? diary.showRemaining;
  const energyTargetKcal = dayTargets?.targets.energyKcal ?? null;
  const targetsLoading = dayTargets === undefined;
  const bodyLoading = targetsLoading || dayRow === undefined || weekLoading;
  const targetsOff = dayTargets === null || targets.mode === 'off';
  const likelyHasWeekStrip = (entries?.length ?? 0) > 0 || (yesterdayEntries?.length ?? 0) > 0;
  const summarySkeletonHeight = targetsLoading
    ? 'min-h-[16.75rem]'
    : targetsOff
      ? likelyHasWeekStrip
        ? 'min-h-[16.75rem]'
        : 'min-h-[7.125rem]'
      : numbersLight
        ? likelyHasWeekStrip
          ? 'min-h-[22.125rem]'
          : 'min-h-[12.5rem]'
        : likelyHasWeekStrip
          ? 'min-h-[25.875rem] lg:min-h-[23.625rem]'
          : 'min-h-[16.25rem] lg:min-h-[14rem]';

  return (
    <div className="flex flex-col" data-testid="diary-page">
      <PageHeader
        sticky={isDesktopLayout}
        className={
          isDesktopLayout
            ? 'max-lg:static [@media(max-height:700px)]:static'
            : 'max-lg:static border-b border-line-subtle bg-surface px-4 pt-[calc(var(--space-3)+var(--safe-top))] pb-3 lg:px-6 lg:pt-5 lg:pb-4'
        }
        headingProps={{ 'data-diary-heading': '', tabIndex: -1 }}
        title={
          <>
            Food <span className="sr-only">diary, {headingLabel}</span>
          </>
        }
        status={
          isDesktopLayout ? undefined : (
            <div role="group" aria-label="Log food" className="flex items-center gap-1">
              <Button
                variant="ghost"
                size="sm"
                className="gap-0! px-2.5 @min-[21rem]:gap-2!"
                leadingIcon={<ScanBarcode aria-hidden="true" className="size-5" />}
                onPress={() => {
                  const sec = defaultSection();
                  go(`/food/${day}/scan${sec ? `?section=${encodeURIComponent(sec)}` : ''}`);
                }}
              >
                <span className="sr-only @min-[21rem]:not-sr-only">Scan</span>
              </Button>
              <Button
                variant="ghost"
                size="sm"
                className="gap-0! px-2.5 @min-[21rem]:gap-2!"
                leadingIcon={<Zap aria-hidden="true" className="size-5" />}
                onPress={() => {
                  go(addPath(defaultSection(), 'quick'));
                }}
              >
                <span className="sr-only @min-[21rem]:not-sr-only">Quick add</span>
              </Button>
              <Button
                variant="primary"
                size="sm"
                aria-label="Add food"
                className="gap-0! px-2.5 @min-[15rem]:gap-2! @min-[15rem]:px-3"
                leadingIcon={<Plus aria-hidden="true" className="size-5" />}
                onPress={() => {
                  go(addPath(defaultSection(), 'recent'));
                }}
              >
                {/* The name is "Add food"; the visible word "Add" starts it (WCAG 2.5.3) and hides below 15rem. */}
                <span className="sr-only @min-[15rem]:not-sr-only">Add</span>
              </Button>
            </div>
          )
        }
        statusHideOnDesktop
        actions={
          <>
            <span className="inline-flex min-w-0 [&_button]:min-h-[44px] [&_button]:gap-1 [&_button]:px-2 [&_button]:leading-none min-[380px]:[&_button]:whitespace-nowrap">
              <CompletenessPill day={day} completeness={completeness} />
            </span>
            <ActionMenu
              trigger={
                <IconButton aria-label="More actions for this day">
                  <Ellipsis aria-hidden="true" className="size-5" />
                </IconButton>
              }
              items={[
                {
                  id: 'copyYesterday',
                  label: 'Copy all of yesterday',
                  icon: <CalendarRange aria-hidden="true" className="size-4" />,
                },
                { id: 'copyTo', label: 'Copy to another day…', isDisabled: list.length === 0 },
                {
                  id: 'micros',
                  label: 'Micronutrients',
                  icon: <Microscope aria-hidden="true" className="size-4" />,
                },
              ]}
              onAction={(id) => {
                if (id === 'copyYesterday') void copyYesterday();
                else if (id === 'copyTo') setCopyTarget({ kind: 'day' });
                else setMicrosOpen(true);
              }}
            />
          </>
        }
        below={
          <DateStrip
            day={day}
            today={today}
            onChange={(next) => {
              go(modeOverride ? `/food/${next}?mode=${modeOverride}` : `/food/${next}`);
            }}
          />
        }
      />

      <div className="mx-auto flex w-full max-w-3xl flex-col gap-4 p-4 lg:p-6">
        {bodyLoading ? (
          <LoadingSkeleton
            lines={2}
            label="Loading this day's totals"
            className={`${summarySkeletonHeight} w-full`}
          />
        ) : (
          <>
            <div
              data-ui="card"
              className="rounded-[var(--radius-lg)] border border-line-subtle bg-surface-raised p-4 shadow-[var(--shadow-sm)]"
            >
              <MacroSummary
                totals={daySummary(dayRow)}
                targets={dayTargets?.targets ?? null}
                energyUnit={energyUnit}
                numbersLight={numbersLight}
                showRemaining={remaining}
                onShowRemainingChange={(next) => {
                  setShowRemaining(next);
                  void updateDiarySettings(settings, { showRemaining: next });
                }}
              />
            </div>
            <WeekStrip
              day={day}
              today={today}
              energyUnit={energyUnit}
              numbersLight={numbersLight}
              {...(modeOverride ? { modeOverride } : {})}
              onNavigate={go}
              dailyRows={weekDaily.value}
              targetRows={weekTargets}
              managed
            />

            <div className="flex flex-wrap items-center justify-between gap-2">
              <SegmentedControl<DiaryMode>
                aria-label="Diary view"
                options={[
                  { value: 'sections', label: 'Sections' },
                  { value: 'timeline', label: 'Timeline' },
                ]}
                value={mode}
                onChange={setMode}
              />
              <div className="flex flex-wrap items-center gap-1">
                <Button
                  variant="ghost"
                  size="sm"
                  leadingIcon={<Microscope aria-hidden="true" className="size-4" />}
                  onPress={() => {
                    setMicrosOpen(true);
                  }}
                >
                  Micronutrients
                </Button>
                {list.length > 0 ? (
                  <Button
                    variant="ghost"
                    size="sm"
                    leadingIcon={<ListChecks aria-hidden="true" className="size-4" />}
                    onPress={toggleSelecting}
                    aria-pressed={isSelecting}
                  >
                    {isSelecting ? 'Done' : 'Select'}
                  </Button>
                ) : null}
              </div>
            </div>

            {entries === undefined ? (
              <LoadingSkeleton
                lines={6}
                label="Loading this day"
                className="min-h-[15rem] w-full"
              />
            ) : list.length === 0 ? (
              <EmptyState
                title={
                  day === today
                    ? 'Nothing logged yet today'
                    : day === addDays(today, -1)
                      ? 'Nothing logged yesterday'
                      : `Nothing logged on ${formatDayHeading(day, { today, style: 'short' })}`
                }
                description={
                  numbersLight
                    ? 'Add a food, or quick add macros.'
                    : 'Add a food, or quick add calories and macros.'
                }
                action={
                  <div className="flex flex-wrap justify-center gap-2">
                    <Button
                      variant="primary"
                      leadingIcon={<Plus aria-hidden="true" className="size-4" />}
                      onPress={() => {
                        go(addPath(defaultSection()));
                      }}
                    >
                      Add food
                    </Button>
                    <Button
                      variant="secondary"
                      leadingIcon={<Zap aria-hidden="true" className="size-4" />}
                      onPress={() => {
                        go(addPath(defaultSection(), 'quick'));
                      }}
                    >
                      Quick add
                    </Button>
                    {yesterdayEntries && yesterdayEntries.length > 0 ? (
                      <Button
                        variant="ghost"
                        onPress={() => {
                          void copyYesterday();
                        }}
                      >
                        Copy all of yesterday
                      </Button>
                    ) : null}
                  </div>
                }
              />
            ) : (
              <EntryList
                day={day}
                entries={list}
                sections={sections}
                mode={mode}
                energyUnit={energyUnit}
                numbersLight={numbersLight}
                isSelecting={isSelecting}
                selectedIds={selectedIds}
                onToggleSelected={(id, isSelected) => {
                  setSelectedIds((current) => {
                    const next = new Set(current);
                    if (isSelected) next.add(id);
                    else next.delete(id);
                    return next;
                  });
                }}
                onOpenEntry={openEntry}
                onAddToSection={(sectionId) => {
                  go(addPath(sectionId ?? defaultSection()));
                }}
                onSectionAction={onSectionAction}
              />
            )}

            {entries === undefined ? (
              <div
                data-ui="card"
                className="rounded-[var(--radius-lg)] border border-line-subtle bg-surface-raised p-4 shadow-[var(--shadow-sm)]"
              >
                <LoadingSkeleton
                  lines={2}
                  label="Loading water"
                  className="min-h-[7.5rem] w-full"
                />
              </div>
            ) : (
              <WaterPanel
                day={day}
                today={today}
                logs={water}
                settings={settings}
                targetMl={targets.waterMl}
              />
            )}
          </>
        )}
      </div>

      {isSelecting ? (
        <BulkBar
          selected={selected}
          day={day}
          today={today}
          sections={sections}
          onDone={() => {
            setSelecting(false);
            setSelectedIds(new Set());
          }}
        />
      ) : null}

      <EntryEditSheet
        entry={editingEntry}
        isOpen={sheetOpen && editingEntry !== null}
        onOpenChange={setSheetOpen}
        opener={editing?.opener ?? null}
        sections={sections}
        today={today}
        energyUnit={energyUnit}
        numbersLight={numbersLight}
        onDelete={removeEntry}
        {...checkLabelSlots(editingEntry, day)}
      />

      <MicrosSheet
        isOpen={microsOpen}
        onOpenChange={setMicrosOpen}
        day={day}
        dayLabel={dayLabel}
        settings={settings}
        energyTargetKcal={energyTargetKcal}
      />

      <DayPickerDialog
        isOpen={copyTarget !== null}
        onOpenChange={(open) => {
          if (!open) setCopyTarget(null);
        }}
        title={
          copyTarget?.kind === 'section'
            ? `Copy ${copyTarget.group.name} to another day`
            : 'Copy this day to another day'
        }
        confirmLabel="Copy"
        day={day}
        today={today}
        {...(copyTarget?.kind === 'section' && mode === 'sections'
          ? { sections, initialSectionId: copyTarget.group.sectionId }
          : {})}
        onConfirm={(target) => {
          const source = copyTarget?.kind === 'section' ? copyTarget.group.entries : list;
          const label = formatDayHeading(target.day, { today, style: 'long' });
          setCopyTarget(null);
          void copyEntries(
            source,
            copyTarget?.kind === 'section'
              ? { day: target.day, sectionId: target.sectionId }
              : { day: target.day },
            copyTarget?.kind === 'section' && target.sectionId
              ? `${sectionName(sections, target.sectionId)}, ${label}`
              : label,
          );
        }}
      />
    </div>
  );
}

/** The layout of the screen open under the day (from its route's `staticData`), or null on the diary's own path. */
export function childLayoutOf(
  matches: readonly {
    readonly fullPath: string;
    readonly staticData?: { readonly foodLayout?: FoodChildLayout };
  }[],
): FoodChildLayout | null {
  const child = matches.find((match) => match.fullPath.startsWith('/food/$day/'));
  if (!child) return null;
  return child.staticData?.foodLayout ?? 'pane';
}

/**
 * The `/food/$day` route component: the diary, with a `pane` child (Add Food) beside it on desktop, or a `modal` child
 * over it. On iPhone a child takes the whole screen.
 */
export function DiaryRoute() {
  const params: { readonly day?: string } = useParams({ strict: false });
  // Parsed, never cast: the merged search still carries raw URL values for keys a parser leaves out (routes.tsx).
  const search = parseDiarySearch(useSearch({ strict: false }));
  const layout = useMatches({ select: childLayoutOf });
  const isDesktop = useMediaQuery(DESKTOP_QUERY);
  const day: Day = params.day ?? '';

  if (layout !== null && !isDesktop) return <Outlet />;
  const diary = (
    <DiaryErrorBoundary key={day}>
      <DiaryPage day={day} {...(search.mode ? { modeOverride: search.mode } : {})} />
    </DiaryErrorBoundary>
  );
  if (layout === 'modal') {
    return (
      <>
        {diary}
        <Outlet />
      </>
    );
  }
  const secondary = !isDesktop ? null : layout === null ? (
    <DiaryErrorBoundary
      key={`${day}-embedded-add`}
      title="Couldn't load Add Food"
      description="Your diary is safe on this device. Try again."
    >
      <Suspense
        fallback={
          <div className="p-4 lg:p-6">
            <LoadingSkeleton lines={6} label="Loading Add food" className="min-h-[240px] w-full" />
          </div>
        }
      >
        <EmbeddedAddFoodPage day={day} search={{ tab: 'recent' }} embedded />
      </Suspense>
    </DiaryErrorBoundary>
  ) : (
    <Outlet />
  );
  return (
    <SplitPane
      variant="main-inspector"
      className={isDesktop ? DESKTOP_SPLIT_CLASS : HIDDEN_SPLIT_CLASS}
      primary={diary}
      secondary={secondary}
    />
  );
}
