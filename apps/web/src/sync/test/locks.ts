/**
 * A Web Locks stand-in for one lock name with `steal` (https://w3c.github.io/web-locks/#dom-lockmanager-request):
 * one holder at a time, a FIFO queue, a queued request withdrawn by its `signal`, and a steal that is granted at once
 * ahead of the queue while the previous holder's request rejects with an `AbortError` (its callback keeps running).
 */
import type { LockManagerLike } from '../lock.ts';

export interface LockEvent {
  readonly type: 'request' | 'grant' | 'release' | 'stolen' | 'withdrawn';
  readonly id: number;
  readonly steal: boolean;
}

export interface FakeLocks extends LockManagerLike {
  /** The id of the request holding the lock, or null. */
  held(): number | null;
  /** Requests waiting for the lock. */
  queued(): number;
  readonly events: LockEvent[];
}

interface Pending {
  readonly id: number;
  readonly steal: boolean;
  readonly callback: (lock: unknown) => Promise<unknown>;
  readonly resolve: (value: unknown) => void;
  readonly reject: (reason: unknown) => void;
  readonly signal: AbortSignal | undefined;
  readonly onAbort: () => void;
}

function abortError(): DOMException {
  return new DOMException('The lock request was aborted.', 'AbortError');
}

export function createFakeLocks(): FakeLocks {
  const queue: Pending[] = [];
  const events: LockEvent[] = [];
  let holder: Pending | null = null;
  let nextId = 1;

  function grant(request: Pending): void {
    holder = request;
    events.push({ type: 'grant', id: request.id, steal: request.steal });
    // Like the browser, the callback runs in a later task, and the lock is released when its promise settles.
    void Promise.resolve()
      .then(() => request.callback({ name: 'castiron-sync' }))
      .then(
        (value) => {
          finish(request);
          request.resolve(value);
        },
        (error: unknown) => {
          finish(request);
          request.reject(error);
        },
      );
  }

  function finish(request: Pending): void {
    // A stolen holder's callback ending does not release the lock it no longer holds.
    if (holder !== request) return;
    holder = null;
    events.push({ type: 'release', id: request.id, steal: request.steal });
    const next = queue.shift();
    if (next !== undefined) {
      next.signal?.removeEventListener('abort', next.onAbort);
      grant(next);
    }
  }

  return {
    events,
    held: () => holder?.id ?? null,
    queued: () => queue.length,
    request(_name, options, callback) {
      if (options.steal === true && options.signal !== undefined) {
        return Promise.reject(new DOMException('steal with signal', 'NotSupportedError'));
      }
      if (options.signal?.aborted === true) return Promise.reject(abortError());
      return new Promise((resolve, reject) => {
        const id = nextId;
        nextId += 1;
        const request: Pending = {
          id,
          steal: options.steal === true,
          callback,
          resolve,
          reject,
          signal: options.signal,
          onAbort: () => {
            const index = queue.indexOf(request);
            if (index < 0) return;
            queue.splice(index, 1);
            events.push({ type: 'withdrawn', id, steal: false });
            reject(abortError());
          },
        };
        events.push({ type: 'request', id, steal: request.steal });
        if (request.steal) {
          const previous = holder;
          if (previous !== null) {
            events.push({ type: 'stolen', id: previous.id, steal: previous.steal });
            previous.reject(abortError());
          }
          grant(request);
          return;
        }
        options.signal?.addEventListener('abort', request.onAbort);
        if (holder === null && queue.length === 0) grant(request);
        else queue.push(request);
      });
    },
  };
}
