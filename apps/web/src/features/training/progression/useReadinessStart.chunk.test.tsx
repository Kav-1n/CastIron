import { describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  failChunkImport,
  expectHeldWhilePageLeaves,
  expectSurfacedAfterGrace,
  useChunkGuardTimers,
} from '@/test/chunkGuard';
import { READINESS_LOADING_DELAY_MS } from './ReadinessPromptFallback';
import { useReadinessStart } from './useReadinessStart';

vi.mock('./ReadinessPromptSheet', () => ({
  get ReadinessPromptSheet(): never {
    throw failChunkImport();
  },
}));

const SETTINGS = { training: { readinessPrompt: true } };

vi.mock('dexie-react-hooks', () => ({ useLiveQuery: () => SETTINGS }));
vi.mock('@/db', () => ({ getSettings: () => Promise.resolve(SETTINGS) }));

/** Opens the prompt on mount, so the lazy sheet is requested right away. */
function Opener({ onStart = () => undefined }: { readonly onStart?: (score: unknown) => void }) {
  const { startWithReadiness, promptElement } = useReadinessStart();
  return (
    <>
      <button
        type="button"
        onClick={() => {
          startWithReadiness({ onStart });
        }}
      >
        Start workout
      </button>
      {promptElement}
    </>
  );
}

async function openPrompt(): Promise<void> {
  const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
  await act(async () => {
    await user.click(screen.getByRole('button', { name: 'Start workout' }));
  });
}

describe('readiness prompt chunk (K57 unload guard)', () => {
  useChunkGuardTimers();

  it('reaches the boundary after the grace period when the page stays active', async () => {
    await expectSurfacedAfterGrace(<Opener />, openPrompt);
  });

  it('shows a sheet-shaped loading state, then the failure with Try again and Start without check-in (Q3-3-11)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const onStart = vi.fn();
    render(<Opener onStart={onStart} />);
    await openPrompt();
    // A chunk that arrives quickly shows nothing; a slow one shows the loading sheet after the delay.
    expect(screen.queryByTestId('readiness-loading')).not.toBeInTheDocument();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(READINESS_LOADING_DELAY_MS + 10);
    });
    const loading = await screen.findByTestId('readiness-loading');
    expect(loading).toHaveAttribute('role', 'status');
    expect(loading).toHaveAccessibleName('Loading the check-in');
    expect(screen.getByRole('dialog', { name: 'How ready do you feel?' })).toBeInTheDocument();

    const failure = async () => {
      await vi.waitFor(
        async () => {
          await vi.advanceTimersByTimeAsync(250);
          expect(screen.getByTestId('readiness-chunk-error')).toHaveTextContent(
            "Couldn't load the check-in.",
          );
        },
        { timeout: 15_000, interval: 20 },
      );
    };
    await failure();
    expect(screen.getByRole('dialog', { name: 'How ready do you feel?' })).toBeInTheDocument();

    // Try again imports the chunk again: the loading sheet comes back, then (still offline) the failure.
    await act(async () => {
      screen.getByRole('button', { name: 'Try again' }).click();
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(screen.queryByTestId('readiness-chunk-error')).not.toBeInTheDocument();
    await failure();

    await act(async () => {
      screen.getByRole('button', { name: 'Start without check-in' }).click();
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(onStart).toHaveBeenCalledWith(null);
  });

  it('stays quiet when the chunk import rejects while the page is leaving', async () => {
    // The loading sheet (Q3-3-11) stays up: no failure, no console error.
    await expectHeldWhilePageLeaves(
      <Opener />,
      () => screen.queryByTestId('readiness-loading') !== null,
      openPrompt,
    );
  });
});
