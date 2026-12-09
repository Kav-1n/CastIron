/**
 * The paste step (`content.md` §5.6): the user's own AI answer goes into a box and `Find foods` reads it with core's
 * extractor. The answer is only ever shown as text and is never stored, logged or put in a message.
 */
import { useRef, useState } from 'react';
import {
  decimalSeparatorFor,
  extractAssistantFoodLines,
  type AssistantReplyResult,
} from '@castiron/core/text';
import { Button } from '@/ui/Button';
import { TextAreaField } from '@/ui/TextField';
import { announcePolite } from '@/ui/Toast';
import {
  ANSWER_PROBLEMS,
  CLIPBOARD_EMPTY,
  DESCRIBE_INSTEAD,
  FIND_FOODS,
  PASTE_BLOCKED,
  PASTE_BLOCKED_TOUCH,
  PASTE_BUTTON,
  PASTE_HEADING,
  PASTE_HELP,
  PASTE_LABEL,
  type AnswerProblem,
} from './copy';
import { probeCoarsePointer } from './flow';
import { StepSection } from './StepSection';

export type FoundAnswer = Extract<AssistantReplyResult, { ok: true }>;

/**
 * Apple platforms get `⌘ Enter`, the others `Ctrl Enter`. The same test as `isMacPlatform()` in `app/commands.tsx`
 * (features may import only types from `app/`): the page's only platform check, and it decides only this hint.
 */
function shortcutHint(): string {
  const platform =
    typeof navigator === 'undefined' ? '' : navigator.platform || navigator.userAgent || '';
  return /Mac|iPhone|iPad|iPod/i.test(platform) ? '⌘ Enter' : 'Ctrl Enter';
}

export interface PasteStepProps {
  readonly index: number;
  readonly total: number;
  /** True when `Find foods` is the single primary CTA on the page (Q3-2-15). */
  readonly isPrimary?: boolean;
  /** The number locale (decimal separator of the answer's amounts); the runtime default when unset. */
  readonly locale?: string | undefined;
  /** A successful read: the whole review is replaced. */
  readonly onFound: (answer: FoundAnswer) => void;
  /** `Describe instead`: the user types the meal in Multi-Add. */
  readonly onDescribe: () => void;
}

export function PasteStep({
  index,
  total,
  isPrimary = true,
  locale,
  onFound,
  onDescribe,
}: PasteStepProps) {
  const [text, setText] = useState('');
  const [problem, setProblem] = useState<AnswerProblem | null>(null);
  const [hint, setHint] = useState<string | null>(null);
  const host = useRef<HTMLDivElement | null>(null);

  const focusBox = (): void => {
    host.current?.querySelector('textarea')?.focus();
  };

  const find = (answer: string): void => {
    const result = extractAssistantFoodLines(answer, {
      decimalSeparator: decimalSeparatorFor(locale),
    });
    if (!result.ok) {
      setHint(null);
      setProblem(result.error);
      focusBox();
      return;
    }
    setProblem(null);
    setHint(null);
    onFound(result);
  };

  const blocked = (message: string): void => {
    setProblem(null);
    setHint(message);
    announcePolite(message);
    focusBox();
  };

  const paste = (): void => {
    setProblem(null);
    setHint(null);
    let reading: Promise<string>;
    try {
      const clipboard = navigator.clipboard as Clipboard | undefined;
      reading =
        typeof clipboard?.readText === 'function'
          ? clipboard.readText()
          : Promise.reject(new Error('no clipboard'));
    } catch (error) {
      reading = Promise.reject(error instanceof Error ? error : new Error('paste failed'));
    }
    void reading.then(
      (value) => {
        if (value.trim() === '') {
          blocked(CLIPBOARD_EMPTY);
          return;
        }
        setText(value);
        find(value);
      },
      () => {
        blocked(probeCoarsePointer() ? PASTE_BLOCKED_TOUCH : PASTE_BLOCKED);
      },
    );
  };

  const message = problem === null ? undefined : ANSWER_PROBLEMS[problem];

  return (
    <StepSection index={index} total={total} title={PASTE_HEADING}>
      <div ref={host}>
        <TextAreaField
          label={PASTE_LABEL}
          description={PASTE_HELP}
          rows={6}
          value={text}
          {...(message === undefined ? {} : { errorMessage: message })}
          onChange={(value) => {
            setText(value);
            setProblem(null);
            setHint(null);
          }}
          onKeyDown={(event) => {
            if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
              event.preventDefault();
              find(text);
            }
          }}
        />
      </div>
      {hint === null ? null : (
        <p className="m-0 text-[length:var(--text-sm)] text-fg-muted" data-ask-ai-hint>
          {hint}
        </p>
      )}
      <div className="flex flex-wrap items-center gap-2">
        <Button variant="secondary" onPress={paste}>
          {PASTE_BUTTON}
        </Button>
        <Button
          variant={isPrimary ? 'primary' : 'secondary'}
          onPress={() => {
            find(text);
          }}
        >
          {FIND_FOODS}
        </Button>
        <kbd
          aria-hidden="true"
          className="hidden rounded-[var(--radius-sm)] border border-line-subtle bg-surface-sunken px-2 py-1 font-sans text-[length:var(--text-xs)] text-fg-muted lg:inline-block"
        >
          {shortcutHint()}
        </kbd>
        {problem === 'noFoods' ? (
          <Button variant="ghost" onPress={onDescribe}>
            {DESCRIBE_INSTEAD}
          </Button>
        ) : null}
      </div>
    </StepSection>
  );
}
