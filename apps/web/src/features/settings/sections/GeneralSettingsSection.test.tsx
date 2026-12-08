import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SINGLETON_IDS } from '@castiron/core/schema';
import { deleteDatabase, ensureMeta, fillBootSnapshot, getSettings, openDb, put } from '@/db';
import * as lib from '@/lib';
import { resetLog } from '@/lib/log';
import {
  registerUpdateChecker,
  requestUpdateCheck,
  resetUpdateWaitingForTests,
  type UpdateCheckOutcome,
} from '@/lib/updateStatus';
import { resetToastsForTests } from '@/ui/Toast';
import { SETTINGS_COPY } from '../copy';
import { GeneralSettingsSection } from './GeneralSettingsSection';

/** Seeds the real fake-indexeddb with settings written by a newer client, so the section is read-only. */
async function seedReadOnlySettings(): Promise<void> {
  await deleteDatabase();
  const db = await openDb();
  await ensureMeta(db);
  await put('settings', await getSettings(db), db);
  const raw = await db.settings.get(SINGLETON_IDS.settings);
  if (!raw) throw new Error('settings row was not written');
  await db.settings.put({ ...raw, v: 99 });
  await fillBootSnapshot(db);
}

function renderSection(): void {
  const root = createRootRoute({ component: GeneralSettingsSection });
  const index = createRoute({ getParentRoute: () => root, path: '/', component: () => null });
  const targets = createRoute({
    getParentRoute: () => root,
    path: '/targets',
    component: () => null,
  });
  const router = createRouter({
    routeTree: root.addChildren([index, targets]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  render(<RouterProvider router={router} />);
}

/** The section's own status lines; the read-only banner is also a `role="status"` region. */
function updateStatuses(): HTMLElement[] {
  return screen.queryAllByRole('status').filter((el) => el.dataset.ui !== 'banner');
}

/** The update status element: always mounted, empty until there is something to say. */
function updateStatus(): HTMLElement {
  const [status] = updateStatuses();
  if (!status) throw new Error('the update status element is not mounted');
  return status;
}

async function findUpdateStatus(): Promise<HTMLElement> {
  return vi.waitFor(() => {
    const status = updateStatus();
    if (status.textContent === '') throw new Error('no update status message yet');
    return status;
  });
}

async function pressCheckForUpdate(): Promise<void> {
  const user = userEvent.setup();
  await user.click(await screen.findByRole('button', { name: 'Check for update' }));
}

describe('GeneralSettingsSection: read-only "Check for update"', () => {
  beforeEach(async () => {
    resetUpdateWaitingForTests();
    await seedReadOnlySettings();
  });

  afterEach(async () => {
    resetUpdateWaitingForTests();
    window.localStorage.clear();
    resetToastsForTests();
    resetLog();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
    await deleteDatabase();
  });

  it.each([
    ['upToDate', 'You have the latest version.'],
    ['offline', 'You are offline. Check again when you are connected.'],
    ['failed', 'Could not check for updates. Try again later.'],
  ] as const)('shows a status message after a forced check ends %s', async (outcome, message) => {
    const checker = vi.fn().mockResolvedValue(outcome);
    registerUpdateChecker(checker);
    renderSection();

    await pressCheckForUpdate();

    expect(await findUpdateStatus()).toHaveTextContent(message);
    expect(SETTINGS_COPY.updateCheck[outcome]).toBe(message);
    expect(checker).toHaveBeenCalledExactlyOnceWith({ force: true });
  });

  it('exports the update check functions from lib/index next to useUpdateWaiting', () => {
    expect(lib.registerUpdateChecker).toBe(registerUpdateChecker);
    expect(lib.requestUpdateCheck).toBe(requestUpdateCheck);
    expect(lib.useUpdateWaiting).toBeTypeOf('function');
  });

  it('mounts an empty status element before the button is pressed, so the first message is announced', async () => {
    registerUpdateChecker(vi.fn().mockResolvedValue('upToDate'));
    renderSection();
    await screen.findByRole('button', { name: 'Check for update' });

    const status = updateStatus();
    expect(status).toBeInTheDocument();
    expect(status).toBeEmptyDOMElement();

    await pressCheckForUpdate();
    await vi.waitFor(() => {
      expect(status).toHaveTextContent('You have the latest version.');
    });
    // The same element carries the message: it was announced as a text change, not a new region.
    expect(updateStatuses()).toEqual([status]);
  });

  it('shows no message when an update is waiting, because the update toast takes over', async () => {
    const checker = vi.fn().mockResolvedValue('waiting');
    registerUpdateChecker(checker);
    renderSection();

    await pressCheckForUpdate();

    await vi.waitFor(() => {
      expect(checker).toHaveBeenCalledTimes(1);
    });
    expect(updateStatus()).toBeEmptyDOMElement();
  });

  it('says so when update checks are not available, instead of doing nothing', async () => {
    renderSection();

    await pressCheckForUpdate();

    expect(await findUpdateStatus()).toHaveTextContent(SETTINGS_COPY.updateCheck.unsupported);
  });

  it('clears the previous message while a new check runs', async () => {
    const outcomes: UpdateCheckOutcome[] = ['offline', 'upToDate'];
    let release: (() => void) | undefined;
    registerUpdateChecker(async () => {
      const next = outcomes.shift() ?? 'failed';
      if (next === 'upToDate') {
        await new Promise<void>((resolve) => {
          release = resolve;
        });
      }
      return next;
    });
    renderSection();

    await pressCheckForUpdate();
    expect(await findUpdateStatus()).toHaveTextContent('You are offline.');

    await pressCheckForUpdate();
    await vi.waitFor(() => {
      expect(release).toBeDefined();
    });
    expect(updateStatus()).toBeEmptyDOMElement();

    release?.();
    expect(await findUpdateStatus()).toHaveTextContent('You have the latest version.');
  });

  it('reports a failed check and leaves no unhandled rejection when the check rejects', async () => {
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
      registerUpdateChecker(() => Promise.reject(new TypeError('Failed to fetch')));
      renderSection();

      await pressCheckForUpdate();

      expect(await findUpdateStatus()).toHaveTextContent(
        'Could not check for updates. Try again later.',
      );
      // Node dispatches `process.on('unhandledRejection')` on the next macrotask turn.
      await new Promise<void>((resolve) => {
        setTimeout(resolve, 0);
      });
      expect(unhandled).toEqual([]);
    } finally {
      process.off('unhandledRejection', onNodeUnhandled);
      window.removeEventListener('unhandledrejection', onDomUnhandled);
    }
  });
});
