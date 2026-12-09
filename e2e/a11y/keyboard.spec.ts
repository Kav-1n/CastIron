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

interface PreFocusStyle {
  readonly boxShadow: string;
  readonly outlineStyle: string;
  readonly outlineWidth: string;
  readonly outlineColor: string;
}

declare global {
  interface Window {
    __q4PreFocusStyles?: WeakMap<Element, PreFocusStyle>;
  }
}

/**
 * Snapshots computed `boxShadow` and `outline-{style,width,color}` for unfocused interactive
 * controls before moving focus so `expectVisibleFocus` can prove an outline or shadow ring
 * actually changed on focus (rather than accepting a static border, outline, or card shadow).
 */
async function recordUnfocusedShadows(page: Page): Promise<void> {
  await page.evaluate(() => {
    const map = window.__q4PreFocusStyles ?? new WeakMap<Element, PreFocusStyle>();
    window.__q4PreFocusStyles = map;
    const active = document.activeElement;
    const els = document.querySelectorAll<HTMLElement>(
      [
        'button',
        'a[href]',
        'input',
        'select',
        'textarea',
        '[tabindex]',
        '[role="switch"]',
        '[role="button"]',
        'label[data-set-complete]',
        '[data-focus-within]',
        '[data-ui="control"]',
      ].join(', '),
    );
    for (const el of els) {
      if (el === active || (active && el.contains(active))) continue;
      const st = getComputedStyle(el);
      map.set(el, {
        boxShadow: st.boxShadow,
        outlineStyle: st.outlineStyle,
        outlineWidth: st.outlineWidth,
        outlineColor: st.outlineColor,
      });
    }
  });
}

type ParsedColor = NonNullable<ReturnType<typeof parseCssColor>>;

/** Splits a CSS `box-shadow` value into top-level layers without splitting commas inside `rgb(...)`. */
function splitBoxShadowLayers(shadow: string): string[] {
  if (!shadow || shadow === 'none') return [];
  const layers: string[] = [];
  let depth = 0;
  let start = 0;
  for (let i = 0; i < shadow.length; i += 1) {
    const ch = shadow[i];
    if (ch === '(') depth += 1;
    else if (ch === ')') depth = Math.max(0, depth - 1);
    else if (ch === ',' && depth === 0) {
      const piece = shadow.slice(start, i).trim();
      if (piece) layers.push(piece);
      start = i + 1;
    }
  }
  const tail = shadow.slice(start).trim();
  if (tail) layers.push(tail);
  return layers;
}

function normalizeShadowLayer(layer: string): string {
  return layer.replace(/\s+/g, ' ').trim();
}

/**
 * Picks the best-contrast focus-ring layer from a changed `box-shadow`, ignoring inset layers,
 * transparent colours, zero-blur/zero-spread layers, and layers already present before focus.
 */
function pickBestFocusShadowLayer(
  shadow: string,
  preShadow: string,
  bg: ParsedColor,
): { readonly layer: string; readonly color: string; readonly ratio: number } | null {
  const preLayers = new Set(splitBoxShadowLayers(preShadow).map(normalizeShadowLayer));
  let best: { readonly layer: string; readonly color: string; readonly ratio: number } | null =
    null;
  for (const rawLayer of splitBoxShadowLayers(shadow)) {
    const layer = normalizeShadowLayer(rawLayer);
    if (preLayers.has(layer)) continue;
    if (/\binset\b/i.test(layer)) continue;
    const colorMatch = /rgba?\([^)]+\)/i.exec(layer);
    if (!colorMatch) continue;
    const colorStr = colorMatch[0];
    const parsed = parseCssColor(colorStr);
    if (!parsed || parsed.a <= 0) continue;
    const lengths = layer
      .replace(colorStr, ' ')
      .trim()
      .split(/\s+/)
      .filter((tok) => /^-?(?:\d+\.?\d*|\.\d+)(?:px|rem|em)?$/i.test(tok));
    const blur = lengths[2] !== undefined ? Number.parseFloat(lengths[2]) : 0;
    const spread = lengths[3] !== undefined ? Number.parseFloat(lengths[3]) : 0;
    if (blur <= 0 && spread <= 0) continue;
    const fg = parsed.a < 1 ? compositeOver(parsed, bg) : parsed;
    const ratio = contrastRatio(fg, bg);
    if (!best || ratio > best.ratio) {
      best = { layer, color: colorStr, ratio };
    }
  }
  return best;
}

/**
 * Awaits finite CSS transitions/animations on the active element and explicit focus wrappers
 * (matching `support/test.ts`'s `settleAnimations` K58 budget of 2 s) plus one animation frame
 * so WebKit flushes the settled `outline-color` / `box-shadow` under heavy load.
 */
async function settleActiveTransitions(page: Page, maxMs = 2_000): Promise<void> {
  await page.evaluate(async (budgetMs) => {
    const deadline = performance.now() + budgetMs;
    const collectPending = (): Animation[] => {
      const active = document.activeElement;
      if (!(active instanceof Element)) return [];
      const els: Element[] = [active];
      const sw = active.closest('label[data-set-complete]');
      if (sw && !els.includes(sw)) els.push(sw);
      const fw = active.closest('[data-focus-within]');
      if (fw && !els.includes(fw)) els.push(fw);
      const out: Animation[] = [];
      for (const el of els) {
        if (typeof el.getAnimations !== 'function') continue;
        for (const a of el.getAnimations()) {
          if (a.playState !== 'running' && !a.pending) continue;
          const endTime = a.effect?.getComputedTiming().endTime;
          if (typeof endTime === 'number' && Number.isFinite(endTime)) out.push(a);
        }
      }
      return out;
    };
    let pending = collectPending();
    while (pending.length > 0) {
      const remaining = deadline - performance.now();
      if (remaining <= 0) break;
      let timer = 0;
      const timeout = new Promise<void>((resolve) => {
        timer = window.setTimeout(resolve, remaining);
      });
      await Promise.race([Promise.allSettled(pending.map((a) => a.finished)), timeout]);
      window.clearTimeout(timer);
      pending = collectPending();
    }
    await new Promise<void>((resolve) => {
      requestAnimationFrame(() => {
        resolve();
      });
    });
  }, maxMs);
}

/**
 * Asserts that `document.activeElement` has a real visible focus indicator (WCAG 2.4.7) whose
 * colour meets ≥ 3:1 non-text contrast against its background (WCAG 1.4.11).
 *
 * Requires, on the focused element or an explicit focus wrapper (such as `label[data-set-complete]`
 * or `[data-focus-within]`), either:
 * - computed outline ≥ 1 px with non-none style and non-transparent colour, OR
 * - computed `boxShadow` containing a new, non-inset, non-transparent layer with positive blur or
 *   spread that was not present before focus.
 */
async function expectVisibleFocus(page: Page, contextLabel: string): Promise<void> {
  // Tailwind `transition-colors` transitions `outline-color` over `--duration-instant` (75 ms)
  // from unfocused `currentColor` to `--focus-ring`; await finite focus transitions before reading.
  await settleActiveTransitions(page);

  const info = await page.evaluate(() => {
    const active = document.activeElement as HTMLElement | null;
    if (!active || active === document.body || active === document.documentElement) {
      return {
        tag: active?.tagName ?? 'null',
        candidates: [] as Array<{
          outlineStyle: string;
          outlineWidth: string;
          outlineColor: string;
          boxShadow: string;
          preStyle: PreFocusStyle | null;
          bgColor: string;
        }>,
        fallbackDetail: 'body/null focused',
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

    const isVisuallyRendered = (el: HTMLElement): boolean => {
      const rect = el.getBoundingClientRect();
      if (rect.width < 2 || rect.height < 2) return false;
      let node: HTMLElement | null = el;
      while (node) {
        const st = getComputedStyle(node);
        if (
          st.display === 'none' ||
          st.visibility === 'hidden' ||
          Number.parseFloat(st.opacity) === 0
        ) {
          return false;
        }
        node = node.parentElement;
      }
      return true;
    };

    const candidateEls: HTMLElement[] = [active];
    // Explicit focus-styling wrappers (e.g. native iOS switch label[data-set-complete]:has(input:focus-visible))
    const switchLabel = active.closest<HTMLElement>('label[data-set-complete]');
    if (switchLabel && !candidateEls.includes(switchLabel)) candidateEls.push(switchLabel);
    const focusWithinHost = active.closest<HTMLElement>('[data-focus-within]');
    if (focusWithinHost && !candidateEls.includes(focusWithinHost))
      candidateEls.push(focusWithinHost);

    const preMap = window.__q4PreFocusStyles;
    // Skip invisible candidates (e.g. opacity-0 overlaid checkbox inside SetCompleteSwitch) so a
    // hidden input's global outline cannot mask a missing/static outline on its visible wrapper.
    const candidates = candidateEls.filter(isVisuallyRendered).map((el) => {
      const style = getComputedStyle(el);
      return {
        outlineStyle: style.outlineStyle,
        outlineWidth: style.outlineWidth,
        outlineColor: style.outlineColor,
        boxShadow: style.boxShadow,
        preStyle: preMap?.get(el) ?? null,
        bgColor: resolveBg(el),
      };
    });

    const activeStyle = getComputedStyle(active);
    const outSummary = `${activeStyle.outlineStyle}/${activeStyle.outlineWidth}/${activeStyle.outlineColor}`;
    return {
      tag: active.tagName,
      candidates,
      fallbackDetail: `outline=${outSummary}, shadow=${activeStyle.boxShadow}`,
    };
  });

  let matched: {
    readonly ringColor: string;
    readonly bgColor: string;
    readonly detail: string;
  } | null = null;

  for (const c of info.candidates) {
    const outlineWidth = Number.parseFloat(c.outlineWidth) || 0;
    const outlineChanged =
      c.preStyle !== null &&
      (c.outlineStyle !== c.preStyle.outlineStyle ||
        c.outlineWidth !== c.preStyle.outlineWidth ||
        c.outlineColor !== c.preStyle.outlineColor);
    const hasOutline =
      outlineChanged &&
      c.outlineStyle !== 'none' &&
      outlineWidth >= 1 &&
      c.outlineColor !== 'rgba(0, 0, 0, 0)' &&
      c.outlineColor !== 'transparent';
    if (hasOutline) {
      matched = {
        ringColor: c.outlineColor,
        bgColor: c.bgColor,
        detail: `outline=${c.outlineStyle} ${c.outlineWidth} ${c.outlineColor}`,
      };
      break;
    }

    const preShadow = c.preStyle?.boxShadow ?? null;
    if (
      c.boxShadow !== 'none' &&
      c.boxShadow !== '' &&
      preShadow !== null &&
      c.boxShadow !== preShadow
    ) {
      const bg = parseCssColor(c.bgColor);
      const picked = bg ? pickBestFocusShadowLayer(c.boxShadow, preShadow, bg) : null;
      if (picked) {
        matched = {
          ringColor: picked.color,
          bgColor: c.bgColor,
          detail: `boxShadow layer "${picked.layer}" (from ${preShadow})`,
        };
        break;
      }
    }
  }

  expect(
    matched !== null,
    `Visible focus missing at ${contextLabel} (${info.tag}: ${info.fallbackDetail})`,
  ).toBe(true);

  if (!matched) return;
  const ring = parseCssColor(matched.ringColor);
  const bg = parseCssColor(matched.bgColor);
  expect(
    ring && bg,
    `Could not parse focus ring/bg at ${contextLabel}: ` +
      `ring=${matched.ringColor}, bg=${matched.bgColor}`,
  ).toBeTruthy();
  if (ring && bg) {
    const fgComposite = ring.a < 1 ? compositeOver(ring, bg) : ring;
    const ratio = contrastRatio(fgComposite, bg);
    expect(
      ratio,
      `Focus ring contrast ${ratio.toFixed(2)}:1 < 3:1 at ${contextLabel} (${matched.detail} on ${matched.bgColor})`,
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
        [
          'nav[aria-label="Primary"]',
          'nav[aria-label="Primary navigation"]',
          'aside[aria-label*="Active session"]',
          'aside[aria-label*="Active workout"]',
          'aside[aria-label*="rest timer"]',
        ].join(', '),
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
        const barLabel = bar.getAttribute('aria-label') ?? '';
        return {
          ok: false,
          reason:
            `${active.tagName} (${JSON.stringify(rect)}) obscured by ` +
            `${bar.tagName}[aria-label="${barLabel}"] (${JSON.stringify(bRect)})`,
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
  const alreadyFocused = await target.evaluate(
    (el) => el === document.activeElement || el.contains(document.activeElement),
  );
  if (alreadyFocused) {
    // Move focus off an auto-focused target so `recordUnfocusedShadows` captures its unfocused
    // `boxShadow`, then let the Tab loop below return keyboard focus (`:focus-visible`) to it.
    await page.keyboard.press('Shift+Tab');
    const stillFocused = await target.evaluate(
      (el) => el === document.activeElement || el.contains(document.activeElement),
    );
    if (stillFocused) {
      await target.evaluate((el) => {
        if (
          document.activeElement instanceof HTMLElement &&
          (el === document.activeElement || el.contains(document.activeElement))
        ) {
          document.activeElement.blur();
        }
      });
    }
    await target.evaluate(async (el) => {
      if (typeof el.getAnimations === 'function') {
        const anims = el.getAnimations().filter((a) => {
          const endTime = a.effect?.getComputedTiming().endTime;
          return (
            (a.playState === 'running' || a.pending) &&
            typeof endTime === 'number' &&
            Number.isFinite(endTime)
          );
        });
        if (anims.length > 0) {
          await Promise.race([
            Promise.allSettled(anims.map((a) => a.finished)),
            new Promise<void>((r) => {
              window.setTimeout(r, 500);
            }),
          ]);
        }
      }
      await new Promise<void>((r) => {
        requestAnimationFrame(() => {
          r();
        });
      });
    });
  }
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
    // Count seeded oats diary rows on today's diary first so the end assertion proves +1 new entry.
    const oatsPrefix = new RegExp(FIXTURE_OATS.name.slice(0, 12), 'i');
    await gotoAndWaitForHeading(page, `/food/${today}`);
    const oatsRows = page.locator('main li[data-entry-row]').filter({ hasText: oatsPrefix });
    await expect(oatsRows.first()).toBeVisible({ timeout: 10_000 });
    const oatsCountBefore = await oatsRows.count();

    await gotoAndWaitForHeading(page, `/food/${today}/add?tab=search`);
    const searchPanel = page.getByRole('tabpanel').first();
    const searchInput = page
      .getByRole('main')
      .getByRole('searchbox', { name: /Search foods/i })
      .first();
    await tabToElement(page, searchInput, 'Add Food searchbox', 80);
    await page.keyboard.type('oats');

    // Wait for fixture oats result button inside the search tabpanel and activate by keyboard
    const resultBtn = searchPanel.getByRole('button', { name: oatsPrefix }).first();
    await expect(resultBtn).toBeVisible({ timeout: 15_000 });
    await tabToElement(page, resultBtn, 'Oats search result', 25);
    await page.keyboard.press('Enter');

    const servingForm = page.getByRole('form', { name: /Serving of/i }).first();
    const logBtn = servingForm.getByRole('button', { name: /^Add to\b|^Log\b|^Add\b/i }).first();
    await expect(logBtn).toBeVisible({ timeout: 10_000 });
    await tabToElement(page, logBtn, 'Serving picker Add button', 25);
    await page.keyboard.press('Enter');
    const loggedToast = page.locator('[data-ui="toast"]').filter({ hasText: oatsPrefix }).first();
    await expect(loggedToast).toBeVisible({ timeout: 10_000 });
    await expect(loggedToast).toContainText(/Added|Logged/i);
    await gotoAndWaitForHeading(page, `/food/${today}`);
    await expect(oatsRows).toHaveCount(oatsCountBefore + 1, { timeout: 10_000 });
  });

  test('workout start, set edit/complete (Space, Enter, Mod+Enter), rest timer, and 2.4.11 focus visibility', async ({
    page,
    browserName,
  }, testInfo) => {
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
    await recordUnfocusedShadows(page);
    await firstSwitch.focus();
    await expectVisibleFocus(page, 'Set 1 complete switch');
    await expectFocusNotObscured(page, 'Set 1 complete switch');
    await page.keyboard.press('Space');
    await expect(firstSwitch).toBeChecked({ timeout: 10_000 });

    // Rest timer must now be visible; verify keyboard interaction (+15s)
    const restAside = page
      .locator(
        'aside[aria-label*="Active session"], aside[aria-label*="workout" i], aside[aria-label*="rest" i]',
      )
      .first();
    await expect(restAside).toBeVisible({ timeout: 10_000 });
    const plus15 = restAside.getByRole('button', { name: /\+15/i }).first();
    await expect(plus15).toBeVisible({ timeout: 10_000 });
    await recordUnfocusedShadows(page);
    await plus15.focus();
    await expectVisibleFocus(page, 'Rest timer +15s');
    await page.keyboard.press('Enter');

    // Add a set and edit + complete via Cmd/Ctrl+Enter on desktop or WorkoutNumberPad on phone
    const addSetBtn = page.getByRole('button', { name: /Add set/i }).first();
    await recordUnfocusedShadows(page);
    await addSetBtn.focus();
    await expectVisibleFocus(page, 'Add set button');
    await expectFocusNotObscured(page, 'Add set button');
    await page.keyboard.press('Enter');

    const secondRow = page.locator('[data-ui="set-row"]').nth(1);
    await expect(secondRow).toBeVisible({ timeout: 10_000 });
    const isPhone = testInfo.project.name === 'iphone-webkit';
    if (!isPhone) {
      // Desktop: direct inline numeric input + Cmd/Ctrl+Enter completes set
      const inlineWeightInput = secondRow.locator('input[inputmode="decimal"]').first();
      await expect(inlineWeightInput).toBeVisible({ timeout: 10_000 });
      await recordUnfocusedShadows(page);
      await inlineWeightInput.focus();
      await expectVisibleFocus(page, 'Set 2 weight input');
      await inlineWeightInput.fill('90');
      await page.keyboard.press('ControlOrMeta+Enter');
      await expect(secondRow.locator('input[type="checkbox"]').first()).toBeChecked({
        timeout: 10_000,
      });
      await expect(inlineWeightInput).toHaveValue('90');
    } else {
      // Phone: button opens WorkoutNumberPad; clear, type digits 9 + 0, and activate Done & ✓
      const weightBtn = secondRow.getByRole('button', { name: /weight/i }).first();
      await expect(weightBtn).toBeVisible({ timeout: 10_000 });
      await recordUnfocusedShadows(page);
      await weightBtn.focus();
      await expectVisibleFocus(page, 'Set 2 weight button');
      await page.keyboard.press('Enter');
      const keypad = page.getByRole('group', { name: /Set value keypad/i });
      await expect(keypad).toBeVisible({ timeout: 5_000 });
      const backspaceBtn = keypad.getByRole('button', { name: 'Backspace', exact: true });
      for (let k = 0; k < 5; k += 1) {
        const summaryText =
          (await keypad.locator('[data-ui="keypad-summary"]').textContent()) ?? '';
        if (summaryText.includes('—')) break;
        await backspaceBtn.focus();
        await page.keyboard.press('Enter');
      }
      for (const digit of ['9', '0']) {
        const keyBtn = keypad.getByRole('button', { name: digit, exact: true });
        await recordUnfocusedShadows(page);
        await keyBtn.focus();
        await expectVisibleFocus(page, `Keypad digit ${digit}`);
        await page.keyboard.press('Enter');
      }
      await expect(keypad.locator('[data-ui="keypad-summary"] strong')).toHaveText(/^\s*90\s*$/);
      const doneBtn = keypad.getByRole('button', { name: /Done/i }).first();
      await expect(doneBtn).toBeVisible({ timeout: 5_000 });
      await recordUnfocusedShadows(page);
      await doneBtn.focus();
      await expectVisibleFocus(page, 'Keypad Done');
      await page.keyboard.press('Enter');
      await expect(secondRow.locator('input[type="checkbox"]').first()).toBeChecked({
        timeout: 10_000,
      });
      await expect(weightBtn).toHaveText(/^\s*90(\s|$)/);
    }

    // Skip rest timer via keyboard (Skip button must be visible while rest timer is running)
    const skipRestBtn = restAside.getByRole('button', { name: /Skip/i }).first();
    await expect(skipRestBtn).toBeVisible({ timeout: 10_000 });
    await recordUnfocusedShadows(page);
    await skipRestBtn.focus();
    await expectVisibleFocus(page, 'Rest timer Skip');
    await page.keyboard.press('Enter');

    // Check WCAG 2.4.11 with active workout bar visible on /today
    await gotoAndWaitForHeading(page, '/today');
    const logWeightBtn = page.getByRole('button', { name: /Log weight/i }).first();
    await logWeightBtn.scrollIntoViewIfNeeded();
    await recordUnfocusedShadows(page);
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
    await recordUnfocusedShadows(page);
    await customizeBtn.focus();
    await expectVisibleFocus(page, 'Customize Today trigger');
    await page.keyboard.press('Enter');
    await expect(page.getByRole('dialog')).toBeVisible();
    await recordUnfocusedShadows(page);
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

    // 3. `?` Keyboard Shortcuts dialog + WCAG 2.1.4 switch
    await page.keyboard.press('?');
    const shortcutsDialog = page.getByRole('dialog', { name: /Keyboard shortcuts/i });
    await expect(shortcutsDialog).toBeVisible();
    const shortcutsSwitch = shortcutsDialog.getByRole('switch', { name: /Keyboard shortcuts/i });
    await expect(shortcutsSwitch).toBeChecked();

    // Disable single-key shortcuts via Space
    await recordUnfocusedShadows(page);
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

    // 4. Move focus out of the input so `g f` fires and focuses <main>, then test Diary Micronutrients sheet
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

    // 5. Active workout Plate Calculator / Rest preset sheet Escape + focus return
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
