# Q3F-1 review — shell fixes from Q3-1 and five `/account` items from Q3-1s

- **Verdict:** **FAIL**
- **Counts:** **0 blocking, 2 major, 4 minor, 3 nit**
- **Reviewed branch & commit:** `Kav1n/q3f-1-shell` at `4824833637cc3f961755384feab6570cde0dda94` (base `c21c65cbf550cea65a03f68d422b6f60f23a0f48`), author's note `docs/notes/Q3F-1.md`.
- **Reviewer:** Gemini (different model family from author Claude Opus), on branch `Kav1n/q3f-1-review`, 2026-12-09.

## Summary

The shell and `/account` fixes themselves are well-engineered, clean, and visually transformative on iPhone WebKit and 1440 px desktop (light and dark), with all static checks, bundle budget (`186.52 KB` gzip), unit tests, and E2E specs green (modulo the pre-existing date-dependent Food diary 150% K60 failure). Two **major** issues prevent a pass:

1. **M-1 (`DiagnosticsPage.tsx`):** The `/diagnostics` body cards still overlap text and overflow horizontally past 320 px at 200% text (WCAG 2.2 1.4.10 Reflow / 1.4.4 Resize Text) in a file modified on this branch.
2. **M-2 (`e2e/shell.spec.ts`):** Independent break-and-revert of Q3-1-7 (`--floating-room` removed from `Shell.tsx:591`) STILL PASSED `e2e/shell.spec.ts --grep "Q3-1-7"` because the test shares a block with Q3-1-9 (which aborted first in the author's Run 2) and does not wait for the lazy Progress TodayCard before measuring `lastBottom`.

There are also four minor findings (Q3F-2 merge conflict on `/food` phone `PIN_CASES`, double `quietChunk` on `TodayCardEntry`, two remaining raw sticky `<header>`s in `SettingsHost.tsx`, and marking `signOutIntent` on flow open rather than submit) and three nits.

---

## Scope check

`git diff --name-status c21c65c...4824833` lists **30 files** (`1974 insertions, 197 deletions`):

- **App shell (7):** `apps/web/src/app/{MoreHub.tsx,SettingsHost.tsx,Shell.tsx,commands.dedupe.test.tsx,commands.tsx,contributions.ts,router.tsx}`
- **UI (2, `PageHeader` only):** `apps/web/src/ui/{PageHeader.tsx,PageHeader.pin.test.tsx}`
- **Account (5):** `apps/web/src/features/account/{AccountPage.tsx,AccountPage.states.test.tsx,account.test.tsx,signOutIntent.ts,flows/AccountFlowPage.tsx}`
- **Today (2):** `apps/web/src/features/today/{TodayPage.tsx,TodaySyncBadge.tsx}`
- **Progress / TodayCardEntry (3):** `apps/web/src/features/progress/{TodayCardEntry.tsx,TodayCardEntry.remount.test.tsx,lazyPages.tsx}`
- **Diagnostics (1):** `apps/web/src/features/settings/diagnostics/DiagnosticsPage.tsx`
- **Training quick action / bar (4):** `apps/web/src/features/training/{chunkCopy.ts,index.ts,quickActionLabel.ts,components/ActiveWorkoutSlot.tsx}`
- **E2E (5):** `e2e/{about-diagnostics.spec.ts,account-flows.spec.ts,page-header.spec.ts,settings-general.spec.ts,shell.spec.ts}`
- **Note (1):** `docs/notes/Q3F-1.md`

Confirmed clean: zero changes to config files (`playwright.config.ts`, Vite/TS/ESLint configs), console guard / `e2e/support/**`, coordinator-owned docs (`STATUS`, `TASKS`, `CHECKPOINTS`, `MODEL_ROUTING`, `KNOWN_ISSUES`), `package*.json`, `docs/qa/*`, or any `apps/web/src/ui/*` file other than `PageHeader`.

---

## Findings

### Major

#### M-1 — `/diagnostics` body overlaps text and overflows 320 px at 200% text (WCAG 2.2 1.4.10 / 1.4.4)
- **Where:** `apps/web/src/features/settings/diagnostics/DiagnosticsPage.tsx:591-634`, `639-688`, `694-744`
- **Severity:** Major
- **Why it matters:** `DiagnosticsPage.tsx` is modified on this branch (for Q3-1-3). While its header now fits cleanly inside 320 px at 200% text, the page body in `.shots/Q3F-1/shell/diagnostics__text200-dark__320.png` fails WCAG 2.2 1.4.10 Reflow and 1.4.4 Resize Text:
  - Fixed `grid-cols-2` `<dl>` grids (lines 591, 639, 694) lack `min-w-0` and wrapping rules on monospace `<dd>` cells, causing text to collide across columns (`"Capabilities"` overlaps `"wakeLock,"`, `"localOnly"` overlaps `"Signed"`, `"Unreadable"` overlaps `"Attention"`) and overflow past the right edge of cards and the 320 px viewport (`"c21c65c"`, `"browser"`, `"unknown"`, `"(fixtures)"`, and `"installing"` when an SW is installing).
  - Live row counts (`DiagnosticsPage.tsx:680-687`) use `grid-cols-2` where each row `div` lacks `min-w-0` and is too narrow at 200% text, truncating table names to 1–2 letters (`"d..."`, `"cu..."`, `"re..."`, `"sa..."`, `"w..."`) and making them unreadable.
- **Suggested fix:** Switch the `<dl>` grids (lines 591, 639, 694) and Live row counts grid (line 680) to `grid-cols-1 sm:grid-cols-2` (because `sm` = `40rem` scales with 200% root font size), add `min-w-0` to grid items, and add `[overflow-wrap:anywhere]` or `break-words` on monospace `<dd>` values.

#### M-2 — Q3-1-7 E2E proof passes falsely when the Q3-1-7 fix is reverted
- **Where:** `e2e/shell.spec.ts:790-845` (specifically lines `806-845`)
- **Severity:** Major
- **Why it matters:** Removing `+var(--floating-room,0px)` from `apps/web/src/app/Shell.tsx:591` (completely undoing Q3-1-7 while keeping Q3-1-9 intact), rebuilding, and running `e2e/shell.spec.ts --grep "Q3-1-7"` **passed (1/1)** instead of failing. Two reasons:
  1. In the author's Run 2 break-and-revert (`docs/notes/Q3F-1.md:159`), Q3-1-9 was reverted in the same run, so the combined test aborted at line 810 (`no "Resume workout"`) before ever reaching the Q3-1-7 assertion at line 844.
  2. When Q3-1-7 is reverted alone, the test navigates back to `/today` and scrolls immediately without waiting for the lazy bottom Progress card (`"Open Progress"`) to finish rendering, so `querySelectorAll('a[href], button, [role="button"]')` measures an earlier card sitting above the 329 px Progress skeleton. Furthermore, direct measurement on the broken build *after* `"Open Progress"` loads shows that at `200%` text `"Open Progress"` happens to sit at `lastBottom = 699.4 <= floatingTop = 702` because the card's doubled bottom padding lifts the button while the card itself (`756.4`) is still buried 54.4 px behind the bar (at `100%`, `lastBottom = 726.6 > 718` fails by 8.6 px; on `/more`, `"Diagnostics"` is covered by 20.5 px at 100% and 20.8 px at 200%).
- **Suggested fix:** Wait for the bottom-most control (e.g. `"Open Progress"` on `/today`) before scrolling, test `/more`'s `"Diagnostics"` row as well (or separate Q3-1-7 into its own test), and assert that both the last control's bottom AND `<main>`'s last content block bottom sit `<= floatingTop` at 100% and 200%.

### Minor

#### m-1 — Merge conflict with Q3F-2 (`Kav1n/q3f-2-food`) in `e2e/page-header.spec.ts` `PIN_CASES`
- **Where:** `e2e/page-header.spec.ts:468, 472, 505, 515` (against `origin/Kav1n/q3f-2-food:apps/web/src/features/nutrition/diary/DiaryPage.tsx:264-270`)
- **Severity:** Minor
- **Why it matters:** On `Kav1n/q3f-2-food`, `DiaryPage.tsx:265` sets `sticky={isDesktopLayout}` (so `sticky={false}` at 390 px) and manually adds `max-lg:static [@media(max-height:700px)]:static`. When `sticky` is `false`, `PageHeader` omits `data-pinned` and renders `position: static`. Once Q3F-1 and Q3F-2 are merged, both `/food` phone cases in `PIN_CASES` (`390×844/100%` expecting `data-pinned="true"` and `sticky`, and `390×844/200%` expecting `data-pinned="false"`) will fail at `e2e/page-header.spec.ts:505`.
- **Suggested fix:** At merge time, either remove Q3F-2's phone `sticky={isDesktopLayout}` workaround so `DiaryPage` passes `sticky` unconditionally and lets `PageHeader`'s `usePinGuard` manage pinning (matching the author's design), or update `PIN_CASES` if `/food` is intentionally non-sticky on phones.

#### m-2 — Double `quietChunk` wrapping on `TodayCardEntry` doubles failure delay now and causes 4× retries / 9 s delay with R1
- **Where:** `apps/web/src/features/progress/TodayCardEntry.tsx:11, 56-59` and `apps/web/src/features/progress/lazyPages.tsx:53`
- **Severity:** Minor
- **Why it matters:** `lazyPages.tsx:53` exports `loadTodayCard = quietChunk(() => import('./TodayCard'))`, and `TodayCardEntry.tsx:11` wraps `() => import('./lazyPages').then((mod) => mod.loadTodayCard())` in a second `quietChunk(...)`. With `CHUNK_FAILURE_GRACE_MS = 1500` ms (`quietLazy.ts:46`), a failed `TodayCard` chunk currently waits `3000 ms` before showing Retry. Once R1 (`origin/Kav1n/r1-fix`, `f72cfe0`) lands automatic online retry inside `quietChunk`, inner `quietChunk` retries twice (3 s) and outer `quietChunk` retries the inner call again -> **4 fetch attempts and 9 seconds** (6 × 1500 ms) before surfacing the error card. Additionally, mutating module-level `stale = true` in `static getDerivedStateFromError()` (`TodayCardEntry.tsx:57`) is a render-phase side effect.
- **Suggested fix:** Export `export const loadTodayCard = () => import('./TodayCard');` unwrapped in `lazyPages.tsx:53` (keeping the single outer `quietChunk` in `TodayCardEntry.tsx:11`), and move `stale = true` into `componentDidCatch()`.

#### m-3 — `SettingsHost.tsx` leaves two hand-made sticky `<header>` elements outside `PageHeader`'s pin guard
- **Where:** `apps/web/src/app/SettingsHost.tsx:117, 131`
- **Severity:** Minor
- **Why it matters:** While the phone `/settings/$section` header (`SettingsHost.tsx:70-74`) was converted to `<PageHeader sticky>`, the `/settings` index phone header (`SettingsHost.tsx:131`) and empty-sections header (`SettingsHost.tsx:117`) in the same file still use raw `<header className="sticky top-0 z-[var(--z-sticky)] ...">`. They bypass `usePinGuard`, so on a landscape phone at 200% text (e.g., 568×320 or 667×375), the ~98 px header exceeds 25% of viewport height and remains pinned.
- **Suggested fix:** Replace both raw sticky `<header>` blocks in `SettingsHost.tsx:117` and `:131` with `<PageHeader sticky title="Settings" />`.

#### m-4 — `signOutIntent` is marked on opening `/account/signout` rather than on submitting sign-out
- **Where:** `apps/web/src/features/account/flows/AccountFlowPage.tsx:67-75`
- **Severity:** Minor
- **Why it matters:** Marking `sessionStorage` on mount of `/account/signout` (instead of when the user actually clicks Sign out in `SignOutFlow`) adds two extra stale-mark paths beyond the cross-tab path noted in `docs/notes/Q3F-1.md:246-248`:
  1. If a background 401 revokes the session *while* `/account/signout` is open and the user leaves without signing out, cleanup sees `identity.signedIn === false` and keeps the mark -> `/account` shows calm `"You're signed out"` instead of the 401 warning.
  2. If the user opens `/account/signout` and then reloads or navigates via the URL bar to another route (e.g. `/today`), React cleanup never runs; if a 401 occurs before they visit `/account` while signed in, the stale mark suppresses the warning.
- **Suggested fix:** Call `markSignOutIntent()` inside `SignOutFlow`'s `executeSignOut` (`ManageFlows.tsx:663`) only when `signOut({ removeData: false })` succeeds (and clear on successful sign-in/sign-up/recover in `AuthFlows.tsx` as well as `AccountPage.tsx`), until Q3F-1s stores the sign-out reason in the sync engine.

### Nits

#### n-1 — `usePinGuard` lacks hysteresis against iOS Safari toolbar collapse/expand during scroll
- **Where:** `apps/web/src/ui/PageHeader.tsx:71-76`
- **Severity:** Nit
- **Why it matters:** On iOS Safari, scrolling down collapses browser chrome and grows `window.innerHeight` by ~80–110 px, firing `window` `resize`. A borderline header (~167–195 px, e.g. `/food` with `DateStrip` or wrapped title at ~135–150% text on a ~664–780 px Safari viewport) can start unpinned and snap back to `sticky` mid-scroll when the toolbar collapses, then unpin again when scrolling up.
- **Suggested fix:** Use a small hysteresis band (e.g., unpin above `0.25`, re-pin below `0.22`) or defer vertical-only `resize` re-pinning until `scrollY === 0` or `innerWidth` changes.

#### n-2 — `e2e/page-header.spec.ts` Account (200%) does not explicitly assert `status` does not overlap `h1`
- **Where:** `e2e/page-header.spec.ts:302-310`
- **Severity:** Nit
- **Why it matters:** Unlike `e2e/shell.spec.ts:774` (`m.sameRow ? m.rightOfTitle : m.belowTitle`), `page-header.spec.ts` checks `inTitleGroup` and `>= 44×44` when `expectStatus: true` (Account 200%) without explicitly checking non-overlap with `h1`. Flexbox wrapping prevents overlap in practice, so this is only a test-precision nit.
- **Suggested fix:** Assert `statusRect.left >= h1Rect.right - 0.5 || statusRect.top >= h1Rect.bottom - 0.5` in `measureHeader` whenever `status` is present.

#### n-3 — `BANNER_LINK` (`AccountPage.tsx:75-76`) lacks border and hover styling
- **Where:** `apps/web/src/features/account/AccountPage.tsx:75-76`
- **Severity:** Nit
- **Why it matters:** `"Export data"` in the danger banner uses `bg-surface-interactive text-fg` without `border border-line-control` or `hover:bg-surface-interactive-hover`, making it look flatter than adjacent secondary buttons and omitting desktop hover feedback.
- **Suggested fix:** Add `border border-line-control hover:bg-surface-interactive-hover motion-safe:transition-colors`.

---

## Soundness answers (3a–3h)

### 3a. Q3-1-1 — PageHeader pin guard (`apps/web/src/ui/PageHeader.tsx:53-84, 133-137`)
- **Unpin loop / flicker?** No. `STICKY_FRAME` (lines 54–55) holds the padding, border, and background permanently while `PIN` (line 56) toggles only `sticky top-0 z-[var(--z-sticky)]`. Switching `position: sticky` ↔ `position: static` does not alter `offsetHeight` or flow geometry, so `ResizeObserver` cannot oscillate. Initial state is `true` and corrected synchronously in `useLayoutEffect` before paint.
- **iOS Safari toolbar collapse (`innerHeight` change during scroll)?** Yes, for borderline headers (~167–195 px on a ~664–780 px Safari viewport, e.g. `/food` with `DateStrip` or wrapped titles at ~135–150% text): `window` `resize` fires when the Safari toolbar collapses/expands, and because `usePinGuard` compares directly against `window.innerHeight * 0.25` with no hysteresis (`PageHeader.tsx:72-75`), a header in that band can flip `pinned` mid-scroll (**n-1**). At 100% text on Today/More (~69–105 px) and 200% text (~248 px), both are well outside the transition band.
- **Landscape phone at 100% text?** Works well: at 844×390 or 667×375, 25% is 93.75–97.5 px. Single-row headers like `/more` (~69 px) stay pinned; multi-row headers like `/today` (`actionsLayout="stacked-mobile"`, ~120 px below `lg`) and `/food` (with `DateStrip`, ~160 px) exceed 25% and cleanly scroll away.
- **Covers every sticky header?** No. All `<PageHeader sticky>` callers are covered, but raw `<header className="sticky top-0 ...">` elements remain in `SettingsHost.tsx:117, 131` (inside this branch — **m-3**), and outside this branch in `AboutPage.tsx:16`, `LicensesPage.tsx:65`, `DataPage.tsx:398`, `PhotosPage.tsx:149`, `AddFoodPage.tsx:986`, `EditorShell.tsx:31`, `AskAiPage.tsx:104`, and `WorkoutLoggerPage.tsx:1468`.
- **Interaction with Q3F-2 (`origin/Kav1n/q3f-2-food:apps/web/src/features/nutrition/diary/DiaryPage.tsx:263-270`)?** Partially conflicting (**m-1**). Q3F-2 passes `sticky={isDesktopLayout}` (disabling `sticky` and `data-pinned` at `< 1024 px`) plus `className="max-lg:static [@media(max-height:700px)]:static"`. On desktop 1440×900 they work together; on desktop ≤ 700 px height Q3F-2's CSS forces `static` while `data-pinned` remains `"true"`; on phone 390×844 Q3F-2 disables `sticky` completely, which breaks Q3F-1's `/food` 390 px `PIN_CASES` assertions in `e2e/page-header.spec.ts:468, 472, 505`.

### 3b. Q3-1-4 tab labels and Q3-1-6 status slot
- **Q3-1-4 (`apps/web/src/app/Shell.tsx:469-477`):** Each tab is a size container (`@container ... px-1`) with label `text-[length:max(11px,min(var(--text-xs),calc(100cqi/4.8)))]`. At 320 px / 200% text, each tab is 64 px wide (`px-1` = 16 px horizontal padding at 200%, `100cqi = 48 px`), clamping cleanly at `11 px` (`48/4.8 = 10 -> 11 px`); at 390 px / 200% text, `100cqi = 62 px -> 12.92 px`; at 390 px / 100% text, it keeps `var(--text-xs) = 12 px`. Verified in `.shots/Q3F-1/shell/more__text200-dark__320.first.png` and `today__text200-dark__390.first.png`: all five labels (`Today`, `Food`, `Train`, `Progress`, `More`) are legible, unclipped, well separated, and retain their exact visible/accessible names.
- **Q3-1-6 (`PageHeader.tsx:117-180`, `TodayPage.tsx:327-364`, `TodaySyncBadge.tsx:10`, `MoreHub.tsx:195-206`, `AccountPage.tsx:198-212`):** The status slot (`h-[44px] min-w-[44px] shrink-0`, px-sized so it does not double at 200% text) wraps only when `status !== undefined`, preserving K60-CLS's exact DOM everywhere else. Both the title group (`PageHeader.tsx:142`), the title+status wrapper (`PageHeader.tsx:170`), and `titleText` (`PageHeader.tsx:119`) keep `flex-auto` (never `basis-0` / `flex-1`), preserving K60's anti-mid-word-crushing contract. Empty actions boxes are gone on `/more`, `/account`, and card-less `/today`.
- **E2E edits (`e2e/page-header.spec.ts`, `e2e/shell.spec.ts`):** No existing assertions were weakened. `e2e/shell.spec.ts` only adds four new tests. `e2e/page-header.spec.ts` strengthens Account 100%/200% and More 200% to verify `actions === null` and the new status slot (`inTitleGroup`, `>= 44×44`, `verticalOverlapWithH1` on row 1), keeping all existing K60 assertions intact (only a minor precision nit on Account 200% non-overlap, **n-2**).

### 3c. Q3-1-7 — `--floating-room` (`apps/web/src/app/Shell.tsx:551-566, 591, 600-615`)
- **Reset when bar or error card goes away?** Yes. `<aside ref={floatingRef}>` has no padding or border of its own; when `ActiveWorkoutSlot` returns `null` (workout finished/discarded, or on `/train/workout/$id` where `ActiveWorkoutBar` hides itself), the aside's `offsetHeight` drops to `0`, `ResizeObserver` fires `update()`, and `--floating-room` is set to `0px`. If `hasFloatingSlots` becomes `false` or `ShellFrame` unmounts, cleanup calls `observer?.disconnect()` and `main.style.removeProperty('--floating-room')`, falling back to `0px`. When visible, `<aside>` sits `8px` above the tab bar while `<main>` adds `32px + var(--floating-room, 0px)`, leaving `24px` of clearance above the bar (meeting `ia.md §4`'s 16 px rule) — verified visually in `.shots/Q3F-1/shell/{today,more,food}__workout-bar-bottom-dark__390.png` and in our geometry check. (However, the automated E2E test for Q3-1-7 fails to catch a regression — **M-2**.)
- **Desktop unchanged?** Yes. `Shell.tsx:591` applies `lg:pb-8` at `>= 1024 px`, overriding the mobile `calc(...)` padding completely.

### 3d. Q3-1-8, Q3-1-9, and Q3-1-14
- **Q3-1-8 (`apps/web/src/app/commands.tsx:648-670`):** Adding `seenIds.add(action.id)` alongside `quickAction.${action.id}` deduplicates `body.logWeight` (`features/body/index.ts:16,20`). Auditing all `quickActions` and `commands` across `features/{body,nutrition,onboarding,progress,targets,training}` confirms no two distinct actions share an ID (`body.logWeight` is the only overlap, and its quick action and command are identical). Keyboard shortcuts read `activeCommands` directly (`commands.tsx:694-700`), so shortcuts are never hidden. (Minor caveat for future features: if a quick action and command share an ID where only the command declares `keys`, the palette entry would omit the key badge unless `action.shortcut` is also set.)
- **Q3-1-9 (`features/training/quickActionLabel.ts`, `ActiveWorkoutSlot.tsx:46-49`, `TodayPage.tsx:105-130`, `features/training/index.ts:44-45`):** `ActiveWorkoutSlot` stays mounted in `Shell`'s floating slot across all routes and watches `db.workouts.where('status').equals('active').filter(w => !w.deleted).count()` via `useLiveQuery`, calling `publishWorkoutActive(activeCount > 0)`. Both `finishWorkout` (`status: 'completed'`) and `discardWorkout` (`status: 'discarded'` / soft-delete) drop `activeCount` to `0`, flipping the label back to `"Start workout"` immediately across routes. On cold reload, `ActiveWorkoutSlotHost` mounts with `Shell`, loads `ActiveWorkoutSlot`, resolves `useLiveQuery`, and publishes `true` when an active workout exists. Keeping the store free of `@/db` preserved the bundle budget (`quickActionLabel` is `0.25 KB` gzip).
- **Q3-1-14 (`ActiveWorkoutSlot.tsx:28-32`, `chunkCopy.ts`):** `ChunkCardBoundary.tsx:80-95` renders `<Button>` as a direct child of the container receiving `BAR_FAILED_CLASS`, so `[&>button]:shrink-0 [&>button]:whitespace-nowrap` reliably keeps `"Try again"` on one line (verified in `.shots/Q3F-1/shell/q3-1-workout-bar-error__small-dark__320.png`), and moving `CHUNK_FAILED_WORKOUT_CONTROLS` into the lazy `ActiveWorkoutSlot` chunk keeps it out of the initial bundle.

### 3e. Q3-2-18 (`RoutePending`) and `TodayCardEntry` follow-up
- **`RoutePending` (`apps/web/src/app/router.tsx:44-53, 184-187`):**
  - **Inside the shell:** Yes — `rootRoute` (`router.tsx:99-102`) renders `Shell` synchronously, so `defaultPendingComponent: RoutePending` renders inside `<Outlet />` within `<main>` while child `lazyRouteComponent` chunks download.
  - **Role, name, reduced motion:** `role="status"`, `aria-label="Loading page"`, decorative blocks `aria-hidden="true"`, animation gated by `motion-safe:animate-pulse` (`router.tsx:44-52`).
  - **Timings & R1 chunk retry (`origin/Kav1n/r1-fix`, `f72cfe0:apps/web/src/lib/quietLazy.ts`):** `defaultPendingMs: 150`, `defaultPendingMinMs: 200` prevent fast-load flashes and flicker. TanStack Router's `lazyRouteComponent` routes (guarded by `routeChunkGuard.ts`) use `RoutePending` and hand errors to `RouteErrorScreen`; `LazySettingsHost` (the one `retryableLazy` route in `router.tsx:28-30`) keeps its own `<Suspense fallback={<SettingsHostFallback />}>` which seamlessly spans R1's `quietChunk` retry and `ErrorRelay`/`ChunkBoundary` handoff. No conflict with R1.
- **`TodayCardEntry` (`apps/web/src/features/progress/TodayCardEntry.tsx:11-23, 54-91`, `lazyPages.tsx:53`):**
  - Keeps one module-level `TodayCardLazy = lazy(load)` and only swaps in a fresh `lazy(load)` when `stale === true` on a subsequent `Attempt` mount (`useState(currentLazy)`), so remounting Today paints the card immediately with no skeleton frame (`TodayCardEntry.remount.test.tsx` proves this).
  - **No retry loop / R1F compatibility:** Because each `Attempt` snapshots `Lazy` into its own `useState(currentLazy)` (line 79) — matching R1F's `private readonly lazy = current` snapshot in `f72cfe0:quietLazy.ts:185` — a failure cannot cause a mounted `Attempt` to re-import in a loop, and two mounted instances would not clobber each other.
  - **Issue found (**m-2**):** Double `quietChunk` wrapping across `TodayCardEntry.tsx:11` and `lazyPages.tsx:53` doubles the grace wait today (3 s) and multiplies R1's automatic retry into 4 fetches / 9 s; `stale = true` also runs in `getDerivedStateFromError` instead of `componentDidCatch`.

### 3f. Q3-1s-4, 5, 9, 10, and 11 (`/account`)
- **Q3-1s-4 (`signOutIntent.ts`, `AccountFlowPage.tsx:67-75`, `AccountPage.tsx:147-154, 377-416`):**
  - Per-tab `sessionStorage` key `castiron.signOutIntent` (`'1'`), safe-failing to `false` when storage is unavailable, cleared by `AccountPage` whenever `signedIn || identity === null` and by `AccountFlowPage` cleanup when leaving `/account/signout` with `identity?.signedIn !== false`.
  - **What a 401 shows after a chosen sign-out:** Once the user signs back in via `/account/signin` (which navigates to `/account`, `AuthFlows.tsx:325`), `AccountPage` clears the mark (`AccountPage.tsx:153`), so a later 401 shows the warning banner `"Signed out — local data is safe"` with `"Sign in again"`. However, three stale-mark paths can cause a 401 to show the calm `"You're signed out"` banner instead: (1) cross-tab sign-in in Tab B followed by 401 while Tab A never visited `/account` signed-in (noted in `docs/notes/Q3F-1.md:246-248`); (2) a background 401 firing *while* `/account/signout` is open and the user backs out; and (3) opening `/account/signout` then hard-navigating/reloading away before a later 401 (**m-4**).
- **Q3-1s-5 (`AccountPage.tsx:145-146, 215-220, 258-273`):** `offline = !isOnline || syncStatus.state === 'offline'` renders the shared warning `Banner` (`OFFLINE_FLOW_BANNER_COPY`) and `"Needs a connection"` linked via `aria-describedby` beside the disabled `"Sync now"` button.
- **Q3-1s-9 (`AccountPage.tsx:47-73, 244-265`):** `accountStatusLine` derives the first line from state (`Offline · last synced …`, `Syncing N changes…` / `Syncing…`, `Retrying sync · …`, `Sync paused · …`, else `formatLastSynced`). Audited `formatLastSynced` in `features/account/data.ts:79-104`: every non-null timestamp string starts with `"Synced"`, so `lastSyncedTail`'s `.replace(/^Synced/, 'synced')` works for every case. `"Sync now"` disables and switches to `"Syncing…"` while syncing.
- **Q3-1s-10 (`AccountPage.tsx:204-211`):** One sync badge: icon-only in the phone header's `status` slot (`statusHideOnDesktop`), hidden on desktop where the sidebar displays it; duplicate card badges in States B and C are removed.
- **Q3-1s-11 (`AccountPage.tsx:224-238`, `Banner.tsx:46`):** `needsAttention` renders `<Banner variant="danger">` (`role="alert"`) with `<Link to="/data">Export data</Link>` (`min-h-[44px]`); `updateRequired` stays `variant="warning"` (`role="status"`).
- **Copy (`docs/design/content.md`):** Sentence case everywhere (`Create account`, `Sign in`, `Recover account`, `Change passphrase`, `Recovery kit`, `Active sessions`, `Reset account`, `Delete account`, `Sign out`; `"You're signed out"`, `"Needs a connection"`, `"Export data"`, status lines), calm plain wording, no exclamation marks.

### 3g. Items left and `/diagnostics` content overflow
- **Items left — all reasonable:**
  - `Q3-1-13` (NoticeSlot double-shift N12): requires Suspense hosts to communicate pending state to `NoticeSlot` via context; rightly deferred to a Today design follow-up.
  - `Q3-1-19` (Today blank reserved card boxes): fallbacks live in nutrition/progress files owned by Q3F-2 / Q3F-3c.
  - `Q3-1-21` training line (`"N hard sets · M muscles in 6–20"`): lives in `features/progress/copy.ts:233` (Q3F-3c).
  - `Q3-1s-5` engine half (`window` `offline`/`online` listeners in `sync/engine.ts`): owned by Q3F-1s.
  - Command Palette static `"Start workout"` label: command registry entries are static and executing it still resumes the active workout.
- **`/diagnostics` content overflow at 320 px / 200% text:** Rated **Major (M-1)** above — `DiagnosticsPage.tsx` is touched in this branch and shows both overlapping text and horizontal overflow past 320 px (WCAG 1.4.10 / 1.4.4).

### 3h. Regression risk across other areas
- **`PageHeader` (every page):** Safe for all pages without `status` (identical DOM) and non-sticky headers (`usePinGuard` disabled). Main cross-area risk is the Q3F-2 merge conflict on `/food` phone `PIN_CASES` (**m-1**) and minor Safari toolbar hysteresis (**n-1**). AccountFlow's back link (`label: 'Account'`, `ariaLabel: 'Back to Account'`) satisfies WCAG 2.5.3 Label in Name because `"Account"` appears verbatim in `"Back to Account"`.
- **`Shell` padding & tab bar:** Phone bottom padding is unchanged when no workout bar is active (`--floating-room: 0px`), and desktop `lg:pb-8` is unchanged. Tab bar at 390/100% stays at `12 px`.
- **Router pending state:** `defaultPendingMs: 150` / `defaultPendingMinMs: 200` caused zero regressions in any E2E or unit test; `hideChrome` routes render `RoutePending` cleanly without chrome.
- **Account flows:** Sentence-case heading updates match Playwright's case-insensitive `getByRole('heading', { name })` queries across other specs (`sw-and-signout.spec.ts`, `xss-and-text.spec.ts`, `signout-multitab.spec.ts`, `sync.spec.ts`, `support/accounts.ts`) and none of those specs assert the old `"Signed out — local data is safe"` banner after chosen sign-out.

---

## Break-and-revert tallies (Step 4)

Each fix was reverted **individually** (keeping tests and all other fixes intact), rebuilt with `npm run build`, tested on `desktop-chromium` (`nice -n 10 --workers=1 --retries=0 --trace=off`), then restored and re-tested. Tree verified clean at `4824833637cc3f961755384feab6570cde0dda94` (`git diff` empty) afterwards.

| Item | Reverted change | Test(s) run | Broken result | Restored result |
|---|---|---|---|---|
| **Q3-1-1** | `PageHeader.tsx:66-84` (`usePinGuard` always returns `true`) | Vitest `PageHeader.pin.test.tsx` (7) | **2 fail, 5 pass** (both unpinning tests fail: `data-pinned="true"`) | **7/7 pass** |
| **Q3-1-1** | same | E2E `e2e/page-header.spec.ts --grep "PageHeader pin guard"` | **1 fail** (`/today @ 390x844/200%: data-pinned` expected `"false"`, got `"true"`) | **1/1 pass** |
| **Q3-1-7** | `Shell.tsx:591` (dropped `+var(--floating-room,0px)` from phone `main` padding) | E2E `e2e/shell.spec.ts --grep "Q3-1-7"` | **FALSE PASS (1/1 passed!)** — see **M-2** | **1/1 pass** |
| **Q3-1s-4** | `AccountPage.tsx:147` (`chosenSignOut = false`) | Vitest `AccountPage.states.test.tsx` (7) | **1 fail, 6 pass** (`Q3-1s-4` chosen sign-out test fails: `"You're signed out"` not found) | **7/7 pass** |
| **Q3-1s-4** | same | E2E `e2e/account-flows.spec.ts --grep "AC-4"` (broken) / `--grep "signs out keeping local data"` (restored) | **1 fail, 5 pass** (`[AC-4]` fails: `getByText("You're signed out")` not found) | **1/1 pass** (and full spec **7/7 pass** in Step 6) |

Direct DOM measurement on the broken Q3-1-7 build (390×844, after waiting 1 s for lazy cards to settle):
- `/today 100%`: `lastBottom = 726.6`, `mainContentBottom = 755.6`, `floatingTop = 718` (overlaps `"Open Progress"` by 8.6 px, card by 37.6 px)
- `/today 200%`: `lastBottom = 699.4`, `mainContentBottom = 756.4`, `floatingTop = 702` (button sits 2.6 px above bar due to doubled card padding, while card bottom is covered by 54.4 px)
- `/more 100%`: `lastBottom = 738.5`, `floatingTop = 718` (`"Diagnostics"` covered by 20.5 px)
- `/more 200%`: `lastBottom = 722.8`, `floatingTop = 702` (`"Diagnostics"` covered by 20.8 px)

---

## Pictures checked (Step 7)

### Before vs after (iPhone WebKit, 320 and 390 px)
Before sets: frozen `q3-shots-58b48a3/shell/` (`$F`) and `.shots/Q3/shell/` (`$X`). After set: `.shots/Q3F-1/shell/`.

- **Today header 390 @ 100%:** `$F/today__loaded-dark__390.first.png` vs `.shots/Q3F-1/shell/today__loaded-dark__390.first.png` — sync icon sits cleanly on row 1 right-aligned; Customize sits cleanly on row 2.
- **Today header 390 @ 200% (top & scrolled):** `$F/today__text200-dark__390.first.png` & `$X/q3-1-today-scrolled__text200-dark__390.png` vs `.shots/Q3F-1/shell/` same names — sync badge stays 44 px (no longer doubled), wraps neatly under wrapped title; on scroll the header unpins and scrolls completely off-screen, giving content the full viewport.
- **Tab bar 320 & 390 @ 200%:** `$F/more__text200-dark__320.first.png`, `$X/q3-1-more-scrolled__text200-dark__320.png`, `$F/today__text200-dark__390.first.png` vs `.shots/Q3F-1/shell/` same names — collision (`"TraiProgresMore"`) and touching labels are completely gone; all 5 labels are crisp and readable.
- **End of long pages with workout bar (390):** `$F/{today,more,food}__workout-bar-bottom-dark__390.png` vs `.shots/Q3F-1/shell/` same names — `"Open Progress"`, `"Diagnostics"`, and `"500 ml · 11:00 AM ×"` all clear the floating workout bar cleanly.
- **Workout bar error card (320):** `$X/q3-1-workout-bar-error__small-dark__320.png` vs `.shots/Q3F-1/shell/` same name — `"Try again"` stays on one line AND quick action reads `"Resume workout"`.
- **Diagnostics & Settings & Account flow headers (320 @ 200%):**
  - `$F/diagnostics__text200-dark__320.first.png` vs `.shots/Q3F-1/shell/diagnostics__text200-dark__320.{first.,}png` — header & `"Copy report"` now fit inside 320 px, but body cards overlap and overflow (**M-1**).
  - `$F/settings-general__text200-dark__320.first.png` vs `.shots/Q3F-1/shell/settings-general__text200-dark__320.first.png` — `"< Settings"` + `"Units & Display"` wraps cleanly with zero clipping (segmented control below is Q3-1-2 / UI kit).
  - `.shots/Q3F-1/shell/account-signup__text200-dark__320.first.png` — `"< Account"` + `"Create account"` (sentence case) fits cleanly inside 320 px.
  - `.shots/Q3F-1/shell/account__loaded-dark__390.first.png`, `account__text200-dark__320.first.png`, `account-signin__offline-dark__390.png` — clean 1-row phone header at 100%, clean wrapped status slot at 320/200%, clean offline banner on `/account/signin`.

### New captures in `.shots/Q3F-1-review/` (author's `.shots/` folders untouched)
- **Desktop 1440 light & dark (Q3-0 harness, `shell.visual.ts`):**
  - `.shots/Q3F-1-review/shell/today__loaded-{dark,light}__1440.first.png` — clean single-row header (`Today · Sunday, December 6` + `Customize`), no header sync badge (sidebar shows it), zero skeletons, crisp contrast in both themes.
  - `.shots/Q3F-1-review/shell/account__loaded-{dark,light}__1440.png` — single-row header, no header sync badge (`statusHideOnDesktop` works), sidebar shows `"Local only"`.
  - `.shots/Q3F-1-review/shell/settings-general__loaded-{dark,light}__1440.first.png` — split-pane layout intact in both themes.
- **Signed-in `/account` states (`.shots/Q3F-1-review/account-states/`, 390 & 1440 dark):**
  - `account__offline-signedin-dark__{390,1440}.png` — warning offline banner, `"Offline · not synced yet"`, disabled `"Sync now"` with `"Needs a connection"` below, one phone header badge (hidden on desktop).
  - `account__signedout-401-dark__{390,1440}.png` — warning `"Signed out — local data is safe"`, `"Sign in again"` buttons.
  - `account__signedout-choice-dark__{390,1440}.png` — calm info `"You're signed out"`, single `"Sign in"` button.

---

## Commands run and results

All commands run with `source ~/.nvm/nvm.sh && nvm use 26; export CI=; export NPM_CONFIG_FUND=false; export NPM_CONFIG_AUDIT=false; export E2E_PORT=4969` on `Kav1n/q3f-1-review` (`4824833637cc3f961755384feab6570cde0dda94`).

| Command | Load avg before (1m 5m 15m) | Result |
|---|---|---|
| `df -h / /home` | — | **18G free** (72% used, above 10G floor) |
| `npm run build` | — | **PASS** (`✓ built in 6.04s`, precache 327 entries) |
| `git diff --name-only c21c65c...4824833 \| xargs npx prettier --check` | — | **PASS** (all 30 files clean) |
| `npm run typecheck` | — | **PASS** (all workspaces + root + e2e clean) |
| `LINT_BASE=c21c65cbf550cea65a03f68d422b6f60f23a0f48 npm run lint:changed` | — | **PASS** (29 changed TS/TSX files clean) |
| `(cd apps/web && npx vitest run --maxWorkers=2 src/ui/PageHeader.pin.test.tsx src/ui/PageHeader.test.tsx src/app/commands.dedupe.test.tsx src/features/progress/TodayCardEntry.remount.test.tsx src/features/progress/lazyPages.test.tsx src/features/account)` | — | **PASS** (8 files, **37/37 tests**, 13.22s) |
| `npm run check:bundle` | — | **PASS** (`186.52 KB` gzip, 552.84 KB raw, 13.48 KB headroom; matches note) |
| `timeout 600 nice -n 10 npx playwright test e2e/shell.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | `49.79 53.29 48.62` | **PASS** (**24/24**, 2.2m) |
| `timeout 600 nice -n 10 npx playwright test e2e/shell.spec.ts --project=iphone-webkit --workers=1 --retries=0 --trace=off` | `53.96 53.43 49.35` | **PASS** (**24/24**, 6.6m) |
| `timeout 300 nice -n 10 npx playwright test e2e/page-header.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | `56.75 58.47 53.41` | **1 pass, 1 pre-existing fail** (pin guard pass; K60 fails only on known date-dependent `Food diary (150%)`, Received `2`, 32.4s) |
| `timeout 300 nice -n 10 npx playwright test e2e/page-header.spec.ts --project=iphone-webkit --workers=1 --retries=0 --trace=off` | `51.60 57.03 53.17` | **1 pass, 1 pre-existing fail** (pin guard pass; K60 fails only on known date-dependent `Food diary (150%)`, Received `2`, 1.2m) |
| `timeout 600 nice -n 10 npx playwright test e2e/account-flows.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | `50.02 55.35 52.90` | **PASS** (**7/7**, 1.4m) |
| `timeout 300 nice -n 10 npx playwright test e2e/settings-general.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | `51.82 54.55 52.87` | **PASS** (**4/4**, 30.8s) |
| `timeout 300 nice -n 10 npx playwright test e2e/about-diagnostics.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | `43.86 51.64 51.97` | **PASS** (**4/4**, 56.1s) |
| `timeout 300 nice -n 10 npx playwright test -c e2e/visual/playwright.visual.config.ts e2e/visual/shell.visual.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off --grep "routes (today\|account\|settings-general) seeded"` | `49.49 51.70 51.97` | **PASS** (**3/3**, 40.7s; saved into `.shots/Q3F-1-review/shell/`) |
