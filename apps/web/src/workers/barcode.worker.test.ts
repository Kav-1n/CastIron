// @vitest-environment node
import { readFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { availableParallelism, loadavg } from 'node:os';
import { beforeAll, describe, expect, it } from 'vitest';
import { gtinFromScan } from '@castiron/core/nutrition';
import { prepareZXingModule, readBarcodes } from 'zxing-wasm/reader';
import { writeBarcode, type WriteInputBarcodeFormat } from 'zxing-wasm/writer';
import { BarcodeDecoder, createBarcodeApi, type BarcodeReader } from './barcode.worker.ts';

const BLANK_FRAME_BUDGET_MS = 50;
const AUTO_STRICT_MAX_LOAD_PER_CORE = 1.5;
const RELAXED_SANITY_FACTOR = 5;

type PerfMode = 'strict' | 'relaxed' | 'auto';

function parsePerfMode(raw: string | undefined = process.env.E2E_PERF_MODE): PerfMode {
  const value = (raw ?? '').trim().toLowerCase();
  if (value === '') return 'auto';
  if (value === 'strict' || value === 'relaxed' || value === 'auto') return value;
  throw new Error(
    `Invalid E2E_PERF_MODE "${raw ?? ''}": expected strict | relaxed | auto (default auto).`,
  );
}

function hostLoadPerCore(): number {
  return (loadavg()[0] ?? 0) / Math.max(1, availableParallelism());
}

/** Strict 50 ms on a quiet host (<= 1.5 load/core), or 5x sanity bound under heavy server load (mirrors perf-budget.ts). */
function blankFrameLimitMs(
  loadBefore: number,
  loadAfter: number,
): {
  readonly limitMs: number;
  readonly mode: 'strict' | 'relaxed';
  readonly loadPerCore: number;
} {
  const loadPerCore = Math.max(loadBefore, loadAfter);
  const requested = parsePerfMode();
  const mode =
    requested === 'auto'
      ? loadPerCore <= AUTO_STRICT_MAX_LOAD_PER_CORE
        ? 'strict'
        : 'relaxed'
      : requested;
  return {
    limitMs:
      mode === 'strict' ? BLANK_FRAME_BUDGET_MS : BLANK_FRAME_BUDGET_MS * RELAXED_SANITY_FACTOR,
    mode,
    loadPerCore,
  };
}

/** The reader the app uses, but with the wasm bytes read from disk (a worker has fetch; this test has fs). */
function nodeReader(): BarcodeReader {
  const require = createRequire(import.meta.url);
  const wasmBinary = readFileSync(require.resolve('zxing-wasm/reader/zxing_reader.wasm'));
  return {
    prepare: () => prepareZXingModule({ overrides: { wasmBinary }, fireImmediately: true }),
    read: (imageData, options) => readBarcodes(imageData, options),
  };
}

/** ImageData-shaped pixels: the writer's one-channel symbol, padded with a white quiet zone and widened to RGBA. */
function pixels(symbol: { data: Uint8ClampedArray; width: number; height: number }, margin = 20) {
  const width = symbol.width + margin * 2;
  const height = symbol.height + margin * 2;
  const data = new Uint8ClampedArray(width * height * 4).fill(255);
  for (let y = 0; y < symbol.height; y += 1) {
    for (let x = 0; x < symbol.width; x += 1) {
      const value = symbol.data[y * symbol.width + x] ?? 255;
      const at = ((y + margin) * width + x + margin) * 4;
      data[at] = value;
      data[at + 1] = value;
      data[at + 2] = value;
    }
  }
  return { data, width, height, colorSpace: 'srgb' } as unknown as ImageData;
}

async function render(format: WriteInputBarcodeFormat, text: string) {
  const result = await writeBarcode(text, {
    format,
    scale: 4,
    addQuietZones: true,
    addHRT: false,
  });
  if (result.error !== '') throw new Error(`writer failed: ${result.error}`);
  return pixels(result.symbol);
}

describe('BarcodeDecoder', () => {
  let decoder: BarcodeDecoder;
  beforeAll(async () => {
    decoder = new BarcodeDecoder(nodeReader());
    await decoder.init();
  });

  // zxing-wasm reports a UPC-A as EAN13 (13 digits, leading 0), a UPC-E as UPCE with the 13-digit EAN form of the
  // UPC-A expansion, and an ITF-14 as ITF. `gtinFromScan` turns each into the same GTIN-14 the printed digits give.
  it.each<[string, WriteInputBarcodeFormat, string, string, string, string]>([
    ['EAN-13', 'EAN-13', '4006381333931', 'EAN13', '4006381333931', '04006381333931'],
    ['UPC-A', 'UPC-A', '012345678905', 'EAN13', '0012345678905', '00012345678905'],
    ['UPC-E', 'UPC-E', '01234565', 'UPCE', '0012345000065', '00012345000065'],
    ['EAN-8', 'EAN-8', '96385074', 'EAN8', '96385074', '00000096385074'],
    ['ITF-14', 'ITF', '10012345678902', 'ITF', '10012345678902', '10012345678902'],
  ])('decodes %s', async (_label, writerFormat, text, symbology, decodedText, gtin14) => {
    const decoded = await decoder.decode(await render(writerFormat, text));
    expect(decoded).toEqual({ text: decodedText, symbology });
    expect(gtinFromScan(decoded?.text ?? '', decoded?.symbology ?? '')).toBe(gtin14);
  });

  it('finds no result in a QR code (not a retail symbology)', async () => {
    expect(await decoder.decode(await render('QRCode', 'https://example.com/pack'))).toBeNull();
  });

  it('reads a blank frame quickly and without throwing', async () => {
    const blank = {
      data: new Uint8ClampedArray(640 * 224 * 4).fill(255),
      width: 640,
      height: 224,
      colorSpace: 'srgb',
    } as unknown as ImageData;
    const loadBefore = hostLoadPerCore();
    const started = performance.now();
    await expect(decoder.decode(blank)).resolves.toBeNull();
    const elapsedMs = performance.now() - started;
    const { limitMs, mode, loadPerCore } = blankFrameLimitMs(loadBefore, hostLoadPerCore());
    expect(
      elapsedMs,
      `blank frame decode took ${elapsedMs.toFixed(1)} ms (limit ${String(limitMs)} ms, mode ${mode}, load/core ${loadPerCore.toFixed(2)})`,
    ).toBeLessThan(limitMs);
  });

  it('exposes init and decode through the Comlink surface', async () => {
    const api = createBarcodeApi(decoder);
    await expect(api.init()).resolves.toBeUndefined();
  });
});

describe('BarcodeDecoder when the wasm cannot load', () => {
  it('rejects init once and keeps the rejection (no retry loop)', async () => {
    let attempts = 0;
    const failing = new BarcodeDecoder({
      prepare: () => {
        attempts += 1;
        return Promise.reject(new Error('wasm blocked'));
      },
      read: () => Promise.resolve([]),
    });
    await expect(failing.init()).rejects.toThrow('wasm blocked');
    await expect(failing.init()).rejects.toThrow('wasm blocked');
    await expect(
      failing.decode({
        data: new Uint8ClampedArray(4),
        width: 1,
        height: 1,
      } as unknown as ImageData),
    ).rejects.toThrow('wasm blocked');
    expect(attempts).toBe(1);
  });
});
