import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { defaultSettings, useByIndex, useRecord, useSettings } from '@/db';
import { LIBRARY_COPY } from './copy';
import { FoodsRoute } from './LibraryPage';

vi.setConfig({ testTimeout: 20_000 });

const navigateMock = vi.hoisted(() => vi.fn());
const routerState = vi.hoisted(
  (): { params: Record<string, string>; search: Record<string, unknown> } => ({
    params: {},
    search: {},
  }),
);

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  Link: ({
    to,
    children,
    ...rest
  }: {
    readonly to: string;
    readonly children?: React.ReactNode;
    readonly [key: string]: unknown;
  }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
  useNavigate: () => navigateMock,
  useParams: () => routerState.params,
  useSearch: () => routerState.search,
  useLocation: (options?: { readonly select?: (location: unknown) => unknown }) => {
    const location = { state: {} };
    return options?.select ? options.select(location) : location;
  },
}));

vi.mock('@/db', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useSettings: vi.fn(),
  useByIndex: vi.fn(),
  useRecord: vi.fn(),
}));

vi.mock('../useMediaQuery', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useMediaQuery: vi.fn(() => false),
}));

const box = () => screen.getByRole('searchbox', { name: LIBRARY_COPY.searchFoods });
const settle = (ms: number) =>
  new Promise<void>((resolve) => {
    setTimeout(resolve, ms);
  });

beforeEach(() => {
  routerState.params = {};
  routerState.search = {};
  navigateMock.mockReset();
  vi.mocked(useSettings).mockImplementation(() => defaultSettings());
  vi.mocked(useByIndex).mockImplementation(() => []);
  vi.mocked(useRecord).mockImplementation(() => null);
});

afterEach(cleanup);

describe('the list search and the URL (browser Back and Forward)', () => {
  it('writes the typed text to the URL once, after a pause, without a history entry', async () => {
    render(<FoodsRoute />);
    await userEvent.type(box(), 'oat');
    expect(navigateMock).not.toHaveBeenCalled();
    await vi.waitFor(() => {
      expect(navigateMock).toHaveBeenCalledTimes(1);
    });
    expect(navigateMock).toHaveBeenCalledWith({
      href: '/food/library/foods?q=oat',
      replace: true,
    });
  });

  it('replaces the typed text with a q that arrives from outside, and does not write it back', async () => {
    const view = render(<FoodsRoute />);
    await userEvent.type(box(), 'oat');
    await vi.waitFor(() => {
      expect(navigateMock).toHaveBeenCalledTimes(1);
    });
    // The write reaches the URL, then Back lands on an older entry whose q differs.
    routerState.search = { q: 'oat' };
    view.rerender(<FoodsRoute />);
    expect(box()).toHaveValue('oat');
    routerState.search = { q: 'rice' };
    view.rerender(<FoodsRoute />);
    expect(box()).toHaveValue('rice');
    navigateMock.mockClear();
    await settle(450);
    expect(navigateMock).not.toHaveBeenCalled();
    expect(box()).toHaveValue('rice');
  });

  it('clears the box when Back lands on an entry with no q', async () => {
    routerState.search = { q: 'rice' };
    const view = render(<FoodsRoute />);
    expect(box()).toHaveValue('rice');
    routerState.search = {};
    view.rerender(<FoodsRoute />);
    expect(box()).toHaveValue('');
    await settle(450);
    expect(navigateMock).not.toHaveBeenCalled();
  });

  it('keeps typing after an outside change and writes only the new text', async () => {
    routerState.search = { q: 'rice' };
    const view = render(<FoodsRoute />);
    routerState.search = { q: 'oat' };
    view.rerender(<FoodsRoute />);
    await userEvent.type(box(), 's');
    await vi.waitFor(() => {
      expect(navigateMock).toHaveBeenCalledTimes(1);
    });
    expect(navigateMock).toHaveBeenCalledWith({
      href: '/food/library/foods?q=oats',
      replace: true,
    });
  });
});
