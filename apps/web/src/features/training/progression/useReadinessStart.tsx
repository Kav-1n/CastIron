/**
 * Shared readiness check-in hook for every user-initiated workout start (PRD TR-10, TD-2).
 *
 * - When `settings.training.readinessPrompt` is `false`, invokes `onStart(null)` immediately
 *   without loading the lazy `ReadinessPromptSheet` chunk.
 * - When `settings.training.readinessPrompt` is `true`, opens `ReadinessPromptSheet`; choosing
 *   `1..5` passes that score, `Skip` passes `null`, and `Escape` / overlay close cancels without
 *   invoking `onStart` (and restores focus to `opener`).
 * - Callers resuming an existing active workout must never invoke `startWithReadiness`.
 */
import { Suspense, useCallback, useState, type ReactNode } from 'react';
import { useLiveQuery } from 'dexie-react-hooks';
import { getSettings } from '@/db';
import { retryableLazy } from '@/lib/quietLazy';
import type { ReadinessScore } from './copy';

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

  const promptElement: ReactNode = hasOpened ? (
    <Suspense fallback={null}>
      <LazyReadinessPromptSheet
        isOpen={pending !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
        workoutLabel={pending?.workoutLabel ?? null}
        opener={pending?.opener ?? lastOpener}
        isBusy={isBusy}
        onSelect={async (score) => {
          const req = pending;
          setPending(null);
          if (req) {
            await req.onStart(score);
          }
        }}
      />
    </Suspense>
  ) : null;

  return { startWithReadiness, promptElement };
}
