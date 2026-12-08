/**
 * K57 follow-up (M1): a failed MuscleMap canvas chunk shows a compact inline message with "Try again" instead of
 * replacing the page. The test renders the real host from `hosts.tsx` (which lazy-loads the real `MuscleMap`) next to
 * a sibling, with only the canvas chunk mocked, then checks the message, the sibling and the recovery.
 */
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CHUNK_FAILURE_GRACE_MS } from '@/lib/quietLazy';
import { failChunkImport, useChunkGuardTimers } from '@/test/chunkGuard';
import { MuscleMap } from '../hosts';

const canvas = vi.hoisted(() => ({ online: false }));

vi.mock('./muscle-map/MuscleMapCanvas', () => ({
  get MuscleMapCanvas() {
    if (!canvas.online) throw failChunkImport();
    return () => <div data-testid="canvas-loaded" />;
  },
}));

describe('MuscleMap canvas chunk (K57 follow-up M1)', () => {
  useChunkGuardTimers();

  it('keeps the page, shows the inline message, and Try again loads the canvas', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
    render(
      <main>
        <h1>Routine editor</h1>
        <input aria-label="Routine name" defaultValue="Push day" />
        <MuscleMap mode="roles" primary={['chest']} />
      </main>,
    );

    const message = await screen.findByTestId('chunk-card-error', {}, { timeout: 20_000 });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS * 3);
    });
    expect(within(message).getByText(/Couldn't load the muscle map/)).toBeInTheDocument();
    expect(message).toHaveAttribute('role', 'status');
    // The page around the figure is untouched: no route-level error screen, and the editor keeps its content.
    expect(screen.getByRole('heading', { name: 'Routine editor' })).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Routine name' })).toHaveValue('Push day');
    expect(screen.queryByText(/Page unavailable/)).not.toBeInTheDocument();
    expect(screen.queryByTestId('canvas-loaded')).not.toBeInTheDocument();
    // "Try again" is a real button.
    const retry = within(message).getByRole('button', { name: 'Try again' });

    canvas.online = true;
    await user.click(retry);
    expect(await screen.findByTestId('canvas-loaded', {}, { timeout: 20_000 })).toBeInTheDocument();
    expect(screen.queryByTestId('chunk-card-error')).not.toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: 'Routine name' })).toHaveValue('Push day');
  });
});
