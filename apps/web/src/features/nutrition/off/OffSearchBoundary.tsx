/**
 * Keeps a failed `OffSearch` chunk inside its own corner of Add food (B5b-1 fix round 1).
 *
 * The Open Food Facts search is a lazy chunk (`retryableLazy`). When it can't load (offline before it was cached, a
 * deploy that removed the file) the error must not take the whole page with it: local search works offline and stays
 * on screen. The failure becomes one calm line with **Try again**, which mounts the chunk again (`retryableLazy` has
 * already swapped in a fresh import by then).
 */
import { Component, type ReactNode } from 'react';
import { errorCode, log } from '@/lib/log';
import { Button } from '@/ui/Button';
import { OFF_SEARCH_UNAVAILABLE_TEXT, OFF_TRY_AGAIN } from '../scan/copy';

interface Props {
  readonly children: ReactNode;
}

export class OffSearchBoundary extends Component<Props, { readonly failed: boolean }> {
  override state = { failed: false };

  static getDerivedStateFromError(): { failed: true } {
    return { failed: true };
  }

  override componentDidCatch(error: unknown): void {
    log('warn', 'nutrition', 'off.search.chunkFailed', { error: errorCode(error) });
  }

  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div className="flex flex-col items-start gap-2" data-testid="off-search-unavailable">
        <p role="status" className="m-0 text-[length:var(--text-sm)] text-fg-muted">
          {OFF_SEARCH_UNAVAILABLE_TEXT}
        </p>
        <Button
          variant="secondary"
          size="sm"
          onPress={() => {
            this.setState({ failed: false });
          }}
        >
          {OFF_TRY_AGAIN}
        </Button>
      </div>
    );
  }
}
