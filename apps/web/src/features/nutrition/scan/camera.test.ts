import { act, renderHook, waitFor } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { newCustomFoodHref, prefillOf } from './prefill';
import {
  markScanOpener,
  requestScanFocusBack,
  takeScanFocusBack,
  takeScanOpener,
} from './focusBack';
import { useCamera, videoConstraints } from './useCamera';

describe('videoConstraints', () => {
  it('asks for the rear camera at 1280x720 with no audio', () => {
    expect(videoConstraints(null)).toEqual({
      video: {
        facingMode: { ideal: 'environment' },
        width: { ideal: 1280 },
        height: { ideal: 720 },
      },
      audio: false,
    });
  });

  it('asks for an exact device once one is chosen', () => {
    expect(videoConstraints('cam-2')).toMatchObject({ video: { deviceId: { exact: 'cam-2' } } });
    expect(JSON.stringify(videoConstraints('cam-2'))).not.toContain('facingMode');
  });
});

describe('focusBack', () => {
  it('hands each flag over once', () => {
    expect(takeScanOpener()).toBe(false);
    markScanOpener();
    expect(takeScanOpener()).toBe(true);
    expect(takeScanOpener()).toBe(false);
    expect(takeScanFocusBack()).toBe(false);
    requestScanFocusBack();
    expect(takeScanFocusBack()).toBe(true);
    expect(takeScanFocusBack()).toBe(false);
  });
});

describe('prefill helpers', () => {
  it('encodes returnTo and leaves the barcode out when there is none', () => {
    const href = newCustomFoodHref({
      barcode: '00011110869562',
      returnTo: '/food/2026-12-07/scan?section=lunch&x=1',
    });
    expect(href).toBe(
      '/food/library/foods/new?barcode=00011110869562&returnTo=%2Ffood%2F2026-12-07%2Fscan%3Fsection%3Dlunch%26x%3D1',
    );
    expect(newCustomFoodHref({ barcode: null, returnTo: '/food/2026-12-07' })).toBe(
      '/food/library/foods/new?returnTo=%2Ffood%2F2026-12-07',
    );
  });

  it('copies the food so the router state never aliases the picker', () => {
    const food = {
      foodKey: 'off:1',
      source: 'off' as const,
      name: 'Bar',
      brand: null,
      per: { amount: 100, unit: 'g' as const, nutrients: { energyKcal: 400 } },
      portions: [{ label: 'serving', amount: 40 }],
      gPerMl: null,
    };
    const prefill = prefillOf(food, '00011110869562');
    expect(prefill).toEqual({
      name: 'Bar',
      brand: null,
      barcode: '00011110869562',
      per: food.per,
      portions: food.portions,
      gPerMl: null,
    });
    expect(prefill.per.nutrients).not.toBe(food.per.nutrients);
  });
});

describe('useCamera', () => {
  const stop = vi.fn();
  const track = {
    stop,
    getCapabilities: () => ({ torch: true }),
    getSettings: () => ({ deviceId: 'cam-1' }),
    applyConstraints: vi.fn(() => Promise.resolve()),
    addEventListener: vi.fn(),
  };
  const stream = {
    getTracks: () => [track],
    getVideoTracks: () => [track],
  } as unknown as MediaStream;
  const getUserMedia = vi.fn(() => Promise.resolve(stream));

  beforeEach(() => {
    stop.mockClear();
    getUserMedia.mockClear();
    Object.defineProperty(navigator, 'mediaDevices', {
      configurable: true,
      value: {
        getUserMedia,
        enumerateDevices: () =>
          Promise.resolve([
            { kind: 'videoinput', deviceId: 'cam-1', label: 'Back' },
            { kind: 'videoinput', deviceId: 'cam-2', label: '' },
          ]),
      },
    });
  });
  afterEach(() => {
    Reflect.deleteProperty(navigator, 'mediaDevices');
  });

  const videoRef = (): { current: HTMLVideoElement } => {
    const video = document.createElement('video');
    video.play = () => Promise.resolve();
    return { current: video };
  };

  it('goes live, lists cameras, and stops every track when disabled', async () => {
    const ref = videoRef();
    const { result, rerender } = renderHook(({ on }) => useCamera(ref, on), {
      initialProps: { on: true },
    });
    await waitFor(() => {
      expect(result.current.status).toBe('live');
    });
    expect(result.current.torchSupported).toBe(true);
    expect(result.current.devices).toEqual([
      { id: 'cam-1', label: 'Back' },
      { id: 'cam-2', label: 'Camera 2' },
    ]);
    rerender({ on: false });
    expect(stop).toHaveBeenCalled();
    expect(ref.current.srcObject).toBeNull();
    await waitFor(() => {
      expect(result.current.status).toBe('idle');
    });
  });

  it('pauses (and never reopens the camera on its own) when the page is hidden', async () => {
    const ref = videoRef();
    const { result } = renderHook(() => useCamera(ref, true));
    await waitFor(() => {
      expect(result.current.status).toBe('live');
    });
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(stop).toHaveBeenCalled();
    expect(result.current.status).toBe('paused');
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    act(() => {
      document.dispatchEvent(new Event('visibilitychange'));
    });
    expect(result.current.status).toBe('paused');
    expect(getUserMedia).toHaveBeenCalledTimes(1);
    act(() => {
      result.current.start();
    });
    await waitFor(() => {
      expect(result.current.status).toBe('live');
    });
    expect(getUserMedia).toHaveBeenCalledTimes(2);
  });

  it('is denied when permission is refused or there is no camera API', async () => {
    getUserMedia.mockRejectedValueOnce(new DOMException('no', 'NotAllowedError'));
    const refusedRef = videoRef();
    const refused = renderHook(() => useCamera(refusedRef, true));
    await waitFor(() => {
      expect(refused.result.current.status).toBe('denied');
    });
    refused.unmount();
    Reflect.deleteProperty(navigator, 'mediaDevices');
    const missingRef = videoRef();
    const missing = renderHook(() => useCamera(missingRef, true));
    await waitFor(() => {
      expect(missing.result.current.status).toBe('denied');
    });
  });

  it('stops the stream that arrives after the page already closed', async () => {
    let resolve: (value: MediaStream) => void = () => undefined;
    getUserMedia.mockReturnValueOnce(
      new Promise<MediaStream>((r) => {
        resolve = r;
      }),
    );
    const closingRef = videoRef();
    const { unmount } = renderHook(() => useCamera(closingRef, true));
    unmount();
    resolve(stream);
    await waitFor(() => {
      expect(stop).toHaveBeenCalled();
    });
  });
});
