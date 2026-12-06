VERDICT: FIX NEEDED

# S2-review: independent review of B5b, B6b, B7b and docs/notes/S2.md

Reviewer: Claude Opus (a different model family from the drafter). Reviewed 2026-12-06 against `specs-s2` head `ac05121`.
Read-only review. The only file written is this one.

Summary: the three specs follow the B5a/B6a structure, apply most coordinator decisions correctly and cite real core
APIs. They are not yet implementable without guessing. The biggest problems:
- One label contradicts core: B7b's "Starter".
- Several cross-task contracts are wrong or vague: B7a's onboarding slot, B7a's TDEE and trend exports, B5a's seam files.
- Two derived caches go stale after a catalog load.
- One user-visible copy table is incomplete.
- One E2E path cannot run: the camera on WebKit.
- B5b and B6b are each too large for one session.

Counts: 0 blocker, 13 major, 11 minor, 4 nit.

Notation: "Replace" quotes the current spec text (shortened with … where long) and gives the exact replacement.

---

## 1. Issues (most severe first)

### 1. MAJOR: B7b invents a "Starter" level that core never returns (B7b.md:76-78)
- **What is wrong:** the spec's level bands disagree with core `strengthLevel()`, so the implementer must pick one.
- **Spec text:** "from core `strengthLevel` (`0–99` Starter, `100–199` Beginner, `200–299` Novice, …)".
- **Core code:** `b1b-domain-math/packages/core/src/training/strength-score.ts:112-120` returns
  `levels[max(0, min(4, floor(score/100) - 1))]` from `'beginner' | 'novice' | 'intermediate' | 'advanced' | 'elite'`.
  So 0–199 is `'beginner'`, and nothing ever returns "Starter".
- **The design disagrees as well:** `docs/design/screens/progress.md:68` says "`Untrained 0–99`, `Novice 100–199`,
  `Beginner 200–299`". `science.md:353` lists only the five levels.
- **Replace** B7b.md:76-78 "show `<round(overall)> · <Level>` from core `strengthLevel` (`0–99` Starter, … `Beginner`
  before `Novice`)." with:
  > show `<round(overall)> · <Level>` where `<Level>` is the label for core `strengthLevel(overall)` (`beginner` →
  > "Beginner", `novice` → "Novice", `intermediate` → "Intermediate", `advanced` → "Advanced", `elite` → "Elite").
  > Never compute bands in the UI. The explanation table lists core's bands: Beginner 0–199, Novice 200–299,
  > Intermediate 300–399, Advanced 400–499, Elite 500–600.
- **Also fix the test:** B7b.md:136-137 "`5/5` `Beginner..Elite`" must assert that a 5/5 score of 50 shows "Beginner".
- See also Decision 7 below.

### 2. MAJOR: B6b ignores B7a's onboarding program-step slot (B6b.md:99-100)
- **What is wrong:** B6b assumes B7a builds the program step. B7a does not; it leaves a slot for B6b to fill.
- **Spec text:** "Support `programs` created by B7a's `ON-3` onboarding and export `instantiateProgramTemplate`".
- **What B7a actually says** (S1 draft):
  - `specs-s1/docs/task-specs/B7a.md:98-100`: "`program` (ON-3, Should): hidden. … B7a ships the step slot (an
    `onboardingSteps` entry point exported from `features/onboarding/index.ts` that B6b can fill) and hides it while
    empty."
  - `specs-s1/docs/notes/S1.md:124-125`: "Fill B7a's onboarding `program` step slot (exported from
    `features/onboarding/index.ts`); the step appears once a program list exists."
- **Effect:** as written, nobody builds ON-3.
- **Replace** B6b.md:99-100 with:
  > Fill B7a's onboarding `program` step: register a step component for `program` through the `onboardingSteps` entry
  > point exported from `features/onboarding/index.ts`, using the registration shape B7a documents in
  > `docs/notes/B7a.md`. The step lists the five `PROGRAM_TEMPLATES` with D1's `screens/onboarding.md` Route 2
  > "program" copy, plus "Skip for now". Choosing one calls `instantiateProgramTemplate(template, { startDay: today })`,
  > which writes routines and program in one `putMany` and activates the program. That happens when the onboarding
  > summary is saved, in B7a's transaction if B7a's slot API offers it, otherwise immediately after it. Export
  > `instantiateProgramTemplate` from `features/training/index.ts`.
- **Also:**
  - Add to Allowed paths: "a one-line registration in `apps/web/src/features/onboarding/index.ts` (or the file B7a's
    note names for slot registration)".
  - Add to Tests: "E2E: onboarding `program` step visible, choose `fullBody3`, `/train` shows Up next".

### 3. MAJOR: B7b's B7a and TDEE contracts are conditional or wrong (B7b.md:43-44, 114-116; S2.md:184-189)
Three separate problems:
- **No getter exists.** B7b says "B7a: `weightTrend` hook/getter" and S2.md:184 names `useWeightTrend` /
  `getWeightTrend`. B7a exports only `useWeightTrend()` (B7a.md:177, 239). There is no `getWeightTrend`.
  `strengthHistory`'s compute is not a React context, so it cannot call a hook.
- **Excluded weigh-ins are not mentioned.** B7a writes `bodyMetrics.excludeFromTrend` (B7a.md:171, 173-174). B7b's
  fallback "core `weightTrend`" never says to drop excluded rows, so B7b's trend would differ from `/body`.
- **No TDEE export exists.** "reading B7a's TDEE export … if present" is a conditional on something absent. B7a
  exports `useNumbersLight`, `LowIntakeCard`, `useWeightTrend`, `userFloorKcal`, `buildCheckInInput` and the
  onboarding slot (B7a.md:238-241). The `'tdee'` derived cache belongs to B7c (`specs-s1/docs/task-specs/B7c.md:45-46`,
  ARCH:604), and B7c runs in parallel with B7b.

**Replace** B7b.md:43-44 with:
> `apps/web/src/features/body/index.ts` (B7a: `useWeightTrend()` for React reads). Non-React computes (the
> `strengthHistory` derived cache) read `bodyMetrics` rows of `kind: 'weight'` through `db/`. They drop rows with
> `excludeFromTrend: true` and tombstones exactly as B7a does, then call core `weightTrend`. Read Numbers-light with
> B7a's `useNumbersLight()` from `features/targets/index.ts`.

**Replace** B7b.md:114-116 "reading B7a's TDEE export … derived key (`Decision (drafter):` …)" with:
> computed by a pure, uncached function `features/progress/nutrition/adaptiveExpenditure.ts` that calls core
> `adaptiveTdee` with the inputs of ARCHITECTURE §6's `tdee` row (`nutritionDaily`, trend weight with
> `excludeFromTrend` honoured, `checkIns`, `targets`, `settings`). It registers no `'tdee'` derived key, because B7c
> owns it. Follow-up recorded in `docs/notes/B7b.md`: after B7b and B7c both merge, switch the card to B7c's exported
> `tdee` reader.

### 4. MAJOR: `strengthHistory` and `weeklyVolume` go stale after a catalog load (B7b.md:60-68)
- **Spec text:** `inputTables: ['sets', 'workouts', 'settings', 'bodyMetrics', 'exercisePrefs']` and
  `['sets', 'workouts', 'customExercises', 'settings']`.
- **Why that is not enough:** the Strength Score mapping (anchor, `kx`) and every catalog exercise's muscles come from
  the local-only `catalogExercises` store (ARCH §11). On first launch or after an import, the catalog can finish
  loading after the first compute. The cache would then hold `mapping: null` scores and empty muscle shares until the
  next set write.
- `getDerived` invalidates only on `calcVersion` or input `meta.tableVersions` (ARCH:591-592, B4a.md:66-68).
- **Fix:** add `'catalogExercises'` to both `inputTables`, and state the assumption.
- **Replace** the two `inputTables` lists with:
  > `inputTables: ['sets', 'workouts', 'settings', 'bodyMetrics', 'exercisePrefs', 'customExercises',
  > 'catalogExercises']`
  >
  > `inputTables: ['sets', 'workouts', 'customExercises', 'catalogExercises', 'settings']`
- **Then add:**
  > B4a's catalog loader bumps `meta.tableVersions.catalogExercises` when it writes the catalog. If it does not, fold
  > `meta.catalog.version` into the `calcVersion` string and say so in your note.
- **Also add** to Tests: "integration: compute before catalog load returns 0 scored groups; after the fixture catalog
  loads, `getDerived` recomputes without any set write".
- The same gap exists in ARCH §6 for `exerciseStats` (B6a) and `strengthHistory`: A1x follow-up.

### 5. MAJOR: `strengthHistory` per-week evaluation is underspecified (B7b.md:62-64)
- **Spec text:** "evaluate core `strengthScore` at each week-end date from the first scored workout week through
  `today` using that week's EWMA trend bodyweight".
- **What is missing:**
  - It never says to pass only sets on or before that week-end. Core uses `diffDays(set.day, today)`, and future sets
    give a negative age.
  - It does not define the week-end.
  - It does not say what to do when there is no trend weight for that week.
  - There is no budget for "all" ranges.
- **Append** after "`settings.profile.equationSex`":
  > For each week ending on the day before the next `settings.training.weekStart` (the last point is `today`), pass
  > only sets with `day ≤ weekEnd` and `day > weekEnd − 180` (the decay window), `today: weekEnd`, and `bodyweightKg`
  > set to the trend weight on or before `weekEnd`. When there is none, the week's point is `null`, drawn as a gap, and
  > the table shows "No weigh-in yet". Compute in one pass with a sliding 180-day window, so 5 years of history
  > (≈ 260 weeks, 50,000 sets) stays inside ARCHITECTURE §16's idle-compute budget. Add a unit test with that
  > fixture size.

### 6. MAJOR: B5b Allowed paths do not name B5a's files (B5b.md:10-11, 210-212)
- **Spec text:** "`apps/web/src/features/nutrition/**` (owns `scan/`, `library/`, `off/`; additive hooks in B5a's
  `routes.tsx`, `index.ts`, add-food/diary triggers, Serving Selector Sheet and Entry Edit Sheet)".
- **Why that fails the contract:** the task requires naming exactly which B5a files B5b may touch. `**` hands B5b the
  whole of B5a's area.
- **Facts:**
  - B5a reserves only `scan/` and `library/` (B5a.md:10).
  - B5a says how B5b extends the route tree in its note (B5a.md:42).
  - B5a exports the serving picker and add-food row (B5a.md:113-114).
- **Replace** the first Allowed-paths bullet with:
  > - New files in `apps/web/src/features/nutrition/scan/`, `library/` and `off/` (`off/` is new: B5a did not reserve
  >   it but does not use it).
  > - Small additive edits, each listed in your note with the reason, only to: `features/nutrition/routes.tsx` (the
  >   seam B5a's note describes), `features/nutrition/index.ts` (contributions and exports), the add-food screen's
  >   entry-point list (the Scan button and the "Search Open Food Facts" row), and B5a's serving-picker and entry-edit
  >   components, via the props or slot B5a's note documents (the "Check label" badge and "Fix → save as my food"
  >   action).
  > - Anything else in `features/nutrition/` needs a coordinator decision first.

### 7. MAJOR: the worker import rule blocks both workers unless B4a is amended (B5b.md:56-62, 213-214; ARCH §2.1)
- **Why it blocks:** ARCH §2.1 lets `apps/web/src/workers/**` import only `lib`, `core/*`, `db/read/*` and
  `db/keys.ts`, and B4a D13 lints exactly that.
  - `barcode.worker.ts` imports `zxing-wasm/reader`, `comlink` and a `?url` wasm asset.
  - `search.worker.ts` (B5a) imports `minisearch`.
- **What exists today:** no worker-specific lint block yet; specs-s2 `eslint.config.js` has only the generic web rules.
- **B5b side:** with S2's B4a amendment (Accept, table §3) B5b needs no change. Without it, B5b and B5a fail lint.
- **Add** to B5b Read:
  > ARCH §2.1 worker import rule as amended in B4a D13 (npm packages and `?url` assets allowed in `workers/**`).

### 8. MAJOR: B5b's E2E cannot drive a camera on WebKit (B5b.md:202-207)
- **Spec text:** "**E2E (Playwright … Chromium + both WebKit projects):** `FD-3` shard hit, …".
- **Why it cannot run:** Playwright WebKit has no fake camera. Chromium needs `--use-fake-device-for-media-stream`
  and `--use-file-for-fake-video-capture` (a `.y4m` file). The spec does not say how a scan is triggered.
- **Replace** the FD-3 clause with:
  > `FD-3` on every project through the scanner's **Enter barcode manually** path (shard hit, 404 → consent dialog →
  > prefilled custom food with 0 OFF requests before consent, consented OFF hit then cached offline,
  > restricted-circulation calm card). On Chromium only, also run a real decode: launch with
  > `--use-fake-device-for-media-stream --use-file-for-fake-video-capture=e2e/fixtures/nutrition/ean13.y4m`. The
  > fixture is generated at test setup with `zxing-wasm/writer` and committed only as a script, not a binary. WebKit
  > camera decode is manual on a real iPhone (K5); record it in your note.
- **Add** to Unit:
  > `barcode.worker` decodes generated EAN-13, UPC-A, UPC-E, EAN-8 and ITF-14 images (`zxing-wasm/writer` → `ImageData`)
  > to the expected `{ format, gtin14 }`; a QR code image returns no result; a blank frame returns no result in < 50 ms
  > (no throw).

### 9. MAJOR: B6b's scheme reason codes have no copy (B6b.md:134)
- **Spec text:** "`'deload'` / `'wave531'` / `'gzclpStage'` → scheme-specific calm summary".
- **Why it matters:** the coordinator made the copy map binding, and an implementer would invent these strings.
- **Constraint on the copy:** `Suggestion` stores only `load`, `reps` and `reason` (`b1-core-schemas/.../workouts.ts:32-41`),
  so copy can use only those placeholders.
- **Facts on which codes exist:** B1b's `progression` emits exactly `reset`, `targetRpe`, `repeat`, `increaseLoad`,
  `capped` and `increaseReps` (`progression.ts:198-253`). The other three are B6b's own and fit
  `^[a-z][A-Za-z0-9]{0,31}$`.
- **Replace** line 134 with:
  > - `'deload'` → `"Deload week — lighter target to recover: {load} × {reps}"`
  > - `'wave531'` → `"5/3/1 set from your training max: {load} × {reps}"`
  > - `'gzclpStage'` → `"GZCLP stage target: {load} × {reps}"`
  > - B6b's scheme code (`progression/schemes.ts`) is the only writer of these three codes. Add all nine strings to the
  >   copy list in `docs/notes/B6b.md` for content.md (A1x).
- **Also define** in the same bullet list:
  - `{delta}` = suggestion load − last session's top working load, formatted with `lib/format.ts`.
  - `{rpe}` = the slot's `progression.targetRpe`.

### 10. MAJOR: B6b's weekday schedule does not say which routine is "Up next" (B6b.md:109-110)
- **Spec text:** "On `weekdays`, `programDayIndex` counts scheduled weekdays from `startDay` through `today`".
- **What is missing:** the routine-for-index rule, non-scheduled days, and how skips interact.
- **Replace** with:
  > On `weekdays`, `programDayIndex` = the number of scheduled weekdays in `[startDay, D)`, where `D` is the day the
  > workout is for, and the routine is `routineIds[programDayIndex % routineIds.length]`. On a scheduled day, Up next
  > is today's routine. On a non-scheduled day, Up next shows the next scheduled day's routine with its weekday ("Up
  > next · Thu"). Starting it early stamps that day's index. A day in `skippedDays` keeps its index (weekday programs
  > follow the calendar), and Up next moves to the next scheduled day. All days are local days from `lib/dates.ts`.
- **Add** unit tests for: start on a non-scheduled day; a skipped scheduled day; DST week; `startDay` in the future
  (Up next shows "Starts <date>").

### 11. MAJOR: B6b Allowed paths leave out the Today card it must change (B6b.md:114-115, 177-180)
- **The conflict:** D4 says "upgrade Today's `"training"` card + `Start workout` quick action", and B6a.md:212 says
  "B6b turns it into Up next". Allowed paths list only `routes.tsx`, `hub/sections.ts`, `logger/prefill.ts`, "logger
  banner/readiness/finish seams", "`settings/` `readinessPrompt` switch" and `index.ts`.
- **Also:** `progression/` and `share/` are new folders B6a did not reserve. B6a.md:260 does not forbid them to B6a,
  so B6b must not overwrite anything there.
- **Replace** the Allowed-paths bullet with:
  > - New files in `features/training/routines/`, `programs/`, `progression/` and `share/` (if B6a created any file in
  >   `progression/` or `share/`, edit it only additively).
  > - Small additive edits, each listed in your note, to: `features/training/routes.tsx`, `hub/sections.ts`,
  >   `logger/prefill.ts` (body replaced as B6a.md:93-95 allows), B6a's Today `training` card component and `Start
  >   workout` quick-action entry in `features/training/index.ts`, B6a's Finish summary component (the "Update routine
  >   template" and "Share summary card" actions), B6a's workout-start flow (the readiness sheet), B6a's logger banner
  >   area (the reason line and deload banner), and the file rendering B6a's `training` settings section (one `Switch`).
  > - The onboarding slot registration (issue 2).

### 12. MAJOR: `gPerMl` hinges on a guess and an untyped field (B5b.md:149-151)
- **Spec text:** "(`Decision (drafter):` persist `gPerMl` on `customFoods` when set and add a pure cross-unit helper in
  `packages/core/src/nutrition/` if B5a didn't)".
- **Facts:**
  - B5a already shows ml "only when the food has `gPerMl`" (B5a.md:84-85), so B5a owns the conversion.
  - `customFoodShape` has no `gPerMl` (`b1-core-schemas/.../customFoods.ts:15-27,51`). The coordinator decision
    ("custom foods may set gPerMl") needs a typed field.
- **Replace** with:
  > Custom foods store optional `gPerMl` (> 0, or `null`). The coordinator adds
  > `gPerMl: z.number().positive().nullable()` with default `null` to B1's `customFoodShape` before B5a starts (see
  > table §3). Unit conversion is B5a's serving-picker logic (B5a.md:84-85). B5b writes the field and adds no core
  > helper. If B5a's merged code lacks ml ↔ g conversion, stop and ask the coordinator.

### 13. MAJOR: B5b and B6b are each larger than one session
- **B5b** covers ten deliverables: a camera UI, a wasm worker, three-tier lookup, OFF product fetch and consent, OFF
  name search, plausibility, custom foods, recipes, saved meals and the library shell, plus a 30-item E2E list. That
  is roughly twice B5a's scope.
- **B6b** covers a routine editor with a size guard, five program templates (531 waves and GZCLP stages each need their
  own state machines), the schedule, a progression copy map, readiness, deloads, template updates, a share card and
  now the onboarding step.
- **Proposed split** (each part keeps the same header models and depends lines):
  - **B5b-1, "Scan and Open Food Facts":** B5b D1 (the scan route only), D2–D6, plus the quick action from D10.
    Paths: `scan/`, `off/`, `barcode.worker.ts`, the `foodCache` part of `search.worker.ts`, and new
    `packages/core/src/nutrition/barcode.ts`.
  - **B5b-2, "Food library":** D1 (the library routes), D7–D10 (minus the quick action). Paths: `library/`, the
    archived-skip part of `search.worker.ts`. Depends on B5b-1 only for the "Fix → save as my food" hand-off.
    Otherwise it can run in parallel, with D5's fix action owned by B5b-2.
  - **B6b-1, "Routines, programs, schedule":** D1–D4, the D5 copy map and prefill, and the onboarding step.
  - **B6b-2, "Readiness, deloads, template update, share card":** D6–D7. Depends on B6b-1.
- **B7b** fits one session as written.

### 14. MINOR: the B5b OFF product code and cache key are ambiguous (B5b.md:111, 118)
- **Spec text:** "`/api/v2/product/${encodeURIComponent(code)}.json`" and "Cache in `foodCache` (`off:<digits>`)".
- **Replace** with:
  > `code` = `gtin14.slice(1)` when it starts with `0` (the 13-digit EAN form OFF stores for UPC-A and EAN-13),
  > otherwise the full `gtin14`. Fetch with `credentials: 'omit'`, `referrerPolicy: 'no-referrer'`, `cache: 'no-store'`.
  > Send nothing but the code. Cache as `foodCache` key `off:<gtin14>`, with `gtin14` set, so B4a's "get by GTIN" finds
  > it from any scan format. On `TypeError` (CORS refusal, the K4 risk) show the offline/failure copy. The ADR-0006
  > Worker proxy is out of scope (no deploys).

### 15. MINOR: the OFF search request and response are elided (B5b.md:137-138)
- **Spec text:** "`https://search.openfoodfacts.org/search?q=…&page_size=20&fields=…`".
- **Replace** with:
  > `GET https://search.openfoodfacts.org/search?q=<encodeURIComponent(query)>&page_size=20&fields=code,product_name,brands,nutriments,serving_size,serving_quantity,nutrition_data_per`,
  > validated with a Zod schema for `{ hits: Array<{ code, product_name?, brands?, nutriments?, … }>, count? }`. Verify
  > the shape against the live API once and record it in your note. Items go through D4's mapping.
  > - The throttle is one shared limiter, at most one OFF request (product or search) per 6,000 ms per tab
  >   (ADR-0006:72).
  > - A blocked search shows "Searching again in a moment" and runs when the window opens; it is never dropped silently.

### 16. MINOR: the B5b quick action cannot use a static `to` for today (B5b.md:188)
- **Why:** U1's `QuickActionContribution` has `to?: string` and `run?: (ctx: ActionContext) => …`, with
  `ctx.navigate(to)` (`u1-shell/apps/web/src/app/contributions.ts:24-46`). `'/food/<today>/scan'` is not a static string.
- **Replace** with:
  > `Scan barcode` quick action using `run: ({ navigate }) => navigate(\`/food/${today()}/scan\`)` with `today()` from
  > `lib/dates.ts`.

### 17. MINOR: the B5b worker frame path and load failure are not stated (B5b.md:56-66, 86)
- **Add** to D2:
  > The main thread crops with `createImageBitmap(video, sx, sy, sw, sh)` and transfers the bitmap. The worker draws it
  > on an `OffscreenCanvas(sw, sh)` 2D context, then calls `getImageData` and `readBarcodes`. If `OffscreenCanvas` 2D is
  > missing (unverified on iOS 16.4–17), the main thread sends `ImageData` from a hidden canvas instead.
  >
  > If `prepareZXingModule` rejects (offline before precache, or a CSP violation), the scanner shows food.md's
  > "Scanner unavailable" state with **Enter barcode manually** focused, and never retries in a loop.
  >
  > Call `prepareZXingModule({ overrides: { locateFile: () => wasmUrl }, fireImmediately: true })` with `wasmUrl` from
  > `zxing-wasm/reader/zxing_reader.wasm?url`. That file is 946 KB, inside the precache because the vite glob includes
  > `wasm`.

### 18. MINOR: the B6b size-guard test hard-codes a byte figure (B6b.md:162-163)
- **Spec text:** "30 slots × 200-char notes passes at 6 sets/slot and blocks at 7 sets/slot `40,999 B > 40,960 B`".
- **Why:** the drafter could not have measured this, and serialization details will move it.
- **Replace** with:
  > The test builds the worst-case snapshot with the production helper, finds the largest sets-per-slot `n` that
  > passes for 30 slots with 500-character slot notes, and asserts that `n` passes and `n + 1` is blocked with the
  > 40 KB copy. A second case asserts 40 slots × 2 sets pass (K17).

### 19. MINOR: B6b share-card contents are not defined (B6b.md:156-158)
- **Append:**
  > The card draws, as plain text via `fillText` (never HTML), truncated with "…" to fit:
  > - workout name, local date, duration;
  > - up to 8 exercise names, each with set count and best set (`load × reps` in the user's units);
  > - total working sets;
  > - PR count with a 🏆-free text label "PRs".
  >
  > Never notes, body weight, kcal or readiness. Font stack `600 48px system-ui, -apple-system, "Segoe UI", sans-serif`.
  > Colours come from the active theme tokens read with `getComputedStyle`. The download fallback uses
  > `URL.createObjectURL(blob)` then `revokeObjectURL` after the click. `navigator.canShare({ files })` on iOS Safari
  > and Windows Chrome is unverified, so the fallback must be tested by stubbing `canShare` to `false`.

### 20. MINOR: B6b deload cadence is limited to `4 | 5 | 6` without a source (B6b.md:97)
- **The gap:** the schema allows `1..52` (`programs.ts:38`), and this UI restriction is a product choice not marked
  as one.
- **Replace** "`null` or `4 | 5 | 6`" with:
  > `null` or `4 | 5 | 6` (Decision (drafter): science.md deload cadence; records synced from elsewhere with other
  > values display as "Every N weeks" and are kept)

### 21. MINOR: freshness-reset eviction and Undo are underspecified (B7b.md:104-106)
- **The gap:** there are 17 muscles (`common.ts:461-478`), so the 64-key cap is reached only by unknown slugs from
  newer clients. Eviction must not drop a known muscle's reset first, and Undo must be exact.
- **Replace** "(`64`, evicting the oldest timestamp if full)" with:
  > (`64`; if full, evict the oldest key that is not in `MUSCLES`, otherwise the oldest timestamp). Undo writes back
  > the exact previous map. Note K15: concurrent resets on two devices can lose one.

### 22. MINOR: some coordinator decisions are not traced to the specs (B5b.md:68-75, B6b.md:142)
- B5b D2 should state the coordinator's GTIN rule: "an ambiguous 8-digit code is tried as UPC-E first (B2
  `normalizeGtin(code, 'upc_e')`), then EAN-8". It currently relies on B2 behaviour without naming the order.
  B2's signature is `normalizeGtin(code: string, format?: BarcodeFormat)` (`b2-data-pipeline/.../gtin.ts:111`).
- B6b D6 should say the readiness `Switch` is added to B6a's `training` section (B6a.md:217-218, "B6b adds the
  readiness toggle"), with copy from `screens/account-settings-data.md` Route 1 §3.

### 23. MINOR: new user-visible strings have no home
- **The gap:** all three specs inline new copy, but `docs/design/content.md` is not in their Allowed paths.
- **Add** to each spec's Tests or closing line:
  > List every new user-visible string in `docs/notes/<task>.md` under "Copy for content.md" so A1x can fold it in;
  > keep the strings in one `copy.ts` per feature folder.

### 24. MINOR: B6b E2E names a "Skip today" button that does not exist (B6b.md:111 vs 173)
- **The mismatch:** D4 names the action **`Skip day`**, and the E2E says "`Skip today` + Undo". Pick one. D1's
  train.md is the source; it was not verified which.

### 25. NIT: ARCH §12 names the deprecated zxing API
ARCH §12 names `setZXingModuleOverrides`, while B5b correctly uses `prepareZXingModule`. In zxing-wasm 3.1.8 the
former is deprecated. This is an A1x follow-up only.

### 26. NIT: ARCH §4.9 and §6 still carry old caps and inputs
ARCH §4.9 still says recipes ≤ 100 and saved meals ≤ 50. food.md:258 and 263 still say "up to 50 items" for saved
meals. A1x follow-up; S2 §6 already lists it.

### 27. NIT: B7b reads Numbers-light without B7a's hook (B7b.md:129)
B7b reads `numbersLight` without naming B7a's `useNumbersLight()`. Covered by issue 3's replacement text.

### 28. NIT: TASKS.md wording for B5b (coordinator-owned file)
TASKS.md's B5b row says "Food search worker", but `search.worker.ts` is B5a's (B5a.md:95-96). B5b only adds
archived-skip and `foodCache` updates. Coordinator wording only.

---

## 2. Decision (drafter) items (S2.md §3)

| # | Item | Call | Reason / exact change |
|---|---|---|---|
| 1 | Restricted-circulation prefixes (B2's dropped prefixes + RCN-8 `^000000[02]` + coupons `^09[89]`), checked after Tier 1 | **Accept** | Matches the coordinator's "own calm message" rule. Checking after Tier 1 keeps user-saved store items working. Optional: also treat UPC-A number system 9 (`^009`) as a coupon. |
| 2 | Energy > 902 kcal/100 g also sets `checkLabel` | **Accept** | Pure fat is ~900 kcal/100 g. Implement it in B5b's own `nutrition/barcode.ts` or the plausibility wrapper, not by editing B1b's `foodLabelPlausibility`. |
| 3 | "Fix → save as my food" from an existing entry writes the custom food and rewrites the entry snapshot in one `putMany` with Undo | **Accept** | Uses the `g:nutrition` write group. Undo restores both records. |
| 4 | Persist `customFoods.gPerMl`; add a core cross-unit helper "if B5a didn't" | **Adjust** | Remove "if B5a didn't" (B5a.md:84-85 owns conversion). The coordinator amends B1 `customFoods.ts` with `gPerMl: z.number().positive().nullable()`, default `null` (issue 12). |
| 5 | Template exercise IDs only from the fixture selection (`select.json`) | **Accept** | `select.json` has `exerciseIds` and `exercises.json` is the built fixture (68 exercises). `fx:Barbell_Shoulder_Press` exists, `fx:Standing_Military_Press` does not (verified). The test (B6b.md:163) checks `exercises.json`, which is equivalent. |
| 6 | `skippedDays`, `rotationCursor`, `deloadDismissedUntil`, 531/GZCLP state in synced `programs.schemeState` | **Accept with note** | `schemeState` is `z.looseObject({})` (`programs.ts:42`) and avoids touching U1's `DeviceKey`. It is one merge unit, so concurrent edits on two devices lose one (same class as K15). Add that to the B6b note for KNOWN_ISSUES. B6b.md:146 "/ session state" must go: schemeState only. |
| 7 | Level order Beginner before Novice | **Adjust** | The order is right, but "0–99 Starter" is invented (issue 1). Use `strengthLevel()` labels only (0–199 Beginner). A1x: progress.md:68 must drop "Untrained 0–99" and swap Novice/Beginner, unless the coordinator wants an `untrained` level added to B1b (a core change, not B7b's). |
| 8 | B7b reads B7a's TDEE export if present, else computes directly | **Adjust** | B7a exports none (B7a.md:238-241), and B7c owns `'tdee'` (B7c.md:45). Make it deterministic: an uncached core `adaptiveTdee` call from ARCH §6's inputs, with a follow-up to adopt B7c's reader (issue 3). |

## 3. Proposed amendments (S2.md §5–6)

| Amendment | Call | Reason / exact change |
|---|---|---|
| B4a D4: `foodCache` writes bump `tableVersions.foodCache` and post `{type:'tables', tables:['foodCache']}` | **Accept** | B4a's write path already posts tables (B4a.md:40). This makes the helper explicit so `search.worker` can update incrementally. B4a is not dispatched yet, so it is feasible. |
| B4a D13: worker lint allows npm packages (`comlink`, `minisearch`, `hash-wasm`, `zxing-wasm`) and `?url` wasm imports | **Accept** | Needed by B5a's and B5b's workers (issue 7). Exact text: "`no-restricted-imports` for `apps/web/src/workers/**` forbids `apps/web/src/**` except `lib/**`, `db/read/**` and `db/keys.ts`, plus `@castiron/core/*`; installed npm packages and `?url` asset imports are allowed." Also amend ARCH §2.1 (A1x). |
| B6a D13: export a pure record-to-`ScoredSet[]` mapper | **Accept, sharpen** | B7b needs a non-React function. Exact signature: `toScoredSets(sets: readonly SetRecord[], ctx: { exercises: ReadonlyMap<ExerciseId, ExerciseInfo>; prefs: ReadonlyMap<ExerciseId, ExercisePref>; bodyweightKgOn: (day: Day) => number \| null }): ScoredSet[]`, exported from `features/training/index.ts`. Here `ExerciseInfo` carries `anchor`, `kx`, `bodyweightFraction` and equipment. |
| B6a D20: "Save as new routine" uses the same worst-case snapshot check (32-character reason on every slot) | **Accept** | Same record, same limit. Better: B6a exports `worstCaseWorkoutBytes(routineDraft)` and B6b reuses it, so only one implementation exists. |
| B5a D7: optional `dayStatus.note` | **Defer to coordinator** | PRD §5 lists day notes as Should, but no NU story or food.md route specifies it. Adding it is a product decision. If accepted, the text is fine; add a copy key and a max of `NOTE_MAX`. |
| A1x: ARCH §4.9 caps (recipes 50, saved meals 30, `programDayIndex` ≤ 100,000, reason ≤ 32, `readinessPrompt`, `freshnessResets` ≤ 64) | **Accept** | Verified in B1: `recipes.ts:11`, `savedMeals.ts:11`, `workouts.ts:25,32`, `settings.ts:37,105`. Also add `PlannedSet.distance` (`slots.ts:72`) to §4.9. |
| A1x: ARCH §6 add `settings` to `weeklyVolume` inputs | **Accept, extend** | Also add `catalogExercises` to `weeklyVolume`, `strengthHistory` and `exerciseStats` (issue 4). |
| A1x: food.md Routes 6–7 caps (over 100 → 50, 50 → 30) | **Accept** | food.md:258 and 263 verified. |
| A1x: progress.md Route 2 level table | **Adjust** | Use Beginner 0–199, Novice 200–299, Intermediate 300–399, Advanced 400–499, Elite 500–600 (matches core). No "Starter" and no "Untrained". |
| (missing) A1x: ARCH §12 `setZXingModuleOverrides` → `prepareZXingModule` | **Add** | Issue 25. |

## 4. B7a interfaces S2 relies on (checked against `specs-s1/docs/task-specs/B7a.md`, head 301fe9f)

| Interface used by S2 | Where in S2 | B7a draft line | Status |
|---|---|---|---|
| `useWeightTrend()` hook | B7b.md:43, 127; S2.md:184 | B7a.md:177, 239 | **matches** (hook only) |
| `getWeightTrend` (non-React getter) | S2.md:184 ("hook/getter") | none | **missing in B7a**. Use `db/` + core `weightTrend` honouring `excludeFromTrend` (issue 3). |
| `'weightTrend'` derived cache + calcVersion | B7b.md:27 | B7a.md:175-176 | matches |
| Trend row shape `{ day, weightKg, trendKg }[]` | S2.md:185 | B7a.md:176 ("holding `weightTrend(entries)` and `weeklyWeightRate`"); shape is core's | **unverified**: shape is whatever core `weightTrend` returns (`trend.ts:27`). B7b must not assume field names beyond core's type. |
| `bodyMetrics` fields incl. `excludeFromTrend` | B7b D7 | B7a.md:171, 173-174 | **matches, but B7b omits `excludeFromTrend`** (issue 3) |
| TDEE helper `useTdee` / `getTdee` from `features/targets/index.ts` | B7b.md:44, 114; S2.md:188-189 | none (exports at B7a.md:238-241) | **missing in B7a**. The `'tdee'` cache is B7c's (B7c.md:45). |
| `useNumbersLight()` | not named by S2 | B7a.md:211-212 | available. B7b should use it (issue 27). |
| `/body` route (link target) | B7b.md:79, 127 | B7a.md:9, 24 (body Routes 1–2) | matches |
| `/targets` route (link target) | B7b.md:52, 80 | B7a.md:16, 121 | matches |
| `onboardingSteps` program-step slot | B6b.md:99 (wrongly as "programs created by B7a's ON-3") | B7a.md:98-100, 241; S1.md:124-125 | **exists, but B6b does not fill it** (issue 2) |
| `settings.profile.equationSex` written by onboarding | B7b.md:64, 80 | B7a.md:105 (profile fields) | matches (written by B7a, schema B1) |

## 5. Checked and fine

**Headers and structure**
- All three headers match the contract: models and reviewers, worktree, setup, and depends (B5b on B5a; B6b on B6a +
  B7a; B7b on B5a + B6a + B7a).
- Goal / Read / numbered Deliverables / Tests / Allowed paths / closing `_feature-common.md` rule are all present.

**B5b**
- The zxing format map `EAN13, UPCA, UPCE, EAN8, ITF14` matches the zxing-wasm 3.1.8 typings, and the target names
  match B2's `BARCODE_FORMATS` (`gtin.ts:17`).
- The 11-digit recovery example and the shard-404 = clean miss rule (`UPC_SHARD_COUNT = 1000`, `gtin.ts:150`) match.
- OFF only after consent, with an 8 s timeout, no images, and the ODbL line taken from `DATA_ATTRIBUTIONS`.
- `customFoods.category` default `''` matches `customFoods.ts:51`.
- `RECIPE_INGREDIENTS_MAX` 50 and `SAVED_MEAL_ITEMS_MAX` 30 match B1. The size guard is disable-and-explain.
- **CSP:** `connect-src` includes `world.openfoodfacts.org` and `search.openfoodfacts.org`; `script-src 'self'
  'wasm-unsafe-eval'`; `img-src … blob:`; `Permissions-Policy: camera=(self)`. All verified in
  `apps/web/public/_headers`.
- `zxing-wasm` 3.1.8, `comlink`, `minisearch` and `barcode-detector` are already in `apps/web/package.json`, so no
  dependency edits are needed.
- The torch `{ advanced: [{ torch }] }` alone, gated on capabilities: correct pattern.

**B6b**
- The six progression reason codes match B1b `progression.ts` exactly, and unknown codes get generic copy.
  `SUGGESTION_REASON_MAX` 32 and its pattern match `workouts.ts:32-41`.
- The worst-case snapshot (32-character code on every slot plus header with `programDayIndex: 100,000`) matches the
  coordinator decision.
- `ROUTINE_EXERCISES_MAX` 30 (`routines.ts:9`), `PROGRAM_DAY_INDEX_MAX` 100,000 (`workouts.ts:25`), and the
  `programId` / `programDayIndex` pairing match B1.
- `PlannedSet.distance` exists (`slots.ts:72`).
- `readinessPrompt` defaults to `false` (`settings.ts:235`).
- Single active program via `endedDay`; `PROGRAM_TEMPLATES` names match `programs.ts`.
- `deloadSignals(sessions, weeksSinceDeload, scheduleWeeks)` matches the B1b signature.

**B7b**
- Score comes from B6a's mapping plus core `strengthScore`, with no re-implementation.
- The "Building · n/5" state matches core (`level: complete ? … : null`).
- `freshnessResets` uses slug keys that match `MUSCLES` (kebab-case) and `MUSCLE_SLUG_RE`, with
  `FRESHNESS_RESETS_MAX` 64 (`settings.ts:37-39`).
- `muscleFreshness(sets, { muscle, nowMs, trainingAgeWeeks, resetAtMs })` matches `volume.ts:62-64`, and evaluating it
  at read time is correct.
- `weeklyVolume` includes `settings` as the coordinator required.
- Nutrition reads B4a's `nutritionDaily`.
- **WB-1:** no projections, and weight is shown as a trend.
- **WB-2:** the Daily Calories, Energy and Adaptive Expenditure cards and the body card are hidden, and the DOTS
  breakdown hides body weight. The integration test sweeps all `/progress*` routes.

**Unverified (needs a device or the live service)**
- iPhone camera focus, torch and standalone permission persistence (K5).
- `OffscreenCanvas` 2D in iOS workers.
- Web Share Level 2 `files` on iOS and Windows.
- Whether OFF accepts client-direct `fetch` without a custom User-Agent (K4).
- The live `search.openfoodfacts.org` response shape.
- The freshness percentages "~49/74/86% at 24/48/72 h" in B7b's tests (constants are in B1b `VOLUME_RULE`; not
  recomputed here).
- The B1b `reset` "−10%" figure in the copy.
- train.md's exact Skip label.
- Whether B4a's catalog loader bumps `tableVersions` for catalog stores.
- Not read: PRD §6 story text, and design content.md / ia.md / components.md / tokens.md / train.md / today.md. Copy
  section numbers cited by the specs were not checked line by line.
