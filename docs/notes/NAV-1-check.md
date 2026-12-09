# NAV-1 Check — Review of `docs/qa/NAV-1.md` (Partial, Paused)

Reviewed commit: `0cea7689c14406f8aea98ff338cdf944b6d26b91` (`origin/Kav1n/nav-1`, app code equal to `42f749b`).
Review branch: `Kav1n/nav-1-check`.
Verdict: **PENDING** (paused for VM shutdown before completing `desktop-chromium` recount and final verdict).

---

## Paused 2026-12-09 (VM shutdown)

- **Step paused on:** Step 2 (`iphone-webkit` recount completed for all 8 required jobs — 1a, 1b, 2a, 2b, 3, 4, 5, 6, 7, 8a, 8b — in `.shots/NAV-1-check/recount-iphone-webkit.json`; bonus jobs 9–10 on `iphone-webkit` and the entire `desktop-chromium` recount had not finished/started yet).
- **Checks completed with results:**
  - **Step 1 (State):** PASS. Working tree clean, `HEAD` (`0cea768`) equals `origin/Kav1n/nav-1`, `git diff --stat 42f749b..0cea768` shows 35 files changed exclusively under `docs/` and `e2e/visual/` (zero app code under `apps/` or `packages/`).
  - **Build:** `timeout 600 nice -n 10 npm run build` exited 0 (14 s, load 34.24).
  - **Step 6 (Spec & config):** PASS.
    - `npx tsc --noEmit -p e2e/tsconfig.json`: exit 0 (load 33.41).
    - `npx eslint e2e/visual/nav.visual.ts`: exit 0 (load 33.41).
    - `npx playwright test --list | grep -i visual`: no matches (main `playwright.config.ts:24` sets `testDir: 'e2e'` with default `testMatch` `*.spec.ts`/`*.test.ts`, so `*.visual.ts` is never picked up by `npm run e2e` / `npm run ci`, `package.json:39,46`).
    - `nice -n 10 timeout 900 npx playwright test -c e2e/visual/playwright.visual.config.ts e2e/visual/nav.visual.ts --project=iphone-webkit --workers=1 --retries=0 --trace=off --grep "@nav map"`: 2 passed in 2.6 m (load 33.30). `test-results/` deleted afterwards.
  - **Step 3 (Claim verification at 390×844 on `iphone-webkit`):** COMPLETE. All 18 screenshots saved in `.shots/NAV-1-check/` and raw DOM/geometry results in `.shots/NAV-1-check/step3-claims.json`.
  - **Step 2 (`iphone-webkit` 390×844 recount):** 8 required jobs (11 sub-runs) completed in `.shots/NAV-1-check/recount-iphone-webkit.json`.
  - **Step 4 (Batch-15 branches vs §4):** COMPLETE (all 9 branch tips inspected via `git diff` / `git show`, no builds).
  - **Step 5 (Proposals P1–P9 overlap & risk check):** File-overlap matrix computed for all 9 branches (`42f749b..<tip>` and `c34b9f5..<tip>`); TanStack Router version verified (`1.171.0`, supports `scrollRestoration`); key affected tests and logger chrome interactions (`ActiveWorkoutBar.tsx`, `WorkoutNumberPad.tsx`, `ia.md`) verified.
- **Checks still open:**
  1. Complete Step 2 recount on `desktop-chromium` (1440×900) for all 8+ jobs, plus bonus jobs 9–10 (`history-exercise-in-workout`, `food-recent-from-today`) on `iphone-webkit`.
  2. Investigate the `"Full history"` link (`/progress/exercise/fx%3ABarbell_Deadlift`) detected in `linksOnPastWorkout` on `/train/workout/${IDS.lastWorkout}` during job 7 (confirm whether it is visible on phone or hidden in desktop inspector).
  3. Finalize Step 5 write-up (full per-proposal assessment of P1–P9, "about 2 hours" believability, full file list, risks, deep dive on P3 and P7).
  4. Complete Step 7 (sentence-by-sentence audit and rewrites for Summary for Kavin, lines 3–65).
  5. Assign final verdict (`PASS` / `PASS WITH NITS` / `FAIL`) with exact severity counts, delete any temporary files under `/tmp`, commit final `docs/notes/NAV-1-check.md`, and push.
- **What to do first after the restart:**
  1. Run `source ~/.nvm/nvm.sh && nvm use 26; export CI=; export NPM_CONFIG_FUND=false; export NPM_CONFIG_AUDIT=false; export E2E_PORT=4985` and verify `git status` / `git branch` (`Kav1n/nav-1-check`).
  2. Recreate the small recount Playwright script under `/tmp/nav1-check/` (since `/tmp` clears on reboot) and run `desktop-chromium` (1440×900) for all 8+ jobs (plus bonus jobs 9–10 on `iphone-webkit` if missing from `.shots/NAV-1-check/recount-iphone-webkit.json`), and check whether the `"Full history"` link on a past workout is visible on 390 px / 1440 px.
  3. Finish Steps 5, 7, and 8 in `docs/notes/NAV-1-check.md`, remove `/tmp/nav1-check/`, commit, push, and send final `worker_done`.

---

## Preliminary Findings Recorded Before Pause

### Verified factual errors & discrepancies found so far

1. **`/settings/$section` wrongly listed as having "no back button" (Major — affects Summary lines 12, 55, §2.2 line 125 & 142, §4 line 256, P2 line 334).**
   - Code: `apps/web/src/app/SettingsHost.tsx:71-77` already renders `<Link to="/settings"><ChevronLeft /><span>Settings</span></Link>` before `<h1>` on phones on `42f749b`.
   - Browser proof: `.shots/NAV-1-check/3a-settings-general.png` and freshly re-run `.shots/NAV-1/map-iphone-webkit.json` (`/settings/general` → `back: Settings (/settings, before h1)`).
   - Cause: NAV-1's original `@nav map` run hit a stale `/settings/units` URL (404), was never re-run after changing it to `/settings/general`, and the manual code check misread `SettingsHost.tsx` and `Q3F-1` (which migrated the hand-made `<header>` to `<PageHeader>`, not adding a missing back link; same for `AccountFlowPage.tsx:69-75`).
   - Actual no-back-link count at 390 px on `42f749b`: **5 route groups / 7 routes** (`/body`, `/targets`, `/check-in`, `/settings`, `/food/library/{foods,recipes,meals}`), not 6 groups including settings sections.

2. **`/body/photos` falsely reported as having a duplicate "Back" button after h1 (Major — §2.2 line 121, §4 line 261, P2 line 336).**
   - Code: `apps/web/src/features/body/photos/PhotosPage.tsx:151-154` has only ONE back link (`← Body` → `/body`). The second `"Back"` captured by `nav.visual.ts:335` (`readScreen()`) is the **"Back" pose filter** in `SegmentedControl` (`All | Front | Side | Back | Other`, `PhotosPage.tsx:26, 184-189`).
   - Browser proof: `.shots/NAV-1-check/3a-body-photos.png`.
   - Q3-4-16 in `Q3F-4` (`b6aecc4`) replaced the custom truncating `<header>` with `PageHeader`, not a duplicate back link.

3. **Batch-15 (`§4`) and Summary table (`lines 52–54`) inaccuracies against current branch tips:**
   - **Q3F-2 (`204f20b`):** Desktop diary's embedded Add Food pane opens on `tab: 'recent'` (`DiaryPage.tsx:666`, `AddFoodPage.tsx:579`). Therefore after batch 15 on desktop:
     - *Log a recent food from the Food tab* is **1 click** (already on Recent), not `2` (contradicting Summary line 52 and §3 line 197).
     - *Ask AI from the Food tab (desktop)* is **2 clicks** (`Search` or `Quick` → `Ask AI`), not `1` (line 203), because `Ask AI` is gated by `tab === 'search'` (`AddFoodPage.tsx:860`) or inside `Quick`.
     - *Ask AI from Today* via `Log food` (`tab=recent`) is still **3 taps**, not 2 (line 202's `"also Log food → Ask AI"` is wrong).
     - §4 line 258 internally contradicts lines 53–54 & 199–201: says `"scan from the diary 3 → 1"` (was `2`, not `3`), `"quick add … / 1 (desktop Quick tab in the pane)"` (needs Quick tab + Add = `2`, not `1`), and `"adds Ask AI beside Scan and Quick add in the Search tab"` (Ask AI is beside Scan only; Quick is a tab). Also `204f20b` IS pushed (line 203 says `"not pushed yet"`).
   - **Q3F-3b (`f76b772`), Q3F-3c (`2bbb516`), Q3F-1s (`b66655e`) omitted from §4:**
     - `Q3-3-7` (routines say Start with guard while workout active) was built in **Q3F-3b** (`0e1c045`), not Q3F-3d (which merged Q3F-3b).
     - `Q3-3-13` (Recent PRs on phones) is on **`/progress`** (`CalendarCard.tsx`, fixed by **Q3F-3c** `2bbb516`), NOT on the Train hub (P5 line 422 misattributes `Q3-3-13` to the Train hub).
   - **Q3F-3a (`b6d6905`):** §3 line 213 lists `history-exercise-in-workout` as `1 / 1` on `42f749b` even though phone has no history in the logger (`none on phone` in Summary line 60, `phone 4 → 1` in §4 line 259).

4. **Spec bugs in `e2e/visual/nav.visual.ts` (Minor):**
   - `nav.visual.ts:375`: `tabBar: navs.some((n) => /tab/i.test(n) || n === 'Main navigation')` is **always `false`** because `MobileTabBar` (`Shell.tsx:455`) uses `aria-label="Bottom navigation"`.
   - `nav.visual.ts:335`: `looksBack` regex matches non-back controls starting with `"Back"` (e.g., `"Back"` pose filter on `/body/photos`, `"Back Flyes - With Bands"` on `/train/exercises`).
   - `/account/$flow` is missing from `ROUTES` (`nav.visual.ts:251-291`) and §2.2.
   - Library editor (`EditorShell.tsx:31-45`) puts `Back` visually at top-left before `<h2>`; `readScreen()` reported `"after h1"` only because `<h1>Food library</h1>` has `max-lg:sr-only` (`LibraryPage.tsx:101`).

### Step 3 verification summary (390×844, `iphone-webkit`)

- **3a (No-back-link list):** Verified missing on `/body` (`BodyPage.tsx:154-173`, `.shots/NAV-1-check/3a-body.png`), `/targets` (`TargetsPage.tsx:61`, `3a-targets.png`), `/check-in` (`CheckInPage.tsx:277-283`, `3a-check-in.png`), `/settings` (`SettingsHost.tsx:124,138`, `3a-settings.png`), and `/food/library/{foods,recipes,meals}` (`LibraryPage.tsx:99-102`, `3a-library-{foods,recipes,meals}.png`). **Wrongly listed:** `/settings/$section` HAS `< Settings` (`SettingsHost.tsx:71-77`, `3a-settings-general.png`).
- **3b (Food tab first screen at 390×844):** **VERIFIED** (`DiaryPage.tsx:332-482`, `.shots/NAV-1-check/3b-food-first-screen.png`). Bottom tab bar top is `y=787`; last visible toolbar row (`Micronutrients`/`Select`) is `y=733–777`; first add control (`Add food to Breakfast`) is at `y=797–841`, completely below the tab bar.
- **3c (Fixed-parent Back & tab highlight):** **ALL VERIFIED:**
  - Past workout from Train → Back href `/train/history` (`WorkoutLoggerPage.tsx:1472`), lands on `/train/history` (`3c-past-workout-from-train-{before,after}-back.png`).
  - Active logger from Today → Back href `/train` (`WorkoutLoggerPage.tsx:1472`), lands on `/train` (`3c-logger-from-today-{before,after}-back.png`).
  - Back lands at top of long lists (`Shell.tsx:536` `window.scrollTo({ top: 0 })`): `/train/history` (`scrollHeight=4033`, `scrollY: 1200 → 0`, `3c-history-after-back-top.png`) and `/train/exercises` (`scrollHeight=4846`, `scrollY: 1200 → 0`).
  - Weekly check-in opened from Today highlights `More` (`morePaths.ts:15`, `Shell.tsx:460-463`, `3c-checkin-from-today-more-tab.png`).

### Step 2 partial recount (`iphone-webkit` 390×844 completed; `desktop-chromium` pending)

| Job | Report (390) | Check (390, `iphone-webkit`) | Match? |
|---|---|---|---|
| Log a set, workout running, from Today | 2 | **2** (bar y=727 → Set 1 y=591) | Match |
| Log a set, workout running, from Food | 2 | **2** (bar y=727 → Set 1 y=591) | Match |
| Start today's planned workout from Today | 1 (Summary) / 1 + scroll (§3 card) | **1** via Quick action (y=223, no scroll); **1 + 1 scroll** via Today card (y=1415) | Clarify path |
| Log a recent food from the Food tab | 3 + scroll | **3 + 1 scroll** (+ Breakfast y=797 → Recent → +) | Match |
| Quick add calories from the Food tab | 3 + scroll (+ typing in §3) | **3 + 1 typing + 1 scroll** (+ Breakfast y=797 → Quick → 350 → Add) | Match (Summary omits "+ typing") |
| Scan a barcode from the Food tab | 2 + scroll | **2 + 1 scroll** (+ Breakfast y=797 → Scan) | Match |
| Exercise records from Today | 3 + typing (+ scroll on phone) | **3 + 1 typing** to open page; PR heading at y=1100 (`onScreen=false`, needs scroll) | Match |
| Exercise history from a past workout | 3 + typing | **3 + 1 typing** via Train → Exercises → search → row *(re-check `"Full history"` link found in DOM after restart)* | Pending DOM check |
| Back into a running workout from Train | 1 (card or bar) | **1** via card (y=156, no scroll) and **1** via bar (y=727, no scroll) | Match |
