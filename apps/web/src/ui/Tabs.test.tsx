import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { Tab, TabList, TabPanel, Tabs } from './Tabs';

function mockHorizontalOverflow(
  list: HTMLElement,
  tabs: HTMLElement[],
  { clientWidth, tabWidth }: { readonly clientWidth: number; readonly tabWidth: number },
) {
  let currentTabWidth = tabWidth;
  let currentScrollLeft = 0;
  const maxScroll = () => Math.max(0, tabs.length * currentTabWidth - clientWidth);

  Object.defineProperty(list, 'clientWidth', { configurable: true, get: () => clientWidth });
  Object.defineProperty(list, 'scrollWidth', {
    configurable: true,
    get: () => tabs.length * currentTabWidth,
  });
  Object.defineProperty(list, 'scrollLeft', {
    configurable: true,
    get: () => currentScrollLeft,
    set: (value: number) => {
      currentScrollLeft = Math.max(0, Math.min(maxScroll(), value));
    },
  });

  list.getBoundingClientRect = () => ({
    left: 0,
    right: clientWidth,
    top: 0,
    bottom: 44,
    width: clientWidth,
    height: 44,
    x: 0,
    y: 0,
    toJSON: () => ({}),
  });

  tabs.forEach((tab, index) => {
    tab.getBoundingClientRect = () => {
      const left = index * currentTabWidth - currentScrollLeft;
      return {
        left,
        right: left + currentTabWidth,
        top: 0,
        bottom: 44,
        width: currentTabWidth,
        height: 44,
        x: left,
        y: 0,
        toJSON: () => ({}),
      };
    };
  });

  return {
    setTabWidth(nextWidth: number) {
      currentTabWidth = nextWidth;
      currentScrollLeft = Math.max(0, Math.min(maxScroll(), currentScrollLeft));
    },
  };
}

describe('ui/Tabs overflow cues and active-tab scrolling (Q3-2-12)', () => {
  it('scrolls the selected tab into view on mount and updates edge overflow cues on scroll', async () => {
    const user = userEvent.setup();

    function ControlledTabs() {
      const [selected, setSelected] = useState('quick');
      return (
        <Tabs
          selectedKey={selected}
          onSelectionChange={(key) => {
            setSelected(String(key));
          }}
        >
          <TabList aria-label="Ways to add food">
            <Tab id="search">Search</Tab>
            <Tab id="recent">Recent</Tab>
            <Tab id="frequent">Frequent</Tab>
            <Tab id="mine">Mine</Tab>
            <Tab id="quick">Quick</Tab>
          </TabList>
          <TabPanel id="search">Search</TabPanel>
          <TabPanel id="recent">Recent</TabPanel>
          <TabPanel id="frequent">Frequent</TabPanel>
          <TabPanel id="mine">Mine</TabPanel>
          <TabPanel id="quick">Quick</TabPanel>
        </Tabs>
      );
    }

    const { rerender } = render(<ControlledTabs />);
    const list = screen.getByRole('tablist', { name: 'Ways to add food' });
    const tabs = screen.getAllByRole('tab');
    expect(tabs).toHaveLength(5);

    // Simulate a 320px container where 5 tabs (100px each = 500px total) overflow horizontally.
    mockHorizontalOverflow(list, tabs, { clientWidth: 280, tabWidth: 100 });
    fireEvent(window, new Event('resize'));
    rerender(<ControlledTabs />);

    // Initially selected "Quick" (index 4, 400..500) must scroll into view (scrollLeft = 220).
    expect(list.scrollLeft).toBeGreaterThanOrEqual(220);
    expect(list).toHaveAttribute('data-overflow-left', 'true');
    expect(list).not.toHaveAttribute('data-overflow-right');

    // Selecting "Search" (index 0) scrolls back to the start and shows right-edge fade cue.
    await user.click(screen.getByRole('tab', { name: 'Search' }));
    expect(list.scrollLeft).toBe(0);
    expect(list).not.toHaveAttribute('data-overflow-left');
    expect(list).toHaveAttribute('data-overflow-right', 'true');

    // Scrolling to the middle shows both left and right fade cues.
    list.scrollLeft = 100;
    fireEvent.scroll(list);
    expect(list).toHaveAttribute('data-overflow-left', 'true');
    expect(list).toHaveAttribute('data-overflow-right', 'true');
  });

  it('clears the 2rem edge fade at both 100% (16px) and 200% (32px) root font sizes (m3)', () => {
    const origFontSize = document.documentElement.style.fontSize;

    function ControlledTabs({ selected }: { readonly selected: string }) {
      return (
        <Tabs selectedKey={selected} onSelectionChange={() => undefined}>
          <TabList aria-label="Food tabs">
            <Tab id="search">Search</Tab>
            <Tab id="recent">Recent</Tab>
            <Tab id="frequent">Frequent</Tab>
            <Tab id="mine">Mine</Tab>
            <Tab id="quick">Quick</Tab>
          </TabList>
          <TabPanel id="search">Search</TabPanel>
          <TabPanel id="recent">Recent</TabPanel>
          <TabPanel id="frequent">Frequent</TabPanel>
          <TabPanel id="mine">Mine</TabPanel>
          <TabPanel id="quick">Quick</TabPanel>
        </Tabs>
      );
    }

    try {
      for (const rootPx of [16, 32] as const) {
        document.documentElement.style.fontSize = `${String(rootPx)}px`;
        const { rerender, unmount } = render(<ControlledTabs selected="quick" />);
        const list = screen.getByRole('tablist', { name: 'Food tabs' });
        const tabs = screen.getAllByRole('tab');
        // 5 tabs x 100px = 500px inside 260px viewport -> maxScroll = 240px.
        // Start scrolled to the far right (240px) so "Frequent" (index 2, x=200..300) sits behind the left edge (-40..60).
        mockHorizontalOverflow(list, tabs, { clientWidth: 260, tabWidth: 100 });
        list.scrollLeft = 240;

        // Switch selection to "Frequent" via controlled prop + resize event (drives Tabs' scrollSelectedTabIntoView directly).
        rerender(<ControlledTabs selected="frequent" />);
        fireEvent(window, new Event('resize'));

        const freqRect = screen.getByRole('tab', { name: 'Frequent' }).getBoundingClientRect();
        // Left edge of selected tab must clear the full 2rem fade (32px at 16px root, 64px at 32px root).
        expect(freqRect.left).toBeGreaterThanOrEqual(2 * rootPx);
        unmount();
      }
    } finally {
      document.documentElement.style.fontSize = origFontSize;
    }
  });

  it('re-scrolls the selected tab on animation frames if focus resets scrollLeft after selection (R-m4)', () => {
    const queued: FrameRequestCallback[] = [];
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      queued.push(cb);
      return queued.length;
    });
    const cancelSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => undefined);

    function ControlledTabs({ selected }: { readonly selected: string }) {
      return (
        <Tabs selectedKey={selected} onSelectionChange={() => undefined}>
          <TabList aria-label="Ways to add food">
            <Tab id="search">Search</Tab>
            <Tab id="recent">Recent</Tab>
            <Tab id="frequent">Frequent</Tab>
            <Tab id="mine">Mine</Tab>
            <Tab id="quick">Quick</Tab>
          </TabList>
          <TabPanel id="search">Search</TabPanel>
          <TabPanel id="recent">Recent</TabPanel>
          <TabPanel id="frequent">Frequent</TabPanel>
          <TabPanel id="mine">Mine</TabPanel>
          <TabPanel id="quick">Quick</TabPanel>
        </Tabs>
      );
    }

    try {
      const { rerender, unmount } = render(<ControlledTabs selected="search" />);
      const list = screen.getByRole('tablist', { name: 'Ways to add food' });
      const tabs = screen.getAllByRole('tab');
      mockHorizontalOverflow(list, tabs, { clientWidth: 280, tabWidth: 100 });

      rerender(<ControlledTabs selected="quick" />);
      fireEvent(window, new Event('resize'));
      expect(list.scrollLeft).toBeGreaterThanOrEqual(220);

      // Simulate Quick panel autofocus resetting horizontal scroll back to 0 before the frame settles.
      list.scrollLeft = 0;
      const firstFrame = queued.pop();
      expect(firstFrame).toBeTypeOf('function');
      firstFrame?.(16);
      expect(list.scrollLeft).toBeGreaterThanOrEqual(220);

      list.scrollLeft = 0;
      const secondFrame = queued.pop();
      expect(secondFrame).toBeTypeOf('function');
      secondFrame?.(32);
      expect(list.scrollLeft).toBeGreaterThanOrEqual(220);

      unmount();
      expect(cancelSpy).toHaveBeenCalled();
    } finally {
      rafSpy.mockRestore();
      cancelSpy.mockRestore();
    }
  });

  it('keeps manual scroll across resize until the selection changes (R-2)', async () => {
    const user = userEvent.setup();

    function ControlledTabs() {
      const [selected, setSelected] = useState('search');
      return (
        <Tabs
          selectedKey={selected}
          onSelectionChange={(key) => {
            setSelected(String(key));
          }}
        >
          <TabList aria-label="Ways to add food">
            <Tab id="search">Search</Tab>
            <Tab id="recent">Recent</Tab>
            <Tab id="frequent">Frequent</Tab>
            <Tab id="mine">Mine</Tab>
            <Tab id="quick">Quick</Tab>
          </TabList>
          <TabPanel id="search">Search</TabPanel>
          <TabPanel id="recent">Recent</TabPanel>
          <TabPanel id="frequent">Frequent</TabPanel>
          <TabPanel id="mine">Mine</TabPanel>
          <TabPanel id="quick">Quick</TabPanel>
        </Tabs>
      );
    }

    render(<ControlledTabs />);
    const list = screen.getByRole('tablist', { name: 'Ways to add food' });
    const tabs = screen.getAllByRole('tab');
    mockHorizontalOverflow(list, tabs, { clientWidth: 280, tabWidth: 100 });
    fireEvent(window, new Event('resize'));
    expect(list.scrollLeft).toBe(0);

    // User scrolls the tab list to the end while Search stays selected.
    list.scrollLeft = 220;
    fireEvent.scroll(list);
    fireEvent(window, new Event('resize'));
    expect(list.scrollLeft).toBe(220);

    // Selecting a new tab clears the manual-scroll latch and reveals the newly selected tab.
    await user.click(screen.getByRole('tab', { name: 'Recent' }));
    const recentRect = screen.getByRole('tab', { name: 'Recent' }).getBoundingClientRect();
    expect(recentRect.left).toBeGreaterThanOrEqual(36);
    expect(recentRect.right).toBeLessThanOrEqual(280 - 36);
  });

  it('ignores a browser scroll clamp when content shrinks so later growth still reveals the tab (RR-1)', () => {
    render(
      <Tabs selectedKey="quick" onSelectionChange={() => undefined}>
        <TabList aria-label="Ways to add food">
          <Tab id="search">Search</Tab>
          <Tab id="recent">Recent</Tab>
          <Tab id="frequent">Frequent</Tab>
          <Tab id="mine">Mine</Tab>
          <Tab id="quick">Quick</Tab>
        </TabList>
        <TabPanel id="search">Search</TabPanel>
        <TabPanel id="recent">Recent</TabPanel>
        <TabPanel id="frequent">Frequent</TabPanel>
        <TabPanel id="mine">Mine</TabPanel>
        <TabPanel id="quick">Quick</TabPanel>
      </Tabs>,
    );

    const list = screen.getByRole('tablist', { name: 'Ways to add food' });
    const tabs = screen.getAllByRole('tab');
    const overflow = mockHorizontalOverflow(list, tabs, { clientWidth: 280, tabWidth: 120 });
    fireEvent(window, new Event('resize'));
    expect(list.scrollLeft).toBe(320);

    // Content shrinks (e.g. text-size drop): browser clamps scrollLeft to new max (70) and fires scroll.
    overflow.setTabWidth(70);
    expect(list.scrollLeft).toBe(70);
    fireEvent.scroll(list);

    // Content grows back: because no user scroll occurred, resize must reveal Quick again.
    overflow.setTabWidth(120);
    fireEvent(window, new Event('resize'));
    expect(list.scrollLeft).toBe(320);
    const quickRect = screen.getByRole('tab', { name: 'Quick' }).getBoundingClientRect();
    expect(quickRect.left).toBeGreaterThanOrEqual(0);
    expect(quickRect.right).toBeLessThanOrEqual(280);
  });
});
