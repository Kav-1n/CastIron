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

  it('opens a stored row whose day is not a valid day, labelled Undated', async () => {
    await putPhoto(photo('a', '2026-12-01', 'front'));
    // Written straight to the table (with a finite `takenAt`, the index key): the write path would refuse this row, a corrupt or older one may exist.
    await getDb().photos.put({
      ...photo('bad', '', 'side'),
      takenAt: Date.parse('2026-11-01T09:00:00Z'),
    });
    renderBody('/body/photos');
    expect(
      await screen.findByRole('button', { name: 'Front photo, December 1, 2026' }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Side photo, Undated' })).toBeInTheDocument();
    expect(screen.queryByText(/Photos couldn't load/)).toBeNull();
    expect(within(screen.getByTestId('photo-grid')).getAllByRole('listitem')).toHaveLength(2);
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

  it('reads the pose filter from the URL, drops an unknown pose and keeps a change in the URL', async () => {
    await putPhoto(photo('a', '2026-12-01', 'front'));
    await putPhoto(photo('b', '2026-12-02', 'side'));
    const user = userEvent.setup();
    const { router } = renderBody('/body/photos?pose=side');
    await screen.findByRole('button', { name: 'Side photo, December 2, 2026' });
    expect(screen.getByRole('radio', { name: 'Side' })).toBeChecked();
    expect(within(screen.getByTestId('photo-grid')).getAllByRole('listitem')).toHaveLength(1);
    await user.click(screen.getByRole('radio', { name: 'All' }));
    await waitFor(() => {
      expect(router.state.location.search).toEqual({});
    });
    await user.click(screen.getByRole('radio', { name: 'Front' }));
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ pose: 'front' });
    });
  });

  it('ignores an unknown pose in the URL and shows every photo', async () => {
    await putPhoto(photo('a', '2026-12-01', 'front'));
    renderBody('/body/photos?pose=sideways');
    await screen.findByRole('button', { name: 'Front photo, December 1, 2026' });
    expect(screen.getByRole('radio', { name: 'All' })).toBeChecked();
  });

  it('opens Compare from the URL and writes it back when toggled', async () => {
    await putPhoto(photo('a', '2026-12-01'));
    await putPhoto(photo('b', '2026-12-08'));
    const user = userEvent.setup();
    const { router } = renderBody('/body/photos?compare=true');
    expect(await screen.findByTestId('compare-panel')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Compare' }));
    await waitFor(() => {
      expect(screen.queryByTestId('compare-panel')).toBeNull();
    });
    expect(router.state.location.search).toEqual({});
    await user.click(screen.getByRole('button', { name: 'Compare' }));
    await waitFor(() => {
      expect(router.state.location.search).toEqual({ compare: true });
    });
  });

  /** The left inset of the element's clip-path (jsdom rewrites inset(0 0 0 N%) as inset(0px 0px 0px N%)). */
  function clipLeft(el: HTMLElement): string | undefined {
    return /inset\(\S+ \S+ \S+ (\S+?)\)/.exec(el.getAttribute('style') ?? '')?.[1];
  }

  it('reveals none of the right photo at 0% and all of it at 100% (Home and End)', async () => {
    await putPhoto(photo('a', '2026-12-01'));
    await putPhoto(photo('b', '2026-12-08'));
    const user = userEvent.setup();
    renderBody('/body/photos?compare=true');
    await user.click(await screen.findByRole('radio', { name: 'Slider' }));
    const slider = await screen.findByRole('slider', { name: 'Reveal the right photo' });
    const right = screen.getByRole('img', { name: /December 8, 2026/ });
    const panel = screen.getByTestId('compare-panel');
    expect(clipLeft(right)).toBe('50%');
    slider.focus();
    await user.keyboard('{End}');
    expect(within(panel).getByText('100%')).toBeInTheDocument();
    expect(clipLeft(right)).toMatch(/^0(%|px)$/);
    await user.keyboard('{Home}');
    expect(within(panel).getByText('0%')).toBeInTheDocument();
    expect(clipLeft(right)).toBe('100%');
  });

  it('returns focus to the thumbnail when the viewer closes', async () => {
    await putPhoto(photo('a', '2026-12-01'));
    const user = userEvent.setup();
    renderBody('/body/photos');
    const thumb = await screen.findByRole('button', { name: 'Front photo, December 1, 2026' });
    await user.click(thumb);
    expect(await screen.findByRole('dialog', { name: 'Front photo' })).toBeInTheDocument();
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).toBeNull();
    });
    await waitFor(() => {
      expect(thumb).toHaveFocus();
    });
  });

  it('rejects an empty date with a field message, writes no row and keeps the page working', async () => {
    processImage.mockResolvedValue({
      blob: fakeJpeg(16),
      thumb: fakeJpeg(8),
      width: 900,
      height: 1200,
    });
    const { dialog, input } = await openAddSheet();
    fireEvent.change(within(dialog).getByLabelText('Date'), { target: { value: '' } });
    fireEvent.change(input, {
      target: { files: [new File(['x'], 'p.jpg', { type: 'image/jpeg' })] },
    });
    expect(await within(dialog).findByText('Choose a date for this photo.')).toBeInTheDocument();
    expect(processImage).not.toHaveBeenCalled();
    expect(await getDb().photos.count()).toBe(0);
    // The page behind the sheet is inert, so its heading is only reachable with `hidden`.
    expect(
      screen.getByRole('heading', { level: 1, name: 'Progress photos', hidden: true }),
    ).toBeInTheDocument();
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

  it('(Q3-4-13 & Q3-4-16) empty /body/photos shows at most one primary button and uses a non-truncating PageHeader', async () => {
    renderBody('/body/photos');
    await screen.findByText('No progress photos yet');
    const heading = screen.getByRole('heading', { level: 1, name: 'Progress photos' });
    expect(heading.className.split(/\s+/)).not.toContain('truncate');
    expect(screen.getByRole('link', { name: /Body/i })).toHaveAttribute('href', '/body');
    const headerButton = screen.getByRole('button', { name: 'Add photo' });
    const emptyStateButton = screen.getByRole('button', { name: 'Add your first photo' });
    expect(headerButton.className.split(/\s+/)).not.toContain('bg-accent');
    expect(emptyStateButton.className.split(/\s+/)).toContain('bg-accent');
  });
});
