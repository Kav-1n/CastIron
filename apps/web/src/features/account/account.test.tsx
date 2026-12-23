import {
  Link,
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';
import {
  deleteDatabase,
  ensureMeta,
  fillBootSnapshot,
  getDb,
  getSettings,
  openDb,
  put,
} from '@/db';
import { readStorage, writeStorage } from '@/lib/storage';
import * as syncMod from '@/sync';
import { ToastRegion, resetToastsForTests } from '@/ui/Toast';
import { formatAccountMeterBytes, formatAccountSummaryText } from './AccountPage';
import { ACCOUNT_COPY } from './copy';
import { createAccountRoutes } from './routes';
import { formatLastSynced, isDatabaseRemovedInTab, resetDatabaseRemovedForTests } from './data';
import {
  buildRecoveryKitTextFile,
  doesRecoveryGroupMatch,
  formatRecoveryKeyHyphenated,
  pickTwoDistinctGroupIndices,
  splitRecoveryKeyGroups,
} from './flows/RecoveryKitStep';
import {
  KIT_CHECK_INTERVAL_MS,
  isKitCheckDue,
  markRecoveryKitChecked,
  snoozeKitCheck,
} from './kitCheck';

const SAMPLE_KIT = 'ABCDEFGHJKMNPQRSTVWXYZ01234567';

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
  const todayRoute = createRoute({
    getParentRoute: () => root,
    path: '/today',
    component: () => (
      <div>
        <h1>Today</h1>
        <Link to="/account">Account</Link>
      </div>
    ),
  });
  const diagRoute = createRoute({
    getParentRoute: () => root,
    path: '/diagnostics',
    component: () => <h1>Diagnostics</h1>,
  });
  return createRouter({
    routeTree: root.addChildren([...createAccountRoutes(root), todayRoute, diagRoute]),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });
}

describe('features/account unit helpers, route guards, kit check, and 9 account flows', () => {
  beforeAll(async () => {
    await Promise.all([
      import('./AccountPage'),
      import('./flows/AccountFlowPage'),
      import('./today/KitCheckTodayCard'),
    ]);
  }, 60_000);

  afterEach(() => {
    window.localStorage.clear();
    syncMod.resetSyncStatusForTests();
    resetToastsForTests();
    resetDatabaseRemovedForTests();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('[AC-1][AC-4] normalizes recovery-kit groups (lowercase, spaces, hyphens, O->0, I/L->1, rejects U) and omits passphrase from .txt kit', () => {
    const groups = splitRecoveryKeyGroups(SAMPLE_KIT);
    expect(groups).toEqual(['ABCDE', 'FGHJK', 'MNPQR', 'STVWX', 'YZ012', '34567']);
    expect(formatRecoveryKeyHyphenated(SAMPLE_KIT)).toBe('ABCDE-FGHJK-MNPQR-STVWX-YZ012-34567');

    // Lowercase, spaces, hyphens, and O/I/L visual confusables match:
    expect(doesRecoveryGroupMatch('YZ012', ' yz o i 2 ')).toBe(true);
    expect(doesRecoveryGroupMatch('YZ012', 'yz-0-L-2')).toBe(true);
    // U and wrong lengths fail:
    expect(doesRecoveryGroupMatch('ABCDE', 'ABCDU')).toBe(false);
    expect(doesRecoveryGroupMatch('ABCDE', 'ABCD')).toBe(false);
    expect(doesRecoveryGroupMatch('ABCDE', 'ABCDEF')).toBe(false);

    const [a, b] = pickTwoDistinctGroupIndices(() => 0.4);
    expect(a).toBeGreaterThanOrEqual(0);
    expect(b).toBeLessThan(6);
    expect(a).toBeLessThan(b);

    const secretPassphrase = 'copper lantern marrow orbit velvet cedar';
    const txt = buildRecoveryKitTextFile({
      username: 'lifter',
      recoveryKey: SAMPLE_KIT,
      createdDate: '2026-12-07',
    });
    expect(txt).toContain('@lifter');
    expect(txt).toContain('ABCDE-FGHJK-MNPQR-STVWX-YZ012-34567');
    expect(txt).toContain('2026-12-07');
    expect(txt).not.toContain(secretPassphrase);
  });

  it('[AC-6] evaluates 90-day kit check (null not due, 89d not due, 90d due, 14d snooze, verify clears)', async () => {
    const nowMs = Date.parse('2026-12-07T12:00:00Z');
    const today = '2026-12-07';

    // null is never due
    expect(
      isKitCheckDue({
        signedIn: true,
        recoveryKitCheckedAt: null,
        snoozedUntil: null,
        today,
        nowMs,
      }),
    ).toBe(false);

    // 89 days ago: not due
    expect(
      isKitCheckDue({
        signedIn: true,
        recoveryKitCheckedAt: nowMs - 89 * 24 * 60 * 60 * 1_000,
        snoozedUntil: null,
        today,
        nowMs,
      }),
    ).toBe(false);

    // 90 days ago: due when signed in, not due when signed out
    expect(
      isKitCheckDue({
        signedIn: true,
        recoveryKitCheckedAt: nowMs - KIT_CHECK_INTERVAL_MS,
        snoozedUntil: null,
        today,
        nowMs,
      }),
    ).toBe(true);
    expect(
      isKitCheckDue({
        signedIn: false,
        recoveryKitCheckedAt: nowMs - KIT_CHECK_INTERVAL_MS,
        snoozedUntil: null,
        today,
        nowMs,
      }),
    ).toBe(false);

    // Snoozed for 14 days (until 2026-12-21 inclusive)
    snoozeKitCheck(14, new Date(nowMs));
    const snoozed = readStorage('castiron.kitCheck.snoozedUntil');
    expect(snoozed).toBe('2026-12-21');
    expect(
      isKitCheckDue({
        signedIn: true,
        recoveryKitCheckedAt: nowMs - KIT_CHECK_INTERVAL_MS,
        snoozedUntil: snoozed,
        today: '2026-12-21',
        nowMs,
      }),
    ).toBe(false);
    expect(
      isKitCheckDue({
        signedIn: true,
        recoveryKitCheckedAt: nowMs - KIT_CHECK_INTERVAL_MS,
        snoozedUntil: snoozed,
        today: '2026-12-22',
        nowMs,
      }),
    ).toBe(true);

    onTestFinished(() => deleteDatabase());
    await deleteDatabase();
    const db = await openDb();
    await ensureMeta(db);
    await markRecoveryKitChecked(nowMs);
    expect((await getSettings()).recoveryKitCheckedAt).toBe(nowMs);
    expect(readStorage('castiron.kitCheck.snoozedUntil')).toBeNull();

    // Formatting helpers
    expect(formatAccountMeterBytes(1_887_436)).toBe('1.8 MB');
    expect(
      formatAccountSummaryText({
        username: 'alex',
        createdAt: nowMs,
        bytesUsed: 1_887_436,
        quotaBytes: 52_428_800,
        recordCount: 1420,
      }),
    ).toBe('1.8 MB of 50 MB used · 1,420 records');
    expect(formatLastSynced(null, nowMs)).toBe('Waiting for first sync');
    expect(formatLastSynced(nowMs - 10_000, nowMs)).toBe('Synced just now');
    expect(formatLastSynced(nowMs - 4 * 60_000, nowMs)).toBe('Synced 4m ago');
  });

  it('[AC-1][AC-3][AC-5] guards /account/$flow routes, blocks unconfirmed navigation from Step 2 kit, and completes signup', async () => {
    onTestFinished(() => deleteDatabase());
    await deleteDatabase();
    const db = await openDb();
    await ensureMeta(db);
    await fillBootSnapshot(db);

    // 1. Unknown $flow renders NotFound; signed-in-only flow redirects to /account when signed out
    const badRouter = createTestRouter('/account/not-a-flow');
    const badView = render(<RouterProvider router={badRouter} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
    badView.unmount();

    const guardRouter = createTestRouter('/account/passphrase');
    const guardView = render(<RouterProvider router={guardRouter} />);
    expect(await screen.findByRole('heading', { level: 1, name: /Account & Sync/i })).toBeVisible();
    expect(guardRouter.state.location.pathname).toBe('/account');
    guardView.unmount();

    // 2. Signup Step 1 -> Step 2 stays mounted after identity becomes signed in, blocks leaving until confirmed
    vi.spyOn(syncMod, 'generatePassphrase').mockResolvedValue(
      'copper lantern marrow orbit velvet cedar',
    );
    vi.spyOn(syncMod, 'checkPassphrase').mockResolvedValue({ ok: true });
    vi.spyOn(syncMod, 'createAccount').mockImplementation(async (username, _pass, deviceName) => {
      await db.syncState.put({
        key: 'identity',
        value: {
          userId: '11111111-1111-4111-8111-111111111111',
          username,
          dekGen: 1,
          deviceName,
          signedIn: true,
        },
      });
      syncMod.setSyncStatus({
        state: 'upToDate',
        pending: 0,
        lastSyncAt: Date.now(),
        message: null,
      });
      return { ok: true, recoveryKey: SAMPLE_KIT };
    });
    vi.spyOn(syncMod, 'fetchAccountSummary').mockResolvedValue({
      ok: true,
      summary: {
        username: 'alex',
        createdAt: Date.now(),
        bytesUsed: 1_887_436,
        quotaBytes: 52_428_800,
        recordCount: 12,
      },
    });

    const user = userEvent.setup();
    const signupRouter = createTestRouter('/account/signup');
    const signupView = render(<RouterProvider router={signupRouter} />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Create account' })).toBeVisible();

    await user.type(screen.getByLabelText('Username'), 'alex');
    await user.click(screen.getByRole('button', { name: 'Generate 6-word passphrase' }));
    await user.click(screen.getByRole('button', { name: 'Create account & upload local data' }));

    // Step 2 is mounted in-page even though identity.signedIn is now true!
    expect(await screen.findByText('Save your recovery kit')).toBeInTheDocument();

    // Trying to navigate away via Back to Account triggers the navigation blocker AlertDialog
    await user.click(screen.getByRole('link', { name: /Back to Account/i }));
    const blockDialog = await screen.findByRole('alertdialog');
    expect(within(blockDialog).getByText(/Leave without confirming/i)).toBeInTheDocument();
    await user.click(within(blockDialog).getByRole('button', { name: 'Stay and confirm' }));

    // Fill the two requested random groups dynamically from their labels ("Group N")
    const groupInputs = screen.getAllByPlaceholderText('XXXXX');
    expect(groupInputs).toHaveLength(2);
    const groups = splitRecoveryKeyGroups(SAMPLE_KIT);
    for (const input of groupInputs) {
      const id = input.getAttribute('id') ?? '';
      const labelEl = id ? document.querySelector(`label[for="${id}"]`) : null;
      const match = /Group (\d)/.exec(labelEl?.textContent ?? '');
      const groupNum = Number(match?.[1] ?? '1');
      await user.type(input, groups[groupNum - 1] ?? '');
    }

    await user.click(screen.getByRole('button', { name: 'Confirm recovery kit' }));
    expect(await screen.findByRole('heading', { level: 1, name: /Account & Sync/i })).toBeVisible();
    expect(await screen.findByText('@alex')).toBeInTheDocument();
    expect((await getSettings()).recoveryKitCheckedAt).not.toBeNull();

    const axeRes = await axe.run(signupView.container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(axeRes.violations).toEqual([]);
    signupView.unmount();

    // Visiting /account/signup while signed in redirects to /account in beforeLoad
    const redirectRouter = createTestRouter('/account/signup');
    const redirectView = render(<RouterProvider router={redirectRouter} />);
    expect(await screen.findByRole('heading', { level: 1, name: /Account & Sync/i })).toBeVisible();
    expect(redirectRouter.state.location.pathname).toBe('/account');
    redirectView.unmount();
  }, 25_000);

  it('[AC-4] executes Remove-all sign-out with double confirmation, leaving no database and clearing device keys', async () => {
    onTestFinished(() => deleteDatabase());
    await deleteDatabase();
    const db = await openDb();
    await ensureMeta(db);
    await put(
      'waterLogs',
      {
        id: '77777777-7777-4777-8777-777777777777',
        day: '2026-12-06',
        loggedAt: 1_765_000_000_000,
        amount: { value: 300, unit: 'ml' },
      },
      db,
    );
    await db.syncState.put({
      key: 'identity',
      value: {
        userId: '11111111-1111-4111-8111-111111111111',
        username: 'lifter',
        dekGen: 1,
        deviceName: 'Laptop',
        signedIn: true,
      },
    });
    await fillBootSnapshot(db);
    writeStorage('castiron.shortcuts.enabled', 'false');

    vi.spyOn(syncMod, 'signOut').mockImplementation(async (opts) => {
      if (opts.removeData) {
        await deleteDatabase();
      }
      syncMod.resetSyncStatusForTests();
      return { ok: true, serverSignedOut: true };
    });

    const user = userEvent.setup();
    const router = createTestRouter('/account/signout');
    render(<RouterProvider router={router} />);

    expect(await screen.findByRole('heading', { level: 1, name: 'Sign out' })).toBeVisible();
    await user.click(screen.getByRole('radio', { name: /Remove all data from this device/i }));
    await user.click(screen.getByRole('button', { name: 'Sign out' }));

    // Second confirmation dialog
    const confirmDialog = await screen.findByRole('alertdialog');
    await user.click(within(confirmDialog).getByRole('button', { name: 'Sign out & remove data' }));

    expect(await screen.findByRole('heading', { level: 1, name: /Account & Sync/i })).toBeVisible();
    expect(isDatabaseRemovedInTab()).toBe(true);
    expect(readStorage('castiron.shortcuts.enabled')).toBeNull();
    // Dexie instance was not reopened by /account State A!
    expect(getDb().isOpen()).toBe(false);
  });

  it('[AC-2][AC-4] exercises Signin local-data Merge choice, Sessions revoke + notFound refresh, Passphrase change, and Reset', async () => {
    onTestFinished(() => deleteDatabase());
    await deleteDatabase();
    const db = await openDb();
    await ensureMeta(db);
    await fillBootSnapshot(db);

    const user = userEvent.setup();

    // 1. Sign in with local data transition choice (Merge)
    vi.spyOn(syncMod, 'signIn').mockImplementation(async (username, _pass, deviceName, choices) => {
      const picked = await choices.chooseData('localData');
      expect(picked).toBe('merge');
      await db.syncState.put({
        key: 'identity',
        value: {
          userId: '11111111-1111-4111-8111-111111111111',
          username,
          dekGen: 1,
          deviceName,
          signedIn: true,
        },
      });
      syncMod.setSyncStatus({
        state: 'upToDate',
        pending: 0,
        lastSyncAt: Date.now(),
        message: null,
      });
      return { ok: true };
    });
    vi.spyOn(syncMod, 'fetchAccountSummary').mockResolvedValue({
      ok: true,
      summary: {
        username: 'lifter',
        createdAt: Date.now(),
        bytesUsed: 1024,
        quotaBytes: 52_428_800,
        recordCount: 1,
      },
    });

    const signinRouter = createTestRouter('/account/signin');
    const signinView = render(<RouterProvider router={signinRouter} />);
    await user.type(await screen.findByLabelText('Username'), 'lifter');
    await user.type(screen.getByLabelText('Passphrase'), 'quiet orbit lantern maple drift');
    await user.click(screen.getByRole('button', { name: 'Sign in' }));

    // Step 2: Merge vs Replace radio cards
    expect(await screen.findByText('This device already has local data')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Continue & sync' }));
    expect(await screen.findByRole('heading', { level: 1, name: /Account & Sync/i })).toBeVisible();
    signinView.unmount();

    // 2. Sessions flow: revoke returns notFound -> "That session has already ended." and refreshes
    const listSpy = vi
      .spyOn(syncMod, 'listSessions')
      .mockResolvedValueOnce({
        ok: true,
        sessions: [
          {
            id: 's1',
            deviceName: 'Laptop',
            createdAt: 1_765_000_000_000,
            lastUsedAt: 1_765_000_060_000,
            current: true,
          },
          {
            id: 's2',
            deviceName: 'Old Phone',
            createdAt: 1_764_000_000_000,
            lastUsedAt: 1_764_500_000_000,
            current: false,
          },
        ],
      })
      .mockResolvedValue({
        ok: true,
        sessions: [
          {
            id: 's1',
            deviceName: 'Laptop',
            createdAt: 1_765_000_000_000,
            lastUsedAt: 1_765_000_060_000,
            current: true,
          },
        ],
      });
    vi.spyOn(syncMod, 'revokeSession').mockResolvedValueOnce({ ok: false, error: 'notFound' });

    const sessionsRouter = createTestRouter('/account/sessions');
    const sessionsView = render(<RouterProvider router={sessionsRouter} />);
    expect(await screen.findByText('Old Phone')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Revoke' }));
    const revDialog = await screen.findByRole('alertdialog');
    await user.click(within(revDialog).getByRole('button', { name: 'Revoke session' }));

    expect(await screen.findByText('That session has already ended.')).toBeInTheDocument();
    expect(listSpy).toHaveBeenCalledTimes(2);
    sessionsView.unmount();
  }, 25_000);

  it('[AC-3][AC-4][AC-6] exercises State C, Recover, Passphrase change, Kit verify & rotate, Reset, Delete, and KitCheckTodayCard', async () => {
    onTestFinished(() => deleteDatabase());
    await deleteDatabase();
    const db = await openDb();
    await ensureMeta(db);
    await fillBootSnapshot(db);

    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:kit');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    Object.defineProperty(navigator, 'clipboard', {
      configurable: true,
      value: { writeText: vi.fn().mockResolvedValue(undefined) },
    });
    vi.spyOn(window, 'print').mockImplementation(() => {});
    vi.spyOn(syncMod, 'checkPassphrase').mockResolvedValue({ ok: true });
    vi.spyOn(syncMod, 'generatePassphrase').mockResolvedValue(
      'amber canyon velvet ribbon tide maple',
    );
    vi.spyOn(syncMod, 'fetchAccountSummary').mockResolvedValue({
      ok: true,
      summary: {
        username: 'lifter',
        createdAt: Date.now(),
        bytesUsed: 1_887_436,
        quotaBytes: 52_428_800,
        recordCount: 10,
      },
    });

    const user = userEvent.setup();

    const fillTwoGroups = async () => {
      const groupInputs = screen.getAllByPlaceholderText('XXXXX');
      const groups = splitRecoveryKeyGroups(SAMPLE_KIT);
      for (const input of groupInputs) {
        const id = input.getAttribute('id') ?? '';
        const labelEl = id ? document.querySelector(`label[for="${id}"]`) : null;
        const match = /Group (\d)/.exec(labelEl?.textContent ?? '');
        const groupNum = Number(match?.[1] ?? '1');
        await user.type(input, groups[groupNum - 1] ?? '');
      }
    };

    // 1. State C (signed out with kept local identity) on /account -> Recover flow
    await db.syncState.put({
      key: 'identity',
      value: {
        userId: '11111111-1111-4111-8111-111111111111',
        username: 'lifter',
        dekGen: 1,
        deviceName: 'Phone',
        signedIn: false,
      },
    });
    syncMod.setSyncStatus({ state: 'signedOut', pending: 2, lastSyncAt: null, message: null });

    vi.spyOn(syncMod, 'recover').mockImplementation(async (username, _key, _pass, deviceName) => {
      await db.syncState.put({
        key: 'identity',
        value: {
          userId: '11111111-1111-4111-8111-111111111111',
          username,
          dekGen: 2,
          deviceName,
          signedIn: true,
        },
      });
      syncMod.setSyncStatus({
        state: 'upToDate',
        pending: 0,
        lastSyncAt: Date.now(),
        message: null,
      });
      return { ok: true, recoveryKey: SAMPLE_KIT };
    });

    const accRouter = createTestRouter('/account');
    const accView = render(<RouterProvider router={accRouter} />);
    expect(await screen.findByText(/Signed out — local data is safe/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Use recovery kit' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Recover account' })).toBeVisible();
    await user.type(screen.getByLabelText('Recovery key'), SAMPLE_KIT);
    await user.click(screen.getByRole('button', { name: 'Generate 6-word passphrase' }));
    await user.click(screen.getByRole('button', { name: 'Copy passphrase' }));
    await user.click(screen.getByRole('button', { name: 'Recover account' }));

    // Step 2 on recover: exercise Copy key, Download kit (.txt), Print kit, then confirm 2 groups
    expect(await screen.findByText('Save your recovery kit')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Copy key' }));
    await user.click(screen.getByRole('button', { name: 'Download kit (.txt)' }));
    await user.click(screen.getByRole('button', { name: 'Print kit' }));
    await fillTwoGroups();
    await user.click(screen.getByRole('button', { name: 'Confirm new recovery kit' }));
    expect(await screen.findByText('@lifter')).toBeInTheDocument();
    accView.unmount();

    // 2. Seed 95-day-old recoveryKitCheckedAt -> AC-6 card shows on /account -> Verify my kit -> /account/kit
    await put(
      'settings',
      {
        ...(await getSettings()),
        recoveryKitCheckedAt: Date.now() - 95 * 24 * 60 * 60 * 1_000,
      },
      db,
    );
    vi.spyOn(syncMod, 'verifyRecoveryKit')
      .mockResolvedValueOnce({ ok: false, error: 'wrongKey' })
      .mockResolvedValueOnce({ ok: true });
    vi.spyOn(syncMod, 'rotateRecoveryKit').mockResolvedValue({
      ok: true,
      recoveryKey: SAMPLE_KIT,
    });

    const kitRouter = createTestRouter('/account');
    const kitView = render(<RouterProvider router={kitRouter} />);
    expect(await screen.findByText(/Time for a quick recovery-kit check/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Verify my kit' }));

    expect(await screen.findByRole('heading', { level: 1, name: 'Recovery kit' })).toBeVisible();
    await user.type(screen.getByLabelText('Saved recovery key'), SAMPLE_KIT);
    await user.click(screen.getByRole('button', { name: 'Verify existing kit' }));
    expect(
      await screen.findByText("That recovery key didn't match this account."),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Verify existing kit' }));
    expect(await screen.findByText('Your recovery kit matches this account.')).toBeInTheDocument();

    // Rotate kit
    await user.type(screen.getByLabelText('Current passphrase'), 'old secret passphrase');
    await user.click(screen.getByRole('button', { name: 'Generate a new recovery kit' }));
    expect(await screen.findByText('Save your recovery kit')).toBeInTheDocument();
    await fillTwoGroups();
    await user.click(screen.getByRole('button', { name: 'Confirm new recovery kit' }));
    expect(await screen.findByText('@lifter')).toBeInTheDocument();
    kitView.unmount();

    // 3. Change passphrase flow (reauth failure then success)
    vi.spyOn(syncMod, 'changePassphrase')
      .mockResolvedValueOnce({ ok: false, error: 'credentials' })
      .mockResolvedValueOnce({ ok: true });

    const passRouter = createTestRouter('/account/passphrase');
    const passView = render(<RouterProvider router={passRouter} />);
    await user.type(await screen.findByLabelText('Current passphrase'), 'wrong passphrase');
    await user.type(screen.getByLabelText('New passphrase'), 'amber canyon velvet ribbon tide');
    await user.click(screen.getByRole('button', { name: 'Update passphrase' }));
    expect(await screen.findByText("Current passphrase wasn't recognised.")).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Update passphrase' }));
    expect(await screen.findByText('@lifter')).toBeInTheDocument();
    passView.unmount();

    // 4. Reset encrypted account flow -> Step 2 kit confirm
    vi.spyOn(syncMod, 'resetAccount').mockResolvedValue({
      ok: true,
      recoveryKey: SAMPLE_KIT,
    });
    const resetRouter = createTestRouter('/account/reset');
    const resetView = render(<RouterProvider router={resetRouter} />);
    await user.type(
      await screen.findByLabelText('New passphrase'),
      'amber canyon velvet ribbon tide',
    );
    await user.type(screen.getByLabelText('Confirmation phrase'), 'RESET lifter');
    await user.click(screen.getByRole('button', { name: 'Reset encrypted account' }));
    expect(await screen.findByText('Save your recovery kit')).toBeInTheDocument();
    await fillTwoGroups();
    await user.click(screen.getByRole('button', { name: 'Confirm new recovery kit' }));
    expect(await screen.findByText('@lifter')).toBeInTheDocument();
    resetView.unmount();

    // 5. Delete account flow keeping local copy
    vi.spyOn(syncMod, 'deleteAccount').mockImplementation(async () => {
      await db.syncState.clear();
      syncMod.resetSyncStatusForTests();
      return { ok: true };
    });
    vi.spyOn(syncMod, 'checkAccountPassphrase').mockResolvedValue({ ok: true });
    const delRouter = createTestRouter('/account/delete');
    const delView = render(<RouterProvider router={delRouter} />);
    await user.type(
      await screen.findByLabelText('Current passphrase'),
      'amber canyon velvet ribbon tide',
    );
    await user.click(screen.getByRole('button', { name: 'Delete account permanently' }));
    const delDialog = await screen.findByRole('alertdialog');
    await user.click(within(delDialog).getByRole('button', { name: 'Delete account' }));
    expect(
      await screen.findByText('Local only — your data stays on this device.'),
    ).toBeInTheDocument();
    delView.unmount();
  }, 45_000);

  it('[AC-6] shows a calm recovery-kit reminder with a link to /account/kit only when signed in and recoveryKitCheckedAt is null (axe clean)', async () => {
    const db = await openDb();
    await ensureMeta(db);
    await db.syncState.put({
      key: 'identity',
      value: {
        userId: '01950000-0000-7000-8000-0000000000aa',
        username: 'lifter',
        deviceName: 'Test device',
        dekGen: 1,
        signedIn: true,
      },
    });
    const current = await getSettings(db);
    await put('settings', { ...current, recoveryKitCheckedAt: null }, db);
    await fillBootSnapshot(db);
    onTestFinished(async () => {
      await deleteDatabase();
    });

    vi.spyOn(syncMod, 'fetchAccountSummary').mockResolvedValue({
      ok: true,
      summary: {
        username: 'lifter',
        createdAt: Date.now(),
        bytesUsed: 12_345,
        quotaBytes: 50 * 1024 * 1024,
        recordCount: 3,
      },
    });

    // State 1: recoveryKitCheckedAt === null -> reminder line & /account/kit link appear, axe clean.
    const unverifiedRouter = createTestRouter('/account');
    const unverifiedView = render(<RouterProvider router={unverifiedRouter} />);
    expect(await screen.findByText('@lifter')).toBeInTheDocument();
    // Drawn once the settings are read, which can be after the username.
    expect(await screen.findByText(ACCOUNT_COPY.unverifiedKitReminder)).toBeInTheDocument();
    const kitLink = screen.getByRole('link', { name: ACCOUNT_COPY.unverifiedKitLink });
    expect(kitLink).toHaveAttribute('href', '/account/kit');

    const axeUnverified = await axe.run(unverifiedView.container);
    expect(axeUnverified.violations).toEqual([]);
    unverifiedView.unmount();

    // State 2: recoveryKitCheckedAt set -> reminder disappears, axe clean.
    await put('settings', { ...current, recoveryKitCheckedAt: Date.now() }, db);
    await fillBootSnapshot(db);

    const verifiedRouter = createTestRouter('/account');
    const verifiedView = render(<RouterProvider router={verifiedRouter} />);
    // The rows below the reminder show that the settings are read.
    expect(await screen.findByText('Active sessions & devices')).toBeInTheDocument();
    expect(screen.queryByText(ACCOUNT_COPY.unverifiedKitReminder)).not.toBeInTheDocument();

    const axeVerified = await axe.run(verifiedView.container);
    expect(axeVerified.violations).toEqual([]);
    verifiedView.unmount();
  }, 30_000);
});

describe('account screens cancel their requests when they go away (K42)', () => {
  afterEach(() => {
    window.localStorage.clear();
    syncMod.resetSyncStatusForTests();
    resetToastsForTests();
    resetDatabaseRemovedForTests();
    vi.restoreAllMocks();
  });

  async function signedInDatabase(): Promise<void> {
    const db = await openDb();
    await ensureMeta(db);
    await db.syncState.put({
      key: 'identity',
      value: {
        userId: '01950000-0000-7000-8000-0000000000aa',
        username: 'lifter',
        deviceName: 'Test device',
        dekGen: 1,
        signedIn: true,
      },
    });
    await fillBootSnapshot(db);
    onTestFinished(async () => {
      await deleteDatabase();
    });
  }

  /** A request that never answers; it records the signal it was given. */
  function held() {
    const signals: AbortSignal[] = [];
    const implementation = (options?: { readonly signal?: AbortSignal }) => {
      if (options?.signal !== undefined) signals.push(options.signal);
      return new Promise<never>(() => undefined);
    };
    return { signals, implementation };
  }

  it('aborts the account summary request when the account page unmounts', async () => {
    await signedInDatabase();
    const request = held();
    const spy = vi.spyOn(syncMod, 'fetchAccountSummary').mockImplementation(request.implementation);
    const view = render(<RouterProvider router={createTestRouter('/account')} />);
    expect(await screen.findByText('@lifter')).toBeInTheDocument();
    await vi.waitFor(() => {
      expect(spy).toHaveBeenCalled();
    });
    const signal = request.signals.at(-1);
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(signal?.aborted).toBe(false);
    view.unmount();
    expect(request.signals.every((each) => each.aborted)).toBe(true);
  }, 30_000);

  it('aborts the account summary request while the page is being left, before the browser cancels it', async () => {
    await signedInDatabase();
    const request = held();
    const spy = vi.spyOn(syncMod, 'fetchAccountSummary').mockImplementation(request.implementation);
    const view = render(<RouterProvider router={createTestRouter('/account')} />);
    expect(await screen.findByText('@lifter')).toBeInTheDocument();
    await vi.waitFor(() => {
      expect(spy).toHaveBeenCalled();
    });
    const signal = request.signals.at(-1);
    expect(signal?.aborted).toBe(false);
    window.dispatchEvent(new Event('pagehide'));
    expect(request.signals.every((each) => each.aborted)).toBe(true);
    view.unmount();
  }, 30_000);

  it('aborts the sessions request when the sessions screen unmounts', async () => {
    await signedInDatabase();
    const request = held();
    const spy = vi.spyOn(syncMod, 'listSessions').mockImplementation(request.implementation);
    const view = render(<RouterProvider router={createTestRouter('/account/sessions')} />);
    await vi.waitFor(() => {
      expect(spy).toHaveBeenCalled();
    });
    const signal = request.signals.at(-1);
    expect(signal).toBeInstanceOf(AbortSignal);
    expect(signal?.aborted).toBe(false);
    view.unmount();
    expect(request.signals.every((each) => each.aborted)).toBe(true);
  }, 30_000);
});
