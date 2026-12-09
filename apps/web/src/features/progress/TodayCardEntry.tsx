// eslint-disable-next-line no-restricted-syntax -- the loader is already wrapped in quietChunk (K57), so a pagehide-time rejection never reaches a boundary
import { Component, Suspense, lazy, useState, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { quietChunk } from '@/lib/quietLazy';
import { ErrorState, LoadingSkeleton } from '@/ui/Feedback';
import { NAV_COPY } from './copy.nav';

// One suspension from skeleton to card: the loader resolves only once the card's own module has loaded, so the
// reserved skeleton stays up through both chunk levels (lazyPages, then TodayCard) instead of collapsing to nothing
// in between. This is the load's only `quietChunk`: `loadTodayCard` is a bare import, so a failure waits one grace
// period before Retry shows.
const load = quietChunk(() => import('./lazyPages').then((mod) => mod.loadTodayCard()));

// React caches a rejected `lazy()` forever, so the module keeps one `lazy()` and swaps in a new one only after a
// failure. A remount (back to Today) reuses the loaded one and paints the card without a skeleton frame.
let TodayCardLazy = lazy(load);
let stale = false;
function currentLazy(): typeof TodayCardLazy {
  if (stale) {
    TodayCardLazy = lazy(load);
    stale = false;
  }
  return TodayCardLazy;
}

/**
 * The Today card's eager entry: only this wrapper stays in the initial route. The card, its data hooks and the UI
 * kit load in a lazy chunk (ARCHITECTURE §3, 200 KB initial budget). If that chunk fails to load (offline after a
 * deploy), the card shows Retry and a diagnostics link instead of blanking Today.
 */
function ChunkError({ onRetry }: { readonly onRetry: () => void }) {
  return (
    <div data-testid="progress-today-error">
      <ErrorState
        title={NAV_COPY.chunkError.title}
        description={NAV_COPY.chunkError.description}
        onRetry={onRetry}
        secondaryAction={
          <Link
            to="/diagnostics"
            className="inline-flex min-h-[44px] items-center rounded-sm text-accent-text underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-focus"
          >
            {NAV_COPY.chunkError.diagnostics}
          </Link>
        }
      />
    </div>
  );
}

interface BoundaryProps {
  readonly onRetry: () => void;
  readonly children: ReactNode;
}
class ChunkBoundary extends Component<BoundaryProps, { failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  // The module-level swap is a side effect, so it runs in the commit phase, not in render.
  override componentDidCatch(): void {
    stale = true;
  }
  override render(): ReactNode {
    return this.state.failed ? <ChunkError onRetry={this.props.onRetry} /> : this.props.children;
  }
}

export function TodayCardEntry() {
  // Retry remounts `Attempt`, which picks up the fresh `lazy()` swapped in after the failure.
  const [attempt, setAttempt] = useState(0);
  return (
    <Attempt
      key={attempt}
      onRetry={() => {
        setAttempt((n) => n + 1);
      }}
    />
  );
}

function Attempt({ onRetry }: { readonly onRetry: () => void }) {
  const [Lazy] = useState(currentLazy);
  return (
    <ChunkBoundary onRetry={onRetry}>
      <Suspense
        fallback={
          <LoadingSkeleton className="h-[329px] w-full lg:h-[345px]" label="Loading progress" />
        }
      >
        <Lazy />
      </Suspense>
    </ChunkBoundary>
  );
}
