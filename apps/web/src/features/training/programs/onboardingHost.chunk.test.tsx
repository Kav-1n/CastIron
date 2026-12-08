import { describe, it, vi } from 'vitest';
import {
  failChunkImport,
  expectHeldWhilePageLeaves,
  expectSurfacedAfterGrace,
  useChunkGuardTimers,
} from '@/test/chunkGuard';
import { ProgramOnboardingStep } from './onboardingHost';

vi.mock('./ProgramOnboardingStep', () => ({
  get ProgramOnboardingStep(): never {
    throw failChunkImport();
  },
}));

const element = (
  <ProgramOnboardingStep value={null} onChange={() => undefined} setValid={() => undefined} />
);

describe('program onboarding step chunk (K57 unload guard)', () => {
  useChunkGuardTimers();

  it('reaches the boundary after the grace period when the page stays active', async () => {
    await expectSurfacedAfterGrace(element);
  });

  it('stays quiet when the chunk import rejects while the page is leaving', async () => {
    await expectHeldWhilePageLeaves(element, () =>
      document.body.textContent.includes('Loading chunk'),
    );
  });
});
