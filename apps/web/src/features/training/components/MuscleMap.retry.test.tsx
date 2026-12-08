/**
 * K57: a failed canvas chunk reaches the host's error card (training/hosts.tsx wraps `MuscleMap` in its own
 * `retryableLazy`, under a card boundary), and "Try again" imports the canvas again.
 */
import { Component, Suspense, type ReactNode } from 'react';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CHUNK_FAILURE_GRACE_MS, retryableLazy } from '@/lib/quietLazy';
import { failChunkImport, useChunkGuardTimers } from '@/test/chunkGuard';
import { MuscleMap } from './MuscleMap';

const canvas = vi.hoisted(() => ({ online: false }));

vi.mock('./muscle-map/MuscleMapCanvas', () => ({
  get MuscleMapCanvas() {
    if (!canvas.online) throw failChunkImport();
    return () => <div data-testid="canvas-loaded" />;
  },
}));

class HostCard extends Component<{ readonly children: ReactNode }, { readonly failed: boolean }> {
  override state = { failed: false };
  static getDerivedStateFromError(): { failed: boolean } {
    return { failed: true };
  }
  override render(): ReactNode {
    if (!this.state.failed) return this.props.children;
    return (
      <div role="alert">
        <button
          type="button"
          onClick={() => {
            this.setState({ failed: false });
          }}
        >
          Try again
        </button>
      </div>
    );
  }
}

const Host = retryableLazy(() => Promise.resolve({ default: MuscleMap }));

describe('MuscleMap canvas chunk (K57 retry)', () => {
  useChunkGuardTimers();

  it('shows the host error card for a failed canvas chunk, and Try again loads the canvas', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
    render(
      <HostCard>
        <Suspense fallback={<p>Loading host</p>}>
          <Host />
        </Suspense>
      </HostCard>,
    );
    expect(await screen.findByRole('alert', {}, { timeout: 20_000 })).toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS * 3);
    });
    expect(screen.queryByTestId('canvas-loaded')).not.toBeInTheDocument();

    canvas.online = true;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByTestId('canvas-loaded', {}, { timeout: 20_000 })).toBeInTheDocument();
  });
});
