import { flushSync } from 'react-dom';
import type { AnyRouter, HistoryLocation, RouterHistory } from '@tanstack/react-router';
import type { NavBackSnapshot, NavBackSource, NavPrevious } from '@/ui/PageHeader';
import {
  accountRenderedAfterWipe,
  resumeAfterLocalWipe,
  onDeviceSessionDataRemoved,
  startSessionEpochGuard,
  type SessionKey,
} from '@/lib/storage';
import { isCuratedTitle, sectionTitle } from './routeTitles';

/**
 * In-app navigation stack (NAV-B P3): the pages visited in this tab, keyed by history entry, so a back control can
 * go where the user came from and name that page, and Back can put the scroll position and focus back.
 *
 * - Keyed by the history entry: TanStack history stores `__TSR_index` (the entry's position) and `__TSR_key` (a new
 *   key on every push and replace) in `history.state`, and the browser keeps that state for Back, Forward, the
 *   iPhone edge swipe and a reload. The stack is a map from index to entry; an entry is trusted only while its key
 *   matches, so an entry never names a page the browser would not go back to.
 * - Kept in sessionStorage, so a reload in the same tab keeps it and a new tab or a Home Screen relaunch starts empty
 *   (back controls then use their fixed parent).
 * - Push truncates the entries after the new one (the forward branch is gone), replace keeps the entry's page state
 *   when the path stays the same (History filters and search replace the entry), Back/Forward/Go move the index.
 *
 * Titles and the scroll position of the page being left are read when the history notifies, which is before the
 * router renders the next page, so the DOM still shows the page being left.
 */

export const NAV_STACK_STORAGE_KEY: SessionKey = 'castiron.navStack.v1';
const STORE_VERSION = 1;
/** Entries kept on each side of the current one. */
const KEEP_AROUND = 30;
const MAX_TITLE = 80;
/** A click this recent (ms) is what started the navigation, so Back focuses that element again. */
const CLICK_WINDOW_MS = 2000;
/** User input that takes over from a pending restore: the user scrolls, taps, clicks or types. */
const INPUT_EVENTS = ['wheel', 'touchstart', 'pointerdown', 'keydown'] as const;
export const MAIN = '#main-content';

/** The element that opened the next page: a link by its href, or a button by its name, and its position. */
export interface FocusMark {
  readonly kind: 'a' | 'button';
  /** `href` attribute of a link, accessible name of a button. */
  readonly id: string;
  /** Position among the elements in `main` with the same kind and id. */
  readonly index: number;
}

export interface NavEntry {
  readonly key: string;
  readonly href: string;
  readonly pathname: string;
  readonly title: string | null;
  readonly scrollY: number;
  readonly focus: FocusMark | null;
  readonly state: Readonly<Record<string, unknown>>;
}

export interface PendingRestore {
  readonly key: string;
  readonly scrollY: number;
  readonly focus: FocusMark | null;
}

/** What the stack reads from the page being left. Injected so unit tests run without layout. */
export interface PageReader {
  readonly title: () => string | null;
  readonly scrollY: () => number;
}

export interface NavStackOptions {
  /** Where the stack is kept between reloads (null: memory only). */
  readonly storage?: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'> | null;
  readonly beforeNavigation?: (push: boolean) => void;
  readonly page?: PageReader;
  readonly now?: () => number;
  /**
   * What to put back on the first render from the kept start entry. `true`: the page load itself was a Back/Forward
   * onto a kept entry (the browser reloads a page whose document is gone), so the scroll position and focus.
   * `'scroll'`: a plain reload, so the scroll position only (focus stays on the page as it loads).
   */
  readonly restoreOnStart?: boolean | 'scroll';
}

export interface NavStack extends NavBackSource {
  /** Current entry index (`__TSR_index`). */
  readonly index: () => number;
  readonly entry: (index: number) => NavEntry | undefined;
  /** Records the element that is about to open another page (a click on a link or button). */
  readonly markActivation: (mark: FocusMark) => void;
  /** The scroll and focus to put back for `key` after Back/Forward, if any. */
  readonly pendingRestore: () => PendingRestore | null;
  readonly clearRestore: () => void;
  /**
   * Also lets focus moved to a control cancel the pending restore. Separate from the other input, which counts from
   * the moment the restore is set: until the destination is drawn, the app moves focus itself (autofocus, a closing
   * dialog returning focus).
   */
  readonly watchRestoreFocus: () => void;
  /** Writes the stack to storage (with the current scroll position). */
  readonly persist: () => void;
  /**
   * Forgets every page visited before this one (titles, focus marks, scroll positions, page state) and removes the
   * stored copy, for a data wipe. The current entry stays, empty, so the stack keeps working; the next navigation
   * writes only what follows.
   */
  readonly clear: () => void;
  readonly detach: () => void;
}

function entryKey(location: { readonly state?: unknown }): string {
  const state = location.state as { __TSR_key?: unknown; key?: unknown } | undefined;
  const key = state?.__TSR_key ?? state?.key;
  return typeof key === 'string' ? key : '';
}

function entryIndex(location: { readonly state?: unknown }): number {
  const index = (location.state as { __TSR_index?: unknown } | undefined)?.__TSR_index;
  return typeof index === 'number' && Number.isInteger(index) && index >= 0 ? index : 0;
}

export { sectionTitle };

/** The back label for a page: its section name for tab roots and dated pages, else its heading. */
export function pageTitle(pathname: string, heading: string | null): string | null {
  if (isCuratedTitle(pathname)) return sectionTitle(pathname);
  const text = heading?.replace(/\s+/g, ' ').trim() ?? '';
  if (text.length === 0) return null;
  return text.length > MAX_TITLE ? `${text.slice(0, MAX_TITLE - 1)}…` : text;
}

const domReader: PageReader = {
  title: () => {
    if (typeof document === 'undefined') return null;
    const heading = document.querySelector('main h1') ?? document.querySelector('h1');
    return heading?.textContent ?? null;
  },
  scrollY: () => (typeof window === 'undefined' ? 0 : Math.round(window.scrollY)),
};

interface Stored {
  readonly v: number;
  readonly entries: Record<string, NavEntry>;
}

/**
 * An in-app path: starts with one "/" (not "//", which is another host) and holds no backslash (browsers read it as
 * "/"), whitespace or control character. Stored entries become links, so anything else is dropped.
 */
export function isAppPath(value: unknown): value is string {
  if (typeof value !== 'string' || !value.startsWith('/') || value.startsWith('//')) return false;
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    if (code <= 0x20 || code === 0x7f || (code >= 0x80 && code <= 0x9f) || char === '\\')
      return false;
  }
  return !/\s/u.test(value);
}

function isFocusMark(value: unknown): value is FocusMark {
  if (typeof value !== 'object' || value === null) return false;
  const mark = value as Record<string, unknown>;
  return (
    (mark.kind === 'a' || mark.kind === 'button') &&
    typeof mark.id === 'string' &&
    Number.isInteger(mark.index) &&
    (mark.index as number) >= 0
  );
}

/** A stored entry is used only when every field has the shape the stack writes (sessionStorage is page-writable). */
function isEntry(value: unknown): value is NavEntry {
  if (typeof value !== 'object' || value === null) return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.key === 'string' &&
    entry.key !== '' &&
    isAppPath(entry.href) &&
    isAppPath(entry.pathname) &&
    (entry.title === null || typeof entry.title === 'string') &&
    typeof entry.scrollY === 'number' &&
    Number.isFinite(entry.scrollY) &&
    entry.scrollY >= 0 &&
    (entry.focus === null || entry.focus === undefined || isFocusMark(entry.focus)) &&
    typeof entry.state === 'object' &&
    entry.state !== null
  );
}

function load(storage: NavStackOptions['storage']): Map<number, NavEntry> {
  const entries = new Map<number, NavEntry>();
  if (!storage) return entries;
  try {
    const raw = storage.getItem(NAV_STACK_STORAGE_KEY);
    if (raw === null) return entries;
    const parsed = JSON.parse(raw) as Partial<Stored>;
    if (parsed.v !== STORE_VERSION || typeof parsed.entries !== 'object') return entries;
    for (const [index, entry] of Object.entries(parsed.entries)) {
      const at = Number(index);
      if (Number.isInteger(at) && at >= 0 && isEntry(entry)) {
        entries.set(at, { ...entry, focus: entry.focus ?? null });
      }
    }
  } catch {
    // Unreadable or blocked storage: start empty, back controls use their fixed parent.
  }
  return entries;
}

function freshEntry(location: HistoryLocation): NavEntry {
  return {
    key: entryKey(location),
    href: location.href,
    pathname: location.pathname,
    title: null,
    scrollY: 0,
    focus: null,
    state: {},
  };
}

/** Focus that is not the user's: on nothing (`body`) or on `main` (the shell's own focus after a route change). */
export function isPassiveFocus(target: EventTarget | null): boolean {
  if (target === document.body || target === document.documentElement || target === null)
    return true;
  return target instanceof Element && target.matches(MAIN);
}

/** Calls `cancel` on user input until `stop`. `watchFocus` adds focus moved to a control. */
function watchInput(cancel: () => void) {
  const onFocus = (event: Event) => {
    if (!isPassiveFocus(event.target)) cancel();
  };
  const target = typeof document === 'undefined' ? null : document;
  for (const type of INPUT_EVENTS)
    target?.addEventListener(type, cancel, { capture: true, passive: true });
  return {
    watchFocus: () => target?.addEventListener('focusin', onFocus, true),
    stop: () => {
      for (const type of INPUT_EVENTS) target?.removeEventListener(type, cancel, true);
      target?.removeEventListener('focusin', onFocus, true);
    },
  };
}

/** Builds a stack on `history`. Every notification (push, replace, Back, Forward, Go) keeps it in step. */
export function createNavStack(history: RouterHistory, options: NavStackOptions = {}): NavStack {
  const storage = options.storage ?? null;
  const page = options.page ?? domReader;
  const now = options.now ?? (() => Date.now());
  const listeners = new Set<() => void>();

  let entries = load(storage);
  let index = entryIndex(history.location);
  let lastActivation: { readonly mark: FocusMark; readonly at: number } | null = null;
  let restore: PendingRestore | null = null;
  let watch: ReturnType<typeof watchInput> | null = null;
  /** Every change of the pending restore goes through here, so its listeners exist exactly while it does. */
  const setRestore = (next: PendingRestore | null) => {
    watch?.stop();
    restore = next;
    watch = next
      ? watchInput(() => {
          setRestore(null);
        })
      : null;
  };

  // After a reload the stored entries are kept only when the current one is the same history entry (one with a key:
  // an entry without `history.state` matches nothing).
  const startKey = entryKey(history.location);
  if (startKey === '' || entries.get(index)?.key !== startKey) entries = new Map();
  entries.set(index, {
    ...(entries.get(index) ?? freshEntry(history.location)),
    href: history.location.href,
  });
  const startEntry = entries.get(index);
  if (options.restoreOnStart && startEntry && startEntry.scrollY > 0) {
    const focus = options.restoreOnStart === true ? startEntry.focus : null;
    setRestore({ key: startEntry.key, scrollY: startEntry.scrollY, focus });
  }

  const buildSnapshot = (): NavBackSnapshot => {
    const current = entries.get(index);
    const before = index > 0 ? entries.get(index - 1) : undefined;
    const previous: NavPrevious | null = before
      ? {
          href: before.href,
          pathname: before.pathname,
          title: before.title ?? sectionTitle(before.pathname),
        }
      : null;
    return { key: current?.key ?? '', previous };
  };
  let snapshot = buildSnapshot();

  const prune = () => {
    for (const at of entries.keys()) if (Math.abs(at - index) > KEEP_AROUND) entries.delete(at);
  };

  const persist = () => {
    if (!storage) return;
    const current = entries.get(index);
    if (current) entries.set(index, { ...current, scrollY: page.scrollY() });
    try {
      const stored: Stored = { v: STORE_VERSION, entries: Object.fromEntries(entries) };
      storage.setItem(NAV_STACK_STORAGE_KEY, JSON.stringify(stored));
    } catch {
      // Full or blocked storage: the stack still works for this page load.
    }
  };

  const notify = () => {
    snapshot = buildSnapshot();
    for (const listener of listeners) listener();
  };

  /** Records what the page being left looks like: its name, scroll position and the element that opened the next. */
  const captureOutgoing = (withFocus: boolean) => {
    const current = entries.get(index);
    if (!current) return;
    const recent =
      lastActivation && now() - lastActivation.at <= CLICK_WINDOW_MS ? lastActivation.mark : null;
    entries.set(index, {
      ...current,
      title: pageTitle(current.pathname, page.title()) ?? current.title,
      scrollY: page.scrollY(),
      focus: withFocus ? recent : current.focus,
    });
    lastActivation = null;
  };

  const sync = ({ location, action }: Parameters<Parameters<RouterHistory['subscribe']>[0]>[0]) => {
    // Redirects replace the current entry. The wipe's own push to /account precedes onRendered.
    if (action.type !== 'REPLACE') options.beforeNavigation?.(action.type === 'PUSH');
    const key = entryKey(location);
    const nextIndex = entryIndex(location);
    switch (action.type) {
      case 'PUSH': {
        captureOutgoing(true);
        for (const at of [...entries.keys()]) if (at >= nextIndex) entries.delete(at);
        entries.set(nextIndex, freshEntry(location));
        setRestore(null);
        break;
      }
      case 'REPLACE': {
        const current = entries.get(nextIndex);
        if (current && current.pathname === location.pathname) {
          entries.set(nextIndex, { ...current, key, href: location.href });
        } else {
          captureOutgoing(false);
          entries.set(nextIndex, { ...freshEntry(location), focus: null });
        }
        setRestore(null);
        break;
      }
      default: {
        // BACK, FORWARD, GO (browser buttons, the edge swipe, a back control).
        captureOutgoing(true);
        const known = entries.get(nextIndex);
        if (known?.key === key) {
          entries.set(nextIndex, { ...known, href: location.href });
          setRestore({ key, scrollY: known.scrollY, focus: known.focus });
        } else {
          // An entry this stack never saw (or saw before a reset): drop what it held before it, so no label lies.
          for (const at of [...entries.keys()]) if (at < nextIndex) entries.delete(at);
          entries.set(nextIndex, freshEntry(location));
          setRestore(null);
        }
      }
    }
    index = nextIndex;
    prune();
    persist();
    notify();
  };

  const unsubscribe = history.subscribe(sync);

  return {
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    getSnapshot: () => snapshot,
    back: () => {
      if (index > 0 && entries.has(index - 1)) history.back();
    },
    readEntryState: (name) => entries.get(index)?.state[name],
    writeEntryState: (name, value) => {
      const current = entries.get(index);
      if (!current) return;
      entries.set(index, { ...current, state: { ...current.state, [name]: value } });
      persist();
    },
    index: () => index,
    entry: (at) => entries.get(at),
    markActivation: (mark) => {
      lastActivation = { mark, at: now() };
    },
    pendingRestore: () => restore,
    clearRestore: () => {
      setRestore(null);
    },
    watchRestoreFocus: () => {
      watch?.watchFocus();
    },
    persist,
    clear: () => {
      const current = entries.get(index);
      entries = new Map();
      // During a history notification history.location already points at the destination.
      if (current)
        entries.set(index, { ...current, title: null, scrollY: 0, focus: null, state: {} });
      lastActivation = null;
      setRestore(null);
      try {
        storage?.removeItem(NAV_STACK_STORAGE_KEY);
      } catch {
        // Blocked storage: nothing was kept there.
      }
      notify();
    },
    detach: () => {
      setRestore(null);
      unsubscribe();
      listeners.clear();
    },
  };
}

// --- Browser wiring -------------------------------------------------------------------------------------------------

function accessibleName(el: Element): string {
  return (el.getAttribute('aria-label') ?? el.textContent).replace(/\s+/g, ' ').trim();
}

/** The elements in `main` a focus mark can point at, in document order. */
export function candidates(mark: FocusMark): Element[] {
  const main = document.querySelector(MAIN);
  if (!main) return [];
  if (mark.kind === 'a') {
    return Array.from(main.querySelectorAll('a[href]')).filter(
      (el) => el.getAttribute('href') === mark.id,
    );
  }
  return Array.from(main.querySelectorAll('button')).filter((el) => accessibleName(el) === mark.id);
}

/** The mark for a clicked element inside `main`, or null for clicks elsewhere (tab bar, sidebar, floating bar). */
export function markFor(target: EventTarget | null): FocusMark | null {
  if (!(target instanceof Element)) return null;
  const el = target.closest('a[href], button');
  if (!el?.closest(MAIN)) return null;
  const mark: Omit<FocusMark, 'index'> =
    el.localName === 'a'
      ? { kind: 'a', id: el.getAttribute('href') ?? '' }
      : { kind: 'button', id: accessibleName(el) };
  if (mark.id === '') return null;
  const index = candidates({ ...mark, index: 0 }).indexOf(el);
  return { ...mark, index: Math.max(0, index) };
}

const stacks = new WeakMap<AnyRouter, NavStack>();

function sessionStore(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
}

/** What a page load puts back from the kept entry, by how the document was loaded. */
export function startRestore(type: string | undefined): boolean | 'scroll' {
  if (type === 'back_forward') return true;
  return type === 'reload' ? 'scroll' : false;
}

/**
 * Attaches a stack to `router` (once). `persist` keeps it in sessionStorage and takes over the browser's scroll
 * restoration (the app's browser router); in-memory test routers keep it in memory.
 */
export function attachNavStack(
  router: AnyRouter,
  options: { readonly persist: boolean },
): NavStack {
  const existing = stacks.get(router);
  if (existing) return existing;
  const navigation =
    typeof performance === 'undefined' || typeof performance.getEntriesByType !== 'function'
      ? undefined
      : (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined);
  // This is the app's first read of session data on a page load (the router is created before the first render), so
  // session data from before a removal of this device's data is dropped here, and again on a back/forward cache
  // restore, through the owners registered below (WIPE-EPOCH).
  if (options.persist) startSessionEpochGuard(flushSync);
  // A redirect is not an interaction. Only accept a push from a user event, or a history traversal.
  let interacting = false;
  const noteInteraction = (event: Event) => {
    if (!event.isTrusted) return;
    interacting = true;
    window.setTimeout(() => {
      interacting = false;
    }, 0);
  };
  const stack = createNavStack(router.history as RouterHistory, {
    beforeNavigation: (push) => {
      if (options.persist && (!push || interacting)) resumeAfterLocalWipe();
    },
    storage: options.persist ? sessionStore() : null,
    // Back/Forward that reloaded the document: scroll and focus. A plain reload: the scroll position only (m-1).
    restoreOnStart: options.persist ? startRestore(navigation?.type) : false,
  });
  stacks.set(router, stack);
  if (options.persist) {
    // Removing this device's data (lib/storage removeDeviceSessionData) forgets the pages visited in this tab too:
    // the stack holds page titles (workout, routine and food names), button names and page state.
    onDeviceSessionDataRemoved(stack.clear);
  }
  if (typeof window === 'undefined' || typeof document === 'undefined') return stack;

  if (options.persist) {
    window.addEventListener('click', noteInteraction, true);
    window.addEventListener('keydown', noteInteraction, true);
    // The stack restores the scroll position itself, after the data loads; the browser's own restore would jump
    // to a position the page is not yet tall enough for.
    if ('scrollRestoration' in window.history) window.history.scrollRestoration = 'manual';
    window.addEventListener('pagehide', () => {
      stack.persist();
    });
  }

  document.addEventListener(
    'click',
    (event) => {
      const mark = markFor(event.target);
      if (mark) stack.markActivation(mark);
    },
    true,
  );

  let renderedKey = '';
  router.subscribe('onRendered', (event) => {
    if (options.persist && event.toLocation.pathname === '/account') accountRenderedAfterWipe();
    renderedKey = entryKey(event.toLocation);
    const pending = stack.pendingRestore();
    if (pending && pending.key === renderedKey) {
      // Two frames on, the page's own effects (autofocus) have run; focus moved after that is the user's.
      requestAnimationFrame(() => {
        requestAnimationFrame(() => {
          if (stack.pendingRestore() === pending) stack.watchRestoreFocus();
        });
      });
      // The restore code loads on first use (it is not needed for the first paint of a plain visit).
      import('./navRestore')
        .then(({ runRestore }) => {
          if (stack.pendingRestore() !== pending) return;
          runRestore(router, stack, pending, () => renderedKey === pending.key);
        })
        .catch(() => {
          if (stack.pendingRestore() === pending) stack.clearRestore();
        });
    }
  });

  return stack;
}

/** The router's stack, attached on first use (component tests build routers without `createAppRouter`). */
export function navStackFor(router: AnyRouter): NavStack {
  return stacks.get(router) ?? attachNavStack(router, { persist: false });
}
