/**
 * What the readiness check-in shows before its own chunk is ready (Q3-3-11, part of K62).
 *
 * - `ReadinessPromptLoading` is the Suspense fallback: after `READINESS_LOADING_DELAY_MS` (a fast chunk shows no
 *   flash) it opens a sheet with the check-in's title and five placeholder blocks the size of the rating buttons, so
 *   the real sheet replaces it in place. Closing it cancels the start, like closing the real sheet.
 * - `ReadinessChunkBoundary` catches a chunk that failed to load (after `quietChunk`'s grace period) and shows the same
 *   sheet with the failure, **Try again** (mounts the chunk again; `retryableLazy` has swapped in a fresh `lazy()`)
 *   and **Start without check-in** (starts the workout with no readiness score, as Skip does). The next start request
 *   after a failure tries the chunk again.
 *
 * `useReadinessStart` imports this file eagerly: keep it small (the strings live in `readinessCopy.ts`, not `copy.ts`).
 */
import { Component, useEffect, useState, type ReactNode } from 'react';
import { log } from '@/lib/log';
import { Button } from '@/ui/Button';
import { Sheet } from '@/ui/Dialog';
import { CHUNK_TRY_AGAIN } from '../chunkCopy';
import {
  CHUNK_FAILED_READINESS,
  READINESS_LOADING,
  READINESS_SHEET_DESCRIPTION,
  READINESS_SHEET_TITLE,
  READINESS_START_WITHOUT,
} from './readinessCopy';

/** A chunk that loads faster than this shows no loading sheet at all. */
export const READINESS_LOADING_DELAY_MS = 150;

const PLACEHOLDER_COUNT = 5;

interface SheetShellProps {
  readonly isOpen: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
  readonly opener: HTMLElement | null;
  /** The routine or workout being started, shown in the subtitle as the real sheet does. */
  readonly workoutLabel: string | null;
}

/** The real sheet's subtitle, so the loading and failure states keep its header. */
function sheetDescription(workoutLabel: string | null): string {
  return workoutLabel
    ? `${workoutLabel} · ${READINESS_SHEET_DESCRIPTION}`
    : READINESS_SHEET_DESCRIPTION;
}

export function ReadinessPromptLoading({
  isOpen,
  onOpenChange,
  opener,
  workoutLabel,
}: SheetShellProps) {
  const [isVisible, setIsVisible] = useState(false);

  useEffect(() => {
    const timer = setTimeout(() => {
      setIsVisible(true);
    }, READINESS_LOADING_DELAY_MS);
    return () => {
      clearTimeout(timer);
    };
  }, []);

  if (!isVisible) return null;
  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title={READINESS_SHEET_TITLE}
      description={sheetDescription(workoutLabel)}
      opener={opener}
    >
      <div
        role="status"
        aria-label={READINESS_LOADING}
        data-testid="readiness-loading"
        className="flex flex-wrap gap-2"
      >
        {Array.from({ length: PLACEHOLDER_COUNT }, (_, index) => (
          <div
            key={index}
            aria-hidden="true"
            className="min-h-[56px] min-w-[60px] flex-1 basis-[calc(20%-0.4rem)] rounded-[var(--radius-md)] bg-surface-sunken motion-safe:animate-pulse"
          />
        ))}
      </div>
    </Sheet>
  );
}

interface ReadinessChunkBoundaryProps extends SheetShellProps {
  /** Starts the workout without a readiness score (the same as Skip). */
  readonly onStartWithout: () => void;
  readonly isBusy: boolean;
  readonly children: ReactNode;
}

interface ReadinessChunkBoundaryState {
  readonly failed: boolean;
  /** `isOpen` at the last render, to spot a new open request. */
  readonly wasOpen: boolean;
}

export class ReadinessChunkBoundary extends Component<
  ReadinessChunkBoundaryProps,
  ReadinessChunkBoundaryState
> {
  override state: ReadinessChunkBoundaryState = { failed: false, wasOpen: false };

  static getDerivedStateFromError(): Partial<ReadinessChunkBoundaryState> {
    return { failed: true };
  }

  /**
   * A new start request after a failure tries the chunk again instead of showing the old failure. The reset happens
   * before the render of the closed-to-open change, so a failure that happened while the sheet was closed never
   * flashes its alert sheet on the next open (Q3F-3b review m-5).
   */
  static getDerivedStateFromProps(
    props: ReadinessChunkBoundaryProps,
    state: ReadinessChunkBoundaryState,
  ): Partial<ReadinessChunkBoundaryState> | null {
    if (props.isOpen === state.wasOpen) return null;
    return props.isOpen ? { failed: false, wasOpen: true } : { wasOpen: false };
  }

  override componentDidCatch(): void {
    log('warn', 'training', 'widget.chunkFailed', { widget: 'readiness' });
  }

  override render(): ReactNode {
    const { children, isOpen, onOpenChange, opener, workoutLabel, onStartWithout, isBusy } =
      this.props;
    if (!this.state.failed) return children;
    return (
      <Sheet
        isOpen={isOpen}
        onOpenChange={onOpenChange}
        title={READINESS_SHEET_TITLE}
        description={sheetDescription(workoutLabel)}
        opener={opener}
        footer={
          <>
            <Button
              variant="secondary"
              isDisabled={isBusy}
              onPress={() => {
                this.setState({ failed: false });
              }}
            >
              {CHUNK_TRY_AGAIN}
            </Button>
            <Button variant="primary" isDisabled={isBusy} onPress={onStartWithout}>
              {READINESS_START_WITHOUT}
            </Button>
          </>
        }
      >
        <p
          role="alert"
          data-testid="readiness-chunk-error"
          className="m-0 text-[length:var(--text-sm)] text-fg-muted"
        >
          {CHUNK_FAILED_READINESS}
        </p>
      </Sheet>
    );
  }
}
