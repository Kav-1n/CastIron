import { expect, expectNoAxeViolations, test } from './support/test';

test.describe('app shell (PL-6, PL-7, TD-3)', () => {
  test('renders bottom tab bar at 390x844 and navigates Today -> More -> Settings with More tab active', async ({
    page,
  }) => {
    await page.setViewportSize({ width: 390, height: 844 });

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
      .getByRole('link', { name: /Settings/i })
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
    await page.keyboard.press('Escape');
    await expect(paletteSearch).toBeHidden();
    await expect(main).toBeFocused();

    await page.keyboard.press('Control+k');
    await expect(paletteSearch).toBeVisible();
    await page.getByRole('button', { name: 'Close command palette' }).click();
    await expect(paletteSearch).toBeHidden();
    await expect(main).toBeFocused();

    // 4. Ctrl+K from a focused button (with non-empty query closed on first Escape) -> Escape & Close button
    await addBtn.focus();
    await expect(addBtn).toBeFocused();
    await page.keyboard.press('Control+k');
    await expect(paletteSearch).toBeVisible();
    await page.keyboard.type('Today');
    await page.keyboard.press('Escape');
    await expect(paletteSearch).toBeHidden();
    await expect(addBtn).toBeFocused();

    await page.keyboard.press('Control+k');
    await expect(paletteSearch).toBeVisible();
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

  test('persists manual theme via theme-init.js without CSP violations', async ({ page }) => {
    await page.goto('/today');

    await page.evaluate(() => {
      window.localStorage.setItem('castiron.theme', 'dark');
    });
    await page.reload();
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('dark');

    await page.evaluate(() => {
      window.localStorage.setItem('castiron.theme', 'light');
    });
    await page.reload();
    expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('light');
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

  for (const colorScheme of ['light', 'dark'] as const) {
    for (const route of ['/today', '/more', '/settings', '/settings/unknown-section'] as const) {
      test(`axe clean on ${route} (${colorScheme})`, async ({ page }) => {
        test.slow();
        await page.emulateMedia({ colorScheme });
        await page.goto(route);
        await expect(page.getByRole('main')).toBeVisible();
        await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
        await expectNoAxeViolations(page);
      });
    }

    test(`axe clean with Command Palette open (${colorScheme})`, async ({ page }) => {
      test.slow();
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.emulateMedia({ colorScheme });
      await page.goto('/today');
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await page.getByRole('main').focus();

      await page.keyboard.press('Control+k');
      await expect(page.getByLabel('Search commands and actions')).toBeVisible({ timeout: 10_000 });
      // React Aria marks `#root` inert while the modal is open, so the page-level main landmark and
      // h1 are intentionally unreachable in this scan; every other best-practice rule still runs.
      await expectNoAxeViolations(page, {
        disableRules: ['landmark-one-main', 'page-has-heading-one'],
      });
    });

    test(`axe clean with Keyboard Shortcuts overlay open (${colorScheme})`, async ({ page }) => {
      test.slow();
      await page.setViewportSize({ width: 1440, height: 900 });
      await page.emulateMedia({ colorScheme });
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
  }
});
