import { describe, expect, it } from 'vitest';
import { IDENTITY } from '../db/test/helpers.ts';
import { parseIdentity, parsePendingBatch, type PendingBatch } from './state.ts';

const BATCH: PendingBatch = {
  batchId: '00000000-0000-4000-8000-000000000001',
  userId: IDENTITY.userId,
  dekGen: 1,
  changes: [
    {
      id: '00000000-0000-4000-8000-000000000002',
      table: 'waterLogs',
      baseSeq: 0,
      deleted: false,
      blob: 'AQAAAAEA',
      rev: 1,
    },
  ],
};

describe('sync/state parsers', () => {
  it('parses a valid identity', () => {
    expect(parseIdentity(IDENTITY)).toEqual(IDENTITY);
  });

  it.each([
    ['null', null],
    ['an array', []],
    ['a missing userId', { ...IDENTITY, userId: undefined }],
    ['a numeric username', { ...IDENTITY, username: 7 }],
    ['a zero dekGen', { ...IDENTITY, dekGen: 0 }],
    ['a missing device name', { ...IDENTITY, deviceName: null }],
    ['a string signedIn', { ...IDENTITY, signedIn: 'yes' }],
  ])('rejects an identity with %s', (_label, value) => {
    expect(parseIdentity(value)).toBeNull();
  });

  it('parses a valid pending batch', () => {
    expect(parsePendingBatch(BATCH)).toEqual(BATCH);
  });

  const change = BATCH.changes[0];

  it.each([
    ['null', null],
    ['a numeric batchId', { ...BATCH, batchId: 1 }],
    ['a missing userId', { ...BATCH, userId: undefined }],
    ['a zero dekGen', { ...BATCH, dekGen: 0 }],
    ['no changes', { ...BATCH, changes: [] }],
    ['changes that are not an array', { ...BATCH, changes: {} }],
    ['a change that is not an object', { ...BATCH, changes: ['x'] }],
    ['an unknown table', { ...BATCH, changes: [{ ...change, table: 'secrets' }] }],
    ['a negative baseSeq', { ...BATCH, changes: [{ ...change, baseSeq: -1 }] }],
    ['a string deleted flag', { ...BATCH, changes: [{ ...change, deleted: 'no' }] }],
    ['a missing blob', { ...BATCH, changes: [{ ...change, blob: null }] }],
    ['a zero rev', { ...BATCH, changes: [{ ...change, rev: 0 }] }],
  ])('rejects a batch with %s', (_label, value) => {
    expect(parsePendingBatch(value)).toBeNull();
  });
});
