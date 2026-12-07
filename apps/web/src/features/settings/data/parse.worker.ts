/**
 * Dedicated Web Worker for off-main-thread `JSON.parse` of Castiron backup files over 5 MB
 * (`B8.md` deliverable 8). Zero imports so the worker chunk is tiny and self-contained.
 */

export type ParseWorkerResponse =
  | { readonly ok: true; readonly parsed: unknown }
  | { readonly ok: false };

const workerScope = self as unknown as {
  onmessage: ((event: MessageEvent<unknown>) => void) | null;
  postMessage: (msg: ParseWorkerResponse) => void;
};

workerScope.onmessage = (event: MessageEvent<unknown>) => {
  if (typeof event.data !== 'string') {
    workerScope.postMessage({ ok: false });
    return;
  }
  try {
    const parsed: unknown = JSON.parse(event.data);
    workerScope.postMessage({ ok: true, parsed });
  } catch {
    workerScope.postMessage({ ok: false });
  }
};
