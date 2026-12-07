import { renderHook } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '@/db';
import { pushToast } from '@/ui/Toast';
import { freshDb, fakeJpeg } from '../test/helpers';
import { ImageReadError } from './image';
import { addPhoto, removePhoto, useBlobUrls } from './store';

vi.mock('@/ui/Toast', () => ({ pushToast: vi.fn() }));

const processImage = vi.hoisted(() => vi.fn());
vi.mock('./image', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./image')>();
  return { ...actual, processImage };
});

const processed = () => ({ blob: fakeJpeg(16), thumb: fakeJpeg(8), width: 900, height: 1200 });

describe('addPhoto', () => {
  beforeEach(async () => {
    vi.restoreAllMocks();
    vi.mocked(pushToast).mockClear();
    processImage.mockReset();
    await freshDb();
  });

  it('stores one row with the pose, day and sizes', async () => {
    processImage.mockResolvedValue(processed());
    const result = await addPhoto(new Blob(['x']), 'side', '2026-12-01');
    expect(result.ok).toBe(true);
    const rows = await getDb().photos.toArray();
    expect(rows).toHaveLength(1);
    expect(rows[0]).toMatchObject({ pose: 'side', day: '2026-12-01', width: 900, height: 1200 });
  });

  it.each(['', '2026-12', '2026-13-40', 'not a day'])(
    'writes no row for the invalid day "%s"',
    async (day) => {
      processImage.mockResolvedValue(processed());
      expect(await addPhoto(new Blob(['x']), 'front', day)).toEqual({
        ok: false,
        reason: 'failed',
      });
      expect(await getDb().photos.count()).toBe(0);
    },
  );

  it('writes nothing for a file that is too large or will not decode', async () => {
    processImage.mockRejectedValue(new ImageReadError('too-large'));
    expect(await addPhoto(new Blob(['x']), 'front', '2026-12-01')).toEqual({
      ok: false,
      reason: 'unreadable',
    });
    expect(await getDb().photos.count()).toBe(0);
  });

  it('reports an unexpected processing failure without writing', async () => {
    processImage.mockRejectedValue(new Error('canvas lost'));
    expect(await addPhoto(new Blob(['x']), 'front', '2026-12-01')).toEqual({
      ok: false,
      reason: 'failed',
    });
    expect(await getDb().photos.count()).toBe(0);
  });

  it('leaves zero rows and reports "storage" when the device is full', async () => {
    processImage.mockResolvedValue(processed());
    vi.spyOn(getDb().photos, 'put').mockRejectedValue(
      new DOMException('full', 'QuotaExceededError'),
    );
    expect(await addPhoto(new Blob(['x']), 'back', '2026-12-01')).toEqual({
      ok: false,
      reason: 'storage',
    });
    expect(await getDb().photos.count()).toBe(0);
  });

  it('reports "failed" for any other database error', async () => {
    processImage.mockResolvedValue(processed());
    vi.spyOn(getDb().photos, 'put').mockRejectedValue(new Error('disk'));
    expect(await addPhoto(new Blob(['x']), 'back', '2026-12-01')).toMatchObject({
      ok: false,
      reason: 'failed',
    });
  });
});

describe('removePhoto', () => {
  beforeEach(async () => {
    vi.mocked(pushToast).mockClear();
    processImage.mockReset();
    await freshDb();
  });

  it('deletes, offers Undo, and Undo restores the stored photo', async () => {
    processImage.mockResolvedValue(processed());
    const added = await addPhoto(new Blob(['x']), 'front', '2026-12-01');
    if (!added.ok) throw new Error('setup failed');

    await removePhoto(added.photo);
    expect(await getDb().photos.count()).toBe(0);
    const toast = vi.mocked(pushToast).mock.calls[0]?.[0];
    expect(toast?.message).toBe('Photo deleted');
    expect(toast?.action?.label).toBe('Undo');

    await toast?.action?.onAction();
    const rows = await getDb().photos.toArray();
    expect(rows).toHaveLength(1);
    expect(rows[0]?.id).toBe(added.photo.id);
  });

  it('does nothing for a photo that is already gone', async () => {
    processImage.mockResolvedValue(processed());
    const added = await addPhoto(new Blob(['x']), 'front', '2026-12-01');
    if (!added.ok) throw new Error('setup failed');
    await getDb().photos.clear();
    await removePhoto(added.photo);
    expect(pushToast).not.toHaveBeenCalled();
  });
});

describe('useBlobUrls', () => {
  it('makes one URL per id, revokes removed ids and revokes all on unmount', () => {
    let n = 0;
    const create = vi.fn(() => `blob:test/${String(++n)}`);
    const revoke = vi.fn();
    vi.stubGlobal('URL', Object.assign(URL, { createObjectURL: create, revokeObjectURL: revoke }));

    const a = { id: 'a', blob: fakeJpeg() };
    const b = { id: 'b', blob: fakeJpeg() };
    const { result, rerender, unmount } = renderHook(({ items }) => useBlobUrls(items), {
      initialProps: { items: [a, b] },
    });
    expect(result.current.get('a')).toBe('blob:test/1');
    expect(result.current.get('b')).toBe('blob:test/2');

    rerender({ items: [a] });
    expect(revoke).toHaveBeenCalledWith('blob:test/2');
    expect(result.current.has('b')).toBe(false);
    expect(create).toHaveBeenCalledTimes(2);

    unmount();
    expect(revoke).toHaveBeenCalledWith('blob:test/1');
    vi.unstubAllGlobals();
  });
});
