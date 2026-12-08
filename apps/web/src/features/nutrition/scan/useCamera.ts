/**
 * The camera lifecycle of the scanner (B5b-1 deliverable 3; ADR-0001 §4).
 *
 * One `getUserMedia` stream on the page's `<video playsInline autoPlay muted>`. Every track is stopped when the hook
 * is disabled (a scan hit, a lookup in progress), on unmount, and on `visibilitychange → hidden` (iOS releases the
 * camera in the background); coming back shows a "Resume camera" tap (`status: 'paused'`) instead of grabbing the
 * camera unasked. Permission denied, no camera, or no `mediaDevices` is `status: 'denied'`: the page explains calmly and
 * points at the manual field.
 */
import { useCallback, useEffect, useRef, useState, type RefObject } from 'react';

export type CameraStatus = 'idle' | 'starting' | 'live' | 'paused' | 'denied';

export interface CameraDevice {
  readonly id: string;
  readonly label: string;
}

export interface CameraState {
  readonly status: CameraStatus;
  readonly torchSupported: boolean;
  readonly torchOn: boolean;
  readonly devices: readonly CameraDevice[];
  readonly deviceId: string | null;
}

export interface CameraControls extends CameraState {
  /** Starts (or restarts) the stream; `deviceId` picks a camera. */
  readonly start: (deviceId?: string | null) => void;
  readonly setTorch: (on: boolean) => void;
  /** Moves to the next camera of {@link CameraState.devices}. */
  readonly switchCamera: () => void;
}

type ExtendedCapabilities = MediaTrackCapabilities & { torch?: boolean; focusMode?: string[] };

const INITIAL: CameraState = {
  status: 'idle',
  torchSupported: false,
  torchOn: false,
  devices: [],
  deviceId: null,
};

export function videoConstraints(deviceId: string | null): MediaStreamConstraints {
  return {
    video: {
      ...(deviceId === null
        ? { facingMode: { ideal: 'environment' } }
        : { deviceId: { exact: deviceId } }),
      width: { ideal: 1280 },
      height: { ideal: 720 },
    },
    audio: false,
  };
}

function stopStream(stream: MediaStream | null): void {
  for (const track of stream?.getTracks() ?? []) track.stop();
}

async function listCameras(): Promise<CameraDevice[]> {
  try {
    const all = await navigator.mediaDevices.enumerateDevices();
    return all
      .filter((device) => device.kind === 'videoinput' && device.deviceId !== '')
      .map((device, index) => ({
        id: device.deviceId,
        label: device.label !== '' ? device.label : `Camera ${String(index + 1)}`,
      }));
  } catch {
    return [];
  }
}

/**
 * @param videoRef the `<video>` the stream plays on
 * @param enabled false stops the camera (the page is showing a result or looking something up)
 */
export function useCamera(
  videoRef: RefObject<HTMLVideoElement | null>,
  enabled: boolean,
): CameraControls {
  const [state, setState] = useState<CameraState>(() =>
    enabled ? { ...INITIAL, status: 'starting' } : INITIAL,
  );
  const streamRef = useRef<MediaStream | null>(null);
  const runRef = useRef(0);
  const deviceRef = useRef<string | null>(null);

  const release = useCallback(() => {
    runRef.current += 1;
    stopStream(streamRef.current);
    streamRef.current = null;
    const video = videoRef.current;
    if (video) video.srcObject = null;
  }, [videoRef]);

  // `begin` opens the stream and never sets state before its first await, so an effect can call it; `start` (an event
  // handler's entry) also shows "starting" at once.
  const begin = useCallback(
    (deviceId: string | null) => {
      release();
      const run = runRef.current;
      deviceRef.current = deviceId;
      const media = typeof navigator === 'undefined' ? undefined : navigator.mediaDevices;
      void (async () => {
        if (typeof media?.getUserMedia !== 'function') {
          setState((current) => ({ ...current, status: 'denied' }));
          return;
        }
        let stream: MediaStream;
        try {
          stream = await media.getUserMedia(videoConstraints(deviceId));
        } catch {
          if (run === runRef.current) setState((current) => ({ ...current, status: 'denied' }));
          return;
        }
        if (run !== runRef.current) {
          stopStream(stream);
          return;
        }
        streamRef.current = stream;
        const [track] = stream.getVideoTracks();
        const capabilities = ((
          track as Partial<MediaStreamTrack> | undefined
        )?.getCapabilities?.call(track) ?? {}) as ExtendedCapabilities;
        if (track && capabilities.focusMode?.includes('continuous') === true) {
          try {
            await track.applyConstraints({
              advanced: [{ focusMode: 'continuous' } as MediaTrackConstraintSet],
            });
          } catch {
            // Continuous focus is a nicety; the stream works without it.
          }
        }
        track?.addEventListener('ended', () => {
          if (run === runRef.current) {
            release();
            setState((current) => ({ ...current, status: 'paused', torchOn: false }));
          }
        });
        const video = videoRef.current;
        if (video) {
          video.srcObject = stream;
          try {
            await video.play();
          } catch {
            // Autoplay is on; a rejected play() (interrupted by a newer load) is not an error to show.
          }
        }
        if (run !== runRef.current) return;
        const devices = await listCameras();
        if (run !== runRef.current) return;
        const activeId = (track?.getSettings().deviceId ?? deviceId) || null;
        setState({
          status: 'live',
          torchSupported: capabilities.torch === true,
          torchOn: false,
          devices,
          deviceId: activeId,
        });
      })();
    },
    [release, videoRef],
  );

  const start = useCallback(
    (deviceId: string | null = deviceRef.current) => {
      setState((current) => ({ ...current, status: 'starting', torchOn: false }));
      begin(deviceId);
    },
    [begin],
  );

  // Turning the camera on or off is a state change made while rendering (not in an effect): "starting" when it comes
  // on, "idle" (or still "denied") when it goes off.
  const [wasEnabled, setWasEnabled] = useState(enabled);
  if (wasEnabled !== enabled) {
    setWasEnabled(enabled);
    setState((current) =>
      enabled
        ? { ...current, status: 'starting', torchOn: false }
        : current.status === 'denied'
          ? current
          : { ...current, status: 'idle', torchOn: false },
    );
  }

  // Opens the stream when enabled, stops it when disabled or unmounted.
  useEffect(() => {
    if (enabled) begin(deviceRef.current);
    else release();
    return release;
    // `begin` and `release` are stable; the device is read from a ref.
  }, [enabled, begin, release]);

  // iOS releases the camera in the background: stop now and offer "Resume camera" on return.
  useEffect(() => {
    if (!enabled) return;
    const onVisibility = (): void => {
      if (document.visibilityState !== 'hidden') return;
      release();
      setState((current) =>
        current.status === 'live' || current.status === 'starting'
          ? { ...current, status: 'paused', torchOn: false }
          : current,
      );
    };
    document.addEventListener('visibilitychange', onVisibility);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [enabled, release]);

  const setTorch = useCallback((on: boolean) => {
    const [track] = streamRef.current?.getVideoTracks() ?? [];
    if (!track) return;
    // Alone: a torch constraint combined with zoom is refused on some devices.
    track
      .applyConstraints({ advanced: [{ torch: on } as MediaTrackConstraintSet] })
      .then(() => {
        setState((current) => ({ ...current, torchOn: on }));
      })
      .catch(() => {
        setState((current) => ({ ...current, torchSupported: false, torchOn: false }));
      });
  }, []);

  const switchCamera = useCallback(() => {
    const { devices, deviceId } = state;
    if (devices.length < 2) return;
    const index = devices.findIndex((device) => device.id === deviceId);
    const next = devices[(index + 1) % devices.length];
    if (next) start(next.id);
  }, [state, start]);

  return { ...state, start, setTorch, switchCamera };
}
