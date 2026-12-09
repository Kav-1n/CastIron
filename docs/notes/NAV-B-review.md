# NAV-B Review — Back Goes Where You Came From (P3, P7, P6)

- **Branch reviewed:** `origin/Kav1n/nav-b-back` at `b03065d4aabb7d1d9ddd2a96223c6f6ed4a221ae`
- **Review branch:** `Kav1n/nav-b-review`
- **Spec:** `docs/qa/NAV-1.md` §5 (P3, P6, P7) & §3, plus `docs/notes/NAV-B.md`
- **Verdict:** **FAIL** (`0 blocking, 1 major, 3 minor, 3 nit`) — ready for a short fix round before Batch 16.

Overall NAV-B is well-structured, clean against `typecheck`/`lint:changed`/`prettier`/`check:bundle`, passes every
targeted E2E suite on Chromium and WebKit, and integrates cleanly with NAV-D (`997d8f0`). One major issue (`M-1`:
`runRestore` never cancels on user input and yanks scroll + steals focus 3 s later after a list shrinks) and three
minor issues (`m-1` plain reload scroll loss, `m-2` unvalidated `sessionStorage` `href`, `m-3` stale `numpadOpen`
if `id`/workout changes) need a short fix round.

## 1. Branch State & Scope

- `df -h /`: **17 GB free** (`61G` total, `45G` used, `74%`).
- `HEAD` = `b03065d4aabb7d1d9ddd2a96223c6f6ed4a221ae`.
- First-parent chain from `582e214..HEAD` matches: `9aebc80`, `f2ed1f3`, `993cb61`, `754a71a` (merge of
  `refs/coord/batch15b` = `8a02a8b`), `da92993`, `1c7268b`, `b03065d`.
- `git diff --stat 8a02a8b HEAD` shows **14 files** (`+1842 / -66`), matching `docs/notes/NAV-B.md` §"Files changed"
  exactly (no unexpected files): `Shell.tsx`, `Shell.test.tsx`, `navStack.ts`, `navStack.test.ts`, `router.tsx`,
  `ExerciseDetailPage.tsx`, `HistoryPage.tsx`, `WorkoutLoggerPage.tsx`, `PageHeader.tsx`, `PageHeader.test.tsx`,
  `docs/design/ia.md`, `docs/notes/NAV-B.md`, `e2e/nav-back.spec.ts`, `e2e/settings-general.spec.ts`.
- `package-lock.json` equals `c5a68a4`'s (`0` diff lines). `nice -n 10 npm run build` succeeded (`2.42 s`).

## 2. Findings

### Major (1)

- **M-1 (`apps/web/src/app/navStack.ts:409-438`) — `runRestore` never cancels on user scroll, input, or focus,
  yanking scroll and stealing focus at the 3 s deadline.**
  - **Why it matters:** `runRestore` polls via `requestAnimationFrame` until `tallEnough` and `focusReady` are true
    or `RESTORE_DEADLINE_MS` (`3000 ms`) elapses, then unconditionally calls `window.scrollTo` and `.focus()`. It
    registers zero listeners for user interaction (`wheel`, `touchstart`, `pointerdown`, `keydown`, `focusin`). When
    the returning page is shorter than `pending.scrollY` — concretely, scrolling to the bottom of filtered History
    (`3868 px`), opening the last workout (row 48), and deleting it (so `maxScroll` shrinks to `3780 px`) —
    `tallEnough` remains `false` for the entire 3 s. Reproduced live in Chromium: scrolling up to `scrollY = 0` and
    focusing the History search input (`INPUT[type="search"]`) at `t = 150 ms` resulted in `runRestore` yanking
    `window.scrollY` from `0` back down to `3780` and stealing focus from the search box onto `<main
    id="main-content">` at `t = 3 s`.
  - **Suggested fix:** Attach once-only capture listeners for `wheel`, `touchstart`, `pointerdown`, `keydown`, and
    `focusin` (ignoring synthetic focus on `body`/`#main-content`) while `runRestore` is active; on any user input,
    call `stack.clearRestore()` and detach all listeners (also detach on normal completion). Add a unit/E2E test
    verifying user scroll or focus cancels a pending restore.

### Minor (3)

- **m-1 (`apps/web/src/app/navStack.ts:226,466,474`) — `history.scrollRestoration = 'manual'` breaks plain reload
  scroll restoration.**
  - **Why it matters:** `attachNavStack` sets `window.history.scrollRestoration = 'manual'` (line 474), disabling
    browser reload scroll restoration, while `restoreOnStart` (line 466) only triggers when
    `navigation?.type === 'back_forward'`. Although `pagehide` (line 476) persists the current `scrollY`, a plain
    reload (`navigation?.type === 'reload'`) leaves `restore` null and always drops the user back to `scrollY = 0`.
    Reproduced live on both `desktop-chromium` and `iphone-webkit`: scrolling `/train/history` to `1200 px` and
    calling `page.reload()` landed at `scrollY = 0`.
  - **Suggested fix:** On `navigation?.type === 'reload'`, restore `startEntry.scrollY` (with `focus: null` so a
    plain refresh keeps scroll without focusing an old clicked link), and add a test covering reload scroll.

- **m-2 (`apps/web/src/app/navStack.ts:161-193,220`) — `sessionStorage` `href`/`pathname`/`focus`/`scrollY` are
  under-validated, letting a corrupt stored `href` become a non-in-app `<a href>` target.**
  - **Why it matters:** `isEntry()` (lines 161–173) only checks `typeof entry.href === 'string'` and
    `typeof entry.pathname === 'string'`, never validates `entry.focus` shape or `scrollY >= 0` finite, and line 220
    accepts `'' === ''` if `entryKey` is empty. A corrupt or poisoned `castiron.navStack.v1` entry at `index - 1`
    with `href: "javascript:alert(1)"` or `"https://evil.example"` passes `load()` and flows via `buildSnapshot()`
    (`navStack.ts:235`) directly into `<a href={target.href}>` (`PageHeader.tsx:299`, `WorkoutLoggerPage.tsx:1610`),
    executing or navigating off-origin on Cmd/Ctrl/middle-click (`isModifiedClick`) or "Open in new tab".
  - **Suggested fix:** Validate in `isEntry()` that `entry.key.length > 0`, `entry.href` and `entry.pathname` start
    with `/` and not `//` with no whitespace/backslash/control characters, `Number.isFinite(entry.scrollY) &&
    entry.scrollY >= 0`, and `entry.focus` is `null` or a valid `FocusMark`; also require `currentKey !== ''` at
    line 220. Add a unit test in `navStack.test.ts` rejecting `javascript:`, `https://`, and `//` stored hrefs.

- **m-3 (`apps/web/src/features/training/logger/WorkoutLoggerPage.tsx:291-298`) — `data-numpad-open` is not cleared
  if the workout `$id` changes in place or `workout` becomes null while the pad is open.**
  - **Why it matters:** Leaving `/train/workout/$id` for another route unmounts `WorkoutLoggerPage` and deletes
    `data-numpad-open` cleanly (verified live on `iphone-webkit`), but navigating directly between two workout IDs
    (same route component) or having `workout` become null/not-found while `keypad !== null` runs the effect before
    the early returns, leaving `<nav aria-label="Bottom navigation">` stuck `inert` with no keypad rendered.
  - **Suggested fix:** Reset `setKeypad(null)` when `id` changes and gate
    `numpadOpen = keypad !== null && workout != null`.

### Nits (3)

- **n-1 (`apps/web/src/features/training/logger/WorkoutLoggerPage.tsx:1604-1685`) — past-workout header wraps at
  `390 px` (`167 px`, `19.8%` of `844 px`) and logger header lacks `usePinGuard` at `320x568/200%`.**
  - **Why it matters:** Wrapping `kg` + `Share summary card` under the title satisfies Kavin's rule (1 tap, full
    back link, actions visible), but adds ~30 px to a sticky header that has no 25% pin guard. At `320x568/200%` on
    `iphone-webkit`, the active logger's sticky header + stacked KPI strip + bottom tab bar cover ~100% of the 568 px
    viewport (Playwright could not click a set weight button at `320x568/200%` because `<header>` and `<nav>`
    intercepted every tap).
  - **Suggested fix:** Shorten the phone button label to `Share<span className="hidden sm:inline"> summary card</span>`
    with `aria-label="Share summary card"` (WCAG 2.5.3 compliant) so `‹ History` + name + `kg` + `Share` stay on one
    row at `390 px`. Follow up by applying `usePinGuard` to the logger sticky header (alongside `Q4-BUG-1`).

- **n-2 (`apps/web/src/app/navStack.ts:101-124`, `apps/web/src/ui/PageHeader.tsx:167-181`) — initial-bundle trimming
  opportunities (`9.07 KB` headroom).**
  - **Why it matters:** Initial JS is `190.93 KB / 200 KB` gzip (`9.07 KB` headroom), and Batch 16 adds more work.
    `navStack.ts` (`10.83 KB` raw in `Shell`) repeats the route-title map in `Shell.tsx`'s `routeDocumentTitle`, and
    `safeBackHref` sits in eager `ui/PageHeader.tsx` despite its only caller being lazy `WorkoutLoggerPage.tsx`.
  - **Suggested fix:** Move `safeBackHref` into a lazy helper imported by `WorkoutLoggerPage.tsx`, share one
    route-title table with `Shell.tsx`, and consider dynamic-importing `runRestore` only on Back/Forward.

- **n-3 (`docs/notes/NAV-B.md:179-193`) — three inaccuracies in "iPhone check for Kavin" (see §6).**
  - **Suggested fix:** Update steps 1 & 3 to match visible labels (`‹ Train`, `‹ History`), replace step 4's
    force-quit PWA procedure with opening a copied workout URL in a new Safari tab (`start_url: '/'` reopens Today),
    and clarify step 6 that the keypad covers the tab bar so the check is VoiceOver/edge-tap inertness.

## 3. Soundness Answers (Steps 2a–2k)

- **2a. Stack (`navStack.ts:90-358`, `PageHeader.tsx:101-128`):**
  - *Label accuracy:* Keyed by `__TSR_index` and validated against `__TSR_key`. Same-path `REPLACE` (`?selected=`,
    History filters) updates `key`/`href` in place and preserves `index - 1` (`navStack.ts:291-294`). Cross-path
    `REPLACE` / redirects (`/` → `/today`, `/food` → `/food/$day`) replace `nextIndex` without altering `index - 1`
    (`navStack.ts:295-298`). Unknown entries on `BACK`/`FORWARD`/`GO` purge all `at < nextIndex` (`navStack.ts:311`),
    preventing lying labels. `PUSH` truncates `at >= nextIndex` (`navStack.ts:286`); `FORWARD` after `BACK` matches
    `known.key === key`. Reloads in the same tab preserve `history.state` and keep the stack; new tabs get fresh keys
    and reset to fallback.
  - *Never leaves the app:* `back()` guards `index > 0 && entries.has(index - 1)` (`navStack.ts:334`), and
    `useBackTarget` uses `navigate({ href: fallback.to })` when `previous` is null (`PageHeader.tsx:117-127`). Cold
    deep link, new tab, and reloaded unknown entry all render `data-back-source="fallback"` and stay in the app.
  - *`sessionStorage` (`castiron.navStack.v1`):* Invalid JSON, wrong `v`, or non-object `entries` cleanly fall back
    to an empty map (`navStack.ts:178-191`), **but** `isEntry()` does not validate `href`/`pathname` as in-app paths
    or validate `focus`/`scrollY`/non-empty `key` — see **m-2**.
- **2b. Restore (`navStack.ts:409-498`, `Shell.tsx:616-629`):**
  - *3 s deadline & user-input cancellation:* Stops at `3000 ms`, **but does NOT stop on user scroll, typing, or
    focus** — reproduced live (`scrollY: 0 -> 3780`, focus stolen from search input to `#main-content`), see **M-1**.
  - *Forward navigation:* `PUSH` sets `restore = null` (`navStack.ts:288`), so `ShellFrame` runs its scroll-to-top
    and `main` focus on forward route changes (`Shell.tsx:625-628`).
  - *`history.scrollRestoration = 'manual'`:* Does not conflict with TanStack Router (which has no built-in scroll
    restoration enabled in `router.tsx:181-190`), **but breaks plain reload scroll restoration** (`1200 -> 0` on both
    engines), see **m-1**.
  - *Live measurement (filtered History → Show more → row 45 → Back):*
    - `desktop-chromium` (`1440x900`): `beforeY = 3868`, `after scrollY = 3868` (`deltaY = 0`), `48` rows loaded,
      row 45 rect `y = 492..579` (in `vh = 900`), focused element = `<a href="/train/workout/0000...0060?from=...">Edit
      workout</a>`.
    - `iphone-webkit` (`390x844`): `beforeY = 3961`, `after scrollY = 3961` (`deltaY = 0`), `48` rows loaded, row 45
      rect `y = 379..466` (in `vh = 844`), focused element = `<a href="/train/workout/0000...0060?from=...">Lower B
      Fri, Sep 18 ...</a>`.
- **2c. `from=` & `safeBackHref` (`PageHeader.tsx:167-181`, `WorkoutLoggerPage.tsx:231-238`):**
  - Only exact `/train/history` or `/train/history?<query>` with length `<= 512`, no `#`, no `//`, no `\`, no
    whitespace/control chars passes. Live-tested all 6 malicious values (`//evil.example`, `/\evil`,
    `javascript:alert(1)`, `%2F%2Fevil.example`, `/train/history%2F..%2Fevil`, 600-char query) — every one fell back
    to `/train/history`.
- **2d. P7 (`Shell.tsx:248-268,521-527`, `WorkoutLoggerPage.tsx:291-298,1609-1624`):**
  - Tab bar stays on active and past workouts. `inert` toggles via `data-numpad-open` on `<html>` observed by
    `MutationObserver`, cleared on keypad close and on unmount (live-verified on `iphone-webkit`: leaving logger via
    minimize with pad open cleared `data-numpad-open` and set `nav.inert = false`). Edge case if `$id`/workout
    changes in place: see **m-3**.
  - Minimize control shows `<Minimize2 />` + `"Today"`, `aria-label="Minimize workout, back to Today"` (WCAG 2.5.3),
    `min-h-[44px] min-w-[44px]`, fits `320x568/200%` without truncation, keeps workout running in the floating bar.
- **2e. P6 (`Shell.tsx:226-246,420,518-555`):**
  - Phone: `/check-in` from Today highlights Today; `/targets` from `/progress*` highlights Progress; otherwise More.
    Desktop: only `/check-in` from Today moves to Today; `/targets` keeps its Secondary sidebar item. `aria-current`
    moves with the highlight; reload keeps the stack; deep link / new tab falls back to More (phone) / Targets
    (desktop).
- **2f. One back-link style (`HistoryPage.tsx:599`, `ExerciseDetailPage.tsx:49-53`, `progress/chrome.tsx:218`):**
  - History list (`Train` / `Back to Train`), Train exercise (`Exercises` / `Back to Exercises`), and Progress
    exercise (`Strength Score` / `Back to Strength Score` via `PageHeader.tsx:295,120`) all render chevron + visible
    name with `"Back to <name>"` accessible name, satisfying WCAG 2.5.3 Label in Name.
- **2g. `resetScroll: false` on History search updates (`HistoryPage.tsx:97`):**
  - Selecting a row keeps the scroll position (`deltaY = 0`). Because search, Program, Month, and top Clear filters
    controls sit at the top of `listPane`, changing a filter keeps those controls under the user's cursor/thumb and
    lets the browser clamp `scrollY` naturally if the list shrinks. Sensible on both phone and desktop.
- **2h. Past-workout header wrap at `390 px` (`WorkoutLoggerPage.tsx:1604-1685`):**
  - Meets Kavin's rule (0 extra taps, full back link, visible unit + Share buttons), `167 px` (`19.8%` of `844 px`).
    Better layout suggested in **n-1**: `"Share"` visible on mobile (`aria-label="Share summary card"`) keeps all
    controls on one row at `390 px`.
- **2i. Bundle (`npm run check:bundle`):**
  - `190.93 KB / 200 KB` gzip (`9.07 KB` headroom); `navStack.ts` is `10.83 KB` raw in `Shell` (`24.28 KB` raw /
    `8.19 KB` gzip). Trimming suggestions in **n-2**.
- **2j. Tap counts verified by hand (3 rows of `NAV-B.md:39-46`):**
  - *Train hub → past workout → back to hub:* Before = `2` (Back → History, then Train tab/sidebar); After = **`1`**
    at both `390` and `1440` (`‹ Train` pops directly to `/train`). Matches note.
  - *Filtered History → row 45 → back:* Before = `1` + filters lost + Show more + scroll; After = **`1`** tap at
    `390` and `1440`, with filter, 48 rows, scroll (`deltaY = 0`), and focus preserved. Matches note.
  - *Today → Resume → logger → back:* Before = `2` via header Back (Back → Train, then Today); After = **`1`** via
    `[Minimize] Today` (`Minimize workout, back to Today`) at `390` and `1440`, with workout kept in the bar. Matches
    note.
- **2k. Tests (`e2e/nav-back.spec.ts`, `e2e/settings-general.spec.ts:670`):**
  - All 11 tests in `e2e/nav-back.spec.ts` assert real behaviour (destination URL, preserved `?program=`/`?selected=`,
    row 45 loaded & in viewport, exact focused element, `nav.inert` + focus rejection, `aria-current="page"`,
    `320x568/200%` bounding boxes and zero text clipping/overflow). Note: test 2 checks `toBeInViewport()` rather
    than exact numeric `scrollY` delta (measured separately in 2b above).
  - `e2e/settings-general.spec.ts:670` is strictly a 1-line accessible-name regex change (`/^Settings$/` →
    `/^Back to Settings$/`).

## 4. Break-and-Revert Tallies (Step 3)

All three breaks were applied once each, built, run against `e2e/nav-back.spec.ts` on `desktop-chromium`, reverted
cleanly (`git diff` empty at `b03065d`), and rebuilt:

- **Break 1 (`navStack.ts:232`, `before = undefined`, load `48.08`):** **8 failed**, 2 passed (cold deep link, delete
  workout), 1 skipped. Failing tests: `past workout opened from the Train hub…`, `filtered History keeps the filters…`,
  `logger opened from Today minimizes…`, `exercise opened from the logger…`, `browser Back and Forward…`, `check-in
  from Today and Targets from Progress…`, `desktop sidebar: check-in from Today…`, `back label and the minimize
  control fit at 320x568…`.
- **Break 2 (`PageHeader.tsx:125`, `window.history.back()`, load `44.76`):** **1 failed**: `[NAV-B P3] a cold deep
  link uses the fixed parent and a checked "from"` (landed on prior `?from=` workout URL instead of `/train/history`).
- **Break 3 (`Shell.tsx:231`, `originTab()` returns `'/more'`, load `59.51`):** **2 failed**: `[NAV-B P6] check-in
  from Today and Targets from Progress keep their tab highlighted` and `[NAV-B P6] desktop sidebar: check-in from
  Today highlights Today, Targets keeps its item`.

## 5. NAV-D Compatibility (Step 6)

- Merged `origin/Kav1n/nav-d-exercise-links` (`997d8f0`) onto throwaway `tmp/nav-b-d` from `b03065d` with `--no-ff`:
  **clean merge** (10 files, 1 clean auto-merge in `ExerciseDetailView.tsx`, 0 conflicts).
- Built cleanly; `e2e/nav-exercise-links.spec.ts` passed **5/5** (`desktop-chromium`, load `74.93`);
  `e2e/nav-back.spec.ts` passed **10 passed, 1 skipped** (`desktop-chromium`, load `71.44`).
- **Hand-walked path on the merge** (load `77.71`): opened routine
  `/train/routines/00000000-0000-4000-8000-000000000102` (`"Lower A"`) → tapped exercise link `"Barbell Back Squat"`
  (`/train/exercises/fx%3ABarbell_Squat`) → back link read visible **`Lower A`** (`aria-label="Back to Lower A"`,
  `href="/train/routines/00000000-0000-4000-8000-000000000102"`, `data-back-source="stack"`) → tapped Back → landed
  directly on `/train/routines/00000000-0000-4000-8000-000000000102` (`h1: "Lower A"`).
- Switched back to `Kav1n/nav-b-review`, deleted `tmp/nav-b-d`, and rebuilt clean `b03065d`.

## 6. Screenshots (Step 7) & iPhone Checklist (Step 8)

- **Author PNGs** (`p2b-review/.shots/NAV-B/after/`, all 20 inspected read-only): match `docs/notes/NAV-B.md` claims
  with no broken layout or clipping. `history-header-*`, `train-exercise-header-*`, `progress-exercise-header-*` show
  the unified labelled chevron (`Strength S…` truncates cleanly at `320x568/200%`); `past-workout-from-hub/history-*`
  show `< Train` vs `< History`; `tabbar-checkin/targets-*` show Today/Progress highlighted; `logger-from-today-*`
  show `[Minimize] Today` with tab bar kept. Observation: on `logger-from-today-320x568-200-{light,dark}.png`, the
  sticky logger header + stacked KPI strip fill almost all space above the tab bar (**n-1**).
- **Own captures** (`.shots/NAV-B-review/`, 7 PNGs inspected):
  - `logger-from-today-numpad-390x844-{light,dark}.png` (`iphone-webkit`): `[Minimize] Today` + `Upper A` + `kg` +
    `Finish` on one row, KPI strip, edited set `75` highlighted cleanly above the docked keypad covering the inert
    tab bar.
  - `logger-from-today-numpad-320x568-200-{light,dark}.png` (`iphone-webkit`): `[Minimize] Today` fits cleanly; header
    + keypad fill the 568 px screen (at 200% text before opening the keypad, sticky header + tab bar cover set rows,
    logged in **n-1**).
  - `past-workout-390x844-light.png` (`iphone-webkit`): `< Train` + `Lower B`, wrapped `kg` + `Share summary card`,
    clean KPI strip, sets, and tab bar.
  - `history-after-back-row45-{390x844,1440x900}.png`: row 45 (`Lower B · FRI, SEP 18 · 6,275 kg · 5 PRs`) sits
    centered in view after Back on both phone and desktop (with preview pane on desktop).
- **iPhone check for Kavin (`docs/notes/NAV-B.md:179-193`, Step 8 — wrong/imprecise steps):**
  - **Steps 1 & 3:** Quote the `aria-label` (`"Back to Train"`, `"Back to History"`) instead of the visible button
    text (`"‹ Train"`, `"‹ History"`). (Also `"Show more"` in step 2 only appears with >40 matching workouts.)
  - **Step 4:** Wrong for the Home Screen app — `apps/web/vite.config.ts:142` sets `start_url: '/'`, so closing the
    Home Screen app from the app switcher and reopening it launches `/today` (no back link), not the old workout.
    Cold-start deep-link testing on iPhone requires opening a copied workout URL in a new Safari tab.
  - **Step 6:** Imprecise — while the docked number pad (`z-[var(--z-sheet)]`) is open it physically covers the tab
    bar (`z-[var(--z-nav)]`), so you cannot visibly tap the tab bar; the real check is VoiceOver/keyboard inertness
    and that bottom-edge taps never switch tabs.
  - **Steps 2, 5, 7:** Match the build (step 7 requires a due check-in on Today).

## 7. Command Log

| Command | Load | Result |
|---|---:|---|
| `nice -n 10 npm run build` (`b03065d`) | `30.01` | **PASS** (2.42 s) |
| Soundness probe: Chromium + WebKit (2a–2h) | `37.77` | `deltaY=0`; repro **m-1** (`1200->0`); `safeBackHref` 6/6 |
| `runRestore` interrupt probe (row 48 delete) | `51.77` | Repro **M-1** (`0->3780`, focus `INPUT`→`MAIN` at 3 s) |
| Break #1 (`navStack.ts`) + `nav-back.spec.ts` | `48.08` | **8 failed**, 2 passed, 1 skipped (reverted) |
| Break #2 (`PageHeader.tsx`) + deep-link test | `44.76` | **1 failed** (reverted) |
| Break #3 (`Shell.tsx`) + P6 tests | `59.51` | **2 failed** (reverted; clean rebuild OK) |
| `npx prettier --check <14 changed files>` | `53.63` | **PASS** |
| Added lines > 120 chars (`8a02a8b..HEAD`) | `53.63` | 2 Tailwind `className` lines; 0 prose/doc lines |
| `npm run typecheck` | `53.63` | **PASS** |
| `LINT_BASE=8a02a8b npm run lint:changed` | `53.63` | **PASS** (12 files) |
| Vitest `navStack`, `PageHeader`, `Shell` (`-w 2`) | `53.63` | **PASS** (3 files, 34 tests) |
| `npm run check:bundle` | `53.63` | **PASS** (`190.93 / 200 KB` gzip, `9.07 KB` headroom) |
| `e2e/nav-back.spec.ts` (`desktop-chromium`) | `52.04` | **PASS** (10 passed, 1 skipped, 2.4 m) |
| `e2e/nav-back.spec.ts` (`iphone-webkit`) | `44.22` | **PASS** (10 passed, 1 skipped, 2.9 m) |
| `e2e/training-logger.spec.ts` (`iphone-webkit`) | `61.67` | **PASS** (13 passed, 3 skipped, 2.9 m) |
| `e2e/shell.spec.ts` (`desktop-chromium`) | `55.58` | **PASS** (26 passed, 1.6 m) |
| `e2e/settings-general.spec.ts` (`desktop-chromium`) | `50.79` | **PASS** (7 passed, 49.2 s) |
| `e2e/a11y/keyboard.spec.ts` (`desktop-chromium`) | `59.75` | **PASS** (5 passed, 1 skipped, 50.4 s) |
| `e2e/a11y/semantics.spec.ts` (`desktop-chromium`) | `69.89` | **PASS** (8 passed, 1.2 m) |
| NAV-D merge: `nav-exercise-links.spec.ts` | `74.93` | **PASS** (5 passed, 52.3 s, `desktop-chromium`) |
| NAV-D merge: `nav-back.spec.ts` | `71.44` | **PASS** (10 passed, 1 skipped, 3.6 m, chromium) |
| NAV-D merge: routine → exercise → Back walk | `77.71` | **PASS** (`Lower A` / `Back to Lower A`; branch deleted) |
