import { Suspense } from 'react';
import { CatchBoundary, lazyRouteComponent } from '@tanstack/react-router';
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

const originalLocation = window.location;

function stubLocationReload(): ReturnType<typeof vi.fn> {
  const reload = vi.fn(() => {
    // In a real browser, location.reload() starts unloading the document (firing pagehide);
    // jsdom's no-op reload leaves React 19 free to pre-warm the suspended tree synchronously.
    window.dispatchEvent(new Event('pagehide'));
  });
  // jsdom's Location is unforgeable, so swap the whole object for one with a spy.
  Object.defineProperty(window, 'location', { configurable: true, value: { reload } });
  return reload;
}

afterEach(() => {
  cleanup();
  resetLog();
  resetRouteChunkGuardForTests();
  sessionStorage.clear();
  Object.defineProperty(window, 'location', { configurable: true, value: originalLocation });
  vi.restoreAllMocks();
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

  it('reloads once on a visible-page chunk failure, shows RouteErrorScreen on a second failure without reloading again, and recovers on Try again', async () => {
    const user = userEvent.setup();
    const reload = stubLocationReload();

    const chunkMessage =
      'Failed to fetch dynamically imported module: https://app.local/assets/MoreHub-1.js';
    const chunkError = () => new TypeError(chunkMessage);

    // First failure on a visible page: TanStack Router preloads the route chunk, then renders it;
    // lazyRouteComponent sees the chunk error, reloads once, and suspends while the page reloads.
    const FirstGuarded = guardLazyRouteComponent(
      lazyRouteComponent(() => Promise.reject(chunkError())),
    );
    await FirstGuarded.preload?.();
    const firstView = render(
      <CatchBoundary getResetKey={() => 'first'} errorComponent={RouteErrorScreen}>
        <Suspense fallback={<p>Loading route</p>}>
          <FirstGuarded />
        </Suspense>
      </CatchBoundary>,
    );

    expect(reload).toHaveBeenCalledTimes(1);
    expect(sessionStorage.getItem(`tanstack_router_reload:${chunkMessage}`)).toBe('1');
    expect(
      screen.queryByRole('heading', { level: 2, name: ROUTE_ERROR_COPY.chunkTitle }),
    ).not.toBeInTheDocument();
    expect(pendingLogEntries()).toEqual([]);
    firstView.unmount();

    // Simulate the reloaded visible page (same tab sessionStorage, fresh page state).
    resetRouteChunkGuardForTests();

    // Second failure after the reload (sessionStorage flag already set): does NOT reload again,
    // throws into CatchBoundary, and renders the calm RouteErrorScreen.
    const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    let shouldFail = true;
    const SecondGuarded = guardLazyRouteComponent(
      lazyRouteComponent(() =>
        shouldFail
          ? Promise.reject(chunkError())
          : Promise.resolve({ default: () => <h1>Recovered page</h1> }),
      ),
    );
    invalidateMock.mockImplementationOnce(async () => {
      await SecondGuarded.preload?.();
    });

    await SecondGuarded.preload?.();
    render(
      <CatchBoundary getResetKey={() => 'second'} errorComponent={RouteErrorScreen}>
        <Suspense fallback={<p>Loading route</p>}>
          <SecondGuarded />
        </Suspense>
      </CatchBoundary>,
    );

    expect(
      await screen.findByRole('heading', { level: 2, name: ROUTE_ERROR_COPY.chunkTitle }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('heading', { level: 1, name: ROUTE_ERROR_COPY.pageHeading }),
    ).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Try again' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: ROUTE_ERROR_COPY.reloadLabel })).toBeInTheDocument();
    expect(reload).toHaveBeenCalledTimes(1);
    expect(pendingLogEntries()).toContainEqual(
      expect.objectContaining({
        level: 'error',
        area: 'app',
        code: 'route.chunk_failed',
        data: { error: 'TypeError' },
      }),
    );

    // Recovery: once the chunk is reachable again, Try again invalidates (preloads) and resets.
    shouldFail = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(
      await screen.findByRole('heading', { level: 1, name: 'Recovered page' }),
    ).toBeInTheDocument();
    expect(reload).toHaveBeenCalledTimes(1);
    consoleErrorSpy.mockRestore();
  });

  it('keeps the pagehide/pageshow reset rule intact for a real lazyRouteComponent', async () => {
    const reload = stubLocationReload();

    const chunkMessage =
      'Failed to fetch dynamically imported module: https://app.local/assets/TrainHub-2.js';
    const Guarded = guardLazyRouteComponent(
      lazyRouteComponent(() => Promise.reject(new TypeError(chunkMessage))),
    );

    // While unloading (pagehide), the guard suppresses preload, reload-once, and error rendering.
    act(() => {
      window.dispatchEvent(new Event('pagehide'));
    });
    expect(Guarded.preload).toBeUndefined();
    const hiddenView = render(
      <CatchBoundary getResetKey={() => 'hidden'} errorComponent={RouteErrorScreen}>
        <Suspense fallback={<p>Loading route</p>}>
          <Guarded />
        </Suspense>
      </CatchBoundary>,
    );
    expect(reload).not.toHaveBeenCalled();
    expect(
      screen.queryByRole('heading', { level: 2, name: ROUTE_ERROR_COPY.chunkTitle }),
    ).not.toBeInTheDocument();
    hiddenView.unmount();

    // After pageshow (bfcache restore), the guard resets and visible-page reload-once works again.
    act(() => {
      window.dispatchEvent(new Event('pageshow'));
    });
    expect(Guarded.preload).toBeTypeOf('function');
    await Guarded.preload?.();
    render(
      <CatchBoundary getResetKey={() => 'restored'} errorComponent={RouteErrorScreen}>
        <Suspense fallback={<p>Loading route</p>}>
          <Guarded />
        </Suspense>
      </CatchBoundary>,
    );
    expect(reload).toHaveBeenCalledTimes(1);
    expect(
      screen.queryByRole('heading', { level: 2, name: ROUTE_ERROR_COPY.chunkTitle }),
    ).not.toBeInTheDocument();
  });
});
