import {
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { deleteDatabase, ensureMeta, openDb } from '@/db';
import * as syncMod from '@/sync';
import { ToastRegion, resetToastsForTests } from '@/ui/Toast';
import { resetDatabaseRemovedForTests } from '../data';
import { createAccountRoutes } from '../routes';

// `syncNow` as a plain function, not a spy: Vitest attaches handlers to every promise a spy returns, which would hide
// the unhandled rejection the SYNC-IMPORT-FAIL test looks for. A test sets `syncNowOverride.current`; null passes on.
const syncNowOverride = vi.hoisted(() => ({ current: null as (() => Promise<void>) | null }));
vi.mock('@/sync', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/sync')>();
  return { ...actual, syncNow: () => (syncNowOverride.current ?? actual.syncNow)() };
});

// Q3F-1s: the account-safety fixes in ManageFlows (Q3-1s-2, -6, -7, -12, -13). Each test names its audit item.

const PASSPHRASE = 'amber canyon velvet ribbon tide';

function renderAt(path: string) {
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
  const today = createRoute({
    getParentRoute: () => root,
    path: '/today',
    component: () => <h1>Today</h1>,
  });
  const router = createRouter({
    routeTree: root.addChildren([...createAccountRoutes(root), today]),
    history: createMemoryHistory({ initialEntries: [path] }),
  });
  return render(<RouterProvider router={router} />);
}

async function signInAs(username: string) {
  const db = await openDb();
  await ensureMeta(db);
  await db.syncState.put({
    key: 'identity',
    value: {
      userId: '11111111-1111-4111-8111-111111111111',
      username,
      dekGen: 1,
      deviceName: 'Laptop',
      signedIn: true,
    },
  });
}

function setPending(pending: number, state: syncMod.SyncState = 'retrying') {
  syncMod.setSyncStatus({ state, pending, lastSyncAt: Date.now(), message: null });
}

describe('account safety flows (Q3F-1s)', () => {
  beforeAll(async () => {
    await import('./AccountFlowPage');
  }, 60_000);

  beforeEach(async () => {
    onTestFinished(() => deleteDatabase());
    await deleteDatabase();
    await signInAs('lifter');
    act(() => {
      setPending(0, 'upToDate');
    });
    // PassphraseField's strength check runs in a Web Worker, which jsdom lacks.
    vi.spyOn(syncMod, 'checkPassphrase').mockResolvedValue({ ok: true });
  });

  afterEach(() => {
    window.localStorage.clear();
    syncMod.resetSyncStatusForTests();
    resetToastsForTests();
    resetDatabaseRemovedForTests();
    vi.restoreAllMocks();
    syncNowOverride.current = null;
  });

  it('[Q3-1s-2] Enter in the passphrase field only checks it; deletion waits for the dialog and Cancel keeps the account', async () => {
    const check = vi.spyOn(syncMod, 'checkAccountPassphrase').mockResolvedValue({ ok: true });
    const del = vi.spyOn(syncMod, 'deleteAccount').mockResolvedValue({ ok: true });
    const user = userEvent.setup();
    renderAt('/account/delete');

    await user.type(await screen.findByLabelText('Current passphrase'), `${PASSPHRASE}{Enter}`);

    const dialog = await screen.findByRole('alertdialog', { name: 'Delete @lifter permanently?' });
    expect(check).toHaveBeenCalledWith(PASSPHRASE);
    expect(del).not.toHaveBeenCalled();
    expect(within(dialog).getByText("This can't be undone. It deletes:")).toBeInTheDocument();
    expect(
      within(dialog).getByText('Your data stays on this device in local-only mode.'),
    ).toBeInTheDocument();

    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(del).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { level: 1, name: /delete/i })).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Delete account permanently' }));
    const again = await screen.findByRole('alertdialog');
    await user.click(within(again).getByRole('button', { name: 'Delete account' }));
    expect(del).toHaveBeenCalledTimes(1);
    expect(del).toHaveBeenCalledWith(PASSPHRASE, { keepLocalCopy: true });
  }, 20_000);

  it('[Q3-1s-2] a wrong passphrase never opens the dialog, and the dialog counts unsynced changes when the local copy goes too', async () => {
    const check = vi
      .spyOn(syncMod, 'checkAccountPassphrase')
      .mockResolvedValueOnce({ ok: false, error: 'credentials' })
      .mockResolvedValue({ ok: true });
    const del = vi
      .spyOn(syncMod, 'deleteAccount')
      .mockResolvedValue({ ok: false, error: 'server' });
    setPending(3);
    const user = userEvent.setup();
    renderAt('/account/delete');

    await user.type(await screen.findByLabelText('Current passphrase'), 'not my passphrase');
    await user.click(screen.getByRole('button', { name: 'Delete account permanently' }));
    expect(check).toHaveBeenCalledTimes(1);
    expect(await screen.findByText("Current passphrase wasn't recognised.")).toBeInTheDocument();
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();

    await user.click(screen.getByRole('switch', { name: /Keep a local copy/ }));
    await user.click(screen.getByRole('button', { name: 'Delete account permanently' }));
    const dialog = await screen.findByRole('alertdialog');
    expect(
      within(dialog).getByText(
        'Everything on this device: workouts, food diary, progress photos and settings',
      ),
    ).toBeInTheDocument();
    expect(
      within(dialog).getByText("3 changes on this device haven't synced and will be lost too."),
    ).toBeInTheDocument();

    // A failed deletion closes the dialog and explains on the page.
    await user.click(within(dialog).getByRole('button', { name: 'Delete account' }));
    expect(del).toHaveBeenCalledWith('not my passphrase', { keepLocalCopy: false });
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Delete account permanently' })).toBeEnabled();
  }, 20_000);

  it('[Q3-1s-6] the remove-data dialog says how many changes would be lost and offers Sync now', async () => {
    const sync = vi.spyOn(syncMod, 'syncNow').mockResolvedValue();
    setPending(2);
    const user = userEvent.setup();
    renderAt('/account/signout');

    await user.click(
      await screen.findByRole('radio', { name: /Remove all data from this device/ }),
    );
    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    const dialog = await screen.findByRole('alertdialog', {
      name: 'Remove all data from this device?',
    });
    expect(within(dialog).getByTestId('signout-pending')).toHaveTextContent(
      "2 changes haven't synced yet and will be lost.",
    );
    expect(
      within(dialog).getByText(/Progress photos are stored only on this device/),
    ).toBeVisible();
    await user.click(within(dialog).getByRole('button', { name: 'Sync now' }));
    expect(sync).toHaveBeenCalledTimes(1);

    // Once the backlog drains, the same dialog says nothing is at risk.
    act(() => {
      setPending(0, 'upToDate');
    });
    expect(
      await within(dialog).findByText('Everything else is backed up to your account.'),
    ).toHaveAttribute('data-testid', 'signout-pending');
    expect(within(dialog).queryByRole('button', { name: 'Sync now' })).not.toBeInTheDocument();
  }, 20_000);

  async function openRemoveDialog(user: ReturnType<typeof userEvent.setup>) {
    renderAt('/account/signout');
    await user.click(
      await screen.findByRole('radio', { name: /Remove all data from this device/ }),
    );
    await user.click(screen.getByRole('button', { name: 'Sign out' }));
    return screen.findByRole('alertdialog', { name: 'Remove all data from this device?' });
  }

  function setStatus(state: syncMod.SyncState, pending = 0, message: string | null = null) {
    act(() => {
      syncMod.setSyncStatus({ state, pending, lastSyncAt: Date.now(), message });
    });
  }

  it('[SYNC-IMPORT-FAIL] a rejected Sync now in the remove-data dialog leaves the dialog as it was and nothing unhandled', async () => {
    let calls = 0;
    syncNowOverride.current = () => {
      calls += 1;
      return Promise.reject(new TypeError('Failed to fetch dynamically imported module'));
    };
    setPending(2);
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
      const dialog = await openRemoveDialog(user);

      await user.click(within(dialog).getByRole('button', { name: 'Sync now' }));

      expect(calls).toBe(1);
      // Node dispatches `process.on('unhandledRejection')` on the next macrotask turn.
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      });
      expect(unhandled).toEqual([]);
      expect(within(dialog).getByRole('button', { name: 'Sync now' })).toBeEnabled();
      expect(within(dialog).getByTestId('signout-pending')).toHaveTextContent(
        "2 changes haven't synced yet and will be lost.",
      );
    } finally {
      process.off('unhandledRejection', onNodeUnhandled);
      window.removeEventListener('unhandledrejection', onDomUnhandled);
    }
  }, 20_000);

  it('[fix-1] says "backed up" only when nothing is pending and the last sync finished', async () => {
    const sync = vi.spyOn(syncMod, 'syncNow').mockResolvedValue();
    setStatus('syncing');
    const user = userEvent.setup();
    const dialog = await openRemoveDialog(user);
    const backedUp = 'Everything else is backed up to your account.';

    // A first sync (or a Merge still queuing local records) has nothing pending yet but isn't done.
    expect(within(dialog).queryByText(backedUp)).not.toBeInTheDocument();
    expect(within(dialog).getByTestId('signout-pending')).toHaveTextContent(
      "Sync hasn't finished yet, so recent changes on this device may not be backed up.",
    );
    expect(within(dialog).getByRole('button', { name: 'Syncing…' })).toBeDisabled();

    // The sync failed with an empty outbox: still not "backed up", and Sync now is offered.
    setStatus('retrying');
    expect(within(dialog).queryByText(backedUp)).not.toBeInTheDocument();
    expect(within(dialog).getByTestId('signout-pending')).toHaveTextContent(
      "The last sync didn't finish, so recent changes on this device may not be backed up.",
    );
    await user.click(within(dialog).getByRole('button', { name: 'Sync now' }));
    expect(sync).toHaveBeenCalledTimes(1);

    setStatus('upToDate');
    expect(within(dialog).getByTestId('signout-pending')).toHaveTextContent(backedUp);
    expect(within(dialog).queryByRole('button', { name: 'Sync now' })).not.toBeInTheDocument();
  }, 20_000);

  it('[fix-2] the remove-data dialog says why Sync now cannot finish', async () => {
    vi.spyOn(syncMod, 'syncNow').mockResolvedValue();
    setStatus('offline', 2);
    const user = userEvent.setup();
    const dialog = await openRemoveDialog(user);

    expect(within(dialog).getByRole('status')).toHaveTextContent(
      "You're offline. Reconnect to sync before removing data.",
    );
    expect(within(dialog).queryByRole('button', { name: 'Sync now' })).not.toBeInTheDocument();

    // Fix round 2 (nit 3): offline with nothing pending can't say the last sync failed, nor that all is backed up.
    setStatus('offline', 0);
    expect(within(dialog).getByTestId('signout-pending')).toHaveTextContent(
      "Castiron can't confirm everything on this device is backed up while you're offline.",
    );
    expect(within(dialog).getByRole('status')).toHaveTextContent(
      "You're offline. Reconnect to sync before removing data.",
    );

    setStatus('retrying', 2);
    expect(within(dialog).getByRole('status')).toHaveTextContent(
      "Couldn't reach the sync server. Try again in a moment.",
    );
    expect(within(dialog).getByRole('button', { name: 'Sync now' })).toBeEnabled();

    setStatus('needsAttention', 0, 'Sign in again to keep syncing.');
    expect(within(dialog).getByRole('status')).toHaveTextContent('Sign in again to keep syncing.');
    expect(within(dialog).getByTestId('signout-pending')).toHaveTextContent(
      "The last sync didn't finish",
    );

    setStatus('upToDate');
    expect(within(dialog).queryByRole('status')).not.toBeInTheDocument();
  }, 20_000);

  it('[nit-8] a missing new reset passphrase is flagged on its field', async () => {
    const reset = vi.spyOn(syncMod, 'resetAccount');
    const user = userEvent.setup();
    renderAt('/account/reset');

    const field = await screen.findByLabelText('New passphrase');
    await user.type(screen.getByLabelText('Confirmation phrase'), 'RESET lifter');
    await user.click(screen.getByRole('button', { name: 'Reset encrypted account' }));
    expect(field).toHaveAttribute('aria-invalid', 'true');
    expect(field).toHaveAccessibleDescription(/Choose a new passphrase for your reset account\./);
    expect(reset).not.toHaveBeenCalled();

    await user.type(field, PASSPHRASE);
    expect(field).not.toHaveAttribute('aria-invalid');
  }, 20_000);

  it('[Q3-1s-7] a mismatched reset phrase explains itself on the field; case and spacing do not matter', async () => {
    const reset = vi
      .spyOn(syncMod, 'resetAccount')
      .mockResolvedValue({ ok: false, error: 'server' });
    const user = userEvent.setup();
    renderAt('/account/reset');

    await user.type(await screen.findByLabelText('New passphrase'), PASSPHRASE);
    const phrase = screen.getByLabelText('Confirmation phrase');
    expect(phrase).toHaveAccessibleDescription(/To confirm, type this phrase: RESET lifter/);
    await user.click(screen.getByRole('button', { name: 'Reset encrypted account' }));
    expect(await screen.findByText('Type the phrase shown above to confirm.')).toBeInTheDocument();

    await user.type(phrase, 'RESET lifte');
    await user.click(screen.getByRole('button', { name: 'Reset encrypted account' }));
    expect(
      await screen.findByText(
        "That doesn't match. Type RESET, a space and your username exactly as shown.",
      ),
    ).toBeInTheDocument();
    expect(phrase).toHaveAttribute('aria-invalid', 'true');
    expect(reset).not.toHaveBeenCalled();

    await user.clear(phrase);
    expect(phrase).not.toHaveAttribute('aria-invalid');
    await user.type(phrase, '  reset   Lifter ');
    await user.click(screen.getByRole('button', { name: 'Reset encrypted account' }));
    expect(reset).toHaveBeenCalledWith('RESET lifter', PASSPHRASE);
  }, 20_000);

  it('[Q3-1s-12] change-passphrase errors sit on the field they are about', async () => {
    const change = vi
      .spyOn(syncMod, 'changePassphrase')
      .mockResolvedValue({ ok: false, error: 'credentials' });
    const user = userEvent.setup();
    renderAt('/account/passphrase');

    const current = await screen.findByLabelText('Current passphrase');
    const next = screen.getByLabelText('New passphrase');
    await user.click(screen.getByRole('button', { name: 'Update passphrase' }));
    expect(await screen.findByText('Enter your current passphrase.')).toBeInTheDocument();
    expect(screen.getByText('Enter a new passphrase.')).toBeInTheDocument();
    expect(current).toHaveAttribute('aria-invalid', 'true');
    expect(next).toHaveAttribute('aria-invalid', 'true');
    expect(change).not.toHaveBeenCalled();

    await user.type(current, 'wrong passphrase');
    expect(current).not.toHaveAttribute('aria-invalid');
    await user.type(next, PASSPHRASE);
    await user.click(screen.getByRole('button', { name: 'Update passphrase' }));
    expect(change).toHaveBeenCalledTimes(1);
    expect(current).toHaveAccessibleDescription(/Current passphrase wasn't recognised\./);
    expect(next).not.toHaveAttribute('aria-invalid');
  }, 20_000);

  it('[Q3-1s-13] this device is listed first and its Sign out opens the sign-out screen', async () => {
    vi.spyOn(syncMod, 'listSessions').mockResolvedValue({
      ok: true,
      sessions: [
        {
          id: 's2',
          deviceName: 'iPhone',
          createdAt: 1_764_000_000_000,
          lastUsedAt: 1_764_500_000_000,
          current: false,
        },
        {
          id: 's1',
          deviceName: 'Mac Chrome',
          createdAt: 1_765_000_000_000,
          lastUsedAt: 1_765_000_060_000,
          current: true,
        },
      ],
    });
    const user = userEvent.setup();
    renderAt('/account/sessions');

    await screen.findByText('Mac Chrome');
    const rows = screen.getAllByRole('listitem');
    expect(rows).toHaveLength(2);
    expect(within(rows[0] as HTMLElement).getByText('This device')).toBeInTheDocument();
    expect(within(rows[0] as HTMLElement).getByText('Mac Chrome')).toBeInTheDocument();
    expect(within(rows[1] as HTMLElement).getByRole('button', { name: 'Revoke' })).toBeEnabled();

    await user.click(within(rows[0] as HTMLElement).getByRole('button', { name: 'Sign out' }));
    expect(await screen.findByRole('heading', { level: 1, name: /sign out/i })).toBeVisible();
  }, 20_000);
});
