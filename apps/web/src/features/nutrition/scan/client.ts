/**
 * The main-thread side of the barcode decode worker (B5b-1 deliverable 2).
 *
 * One worker per tab, started on the first scan and released when the scanner closes. The reticle (the centered
 * ~70% × 35% of the video) is cropped here: `createImageBitmap(video, sx, sy, sw, sh)` and a transfer over Comlink, so
 * the worker never sees the whole frame. Without `OffscreenCanvas` (unverified on iOS 16.4–17) the crop is drawn on a
 * canvas element and sent as `ImageData`. At most one decode is in flight: a call made while another is pending
 * resolves to `null` at once, so a slow worker never queues frames.
 */
import * as Comlink from 'comlink';
import type { BarcodeApi, DecodedBarcode, DecodeInput } from '@/workers/barcode.worker';

export type { DecodedBarcode } from '@/workers/barcode.worker';

/** The share of the video the reticle covers. */
export const RETICLE_WIDTH = 0.7;
export const RETICLE_HEIGHT = 0.35;

export interface Crop {
  readonly sx: number;
  readonly sy: number;
  readonly sw: number;
  readonly sh: number;
}

/** The centered reticle crop of a `width` × `height` frame, in whole pixels (never empty for a non-empty frame). */
export function reticleCrop(width: number, height: number): Crop {
  const sw = Math.max(1, Math.round(width * RETICLE_WIDTH));
  const sh = Math.max(1, Math.round(height * RETICLE_HEIGHT));
  return { sx: Math.floor((width - sw) / 2), sy: Math.floor((height - sh) / 2), sw, sh };
}

type AnyApi = Comlink.Remote<BarcodeApi> | BarcodeApi;

/** A started worker; tests pass a fake. */
export interface ScanConnection {
  readonly api: AnyApi;
  /** Rejects if the worker script itself fails (pending calls would hang otherwise). */
  readonly failure?: Promise<never>;
  readonly close?: () => void;
}

export type ScanApiFactory = () => ScanConnection;

export interface ScanClient {
  /** Loads the reader. Resolves false when the scanner can't start (never retried). */
  init(): Promise<boolean>;
  /** Decodes one frame of the video's reticle. Null: nothing found, busy, or unavailable. */
  scan(video: HTMLVideoElement): Promise<DecodedBarcode | null>;
  /** Decodes pixels directly (tests, and the no-bitmap path). */
  decodeFrame(frame: DecodeInput): Promise<DecodedBarcode | null>;
  readonly failed: boolean;
  dispose(): void;
}

function defaultFactory(): ScanConnection {
  const worker = new Worker(new URL('../../../workers/barcode.worker.ts', import.meta.url), {
    type: 'module',
    name: 'castiron-barcode',
  });
  const failure = new Promise<never>((_, reject) => {
    worker.addEventListener('error', (event) => {
      event.preventDefault();
      reject(new Error('Barcode worker failed'));
    });
  });
  failure.catch(() => undefined);
  const api = Comlink.wrap<BarcodeApi>(worker);
  return {
    api,
    failure,
    close: () => {
      api[Comlink.releaseProxy]();
      worker.terminate();
    },
  };
}

function isBitmap(frame: DecodeInput): frame is ImageBitmap {
  return typeof ImageBitmap !== 'undefined' && frame instanceof ImageBitmap;
}

async function cropToFrame(video: HTMLVideoElement): Promise<DecodeInput | null> {
  const { videoWidth, videoHeight } = video;
  if (videoWidth <= 0 || videoHeight <= 0) return null;
  const { sx, sy, sw, sh } = reticleCrop(videoWidth, videoHeight);
  if (typeof OffscreenCanvas !== 'undefined' && typeof createImageBitmap === 'function') {
    return createImageBitmap(video, sx, sy, sw, sh);
  }
  const canvas = document.createElement('canvas');
  canvas.width = sw;
  canvas.height = sh;
  const context = canvas.getContext('2d', { willReadFrequently: true });
  if (!context) return null;
  context.drawImage(video, sx, sy, sw, sh, 0, 0, sw, sh);
  return context.getImageData(0, 0, sw, sh);
}

export function createScanClient(factory: ScanApiFactory = defaultFactory): ScanClient {
  let connection: ScanConnection | null = null;
  let initPromise: Promise<boolean> | null = null;
  let failed = false;
  let busy = false;

  function connect(): ScanConnection | null {
    if (failed) return null;
    if (connection) return connection;
    try {
      connection = factory();
      return connection;
    } catch {
      failed = true;
      return null;
    }
  }

  async function guarded<T>(run: (api: AnyApi) => Promise<T> | T, fallback: T): Promise<T> {
    const current = connect();
    if (!current) return fallback;
    try {
      const work = Promise.resolve(run(current.api));
      return await (current.failure ? Promise.race([work, current.failure]) : work);
    } catch {
      failed = true;
      return fallback;
    }
  }

  const client: ScanClient = {
    get failed() {
      return failed;
    },
    init() {
      initPromise ??= guarded(async (api) => {
        await api.init();
        return true;
      }, false);
      return initPromise;
    },
    async decodeFrame(frame) {
      if (busy || failed) {
        if (isBitmap(frame)) frame.close();
        return null;
      }
      busy = true;
      try {
        const sent = isBitmap(frame) ? Comlink.transfer(frame, [frame]) : frame;
        // A decode that throws means the reader or its worker died: the client is marked failed (the scanner shows
        // "Scanner unavailable") and nothing retries.
        return await guarded((api) => api.decode(sent), null);
      } finally {
        busy = false;
      }
    },
    async scan(video) {
      if (busy || failed) return null;
      const frame = await cropToFrame(video).catch(() => null);
      if (frame === null) return null;
      return client.decodeFrame(frame);
    },
    dispose() {
      connection?.close?.();
      connection = null;
      initPromise = null;
      busy = false;
    },
  };
  return client;
}

let shared: ScanClient | null = null;

/** The tab's scan client, created on first use. */
export function getScanClient(): ScanClient {
  shared ??= createScanClient();
  return shared;
}

/** Releases the shared client's worker (the scanner closing); the next scan starts a fresh one. */
export function releaseScanClient(): void {
  shared?.dispose();
  shared = null;
}

/** Test hook: replaces (or with no argument, clears) the shared client. */
export function setScanClientForTests(client: ScanClient | null): void {
  shared?.dispose();
  shared = client;
}
