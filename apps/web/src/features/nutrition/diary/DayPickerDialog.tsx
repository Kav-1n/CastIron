/**
 * Picks a target day (and optionally a section) for "Copy to another day…", "Copy to…" and "Move". The days offered
 * are the two weeks around the viewed day, labelled the way the date strip labels them.
 */
import { useState } from 'react';
import { addDays, formatDayHeading, type Day } from '@/lib/dates';
import { Button } from '@/ui/Button';
import { ModalDialog } from '@/ui/Dialog';
import { Select } from '@/ui/Select';
import type { DiarySection } from '../data';

export const DAY_PICKER_RANGE = 14;

/** The days around `day` (excluding it unless `includeDay`), nearest first in date order. */
export function nearbyDays(day: Day, includeDay: boolean): Day[] {
  const out: Day[] = [];
  for (let offset = -DAY_PICKER_RANGE; offset <= DAY_PICKER_RANGE; offset += 1) {
    if (offset === 0 && !includeDay) continue;
    out.push(addDays(day, offset));
  }
  return out;
}

export interface DayPickerDialogProps {
  readonly isOpen: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
  readonly title: string;
  readonly confirmLabel: string;
  readonly day: Day;
  readonly today: Day;
  /** Offer the viewed day too (moving between sections of the same day). */
  readonly includeDay?: boolean;
  /** Ask for a section too; empty in timeline mode. */
  readonly sections?: readonly DiarySection[];
  readonly initialSectionId?: string | null;
  readonly opener?: HTMLElement | null;
  readonly onConfirm: (target: { readonly day: Day; readonly sectionId: string | null }) => void;
}

export function DayPickerDialog({
  isOpen,
  onOpenChange,
  title,
  confirmLabel,
  day,
  today,
  includeDay = false,
  sections = [],
  initialSectionId = null,
  opener = null,
  onConfirm,
}: DayPickerDialogProps) {
  const days = nearbyDays(day, includeDay);
  const defaultDay = includeDay ? day : addDays(day, 1);
  const [target, setTarget] = useState<Day>(defaultDay);
  const [section, setSection] = useState<string | null>(
    initialSectionId ?? sections[0]?.id ?? null,
  );
  return (
    <ModalDialog
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={title}
      opener={opener}
      footer={
        <>
          <Button
            variant="ghost"
            onPress={() => {
              onOpenChange(false);
            }}
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            onPress={() => {
              onConfirm({ day: target, sectionId: sections.length > 0 ? section : null });
            }}
          >
            {confirmLabel}
          </Button>
        </>
      }
    >
      <div className="flex flex-col gap-3">
        <Select
          label="Day"
          options={days.map((item) => ({
            id: item,
            label: formatDayHeading(item, { today, style: 'long' }),
          }))}
          selectedKey={target}
          onSelectionChange={setTarget}
        />
        {sections.length > 0 ? (
          <Select
            label="Section"
            options={sections.map((item) => ({ id: item.id, label: item.name }))}
            selectedKey={section}
            onSelectionChange={setSection}
          />
        ) : null}
      </div>
    </ModalDialog>
  );
}
