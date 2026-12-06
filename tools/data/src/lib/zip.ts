/**
 * Pure Node.js streaming ZIP / ZIP64 reader.
 *
 * Reads the Central Directory at the end of a `.zip` archive without loading the archive into
 * memory, then streams individual entries through `node:zlib` `createInflateRaw()`. Supports
 * multi-gigabyte uncompressed entries (such as USDA Branded `food_nutrient.csv`).
 */
import { createReadStream } from 'node:fs';
import { open } from 'node:fs/promises';
import type { Readable } from 'node:stream';
import { createInflateRaw } from 'node:zlib';

export interface ZipEntryInfo {
  readonly name: string;
  readonly method: number;
  readonly compressedSize: number;
  readonly uncompressedSize: number;
  readonly localHeaderOffset: number;
}

const EOCD_SIG = 0x06054b50;
const ZIP64_LOCATOR_SIG = 0x07064b50;
const ZIP64_EOCD_SIG = 0x06064b50;
const CD_FILE_SIG = 0x02014b50;
const LOCAL_FILE_SIG = 0x04034b50;
const MAX_EOCD_SEARCH = 65_558; // 22-byte EOCD + 65,535-byte max comment + safety

export async function listZipEntries(zipPath: string): Promise<ZipEntryInfo[]> {
  const fh = await open(zipPath, 'r');
  try {
    const { size } = await fh.stat();
    if (size < 22) {
      throw new Error(`Invalid ZIP archive (too small): ${zipPath}`);
    }
    const tailLen = Math.min(size, MAX_EOCD_SEARCH);
    const tail = Buffer.alloc(tailLen);
    await fh.read(tail, 0, tailLen, size - tailLen);

    let eocdOffset = -1;
    for (let i = tailLen - 22; i >= 0; i--) {
      if (tail.readUInt32LE(i) === EOCD_SIG) {
        eocdOffset = i;
        break;
      }
    }
    if (eocdOffset < 0) {
      throw new Error(`ZIP End of Central Directory not found in ${zipPath}`);
    }

    let cdCount = tail.readUInt16LE(eocdOffset + 10);
    let cdSize = tail.readUInt32LE(eocdOffset + 12);
    let cdOffset = tail.readUInt32LE(eocdOffset + 16);

    if (eocdOffset >= 20 && tail.readUInt32LE(eocdOffset - 20) === ZIP64_LOCATOR_SIG) {
      const z64EocdOffset = Number(tail.readBigUInt64LE(eocdOffset - 12));
      const z64Buf = Buffer.alloc(56);
      await fh.read(z64Buf, 0, 56, z64EocdOffset);
      if (z64Buf.readUInt32LE(0) === ZIP64_EOCD_SIG) {
        cdCount = Number(z64Buf.readBigUInt64LE(32));
        cdSize = Number(z64Buf.readBigUInt64LE(40));
        cdOffset = Number(z64Buf.readBigUInt64LE(48));
      }
    }

    const cd = Buffer.alloc(cdSize);
    await fh.read(cd, 0, cdSize, cdOffset);

    const entries: ZipEntryInfo[] = [];
    let pos = 0;
    for (let i = 0; i < cdCount && pos + 46 <= cd.length; i++) {
      if (cd.readUInt32LE(pos) !== CD_FILE_SIG) {
        throw new Error(`Invalid Central Directory entry signature at offset ${pos} in ${zipPath}`);
      }
      const method = cd.readUInt16LE(pos + 10);
      let compressedSize = cd.readUInt32LE(pos + 20);
      let uncompressedSize = cd.readUInt32LE(pos + 24);
      const nameLen = cd.readUInt16LE(pos + 28);
      const extraLen = cd.readUInt16LE(pos + 30);
      const commentLen = cd.readUInt16LE(pos + 32);
      let localHeaderOffset = cd.readUInt32LE(pos + 42);
      const name = cd.subarray(pos + 46, pos + 46 + nameLen).toString('utf8');

      if (
        compressedSize === 0xffffffff ||
        uncompressedSize === 0xffffffff ||
        localHeaderOffset === 0xffffffff
      ) {
        let ep = pos + 46 + nameLen;
        const epEnd = ep + extraLen;
        while (ep + 4 <= epEnd) {
          const headerId = cd.readUInt16LE(ep);
          const dataSize = cd.readUInt16LE(ep + 2);
          if (headerId === 0x0001) {
            let zp = ep + 4;
            if (uncompressedSize === 0xffffffff) {
              uncompressedSize = Number(cd.readBigUInt64LE(zp));
              zp += 8;
            }
            if (compressedSize === 0xffffffff) {
              compressedSize = Number(cd.readBigUInt64LE(zp));
              zp += 8;
            }
            if (localHeaderOffset === 0xffffffff) {
              localHeaderOffset = Number(cd.readBigUInt64LE(zp));
            }
            break;
          }
          ep += 4 + dataSize;
        }
      }

      entries.push({ name, method, compressedSize, uncompressedSize, localHeaderOffset });
      pos += 46 + nameLen + extraLen + commentLen;
    }

    return entries;
  } finally {
    await fh.close();
  }
}

/**
 * Opens a readable stream for the entry matching `entryNameOrSuffix` (e.g. `'food_nutrient.csv'`)
 * inside `zipPath` without buffering the archive or uncompressed entry in memory.
 */
export async function openZipEntryStream(
  zipPath: string,
  entryNameOrSuffix: string,
  cachedEntries?: readonly ZipEntryInfo[],
): Promise<Readable> {
  const entries = cachedEntries ?? (await listZipEntries(zipPath));
  const entry = entries.find(
    (e) => e.name === entryNameOrSuffix || e.name.endsWith(`/${entryNameOrSuffix}`),
  );
  if (entry === undefined) {
    throw new Error(`Entry "${entryNameOrSuffix}" not found in ${zipPath}`);
  }
  if (entry.compressedSize === 0) {
    return createReadStream(zipPath, { start: 0, end: -1 });
  }

  let dataStart: number;
  const fh = await open(zipPath, 'r');
  try {
    const lfh = Buffer.alloc(30);
    await fh.read(lfh, 0, 30, entry.localHeaderOffset);
    if (lfh.readUInt32LE(0) !== LOCAL_FILE_SIG) {
      throw new Error(`Invalid Local File Header for "${entry.name}" in ${zipPath}`);
    }
    const localNameLen = lfh.readUInt16LE(26);
    const localExtraLen = lfh.readUInt16LE(28);
    dataStart = entry.localHeaderOffset + 30 + localNameLen + localExtraLen;
  } finally {
    await fh.close();
  }

  const rawStream = createReadStream(zipPath, {
    start: dataStart,
    end: dataStart + entry.compressedSize - 1,
    highWaterMark: 256 * 1024,
  });

  if (entry.method === 0) {
    return rawStream;
  }
  if (entry.method === 8) {
    const inflate = createInflateRaw({ chunkSize: 256 * 1024 });
    rawStream.on('error', (err) => inflate.destroy(err));
    return rawStream.pipe(inflate);
  }
  rawStream.destroy();
  throw new Error(`Unsupported ZIP compression method ${entry.method} for "${entry.name}"`);
}
