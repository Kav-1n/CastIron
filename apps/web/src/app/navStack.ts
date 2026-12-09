import type { AnyRouter, HistoryLocation, RouterHistory } from '@tanstack/react-router';
import type { NavBackSnapshot, NavBackSource, NavPrevious } from '@/ui/PageHeader';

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

export const NAV_STACK_STORAGE_KEY = 'castiron.navStack.v1';
const STORE_VERSION = 1;
/** Entries kept on each side of the current one. */
const KEEP_AROUND = 30;
const MAX_TITLE = 80;
/** A click this recent (ms) is what started the navigation, so Back focuses that element again. */
const CLICK_WINDOW_MS = 2000;
/** Longest wait (ms) for the page, its data and the element to focus after Back. */
const RESTORE_DEADLINE_MS = 3000;
/** After this long (ms) the restore stops waiting for the element to focus and focuses `main`. */
const FOCUS_WAIT_MS = 1500;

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
  readonly storage?: Pick<Storage, 'getItem' | 'setItem'> | null;
  readonly page?: PageReader;
  readonly now?: () => number;
  /**
   * The page load itself was a Back/Forward onto a kept entry (the browser reloads a page whose document is gone):
   * put that entry's scroll position and focus back on the first render.
   */
  readonly restoreOnStart?: boolean;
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
  /** Writes the stack to storage (with the current scroll position). */
  readonly persist: () => void;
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

const SECTION_TITLES: readonly (readonly [RegExp, string])[] = [
  [/^\/(?:today)?$/, 'Today'],
  [/^\/food\/[^/]+\/add(?:\/|$)/, 'Add food'],
  [/^\/food\/library(?:\/|$)/, 'Food Library'],
  [/^\/food(?:\/|$)/, 'Food'],
  [/^\/train\/history$/, 'History'],
  [/^\/train(?:\/|$)/, 'Train'],
  [/^\/progress(?:\/|$)/, 'Progress'],
  [/^\/body(?:\/|$)/, 'Body'],
  [/^\/targets(?:\/|$)/, 'Targets'],
  [/^\/check-in(?:\/|$)/, 'Check-in'],
  [/^\/settings(?:\/|$)/, 'Settings'],
  [/^\/more$/, 'More'],
  [/^\/account(?:\/|$)/, 'Account'],
  [/^\/data(?:\/|$)/, 'Data'],
  [/^\/about(?:\/|$)/, 'About'],
  [/^\/diagnostics(?:\/|$)/, 'Diagnostics'],
];

/** The section a path belongs to, used when a page's heading could not be read. */
export function sectionTitle(pathname: string): string {
  for (const [pattern, title] of SECTION_TITLES) if (pattern.test(pathname)) return title;
  return 'previous page';
}

/**
 * Pages whose heading is a date, a greeting or a long description get their section name instead, so the back label
 * stays short and says where it goes.
 */
const CURATED: readonly RegExp[] = [
  /^\/(?:today)?$/,
  /^\/food(?:\/[^/]+)?$/,
  /^\/food\/[^/]+\/add(?:\/|$)/,
  /^\/train$/,
  /^\/progress$/,
  /^\/more$/,
];

/** The back label for a page: its section name for tab roots and dated pages, else its heading. */
export function pageTitle(pathname: string, heading: string | null): string | null {
  if (CURATED.some((pattern) => pattern.test(pathname))) return sectionTitle(pathname);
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

function isEntry(value: unknown): value is NavEntry {
  if (typeof value !== 'object' || value === null) return false;
  const entry = value as Record<string, unknown>;
  return (
    typeof entry.key === 'string' &&
    typeof entry.href === 'string' &&
    typeof entry.pathname === 'string' &&
    (entry.title === null || typeof entry.title === 'string') &&
    typeof entry.scrollY === 'number' &&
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

  // After a reload the stored entries are kept only when the current one is the same history entry.
  if (entries.get(index)?.key !== entryKey(history.location)) entries = new Map();
  entries.set(index, {
    ...(entries.get(index) ?? freshEntry(history.location)),
    href: history.location.href,
  });
  const startEntry = entries.get(index);
  if (options.restoreOnStart === true && startEntry && startEntry.scrollY > 0) {
    restore = { key: startEntry.key, scrollY: startEntry.scrollY, focus: startEntry.focus };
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
    const key = entryKey(location);
    const nextIndex = entryIndex(location);
    switch (action.type) {
      case 'PUSH': {
        captureOutgoing(true);
        for (const at of [...entries.keys()]) if (at >= nextIndex) entries.delete(at);
        entries.set(nextIndex, freshEntry(location));
        restore = null;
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
        restore = null;
        break;
      }
      default: {
        // BACK, FORWARD, GO (browser buttons, the edge swipe, a back control).
        captureOutgoing(true);
        const known = entries.get(nextIndex);
        if (known?.key === key) {
          entries.set(nextIndex, { ...known, href: location.href });
          restore = { key, scrollY: known.scrollY, focus: known.focus };
        } else {
          // An entry this stack never saw (or saw before a reset): drop what it held before it, so no label lies.
          for (const at of [...entries.keys()]) if (at < nextIndex) entries.delete(at);
          entries.set(nextIndex, freshEntry(location));
          restore = null;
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
      restore = null;
    },
    persist,
    detach: () => {
      unsubscribe();
      listeners.clear();
    },
  };
}

// --- Browser wiring -------------------------------------------------------------------------------------------------

const MAIN = '#main-content';

function accessibleName(el: Element): string {
  return (el.getAttribute('aria-label') ?? el.textContent).replace(/\s+/g, ' ').trim();
}

function candidates(mark: FocusMark): Element[] {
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

function findMarked(mark: FocusMark): HTMLElement | null {
  const found = candidates(mark);
  const el = found[mark.index] ?? found[0];
  return el instanceof HTMLElement ? el : null;
}

function inView(el: HTMLElement): boolean {
  const rect = el.getBoundingClientRect();
  return rect.bottom > 0 && rect.top < window.innerHeight;
}

/**
 * Puts the scroll position and focus back after Back/Forward, once the page and its data are drawn: the router is
 * idle, the page is tall enough for the saved position (lists load in pages, History 40 at a time) and the element
 * that opened the next page is there again (or `FOCUS_WAIT_MS` passed). Runs after the router's own scroll-to-top.
 */
function runRestore(
  router: AnyRouter,
  stack: NavStack,
  pending: PendingRestore,
  rendered: () => boolean,
): void {
  const started = performance.now();
  const step = () => {
    if (stack.pendingRestore() !== pending) return; // a newer navigation took over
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
    window.scrollTo({ top: pending.scrollY, left: 0, behavior: 'auto' });
    if (target) {
      target.focus({ preventScroll: true });
      if (!inView(target)) target.scrollIntoView({ block: 'center' });
    } else {
      document.querySelector<HTMLElement>(MAIN)?.focus({ preventScroll: true });
    }
  };
  requestAnimationFrame(step);
}

const stacks = new WeakMap<AnyRouter, NavStack>();

function sessionStore(): Storage | null {
  try {
    return typeof sessionStorage === 'undefined' ? null : sessionStorage;
  } catch {
    return null;
  }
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
  const stack = createNavStack(router.history as RouterHistory, {
    storage: options.persist ? sessionStore() : null,
    restoreOnStart: options.persist && navigation?.type === 'back_forward',
  });
  stacks.set(router, stack);
  if (typeof window === 'undefined' || typeof document === 'undefined') return stack;

  if (options.persist) {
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
    renderedKey = entryKey(event.toLocation);
    const pending = stack.pendingRestore();
    if (pending && pending.key === renderedKey) {
      runRestore(router, stack, pending, () => renderedKey === pending.key);
    }
  });

  return stack;
}

/** The router's stack, attached on first use (component tests build routers without `createAppRouter`). */
export function navStackFor(router: AnyRouter): NavStack {
  return stacks.get(router) ?? attachNavStack(router, { persist: false });
}
