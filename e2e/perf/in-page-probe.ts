import type { Page } from '@playwright/test';

/**
 * In-page interaction timing probe for `e2e/perf/interactions.perf.ts` (K97).
 *
 * `start(condition)` installs capture-phase `pointerdown`/`click` listeners to record
 * `event.timeStamp` and starts a per-frame `requestAnimationFrame` loop inside the page.
 * Once the input event arrives and `condition` becomes true, the frame callback schedules a
 * `MessageChannel` macrotask so the timestamp is captured in the next event loop turn
 * immediately after the browser finishes style, layout, and paint for that frame (avoiding
 * `setTimeout(0)`'s 4 ms clamping and completely excluding Playwright's IPC/expect round-trips).
 *
 * `finish()` waits for both the in-page paint sample (`inPageMs`) and the legacy 2nd-rAF
 * boundary (`legacyMs`, plus Chromium's Event Timing `PerformanceObserver` duration) so
 * callers can report the primary metric alongside the companion comparison metric.
 */

export type ProbeCondition =
  | { readonly kind: 'set-checkbox'; readonly checked: boolean }
  | { readonly kind: 'added-toast' }
  | { readonly kind: 'tab-heading'; readonly target: 'train' | 'today' }
  | { readonly kind: 'add-food-panel' }
  | { readonly kind: 'number-pad' }
  | { readonly kind: 'selector-text'; readonly selector: string; readonly text: string };

export interface ProbeSample {
  /** Primary reported latency (Chromium: Event Timing; WebKit: in-page rAF + MessageChannel). */
  readonly reportedMs: number;
  /** In-page latency from `event.timeStamp` to the post-rAF `MessageChannel` paint task. */
  readonly inPageMs: number;
  /** Legacy latency from `event.timeStamp` to the 2nd rAF after `finish()` is called. */
  readonly legacyMs: number;
  /** Chromium Event Timing max duration, or null when unavailable. */
  readonly eventTimingMs: number | null;
}

export interface ProbeHandle {
  readonly start: (condition: ProbeCondition) => Promise<void>;
  readonly finish: () => Promise<ProbeSample>;
}

interface WindowProbeState {
  eventTs: number | null;
  maxEventDuration: number | null;
  firstFrameMs: number | null;
  inPageMs: number | null;
  inPageDone: Promise<void>;
  resolveInPage: () => void;
  rafId: number | null;
  cancelled: boolean;
  cleanup: () => void;
}

export function createTimingProbe(page: Page, browserName: string): ProbeHandle {
  return {
    start: async (condition: ProbeCondition) => {
      await page.evaluate(
        ({ useEventTiming, cond }) => {
          const w = window as unknown as { __q4Probe?: WindowProbeState };
          w.__q4Probe?.cleanup();

          const isVisibleRect = (el: Element | null): el is HTMLElement => {
            if (!(el instanceof HTMLElement)) return false;
            const rect = el.getBoundingClientRect();
            return rect.width > 0 && rect.height > 0;
          };

          const isSatisfied = (): boolean => {
            switch (cond.kind) {
              case 'set-checkbox': {
                const row = document.querySelector('[data-ui="set-row"]');
                if (!(row instanceof HTMLElement)) return false;
                const wantAttr = cond.checked ? 'true' : 'false';
                if (row.dataset.completed !== wantAttr) return false;
                const cb = row.querySelector('input[type="checkbox"]');
                return cb instanceof HTMLInputElement && cb.checked === cond.checked;
              }
              case 'added-toast': {
                const toast = document.querySelector('[data-ui="toast"]');
                if (!isVisibleRect(toast)) return false;
                return /^Added .+ to /i.test(toast.textContent.trim());
              }
              case 'tab-heading': {
                const h1 = document.querySelector('h1');
                if (!isVisibleRect(h1)) return false;
                const re = cond.target === 'train' ? /Train/i : /Today/i;
                if (!re.test(h1.textContent)) return false;
                const href = cond.target === 'train' ? '/train' : '/today';
                const nav = document.querySelector(
                  `nav[aria-label="Primary navigation"] a[href="${href}"][aria-current="page"], ` +
                    `nav[aria-label="Bottom navigation"] a[href="${href}"][aria-current="page"]`,
                );
                return nav !== null;
              }
              case 'add-food-panel': {
                const el = document.querySelector(
                  '[role="tablist"][aria-label="Ways to add food"]',
                );
                return isVisibleRect(el);
              }
              case 'number-pad': {
                const el = document.querySelector('[role="group"][aria-label="Set value keypad"]');
                return isVisibleRect(el);
              }
              case 'selector-text': {
                const el = document.querySelector(cond.selector);
                if (!isVisibleRect(el)) return false;
                return el.textContent.includes(cond.text);
              }
            }
          };

          let resolveInPage = () => {};
          const inPageDone = new Promise<void>((resolve) => {
            resolveInPage = resolve;
          });

          const state: WindowProbeState = {
            eventTs: null,
            maxEventDuration: null,
            firstFrameMs: null,
            inPageMs: null,
            inPageDone,
            resolveInPage,
            rafId: null,
            cancelled: false,
            cleanup: () => {},
          };

          const onInput = (ev: Event) => {
            if (state.eventTs === null) state.eventTs = ev.timeStamp;
          };
          window.addEventListener('pointerdown', onInput, { capture: true });
          window.addEventListener('click', onInput, { capture: true });

          let observer: PerformanceObserver | null = null;
          if (useEventTiming && typeof PerformanceObserver !== 'undefined') {
            try {
              observer = new PerformanceObserver((list) => {
                for (const entry of list.getEntries()) {
                  if (
                    entry.name === 'click' ||
                    entry.name === 'pointerup' ||
                    entry.name === 'pointerdown'
                  ) {
                    state.maxEventDuration = Math.max(state.maxEventDuration ?? 0, entry.duration);
                  }
                }
              });
              observer.observe({
                type: 'event',
                buffered: false,
                durationThreshold: 0,
              } as PerformanceObserverInit);
            } catch {
              observer = null;
            }
          }

          const checkFrame = () => {
            if (state.cancelled) return;
            if (state.eventTs !== null && isSatisfied()) {
              state.firstFrameMs = Math.max(0, performance.now() - state.eventTs);
              const channel = new MessageChannel();
              channel.port1.onmessage = () => {
                if (state.cancelled) return;
                const now = performance.now();
                state.inPageMs = Math.max(0, now - (state.eventTs ?? now));
                state.resolveInPage();
              };
              channel.port2.postMessage(null);
              return;
            }
            state.rafId = requestAnimationFrame(checkFrame);
          };
          state.rafId = requestAnimationFrame(checkFrame);

          state.cleanup = () => {
            state.cancelled = true;
            if (state.rafId !== null) {
              cancelAnimationFrame(state.rafId);
              state.rafId = null;
            }
            window.removeEventListener('pointerdown', onInput, { capture: true });
            window.removeEventListener('click', onInput, { capture: true });
            observer?.disconnect();
            state.resolveInPage();
          };
          w.__q4Probe = state;
        },
        { useEventTiming: browserName === 'chromium', cond: condition },
      );
    },
    finish: async () => {
      return page.evaluate(
        (useEventTiming) =>
          new Promise<ProbeSample>((resolve) => {
            const w = window as unknown as { __q4Probe?: WindowProbeState };
            const probe = w.__q4Probe;

            const legacyDone = new Promise<number>((resolveLegacy) => {
              requestAnimationFrame(() => {
                requestAnimationFrame(() => {
                  const now = performance.now();
                  const ms = probe && probe.eventTs !== null ? Math.max(0, now - probe.eventTs) : 0;
                  resolveLegacy(ms);
                });
              });
            });

            const inPageWait = probe
              ? Promise.race([
                  probe.inPageDone,
                  new Promise<void>((r) => {
                    window.setTimeout(r, 250);
                  }),
                ])
              : Promise.resolve();

            void Promise.all([legacyDone, inPageWait]).then(([legacyRaw]) => {
              const legacyMs = Number(legacyRaw.toFixed(2));
              const inPageMs = Number((probe?.inPageMs ?? legacyRaw).toFixed(2));
              const eventTimingMs =
                useEventTiming && probe && probe.maxEventDuration !== null
                  ? Number(probe.maxEventDuration.toFixed(2))
                  : null;
              const reportedMs = useEventTiming ? (eventTimingMs ?? legacyMs) : inPageMs;
              probe?.cleanup();
              resolve({ reportedMs, inPageMs, legacyMs, eventTimingMs });
            });
          }),
        browserName === 'chromium',
      );
    },
  };
}
