import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  chooseAskFlow,
  probeAskFlow,
  probeCanShareFiles,
  probeCanWriteImage,
  probeCoarsePointer,
  probeFile,
} from './flow';

describe('chooseAskFlow', () => {
  const cases: [boolean, boolean, boolean, 'share' | 'copyPhoto' | 'basic'][] = [
    [true, true, true, 'share'],
    [true, true, false, 'share'],
    [true, false, true, 'copyPhoto'],
    [true, false, false, 'basic'],
    [false, true, true, 'copyPhoto'],
    [false, true, false, 'basic'],
    [false, false, true, 'copyPhoto'],
    [false, false, false, 'basic'],
  ];
  it.each(cases)(
    'coarse %s, canShare %s, canWriteImage %s → %s',
    (coarsePointer, canShareFiles, canWriteImage, flow) => {
      expect(chooseAskFlow({ coarsePointer, canShareFiles, canWriteImage })).toBe(flow);
    },
  );
});

describe('probes', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('probeFile is an empty JPEG named castiron-meal.jpg', () => {
    const file = probeFile();
    expect(file.size).toBe(0);
    expect(file.type).toBe('image/jpeg');
    expect(file.name).toBe('castiron-meal.jpg');
  });

  it('reads (pointer: coarse) from matchMedia, and a missing matchMedia is false', () => {
    const matchMedia = vi.fn(() => ({ matches: true }));
    vi.stubGlobal('matchMedia', matchMedia);
    expect(probeCoarsePointer()).toBe(true);
    expect(matchMedia).toHaveBeenCalledWith('(pointer: coarse)');
    vi.stubGlobal('matchMedia', undefined);
    expect(probeCoarsePointer()).toBe(false);
  });

  it('canShare must exist and return exactly true; a throw counts as false', () => {
    const file = probeFile();
    vi.stubGlobal('navigator', { canShare: () => true });
    expect(probeCanShareFiles(file)).toBe(true);
    vi.stubGlobal('navigator', { canShare: () => 'yes' });
    expect(probeCanShareFiles(file)).toBe(false);
    vi.stubGlobal('navigator', {
      canShare: () => {
        throw new TypeError('no');
      },
    });
    expect(probeCanShareFiles(file)).toBe(false);
    vi.stubGlobal('navigator', {});
    expect(probeCanShareFiles(file)).toBe(false);
  });

  it('canShare gets { files: [file] } and nothing else', () => {
    const canShare = vi.fn(() => true);
    vi.stubGlobal('navigator', { canShare });
    const file = probeFile();
    probeCanShareFiles(file);
    expect(canShare).toHaveBeenCalledWith({ files: [file] });
  });

  it('writing an image needs ClipboardItem and clipboard.write', () => {
    vi.stubGlobal('ClipboardItem', function ClipboardItem() {});
    vi.stubGlobal('navigator', { clipboard: { write: () => Promise.resolve() } });
    expect(probeCanWriteImage()).toBe(true);
    vi.stubGlobal('navigator', { clipboard: {} });
    expect(probeCanWriteImage()).toBe(false);
    vi.stubGlobal('ClipboardItem', undefined);
    vi.stubGlobal('navigator', { clipboard: { write: () => Promise.resolve() } });
    expect(probeCanWriteImage()).toBe(false);
  });

  it('probeAskFlow bundles the three probes', () => {
    vi.stubGlobal('matchMedia', () => ({ matches: false }));
    vi.stubGlobal('navigator', { canShare: () => true });
    vi.stubGlobal('ClipboardItem', undefined);
    expect(probeAskFlow()).toEqual({
      coarsePointer: false,
      canShareFiles: true,
      canWriteImage: false,
    });
  });
});
