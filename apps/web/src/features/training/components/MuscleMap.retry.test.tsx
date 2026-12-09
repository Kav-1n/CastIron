/**
 * K57 follow-up (M1): a failed MuscleMap canvas chunk shows a compact inline message with "Try again" instead of
 * replacing the page. The test renders the real host from `hosts.tsx` (which lazy-loads the real `MuscleMap`) next to
 * a sibling, with only the canvas chunk mocked, then checks the message, the sibling and the recovery.
 *
 * The component has two boundaries, told apart by the `widget` each logs. A failed canvas chunk is caught by the
 * inner one (`muscleMapCanvas`, which also reserves the figure's height): replace it with a passthrough and the host's
 * boundary catches instead, logging `muscleMap`, so this test fails. A failed `MuscleMap` module chunk is caught by
 * the host's boundary: `hosts.chunk.test.tsx` pins that one (lazies are module singletons, so one file cannot fail both chunks).
 */
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CHUNK_FAILURE_GRACE_MS } from '@/lib/quietLazy';
import { failChunkImport, useChunkGuardTimers } from '@/test/chunkGuard';
import { MuscleMap } from '../hosts';

const canvas = vi.hoisted(() => ({ online: false }));
const logged = vi.hoisted(() => vi.fn());

vi.mock('@/lib/log', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/log')>()),
  log: logged,
}));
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
    // The inner boundary caught it (not the host's), and it holds the figure's height.
    expect(logged).toHaveBeenCalledWith('warn', 'training', 'widget.chunkFailed', {
      widget: 'muscleMapCanvas',
      error: 'Error',
    });
    expect(logged).not.toHaveBeenCalledWith(
      'warn',
      'training',
      'widget.chunkFailed',
      expect.objectContaining({ widget: 'muscleMap' }),
    );
    expect(message.style.minHeight).not.toBe('');
    // The legend stays mounted outside the failed stage, and Try again is not inside role="img".
    expect(document.querySelector('[data-muscle-legend]')).toHaveTextContent(/Primary:.*Chest/);
    expect(message.closest('[role="img"]')).toBeNull();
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
