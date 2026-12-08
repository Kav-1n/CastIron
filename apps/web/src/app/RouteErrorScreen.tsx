import { useEffect } from 'react';
import { useRouter, type ErrorComponentProps } from '@tanstack/react-router';
import { errorCode, log } from '@/lib/log';
import { Button } from '@/ui/Button';
import { ErrorState } from '@/ui/Feedback';
import { isChunkLoadError, isPageUnloading } from './routeChunkGuard';
import { ROUTE_ERROR_COPY } from './routeErrorCopy';

export interface RouteErrorScreenProps extends ErrorComponentProps {
  /** Test seam for `window.location.reload`. */
  readonly onReload?: () => void;
}

/**
 * Styled default error screen for TanStack Router (`defaultErrorComponent` in `app/router.tsx`).
 * Reuses `ErrorState` from `ui/Feedback` (already in the initial route), never exposes raw error
 * messages or stacks, logs a structured code through `lib/log.ts`, and offers both "Try again"
 * (re-validating the route chunk and resetting the boundary) and "Reload".
 */
export function RouteErrorScreen({ error, reset, onReload }: RouteErrorScreenProps) {
  const router = useRouter();
  const isChunk = isChunkLoadError(error);

  useEffect(() => {
    if (isPageUnloading()) return;
    log('error', 'app', isChunk ? 'route.chunk_failed' : 'route.error', {
      error: errorCode(error),
    });
  }, [error, isChunk]);

  if (isPageUnloading()) {
    return null;
  }

  const handleRetry = () => {
    void router.invalidate().then(
      () => {
        reset();
      },
      () => {
        reset();
      },
    );
  };

  const handleReload = () => {
    if (onReload) {
      onReload();
      return;
    }
    window.location.reload();
  };

  return (
    <section className="mx-auto max-w-2xl p-6">
      <h1 className="sr-only">{ROUTE_ERROR_COPY.pageHeading}</h1>
      <ErrorState
        title={isChunk ? ROUTE_ERROR_COPY.chunkTitle : ROUTE_ERROR_COPY.genericTitle}
        description={
          isChunk ? ROUTE_ERROR_COPY.chunkDescription : ROUTE_ERROR_COPY.genericDescription
        }
        onRetry={handleRetry}
        secondaryAction={
          <Button variant="ghost" size="sm" onPress={handleReload}>
            {ROUTE_ERROR_COPY.reloadLabel}
          </Button>
        }
      />
    </section>
  );
}
