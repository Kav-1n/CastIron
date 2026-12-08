/**
 * Focus hand-off between Add food's **Scan** button and the scanner (B5b-1).
 *
 * On desktop the scanner opens as a dialog over the diary, which replaces Add food's pane, so the button that opened it
 * is gone while the scanner is open. These two flags let the scanner know it was opened from that button (so Close can
 * step back in history) and let the rebuilt Add food page put focus back on the button.
 */
let openedFromTrigger = false;
let focusTriggerBack = false;

/** The Scan button was pressed: the next scanner page was opened from Add food. */
export function markScanOpener(): void {
  openedFromTrigger = true;
}

/** Read by the scanner page when it mounts; true once per press of the Scan button. */
export function takeScanOpener(): boolean {
  const value = openedFromTrigger;
  openedFromTrigger = false;
  return value;
}

/** The scanner closed by going back to Add food: its Scan button takes focus when it mounts. */
export function requestScanFocusBack(): void {
  focusTriggerBack = true;
}

/** Read by Add food's Scan button when it mounts. */
export function takeScanFocusBack(): boolean {
  const value = focusTriggerBack;
  focusTriggerBack = false;
  return value;
}
