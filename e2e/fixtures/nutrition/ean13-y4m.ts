import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { writeBarcode } from 'zxing-wasm/writer';

/**
 * A fake camera feed for the Chromium scanner test (B5b-1): a short YUV4MPEG2 video of one EAN-13 barcode on a white
 * card, drawn with `zxing-wasm/writer`. Chromium reads it through
 * `--use-fake-device-for-media-stream --use-file-for-fake-video-capture=<path>` and loops it as the camera.
 *
 * The file is generated, never committed (it is a binary of about 1.4 MB): the spec writes it into the OS temp
 * directory (`tmpdir()/castiron-b5b1-fake-camera/ean13.y4m`) at module scope, before the browser launches.
 */

const WIDTH = 640;
const HEIGHT = 480;
const FRAMES = 3;
/** The barcode fills about 60% of the frame width: inside the scanner's reticle crop (70% x 35%, centered). */
const TARGET_WIDTH = 380;
const MAX_HEIGHT = 130;

type Grid = { readonly data: Uint8ClampedArray; readonly width: number; readonly height: number };

/** A one-channel (luma) rendering of the barcode with quiet zones, from the writer. */
async function symbolOf(gtin: string): Promise<Grid> {
  const result = await writeBarcode(gtin, {
    format: 'EAN-13',
    scale: 4,
    addQuietZones: true,
    addHRT: false,
  });
  if (result.error !== '') {
    throw new Error(`could not draw barcode ${gtin}: ${result.error}`);
  }
  return result.symbol;
}

/** Luma plane (WIDTH x HEIGHT, white card) with the symbol resampled (nearest neighbour) into the middle. */
function lumaFrame(symbol: Grid): Uint8Array {
  const luma = new Uint8Array(WIDTH * HEIGHT).fill(255);
  const scale = Math.min(TARGET_WIDTH / symbol.width, MAX_HEIGHT / symbol.height);
  const width = Math.max(1, Math.floor(symbol.width * scale));
  const height = Math.max(1, Math.floor(symbol.height * scale));
  const left = Math.floor((WIDTH - width) / 2);
  const top = Math.floor((HEIGHT - height) / 2);
  for (let y = 0; y < height; y += 1) {
    const sourceY = Math.min(symbol.height - 1, Math.floor(y / scale));
    for (let x = 0; x < width; x += 1) {
      const sourceX = Math.min(symbol.width - 1, Math.floor(x / scale));
      luma[(top + y) * WIDTH + left + x] = symbol.data[sourceY * symbol.width + sourceX] ?? 255;
    }
  }
  return luma;
}

/**
 * Writes `path` as a 640x480, 30 fps, 4:2:0 `.y4m` that shows `gtin` (an EAN-13 text of 13 digits).
 * Resolves when the file is on disk.
 */
export async function writeEan13Y4m(gtin: string, path: string): Promise<void> {
  if (!/^\d{13}$/.test(gtin)) throw new Error('writeEan13Y4m takes a 13-digit EAN-13 text');
  const luma = lumaFrame(await symbolOf(gtin));
  const chroma = new Uint8Array((WIDTH / 2) * (HEIGHT / 2)).fill(128);
  const header = Buffer.from(
    `YUV4MPEG2 W${String(WIDTH)} H${String(HEIGHT)} F30:1 Ip A1:1 C420jpeg\n`,
  );
  const frameMark = Buffer.from('FRAME\n');
  const parts: Buffer[] = [header];
  for (let frame = 0; frame < FRAMES; frame += 1) {
    parts.push(frameMark, Buffer.from(luma), Buffer.from(chroma), Buffer.from(chroma));
  }
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, Buffer.concat(parts));
}
