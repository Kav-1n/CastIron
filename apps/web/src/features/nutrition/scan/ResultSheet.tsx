/**
 * A found barcode (B5b-1 deliverables 4 and 5): B5a's serving picker for the looked-up food, with the "Check the label"
 * warning when its numbers look implausible, the ODbL line for an Open Food Facts food and a note for a discontinued
 * product. Logging is one write (`logEntries`, with `flags.checkLabel` when warned) and one Undo toast.
 */
import { useEffect, useRef, useState } from 'react';
import { defaultServing } from '@castiron/core/nutrition';
import { useSettings } from '@/db';
import { formatDayHeading, type Day } from '@/lib/dates';
import { announcePolite } from '@/ui/Toast';
import { ServingPicker } from '../add/ServingPicker';
import { logEntries, sectionAt, sectionName, shiftToDay, type DiarySection } from '../data';
import { useCurrentDay } from '../useCurrentDay';
import { CheckLabelBanner } from './CheckLabelBanner';
import { DISCONTINUED_TEXT, ODBL_LINE, foundAnnouncement } from './copy';
import type { FoundFood } from './lookup';

export interface ResultSheetProps {
  readonly found: FoundFood;
  readonly day: Day;
  /** The `?section=` the scanner was opened for. */
  readonly section: string | undefined;
  readonly headingLevel: 2 | 3;
  /** Where "Fix → save as my food" returns to when this page's address isn't a safe `returnTo`. */
  readonly fallbackReturnTo: string;
  /** The entry was logged. */
  readonly onLogged: () => void;
  /** The user backed out of the picker. */
  readonly onCancel: () => void;
}

export function ResultSheet({
  found,
  day,
  section,
  headingLevel,
  fallbackReturnTo,
  onLogged,
  onCancel,
}: ResultSheetProps) {
  const settings = useSettings();
  const today = useCurrentDay();
  const sections: readonly DiarySection[] = settings.diary.sections;
  const askedSection = section && sections.some((s) => s.id === section) ? section : null;
  const timeline = settings.diary.mode === 'timeline' && askedSection === null;
  // The section for the time of day is fixed when the picker opens, like Add food's.
  const [sectionNow] = useState<string | null>(() => sectionAt(sections, Date.now()));
  const sectionId: string | null = askedSection ?? (timeline ? null : sectionNow);
  const dayLabel = formatDayHeading(day, { today, style: 'long' });
  const toastWhere = (id: string | null): string =>
    day === today ? sectionName(sections, id) : `${sectionName(sections, id)}, ${dayLabel}`;

  const [pending, setPending] = useState(false);
  const host = useRef<HTMLDivElement | null>(null);
  const { food } = found;

  // The picker has no focusable heading of its own: the food's name takes focus when it appears, and is announced.
  useEffect(() => {
    const heading = host.current?.querySelector<HTMLElement>('h2, h3');
    if (heading) {
      heading.tabIndex = -1;
      heading.focus();
    }
    announcePolite(foundAnnouncement(food.name, food.brand));
  }, [food.name, food.brand]);

  const initial = defaultServing(food, null);

  const banner =
    found.checkLabel || found.discontinued || food.source === 'off' ? (
      <div className="flex flex-col gap-2">
        {found.checkLabel ? (
          <CheckLabelBanner
            food={food}
            barcode={found.gtin14}
            fallbackReturnTo={fallbackReturnTo}
          />
        ) : null}
        {found.discontinued ? (
          <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">{DISCONTINUED_TEXT}</p>
        ) : null}
        {food.source === 'off' ? (
          <p className="m-0 text-[length:var(--text-xs)] text-fg-muted">{ODBL_LINE}</p>
        ) : null}
      </div>
    ) : undefined;

  return (
    <div ref={host} data-testid="scan-result">
      <ServingPicker
        food={food}
        initial={initial}
        sections={timeline ? [] : sections}
        sectionId={sectionId}
        energyUnit={settings.units.energy}
        numbersLight={settings.wellbeing.numbersLight}
        isPending={pending}
        headingLevel={headingLevel}
        {...(banner ? { banner } : {})}
        onCancel={onCancel}
        onSubmit={(snapshot, id) => {
          setPending(true);
          void logEntries(
            [
              {
                snapshot,
                placement: {
                  day,
                  sectionId: id,
                  loggedAt: day === today ? Date.now() : shiftToDay(Date.now(), day),
                  ...(found.checkLabel ? { flags: { checkLabel: true } } : {}),
                },
              },
            ],
            toastWhere(id),
          )
            .then((ids) => {
              if (ids !== null) onLogged();
            })
            .finally(() => {
              setPending(false);
            });
        }}
      />
    </div>
  );
}
