import { describe, expect, it, vi } from 'vitest';
import { createScanClient, reticleCrop, type ScanConnection } from './client';

describe('reticleCrop', () => {
  it('is the centered 70% x 35% of the frame in whole pixels', () => {
    expect(reticleCrop(1280, 720)).toEqual({ sx: 192, sy: 234, sw: 896, sh: 252 });
    expect(reticleCrop(720, 1280)).toEqual({ sx: 108, sy: 416, sw: 504, sh: 448 });
  });

  it('never returns an empty crop', () => {
    expect(reticleCrop(1, 1)).toEqual({ sx: 0, sy: 0, sw: 1, sh: 1 });
  });
});

function frame(): ImageData {
  return { data: new Uint8ClampedArray(4), width: 1, height: 1, colorSpace: 'srgb' };
}

function connection(
  api: Partial<{ init: () => Promise<void>; decode: (f: unknown) => Promise<unknown> }>,
): {
  readonly connection: ScanConnection;
  readonly close: ReturnType<typeof vi.fn>;
} {
  const close = vi.fn();
  return {
    close,
    connection: {
      api: {
        init: api.init ?? (() => Promise.resolve()),
        decode: api.decode ?? (() => Promise.resolve(null)),
      } as never,
      close,
    },
  };
}

describe('createScanClient', () => {
  it('starts one worker lazily and reuses it', async () => {
    const { connection: conn } = connection({});
    const factory = vi.fn(() => conn);
    const client = createScanClient(factory);
    expect(factory).not.toHaveBeenCalled();
    await expect(client.init()).resolves.toBe(true);
    await client.init();
    await client.decodeFrame(frame());
    expect(factory).toHaveBeenCalledTimes(1);
  });

  it('allows one decode in flight: a call made meanwhile resolves null without reaching the worker', async () => {
    let finish: (value: unknown) => void = () => undefined;
    const decode = vi.fn(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        }),
    );
    const client = createScanClient(() => connection({ decode }).connection);
    const first = client.decodeFrame(frame());
    await expect(client.decodeFrame(frame())).resolves.toBeNull();
    expect(decode).toHaveBeenCalledTimes(1);
    finish({ text: '012345678905', format: 'UPCA' });
    await expect(first).resolves.toEqual({ text: '012345678905', format: 'UPCA' });
    const third = client.decodeFrame(frame());
    expect(decode).toHaveBeenCalledTimes(2);
    finish(null);
    await expect(third).resolves.toBeNull();
  });

  it('is failed (and stays failed) when the factory throws, init rejects or a decode throws', async () => {
    const throwing = createScanClient(() => {
      throw new Error('no workers');
    });
    await expect(throwing.init()).resolves.toBe(false);
    expect(throwing.failed).toBe(true);
    await expect(throwing.decodeFrame(frame())).resolves.toBeNull();

    const badInit = createScanClient(
      () => connection({ init: () => Promise.reject(new Error('wasm failed to load')) }).connection,
    );
    await expect(badInit.init()).resolves.toBe(false);
    expect(badInit.failed).toBe(true);

    const badDecode = createScanClient(
      () => connection({ decode: () => Promise.reject(new Error('reader died')) }).connection,
    );
    await expect(badDecode.decodeFrame(frame())).resolves.toBeNull();
    expect(badDecode.failed).toBe(true);
  });

  it('fails when the worker script itself errors while a call is pending', async () => {
    let reject: (reason: Error) => void = () => undefined;
    const failure = new Promise<never>((_, rej) => {
      reject = rej;
    });
    failure.catch(() => undefined);
    const client = createScanClient(() => ({
      api: {
        init: () => new Promise(() => undefined),
        decode: () => Promise.resolve(null),
      } as never,
      failure,
    }));
    const init = client.init();
    reject(new Error('Barcode worker failed'));
    await expect(init).resolves.toBe(false);
    expect(client.failed).toBe(true);
  });

  it('dispose closes the worker and the next call starts a fresh one', async () => {
    const first = connection({});
    const second = connection({});
    const factory = vi
      .fn()
      .mockReturnValueOnce(first.connection)
      .mockReturnValueOnce(second.connection);
    const client = createScanClient(factory);
    await client.init();
    client.dispose();
    expect(first.close).toHaveBeenCalledTimes(1);
    await client.init();
    expect(factory).toHaveBeenCalledTimes(2);
  });
});
