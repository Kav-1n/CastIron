/**
 * Screen Wake Lock controller for active workouts (ARCHITECTURE §3.6, B6a deliverable 12).
 *
 * Acquires `navigator.wakeLock.request('screen')` while a workout is active and
 * `settings.training.wakeLock` is on, re-acquires on `visibilitychange → visible`,
 * and releases on finish, discard, unmount, or setting toggle off. No-op where unsupported.
 */
import { useEffect, useState } from 'react';

interface WakeLockSentinelLike {
  readonly released?: boolean;
  release(): Promise<void>;
  addEventListener?(type: 'release', listener: () => void): void;
  removeEventListener?(type: 'release', listener: () => void): void;
}

interface NavigatorWithWakeLock {
  readonly wakeLock?: {
    request(type: 'screen'): Promise<WakeLockSentinelLike>;
  };
}

export interface WakeLockController {
  readonly acquire: () => Promise<boolean>;
  readonly release: () => Promise<void>;
  readonly isActive: () => boolean;
  readonly dispose: () => void;
}

interface DocumentVisibilityLike {
  readonly visibilityState: DocumentVisibilityState;
  addEventListener(type: 'visibilitychange', listener: () => void): void;
  removeEventListener(type: 'visibilitychange', listener: () => void): void;
}

/**
 * Framework-free wake lock controller for easy unit testing and React hook consumption.
 */
export function createWakeLockController(
  options: {
    readonly nav?: NavigatorWithWakeLock;
    readonly doc?: DocumentVisibilityLike;
    readonly onStateChange?: (held: boolean) => void;
  } = {},
): WakeLockController {
  const nav: NavigatorWithWakeLock | undefined =
    options.nav ?? (typeof navigator !== 'undefined' ? navigator : undefined);
  const doc = options.doc ?? (typeof document !== 'undefined' ? document : undefined);

  const state = {
    sentinel: null as WakeLockSentinelLike | null,
    wanted: false,
    disposed: false,
  };

  const notify = (held: boolean) => {
    options.onStateChange?.(held);
  };

  const handleRelease = () => {
    state.sentinel = null;
    notify(false);
  };

  const isStillWanted = () => state.wanted && !state.disposed;

  const acquire = async (): Promise<boolean> => {
    state.wanted = true;
    if (state.disposed || !nav?.wakeLock || typeof nav.wakeLock.request !== 'function') {
      return false;
    }
    if (state.sentinel !== null && state.sentinel.released !== true) {
      return true;
    }
    if (doc && doc.visibilityState !== 'visible') {
      return false;
    }
    try {
      const next = await nav.wakeLock.request('screen');
      if (!isStillWanted()) {
        await next.release().catch(() => undefined);
        return false;
      }
      state.sentinel = next;
      state.sentinel.addEventListener?.('release', handleRelease);
      notify(true);
      return true;
    } catch {
      state.sentinel = null;
      notify(false);
      return false;
    }
  };

  const release = async (): Promise<void> => {
    state.wanted = false;
    const current = state.sentinel;
    state.sentinel = null;
    if (current) {
      current.removeEventListener?.('release', handleRelease);
      try {
        await current.release();
      } catch {
        // Already released by browser.
      }
    }
    notify(false);
  };

  const handleVisibility = () => {
    if (doc?.visibilityState === 'visible' && state.wanted && !state.disposed) {
      void acquire();
    }
  };

  doc?.addEventListener('visibilitychange', handleVisibility);

  const dispose = () => {
    state.disposed = true;
    doc?.removeEventListener('visibilitychange', handleVisibility);
    void release();
  };

  return {
    acquire,
    release,
    isActive: () => state.sentinel !== null && state.sentinel.released !== true,
    dispose,
  };
}

/** React hook holding the screen wake lock while `enabled` is true. Returns whether currently held. */
export function useWorkoutWakeLock(enabled: boolean): boolean {
  const [held, setHeld] = useState(false);

  useEffect(() => {
    if (!enabled) {
      return;
    }
    const controller = createWakeLockController({ onStateChange: setHeld });
    void controller.acquire();
    return () => {
      controller.dispose();
    };
  }, [enabled]);

  return enabled && held;
}
