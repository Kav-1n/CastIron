import { afterEach, describe, expect, it, vi } from 'vitest';
import { getCatalogLoadState, loadCatalog, resetCatalogLoadState } from './catalogStatus.ts';

// Which path a load takes (PERF-K99): the catalog worker first, the in-process loader when the worker gives no result.
const worker = vi.hoisted(() => ({ run: vi.fn<() => Promise<string | null>>() }));
const loader = vi.hoisted(() => ({ run: vi.fn<(options: unknown) => Promise<string>>() }));

vi.mock('./catalogWorker.ts', () => ({ runCatalogLoadInWorker: worker.run }));
vi.mock('./catalog.ts', () => ({ runCatalogLoad: loader.run }));

afterEach(() => {
  resetCatalogLoadState();
  worker.run.mockReset();
  loader.run.mockReset();
});

describe('loadCatalog', () => {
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
