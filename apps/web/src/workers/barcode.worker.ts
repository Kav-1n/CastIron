/**
 * Barcode decode worker (B5b-1, ADR-0001 §4, ARCHITECTURE §11.3).
 *
 * zxing-wasm 3.1.8 (`zxing-wasm/reader`, Apache-2.0, ~370 KB wasm) reads one cropped camera frame at a time. The main
 * thread crops the reticle area with `createImageBitmap(video, sx, sy, sw, sh)` and transfers the bitmap; this worker
 * draws it onto an `OffscreenCanvas`, reads the pixels and decodes them with the five retail formats only
 * (`SCAN_FORMATS`: EAN-13, UPC-A, UPC-E, EAN-8, ITF-14). The wasm is served from the app's own origin
 * (`wasm-unsafe-eval` is already in the CSP) and is not fetched until `init()`.
 *
 * One `init()` per worker: `prepareZXingModule` rejecting (blocked wasm, offline first visit, old WebKit) rejects
 * `init()` once and the screen shows "Scanner unavailable" with manual entry; nothing retries in a loop.
 *
 * `BarcodeDecoder` is exported for unit tests (they pass a reader built on the wasm bytes read from disk); `Comlink.expose`
 * runs only when this module is the top level of a dedicated worker.
 */
import * as Comlink from 'comlink';
import { readBarcodes, prepareZXingModule, type ReaderOptions } from 'zxing-wasm/reader';
import wasmUrl from 'zxing-wasm/reader/zxing_reader.wasm?url';

/** The symbologies a retail pack carries; zxing-wasm's own names. */
export const READER_FORMATS = ['EAN13', 'UPCA', 'UPCE', 'EAN8', 'ITF14', 'ITF'] as const;

/** A decoded code: its text and the symbology zxing-wasm reported. */
export interface DecodedBarcode {
  readonly text: string;
  readonly symbology: string;
}

/** A frame the decoder can read: a transferred bitmap, or pixels (unit tests and the no-OffscreenCanvas fallback). */
export type DecodeInput = ImageBitmap | ImageData;

/** What the decoder needs from zxing-wasm; tests swap in one prepared from the wasm file's bytes. */
export interface BarcodeReader {
  /** Loads the wasm. Rejects when it can't be loaded. */
  prepare(): Promise<unknown>;
  read(
    imageData: ImageData,
    options: ReaderOptions,
  ): Promise<readonly { text: string; format: string; isValid: boolean }[]>;
}

/** The zxing-wasm reader, with its wasm served from this origin. */
export function createZxingReader(): BarcodeReader {
  return {
    prepare: () =>
      prepareZXingModule({
        overrides: { locateFile: () => wasmUrl },
        fireImmediately: true,
      }),
    read: (imageData, options) => readBarcodes(imageData, options),
  };
}

const READER_OPTIONS: ReaderOptions = {
  formats: ['EAN13', 'UPCA', 'UPCE', 'EAN8', 'ITF14'],
  tryHarder: true,
  maxNumberOfSymbols: 1,
};

function isImageBitmap(input: DecodeInput): input is ImageBitmap {
  return typeof ImageBitmap !== 'undefined' && input instanceof ImageBitmap;
}

/**
 * A bitmap's pixels. `OffscreenCanvas` first; a worker without a 2D offscreen context falls back to a canvas element
 * when there is a document (never in a dedicated worker, so there the decoder reports the frame unreadable).
 */
function pixelsOf(bitmap: ImageBitmap): ImageData | null {
  const { width, height } = bitmap;
  if (typeof OffscreenCanvas !== 'undefined') {
    const context = new OffscreenCanvas(width, height).getContext('2d', {
      willReadFrequently: true,
    });
    if (context) {
      context.drawImage(bitmap, 0, 0);
      return context.getImageData(0, 0, width, height);
    }
  }
  if (typeof document !== 'undefined') {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const context = canvas.getContext('2d', { willReadFrequently: true });
    if (context) {
      context.drawImage(bitmap, 0, 0);
      return context.getImageData(0, 0, width, height);
    }
  }
  return null;
}

export class BarcodeDecoder {
  private ready: Promise<void> | null = null;
  private readonly reader: BarcodeReader;

  constructor(reader: BarcodeReader = createZxingReader()) {
    this.reader = reader;
  }

  /** Loads the wasm once. A rejection is cached: the caller shows the unavailable state, nothing retries. */
  init(): Promise<void> {
    this.ready ??= Promise.resolve(this.reader.prepare()).then(() => undefined);
    return this.ready;
  }

  /**
   * Decodes one frame: the first valid symbol, or null (nothing found, an unsupported code such as a QR code, or an
   * unreadable frame). Never throws for a bad frame. The bitmap is always closed.
   */
  async decode(input: DecodeInput): Promise<DecodedBarcode | null> {
    try {
      await this.init();
      const imageData = isImageBitmap(input) ? pixelsOf(input) : input;
      if (imageData === null) return null;
      const results = await this.reader.read(imageData, READER_OPTIONS);
      for (const result of results) {
        if (!result.isValid || !(READER_FORMATS as readonly string[]).includes(result.format)) {
          continue;
        }
        return { text: result.text, symbology: result.format };
      }
      return null;
    } finally {
      if (isImageBitmap(input)) input.close();
    }
  }
}

/** The Comlink surface (`init` rejects when the scanner can't start; `decode` takes a transferred bitmap). */
export interface BarcodeApi {
  init(): Promise<void>;
  decode(frame: DecodeInput): Promise<DecodedBarcode | null>;
}

export function createBarcodeApi(decoder: BarcodeDecoder): BarcodeApi {
  return {
    init: () => decoder.init(),
    decode: (frame) => decoder.decode(frame),
  };
}

function isDedicatedWorkerScope(): boolean {
  const scope = globalThis as {
    WorkerGlobalScope?: unknown;
    importScripts?: unknown;
    document?: unknown;
  };
  return (
    typeof scope.WorkerGlobalScope === 'function' &&
    typeof scope.importScripts === 'function' &&
    scope.document === undefined
  );
}

if (isDedicatedWorkerScope()) {
  Comlink.expose(createBarcodeApi(new BarcodeDecoder()));
}
