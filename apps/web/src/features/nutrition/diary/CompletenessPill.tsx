/**
 * Day completeness (NU-6). The pill says what Adaptive TDEE will assume about the day, and opens a small dialog to
 * confirm or override it. "Looks incomplete · Confirm?" is a question, never a judgement.
 */
import { useState } from 'react';
import { CircleCheck, CircleDashed, CircleHelp } from 'lucide-react';
import { Button } from '@/ui/Button';
import { ModalDialog } from '@/ui/Dialog';
import { Radio, RadioGroup } from '@/ui/RadioGroup';
import { setDayStatus } from '../data';

export interface DayCompleteness {
  readonly auto: 'unlogged' | 'complete' | 'incomplete';
  readonly manual: boolean | null;
  readonly effective: 'unlogged' | 'complete' | 'incomplete';
}

export const COMPLETENESS_TOOLTIP =
  "Used by Adaptive TDEE so partial days don't skew your expenditure estimate.";

export type PillState = 'complete' | 'markedIncomplete' | 'looksIncomplete';

export const PILL_TEXT: Readonly<Record<PillState, string>> = {
  complete: 'Day complete',
  markedIncomplete: 'Marked incomplete',
  looksIncomplete: 'Looks incomplete · Confirm?',
};

/** The pill for a day, or null for a day with nothing logged. */
export function pillState(completeness: DayCompleteness | undefined): PillState | null {
  if (!completeness || completeness.effective === 'unlogged') return null;
  if (completeness.manual === false) return 'markedIncomplete';
  if (completeness.effective === 'complete') return 'complete';
  return 'looksIncomplete';
}

type Choice = 'auto' | 'complete' | 'incomplete';

function choiceOf(manual: boolean | null): Choice {
  if (manual === true) return 'complete';
  if (manual === false) return 'incomplete';
  return 'auto';
}

const ICON = {
  complete: CircleCheck,
  markedIncomplete: CircleDashed,
  looksIncomplete: CircleHelp,
} as const;

export function CompletenessPill({
  day,
  completeness,
}: {
  readonly day: string;
  readonly completeness: DayCompleteness | undefined;
}) {
  const [isOpen, setOpen] = useState(false);
  const [choice, setChoice] = useState<Choice>('auto');
  const [opener, setOpener] = useState<HTMLElement | null>(null);
  const state = pillState(completeness);
  if (state === null || !completeness) return null;
  const Icon = ICON[state];

  const save = async (): Promise<void> => {
    const value = choice === 'auto' ? null : choice === 'complete';
    if (await setDayStatus(day, value)) setOpen(false);
  };

  return (
    <>
      <button
        type="button"
        data-testid="completeness-pill"
        data-state={state}
        title={COMPLETENESS_TOOLTIP}
        onClick={(event) => {
          setOpener(event.currentTarget);
          setChoice(choiceOf(completeness.manual));
          setOpen(true);
        }}
        className="inline-flex min-h-11 items-center gap-1.5 rounded-[var(--radius-full)] border border-line-subtle bg-surface-raised px-3 text-[length:var(--text-sm)] font-medium text-fg hover:bg-surface-interactive focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
      >
        <Icon aria-hidden="true" className="size-4 text-fg-muted" />
        {PILL_TEXT[state]}
      </button>
      <ModalDialog
        isOpen={isOpen}
        onOpenChange={setOpen}
        title="Is this day complete?"
        description={COMPLETENESS_TOOLTIP}
        opener={opener}
        footer={
          <>
            <Button
              variant="ghost"
              onPress={() => {
                setOpen(false);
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
              Save
            </Button>
          </>
        }
      >
        <RadioGroup
          label="This day is"
          value={choice}
          onChange={(value) => {
            setChoice(value as Choice);
          }}
        >
          <Radio value="complete">Complete: I logged everything I ate</Radio>
          <Radio value="incomplete">Incomplete: leave it out of the estimate</Radio>
          <Radio
            value="auto"
            description={
              completeness.auto === 'complete'
                ? 'Castiron currently counts this day as complete.'
                : 'Castiron currently counts this day as incomplete.'
            }
          >
            Decide automatically
          </Radio>
        </RadioGroup>
      </ModalDialog>
    </>
  );
}
