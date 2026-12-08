import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  browserPhotoDeps,
  fitWithin,
  preparePhoto,
  toPng,
  type BitmapLike,
  type CanvasLike,
  type PhotoDeps,
} from './photo';

describe('fitWithin', () => {
  it.each([
    [4032, 3024, 2048, 1536],
    [3000, 2000, 2048, 1365],
    [1000, 800, 1000, 800],
    [2048, 2048, 2048, 2048],
    [1, 10000, 1, 2048],
    [3024, 4032, 1536, 2048],
    [10000, 1, 2048, 1],
  ])('%i × %i becomes %i × %i', (width, height, outWidth, outHeight) => {
    expect(fitWithin(width, height)).toEqual({ width: outWidth, height: outHeight });
  });
});

interface Fakes {
  readonly deps: PhotoDeps;
  readonly bitmap: { width: number; height: number; close: ReturnType<typeof vi.fn> };
  readonly canvas: {
    width: number;
    height: number;
    sizesAtDraw: { width: number; height: number }[];
    fills: string[];
    toBlobArgs: { type?: string | undefined; quality?: number | undefined }[];
  };
  readonly widthHistory: number[];
}

function fakes(options: {
  readonly size?: { width: number; height: number };
  readonly decode?: () => Promise<BitmapLike>;
  readonly context?: boolean;
  readonly blob?: Blob | null | 'throw';
}): Fakes {
  const bitmap = {
    width: options.size?.width ?? 4032,
    height: options.size?.height ?? 3024,
    close: vi.fn(),
  };
  const widthHistory: number[] = [];
  let width = 0;
  const canvas: Fakes['canvas'] = {
    width: 0,
    height: 0,
    sizesAtDraw: [],
    fills: [],
    toBlobArgs: [],
  };
  const canvasLike: CanvasLike = {
    get width() {
      return width;
    },
    set width(value: number) {
      width = value;
      widthHistory.push(value);
      canvas.width = value;
    },
    get height() {
      return canvas.height;
    },
    set height(value: number) {
      canvas.height = value;
    },
    getContext: () =>
      options.context === false
        ? null
        : {
            fillStyle: '',
            fillRect: () => {
              canvas.fills.push('fill');
            },
            drawImage: (_image, _x, _y, drawWidth, drawHeight) => {
              canvas.sizesAtDraw.push({ width: drawWidth, height: drawHeight });
            },
          },
    toBlob: (callback, type, quality) => {
      canvas.toBlobArgs.push({ type, quality });
      if (options.blob === 'throw') throw new Error('toBlob failed');
      callback(
        options.blob === undefined
          ? new Blob([new Uint8Array([1, 2, 3])], { type: type ?? 'image/png' })
          : options.blob,
      );
    },
  };
  return {
    deps: {
      decode: options.decode ?? (() => Promise.resolve(bitmap)),
      createCanvas: () => canvasLike,
    },
    bitmap,
    canvas,
    widthHistory,
  };
}

function emptied(f: Fakes): void {
  expect(f.bitmap.close).toHaveBeenCalledTimes(1);
  expect(f.canvas.width).toBe(0);
  expect(f.canvas.height).toBe(0);
}

describe('preparePhoto', () => {
  it('draws at most 2,048 px on the long edge and returns a JPEG File named castiron-meal.jpg', async () => {
    const f = fakes({});
    const result = await preparePhoto(new Blob(['x']), f.deps);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.width).toBe(2048);
    expect(result.height).toBe(1536);
    expect(result.photo).toBeInstanceOf(File);
    expect(result.photo.name).toBe('castiron-meal.jpg');
    expect(result.photo.type).toBe('image/jpeg');
    expect(f.canvas.sizesAtDraw).toEqual([{ width: 2048, height: 1536 }]);
    expect(f.canvas.toBlobArgs).toEqual([{ type: 'image/jpeg', quality: 0.85 }]);
    emptied(f);
  });

  it('paints a white background first, so a transparent PNG does not turn black', async () => {
    const f = fakes({ size: { width: 100, height: 50 } });
    await preparePhoto(new Blob(['x']), f.deps);
    expect(f.canvas.fills).toEqual(['fill']);
  });

  it('never upscales a small photo', async () => {
    const f = fakes({ size: { width: 640, height: 480 } });
    const result = await preparePhoto(new Blob(['x']), f.deps);
    expect(result).toMatchObject({ ok: true, width: 640, height: 480 });
    emptied(f);
  });

  it('gives { ok: false } when the decode rejects, and never touches a canvas', async () => {
    const f = fakes({ decode: () => Promise.reject(new Error('HEIC')) });
    expect(await preparePhoto(new Blob(['x']), f.deps)).toEqual({ ok: false });
    expect(f.canvas.sizesAtDraw).toEqual([]);
  });

  it('gives { ok: false } for a 0 × 0 bitmap, and closes it', async () => {
    const f = fakes({ size: { width: 0, height: 0 } });
    expect(await preparePhoto(new Blob(['x']), f.deps)).toEqual({ ok: false });
    expect(f.bitmap.close).toHaveBeenCalledTimes(1);
  });

  it('gives { ok: false } and empties the canvas when there is no 2D context', async () => {
    const f = fakes({ context: false });
    expect(await preparePhoto(new Blob(['x']), f.deps)).toEqual({ ok: false });
    emptied(f);
  });

  it('gives { ok: false } and empties the canvas for a null blob', async () => {
    const f = fakes({ blob: null });
    expect(await preparePhoto(new Blob(['x']), f.deps)).toEqual({ ok: false });
    emptied(f);
  });

  it('gives { ok: false } and empties the canvas for a zero-size blob', async () => {
    const f = fakes({ blob: new Blob([]) });
    expect(await preparePhoto(new Blob(['x']), f.deps)).toEqual({ ok: false });
    emptied(f);
  });

  it('gives { ok: false } and empties the canvas when toBlob throws', async () => {
    const f = fakes({ blob: 'throw' });
    expect(await preparePhoto(new Blob(['x']), f.deps)).toEqual({ ok: false });
    emptied(f);
  });
});

describe('toPng', () => {
  it('re-draws the photo at its own size and encodes a PNG', async () => {
    const f = fakes({ size: { width: 1920, height: 1080 } });
    const blob = await toPng(new Blob(['x']), f.deps);
    expect(blob.type).toBe('image/png');
    expect(f.canvas.sizesAtDraw).toEqual([{ width: 1920, height: 1080 }]);
    expect(f.canvas.toBlobArgs).toEqual([{ type: 'image/png', quality: undefined }]);
    expect(f.canvas.fills).toEqual([]);
    emptied(f);
  });

  it.each([
    ['a decode rejection', fakes({ decode: () => Promise.reject(new Error('x')) })],
    ['a 0 × 0 bitmap', fakes({ size: { width: 0, height: 0 } })],
    ['no 2D context', fakes({ context: false })],
    ['a null blob', fakes({ blob: null })],
    ['a zero-size blob', fakes({ blob: new Blob([]) })],
  ])('rejects on %s', async (_name, f) => {
    await expect(toPng(new Blob(['x']), f.deps)).rejects.toThrow();
    if (f.canvas.sizesAtDraw.length > 0 || f.bitmap.width === 0) emptied(f);
  });
});

describe('browserPhotoDeps.decode', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('applies the EXIF orientation while decoding', async () => {
    const bitmap = { width: 3, height: 2, close: vi.fn() };
    const createImageBitmap = vi.fn(() => Promise.resolve(bitmap));
    vi.stubGlobal('createImageBitmap', createImageBitmap);
    const file = new Blob(['x']);
    expect(await browserPhotoDeps.decode(file)).toBe(bitmap);
    expect(createImageBitmap).toHaveBeenCalledWith(file, { imageOrientation: 'from-image' });
  });
});
