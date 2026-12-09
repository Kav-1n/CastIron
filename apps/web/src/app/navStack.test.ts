import { createMemoryHistory } from '@tanstack/react-router';
import { describe, expect, it } from 'vitest';
import {
  createNavStack,
  NAV_STACK_STORAGE_KEY,
  pageTitle,
  sectionTitle,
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

  it('names tab roots and dated pages by their section, others by their heading', () => {
    expect(pageTitle('/today', 'Good evening')).toBe('Today');
    expect(pageTitle('/food/2026-12-06', 'Sunday, December 6')).toBe('Food');
    expect(pageTitle('/food/2026-12-06/add', 'Add to Breakfast')).toBe('Add food');
    expect(pageTitle('/train/workout/w1', '  Upper\n A ')).toBe('Upper A');
    expect(pageTitle('/train/workout/w1', '')).toBeNull();
    expect(pageTitle('/body', 'x'.repeat(100))).toHaveLength(80);
    expect(sectionTitle('/train/history')).toBe('History');
    expect(sectionTitle('/check-in')).toBe('Check-in');
    expect(sectionTitle('/nowhere')).toBe('previous page');
  });
});
