/**
 * Card-level boundary for a lazy training widget whose chunk failed to load (K57 follow-up, M1).
 *
 * A widget such as the muscle map is decoration or a secondary panel: when its chunk can't be downloaded (offline
 * after a deploy removed the file) the page around it (routine editor, logger, exercise detail, finish summary,
 * volume detail) must stay usable. The failure becomes one calm inline message with **Try again**. Try again resets
 * the boundary and mounts the widget again; `retryableLazy` has already swapped in a fresh `lazy()` by then, so the
 * import really runs again.
 *
 * Main content (a page's own screen, a Settings section) keeps the route-level fallback instead.
 *
 * This file is part of the initial route bundle (`hosts.tsx` imports it): keep it small and import nothing heavy.
 */
import { Component, type CSSProperties, type ReactNode } from 'react';
import { log } from '@/lib/log';
import { Button } from '@/ui/Button';

export interface ChunkCardBoundaryProps {
  /** What failed, as the sentence the user reads: "Couldn't load the muscle map". */
  readonly message: string;
  /** Stable name of the widget for the diagnostics log (a code, never user content). */
  readonly widget: string;
  /** Keeps the widget's reserved height while the message shows, so nothing around it shifts. */
  readonly minHeight?: CSSProperties['minHeight'];
  readonly children: ReactNode;
}

export class ChunkCardBoundary extends Component<
  ChunkCardBoundaryProps,
  { readonly failed: boolean }
> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: true } {
    return { failed: true };
  }

  override componentDidCatch(): void {
    log('warn', 'training', 'widget.chunkFailed', { widget: this.props.widget });
  }

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div
        role="status"
        data-testid="chunk-card-error"
        style={{ minHeight: this.props.minHeight }}
        className="flex flex-col items-start justify-center gap-2 rounded-md border border-line-subtle bg-surface-sunken p-3"
      >
        <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">{this.props.message}</p>
        <Button
          variant="secondary"
          size="sm"
          onPress={() => {
            this.setState({ failed: false });
          }}
        >
          Try again
        </Button>
      </div>
    );
  }
}
