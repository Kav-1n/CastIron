/**
 * Card-level boundary for a lazy training widget whose chunk failed to load (K57 follow-up, M1 and M2).
 *
 * A widget such as the muscle map is decoration or a secondary panel: when its chunk can't be downloaded (offline
 * after a deploy removed the file) the page around it (routine editor, logger, exercise detail, finish summary,
 * volume detail) must stay usable. The failure becomes one calm inline message with **Try again**. Try again resets
 * the boundary and mounts the widget again; `retryableLazy` has already swapped in a fresh `lazy()` by then, so the
 * import really runs again. Focus then moves to a wrapper around the recovered content, because the button that had
 * it is gone (without this it falls to `<body>`).
 *
 * `silent` renders nothing instead of the message (and logs `lazy_render_failed`), for a chunk the user never asked
 * for, such as the shell's workout slot that only checks whether a workout is active. `resetKey` (the route) tries it
 * again on the next navigation, so a passing network failure heals without a reload. `className` replaces the
 * message container's classes: the workout bar's chunk passes a one-line variant from its own (lazy) module, so this
 * eager file carries no extra variant.
 *
 * Main content (a page's own screen, a Settings section) keeps the route-level fallback instead.
 *
 * This file is part of the initial route bundle (`hosts.tsx` imports it): keep it small and import nothing heavy.
 */
import { Component, type CSSProperties, type ReactNode } from 'react';
import { errorCode, log } from '@/lib/log';
import { Button } from '@/ui/Button';
import { CHUNK_TRY_AGAIN } from '../chunkCopy';

export interface ChunkCardBoundaryProps {
  /** What failed, as the sentence the user reads: "Couldn't load the muscle map". Unused when `silent`. */
  readonly message?: string;
  /** Stable name of the widget for the diagnostics log (a code, never user content). */
  readonly widget: string;
  /** Keeps the widget's reserved height while the message shows, so nothing around it shifts. */
  readonly minHeight?: CSSProperties['minHeight'];
  /** Renders nothing on failure (still logged), and resets when `resetKey` changes. */
  readonly silent?: boolean;
  readonly resetKey?: string;
  /** Classes for the message container, replacing the default card look. */
  readonly className?: string;
  /** Optional callback invoked when the boundary catches a chunk/render error. */
  readonly onError?: (error: unknown) => void;
  readonly children: ReactNode;
}

interface ChunkCardBoundaryState {
  readonly failed: boolean;
  readonly recovered: boolean;
}

/** A stable ref callback: focus moves to the wrapper once, when it mounts after Try again. */
const focusOnMount = (el: HTMLDivElement | null): void => el?.focus({ preventScroll: true });

export class ChunkCardBoundary extends Component<ChunkCardBoundaryProps, ChunkCardBoundaryState> {
  override state = { failed: false, recovered: false };

  static getDerivedStateFromError(): { failed: true } {
    return { failed: true };
  }

  override componentDidCatch(error: unknown): void {
    const { onError, silent, widget } = this.props;
    log('warn', 'training', silent ? 'lazy_render_failed' : 'widget.chunkFailed', {
      widget,
      error: errorCode(error),
    });
    onError?.(error);
  }

  override componentDidUpdate(prev: ChunkCardBoundaryProps): void {
    if (this.state.failed && this.props.silent && prev.resetKey !== this.props.resetKey) {
      this.setState({ failed: false });
    }
  }

  override render(): ReactNode {
    const { children, className, message, minHeight, silent } = this.props;
    if (!this.state.failed) {
      return this.state.recovered ? (
        <div ref={focusOnMount} tabIndex={-1}>
          {children}
        </div>
      ) : (
        children
      );
    }
    if (silent) return null;
    return (
      <div
        role="status"
        data-testid="chunk-card-error"
        style={{ minHeight }}
        className={
          className ??
          'flex flex-col items-start justify-center gap-2 rounded-md border border-line-subtle bg-surface-sunken p-3'
        }
      >
        <p className="m-0 min-w-0 text-[length:var(--text-sm)] text-fg-muted">{message}</p>
        <Button
          variant="secondary"
          size="sm"
          onPress={() => {
            this.setState({ failed: false, recovered: true });
          }}
        >
          {CHUNK_TRY_AGAIN}
        </Button>
      </div>
    );
  }
}
