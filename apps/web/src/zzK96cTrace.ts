/* Throwaway K96c IndexedDB transaction trace. Never committed. */
type Rec = {
  ctx: string;
  id: number;
  mode: string;
  scope: string[];
  t0: number;
  t1?: number;
  first?: number;
  end?: string;
  reqs: number;
  stack: string;
};
const g = globalThis as unknown as {
  __idbTrace?: Rec[];
  __idbTraceInstalled?: boolean;
  __longTasks?: { t: number; d: number }[];
  document?: unknown;
};
const ctx = typeof g.document === 'undefined' ? 'worker:' + String((globalThis as { name?: string }).name ?? '') : 'page';
const abs = (): number => performance.timeOrigin + performance.now();
export function installK96c(): void {
(Error as unknown as { stackTraceLimit: number }).stackTraceLimit = 50;
if (!g.__idbTraceInstalled && typeof IDBDatabase !== 'undefined') {
  g.__idbTraceInstalled = true;
  const chan = typeof BroadcastChannel === 'undefined' ? null : new BroadcastChannel('k96c-trace');
  if (ctx === 'page') {
    g.__idbTrace = [];
    chan?.addEventListener('message', (e: MessageEvent<Rec>) => {
      g.__idbTrace?.push(e.data);
    });
    try {
      g.__longTasks = [];
      new PerformanceObserver((list) => {
        for (const en of list.getEntries())
          g.__longTasks?.push({ t: performance.timeOrigin + en.startTime, d: en.duration });
      }).observe({ type: 'longtask', buffered: true });
    } catch {
      /* no longtask */
    }
  }
  let next = 0;
  const txRec = new WeakMap<IDBTransaction, Rec>();
  const emit = (r: Rec): void => {
    if (ctx === 'page') g.__idbTrace?.push(r);
    else chan?.postMessage(r);
  };
  const orig = IDBDatabase.prototype.transaction;
  IDBDatabase.prototype.transaction = function (this: IDBDatabase, ...args: unknown[]) {
    const tx = (orig as (...a: unknown[]) => IDBTransaction).apply(this, args);
    const s = args[0];
    const rec: Rec = {
      ctx,
      id: next++,
      mode: String(args[1] ?? 'readonly'),
      scope: (Array.isArray(s) ? s : [s]).map(String),
      t0: abs(),
      reqs: 0,
      stack: (new Error().stack ?? '').split('\n').slice(2, 14).join(' | '),
    };
    txRec.set(tx, rec);
    const done = (kind: string) => () => {
      rec.t1 = abs();
      rec.end = kind;
      emit(rec);
    };
    tx.addEventListener('complete', done('complete'));
    tx.addEventListener('abort', done('abort'));
    return tx;
  } as typeof IDBDatabase.prototype.transaction;
  const wrap = (proto: object, names: string[], getTx: (o: unknown) => IDBTransaction): void => {
    for (const n of names) {
      const p = proto as Record<string, unknown>;
      const f = p[n];
      if (typeof f !== 'function') continue;
      p[n] = function (this: unknown, ...a: unknown[]) {
        const req = (f as (...x: unknown[]) => IDBRequest).apply(this, a);
        const rec = txRec.get(getTx(this));
        if (rec) {
          rec.reqs++;
          if (rec.first === undefined) {
            req.addEventListener('success', () => {
              if (rec.first === undefined) rec.first = abs();
            });
          }
        }
        return req;
      };
    }
  };
  const names = ['get', 'getAll', 'getAllKeys', 'getKey', 'put', 'add', 'delete', 'clear', 'count', 'openCursor', 'openKeyCursor'];
  wrap(IDBObjectStore.prototype, names, (o) => (o as IDBObjectStore).transaction);
  wrap(IDBIndex.prototype, names, (o) => (o as IDBIndex).objectStore.transaction);
}
}

