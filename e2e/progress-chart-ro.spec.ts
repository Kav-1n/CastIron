import { expect, test } from './support/journey';
import { localDay, seedJourney } from './support/records';
import { buildLoadedA11yDataset, gotoAndWaitForHeading } from './a11y/helpers';

/**
 * Batch 20: `MiniBarChart` measured its width by watching its own root, whose height changes when the measured width
 * moves the column labels to the two edge labels. On desktop WebKit that left the root's notification undelivered and
 * raised "ResizeObserver loop completed with undelivered notifications." on `/progress` (about 1 load in 25 at
 * 320 px). This test grows the chart from inside a deeper ResizeObserver callback, the same situation made
 * deterministic.
 */
test('the readiness chart does not watch its own height, so growing it during layout raises no ResizeObserver loop', async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 568 });
  await seedJourney(page, buildLoadedA11yDataset(localDay(), { includeActiveWorkout: false }));
  await gotoAndWaitForHeading(page, '/progress');
  const plot = page.getByTestId('overview-readiness').getByRole('img');
  // The chart has measured its width: the narrow layout keeps only the first and last date.
  await expect(plot.locator(':scope > :last-child > span')).toHaveCount(2);

  const errors = await page.evaluate(async () => {
    const chart = document.querySelector('[data-testid="overview-readiness"] > div');
    if (!chart) return ['Missing the readiness chart'];
    const seen: string[] = [];
    const onError = (event: ErrorEvent) => seen.push(event.message);
    window.addEventListener('error', onError);
    const frames = () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(resolve, 0)));
      });

    // The probe sits deeper than anything inside the chart, so a change to the chart root cannot be delivered in the
    // same pass.
    const host = document.body.appendChild(document.createElement('div'));
    host.style.cssText = 'position:fixed;top:0;left:0;width:10px';
    let probe: HTMLElement = host;
    for (let i = 0; i < 40; i += 1) probe = probe.appendChild(document.createElement('div'));
    probe.style.height = '10px';
    const filler = document.createElement('div');
    filler.style.height = '2px';
    const observer = new ResizeObserver(() => {
      chart.append(filler);
    });
    observer.observe(probe);
    await frames();

    observer.disconnect();
    filler.remove();
    host.remove();
    window.removeEventListener('error', onError);
    return seen;
  });

  expect(errors).toEqual([]);
});
