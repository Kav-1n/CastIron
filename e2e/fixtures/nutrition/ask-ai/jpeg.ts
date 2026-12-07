/**
 * JPEG helpers for the Ask AI privacy checks (B5c). The fixture photo is built at run time, so no binary file is in
 * git: the page draws and exports a canvas, and {@link spliceExif} puts an EXIF APP1 segment right after SOI.
 */

/** Strings the fixture's EXIF carries; none may appear in anything the page hands to the user's assistant. */
export const FIXTURE_MAKE = 'CASTIRON-FIXTURE-MAKE';
export const FIXTURE_GPS = 'CASTIRON-FIXTURE-GPS';

/** Big-endian TIFF with Make, Orientation 6 (rotate 90° clockwise) and a GPS IFD holding GPSMapDatum. */
function exifPayload(): Buffer {
  const make = Buffer.from(`${FIXTURE_MAKE}\0`, 'latin1');
  const datum = Buffer.from(`${FIXTURE_GPS}\0`, 'latin1');
  const ifd0Entries = 3;
  const ifd0At = 8;
  const ifd0Size = 2 + ifd0Entries * 12 + 4;
  const makeAt = ifd0At + ifd0Size;
  const gpsAt = makeAt + make.length + (make.length % 2);
  const gpsSize = 2 + 12 + 4;
  const datumAt = gpsAt + gpsSize;

  const tiff = Buffer.alloc(datumAt + datum.length);
  tiff.write('MM', 0, 'latin1');
  tiff.writeUInt16BE(0x002a, 2);
  tiff.writeUInt32BE(ifd0At, 4);

  const entry = (at: number, tag: number, type: number, count: number, value: number): void => {
    tiff.writeUInt16BE(tag, at);
    tiff.writeUInt16BE(type, at + 2);
    tiff.writeUInt32BE(count, at + 4);
    if (type === 3) {
      tiff.writeUInt16BE(value, at + 8);
    } else {
      tiff.writeUInt32BE(value, at + 8);
    }
  };

  tiff.writeUInt16BE(ifd0Entries, ifd0At);
  entry(ifd0At + 2, 0x010f, 2, make.length, makeAt); // Make (ASCII)
  entry(ifd0At + 14, 0x0112, 3, 1, 6); // Orientation (SHORT)
  entry(ifd0At + 26, 0x8825, 4, 1, gpsAt); // GPSInfo IFD pointer (LONG)
  make.copy(tiff, makeAt);

  tiff.writeUInt16BE(1, gpsAt);
  entry(gpsAt + 2, 0x0012, 2, datum.length, datumAt); // GPSMapDatum (ASCII)
  datum.copy(tiff, datumAt);

  return Buffer.concat([Buffer.from('Exif\0\0', 'latin1'), tiff]);
}

/** `jpeg` with an EXIF APP1 segment inserted right after SOI. */
export function spliceExif(jpeg: Buffer): Buffer {
  if (jpeg[0] !== 0xff || jpeg[1] !== 0xd8) throw new Error('not a JPEG');
  const payload = exifPayload();
  const header = Buffer.from([0xff, 0xe1, 0, 0]);
  header.writeUInt16BE(payload.length + 2, 2);
  return Buffer.concat([jpeg.subarray(0, 2), header, payload, jpeg.subarray(2)]);
}

const NAMES: Readonly<Record<number, string>> = {
  0xc0: 'SOF0',
  0xc1: 'SOF1',
  0xc2: 'SOF2',
  0xc4: 'DHT',
  0xdb: 'DQT',
  0xdd: 'DRI',
  0xfe: 'COM',
};

/**
 * The marker names from SOI up to and including SOS (`APP0`, `APP1`, `DQT` …), found by walking each segment's
 * length. Throws on anything that is not a well-formed JPEG header.
 */
export function listSegments(bytes: Uint8Array): string[] {
  if (bytes[0] !== 0xff || bytes[1] !== 0xd8) throw new Error('missing SOI (FF D8)');
  const names = ['SOI'];
  let at = 2;
  while (at + 4 <= bytes.length) {
    if (bytes[at] !== 0xff) throw new Error(`expected a marker at byte ${String(at)}`);
    const marker = bytes[at + 1] ?? 0;
    if (marker === 0xda) {
      names.push('SOS');
      return names;
    }
    names.push(
      marker >= 0xe0 && marker <= 0xef
        ? `APP${String(marker - 0xe0)}`
        : (NAMES[marker] ?? `0x${marker.toString(16).toUpperCase()}`),
    );
    at += 2 + (((bytes[at + 2] ?? 0) << 8) | (bytes[at + 3] ?? 0));
  }
  throw new Error('no SOS before the end of the file');
}

/** True when `bytes` holds `text` as Latin-1. */
export function containsText(bytes: Uint8Array, text: string): boolean {
  return Buffer.from(bytes).includes(Buffer.from(text, 'latin1'));
}

/** The privacy checks every shared or saved JPEG must pass; returns the segments found (for the note). */
export function jpegProblems(bytes: Uint8Array): { problems: string[]; segments: string[] } {
  const problems: string[] = [];
  let segments: string[] = [];
  try {
    segments = listSegments(bytes);
  } catch (error) {
    problems.push(error instanceof Error ? error.message : 'unreadable JPEG');
  }
  if (segments.includes('APP1')) problems.push('has an APP1 segment');
  for (const text of ['Exif\0\0', FIXTURE_MAKE, FIXTURE_GPS]) {
    if (containsText(bytes, text)) problems.push(`contains ${JSON.stringify(text)}`);
  }
  return { problems, segments };
}
