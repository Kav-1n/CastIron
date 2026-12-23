# WARM-START review (25c8cdb5..9be014f8)

## Verdict: PASS WITH NITS

The preload does what the note says, the number format finding is fixed, and no flash or new layout shift showed. One
low-severity side effect (finding 1) is worth the small change before or after merge.

## Findings

1. **Low, `apps/web/src/app/boot.ts` (the two `preload` calls) with `apps/web/src/app/pwa.ts` (`wb.register()`): a
   card chunk that never answers on a first visit keeps the service worker from registering in WebKit.**
   - `wb.register()` waits for `load`, and WebKit holds `load` while the preload's import is pending.
   - iPhone WebKit, first visit, the Nutrition chunk request held: after 20 s there was **no registration**, with
     `readyState` `interactive`. The base registered and was active under the same hold. Both builds showed the page
     with that one card as a skeleton.
   - So offline use is put off for as long as the request hangs. The app sets no upper bound; the browser's own
     timeout was not measured. A slow connection that still moves only delays it by the chunk's download time.
   - App updates are not put off in practice: a controlled page reads its chunks from the precache, and the browser
     checks `/sw.js` on navigation by itself. Only our "Update ready" check waits for `register()`.
   - Smallest fix, tried as a temporary patch in `main.tsx`: preload only when no first install is at stake.
     `if ('serviceWorker' in navigator && navigator.serviceWorker.controller === null) return;` before
     `preloadToday(noticeHints)`. With it the held-chunk first visit registered (active), and warm visits still
     rendered without card fallbacks (same frame sequence as the branch).
   - Cost of that fix: first visits lose the preload's cold gain, and E2E with service workers blocked no longer runs
     the preload path (the `shell.spec.ts` change would then not be needed). To keep both, `pwa.ts` could instead
     register on `load` or after about 10 s with `immediate: true`. That variant was not tried.
2. **Nit, `docs/notes/WARM-START.md` ("One behaviour difference in WebKit"):** it names the delayed registration but
   not that a hung chunk blocks it with no bound.

## Number format fix (`949b636a`): pass

`format.ts` now keeps no-locale entries under `default <language>`. With the old `format.ts` the new test fails
(`1,25` for `1.25`); with the fix it passes.

## The five design points (`5f6b67db`)

1. Loaded component rendered without `lazy`, chosen once per mount: yes (`quietLazy.ts`, `TodayCardEntry.tsx`, the
   badge in `TodayPage.tsx`).
2. Coverage: every Today card and the phone badge. Not covered, as the note says: `ActiveWorkoutSlot` and its bar,
   `ReadinessBridge`, `GymSwitcher`, the desktop badge. In the frame records the workout bar arrived in the same
   frame as the card data.
3. Gain measured again by the author with readiness on and off and an active workout. Frame records below agree.
4. A preload never rejects and keeps nothing when it fails. Tried on iPhone WebKit, service workers blocked:
   - first request of the Nutrition chunk aborted: the card rendered (2 requests on both builds);
   - all requests aborted: Retry card (3 requests, base 2); unblocked, **Try again** recovered on both builds.
   The browser did not remember the failed import here. Real Safari and Chromium were not tried.
5. A hidden Nutrition card: its chunk was not requested. Order in the DOM comes from the preference as before.

By reading only, not run: a sign-out or wipe during boot (preload imports code and reads only the card preference;
no card module reads the database or boot snapshot at module level), and an update waiting (the old worker serves its
own precache). Back/forward cache is **not verified**: a leave-and-come-back probe with a hung chunk gave harness
failures or did not navigate back, on the base too.

## Trade: later title, earlier cards

Per-frame record of a warm visit, iPhone WebKit, heavy a11y dataset with an active workout, three visits per build:

| First frame with | base (ms) | change (ms) |
|---|---|---|
| title | 219 / 200 / 150 | 299 / 269 / 149 |
| all cards filled | 808 / 797 / 801 | 434 / 426 / 256 |

The trade is fair. Screenshots go blank, then the skeleton page, then content, with no flash. The change skips the
Suspense fallback and paints the cards' own loading state first. Height changes between first and final frame in view
(a notice 268 to 290 px) happen on the base too. These are Linux Playwright numbers on a shared host, not an iPhone.

## `shell.spec.ts`

It proves the same thing. The badge is still held when Today mounts, so the header shows the lazy fallback, and every
assertion is unchanged. Only the wait moved from `load` to `domcontentloaded`.

## `perf:lcp`

Run once on the branch, fixture catalog, 5 runs per case, load 0.8-2.0. All four pass the 2,000 ms budget: A cold 962,
A warm 486, B cold 922, B warm 164 ms (medians); CLS at most 0.01. Not run on the base, so it shows budget, not gain.

## Checks

| Check | Result |
|---|---|
| Prettier on the changed files, `npm run typecheck` | pass |
| `LINT_BASE=25c8cdb5 npm run lint:changed` | pass (31 files) |
| `vitest run` on `app`, `lib`, `features/today`, `features/progress` | 62 files, 573 passed |
| Heavy job 1: builds of base and change, probes, `perf:lcp` | probes 7 and 5 passed, `perf:lcp` pass |
| Heavy job 2: base, change and patched build probes | patch 4 passed; base 1 passed; change 1 failed (`goBack` "Frame load interrupted", see above) |

Temporary specs and the temporary patch were removed. Not run: the author's browser specs again, full E2E, full CI,
speed measurements.
