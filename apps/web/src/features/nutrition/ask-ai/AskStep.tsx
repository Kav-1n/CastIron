/**
 * The ask step(s) (`content.md` §5.5): share flow, copy-photo flow and basic flow. The photo and the prompt leave
 * Castiron only through the user's own taps: the clipboard, the share sheet or a download. No request is made here.
 *
 * Each handler starts every browser call synchronously, inside the tap: Safari lets the clipboard write and `share()`
 * proceed only while the tap's user activation is alive.
 */
import { useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, ExternalLink } from 'lucide-react';
import { ASK_AI_PROMPT } from '@castiron/core/text';
import { Button } from '@/ui/Button';
import { announceAssertive, announcePolite } from '@/ui/Toast';
import {
  ASK_BASIC_HINT,
  ASK_CHOOSE_FIRST,
  ASK_COPY_PHOTO,
  ASK_COPY_PHOTO_HEADING,
  ASK_COPY_PROMPT,
  ASK_COPY_PROMPT_HEADING,
  ASK_HEADING,
  ASK_LINK_SUFFIX,
  ASK_OPEN,
  ASK_PASTE_PHOTO_INTO,
  ASK_PASTE_PROMPT_WITH,
  ASK_SAVE_PHOTO,
  ASK_SEE_PROMPT,
  ASK_SHARE_BUTTON,
  ASK_SHARE_HINT,
  ASK_SHARE_PHOTO,
  ASSISTANT_LINKS,
  PHOTO_COPIED,
  PHOTO_COPY_FAILED,
  PROMPT_COPIED,
  PROMPT_COPY_FAILED,
  SAVED_PHOTO_NAME,
  SHARE_FAILED,
} from './copy';
import type { AskFlow } from './flow';
import { toPng } from './photo';
import { LINK_BUTTON_CLASSES } from './linkButton';
import { StepSection } from './StepSection';

/** How long a success status stays; failures stay until the next action. */
export const STATUS_MS = 4000;

interface Message {
  readonly text: string;
  readonly tone: 'ok' | 'fail';
}

type Slot = 'prompt' | 'photo' | 'share';
type Messages = Readonly<Record<Slot, Message | null>>;
const NO_MESSAGES: Messages = { prompt: null, photo: null, share: null };

/** Visible status slots. Success clears itself after {@link STATUS_MS}; the text is announced once, by the caller. */
function useMessages() {
  const [messages, setMessages] = useState<Messages>(NO_MESSAGES);
  const timers = useRef(new Map<Slot, number>());

  useEffect(() => {
    const live = timers.current;
    return () => {
      live.forEach((timer) => {
        window.clearTimeout(timer);
      });
      live.clear();
    };
  }, []);

  const set = (slot: Slot, message: Message | null): void => {
    const pending = timers.current.get(slot);
    if (pending !== undefined) window.clearTimeout(pending);
    timers.current.delete(slot);
    setMessages((current) => ({ ...current, [slot]: message }));
    if (message?.tone === 'ok') {
      timers.current.set(
        slot,
        window.setTimeout(() => {
          timers.current.delete(slot);
          setMessages((current) => ({ ...current, [slot]: null }));
        }, STATUS_MS),
      );
    }
  };
  return { messages, set };
}

function isAbort(error: unknown): boolean {
  return (
    typeof error === 'object' &&
    error !== null &&
    (error as { name?: unknown }).name === 'AbortError'
  );
}

function StatusLine({ message }: { readonly message: Message | null }) {
  if (message === null) return null;
  return (
    <p
      className={`m-0 text-[length:var(--text-sm)] ${message.tone === 'fail' ? 'text-danger-text' : 'text-fg-muted'}`}
      data-ask-ai-status={message.tone}
    >
      {message.text}
    </p>
  );
}

/** The three assistants; `showLabel={false}` when the step's own text ends in a colon that leads into them. */
function AssistantLinks({ showLabel = true }: { readonly showLabel?: boolean }) {
  return (
    <div className="flex flex-wrap items-center gap-x-1 gap-y-1">
      {showLabel ? (
        <span className="text-[length:var(--text-sm)] text-fg-muted">{ASK_OPEN}</span>
      ) : null}
      <ul className="m-0 flex list-none flex-wrap gap-1 p-0">
        {ASSISTANT_LINKS.map((link) => (
          <li key={link.href}>
            <a
              href={link.href}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex min-h-[44px] min-w-[44px] items-center gap-1 rounded-[var(--radius-md)] px-2 font-medium text-accent-text underline-offset-4 hover:underline"
            >
              <span>{link.name}</span>
              <span className="sr-only">{ASK_LINK_SUFFIX}</span>
              <ExternalLink aria-hidden="true" className="size-4" />
            </a>
          </li>
        ))}
      </ul>
    </div>
  );
}

function PromptDisclosure() {
  const [open, setOpen] = useState(false);
  const panelId = useId();
  return (
    <div className="flex flex-col gap-2">
      <div>
        <Button
          variant="ghost"
          aria-expanded={open}
          aria-controls={panelId}
          trailingIcon={
            <ChevronDown
              className={`size-4 transition-transform duration-[var(--duration-fast)] motion-reduce:transition-none ${open ? 'rotate-180' : ''}`}
            />
          }
          onPress={() => {
            setOpen((current) => !current);
          }}
        >
          {ASK_SEE_PROMPT}
        </Button>
      </div>
      <pre
        id={panelId}
        hidden={!open}
        data-ask-ai-prompt
        className="m-0 max-w-full select-text whitespace-pre-wrap break-words rounded-[var(--radius-md)] border border-line-subtle bg-surface-sunken p-3 font-sans text-[length:var(--text-sm)] text-fg"
      >
        {ASK_AI_PROMPT}
      </pre>
    </div>
  );
}

export interface AskStepsProps {
  readonly flow: AskFlow;
  /** The prepared photo, or null before one is ready. */
  readonly photo: File | null;
  /** The thumbnail's object URL, reused by `Save photo`. */
  readonly photoUrl: string | null;
  /** `canShare({ files: [photo] })` with the real photo (`Share photo` in the copy-photo flow). */
  readonly canShareFiles: boolean;
  /** The number of steps in this flow, for `Step {i} of {total}`. */
  readonly total: number;
}

/** Steps 2 (and 3 in the copy-photo flow). */
export function AskSteps({ flow, photo, photoUrl, canShareFiles, total }: AskStepsProps) {
  const { messages, set } = useMessages();

  const succeed = (slot: Slot, text: string): void => {
    set(slot, { text, tone: 'ok' });
    announcePolite(text);
  };
  const fail = (slot: Slot, text: string): void => {
    set(slot, { text, tone: 'fail' });
    announceAssertive(text);
  };

  /** Starts `writeText` now and settles the prompt status when it ends. Returns without waiting for it. */
  const startPromptCopy = (): void => {
    set('prompt', null);
    let copying: Promise<void>;
    try {
      const clipboard = navigator.clipboard as Clipboard | undefined;
      copying =
        typeof clipboard?.writeText === 'function'
          ? clipboard.writeText(ASK_AI_PROMPT)
          : Promise.reject(new Error('no clipboard'));
    } catch (error) {
      copying = Promise.reject(error instanceof Error ? error : new Error('copy failed'));
    }
    void copying.then(
      () => {
        succeed('prompt', PROMPT_COPIED);
      },
      () => {
        fail('prompt', PROMPT_COPY_FAILED);
      },
    );
  };

  /** Starts `share({ files: [photo] })` now. A closed sheet (AbortError) says nothing. */
  const startShare = (file: File): void => {
    set('share', null);
    let sharing: Promise<void>;
    try {
      sharing = navigator.share({ files: [file] });
    } catch (error) {
      sharing = Promise.reject(error instanceof Error ? error : new Error('share failed'));
    }
    void sharing.then(
      () => undefined,
      (error: unknown) => {
        if (isAbort(error)) return;
        fail('share', SHARE_FAILED);
      },
    );
  };

  const copyAndShare = (): void => {
    if (!photo) return;
    startPromptCopy();
    startShare(photo);
  };

  const copyPhoto = (): void => {
    if (!photo) return;
    set('photo', null);
    let writing: Promise<void>;
    try {
      const png = toPng(photo);
      // `write` takes over the promise; this keeps a failure from surfacing twice.
      png.catch(() => undefined);
      writing = navigator.clipboard.write([new ClipboardItem({ 'image/png': png })]);
    } catch (error) {
      writing = Promise.reject(error instanceof Error ? error : new Error('copy failed'));
    }
    void writing.then(
      () => {
        succeed('photo', PHOTO_COPIED);
      },
      () => {
        fail('photo', PHOTO_COPY_FAILED);
      },
    );
  };

  const savePhoto =
    photo && photoUrl ? (
      <a href={photoUrl} download={SAVED_PHOTO_NAME} className={LINK_BUTTON_CLASSES}>
        {ASK_SAVE_PHOTO}
      </a>
    ) : null;

  const copyPromptButton = (
    <Button
      variant="secondary"
      onPress={() => {
        startPromptCopy();
      }}
    >
      {ASK_COPY_PROMPT}
    </Button>
  );

  if (flow === 'copyPhoto') {
    return (
      <>
        <StepSection index={2} total={total} title={ASK_COPY_PHOTO_HEADING}>
          {photo ? (
            <div className="flex flex-col gap-3">
              <div className="flex flex-wrap items-start gap-3">
                <Button variant="primary" onPress={copyPhoto}>
                  {ASK_COPY_PHOTO}
                </Button>
                <div className="flex min-w-0 flex-1 flex-col gap-1">
                  <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
                    {ASK_PASTE_PHOTO_INTO}
                  </p>
                  <AssistantLinks showLabel={false} />
                </div>
              </div>
              <StatusLine message={messages.photo} />
              <div className="flex flex-wrap gap-2">
                {savePhoto}
                {canShareFiles ? (
                  <Button
                    variant="secondary"
                    onPress={() => {
                      startShare(photo);
                    }}
                  >
                    {ASK_SHARE_PHOTO}
                  </Button>
                ) : null}
              </div>
              <StatusLine message={messages.share} />
            </div>
          ) : (
            <div className="flex flex-col gap-3">
              <p className="m-0 text-fg-muted">{ASK_CHOOSE_FIRST}</p>
              <AssistantLinks />
            </div>
          )}
        </StepSection>
        <StepSection index={3} total={total} title={ASK_COPY_PROMPT_HEADING}>
          <div className="flex flex-wrap items-center gap-3">
            {copyPromptButton}
            <p className="m-0 min-w-0 flex-1 text-[length:var(--text-sm)] text-fg-muted">
              {ASK_PASTE_PROMPT_WITH}
            </p>
          </div>
          <StatusLine message={messages.prompt} />
          <PromptDisclosure />
        </StepSection>
      </>
    );
  }

  const shareFlow = flow === 'share';
  return (
    <StepSection index={2} total={total} title={ASK_HEADING}>
      {photo ? (
        shareFlow ? (
          <Button variant="primary" size="lg" fullWidth onPress={copyAndShare}>
            {ASK_SHARE_BUTTON}
          </Button>
        ) : null
      ) : (
        <p className="m-0 text-fg-muted">{ASK_CHOOSE_FIRST}</p>
      )}
      <div className="flex flex-wrap gap-2">
        {copyPromptButton}
        {savePhoto}
      </div>
      <StatusLine message={messages.prompt} />
      <StatusLine message={messages.share} />
      <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">
        {shareFlow ? ASK_SHARE_HINT : ASK_BASIC_HINT}
      </p>
      <AssistantLinks />
      <PromptDisclosure />
    </StepSection>
  );
}
