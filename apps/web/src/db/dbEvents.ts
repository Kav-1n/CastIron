/**
 * The database event hook for the shell's banners. It has its own module, apart from `hooks.ts`, because
 * `main.tsx` renders `DbEventBanner` before boot: the entry chunk then needs only `open.ts`, not the read hooks
 * and what they import.
 */
import { useSyncExternalStore } from 'react';
import { lastDbEvent, onDbEvent, type DbEvent } from './open.ts';

/** The last database event (`blocked`, `versionchange`, `ready`), for the shell's banners. */
export function useDbEvent(): DbEvent | null {
  return useSyncExternalStore(subscribeDbEvents, lastDbEvent, lastDbEvent);
}

function subscribeDbEvents(onChange: () => void): () => void {
  const stop = onDbEvent(onChange);
  return () => {
    stop();
  };
}
