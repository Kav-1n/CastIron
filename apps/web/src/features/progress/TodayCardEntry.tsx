// eslint-disable-next-line no-restricted-syntax -- the loader is already wrapped in quietChunk (K57), so a pagehide-time rejection never reaches a boundary
import { Component, Suspense, lazy, useState, type ReactNode } from 'react';
import { Link } from '@tanstack/react-router';
import { quietChunk } from '@/lib/quietLazy';
import { ErrorState, LoadingSkeleton } from '@/ui/Feedback';
import { NAV_COPY } from './copy.nav';

const load = quietChunk(() => import('./lazyPages').then((mod) => ({ default: mod.TodayCard })));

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
  override render(): ReactNode {
    return this.state.failed ? <ChunkError onRetry={this.props.onRetry} /> : this.props.children;
  }
}

export function TodayCardEntry() {
  // `Attempt` holds its own `lazy()`: React caches a rejected lazy forever, so a retry remounts with a new one.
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
  const [Lazy] = useState(() => lazy(load));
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
