/**
 * Shared readiness check-in hook for every user-initiated workout start (PRD TR-10, TD-2).
 *
 * - When `settings.training.readinessPrompt` is `false`, invokes `onStart(null)` immediately
 *   without loading the lazy `ReadinessPromptSheet` chunk.
 * - When `settings.training.readinessPrompt` is `true`, opens `ReadinessPromptSheet`; choosing
 *   `1..5` passes that score, `Skip` passes `null`, and `Escape` / overlay close cancels without
 *   invoking `onStart` (and restores focus to `opener`).
 * - Callers resuming an existing active workout must never invoke `startWithReadiness`.
 * - While the sheet's chunk loads, a sheet-shaped loading state opens after a short delay; a chunk that fails to load
 *   becomes a sheet with Try again and Start without check-in (Q3-3-11, `ReadinessPromptFallback.tsx`).
 */
import { Suspense, useCallback, useRef, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { getSettings } from '@/db';
import { retryableLazy } from '@/lib/quietLazy';
import type { ReadinessScore } from './copy';
import { ReadinessChunkBoundary, ReadinessPromptLoading } from './ReadinessPromptFallback';

const LazyReadinessPromptSheet = retryableLazy(() =>
  import('./ReadinessPromptSheet').then((mod) => ({ default: mod.ReadinessPromptSheet })),
);

export interface ReadinessStartRequest {
  readonly workoutLabel?: string | null;
  readonly opener?: HTMLElement | null;
  readonly onStart: (readiness: ReadinessScore | null) => void | Promise<void>;
}

export interface UseReadinessStartOptions {
  readonly isBusy?: boolean;
}

export interface UseReadinessStartResult {
  readonly startWithReadiness: (request: ReadinessStartRequest) => void;
  readonly promptElement: ReactNode;
}

export function useReadinessStart(options: UseReadinessStartOptions = {}): UseReadinessStartResult {
  const liveSettings = useLiveQuery(() => getSettings(), []);
  const isBusy = options.isBusy ?? false;

  const [pending, setPending] = useState<ReadinessStartRequest | null>(null);
  const [hasOpened, setHasOpened] = useState(false);
  const [lastOpener, setLastOpener] = useState<HTMLElement | null>(null);
  // Set synchronously on the first choice, so a double press of a choice ("Start without check-in", a rating, Skip)
  // starts one workout even before React re-renders (Q3F-3b review n-7; StartRoutineSheet's startingRef).
  const selectingRef = useRef(false);

  const startWithReadiness = useCallback(
    (request: ReadinessStartRequest) => {
      const proceed = (enabled: boolean) => {
        if (!enabled) {
          void request.onStart(null);
          return;
        }
        setHasOpened(true);
        setLastOpener(request.opener ?? null);
        setPending(request);
      };
      if (liveSettings !== undefined) {
        proceed(liveSettings.training.readinessPrompt);
        return;
      }
      void getSettings().then((loaded) => {
        proceed(loaded.training.readinessPrompt);
      });
    },
    [liveSettings],
  );

  const isOpen = pending !== null;
  const opener = pending?.opener ?? lastOpener;
  const workoutLabel = pending?.workoutLabel ?? null;
  const handleOpenChange = (open: boolean) => {
    if (!open) setPending(null);
  };
  const handleSelect = async (score: ReadinessScore | null) => {
    const req = pending;
    if (!req || selectingRef.current) return;
    selectingRef.current = true;
    setPending(null);
    try {
      await req.onStart(score);
    } finally {
      selectingRef.current = false;
    }
  };

  const promptElement: ReactNode = hasOpened ? (
    <ReadinessChunkBoundary
      isOpen={isOpen}
      onOpenChange={handleOpenChange}
      opener={opener}
      workoutLabel={workoutLabel}
      isBusy={isBusy}
      onStartWithout={() => {
        void handleSelect(null);
      }}
    >
      <Suspense
        fallback={
          <ReadinessPromptLoading
            isOpen={isOpen}
            onOpenChange={handleOpenChange}
            opener={opener}
            workoutLabel={workoutLabel}
          />
        }
      >
        <LazyReadinessPromptSheet
          isOpen={isOpen}
          onOpenChange={handleOpenChange}
          workoutLabel={workoutLabel}
          opener={opener}
          isBusy={isBusy}
          onSelect={handleSelect}
        />
      </Suspense>
    </ReadinessChunkBoundary>
  ) : null;

  return { startWithReadiness, promptElement };
}
