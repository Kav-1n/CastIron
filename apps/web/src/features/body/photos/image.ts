/** Largest file the picker accepts (before decoding): 25 MB. */
export const MAX_PHOTO_BYTES = 25 * 1024 * 1024;
/** Stored photo: JPEG, longest edge 2048 px. */
export const PHOTO_LONG_EDGE = 2048;
export const PHOTO_QUALITY = 0.85;
/** Grid thumbnail: longest edge 320 px. */
export const THUMB_LONG_EDGE = 320;
export const THUMB_QUALITY = 0.8;

/** The file is too large or cannot be decoded as an image. Nothing is written in either case. */
export class ImageReadError extends Error {
  override readonly name = 'ImageReadError';
  readonly reason: 'too-large' | 'undecodable';
  constructor(reason: 'too-large' | 'undecodable') {
    super(reason === 'too-large' ? 'Image is larger than 25 MB' : 'Image could not be decoded');
    this.reason = reason;
  }
}

export interface ProcessedImage {
  readonly blob: Blob;
  readonly thumb: Blob;
  /** Pixel size of the stored image. */
  readonly width: number;
  readonly height: number;
}

/** Size that fits `width` x `height` inside `longEdge` (never upscales). */
export function fitWithin(
  width: number,
  height: number,
  longEdge: number,
): { readonly width: number; readonly height: number } {
  const scale = Math.min(1, longEdge / Math.max(width, height));
  return {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  };
}

function encode(canvas: HTMLCanvasElement, quality: number): Promise<Blob> {
  return new Promise((resolve, reject) => {
    canvas.toBlob(
      (blob) => {
        if (blob === null) reject(new ImageReadError('undecodable'));
        else resolve(blob);
      },
      'image/jpeg',
      quality,
    );
  });
}

/**
 * Decodes with the EXIF orientation applied, redraws onto a canvas and re-encodes as JPEG. A canvas re-encode
 * carries no EXIF, so GPS and camera metadata are dropped (the privacy rule for progress photos). The bitmap is
 * closed and the canvases are shrunk to zero in `finally`, so a large photo does not stay in memory on iPhone.
 */
export async function processImage(file: Blob): Promise<ProcessedImage> {
  if (file.size > MAX_PHOTO_BYTES) throw new ImageReadError('too-large');
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new ImageReadError('undecodable');
  }
  const canvases: HTMLCanvasElement[] = [];
  try {
    const draw = (longEdge: number) => {
      const size = fitWithin(bitmap.width, bitmap.height, longEdge);
      const canvas = document.createElement('canvas');
      canvases.push(canvas);
      canvas.width = size.width;
      canvas.height = size.height;
      const context = canvas.getContext('2d');
      if (context === null) throw new ImageReadError('undecodable');
      context.drawImage(bitmap, 0, 0, size.width, size.height);
      return { canvas, size };
    };
    const full = draw(PHOTO_LONG_EDGE);
    const blob = await encode(full.canvas, PHOTO_QUALITY);
    const small = draw(THUMB_LONG_EDGE);
    const thumb = await encode(small.canvas, THUMB_QUALITY);
    return { blob, thumb, width: full.size.width, height: full.size.height };
  } finally {
    bitmap.close();
    for (const canvas of canvases) {
      canvas.width = 0;
      canvas.height = 0;
    }
  }
}
