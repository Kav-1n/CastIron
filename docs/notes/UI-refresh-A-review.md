VERDICT: FIX NEEDED

# UI-refresh Part A review, round 1

Reviewer: Claude Opus (task_61e288bd15d2). Branch `Kav1n/ui-refresh-a-review` at eea41f1 (same commit as
`origin/Kav1n/ui-refresh-a`). Base dbb8740; reviewed `git diff dbb8740...HEAD` (80 files). Review only, no fixes.

## Summary

Part A delivers the shell, sidebar, tab bar, Today rail, TD-4 and the shared ui/ refresh close to the
graphite-lavender direction, inside the bundle cap and with clean axe, contrast and unit runs. Four things block a
pass: the check-in-due notice is not height-reserved (CLS 0.13 at 390), stale boot hints leave an empty grey box on
later Today visits, Prettier fails (so `npm run ci` fails), and the rail partition breaks Customize reorder on phone.

Counts: 4 major, 3 minor, 10 nits.

## Checks run

All commands ran on the HEAD worktree with Node 26; logs in `/tmp/uira/`. Probes live in
`.shots/UI-refresh-A-review/` (not committed).

| Check | Result |
|---|---|
| `npm run data:check` | 0 |
| `npm run typecheck` | 0 |
| ESLint on the 72 changed source files | 0 |
| `npx prettier --check` on the changed files | **FAIL**: `apps/web/src/features/today/layout.ts` (issue 3) |
| `npm run build` | 0 |
| Bundle (`sizes.mjs`) | PASS, see below |
| Vitest, the 22 changed or added test files | 135/135 pass |
| `contrast.mjs` | 480 checks pass; light/dark theme parity identical |
| `docs/design/tokens.css` vs `apps/web/src/ui/tokens.css` | byte-identical |
| `e2e/ui-refresh-today.spec.ts`, desktop-chromium | 7/7 pass (CLS, rail, h1, 200% tab bar, TD-4, axe x3, Q1-BUG-1) |
| Shell-shared chunk graph | acyclic; `quietLazy` and `PageHeader` in shell-shared |
| Grep of added lines for hex, `rgb(`, `hsl(`, `white`, `black` | clean |
| Chunk names | kept (ActiveWorkoutBar, TodayWeightCard, lazyPages, CustomizeTodaySheet, noticeHints, Sparkline, ...) |
| My probes a to j (CLS, stale hint, reorder, transfer, bar, banner, forced colours, SplitPane) | see sections |

### Initial-route gzip

| | gzip |
|---|---|
| BASE dbb8740 | 182.99 KB |
| HEAD eea41f1 | **184.16 KB** (+1.17) |
| Coordinator cap (decision b) | 184.29 KB, PASS with 0.13 KB to spare |
| Budget | 200 KB (15.84 KB under) |

### CLS

Author guard (`e2e/ui-refresh-today.spec.ts`), median of 5 warm reloads in one context:

| State | 390x844 median [runs] | 1440x900 median [runs] |
|---|---|---|
| default | 0.0149 [.0149 .0149 .0149 .0148 .0149] | 0.0122 [.0094 .0122 .0121 .0122 .0122] |
| numbers-light | 0.0149 [.0149 .0148 .0149 .0148 .0149] | 0.0087 [.0066 .0087 .0087 .0087 .0017] |
| notice-due (targets.setup) | 0.0015 (5x) | 0.0050 [.0068 .005 .0047 .0067 .005] |
| empty | 0.0105 (5x) | 0.0060 [.006 .005 .006 .0081 .006] |

My true-cold runs (fresh context per run, HTTP cache cleared through CDP, service worker blocked):

| State | 390x844 median [runs] | 1440x900 median [runs] |
|---|---|---|
| default | 0.0149 (5x) | 0.0094 [.0094 .0076 .0094 .0122 .0094] |
| notice-due (targets.setup) | 0.0015 [.0014 .0015 .0015 .0015 .0015] | 0.0047 [.0068 .0068 .0047 .0047 .0044] |
| **check-in due** | **0.1305** [.1305 .1305 .1305 .124 .1305] | **0.0527** [.0497 .0469 .0527 .0546 .0581] |

The covered states agree with the guard. The check-in-due state, which the guard does not cover, is over the 0.05
budget at both widths (issue 1).

### Today first-screen transfer

Cold `/today`, 3 s settle, service worker blocked, JS gzip level 9 from `dist` (154 JS files), CSS separately:

| Viewport | JS with MiniBarChart | JS without MiniBarChart | CSS |
|---|---|---|---|
| 390x844 | 389.72 KB | 385.59 KB | 14.65 KB |
| 1440x900 | 389.70 KB | 385.57 KB | 14.65 KB |

These match the author's 390.20/386.07 and 390.18/386.05 within level-9 noise. MiniBarChart (4.13 KB) is a lazy
chunk holding only `ui/MiniBarChart.tsx`, not in the initial route, and `MiniBarChart.tsx` is unchanged by Part A.

## Issues (most severe first)

### 1. Major: the check-in-due notice is not height-reserved; CLS 0.13 at 390, 0.053 at 1440

- **Where:** `apps/web/src/features/today/noticeHints.ts:87` adds `'targets.checkInDue'`; the Today card id is
  `'checkin.due'` (`apps/web/src/features/targets/index.ts:33`, order 10). `targets.lowIntake` (order 5) has no hint.
- **What is wrong:** the hint id never matches a card, so the "Your weekly check-in is ready" card mounts with no
  reserved slot and pushes Nutrition down.
- **Evidence:** probe a (`readyUser()` seed): Nutrition moves y341 to y490 at 390 and y247 to y390 at 1440; medians
  above. Screenshots `a-checkin-due-390.png`, `a-checkin-due-1440.png`. The guard's notice-due state seeds only
  targets.setup, so it cannot catch this. The author's shots were taken in this state.
- **Fix:** use `'checkin.due'`; add a low-intake hint; add check-in-due and low-intake states to the CLS guard. Better:
  key hints from the registry's card ids (a typed union or a shared constant) and share the predicates with the cards
  so the two cannot drift.

### 2. Major: stale boot hints leave an empty grey box on later Today visits

- **Where:** `apps/web/src/app/boot.ts:184-192` computes the hints once per page load;
  `apps/web/src/app/router.tsx:47` passes `getTodayNoticeHints()` on every Today mount;
  `apps/web/src/features/today/TodayPage.tsx:40-41` (`NOTICE_SLOT_CLS`: `empty:min-h-[181px]
  lg:empty:min-h-[158px] empty:bg-surface-sunken`) and `:198-214` (the click-capture fix-up only changes className
  inside the current mount).
- **What is wrong:** once the notice's condition ends or the user dismisses it, the next Today mount in the same
  session still reserves the slot, and the empty wrapper paints a sunken grey box.
- **Evidence:** probe b: seed `equationSex: null`, dismiss "Finish setting up targets", go to Food, back to Today.
  An empty grey box 181 px tall at y295 (390) and 158 px at y185 (1440). Gone after a reload.
  `b-stale-hint-390.png`, `b-stale-hint-1440.png`.
- **Fix:** consume the hints on the first Today mount (module-level reset), or recompute per mount from live data,
  and drop a hint as soon as its card renders null or is dismissed. Do not paint the placeholder background once the
  first mount has settled.

### 3. Major (CI gate): Prettier fails, so `npm run ci` fails

- **Where:** `apps/web/src/features/today/layout.ts:24-26`; Prettier wants the `partitionTodayCards` signature on one
  line.
- **What is wrong:** the root `npm run ci` starts with `format:check`; the author's note reports CI PASS.
- **Fix:** `npx prettier --write apps/web/src/features/today/layout.ts`, then rerun the CI gate through the queue.

### 4. Major: the rail partition applies at every width, so Customize reorder does nothing on phone

- **Where:** `apps/web/src/features/today/TodayPage.tsx:152-155` with `apps/web/src/features/today/layout.ts`.
- **What is wrong:** below 1200 px the rail cards (Weight trend, Progress) always render after all main cards, so
  moving them above a main card in Customize has no visible effect. On BASE the phone order followed the user's
  order. The spec says "Customize (hide and reorder) still works in both regions" (`docs/task-specs/UI-refresh.md`
  lines 127-128).
- **Evidence:** probe c: at 390, "Move Weight trend up" pressed 6 times; visual order stays Nutrition, Water, Today's
  workout, Weight trend, Progress (`c-reorder-390.png`).
- **Fix:** partition only at the rail breakpoint (a `matchMedia('(min-width: 75rem)')` hook) and render one list in
  user order below it; add an E2E check at 390.

### 5. Minor: the CLS guard measures warm reloads

- **Where:** `e2e/ui-refresh-today.spec.ts:279-296` reuses one context for its 5 navigations.
- **What is wrong:** later runs hit the HTTP cache, so chunk timing differs from a first visit.
- **Evidence:** my cold runs agree for the covered states today, so this is a robustness gap, not a wrong number.
- **Fix:** a fresh context (or CDP `Network.clearBrowserCache`) per run.

### 6. Minor: boot awaits the noticeHints import before the first render on / and /today

- **Where:** `apps/web/src/app/boot.ts:184-192`.
- **What is wrong:** a hung chunk fetch delays first paint; `.catch` covers a rejection, not a hang.
- **Evidence:** code reading. The service worker registers before boot (`main.tsx:23`), so it is unaffected; no
  unhandled rejection.
- **Fix:** race the import with a short timeout (for example 300 ms) and render without hints if it loses.

### 7. Minor: empty notice wrappers each add a grid gap

- **Where:** `apps/web/src/features/today/TodayPage.tsx` notice wrappers (pre-existing on BASE, more visible now).
- **What is wrong:** each empty, non-reserved wrapper still takes a grid row, so gaps stack.
- **Evidence:** the author's `today-1440-light` shows about 48 px between the check-in card and Nutrition instead of
  16 px.
- **Fix:** `empty:hidden` on wrappers that hold no reservation.

### 8. Nits

1. `apps/web/src/features/body/MeasurementsPanel.tsx:17`: unused `export { Sparkline }`.
2. `apps/web/src/features/settings/copy.ts:22`: `SETTINGS_COPY.appearanceLabel` is now dead.
3. `apps/web/src/features/body/TodayWeightCard.tsx:129`: the `px-2.5` passed to ToggleButton is dead; the
   component's `px-3` comes later in the generated CSS.
4. `apps/web/src/features/nutrition/diary/WeekStrip.tsx:98`: LoadingSkeleton's `rounded-[var(--radius-lg)]` loses
   to the new radius-md default (new conflict).
5. `apps/web/src/features/targets/checkin/WhyThisNumber.tsx:74`: `rounded-[var(--radius-md)]` beats Button's
   `rounded-[8px]` (the caller's intent survives, by stylesheet order only).
6. Raw `rounded-[8px]` across ui/ with no radius token, and no class-merge helper, so caller overrides depend on
   stylesheet order (Tailwind v4). See the className sweep below.
7. Sparkline summary is announced twice (the `role="img"` label and the visible `<p>`); put `aria-hidden` on one.
8. The data-table ToggleButton changes its label ("Show"/"Hide data table") and sets `aria-pressed`; use one.
9. Sparkline x positions are spaced by index, not by date, so gaps in weigh-ins are hidden.
10. Forced colours: the tab bar's `border-t-[3px]` transparent border is forced to LinkText on every tab, so the top
    bar no longer marks the current tab (see addendum 1). The current tab is still clear; optional fix is
    `forced-colors:border-t-[Canvas]` on non-current tabs.

## className-override sweep

AST scan of every JSX `className` passed to ui/ components (`/tmp/uira/jsxcls.mjs`). Conflicts, decided by Tailwind
v4 stylesheet order rather than className order:

| Caller | Conflict | Wins | Status |
|---|---|---|---|
| `TodayWeightCard.tsx:129` | `px-2.5` vs ToggleButton `px-3` | `px-3` | new, nit 3 |
| `WeekStrip.tsx:98` | `rounded-[var(--radius-lg)]` vs LoadingSkeleton radius-md | radius-md | new, nit 4 |
| `WhyThisNumber.tsx:74` | `rounded-[var(--radius-md)]` vs Button `rounded-[8px]` | radius-md (intended) | new, nit 5 |
| `RoutinesPage.tsx:564` | 340px list column vs SplitPane 260px (`SplitPane.tsx:30`) | **340px** | pre-existing |

## Coordinator decisions verified

- **(a) Allowed-path exceptions:** every listed file matches. `lib/quietLazy.ts` only quiets failures inside a
  1500 ms pagehide/unload grace, re-rejects on a bfcache `pageshow`, and lets real failures reach the route boundary
  with retry; its tests cover both sides. `nutrition/lazyChunk.ts` is a pure re-export. The lazy-parts and hosts files
  change only lazy-import lines (training/hosts.tsx also its TrainingTodayCardHost block). GeneralSettingsSection
  changes only label wiring. `vite.config` adds quietLazy and PageHeader to the shell-shared regex.
  `ActiveWorkoutBar.test.tsx` present.
- **(b) Bundle:** 184.16 KB, under 184.29 KB.
- **(c) Active-workout bar** (`ActiveWorkoutBar.tsx:133-140`), probes f and g on desktop-chromium:

  | Case | 390 | 1440 |
  |---|---|---|
  | /train | shown | shown |
  | logger of another (completed) workout | shown | shown |
  | own logger, no timer, no banner | hidden | hidden |
  | own logger, rest timer running | shown | shown |
  | own logger, "Rest complete" banner | shown | shown |
  | own logger, after the banner auto-dismisses | hidden | hidden |

  No E2E spec expects the bar on the logger at phone width without a timer: `settings-general.spec.ts:259` uses it on
  /today, `training-logger.spec.ts:197-198` uses regex names with a timer running, TR-13 reads the logger header.
  No unit test covers the banner case; consider one.
- **(d) Q1-BUG-1:** rest-timer button names start with "−15s"/"+15s"; the axe test passes.
- **(e) Routed follow-ups** (200%-text tab bar, N1, N2, P2b minor 4) are not raised. N1 and N2 are in fact handled:
  SegmentedControl arrows, Home and End are RTL-aware and select on move (theme.spec covers it); the radiogroups are
  labelled. Button's live region is refcounted.

## Checked and fine

- The `75rem` rail media query and rail classes are in the built CSS; the rail is an `<aside aria-labelledby>` with
  an sr-only h2.
- Focus ring 2 px with 2 px offset, including forced colours (Highlight).
- New tokens only: `--text-2xs`, `--tracking-caps`, `--bp-rail`, `--sidebar-w: 248px`; no new colours.
- Sidebar current item: 3 px left border plus bold. Tab bar: 3 px top indicator, `min-w-[max(20%,44px)]`,
  `whitespace-nowrap`, 78x56 targets at 390.
- New forced-colours rules (ButtonFace/ButtonText controls, Highlight card bar) behave as intended.
- weekTrainingBars: warm-ups excluded, follows weekStart, future days null with "Upcoming", empty past days "No
  workout", today marked with `aria-current` plus a "Today" label.
- TodayWeightCard returns null in numbers-light mode; fewer than 2 points shows text, not a chart.
- Skeleton heights set for Nutrition, Training and Progress.
- install and kit-check hint predicates match their cards today (but see issue 1 on drift).

## Deviations

- Hints are keyed by hand-typed strings (issue 1) and their predicates are copied from the cards; the spec asked
  for reserved notice height but not this mechanism. Acceptable once issues 1 and 2 are fixed.
- The rail partition on phone (issue 4) diverges from the spec.

## Not yet delivered (planned)

- A9 Glyph discs on Today (optional, after UI-glyphs; `UI-refresh.md:161`), not in this branch.
- B8 belongs to Part B.

## Unverified

- Real iPhone (safe areas, tab bar under the home indicator, rubber-band scroll with the rail layout).
- WebKit CLS; all CLS numbers here are Chromium.
- VoiceOver reading order of the rail and the tab bar's current-page announcement.

## Shots for Kavin

Mostly ready: the direction reads well and forced dark looks right. Retake `today-1440-light`, `today-1440-dark` and
`today-390-*` after issues 1, 2 and 7 are fixed (the 48 px gap above Nutrition is visible), and add one non-check-in
state so Kavin sees the usual Today.

## Addendum 1 (msg_db8b9173479f)

### Forced colours at 390x844, desktop-chromium

Probe h, one Playwright process, `nice -n 10 timeout`, light and dark forced colours:

| Scheme / route | axe | current tab | other tabs |
|---|---|---|---|
| light /today | pass | Highlight fill rgba(5,0,73,.8), HighlightText, weight 700 | transparent, LinkText, weight 500 |
| light /train | pass | same (Train) | same |
| dark /today | pass | Highlight fill rgba(0,230,255,.8), black text, weight 700 | transparent, LinkText yellow, 500 |
| dark /train | 1 violation, see below | same (Train) | same |

- The current tab keeps a non-colour cue: a filled Highlight block plus bold weight (700 vs 500). The 3 px top
  border shows on every tab in forced colours (transparent is forced to LinkText), so it no longer marks the current
  tab (nit 10). Screenshots `h-tabbar-forced-{light,dark}-{today,train}.png`.
- **dark /train axe:** `color-contrast` on `<span>Choose a starter program</span>` inside the `bg-accent` link at
  `apps/web/src/features/training/programs/TrainHubProgramSections.tsx:311-316`; axe reports #090712 on #000000
  (1.05:1) at 390 and at 1440. The rendered colours are fine: computed `color` of the link and span is
  rgb(255,255,0) (LinkText) on rgb(0,0,0), and `j-starter-forced-dark-390.png` shows yellow text on black. So axe
  reads the author token, not the forced value; it is a false positive of emulated forced colours. The file is not
  touched by Part A and the tab bar itself passes, so I do not count it as a Part A issue. It will fail Part B's own
  forced-colours axe run on /train; Part B can mark the link `data-ui="control"` (forced to ButtonFace/ButtonText)
  or switch it to the shared Button link styling.

### SplitPane className conflict (pre-existing)

- `RoutinesPage.tsx:564` passes `lg:grid-cols-[340px_minmax(0,1fr)]`; `SplitPane.tsx:30` sets
  `lg:grid-cols-[260px_minmax(0,1fr)]`. In the built CSS the 260 rule comes first and the 340 rule later, so **340px
  renders at 1440** on eea41f1; probe i measured `gridTemplateColumns: 340px 780px` on /train/routines.
- Not a Part A regression and it does not block Part A. Follow-up: a SplitPane `listWidth` prop that RoutinesPage
  uses in B8, so the width no longer depends on stylesheet order.

## Re-review 1

VERDICT: FIX NEEDED

Reviewer: Claude Opus (task_5201699011fa). Merged `origin/Kav1n/ui-refresh-a` at ed559cd into this branch (merge
16093ce) and reviewed `git diff eea41f1..ed559cd` (26 files; commits 52b2272, bf7529f, 441a3cc, ed559cd) against
round 1 and addendum 1. Logs in `/tmp/uira2/`; probes in `.shots/UI-refresh-A-review/` (not committed).

### Summary

Fix round 1 closes issues 2, 3, 4, 5 and 7, all eight nits in scope, and both coordinator additions' tests. Two
things keep it from a pass. The notice reservation is cut off by a fixed 800 ms timer, and the check-in and
low-intake notices arrive only 0 to 150 ms before it ends on a quiet server, so any slow load or busy CPU loses the
reservation and CLS jumps to 0.11 to 0.42 (new issue N1, major; it is the unfinished part of issue 1). And the new
SplitPane default class now beats RoutinesPage's 340px column, so the Routines list shrinks to 260px at 1440 until
B8 lands (N2, minor).

Counts after this round: round 1 issues fixed 5 (3 major, 2 minor), partly fixed 2 (issue 1 major, issue 6 minor),
open 0; nits in scope fixed 8 of 8; coordinator additions fixed 1, partly fixed 1. New: 1 major, 2 minor, 1 nit.

### Status of round 1 issues

- Issue 1 (major, check-in due not reserved): **partly fixed**. The id is fixed (`layout.ts:13`), low intake is now
  hinted with its own height (`TodayPage.tsx:42`) and the registry test exists. Good-path cold medians pass, but the
  reservation is time-boxed and lost under load (N1).
- Issue 2 (major, stale hints leave a grey box): fixed. Probe b finds no empty box of 150 px or more after dismiss,
  Food, Today at 390 and 1440, or after a reload; the router reads the hints once
  (`useState(consumeTodayNoticeHints)`).
- Issue 3 (major, Prettier): fixed. `npm run format:check` exits 0.
- Issue 4 (major, rail partition on phone): fixed. Probes c and r2rail: no aside at 390 and 1199, aside from the
  first commit at 1200 and 1440, "Move Weight trend up" moves it first at 390, tab order equals visual order at every
  width, and the listener adds and removes the aside on resize.
- Issue 5 (minor, guard measured warm reloads): fixed. `e2e/ui-refresh-today.spec.ts:311-321` opens a fresh context
  and clears the HTTP cache per run.
- Issue 6 (minor, boot awaited noticeHints): **partly fixed**. The 300 ms race is in (`boot.ts:208-213`), but the
  import has no rejection handler until after `Promise.all` (N3).
- Issue 7 (minor, a gap per empty wrapper): fixed. Non-reserved wrappers are `min-w-0 empty:hidden`
  (`TodayPage.tsx:40`); the shots show 16 px between the quick actions and Nutrition.
- Nits 1, 2, 3, 4, 7, 8 and 9: fixed, checked by diff (Sparkline `xValues` from day offsets, constant "Data table"
  label, `aria-hidden` summary, `px-2.5` removed, LoadingSkeleton `radius` with WeekStrip `radius="lg"`,
  MeasurementsPanel re-export dropped, settings copy).
- Nit 10 (forced-colours tab border): fixed. Probe h at 390: non-current tabs have a Canvas top border (white in
  light, black in dark); the current tab is Highlight with weight 700.
- Addition 9 (SplitPane `listWidth`): **partly fixed**. The prop and its unit test exist, but the new default class
  overrides RoutinesPage's 340px (N2).
- Addition 10 ("Rest complete" banner test): fixed. `ActiveWorkoutBar.test.tsx` covers staying visible on the
  logger route and the 4 s auto-dismiss; break-and-revert confirmed it.

Nits 5 and 6 are K43 and the dark forced-colours starter-program hit is B8, as decided; not counted.

### New issues

#### N1. Major: the notice reservation ends on a fixed 800 ms timer, so slow or busy loads lose it

- Where: `apps/web/src/features/today/TodayPage.tsx:134-144` (`hintsActive` turns false 800 ms after mount) and
  `:216` (reserve only while `hintsActive`).
- Evidence, diagnostic probe r2diag (quiet server, 6 cold runs each; a MutationObserver times the reserve class and
  the notice text from navigation start):
  - check-in due at 390: reserve on at 487-764 ms, notice at 782-1427 ms, reserve off at 1315-1561 ms. The notice
    lands 58 to 160 ms before the reserve ends in five runs; CLS 0.0314 in all six.
  - low intake at 1440: in one run the notice landed 1 ms after the reserve ended (1545 vs 1544 ms).
  - So the hints themselves win the 300 ms race every time; the margin that matters is notice-card arrival
    against the 800 ms settle, and it is under 0.2 s.
- Evidence, when the margin is lost:
  - My r2cls true-cold run (5 runs per cell, server busy at the time) was bimodal: check-in due 390 median
    **0.2591** [.0314 .2601 .2601 .2591 .1445], 1440 **0.1095**; low intake 1440 **0.1381**; low intake 390 had
    two runs of 0.4169.
  - r2slow (CDP 150 ms latency, 1.6 Mbps): check-in due 390 **0.1455** (3 of 3), 1440 **0.0557** (3 of 3). The
    shifted nodes are the skeletons and `min-w-0 empty:hidden` wrappers moving about 160 px down at about 4.7 s,
    the notice card's height, so the reserve was gone when the card came.
  - The author's own guard in my desktop-chromium run had three such outliers in 60 runs (390 low intake 0.4169,
    1440 check-in due 0.1084, 1440 low intake 0.1395). It passes only because the median absorbs them.
- These numbers match the author's break-and-revert 2 (hints removed: 0.1561 at 390), so a lost race is the same as
  no fix. A real iPhone on a cold cache or a slow network is the common case for this miss, not the rare one.
- Fix: end the reservation on the card, not on a clock. For example:
  - preload the hinted cards' lazy chunks in boot next to `noticeHints`, so the card can render in the first
    commit; and
  - keep the reserve until the card has rendered or has decided to render nothing (the card or its data hook
    reports "settled" through a small context callback), with a long safety timeout (3 s or more) only for the
    null case.
  - Add a guard that holds: run the CLS states with CPU throttling (`Emulation.setCPUThrottlingRate` 4) or the
    network profile above, so the test fails when the reservation is time-boxed.

#### N2. Minor: SplitPane default now overrides RoutinesPage's 340px list column

- Where: `apps/web/src/ui/SplitPane.tsx:36` (`lg:grid-cols-[var(--split-list-w,260px)_minmax(0,1fr)]`) against
  `apps/web/src/features/training/routines/RoutinesPage.tsx:564` (`lg:grid-cols-[340px_minmax(0,1fr)]`).
- Evidence: probe i at 1440 on /train/routines measures `gridTemplateColumns: 260px 860px` at ed559cd; it was
  `340px 780px` at eea41f1. The new arbitrary class sorts after the 340px one in the built CSS, so the Routines list
  loses 80 px. Part A's change causes it, on a Part B page.
- Fix: land B8's `listWidth="340px"` on RoutinesPage together with this change (or before Part A merges), or keep
  the literal `lg:grid-cols-[260px_minmax(0,1fr)]` when `listWidth` is undefined. Not blocking if the coordinator
  merges A and B8 together.

#### N3. Minor: the noticeHints import can reject unhandled during boot

- Where: `apps/web/src/app/boot.ts:203-210`. `import('@/features/today/noticeHints')` starts before the
  `Promise.all` await, but its first handler is attached only after that await (`.then` inside `withTimeout`).
- Effect: a chunk failure in that window fires `unhandledrejection` (then `rejectionhandled`), which the window error
  logging may record as an error even though boot recovers. Also, if `ensureMeta` or `fillBootSnapshot` rejects,
  the import rejection is never handled.
- Fix: attach the handler at creation, e.g. `import(...).then((m) => m, () => null)`, and treat `null` as no hints.
  `boot.test.ts` covers a hang and a late compute rejection, not an early import rejection; add that case.

#### Nit

- N4. Boot on /today now fetches `noticeHints` (1.1 KB gzip) plus its static imports `checkin` (3.6 KB), `goals`,
  `install` and `nutritionDaily` (about 6.6 KB in all) inside the 300 ms race. The Today cards need most of these
  anyway; no change needed, but it is the reason the race can be lost on slow links, which N1's fix should keep in
  mind.

### New code reviewed and fine

- Id unions and `noticeHints.test.ts`: `TODAY_NOTICE_CARD_IDS` is a const union; the test imports every feature's
  `contributions`, checks each hint id and rail id is registered, and checks set equality with the registered
  `order < 20` cards. Break-and-revert of a typo fails it (below). The test file is test-only, so feature code stays
  out of the initial route; chunk check below confirms `noticeHints` is lazy.
- Boot race: the 300 ms timer starts after the snapshot fills; on timeout or rejection hints are empty and Today
  renders unreserved. Fine apart from N3.
- Hint consumption: `consumeTodayNoticeHints` clears on a microtask after the router reads it once; the 800 ms
  settle and the click-capture release are correct in themselves, only too short (N1).
- `useIsRail`: `useSyncExternalStore` on `(min-width: 75rem)`, server snapshot false; the partition applies only on
  the rail. Correct and cheap.
- LoadingSkeleton `radius`, dated Sparkline (`xValues` from day offsets), constant data-table label, and the
  forced-colours Canvas borders: correct.
- The banner test's `setTimeout` spy is restored by `restoreMocks: true` in `apps/web/vitest.config.ts:15`.
- K36 `quietChunk` in `progress/lazyPages.tsx:32-49`: all six lazy imports wrapped; on failure it waits the grace
  period and holds only while the page is unloading, else rejects into `lazyPage`'s retry. Correct.

### Checks run

| Check | Result |
|---|---|
| `npm run data:ensure`, `npm run build` | 0, 0 |
| `format:check`, `typecheck`, `LINT_BASE=dbb8740 npm run lint:changed` (79 files) | 0, 0, 0 |
| Vitest, 8 files (noticeHints, TodayPage, boot, Sparkline, TodayCard, ui, ActiveWorkoutBar, lazyPages) | 66/66 |
| `npm run check:bundle` | PASS, see bundle |
| E2E desktop-chromium, one spec per process, `--workers=1` | all pass, see below |
| E2E iphone-webkit, `nice -n 10` | see below |
| Probes b, c, h, i, r2rail, r2cls, r2slow, r2diag | see above |
| Scope | OK, see below |

E2E passed counts: desktop-chromium ui-refresh-today 8, shell 20, theme 20, smoke 9, settings-general 3,
body-measure 16; iphone-webkit ui-refresh-today 7 passed and 1 skipped (the Chromium-only CLS guard), shell 20.

Scope: every changed file is in the Part A allowed paths or the brief's exceptions (`settings/copy.ts`,
`WeekStrip.tsx:99`, `ActiveWorkoutBar.test.tsx`, `progress/lazyPages.tsx`); `nutrition/lazy.tsx` is a Today
fallback. No other file.

Break-and-revert (3 of the author's 6), each restored with `git checkout -- <file>`, tree clean afterwards:

- Claim 1, `layout.ts:13` `'checkin.due'` changed to `'targets.checkInDue'`: `AssertionError: Notice hint ID
  "targets.checkInDue" is not registered in any feature` (1 failed, 2 passed).
- Claim 5, `SplitPane.tsx:35` without `style={style}`: `AssertionError: expected '' to be '340px'` (1 failed,
  16 passed).
- Claim 6, `ActiveWorkoutBar.tsx:138` without `&& !completedBanner`: `Unable to find an element with the text:
  Rest complete.` (1 failed, 4 passed).

### True-cold CLS (median of 5; fresh context, cache cleared, service worker blocked)

| State | Viewport | Author | Mine, r2cls (busy server) | Mine, r2diag (quiet, 6 runs) | Author guard in my run |
|---|---|---|---|---|---|
| default | 390 | 0.0202 | 0.0186 | n/a | 0.0202 |
| default | 1440 | 0.0090 | 0.0097 | n/a | 0.0097 |
| check-in due | 390 | 0.0314 | **0.2591** | 0.0314 (6 of 6) | 0.0314 |
| check-in due | 1440 | 0.0100 | **0.1095** | n/a | 0.0100 (one run 0.1084) |
| low intake | 390 | 0.0086 | 0.0084 (two runs 0.4169) | n/a | 0.0084 (one run 0.4169) |
| low intake | 1440 | 0.0077 | **0.1381** | 0.0062 (6 runs 0.005-0.0068) | 0.0062 (one run 0.1395) |

- Good-path numbers match the author's. Budget is under 0.05 (A5); the bold cells fail it (N1).
- Default at 390 rose from 0.0149 (round 1, warm) to about 0.019-0.020 cold. It is the Water and Training wrappers
  moving a few px as their chunks land, well under budget; it does not matter.
- The 0.0299 shift in every check-in-due run at 390 is the Water wrapper at about 1.7-1.9 s (reported as `y728->0`,
  after the reserve ends). It is most of the 0.0314; worth a look when fixing N1, not an issue by itself.

### Bundle

- Initial-route JS gzip **184.45 KB** (raw 548.04 KB), equal to the cap; 15.55 KB under the 200 KB budget.
  Preload lists 0.08 KB. The author's per-fix breakdown (+0.29 KB: issues 1/2/7 0.11, issue 4 0.09, issue 6 0.05,
  nits 4/10 0.04) is plausible for the code added.
- Lazy, not in the 42 initial chunks: `noticeHints`, `Sparkline`, `MiniBarChart`, `SplitPane`, `lazyPages`.
  `today/layout` is in the index chunk, as expected. Shell-shared static import graph is acyclic (1 chunk).
- No headroom is left under the cap; N1's fix should live in lazy chunks or replace the timer code.

### K36 (each alone, `--workers=1`, `nice -n 10 timeout 600`)

- `e2e/smoke.spec.ts:129` desktop-webkit: `1 passed (7.9s)`
- `e2e/nutrition-library.spec.ts:341` desktop-webkit: `1 passed (16.1s)`
- `e2e/account-flows.spec.ts:126` iphone-webkit: `1 passed (26.4s)`

### Shots

Checked today-390-*, today-1440-*, today-320-*, today-usual-* and tabbar-390-forced-{light,dark} (retaken 11:13 UTC):
no grey box, 16 px from quick actions to the first card, check-in card first in the main column at 1440, rail
cards on the right, forced-colours tab bar marks only the current tab (Highlight fill, bold label) and the rest
have no visible border. They are ready for Kavin visually. If N1's fix changes Today's layout, retake today-*.
