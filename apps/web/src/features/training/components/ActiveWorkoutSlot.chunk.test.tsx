/**
 * K57 M2 (mA): the workout bar's chunk loads only while a workout or rest timer is active. When it fails, the slot
 * shows one compact message with Try again (inside the bar's footprint), the rest of the page stays, and Try again
 * brings the bar back with focus on the recovered content.
 */
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CHUNK_FAILURE_GRACE_MS } from '@/lib/quietLazy';
import { failChunkImport, useChunkGuardTimers } from '@/test/chunkGuard';
import { ActiveWorkoutSlot } from './ActiveWorkoutSlot';

const bar = vi.hoisted(() => ({ online: false }));
const logged = vi.hoisted(() => vi.fn());

vi.mock('@/lib/log', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/log')>()),
  log: logged,
}));
// One active workout, no rest timer: the slot asks for the bar's chunk.
vi.mock('dexie-react-hooks', () => ({ useLiveQuery: () => 1 }));
vi.mock('@/db', () => ({
  getDb: () => ({}),
  getMeta: () => Promise.resolve(null),
  setMeta: () => Promise.resolve(),
  useMeta: () => null,
}));
vi.mock('../logger/commands', () => ({ subscribeTrainingCommands: () => () => undefined }));
vi.mock('./ActiveWorkoutBar', () => ({
  get ActiveWorkoutBar() {
    if (!bar.online) throw failChunkImport();
    return () => <div data-testid="bar-loaded" />;
  },
}));

describe('ActiveWorkoutSlot: the bar chunk fails (K57 M2)', () => {
  useChunkGuardTimers();

  it('shows one message with Try again, keeps the page, and recovers with focus on the bar', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
    render(
      <main>
        <h1>Page content</h1>
        <ActiveWorkoutSlot />
      </main>,
    );

    const card = await screen.findByTestId('chunk-card-error', {}, { timeout: 20_000 });
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS * 3);
    });
    expect(screen.getAllByTestId('chunk-card-error')).toHaveLength(1);
    expect(within(card).getByText(/Couldn't load the workout controls/)).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Page content' })).toBeInTheDocument();
    // The inner boundary (the bar's), not the host's silent one, caught it.
    expect(logged).toHaveBeenCalledWith('warn', 'training', 'widget.chunkFailed', {
      widget: 'activeWorkoutBar',
      error: 'Error',
    });

    bar.online = true;
    await user.click(within(card).getByRole('button', { name: 'Try again' }));
    const loaded = await screen.findByTestId('bar-loaded', {}, { timeout: 20_000 });
    expect(screen.queryByTestId('chunk-card-error')).not.toBeInTheDocument();
    expect(document.activeElement).not.toBe(document.body);
    expect(document.activeElement).toContainElement(loaded);
  });
});
