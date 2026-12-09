import { useState } from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it } from 'vitest';
import { Tab, TabList, TabPanel, Tabs } from './Tabs';

function mockHorizontalOverflow(
  list: HTMLElement,
  tabs: HTMLElement[],
  { clientWidth, tabWidth }: { readonly clientWidth: number; readonly tabWidth: number },
) {
  let currentScrollLeft = 0;
  const scrollWidth = tabs.length * tabWidth;

  Object.defineProperty(list, 'clientWidth', { configurable: true, get: () => clientWidth });
  Object.defineProperty(list, 'scrollWidth', { configurable: true, get: () => scrollWidth });
  Object.defineProperty(list, 'scrollLeft', {
    configurable: true,
    get: () => currentScrollLeft,
    set: (value: number) => {
      currentScrollLeft = Math.max(0, Math.min(scrollWidth - clientWidth, value));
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
      const left = index * tabWidth - currentScrollLeft;
      return {
        left,
        right: left + tabWidth,
        top: 0,
        bottom: 44,
        width: tabWidth,
        height: 44,
        x: left,
        y: 0,
        toJSON: () => ({}),
      };
    };
  });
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
});
