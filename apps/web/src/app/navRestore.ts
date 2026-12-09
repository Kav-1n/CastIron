import { candidates, MAIN, type FocusMark, type NavStack, type PendingRestore } from './navStack';

/**
 * The scroll and focus restore after Back/Forward or a reload (NAV-B P3). Loaded on the first restore, so the entry
 * chunk carries only the stack.
 */

/** Longest wait (ms) for the page, its data and the element to focus after Back. */
const RESTORE_DEADLINE_MS = 3000;
/** After this long (ms) the restore stops waiting for the element to focus and focuses `main`. */
const FOCUS_WAIT_MS = 1500;
/** User input that takes over from a pending restore: the user scrolls, taps, clicks, types or moves focus. */
const INPUT_EVENTS = ['wheel', 'touchstart', 'pointerdown', 'keydown', 'focusin'] as const;

/** The router state the restore waits on (idle: the route's data loaded). */
export interface RestoreRouter {
  readonly state: { readonly status: string };
}

function findMarked(mark: FocusMark): HTMLElement | null {
  const found = candidates(mark);
  const el = found[mark.index] ?? found[0];
  return el instanceof HTMLElement ? el : null;
}

function inView(el: HTMLElement): boolean {
  const rect = el.getBoundingClientRect();
  return rect.bottom > 0 && rect.top < window.innerHeight;
}

/** Focus that is not the user's: on nothing (`body`) or on `main` (the shell's own focus after a route change). */
function isPassiveFocus(target: EventTarget | null): boolean {
  if (target === document.body || target === document.documentElement || target === null)
    return true;
  return target instanceof Element && target.matches(MAIN);
}

/**
 * Puts the scroll position and focus back once the page and its data are drawn: the router is idle, the page is tall
 * enough for the saved position (lists load in pages, History 40 at a time) and the element that opened the next
 * page is there again (or `FOCUS_WAIT_MS` passed). Runs after the router's own scroll-to-top.
 *
 * User input while it waits (scroll, tap, click, a key, focus moved to a control) cancels it, so a late restore
 * never moves a page the user is already reading or typing in. Its listeners go when it finishes, when it is
 * cancelled and when a newer navigation replaces it.
 */
export function runRestore(
  router: RestoreRouter,
  stack: NavStack,
  pending: PendingRestore,
  rendered: () => boolean,
): void {
  const started = performance.now();
  let finished = false;
  let restoring = false;

  const finish = () => {
    if (finished) return;
    finished = true;
    for (const type of INPUT_EVENTS) document.removeEventListener(type, onInput, true);
  };

  function onInput(event: Event): void {
    if (restoring) return;
    if (event.type === 'focusin' && isPassiveFocus(event.target)) return;
    if (stack.pendingRestore() === pending) stack.clearRestore();
    finish();
  }

  const step = () => {
    if (finished) return;
    if (stack.pendingRestore() !== pending) {
      finish(); // cancelled, or a newer navigation took over
      return;
    }
    const elapsed = performance.now() - started;
    const doc = document.documentElement;
    const tallEnough = doc.scrollHeight - window.innerHeight >= pending.scrollY - 2;
    const target = pending.focus ? findMarked(pending.focus) : null;
    const focusReady = pending.focus === null || target !== null || elapsed >= FOCUS_WAIT_MS;
    const ready = rendered() && router.state.status === 'idle' && tallEnough && focusReady;
    if (!ready && elapsed < RESTORE_DEADLINE_MS) {
      requestAnimationFrame(step);
      return;
    }
    stack.clearRestore();
    restoring = true;
    window.scrollTo({ top: pending.scrollY, left: 0, behavior: 'auto' });
    if (target) {
      target.focus({ preventScroll: true });
      if (!inView(target)) target.scrollIntoView({ block: 'center' });
    } else if (pending.focus !== null || isPassiveFocus(document.activeElement)) {
      // A reload restores the scroll position only: focus the page only if nothing else holds focus.
      document.querySelector<HTMLElement>(MAIN)?.focus({ preventScroll: true });
    }
    restoring = false;
    finish();
  };

  for (const type of INPUT_EVENTS)
    document.addEventListener(type, onInput, { capture: true, passive: true });
  requestAnimationFrame(step);
}
