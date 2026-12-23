import { Component, Suspense, type ComponentType, type ReactNode } from 'react';
import { act, cleanup, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CHUNK_FAILURE_GRACE_MS, resetQuietChunkForTests, retryableLazy } from './quietLazy';

class Boundary extends Component<{ readonly children: ReactNode }, { readonly failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }
  override render(): ReactNode {
    return this.state.failed ? <button type="button">Try again</button> : this.props.children;
  }
}

function mount(Card: ComponentType<Record<string, never>>) {
  return render(
    <Boundary>
      <Suspense fallback={<p>Loading card</p>}>
        <Card />
      </Suspense>
    </Boundary>,
  );
}

const card = () => Promise.resolve({ default: () => <p>Card content</p> });

describe('retryableLazy preload (PERF-START)', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    cleanup();
    vi.useRealTimers();
    vi.restoreAllMocks();
    resetQuietChunkForTests();
  });

  it('shows the card in the first commit, with no fallback, once preloaded', async () => {
    const Card = retryableLazy(card);
    await Card.preload();
    mount(Card);
    // Synchronous: nothing awaited between the render and these.
    expect(screen.getByText('Card content')).toBeInTheDocument();
    expect(screen.queryByText('Loading card')).not.toBeInTheDocument();
  });

  it('shows the fallback first when it was not preloaded, and keeps the mounted card when a preload lands', async () => {
    const Card = retryableLazy(card);
    mount(Card);
    expect(screen.getByText('Loading card')).toBeInTheDocument();
    await act(async () => {
      await Card.preload();
      await vi.advanceTimersByTimeAsync(1_000);
    });
    expect(screen.getByText('Card content')).toBeInTheDocument();
  });

  it('never rejects, and a chunk that keeps failing still ends in the card boundary', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const load = vi.fn((): Promise<{ default: () => ReactNode }> =>
      Promise.reject(new TypeError('Importing a module script failed.')),
    );
    const Card = retryableLazy(load);
    await expect(Card.preload()).resolves.toBeUndefined();
    mount(Card);
    expect(screen.getByText('Loading card')).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS * 3);
    });
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    // The preload, then the card's own import and its one retry (K44).
    expect(load).toHaveBeenCalledTimes(3);
  });
});
