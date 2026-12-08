/**
 * The meal photo, prepared in memory (`docs/task-specs/B5c.md` decision 3; ADR-0008 §2).
 *
 * The picked file is decoded with its orientation applied, drawn on a canvas at most {@link PHOTO_MAX_EDGE} px on its
 * long edge and encoded again as a JPEG. A canvas never carries EXIF data, so the result has no location, camera model
 * or time. If any step fails the picked file is never used instead: it still has its EXIF data.
 */
export const PHOTO_MAX_EDGE = 2048;
export const PHOTO_FILE_NAME = 'castiron-meal.jpg';
export const PHOTO_JPEG_QUALITY = 0.85;

/** The size to draw a `width × height` photo at: whole pixels, never below 1, never upscaled, aspect ratio kept. */
export function fitWithin(
  width: number,
  height: number,
  maxEdge: number = PHOTO_MAX_EDGE,
): { readonly width: number; readonly height: number } {
  const long = Math.max(width, height);
  if (long <= maxEdge) return { width, height };
  const scale = maxEdge / long;
  const scaled = (edge: number): number =>
    edge === long ? maxEdge : Math.max(1, Math.round(edge * scale));
  return { width: scaled(width), height: scaled(height) };
}

/** What the module needs from a decoded image. */
export interface BitmapLike {
  readonly width: number;
  readonly height: number;
  close(): void;
}

export interface Context2DLike {
  fillStyle: string;
  fillRect(x: number, y: number, width: number, height: number): void;
  drawImage(image: BitmapLike, x: number, y: number, width: number, height: number): void;
}

export interface CanvasLike {
  width: number;
  height: number;
  getContext(kind: '2d'): Context2DLike | null;
  toBlob(callback: (blob: Blob | null) => void, type?: string, quality?: number): void;
}

/** The browser functions, injectable so tests can fake them. */
export interface PhotoDeps {
  /** Decodes with the EXIF orientation applied (`imageOrientation: 'from-image'`). */
  readonly decode: (file: Blob) => Promise<BitmapLike>;
  readonly createCanvas: () => CanvasLike;
}

export const browserPhotoDeps: PhotoDeps = {
  decode: (file) => createImageBitmap(file, { imageOrientation: 'from-image' }),
  createCanvas: () => {
    const canvas = document.createElement('canvas');
    return {
      get width() {
        return canvas.width;
      },
      set width(value: number) {
        canvas.width = value;
      },
      get height() {
        return canvas.height;
      },
      set height(value: number) {
        canvas.height = value;
      },
      getContext: (kind) => {
        const context = canvas.getContext(kind);
        if (!context) return null;
        return {
          get fillStyle() {
            return typeof context.fillStyle === 'string' ? context.fillStyle : '';
          },
          set fillStyle(value: string) {
            context.fillStyle = value;
          },
          fillRect: (x, y, width, height) => {
            context.fillRect(x, y, width, height);
          },
          drawImage: (image, x, y, width, height) => {
            context.drawImage(image, x, y, width, height);
          },
        };
      },
      toBlob: (callback, type, quality) => {
        canvas.toBlob(callback, type, quality);
      },
    };
  },
};

export type PreparedPhoto =
  | { readonly ok: true; readonly photo: File; readonly width: number; readonly height: number }
  | { readonly ok: false };

function encode(canvas: CanvasLike, type: string, quality?: number): Promise<Blob | null> {
  return new Promise((resolve) => {
    try {
      canvas.toBlob(
        (blob) => {
          resolve(blob);
        },
        type,
        quality,
      );
    } catch {
      resolve(null);
    }
  });
}

/** Sizes `canvas` and draws `bitmap` on it. False when the canvas has no 2D context. The caller empties the canvas. */
function paint(
  canvas: CanvasLike,
  bitmap: BitmapLike,
  size: { readonly width: number; readonly height: number },
  background: string | null,
): boolean {
  canvas.width = size.width;
  canvas.height = size.height;
  const context = canvas.getContext('2d');
  if (!context) return false;
  if (background !== null) {
    context.fillStyle = background;
    context.fillRect(0, 0, size.width, size.height);
  }
  context.drawImage(bitmap, 0, 0, size.width, size.height);
  return true;
}

/** Decodes `file`, applies its orientation, scales it to at most 2,048 px and encodes it as a JPEG without EXIF data. */
export async function preparePhoto(
  file: Blob,
  deps: PhotoDeps = browserPhotoDeps,
): Promise<PreparedPhoto> {
  let bitmap: BitmapLike | null = null;
  let canvas: CanvasLike | null = null;
  try {
    bitmap = await deps.decode(file);
    if (bitmap.width < 1 || bitmap.height < 1) return { ok: false };
    const size = fitWithin(bitmap.width, bitmap.height);
    canvas = deps.createCanvas();
    if (!paint(canvas, bitmap, size, '#ffffff')) return { ok: false };
    const blob = await encode(canvas, 'image/jpeg', PHOTO_JPEG_QUALITY);
    if (!blob || blob.size === 0) return { ok: false };
    const photo = new File([blob], PHOTO_FILE_NAME, { type: 'image/jpeg' });
    return { ok: true, photo, width: size.width, height: size.height };
  } catch {
    return { ok: false };
  } finally {
    bitmap?.close();
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
}

/**
 * The prepared photo as a PNG, made for one `Copy photo` tap and never kept. It rejects when it can't be made, so the
 * clipboard write that holds this promise fails.
 */
export async function toPng(photo: Blob, deps: PhotoDeps = browserPhotoDeps): Promise<Blob> {
  let bitmap: BitmapLike | null = null;
  let canvas: CanvasLike | null = null;
  try {
    bitmap = await deps.decode(photo);
    if (bitmap.width < 1 || bitmap.height < 1) throw new Error('empty photo');
    canvas = deps.createCanvas();
    if (!paint(canvas, bitmap, { width: bitmap.width, height: bitmap.height }, null)) {
      throw new Error('no canvas');
    }
    const blob = await encode(canvas, 'image/png');
    if (!blob || blob.size === 0) throw new Error('no png');
    return blob;
  } finally {
    bitmap?.close();
    if (canvas) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
}
