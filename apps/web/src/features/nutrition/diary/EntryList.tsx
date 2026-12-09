/**
 * The diary's entries (NU-1): grouped by the user's sections, or one list by time (timeline). Each row opens the
 * edit sheet; in select mode (NU-8) each row carries a checkbox. Every section is shown even when empty, so an empty
 * Breakfast reads as "nothing yet" with its own Add button rather than as missing.
 */
import { Button as AriaButton } from 'react-aria-components/Button';
import { Ellipsis, Plus } from 'lucide-react';
import type { EnergyUnit } from '@castiron/core/schema';
import { formatTimeOfDay, type Day } from '@/lib/dates';
import { Button, IconButton } from '@/ui/Button';
import { ActionMenu } from '@/ui/Menu';
import { Checkbox } from '@/ui/Switch';
import type { DiaryEntryRecord, DiarySection } from '../data';
import { EntryBadges, entryBadgeKinds } from '../components/EntryBadges';
import { NoBreakUnits } from '../components/NoBreakUnits';
import {
  amountText,
  entryEnergy,
  foodCount,
  macroLine,
  sumNutrient,
  sumText,
  summarize,
  type NutrientSum,
} from '../format';
import type { DiaryMode } from '../routes';

/** The group key for entries whose section no longer exists (removed in Settings) or that have none. */
export const OTHER_SECTION_KEY = 'other';
export const OTHER_SECTION_NAME = 'Other';

export interface EntryGroup {
  readonly key: string;
  readonly sectionId: string | null;
  readonly name: string;
  readonly entries: readonly DiaryEntryRecord[];
}

function byTime(a: DiaryEntryRecord, b: DiaryEntryRecord): number {
  return a.loggedAt - b.loggedAt || a.id.localeCompare(b.id);
}

/**
 * Entries grouped by section in the user's section order, each group sorted by time. Entries whose section was
 * removed go to a trailing "Other" group, shown only when it has entries.
 */
export function groupEntries(
  entries: readonly DiaryEntryRecord[],
  sections: readonly DiarySection[],
): EntryGroup[] {
  const known = new Set(sections.map((section) => section.id));
  const groups: EntryGroup[] = sections.map((section) => ({
    key: section.id,
    sectionId: section.id,
    name: section.name,
    entries: entries.filter((entry) => entry.sectionId === section.id).sort(byTime),
  }));
  const other = entries
    .filter((entry) => entry.sectionId === null || !known.has(entry.sectionId))
    .sort(byTime);
  if (other.length > 0) {
    groups.push({
      key: OTHER_SECTION_KEY,
      sectionId: null,
      name: OTHER_SECTION_NAME,
      entries: other,
    });
  }
  return groups;
}

/** All entries by time (timeline mode). */
export function timelineEntries(entries: readonly DiaryEntryRecord[]): DiaryEntryRecord[] {
  return [...entries].sort(byTime);
}

export type SectionAction = 'copyYesterday' | 'copyTo';

export interface EntryListProps {
  readonly day: Day;
  readonly entries: readonly DiaryEntryRecord[];
  readonly sections: readonly DiarySection[];
  readonly mode: DiaryMode;
  readonly energyUnit: EnergyUnit;
  readonly numbersLight: boolean;
  readonly isSelecting: boolean;
  readonly selectedIds: ReadonlySet<string>;
  readonly onToggleSelected: (id: string, isSelected: boolean) => void;
  readonly onOpenEntry: (entry: DiaryEntryRecord, opener: HTMLElement) => void;
  readonly onAddToSection: (sectionId: string | null) => void;
  readonly onSectionAction: (group: EntryGroup, action: SectionAction) => void;
}

/** A section's header total: its energy, or in numbers-light its macro subtotals ("P 26 g · C 37 g · F 3 g"). */
function sectionTotal(
  entries: readonly DiaryEntryRecord[],
  energyUnit: EnergyUnit,
  numbersLight: boolean,
): string {
  if (entries.length === 0) return '';
  if (numbersLight) {
    const sums = summarize(entries);
    const known = (sum: NutrientSum): number | undefined => (sum.known > 0 ? sum.sum : undefined);
    const line = macroLine({
      proteinG: known(sums.proteinG),
      carbsG: known(sums.carbsG),
      fatG: known(sums.fatG),
    });
    return line !== '' ? line : foodCount(entries.length);
  }
  return sumText('energyKcal', sumNutrient(entries, 'energyKcal'), energyUnit);
}

interface EntryRowProps {
  readonly entry: DiaryEntryRecord;
  readonly groupKey: string;
  readonly showTime: boolean;
  readonly energyUnit: EnergyUnit;
  readonly numbersLight: boolean;
  readonly isSelecting: boolean;
  readonly isSelected: boolean;
  readonly onToggleSelected: (id: string, isSelected: boolean) => void;
  readonly onOpenEntry: (entry: DiaryEntryRecord, opener: HTMLElement) => void;
}

function EntryRow({
  entry,
  groupKey,
  showTime,
  energyUnit,
  numbersLight,
  isSelecting,
  isSelected,
  onToggleSelected,
  onOpenEntry,
}: EntryRowProps) {
  const kinds = entryBadgeKinds(entry.flags);
  const amount = amountText(entry);
  const time = formatTimeOfDay(entry.loggedAt);
  const energy = numbersLight ? null : entryEnergy(entry, energyUnit);
  const entryMacros = macroLine(entry.totals, true);
  const macros = numbersLight ? entryMacros : '';
  const detail = [amount, showTime ? time : '', !numbersLight ? entryMacros : ''].filter(
    (part) => part !== '',
  );
  // The row's name is its visible text (WCAG 2.5.3 label in name), led by a hidden verb; separators are hidden.
  const verb = isSelecting ? (isSelected ? 'Deselect' : 'Select') : 'Edit';

  return (
    <li data-entry-row={entry.id} data-section={groupKey} className="flex items-center gap-2">
      {isSelecting ? (
        <Checkbox
          isSelected={isSelected}
          onChange={(selected) => {
            onToggleSelected(entry.id, selected);
          }}
          className="shrink-0"
        >
          <span className="sr-only">{`Select ${entry.name}`}</span>
        </Checkbox>
      ) : null}
      <AriaButton
        onPress={(event) => {
          if (isSelecting) onToggleSelected(entry.id, !isSelected);
          else onOpenEntry(entry, event.target as HTMLElement);
        }}
        className="flex min-h-11 min-w-0 flex-1 flex-wrap cursor-default items-center justify-between gap-x-3 gap-y-1 rounded-[var(--radius-md)] px-2 py-2 text-left data-[hovered]:bg-surface-interactive data-[pressed]:bg-surface-selected"
      >
        <span className="flex min-w-[min(100%,140px)] flex-1 flex-col gap-0.5">
          <span className="flex min-w-0 flex-wrap items-center gap-1.5">
            <span className="line-clamp-2 break-words text-[length:var(--text-base)] text-fg">
              <span className="sr-only">{verb}</span> {entry.name}
            </span>
            <EntryBadges kinds={kinds} />
          </span>
          {detail.length > 0 ? (
            <span className="text-[length:var(--text-sm)] text-fg-muted">
              {detail.map((part, index) => (
                <span key={part}>
                  {index > 0 ? <span aria-hidden="true">{' · '}</span> : null}
                  {index > 0 ? <span className="sr-only">,</span> : null}
                  {index > 0 ? ' ' : null}
                  <NoBreakUnits text={part} />
                </span>
              ))}
            </span>
          ) : null}
        </span>
        <span className="flex shrink-0 flex-col items-end gap-0.5">
          {energy ? (
            <span className="text-[length:var(--text-sm)] font-medium tabular-nums text-fg">
              <NoBreakUnits text={energy.text} />
            </span>
          ) : null}
          {energy?.marker ? (
            <span className="text-[length:var(--text-xs)] text-fg-tertiary">{energy.marker}</span>
          ) : null}
          {macros !== '' ? (
            <span className="text-[length:var(--text-sm)] tabular-nums text-fg-muted">
              <NoBreakUnits text={macros} />
            </span>
          ) : null}
        </span>
      </AriaButton>
    </li>
  );
}

export function EntryList({
  day,
  entries,
  sections,
  mode,
  energyUnit,
  numbersLight,
  isSelecting,
  selectedIds,
  onToggleSelected,
  onOpenEntry,
  onAddToSection,
  onSectionAction,
}: EntryListProps) {
  const rowProps = { energyUnit, numbersLight, isSelecting, onToggleSelected, onOpenEntry };

  if (mode === 'timeline') {
    const list = timelineEntries(entries);
    return (
      <section
        aria-labelledby={`timeline-${day}`}
        data-ui="card"
        className="flex flex-col gap-1 rounded-[var(--radius-lg)] border border-line-subtle bg-surface-raised p-4 shadow-[var(--shadow-sm)]"
        data-testid="diary-timeline"
      >
        <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          <h2
            id={`timeline-${day}`}
            tabIndex={-1}
            data-section-heading="timeline"
            className="flex min-w-0 flex-wrap items-baseline gap-x-2 break-words text-[length:var(--text-base)] font-semibold text-fg outline-none"
          >
            <span>By time</span>
            <span className="font-normal tabular-nums text-fg-muted">
              <NoBreakUnits text={sectionTotal(list, energyUnit, numbersLight)} />
            </span>
          </h2>
          <IconButton
            aria-label="Add food"
            onPress={() => {
              onAddToSection(null);
            }}
          >
            <Plus aria-hidden="true" className="size-5" />
          </IconButton>
        </div>
        <ul className="flex flex-col">
          {list.map((entry) => (
            <EntryRow
              key={entry.id}
              entry={entry}
              groupKey="timeline"
              showTime
              isSelected={selectedIds.has(entry.id)}
              {...rowProps}
            />
          ))}
        </ul>
      </section>
    );
  }

  const groups = groupEntries(entries, sections);
  return (
    <div className="flex flex-col gap-4">
      {groups.map((group) => {
        const headingId = `section-${day}-${group.key}`;
        const total = sectionTotal(group.entries, energyUnit, numbersLight);
        const isOther = group.key === OTHER_SECTION_KEY;
        return (
          <section
            key={group.key}
            aria-labelledby={headingId}
            data-ui="card"
            className="flex flex-col gap-1 rounded-[var(--radius-lg)] border border-line-subtle bg-surface-raised p-4 shadow-[var(--shadow-sm)]"
            data-diary-section={group.key}
          >
            <div className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1 border-b border-line-subtle pb-1">
              <h2
                id={headingId}
                tabIndex={-1}
                data-section-heading={group.key}
                className="flex min-w-0 flex-wrap items-baseline gap-x-2 break-words text-[length:var(--text-base)] font-semibold text-fg outline-none"
              >
                <span>{group.name}</span>
                {total !== '' ? (
                  <span className="font-normal tabular-nums text-fg-muted">
                    <span className="sr-only">, total </span>
                    <NoBreakUnits text={total} />
                  </span>
                ) : null}
              </h2>
              <div className="flex shrink-0 items-center gap-1">
                {isOther ? null : (
                  <IconButton
                    aria-label={`Add food to ${group.name}`}
                    onPress={() => {
                      onAddToSection(group.sectionId);
                    }}
                  >
                    <Plus aria-hidden="true" className="size-5" />
                  </IconButton>
                )}
                <ActionMenu
                  trigger={
                    <IconButton aria-label={`More actions for ${group.name}`}>
                      <Ellipsis aria-hidden="true" className="size-5" />
                    </IconButton>
                  }
                  items={[
                    ...(isOther
                      ? []
                      : [{ id: 'copyYesterday', label: `Copy yesterday's ${group.name}` }]),
                    {
                      id: 'copyTo',
                      label: `Copy ${group.name} to another day…`,
                      isDisabled: group.entries.length === 0,
                    },
                  ]}
                  onAction={(id) => {
                    onSectionAction(group, id as SectionAction);
                  }}
                />
              </div>
            </div>
            {group.entries.length === 0 ? (
              <div className="flex flex-wrap items-center justify-between gap-2 px-2 py-2">
                <p className="m-0 text-[length:var(--text-sm)] text-fg-tertiary">
                  Nothing logged yet
                </p>
                {isOther ? null : (
                  <div className="flex flex-wrap items-center gap-1">
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Log food to ${group.name}`}
                      onPress={() => {
                        onAddToSection(group.sectionId);
                      }}
                    >
                      Log food
                    </Button>
                    <Button
                      variant="ghost"
                      size="sm"
                      aria-label={`Copy yesterday's ${group.name}`}
                      onPress={() => {
                        onSectionAction(group, 'copyYesterday');
                      }}
                    >
                      Copy yesterday
                    </Button>
                  </div>
                )}
              </div>
            ) : (
              <ul className="flex flex-col">
                {group.entries.map((entry) => (
                  <EntryRow
                    key={entry.id}
                    entry={entry}
                    groupKey={group.key}
                    showTime={false}
                    isSelected={selectedIds.has(entry.id)}
                    {...rowProps}
                  />
                ))}
              </ul>
            )}
          </section>
        );
      })}
    </div>
  );
}
