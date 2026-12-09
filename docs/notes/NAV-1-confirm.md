# NAV-1 Confirmation — Recheck of `Kav1n/nav-1` at `45e35ca`

- **Reviewed commit:** `45e35ca26bdf8e58819ee3cec466b72cb0c77e8c` (`origin/Kav1n/nav-1`: `54d4b10` `test(visual)` + `45e35ca` `docs(qa)` on `0cea768`).
- **Confirmation branch:** `Kav1n/nav-1-confirm` (worktree `p2b-review`, `E2E_PORT=4985`).
- **Scope:** Review only; zero app code changes.

## Verdict: **NOT CONFIRMED**

- **Counts:** **0 blocking · 2 major · 2 minor · 2 nit**

Every finding from the first check (`B1–B3`, `M1–M3`, `m1–m5`, `n1–n4`) was addressed cleanly (and the author's disagreement on `n2` holds), the spec passed **34/34** on `iphone-webkit` with all 39 map routes and 31 flow JSONs matching §2.2 and §3, and all Step 5 static checks (`prettier`, `typecheck`, `lint:changed`, 120-character limit) exited 0. However, two **major** numerical/scoping errors remain in the **Summary for Kavin** (and §5): **P5** misstates the post-fix tap and scroll counts (`2 to 3, no typing, no scroll` omits the scroll on `/progress` and undercounts phone routines/programs at `4` taps, without naming which journeys P5 changes vs batch 15), and **P4** quotes `30–60 minutes` of remaining batch-16 work without naming what is left when `origin/Kav1n/q3f-3d-hub` (`91aabba` / `94f275a`) already implements 100% of P4. Fixing those text-only items takes a few minutes and requires no spec rerun.

---

## Remaining Findings

### Major

1. **[M1] P5's Summary and §5 post-fix numbers are wrong, and the Summary does not name which journeys P5 changes**
   - **Where:** `docs/qa/NAV-1.md:37-39`, `docs/qa/NAV-1.md:62`, `docs/qa/NAV-1.md:418`, `docs/qa/NAV-1.md:541-542`.
   - **Evidence:** Summary lines 37–38 state `"Records from Today 3 + typing + scroll → 2 to 3, no typing, no scroll, at both widths"`, line 62 says `2 to 3, no typing, no scroll`, and §5 lines 541–542 say `"2 through a Progress PR row (lifts with a recent PR) or 2–3, no typing through a routine or program day, with no scroll after slice 2 / same"`. Checking each actual journey from Today:
     - **Through Progress PR rows (`Progress` → PR row):** `/progress` is `2,187 px` tall on phone (`1,976 px` on desktop; `map-iphone-webkit.json`, `map-desktop-chromium.json`) and `CalendarCard` (Recent PRs, `Q3-3-13`) is the last card at the bottom (`apps/web/src/features/progress/pages/OverviewPage.tsx:32`). So it takes **2 taps + scroll**, NOT `"2, no scroll"`.
     - **Through a routine or program day (`Train` → routine/program → exercise):** On **phone**, the hub's `My Routines` card is desktop-only, so reaching an exercise in a routine or program takes **4 taps** (`Train` → `Routines`/`Programs` → item → exercise), NOT `2–3`. On **desktop**, `My Routines` links straight to the routine (`TrainHubProgramSections.tsx:419`), so it takes **3 clicks** (`Train` → routine → exercise) — never `2`.
     - **Through `Train → Exercises` (any lift, Slice 2):** Moving `History & PRs` above the muscle diagram changes `3 + typing + scroll` → **`3 + typing, no scroll`** at both widths.
     - **Through a recent workout (`Train` → recent workout → exercise):** Already **3 taps, no typing, no scroll** on phone (History sheet) and **2 clicks** on desktop (inspector) after **batch 15 (`Q3F-3a`)**, independent of P5.
     - Finally, Summary lines 37–38 say `"Every exercise name opens its history"` without explaining that running/past workouts are already covered after this week and P5 is for **routines, program days, Progress PR rows, and moving records above the muscle diagram**.
   - **Exact correction:**
     - `docs/qa/NAV-1.md:37-39`: Replace with:
       `- **P5. Exercise names in routines, programs and Progress PRs open history; records come before the muscle diagram.** (Running and past workouts are already covered after this week.) Exercise search 3 + typing + scroll → 3 + typing, no scroll; recent PRs via Progress 2 + scroll (no typing); via a routine 4 phone / 3 desktop (no typing). 3–5 hours, in two parts. Risk: low. iPhone check: no.`
     - `docs/qa/NAV-1.md:62`: Replace `**2 to 3, no typing, no scroll**` with `**3, no scroll (or 2 + scroll via Progress PRs)**`.
     - `docs/qa/NAV-1.md:418` & `541-542`: Match the exact counts (`2 + scroll` via Progress PRs; `4` phone / `3` desktop via a routine or program day; `3 + typing, no scroll` via Exercises).

2. **[M2] P4 (`origin/Kav1n/q3f-3d-hub` `91aabba`) is already 100% done in batch 15; Summary quotes `30–60 minutes` without saying what is left**
   - **Where:** `docs/qa/NAV-1.md:35-36`, `docs/qa/NAV-1.md:417`, `docs/qa/NAV-1.md:519-525`.
   - **Evidence:** Inspected `91aabba` (and current tip `94f275a`):
     1. `TrainHubPage.tsx:59-72` already puts primary `Resume workout` as the first button of the active-workout card.
     2. `TrainHubProgramSections.tsx:160-164` already returns early when `ctx.activeWorkout` is set, hiding both `Start <routine>` and `Start empty workout` on `/train` while a workout runs.
     3. `TrainHubPage.tsx:303` already scopes the hub's floating-bar bottom padding to desktop only (`lg:pb-[calc(var(--workout-bar-h)+1rem)]`), explicitly noting `"on phones (the shell reserves its height there, Q3F-1)"` — so phone double-padding is already prevented.
     4. Routine Start guards (`Q3-3-7`, `TrainHubProgramSections.tsx:357,434`), Today's `"Resume workout"` (`Q3F-1`), and keeping the floating bar on `/train` are all already in batch 15.
     Summary lines 35–36 state `"30–60 minutes after that"` without naming any remaining change, and §5 lines 523–524 still list `"hide the Start buttons while active, if the fix round does not, and check the bottom padding"`.
   - **Exact correction:**
     - `docs/qa/NAV-1.md:35-36`: Replace with:
       `- **P4. Keep Resume on the Train page and the floating bar everywhere.** Already done by this week's Train fix round (it restores Resume at the top of the card, hides the Start buttons while active, keeps the bar, and avoids phone double-padding). 1 → 1, where you look. 0 minutes of new code (keep as merged). Risk: low. iPhone check: no.`
     - `docs/qa/NAV-1.md:417` & `519-525`: Mark P4 as `done in batch 15 (keep on merge; verify padding)` instead of `30–60 min` of new code.

### Minor

3. **[m1] Summary table legend (`docs/qa/NAV-1.md:50`) contradicts rows 62–63 on what `"scroll"` means**
   - **Where:** `docs/qa/NAV-1.md:50`, `docs/qa/NAV-1.md:62-63`.
   - **Evidence:** Line 50 defines `"scroll"` as `"a scroll before the first tap"`, whereas lines 62 (`Exercise records from Today: 3 + scroll / 3 + scroll`) and 63 (`none (Exercises: 3 + scroll)`) measure a scroll **after** the 3rd tap (`see: History & PRs (detail) [scroll first]`) to bring records into view below the muscle diagram.
   - **Exact correction:** Change `docs/qa/NAV-1.md:50` from `"scroll" means a scroll before the first tap` to `"scroll" means you have to scroll to reach a control or see the result`.

4. **[m2] Summary P9 (`docs/qa/NAV-1.md:47-48`) omits `Risk` and `iPhone check`**
   - **Where:** `docs/qa/NAV-1.md:47-48`.
   - **Evidence:** P1–P8 each list what changes, taps before/after, effort, risk, and whether an iPhone check is needed; P9 omits `Risk:` and `iPhone check:` (though §5 line 616 documents header crowding at 320 px and duplicating Today's quick actions).
   - **Exact correction:** Append `Risk: crowds small phone headers and duplicates Today's quick actions. iPhone check: yes, if built.` to `docs/qa/NAV-1.md:48`.

### Nit

5. **[n1] Overlay scroll retry (`e2e/visual/nav.visual.ts:71-77`) uses a bare `catch`**
   - **Where:** `e2e/visual/nav.visual.ts:71-77`.
   - **Evidence:** Bare `catch` catches any error (including a timeout, burning a second timeout) rather than only detached-element errors, and does not re-check `onScreen(target)` (measured at line 154) if the node remounted at a different y-coordinate. It cannot hide a persistent broken control because the retry call and `target.click()` (line 159) remain unguarded.
   - **Exact correction:** Optional — narrow the `catch` check to `/not attached|detached/i` on the next spec edit.

6. **[n2] Minor wording/SHA freshness details (`docs/qa/NAV-1.md:63`, `359`, `368`)**
   - **Where:** `docs/qa/NAV-1.md:63` (`none (Exercises: 3 + scroll)` omits typing in the parenthetical), `docs/qa/NAV-1.md:359` (`q3f-2-food` moved `9301936` → `8eb1095`), `docs/qa/NAV-1.md:368` (`q3f-3d-hub` moved `91aabba` → `94f275a`; neither follow-up commit changes navigation or tap counts).
   - **Exact correction:** Change line 63 to `none (Exercises: 3 + typing + scroll) / on screen`, and optionally refresh the two SHAs in §4.

---

## Step 1 — Scope Verification

- `git diff --stat 0cea768 45e35ca` lists strictly 3 files (`docs/notes/NAV-1.md`, `docs/qa/NAV-1.md`, `e2e/visual/nav.visual.ts`; 915 insertions, 465 deletions). Zero app code under `apps/` or `packages/` changed.

---

## Step 2 — Verification of Original Findings (`B1–B3`, `M1–M3`, `m1–m5`, `n1–n4`)

| ID | Status | Evidence (`file:line` at `45e35ca`) |
|---|---|---|
| **B1** | **Fixed** | `docs/qa/NAV-1.md:11-12, 59, 131-146, 351-352, 450-461`: Settings sections & account flows listed as already having back links on `42f749b`; phone dead-end count corrected to 5 groups / 7 routes. |
| **B2** | **Fixed** | `docs/qa/NAV-1.md:19-20, 63, 292-294, 340-342, 362-363, 536-537` and `e2e/visual/nav.visual.ts:975-994`: desktop past-workout history is `0 (on screen)`, phone is `none` on `42f749b` and `1` after `Q3F-3a`. |
| **B3** | **Fixed** | `docs/qa/NAV-1.md:56, 246-266, 359-361, 375-379`: Q3F-2 desktop recent `1`, desktop Ask AI `2`, Today `Log food → Ask AI` `3`, scan `2 → 1`, desktop quick add `2`, Ask AI beside Scan only, fix round pushed. |
| **M1** | **Fixed** | `docs/qa/NAV-1.md:148-149, 370-371, 461` and `e2e/visual/nav.visual.ts:360-371`: `/body/photos` reports single `Body (/body, before h1)`; `"Back"` pose filter excluded. |
| **M2** | **Fixed** | `docs/qa/NAV-1.md:351-372, 520, 538-539`: all 9 batch-15 branches listed in §4; `Q3-3-7` credited to `Q3F-3b`; `Q3-3-13` credited to `Q3F-3c` on `/progress` and removed from Train hub. |
| **M3** | **Fixed** | `docs/qa/NAV-1.md:22-23, 32-34, 38, 43-44, 412-422, 496-509, 543, 576-582`: P3 rated `4–6 h`, P5 `3–5 h` in two slices, P7 documents rest-timer + tab-bar stacking (`~270 px` PWA / `~395 px` Safari) and inert tab bar under keypad. |
| **m1** | **Fixed** | `docs/qa/NAV-1.md:18-19, 62, 289-291, 338-340` and `e2e/visual/nav.visual.ts:967-970`: `history-exercise` measures scroll on `History & PRs` at both 390 and 1440 (`3 + 1 typing + 1 scroll`). |
| **m2** | **Fixed** | `docs/qa/NAV-1.md:64, 295-297, 363` and `e2e/visual/nav.visual.ts:1002-1027`: `history-exercise-in-workout` records `none` on phone, `0 (on screen)` on desktop; §4 says `none → 1`. |
| **m3** | **Fixed** | `docs/qa/NAV-1.md:7, 55, 275-279, 324-326` and `e2e/visual/nav.visual.ts:878-889`: new `start-program-quick-action` job (`1 / 1`, no scroll) paired with card job (`1 + 1 scroll`). |
| **m4** | **Fixed** | `e2e/visual/nav.visual.ts:294, 360-378, 415`: `tabBar` matches `Bottom navigation` (now `true` on 38/39 routes, `false` only on `/scan`); `looksBack` drops false positives; `/account/signin` added. |
| **m5** | **Fixed** | `docs/qa/NAV-1.md:152-155, 557-558`: P6 keeps desktop `/targets` sidebar item unchanged; library item back button accurately described as visually top-left with `sr-only` h1 and vague `"Back"` label. |
| **n1** | **Fixed** | `docs/qa/NAV-1.md:42, 164, 200, 420, 565, 571-572`: US English `"Minimize"` used consistently. |
| **n2** | **Author's reason holds** | `docs/qa/NAV-1.md:50, 57, 62` & `docs/notes/NAV-1.md:89-91, 155-157`: Putting `(you type them)` / `(you type the name)` in the row label with legend `"typing is not a tap"` keeps table cells scannable and ≤ 120 chars without losing accuracy. |
| **n3** | **Fixed** | `docs/qa/NAV-1.md:348, 351-372`: §4 updated to tips at `04:50 UTC` (minor drift on `q3f-2-food` and `q3f-3d-hub` since then noted in `[n2]`). |
| **n4** | **Fixed** | `docs/qa/NAV-1.md:253, 381-384`: records measured `y = 733–777`, tab bar top `787`, and Q3F-2 estimate `y = 765–809`. |

---

## Step 3 — Summary Number & Proposal Completeness Audit

Checked every proposal `P1–P9` and every row of the Summary table (`docs/qa/NAV-1.md:22-70`) against `42f749b` and the batch-15 branch tips (`q3f-1-shell` `3d17c4b`, `q3f-1k-uikit` `0ea7fa9`, `q3f-1s-account` `8898d6e`, `q3f-2-food` `8eb1095`, `q3f-3a-logger` `b6d6905`, `q3f-3b-routines` `f76b772`, `q3f-3c-progress` `2bbb516`, `q3f-3d-hub` `91aabba`/`94f275a`, `q3f-4-body` `f31c330`):

- **P1 (lines 25–27):** What changes, taps (`Recent 3+scroll → 2`, `Scan 2+scroll → 1`, `Quick add 3+scroll → 2`; desktop `1–2` after batch 15), effort (`~2 h`), risk (crowded title row at large text), iPhone check (`no`) — **all present and accurate** (against `42f749b` baseline; table lines 56–58 also show the intermediate batch-15 numbers `3+scroll / 1`, `2 likely+scroll / 2`, `1 likely+scroll / 1` accurately).
- **P2 (lines 28–30):** What changes, taps (`dead end → 1`, desktop unchanged), effort (`2–3 h`), risk (`low`), iPhone check (`yes`) — **all present and accurate**.
- **P3 (lines 31–34):** What changes, taps (`2 → 1`; same spot), effort (`about half a day`), risk (`medium`), iPhone check (`yes`) — **all present and accurate**.
- **P4 (lines 35–36):** What batch 15 does is noted, **but what P4 still adds is omitted and `30–60 minutes` is stale** — `91aabba` already completed 100% of P4 (**[M2]**).
- **P5 (lines 37–39):** Has effort, risk, iPhone check, **but does not name which journeys it changes vs batch 15, and misstates the "after" taps/scrolls (`2 to 3, no typing, no scroll`)** (**[M1]**).
- **P6 (lines 40–41):** What changes, taps (`no tap change`), effort (`1.5–2 h`), risk (`low`), iPhone check (`no`) — **all present and accurate**.
- **P7 (lines 42–44):** What changes, taps (`Jump to Food 1 → 1`, `back to origin 2 → 1`), effort (`~1 h on top of P3`), risk (rest-timer bar + tab bar stacking), iPhone check (`yes`) — **all present and accurate**.
- **P8 (lines 45–46):** What changes, taps (`Settings 2 → 2`, always on first screen), effort (`~1 h`), risk (`low`), iPhone check (`yes, in Safari`) — **all present and accurate**.
- **P9 (lines 47–48):** Has what changes, taps (`equal`), effort (`larger, needs design pass`), **missing `Risk` and `iPhone check`** (**[m2]**).
- **Summary table (lines 50–65):** Rows 54–61, 64–65 are **all verified accurate**; row 62 (`Exercise records from Today` after P5) needs **[M1]**, legend line 50 needs **[m1]**, and row 63 parenthetical has minor wording nit **[n2]**.

---

## Step 4 — `e2e/visual/nav.visual.ts` Rerun & Code Review

- **Rerun on `iphone-webkit`:** **34/34 passed in 7.2 m** (load 21.05 at start, `--workers=1 --retries=0 --trace=off`). Zero failures, zero flakiness. `test-results/` deleted afterwards.
- **Output vs report match:**
  - `map-iphone-webkit.json`: all 39 routes verified; `tabBar: true` on 38/39 (`false` only on `/food/2026-12-06/scan`); 0 false-positive back links (`/body/photos` has 1 back link `Body`; `/train/exercises` has 1 back link `Back to Train`; `/settings/general` has `Settings`; `/account/signin` has `Back to Account`). Matches §2.2 100%.
  - `flows/*-iphone-webkit.json`: all 31 jobs verified; every tap, typing, scroll, and `none` value matches §3 of `docs/qa/NAV-1.md` 100%.
- **Code review of spec changes (`54d4b10`):**
  - `looksBack` (`nav.visual.ts:360-378`): cleanly excludes `role="radio"`, `role="tab"`, `[aria-pressed]`, and non-header `li`/`radiogroup`/`tablist` items while catching header back links/buttons and chevron links (`m15 18`, `lucide-chevron-left`, `lucide-arrow-left`). Accurate.
  - `see` step (`nav.visual.ts:177-181`): asserts visibility, adds `0` taps, appends `[scroll first]` when `onScreen(target)` is false, picked up by `buildIndex()`'s scroll counter. Accurate.
  - Two new jobs (`start-program-quick-action` lines 878–889; `history-exercise-from-past-workout` lines 974–994): count exactly what §3 reports (`1 / 1` no scroll; `none / 0 (on screen)`).
  - Overlay scroll retry (`nav.visual.ts:71-77`): retries `scrollIntoViewIfNeeded()` once after 500 ms on any error. **Cannot hide a persistent failure** because the second `scrollIntoViewIfNeeded()` and the subsequent `target.click()` (line 159) still throw unguarded; minor caveat noted in **[n1]** (bare `catch` can mask a transient detach race and does not re-check `onScreen`).

---

## Step 5 & Commands Run (`p2b-review`, Branch `Kav1n/nav-1-confirm`, `E2E_PORT=4985`)

Every bash session started with `source ~/.nvm/nvm.sh && nvm use 26; export CI=; export NPM_CONFIG_FUND=false; export NPM_CONFIG_AUDIT=false; export E2E_PORT=4985`.

| # | Command | Result | Load average (1 / 5 / 15 min) |
|---|---|---|---|
| 1 | `df -h /; git fetch origin; git switch -c Kav1n/nav-1-confirm 45e35ca; git diff --stat 0cea768 45e35ca` | 17 GB free (`74%` used); HEAD `45e35ca`; strictly 3 files changed (no app code) | 24.21 / 33.33 / 36.58 |
| 2 | `timeout 600 nice -n 10 npm run build` | exit 0 (1.58 s) | 24.21 / 33.33 / 36.58 |
| 3 | `nice -n 10 timeout 2400 npx playwright test -c e2e/visual/playwright.visual.config.ts e2e/visual/nav.visual.ts --project=iphone-webkit --workers=1 --retries=0 --trace=off` | **34 passed (7.2 m)**; `test-results/` deleted | 21.05 / 32.00 / 36.07 |
| 4 | `git show` inspection of all 9 batch-15 branch tips (`q3f-3d-hub` `91aabba`/`94f275a` `TrainHubPage.tsx` & `TrainHubProgramSections.tsx`, `q3f-2-food` `8eb1095`, etc.) | exit 0 | ~25 |
| 5 | `awk 'length > 120'` on `docs/qa/NAV-1.md`, `docs/notes/NAV-1.md`, `e2e/visual/nav.visual.ts` | **0 lines > 120 chars** across all 3 files | ~25 |
| 6 | `npx prettier --check e2e/visual/nav.visual.ts` | exit 0 | 35.29 / 32.09 / 33.97 |
| 7 | `nice -n 10 npm run typecheck` | exit 0 | 35.29 / 32.09 / 33.97 |
| 8 | `LINT_BASE=42f749bc2745e3dea2458840abcc5d84d73d028d nice -n 10 npm run lint:changed` | exit 0 (18 changed files) | 38.17 / 33.09 / 34.26 |
