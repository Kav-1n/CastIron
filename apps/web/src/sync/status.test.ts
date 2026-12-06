import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import {
  DEFAULT_SYNC_STATUS,
  getSyncStatus,
  resetSyncStatusForTests,
  setSyncStatus,
  useSyncStatus,
} from './status';

describe('sync/status', () => {
  afterEach(() => {
    resetSyncStatusForTests();
  });

  it('defaults to localOnly and updates subscribers reactively', () => {
    expect(getSyncStatus()).toEqual(DEFAULT_SYNC_STATUS);
    const { result } = renderHook(() => useSyncStatus());
    expect(result.current.state).toBe('localOnly');

    act(() => {
      setSyncStatus({ state: 'syncing', pending: 3, lastSyncAt: null, message: null });
    });
    expect(result.current).toEqual({
      state: 'syncing',
      pending: 3,
      lastSyncAt: null,
      message: null,
    });

    // No-op when unchanged.
    act(() => {
      setSyncStatus({ state: 'syncing', pending: 3, lastSyncAt: null, message: null });
    });
    expect(result.current.pending).toBe(3);
  });
});
