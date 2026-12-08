import { act, renderHook } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import { closeDb } from '../db/open.ts';
import type { CastironDb } from '../db/schema.ts';
import { freshDb, resetDatabase } from '../db/test/helpers.ts';
import { pendingLogEntries } from '../lib/log.ts';
import {
  DEFAULT_SYNC_STATUS,
  getSyncStatus,
  resetSyncStatusForTests,
  setSyncStatus,
  useSyncStatus,
  type SyncStatus,
} from './status';
import {
  parseSyncStatus,
  publishSyncStatus,
  refreshSyncStatus,
  resetStatusShareForTests,
  setStatusLeader,
} from './statusShare.ts';

const UP_TO_DATE: SyncStatus = { state: 'upToDate', pending: 0, lastSyncAt: 1000, message: null };

function logged(code: string): boolean {
  return pendingLogEntries().some((entry) => entry.code === code);
}

describe('sync/status', () => {
  afterEach(async () => {
    resetSyncStatusForTests();
    resetStatusShareForTests();
    await resetDatabase();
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

  describe('parseSyncStatus', () => {
    it('accepts a valid status', () => {
      expect(parseSyncStatus(UP_TO_DATE)).toEqual(UP_TO_DATE);
      expect(
        parseSyncStatus({
          state: 'needsAttention',
          pending: 2,
          lastSyncAt: null,
          message: 'Check',
          attentionCode: 'quota_exceeded',
        }),
      ).toEqual({
        state: 'needsAttention',
        pending: 2,
        lastSyncAt: null,
        message: 'Check',
        attentionCode: 'quota_exceeded',
      });
    });

    it('maps an unknown string attentionCode from a newer tab to other', () => {
      expect(
        parseSyncStatus({
          state: 'needsAttention',
          pending: 1,
          lastSyncAt: 1000,
          message: 'Check',
          attentionCode: 'future_reason',
        }),
      ).toEqual({
        state: 'needsAttention',
        pending: 1,
        lastSyncAt: 1000,
        message: 'Check',
        attentionCode: 'other',
      });
      expect(parseSyncStatus({ ...UP_TO_DATE, attentionCode: null })).toEqual({
        ...UP_TO_DATE,
        attentionCode: null,
      });
    });

    it.each([
      ['a non-object', 'upToDate'],
      ['null', null],
      ['an unknown state', { ...UP_TO_DATE, state: 'paused' }],
      ['a negative pending count', { ...UP_TO_DATE, pending: -1 }],
      ['a fractional pending count', { ...UP_TO_DATE, pending: 1.5 }],
      ['a string pending count', { ...UP_TO_DATE, pending: '1' }],
      ['a non-finite lastSyncAt', { ...UP_TO_DATE, lastSyncAt: Number.POSITIVE_INFINITY }],
      ['a string lastSyncAt', { ...UP_TO_DATE, lastSyncAt: '1000' }],
      ['a non-string message', { ...UP_TO_DATE, message: 3 }],
      ['a message over 300 characters', { ...UP_TO_DATE, message: 'm'.repeat(301) }],
      ['a non-string attentionCode (number)', { ...UP_TO_DATE, attentionCode: 42 }],
      ['a non-string attentionCode (boolean)', { ...UP_TO_DATE, attentionCode: true }],
      ['a non-string attentionCode (object)', { ...UP_TO_DATE, attentionCode: { code: 'other' } }],
    ])('rejects %s', (_label, value) => {
      expect(parseSyncStatus(value)).toBeNull();
    });
  });

  describe('cross-tab status', () => {
    let db: CastironDb;

    it('persists a published status so a follower tab reads it', async () => {
      db = await freshDb();
      setStatusLeader(true);
      await publishSyncStatus(db, UP_TO_DATE);
      expect(getSyncStatus()).toEqual(UP_TO_DATE);
      expect((await db.syncState.get('status'))?.value).toEqual(UP_TO_DATE);

      // The leader ignores re-reads: its store is already ahead of what it persisted.
      setSyncStatus({ ...UP_TO_DATE, state: 'syncing' });
      await refreshSyncStatus(db);
      expect(getSyncStatus().state).toBe('syncing');

      // A follower adopts the persisted value.
      setStatusLeader(false);
      await refreshSyncStatus(db);
      expect(getSyncStatus()).toEqual(UP_TO_DATE);
    });

    it('ignores an unusable persisted value', async () => {
      db = await freshDb();
      await db.syncState.put({ key: 'status', value: { state: 'bogus' } });
      await refreshSyncStatus(db);
      expect(getSyncStatus()).toEqual(DEFAULT_SYNC_STATUS);
    });

    it('logs instead of throwing when the database is unavailable', async () => {
      db = await freshDb();
      closeDb();
      await publishSyncStatus(db, UP_TO_DATE);
      // The store still updates at once; only the persist failed.
      expect(getSyncStatus()).toEqual(UP_TO_DATE);
      expect(logged('status.persistFailed')).toBe(true);

      await refreshSyncStatus(db);
      expect(logged('status.readFailed')).toBe(true);
    });
  });
});
