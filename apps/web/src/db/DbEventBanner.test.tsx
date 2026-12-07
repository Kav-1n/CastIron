import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BLOCKED_MESSAGE,
  DELETED_MESSAGE,
  DbEventBanner,
  UPGRADED_MESSAGE,
} from './DbEventBanner.tsx';
import { getDb, openDb } from './open.ts';
import { resetDatabase } from './test/helpers.ts';

beforeEach(async () => {
  await resetDatabase();
});

afterEach(async () => {
  cleanup();
  await resetDatabase();
});

/** Fires Dexie's own event on this context's handle, as IndexedDB would. */
function fire(name: 'blocked' | 'versionchange', newVersion: number | null = 2): void {
  const event = Object.assign(new Event(name), { oldVersion: 1, newVersion });
  act(() => {
    getDb().on[name].fire(event);
  });
}

async function expectAccessible(container: HTMLElement): Promise<void> {
  const results = await axe.run(container, {
    runOnly: {
      type: 'tag',
      values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice'],
    },
    // jsdom has no layout, so colours can't be computed here; the Playwright axe suites check contrast.
    rules: { 'color-contrast': { enabled: false } },
  });
  expect(results.violations.map((v) => v.id)).toEqual([]);
}

describe('DbEventBanner', () => {
  it('renders nothing before any event and after ready', async () => {
    const { container } = render(<DbEventBanner />);
    expect(container).toBeEmptyDOMElement();
    await act(async () => {
      await openDb();
    });
    expect(container).toBeEmptyDOMElement();
  });

  it('asks the user to close other windows while an open is blocked, then clears on ready', async () => {
    const { container } = render(<DbEventBanner />);
    // Dexie's own blocked handler warns on the console; ours is what the user sees.
    const quiet = vi.spyOn(console, 'warn').mockImplementation(() => undefined);
    fire('blocked');
    quiet.mockRestore();
    expect(screen.getByRole('status')).toHaveTextContent(BLOCKED_MESSAGE);
    expect(screen.getByRole('region', { name: 'Update status' })).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
    await expectAccessible(container);
    await act(async () => {
      await openDb();
    });
    expect(container).toBeEmptyDOMElement();
  });

  it('offers a reload after an upgrade in another window, and never reloads by itself', async () => {
    const onReload = vi.fn();
    const { container } = render(<DbEventBanner onReload={onReload} />);
    await act(async () => {
      await openDb();
    });
    fire('versionchange', 2);
    expect(screen.getByRole('alert')).toHaveTextContent(UPGRADED_MESSAGE);
    expect(onReload).not.toHaveBeenCalled();
    await expectAccessible(container);
    await userEvent.click(screen.getByRole('button', { name: 'Reload' }));
    expect(onReload).toHaveBeenCalledTimes(1);
  });

  it('says the data was erased when another window deleted the database', async () => {
    render(<DbEventBanner />);
    await act(async () => {
      await openDb();
    });
    fire('versionchange', null);
    expect(screen.getByRole('alert')).toHaveTextContent(DELETED_MESSAGE);
  });

  it('reloads the page by default', async () => {
    const reload = vi.fn();
    const original = window.location;
    // jsdom's Location is unforgeable, so swap the whole object for one with a spy.
    Object.defineProperty(window, 'location', { configurable: true, value: { reload } });
    try {
      render(<DbEventBanner />);
      await act(async () => {
        await openDb();
      });
      fire('versionchange', 2);
      await userEvent.click(screen.getByRole('button', { name: 'Reload' }));
      expect(reload).toHaveBeenCalledTimes(1);
    } finally {
      Object.defineProperty(window, 'location', { configurable: true, value: original });
    }
  });
});
