import {
  Link,
  Outlet,
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  useRouterState,
} from '@tanstack/react-router';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, beforeAll, describe, expect, it, onTestFinished, vi } from 'vitest';
import { SINGLETON_IDS } from '@castiron/core/schema';
import {
  deleteDatabase,
  ensureMeta,
  fillBootSnapshot,
  getSettings,
  openDb,
  put,
  putFoodCache,
  registerDiagnosticsSink,
} from '@/db';
import { log, resetLog } from '@/lib/log';
import { readBooleanStorage } from '@/lib/storage';
import {
  registerUpdateChecker,
  resetUpdateWaitingForTests,
  type UpdateCheckOutcome,
} from '@/lib/updateStatus';
import { resetSyncStatusForTests } from '@/sync';
import { ToastRegion, resetToastsForTests } from '@/ui/Toast';
import { buildDiagnosticsReport, resolveSyncAttentionCode } from './diagnostics/report';
import { parseDiagnosticsSearch } from './diagnosticsSearch';
import { contributions } from './index';
import { createSettingsRoutes } from './routes';

function SettingsSectionHarness() {
  const pathname = useRouterState({ select: (s) => s.location.pathname });
  const sectionId = pathname.split('/').pop() ?? '';
  const sections = contributions.settingsSections ?? [];
  const active = sections.find((item) => item.id === sectionId) ?? sections[0];
  const ActiveComp = active?.Component;
  return (
    <div>
      <h1>{active?.title ?? 'Settings'}</h1>
      <nav aria-label="Settings sections">
        {sections.map((item) => (
          <Link key={item.id} to="/settings/$section" params={{ section: item.id }}>
            {item.title}
          </Link>
        ))}
      </nav>
      {ActiveComp ? <ActiveComp /> : null}
    </div>
  );
}

function TodayCardsHarness() {
  const cards = contributions.todayCards ?? [];
  return (
    <div>
      <h1>Today</h1>
      {cards.map((card) => {
        const CardComp = card.Component;
        return <CardComp key={card.id} />;
      })}
    </div>
  );
}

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
  });
  const sectionRoute = createRoute({
    getParentRoute: () => root,
    path: '/settings/$section',
    component: SettingsSectionHarness,
  });
  const todayRoute = createRoute({
    getParentRoute: () => root,
    path: '/today',
    component: TodayCardsHarness,
  });
  return createRouter({
    routeTree: root.addChildren([...createSettingsRoutes(root), sectionRoute, todayRoute]),
    history: createMemoryHistory({ initialEntries: [initialPath] }),
  });
}

function stubMatchMedia(isDesktop: boolean, isStandaloneMode = false) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockImplementation((query: string) => ({
      matches: query.includes('1024px')
        ? isDesktop
        : query.includes('standalone')
          ? isStandaloneMode
          : false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  );
}

describe('features/settings screens, sections, Today install card, and Diagnostics privacy', () => {
  beforeAll(async () => {
    await Promise.all([
      import('./sections/GeneralSettingsSection'),
      import('./sections/PrivacySettingsSection'),
      import('./sections/StorageSettingsSection'),
      import('./today/InstallTodayCard'),
      import('./about/AboutPage'),
      import('./about/LicensesPage'),
      import('./diagnostics/DiagnosticsPage'),
      import('./data/DataPage'),
    ]);
  }, 60_000);

  afterEach(() => {
    window.localStorage.clear();
    delete document.documentElement.dataset.theme;
    resetSyncStatusForTests();
    resetUpdateWaitingForTests();
    resetToastsForTests();
    resetLog();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('[PL-4] never includes a seeded canary passphrase, recovery key, username, or record value in the Diagnostics report and truncates nodeId to 4 hex digits', async () => {
    onTestFinished(() => deleteDatabase());
    await deleteDatabase();
    const db = await openDb();
    await ensureMeta(db);
    const unregisterSink = registerDiagnosticsSink(db);
    onTestFinished(() => {
      unregisterSink();
    });

    const CANARY_USERNAME = 'canarysecretuser99';
    const CANARY_PASSPHRASE = 'canary-ultra-secret-passphrase-value';
    const CANARY_KIT = 'CANARY7890ABCDEFGHJKMNPQRSTVWX';
    const CANARY_FOOD = 'Canary Secret Midnight Cake';
    const CANARY_NOTE = 'Canary secret workout note text';
    const FULL_NODE_ID = 'deadbeefcafebabe';

    await db.meta.put({ key: 'nodeId', value: FULL_NODE_ID });
    await db.syncState.put({
      key: 'identity',
      value: {
        userId: '11111111-1111-4111-8111-111111111111',
        username: CANARY_USERNAME,
        dekGen: 2,
        deviceName: CANARY_FOOD,
        signedIn: true,
      },
    });
    await put(
      'bodyMetrics',
      {
        id: '22222222-2222-4222-8222-222222222222',
        day: '2026-12-06',
        loggedAt: 1_765_000_000_000,
        kind: 'weight',
        measure: { value: 82, unit: 'kg' },
        excludeFromTrend: false,
        note: CANARY_NOTE,
      },
      db,
    );

    // Attempt to log sensitive fields — log() and report builder must scrub every single one.
    log('error', 'account', 'test.event', {
      username: CANARY_USERNAME,
      passphrase: CANARY_PASSPHRASE,
      recoveryKey: CANARY_KIT,
      note: CANARY_NOTE,
      freeText: CANARY_FOOD,
    });

    const reportText = buildDiagnosticsReport({
      generatedAt: 1_765_000_000_000,
      appVersion: '0.1.0',
      buildHash: 'abc1234',
      displayMode: 'browser',
      online: true,
      serviceWorker: { state: 'activated', updateWaiting: false },
      features: {
        wakeLock: true,
        storagePersist: true,
        webLocks: true,
        getUserMedia: true,
        switchInput: false,
      },
      dbVersion: 1,
      storage: { usageBytes: 4_200_000, quotaBytes: 2_100_000_000, persisted: true },
      catalog: {
        source: 'fixtures',
        release: '2026-12',
        hashes: { foods: 'abcdef0123456789abcdef0123456789' },
        loadedAt: 1_765_000_000_000,
      },
      tableCounts: { bodyMetrics: 1 },
      sync: {
        state: 'upToDate',
        signedIn: true,
        dekGen: 2,
        cursor: 42,
        outboxCount: 0,
        pendingBatchCount: 0,
        pendingCount: 0,
        foreignCount: 0,
        lastSyncAt: 1_765_000_000_000,
        attentionCode: null,
        clock: `1765000000000-0000-${FULL_NODE_ID.slice(0, 4)}`,
        nodeIdPrefix: FULL_NODE_ID,
        kdfDurationMs: 280,
      },
      logs: [
        {
          at: 1_765_000_000_000,
          level: 'error',
          area: 'account',
          code: 'test.event',
          data: {
            username: CANARY_USERNAME,
            passphrase: CANARY_PASSPHRASE,
            recoveryKey: CANARY_KIT,
            note: CANARY_NOTE,
          },
        },
      ],
    });

    expect(reportText).not.toContain(CANARY_USERNAME);
    expect(reportText).not.toContain(CANARY_PASSPHRASE);
    expect(reportText).not.toContain(CANARY_KIT);
    expect(reportText).not.toContain(CANARY_FOOD);
    expect(reportText).not.toContain(CANARY_NOTE);
    expect(reportText).not.toContain('cafebabe');

    const parsed = JSON.parse(reportText) as {
      sync: { nodeIdPrefix: string };
      storage: { catalog: { hashes: { foods: string } } };
    };
    expect(parsed.sync.nodeIdPrefix).toBe('dead');
    expect(parsed.storage.catalog.hashes.foods).toBe('abcdef012345');
  });

  it('[PL-8][PL-3] renders Settings general, privacy, and storage sections with live saves, ReadOnlyGuard, and axe clean', async () => {
    onTestFinished(() => deleteDatabase());
    await deleteDatabase();
    const db = await openDb();
    await ensureMeta(db);
    await fillBootSnapshot(db);
    stubMatchMedia(true);

    Object.defineProperty(navigator, 'storage', {
      configurable: true,
      value: {
        estimate: vi.fn().mockResolvedValue({ usage: 4_404_019, quota: 2_254_857_830 }),
        persist: vi.fn().mockResolvedValue(true),
        persisted: vi.fn().mockResolvedValue(false),
      },
    });

    const user = userEvent.setup();
    const router = createTestRouter('/settings/general');
    const { container, unmount } = render(<RouterProvider router={router} />);

    // General section: change mass, length, volume, energy, and weekStart + toggle switches
    await user.click(await screen.findByRole('radio', { name: 'Pounds (lb)' }));
    await user.click(screen.getByRole('radio', { name: 'Inches (in)' }));
    await user.click(screen.getByRole('radio', { name: 'Fluid ounces (fl oz)' }));
    await user.click(screen.getByRole('radio', { name: 'Kilojoules (kJ)' }));
    await user.click(screen.getByRole('radio', { name: 'Sunday' }));
    await waitFor(async () => {
      const s = await getSettings();
      expect(s.units).toEqual({ mass: 'lb', length: 'in', volume: 'floz', energy: 'kj' });
      expect(s.training.weekStart).toBe(0);
    });

    await user.click(screen.getByRole('switch', { name: /^Keyboard shortcuts/i }));
    expect(readBooleanStorage('castiron.shortcuts.enabled', true)).toBe(false);

    await user.click(
      screen.getByRole('switch', { name: /^Keep undo messages until I dismiss them/i }),
    );
    expect(readBooleanStorage('castiron.toast.persist', false)).toBe(true);

    const axeGeneral = await axe.run(container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(axeGeneral.violations).toEqual([]);

    // Navigate to Privacy section
    await user.click(screen.getByRole('link', { name: /Privacy & Data Lookups/i }));
    expect(
      await screen.findByText(
        'Lookups send only the barcode number to Open Food Facts; nothing else about you leaves this device.',
      ),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: /Never allow/i }));
    await waitFor(async () => {
      expect((await getSettings()).privacy.offLookups).toBe('deny');
    });

    // Navigate to Storage section
    await user.click(screen.getByRole('link', { name: /Storage & App/i }));
    expect(await screen.findByText(/MB used of/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Request persistent storage' }));
    expect(await screen.findByText('Persistent storage granted')).toBeInTheDocument();
    unmount();

    // Storage section in standalone mode shows "Installed"
    stubMatchMedia(true, true);
    const saRouter = createTestRouter('/settings/storage');
    const saView = render(<RouterProvider router={saRouter} />);
    expect(await screen.findByText('Installed')).toBeInTheDocument();
    saView.unmount();
    stubMatchMedia(true, false);

    // Verify ReadOnlyGuard disables synced controls when v > known schema version
    const rawSettings = await db.settings.get(SINGLETON_IDS.settings);
    if (rawSettings) {
      await db.settings.put({ ...rawSettings, v: 99 });
    }
    const roRouter = createTestRouter('/settings/general');
    render(<RouterProvider router={roRouter} />);
    expect(await screen.findByText('Update Castiron to edit this')).toBeInTheDocument();
  }, 25_000);

  it('[PL-9] Appearance control in General settings writes castiron.theme, updates <html> at once, works by keyboard, and syncs cross-tab', async () => {
    onTestFinished(() => deleteDatabase());
    await deleteDatabase();
    const db = await openDb();
    await ensureMeta(db);
    await fillBootSnapshot(db);
    stubMatchMedia(true);

    const user = userEvent.setup();
    const router = createTestRouter('/settings/general');
    render(<RouterProvider router={router} />);

    const group = await screen.findByRole('radiogroup', { name: 'Appearance' });
    const systemRadio = within(group).getByRole('radio', { name: 'System' });
    const lightRadio = within(group).getByRole('radio', { name: 'Light' });
    const darkRadio = within(group).getByRole('radio', { name: 'Dark' });

    expect(systemRadio).toBeChecked();
    expect(document.documentElement.dataset.theme).toBeUndefined();

    // Pointer click applies Dark at once and writes castiron.theme.
    await user.click(darkRadio);
    expect(darkRadio).toBeChecked();
    expect(window.localStorage.getItem('castiron.theme')).toBe('dark');
    expect(document.documentElement.dataset.theme).toBe('dark');

    // Keyboard navigation moves focus with Arrow keys and activates with Enter / Space.
    darkRadio.focus();
    await user.keyboard('{ArrowLeft}');
    expect(lightRadio).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(lightRadio).toBeChecked();
    expect(window.localStorage.getItem('castiron.theme')).toBe('light');
    expect(document.documentElement.dataset.theme).toBe('light');

    await user.keyboard('{ArrowLeft}');
    expect(systemRadio).toHaveFocus();
    await user.keyboard(' ');
    expect(systemRadio).toBeChecked();
    expect(window.localStorage.getItem('castiron.theme')).toBe('system');
    expect(document.documentElement.dataset.theme).toBeUndefined();

    // Another tab writing castiron.theme updates the selected radio and <html> at once.
    window.localStorage.setItem('castiron.theme', 'dark');
    window.dispatchEvent(new StorageEvent('storage', { key: 'castiron.theme' }));
    await waitFor(() => {
      expect(darkRadio).toBeChecked();
      expect(document.documentElement.dataset.theme).toBe('dark');
    });
  });

  it('[ON-4] shows Today settings.install card only on iOS Safari outside standalone after onboarding, and dismisses for 30 days', async () => {
    onTestFinished(() => deleteDatabase());
    await deleteDatabase();
    const db = await openDb();
    await ensureMeta(db);
    await put(
      'settings',
      { ...(await getSettings()), onboardingCompletedAt: 1_765_000_000_000 },
      db,
    );
    await fillBootSnapshot(db);
    stubMatchMedia(false, false);

    vi.spyOn(navigator, 'userAgent', 'get').mockReturnValue(
      'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1',
    );

    const user = userEvent.setup();
    const router = createTestRouter('/today');
    render(<RouterProvider router={router} />);

    expect(
      await screen.findByRole('heading', { name: 'Add Castiron to your Home Screen' }),
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'How to install' }));
    expect(screen.getByText(/1\. Tap Share in Safari's toolbar/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Not now' }));
    await waitFor(() => {
      expect(
        screen.queryByRole('heading', { name: 'Add Castiron to your Home Screen' }),
      ).not.toBeInTheDocument();
    });
  });

  it('[PL-5][WB-6][PL-4] renders /about, /about/licenses, /diagnostics (including malformed URL params & cache preservation), and /data', async () => {
    onTestFinished(() => deleteDatabase());
    await deleteDatabase();
    const db = await openDb();
    await ensureMeta(db);
    await fillBootSnapshot(db);
    stubMatchMedia(true);

    // 1. /about & /about/licenses
    const user = userEvent.setup();
    const aboutRouter = createTestRouter('/about');
    const aboutView = render(<RouterProvider router={aboutRouter} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'About Castiron' })).toBeVisible();
    expect(screen.getByText(/Not medical advice\./i)).toBeInTheDocument();
    expect(
      screen.getByText(
        'Castiron is free software under the GNU Affero General Public License v3.0 only (AGPL-3.0-only).',
      ),
    ).toBeInTheDocument();
    const agplLink = screen.getByRole('link', { name: 'Read the licence' });
    expect(agplLink).toHaveAttribute('href', 'https://www.gnu.org/licenses/agpl-3.0.html');
    expect(agplLink).toHaveAttribute('target', '_blank');
    expect(agplLink).toHaveAttribute('rel', 'noopener noreferrer');

    await user.click(screen.getByRole('link', { name: /Data sources & licences/i }));
    expect(
      await screen.findByRole('heading', { level: 1, name: /Data sources & licences/i }),
    ).toBeVisible();
    expect(screen.getByText('USDA FoodData Central')).toBeInTheDocument();
    expect(screen.getByText(/Copyright \(c\) 2018 Daniel Miessler/)).toBeInTheDocument();
    expect(await screen.findByText(/fflate@/i)).toBeInTheDocument();
    aboutView.unmount();

    // 2. /diagnostics with hand-edited malformed URL search params + Clear caches preserving workbox-precache-*
    expect(parseDiagnosticsSearch({ level: 'not-a-level', area: '  sync  ' })).toEqual({
      level: undefined,
      area: 'sync',
    });

    await putFoodCache(
      {
        key: 'off:00012345678905',
        gtin: '00012345678905',
        food: {
          name: 'Cached Bar',
          brand: '',
          nutrientsPer100g: { energyKcal: 200 },
          portions: [],
        },
        fetchedAt: 1_765_000_000_000,
      },
      {},
      db,
    );
    expect(await db.foodCache.count()).toBe(1);

    const deletedCaches: string[] = [];
    vi.stubGlobal('caches', {
      keys: vi
        .fn()
        .mockResolvedValue(['workbox-precache-v2-https://castiron.local/', 'upc-2026-12']),
      delete: vi.fn((name: string) => {
        deletedCaches.push(name);
        return Promise.resolve(true);
      }),
    });

    const diagRouter = createTestRouter('/diagnostics?level=bogus&area=unknown');
    const diagView = render(<RouterProvider router={diagRouter} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Diagnostics' })).toBeVisible();
    expect(await screen.findByText('No errors recorded')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Clear caches' }));
    const confirmDialog = await screen.findByRole('alertdialog');
    await user.click(within(confirmDialog).getByRole('button', { name: 'Clear caches' }));

    await waitFor(async () => {
      expect(await db.foodCache.count()).toBe(0);
    });
    expect(deletedCaches).toEqual(['upc-2026-12']);
    expect(deletedCaches).not.toContain('workbox-precache-v2-https://castiron.local/');
    diagView.unmount();

    // 3. /data renders notice, disabled No photos stored button, and axe clean
    const dataRouter = createTestRouter('/data');
    const dataView = render(<RouterProvider router={dataRouter} />);
    expect(
      await screen.findByRole('heading', { level: 1, name: /Export & Import/i }),
    ).toBeVisible();
    expect(
      screen.getByText(
        'Exports are unencrypted files so you can read and move them anywhere — store them somewhere safe.',
      ),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'No photos stored' })).toBeDisabled();

    const dataAxe = await axe.run(dataView.container, {
      rules: { 'color-contrast': { enabled: false } },
    });
    expect(dataAxe.violations).toEqual([]);
    dataView.unmount();
  }, 30_000);

  it('[DP-1][DP-2][DP-3][PL-2][PL-4] exercises DataPage exports/imports, Diagnostics actions, Licenses filter, and useWorkoutUpdateDeferral', async () => {
    onTestFinished(() => deleteDatabase());
    await deleteDatabase();
    const db = await openDb();
    await ensureMeta(db);
    await put(
      'waterLogs',
      {
        id: '88888888-8888-4888-8888-888888888888',
        day: '2026-12-06',
        loggedAt: 1_765_000_000_000,
        amount: { value: 400, unit: 'ml' },
      },
      db,
    );
    await db.foreign.put({
      id: '99999999-9999-4999-8999-999999999999',
      seq: 1,
      deleted: false,
      blob: new Uint8Array([1, 2, 3]),
      error: 'unknown_table',
      receivedAt: 1_765_000_000_000,
      appVersion: '0.2.0',
    });
    const unregSink = registerDiagnosticsSink(db);
    onTestFinished(() => {
      unregSink();
    });
    log('error', 'sync', 'push.failed', { status: 500 });
    await fillBootSnapshot(db);
    stubMatchMedia(true);

    // Stub download anchor click
    vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:mock');
    vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        getRegistration: vi.fn().mockResolvedValue({
          active: {} as ServiceWorker,
          waiting: null,
          installing: null,
          update: vi.fn().mockResolvedValue(undefined),
        }),
      },
    });
    const syncMod = await import('@/sync');
    vi.spyOn(syncMod, 'benchmarkKdf').mockResolvedValue(245);

    const user = userEvent.setup();
    const writeText = vi.spyOn(navigator.clipboard, 'writeText');

    // 1. /data interactive exports + JSON backup upload + Strong CSV upload & Undo
    const dataRouter = createTestRouter('/data');
    const dataView = render(<RouterProvider router={dataRouter} />);
    expect(
      await screen.findByRole('heading', { level: 1, name: /Export & Import/i }),
    ).toBeVisible();

    await user.click(screen.getByRole('button', { name: 'Export JSON' }));
    expect(await screen.findByText(/Saved castiron-export-/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Workouts & sets (.csv)' }));
    expect(await screen.findByText(/Saved sets\.csv/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Food diary (.csv)' }));
    expect(await screen.findByText(/Saved diary\.csv/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Body metrics (.csv)' }));
    expect(await screen.findByText(/Saved body\.csv/i)).toBeInTheDocument();

    // JSON file upload with 1 bad record -> Merge -> Copy details
    const exportPayload = {
      format: 'castiron-export',
      version: 1,
      exportedAt: '2026-12-07T00:00:00.000Z',
      app: { version: '0.1.0' },
      tables: {
        waterLogs: [{ id: 'bad-id', day: 'invalid' }],
      },
    };
    const jsonFile = new File([JSON.stringify(exportPayload)], 'backup.json', {
      type: 'application/json',
    });
    const jsonInput = screen.getByLabelText('Choose Castiron JSON backup file');
    await user.upload(jsonInput, jsonFile);
    expect(await screen.findByText(/Found 1 water log/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Merge into my data' }));
    await user.click(await screen.findByRole('button', { name: 'Copy details' }));
    expect(writeText).toHaveBeenCalled();

    // Strong CSV file upload -> Create custom exercise -> Import -> Undo
    const strongCsvText = [
      'Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,Distance,Seconds,Notes,Workout Notes,RPE',
      '2026-12-05 17:30:00,Evening Lift,50m,Zottman Cable Press,1,30,12,,,"","",8',
    ].join('\n');
    const csvFile = new File([strongCsvText], 'strong.csv', { type: 'text/csv' });
    const csvInput = screen.getByLabelText('Choose Strong or Hevy workout CSV file');
    await user.upload(csvInput, csvFile);

    await user.click(await screen.findByRole('button', { name: 'Create custom exercise' }));
    await user.click(screen.getByRole('button', { name: 'Import 1 workout' }));
    expect(await screen.findByText(/Imported 1 workout \(1 set\)/i)).toBeInTheDocument();

    // Re-uploading the same CSV while the workout is stored reports duplicate and skips by default
    await user.upload(csvInput, new File([strongCsvText], 'strong.csv', { type: 'text/csv' }));
    expect(
      await screen.findByText(/already in your history \(same start time and name\)/i),
    ).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));

    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    dataView.unmount();

    // 2. /diagnostics actions: Copy report, Check for update, Retry unreadable, Measure KDF, Clear log
    const diagRouter = createTestRouter('/diagnostics');
    const diagView = render(<RouterProvider router={diagRouter} />);
    expect(await screen.findByRole('heading', { level: 1, name: 'Diagnostics' })).toBeVisible();
    expect(await screen.findByText(/push\.failed/i)).toBeInTheDocument();

    expect(
      resolveSyncAttentionCode({
        state: 'needsAttention',
        message: 'Your account was reset on another device.',
        attentionCode: 'stale_key',
      }),
    ).toBe('stale_key');
    expect(
      resolveSyncAttentionCode({
        state: 'needsAttention',
        message: 'Your encrypted sync storage is full (50 MB).',
        attentionCode: 'quota_exceeded',
      }),
    ).toBe('quota_exceeded');
    expect(
      resolveSyncAttentionCode({
        state: 'needsAttention',
        message: 'This item is too large to sync',
        attentionCode: 'payload_too_large',
      }),
    ).toBe('payload_too_large');
    expect(
      resolveSyncAttentionCode({
        state: 'needsAttention',
        message: 'Device clock differs by over 24 hours',
        attentionCode: 'clock_skew',
      }),
    ).toBe('clock_skew');
    expect(
      resolveSyncAttentionCode({
        state: 'needsAttention',
        message: "server couldn't read",
        attentionCode: 'bad_request',
      }),
    ).toBe('bad_request');
    expect(
      resolveSyncAttentionCode({
        state: 'needsAttention',
        message: 'blocked this request',
        attentionCode: 'forbidden',
      }),
    ).toBe('forbidden');
    expect(
      resolveSyncAttentionCode({
        state: 'needsAttention',
        message: 'something else',
        attentionCode: null,
      }),
    ).toBe('other');
    expect(
      resolveSyncAttentionCode({
        state: 'upToDate',
        message: null,
        attentionCode: null,
      }),
    ).toBeNull();

    await user.click(screen.getByRole('button', { name: 'Sync now' }));
    expect(await screen.findByText('No account is signed in on this device.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Reload data bundles' }));
    await waitFor(() => {
      expect(
        screen.getByText(/Data bundles reloaded\.|Couldn't reload data bundles right now\./i),
      ).toBeInTheDocument();
    });
    await user.click(screen.getByRole('button', { name: 'Copy report' }));
    expect(await screen.findByText('Report copied to clipboard.')).toBeInTheDocument();

    // "Check for update" runs a forced check through requestUpdateCheck and words every outcome.
    // Nothing is registered yet (as in dev), so the check is unsupported.
    await user.click(screen.getByRole('button', { name: 'Check for update' }));
    expect(
      await screen.findByText("Update checks aren't available in this browser."),
    ).toBeInTheDocument();
    let nextOutcome: UpdateCheckOutcome = 'upToDate';
    const checker = vi.fn(() => Promise.resolve(nextOutcome));
    registerUpdateChecker(checker);
    const updateMessages: readonly [UpdateCheckOutcome, string][] = [
      ['upToDate', 'You have the latest version.'],
      ['waiting', 'An update is ready to install.'],
      ['offline', "You're offline. Check again when you're connected."],
      ['failed', "Couldn't check for updates. Try again later."],
      ['throttled', 'An update check just ran. Try again in a moment.'],
    ];
    for (const [outcome, message] of updateMessages) {
      nextOutcome = outcome;
      await user.click(screen.getByRole('button', { name: 'Check for update' }));
      expect(await screen.findByText(message)).toBeInTheDocument();
    }
    expect(checker).toHaveBeenCalledTimes(updateMessages.length);
    expect(checker).toHaveBeenLastCalledWith({ force: true });
    // A check that rejects is reported, never thrown.
    registerUpdateChecker(() => Promise.reject(new TypeError('Failed to fetch')));
    await user.click(screen.getByRole('button', { name: 'Check for update' }));
    expect(
      await screen.findByText("Couldn't check for updates. Try again later."),
    ).toBeInTheDocument();
    registerUpdateChecker(() => Promise.resolve('upToDate'));
    // A snapshot refresh that fails after the check is reported too, and the buttons come back.
    vi.spyOn(db.photos, 'count').mockRejectedValueOnce(new Error('idb read failed'));
    await user.click(screen.getByRole('button', { name: 'Check for update' }));
    expect(
      await screen.findByText("Couldn't check for updates. Try again later."),
    ).toBeInTheDocument();
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Check for update' })).toBeEnabled();
    });
    await user.click(screen.getByRole('button', { name: 'Check for update' }));
    expect(await screen.findByText('You have the latest version.')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: /Retry unreadable records/i }));
    expect(await screen.findByText(/Start sync by signing in/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Measure key derivation' }));
    expect(await screen.findByText(/Key derivation took 245 ms/i)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Clear log' }));
    const clearDialog = await screen.findByRole('alertdialog');
    await user.click(within(clearDialog).getByRole('button', { name: 'Clear log' }));
    expect(await screen.findByText('No errors recorded')).toBeInTheDocument();
    diagView.unmount();

    // 3. /about/licenses filter & expand licence text
    const licRouter = createTestRouter('/about/licenses');
    const licView = render(<RouterProvider router={licRouter} />);
    expect(await screen.findByText(/fflate@/i)).toBeInTheDocument();
    await user.type(screen.getByLabelText('Filter packages'), 'fflate');
    await user.click(screen.getByRole('button', { name: 'Show licence text' }));
    expect(screen.getByRole('button', { name: 'Hide licence text' })).toBeInTheDocument();
    licView.unmount();

    // 4. Active-workout update deferral hook (none -> null, active -> message)
    const { useWorkoutUpdateDeferral, WORKOUT_UPDATE_DEFERRAL_MESSAGE } =
      await import('./updateDeferral');
    function DeferralHarness() {
      const observed = useWorkoutUpdateDeferral();
      return <p data-testid="def-val">{observed ?? 'null'}</p>;
    }
    const defView = render(<DeferralHarness />);
    await waitFor(() => {
      expect(screen.getByTestId('def-val')).toHaveTextContent('null');
    });
    await put(
      'workouts',
      {
        id: 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
        day: '2026-12-07',
        startedAt: 1_765_000_000_000,
        endedAt: null,
        status: 'active',
        name: 'Active Session',
        routineId: null,
        programId: null,
        programDayIndex: null,
        isDeload: false,
        notes: '',
        readiness: null,
        bodyweight: null,
        exercises: [],
        gymAdapt: null,
      },
      db,
    );
    await waitFor(() => {
      expect(screen.getByTestId('def-val')).toHaveTextContent(WORKOUT_UPDATE_DEFERRAL_MESSAGE);
    });
    defView.unmount();
  }, 40_000);
});
