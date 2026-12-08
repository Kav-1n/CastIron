import { describe, it, vi } from 'vitest';
import {
  failChunkImport,
  expectHeldWhilePageLeaves,
  expectSurfacedAfterGrace,
  useChunkGuardTimers,
} from '@/test/chunkGuard';
import { MuscleMap } from './MuscleMap';

vi.mock('./muscle-map/MuscleMapCanvas', () => ({
  get MuscleMapCanvas(): never {
    throw failChunkImport();
  },
}));

const isPlaceholderShown = () => document.querySelector('[data-muscle-map-placeholder]') !== null;

describe('MuscleMap canvas chunk (K57 unload guard)', () => {
  useChunkGuardTimers();

  it('shows the inline message after the grace period when the page stays active', async () => {
    await expectSurfacedAfterGrace(<MuscleMap />, undefined, { role: 'status' });
  });

  it('keeps the placeholder and logs nothing when the canvas import rejects while the page is leaving', async () => {
    await expectHeldWhilePageLeaves(<MuscleMap />, isPlaceholderShown, undefined, {
      role: 'status',
    });
  });
});
