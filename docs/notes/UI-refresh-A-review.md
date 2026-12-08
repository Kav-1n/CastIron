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

## Re-review 2

VERDICT: FIX NEEDED

Reviewer: Claude Opus (task_672556b7afd3). Merged `origin/Kav1n/ui-refresh-a` at 110eca6 into this branch (merge
42e56dc), then R-3b at 82b7189 (merge 71b5952). Reviewed `git diff ed559cd..82b7189` (13 files; commits 4b6b527,
2728b8b, 110eca6, 2050ac8, ac329b7, 82b7189) against re-review 1 and coordinator additions R-3 and R-3b. Logs in
`/tmp/uira3/`; probes in `.shots/UI-refresh-A-review/` (not committed).

### Summary

Fix round 2 and R-3b close N2, N3, R-3 and R-3b, and the reserve now ends when the notice card mounts, which works
whenever the hint arrives. Two things keep it from a pass:

- The boot hint itself loses the 300 ms race under the brief's network profile in every run, and under CPU
  throttling on a busy server in many runs, so no reserve is drawn and CLS is 0.15 to 0.24 at 390 (N5, major; the
  unfinished part of N1). The author's own throttled guard failed in their run and in mine.
- `npm run lint:changed` against the integration base fails on the new spec line (N6, major; `npm run ci` fails).

Counts: re-review 1 issues fixed 3 (N2, N3, nit N4 superseded by N5), partly fixed 1 (N1 major); coordinator
additions fixed 2 (R-3, R-3b). New: 2 major, 1 minor, 3 nits.

### Status of re-review 1 issues and additions

- N1 (major, reserve on an 800 ms timer): **partly fixed**. The timer is gone; the reserve now ends on the first
  child in the slot, on click, or after a 6 s safety timeout (`TodayPage.tsx:223-246`). When the hint arrives this
  holds: in r3hint the one unthrottled 1440 run that won the race reserved at 1606 ms, the notice landed at 2828 ms,
  the reserve ended at 2852 ms, CLS 0.0075. But the hint usually does not arrive in time (N5).
- N2 (minor, SplitPane overrides 340px): fixed. Probe r3split at 1440: /train/routines `340px 780px`; /settings and
  /settings/general `260px 860px` (/settings/units has no SplitPane).
- N3 (minor, unhandled import rejection): fixed. `boot.ts:205` attaches `.catch(() => null)` at creation, and
  `boot.test.ts` covers an early import rejection. Break-and-revert below.
- N4 (nit, hint deps inside the race): superseded by N5, which is what it warned about.
- R-3 (`/body` 200%-text overflow): fixed. At 110eca6 and at 82b7189, `scrollWidth` equals `clientWidth` at 390 and
  320, 100% and 200% text; the table scrolls in its own wrapper; the chart stays in its card (list below).
- R-3b (Card-wide clip): fixed. `git diff ed559cd 82b7189 -- apps/web/src/ui/Card.tsx` is empty; both
  `overflow-x-auto` wrappers that hold `sr-only` text are `relative` (`WeighInHistory.tsx:53`,
  `TodayWeightCard.tsx:161`), and the scrollers report `pos=relative`. The author's break-and-revert (551 px
  `scrollWidth` without `relative`) matches what the clip used to hide.

### New issues

#### N5. Major: the notice hint misses the 300 ms boot race on slow links, so the reserve is never drawn

- Where: `apps/web/src/app/boot.ts:203-215` (import starts after `openDb`, 300 ms race after the snapshot) and
  `apps/web/vite.config.ts:185-188` (`resolveDependencies` returns `[]` for JS, so lazy chunks get no preload list).
- Cause: `noticeHints` is fetched first, and only when it has run are its static deps `goals`, `checkin` and
  `install` requested, so the hint needs two serial round trips. In r3hint (check-in due, network profile, 390) a
  typical run was `noticeHints 2193-2403`, then deps `2407-2624` ms, against h1 at about 2620 ms: about 430 ms,
  over the 300 ms budget. The project-wide `resolveDependencies` choice is deliberate (comment at
  `vite.config.ts:178-184`); this import is where its round trip costs layout.
- Evidence: in every probe cell `reserveOn` was 0 of 5, i.e. the hint was never applied. Five true-cold runs per cell,
  fresh context, cache cleared, service worker blocked:
  - network 150 ms / 1.6 Mbps, check-in due: 390 **0.1455**, 1440 **0.0555**; low intake: 390 **0.2145**, 1440
    **0.069**. Every hinted run fails the 0.05 budget at 390 (20 of 20 with and without my diagnostic observer).
  - CPU 4x, check-in due: 390 **0.1455**, 1440 0.0088 to 0.0564 depending on load; low intake: 390 **0.2298** to
    **0.2356**, 1440 0.0055 to **0.0741**. Full lists below.
  - The author's guard (CPU only) failed in my run on the per-run 0.1 limit (390 check-in due run 5 **0.1554**) and
    in the author's own R-3b run (390 low intake runs up to 0.2357; rerun medians 0.1556 and 0.2295).
- Effect: on a real iPhone with a cold cache, the common first-visit case, the check-in and low-intake notices push
  Today down by about 150 to 280 px after first paint.
- Fix (any one that makes the hint a single early request):
  - make `noticeHints` self-contained or import only initial-route modules, so it is one fetch; or
  - preload its deps explicitly (exempt this import from `resolveDependencies`, or issue the dep imports in parallel
    in boot); and
  - start the import before `openDb`, in parallel with it, so its fetch overlaps the IndexedDB open;
  - optionally fall back to the last-seen notice ids in `localStorage` when the race is lost.
  - Add a network-profile cell (150 ms latency, 1.6 Mbps) to the guard; CPU throttling alone passes or fails with
    server load, which is why it did not catch this reliably.

#### N6. Major: lint fails on the new CLS diagnostic in the spec (CI gate)

- Where: `e2e/ui-refresh-today.spec.ts:227` (commit 4b6b527): `${String(n.className).slice(0, 40)}`.
- Evidence: `LINT_BASE=dbb8740 npm run lint:changed` exits 1 with `227:39 error ...
  @typescript-eslint/no-unnecessary-type-conversion`. The author ran it with `LINT_BASE=110eca6` for R-3b, which does
  not include the spec, so it was missed. `npm run ci` lints the whole repo and will fail.
- Fix: `${(n.getAttribute('class') ?? '').slice(0, 40)}`. `className` on an SVG node is an `SVGAnimatedString` (the
  diagnostic prints `svg.[object SVGAnimatedString]` today), so `getAttribute` is also more correct.

#### N7. Minor: a hinted card that renders nothing, or whose chunk fails, holds a grey box for 6 s, then shifts

- Where: `TodayPage.tsx:234` (6 s safety timer is the only release when the slot stays empty).
- Evidence:
  - r3null (390, `targets.setup` hinted but the card renders null): a 150 px `empty:bg-surface-sunken` box
    (rgb(234, 237, 242)) is visible from 2.7 s to 7.0 s; reserve off at 7209 ms, then a 0.1182 shift at 7210 ms.
    CLS 0.1221.
  - r3chunkfail (390, `CheckInDueCard` chunk aborted): reserve 922 to 6910 ms, then a 0.1195 shift at 6911 ms.
    CLS 0.1506.
- Effect: rare (the hint and the card normally agree), but when it happens the user sees an empty box for seconds
  and then a full-height jump, worse than no reserve. No test covers this path.
- Fix: have the card or its data hook report "settled, rendering nothing" through a small context, and release at
  once on a chunk error (the lazy wrapper's error path); keep the long timer only as a last resort. Add a unit test
  for the null case.

#### Nits

- N8. The slot `ref` at `TodayPage.tsx:223-246` is an inline function, so every TodayPage render calls the old
  cleanup and the new ref, which restarts the 6 s timer and the observer. It works, but a render loop during load
  could postpone the release. Use a stable callback per id (e.g. a `useCallback` map or a small `NoticeSlot`
  component).
- N9. `noticeHints.ts` repeats the day-intake aggregation instead of reusing core's; it counts negative kcal entries
  that core `dayTotals` skips, so the low-intake hint can disagree with the card. Share the helper or add a parity
  test.
- N10. At 320 px and 200% text, the "Open progress photos" link (`BodyPage.tsx:144-147`, `LINK_BUTTON_CLASS` at
  `features/body/chrome.tsx:80-81`, `inline-flex px-4` with no `max-w-full`) spans 57-298 px in a card spanning 32-288
  px: 10 px past the card border (visible in `r3body-r3b-320-200.png`). The page does not scroll and nothing is hidden
  since R-3b removed the clip. `chrome.tsx` is unchanged since efb4109, so this is likely older than Part A; add
  `max-w-full` or a follow-up task. The 320/200% shot also breaks the card title "Measurements" mid-word; same class
  of nit.

### Code reviewed and fine

- Release on mount: the first child in the slot ends the reserve in the same commit it appears, and a click inside
  the slot also releases it. Correct, apart from N7 and N8.
- `noticeHints` no longer imports the db barrel (type-only `@/db` import), and it preloads the hinted cards' chunks
  (`noticeHints.ts:181-184`), so the card can follow the hint quickly. The chunk stays lazy (bundle below).
- `boot.ts` handles hang, late compute rejection and early import rejection; `todayNoticeHints` is empty on any
  failure.
- SplitPane: the literal `lg:grid-cols-[260px_minmax(0,1fr)]` when `listWidth` is unset and the variable class only
  when it is set, as re-review 1 suggested; RoutinesPage's 340px wins again (r3split).
- R-3: `ChartContainer` `minWidth` 120 and `min-w-0` let the chart shrink with its card; R-3b's local `relative`
  keeps `sr-only` spans inside their scroller without clipping anything else.

### Checks run

- `npm run build` 0 (110eca6, after the guard break-and-revert, and 82b7189).
- `npm run format:check` 0; `npm run typecheck` 0.
- `LINT_BASE=dbb8740 npm run lint:changed`: **1** (N6).
- Vitest at 110eca6, 4 files (boot, TodayPage, noticeHints, components): 47/47. At 82b7189: BodyPage and components
  34/34; lint still exits 1 at 82b7189 (same line).
- `npm run check:bundle`: PASS at both tips (below).
- Scope: the 13 files are all in Part A paths or Part A's own notes and specs; `Card.tsx` nets to no change.

Break-and-revert, each restored with `git checkout -- <file>` and rebuilt where needed; tree clean afterwards:

- N3: removed `.catch(() => null)` at `boot.ts:205`: `AssertionError: expected [ …(1) ] to deeply equal []`
  (1 failed).
- N1 guard: changed the safety timeout at `TodayPage.tsx:234` from 6000 to 800 and rebuilt. The throttled guard
  failed with `Throttled CLS median for 390x844:check-in-due`; medians 390 check-in due 0.1554, 390 low intake 0.2332,
  1440 check-in due 0.0579, 1440 low intake 0.0741. So the guard does catch a time-boxed reserve on the CPU path.

### True-cold CLS lists (five runs per cell; fresh context, HTTP cache cleared, service worker blocked)

With my diagnostic MutationObserver (server load 37 to 60 on 8 cores):

- CPU 4x, default: 390 0.0175 [.0151 .0175 .0175 .0175 .0175]; 1440 0.0085 [.0085 .0085 .0085 .0089 .0089]
- CPU 4x, check-in due: 390 **0.1455** [.1554 .1455 .155 .1455 .1455]; 1440 **0.0564** [.0567 .0555 .058 .0564
  .0564]
- CPU 4x, low intake: 390 **0.2356** [.2356 .2334 .2356 .2356 .2298]; 1440 **0.0698** [.0741 .0741 .0698 .0698
  .0698]
- Network, default: 390 0.0175 [.0158 .0175 .011 .0175 .0175]; 1440 0.0077 [.0077 .0041 .0077 .007 .0085]
- Network, check-in due: 390 **0.1455** [.1455 .1455 .1445 .1455 .1455]; 1440 **0.0555** [.0572 .0555 .0555 .0555
  .0555]
- Network, low intake: 390 **0.2145** (all five); 1440 **0.069** [.0684 .0691 .069 .0692 .069]

Without the observer (load 22 to 43), hinted states only:

- CPU 4x, check-in due: 390 **0.1455** [.1455 .0314 .0314 .1455 .1455]; 1440 0.0088 [.0575 .0088 .0088 .0564 .0088]
- CPU 4x, low intake: 390 **0.2298** [.2298 .2298 .2298 .2356 .2298]; 1440 0.0055 [.073 .0711 .0055 .0055 .0054]
- Network, check-in due: 390 **0.1455** [.1455 .1445 .1455 .1455 .1445]; 1440 **0.0555** [.0555 .055 .0555 .0555
  .0555]
- Network, low intake: 390 **0.2145** (all five); 1440 **0.0692** [.069 .0692 .0692 .0692 .069]

The author's guard, unmodified build, inside the desktop-chromium ui-refresh-today run (load about 43): 390 check-in
due median 0.0314 but runs [.0314 .0314 .0314 .0314 **.1554**] (fails the per-run 0.1 limit); 390 low intake 0.0086;
1440 check-in due 0.0088; 1440 low intake 0.0055; defaults 0.0175 and 0.0085.

Budget is under 0.05 per run (A5); bold values fail it. The default state passes everywhere.

### Stale hints

Probe b on 110eca6: no empty box after dismiss, Food, Today, or after a reload, at 390 and 1440. Still fixed.

### `/body` reflow (desktop-chromium, seeded weigh-ins; at 82b7189)

- 390, 100%: `scrollWidth 390 / clientWidth 390`; uplot right 357, chart card right 374; no scroller overflows.
- 390, 200%: 390/390; uplot 325, card 358; table wrapper scrolls inside (sw 534, cw 276, `relative`).
- 320, 100%: 320/320; uplot 287, card 304; table wrapper sw 293, cw 262.
- 320, 200%: 320/320; uplot 255, card 288; table wrapper sw 534, cw 206; one element past its card (N10).
- Card class list is the ed559cd one (`flex flex-col rounded-[var(--radius-md)] ...`, no `overflow-x-clip`).
- At 110eca6 the numbers were the same, except the photos link was clipped by the Card's `overflow-x-clip`.

### Bundle

- Initial-route JS gzip **184.54 KB** (raw 548.30 KB) at 110eca6 and at 82b7189; cap 184.55 KB; 15.46 KB under the
  200 KB budget. Preload lists 0.08 KB. Shell-shared graph acyclic (1 chunk).
- Lazy, not initial: `noticeHints`, `Sparkline`, `MiniBarChart`, `SplitPane`, `lazyPages`.
- Only 0.01 KB is left under the cap, so N5's fix should go in the lazy `noticeHints` chunk or in boot code it
  replaces.

### K36 (each alone, `--workers=1`, `nice -n 10 timeout 600`, at 110eca6)

- `e2e/smoke.spec.ts:129` desktop-webkit: `1 passed (25.6s)`
- `e2e/nutrition-library.spec.ts:341` desktop-webkit: `1 passed (48.5s)`
- `e2e/account-flows.spec.ts:126` iphone-webkit: `1 passed (1.3m)`

### Regression specs (one spec per process, `--workers=1`)

- At 110eca6, desktop-chromium: body-weight 21 passed; ui-refresh-today 8 passed, 1 failed (`[A5-throttled]`, N5);
  shell 20 passed; smoke 9 passed. iphone-webkit ui-refresh-today: 7 passed, 2 skipped (Chromium-only CLS guards).
- At 82b7189, desktop-chromium: body-weight `21 passed (1.5m)`. Today, shell and boot code did not change in R-3b,
  so the Today runs above stand.

### Shots for Kavin (82b7189, desktop-chromium, light and dark)

In `/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ch1-review/.shots/UI-refresh-A-review/final/`:

- `today-390-{light,dark}.png`, `today-320-{light,dark}.png`, `today-usual-390-{light,dark}.png`
- `today-1440-{light,dark}.png`, `today-usual-1440-{light,dark}.png` (full page) and the matching `-viewport.png`
- `body-390-200-{light,dark}.png`, `body-320-200-{light,dark}.png` (200% text)

They are taken after the notice has landed, so they show the settled layout, not the N5 shift. Earlier full-page
1440 captures showed the rail's Progress card as an empty grey box while the DOM had its content; taking a viewport
shot first fixes it, so it was a capture artefact, not an app bug. In full-page 1440 shots the sidebar ends at the
viewport height because it is viewport-sticky; that is also the capture, not the layout.

## Re-review 3

VERDICT: PASS

Reviewer: Claude Opus (task_e820e27482b1). Merged `origin/Kav1n/ui-refresh-a` at 0dd16f4 into this branch (merge
bf24f04). Reviewed the round's own diff `git diff 7cebea1..0dd16f4` (16 files; commits 3b217d4, 55b073d, e19140d,
0dd16f4). All 16 are Part A paths, Part A notes and specs, or the card files the brief allows (`CheckInDueCard.tsx`,
`KitCheckTodayCard.tsx`, `InstallTodayCard.tsx`, `TodayCards.tsx`). Logs are in `/tmp/uira4/`, and probes are in
`.shots/UI-refresh-A-review/` (not committed).

### Summary

Fix round 3 closes N5, the major issue. `noticeHints` is now one self-contained request that starts before `openDb`.
It won the 300 ms race in 60 of 60 true-cold runs, under both the CPU and the network profile, at 390 and 1440, on a
server at 3.6 to 4.8 load per core. Every run of every cell is under 0.05, the reserve was drawn before the notice in
all 40 hinted runs, and `castiron:hints-timeout` was never marked. N6 to N10 are fixed. Both strict guards catch their
break.

I found no blocking issue. Two minor items should be fixed in a short follow-up:

- N12: on a chunk failure the reserve now collapses at once and the error card pushes the page down 1.5 s later.
- N13: the CheckInDueCard null-path unit test passes without testing anything.

There are also two nits (N11, N14).

Counts: re-review 2 issues fixed 6 (N5 major, N6 major, N7 minor, N8, N9, N10). New: 0 major, 2 minor, 2 nits.

### Status of re-review 2 issues

- N5 (major, hint misses the 300 ms race): **fixed**.
  - `noticeHints.ts` imports only `@castiron/core/schema/base`, `@/lib/dates`, `@/lib/storage` and type-only `@/db`,
    so it is one request. In every network run it is the only request in the race: `noticeHints 2048-2288` ms, about
    165 ms long. The one chunk that starts within 60 ms after it is the hinted card's own chunk, which noticeHints
    preloads after the hint is computed: `CheckInDueCard` for check-in due, `TodayCards` for low intake. Chunk size
    3.70 KB raw, **1.78 KB gzip**. The preload lists stay at 0.08 KB.
  - `boot.ts:205-209` starts the import before `await openDb()`, on `/` and `/today` only. The only new code in the
    race is the `onTimeout` callback (`boot.ts:221-225`), which marks `castiron:hints-timeout` only when the 300 ms
    timer fires.
  - Results: CLS table below.
- N6 (major, lint): **fixed**. `LINT_BASE=af9f283 npm run lint:changed` exits 0 (88 files).
- N7 (minor, grey box for 6 s): **fixed for a null card; changed for a chunk error** (N12).
  - `useReleaseTodayNotice` (`lib/quietLazy.ts:36-41`) is called by all five notice cards. `retryableLazy` releases
    when the import rejects (`quietLazy.ts:121-124, 150-155`). The 6 s timer is the last resort
    (`TodayPage.tsx:71`).
  - r3null probe at 390: `targets.setup` is hinted, the card renders null, and the `TodayCards` chunk is held 2.5 s.
    The grey box shows only while the chunk is held (samples 1019 to 2564 ms). The chunk arrives at about 2907 ms and
    the reserve is released at 2996 ms. In re-review 2 the release came at 7209 ms. The 0.1182 shift that follows is
    the cost of a stale hint plus a slow chunk; it is now about 4 s earlier.
  - Unit tests: three new tests in `TodayPage.test.tsx:525-605`. If I remove `release?.()`, the null-render test
    fails (1 failed, 12 passed). The check-in test does not catch it (N13).
- N8 (nit, slot ref restarts the timer): **fixed**. `NoticeSlot` (`TodayPage.tsx:58-95`) has a `useCallback` ref
  keyed on `[reserve, release]`. `release` is keyed on `[id, onRelease]`, and `releaseHint` is a `useCallback` with
  `[]`. A TodayPage render does not restart the observer or the timer.
- N9 (nit, negative kcal): **fixed**. Negative kcal entries are skipped, and `noticeHints.test.ts:173` checks this
  against core `dayTotals` and `lowIntakeCheckIn`. See N11 for the rest of the parity claim.
- N10 (nit, photos link past its card): **fixed**. `LINK_BUTTON_CLASS` gains `max-w-full`. The r3body probe finds no
  element past its card at 390 and 320, at 100% and 200% text (list below). The shot
  `r3body-r4-320-200.png` shows "Open progress photos" wrapping inside its card. The "Measurements" title still
  breaks mid-word at 320/200%. This is older than Part A and outside this round.

### New issues

#### N12. Minor: a failed notice chunk now shifts the page twice

- Where: `apps/web/src/lib/quietLazy.ts:121-124` (`errorListeners` run as soon as the import rejects) and
  `apps/web/src/app/router.tsx:50-52` (`CardErrorBoundary` renders the error card inside the `NoticeSlot`).
- Evidence: r3chunkfail at 390 (check-in due hinted, `CheckInDueCard` chunk aborted):
  - The reserve is on at 329 ms and off at 345 ms; Today moves up (0.1146 at 345 ms).
  - At 1857 ms, the end of the 1500 ms `CHUNK_FAILURE_GRACE_MS`, the "Couldn't load this card" card appears in the
    same slot and pushes Nutrition from y 281 to 460 (0.132).
  - A further 0.0699 shift at 1058 ms moves Water and Today's workout; I did not trace it.
  - CLS **0.326**. Re-review 2 measured 0.1506 on this path, with a 6 s grey box.
- Cause: the error card always mounts inside the slot, and release-on-mount already frees the reserve when it does.
  Releasing on rejection only empties the slot for the grace period. N7's "release at once on a chunk error" was my
  suggestion; it did not allow for K36's grace.
- Effect: rare. It needs a hinted notice whose chunk fails to load. When it happens, the page moves up, then moves
  down 1.5 s later.
- Fix: drop the rejection release, so the reserve holds until the error card mounts in it (the 150 px reserve is
  close to the error card's height of about 165 px). Or call the listeners in `quietChunk` when the grace ends and
  the failure is reported, not when the import rejects. Update the test at `TodayPage.test.tsx:544` to match.

#### N13. Minor: the CheckInDueCard null-path test passes without testing anything

- Where: `apps/web/src/features/today/TodayPage.test.tsx:594-600`.
- Evidence: the test renders through `RouterProvider`, which renders after the first `waitFor` check, so
  `querySelector('.empty\\:bg-surface-sunken')` is already null on the first try. With `release?.()` removed
  (`quietLazy.ts:39`), the test still passes. A diagnostic printed the reserved slot
  `<div class="min-w-0 empty:rounded-[var(--radius-md)] empty:bg-surface-sunken empty:min-h-[150px]"></div>` after
  the `waitFor`.
- Fix: add `await screen.findByRole('heading', { level: 1 });` before the `waitFor`. I tried this and reverted it:
  it passes with the real code and fails with the release removed (`AssertionError: expected <div …(1)></div> to be
  null`).

#### Nits

- N11. The header of `noticeHints.ts:11-12` says parity with core `dayTotals`, `lowIntakeCheckIn`, `isCheckInDue`,
  `GOAL_RULE`, `LOW_INTAKE_RULE` and `@/lib/install` "is enforced by `noticeHints.test.ts`". Today the tests cover
  two scenarios (check-in due, low intake) and the negative-kcal case.
  - Nothing ties the copied constants to core. These are `ROLLING_DAYS`, `MIN_LOGGED_DAYS`, `CONSECUTIVE_DAYS`,
    `FIRST_CHECK_IN_MIN_DAYS`, `GOAL_FLOORS` (equal today to `core/nutrition/goals.ts:13`) and
    `KIT_CHECK_INTERVAL_MS`. The UA and install helpers are not covered either.
  - A change in core would make the hint and the card disagree without failing a test.
  - Fix: add equality tests against core's exported rules, or reword the header.
- N14. In relaxed or auto mode, `runGuardedClsMatrix` (`e2e/ui-refresh-today.spec.ts:198-412`) marks a cell skipped
  when it has fewer than 3 valid runs, and the test still passes. So on a busy server, a regression where every run
  falls back shows up only in annotations. Fail, or `test.skip`, when every cell is skipped. The helper also differs
  from K54's `e2e/support/perf-budget.ts` (49e386b): it has its own `startLoadSample` returning `{start, finish()}`
  where K54's returns `{stop()}`. Unify the two after Batch 11.

### Guards

- Mode rule, compared with `git show 49e386b:e2e/support/perf-budget.ts`: the same `E2E_PERF_MODE` values, the same
  auto rule and the same `AUTO_STRICT_MAX_LOAD_PER_CORE` of 1.5.
  - Strict fails on any fallback (`expect(fallbackCount).toBe(0)`).
  - Relaxed annotates fallbacks, collects up to 5 valid runs in at most 10 tries, and needs at least 3 valid runs per
    cell (see N14).
  - On the valid runs, relaxed still enforces median < 0.05 and each run ≤ 0.1, which is stricter than K54's sanity
    bound.
- `[A5-throttled]` (CPU) and `[A5-network]` (150 ms, 1.6 Mbps) both run all six cells.
- Break-and-revert, `E2E_PERF_MODE=strict`, desktop-chromium, `-g "A5-network"`, rebuilt each time; tree clean and
  tip rebuilt afterwards:
  - (a) safety timer `TodayPage.tsx:71` 6000 to 800: **1 failed**, `r2slow CLS median for 390x844:check-in-due
    (mode=strict, load/core=3.78, ...)`, received 0.2601. Medians: 390 check-in due 0.2601, low intake 0.4169; 1440
    0.1056 and 0.136.
  - (b) import moved after `await openDb()`, plus the pre-N5 `noticeHints.ts` from 7cebea1: **1 failed**, `r2slow
    strict mode had 5 fallback run(s) for 390x844:default (load/core 2.75 ...)`. 30 of 30 runs fell back; hinted CLS
    went back to 0.1455 and 0.2145 at 390.
  - (b2, extra) only the import moved after `openDb`, with the new `noticeHints.ts`: **passed**, 0 of 30 fallbacks,
    worst median 0.0304. So the single fetch is what fixes N5; starting before `openDb` adds margin.
- N7 unit break: `release?.()` removed at `quietLazy.ts:39`; `TodayPage.test.tsx` 1 failed, 12 passed (the
  null-render test); reverted.

### True-cold CLS (five runs per cell; fresh context, HTTP cache cleared, service worker blocked; desktop-chromium)

Built from the tip. Each run records the CLS, whether the reserve was on before the notice, whether
`castiron:hints-timeout` was marked, and load per core. The server is shared, and load per core was 3.6 to 4.8 for
every cell. That load makes runs slower, not faster, so a pass under it is a conservative result. Budget is under
0.05 per run (A5).

| Profile | State | VP | Median | Runs | Reserve | Timeout | Load/core |
|---|---|---|---|---|---|---|---|
| CPU 4x | default | 390 | 0.0202 | .0186 .0202 .0202 .0202 .0202 | n/a | 0/5 | 4.39-4.82 |
| CPU 4x | check-in due | 390 | 0.0314 | .0314 ×5 | 5/5 | 0/5 | 3.86-4.30 |
| CPU 4x | low intake | 390 | 0.0086 | .0086 ×5 | 5/5 | 0/5 | 3.96-4.22 |
| CPU 4x | default | 1440 | 0.0097 | .0108 .0097 .0097 .0097 .0097 | n/a | 0/5 | 4.02-4.16 |
| CPU 4x | check-in due | 1440 | 0.0100 | .008 .0107 .0119 .01 .01 | 5/5 | 0/5 | 3.91-4.06 |
| CPU 4x | low intake | 1440 | 0.0056 | .0065 .0055 .0056 .0055 .0068 | 5/5 | 0/5 | 4.06-4.12 |
| Network | default | 390 | 0.0186 | .0186 .0202 .0089 .0186 .011 | n/a | 0/5 | 4.03-4.13 |
| Network | check-in due | 390 | 0.0304 | .0304 .0314 .0314 .0304 .0304 | 5/5 | 0/5 | 4.13-4.59 |
| Network | low intake | 390 | 0.0084 | .0084 ×5 | 5/5 | 0/5 | 3.84-4.46 |
| Network | default | 1440 | 0.0090 | .0081 .0041 .009 .009 .009 | n/a | 0/5 | 3.59-3.74 |
| Network | check-in due | 1440 | 0.0075 | .0077 .0068 .0075 .0082 .0068 | 5/5 | 0/5 | 3.59-4.36 |
| Network | low intake | 1440 | 0.0042 | .0042 .0042 .005 .0042 .0042 | 5/5 | 0/5 | 4.00-4.31 |

In re-review 2 the same hinted cells failed: 0.1455 and 0.2145 at 390 on the network profile. In every hinted run of
this round, `reserveOn` matched the h1 time to within 1 ms. On the network profile, noticeHints finished at 2215 to 2279
ms and h1 came at 2290 to 2402 ms. The notice landed 0.9 to 3.0 s after h1 (CPU) and about 3 s after (network), with no
further shift; the 0.0314 and 0.0304
at 390 are the small reserve-to-card height difference. The default cells have no hint and no notice.

### Checks run

- `npm run build`: exit 0 (tip; after each break; final rebuild of the restored tip before the regression chain).
- `npm run typecheck` 0; `npm run format:check` 0; `LINT_BASE=af9f283 npm run lint:changed` 0.
- Vitest, `--maxWorkers=2`, the 11 test files of the changed and nearby code: boot, noticeHints, TodayPage, quietLazy,
  settings-screens, account, wellbeing/components, CheckInPage, AskAiEntry, TargetsPage, BodyPage: **136/136**.
- Batch 10 tests keep their intent. `AskAiEntry.test.tsx` checks that the row has `data-quick-mode-row`, holds the
  toggle, and has the link as its last child. `TargetsPage.test.tsx` now checks the whole container, which is
  stricter.
- Code read and fine: `LowIntakeCard`'s new wrapper in `TodayCards.tsx` repeats the inner card's `useNutritionDaily`
  query to decide "settled empty". Dexie shares the query, and both use the same predicate. `CheckInDueCard`,
  `InstallTodayCard` and `KitCheckTodayCard` release only on a settled, empty result, not while loading.

### Bundle

- `npm run check:bundle`: **PASS**. Initial-route JS gzip **184.76 KB** (raw 549.06 KB), under the 184.85 KB cap and
  15.24 KB under the 200 KB budget. Preload lists 0.08 KB. Shell-shared graph acyclic (1 chunk).
- Lazy, not initial (none is in the initial list): `noticeHints` (1.78 KB gzip), `Sparkline`, `MiniBarChart`,
  `SplitPane`, `lazyPages`, `TodayCards`, `CheckInDueCard`.

### Regression specs (one spec per process, `--workers=1`, `--trace=off`, under `nice -n 10 timeout`; restored tip)

- desktop-chromium:
  - ui-refresh-today `10 passed (9.4m)`. Auto mode fell to relaxed at load per core 3.1 to 4.5, and every cell was
    still evaluated with 5 valid runs and 0 fallbacks.
  - Throttled medians: 390 0.0202, 0.0314, 0.0086; 1440 0.0097, 0.01, 0.0055.
  - Network medians: 390 0.0186, 0.0314, 0.0084; 1440 0.0081, 0.0075, 0.005.
  - body-weight `21 passed (1.4m)`; shell `20 passed (1.2m)`; smoke `9 passed (23.4s)`.
- iphone-webkit ui-refresh-today: `7 passed, 3 skipped (1.7m)` (the Chromium-only CLS guards skip).

### K36 (each alone, `--workers=1`, `nice -n 10 timeout 600`, restored tip)

- `e2e/smoke.spec.ts:129` desktop-webkit: `1 passed (4.6s)`
- `e2e/nutrition-library.spec.ts:341` desktop-webkit: `1 passed (11.1s)`
- `e2e/account-flows.spec.ts:126` iphone-webkit: `1 passed (17.8s)`

### Shots for Kavin

Today's settled layout did not change in this round. The only class change is `max-w-full` on the body link class,
which does not change the Today weight card's "Log weigh-in" button at these widths. So the re-review 2 shots (82b7189)
are final, in `/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ch1-review/.shots/UI-refresh-A-review/final/`:

- `today-390-{light,dark}.png`, `today-320-{light,dark}.png`, `today-usual-390-{light,dark}.png`
- `today-1440-{light,dark}.png`, `today-usual-1440-{light,dark}.png` and the matching `-viewport.png`

New for N10, in `/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ch1-review/.shots/UI-refresh-A-review/`:

- `r3body-r4-320-200.png` and `r3body-r4-390-200.png` (tip; the photos link is inside its card)
- `r3chunkfail-390-3s.png` (N12: the error card at 3 s, after the second shift)

## Re-check of A-f1 (d654e64)

VERDICT: PASS (0 blocking, 0 major, 2 low).

Reviewer: Claude Opus. Merged origin/Kav1n/ui-refresh-a-f1 at d654e64 into Kav1n/ui-refresh-a-review (merge 65c99f4).
Commits since 708c6ae: 624051f (N12, N13), 3edb252 (N11), a41d4e0 (N14, K55), d654e64 (note).

### Scope

- Exactly the 10 allowed files changed since 708c6ae: account/index.ts, TodayPage.tsx, TodayPage.test.tsx,
  noticeHints.ts, noticeHints.test.ts, lib/quietLazy.ts, core nutrition/checkin.ts, e2e/charts.spec.ts,
  e2e/ui-refresh-today.spec.ts and docs/notes/UI-refresh-A-f1.md.
- The CSP, the security headers, the console guard and vite.config are untouched. The lockfile is unchanged.
- Initial route 184.70 KB gzip (cap 184.85 KB). The new `KIT_CHECK_INTERVAL_MS` re-export added nothing.

### Status of the items

- **N12: fixed.** `retryableLazy` no longer releases the reserve on a rejected chunk (quietLazy.ts:104-136); the
  `errorListeners`, `chunkFailed` and context read are gone. `LazySlotReleaseContext` is now provided only by
  `NoticeSlot` (TodayPage.tsx:91) and read only by `useReleaseTodayNotice`, whose callers (InstallTodayCard,
  KitCheckTodayCard, TodayCards, CheckInDueCard) all release on a settled-empty render. No caller depended on the
  removed rejection release. The error card comes from `CardErrorBoundary` inside the slot, the slot's
  MutationObserver releases the reserve when it mounts, and the 6 s timer (TodayPage.tsx:72) stays as the backstop.
  The new unit test (TodayPage.test.tsx:549) holds the reserve at `CHUNK_FAILURE_GRACE_MS - 100` with no alert, then
  sees the alert and the release. Measured below: CLS on the failed-chunk path at 390 is 0.0401 (was 0.326).
- **N13: fixed.** Break-and-revert repeated: with `if (settledEmpty) release?.();` (quietLazy.ts:41) replaced by
  `void 0`, TodayPage.test fails both N7 tests ("releases notice reservation immediately when a hinted card settles
  on rendering null (N7)" and "releases checkin.due reservation via CheckInDueCard null path ... (N7, N13)") with
  `AssertionError: expected <div …(1)></div> to be null`. Reverted; tree clean.
- **N11: fixed, with one low item (issue 1).** The parity test (noticeHints.test.ts:265) compares the real exports:
  `LOW_INTAKE_RULE.rollingDays/minimumLoggedDays/consecutiveDays`, core `FIRST_CHECK_IN_MIN_DAYS`,
  `GOAL_RULE.floors` (toEqual) and the account `KIT_CHECK_INTERVAL_MS`. The new exports only add `export` to
  existing constants with the same values, so no behaviour changes. Break-and-revert: core
  `FIRST_CHECK_IN_MIN_DAYS = 99` makes the N11 test fail with `AssertionError: expected 7 to be 99`
  (`Tests 1 failed | 4 passed (5)`); reverted. The header now says the install helpers have no UA parity tests.
- **N14: fixed.** ui-refresh-today.spec.ts imports `effectivePerfMode`, `parsePerfMode` and `startLoadSample` from
  `./support/perf-budget` (line 5), so it shares K54's `E2E_PERF_MODE` values and the 1.5 load-per-core auto rule;
  the local copies are gone. perf-budget.ts is unchanged since 49e386b, and so are the other specs that use it. The
  medians and per-run thresholds are unchanged. Strict mode still asserts 0 fallbacks (line 361) before any skip. The
  all-skipped case (lines 364-367) calls `test.skip` with "every cell was skipped (< 3 valid non-fallback runs each
  under host load); re-run on a quieter host or with E2E_PERF_MODE=strict".
- **K55: fixed.** `applyMismatchedForcedColors` (charts.spec.ts:685) is used in all three loops (lines 718, 738,
  751). It writes `castiron.theme` and `data-theme`, emulates the forced scheme, waits two frames and then polls until
  both the stored and the applied theme equal the app theme. The check is real: theme.ts follows the media query only
  when the preference is `system`, and reads the stored preference each time. The app is unchanged. The thresholds
  are unchanged (text 4.5, cues 3, `cues.checked` at least 9 and 2).

### Issues

1. **Low. noticeHints.ts:11-13 still claims `isCheckInDue` parity is enforced.** The hint uses its own copy,
   `isCheckInDueHint` (noticeHints.ts:61), and the only check-in test (noticeHints.test.ts:97) is one "is due"
   scenario. Nothing compares it with core `isCheckInDue` (checkin.ts:39). Either drop `isCheckInDue` from the
   header, or add a table-driven test that runs both on the same inputs (not yet due, due on the weekday, first
   check-in before `FIRST_CHECK_IN_MIN_DAYS`, already checked in this week). Not blocking.
2. **Low, follow-up. A chunk that fails after the 6 s safety timer still shifts twice.** The reserve can no longer
   stay grey for good, but when the failure comes late the timer collapses the slot first and the error card then
   pushes the page down again. Seen in one of 3 longer abort runs at 390 under load (error card at 8.2 s; CLS
   0.2827) and in hang mode (collapse at about 6.5 s). This is the same 6 s mark A-f1b records. Possible follow-up:
   let `NoticeSlot` know that a chunk import is still pending and only collapse on the timer when none is. Not
   blocking for this round.

### Measurements: failed chunk on the hinted check-in card (desktop-chromium, load per core 3.6 to 3.8)

The probe routes `CheckInDueCard-*.js` to abort (3 runs per width, read at h1 + 5 s, then again at h1 + 9 s) or
to hang for 15 s (1 run per width, read at h1 + 9 s). The reserve is 150 px.

| Case | CLS per run | Error card (ms) | Grey box (ms) | Reserve left at end |
|---|---|---|---|---|
| abort 390, 5 s | 0.0401, 0.0401, 0.0311 | 2163, 5531, not yet | 641-2075, 953-5412, 668-5735+ | no, no, yes at 5.7 s |
| abort 390, 9 s | 0.0401, 0.2827, 0.0401 | 2393, 8229, 5300 | 783-2330, 580-6538, 649-5204 | no, no, no |
| abort 1440, 5 s | 0.008, 0.0091, 0.008 | 2219, 3541, 2270 | ends before the error card | no |
| abort 1440, 9 s | 0.0096, 0.0082, 0.008 | 2379, 2302, 2189 | ends before the error card | no |
| hang 390 | 0.1506 | none by 9 s | 713-6569 | no (timer at 6.6 s, shift 0.1195) |
| hang 1440 | 0.0595 | none by 9 s | 466-6339 | no (timer at 6.5 s, shift 0.0514) |

- In the normal abort runs the shift timeline at 390 is 0.0014 and 0.0297 (Water card, before the error, also on
  the healthy path) and then 0.0089 when the error card replaces the reserve. At 1440 the error card adds no shift.
- In the late run (abort 390, 9 s, run 2) the timer collapsed the slot at 6569 ms (0.1195) and the error card
  came in at 8232 ms (0.132). That is issue 2.
- The re-review 3 baseline on this path at 390 was 0.326, with the up and down shifts at 345 ms and 1857 ms.
- Shot: `.shots/UI-refresh-A-review/af1chunk-abort-390.png` (the error card sits where the check-in card goes).

### Commands (targeted; the full CI is batch 12's gate)

- `npm run typecheck`: exit 0.
- `LINT_BASE=708c6ae npm run lint:changed`: exit 0, `linting 9 changed file(s) (since 708c6ae)`.
- `npm run format:check`: exit 0.
- Vitest, `--maxWorkers=2`, checkin-golden, boot, TodayPage, noticeHints, quietLazy: `Test Files 5 passed (5)`,
  79 tests passed.
- `npm run build`: exit 0. `npm run check:bundle`: exit 0, `TOTAL raw 548.86 KB | gzip 184.70 KB`,
  `Shell-shared static import graph: acyclic (1 chunk)`, `PASS: Within 200 KB gzip budget (15.30 KB headroom).`
- E2E, each spec alone, `--workers=1 --trace=off`, under `nice -n 10 timeout 1800`, host load average 31 to 41:
  - ui-refresh-today desktop-chromium: `1 failed`, `9 passed (11.9m)`. The failure is [A5-throttled]:
    `CPU 4x CLS run for 1440x900:low-intake exceeded 0.1 (mode=relaxed, valid=0.0055, 0.0081, 0.1399, 0.1399,
    0.0055 ...)`. The worst run's timeline is a 0.0689 shift up at 8276 ms and a 0.0669 shift back down at 8456 ms:
    the 6 s timer released the low-intake reserve 180 ms before the card mounted. That is the case A-f1b handles.
    All 12 cells were in relaxed mode (load per core 4.4 to 6.0), evaluated, with 5 valid runs and 0 fallbacks.
    - Throttled medians: 390 0.0202, 0.0314, 0.0086; 1440 0.0097, 0.0089, 0.0081.
    - Network medians: 390 0.0174, 0.0314, 0.0084; 1440 0.0081, 0.0068, 0.0048.
  - ui-refresh-today iphone-webkit: `3 skipped`, `7 passed (3.5m)` (the Chromium-only CLS guards skip).
  - charts desktop-chromium: `19 passed (2.1m)`, including "[TR-15][NU-9][PR-8] Major 2: forced-colors mismatched
    schemes keep chart text >= 4.5:1 and non-text cues >= 3:1".

## Re-check A-f1b (b94d8eb, bd7e3af, 000d587)

VERDICT: PASS (0 blocking, 0 major, 0 low). Reviewed tip: 000d587.

Reviewer: Claude Opus. Merged origin/Kav1n/ui-refresh-a-f1 into Kav1n/ui-refresh-a-review twice: at bd7e3af (merge
4e2b812) and at 000d587 (merge 6509ce5). Scope is only the changes after d654e64: TodayPage.tsx, TodayPage.test.tsx,
noticeHints.ts, e2e/ui-refresh-today.spec.ts and the author note. No other file changed.

### What I checked

- **The mark (TodayPage.tsx:72-77).** `performance.mark('castiron:notice-safety-timeout')` is called only inside the
  6 s `setTimeout` callback, before `release()`. It is guarded by `typeof performance !== 'undefined'` and
  `typeof performance.mark === 'function'`, and the name matches the one the spec reads. It does not run on the other
  paths:
  - The MutationObserver release calls `release()` only. The release re-renders the slot without the ref, and the ref
    cleanup clears the timer.
  - A slot that already has children when the ref attaches releases at once and returns before the timer starts.
  - A slot with no reserve gets no ref, so no timer starts.
- **The new unit test (TodayPage.test.tsx:642)** covers both directions. Case 1: the card mounts first and there is
  still no mark after 6.5 s. Case 2: the card never mounts, the reserve is still there and there is no mark at
  5.9 s, then at 6.1 s the reserve is gone and there is exactly one mark. Two break-and-reverts, both restored with a
  clean tree:
  - With the `performance.mark` call removed, the test fails with `AssertionError: expected +0 to be 1`
    (`Tests 1 failed | 13 passed (14)`).
  - With a mark added to the MutationObserver release instead, it fails with `AssertionError: expected 1 to be +0`
    (`Tests 1 failed | 13 passed (14)`).
- **Fallback kinds (ui-refresh-today.spec.ts).** `FallbackKind` is `'hints' | 'safety' | false`, and both evaluate
  sites classify the run the same way: `hints` first, then `safety`, else `false`. The sites are `runGuardedClsMatrix`
  (about line 293) and the [A5] loop (about line 584). The type annotation inside `page.evaluate` is erased at build
  time, so the browser code is plain JavaScript.
  - Strict mode: any run with either kind makes `fallbackCount` non-zero, and `expect(fallbackCount).toBe(0)` fails.
    The message now lists the kinds.
  - Relaxed mode: runs of either kind are left out of the valid set, the median and the 0.1 per-run cap. The
    `perf-fallback` and `perf-skipped` annotations name the kinds, as `[hints,safety]` and
    `[fallbacks: hints,safety]`.
  - The [A5] loop still counts fallbacks without excluding them, as before; its median uses every run.
  - The `expectNoticeText` wait still runs before the evaluate, so a hinted card that never mounts still fails the
    run.
- **Skip order (000d587).** The `test.skip(allSkipped || allHintedSkipped, ...)` block now comes after the assertion
  loop. The strict fallback check and the median and per-run checks of every cell that was not skipped (the
  `:default` cells included) run first, and they are hard `expect`s, so a failing default cell fails the test before
  the skip can hide it. The skip reason names the case: "every cell" or "every hinted cell".
- **noticeHints.ts header (lines 11-16).** It now lists only what noticeHints.test.ts checks (`LOW_INTAKE_RULE`,
  `FIRST_CHECK_IN_MIN_DAYS`, `GOAL_RULE.floors`, `dayTotals`, `lowIntakeCheckIn` and the account
  `KIT_CHECK_INTERVAL_MS`). It says that `isCheckInDueHint` and the install helpers have no parity tests. This closes
  issue 1 of the A-f1 re-check.
- Issue 2 of the A-f1 re-check is unchanged. A chunk failure that arrives after 6 s still shifts the page twice. The
  CLS guard now names such runs `safety` and leaves them out in relaxed mode, and strict mode still fails on them. It
  stays a product follow-up, not a fix for this round.

### Commands (targeted; the full CI is batch 12's gate)

- At bd7e3af: `npm run format:check` exit 0; `npm run typecheck` exit 0; `LINT_BASE=708c6ae npm run lint:changed` exit
  0 (`linting 9 changed file(s) (since 708c6ae)`); Vitest `--maxWorkers=2` on TodayPage.test.tsx and
  noticeHints.test.ts: `Test Files 2 passed (2)`, `Tests 19 passed (19)`.
- `npm run build` exit 0. `npm run check:bundle` exit 0: `TOTAL raw 548.97 KB | gzip 184.72 KB` (cap 184.85 KB),
  `Shell-shared static import graph: acyclic (1 chunk)`, `PASS: Within 200 KB gzip budget (15.28 KB headroom).`
  000d587 changes only the spec and the note, so the build stands.
- At 000d587: format:check, typecheck and lint:changed exit 0 again.
- E2E at 000d587, e2e/ui-refresh-today.spec.ts on desktop-chromium, `--workers=1 --trace=off` under
  `nice -n 10 timeout 1800`, host load average 31 to 36: `10 passed (8.9m)`.
  - Every cell was in relaxed mode (load per core 3.4 to 4.83), evaluated with 5 valid runs, 0 fallbacks, and no
    `[hints]` or `[safety]` runs. There were no `perf-fallback` or `perf-skipped` annotations, and the [A5] loop also
    had 0 fallbacks.
  - Throttled medians: 390 0.0202, 0.0314, 0.0086; 1440 0.0097, 0.01, 0.0055.
  - Network medians: 390 0.0091, 0.0304, 0.0084; 1440 0.0068, 0.008, 0.0049.
  - [A5] medians: 390 0.0202, 0.0202, 0.0184, 0.0314, 0.0086, 0.0152; 1440 0.0103, 0.009, 0.0067, 0.0111, 0.0097,
    0.0077.
  - The [A5-throttled] 1440 low-intake failure from the A-f1 re-check did not recur. This time all 5 runs stayed at
    or below 0.0081.
