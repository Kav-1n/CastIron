/**
 * Tells a sign-out the user chose apart from a session the server ended (Q3-1s-4).
 *
 * The sync layer records neither reason: both leave the identity with `signedIn: false` and publish `signedOut`. The
 * sign-out flow marks the intent once a sign-out succeeds (B16-SYNC m-4), so `/account` can show a calm "You're signed
 * out" after a chosen sign-out and keep the warning for a 401, also one that comes while the flow is open. The mark
 * lives in `sessionStorage` (this tab, survives a reload) and is cleared as soon as the account is signed in again
 * (on `/account` or an account flow page: sign-in, sign-up, recover) or leaves the device.
 */
import { useSyncExternalStore } from 'react';

const KEY = 'castiron.signOutIntent';
const listeners = new Set<() => void>();

function read(): boolean {
  try {
    return window.sessionStorage.getItem(KEY) === '1';
  } catch {
    return false;
  }
}

function write(value: boolean): void {
  try {
    if (value) window.sessionStorage.setItem(KEY, '1');
    else window.sessionStorage.removeItem(KEY);
  } catch {
    // Storage blocked (private mode quotas): the page falls back to the session-ended copy.
  }
  for (const listener of listeners) listener();
}

/** The user's sign-out succeeded: the signed-out state that follows is their own. */
export function markSignOutIntent(): void {
  if (!read()) write(true);
}

/** Signed in again, or no account left on this device. */
export function clearSignOutIntent(): void {
  if (read()) write(false);
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** Whether the current signed-out state follows a sign-out the user chose in this tab. */
export function useSignOutIntent(): boolean {
  return useSyncExternalStore(subscribe, read, () => false);
}
