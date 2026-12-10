import type { Page } from '@playwright/test';
import { expect } from './test';

export interface SegmentedRoProbeResult {
  readonly found: boolean;
  readonly errors: readonly string[];
  readonly layoutParentTag: string | null;
  readonly layoutParentClass: string | null;
  readonly layoutParentChildCount: number;
  readonly layoutParentHeight: number;
  readonly radiogroupHeight: number;
  readonly growingColumnTag: string | null;
  readonly growingColumnClass: string | null;
  readonly watchedIsLayoutParent: boolean;
}

/**
 * Probes a `SegmentedControl` identified by its accessible `aria-label`.
 *
 * Resolves the control's layout parent using the same `display: contents` skip as `RadioGroup.tsx`
 * (`resolveLayoutParent`), then walks up from that parent to the nearest ancestor that holds sibling content
 * (`children.length > 1`). Appending a 10 px probe + a 2 px grower inside a ResizeObserver callback to that
 * ancestor deterministically triggers "ResizeObserver loop completed with undelivered notifications." whenever
 * the control is watching a multi-child column (including after any future refactor that removes the wrapper or
 * groups the control with siblings inside a nested container).
 */
export async function probeSegmentedControlParent(
  page: Page,
  ariaLabel: string,
): Promise<SegmentedRoProbeResult> {
  return page.evaluate(async (label) => {
    const nextFrame = () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          resolve();
        });
      });

    const groups = Array.from(document.querySelectorAll<HTMLElement>('[role="radiogroup"]'));
    const rg = groups.find((el) => el.getAttribute('aria-label') === label) ?? null;
    if (!rg) {
      return {
        found: false,
        errors: [`radiogroup "${label}" not found`],
        layoutParentTag: null,
        layoutParentClass: null,
        layoutParentChildCount: 0,
        layoutParentHeight: 0,
        radiogroupHeight: 0,
        growingColumnTag: null,
        growingColumnClass: null,
        watchedIsLayoutParent: false,
      };
    }

    const rawParent = rg.parentElement;
    const isContents =
      rawParent !== null &&
      (rawParent.classList.contains('contents') ||
        getComputedStyle(rawParent).display === 'contents');
    const layoutParent = isContents ? rawParent.parentElement : rawParent;
    if (!layoutParent) {
      return {
        found: false,
        errors: [`layout parent for "${label}" not found`],
        layoutParentTag: null,
        layoutParentClass: null,
        layoutParentChildCount: 0,
        layoutParentHeight: 0,
        radiogroupHeight: 0,
        growingColumnTag: null,
        growingColumnClass: null,
        watchedIsLayoutParent: false,
      };
    }

    let growingColumn: HTMLElement | null = layoutParent;
    while (growingColumn && growingColumn.children.length <= 1) {
      growingColumn = growingColumn.parentElement;
    }
    if (!growingColumn) {
      return {
        found: false,
        errors: [`growing column ancestor for "${label}" not found`],
        layoutParentTag: layoutParent.tagName.toLowerCase(),
        layoutParentClass: layoutParent.className,
        layoutParentChildCount: layoutParent.children.length,
        layoutParentHeight: Math.round(layoutParent.getBoundingClientRect().height * 100) / 100,
        radiogroupHeight: Math.round(rg.getBoundingClientRect().height * 100) / 100,
        growingColumnTag: null,
        growingColumnClass: null,
        watchedIsLayoutParent: false,
      };
    }

    const layoutParentHeight = Math.round(layoutParent.getBoundingClientRect().height * 100) / 100;
    const radiogroupHeight = Math.round(rg.getBoundingClientRect().height * 100) / 100;
    const layoutParentChildCount = layoutParent.children.length;
    const watchedIsLayoutParent = growingColumn === layoutParent;

    await nextFrame();
    await nextFrame();

    const errors: string[] = [];
    const onError = (event: ErrorEvent) => {
      errors.push(event.message);
    };
    window.addEventListener('error', onError);

    const watched = document.createElement('div');
    watched.style.height = '10px';
    const grower = document.createElement('div');
    grower.style.height = '0px';
    growingColumn.append(watched, grower);

    let grown = false;
    const observer = new ResizeObserver(() => {
      if (grown) return;
      grown = true;
      grower.style.height = '2px';
    });
    observer.observe(watched);

    await nextFrame();
    await nextFrame();
    await nextFrame();

    observer.disconnect();
    watched.remove();
    grower.remove();
    window.removeEventListener('error', onError);

    return {
      found: true,
      errors,
      layoutParentTag: layoutParent.tagName.toLowerCase(),
      layoutParentClass: layoutParent.className,
      layoutParentChildCount,
      layoutParentHeight,
      radiogroupHeight,
      growingColumnTag: growingColumn.tagName.toLowerCase(),
      growingColumnClass: growingColumn.className,
      watchedIsLayoutParent,
    };
  }, ariaLabel);
}

/**
 * Asserts that growing the sibling column during a ResizeObserver pass raises no loop error and that the
 * `SegmentedControl`'s resolved layout parent is a dedicated single-child wrapper (not the multi-child column).
 */
export async function expectSegmentedControlIsolatedFromColumn(
  page: Page,
  ariaLabel: string,
): Promise<SegmentedRoProbeResult> {
  const result = await probeSegmentedControlParent(page, ariaLabel);
  expect(result.found, `SegmentedControl "${ariaLabel}" should be present`).toBe(true);
  expect(
    result.watchedIsLayoutParent,
    `SegmentedControl "${ariaLabel}" should not observe the multi-child column directly ` +
      `(layoutParent="${result.layoutParentClass ?? ''}")`,
  ).toBe(false);
  expect(
    result.layoutParentChildCount,
    `SegmentedControl "${ariaLabel}" layoutParent ("${result.layoutParentClass ?? ''}") ` +
      'should wrap only the control',
  ).toBe(1);
  expect(
    result.errors,
    `Unexpected ResizeObserver loop or page errors on this page while probing "${ariaLabel}"`,
  ).toEqual([]);
  return result;
}
