import { act, cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { pendingLogEntries, resetLog } from '@/lib/log';
import {
  guardLazyRouteComponent,
  installPreloadErrorLogger,
  resetRouteChunkGuardForTests,
} from './routeChunkGuard';
import { ROUTE_ERROR_COPY } from './routeErrorCopy';
import { RouteErrorScreen } from './RouteErrorScreen';

const invalidateMock = vi.fn<() => Promise<void>>(() => Promise.resolve());

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/react-router')>();
  return {
    ...actual,
    useRouter: () => ({ invalidate: invalidateMock }),
  };
});

afterEach(() => {
  cleanup();
  resetLog();
  resetRouteChunkGuardForTests();
  invalidateMock.mockReset();
  invalidateMock.mockResolvedValue(undefined);
});

describe('RouteErrorScreen & routeChunkGuard', () => {
  it('renders calm chunk-error copy without exposing raw error text or stacks and logs a code', async () => {
    const user = userEvent.setup();
    const reset = vi.fn();
    const onReload = vi.fn();
    const secretErr = new TypeError(
      'Failed to fetch dynamically imported module: https://app.local/assets/SecretChunk-123.js',
    );
    secretErr.stack = 'TypeError: secret stack line';

    render(<RouteErrorScreen error={secretErr} reset={reset} onReload={onReload} />);

    expect(
      screen.getByRole('heading', { level: 1, name: ROUTE_ERROR_COPY.pageHeading }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 2, name: ROUTE_ERROR_COPY.chunkTitle }),
    ).toBeInTheDocument();
    expect(screen.getByText(ROUTE_ERROR_COPY.chunkDescription)).toBeInTheDocument();

    // Never show raw error message, URL, or stack trace.
    expect(document.body.textContent).not.toContain('SecretChunk-123');
    expect(document.body.textContent).not.toContain('secret stack line');
    expect(document.body.textContent).not.toContain('Failed to fetch');

    expect(pendingLogEntries()).toContainEqual(
      expect.objectContaining({
        level: 'error',
        area: 'app',
        code: 'route.chunk_failed',
        data: { error: 'TypeError' },
      }),
    );

    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(invalidateMock).toHaveBeenCalledTimes(1);
    expect(reset).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole('button', { name: ROUTE_ERROR_COPY.reloadLabel }));
    expect(onReload).toHaveBeenCalledTimes(1);
  });

  it('uses generic copy and route.error code for non-chunk errors', () => {
    const err = new Error('Sensitive internal failure');
    render(<RouteErrorScreen error={err} reset={vi.fn()} />);

    expect(
      screen.getByRole('heading', { level: 2, name: ROUTE_ERROR_COPY.genericTitle }),
    ).toBeInTheDocument();
    expect(screen.getByText(ROUTE_ERROR_COPY.genericDescription)).toBeInTheDocument();
    expect(document.body.textContent).not.toContain('Sensitive internal failure');
    expect(pendingLogEntries()).toContainEqual(
      expect.objectContaining({
        level: 'error',
        area: 'app',
        code: 'route.error',
        data: { error: 'Error' },
      }),
    );
  });

  it('skips lazy route rendering, reload-once, preload, and error logging after pagehide until pageshow', () => {
    const innerRender = vi.fn(() => {
      throw new TypeError('Importing a module script failed.');
    });
    const innerPreload = vi.fn(() => Promise.resolve());
    const fakeLazy = Object.assign(innerRender, { preload: innerPreload });
    const Guarded = guardLazyRouteComponent(fakeLazy);

    // Before pagehide: preload delegates to inner component.
    expect(Guarded.preload).toBe(innerPreload);

    // Trigger pagehide (outgoing navigation): Guarded skips rendering and preloading, and
    // RouteErrorScreen logs nothing.
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });

    expect(Guarded.preload).toBeUndefined();
    const view = render(<Guarded />);
    expect(innerRender).not.toHaveBeenCalled();
    view.unmount();

    const errView = render(
      <RouteErrorScreen
        error={new TypeError('Importing a module script failed.')}
        reset={vi.fn()}
      />,
    );
    expect(errView.container.firstChild).toBeNull();
    expect(pendingLogEntries()).toEqual([]);
    errView.unmount();

    // After pageshow (bfcache restore): guard resets.
    act(() => {
      window.dispatchEvent(new Event('pageshow'));
    });
    expect(Guarded.preload).toBe(innerPreload);
  });

  it('logs vite:preloadError without calling preventDefault and stays quiet after pagehide', () => {
    installPreloadErrorLogger();

    const event = new Event('vite:preloadError', { cancelable: true });
    Object.defineProperty(event, 'payload', { value: new TypeError('chunk preload failed') });
    window.dispatchEvent(event);

    expect(event.defaultPrevented).toBe(false);
    expect(pendingLogEntries()).toContainEqual(
      expect.objectContaining({
        level: 'warn',
        area: 'app',
        code: 'route.preload_failed',
        data: { error: 'TypeError' },
      }),
    );

    resetLog();
    window.dispatchEvent(new Event('pagehide'));
    const unloadingEvent = new Event('vite:preloadError', { cancelable: true });
    Object.defineProperty(unloadingEvent, 'payload', { value: new TypeError('aborted') });
    window.dispatchEvent(unloadingEvent);

    expect(unloadingEvent.defaultPrevented).toBe(false);
    expect(pendingLogEntries()).toEqual([]);
  });
});
