import { act, cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MiniBarChart, type MiniBarDatum } from './MiniBarChart';

afterEach(() => {
  cleanup();
});

async function expectNoAxe(container: HTMLElement): Promise<void> {
  const results = await axe.run(container, {
    runOnly: {
      type: 'tag',
      values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa', 'best-practice'],
    },
    rules: { 'color-contrast': { enabled: false }, region: { enabled: false } },
  });
  expect(results.violations.map((v) => `${v.id}: ${v.help}`)).toEqual([]);
}

const SAMPLE_BARS: readonly MiniBarDatum[] = [
  {
    id: '2026-12-01',
    shortLabel: 'Tue',
    fullLabel: 'Tue, Dec 1',
    value: 1900,
    target: 2000,
  },
  {
    id: '2026-12-02',
    shortLabel: 'Wed',
    fullLabel: 'Wed, Dec 2',
    value: null,
    target: 2000,
    emptyLabel: 'Not logged',
  },
  {
    id: '2026-12-03',
    shortLabel: 'Thu',
    fullLabel: 'Thu, Dec 3',
    value: 2140,
    target: 2000,
    isAboveTarget: true,
    note: '140 kcal above target',
  },
  {
    id: '2026-12-04',
    shortLabel: 'Fri',
    fullLabel: 'Fri, Dec 4',
    value: 1400,
    target: 2000,
    isIncomplete: true,
    isCurrent: true,
    note: 'Data incomplete for 2 items',
  },
];

describe('ui/MiniBarChart', () => {
  it('renders plain summary, role="img" plot, null slot, target ticks, above-target cue and native data table', async () => {
    const user = userEvent.setup();
    const summary =
      'Last 4 days: 3 logged, average 1,813 kcal against an average target of 2,000 kcal.';
    const { container } = render(
      <MiniBarChart
        title="Energy intake"
        summary={summary}
        bars={SAMPLE_BARS}
        formatValue={(v) => `${String(v)} kcal`}
        columns={{ label: 'Day', value: 'Energy', target: 'Target', note: 'Notes' }}
        tone="energy"
      />,
    );

    expect(screen.getByRole('heading', { level: 3, name: 'Energy intake' })).toBeInTheDocument();
    expect(screen.getByText(summary)).toBeInTheDocument();

    const plot = screen.getByRole('img', { name: summary });
    // Major 2: chart-canvas is scoped strictly to filled bar graphics, never labels or empty marks.
    expect(plot).not.toHaveAttribute('data-ui', 'chart-canvas');
    const fills = [...plot.querySelectorAll('[data-bar-fill]')];
    expect(fills).toHaveLength(3);
    for (const fill of fills) {
      expect(fill).toHaveAttribute('data-ui', 'chart-canvas');
    }
    expect(plot.querySelectorAll('[data-bar-empty]')).toHaveLength(1);
    expect(plot.querySelectorAll('[data-target-tick]')).toHaveLength(4);
    expect(plot.querySelectorAll('[data-above-target="true"]')).toHaveLength(1);
    expect(plot.querySelectorAll('[data-incomplete="true"]')).toHaveLength(1);
    expect(plot.querySelectorAll('[data-current="true"]')).toHaveLength(1);
    // Minor 7 + Nit (e): visible adherence-neutral cue key is aria-hidden (names already carry cue text).
    const cueKey = screen.getByTestId('chart-cue-key');
    expect(cueKey).toHaveTextContent('+ above target · * data incomplete');
    expect(cueKey).toHaveAttribute('aria-hidden', 'true');
    // Nit (a): current outline, incomplete dashed border and target ticks follow forced-colors CanvasText.
    expect(plot.querySelector('[data-current="true"]')?.className).toContain(
      'forced-colors:outline-[CanvasText]',
    );
    expect(plot.querySelector('[data-incomplete="true"]')?.className).toContain(
      'forced-colors:border-[CanvasText]',
    );
    expect(plot.querySelector('[data-target-tick]')?.className).toContain(
      'forced-colors:border-[CanvasText]',
    );
    // Above-target bar uses calm neutral --nutrition-over, never danger red.
    const overBar = plot.querySelector('[data-above-target="true"]');
    expect(overBar?.className).toContain('bg-nutrition-over');
    expect(overBar?.className).not.toContain('danger');

    // Table is closed by default, and passes axe.
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
    await expectNoAxe(container);

    // Toggle table open by keyboard.
    const toggle = screen.getByRole('button', { name: 'Show data table' });
    toggle.focus();
    await user.keyboard('{Enter}');

    expect(screen.getByRole('button', { name: 'Hide data table' })).toHaveAttribute(
      'aria-pressed',
      'true',
    );
    const table = screen.getByRole('table', { name: 'Energy intake data table' });
    expect(table.querySelector('caption')).toHaveTextContent('Energy intake data table');

    const colHeaders = [...table.querySelectorAll('thead th')];
    expect(colHeaders.map((th) => th.textContent)).toEqual(['Day', 'Energy', 'Target', 'Notes']);
    for (const th of colHeaders) {
      expect(th).toHaveAttribute('scope', 'col');
    }

    const rowHeaders = [...table.querySelectorAll('tbody th')];
    expect(rowHeaders.map((th) => th.textContent)).toEqual([
      'Tue, Dec 1',
      'Wed, Dec 2',
      'Thu, Dec 3',
      'Fri, Dec 4',
    ]);
    for (const th of rowHeaders) {
      expect(th).toHaveAttribute('scope', 'row');
    }

    expect(within(table).getByText('Not logged')).toBeInTheDocument();
    expect(within(table).getByText('140 kcal above target')).toBeInTheDocument();
    expect(within(table).getByText('Data incomplete for 2 items')).toBeInTheDocument();
    await expectNoAxe(container);

    // Close table with Space.
    await user.keyboard(' ');
    expect(screen.queryByRole('table')).not.toBeInTheDocument();
  });

  it('renders the link variant as a list of full-column links with aria-hidden bar graphics and client navigation', async () => {
    const user = userEvent.setup();
    const onNavigate = vi.fn();
    const linkBars: MiniBarDatum[] = SAMPLE_BARS.map((bar) => ({
      ...bar,
      href: `/food/${bar.id}`,
      ...(bar.isCurrent ? { ariaCurrent: 'date' as const } : {}),
    }));

    const { container } = render(
      <MiniBarChart
        title="Last 7 days"
        headingLevel="none"
        summary="Last 4 days summary."
        bars={linkBars}
        formatValue={(v) => `${String(v)} kcal`}
        columns={{ label: 'Day', value: 'Energy', target: 'Target', note: 'Notes' }}
        compact
        onNavigate={onNavigate}
      />,
    );

    // Link variant does not wrap links inside role="img".
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    const list = screen.getByRole('list', { name: 'Last 7 days' });
    const links = within(list).getAllByRole('link');
    expect(links).toHaveLength(4);
    expect(links[0]).toHaveAccessibleName('Tue, Dec 1: 1900 kcal of 2000 kcal');
    expect(links[1]).toHaveAccessibleName('Wed, Dec 2: Not logged');
    expect(links[2]).toHaveAccessibleName(
      'Thu, Dec 3: 2140 kcal of 2000 kcal, 140 kcal above target',
    );
    expect(links[3]).toHaveAttribute('aria-current', 'date');

    // Graphic fills inside links carry chart-canvas and sit inside aria-hidden wrappers; no sideways scroll.
    expect(list.parentElement?.className ?? '').not.toContain('overflow-x-auto');
    expect(list.style.gridTemplateColumns).toMatch(/^repeat\(4,\s*minmax\(0(?:px)?,\s*1fr\)\)$/);
    for (const link of links) {
      const hiddenGraphic = link.querySelector('[aria-hidden="true"]');
      expect(hiddenGraphic).not.toBeNull();
    }

    const thirdLink = links[2];
    expect(thirdLink).toBeDefined();
    if (thirdLink) await user.click(thirdLink);
    expect(onNavigate).toHaveBeenCalledWith('/food/2026-12-03');
    await expectNoAxe(container);
  });

  it('renders multi-band aligned rows with rating dots, volume bars, edge labels, and a combined native table', async () => {
    const user = userEvent.setup();
    const { container } = render(
      <MiniBarChart
        title="Readiness and volume"
        headingLevel="none"
        summary="3 check-ins. Average readiness 3.7 of 5."
        edgeLabelsOnly
        items={[
          { id: 'w1', shortLabel: 'Nov 1', fullLabel: 'Nov 1', secondaryLabel: 'Push A' },
          { id: 'w2', shortLabel: 'Nov 3', fullLabel: 'Nov 3', secondaryLabel: 'Pull A' },
          {
            id: 'w3',
            shortLabel: 'Nov 5',
            fullLabel: 'Nov 5',
            secondaryLabel: 'Legs A',
            isCurrent: true,
          },
        ]}
        bands={[
          {
            id: 'readiness',
            label: 'Readiness',
            kind: 'rating',
            maxValue: 5,
            tone: 'chart-2',
            formatValue: (v) => `${String(v)}/5`,
            values: [3, 4, 4],
            displayValues: ['3/5 · Okay', '4/5 · Good', '4/5 · Good'],
          },
          {
            id: 'volume',
            label: 'Volume',
            kind: 'bar',
            tone: 'chart-3',
            formatValue: (v) => `${String(v)} kg`,
            values: [7000, 8200, null],
          },
        ]}
        bandHeadings={{ label: 'Date', secondary: 'Workout' }}
      />,
    );

    const plot = screen.getByRole('img', { name: '3 check-ins. Average readiness 3.7 of 5.' });
    const dots = plot.querySelectorAll('[data-rating-dot]');
    expect(dots).toHaveLength(3);
    expect(dots[2]?.className).toContain('forced-colors:outline-[CanvasText]');
    expect(plot.querySelectorAll('[data-bar-fill]')).toHaveLength(2);
    expect(plot.querySelectorAll('[data-bar-empty]')).toHaveLength(1);

    await user.click(screen.getByRole('button', { name: 'Show data table' }));
    const table = screen.getByRole('table', { name: 'Readiness and volume data table' });
    const headers = [...table.querySelectorAll('thead th')].map((th) => th.textContent);
    expect(headers).toEqual(['Date', 'Workout', 'Readiness', 'Volume']);
    expect(within(table).getByText('Push A')).toBeInTheDocument();
    expect(within(table).getByText('3/5 · Okay')).toBeInTheDocument();
    expect(within(table).getByText('8200 kg')).toBeInTheDocument();
    await expectNoAxe(container);
  });

  it('isolates the bar plot stacking context and keeps target ticks below --z-sticky (Q3-2-7)', () => {
    const { container } = render(
      <MiniBarChart
        title="Energy"
        headingLevel="none"
        summary="2 days"
        columns={{ label: 'Day', value: 'Energy', target: 'Target' }}
        formatValue={(v) => `${String(v)} kcal`}
        bars={[
          {
            id: 'd1',
            shortLabel: 'Mon',
            fullLabel: 'Mon',
            value: 1800,
            target: 2000,
            href: '/food/2026-12-01',
            ariaLabel: 'Mon: 1800 kcal',
          },
        ]}
      />,
    );
    const tick = container.querySelector('[data-target-tick]');
    expect(tick).not.toBeNull();
    expect(tick?.className).toContain('z-[1]');
    expect(tick?.className).not.toMatch(/\bz-10\b/);
    expect(tick?.parentElement?.className).toContain('isolate');
  });

  it('renders optional summaryContent while keeping plain summary as aria-label (B16 n4)', () => {
    const summary = 'Last 7 days: 1 logged, average 462 kcal.';
    const { container, rerender } = render(
      <MiniBarChart
        title="Energy"
        headingLevel="none"
        compact
        summary={summary}
        summaryContent={
          <>
            Last 7 days: 1 logged, average <span className="whitespace-nowrap">462 kcal</span>.
          </>
        }
        columns={{ label: 'Day', value: 'Energy' }}
        formatValue={(v) => `${String(v)} kcal`}
        bars={[
          {
            id: 'd1',
            shortLabel: 'Mon',
            fullLabel: 'Mon',
            value: 462,
            ariaLabel: 'Mon: 462 kcal',
          },
        ]}
      />,
    );
    expect(screen.getByRole('img', { name: summary })).toBeInTheDocument();
    const nowrap = container.querySelector('p span.whitespace-nowrap');
    expect(nowrap?.textContent).toBe('462 kcal');
    expect(container.querySelector('p')?.textContent).toBe(summary);

    rerender(
      <MiniBarChart
        title="Energy"
        headingLevel="none"
        compact
        summary={summary}
        columns={{ label: 'Day', value: 'Energy' }}
        formatValue={(v) => `${String(v)} kcal`}
        bars={[
          {
            id: 'd1',
            shortLabel: 'Mon',
            fullLabel: 'Mon',
            value: 462,
            ariaLabel: 'Mon: 462 kcal',
          },
        ]}
      />,
    );
    expect(container.querySelector('p span.whitespace-nowrap')).toBeNull();
    expect(container.querySelector('p')?.textContent).toBe(summary);
  });

  it('makes the table wrapper keyboard-focusable only while it overflows (B16 B1)', async () => {
    const user = userEvent.setup();
    const callbacks: ResizeObserverCallback[] = [];
    const OriginalRO = globalThis.ResizeObserver;
    class StubRO {
      constructor(cb: ResizeObserverCallback) {
        callbacks.push(cb);
      }
      observe() {}
      unobserve() {}
      disconnect() {}
    }
    globalThis.ResizeObserver = StubRO;
    try {
      render(
        <MiniBarChart
          title="Energy intake"
          summary="Summary"
          bars={SAMPLE_BARS}
          formatValue={(v) => `${String(v)} kcal`}
          columns={{ label: 'Day', value: 'Energy', target: 'Target', note: 'Notes' }}
          tone="energy"
        />,
      );

      await user.click(screen.getByRole('button', { name: 'Show data table' }));
      const table = screen.getByRole('table', { name: 'Energy intake data table' });
      const wrap = table.parentElement as HTMLElement;

      // Default jsdom widths (0 <= 0): no overflow, so no tabIndex or region role.
      expect(wrap).not.toHaveAttribute('tabindex');
      expect(wrap).not.toHaveAttribute('role');

      // Simulate horizontal overflow (e.g. 320 px viewport).
      let sw = 333;
      const cw = 268;
      Object.defineProperty(wrap, 'scrollWidth', { configurable: true, get: () => sw });
      Object.defineProperty(wrap, 'clientWidth', { configurable: true, get: () => cw });
      act(() => {
        for (const cb of callbacks) cb([], {} as ResizeObserver);
      });

      expect(wrap).toHaveAttribute('tabindex', '0');
      expect(wrap).toHaveAttribute('role', 'region');
      expect(wrap).toHaveAttribute('aria-label', 'Energy intake data table');

      // Once overflow resolves, keyboard focusability clears again.
      sw = 268;
      act(() => {
        for (const cb of callbacks) cb([], {} as ResizeObserver);
      });
      expect(wrap).not.toHaveAttribute('tabindex');
      expect(wrap).not.toHaveAttribute('role');
    } finally {
      globalThis.ResizeObserver = OriginalRO;
    }
  });
});
