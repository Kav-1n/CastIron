import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  closeChannels,
  DATA_CHANNEL,
  isDataMessage,
  isSyncMessage,
  postData,
  postSync,
  subscribeData,
  subscribeSync,
  SYNC_CHANNEL,
  type DataMessage,
  type SyncMessage,
} from './broadcast.ts';

afterEach(() => {
  closeChannels();
  vi.unstubAllGlobals();
});

/** Resolves with the next message `subscribe` delivers. */
function next<M>(subscribe: (listener: (message: M) => void) => () => void): Promise<M> {
  return new Promise((resolve) => {
    const stop = subscribe((message) => {
      stop();
      resolve(message);
    });
  });
}

describe('message guards', () => {
  it('accepts well-formed messages', () => {
    expect(isSyncMessage({ type: 'dirty' })).toBe(true);
    expect(isSyncMessage({ type: 'status', status: 'pushing' })).toBe(true);
    expect(isDataMessage({ type: 'tables', tables: ['diaryEntries', 'foodCache'] })).toBe(true);
    expect(isDataMessage({ type: 'tables', tables: [] })).toBe(true);
  });

  it('rejects malformed messages', () => {
    expect(isSyncMessage(null)).toBe(false);
    expect(isSyncMessage('dirty')).toBe(false);
    expect(isSyncMessage({ type: 'status' })).toBe(false);
    expect(isSyncMessage({ type: 'status', status: 'has space' })).toBe(false);
    expect(isSyncMessage({ type: 'other' })).toBe(false);
    expect(isDataMessage(null)).toBe(false);
    expect(isDataMessage({ type: 'tables', tables: 'diaryEntries' })).toBe(false);
    expect(isDataMessage({ type: 'tables', tables: [1] })).toBe(false);
    expect(isDataMessage({ type: 'tables', tables: ['../x'] })).toBe(false);
    expect(isDataMessage({ type: 'tables', tables: Array.from({ length: 65 }, () => 'a') })).toBe(
      false,
    );
    expect(isDataMessage({ type: 'dirty', tables: [] })).toBe(false);
  });
});

describe('channels', () => {
  it('delivers data and sync messages to other channel instances', async () => {
    const data = next<DataMessage>(subscribeData);
    const sync = next<SyncMessage>(subscribeSync);
    postData({ type: 'tables', tables: ['sets'] });
    postSync({ type: 'dirty' });
    await expect(data).resolves.toEqual({ type: 'tables', tables: ['sets'] });
    await expect(sync).resolves.toEqual({ type: 'dirty' });
  });

  it('ignores malformed messages from other contexts', async () => {
    const seen: DataMessage[] = [];
    const stop = subscribeData((message) => seen.push(message));
    const raw = new BroadcastChannel(DATA_CHANNEL);
    raw.postMessage({ type: 'tables', tables: 'nope' });
    raw.postMessage({ type: 'tables', tables: ['ok'] });
    await vi.waitFor(() => {
      expect(seen).toEqual([{ type: 'tables', tables: ['ok'] }]);
    });
    raw.close();
    stop();
  });

  it('uses one sender per channel name', () => {
    const created: string[] = [];
    const Real = BroadcastChannel;
    vi.stubGlobal(
      'BroadcastChannel',
      class extends Real {
        constructor(name: string) {
          super(name);
          created.push(name);
        }
      },
    );
    postSync({ type: 'dirty' });
    postSync({ type: 'status', status: 'idle' });
    postData({ type: 'tables', tables: [] });
    expect(created).toEqual([SYNC_CHANNEL, DATA_CHANNEL]);
  });

  it('is a no-op without BroadcastChannel', () => {
    vi.stubGlobal('BroadcastChannel', undefined);
    expect(() => {
      postSync({ type: 'dirty' });
    }).not.toThrow();
    const stop = subscribeData(() => undefined);
    expect(() => {
      stop();
    }).not.toThrow();
  });

  it('never throws when posting fails', () => {
    vi.stubGlobal(
      'BroadcastChannel',
      class {
        postMessage(): void {
          throw new DOMException('closed', 'InvalidStateError');
        }
        close(): void {
          // nothing to close
        }
      },
    );
    expect(() => {
      postData({ type: 'tables', tables: ['sets'] });
    }).not.toThrow();
  });
});
