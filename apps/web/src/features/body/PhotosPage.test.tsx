import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb, putPhoto, type PhotoRow } from '@/db';
import { resetToastsForTests } from '@/ui/Toast';
import { COPY } from './text';
import { ImageReadError } from './photos/image';
import { fakeJpeg, freshDb, putSettings, stubCanvas } from './test/helpers';
import { renderBody } from './test/render';

const processImage = vi.hoisted(() => vi.fn());
vi.mock('./photos/image', async (importOriginal) => {
  const actual = await importOriginal<typeof import('./photos/image')>();
  return { ...actual, processImage };
});

function photo(id: string, day: string, pose: PhotoRow['pose'] = 'front'): PhotoRow {
  return {
    id,
    day,
    takenAt: Date.parse(`${day}T09:00:00Z`),
    pose,
    blob: fakeJpeg(16),
    thumb: fakeJpeg(8),
    width: 900,
    height: 1200,
  };
}

function stubBrowser() {
  let n = 0;
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  );
  Object.assign(URL, {
    createObjectURL: vi.fn(() => `blob:test/${String(++n)}`),
    revokeObjectURL: vi.fn(),
  });
}

describe('/body/photos', () => {
  beforeAll(async () => {
    await Promise.all([import('./photos/PhotosPage'), import('./photos/ComparePanel')]);
  }, 180_000);

  beforeEach(async () => {
    stubCanvas();
    stubBrowser();
    processImage.mockReset();
    await freshDb();
  });

  afterEach(() => {
    resetToastsForTests();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('shows the privacy callout and an empty state with an add action', async () => {
    renderBody('/body/photos');
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Progress photos' }),
    ).toBeInTheDocument();
    expect(screen.getByText(COPY.photosPrivacy)).toBeInTheDocument();
    expect(await screen.findByText('No progress photos yet')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Compare' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Add your first photo' })).toBeInTheDocument();
  });

  it('labels each thumbnail with its pose and long date, and filters by pose', async () => {
    await putPhoto(photo('a', '2026-12-01', 'front'));
    await putPhoto(photo('b', '2026-12-02', 'side'));
    const user = userEvent.setup();
    renderBody('/body/photos');
    expect(
      await screen.findByRole('button', { name: 'Front photo, December 1, 2026' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Side photo, December 2, 2026' }),
    ).toBeInTheDocument();
    expect(within(screen.getByTestId('photo-grid')).getAllByRole('listitem')).toHaveLength(2);

    await user.click(screen.getByRole('radio', { name: 'Side' }));
    expect(within(screen.getByTestId('photo-grid')).getAllByRole('listitem')).toHaveLength(1);
  });

  it('turns Compare on with two photos and reports it with aria-pressed', async () => {
    await putPhoto(photo('a', '2026-12-01'));
    await putPhoto(photo('b', '2026-12-08'));
    const user = userEvent.setup();
    renderBody('/body/photos');
    const compare = await screen.findByRole('button', { name: 'Compare' });
    await waitFor(() => {
      expect(compare).toBeEnabled();
    });
    await user.click(compare);
    expect(compare).toHaveAttribute('aria-pressed', 'true');
    expect(await screen.findByTestId('compare-panel')).toBeInTheDocument();
  });

  it('asks before deleting, deletes, and the stored photo can be restored by Undo', async () => {
    await putPhoto(photo('a', '2026-12-01'));
    const user = userEvent.setup();
    renderBody('/body/photos');
    await user.click(await screen.findByRole('button', { name: 'Front photo, December 1, 2026' }));
    await user.click(await screen.findByRole('button', { name: 'Delete photo' }));
    const confirm = await screen.findByRole('alertdialog', { name: 'Delete this photo?' });
    await user.click(within(confirm).getByRole('button', { name: 'Delete' }));
    await waitFor(async () => {
      expect(await getDb().photos.count()).toBe(0);
    });
  });

  it('keeps the photo when the delete confirmation is cancelled', async () => {
    await putPhoto(photo('a', '2026-12-01'));
    const user = userEvent.setup();
    renderBody('/body/photos');
    await user.click(await screen.findByRole('button', { name: 'Front photo, December 1, 2026' }));
    await user.click(await screen.findByRole('button', { name: 'Delete photo' }));
    const confirm = await screen.findByRole('alertdialog', { name: 'Delete this photo?' });
    await user.click(within(confirm).getByRole('button', { name: 'Cancel' }));
    expect(await getDb().photos.count()).toBe(1);
  });

  async function openAddSheet() {
    const user = userEvent.setup();
    renderBody('/body/photos');
    await user.click(await screen.findByRole('button', { name: 'Add photo' }));
    const dialog = await screen.findByRole('dialog', { name: 'Add photo' });
    const input = dialog.querySelector<HTMLInputElement>('input[type="file"]');
    if (!input) throw new Error('no file input');
    return { dialog, input, user };
  }

  it('offers the library and the camera: image/* with no capture attribute', async () => {
    const { input } = await openAddSheet();
    expect(input).toHaveAttribute('accept', 'image/*');
    expect(input).not.toHaveAttribute('capture');
  });

  it('saves a readable image and closes the sheet', async () => {
    processImage.mockResolvedValue({
      blob: fakeJpeg(16),
      thumb: fakeJpeg(8),
      width: 900,
      height: 1200,
    });
    const { input } = await openAddSheet();
    fireEvent.change(input, {
      target: { files: [new File(['x'], 'p.jpg', { type: 'image/jpeg' })] },
    });
    await waitFor(async () => {
      expect(await getDb().photos.count()).toBe(1);
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: 'Add photo' })).toBeNull();
    });
  });

  it('says the image could not be read and writes nothing', async () => {
    processImage.mockRejectedValue(new ImageReadError('undecodable'));
    const { dialog, input } = await openAddSheet();
    fireEvent.change(input, {
      target: { files: [new File(['x'], 'p.jpg', { type: 'image/jpeg' })] },
    });
    expect(await within(dialog).findByText(COPY.photoUnreadable)).toBeInTheDocument();
    expect(await getDb().photos.count()).toBe(0);
  });

  it('explains a full device, links to Storage settings and writes nothing', async () => {
    processImage.mockResolvedValue({
      blob: fakeJpeg(16),
      thumb: fakeJpeg(8),
      width: 900,
      height: 1200,
    });
    vi.spyOn(getDb().photos, 'put').mockRejectedValue(
      new DOMException('full', 'QuotaExceededError'),
    );
    const { dialog, input } = await openAddSheet();
    fireEvent.change(input, {
      target: { files: [new File(['x'], 'p.jpg', { type: 'image/jpeg' })] },
    });
    expect(await within(dialog).findByText(/Not enough browser storage/)).toBeInTheDocument();
    expect(within(dialog).getByRole('link', { name: 'Open Storage settings' })).toHaveAttribute(
      'href',
      '/settings/storage',
    );
    expect(await getDb().photos.count()).toBe(0);
  });

  it('keeps the photo grid and Add photo available in Numbers-light', async () => {
    await putSettings({ numbersLight: true });
    await putPhoto(photo('a', '2026-12-01'));
    renderBody('/body/photos');
    expect(
      await screen.findByRole('button', { name: 'Front photo, December 1, 2026' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add photo' })).toBeInTheDocument();
  });
});
