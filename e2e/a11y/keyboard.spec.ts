import type { Locator, Page } from '@playwright/test';
import { expect, test } from '../support/journey';
import { FIXTURE_OATS, localDay, returningSettings, seedJourney } from '../support/records';
import {
  A11Y_IDS,
  a11yTimeoutMs,
  buildLoadedA11yDataset,
  compositeOver,
  contrastRatio,
  gotoAndWaitForHeading,
  parseCssColor,
} from './helpers';

declare global {
  interface Window {
    __q4PreFocusShadows?: WeakMap<Element, string>;
  }
}

/**
 * Snapshots computed `boxShadow` for unfocused interactive controls before moving focus so
 * `expectVisibleFocus` can prove a shadow-based ring actually changed on focus (rather than
 * accepting a static card or button shadow).
 */
async function recordUnfocusedShadows(page: Page): Promise<void> {
  await page.evaluate(() => {
    const map = window.__q4PreFocusShadows ?? new WeakMap<Element, string>();
    window.__q4PreFocusShadows = map;
    const active = document.activeElement;
    const els = document.querySelectorAll<HTMLElement>(
      'button, a[href], input, select, textarea, [tabindex], label[data-set-complete], [data-ui="control"]',
    );
    for (const el of els) {
      if (el === active || (active && el.contains(active))) continue;
      map.set(el, getComputedStyle(el).boxShadow);
    }
  });
}

/**
 * Asserts that `document.activeElement` has a real visible focus indicator (WCAG 2.4.7) whose
 * colour meets ≥ 3:1 non-text contrast against its background (WCAG 1.4.11).
 *
 * Requires, on the focused element or an explicit focus wrapper (such as `label[data-set-complete]`
 * or `[data-focus-within]`), either:
 * - computed outline ≥ 1 px with non-none style and non-transparent colour, OR
 * - computed `boxShadow` that strictly changed from the same element's unfocused `boxShadow`.
 */
async function expectVisibleFocus(page: Page, contextLabel: string): Promise<void> {
  // Tailwind `transition-colors` transitions `outline-color` over `--duration-instant` (75ms)
  // from unfocused `currentColor` to `--focus-ring`; await finite focus transitions before reading.
  await page.evaluate(async () => {
    const active = document.activeElement;
    if (!(active instanceof Element) || typeof active.getAnimations !== 'function') return;
    const anims = active.getAnimations().filter((a) => {
      const dur = a.effect?.getComputedTiming().duration;
      const iters = a.effect?.getComputedTiming().iterations ?? 1;
      return typeof dur === 'number' && Number.isFinite(dur) && Number.isFinite(iters);
    });
    if (anims.length === 0) return;
    await Promise.race([
      Promise.allSettled(anims.map((a) => a.finished)),
      new Promise<void>((r) => {
        window.setTimeout(r, 300);
      }),
    ]);
  });

  const info = await page.evaluate(() => {
    const active = document.activeElement as HTMLElement | null;
    if (!active || active === document.body || active === document.documentElement) {
      return {
        tag: active?.tagName ?? 'null',
        hasIndicator: false,
        ringColor: null as string | null,
        bgColor: null as string | null,
        detail: 'body/null focused',
      };
    }

    const resolveBg = (start: HTMLElement): string => {
      let node: HTMLElement | null = start.parentElement;
      while (node) {
        const bg = getComputedStyle(node).backgroundColor;
        if (bg && bg !== 'transparent' && bg !== 'rgba(0, 0, 0, 0)') return bg;
        node = node.parentElement;
      }
      return (
        getComputedStyle(document.documentElement).backgroundColor ||
        getComputedStyle(document.body).backgroundColor
      );
    };

    const extractShadowColor = (shadow: string): string | null => {
      const m = /rgba?\([^)]+\)/i.exec(shadow);
      return m ? m[0] : null;
    };

    const candidates: HTMLElement[] = [active];
    // Explicit focus-styling wrappers (e.g. native iOS switch label[data-set-complete]:has(input:focus-visible))
    const switchLabel = active.closest<HTMLElement>('label[data-set-complete]');
    if (switchLabel && !candidates.includes(switchLabel)) candidates.push(switchLabel);
    const focusWithinHost = active.closest<HTMLElement>('[data-focus-within]');
    if (focusWithinHost && !candidates.includes(focusWithinHost)) candidates.push(focusWithinHost);

    const preMap = window.__q4PreFocusShadows;
    for (const el of candidates) {
      const style = getComputedStyle(el);
      const outlineWidth = Number.parseFloat(style.outlineWidth) || 0;
      const hasOutline =
        style.outlineStyle !== 'none' &&
        outlineWidth >= 1 &&
        style.outlineColor !== 'rgba(0, 0, 0, 0)' &&
        style.outlineColor !== 'transparent';
      if (hasOutline) {
        return {
          tag: active.tagName,
          hasIndicator: true,
          ringColor: style.outlineColor,
          bgColor: resolveBg(el),
          detail: `outline=${style.outlineStyle} ${style.outlineWidth} ${style.outlineColor}`,
        };
      }

      const preShadow = preMap?.get(el);
      const hasChangedShadow =
        style.boxShadow !== 'none' &&
        style.boxShadow !== '' &&
        preShadow !== undefined &&
        style.boxShadow !== preShadow;
      if (hasChangedShadow) {
        return {
          tag: active.tagName,
          hasIndicator: true,
          ringColor: extractShadowColor(style.boxShadow),
          bgColor: resolveBg(el),
          detail: `boxShadow changed (${preShadow} -> ${style.boxShadow})`,
        };
      }
    }

    const style = getComputedStyle(active);
    return {
      tag: active.tagName,
      hasIndicator: false,
      ringColor: null as string | null,
      bgColor: null as string | null,
      detail: `outline=${style.outlineStyle}/${style.outlineWidth}/${style.outlineColor}, shadow=${style.boxShadow}`,
    };
  });

  expect(
    info.hasIndicator,
    `Visible focus missing at ${contextLabel} (${info.tag}: ${info.detail})`,
  ).toBe(true);

  const ring = info.ringColor ? parseCssColor(info.ringColor) : null;
  const bg = info.bgColor ? parseCssColor(info.bgColor) : null;
  expect(
    ring && bg,
    `Could not parse focus ring/bg at ${contextLabel}: ` +
      `ring=${String(info.ringColor)}, bg=${String(info.bgColor)}`,
  ).toBeTruthy();
  if (ring && bg) {
    const fgComposite = ring.a < 1 ? compositeOver(ring, bg) : ring;
    const ratio = contrastRatio(fgComposite, bg);
    expect(
      ratio,
      `Focus ring contrast ${ratio.toFixed(2)}:1 < 3:1 at ${contextLabel} (${info.detail} on ${String(info.bgColor)})`,
    ).toBeGreaterThanOrEqual(3.0);
  }
}

/**
 * Asserts the currently focused element is not completely hidden behind the bottom tab bar or
 * floating active-workout / rest-timer bar (WCAG 2.4.11 Focus Not Obscured).
 */
async function expectFocusNotObscured(page: Page, contextLabel: string): Promise<void> {
  const check = await page.evaluate(() => {
    const active = document.activeElement as HTMLElement | null;
    if (!active || active === document.body) return { ok: true, reason: 'no active element' };
    const rect = active.getBoundingClientRect();
    if (rect.width === 0 && rect.height === 0) return { ok: true, reason: 'zero-size element' };

    const fixedBars = Array.from(
      document.querySelectorAll<HTMLElement>(
        'nav[aria-label="Primary"], nav[aria-label="Primary navigation"], aside[aria-label*="Active session"], aside[aria-label*="Active workout"], aside[aria-label*="rest timer"]',
      ),
    ).filter((bar) => {
      if (bar.contains(active)) return false;
      const st = getComputedStyle(bar);
      if (st.display === 'none' || st.visibility === 'hidden') return false;
      return st.position === 'fixed' || st.position === 'sticky';
    });

    for (const bar of fixedBars) {
      const bRect = bar.getBoundingClientRect();
      if (bRect.width === 0 || bRect.height === 0) continue;
      const overlapX = Math.max(
        0,
        Math.min(rect.right, bRect.right) - Math.max(rect.left, bRect.left),
      );
      const overlapY = Math.max(
        0,
        Math.min(rect.bottom, bRect.bottom) - Math.max(rect.top, bRect.top),
      );
      const activeArea = rect.width * rect.height;
      const overlapArea = overlapX * overlapY;
      // Fail if the fixed bar obscures >= 50% of the focused control.
      if (activeArea > 0 && overlapArea / activeArea >= 0.5) {
        return {
          ok: false,
          reason: `${active.tagName} (${JSON.stringify(rect)}) obscured by ${bar.tagName}[aria-label="${bar.getAttribute('aria-label') ?? ''}"] (${JSON.stringify(bRect)})`,
        };
      }
    }
    return { ok: true, reason: 'clear' };
  });
  expect(check.ok, `Focus obscured at ${contextLabel}: ${check.reason}`).toBe(true);
}

/** Tabs until `target` (or a descendant) receives focus, asserting no trap within `maxTabs`. */
async function tabToElement(
  page: Page,
  target: Locator,
  label: string,
  maxTabs = 50,
): Promise<void> {
  await expect(target).toBeVisible({ timeout: 10_000 });
  await recordUnfocusedShadows(page);
  for (let i = 0; i < maxTabs; i += 1) {
    const focused = await target.evaluate(
      (el) => el === document.activeElement || el.contains(document.activeElement),
    );
    if (focused) {
      await expectVisibleFocus(page, label);
      await expectFocusNotObscured(page, label);
      return;
    }
    await page.keyboard.press('Tab');
  }
  throw new Error(`Could not reach "${label}" within ${String(maxTabs)} Tab presses`);
}

test.describe('Q4 keyboard-only flows', () => {
  test('onboarding flow is keyboard-complete with visible focus and main focus on navigation', async ({
    page,
    browserName,
  }) => {
    test.setTimeout(a11yTimeoutMs(browserName));
    await gotoAndWaitForHeading(page, '/welcome');

    const getStarted = page.getByRole('button', { name: /Get started/i }).first();
    await tabToElement(page, getStarted, 'Welcome Get started');
    await page.keyboard.press('Enter');

    await expect(page).toHaveURL(/\/onboarding\/units/);

    // Advance through the onboarding steps via keyboard only (Skip/Continue).
    // OnboardingPage defers focus to the step h1 after Shell focuses main, so wait for h1 focus
    // before tabbing to the step button.
    for (let step = 0; step < 6; step += 1) {
      if (page.url().includes('/today')) break;
      const prevUrl = page.url();
      const stepHeading = page.locator('h1').first();
      await expect(stepHeading).toBeVisible();
      await expect(stepHeading).toBeFocused();
      const nextBtn = page
        .locator('main')
        .getByRole('button', { name: /Finish|Start using Castiron|Continue|Next|Skip/i })
        .first();
      await tabToElement(page, nextBtn, `Onboarding step ${String(step + 1)} button`, 60);
      await page.keyboard.press('Enter');
      await expect.poll(() => page.url()).not.toBe(prevUrl);
    }

    await expect(page).toHaveURL(/\/today/);
    await expect(page.locator('main')).toBeFocused();
  });

  test('food search logging and Quick Add (q) work by keyboard only with focus return', async ({
    page,
    browserName,
  }) => {
    test.setTimeout(a11yTimeoutMs(browserName));
    const today = localDay();
    await seedJourney(page, buildLoadedA11yDataset(today, { includeActiveWorkout: false }));

    // 1. Quick Add via `q` shortcut on /today (navigates to Quick Add tab on Food / Add Food)
    await gotoAndWaitForHeading(page, '/today');
    await page.keyboard.press('q');
    await expect(page).toHaveURL(/\/food\/.*tab=quick/, { timeout: 10_000 });
    const energyField = page.locator('main input[inputmode="decimal"]').first();
    await expect(energyField).toBeVisible({ timeout: 10_000 });
    await tabToElement(page, energyField, 'Quick Add energy field', 60);
    await page.keyboard.type('250');
    const quickForm = energyField.locator('xpath=ancestor::form').first();
    const addBtn = quickForm.getByRole('button', { name: /^Add\b/i }).first();
    await tabToElement(page, addBtn, 'Quick Add submit button', 20);
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-ui="toast"]').first()).toBeVisible({ timeout: 10_000 });

    // 2. Food search & log on /food/$day/add via keyboard only
    await gotoAndWaitForHeading(page, `/food/${today}/add?tab=search`);
    const searchPanel = page.getByRole('tabpanel').first();
    const searchInput = page
      .getByRole('main')
      .getByRole('searchbox', { name: /Search foods/i })
      .first();
    await tabToElement(page, searchInput, 'Add Food searchbox', 80);
    await page.keyboard.type('oats');

    // Wait for fixture oats result button inside the search tabpanel and activate by keyboard
    const resultBtn = searchPanel
      .getByRole('button', { name: new RegExp(FIXTURE_OATS.name.slice(0, 12), 'i') })
      .first();
    await expect(resultBtn).toBeVisible({ timeout: 15_000 });
    await tabToElement(page, resultBtn, 'Oats search result', 25);
    await page.keyboard.press('Enter');

    const servingForm = page.getByRole('form', { name: /Serving of/i }).first();
    const logBtn = servingForm.getByRole('button', { name: /^Add to\b|^Log\b|^Add\b/i }).first();
    await expect(logBtn).toBeVisible({ timeout: 10_000 });
    await tabToElement(page, logBtn, 'Serving picker Add button', 25);
    await page.keyboard.press('Enter');
  });

  test('workout start, set edit/complete (Space, Enter, Mod+Enter), rest timer, and 2.4.11 focus visibility', async ({
    page,
    browserName,
  }) => {
    test.setTimeout(a11yTimeoutMs(browserName));
    const today = localDay();
    await seedJourney(page, buildLoadedA11yDataset(today, { includeActiveWorkout: false }));

    // Start today's workout from /today via keyboard only (Today's Workout card "Start Upper A")
    await gotoAndWaitForHeading(page, '/today');
    const startBtn = page
      .locator('main')
      .getByRole('button', { name: /Start Upper A/i })
      .first();
    await expect(startBtn).toBeVisible({ timeout: 15_000 });
    await tabToElement(page, startBtn, 'Today Start Upper A', 80);
    await page.keyboard.press('Enter');

    // Handle optional readiness sheet (TR-10) via keyboard (Skip)
    const readinessDialog = page.getByRole('dialog', { name: /How ready do you feel/i });
    const readinessShown = await readinessDialog
      .waitFor({ state: 'visible', timeout: 5_000 })
      .then(() => true)
      .catch(() => false);
    if (readinessShown) {
      const skipBtn = readinessDialog.getByRole('button', { name: /Skip/i }).first();
      await tabToElement(page, skipBtn, 'Readiness Skip', 15);
      await page.keyboard.press('Enter');
    }

    await expect(page).toHaveURL(/\/train\/workout\//, { timeout: 15_000 });
    await page
      .locator('[data-ui="set-row"]')
      .first()
      .waitFor({ state: 'visible', timeout: 15_000 });

    // Complete Set 1 via Space on SetCompleteSwitch
    const firstSwitch = page
      .locator('[data-ui="set-row"]')
      .first()
      .locator('input[type="checkbox"]')
      .first();
    await firstSwitch.focus();
    await expectVisibleFocus(page, 'Set 1 complete switch');
    await expectFocusNotObscured(page, 'Set 1 complete switch');
    await page.keyboard.press('Space');
    await expect(firstSwitch).toBeChecked({ timeout: 10_000 });

    // Rest timer should now be visible; verify keyboard interaction (+15s, -15s, Skip)
    const restAside = page
      .locator(
        'aside[aria-label*="Active session"], aside[aria-label*="workout" i], aside[aria-label*="rest" i]',
      )
      .first();
    await expect(restAside).toBeVisible({ timeout: 10_000 });
    const plus15 = restAside.getByRole('button', { name: /\+15/i }).first();
    if (await plus15.isVisible()) {
      await plus15.focus();
      await expectVisibleFocus(page, 'Rest timer +15s');
      await page.keyboard.press('Enter');
    }

    // Add a set and edit + complete via Cmd/Ctrl+Enter on desktop input (or keypad Enter on mobile)
    const addSetBtn = page.getByRole('button', { name: /Add set/i }).first();
    await addSetBtn.focus();
    await expectVisibleFocus(page, 'Add set button');
    await expectFocusNotObscured(page, 'Add set button');
    await page.keyboard.press('Enter');

    const secondRow = page.locator('[data-ui="set-row"]').nth(1);
    await expect(secondRow).toBeVisible({ timeout: 10_000 });
    const inlineWeightInput = secondRow.locator('input[inputmode="decimal"]').first();
    if (await inlineWeightInput.isVisible()) {
      // Desktop: direct inline numeric input + Cmd/Ctrl+Enter completes set
      await inlineWeightInput.focus();
      await expectVisibleFocus(page, 'Set 2 weight input');
      await inlineWeightInput.fill('90');
      await page.keyboard.press('ControlOrMeta+Enter');
      await expect(secondRow.locator('input[type="checkbox"]').first()).toBeChecked({
        timeout: 10_000,
      });
    } else {
      // Mobile: button opens WorkoutNumberPad, keyboard digits + Done & complete
      const weightBtn = secondRow.getByRole('button', { name: /weight/i }).first();
      await weightBtn.focus();
      await expectVisibleFocus(page, 'Set 2 weight button');
      await page.keyboard.press('Enter');
      const doneBtn = page.getByRole('button', { name: /Done/i }).first();
      await expect(doneBtn).toBeVisible({ timeout: 5_000 });
      await doneBtn.focus();
      await expectVisibleFocus(page, 'Keypad Done');
      await page.keyboard.press('Enter');
    }

    // Skip rest timer via keyboard (`r` shortcut or Skip button)
    const skipRestBtn = restAside.getByRole('button', { name: /Skip/i }).first();
    if (await skipRestBtn.isVisible()) {
      await skipRestBtn.focus();
      await expectVisibleFocus(page, 'Rest timer Skip');
      await page.keyboard.press('Enter');
    }

    // Check WCAG 2.4.11 with active workout bar visible on /today
    await gotoAndWaitForHeading(page, '/today');
    const logWeightBtn = page.getByRole('button', { name: /Log weight/i }).first();
    await logWeightBtn.scrollIntoViewIfNeeded();
    await logWeightBtn.focus();
    await expectVisibleFocus(page, 'Today quick action with active workout bar');
    await expectFocusNotObscured(page, 'Today quick action with active workout bar');
  });

  test('sheets, dialogs, Command Palette, ? dialog (WCAG 2.1.4), and focus return work cleanly', async ({
    page,
    browserName,
  }) => {
    test.setTimeout(a11yTimeoutMs(browserName));
    const today = localDay();
    await seedJourney(page, buildLoadedA11yDataset(today, { includeActiveWorkout: true }));
    await gotoAndWaitForHeading(page, '/today');

    // 1. Customize Today sheet: open via keyboard, Escape returns focus to opener
    const customizeBtn = page.getByRole('button', { name: /Customize/i }).first();
    await customizeBtn.focus();
    await expectVisibleFocus(page, 'Customize Today trigger');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Tab');
    await expectVisibleFocus(page, 'Inside Customize Today sheet');
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(customizeBtn).toBeFocused({ timeout: 5_000 });

    // 2. Command Palette (`Mod+K`): open, Escape returns focus to opener (`customizeBtn`)
    await page.keyboard.press('ControlOrMeta+k');
    const palette = page.getByRole('dialog', { name: /Command palette/i });
    await expect(palette).toBeVisible();
    const paletteInput = palette.getByRole('searchbox').first();
    await expect(paletteInput).toBeFocused({ timeout: 5_000 });
    await page.keyboard.press('Escape');
    await expect(palette).toBeHidden();
    await expect(customizeBtn).toBeFocused({ timeout: 5_000 });

    // 4. `?` Keyboard Shortcuts dialog + WCAG 2.1.4 switch
    await page.keyboard.press('?');
    const shortcutsDialog = page.getByRole('dialog', { name: /Keyboard shortcuts/i });
    await expect(shortcutsDialog).toBeVisible();
    const shortcutsSwitch = shortcutsDialog.getByRole('switch', { name: /Keyboard shortcuts/i });
    await expect(shortcutsSwitch).toBeChecked();

    // Disable single-key shortcuts via Space
    await shortcutsSwitch.focus();
    await expectVisibleFocus(page, 'Keyboard shortcuts switch');
    await page.keyboard.press('Space');
    await expect(shortcutsSwitch).not.toBeChecked();
    await page.keyboard.press('Escape');
    await expect(shortcutsDialog).toBeHidden();

    // Verify single-key shortcuts (`q`, `?`, `g f`) do NOT fire while disabled
    await page.keyboard.press('q');
    await expect(page).toHaveURL(/\/today/);
    await page.keyboard.press('?');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await page.keyboard.type('gf');
    await expect(page).toHaveURL(/\/today/);

    // Verify modifier shortcut (`Mod+K`) STILL works while single-key shortcuts are off (ia.md §5)
    await page.keyboard.press('ControlOrMeta+k');
    await expect(palette).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(palette).toBeHidden();

    // Re-enable single-key shortcuts from Settings -> General via Command Palette (client-side nav focuses <main>)
    await page.keyboard.press('ControlOrMeta+k');
    await expect(palette).toBeVisible();
    await page.keyboard.type('Settings');
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/settings/, { timeout: 10_000 });
    await expect(page.locator('main')).toBeFocused({ timeout: 10_000 });

    await gotoAndWaitForHeading(page, '/settings/general');
    const settingsShortcutsSwitch = page.getByRole('switch', { name: /Keyboard shortcuts/i });
    await settingsShortcutsSwitch.focus();
    await page.keyboard.press('Space');
    await expect(settingsShortcutsSwitch).toBeChecked();

    // Verify `g`-chords stay suppressed while focus is on an `<input role="switch">` (ia.md §5)
    await page.keyboard.type('gf');
    await expect(page).toHaveURL(/\/settings\/general/);

    // 5. Move focus out of the input so `g f` fires and focuses <main>, then test Diary Micronutrients sheet
    await page.locator('main').focus();
    await page.keyboard.type('gf');
    await expect(page).toHaveURL(/\/food\//, { timeout: 10_000 });
    await expect(page.locator('main')).toBeFocused({ timeout: 10_000 });
    const microsBtn = page
      .locator('main')
      .getByRole('button', { name: /Micronutrients/i })
      .first();
    await microsBtn.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(microsBtn).toBeFocused({ timeout: 5_000 });

    // 6. Active workout Plate Calculator / Rest preset sheet Escape + focus return
    await gotoAndWaitForHeading(page, `/train/workout/${A11Y_IDS.activeWorkout}`);
    const sheetTrigger = page
      .locator('main')
      .getByRole('button', { name: /Plates|Plate calculator|Add exercise/i })
      .first();
    await expect(sheetTrigger).toBeVisible({ timeout: 15_000 });
    await sheetTrigger.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible({ timeout: 10_000 });
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden({ timeout: 10_000 });
    await expect(sheetTrigger).toBeFocused({ timeout: 5_000 });
  });

  // Q4-BUG-3: On WebKit, SyncBadgePopover (`ui/SyncBadge.tsx`) unmounts immediately when `isOpen`
  // flips to false on Escape without calling `useRestoreFocus`, dropping focus to `<body>`
  // (Chromium returns focus to the SyncBadge trigger; owner: U1).
  test.fixme('Q4-BUG-3: SyncBadge popover returns focus to SyncBadge trigger on Escape in WebKit', async ({
    page,
  }) => {
    await seedJourney(page, buildLoadedA11yDataset(localDay(), { includeActiveWorkout: false }));
    await gotoAndWaitForHeading(page, '/today');
    const syncBtn = page.getByRole('button', { name: /Sync status:/i }).first();
    await syncBtn.focus();
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible();
    await page.keyboard.press('Escape');
    await expect(page.getByRole('dialog')).toBeHidden();
    await expect(syncBtn).toBeFocused({ timeout: 5_000 });
  });

  test('sign-up flow (/account/signup) is keyboard-navigable with no trap and suppresses single-key shortcuts in inputs', async ({
    page,
    browserName,
  }) => {
    test.setTimeout(a11yTimeoutMs(browserName));
    await seedJourney(page, { settings: [returningSettings()] });
    await gotoAndWaitForHeading(page, '/account');
    const createBtn = page
      .locator('main')
      .getByRole('button', { name: /Create encrypted account/i })
      .first();
    await tabToElement(page, createBtn, 'Account Create encrypted account button', 40);
    await page.keyboard.press('Enter');
    await expect(page).toHaveURL(/\/account\/signup/, { timeout: 10_000 });
    await expect(page.locator('main')).toBeFocused({ timeout: 10_000 });

    const usernameInput = page.getByLabel(/Username/i).first();
    await tabToElement(page, usernameInput, 'Signup username field', 30);
    // Typing `q` and `?` inside an input must insert text, never trigger global shortcuts (ia.md §5)
    await page.keyboard.type('q?tester');
    await expect(page.getByRole('dialog')).toHaveCount(0);
    await expect(usernameInput).toHaveValue('q?tester');

    // Tab forward through passphrase controls and verify no keyboard trap (WCAG 2.1.2)
    await recordUnfocusedShadows(page);
    const visited = new Set<string>();
    for (let i = 0; i < 6; i += 1) {
      await page.keyboard.press('Tab');
      const sig = await page.evaluate(() => {
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body || el === document.documentElement) return 'BODY';
        return `${el.tagName}:${el.getAttribute('name') ?? ''}:${el.textContent.trim().slice(0, 20)}`;
      });
      if (sig === 'BODY') break; // Reached end of document without trapping focus
      await expectVisibleFocus(page, `Signup Tab step ${String(i + 1)}`);
      visited.add(sig);
    }
    expect(
      visited.size,
      'Tabbing across /account/signup should advance through multiple controls',
    ).toBeGreaterThanOrEqual(3);
  });
});
