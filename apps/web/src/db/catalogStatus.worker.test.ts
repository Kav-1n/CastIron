import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetLog, setLogSink, type LogEntry } from '../lib/log.ts';
import {
  getCatalogLoadState,
  loadCatalog,
  reloadCatalog,
  resetCatalogLoadState,
} from './catalogStatus.ts';

// Which path a load takes (PERF-K99): the catalog worker first, the in-process loader when the worker gives no result.
const worker = vi.hoisted(() => ({ run: vi.fn<() => Promise<string | null>>() }));
const loader = vi.hoisted(() => ({ run: vi.fn<(options: unknown) => Promise<string>>() }));

vi.mock('./catalogWorker.ts', () => ({ runCatalogLoadInWorker: worker.run }));
vi.mock('./catalog.ts', () => ({ runCatalogLoad: loader.run }));

afterEach(() => {
  resetCatalogLoadState();
  resetLog();
  worker.run.mockReset();
  loader.run.mockReset();
});

describe('loadCatalog', () => {
  it('requests verification in the worker and in its fallback for Diagnostics', async () => {
    worker.run.mockResolvedValue(null);
    loader.run.mockResolvedValue('unchanged');
    expect(await reloadCatalog()).toBe('unchanged');
    expect(worker.run).toHaveBeenCalledWith(undefined, true);
    expect(loader.run).toHaveBeenCalledWith({ verifyCounts: true });
  });

  it('runs a default load in the catalog worker and takes its result', async () => {
    worker.run.mockResolvedValue('updated');
    expect(await loadCatalog()).toBe('updated');
    expect(worker.run).toHaveBeenCalledTimes(1);
    expect(loader.run).not.toHaveBeenCalled();
    expect(getCatalogLoadState()).toEqual({ running: false, lastResult: 'updated' });
  });

  it('does not run a failed worker load again in-process', async () => {
    worker.run.mockResolvedValue('failed');
    expect(await loadCatalog()).toBe('failed');
    expect(loader.run).not.toHaveBeenCalled();
  });

  it('falls back to the in-process loader when the worker gives no result', async () => {
    worker.run.mockResolvedValue(null);
    loader.run.mockResolvedValue('updated');
    expect(await loadCatalog()).toBe('updated');
    expect(loader.run).toHaveBeenCalledWith({});
  });

  it('falls back to the in-process loader when the worker client fails', async () => {
    worker.run.mockRejectedValue(new Error('Failed to fetch dynamically imported module'));
    loader.run.mockResolvedValue('unchanged');
    expect(await loadCatalog()).toBe('unchanged');
    expect(loader.run).toHaveBeenCalledTimes(1);
  });

  // Review n1: the fallback after a failed client import leaves a diagnostics line, like every other worker failure.
  it('logs worker.failed with reason import when the worker client fails to load', async () => {
    const logs: LogEntry[] = [];
    setLogSink((entry) => {
      logs.push(entry);
    });
    const err = new TypeError('Failed to fetch dynamically imported module');
    worker.run.mockRejectedValue(err);
    loader.run.mockResolvedValue('updated');
    expect(await loadCatalog()).toBe('updated');
    expect(logs).toMatchObject([
      {
        level: 'warn',
        area: 'catalog',
        code: 'worker.failed',
        data: { reason: 'import', error: 'TypeError' },
      },
    ]);
  });

  it('runs a load with options in-process, without the worker', async () => {
    loader.run.mockResolvedValue('unchanged');
    const options = { chunkSize: 10 };
    expect(await loadCatalog(options)).toBe('unchanged');
    expect(worker.run).not.toHaveBeenCalled();
    expect(loader.run).toHaveBeenCalledWith(options);
  });

  it('joins a running worker load instead of starting another', async () => {
    let finish: (result: string) => void = () => undefined;
    worker.run.mockReturnValue(
      new Promise((resolve) => {
        finish = resolve;
      }),
    );
    const first = loadCatalog();
    const second = loadCatalog();
    expect(second).toBe(first);
    await vi.waitFor(() => {
      expect(worker.run).toHaveBeenCalledTimes(1);
    });
    finish('updated');
    expect(await first).toBe('updated');
    expect(worker.run).toHaveBeenCalledTimes(1);
  });
});
