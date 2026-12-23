import {
  createMemoryHistory,
  createRootRoute,
  createRouter,
  type RouterHistory,
} from '@tanstack/react-router';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { act, render } from '@testing-library/react';
import { createElement, useLayoutEffect, useState } from 'react';
import { onDeviceSessionDataRemoved, removeDeviceSessionData } from '@/lib/storage';
import { runRestore } from './navRestore';
import {
  attachNavStack,
  createNavStack,
  NAV_STACK_STORAGE_KEY,
  pageTitle,
  sectionTitle,
  startRestore,
  type NavStack,
  type PageReader,
} from './navStack';

function fakeStorage() {
  const data = new Map<string, string>();
  return {
    data,
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
  };
}

/** A page whose heading and scroll position the test sets before each navigation. */
function fakePage(): PageReader & { heading: string | null; y: number } {
  const page = {
    heading: null as string | null,
    y: 0,
    title: () => page.heading,
    scrollY: () => page.y,
  };
  return page;
}

describe('navStack', () => {
  it('pushes pages and names the previous one by its heading', () => {
    const history = createMemoryHistory({ initialEntries: ['/train'] });
    const page = fakePage();
    const stack = createNavStack(history, { page });
    expect(stack.getSnapshot().previous).toBeNull();

    history.push('/train/history?program=p1');
    expect(stack.getSnapshot().previous).toEqual({
      href: '/train',
      pathname: '/train',
      title: 'Train',
    });

    page.heading = 'History';
    page.y = 1200;
    history.push('/train/workout/w1');
    expect(stack.getSnapshot().previous).toEqual({
      href: '/train/history?program=p1',
      pathname: '/train/history',
      title: 'History',
    });
    expect(stack.entry(1)?.scrollY).toBe(1200);
  });

  it('marks the element that opened the next page and restores it after Back', () => {
    let now = 1000;
    const history = createMemoryHistory({ initialEntries: ['/train/history'] });
    const page = fakePage();
    const stack = createNavStack(history, { page, now: () => now });
    page.heading = 'History';
    page.y = 900;
    stack.markActivation({ kind: 'a', id: '/train/workout/w1', index: 0 });
    history.push('/train/workout/w1');
    history.back();
    expect(stack.index()).toBe(0);
    expect(stack.getSnapshot().previous).toBeNull();
    expect(stack.pendingRestore()).toMatchObject({
      scrollY: 900,
      focus: { kind: 'a', id: '/train/workout/w1', index: 0 },
    });

    // A click older than the window did not open the page: no focus mark.
    stack.markActivation({ kind: 'button', id: 'Show more', index: 0 });
    now += 5000;
    history.push('/train/workout/w2');
    history.back();
    expect(stack.pendingRestore()?.focus).toBeNull();
  });

  it('keeps the page state on a replace with the same path and starts fresh on another path', () => {
    const history = createMemoryHistory({ initialEntries: ['/train/history'] });
    const stack = createNavStack(history, { page: fakePage() });
    stack.writeEntryState('history.rows', 80);
    history.replace('/train/history?q=bench');
    expect(stack.readEntryState('history.rows')).toBe(80);
    expect(stack.entry(0)?.href).toBe('/train/history?q=bench');
    history.replace('/train');
    expect(stack.readEntryState('history.rows')).toBeUndefined();
  });

  it('truncates the forward branch on push and follows Forward', () => {
    const history = createMemoryHistory({ initialEntries: ['/a'] });
    const stack = createNavStack(history, { page: fakePage() });
    history.push('/b');
    history.push('/c');
    history.back();
    expect(stack.getSnapshot().previous?.pathname).toBe('/a');
    history.forward();
    expect(stack.getSnapshot().previous?.pathname).toBe('/b');
    history.back();
    history.push('/d');
    expect(stack.entry(2)?.pathname).toBe('/d');
    expect(stack.getSnapshot().previous?.pathname).toBe('/b');
  });

  it('never calls history.back() on the first entry', () => {
    const history = createMemoryHistory({ initialEntries: ['/x', '/train/workout/w1'] });
    const stack = createNavStack(history, { page: fakePage() });
    // The entry before is one this stack never saw (a deep link): no previous page, back() does nothing.
    expect(stack.getSnapshot().previous).toBeNull();
    stack.back();
    expect(history.location.pathname).toBe('/train/workout/w1');

    history.push('/train/exercises/e1');
    stack.back();
    expect(history.location.pathname).toBe('/train/workout/w1');
    stack.back();
    expect(history.location.pathname).toBe('/train/workout/w1');
  });

  it('treats an entry it never saw as a fresh start after Go', () => {
    // The app opened on the second entry: the first is not the stack's.
    const history = createMemoryHistory({ initialEntries: ['/a', '/b'] });
    const stack = createNavStack(history, { page: fakePage() });
    history.push('/c');
    expect(stack.getSnapshot().previous?.pathname).toBe('/b');
    history.go(-2);
    expect(stack.index()).toBe(0);
    expect(stack.getSnapshot().previous).toBeNull();
    expect(stack.pendingRestore()).toBeNull();
    history.forward();
    expect(stack.getSnapshot().previous?.pathname).toBe('/a');
  });

  it('keeps the stack after a reload of the same entry and starts empty otherwise', () => {
    const storage = fakeStorage();
    const history = createMemoryHistory({ initialEntries: ['/train'] });
    const first = createNavStack(history, { page: fakePage(), storage });
    history.push('/train/history');
    first.detach();
    expect(storage.data.has(NAV_STACK_STORAGE_KEY)).toBe(true);

    // Same history entry (a reload keeps `history.state`): the previous page is still known.
    const reloaded = createNavStack(history, { page: fakePage(), storage, restoreOnStart: true });
    expect(reloaded.getSnapshot().previous?.pathname).toBe('/train');
    reloaded.detach();

    // A new tab or a Home Screen relaunch (new keys): start empty.
    const fresh = createNavStack(createMemoryHistory({ initialEntries: ['/train/history'] }), {
      page: fakePage(),
      storage,
    });
    expect(fresh.getSnapshot().previous).toBeNull();
    fresh.detach();

    // Unreadable storage: start empty without throwing.
    storage.data.set(NAV_STACK_STORAGE_KEY, '{not json');
    const broken = createNavStack(history, { page: fakePage(), storage });
    expect(broken.getSnapshot().previous).toBeNull();
  });

  it('forgets every earlier page and the stored copy on clear (data wipe)', () => {
    let now = 0;
    const storage = fakeStorage();
    const history = createMemoryHistory({ initialEntries: ['/train/history'] });
    const page = fakePage();
    const stack = createNavStack(history, { page, storage, now: () => now });
    stack.writeEntryState('history.query', 'Secret squat');
    page.heading = 'History';
    stack.markActivation({ kind: 'button', id: 'Open Secret squat', index: 0 });
    history.push('/train/workout/w1');
    page.heading = 'Secret squat day';
    page.y = 300;
    history.push('/account/signout');
    expect(storage.data.get(NAV_STACK_STORAGE_KEY)).toContain('Secret squat');

    const seen = vi.fn();
    stack.subscribe(seen);
    stack.markActivation({ kind: 'button', id: 'Sign out and remove data', index: 0 });
    stack.clear();
    expect(storage.data.has(NAV_STACK_STORAGE_KEY)).toBe(false);
    expect(seen).toHaveBeenCalled();
    expect(stack.getSnapshot().previous).toBeNull();
    expect(stack.entry(0)).toBeUndefined();
    expect(stack.entry(1)).toBeUndefined();
    expect(stack.entry(2)).toMatchObject({
      pathname: '/account/signout',
      title: null,
      focus: null,
      state: {},
    });

    // The next navigation writes only what follows the wipe: no old title, focus mark or page state, and no mark
    // from the click that started the wipe.
    now += 100;
    page.heading = 'Sign out';
    history.push('/account');
    const stored = storage.data.get(NAV_STACK_STORAGE_KEY) ?? '';
    expect(stored).not.toContain('Secret squat');
    expect(stored).not.toContain('remove data');
    expect(Object.keys((JSON.parse(stored) as { entries: object }).entries)).toEqual(['2', '3']);
  });

  it("the app router's stack is cleared when the device's data is removed", () => {
    const history = createMemoryHistory({ initialEntries: ['/train/history'] });
    const router = createRouter({ routeTree: createRootRoute(), history });
    const stack = attachNavStack(router, { persist: true });
    stack.writeEntryState('history.query', 'Secret squat');
    history.push('/train/workout/w1');
    history.push('/account/signout');
    expect(sessionStorage.getItem(NAV_STACK_STORAGE_KEY)).toContain('Secret squat');

    removeDeviceSessionData();

    expect(sessionStorage.getItem(NAV_STACK_STORAGE_KEY)).toBeNull();
    expect(stack.getSnapshot().previous).toBeNull();
    expect(stack.entry(0)).toBeUndefined();
    expect(stack.entry(1)).toBeUndefined();
    // Neither the next navigation nor pagehide brings the old pages back.
    history.push('/account');
    window.dispatchEvent(new Event('pagehide'));
    const stored = sessionStorage.getItem(NAV_STACK_STORAGE_KEY) ?? '';
    expect(stored).not.toContain('Secret squat');
    expect(stored).not.toContain('/train/');
    stack.detach();
    sessionStorage.clear();
  });

  describe('data epoch (WIPE-EPOCH)', () => {
    afterEach(() => {
      sessionStorage.clear();
      localStorage.clear();
    });

    /** One page load of the app's browser router on `history`: the stack as it is after the boot check. */
    function load(history: RouterHistory): NavStack {
      return attachNavStack(createRouter({ routeTree: createRootRoute(), history }), {
        persist: true,
      });
    }

    function visitThreePages(): { history: RouterHistory; first: NavStack } {
      const history = createMemoryHistory({ initialEntries: ['/train'] });
      const first = load(history);
      first.writeEntryState('history.query', 'Secret squat');
      history.push('/train/workout/w1');
      history.push('/progress');
      first.persist();
      first.detach();
      expect(sessionStorage.getItem(NAV_STACK_STORAGE_KEY)).toContain('Secret squat');
      return { history, first };
    }

    it('a reload with no removal keeps the stack', () => {
      const { history } = visitThreePages();
      const second = load(history);
      expect(second.entry(0)?.state).toEqual({ 'history.query': 'Secret squat' });
      expect(second.getSnapshot().previous?.pathname).toBe('/train/workout/w1');
      second.detach();
    });

    it("a load after another tab removed the device's data starts with an empty stack", () => {
      const { history } = visitThreePages();
      // "Sign out, remove data" in another tab while this one was discarded or away from the app.
      localStorage.removeItem('castiron.dataEpoch');
      const second = load(history);
      expect(second.getSnapshot().previous).toBeNull();
      expect(second.entry(0)).toBeUndefined();
      expect(second.entry(1)).toBeUndefined();
      expect(sessionStorage.getItem(NAV_STACK_STORAGE_KEY)).toBeNull();
      second.persist();
      expect(sessionStorage.getItem(NAV_STACK_STORAGE_KEY)).not.toContain('Secret squat');
      second.detach();
    });

    it('commits owner updates while the restored document is still hidden', () => {
      const stack = load(createMemoryHistory({ initialEntries: ['/train'] }));
      const committed = vi.fn();
      function Owner() {
        const [title, setTitle] = useState('Secret squat');
        useLayoutEffect(
          () =>
            onDeviceSessionDataRemoved(() => {
              setTitle('');
            }),
          [],
        );
        useLayoutEffect(() => {
          if (!title) committed(document.documentElement.style.opacity);
        }, [title]);
        return createElement('span', null, title);
      }
      const view = render(createElement(Owner));
      try {
        window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
        localStorage.removeItem('castiron.dataEpoch');
        act(() => {
          window.dispatchEvent(new PageTransitionEvent('pageshow', { persisted: true }));
        });
        expect(committed).toHaveBeenCalledWith('0');
        expect(document.documentElement.style.opacity).toBe('');
        expect(view.container.textContent).toBe('');
      } finally {
        view.unmount();
        stack.detach();
      }
    });

    it('a back/forward cache restore after a removal clears the live stack before it is shown', () => {
      const history = createMemoryHistory({ initialEntries: ['/train'] });
      const stack = load(history);
      stack.writeEntryState('history.query', 'Secret squat');
      history.push('/train/workout/w1');
      stack.persist();
      expect(stack.getSnapshot().previous?.pathname).toBe('/train');

      window.dispatchEvent(new PageTransitionEvent('pagehide', { persisted: true }));
      expect(document.documentElement.style.opacity).toBe('0');
      localStorage.removeItem('castiron.dataEpoch');
      const event = new Event('pageshow');
      Object.defineProperty(event, 'persisted', { value: true });
      window.dispatchEvent(event);
      expect(document.documentElement.style.opacity).toBe('');

      expect(stack.getSnapshot().previous).toBeNull();
      expect(stack.entry(0)).toBeUndefined();
      expect(sessionStorage.getItem(NAV_STACK_STORAGE_KEY)).toBeNull();
      stack.detach();
    });
  });

  it('restores the start entry after a Back that reloaded the document', () => {
    const storage = fakeStorage();
    const history = createMemoryHistory({ initialEntries: ['/train/history'] });
    const page = fakePage();
    const first = createNavStack(history, { page, storage });
    page.y = 640;
    first.persist();
    first.detach();
    const again = createNavStack(history, { page, storage, restoreOnStart: true });
    expect(again.pendingRestore()?.scrollY).toBe(640);
  });

  it('restores only the scroll position after a plain reload (m-1)', () => {
    const storage = fakeStorage();
    const history = createMemoryHistory({ initialEntries: ['/train/history'] });
    const page = fakePage();
    const first = createNavStack(history, { page, storage, now: () => 0 });
    first.markActivation({ kind: 'a', id: '/train/workout/w1', index: 0 });
    history.push('/train/workout/w1');
    history.back();
    expect(first.pendingRestore()?.focus).not.toBeNull();
    page.y = 1200;
    first.persist();
    first.detach();
    const visit = createNavStack(history, { page, storage });
    visit.detach();
    expect(visit.pendingRestore()).toBeNull();
    // The reload keeps the scroll position; the focus mark is for Back only.
    const reloaded = createNavStack(history, { page, storage, restoreOnStart: 'scroll' });
    expect(reloaded.pendingRestore()).toEqual({
      key: history.location.state.__TSR_key,
      scrollY: 1200,
      focus: null,
    });
    expect(startRestore('reload')).toBe('scroll');
    expect(startRestore('back_forward')).toBe(true);
    expect(startRestore('navigate')).toBe(false);
    expect(startRestore(undefined)).toBe(false);
  });

  it('drops stored entries whose path, scroll position or focus mark is not one the stack writes (m-2)', () => {
    const history = createMemoryHistory({ initialEntries: ['/a', '/train/history'] });
    const key = history.location.state.__TSR_key ?? '';
    const current = {
      key,
      href: '/train/history',
      pathname: '/train/history',
      title: null,
      scrollY: 0,
    };
    const good = {
      key: 'k0',
      href: '/a?x=1',
      pathname: '/a',
      title: 'A',
      scrollY: 10,
      focus: null,
      state: {},
    };
    const previousFor = (before: Record<string, unknown>) => {
      const storage = fakeStorage();
      const entries = { 0: before, 1: { ...current, focus: null, state: {} } };
      storage.data.set(NAV_STACK_STORAGE_KEY, JSON.stringify({ v: 1, entries }));
      const stack = createNavStack(history, { page: fakePage(), storage });
      stack.detach();
      return stack.getSnapshot().previous?.href ?? null;
    };
    expect(previousFor(good)).toBe('/a?x=1');
    expect(previousFor({ ...good, focus: { kind: 'a', id: '/a', index: 2 } })).toBe('/a?x=1');
    const bad: Record<string, unknown>[] = [
      { ...good, href: 'javascript:alert(1)' },
      { ...good, href: 'https://evil.example/' },
      { ...good, href: '//evil.example' },
      { ...good, href: '/\\evil.example' },
      { ...good, href: '/a b' },
      { ...good, href: '/a\u0000' },
      { ...good, pathname: '//evil.example' },
      { ...good, key: '' },
      { ...good, scrollY: Number.NaN },
      { ...good, scrollY: -5 },
      { ...good, scrollY: '10' },
      { ...good, focus: { kind: 'script', id: '/a', index: 0 } },
      { ...good, focus: { kind: 'a', id: 7, index: 0 } },
      { ...good, focus: { kind: 'a', id: '/a', index: 1.5 } },
      { ...good, focus: { kind: 'a', id: '/a', index: -1 } },
      { ...good, focus: 'a' },
    ];
    // NaN does not survive JSON (it becomes null), which is dropped as well.
    for (const entry of bad) expect(previousFor(entry), JSON.stringify(entry)).toBeNull();
  });

  it('keeps nothing from storage when the current history entry has no key', () => {
    const storage = fakeStorage();
    const entries = {
      0: { key: 'k0', href: '/a', pathname: '/a', title: 'A', scrollY: 0, focus: null, state: {} },
      1: {
        key: 'k1',
        href: '/b',
        pathname: '/b',
        title: 'B',
        scrollY: 300,
        focus: null,
        state: {},
      },
    };
    storage.data.set(NAV_STACK_STORAGE_KEY, JSON.stringify({ v: 1, entries }));
    const keyless = {
      location: { href: '/a', pathname: '/a', search: '', hash: '', state: { __TSR_index: 0 } },
      subscribe: () => () => undefined,
    } as unknown as RouterHistory;
    const stack = createNavStack(keyless, { page: fakePage(), storage, restoreOnStart: true });
    expect(stack.entry(1)).toBeUndefined();
    expect(stack.pendingRestore()).toBeNull();
  });

  it('names tab roots and dated pages by their section, others by their heading', () => {
    expect(pageTitle('/today', 'Good evening')).toBe('Today');
    expect(pageTitle('/food/2026-12-06', 'Sunday, December 6')).toBe('Food');
    expect(pageTitle('/food/2026-12-06/add', 'Add to Breakfast')).toBe('Add food');
    // Ask your AI and the scanner sit beside or over the diary, whose h1 comes first in `main` (B16-CI-FIX item 3).
    expect(pageTitle('/food/2026-12-06/ask-ai', 'Food diary, Today · Sunday, December 6')).toBe(
      'Ask your AI',
    );
    expect(pageTitle('/food/2026-12-06/scan', 'Food diary, Today · Sunday, December 6')).toBe(
      'Scan barcode',
    );
    expect(pageTitle('/train/workout/w1', '  Upper\n A ')).toBe('Upper A');
    expect(pageTitle('/train/workout/w1', '')).toBeNull();
    expect(pageTitle('/body', 'x'.repeat(100))).toHaveLength(80);
    expect(sectionTitle('/train/history')).toBe('History');
    expect(sectionTitle('/check-in')).toBe('Check-in');
    expect(sectionTitle('/nowhere')).toBe('previous page');
  });
});

describe('runRestore (M-1)', () => {
  const INPUTS = ['wheel', 'touchstart', 'pointerdown', 'keydown', 'focusin'];

  afterEach(() => {
    document.body.replaceChildren();
  });

  /** A stack waiting to put back scroll position 900 and the focus on the History row link. */
  function pendingStack(): NavStack {
    const history = createMemoryHistory({ initialEntries: ['/train/history'] });
    const page = fakePage();
    const stack = createNavStack(history, { page, now: () => 0 });
    page.y = 900;
    stack.markActivation({ kind: 'a', id: '/train/workout/w1', index: 0 });
    history.push('/train/workout/w1');
    history.back();
    return stack;
  }

  function setup(status: string) {
    const main = document.createElement('main');
    main.id = 'main-content';
    main.tabIndex = -1;
    const search = document.createElement('input');
    search.setAttribute('aria-label', 'Search');
    const row = document.createElement('a');
    row.href = '/train/workout/w1';
    row.textContent = 'Row';
    main.append(search, row);
    document.body.replaceChildren(main);
    vi.spyOn(document.documentElement, 'scrollHeight', 'get').mockReturnValue(5000);
    // jsdom has no layout: the row is "out of view" and jsdom has no scrollIntoView.
    Element.prototype.scrollIntoView = vi.fn();
    const scrollTo = vi.spyOn(window, 'scrollTo').mockImplementation(() => undefined);
    const removed = vi.spyOn(document, 'removeEventListener');
    const stack = pendingStack();
    const pending = stack.pendingRestore();
    if (!pending) throw new Error('no pending restore');
    const router = { state: { status } };
    return { stack, pending, router, scrollTo, removed };
  }

  const frames = (n = 4) =>
    new Promise<void>((resolve) => {
      let left = n;
      const tick = () => {
        left -= 1;
        if (left <= 0) resolve();
        else requestAnimationFrame(tick);
      };
      requestAnimationFrame(tick);
    });

  const detachedAll = (removed: {
    readonly mock: { readonly calls: readonly (readonly unknown[])[] };
  }) =>
    INPUTS.every((type) => removed.mock.calls.some((call) => call[0] === type && call[2] === true));

  it('puts the scroll position and focus back when the page is ready, then detaches its listeners', async () => {
    const { stack, pending, router, scrollTo, removed } = setup('idle');
    runRestore(router, stack, pending, () => true);
    await vi.waitFor(() => {
      expect(scrollTo).toHaveBeenCalledWith({ top: 900, left: 0, behavior: 'auto' });
    });
    expect(document.activeElement?.getAttribute('href')).toBe('/train/workout/w1');
    expect(stack.pendingRestore()).toBeNull();
    expect(detachedAll(removed)).toBe(true);
  });

  it.each(['wheel', 'touchstart', 'pointerdown', 'keydown'])(
    'is cancelled by user input (%s) before the page is ready',
    async (type) => {
      const { stack, pending, router, scrollTo, removed } = setup('pending');
      runRestore(router, stack, pending, () => true);
      document.querySelector('input')?.dispatchEvent(new Event(type, { bubbles: true }));
      expect(stack.pendingRestore()).toBeNull();
      expect(detachedAll(removed)).toBe(true);
      router.state.status = 'idle';
      await frames();
      expect(scrollTo).not.toHaveBeenCalled();
    },
  );

  it('is cancelled when the user focuses a field, not by focus on the page itself', async () => {
    const { stack, pending, router, scrollTo } = setup('pending');
    runRestore(router, stack, pending, () => true);
    document.querySelector<HTMLElement>('#main-content')?.focus();
    document.body.dispatchEvent(new FocusEvent('focusin', { bubbles: true }));
    expect(stack.pendingRestore()).toBe(pending);
    const field = document.querySelector('input');
    field?.focus();
    expect(stack.pendingRestore()).toBeNull();
    router.state.status = 'idle';
    await frames();
    expect(scrollTo).not.toHaveBeenCalled();
    expect(document.activeElement).toBe(field);
  });

  it.each(['wheel', 'touchstart', 'pointerdown', 'keydown'])(
    'is cancelled by user input (%s) before the restore code has loaded',
    (type) => {
      const { stack, removed } = setup('pending');
      document.querySelector('input')?.dispatchEvent(new Event(type, { bubbles: true }));
      expect(stack.pendingRestore()).toBeNull();
      expect(detachedAll(removed)).toBe(true);
    },
  );

  it('counts focus moved to a control only once focus is watched', () => {
    const { stack, pending, removed } = setup('pending');
    const field = document.querySelector('input');
    field?.focus(); // the app's own focus while the page is being drawn
    expect(stack.pendingRestore()).toBe(pending);
    field?.blur();
    stack.watchRestoreFocus();
    field?.focus();
    expect(stack.pendingRestore()).toBeNull();
    expect(detachedAll(removed)).toBe(true);
  });

  it('detaches its listeners when a newer navigation replaces it', async () => {
    const { stack, pending, router, removed } = setup('pending');
    runRestore(router, stack, pending, () => true);
    stack.clearRestore(); // what a push or replace does
    await vi.waitFor(() => {
      expect(detachedAll(removed)).toBe(true);
    });
  });
});
