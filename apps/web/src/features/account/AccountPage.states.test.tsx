/**
 * `/account` states from the signed-in account audit (Q3-1s-4, 5, 9, 10, 11): a chosen sign-out reads as calm news,
 * the offline page says why "Sync now" is off, the status line follows the sync state, the page has one sync badge,
 * and a paused sync is a danger banner with a way to export.
 */
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
} from '@tanstack/react-router';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { SINGLETON_IDS } from '@castiron/core/schema';
import { afterEach, beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';
import { deleteDatabase, ensureMeta, fillBootSnapshot, openDb } from '@/db';
import * as syncMod from '@/sync';
import { ToastRegion, resetToastsForTests } from '@/ui/Toast';
import { accountStatusLine } from './AccountPage';
import { ACCOUNT_COPY } from './copy';
import { resetDatabaseRemovedForTests } from './data';
import { OFFLINE_FLOW_BANNER_COPY } from './errors';
import { createAccountRoutes } from './routes';
import { clearSignOutIntent, markSignOutIntent } from './signOutIntent';

// `syncNow` as a plain function, not a spy: Vitest attaches handlers to every promise a spy returns, which would hide
// the unhandled rejection the SYNC-IMPORT-FAIL test looks for. A test sets `syncNowOverride.current`; null passes on.
const syncNowOverride = vi.hoisted(() => ({ current: null as (() => Promise<void>) | null }));
vi.mock('@/sync', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/sync')>();
  return { ...actual, syncNow: () => (syncNowOverride.current ?? actual.syncNow)() };
});

const USER_ID = '01950000-0000-7000-8000-0000000000aa';

function createTestRouter(initialPath: string) {
  const root = createRootRoute({
    component: () => (
      <>
        <main>
          <Outlet />
        </main>
        <ToastRegion />
      </>
    ),
    notFoundComponent: () => <h1>Page not found</h1>,
  });
  const dataRoute = createRoute({
    getParentRoute: () => root,
    path: '/data',
    component: () => <h1>Your data</h1>,
  });
  return createRouter({
    routeTree: root.addChildren([...createAccountRoutes(root), dataRoute]),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });
}

async function seed(signedIn: boolean): Promise<void> {
  await deleteDatabase();
  const db = await openDb();
  await ensureMeta(db);
  await db.syncState.put({
    key: 'identity',
    value: { userId: USER_ID, username: 'lifter', deviceName: 'Phone', dekGen: 1, signedIn },
  });
  await fillBootSnapshot(db);
  onTestFinished(async () => {
    await deleteDatabase();
  });
}

function mockSummary(): void {
  vi.spyOn(syncMod, 'fetchAccountSummary').mockResolvedValue({
    ok: true,
    summary: {
      username: 'lifter',
      createdAt: Date.now(),
      bytesUsed: 1_000_000,
      quotaBytes: 52_428_800,
      recordCount: 3,
    },
  });
}

describe('/account states (Q3-1s)', () => {
  beforeAll(async () => {
    await Promise.all([import('./AccountPage'), import('./flows/AccountFlowPage')]);
  }, 60_000);

  afterEach(() => {
    window.localStorage.clear();
    clearSignOutIntent();
    syncMod.resetSyncStatusForTests();
    resetToastsForTests();
    resetDatabaseRemovedForTests();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    syncNowOverride.current = null;
  });

  it('Q3-1s-4: after a sign-out the user chose, shows calm news with one "Sign in", not the session-ended warning', async () => {
    await seed(true);
    mockSummary();
    syncMod.setSyncStatus({ state: 'upToDate', pending: 0, lastSyncAt: Date.now(), message: null });
    vi.spyOn(syncMod, 'signOut').mockImplementation(async () => {
      const db = await openDb();
      await db.syncState.put({
        key: 'identity',
        value: {
          userId: USER_ID,
          username: 'lifter',
          deviceName: 'Phone',
          dekGen: 1,
          signedIn: false,
        },
      });
      syncMod.setSyncStatus({ state: 'signedOut', pending: 0, lastSyncAt: null, message: null });
      return { ok: true, serverSignedOut: true };
    });
    const user = userEvent.setup();

    render(<RouterProvider router={createTestRouter('/account/signout')} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Sign out' })).toBeVisible();
    await user.click(screen.getByRole('button', { name: /^Sign out$/ }));

    expect(await screen.findByText("You're signed out")).toBeInTheDocument();
    const main = screen.getByRole('main');
    expect(within(main).queryByText('Signed out — local data is safe')).toBeNull();
    expect(within(main).queryByRole('button', { name: 'Sign in again' })).toBeNull();
    expect(within(main).getAllByRole('button', { name: /^Sign in$/ })).toHaveLength(1);
    expect(within(main).getByText(/Your data stays on this device/)).toBeInTheDocument();
  }, 30_000);

  it('Q3-1s-4: a session the server ended keeps the warning and "Sign in again"', async () => {
    await seed(false);
    syncMod.setSyncStatus({ state: 'signedOut', pending: 2, lastSyncAt: null, message: null });

    render(<RouterProvider router={createTestRouter('/account')} />);
    expect(await screen.findByText('Signed out — local data is safe')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Sign in again' }).length).toBeGreaterThan(0);
    expect(screen.queryByText("You're signed out")).toBeNull();
  }, 30_000);

  it('Q3-1s-4: leaving the sign-out flow still signed in drops the mark, so a later 401 keeps the warning', async () => {
    await seed(true);
    mockSummary();
    syncMod.setSyncStatus({ state: 'upToDate', pending: 0, lastSyncAt: Date.now(), message: null });
    const router = createTestRouter('/account/signout');
    render(<RouterProvider router={router} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Sign out' })).toBeVisible();
    await router.navigate({ to: '/account' });
    expect(await screen.findByText('@lifter')).toBeInTheDocument();
    await vi.waitFor(() => {
      expect(window.sessionStorage.getItem('castiron.signOutIntent')).toBeNull();
    });

    // The server ends the session afterwards.
    const db = await openDb();
    await db.syncState.put({
      key: 'identity',
      value: {
        userId: USER_ID,
        username: 'lifter',
        deviceName: 'Phone',
        dekGen: 1,
        signedIn: false,
      },
    });
    syncMod.setSyncStatus({ state: 'signedOut', pending: 0, lastSyncAt: null, message: null });
    expect(await screen.findByText('Signed out — local data is safe')).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Sign in again' }).length).toBeGreaterThan(0);
  }, 30_000);

  it('B16-SYNC m-4: a 401 while the sign-out flow is open keeps the session-ended warning on /account', async () => {
    await seed(true);
    mockSummary();
    syncMod.setSyncStatus({ state: 'upToDate', pending: 0, lastSyncAt: Date.now(), message: null });
    const signOut = vi.spyOn(syncMod, 'signOut');
    const router = createTestRouter('/account/signout');
    render(<RouterProvider router={router} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Sign out' })).toBeVisible();

    // A 401 ends the session while the flow is open; the user goes back without signing out.
    const db = await openDb();
    await db.syncState.put({
      key: 'identity',
      value: {
        userId: USER_ID,
        username: 'lifter',
        deviceName: 'Phone',
        dekGen: 1,
        signedIn: false,
      },
    });
    act(() => {
      syncMod.setSyncStatus({ state: 'signedOut', pending: 0, lastSyncAt: null, message: null });
    });
    await router.navigate({ to: '/account' });

    const main = screen.getByRole('main');
    expect(await within(main).findByText('Signed out — local data is safe')).toBeInTheDocument();
    expect(within(main).getAllByRole('button', { name: 'Sign in again' }).length).toBeGreaterThan(
      0,
    );
    expect(within(main).queryByText("You're signed out")).toBeNull();
    expect(window.sessionStorage.getItem('castiron.signOutIntent')).toBeNull();
    expect(signOut).not.toHaveBeenCalled();
  }, 30_000);

  it('B16-SYNC m-4: opening and leaving the sign-out flow without signing out leaves no mark', async () => {
    await seed(true);
    mockSummary();
    syncMod.setSyncStatus({ state: 'upToDate', pending: 0, lastSyncAt: Date.now(), message: null });
    const router = createTestRouter('/account/signout');
    render(<RouterProvider router={router} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Sign out' })).toBeVisible();
    expect(await screen.findByRole('button', { name: /^Sign out$/ })).toBeEnabled();
    expect(window.sessionStorage.getItem('castiron.signOutIntent')).toBeNull();

    // Away from the account pages, so no `/account` render clears anything.
    await router.navigate({ to: '/data' });
    expect(await screen.findByRole('heading', { level: 1, name: 'Your data' })).toBeVisible();
    expect(window.sessionStorage.getItem('castiron.signOutIntent')).toBeNull();
  }, 30_000);

  it('B16-SYNC m-4: signing in again on an account flow page drops the mark of an earlier sign-out', async () => {
    await seed(false);
    markSignOutIntent();
    syncMod.setSyncStatus({ state: 'signedOut', pending: 0, lastSyncAt: null, message: null });
    render(<RouterProvider router={createTestRouter('/account/signin')} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Sign in' })).toBeVisible();
    expect(window.sessionStorage.getItem('castiron.signOutIntent')).toBe('1');

    // Sign-in, sign-up and recover all end with the identity signed in while their flow page is open.
    const db = await openDb();
    await db.syncState.put({
      key: 'identity',
      value: {
        userId: USER_ID,
        username: 'lifter',
        deviceName: 'Phone',
        dekGen: 1,
        signedIn: true,
      },
    });
    await vi.waitFor(() => {
      expect(window.sessionStorage.getItem('castiron.signOutIntent')).toBeNull();
    });
  }, 30_000);

  it('B16-SYNC fix round (finding 3): a sign-out that removes all data never sets the sign-out mark', async () => {
    await seed(true);
    mockSummary();
    syncMod.setSyncStatus({ state: 'upToDate', pending: 0, lastSyncAt: Date.now(), message: null });
    const signOut = vi.spyOn(syncMod, 'signOut').mockImplementation(async (opts) => {
      if (opts.removeData) await deleteDatabase();
      syncMod.resetSyncStatusForTests();
      return { ok: true, serverSignedOut: true };
    });
    // `/account` also clears the mark once no account is left, so watch the writes, not only the end state.
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const user = userEvent.setup();
    render(<RouterProvider router={createTestRouter('/account/signout')} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Sign out' })).toBeVisible();
    await user.click(screen.getByRole('radio', { name: /Remove all data from this device/ }));
    await user.click(screen.getByRole('button', { name: /^Sign out$/ }));
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Remove all data from this device?',
    });
    await user.click(within(dialog).getByRole('button', { name: 'Sign out & remove data' }));

    expect(await screen.findByText('Signed out and removed local data')).toBeInTheDocument();
    expect(signOut).toHaveBeenCalledWith({ removeData: true });
    expect(setItem.mock.calls.filter(([key]) => key === 'castiron.signOutIntent')).toEqual([]);
    expect(window.sessionStorage.getItem('castiron.signOutIntent')).toBeNull();
  }, 30_000);

  it('Q3-1s-5: offline shows the offline banner, a reason beside the disabled "Sync now", and an offline status line', async () => {
    await seed(true);
    mockSummary();
    syncMod.setSyncStatus({
      state: 'offline',
      pending: 3,
      lastSyncAt: Date.now() - 5 * 60_000,
      message: null,
    });

    render(<RouterProvider router={createTestRouter('/account')} />);
    expect(await screen.findByText('@lifter')).toBeInTheDocument();
    const main = screen.getByRole('main');
    expect(within(main).getByText(OFFLINE_FLOW_BANNER_COPY)).toBeInTheDocument();
    const syncNow = within(main).getByRole('button', { name: /Sync now/ });
    expect(syncNow).toBeDisabled();
    expect(syncNow).toHaveAccessibleDescription('Needs a connection');
    expect(within(main).getByTestId('account-status-line')).toHaveTextContent(
      /^Offline · last synced 5m ago$/,
    );
  }, 30_000);

  it('Q3-1s-9: while syncing, the status line says so and "Sync now" is off', async () => {
    await seed(true);
    mockSummary();
    syncMod.setSyncStatus({ state: 'syncing', pending: 55, lastSyncAt: Date.now(), message: null });

    render(<RouterProvider router={createTestRouter('/account')} />);
    expect(await screen.findByText('@lifter')).toBeInTheDocument();
    const main = screen.getByRole('main');
    expect(within(main).getByTestId('account-status-line')).toHaveTextContent(
      'Syncing 55 changes…',
    );
    expect(within(main).getByRole('button', { name: /Syncing…/ })).toBeDisabled();
    expect(within(main).queryByText('Synced just now')).toBeNull();
  }, 30_000);

  it('Q3-1s-10 and Q3-1s-11: one sync badge, and a paused sync is a danger alert with "Export data"', async () => {
    await seed(true);
    mockSummary();
    syncMod.setSyncStatus({
      state: 'needsAttention',
      pending: 4,
      lastSyncAt: Date.now() - 60 * 60_000,
      message: null,
    });

    render(<RouterProvider router={createTestRouter('/account')} />);
    expect(await screen.findByText('@lifter')).toBeInTheDocument();
    const main = screen.getByRole('main');
    expect(within(main).getAllByRole('button', { name: /^Sync status:/ })).toHaveLength(1);
    const alert = within(main).getByRole('alert');
    expect(within(alert).getByRole('link', { name: 'Export data' })).toHaveAttribute(
      'href',
      '/data',
    );
    expect(within(main).getByTestId('account-status-line')).toHaveTextContent(/^Sync paused · /);
  }, 30_000);

  it('SYNC-IMPORT-FAIL: a rejected Sync now gives the button back, fetches no new summary, and leaves nothing unhandled', async () => {
    await seed(true);
    mockSummary();
    syncMod.setSyncStatus({ state: 'upToDate', pending: 0, lastSyncAt: Date.now(), message: null });
    let calls = 0;
    syncNowOverride.current = () => {
      calls += 1;
      return Promise.reject(new TypeError('Failed to fetch dynamically imported module'));
    };
    const unhandled: unknown[] = [];
    const onNodeUnhandled = (reason: unknown) => {
      unhandled.push(reason);
    };
    const onDomUnhandled = (event: PromiseRejectionEvent) => {
      unhandled.push(event.reason);
    };
    process.on('unhandledRejection', onNodeUnhandled);
    window.addEventListener('unhandledrejection', onDomUnhandled);
    try {
      const user = userEvent.setup();
      render(<RouterProvider router={createTestRouter('/account')} />);
      expect(await screen.findByText('@lifter')).toBeInTheDocument();
      const main = screen.getByRole('main');
      await vi.waitFor(() => {
        expect(syncMod.fetchAccountSummary).toHaveBeenCalledTimes(1);
      });

      await user.click(within(main).getByRole('button', { name: 'Sync now' }));

      expect(calls).toBe(1);
      const button = await within(main).findByRole('button', { name: 'Sync now' });
      expect(button).toBeEnabled();
      // Node dispatches `process.on('unhandledRejection')` on the next macrotask turn.
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      });
      expect(unhandled).toEqual([]);
      expect(syncMod.fetchAccountSummary).toHaveBeenCalledTimes(1);
    } finally {
      process.off('unhandledRejection', onNodeUnhandled);
      window.removeEventListener('unhandledrejection', onDomUnhandled);
    }
  }, 30_000);

  // ACCOUNT-SHIFT: the settings read answers late, after the identity. A write transaction on `settings` that is kept
  // open holds every read of it until released.
  async function holdSettings(): Promise<() => Promise<void>> {
    const db = await openDb();
    let release = (): void => undefined;
    const gate = new Promise<void>((resolve) => {
      release = resolve;
    });
    let held = (): void => undefined;
    const holding = new Promise<void>((resolve) => {
      held = resolve;
    });
    let released = false;
    void gate.then(() => {
      released = true;
    });
    const done = db.transaction('rw', db.settings, async () => {
      await db.settings.count();
      held();
      // One request after another, so the transaction stays open.
      while (!released) await db.settings.count();
    });
    await holding;
    return async () => {
      release();
      await done;
    };
  }

  it.each([
    { name: 'an old kit check', checkedDaysAgo: 95, card: true },
    { name: 'a recent kit check', checkedDaysAgo: 1, card: false },
  ])(
    'ACCOUNT-SHIFT: with $name, nothing from the kit card down is drawn before the settings are read',
    async ({ checkedDaysAgo, card }) => {
      // The boot snapshot says "never checked"; the stored row is newer than it.
      await seed(true);
      const db = await openDb();
      await db.settings.put({
        id: SINGLETON_IDS.settings,
        recoveryKitCheckedAt: Date.now() - checkedDaysAgo * 24 * 60 * 60 * 1_000,
      } as never);
      mockSummary();
      syncMod.setSyncStatus({
        state: 'upToDate',
        pending: 0,
        lastSyncAt: Date.now(),
        message: null,
      });
      const release = await holdSettings();

      render(<RouterProvider router={createTestRouter('/account')} />);
      expect(await screen.findByText('@lifter')).toBeInTheDocument();
      // Long enough for every read that is not held to answer.
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 200));
      });
      expect(screen.queryByText(ACCOUNT_COPY.unverifiedKitReminder)).toBeNull();
      expect(screen.queryByText('Recovery-kit check')).toBeNull();
      expect(screen.queryByText('Active sessions & devices')).toBeNull();

      await act(release);
      expect(await screen.findByText('Active sessions & devices')).toBeInTheDocument();
      // Already in place when the rows first appear, so it cannot push them down afterwards.
      expect(screen.queryByText('Recovery-kit check') !== null).toBe(card);
      expect(screen.queryByText(ACCOUNT_COPY.unverifiedKitReminder)).toBeNull();
    },
    30_000,
  );

  it.each([
    {
      name: 'an error result',
      answer: () => Promise.resolve({ ok: false as const, error: 'offline' as const }),
    },
    {
      name: 'a rejected request',
      answer: () => Promise.reject(new TypeError('Failed to fetch dynamically imported module')),
    },
  ])(
    'ACCOUNT-SHIFT: $name says that storage use could not be loaded',
    async ({ answer }) => {
      await seed(true);
      vi.spyOn(syncMod, 'fetchAccountSummary').mockImplementation(answer);
      syncMod.setSyncStatus({
        state: 'upToDate',
        pending: 0,
        lastSyncAt: Date.now(),
        message: null,
      });

      render(<RouterProvider router={createTestRouter('/account')} />);
      const meter = await screen.findByRole('meter', { name: 'Encrypted storage' });
      await vi.waitFor(() => {
        expect(meter).toHaveAttribute('aria-valuetext', "Storage use couldn't be loaded");
      });
      expect(within(meter).getByText("Storage use couldn't be loaded")).toBeInTheDocument();
      expect(screen.queryByText('Storage use not loaded yet')).toBeNull();
    },
    30_000,
  );

  it('accountStatusLine follows the state', () => {
    const now = Date.UTC(2026, 11, 9, 12, 0, 0);
    const base = { pending: 0, lastSyncAt: now - 4 * 60_000, message: null } as const;
    expect(accountStatusLine({ ...base, state: 'upToDate' }, false, now)).toBe('Synced 4m ago');
    expect(accountStatusLine({ ...base, state: 'upToDate' }, true, now)).toBe(
      'Offline · last synced 4m ago',
    );
    expect(accountStatusLine({ ...base, state: 'syncing', pending: 1 }, false, now)).toBe(
      'Syncing 1 change…',
    );
    expect(accountStatusLine({ ...base, state: 'syncing' }, false, now)).toBe('Syncing…');
    expect(accountStatusLine({ ...base, state: 'retrying' }, false, now)).toBe(
      'Retrying sync · last synced 4m ago',
    );
    expect(
      accountStatusLine({ ...base, state: 'updateRequired', lastSyncAt: null }, false, now),
    ).toBe('Sync paused · not synced yet');
  });
});
