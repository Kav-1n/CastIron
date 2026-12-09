# NAV-1 Check — Independent Verification of `docs/qa/NAV-1.md`

- **Reviewed commit:** `0cea7689c14406f8aea98ff338cdf944b6d26b91` (`origin/Kav1n/nav-1`; app code equals `42f749b`).
- **Review branch:** `Kav1n/nav-1-check` (worktree `p2b-review`, `E2E_PORT=4985`).
- **Screenshots & raw JSON:** `.shots/NAV-1-check/` (not committed; 19 PNGs + `step3-claims.json` + `recount-iphone-webkit.json` + `recount-desktop-chromium.json`).
- **Scope:** Review only; zero app code changes.

## Verdict: **FAIL**

- **Counts:** **3 blocking · 3 major · 5 minor · 4 nit**

The core UX diagnosis is right — Food tab logging is below the fold on phones, five sub-page groups lack back links, fixed-parent Back links drop scroll and filters, and keeping `Resume` plus the floating bar on `/train` is the right call. However, **the one-page Summary for Kavin (and §2–§5) contains three blocking factual errors** (wrongly claiming Settings sections have no back button, misstating desktop and batch-15 counts for exercise history from a past workout, and misstating Q3F-2's Food-tab desktop and Ask AI tap counts) plus three major errors in §2/§4/§5 (false duplicate back button on `/body/photos`, omitted/misattributed batch-15 branches, and unrealistic 2-hour estimates for P3 and P5). Fix these in `docs/qa/NAV-1.md` (and the `nav.visual.ts` map bugs) before Kavin approves P1–P9 from the Summary.

---

## Findings

### Blocking

1. **[B1] `/settings/$section` wrongly listed as having no back button on `42f749b`**
   - **Where:** `docs/qa/NAV-1.md` lines 12, 55, 125, 142, 256, 334.
   - **Evidence:** `apps/web/src/app/SettingsHost.tsx:71-77` already renders `<Link to="/settings"><ChevronLeft /><span>Settings</span></Link>` before `<h1>` on phones (`< 1024 px`). Confirmed live in `.shots/NAV-1-check/3a-settings-general.png` and in our fresh `@nav map` run (`.shots/NAV-1/map-iphone-webkit.json`: `/settings/general` → `back: Settings (/settings, before h1)`). The original `@nav map` hit a stale `/settings/units` URL (404), was not re-run after changing it to `/settings/general`, and the manual code check misread `SettingsHost.tsx` and `Q3F-1` (which migrated the existing hand-made `<header>` to `<PageHeader>`, not adding a missing back link; `AccountFlowPage.tsx:69-75` likewise already had `"Back to Account"` on `42f749b`).
   - **Why it matters:** Tells Kavin a working back link is missing and overstates P2's scope and Q3F-1's navigation delta.
   - **Fix:** Remove "and its sections" from the no-back-link list (5 route groups / 7 routes: `/body`, `/targets`, `/check-in`, `/settings` hub, and `/food/library/{foods,recipes,meals}`). Update §2.2 line 125, §4 line 256, P2 line 334, and Summary lines 12 & 55.

2. **[B2] `Exercise history from a past workout` is wrong on desktop (`42f749b`) and on phone after batch 15 (`Q3F-3a`)**
   - **Where:** `docs/qa/NAV-1.md` lines 25, 59, 424.
   - **Evidence:** `apps/web/src/features/training/logger/WorkoutLoggerPage.tsx:1554` renders `<SplitPane secondary={<div className="hidden lg:block">{inspectorPane}</div>} />` for **both** active and past workouts. On `desktop-chromium` (1440×900), opening `/train/workout/${IDS.lastWorkout}` (`Lower B`) already displays `Barbell Deadlift — history` (PRs, last 3 sessions, and a `"Full history"` link to `/progress/exercise/fx:Barbell_Deadlift`) immediately on screen (`.shots/NAV-1-check/step2-past-workout-desktop.png`, `recount-desktop-chromium.json`). Clicking another exercise switches the panel (**0–1 click**, not `3 + typing`). Furthermore, on `origin/Kav1n/q3f-3a-logger` (`b6d6905`), `WorkoutLoggerPage.tsx:1340-1348` and `ExerciseSlotCard.tsx:993-1007` wire `onOpenHistory` unconditionally (not gated on `isActive`), so after batch 15 tapping any exercise name in a past workout on **phone** already opens the History sheet in **1 tap** (not `same`).
   - **Why it matters:** Overstates the problem on desktop and hides that batch 15 (`Q3F-3a`) already solves phone past-workout exercise history before P5 is even built.
   - **Fix:** Update Summary line 59 to `3 + typing / on screen (0–1)` → `1 / on screen (0–1)` (after batch 15) → `1 / on screen (0–1)`, and update Summary line 25 and P5 line 424 so P5 focuses on routines, programs, Progress PR rows, and reordering `ExerciseDetailView`.

3. **[B3] `Q3F-2` (`204f20b`) Food-tab and Ask AI tap counts are wrong and self-contradictory**
   - **Where:** `docs/qa/NAV-1.md` lines 52, 197, 202–203, 258.
   - **Evidence:** On `origin/Kav1n/q3f-2-food` (`204f20b`), `DiaryPage.tsx:666` renders `<EmbeddedAddFoodPage day={day} search={{ tab: 'recent' }} embedded />` and `AddFoodPage.tsx:579` initializes `embeddedTab` to `search.tab ?? 'recent'`. Meanwhile `AddFoodPage.tsx:860` gates the Search-tab Ask AI link with `{tab === 'search' ? ... : null}`. Consequently, after batch 15:
     - *Log a recent food from the Food tab (desktop)* is **1 click** (Recent is already open in the embedded pane), not `2` (lines 52, 197).
     - *Ask AI from the Food tab (desktop)* is **2 clicks** (`Search` or `Quick` → `Ask AI`), not `1` (line 203).
     - *Ask AI from Today* via `Log food` (`tab=recent`) is still **3 taps**, not `2` (line 202's `"also Log food → Ask AI"` is false).
     - Line 258 contradicts lines 53–54 and 199–201 by writing `"scan from the diary 3 → 1"` (42f749b was `2`, not `3`), `"quick add from the diary 3 → 2 (phone) / 1 (desktop Quick tab in the pane)"` (needs Quick tab + Add = `2`, not `1`), and `"adds Ask AI beside Scan and Quick add in the Search tab"` (Ask AI sits beside Scan only; Quick is a tab). Also `204f20b` is already pushed (line 203 says `"not pushed yet"`).
   - **Why it matters:** Gives Kavin inaccurate "after this week's queued fixes" numbers in the Summary table.
   - **Fix:** Correct Summary line 52 (`3 + scroll / 1`), §3 lines 197 & 202–203, and §4 line 258.

### Major

4. **[M1] `/body/photos` falsely reported as having a duplicate "Back" button after h1**
   - **Where:** `docs/qa/NAV-1.md` lines 121, 261, 336.
   - **Evidence:** `apps/web/src/features/body/photos/PhotosPage.tsx:151-154` has only one back link (`← Body` → `/body`). The second `"Back"` captured by `nav.visual.ts:335` is the `"Back"` pose filter option (`All | Front | Side | Back | Other`, `PhotosPage.tsx:26,184-189`), confirmed in `.shots/NAV-1-check/3a-body-photos.png`. `Q3-4-16` in `Q3F-4` (`b6aecc4`, `docs/notes/Q3F-4.md:128-129`) replaced the custom truncating `<header>` with `PageHeader`, not a duplicate back button.
   - **Why it matters:** Misstates an app bug that does not exist and misrepresents what `Q3F-4` fixed.
   - **Fix:** Update §2.2 line 121, §4 line 261, and P2 line 336 (and fix the `looksBack` matcher in `nav.visual.ts`).

5. **[M2] §4 omits three batch-15 branches and misattributes `Q3-3-7` and `Q3-3-13`**
   - **Where:** `docs/qa/NAV-1.md` lines 254–262, 422.
   - **Evidence:** §4 does not list `q3f-1s-account` (`b66655e`), `q3f-3b-routines` (`f76b772`), or `q3f-3c-progress` (`2bbb516`). Line 260 credits `Q3F-3d` with `Q3-3-7` (routine Start guard), which was built in `Q3F-3b` (`0e1c045`, `activeWorkoutGuard.tsx`) and merged into `Q3F-3d`. P5 line 422 says `"Show recent PRs on the phone Train hub (Q3-3-13)"`, but `Q3-3-13` is on **`/progress`** (`CalendarCard.tsx`, already fixed for phones in `Q3F-3c` `2bbb516`).
   - **Why it matters:** Confuses batch-15 ownership and misleads batch-16 scoping for P5.
   - **Fix:** Add `Q3F-1s`, `Q3F-3b`, and `Q3F-3c` to §4, credit `Q3-3-7` to `Q3F-3b`, and drop `(Q3-3-13)` from P5's Train hub item.

6. **[M3] Effort and risk understatements on P3, P5, and P7**
   - **Where:** `docs/qa/NAV-1.md` lines 43, 301, 303, 360, 411, 456.
   - **Evidence:**
     - **P3 ("at the 2-hour limit")** is realistically **4–6 hours**: `window.history` does not expose previous-entry titles (requires an in-app history title stack that survives `replace: true` navigations), TanStack Router `scrollRestoration: true` conflicts with `Shell.tsx:535-536` and async Dexie loading skeletons (plus `HistoryPage`'s `PAGE_SIZE = 40` state cap), and `returnTo.ts` only validates `/food/` prefixes today.
     - **P5 ("quick win")** touches 6+ feature modules across Training and Progress (`WorkoutLoggerPage`, `RoutineDetailPage`, `ProgramDetailPage`, `TrainHubPage`, `ExerciseDetailView`, `CalendarCard`/`StrengthDetail`) — realistically **3–5 hours** unless split.
     - **P7 (line 456)** says `"56 px less logger height on phones; the bar is hidden there anyway"`, overlooking that `ActiveWorkoutBar.tsx:138` **does** render the rest-timer bar inside `/train/workout/$id` during rest intervals, stacked above the 56 px tab bar (`Shell.tsx:577`).
   - **Why it matters:** Kavin uses the "about 2 hours" promise to size batch 16, and P7's Safari/rest-timer height trade-off should be explicit before changing `ia.md`.
   - **Fix:** Re-label P3 and P5 honestly (~half a day each, or split P5) in Summary line 43 and §5, and document the rest-timer + tab-bar stacking cost in P7.

### Minor

7. **[m1] `Exercise records from Today` requires scrolling on desktop too, not just phone**
   - **Where:** `docs/qa/NAV-1.md` line 58.
   - **Evidence:** On `desktop-chromium` (1440×900), after opening `Barbell Bench Press` in `/train/exercises`, the Personal records/History heading sits at `y = 1156 px` (`onScreen: false`, `recount-desktop-chromium.json`), below the 900 px fold just as on phone (`y = 1100 px`).
   - **Fix:** Change Summary line 58 to `3 + typing + scroll / 3 + typing + scroll`.

8. **[m2] `history-exercise-in-workout` prints `1 / 1` on `42f749b` in §3 despite no phone history**
   - **Where:** `docs/qa/NAV-1.md` lines 213, 259.
   - **Evidence:** `nav.visual.ts:824` tapped the exercise name button (opening the 8-item options menu with no History item) and still recorded `taps: 1`. Meanwhile Summary line 60 says `none on phone / on screen` and §4 line 259 says `phone 4 → 1` (without showing a 4-tap path).
   - **Fix:** Mark §3 line 213 phone column as `none (no History item)` and desktop as `0 (on screen; 1 to switch)`, and align §4 line 259.

9. **[m3] `Start today's planned workout` path differs between Summary (`1 / 1`) and §3 (`1 + 1 scroll / 1 + 1 scroll`)**
   - **Where:** `docs/qa/NAV-1.md` lines 51, 207.
   - **Evidence:** Both are real paths on `/today`: `"Start workout"` quick action is `1 / 1` with no scroll (phone `y=223`, desktop `y=105`), while the Today card's `"Start Upper A"` is `1 + 1 scroll / 1 + 1 scroll` (phone `y=1415`, desktop `y=992`). §3.1 explains this, but §3's table only measures the slower card path.
   - **Fix:** Note the quick-action `1 / 1` path directly in §3 line 207 (or measure it in `nav.visual.ts`).

10. **[m4] Spec defects in `e2e/visual/nav.visual.ts`**
    - **Where:** `e2e/visual/nav.visual.ts:251-291, 335, 375`.
    - **Evidence:**
      - Line 375: `tabBar: navs.some((n) => /tab/i.test(n) || n === 'Main navigation')` is **always `false`** on every route because `Shell.tsx:455` labels `MobileTabBar` as `aria-label="Bottom navigation"`.
      - Line 335: `looksBack` regex matches any button/link starting with `"Back"` (false-positives on `"Back"` pose filter on `/body/photos` and `"Back Flyes - With Bands"` on `/train/exercises`).
      - Lines 251–291: `/account/$flow` (e.g., `/account/signin`) is missing from `ROUTES` and §2.2.
    - **Fix:** Match `Bottom navigation` in `tabBar`, restrict `looksBack` to `header` or explicit back links/chevrons (excluding `role="radio"` and list rows), and add `/account/signin` to `ROUTES`.

11. **[m5] P6 desktop sidebar rule would regress `/targets`; library item back placement overstated**
    - **Where:** `docs/qa/NAV-1.md` lines 132, 336, 444.
    - **Evidence:** On desktop, `Targets` is its own sidebar item (`Shell.tsx:199`); applying P6's `"Desktop sidebar: same rule"` (highlighting `Progress` when `/targets` is opened from Progress) would mis-highlight the sidebar. On `/food/library/*/$id`, `EditorShell.tsx:31-45` renders `< Back` visually at the top-left **before** the visible `<h2>` title (`.shots/NAV-1-check/3a-library-food-item.png`); it only registered `"after h1"` because `<h1>Food library</h1>` has `max-lg:sr-only` (`LibraryPage.tsx:101`).
    - **Fix:** Limit P6 origin highlighting on desktop to routes without their own sidebar item (e.g. `/check-in`), and describe the library item issue accurately as an `sr-only` `h1` / vague `"Back"` label rather than wrong visual placement.

### Nit

12. **[n1]** P7 proposes UK spelling `"Minimise"` (lines 40, 453, 457), whereas `docs/design/ia.md:23` (`minimize`), `docs/design/content.md`, and `Q3F-3c` (`Fiber`) standardize on US English (`"Minimize"`).
13. **[n2]** Summary table line 53 (`Quick add calories`) omits `+ typing` while rows 9–10 (lines 58–59) include `+ typing`.
14. **[n3]** §4 cites pre-fix-round SHAs for `q3f-1-shell` (`4824833` → `7dd43dd`), `q3f-1k-uikit` (`1dd26a9` → `0ea7fa9`), `q3f-2-food` (`01607dd` → `204f20b`), and `q3f-3a-logger` (`7b31e64` → `b6d6905`).
15. **[n4]** §4 line 258 estimates the diary `Micronutrients`/`Select` row starts at `y ≈ 755 px` on `42f749b`; measured position is `y = 733 px` (bottom `777 px`), still pushing Q3F-2's buttons into the tab bar (`y = 787 px`) once `MacroSummary` gets its `p-4` card wrapper.

---

## Step 1 — Repository State

- Working tree clean on `Kav1n/nav-1-check` branched from `origin/Kav1n/nav-1`.
- `HEAD` equals `origin/Kav1n/nav-1`: `0cea7689c14406f8aea98ff338cdf944b6d26b91`.
- `git diff --stat 42f749b..0cea768`: **35 files changed, 5,333 insertions(+)** — strictly under `docs/` (Q3-0 screenshots/notes + `docs/qa/NAV-1.md` + `docs/notes/NAV-1.md`) and `e2e/visual/` (Q3-0 harness + `e2e/visual/nav.visual.ts`). Zero files under `apps/` or `packages/`.

---

## Step 2 — Independent Browser Recount (`42f749b`)

Recounted in real browser sessions (`iphone-webkit` 390×844 and `desktop-chromium` 1440×900) with the exact Q3-0 harness seed (`startSession`, `seeded`/`active` profiles, Sun 6 Dec 2026). Raw logs: `.shots/NAV-1-check/recount-iphone-webkit.json` and `recount-desktop-chromium.json`.

| Job (Summary / §3) | Report (390 / 1440) | Check (390 / 1440) | Verdict & which is right |
|---|---|---|---|
| 1a. Log a set, workout running, from Today | `2` / `2` | **`2` / `2`** (bar `y=727`/`823` → Set 1 `y=591`/`603`) | **Match** |
| 1b. Log a set, workout running, from Food | `2` / `2` | **`2` / `2`** (bar `y=727`/`823` → Set 1 `y=591`/`603`) | **Match** |
| 2a. Start today's planned workout from Today (Quick action) | `1` / `1` (Summary) | **`1` / `1`** (no scroll; `y=223`/`105`, opens `Upper A`) | **Match** (Summary right) |
| 2b. Start today's planned workout from Today (Today card) | `1 + 1 scroll` / `1 + 1 scroll` (§3) | **`1 + 1 scroll` / `1 + 1 scroll`** (`y=1415`/`992`) | **Match** (§3 measured slower card; see m3) |
| 3. Log a recent food from the Food tab | `3 + scroll` / `3` | **`3 + 1 scroll` / `3`** (`+ Breakfast y=797`/`575` → `Recent` → `+`) | **Match** on `42f749b` (batch-15 desktop wrong; see B3) |
| 4. Quick add calories from the Food tab | `3 + scroll` / `3` (Summary); `+ 1 typing` (§3) | **`3 + 1 typing + 1 scroll` / `3 + 1 typing`** | **Match** (Summary omits `+ typing`; see n2) |
| 5. Scan a barcode from the Food tab | `2 + scroll` / `2` | **`2 + 1 scroll` / `2`** (`+ Breakfast y=797`/`575` → `Scan`) | **Match** |
| 6. Exercise records from Today | `3 + typing (+ scroll on phone)` / `3 + typing` | **`3 + 1 typing (+ scroll)` / `3 + 1 typing (+ scroll)`** (PR heading `y=1100` on 390, `y=1156` on 1440) | **Difference (m1):** Check right — desktop also needs a scroll |
| 7. Exercise history from a past workout | `3 + typing` / `3 + typing` | **`3 + 1 typing` / `0` (on screen) or `1`** (`inspectorPane` visible on 1440, `Full history` link visible; hidden on 390) | **Difference (B2):** Check right — desktop already shows inspector (`step2-past-workout-desktop.png`) |
| 8. Back into a running workout from Train | `1 (card or bar)` / `1` | **`1` / `1`** via card (`y=156`/`195`) and **`1` / `1`** via bar (`y=727`/`823`), no scroll | **Match** |
| 9. *(Bonus)* Exercise history during a workout | Summary `none` / `on screen`; §3 `1` / `1` | **`none` / `0 (on screen)`** (phone menu has 8 items, no History; desktop shows `— history` immediately) | **Difference (m2):** Summary right; §3 `1 / 1` misleading |
| 10. *(Bonus)* Log a recent food from Today | `2` / `2` | **`2` / `2`** (`Log food` opens `Recent` → `+`) | **Match** |

---

## Step 3 — Claim Verification (390×844 on `42f749b`)

### 3a. No-back-link list

| Route | File:line | Picture (`.shots/NAV-1-check/`) | Actual back control at 390 px | Report accurate? |
|---|---|---|---|---|
| `/body` | `apps/web/src/features/body/BodyPage.tsx:154-173` | `3a-body.png` | None (`PageHeader` without `backLink`) | **Yes** |
| `/targets` | `apps/web/src/features/targets/TargetsPage.tsx:61` | `3a-targets.png` | None (`<PageHeader title="Targets" />`) | **Yes** |
| `/check-in` | `apps/web/src/features/targets/checkin/CheckInPage.tsx:277-283` | `3a-check-in.png` | None (bare `<h1>`) | **Yes** |
| `/settings` | `apps/web/src/app/SettingsHost.tsx:124-128,138-142` | `3a-settings.png` | None (custom `<header>` with `<h1>`) | **Yes** |
| `/settings/$section` (`/settings/general`) | `apps/web/src/app/SettingsHost.tsx:71-77` | `3a-settings-general.png` | **`< Settings` link → `/settings` before `<h1>`** | **NO — wrongly listed (B1)** |
| `/food/library/foods` | `apps/web/src/features/nutrition/library/LibraryPage.tsx:99-102` | `3a-library-foods.png` | None (`PageHeader` without `backLink`) | **Yes** |
| `/food/library/recipes` | `apps/web/src/features/nutrition/library/LibraryPage.tsx:99-102` | `3a-library-recipes.png` | None | **Yes** |
| `/food/library/meals` | `apps/web/src/features/nutrition/library/LibraryPage.tsx:99-102` | `3a-library-meals.png` | None | **Yes** |
| `/body/photos` *(extra check)* | `apps/web/src/features/body/photos/PhotosPage.tsx:26,151-154,184-189` | `3a-body-photos.png` | Single `← Body` link → `/body` (the `"Back"` in `SegmentedControl` is the pose filter) | **NO — falsely called duplicate (M1)** |
| `/food/library/foods/$id` *(extra check)* | `apps/web/src/features/nutrition/library/LibraryPage.tsx:101`, `EditorShell.tsx:31-45` | `3a-library-food-item.png` | `< Back` button at top-left visually before `<h2>` (`<h1>` is `max-lg:sr-only`) | **Misleading (m5)** |
| `/account/$flow` (`/account/signin`) *(missing from §2.2)* | `apps/web/src/features/account/flows/AccountFlowPage.tsx:69-75` | `3a-account-signin.png` | `< Back to Account` link → `/account` before `<h1>` | **Omitted from §2.2 / `ROUTES` (m4)** |

No other sub-page in `apps/web/src/` is missing from the no-back-link list: all Train, Progress, Account, Data, About, Licenses, and Diagnostics sub-pages render a back link; Add Food and Scanner render `×` close controls.

### 3b. Food tab first screen at 390×844

- **Verified.** Route `/food/2026-12-06`, `apps/web/src/features/nutrition/diary/DiaryPage.tsx:332-482`, picture `.shots/NAV-1-check/3b-food-first-screen.png` (`step3-claims.json`).
- Viewport height `844 px`, bottom tab bar top `y = 787 px`.
- Controls visible above the tab bar end at `Sections`/`Timeline` (`y = 676–720`) and `Micronutrients`/`Select` (`y = 733–777`).
- Every way to add food sits below `y = 787`: `Add food to Breakfast` (`y = 797–841`, occluded by tab bar), `Lunch` (`y = 1079`), `Dinner` (`y = 1361`), `Snacks` (`y = 1467`), `Add 250 ml water` (`y = 1770`).

### 3c. Fixed-parent Back & tab-highlight claims

- **Past workout from `/train` → Back goes to `/train/history`:** **Verified.** `WorkoutLoggerPage.tsx:1472` hardcodes `to={isActive ? '/train' : '/train/history'}`. Opening `Lower B` from `/train` and tapping Back landed on `/train/history` (`.shots/NAV-1-check/3c-past-workout-from-train-before-back.png`, `3c-past-workout-from-train-after-back.png`).
- **Active logger from `/today` → Back goes to `/train`:** **Verified.** `WorkoutLoggerPage.tsx:1472`. Opening active `Upper A` via the floating bar on `/today` and tapping Back landed on `/train` (`.shots/NAV-1-check/3c-logger-from-today-before-back.png`, `3c-logger-from-today-after-back.png`).
- **Back lands at top of long lists:** **Verified.** `Shell.tsx:536` runs `window.scrollTo({ top: 0, behavior: 'auto' })` on every `pathname` change. On `/train/history` (`scrollHeight = 4033`, 42 rows) scrolled to `scrollY = 1200`, opening a row and tapping Back landed at `scrollY = 0` (`.shots/NAV-1-check/3c-history-after-back-top.png`). Same on `/train/exercises` (`scrollHeight = 4846`, `scrollY: 1200 → 0`).
- **Weekly check-in from `/today` lights up `More`:** **Verified.** `morePaths.ts:15` puts `'/check-in'` in `MORE_STATIC_PATHS`, matched by `Shell.tsx:460-463`. Tapping `Review` on `/today` opened `/check-in` with `aria-current="page"` on `More` (`.shots/NAV-1-check/3c-checkin-from-today-more-tab.png`).

---

## Step 4 — Verification of Section 4 ("What batch 15 already changes")

Checked all 9 batch-15 branches at their current `origin/Kav1n/` tips via `git diff` / `git show` against common base `c34b9f5` (no builds).

| Branch (`tip`) | NAV-1 §4 claim | Verified against branch tip |
|---|---|---|
| `q3f-1-shell` (`7dd43dd`) | Cited `4824833`; claims `"Back links on settings sections and account flows. The /settings hub itself still has no back on phone."` | Fix round (`18826e7..7dd43dd`) migrated `/settings` hub to `<PageHeader sticky title="Settings" />` (still no `backLink` on `/settings`). **Error (B1):** settings sections (`SettingsHost.tsx:71-77`) and account flows (`AccountFlowPage.tsx:69-75`) already had back links on `42f749b`; Q3F-1 standardized them onto `PageHeader`, rather than adding missing back links. `--floating-room`, pin guard, and Today `"Resume workout"` verified. |
| `q3f-1k-uikit` (`0ea7fa9`) | Cited `1dd26a9`; Tabs scroll active tab into view with edge fades | Fix round (`b42a242..0ea7fa9`) scaled Tabs fade pad and reflowed Switch/ListRowContent/SegmentedControl. Navigation call (**Keep**) accurate. |
| `q3f-1s-account` (`b66655e`) | **Omitted from §4** | Sync backlog continuation (`engine.ts`), AlertDialog/Banner reflow, destructive-flow confirmation dialogs (`ManageFlows.tsx`). No route/back-link changes; deliberate confirmation tap on destructive actions only. (**M2**) |
| `q3f-2-food` (`204f20b`) | Cited `01607dd`; claims desktop recent `2`, desktop Ask AI `1` (`not pushed yet`), Today `Log food → Ask AI` `2`, scan `3 → 1`, desktop quick add `1`, Ask AI `"beside Scan and Quick add in the Search tab"` | Fix round (`2b8d4ea..204f20b`) IS pushed. Embedded desktop pane opens on `recent` (`DiaryPage.tsx:666`, `AddFoodPage.tsx:579`) and Ask AI is gated on `tab === 'search'` (`AddFoodPage.tsx:860`, beside Scan only). Actual batch-15 counts: desktop recent **`1`**, desktop Ask AI **`2`**, Today `Log food → Ask AI` **`3`**, scan **`2 → 1`**, desktop quick add **`2`**. Phone `Scan`/`Quick` buttons in `DiaryPage.tsx:400-420` sit after the newly `p-4` card-wrapped `MacroSummary` + `WeekStrip` (`y ≈ 765–809`), confirming NAV-1's call to move them to the header (P1). (**B3, n4**) |
| `q3f-3a-logger` (`b6d6905`) | Cited `7b31e64`; finish guard, phone History sheet (`phone 4 → 1`) | Fix round (`382e708..b6d6905`) restores finish-guard opener focus and Stage 2 Previous wrap. History sheet (`WorkoutLoggerPage.tsx:1340-1348`, `ExerciseSlotCard.tsx:993-1007`) works in **1 tap** on BOTH active and past workouts (**B2**). `"phone 4 → 1"` is inconsistent with §3 (`1`) and Summary (`none`) (**m2**). |
| `q3f-3b-routines` (`f76b772`) | **Omitted from §4** (its `Q3-3-7` credited to `Q3F-3d`) | Built `Q3-3-7` (`activeWorkoutGuard.tsx`, `0e1c045`): only the active workout's source routine says `Resume`; all others say `Start` with guard dialog. Merged into `Q3F-3d`. (**M2**) |
| `q3f-3c-progress` (`2bbb516`) | **Omitted from §4** | Fixes `Q3-3-13` (shows 3 Recent PRs on phone and 5 on desktop on **`/progress`** `CalendarCard.tsx`, currently plain text `<li>`) and `Q3-3-28` (Progress `SectionNav` single-row scroll). P5 wrongly attributed `Q3-3-13` to Train hub (**M2**). |
| `q3f-3d-hub` (`03a4dee`) | Tip matches; removes Resume from Train hub card, History filters (`q`, `program`, `month`), bottom padding (`5859dae`) | Verified. Removes Resume (`TrainHubPage.tsx:52-57`), adds `program`/`month` filters (`HistoryPage.tsx`), adds bottom room (`5859dae` — real double-padding risk with `Q3F-1`'s `--floating-room`). `Q3-3-7` came via merge from `Q3F-3b`. Fix round restoring Resume on the hub aligns with NAV-1's keep-Resume + keep-bar call. |
| `q3f-4-body` (`b6aecc4`) | Tip matches; `/check-in` phone `"Back to Today"`, `/body/photos` loses duplicate back, Targets preview moves up | `/check-in` phone back link (`hideOnDesktop: true`) and sticky mobile Targets preview (`e794b65`) verified. `/body/photos` (`Q3-4-16`) fixed a custom truncating header, NOT a duplicate back link (**M1**). |

---

## Step 5 — Proposals P1–P9 Assessment

*Overlap note:* Because batch-15 branches fork from `c34b9f5` while `42f749b` added `WIN-1` (`2db0fb5`, renaming `weekStrip` & `sessionComparison` imported by `DiaryPage.tsx`), `git diff --name-only 42f749b..<tip>` lists `DiaryPage.tsx` on all 9 branches. Both `42f749b..<tip>` and branch-own (`c34b9f5..<tip>`) overlaps are reported below.

| Prop | Kavin's rule? | "About 2 h" believable? | Files touched | Batch-15 overlap (`own` / `42f749b..`) | Key risks (tests, Safari, a11y, focus) |
|---|---|---|---|---|---|
| **P1** Top Food actions | **Yes** (reduces food-tab taps & removes scroll) | **Yes** (~2 h) | `DiaryPage.tsx`, `DiaryPage.test.tsx`, `e2e/nutrition-diary.spec.ts`, `e2e/visual/nav.visual.ts` | Own: `q3f-2-food`, `q3f-1k-uikit` (`e2e/nutrition-diary.spec.ts`). `42f749b..`: all 9 include `DiaryPage.tsx` via `WIN-1`. | `PageHeader` `INLINE_ACTIONS_ROW` (`PageHeader.tsx:51`) stacks `actions` on a second row `< 42rem`; check interaction with `Q3F-1`'s 1/4-viewport sticky pin guard on 390/320 px & Safari toolbars. Keep 44×44 targets and visible labels (no icon-only ambiguity). |
| **P2** Back link on every sub-page | **Yes** (fixes 5 phone dead ends) | **Tight (~2–3 h)** once `/settings/$section` and `/body/photos` are removed from scope | `PageHeader.tsx`, `BodyPage.tsx`, `TargetsPage.tsx`, `SettingsHost.tsx`, `LibraryPage.tsx`, `EditorShell.tsx`, tests | Own: `q3f-1-shell` (`PageHeader`, `SettingsHost`), `q3f-4-body` (`BodyPage`, `CheckInPage`), `q3f-2-food` (`LibraryPage`, `EditorShell`). | Changing `EditorShell.tsx` (`aria-label="Back to list"`) breaks `e2e/nutrition-library-layout.spec.ts:349`. Changing `PageHeader` back-link defaults affects `PageHeader.test.tsx:64-67`. Must hide back links on desktop sidebar roots (`/body`, `/targets`, `/settings`, `/food/library/*`) and keep one visible `<h1>` per page. |
| **P3** Smart Back + scroll restore + History filters | **Yes** (reduces taps 2 → 1, stops losing place) | **NO (~4–6 h)** — medium task, not a 2 h quick win | `PageHeader.tsx`, `router.tsx`, `Shell.tsx`, `WorkoutLoggerPage.tsx`, `HistoryPage.tsx`, `ExerciseDetailPage.tsx`, `progress/exercise/ExerciseDetail.tsx`, `progress/chrome.tsx`, `training/routes.tsx`, generalized `returnTo.ts`, tests | Own: `q3f-1-shell` (`PageHeader`, `router`, `Shell`), `q3f-3a-logger` & `q3f-3c-progress` & `q3f-3d-hub` (`WorkoutLoggerPage`), `q3f-3d-hub` (`HistoryPage`, `ExerciseDetailPage`, `routes`), `q3f-3c-progress` (`ExerciseDetail`, `chrome`). | **Deep risks:** (1) Browser History API does not expose previous-entry titles, so a custom in-app stack must track `{ path, title }` across `replace: true` updates (used by `LibraryPage`, `AddFoodPage`, `BodyPage`, `PhotosPage`, `HistoryPage`). (2) TanStack Router `1.171.0` supports `scrollRestoration: true`, but `Shell.tsx:535-536` forces `scrollTo(0)` and `HistoryPage` loads asynchronously from Dexie with `PAGE_SIZE = 40` (`useState`) — restoring scroll past row 40 or before Dexie resolves fails silently without skeleton height reservation / persisted limit. (3) Focus after Back: focusing `<main>` without `preventScroll: true` or focusing a restored row fights scroll restoration; VoiceOver needs a reliable focus target. (4) iOS PWA / Safari: `history.back()` after a deep link or replaced entry can exit the standalone app unless bounded by an in-app history depth counter. (5) Tests affected: `e2e/training-repeat-times.spec.ts:573,858` (`Back to History`), `e2e/ui-refresh-training.spec.ts:1137` (`Back to Exercises`), `Shell.test.tsx`, `PageHeader.test.tsx`. |
| **P4** Keep Resume + floating bar on Train | **Yes** (keeps key action where users look; 1 tap) | **Yes** (~30–60 min after Q3F-3d fix round) | `TrainHubPage.tsx`, `TrainHubProgramSections.tsx`, tests | Own: `q3f-3d-hub`, `q3f-3b-routines`, `q3f-1-shell` (`ActiveWorkoutSlot.tsx`). | Verify `Q3F-3d`'s `5859dae` bottom padding does not double-stack with `Q3F-1`'s `--floating-room` on `/train`. Keep card `Resume` first in `<main>` DOM order for keyboard users. |
| **P5** Exercise names → history everywhere | **Yes** (reduces taps to 1–3, no typing) | **NO (~3–5 h)** across 6+ modules (split into 2 slices) | `ExerciseDetailView.tsx`, `RoutineDetailPage.tsx`, `RoutineEditorView.tsx`, `ProgramDetailPage.tsx`, `TrainHubPage.tsx`, `CalendarCard.tsx`, `StrengthDetail.tsx`, tests *(past workout phone history already done in `Q3F-3a`)* | Own: `q3f-3a-logger`, `q3f-3b-routines`, `q3f-3c-progress`, `q3f-3d-hub`. | Avoid nested interactive elements inside clickable routine/program/PR rows (WCAG 4.1.2) and do not rely on color alone for links (WCAG 1.4.1). Reordering `ExerciseDetailView` (PRs/history above MuscleMap) affects `e2e/muscle-map.spec.ts` / visual captures; note `Q3-3-13` is already on `/progress`, so adding PRs to Train hub is new scope. |
| **P6** Tab highlight by origin | **Yes** (0 tap change, better orientation) | **Yes** (~1.5–2 h) | `Shell.tsx`, `morePaths.ts`, `TodayPage.tsx`, `progress/chrome.tsx`, `Shell.test.tsx`, `e2e/shell.spec.ts` | Own: `q3f-1-shell` (`Shell`, `TodayPage`), `q3f-3c-progress` (`chrome`). | Keep `aria-current="page"` in sync. **Desktop regression risk (m5):** do NOT apply origin override to desktop sidebar items that have their own link (`/targets`). Update `Shell.test.tsx:315-329` and `e2e/shell.spec.ts` if any test asserts `More` on `/check-in` from Today. |
| **P7** Logger keeps tab bar; Back → "Minimize" | **Yes** (keeps Logger → Food at 1 tap vs 2 if tab bar hidden) | **Yes** (~1 h on top of P3) | `WorkoutLoggerPage.tsx`, `docs/design/ia.md` (§1.1 #3 & §4), tests | Own: `q3f-3a-logger`, `q3f-3c-progress`, `q3f-3d-hub` (`WorkoutLoggerPage`), `q3f-1-shell` (`Shell`). | **Deep risks against `ia.md` §1.1 #3:** (1) `ActiveWorkoutBar.tsx:138` renders the floating rest-timer bar on `/train/workout/$id` during rest intervals, stacked above `--tabbar-h` (`Shell.tsx:577`) — total fixed chrome reaches ~270 px in Home Screen PWA (~574 px left) and ~395 px in iPhone Safari (~445 px left). (2) `WorkoutNumberPad.tsx:149` overlays `bottom-0 z-[var(--z-sheet)]`; verify tab bar is `inert` / unreachable by VoiceOver while keypad is open. (3) Adding visible text `"Minimize"` (US spelling, not `"Minimise"`) beside `<ChevronLeft>` in the sticky logger header crowds `WorkoutNameField` + unit + `Finish` at 320–390 px / 200% text — keeping an icon-only button or compact label with accessible name `"Minimize workout, back to <origin>"` is safer. (4) Coordinator must amend `ia.md` §1.1 #3 and §4 (lines 23, 145, 154) so future audits don't re-flag the visible tab bar. |
| **P8** Settings gear + clickable sync badge on More | **Yes** (keeps Settings above fold in Safari) | **Yes** (~1 h) | `MoreHub.tsx`, `SyncBadge.tsx`, tests | Own: `q3f-1-shell` (`MoreHub.tsx` already puts a 44×44 compact `SyncBadge` in `PageHeader` `status`). | `SyncBadge` is a `<Button>` that opens `SyncBadgePopover` (`SyncBadge.tsx:16`). Turning it into a direct link to `/account` on More while keeping popover on desktop needs proper link semantics (`<a>` vs `<button>`) and `e2e/shell.spec.ts` checks. |
| **P9** Global `+` on phone tabs | **Yes** (taps equal, consistent entry point) | **Correctly marked "larger"** (needs design pass) | `Shell.tsx`, `commands.tsx`, `PageHeader.tsx`, all 5 tab roots | Own: `q3f-1-shell`, `q3f-2-food`, `q3f-3c-progress`, `q3f-3d-hub`. | Duplicates Today's quick actions and P1's Food header buttons; crowds narrow 320 px / 200% text headers. Keep deferred until after design pass. |

---

## Step 6 — Spec, CI Isolation, Typecheck, and Lint

- **Playwright `@nav map` (`iphone-webkit`):** `nice -n 10 timeout 900 npx playwright test -c e2e/visual/playwright.visual.config.ts e2e/visual/nav.visual.ts --project=iphone-webkit --workers=1 --retries=0 --trace=off --grep "@nav map"` → **2 passed (2.6 m)**, load 33.30. `test-results/` deleted afterwards.
- **CI isolation verified:**
  - `playwright.config.ts:24` sets `testDir: 'e2e'` with no `testMatch`/`testIgnore`, so Playwright's default `*.spec.ts` / `*.test.ts` pattern applies.
  - `package.json:39` (`"e2e": "playwright test"`) and `package.json:46` (`"ci": "... && npm run e2e && ..."`) use the root config only.
  - `e2e/visual/playwright.visual.config.ts:7-8,28` sets `testMatch: '*.visual.ts'` exclusively for manual visual runs.
  - Confirmed live: `npx playwright test --list | grep -i visual` returned **0 matches**.
- **Typecheck & lint:**
  - `npx tsc --noEmit -p e2e/tsconfig.json`: **exit 0** (load 33.41).
  - `npx eslint e2e/visual/nav.visual.ts`: **exit 0** (load 33.41).
- **Spec issues found:** See `[m4]` (`tabBar` always `false`, `looksBack` false positives, `/account/$flow` missing) and `[m2]` (`history-exercise-in-workout` counting a dead-end tap as `1`).

---

## Step 7 — Review of "Summary for Kavin" (`docs/qa/NAV-1.md` lines 3–65)

Tone and structure are very good for a non-developer: plain English, concrete tap counts, clear iPhone Home Screen vs Safari caveat, zero code jargon. **Ten exact edits are needed** so Kavin makes his P1–P9 decision on accurate facts:

1. **Lines 12–13:**
   - *Current:* `Body, Targets, the weekly check-in, the Settings page and its sections, and the custom food, recipe and saved meal lists have no back button on the phone.`
   - *Proposed:* `Body, Targets, the weekly check-in, the main Settings page, and the custom food, recipe and saved meal lists have no back button on the phone.`
2. **Lines 23–25:**
   - *Current:* `To see your bench press records you go Train, Exercises, type the name, tap it (3 taps and typing), and on the phone the records sit under a large muscle diagram. During a workout on the phone there is no history at all. Exercise names in past workouts and routines are plain text, not links.`
   - *Proposed:* `To see your bench press records you go Train, Exercises, type the name, tap it (3 taps and typing), and on both phone and laptop the records sit below a large muscle diagram. On the phone, there is no way to open exercise history from a running or past workout yet (on a laptop it already shows on the right side of the screen), and exercise names in routines and Progress lists are plain text, not links.`
3. **Lines 40–41:**
   - *Current:* `the workout screen's back button becomes "Minimise" and returns you where you were;`
   - *Proposed:* `the workout screen keeps the bottom tab bar (so jumping to Food stays 1 tap), and its back button becomes "Minimize" and returns you where you were;`
4. **Lines 43–44:**
   - *Current:* `Each fix except the "+" button fits in about 2 hours of building. The "+" button needs your approval and a design pass first.`
   - *Proposed:* `Most fixes fit in about 2 hours each; smart Back with scroll memory (fix 3) and linking exercise names everywhere (fix 5) take closer to half a day each. The "+" button needs your approval and a design pass first.`
5. **Line 52 (Table — Log a recent food from the Food tab):**
   - *Current:* `| Log a recent food from the Food tab | 3 + scroll / 3 | 3 + scroll / 2 | **2 / 2** |`
   - *Proposed:* `| Log a recent food from the Food tab | 3 + scroll / 3 | 3 + scroll / 1 | **2 / 1** |`
6. **Line 53 (Table — Quick add calories from the Food tab):**
   - *Current:* `| Quick add calories from the Food tab | 3 + scroll / 3 | 2, likely + scroll / 2 | **2 / 2** |`
   - *Proposed:* `| Quick add calories from the Food tab | 3 + typing + scroll / 3 + typing | 2 + typing, likely + scroll / 2 + typing | **2 + typing / 2 + typing** |`
7. **Line 55 (Table — Get back from Body, Targets, Settings or the food lists):**
   - *Current:* `| Get back from Body, Targets, Settings or the food lists (phone) | no back button | check-in and settings sections get one | **1 tap everywhere** |`
   - *Proposed:* `| Get back from Body, Targets, Settings or the food lists (phone) | no back button | check-in gets one (Settings sections already have one) | **1 tap everywhere** |`
8. **Line 58 (Table — Exercise records from Today):**
   - *Current:* `| Exercise records from Today | 3 + typing (+ scroll on phone) / 3 + typing | same | **2 to 3, no typing** |`
   - *Proposed:* `| Exercise records from Today | 3 + typing + scroll / 3 + typing + scroll | same | **2 to 3, no typing, no scroll** |`
9. **Line 59 (Table — Exercise history from a past workout):**
   - *Current:* `| Exercise history from a past workout | 3 + typing / 3 + typing | same | **1 / 1** |`
   - *Proposed:* `| Exercise history from a past workout | 3 + typing / on screen (0–1) | 1 / on screen (0–1) | **1 / on screen (0–1)** |`
10. **Lines 64–65:**
    - *Current:* `Things I could not test: the iPhone edge swipe in the Home Screen app, and Safari's own toolbar, which hides a little more of each screen than the Home Screen app does.`
    - *Proposed:* `Things I could not test: the iPhone edge swipe in the Home Screen app, and Safari's own bottom toolbar, which hides more of the screen than the Home Screen app (likely pushing Settings on the More tab off-screen and tightening the workout screen when a rest timer runs).`

---

## Commands Run (Worktree `p2b-review`, Branch `Kav1n/nav-1-check`, `E2E_PORT=4985`)

Every bash session started with `source ~/.nvm/nvm.sh && nvm use 26; export CI=; export NPM_CONFIG_FUND=false; export NPM_CONFIG_AUDIT=false; export E2E_PORT=4985`.

| # | Command | Result | Load average (1 / 5 / 15 min) |
|---|---|---|---|
| 1 | `git status; git fetch origin; git switch -c Kav1n/nav-1-check origin/Kav1n/nav-1; git rev-parse HEAD; git diff --stat 42f749b..0cea768` | Clean; HEAD `0cea768` = origin; 35 files under `docs/` and `e2e/visual/` only | 34.21 / 32.45 / 40.84 |
| 2 | `timeout 600 nice -n 10 npm run build` (pre-pause) | exit 0 (14 s) | 34.24 / 32.50 / 40.77 |
| 3 | `npx tsc --noEmit -p e2e/tsconfig.json; npx eslint e2e/visual/nav.visual.ts; npx playwright test --list \| grep -i visual` | exit 0 / exit 0 / 0 visual tests in main config | 33.41 / 32.45 / 40.48 |
| 4 | `nice -n 10 timeout 900 npx playwright test -c e2e/visual/playwright.visual.config.ts e2e/visual/nav.visual.ts --project=iphone-webkit --workers=1 --retries=0 --trace=off --grep "@nav map"` | 2 passed (2.6 m); `test-results/` deleted | 33.30 / 32.55 / 40.22 |
| 5 | `git diff` / `git show` inspection of all 9 batch-15 branches (`q3f-1-shell`..`q3f-4-body`) and overlap matrix (`42f749b..<tip>` & `c34b9f5..<tip>`) | exit 0 | ~35 |
| 6 | `nice -n 10 timeout 600 npx playwright test -c /tmp/nav1-check/playwright.config.ts --project=iphone-webkit --workers=1 --retries=0 --trace=off` | Step 3 passed (2.3 m, 18 PNGs + `step3-claims.json`); Step 2 split into isolated per-job tests in #7 | 37.16 / 39.65 / 41.02 |
| 7 | `nice -n 10 timeout 600 npx playwright test -c /tmp/nav1-check/recount.config.ts --project=iphone-webkit --workers=1 --retries=0 --trace=off` | 12/13 passed (all 8 required jobs + bonus #10 saved in `recount-iphone-webkit.json`; #9 timed out clicking inert `moreBtn`, fixed & re-run in #10) | 47.25 / 45.10 / 43.08 |
| 8 | *(Post-restart)* `timeout 600 nice -n 10 npm run build` | exit 0 (2.64 s, 16 vCPUs) | 5.33 / 3.01 / 1.34 |
| 9 | `nice -n 10 timeout 300 npx playwright test -c /tmp/nav1-check/recount.config.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | **13/13 passed** (1.3 m); `recount-desktop-chromium.json` + `step2-past-workout-desktop.png` saved | 21.89 / 9.51 / 3.85 |
| 10 | `nice -n 10 timeout 300 npx playwright test -c /tmp/nav1-check/recount.config.ts --project=iphone-webkit --workers=1 --retries=0 --trace=off --grep "7_exercise_history_from_past_workout\|9_exercise_history_in_workout"` | **2/2 passed** (15.0 s); `recount-iphone-webkit.json` complete | 13.07 / 10.03 / 4.58 |
