/**
 * The bulk bar for multi-select (NU-8): "3 selected · [Copy to…] [Move] [Save as meal] [Delete]". Every action is one
 * write with one Undo (Save as meal is a new record, so it needs none). Save as meal is disabled with the reason when
 * the selection can't become one saved meal.
 */
import { useState } from 'react';
import { Copy, MoveRight, Save, Trash2, X } from 'lucide-react';
import type { DiaryEntry } from '@castiron/core/schema';
import { formatDayHeading, type Day } from '@/lib/dates';
import { Button, IconButton } from '@/ui/Button';
import { ModalDialog } from '@/ui/Dialog';
import { TextField } from '@/ui/TextField';
import {
  SAVE_MEAL_PROBLEM_TEXT,
  copyEntries,
  deleteEntries,
  moveEntries,
  saveMeal,
  saveMealProblem,
  sectionName,
  type DiarySection,
} from '../data';
import { formatNumber } from '@/lib/format';
import { DayPickerDialog } from './DayPickerDialog';

export const MEAL_NAME_MAX = 200;

type Dialog = 'copy' | 'move' | 'save' | null;

export interface BulkBarProps {
  readonly selected: readonly DiaryEntry[];
  readonly day: Day;
  readonly today: Day;
  readonly sections: readonly DiarySection[];
  readonly onDone: () => void;
}

function whereText(
  target: { day: Day; sectionId: string | null },
  sections: readonly DiarySection[],
  today: Day,
) {
  const dayText = formatDayHeading(target.day, { today });
  return target.sectionId ? `${sectionName(sections, target.sectionId)}, ${dayText}` : dayText;
}

export function BulkBar({ selected, day, today, sections, onDone }: BulkBarProps) {
  const [dialog, setDialog] = useState<Dialog>(null);
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  const [name, setName] = useState('');
  const [nameError, setNameError] = useState<string | null>(null);
  const problem = saveMealProblem(selected);
  const count = selected.length;
  const problemId = 'bulk-save-problem';

  const open = (next: Dialog) => (event: { target: EventTarget }) => {
    setOpener(event.target as HTMLElement);
    setDialog(next);
  };

  const commonSection = (): string | null => {
    const ids = new Set(selected.map((entry) => entry.sectionId));
    return ids.size === 1 ? (selected[0]?.sectionId ?? null) : null;
  };

  const save = async (): Promise<void> => {
    const trimmed = name.trim();
    if (trimmed === '') {
      setNameError('Give the meal a name.');
      return;
    }
    if (trimmed.length > MEAL_NAME_MAX) {
      setNameError('Keep the name under 200 characters.');
      return;
    }
    if (await saveMeal(trimmed, selected, commonSection())) {
      setDialog(null);
      setName('');
      onDone();
    }
  };

  return (
    <div
      role="region"
      aria-label="Selected foods"
      data-testid="bulk-bar"
      className="sticky bottom-[calc(var(--tabbar-h)+var(--safe-bottom)+0.5rem)] z-[var(--z-sticky)] mx-2 flex flex-wrap items-center gap-2 rounded-[var(--radius-lg)] border border-line bg-surface-raised p-2 shadow-[var(--shadow-md)] lg:bottom-4 lg:mx-4"
    >
      <span className="px-2 font-medium text-fg" aria-live="polite">
        {`${formatNumber(count)} selected`}
      </span>
      <div className="ml-auto flex flex-wrap items-center gap-1">
        <Button
          variant="ghost"
          leadingIcon={<Copy aria-hidden="true" className="size-4" />}
          onPress={open('copy')}
        >
          Copy to…
        </Button>
        <Button
          variant="ghost"
          leadingIcon={<MoveRight aria-hidden="true" className="size-4" />}
          onPress={open('move')}
        >
          Move
        </Button>
        <Button
          variant="ghost"
          leadingIcon={<Save aria-hidden="true" className="size-4" />}
          isDisabled={problem !== null}
          {...(problem ? { 'aria-describedby': problemId } : {})}
          onPress={open('save')}
        >
          Save as meal
        </Button>
        <Button
          variant="ghost"
          leadingIcon={<Trash2 aria-hidden="true" className="size-4" />}
          onPress={() => {
            void deleteEntries(selected).then((ok) => {
              if (ok) onDone();
            });
          }}
        >
          Delete
        </Button>
        <IconButton aria-label="Clear selection" onPress={onDone}>
          <X aria-hidden="true" className="size-5" />
        </IconButton>
      </div>
      {problem ? (
        <p id={problemId} className="w-full px-2 text-[length:var(--text-sm)] text-fg-muted">
          {SAVE_MEAL_PROBLEM_TEXT[problem]}
        </p>
      ) : null}
      <DayPickerDialog
        isOpen={dialog === 'copy'}
        onOpenChange={(isOpen) => {
          if (!isOpen) setDialog(null);
        }}
        title={`Copy ${formatNumber(count)} ${count === 1 ? 'food' : 'foods'} to…`}
        confirmLabel="Copy"
        day={day}
        today={today}
        includeDay
        sections={sections}
        initialSectionId={commonSection()}
        opener={opener}
        onConfirm={(target) => {
          void copyEntries(selected, target, whereText(target, sections, today)).then((ids) => {
            if (ids) {
              setDialog(null);
              onDone();
            }
          });
        }}
      />
      <DayPickerDialog
        isOpen={dialog === 'move'}
        onOpenChange={(isOpen) => {
          if (!isOpen) setDialog(null);
        }}
        title={`Move ${formatNumber(count)} ${count === 1 ? 'food' : 'foods'}`}
        confirmLabel="Move"
        day={day}
        today={today}
        includeDay
        sections={sections}
        initialSectionId={commonSection()}
        opener={opener}
        onConfirm={(target) => {
          void moveEntries(selected, target, whereText(target, sections, today)).then((ok) => {
            if (ok) {
              setDialog(null);
              onDone();
            }
          });
        }}
      />
      <ModalDialog
        isOpen={dialog === 'save'}
        onOpenChange={(isOpen) => {
          if (!isOpen) setDialog(null);
        }}
        title="Save as meal"
        description={`${formatNumber(count)} ${count === 1 ? 'food' : 'foods'}, saved with their amounts. Log them again in one tap from Add food → Mine.`}
        opener={opener}
        footer={
          <>
            <Button
              variant="ghost"
              onPress={() => {
                setDialog(null);
              }}
            >
              Cancel
            </Button>
            <Button
              variant="primary"
              onPress={() => {
                void save();
              }}
            >
              Save meal
            </Button>
          </>
        }
      >
        <form
          onSubmit={(event) => {
            event.preventDefault();
            void save();
          }}
        >
          <TextField
            label="Meal name"
            autoFocus
            value={name}
            onChange={(value) => {
              setName(value);
              setNameError(null);
            }}
            isInvalid={nameError !== null}
            {...(nameError ? { errorMessage: nameError } : {})}
          />
        </form>
      </ModalDialog>
    </div>
  );
}
