# WARM-START — Today's cards without the 300 ms Suspense hold

Branch `Kav1n/warm-start` from `25c8cdb5`. The design is the "Not fixed: warm start" section of
[PERF-START](PERF-START.md). **Kept:** warm start clearly improves and cold start is not worse.

## What changed (`5f6b67db`)

- `lib/quietLazy.ts`: `retryableLazy` components have `preload()`. A mount after it finished renders the kept
  component directly, without `React.lazy`, chosen once per mount with `useState`. A preload never rejects, reports
  nothing and keeps nothing when it fails, so the card then does its own load, retry and Retry card (K36, K44, K57
  paths unchanged). `progress/TodayCardEntry.tsx` and the phone sync badge in `TodayPage.tsx` have their own version.
- Today card contributions carry `preload`. `app/preloadToday.ts` starts them: cards the user has not hidden and, on
  phones, the sync badge; then, once boot has predicted them, only the hinted notice cards.
- `app/boot.ts` calls it on `/` and `/today` and never waits. A throw is logged as `boot/preload.failed`.
- `vite.config.ts`: `preloadToday` joins the `app-shell` chunk group.

## Measurements

Full catalog, Linux Playwright, one heavy slot, base (`25c8cdb5` app code) then the change, ten visits each. Load is
the 1-minute average. p50 / p95 in ms.

### Warm start, iphone-webkit (`perf:startup`)

| Order in the slot | Build | p50 | p95 | Load |
|---|---|---:|---:|---:|
| 1 | base | 1,498 | 2,090 | 8.1 |
| 2 | change | 773 | 910 | 7.2 |
| 3 | change | 577 | 735 | 5.9 |
| 4 | base | 1,154 | 1,265 | 6.0 |

### Warm start by state, from marks in the page (probe, `.shots/warm-start/ws.perf.ts`)

"Meter" is the first Nutrition meter in the DOM, "settled" the last time a loading skeleton left, "harness" the
`perf:startup` style time (a frame after Playwright sees the meter).

| State | Build | Title (h1) | Meter | Settled | Harness |
|---|---|---|---|---|---|
| readiness prompts off | base | 174 / 500 | 487 / 823 | 526 / 856 | 1,391 / 1,522 |
| | change | 277 / 369 | 335 / 449 | 388 / 513 | 500 / 872 |
| readiness prompts on | base | 178 / 365 | 504 / 699 | 566 / 746 | 1,406 / 1,855 |
| | change | 295 / 391 | 341 / 450 | 431 / 534 | 547 / 807 |
| active workout | base | 157 / 297 | 490 / 615 | 543 / 659 | 1,153 / 1,766 |
| | change | 201 / 1,058 | 250 / 1,084 | 297 / 1,134 | 429 / 1,225 |

Two things to weigh:

- **The page title paints later, by about 45–115 ms at p50.** The first commit now holds the cards too, so there is
  one later, fuller first paint instead of a title and skeletons followed by the cards. The cards are complete about
  140–250 ms sooner. This is the one visible difference besides speed.
- In the DOM the gain is about 150–250 ms. The harness time gains more (about 700–900 ms in these runs) because the
  base also spent long between the meter appearing and the next frame. Do not read the harness gain as DOM time.

### Cold start

| Measure | base | change | Load base / change |
|---|---|---|---:|
| LCP, Chromium 390×844, 150 ms RTT, 1.6 Mbps, CPU 4×, no cache | 3,484 / 3,608 | 3,268 / 3,428 | 5.9 / 6.4 |
| Nutrition meter, same runs | 3,187 / 3,238 | 2,958 / 3,104 | |
| `perf:startup` cold, iphone-webkit, pair 1 | 2,678 / 5,158 | 2,117 / 3,062 | 8.1 / 7.2 |
| `perf:startup` cold, pair 2 | 1,821 / 1,875 | 1,414 / 3,590 | 6.0 / 5.9 |

The LCP probe is not the budget's Lighthouse run (`perf:lcp` was not run). Cold start is no worse at p50 in any pair.
p95 moved both ways in the iPhone pairs.

## One behaviour difference in WebKit: the `load` event

Boot now imports chunks before the window's `load` event, and WebKit holds `load` while a module import is pending
(Chromium did not in this run). The app renders either way, since the entry module has already run. The effect is
that a slow card or badge chunk now also delays `load`, and with it Safari's progress bar and the service worker
registration (`workbox-window` waits for `load`). Nothing else in the app listens for it.

It showed as one spec failing on both WebKit projects: `shell.spec.ts:549` holds the sync badge chunk and then waited
for `load`. It now waits for `domcontentloaded` in that one `goto`. Its assertions are unchanged: the header boxes do
not move when the held badge arrives, and the sidebar badge is never fetched.

## Review points, one by one

1. Taken: the kept component renders without `lazy`, chosen once per mount.
2. `account.kitCheck`, `settings.install`, `checkin.due`, the training card, Progress and the phone sync badge are
   covered. **Not covered:** the shell's `ActiveWorkoutSlot` with `ActiveWorkoutBar`, `ReadinessBridge` and
   `GymSwitcher` inside the training card, and the desktop `SidebarSyncBadge`.
3. Measured with readiness on and off and with an active workout: skeletons are gone 47–90 ms after the meter in
   every state, so no skeleton waits out another hold. **The nested boundaries themselves were not timed.** They have
   `null` fallbacks, which the "settled" mark cannot see. By React's rule the floating workout bar and the readiness
   bridge can still appear one hold after the cards, as before this change. Two or more gyms were not measured.
4. Preloads end in a handled rejection. `chunk-unload`, `nutrition-today` and `sync` are in the browser run below; no
   spec was changed for them. The one spec change is the `load` wait above.
5. Taken: hidden cards and unpredicted notices are skipped, and the badge is preloaded on phones only.

A browser may remember a failed module import for the life of the page. A preload that fails would then make the
card's own first load fail too, and the card shows Retry as it does for a failed first load today. Not seen or tested.

## Diary row memo (optional, not done)

Entry rows get new record objects on every read, and `onToggleSelected` and `onOpenEntry` close over page state, so a
memo needs a comparison by record content and two stabilised callbacks, with its own before and after slot. Not small.
It stays a follow-up; how much of the desktop recent-food tap it would save is not measured.

## Separate fix on this branch (`949b636a`)

PERF-START review finding 1: the number formatter cache shared one key between an explicit locale and no locale. It
stands without the warm-start change. The same commit corrects the three wording nits in PERF-START.md.

## Tests without timing

`quietLazy.preload.test.tsx` (card in the first commit after preload; fallback without it; failed preload still ends
in the card boundary), `TodayCardEntry.preload.test.tsx`, `preloadToday.test.ts` (every Today card has a preload;
hidden and unpredicted cards are skipped) and three cases in `boot.test.ts`. The seven preload and boot-call cases
run against the old sources failed; `preloadToday.test.ts` cannot load there.

## Checks

| Check | Result |
|---|---|
| Prettier on the changed files and `apps/web/src`, `npm run typecheck` | pass |
| `LINT_BASE=25c8cdb5 npm run lint:changed` | pass |
| `vitest run apps/web/src/app apps/web/src/lib apps/web/src/features --maxWorkers=2` | 2,224 tests; see below |
| `npm run build` (fixture catalog, restored), `check:bundle` | pass, 14.59 KB gzip headroom (14.97 before) |
| `npm run perf:chunks` | exit 0; Today cards 5/6 lazy chunks, depth 3/4, no cycles |
| `chunk-unload`, `chunk-recover`, `route-error`, `nutrition-today`, `sync`, `smoke`, `db-sw`, `journeys/offline`, `console-guard`, three projects | 116 passed, 4 skipped |
| `ui-refresh-today`, `shell`, `page-header-stable`, `onboarding-install`, `checkin-states`, `nutrition-wellbeing`, `wellbeing-wellbeing`, `db-csp`, three projects | 185 passed, 14 skipped, 2 failed (`shell.spec.ts:549`, above) |
| `shell.spec.ts` again after the `load` change, three projects | 78 passed |

One unit run had one failure, `StrengthDetail.test.tsx` "gives the chart a text summary and a table toggle", with the
host load near 8. The file passed alone (11 of 11) and two further runs of `apps/web/src/features` passed 1,898 of
1,898. The test does not touch Today. Treated as a flake; its cause was not looked into.

No budget, dependency, stored data or sync change. The full E2E suite, full CI and `perf:lcp` were not run.
