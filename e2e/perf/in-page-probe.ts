import type { Page } from '@playwright/test';

/**
 * In-page interaction timing probe for `e2e/perf/interactions.perf.ts` (K97).
 *
 * `start(condition)` installs capture-phase `pointerdown`/`click` listeners to record
 * `event.timeStamp` and starts a per-frame `requestAnimationFrame` loop inside the page.
 * Once the input event arrives and `condition` becomes true, the frame callback schedules a
 * `MessageChannel` macrotask so the timestamp marks the end of the frame's main-thread rendering
 * work (style, layout, and paint steps of "update the rendering"), before off-thread compositing
 * and presentation on screen (avoiding `setTimeout(0)`'s 4 ms clamping and excluding Playwright's
 * IPC/expect round-trips).
 *
 * `finish()` waits up to `IN_PAGE_WAIT_MS` for the in-page sample and returns `inPageMs: null` if
 * the predicate never matched — never silently falling back to the legacy 2nd-rAF boundary
 * (`legacyMs`). Callers fail the test loudly when `inPageMs === null`. The wait matches the longest
 * wait the spec itself allows an interaction (20 s), so a slow interaction yields a slow sample, not
 * an error. The wait does not add to the sample: the timestamp is taken in the matching frame. When
 * the predicate has already matched, `finish()` returns after about two frames.
 *
 * Both engines report `inPageMs` as the verdict (`reportedMs`). Chromium also records Event Timing
 * (`eventTimingMs`) as a companion number; it never replaces a missing in-page sample.
 */

/** Longest wait the spec allows an interaction (`interactions.perf.ts`, e.g. `toBeChecked`). */
const IN_PAGE_WAIT_MS = 20_000;

export type ProbeCondition =
  | { readonly kind: 'set-checkbox'; readonly checked: boolean }
  | { readonly kind: 'added-toast' }
  | { readonly kind: 'tab-heading'; readonly target: 'train' | 'today' }
  | { readonly kind: 'add-food-panel' }
  | { readonly kind: 'number-pad' };

export interface ProbeSample {
  /** Verdict latency on every engine: equals `inPageMs` (null if the predicate never matched). */
  readonly reportedMs: number | null;
  /** End of frame's main-thread rendering work (rAF + MessageChannel), or null if unmatched. */
  readonly inPageMs: number | null;
  /** Legacy latency from `event.timeStamp` to the 2nd rAF after `finish()` is called. */
  readonly legacyMs: number;
  /** Companion only: Chromium Event Timing max duration, or null when unavailable (WebKit). */
  readonly eventTimingMs: number | null;
  /** Predicate kind passed to `start()`, or `probe-missing` when `start()` did not run. */
  readonly conditionKind: ProbeConditionKind;
}

/** Predicate kind, plus `probe-missing` when `finish()` finds no probe state in the page. */
export type ProbeConditionKind = ProbeCondition['kind'] | 'probe-missing';

export interface ProbeHandle {
  readonly start: (condition: ProbeCondition) => Promise<void>;
  readonly finish: () => Promise<ProbeSample>;
}

interface WindowProbeState {
  eventTs: number | null;
  maxEventDuration: number | null;
  inPageMs: number | null;
  conditionKind: ProbeCondition['kind'];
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
            }
          };

          let resolveInPage = () => {};
          const inPageDone = new Promise<void>((resolve) => {
            resolveInPage = resolve;
          });

          const state: WindowProbeState = {
            eventTs: null,
            maxEventDuration: null,
            inPageMs: null,
            conditionKind: cond.kind,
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
        ({ useEventTiming, waitMs }) =>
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

            let waitTimer: number | undefined;
            const inPageWait = probe
              ? Promise.race([
                  probe.inPageDone,
                  new Promise<void>((r) => {
                    waitTimer = window.setTimeout(r, waitMs);
                  }),
                ]).finally(() => {
                  window.clearTimeout(waitTimer);
                })
              : Promise.resolve();

            void Promise.all([legacyDone, inPageWait]).then(([legacyRaw]) => {
              const legacyMs = Number(legacyRaw.toFixed(2));
              const inPageMs =
                probe && probe.inPageMs !== null ? Number(probe.inPageMs.toFixed(2)) : null;
              const eventTimingMs =
                useEventTiming && probe && probe.maxEventDuration !== null
                  ? Number(probe.maxEventDuration.toFixed(2))
                  : null;
              const reportedMs = inPageMs;
              const conditionKind: ProbeConditionKind = probe?.conditionKind ?? 'probe-missing';
              probe?.cleanup();
              resolve({ reportedMs, inPageMs, legacyMs, eventTimingMs, conditionKind });
            });
          }),
        { useEventTiming: browserName === 'chromium', waitMs: IN_PAGE_WAIT_MS },
      );
    },
  };
}
