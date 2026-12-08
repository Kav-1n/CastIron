import AxeBuilder from '@axe-core/playwright';
import { expect, expectNoAxeViolations, settleAnimations, test } from './support/test';

// [K58] A control that has just turned from disabled to enabled still has its disabled colours for the first frame of
// its colour transition. Axe reads computed colours, so it must not run until finite transitions are done.
const PAGE = `<!doctype html><html lang="en"><head><title>Axe settle probe</title><style>
  body { margin: 0; background: #fff; }
  button { font: 16px sans-serif; border: 0; padding: 12px 24px;
    color: #1a1a1a; background: #ffffff;
    transition: color 1.2s linear, background-color 1.2s linear; }
  button.looks-disabled { color: #838d9b; background: #eaedf2; }
  .spin { display: inline-block; animation: spin 1s linear infinite; }
  @keyframes spin { to { transform: rotate(360deg); } }
</style></head><body><main><h1>Probe</h1>
  <button id="save" class="looks-disabled" type="button">Save</button>
  <span class="spin" aria-hidden="true">o</span></main></body></html>`;

async function startTransition(page: import('@playwright/test').Page): Promise<void> {
  await page.setContent(PAGE);
  // Resolve the starting style, then enable: the colours now transition from disabled to enabled.
  await page.evaluate(() => {
    const save = document.getElementById('save');
    if (!save) throw new Error('probe button missing');
    getComputedStyle(save).getPropertyValue('color');
    save.classList.remove('looks-disabled');
  });
}

test.describe('[K58] expectNoAxeViolations waits for finite animations', () => {
  test('axe alone flags the first frame of a colour transition', async ({ page }) => {
    await startTransition(page);
    // Freeze the transition on its first frame: what axe reads when it runs right after the switch.
    await page.evaluate(() => {
      for (const animation of document.getAnimations()) {
        if (animation instanceof CSSTransition) animation.pause();
      }
    });
    const results = await new AxeBuilder({ page }).withRules(['color-contrast']).analyze();
    expect(results.violations.map((v) => v.id)).toEqual(['color-contrast']);
  });

  test('the helper waits for the transition, ignores the infinite spinner, and passes', async ({
    page,
  }) => {
    await startTransition(page);
    const started = Date.now();
    await expectNoAxeViolations(page);
    // The helper held axe back until the 1.2 s transition had run to its end colours.
    const colour = await page.evaluate(
      () => getComputedStyle(document.getElementById('save') ?? document.body).color,
    );
    expect(colour).toBe('rgb(26, 26, 26)');
    expect(Date.now() - started).toBeGreaterThan(500);
    // Only the infinite spinner is left running.
    const left = await page.evaluate(() =>
      document.getAnimations().map((a) => a.effect?.getComputedTiming().iterations),
    );
    expect(left).toEqual([Infinity]);
  });

  test('gives up after the bound and reports what still runs', async ({ page }) => {
    await page.setContent(
      `<!doctype html><html lang="en"><head><title>Slow</title><style>
      div { width: 10px; height: 10px; background: #000; transition: width 30s linear; }
      </style></head><body><main><h1>Slow</h1><div id="d"></div></main></body></html>`,
    );
    await page.evaluate(() => {
      const d = document.getElementById('d');
      if (!d) throw new Error('missing');
      getComputedStyle(d).getPropertyValue('width');
      d.style.width = '200px';
    });
    const started = Date.now();
    const running = await settleAnimations(page, 300);
    expect(Date.now() - started).toBeLessThan(2000);
    expect(running).toEqual(['transition width div#d']);
  });
});
