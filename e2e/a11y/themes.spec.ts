import { execFileSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { expect, test } from '../support/journey';
import { localDay, seedJourney } from '../support/records';
import {
  A11Y_IDS,
  a11yTimeoutMs,
  applyTheme,
  buildLoadedA11yDataset,
  contrastRatio,
  gotoAndWaitForHeading,
  parseCssColor,
} from './helpers';

/**
 * Q4 Deliverable 10 — User preferences (`prefers-reduced-motion`, `prefers-contrast`),
 * static token parity + `contrast.mjs`, browser non-text contrast (WCAG 1.4.11 ≥ 3:1) in
 * light, light HC, dark, and dark HC, and non-colour cues (K18, WCAG 1.4.1).
 */

const REPO_ROOT = process.cwd();
const THEME_STATES = [
  { label: 'light', theme: 'light' as const, contrast: 'no-preference' as const },
  { label: 'light HC', theme: 'light' as const, contrast: 'more' as const },
  { label: 'dark', theme: 'dark' as const, contrast: 'no-preference' as const },
  { label: 'dark HC', theme: 'dark' as const, contrast: 'more' as const },
] as const;

test.describe('Q4 preferences, token parity, and contrast', () => {
  test('docs/design/tools/contrast.mjs exits 0 and shipped ui/tokens.css matches docs/design/tokens.css verbatim', ({
    browserName,
  }, testInfo) => {
    test.skip(
      browserName !== 'chromium' || testInfo.project.name !== 'desktop-chromium',
      'Pure Node/static check; runs on desktop-chromium only to trim CI time (Q4-review §3e).',
    );
    const scriptPath = join(REPO_ROOT, 'docs', 'design', 'tools', 'contrast.mjs');
    const output = execFileSync(process.execPath, [scriptPath], {
      cwd: REPO_ROOT,
      encoding: 'utf8',
    });
    expect(output).toContain('ALL PASS');

    const designTokens = readFileSync(join(REPO_ROOT, 'docs', 'design', 'tokens.css'), 'utf8');
    const shippedTokens = readFileSync(
      join(REPO_ROOT, 'apps', 'web', 'src', 'ui', 'tokens.css'),
      'utf8',
    );
    expect(shippedTokens, 'Shipped tokens.css drifted from docs/design/tokens.css').toBe(
      designTokens,
    );
  });

  test(
    'prefers-reduced-motion: reduce collapses CSS duration tokens ' +
      'and computed element transition/animation durations',
    async ({ page, browserName }) => {
      test.setTimeout(a11yTimeoutMs(browserName));
      const today = localDay();
      await seedJourney(page, buildLoadedA11yDataset(today, { includeActiveWorkout: true }));
      await page.emulateMedia({ reducedMotion: 'reduce' });

      for (const route of [
        '/today',
        `/food/${today}`,
        `/train/workout/${A11Y_IDS.activeWorkout}`,
      ]) {
        await gotoAndWaitForHeading(page, route);
        const report = await page.evaluate(() => {
          const rootStyle = getComputedStyle(document.documentElement);
          const tokenNames = [
            '--duration-instant',
            '--duration-fast',
            '--duration-normal',
            '--duration-slow',
          ];
          const parseTimeMs = (raw: string): number => {
            const val = raw.trim();
            if (val.endsWith('ms')) return Number.parseFloat(val) || 0;
            if (val.endsWith('s')) return (Number.parseFloat(val) || 0) * 1000;
            return Number.parseFloat(val) || 0;
          };

          const tokens = Object.fromEntries(
            tokenNames.map((name) => [name, parseTimeMs(rootStyle.getPropertyValue(name))]),
          );

          const offenders: string[] = [];
          for (const el of Array.from(document.querySelectorAll<HTMLElement>('*'))) {
            const st = getComputedStyle(el);
            if (st.display === 'none' || st.visibility === 'hidden') continue;
            const transDurs = st.transitionDuration.split(',').map(parseTimeMs);
            const animDurs = st.animationDuration.split(',').map(parseTimeMs);
            const hasTransition = st.transitionProperty !== 'none';
            const hasAnim = st.animationName !== 'none';
            const maxTrans = hasTransition ? Math.max(...transDurs, 0) : 0;
            const maxAnim = hasAnim ? Math.max(...animDurs, 0) : 0;
            if (maxTrans > 1 || maxAnim > 1) {
              const cls = typeof el.className === 'string' ? el.className.slice(0, 30) : '';
              offenders.push(
                `${el.tagName.toLowerCase()}.${cls}: trans=${st.transitionDuration} ` +
                  `(${st.transitionProperty}), anim=${st.animationDuration} (${st.animationName})`,
              );
            }
          }
          return {
            reducedMotionMatch: window.matchMedia('(prefers-reduced-motion: reduce)').matches,
            tokens,
            offenders: offenders.slice(0, 10),
          };
        });

        expect(report.reducedMotionMatch).toBe(true);
        for (const [token, ms] of Object.entries(report.tokens)) {
          expect(ms, `${token} under reduced-motion on ${route}`).toBeLessThanOrEqual(0.05);
        }
        expect(
          report.offenders,
          `Non-collapsed durations under reduced-motion on ${route}`,
        ).toEqual([]);
      }
    },
  );

  test('non-text contrast >= 3:1 across light/dark + HC for controls, focus rings, charts, and macro bars', async ({
    page,
    browserName,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'desktop-chromium',
      'Engine-independent token/DOM contrast check; runs on desktop-chromium only to trim CI time (Q4-review §3e).',
    );
    test.setTimeout(a11yTimeoutMs(browserName));
    const today = localDay();
    await seedJourney(page, buildLoadedA11yDataset(today, { includeActiveWorkout: false }));

    for (const state of THEME_STATES) {
      // 1. Check /food/$day (macro bars + energy ring + focus ring)
      await gotoAndWaitForHeading(page, `/food/${today}`);
      await page
        .locator('[data-ui="progress-fill"]')
        .first()
        .waitFor({ state: 'visible', timeout: 15_000 });
      await applyTheme(page, state.theme, { contrast: state.contrast });

      // Focus a visible button to inspect computed focus-ring contrast
      const focusBtn = page.locator('main button').first();
      await focusBtn.focus();

      const foodMeasurements = await page.evaluate(() => {
        const resolveVar = (name: string): string => {
          const probe = document.createElement('div');
          probe.style.color = `var(${name})`;
          probe.style.display = 'none';
          document.body.appendChild(probe);
          const color = getComputedStyle(probe).color;
          probe.remove();
          return color;
        };

        const surfaceCanvas = resolveVar('--surface-canvas');
        const surfaceRaised = resolveVar('--surface-raised');
        const focusRing = resolveVar('--focus-ring');
        const borderControl = resolveVar('--border-control');
        const chartColors = [1, 2, 3, 4, 5, 6].map((n) => ({
          token: `--chart-${String(n)}`,
          color: resolveVar(`--chart-${String(n)}`),
        }));
        const macroColors = ['energy', 'protein', 'carbs', 'fat'].map((m) => ({
          token: `--macro-${m}`,
          color: resolveVar(`--macro-${m}`),
        }));

        // Also sample rendered [data-ui="progress-fill"] backgrounds in the DOM
        const barFills = Array.from(
          document.querySelectorAll<HTMLElement>('[data-ui="progress-fill"]'),
        ).map((el) => getComputedStyle(el).backgroundColor);

        return {
          surfaceCanvas,
          surfaceRaised,
          focusRing,
          borderControl,
          chartColors,
          macroColors,
          barFills,
        };
      });

      const canvasRgb = parseCssColor(foodMeasurements.surfaceCanvas);
      const raisedRgb = parseCssColor(foodMeasurements.surfaceRaised);
      const focusRgb = parseCssColor(foodMeasurements.focusRing);
      const borderRgb = parseCssColor(foodMeasurements.borderControl);
      expect(canvasRgb && raisedRgb && focusRgb && borderRgb).toBeTruthy();
      if (!canvasRgb || !raisedRgb || !focusRgb || !borderRgb) continue;

      const minUiRatio = state.contrast === 'more' ? 4.5 : 3.0;

      // Focus ring vs canvas & raised
      expect(
        contrastRatio(focusRgb, canvasRgb),
        `${state.label}: focus-ring vs canvas`,
      ).toBeGreaterThanOrEqual(minUiRatio);
      expect(
        contrastRatio(focusRgb, raisedRgb),
        `${state.label}: focus-ring vs raised`,
      ).toBeGreaterThanOrEqual(minUiRatio);

      // Input / control border vs canvas & raised
      expect(
        contrastRatio(borderRgb, canvasRgb),
        `${state.label}: border-control vs canvas`,
      ).toBeGreaterThanOrEqual(minUiRatio);
      expect(
        contrastRatio(borderRgb, raisedRgb),
        `${state.label}: border-control vs raised`,
      ).toBeGreaterThanOrEqual(minUiRatio);

      // Chart series colors vs raised card surface
      for (const c of foodMeasurements.chartColors) {
        const rgb = parseCssColor(c.color);
        expect(rgb, `${state.label}: parse ${c.token}`).toBeTruthy();
        if (rgb) {
          expect(
            contrastRatio(rgb, raisedRgb),
            `${state.label}: ${c.token} vs surface-raised`,
          ).toBeGreaterThanOrEqual(minUiRatio);
        }
      }

      // Macro bar colors vs raised card surface
      for (const m of foodMeasurements.macroColors) {
        const rgb = parseCssColor(m.color);
        expect(rgb, `${state.label}: parse ${m.token}`).toBeTruthy();
        if (rgb) {
          expect(
            contrastRatio(rgb, raisedRgb),
            `${state.label}: ${m.token} vs surface-raised`,
          ).toBeGreaterThanOrEqual(minUiRatio);
        }
      }

      // Rendered DOM macro bar fills
      expect(foodMeasurements.barFills.length).toBeGreaterThan(0);
      for (const fillStr of foodMeasurements.barFills) {
        const fillRgb = parseCssColor(fillStr);
        if (fillRgb && fillRgb.a > 0) {
          expect(
            contrastRatio(fillRgb, raisedRgb),
            `${state.label}: rendered progress-fill (${fillStr}) vs surface-raised`,
          ).toBeGreaterThanOrEqual(minUiRatio);
        }
      }

      // 2. Check rendered inputs & switches on /settings/general and /account/signup
      await gotoAndWaitForHeading(page, '/settings/general');
      await page
        .locator('[data-ui="switch"]')
        .first()
        .waitFor({ state: 'visible', timeout: 15_000 });
      await applyTheme(page, state.theme, { contrast: state.contrast });
      const switchCheck = await page.evaluate(() => {
        const sw = document.querySelector<HTMLElement>('[data-ui="switch"]');
        if (!sw) return null;
        const st = getComputedStyle(sw);
        let bg = st.backgroundColor;
        let p: HTMLElement | null = sw.parentElement;
        while (p) {
          const pBg = getComputedStyle(p).backgroundColor;
          if (pBg && pBg !== 'rgba(0, 0, 0, 0)' && pBg !== 'transparent') {
            bg = pBg;
            break;
          }
          p = p.parentElement;
        }
        return {
          trackBg: st.backgroundColor,
          trackBorder: st.borderTopColor,
          parentBg: bg,
        };
      });
      expect(switchCheck, `${state.label}: switch element on /settings/general`).toBeTruthy();
      if (switchCheck) {
        const parentRgb = parseCssColor(switchCheck.parentBg) ?? raisedRgb;
        const trackRgb = parseCssColor(switchCheck.trackBg);
        const trackBorderRgb = parseCssColor(switchCheck.trackBorder);
        const trackContrast = Math.max(
          trackRgb ? contrastRatio(trackRgb, parentRgb) : 0,
          trackBorderRgb ? contrastRatio(trackBorderRgb, parentRgb) : 0,
        );
        expect(
          trackContrast,
          `${state.label}: switch contrast vs parent surface`,
        ).toBeGreaterThanOrEqual(minUiRatio);
      }

      await gotoAndWaitForHeading(page, '/account/signup');
      await page
        .locator('main input[type="text"], main input:not([type])')
        .first()
        .waitFor({ state: 'visible', timeout: 15_000 });
      await applyTheme(page, state.theme, { contrast: state.contrast });
      const inputCheck = await page.evaluate(() => {
        const input = document.querySelector<HTMLInputElement>(
          'main input[type="text"], main input:not([type])',
        );
        if (!input) return null;
        const st = getComputedStyle(input);
        return {
          borderColor: st.borderTopColor,
          inputBg: st.backgroundColor,
        };
      });
      expect(inputCheck, `${state.label}: input on /account/signup`).toBeTruthy();
      if (inputCheck) {
        const bRgb = parseCssColor(inputCheck.borderColor);
        const bgRgb = parseCssColor(inputCheck.inputBg) ?? raisedRgb;
        expect(bRgb).toBeTruthy();
        if (bRgb) {
          expect(
            contrastRatio(bRgb, bgRgb),
            `${state.label}: rendered input border vs input bg`,
          ).toBeGreaterThanOrEqual(minUiRatio);
        }
      }
    }
  });

  test('no state is conveyed by colour alone (K18, WCAG 1.4.1)', async ({
    page,
    browserName,
  }, testInfo) => {
    test.skip(
      testInfo.project.name !== 'desktop-chromium',
      'Engine-independent DOM semantics check; runs on desktop-chromium only to trim CI time (Q4-review §3e).',
    );
    test.setTimeout(a11yTimeoutMs(browserName));
    const today = localDay();
    await seedJourney(page, buildLoadedA11yDataset(today, { includeActiveWorkout: true }));

    // 1. Active navigation item carries aria-current="page" and distinct weight/indicator beyond colour
    await gotoAndWaitForHeading(page, '/today');
    const navCue = await page.evaluate(() => {
      const active = document.querySelector<HTMLElement>('nav [aria-current="page"]');
      const inactive = document.querySelector<HTMLElement>('nav a:not([aria-current="page"])');
      if (!active || !inactive) return null;
      return {
        activeWeight: Number.parseInt(getComputedStyle(active).fontWeight, 10) || 400,
        inactiveWeight: Number.parseInt(getComputedStyle(inactive).fontWeight, 10) || 400,
        activeHasBorderOrIndicator:
          Number.parseFloat(getComputedStyle(active).borderLeftWidth) > 0 ||
          Number.parseFloat(getComputedStyle(active).borderTopWidth) > 0 ||
          active.querySelector('[aria-hidden="true"]') !== null,
      };
    });
    expect(navCue).toBeTruthy();
    if (navCue) {
      expect(
        navCue.activeWeight > navCue.inactiveWeight || navCue.activeHasBorderOrIndicator,
        'Active navigation link must carry a non-colour visual cue',
      ).toBe(true);
    }

    // 2. Macro bars always display explicit text labels (Protein, Carbs, Fat) alongside bars
    await gotoAndWaitForHeading(page, `/food/${today}`);
    await expect(page.getByRole('meter', { name: /Protein/i }).first()).toBeVisible({
      timeout: 15_000,
    });
    const mainText = await page.locator('main').innerText();
    expect(mainText).toMatch(/Protein/i);
    expect(mainText).toMatch(/Carbs/i);
    expect(mainText).toMatch(/Fat/i);

    // 3. Completed set row carries explicit checked checkbox + checkmark glyph + data-completed
    await gotoAndWaitForHeading(page, `/train/workout/${A11Y_IDS.activeWorkout}`);
    const completedRow = page.locator('[data-ui="set-row"][data-completed="true"]').first();
    await expect(completedRow).toBeVisible({ timeout: 15_000 });
    await expect(completedRow.locator('input[type="checkbox"]').first()).toBeChecked();

    // 4. Muscle map on /progress/volume always pairs SVG with a visible muscle table
    await gotoAndWaitForHeading(page, '/progress/volume');
    await expect(page.locator('[data-ui="muscle-map"]').first()).toBeVisible({ timeout: 15_000 });
    await expect(page.locator('main table, main [role="table"]').first()).toBeVisible();
  });
});
