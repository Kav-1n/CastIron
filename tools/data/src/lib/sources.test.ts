import { createHash } from 'node:crypto';
import { existsSync } from 'node:fs';
import { mkdir, mkdtemp, readdir, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MAX_DOWNLOAD_ATTEMPTS, ensureCachedSource } from './sources.ts';

const GOOD = 'the pinned file contents\n';
const WRONG = 'a different file of the same length\n'.slice(0, GOOD.length);
const FILENAME = 'wordlist.txt';
const URL_OF_SOURCE = 'https://example.com/files/wordlist.txt';

function sha256Hex(text: string): string {
  return createHash('sha256').update(text).digest('hex');
}

describe('ensureCachedSource verification and retry', () => {
  let dir = '';
  let cacheDir = '';
  let sourcesPath = '';

  /** Writes the test's sources.json; `extra` adds fields to the one pinned source. */
  async function writeSources(extra: Record<string, unknown> = {}): Promise<void> {
    await writeFile(
      sourcesPath,
      JSON.stringify({
        format: 1,
        usdaRelease: '2026-10-29',
        sources: {
          'eff-large-wordlist': {
            filename: FILENAME,
            url: URL_OF_SOURCE,
            sha256: sha256Hex(GOOD),
            bytes: Buffer.byteLength(GOOD),
            license: 'CC-BY-3.0-US',
            retrievedAt: '2026-12-08',
            ...extra,
          },
        },
      }),
      'utf8',
    );
  }

  beforeEach(async () => {
    dir = await mkdtemp(path.join(tmpdir(), 'castiron-sources-'));
    cacheDir = path.join(dir, 'cache');
    sourcesPath = path.join(dir, 'sources.json');
    await writeSources();
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    await rm(dir, { recursive: true, force: true });
  });

  it('retries a wrong body and succeeds on the right one, leaving no .part file', async () => {
    expect(WRONG).toHaveLength(GOOD.length);
    expect(sha256Hex(WRONG)).not.toBe(sha256Hex(GOOD));
    const bodies = [WRONG, GOOD];
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(() => Promise.resolve(new Response(bodies.shift() ?? '')));
    const result = await ensureCachedSource('eff-large-wordlist', { cacheDir, sourcesPath });
    expect(fetchSpy).toHaveBeenCalledTimes(2);
    expect(result.path).toBe(path.join(cacheDir, FILENAME));
    expect(await readFile(result.path, 'utf8')).toBe(GOOD);
    expect(await readdir(cacheDir)).toEqual([FILENAME]);
  });

  it('throws after three wrong bodies, names the source and both digests, and leaves the cache empty', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(() => Promise.resolve(new Response(WRONG)));
    let message = '';
    try {
      await ensureCachedSource('eff-large-wordlist', { cacheDir, sourcesPath });
    } catch (err) {
      message = err instanceof Error ? err.message : String(err);
    }
    expect(MAX_DOWNLOAD_ATTEMPTS).toBe(3);
    expect(fetchSpy).toHaveBeenCalledTimes(3);
    expect(message).toContain('eff-large-wordlist');
    expect(message).toContain(URL_OF_SOURCE);
    expect(message).toContain(sha256Hex(GOOD));
    expect(message).toContain(sha256Hex(WRONG));
    expect(message).toContain('SHA-256');
    expect(message).toContain('upstream server sent a different file');
    expect(await readdir(cacheDir)).toEqual([]);
  });

  it('never accepts a digest other than the pinned one, even with the right byte count', async () => {
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.resolve(new Response(WRONG)));
    await expect(
      ensureCachedSource('eff-large-wordlist', { cacheDir, sourcesPath }),
    ).rejects.toThrow(/SHA-256 mismatch/);
    expect(existsSync(path.join(cacheDir, FILENAME))).toBe(false);
  });

  it('accepts a listed alternate digest, from a download and then from the cache', async () => {
    // The USDA server sends two copies of the Branded ZIP under one name (2026-12-09): same entries, other timestamps.
    await writeSources({ sha256Alternates: [sha256Hex(WRONG)] });
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(() => Promise.resolve(new Response(WRONG)));
    const first = await ensureCachedSource('eff-large-wordlist', { cacheDir, sourcesPath });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(await readFile(first.path, 'utf8')).toBe(WRONG);
    fetchSpy.mockImplementation(() => {
      throw new Error('fetch must not be called');
    });
    const second = await ensureCachedSource('eff-large-wordlist', { cacheDir, sourcesPath });
    expect(second.path).toBe(first.path);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('names every accepted digest when a download matches none of them', async () => {
    const other = 'a third file, also of the same length\n'.slice(0, GOOD.length);
    await writeSources({ sha256Alternates: [sha256Hex(other)] });
    vi.spyOn(globalThis, 'fetch').mockImplementation(() => Promise.resolve(new Response(WRONG)));
    const failure = ensureCachedSource('eff-large-wordlist', { cacheDir, sourcesPath });
    await expect(failure).rejects.toThrow(
      `Expected SHA-256 ${sha256Hex(GOOD)} or ${sha256Hex(other)}, received ${sha256Hex(WRONG)}.`,
    );
    expect(await readdir(cacheDir)).toEqual([]);
  });

  it('replaces a bad file that is already in the cache', async () => {
    await mkdir(cacheDir, { recursive: true });
    await writeFile(path.join(cacheDir, FILENAME), WRONG, 'utf8');
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(() => Promise.resolve(new Response(GOOD)));
    const result = await ensureCachedSource('eff-large-wordlist', { cacheDir, sourcesPath });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(await readFile(result.path, 'utf8')).toBe(GOOD);
    expect(await readdir(cacheDir)).toEqual([FILENAME]);
  });

  it('replaces a truncated file in the cache (wrong byte count)', async () => {
    await mkdir(cacheDir, { recursive: true });
    await writeFile(path.join(cacheDir, FILENAME), 'short', 'utf8');
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(() => Promise.resolve(new Response(GOOD)));
    await ensureCachedSource('eff-large-wordlist', { cacheDir, sourcesPath });
    expect(fetchSpy).toHaveBeenCalledTimes(1);
  });

  it('does not fetch when the cached file is correct', async () => {
    await mkdir(cacheDir, { recursive: true });
    await writeFile(path.join(cacheDir, FILENAME), GOOD, 'utf8');
    const fetchSpy = vi.spyOn(globalThis, 'fetch').mockImplementation(() => {
      throw new Error('fetch must not be called');
    });
    const result = await ensureCachedSource('eff-large-wordlist', { cacheDir, sourcesPath });
    expect(fetchSpy).not.toHaveBeenCalled();
    expect(result.path).toBe(path.join(cacheDir, FILENAME));
  });

  it('does not retry an HTTP error status', async () => {
    const fetchSpy = vi
      .spyOn(globalThis, 'fetch')
      .mockImplementation(() => Promise.resolve(new Response('nope', { status: 503 })));
    await expect(
      ensureCachedSource('eff-large-wordlist', { cacheDir, sourcesPath }),
    ).rejects.toThrow(/HTTP 503/);
    expect(fetchSpy).toHaveBeenCalledTimes(1);
    expect(await readdir(cacheDir)).toEqual([]);
  });
});
