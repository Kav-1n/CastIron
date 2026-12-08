import { describe, it, vi } from 'vitest';
import {
  failChunkImport,
  expectHeldWhilePageLeaves,
  expectSurfacedAfterGrace,
  useChunkGuardTimers,
} from '@/test/chunkGuard';
import { ProfileFields } from './index';
import { emptyProfileDraft } from './fields/profile';

vi.mock('./fields/ProfileFields', () => ({
  get ProfileFields(): never {
    throw failChunkImport();
  },
}));

const element = (
  <ProfileFields
    value={emptyProfileDraft()}
    onChange={() => undefined}
    units={{ mass: 'kg', length: 'cm' }}
    today="2026-06-15"
  />
);

describe('targets ProfileFields chunk (K57 unload guard)', () => {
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
