import { Component, Suspense, lazy, useState, type ReactNode } from 'react';
import { useNavigate } from '@tanstack/react-router';
import { NAV_COPY } from './copy.nav';

const load = () => import('./TodayCard');

/**
 * The Today card's eager entry: only this wrapper stays in the initial route. The card, its data hooks and the UI
 * kit load in a lazy chunk (ARCHITECTURE §3, 200 KB initial budget). If that chunk fails to load (offline after a
 * deploy), the card shows Retry and a diagnostics link instead of blanking Today.
 */
function ChunkError({ onRetry }: { readonly onRetry: () => void }) {
  const navigate = useNavigate();
  return (
    <section
      role="alert"
      data-ui="card"
      data-testid="progress-today-error"
      className="flex flex-col items-start gap-3 rounded-[var(--radius-lg)] border border-line-subtle border-l-4 border-l-danger bg-surface-raised p-4"
    >
      <h2 className="m-0 text-[length:var(--text-lg)] font-semibold text-fg">{NAV_COPY.chunkError.title}</h2>
      <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">{NAV_COPY.chunkError.description}</p>
      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          onClick={onRetry}
          className="inline-flex min-h-[44px] items-center rounded-[var(--radius-md)] border border-line-control px-4 text-[length:var(--text-base)] font-medium text-fg outline-none hover:bg-surface-raised focus-visible:ring-2 focus-visible:ring-focus"
        >
          {NAV_COPY.chunkError.retry}
        </button>
        <a
          href="/diagnostics"
          onClick={(event) => {
            if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
            event.preventDefault();
            void navigate({ href: '/diagnostics' });
          }}
          className="inline-flex min-h-[44px] items-center rounded-sm text-accent-text underline underline-offset-2 outline-none focus-visible:ring-2 focus-visible:ring-focus"
        >
          {NAV_COPY.chunkError.diagnostics}
        </a>
      </div>
    </section>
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
      <Suspense fallback={null}>
        <Lazy />
      </Suspense>
    </ChunkBoundary>
  );
}
