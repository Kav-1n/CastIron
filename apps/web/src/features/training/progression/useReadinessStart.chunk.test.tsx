import { describe, it, vi } from 'vitest';
import { act, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  failChunkImport,
  expectHeldWhilePageLeaves,
  expectSurfacedAfterGrace,
  useChunkGuardTimers,
} from '@/test/chunkGuard';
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
function Opener() {
  const { startWithReadiness, promptElement } = useReadinessStart();
  return (
    <>
      <button
        type="button"
        onClick={() => {
          startWithReadiness({ onStart: () => undefined });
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

  it('stays quiet when the chunk import rejects while the page is leaving', async () => {
    // The sheet renders with `fallback={null}`; loading is "still no alert and the opener is still there".
    await expectHeldWhilePageLeaves(
      <Opener />,
      () => screen.queryByRole('dialog') === null,
      openPrompt,
    );
  });
});
