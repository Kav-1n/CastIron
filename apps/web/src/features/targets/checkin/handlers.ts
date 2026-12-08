/**
 * The page's Accept and Keep current handlers, for the palette commands. The page sets them on mount and clears them
 * on unmount, so a command run elsewhere finds nothing. A module-level ref (not React state) keeps this file free of
 * the database and the page, so the eager commands can import it.
 */
export interface CheckInHandlers {
  /** Runs Accept; announces why nothing happened when the button is disabled. */
  readonly accept: () => void;
  /** Runs Keep current; announces why nothing happened when the button is disabled. */
  readonly keepCurrent: () => void;
}

let current: CheckInHandlers | null = null;

export function setCheckInHandlers(handlers: CheckInHandlers | null): void {
  current = handlers;
}

export function getCheckInHandlers(): CheckInHandlers | null {
  return current;
}
