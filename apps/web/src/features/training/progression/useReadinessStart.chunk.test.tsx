import { describe, expect, it, vi } from 'vitest';
import { act, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  failChunkImport,
  expectHeldWhilePageLeaves,
  expectSurfacedAfterGrace,
  useChunkGuardTimers,
} from '@/test/chunkGuard';
import { CHUNK_FAILURE_GRACE_MS } from '@/lib/quietLazy';
import { READINESS_LOADING_DELAY_MS } from './ReadinessPromptFallback';
import { useReadinessStart } from './useReadinessStart';

/** How many times the sheet's chunk was imported (each import rejects). */
const chunkImports = vi.hoisted(() => ({ count: 0 }));

vi.mock('./ReadinessPromptSheet', () => ({
  get ReadinessPromptSheet(): never {
    chunkImports.count += 1;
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

  it('a double press of Start without check-in starts one workout (Q3F-3b review n-7)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const onStart = vi.fn();
    render(<Opener onStart={onStart} />);
    await openPrompt();
    await vi.waitFor(
      async () => {
        await vi.advanceTimersByTimeAsync(250);
        expect(screen.getByTestId('readiness-chunk-error')).toBeInTheDocument();
      },
      { timeout: 15_000, interval: 20 },
    );
    // Both presses land before React re-renders, so the second one still sees the open request.
    await act(async () => {
      const startWithout = screen.getByRole('button', { name: 'Start without check-in' });
      startWithout.click();
      startWithout.click();
      await vi.advanceTimersByTimeAsync(10);
    });
    expect(onStart).toHaveBeenCalledTimes(1);
    expect(onStart).toHaveBeenCalledWith(null);
  });

  it('a chunk that fails while the prompt is closed does not flash the failure on the next open (Q3F-3b review m-5)', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    render(<Opener />);
    const importsBefore = chunkImports.count;
    await openPrompt();
    await act(async () => {
      await vi.advanceTimersByTimeAsync(READINESS_LOADING_DELAY_MS + 10);
    });
    expect(await screen.findByTestId('readiness-loading')).toBeInTheDocument();

    // Cancel the loading sheet, then let the chunk fail while the prompt is closed.
    const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
    await act(async () => {
      await user.keyboard('{Escape}');
    });
    await vi.waitFor(
      async () => {
        await vi.advanceTimersByTimeAsync(50);
        expect(screen.queryByTestId('readiness-loading')).not.toBeInTheDocument();
      },
      { timeout: 5_000, interval: 20 },
    );
    for (let i = 0; i < 2000 && chunkImports.count === importsBefore; i += 1) {
      await act(async () => {
        await new Promise<void>((resolve) => {
          setImmediate(resolve);
        });
      });
    }
    expect(chunkImports.count).toBeGreaterThan(importsBefore);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS + 1000);
    });
    expect(screen.queryByTestId('readiness-chunk-error')).not.toBeInTheDocument();

    // Record every node the reopen adds: the failure alert must not appear, not even for one render.
    const added: Node[] = [];
    const observer = new MutationObserver((records) => {
      for (const record of records) added.push(...record.addedNodes);
    });
    observer.observe(document.body, { childList: true, subtree: true });
    await openPrompt();
    for (const record of observer.takeRecords()) added.push(...record.addedNodes);
    observer.disconnect();
    const flashed = added.some(
      (node) =>
        node instanceof Element &&
        (node.matches('[data-testid="readiness-chunk-error"]') ||
          node.querySelector('[data-testid="readiness-chunk-error"]') !== null),
    );
    expect(flashed).toBe(false);
    expect(screen.queryByTestId('readiness-chunk-error')).not.toBeInTheDocument();

    // The reopen tried the chunk again: the loading sheet shows, then (still offline) the failure.
    await act(async () => {
      await vi.advanceTimersByTimeAsync(READINESS_LOADING_DELAY_MS + 10);
    });
    expect(await screen.findByTestId('readiness-loading')).toBeInTheDocument();
    await vi.waitFor(
      async () => {
        await vi.advanceTimersByTimeAsync(250);
        expect(screen.getByTestId('readiness-chunk-error')).toBeInTheDocument();
      },
      { timeout: 15_000, interval: 20 },
    );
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
