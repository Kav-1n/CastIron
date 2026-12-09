/**
 * Route 3 (Add Food, `tab=quick`): the `Ask AI` link and the two router-state flags that Ask your AI sends back
 * (`quickMode: 'multi'` from Describe instead, `focusAskAi` from Not now and Back).
 */
import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultSettings, useCatalogStatus, useSettings, type SettingsValue } from '@/db';
import { todayDay } from '@/lib/dates';
import { AddFoodPage } from '../add/AddFoodPage';
import { setSearchClientForTests } from '../search/client';
import { useFoodUsage, useResolvedUsage } from '../usage';
import { ASK_AI_BUTTON_NAME, ASK_AI_BUTTON_TEXT } from './copy';
import { installFakeSearch } from './test/support';

vi.setConfig({ testTimeout: 20_000 });

const navigateMock = vi.hoisted(() => vi.fn());
const routerState = vi.hoisted((): { current: Record<string, unknown> } => ({ current: {} }));

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useNavigate: () => navigateMock,
  useParams: vi.fn(() => ({ day: todayDay() })),
  useSearch: vi.fn(() => ({})),
  useLocation: (options?: { readonly select?: (location: unknown) => unknown }) => {
    const location = { state: routerState.current };
    return options?.select ? options.select(location) : location;
  },
}));

vi.mock('@/db', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSettings: vi.fn(),
  useCatalogStatus: vi.fn(),
  listCustomFoods: vi.fn(() => Promise.resolve([])),
  listRecipes: vi.fn(() => Promise.resolve([])),
  listSavedMeals: vi.fn(() => Promise.resolve([])),
  put: vi.fn(() => Promise.resolve()),
  putMany: vi.fn(() => Promise.resolve()),
}));

vi.mock('@/ui/Toast', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  pushToast: vi.fn(),
  announcePolite: vi.fn(),
}));

vi.mock('../usage', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useFoodUsage: vi.fn(),
  useResolvedUsage: vi.fn(),
}));

const DAY = todayDay();
const LUNCH = defaultSettings().diary.sections[1]?.id ?? '';
let settings: SettingsValue;

beforeEach(() => {
  settings = defaultSettings();
  vi.mocked(useSettings).mockImplementation(() => settings);
  vi.mocked(useCatalogStatus).mockReturnValue({
    status: 'ready',
  } as unknown as ReturnType<typeof useCatalogStatus>);
  vi.mocked(useFoodUsage).mockReturnValue({ value: {} } as unknown as ReturnType<
    typeof useFoodUsage
  >);
  vi.mocked(useResolvedUsage).mockReturnValue([]);
  installFakeSearch();
  navigateMock.mockClear();
});

afterEach(() => {
  cleanup();
  setSearchClientForTests(null);
  routerState.current = {};
});

function lastHref(): string {
  const call: unknown = navigateMock.mock.calls.at(-1)?.[0];
  return typeof call === 'object' && call !== null && 'href' in call ? String(call.href) : '';
}

describe('Add Food, Quick tab: Ask AI entry', () => {
  it('ends the Quick Add | Multi-Add row with an Ask AI link named for what it does', () => {
    render(<AddFoodPage day={DAY} search={{ tab: 'quick', section: LUNCH }} />);
    const link = screen.getByRole('link', { name: ASK_AI_BUTTON_NAME });
    expect(ASK_AI_BUTTON_NAME).toBe('Ask AI about a meal photo');
    expect(link).toHaveTextContent(ASK_AI_BUTTON_TEXT);
    expect(ASK_AI_BUTTON_TEXT).toBe('Ask AI');
    expect(link).toHaveAttribute('href', `/food/${DAY}/ask-ai?section=${LUNCH}`);
    const toggle = screen.getByRole('radiogroup', { name: 'Quick add mode' });
    expect(toggle.compareDocumentPosition(link) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    const row = link.parentElement;
    expect(row).toHaveAttribute('data-quick-mode-row');
    expect(row).toContainElement(toggle);
    expect(row?.lastElementChild).toBe(link);
    // Class-name sanity check only; the E2E tests carry the real visual and layout guard (B16 n5).
    expect(link.className).toContain('bg-accent-soft');
    expect(link.querySelector('svg')).not.toBeNull();
  });

  it('carries only the section: no query, meal or photo in the link', () => {
    render(<AddFoodPage day={DAY} search={{ tab: 'quick', q: 'rice', section: LUNCH }} />);
    const href = screen.getByRole('link', { name: ASK_AI_BUTTON_NAME }).getAttribute('href') ?? '';
    expect(href).toBe(`/food/${DAY}/ask-ai?section=${LUNCH}`);
    expect(href).not.toContain('rice');
  });

  it('a plain click goes through the router; a modified click is left to the browser', async () => {
    const user = userEvent.setup();
    render(<AddFoodPage day={DAY} search={{ tab: 'quick', section: LUNCH }} />);
    const link = screen.getByRole('link', { name: ASK_AI_BUTTON_NAME });
    await user.click(link);
    expect(lastHref()).toBe(`/food/${DAY}/ask-ai?section=${LUNCH}`);
    navigateMock.mockClear();
    await user.keyboard('{Control>}');
    await user.click(link);
    await user.keyboard('{/Control}');
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it('the quickMode multi flag selects Multi-Add and focuses its box', () => {
    routerState.current = { quickMode: 'multi', __TSR_key: 'k1' };
    render(<AddFoodPage day={DAY} search={{ tab: 'quick' }} />);
    expect(screen.getByRole('radio', { name: 'Multi-Add' })).toBeChecked();
    expect(screen.getByRole('textbox', { name: 'Foods' })).toHaveFocus();
  });

  it('the focusAskAi flag puts focus on the Ask AI link and leaves Quick Add selected', () => {
    routerState.current = { focusAskAi: true, __TSR_key: 'k2' };
    render(<AddFoodPage day={DAY} search={{ tab: 'quick' }} />);
    expect(screen.getByRole('link', { name: ASK_AI_BUTTON_NAME })).toHaveFocus();
    expect(screen.getByRole('radio', { name: 'Quick Add' })).toBeChecked();
  });

  it('without a flag nothing takes focus and Quick Add is selected', () => {
    render(<AddFoodPage day={DAY} search={{ tab: 'quick' }} />);
    expect(screen.getByRole('link', { name: ASK_AI_BUTTON_NAME })).not.toHaveFocus();
    expect(screen.getByRole('radio', { name: 'Quick Add' })).toBeChecked();
  });

  it('shows the Ask AI link on the Search tab beside Scan with the meal href and returns focus on focusAskAi', async () => {
    const user = userEvent.setup();
    const { unmount } = render(<AddFoodPage day={DAY} search={{ section: LUNCH }} />);
    const link = screen.getByRole('link', { name: ASK_AI_BUTTON_NAME });
    expect(link).toHaveTextContent(ASK_AI_BUTTON_TEXT);
    expect(link).toHaveAttribute('href', `/food/${DAY}/ask-ai?section=${LUNCH}`);
    const scanBtn = screen.getByRole('button', { name: 'Scan a barcode' });
    const actionsRow = link.closest('[data-search-actions]');
    expect(actionsRow).toContainElement(scanBtn);
    await user.click(link);
    expect(navigateMock).toHaveBeenLastCalledWith({
      href: `/food/${DAY}/ask-ai?section=${LUNCH}`,
      state: { askAiReturnTab: 'search' },
    });
    unmount();

    routerState.current = { focusAskAi: true, __TSR_key: 'k-search' };
    render(<AddFoodPage day={DAY} search={{ tab: 'search', section: LUNCH }} />);
    expect(screen.getByRole('link', { name: ASK_AI_BUTTON_NAME })).toHaveFocus();
  });

  it('shows one Ask AI link on Recent, Frequent and Mine with each tab as askAiReturnTab (Q3F-2 M1)', async () => {
    const user = userEvent.setup();
    for (const tab of ['recent', 'frequent', 'mine'] as const) {
      const { unmount } = render(<AddFoodPage day={DAY} search={{ tab, section: LUNCH }} />);
      const links = screen.getAllByRole('link', { name: ASK_AI_BUTTON_NAME });
      expect(links).toHaveLength(1);
      const link = links[0];
      expect(link).toBeDefined();
      if (!link) throw new Error('missing link');
      expect(link).toHaveAttribute('href', `/food/${DAY}/ask-ai?section=${LUNCH}`);
      await user.click(link);
      expect(navigateMock).toHaveBeenLastCalledWith({
        href: `/food/${DAY}/ask-ai?section=${LUNCH}`,
        state: { askAiReturnTab: tab },
      });
      unmount();
    }
  });
});
