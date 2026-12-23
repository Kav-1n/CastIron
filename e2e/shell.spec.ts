import { seedRecords } from './support/seed';
import { expect, expectNoAxeViolations, test } from './support/test';

// A returning user (onboarding done), so the first-run redirect from '/' to '/welcome' (B7a1) does not apply.
const RETURNING_USER = {
  settings: [
    {
      id: '00000000-0000-4000-8000-000000000001',
      onboardingCompletedAt: Date.UTC(2026, 11, 1, 12),
    },
  ],
};

test.describe('app shell (PL-6, PL-7, TD-3)', () => {
  test('renders bottom tab bar at 390x844 and navigates Today -> More -> Settings with More tab active', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });

    await seedRecords(page, RETURNING_USER);
    await page.goto('/');
    await expect(page).toHaveURL(/\/today$/);

    const bottomNav = page.getByRole('navigation', { name: 'Bottom navigation' });
    await expect(bottomNav).toBeVisible();
    for (const tab of ['Today', 'Food', 'Train', 'Progress', 'More']) {
      await expect(bottomNav.getByRole('link', { name: tab })).toBeVisible();
    }
    await expect(page.getByRole('complementary', { name: 'Sidebar navigation' })).toBeHidden();

    // Navigate to More hub and then Settings
    const moreTab = bottomNav.getByRole('link', { name: 'More' });
    await moreTab.click();
    await expect(page).toHaveURL(/\/more$/);
    await expect(page.getByRole('heading', { level: 1, name: 'More' })).toBeVisible();
    await expect(moreTab).toHaveAttribute('aria-current', 'page');

    await page
      .getByRole('main')
      .getByRole('link', { name: 'Settings Units, diary and training' })
      .click();
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
    await expect(moreTab).toHaveAttribute('aria-current', 'page');
  });

  test('renders sidebar at 1440x900 with sync indicator and keyboard-only navigation + ? overlay', async ({
    page,
  }) => {
    test.slow();
    await page.setViewportSize({ width: 1440, height: 900 });

    await page.goto('/today');

    const sidebar = page.getByRole('complementary', { name: 'Sidebar navigation' });
    await expect(sidebar).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Bottom navigation' })).toBeHidden();
    await expect(sidebar.getByRole('button', { name: /Sync status: Local only/i })).toBeVisible();
    await page.getByRole('main').focus();

    // Keyboard: open `?` shortcuts dialog
    await page.keyboard.press('?');
    await expect(page.getByRole('heading', { name: 'Keyboard shortcuts' })).toBeVisible({
      timeout: 10_000,
    });
    const shortcutsSwitch = page.getByRole('switch', { name: /Keyboard shortcuts/i });
    await expect(shortcutsSwitch).toBeChecked();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('heading', { name: 'Keyboard shortcuts' })).toBeHidden();

    // Keyboard: g -> s navigates to Settings, g -> t navigates back to Today
    await page.keyboard.type('gs');
    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();

    await page.keyboard.type('gt');
    await expect(page).toHaveURL(/\/today$/);
    await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible();

    // Keyboard: Command Palette via Control+k, type filter, select with keyboard
    await page.keyboard.press('Control+k');
    const paletteSearch = page.getByLabel('Search commands and actions');
    await expect(paletteSearch).toBeVisible({ timeout: 10_000 });
    await expect(paletteSearch).toBeFocused();
    await expect(paletteSearch).toBeFocused();
    await page.keyboard.type('Settings');
    await expect(page.getByRole('option', { name: /Go to Settings/i })).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/settings$/);
  });

  test('returns focus to opener on Escape and Close for Keyboard Shortcuts (button and ?)', async ({
    page,
  }) => {
    test.slow();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/today');

    const sidebar = page.getByRole('complementary', { name: 'Sidebar navigation' });
    const shortcutsBtn = sidebar.getByRole('button', { name: 'Keyboard shortcuts' });
    const addBtn = sidebar.getByRole('button', { name: /Add/ });
    const heading = page.getByRole('heading', { name: 'Keyboard shortcuts' });

    // 1. Sidebar Shortcuts button -> Escape & Close button
    await shortcutsBtn.click();
    await expect(heading).toBeVisible({ timeout: 10_000 });
    await page.keyboard.press('Escape');
    await expect(heading).toBeHidden();
    await expect(shortcutsBtn).toBeFocused();

    await shortcutsBtn.click();
    await expect(heading).toBeVisible();
    await page.getByRole('button', { name: 'Close Keyboard shortcuts' }).click();
    await expect(heading).toBeHidden();
    await expect(shortcutsBtn).toBeFocused();

    // 2. `?` from a focused button -> Escape & Close button
    await addBtn.focus();
    await expect(addBtn).toBeFocused();
    await page.keyboard.press('?');
    await expect(heading).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(heading).toBeHidden();
    await expect(addBtn).toBeFocused();

    await page.keyboard.press('?');
    await expect(heading).toBeVisible();
    await page.getByRole('button', { name: 'Close Keyboard shortcuts' }).click();
    await expect(heading).toBeHidden();
    await expect(addBtn).toBeFocused();
  });

  test('returns focus to opener on Escape and Close for Command Palette (main and button)', async ({
    page,
  }) => {
    test.slow();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/today');

    const sidebar = page.getByRole('complementary', { name: 'Sidebar navigation' });
    const addBtn = sidebar.getByRole('button', { name: /Add/ });
    const main = page.getByRole('main');
    const paletteSearch = page.getByLabel('Search commands and actions');

    // 3. Ctrl+K from <main> -> Escape & Close button
    await main.focus();
    await expect(main).toBeFocused();
    await page.keyboard.press('Control+k');
    await expect(paletteSearch).toBeVisible({ timeout: 10_000 });
    await expect(paletteSearch).toBeFocused();
    await page.keyboard.press('Escape');
    await expect(paletteSearch).toBeHidden();
    await expect(main).toBeFocused();

    await page.keyboard.press('Control+k');
    await expect(paletteSearch).toBeVisible();
    await expect(paletteSearch).toBeFocused();
    await page.getByRole('button', { name: 'Close command palette' }).click();
    await expect(paletteSearch).toBeHidden();
    await expect(main).toBeFocused();

    // 4. Ctrl+K from a focused button (with non-empty query closed on first Escape) -> Escape & Close button
    await addBtn.focus();
    await expect(addBtn).toBeFocused();
    await page.keyboard.press('Control+k');
    await expect(paletteSearch).toBeVisible();
    await expect(paletteSearch).toBeFocused();
    await page.keyboard.type('Today');
    await page.keyboard.press('Escape');
    await expect(paletteSearch).toBeHidden();
    await expect(addBtn).toBeFocused();

    await page.keyboard.press('Control+k');
    await expect(paletteSearch).toBeVisible();
    await expect(paletteSearch).toBeFocused();
    await expect(paletteSearch).toHaveValue('');
    await page.getByRole('button', { name: 'Close command palette' }).click();
    await expect(paletteSearch).toBeHidden();
    await expect(addBtn).toBeFocused();
  });

  test('keeps focus on <main> after navigating via Command Palette from a control or from <main>', async ({
    page,
  }) => {
    test.slow();
    await page.goto('/today');
    await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible();

    const main = page.getByRole('main');
    const sidebarAdd = page
      .getByRole('complementary', { name: 'Sidebar navigation' })
      .getByRole('button', { name: /Add/ });
    // Desktop projects focus the sidebar Add button; iPhone (no sidebar) focuses the first interactive control.
    const opener = (await sidebarAdd.isVisible())
      ? sidebarAdd
      : page
          .getByRole('navigation', { name: 'Bottom navigation' })
          .getByRole('link', { name: 'Today' });

    // 1. From opener control -> Ctrl+K -> "Go to Settings" -> <main> focused and stays focused after 500 ms
    await opener.focus();
    await expect(opener).toBeFocused();
    await page.keyboard.press('Control+k');
    const paletteSearch = page.getByLabel('Search commands and actions');
    await expect(paletteSearch).toBeVisible({ timeout: 10_000 });
    await expect(paletteSearch).toBeFocused();
    await page.keyboard.type('Go to Settings');
    await expect(page.getByRole('option', { name: /Go to Settings/i })).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');

    await expect(page).toHaveURL(/\/settings$/);
    await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeVisible();
    await expect(main).toBeFocused();
    await page.waitForTimeout(500);
    await expect(main).toBeFocused();

    // 2. From <main> -> Ctrl+K -> "Go to Today" -> <main> focused and stays focused after 500 ms
    await main.focus();
    await expect(main).toBeFocused();
    await page.keyboard.press('Control+k');
    await expect(paletteSearch).toBeVisible({ timeout: 10_000 });
    await expect(paletteSearch).toBeFocused();
    await page.keyboard.type('Go to Today');
    await expect(page.getByRole('option', { name: /Go to Today/i })).toBeVisible();
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');

    await expect(page).toHaveURL(/\/today$/);
    await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible();
    await expect(main).toBeFocused();
    await page.waitForTimeout(500);
    await expect(main).toBeFocused();
  });

  test('keeps React Aria pressable style sentinel as META with zero injected <style> tags', async ({
    page,
  }) => {
    test.slow();
    await page.setViewportSize({ width: 1440, height: 900 });

    for (const path of ['/today', '/more', '/settings'] as const) {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

      const sidebar = page.getByRole('complementary', { name: 'Sidebar navigation' });
      const syncBtn = sidebar.getByRole('button', { name: /Sync status:/i });
      await syncBtn.hover();
      await syncBtn.click();
      await expect(page.getByRole('dialog', { name: /Sync/i })).toBeVisible({ timeout: 10_000 });
      await page.keyboard.press('Escape');

      const sentinelState = await page.evaluate(() => {
        const pressable = document.querySelector<HTMLElement>('[data-react-aria-pressable]');
        return {
          styleCount: document.querySelectorAll('style').length,
          sentinelTagName: document.getElementById('react-aria-pressable-style')?.tagName ?? null,
          touchAction: pressable ? getComputedStyle(pressable).touchAction : null,
        };
      });
      expect(sentinelState.styleCount, `Unexpected inline <style> on ${path}`).toBe(0);
      expect(sentinelState.sentinelTagName, `Sentinel tag mismatch on ${path}`).toBe('META');
      // Chromium serializes `pan-x pan-y pinch-zoom` canonically as `manipulation`.
      expect(
        ['manipulation', 'pan-x pan-y pinch-zoom'],
        `Expected external touch-action rule on ${path}`,
      ).toContain(sentinelState.touchAction);
    }
  });

  test('pads --safe-top exactly once with and without a shell banner and on NotFound', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/today');
    await expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible();

    await page.evaluate(() => {
      document.documentElement.style.setProperty('--safe-top', '47px');
    });

    // Without a banner, the page sticky header absorbs the 47px inset once (12px + 47px = 59px),
    // and the unfocused skip link stays completely off-screen above the viewport.
    const withoutBanner = await page.evaluate(() => {
      const header = document.querySelector('main header');
      const h1 = document.querySelector('main h1');
      const skipLink = document.querySelector('.skip-link');
      if (!header || !h1 || !skipLink) throw new Error('Expected header, h1, and skip-link');
      return {
        headerPaddingTop: Number.parseFloat(getComputedStyle(header).paddingTop),
        h1Top: h1.getBoundingClientRect().top,
        skipLinkBottom: skipLink.getBoundingClientRect().bottom,
      };
    });
    expect(withoutBanner.headerPaddingTop).toBeCloseTo(59, 0);
    expect(withoutBanner.h1Top).toBeGreaterThanOrEqual(47);
    expect(withoutBanner.skipLinkBottom).toBeLessThanOrEqual(0);

    // With a non-empty .shell-banners region before <main>, the banner region absorbs the 47px inset
    // and `.shell-banners:not(:empty) + main { --safe-top: 0px; }` keeps the header at 12px.
    const withBanner = await page.evaluate(() => {
      const main = document.getElementById('main-content');
      if (!main || !main.parentElement) throw new Error('Expected #main-content');
      const region = document.createElement('div');
      region.setAttribute('data-shell-banners', '');
      region.className = 'shell-banners';
      const banner = document.createElement('div');
      banner.setAttribute('role', 'status');
      banner.setAttribute('data-ui', 'banner');
      banner.className =
        'rounded-[var(--radius-md)] border border-line-subtle border-l-4 border-l-info bg-info-soft px-4 py-3 text-[length:var(--text-sm)] text-info-text';
      banner.textContent = 'Offline mode: changes stay on this device.';
      region.appendChild(banner);
      main.parentElement.insertBefore(region, main);

      const header = main.querySelector('header');
      if (!header) throw new Error('Expected header inside main');
      return {
        bannerRegionPaddingTop: Number.parseFloat(getComputedStyle(region).paddingTop),
        bannerTop: banner.getBoundingClientRect().top,
        headerPaddingTop: Number.parseFloat(getComputedStyle(header).paddingTop),
      };
    });
    expect(withBanner.bannerRegionPaddingTop).toBeCloseTo(59, 0);
    expect(withBanner.bannerTop).toBeGreaterThanOrEqual(47);
    expect(withBanner.headerPaddingTop).toBeCloseTo(12, 0);

    // NotFound route also pads --safe-top once (48px + 47px = 95px).
    await page.goto('/does-not-exist');
    await expect(page.getByRole('heading', { level: 1, name: 'Page not found' })).toBeVisible();
    await page.evaluate(() => {
      document.documentElement.style.setProperty('--safe-top', '47px');
    });
    const notFound = await page.evaluate(() => {
      const wrap = document.querySelector('#main-content > div');
      const h1 = document.querySelector('#main-content h1');
      if (!wrap || !h1) throw new Error('Expected NotFound wrapper and heading');
      return {
        paddingTop: Number.parseFloat(getComputedStyle(wrap).paddingTop),
        h1Top: h1.getBoundingClientRect().top,
      };
    });
    expect(notFound.paddingTop).toBeCloseTo(95, 0);
    expect(notFound.h1Top).toBeGreaterThanOrEqual(47);
  });

  test('has no horizontal overflow at 320 px and 720 px (200% zoom reflow) on /today, /more, and /settings', async ({
    page,
  }) => {
    test.slow();
    for (const viewport of [
      { width: 320, height: 640 },
      { width: 720, height: 900 },
    ]) {
      await page.setViewportSize(viewport);
      for (const path of ['/today', '/more', '/settings'] as const) {
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        // Let the idle catalog load settle before the next navigation: WebKit reports a fetch that page.goto
        // cancels as a page error ("Fetch API cannot load ... due to access control checks"), as in db-sw.spec.ts.
        await page.waitForLoadState('networkidle');
        const overflow = await page.evaluate(
          () => document.documentElement.scrollWidth - window.innerWidth,
        );
        expect(
          overflow,
          `Horizontal overflow on ${path} at ${viewport.width}px`,
        ).toBeLessThanOrEqual(0);
      }
    }
  });

  test('respects prefers-reduced-motion with <= 0.01ms transition and animation durations', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.emulateMedia({ reducedMotion: 'reduce' });
    await page.goto('/today');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    const durationsMs = await page.evaluate(() => {
      const parseDurationMs = (raw: string): number[] =>
        raw.split(',').map((token) => {
          const trimmed = token.trim();
          if (trimmed.endsWith('ms')) return Number.parseFloat(trimmed.slice(0, -2)) || 0;
          if (trimmed.endsWith('s')) return (Number.parseFloat(trimmed.slice(0, -1)) || 0) * 1000;
          return 0;
        });

      const elements = Array.from(document.querySelectorAll('button, a, nav, main'));
      const violations: { tag: string; prop: string; ms: number }[] = [];
      for (const el of elements) {
        const cs = getComputedStyle(el);
        for (const ms of parseDurationMs(cs.transitionDuration)) {
          if (ms > 0.011) violations.push({ tag: el.tagName, prop: 'transitionDuration', ms });
        }
        for (const ms of parseDurationMs(cs.animationDuration)) {
          if (ms > 0.011) violations.push({ tag: el.tagName, prop: 'animationDuration', ms });
        }
      }
      return violations;
    });

    expect(durationsMs).toEqual([]);
  });

  for (const route of ['/today', '/more', '/settings', '/settings/unknown-section'] as const) {
    test(`axe clean on ${route} (dark)`, async ({ page }) => {
      test.slow();
      await page.goto(route);
      await expect(page.getByRole('main')).toBeVisible();
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expectNoAxeViolations(page);
    });
  }

  test('axe clean on /today in increased contrast (prefers-contrast: more)', async ({ page }) => {
    test.slow();
    for (const [colorScheme, expectedBg] of [
      ['light', 'rgb(255, 255, 255)'],
      ['dark', 'rgb(7, 9, 13)'],
    ] as const) {
      await page.emulateMedia({ colorScheme, contrast: 'more' });
      await page.goto('/today');
      await expect(page.getByRole('main')).toBeVisible();
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

      // Verify increased-contrast tokens actually activated (`#ffffff` Light HC, `#07090d` Dark HC).
      const canvasBg = await page.evaluate(
        () => getComputedStyle(document.documentElement).backgroundColor,
      );
      expect(canvasBg).toBe(expectedBg);
      await expectNoAxeViolations(page);
    }
  });

  // React Aria marks `#root` inert while the palette is open, so the page-level main landmark and h1 are
  // intentionally unreachable in these scans. The command list scrolls once it outgrows 50dvh, and axe exempts a
  // listbox from scrollable-region-focusable only when a `role=combobox` element controls it; React Aria's
  // Autocomplete keeps the search field a searchbox (aria-controls and aria-activedescendant, no combobox role).
  // Keyboard users reach every command from the search field, which the keyboard test below checks. Every other
  // rule still runs.
  const PALETTE_AXE_EXEMPT = [
    'landmark-one-main',
    'page-has-heading-one',
    'scrollable-region-focusable',
  ];

  test('axe clean with Command Palette open (dark)', async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/today');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.getByRole('main').focus();

    await page.keyboard.press('Control+k');
    await expect(page.getByLabel('Search commands and actions')).toBeVisible({ timeout: 10_000 });
    await expectNoAxeViolations(page, { disableRules: PALETTE_AXE_EXEMPT });
  });

  test('Command Palette reaches and reveals every command by keyboard', async ({ page }) => {
    test.slow();
    // A short viewport makes the command list (capped at 50dvh) scroll.
    await page.setViewportSize({ width: 1440, height: 420 });
    await page.goto('/today');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.getByRole('main').focus();

    await page.keyboard.press('Control+k');
    const search = page.getByLabel('Search commands and actions');
    await expect(search).toBeVisible({ timeout: 10_000 });
    await expect(search).toBeFocused();
    const list = page.getByRole('listbox', { name: 'Available commands' });
    const options = list.getByRole('option');
    const count = await options.count();
    expect(count).toBeGreaterThan(1);
    expect(
      await list.evaluate((el) => el.scrollHeight > el.clientHeight),
      'the command list should scroll at this viewport height',
    ).toBe(true);
    const last = options.last();
    await expect(last).not.toBeInViewport();
    const lastId = await last.getAttribute('id');
    expect(lastId, 'every option needs an id for aria-activedescendant').toBeTruthy();

    for (let presses = 0; presses <= count; presses += 1) {
      if ((await search.getAttribute('aria-activedescendant')) === lastId) break;
      await page.keyboard.press('ArrowDown');
    }
    await expect(search).toHaveAttribute('aria-activedescendant', lastId ?? '');
    await expect(last).toBeInViewport();
    await expectNoAxeViolations(page, { disableRules: PALETTE_AXE_EXEMPT });
  });

  test('axe clean with Keyboard Shortcuts overlay open (dark)', async ({ page }) => {
    test.slow();
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto('/today');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
    await page.getByRole('main').focus();

    await page.keyboard.press('?');
    await expect(page.getByRole('heading', { name: 'Keyboard shortcuts' })).toBeVisible({
      timeout: 10_000,
    });
    // React Aria marks `#root` inert while the modal is open, so the page-level main landmark and
    // h1 are intentionally unreachable in this scan; every other best-practice rule still runs.
    await expectNoAxeViolations(page, {
      disableRules: ['landmark-one-main', 'page-has-heading-one'],
    });
  });

  test.describe('aborted lazy SyncBadge chunks (B8)', () => {
    test.use({
      serviceWorkers: 'block',
      allowedConsoleErrors: [
        /^console\.error: Failed to load resource: .+\/assets\/(SidebarSyncBadge|TodaySyncBadge|SyncBadge)-[\w-]+\.js/,
      ],
    });

    test('keeps navigation and Today heading visible without error screen when SyncBadge chunks abort', async ({
      page,
    }) => {
      await seedRecords(page, RETURNING_USER);
      await page.route('**/SidebarSyncBadge-*.js', (route) => route.abort());
      await page.route('**/SyncBadge-*.js', (route) => route.abort());
      await page.route('**/TodaySyncBadge-*.js', (route) => route.abort());

      await page.goto('/today');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.waitForLoadState('networkidle');

      const vp = page.viewportSize();
      if ((vp?.width ?? 0) >= 1024) {
        await expect(page.getByRole('complementary', { name: 'Sidebar navigation' })).toBeVisible();
      } else {
        await expect(page.getByRole('navigation', { name: 'Bottom navigation' })).toBeVisible();
      }
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.getByText(/Something went wrong/i)).toHaveCount(0);
      await expect(page.getByText(/ran into an unexpected error/i)).toHaveCount(0);
    });
  });

  test.describe('phone Today header layout stability on lazy SyncBadge load (B8)', () => {
    test.use({ serviceWorkers: 'block' });

    test('preserves Today heading, Customize, and Quick actions boxes at 390x844 and does not fetch SidebarSyncBadge', async ({
      page,
    }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await seedRecords(page, RETURNING_USER);

      const sidebarRequests: string[] = [];
      page.on('request', (req) => {
        if (/\/assets\/SidebarSyncBadge-[\w-]+\.js/.test(req.url())) {
          sidebarRequests.push(req.url());
        }
      });

      let notifyHeld!: () => void;
      const heldPromise = new Promise<void>((resolve) => {
        notifyHeld = resolve;
      });
      let releaseBadge!: () => void;
      const releasePromise = new Promise<void>((resolve) => {
        releaseBadge = resolve;
      });

      await page.route('**/TodaySyncBadge-*.js', async (route) => {
        notifyHeld();
        await releasePromise;
        await route.continue();
      });

      // Boot imports the badge chunk before the `load` event (PERF-START preload), and WebKit holds `load` until that
      // import settles, so waiting for `load` here would wait for the chunk this test is holding.
      await page.goto('/today', { waitUntil: 'domcontentloaded' });
      await heldPromise;

      const heading = page.getByRole('heading', { level: 1 });
      const customize = page.getByRole('button', { name: 'Customize' });
      const quickActions = page.getByRole('group', { name: 'Quick actions' });

      await expect(heading).toBeVisible();
      await expect(customize).toBeVisible();
      await expect(quickActions).toBeVisible();
      await page.evaluate(
        () =>
          new Promise<void>((r) => {
            requestAnimationFrame(() => {
              requestAnimationFrame(() => {
                r();
              });
            });
          }),
      );

      const beforeHeading = await heading.boundingBox();
      const beforeCustomize = await customize.boundingBox();
      const beforeQuickActions = await quickActions.boundingBox();
      expect(beforeHeading).not.toBeNull();
      expect(beforeCustomize).not.toBeNull();
      expect(beforeQuickActions).not.toBeNull();

      releaseBadge();
      await expect(page.getByRole('button', { name: /Sync status: Local only/i })).toBeVisible();

      const afterHeading = await heading.boundingBox();
      const afterCustomize = await customize.boundingBox();
      const afterQuickActions = await quickActions.boundingBox();
      expect(afterHeading).not.toBeNull();
      expect(afterCustomize).not.toBeNull();
      expect(afterQuickActions).not.toBeNull();

      for (const [label, b, a] of [
        ['heading', beforeHeading, afterHeading],
        ['Customize', beforeCustomize, afterCustomize],
        ['Quick actions', beforeQuickActions, afterQuickActions],
      ] as const) {
        if (!b || !a) continue;
        expect(
          Math.abs(a.x - b.x),
          `${label} x (${String(b.x)} -> ${String(a.x)})`,
        ).toBeLessThanOrEqual(1);
        expect(
          Math.abs(a.y - b.y),
          `${label} y (${String(b.y)} -> ${String(a.y)})`,
        ).toBeLessThanOrEqual(1);
        expect(
          Math.abs(a.width - b.width),
          `${label} width (${String(b.width)} -> ${String(a.width)})`,
        ).toBeLessThanOrEqual(1);
        expect(
          Math.abs(a.height - b.height),
          `${label} height (${String(b.height)} -> ${String(a.height)})`,
        ).toBeLessThanOrEqual(1);
      }

      expect(sidebarRequests).toEqual([]);
    });

    test('keeps Today h1 untruncated and Customize + SyncBadge boxes fixed across sync labels at 390, 360, and 430 px, and does not fetch TodaySyncBadge at 1440 px', async ({
      page,
      context,
    }) => {
      await seedRecords(page, RETURNING_USER);

      // 1. On phone widths (390, 360, 430), measure h1 truncation and control boxes under "Local only"
      // and after transitioning the real sync status store to "Sync needs attention".
      const widths = [390, 360, 430] as const;
      type Box = { x: number; y: number; width: number; height: number };
      type Snapshot = {
        heading: Box;
        customize: Box;
        badge: Box;
        quickActions: Box;
        scrollWidth: number;
        clientWidth: number;
      };

      const measureAtWidth = async (width: number, badgeLabelRe: RegExp): Promise<Snapshot> => {
        await page.setViewportSize({ width, height: 844 });
        await page.evaluate(
          () =>
            new Promise<void>((r) => {
              requestAnimationFrame(() => {
                requestAnimationFrame(() => {
                  r();
                });
              });
            }),
        );
        const heading = page.getByRole('heading', { level: 1 });
        const customize = page.getByRole('button', { name: 'Customize', exact: true });
        const badge = page.getByRole('button', { name: badgeLabelRe });
        const quickActions = page.getByRole('group', { name: 'Quick actions' });

        await expect(heading).toBeVisible();
        await expect(customize).toBeVisible();
        await expect(badge).toBeVisible();
        await expect(quickActions).toBeVisible();

        const [hBox, cBox, bBox, qBox, dims] = await Promise.all([
          heading.boundingBox(),
          customize.boundingBox(),
          badge.boundingBox(),
          quickActions.boundingBox(),
          heading.evaluate((el) => ({
            scrollWidth: el.scrollWidth,
            clientWidth: el.clientWidth,
          })),
        ]);
        if (!hBox || !cBox || !bBox || !qBox) {
          throw new Error(`Missing bounding box at ${String(width)}px`);
        }
        return {
          heading: hBox,
          customize: cBox,
          badge: bBox,
          quickActions: qBox,
          ...dims,
        };
      };

      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto('/today');

      const localByWidth = new Map<number, Snapshot>();
      for (const width of widths) {
        const snap = await measureAtWidth(width, /Sync status: Local only/i);
        expect(
          snap.scrollWidth,
          `Local only at ${String(width)}px: h1 scrollWidth (${String(snap.scrollWidth)}) <= clientWidth (${String(snap.clientWidth)})`,
        ).toBeLessThanOrEqual(snap.clientWidth);
        expect(snap.badge.width).toBeGreaterThanOrEqual(44);
        expect(snap.badge.height).toBeGreaterThanOrEqual(44);
        localByWidth.set(width, snap);
      }

      // Transition sync status from "Local only" to "Sync needs attention" via real IndexedDB + BroadcastChannel
      // while holding the origin `castiron-sync` Web Lock so the tab reads the persisted leader status directly.
      await page.evaluate(async () => {
        await new Promise<void>((acquired) => {
          void navigator.locks.request('castiron-sync', () => {
            acquired();
            return new Promise<void>(() => {});
          });
        });
        const key = await crypto.subtle.generateKey({ name: 'AES-GCM', length: 256 }, false, [
          'encrypt',
          'decrypt',
        ]);
        await new Promise<void>((resolve, reject) => {
          const openReq = indexedDB.open('castiron');
          openReq.onerror = () => {
            reject(openReq.error ?? new Error('open failed'));
          };
          openReq.onsuccess = () => {
            const db = openReq.result;
            const tx = db.transaction(['syncState', 'keys'], 'readwrite');
            tx.objectStore('syncState').put({
              key: 'identity',
              value: {
                userId: '00000000-0000-4000-8000-000000000099',
                username: 'layout_probe',
                dekGen: 1,
                deviceName: 'iPhone',
                signedIn: true,
              },
            });
            tx.objectStore('syncState').put({
              key: 'status',
              value: {
                state: 'needsAttention',
                pending: 0,
                lastSyncAt: null,
                message:
                  'The server blocked this request for security. Reload Castiron and try again.',
              },
            });
            tx.objectStore('keys').put({
              id: 'dek',
              userId: '00000000-0000-4000-8000-000000000099',
              dekGen: 1,
              key,
              storedAt: Date.now(),
            });
            tx.oncomplete = () => {
              db.close();
              resolve();
            };
            tx.onerror = () => {
              db.close();
              reject(tx.error ?? new Error('tx failed'));
            };
          };
        });
        const ch = new BroadcastChannel('castiron-sync');
        ch.postMessage({ type: 'status', status: 'needsAttention' });
        ch.close();
      });

      await expect(
        page.getByRole('button', { name: /Sync status: Sync needs attention/i }),
      ).toBeVisible();

      for (const width of widths) {
        const before = localByWidth.get(width);
        if (!before) throw new Error(`Missing baseline for ${String(width)}px`);
        const after = await measureAtWidth(width, /Sync status: Sync needs attention/i);
        expect(
          after.scrollWidth,
          `Sync needs attention at ${String(width)}px: h1 scrollWidth (${String(after.scrollWidth)}) <= clientWidth (${String(after.clientWidth)})`,
        ).toBeLessThanOrEqual(after.clientWidth);
        expect(after.badge.width).toBeGreaterThanOrEqual(44);
        expect(after.badge.height).toBeGreaterThanOrEqual(44);

        for (const [label, b, a] of [
          ['heading', before.heading, after.heading],
          ['Customize', before.customize, after.customize],
          ['SyncBadge', before.badge, after.badge],
          ['Quick actions', before.quickActions, after.quickActions],
        ] as const) {
          expect(
            Math.abs(a.x - b.x),
            `${label} x at ${String(width)}px (${String(b.x)} -> ${String(a.x)})`,
          ).toBeLessThanOrEqual(1);
          expect(
            Math.abs(a.y - b.y),
            `${label} y at ${String(width)}px (${String(b.y)} -> ${String(a.y)})`,
          ).toBeLessThanOrEqual(1);
          expect(
            Math.abs(a.width - b.width),
            `${label} width at ${String(width)}px (${String(b.width)} -> ${String(a.width)})`,
          ).toBeLessThanOrEqual(1);
          expect(
            Math.abs(a.height - b.height),
            `${label} height at ${String(width)}px (${String(b.height)} -> ${String(a.height)})`,
          ).toBeLessThanOrEqual(1);
        }
      }

      // Opening the icon-only phone badge popover reveals the visible status label and passes WCAG 2.2 AA axe.
      await page.setViewportSize({ width: 390, height: 844 });
      await expectNoAxeViolations(page);
      await page.getByRole('button', { name: /Sync status: Sync needs attention/i }).click();
      const popover = page.getByRole('dialog', { name: 'Sync status details' });
      await expect(popover).toBeVisible();
      await expect(popover.getByText('Sync needs attention')).toBeVisible();

      // 2. On a fresh desktop page (1440x900), TodaySyncBadge chunk is never requested while SidebarSyncBadge renders.
      const desktopPage = await context.newPage();
      try {
        const desktopTodayBadgeRequests: string[] = [];
        desktopPage.on('request', (req) => {
          if (/\/assets\/TodaySyncBadge-[\w-]+\.js/.test(req.url())) {
            desktopTodayBadgeRequests.push(req.url());
          }
        });
        await desktopPage.setViewportSize({ width: 1440, height: 900 });
        await desktopPage.goto('/today');
        const sidebar = desktopPage.getByRole('complementary', { name: 'Sidebar navigation' });
        await expect(
          sidebar.getByRole('button', { name: /Sync status: Sync needs attention/i }),
        ).toBeVisible();
        expect(desktopTodayBadgeRequests).toEqual([]);
      } finally {
        await desktopPage.close();
      }
    });
  });

  test.describe('Q3F-1k ListRowContent wrapping (Q3-1-5)', () => {
    test.use({ serviceWorkers: 'block' });

    test('[Q3-1-5] /more list rows never break words mid-word at 320x568 and 390x844 with 200% text', async ({
      page,
    }) => {
      await seedRecords(page, RETURNING_USER);

      for (const vp of [
        { width: 320, height: 568 },
        { width: 390, height: 844 },
      ] as const) {
        await page.setViewportSize(vp);
        await page.goto('/more');
        await expect(page.getByRole('heading', { level: 1, name: 'More' })).toBeVisible({
          timeout: 15_000,
        });

        await page.evaluate(() => {
          document.documentElement.style.fontSize = '200%';
        });
        await page.evaluate(
          () =>
            new Promise<void>((resolve) => {
              requestAnimationFrame(() => {
                requestAnimationFrame(() => {
                  resolve();
                });
              });
            }),
        );

        const result = await page.evaluate((vpWidth) => {
          const broken: string[] = [];
          const sizeIssues: string[] = [];
          const chevronIssues: string[] = [];
          const rootPx = Number.parseFloat(getComputedStyle(document.documentElement).fontSize);
          const expectedTitlePx = rootPx; // --text-base = 1rem
          const expectedSubPx = rootPx * 0.875; // --text-sm = 0.875rem

          const rows = Array.from(
            document.querySelectorAll<HTMLElement>('main [data-ui="card"] a'),
          );
          for (const row of rows) {
            const titleEl = row.querySelector<HTMLElement>('.font-medium');
            const spans = Array.from(row.querySelectorAll<HTMLElement>('span'));
            if (titleEl) {
              const titlePx = Number.parseFloat(getComputedStyle(titleEl).fontSize);
              if (Math.abs(titlePx - expectedTitlePx) > 0.5) {
                const name = titleEl.textContent.trim();
                sizeIssues.push(
                  `title "${name}" fontSize=${titlePx.toFixed(1)}px expected ${expectedTitlePx.toFixed(1)}px`,
                );
              }
              // R-m1: at 390px with 200% text, chevron-only rows keep the chevron beside the title row.
              if (vpWidth >= 390) {
                const svgs = row.querySelectorAll<SVGElement>('svg');
                const chevron = svgs[svgs.length - 1];
                const leftBlock = titleEl.parentElement;
                if (chevron && leftBlock) {
                  const chevRect = chevron.getBoundingClientRect();
                  const textRect = leftBlock.getBoundingClientRect();
                  const inlineWithRow =
                    chevRect.left >= textRect.right - 1 &&
                    chevRect.top < textRect.bottom &&
                    chevRect.bottom > textRect.top;
                  if (!inlineWithRow) {
                    const name = titleEl.textContent.trim();
                    chevronIssues.push(
                      `"${name}" chevron wrapped: left=${chevRect.left.toFixed(1)} ` +
                        `textRight=${textRect.right.toFixed(1)} ` +
                        `top=${chevRect.top.toFixed(1)} textBottom=${textRect.bottom.toFixed(1)}`,
                    );
                  }
                }
              }
            }
            for (const span of spans) {
              if (span.getAttribute('aria-hidden') === 'true') continue;
              // Check direct text nodes inside every span in the row (titles, subtitles, trailing).
              for (const child of Array.from(span.childNodes)) {
                if (child.nodeType !== Node.TEXT_NODE) continue;
                const text = child.textContent ?? '';
                if (!text.trim()) continue;
                if (titleEl && span !== titleEl && span.className.includes('text-fg-muted')) {
                  const subPx = Number.parseFloat(getComputedStyle(span).fontSize);
                  const titlePx = Number.parseFloat(getComputedStyle(titleEl).fontSize);
                  if (subPx >= titlePx) {
                    sizeIssues.push(
                      `subtitle "${text.trim()}" (${subPx.toFixed(1)}px) >= title (${titlePx.toFixed(1)}px)`,
                    );
                  }
                  if (Math.abs(subPx - expectedSubPx) > 0.5) {
                    sizeIssues.push(
                      `subtitle "${text.trim()}" fontSize=${subPx.toFixed(1)}px ` +
                        `expected ${expectedSubPx.toFixed(1)}px`,
                    );
                  }
                }
                const wordRe = /[^\s/-]+/g;
                let match = wordRe.exec(text);
                while (match !== null) {
                  const range = document.createRange();
                  range.setStart(child, match.index);
                  range.setEnd(child, match.index + match[0].length);
                  const rects = Array.from(range.getClientRects()).filter((r) => r.width > 0);
                  const distinctLines = new Set(rects.map((r) => Math.round(r.top))).size;
                  if (distinctLines > 1) {
                    broken.push(
                      `"${match[0]}" in "${text.trim()}" split across ${String(distinctLines)} lines`,
                    );
                  }
                  match = wordRe.exec(text);
                }
              }
            }
          }
          const overflow =
            document.documentElement.scrollWidth - document.documentElement.clientWidth;
          return { rowCount: rows.length, broken, sizeIssues, chevronIssues, overflow };
        }, vp.width);

        expect(result.rowCount, `at ${String(vp.width)}px`).toBeGreaterThanOrEqual(8);
        expect(result.sizeIssues, `token font sizes at ${String(vp.width)}px (200% text)`).toEqual(
          [],
        );
        expect(
          result.chevronIssues,
          `chevron inline alignment at ${String(vp.width)}px (200% text)`,
        ).toEqual([]);
        expect(result.broken, `mid-word breaks at ${String(vp.width)}px (200% text)`).toEqual([]);
        expect(result.overflow, `horizontal overflow at ${String(vp.width)}px`).toBeLessThanOrEqual(
          1,
        );
      }
    });
  });
});

async function settle(page: import('@playwright/test').Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            resolve();
          });
        });
      }),
  );
}

test.describe('shell fixes from the Q3-1 audit (Q3F-1)', () => {
  test('[Q3-1-4] tab labels fit their tabs at 320 and 390 px with 200% text, never below 11 px', async ({
    page,
  }) => {
    await seedRecords(page, RETURNING_USER);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/progress');
    const nav = page.getByRole('navigation', { name: 'Bottom navigation' });
    await expect(nav).toBeVisible();

    for (const width of [320, 390] as const) {
      for (const zoom of ['100%', '200%'] as const) {
        const tag = `${String(width)} px / ${zoom}`;
        await page.setViewportSize({ width, height: 844 });
        await page.evaluate((z) => {
          document.documentElement.style.fontSize = z === '100%' ? '' : z;
        }, zoom);
        await settle(page);
        const tabs = await nav.evaluate((el) =>
          [...el.querySelectorAll<HTMLAnchorElement>('a')].map((a) => {
            const label = a.querySelector('span');
            const lr = label?.getBoundingClientRect();
            const ar = a.getBoundingClientRect();
            return {
              text: label?.textContent ?? '',
              fontSize: label ? Number.parseFloat(getComputedStyle(label).fontSize) : 0,
              clipped: label ? label.scrollWidth > Math.ceil(lr?.width ?? 0) + 0.5 : true,
              labelLeft: lr?.left ?? 0,
              labelRight: lr?.right ?? 0,
              linkLeft: ar.left,
              linkRight: ar.right,
            };
          }),
        );
        expect(tabs.map((t) => t.text)).toEqual(['Today', 'Food', 'Train', 'Progress', 'More']);
        for (const [i, t] of tabs.entries()) {
          expect.soft(t.fontSize, `${tag}: ${t.text} label >= 11 px`).toBeGreaterThanOrEqual(11);
          expect.soft(t.clipped, `${tag}: ${t.text} label not clipped`).toBe(false);
          expect
            .soft(t.labelLeft, `${tag}: ${t.text} label inside its tab (left)`)
            .toBeGreaterThanOrEqual(t.linkLeft - 0.5);
          expect
            .soft(t.labelRight, `${tag}: ${t.text} label inside its tab (right)`)
            .toBeLessThanOrEqual(t.linkRight + 0.5);
          const next = tabs[i + 1];
          if (next) {
            expect
              .soft(t.labelRight, `${tag}: ${t.text} label clear of ${next.text}`)
              .toBeLessThanOrEqual(next.labelLeft);
          }
        }
        if (zoom === '100%' && width === 390) {
          // Where the caption fits, it keeps its 12 px size.
          for (const t of tabs) expect.soft(t.fontSize, `${tag}: ${t.text} 12 px`).toBe(12);
        }
        // The accessible names stay the visible words.
        for (const name of ['Today', 'Food', 'Train', 'Progress', 'More']) {
          await expect(nav.getByRole('link', { name, exact: true })).toBeVisible();
        }
      }
    }
  });

  test('[Q3-1-6] the phone sync badge sits on the Today and More title rows in a 44 px slot', async ({
    page,
  }) => {
    await seedRecords(page, RETURNING_USER);
    for (const path of ['/today', '/more'] as const) {
      for (const zoom of ['100%', '200%'] as const) {
        const tag = `${path} 390 px / ${zoom}`;
        await page.setViewportSize({ width: 390, height: 844 });
        await page.goto(path);
        // NAV-A P8: on /more the phone badge is a link to Account & Sync; on /today it stays the popover button.
        const badgeRole = path === '/more' ? 'link' : 'button';
        const badge = page.locator('main header').getByRole(badgeRole, { name: /Sync status/i });
        await expect(badge).toBeVisible();
        await page.evaluate((z) => {
          document.documentElement.style.fontSize = z === '100%' ? '' : z;
        }, zoom);
        await settle(page);
        const m = await page.locator('main header').evaluate(
          (header, badgeTag) => {
            const slot = header.querySelector<HTMLElement>('[data-header-status]');
            const h1 = header.querySelector('h1');
            const sr = slot?.getBoundingClientRect();
            const hr = h1?.getBoundingClientRect();
            return {
              hasSlot: slot !== null,
              badgeInSlot: slot?.querySelector(badgeTag) !== null,
              sameRow: sr && hr ? sr.top < hr.bottom && sr.bottom > hr.top : false,
              rightOfTitle: sr && hr ? sr.left >= hr.right - 0.5 : false,
              belowTitle: sr && hr ? sr.top >= hr.bottom - 0.5 : false,
              rightAligned:
                sr && slot?.parentElement
                  ? Math.abs(slot.parentElement.getBoundingClientRect().right - sr.right) <= 1
                  : false,
              width: sr?.width ?? 0,
              height: sr?.height ?? 0,
              h1Clipped: h1 ? h1.scrollWidth > h1.clientWidth : true,
            };
          },
          badgeRole === 'link' ? 'a' : 'button',
        );
        expect.soft(m.hasSlot, `${tag}: status slot`).toBe(true);
        expect.soft(m.badgeInSlot, `${tag}: badge in the status slot`).toBe(true);
        if (zoom === '100%') {
          expect.soft(m.sameRow, `${tag}: badge on the title row`).toBe(true);
          expect.soft(m.rightOfTitle, `${tag}: badge after the title`).toBe(true);
        } else {
          // At 200% the badge stays beside the title when it fits, else moves under it; never over it.
          expect
            .soft(
              m.sameRow ? m.rightOfTitle : m.belowTitle,
              `${tag}: badge beside or under the title`,
            )
            .toBe(true);
        }
        expect.soft(m.rightAligned, `${tag}: badge at the trailing edge`).toBe(true);
        expect.soft(m.width, `${tag}: slot width >= 44`).toBeGreaterThanOrEqual(44);
        expect.soft(m.height, `${tag}: slot height >= 44`).toBeGreaterThanOrEqual(44);
        expect.soft(m.h1Clipped, `${tag}: title not clipped`).toBe(false);
      }
      await page.evaluate(() => {
        document.documentElement.style.fontSize = '';
      });
    }
  });

  test('[Q3-1-9] with a workout active, Today offers Resume workout instead of Start workout', async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await seedRecords(page, RETURNING_USER);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/today');
    const quickActions = page.getByRole('group', { name: 'Quick actions' });
    await expect(quickActions.getByRole('button', { name: 'Start workout' })).toBeVisible();

    await page.goto('/train');
    await page.getByRole('button', { name: 'Start empty workout' }).click();
    await expect(page).toHaveURL(/\/train\/workout\//);
    await page
      .getByRole('navigation', { name: 'Bottom navigation' })
      .getByRole('link', { name: 'Today', exact: true })
      .click();
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    // Q3-1-9: the quick action names what it does while a workout is active.
    await expect(quickActions.getByRole('button', { name: 'Resume workout' })).toBeVisible();
    await expect(quickActions.getByRole('button', { name: 'Start workout' })).toHaveCount(0);
  });

  test('[Q3-1-7] with a workout active, the end of Today and More clears the floating workout bar at 100% and 200% text', async ({
    page,
  }) => {
    test.setTimeout(120_000);
    await seedRecords(page, RETURNING_USER);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/train');
    await page.getByRole('button', { name: 'Start empty workout' }).click();
    await expect(page).toHaveURL(/\/train\/workout\//);
    const tabs = page.getByRole('navigation', { name: 'Bottom navigation' });
    const bar = page.getByRole('region', { name: 'Active workout and rest timer' });
    // LoadingSkeleton blocks (role="status" with no text). Real status messages carry text.
    const skeletons = page.locator('main [role="status"]').filter({ hasNotText: /\S/ });

    // Each page's real last control: Today's comes from the lazy Progress card, so wait for it
    // before scrolling, or an earlier card above the loading skeleton would be measured instead.
    const routes = [
      { tab: 'Today', last: page.getByRole('link', { name: 'Open Progress', exact: true }) },
      { tab: 'More', last: page.getByRole('link', { name: /^Diagnostics\b/ }) },
    ] as const;
    for (const zoom of ['100%', '200%'] as const) {
      for (const route of routes) {
        await tabs.getByRole('link', { name: route.tab, exact: true }).click();
        await page.evaluate((z) => {
          document.documentElement.style.fontSize = z === '100%' ? '' : z;
        }, zoom);
        await expect(bar).toBeVisible();
        await expect(route.last).toBeVisible({ timeout: 15_000 });
        // "Open Progress" shows before the Weight trend and Progress card bodies load. Their skeletons are
        // shorter than the loaded content (about 12 px on Today), so measure only once every skeleton is gone.
        await expect(skeletons).toHaveCount(0, { timeout: 15_000 });
        const tag = `${route.tab} @ ${zoom}`;
        // Scroll to the end twice: late layout (charts, fonts) can still grow the page after the first.
        for (let pass = 0; pass < 2; pass += 1) {
          await page.evaluate(() => {
            const main = document.querySelector('main');
            const scroller =
              main && main.scrollHeight > main.clientHeight ? main : document.scrollingElement;
            scroller?.scrollTo({ top: scroller.scrollHeight, behavior: 'instant' });
          });
          await settle(page);
        }
        const lastBox = await route.last.boundingBox();
        const m = await page.evaluate(() => {
          const main = document.querySelector('main');
          const visible = (el: Element): boolean => {
            const r = el.getBoundingClientRect();
            const style = getComputedStyle(el);
            return (
              r.height > 0 &&
              r.width > 0 &&
              style.visibility !== 'hidden' &&
              style.position !== 'fixed' &&
              !el.closest('.sr-only')
            );
          };
          const inMain = [...(main?.querySelectorAll('*') ?? [])].filter(visible);
          const controls = inMain.filter((el) => el.matches('a[href], button, [role="button"]'));
          const floating = document.querySelector('aside[aria-label="Active session controls"]');
          return {
            lastControlBottom: Math.max(...controls.map((el) => el.getBoundingClientRect().bottom)),
            contentBottom: Math.max(...inMain.map((el) => el.getBoundingClientRect().bottom)),
            floatingTop: floating?.getBoundingClientRect().top ?? Number.NaN,
          };
        });
        const namedBottom = lastBox ? lastBox.y + lastBox.height : Number.NaN;
        expect
          .soft(
            namedBottom,
            `${tag}: named last control bottom (${String(namedBottom)}) is the page's last control (${String(m.lastControlBottom)})`,
          )
          .toBeGreaterThanOrEqual(m.lastControlBottom - 0.5);
        expect
          .soft(
            m.lastControlBottom,
            `${tag}: last control bottom (${String(m.lastControlBottom)}) at or above the workout bar top (${String(m.floatingTop)})`,
          )
          .toBeLessThanOrEqual(m.floatingTop);
        expect
          .soft(
            m.contentBottom,
            `${tag}: last content block bottom (${String(m.contentBottom)}) at or above the workout bar top (${String(m.floatingTop)})`,
          )
          .toBeLessThanOrEqual(m.floatingTop);
      }
    }
  });

  test('[Q3-2-18] a lazy route shows a loading state while its chunk downloads, inside the shell', async ({
    page,
  }) => {
    await seedRecords(page, RETURNING_USER);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto('/today');
    await expect(page.getByRole('heading', { level: 1 })).toBeVisible();

    let release!: () => void;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(/\/assets\/MoreHub-[\w-]+\.js/, async (route) => {
      await released;
      await route.continue();
    });
    await page
      .getByRole('navigation', { name: 'Bottom navigation' })
      .getByRole('link', { name: 'More', exact: true })
      .click();
    await expect(page.getByRole('status', { name: 'Loading page' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Bottom navigation' })).toBeVisible();
    release();
    await expect(page.getByRole('heading', { level: 1, name: 'More' })).toBeVisible();
    await expect(page.getByRole('status', { name: 'Loading page' })).toHaveCount(0);
  });
});
