import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
} from '@tanstack/react-router';
import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  PIN_MAX_VIEWPORT_SHARE,
  PIN_REPIN_VIEWPORT_SHARE,
  PageHeader,
  type PageHeaderProps,
} from './PageHeader';

function renderWithRouter(props: PageHeaderProps) {
  const rootRoute = createRootRoute({ component: () => <PageHeader {...props} /> });
  const indexRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/',
    component: () => null,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([indexRoute]),
    history: createMemoryHistory({ initialEntries: ['/'] }),
  });
  return render(<RouterProvider router={router} />);
}

let headerHeight = 0;
function stubLayout(viewportHeight: number, height: number) {
  headerHeight = height;
  vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(viewportHeight);
  vi.spyOn(HTMLElement.prototype, 'offsetHeight', 'get').mockImplementation(function (
    this: HTMLElement,
  ) {
    return this.tagName === 'HEADER' ? headerHeight : 0;
  });
}

async function header() {
  return (await screen.findByRole('heading', { level: 1 })).closest('header') as HTMLElement;
}

describe('PageHeader pin guard (Q3-1-1)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('caps a pinned header at a quarter of the viewport height', () => {
    expect(PIN_MAX_VIEWPORT_SHARE).toBe(0.25);
  });

  it('pins a header that covers at most a quarter of the viewport', async () => {
    stubLayout(844, 120);
    renderWithRouter({ title: 'Today', sticky: true });
    const el = await header();
    expect(el).toHaveAttribute('data-pinned', 'true');
    expect(el.className).toMatch(/(^|\s)sticky(\s|$)/);
  });

  it('lets a header taller than a quarter of the viewport scroll away, keeping its frame', async () => {
    // 200% text on a 390×844 phone: the measured Today header was 248 px, over the 211 px cap.
    stubLayout(844, 248);
    renderWithRouter({ title: 'Today', sticky: true });
    const el = await header();
    expect(el).toHaveAttribute('data-pinned', 'false');
    expect(el.className).not.toMatch(/(^|\s)sticky(\s|$)/);
    // The frame (padding, hairline, background) stays, so dropping the pin moves nothing.
    expect(el.className).toContain('border-b');
    expect(el.className).toContain('bg-surface');
  });

  it('re-pins when the viewport grows past the cap again', async () => {
    stubLayout(500, 200);
    renderWithRouter({ title: 'Today', sticky: true });
    const el = await header();
    expect(el).toHaveAttribute('data-pinned', 'false');
    vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(1000);
    act(() => {
      window.dispatchEvent(new Event('resize'));
    });
    expect(el).toHaveAttribute('data-pinned', 'true');
    expect(el.className).toMatch(/(^|\s)sticky(\s|$)/);
  });

  it('does not flip on a toolbar-sized resize: unpins above 25%, re-pins only at 22% or less', async () => {
    expect(PIN_REPIN_VIEWPORT_SHARE).toBe(0.22);
    const resizeTo = (vh: number) => {
      vi.spyOn(window, 'innerHeight', 'get').mockReturnValue(vh);
      act(() => {
        window.dispatchEvent(new Event('resize'));
      });
    };
    // A 180 px header on a 700 px Safari viewport (toolbar shown) is 25.7%: over the cap, so it unpins.
    stubLayout(700, 180);
    renderWithRouter({ title: 'Food diary', sticky: true });
    const el = await header();
    expect(el).toHaveAttribute('data-pinned', 'false');
    // Scrolling collapses the toolbar: 790 px makes it 22.8%, under the cap but not under the re-pin share.
    resizeTo(790);
    expect(el).toHaveAttribute('data-pinned', 'false');
    resizeTo(700);
    expect(el).toHaveAttribute('data-pinned', 'false');
    // A real change (landscape to portrait, or smaller text) still re-pins once it fits 22% or less.
    resizeTo(820);
    expect(el).toHaveAttribute('data-pinned', 'true');
    // Pinned, it keeps the 25% cap: 22.8% stays pinned, and only over 25% unpins.
    resizeTo(790);
    expect(el).toHaveAttribute('data-pinned', 'true');
    resizeTo(700);
    expect(el).toHaveAttribute('data-pinned', 'false');
  });

  it('adds no pin state to a non-sticky header', async () => {
    stubLayout(844, 120);
    renderWithRouter({ title: 'Plain' });
    const el = await header();
    expect(el).not.toHaveAttribute('data-pinned');
    expect(el.className).not.toMatch(/(^|\s)sticky(\s|$)/);
  });
});

describe('PageHeader status slot (Q3-1-6)', () => {
  it('renders the status on the title row, in a 44 px slot, and hides it on desktop on request', async () => {
    renderWithRouter({
      title: 'More',
      status: <button type="button">Sync</button>,
      statusHideOnDesktop: true,
    });
    const slot = (await screen.findByRole('button', { name: 'Sync' })).closest(
      '[data-header-status]',
    ) as HTMLElement;
    expect(slot).not.toBeNull();
    expect(slot.className).toContain('h-[44px]');
    expect(slot.className).toContain('min-w-[44px]');
    expect(slot.className).toContain('lg:hidden');
    // Same wrapping group as the h1's column: beside the title, or under it when the title does not fit.
    const titleGroup = screen.getByRole('heading', { level: 1 }).parentElement?.parentElement;
    expect(titleGroup?.contains(slot)).toBe(true);
  });

  it('renders no slot when there is no status', async () => {
    const { container } = renderWithRouter({ title: 'More' });
    await screen.findByRole('heading', { level: 1 });
    expect(container.querySelector('[data-header-status]')).toBeNull();
  });
});
