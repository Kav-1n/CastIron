# KI-REFRESH — Audit of open KNOWN_ISSUES rows (40 in scope)

Audited `docs/KNOWN_ISSUES.md` at `869f8e0c` (`origin/Kav1n/feat-fitness-nutrition-app`) against the integration
branch, batch 18 (`refs/coord/batch18`, `587fd104`), and the reviewed batch 19 branches (`origin/Kav1n/test-as177`
`2ed8ae36`, `segctrl-ro` `a139e4fd`, `sync-import-fail` `df09b9cb`, `fix-askai-shift` `03e041b1`,
`fix-search-stale` `92bbf9c8`, `fix-onboarding-footer` `ab9e8c93`). Proposals only; `docs/KNOWN_ISSUES.md` is
untouched.

## 1. Executive summary

| Decision | Count | Rows |
| --- | --- | --- |
| **fixed** | 12 | K17, K22, K26, K40, K41, K61, K66, K67 (already merged); K99, K100, K101, K102 (in batch 18) |
| **partly fixed** | 7 | K6, K9, K36, K54, K62, K87, K95 |
| **still open** | 14 | K2, K3, K20, K24, K31, K39, K43, K64, K73, K96, K97, K103; K104, K105 (fixed on batch 19 branches) |
| **needs a real device or a deploy** | 5 | K4, K5, K12, K19, K30 |
| **needs a run to decide** | 2 | K23, K28 |
| **Total** | **40** | |

### Rows that matter most to users

- **Already fixed in merged code (8 rows to close now):** `K17` (40 KB workout/routine guard), `K22` (custom macro
  split warning & check-in fallback), `K26` (forced-colours active tab backplate), `K40` (food diary & finish sheet
  CLS), `K41` (finish sheet 200% text reflow), `K61` (diary water panel jump), `K66` (desktop diary skeleton jump),
  and `K67` (multi-tab sign-out test race, merged batch 15).
- **Fixed in batch 18 (`refs/coord/batch18` `587fd104`, 4 rows to close when batch 18 lands):** `K99` (catalog worker
  cuts cold TBT from 4.3 s to 0.33 s), `K100` (cold slow-4G Today cards drop from ~18.5 s to ~5 s), `K101`, `K102`.
- **Fixed on batch 19 branches (ready when batch 19 lands):** `K104` (Add food WebKit scroll jump on banner unmount),
  `K105` (Add food stale empty answer shifting OFF button), plus the remaining `@/sync` imperative-import gap of `K36`.
- **User-impacting issues still open after batch 18/19:** `K96` (heavy-profile early set-save p95 > 100 ms;
  `PERF-K96c` running), `K97` (heavy-profile WebKit & Chromium in-page interaction tail), `K95` (iPhone warm `/today`
  p95 1,204 ms), `K73` (repeated 4 s search wait if IDB wedges), `K39` (muscle map mid-back clipping), `K43` (Tailwind
  v4 `className` overrides & raw `rounded-[8px]`), and the real-iPhone / first-deploy gates (`K4`, `K5`, `K12`, `K19`,
  `K30`).

---

## 2. Row-by-row review

### K2 (Env)
- **Current Status:** `mitigated`
- **Decision:** **still open** (Issue text needs update).
- **Evidence:** Agents moved from the Windows laptop to the Linux build server on 2026-12-07 (`AGENTS.md:54-57`);
  `scripts/env.ps1` is Windows-only and every Linux bash session must run `source ~/.nvm/nvm.sh && nvm use 26`.
- **Proposed Status:** mitigated — Linux build server runs `source ~/.nvm/nvm.sh && nvm use 26` (`AGENTS.md`);
  `scripts/env.ps1` is Windows-only (see Apply block).

### K3 (Env)
- **Current Status:** `open`
- **Decision:** **still open** (Issue text needs update).
- **Evidence:** `git ls-files '*docker*' '*Docker*'` returns nothing; plain `node` self-host remains the only tested
  path (ADR-0004, `docs/self-hosting.md`). "No Docker/WSL locally" is Windows-era phrasing.
- **Proposed Status:** keep `open` (update Issue text to drop Windows/WSL phrasing).

### K4 (Data)
- **Current Status:** `partly verified — real-iPhone check (K5)`
- **Decision:** **needs a real device or a deploy**.
- **Evidence:** Client-direct OFF fetch is verified on desktop and Playwright WebKit; real iPhone Safari remains
  unchecked (`docs/qa/iphone-checklist.md`). Text is accurate.
- **Proposed Status:** unchanged (`partly verified — real-iPhone check (K5)`).

### K5 (Platform)
- **Current Status:** `open — Phase 4 with user`
- **Decision:** **needs a real device or a deploy** (Issue text needs minor update).
- **Evidence:** Real-iPhone checklist now lives in `docs/qa/iphone-checklist.md` (including NAV-1 section 5 from batch
  16 `c833382` and Q3F-1k hyphenation check); Issue still says "Windows Playwright WebKit covers ~80–85%" instead of
  Linux Playwright WebKit.
- **Proposed Status:** `open — real-iPhone check with user (docs/qa/iphone-checklist.md)`

### K6 (Science)
- **Current Status:** open — release gate; owner Q3-4 (content audit: every item against the primary source, with
  access dates).
- **Decision:** **partly fixed**.
- **Evidence:** Q3-4 (`docs/qa/Q3-4.md:21-35`) verified all four items against primary sources on 2026-12-08 (RTS RPE
  chart 1–15.5 exact match in `packages/core/src/training/e1rm.ts:11-18`; DGA 2025–2030 10 g/meal at
  `https://www.realfood.gov/documents/DGA.pdf` pp. 4–5; all four WB-5 helplines HTTP 200 in
  `apps/web/src/features/targets/wellbeing/resources.ts:19-32`; Hodgdon & Beckett 1984 US Navy constants in
  `packages/core/src/body/navy.ts:13-22`), and Q3F-4 (`d416ae87`, merged batch 15 `6e1cade`, 2026-12-09) fixed the
  dead DGA comment URL in `packages/core/src/nutrition/micros.ts:4` and recorded verification in `navy.ts:4-5`. Left:
  doc-only updates in `docs/research/science.md:233` (still says `(unverified)`), `:304-305` (extrapolated `16 ->
  57.2`), and `docs/design/content.md:84` (still says `"Butterfly AU"` / `"verified before release per PRD K6"`).
- **Proposed Status:** partly fixed — all four code/data items verified against primary sources (2026-12-08, Q3-4) and
  code comments updated in batch 15 (`6e1cade`, Q3F-4 `d416ae8`); doc-only sync left in `docs/research/science.md` and
  `docs/design/content.md`.

### K9 (Science)
- **Current Status:** `open — release gate with K6; owner Q3-4`
- **Decision:** **partly fixed**.
- **Evidence:** Q3-4 (`docs/qa/Q3-4.md:31,34`) verified on 2026-12-08 that the official RTS chart stops at 12 reps @
  RPE 6.5 (15.5 effective reps = 58.6%), so `packages/core/src/training/e1rm.ts:11-18` rightly stops at 15.5 and clamps
  easier sets, and that `strideHeightFraction = 0.414` in `packages/core/src/nutrition/exercise-energy.ts:5-15` sits
  within the peer-reviewed `0.38–0.42` single-step-length/stature range (Öberg 1993, Bohannon 1997, Hollman 2011).
  Q3F-4 (`d416ae87`, merged batch 15 `6e1cade`, 2026-12-09) added the citation comment in `exercise-energy.ts:5-7`.
  Left: doc-only cleanup in `docs/research/science.md:264` (`(unverified rule of thumb)`) and `:304-305` (`16 ->
  57.2`), plus the minor `"stride"` vs `"step"` naming note.
- **Proposed Status:** partly fixed — RTS 15.5 ceiling and 0.414 step-length factor verified in Q3-4 (2026-12-08) and
  commented in `exercise-energy.ts` in batch 15 (`6e1cade`, Q3F-4 `d416ae8`); doc-only sync left in
  `docs/research/science.md`.

### K12 (Deploy)
- **Current Status:** `open — verify at first deploy (Q2 first-deploy checklist; L1 deploy guide)`
- **Decision:** **needs a real device or a deploy**.
- **Evidence:** Q2's first-deploy checklist is merged into `docs/deploy-cloudflare.md` §4 (`f2b22cd`, 2026-12-08);
  private preview ran `42f749b` on 2026-12-09, while full production Workers/D1 deploy checks still wait for the
  user's OK. Text is accurate.
- **Proposed Status:** unchanged (`open — verify at first deploy (docs/deploy-cloudflare.md §4)`).

### K17 (Data)
- **Current Status:** `open — B6a guards`
- **Decision:** **fixed**.
- **Evidence:** Implemented across B6a (`4e4b9e3` / `a9a713f`, `16251035`), B6b-1 (`4fd5201`), and B6b-2 (`c69cd68`):
  `apps/web/src/features/training/sizeGuards.ts:70-210` (`checkWorkoutSize`, `checkRoutineSize`,
  `worstCaseWorkoutBytes`) and `routines/sizeGuard.ts:9-135` guard every workout/routine write (`actions.ts:229`,
  `WorkoutLoggerPage.tsx:381,413`, `logger/saveAsRoutine.ts:97,107`, `history/repeat.ts:176`, `programs/actions.ts:295`,
  `progression/updateRoutineTemplate.ts:9,213`). Guarded by `training-core.test.ts:659-688`,
  `history/hv1-unit.test.ts:397`, `programs/b6b1-unit.test.ts:124-186`, and `progression/deload.test.ts:1115-1193`.
- **Proposed Status:** **fixed** — merged with B6a (`4e4b9e3`, `16251035`), B6b-1 (`4fd5201`) and B6b-2 (`c69cd68`);
  `checkWorkoutSize` and `checkRoutineSize` enforce the 40,960 B cap before every write (`training-core.test.ts:659`,
  `b6b1-unit.test.ts:124`, `deload.test.ts:1115`).

### K19 (Input)
- **Current Status:** `open — real-iPhone check (K5)`
- **Decision:** **needs a real device or a deploy**.
- **Evidence:** No real iPhone dictation test has run; text is accurate.
- **Proposed Status:** unchanged (`open — real-iPhone check (K5)`).

### K20 (Deps)
- **Current Status:** `open — revisit in Q2`
- **Decision:** **still open** (upstream advisories still present; Q2 re-assessment completed and recommended
  `accepted for v1`).
- **Evidence:** Q2 (`docs/security/Q2-report.md:127-132,273`) verified all 4 moderate advisories (`glob@11.1.0` and
  `minimatch@10.2.6`, pulled in exclusively by `vite-plugin-pwa@2.0.0 -> workbox-build@7.4.1`) are 100% dev/build-only
  and unreachable at runtime; `npm run audit` (`--audit-level=high`) exits 0 in every batch through batch 18. Status
  saying `"revisit in Q2"` is stale.
- **Proposed Status:** accepted for v1 — Q2 (`docs/security/Q2-report.md` §5, §7.1) verified all 4 moderate advisories
  (`glob`/`minimatch` under `workbox-build`) are dev/build-only and unreachable at runtime; upgrade once upstream ships
  a non-breaking fix.

### K22 (Nutrition)
- **Current Status:** `open — B7a and B7c`
- **Decision:** **fixed**.
- **Evidence:** Implemented in B7a1 (`f47931a`, `1c63500`) and B7c (`b45c2ad`) and confirmed in `docs/qa/Q3-4.md:48`:
  `apps/web/src/features/targets/TargetsEditor.tsx:351` calls `customSplitWarningKcal` while editing, and
  `apps/web/src/features/targets/checkin/CheckInPage.tsx:84` handles `reason === 'customSplit'` with the balanced
  fallback. Guarded by `apps/web/src/features/targets/proposal.test.ts:65,82-95`,
  `apps/web/src/features/targets/checkin/view.test.ts:123-158`, and `CheckInPage.test.tsx:430`.
- **Proposed Status:** **fixed** — merged with B7a1 (`f47931a`) and B7c (`b45c2ad`); `TargetsEditor` warns via
  `customSplitWarningKcal` and `CheckInPage` offers the balanced fallback on `customSplit` (`proposal.test.ts:82`,
  `view.test.ts:123`, `CheckInPage.test.tsx:430`).

### K23 (Tooling)
- **Current Status:** `open`
- **Decision:** **needs a run to decide**.
- **Evidence:** `eslint.config.*` still uses type-checked ESLint on web test files and no re-check has run since B4a.
  Deciding command (on a throwaway copy): `npx eslint --fix apps/web/src/**/*.test.ts apps/web/src/**/*.test.tsx &&
  npm run typecheck`.
- **Proposed Status:** unchanged (`open`).

### K24 (Tests)
- **Current Status:** `mitigated — …` (long historical summary through batch 5)
- **Decision:** **still open** (mitigated; text needs a brief update for batch 18).
- **Evidence:** WebKit load-sensitivity still appears intermittently under high server load (batches 15–18, e.g.
  `nutrition-add.spec.ts:168`, `progress-overview.spec.ts:365`). Batch 18 (`Kav1n/perf-k99` `171356e`, `587fd104`)
  added one narrow WebKit-only allowance for `catalog.worker-*.js` cancelled by navigation (`e2e/support/test.ts`,
  `console-guard.spec.ts`), and `scripts/perf/strict-run.sh:86` now restores fixtures automatically after full-catalog
  runs.
- **Proposed Status:** keep `mitigated` and append one sentence noting batch 18 (`Kav1n/perf-k99` `171356e`) added the
  narrow WebKit `catalog.worker` navigation allowance and `strict-run.sh` restores fixtures automatically.

### K26 (Accessibility)
- **Current Status:** `open — Q3 accessibility audit`
- **Decision:** **fixed**.
- **Evidence:** Fixed in UI-theme (`664568a`, fixing commit `c8c6831e`, 2026-12-08):
  `apps/web/src/ui/tokens.css:1150-1180` sets `forced-color-adjust: none; background-color: Highlight; color:
  HighlightText; border-color: Highlight` on `[aria-current='page']` and `[aria-selected='true']` and `color: inherit`
  on descendants so Chromium paints no Canvas text backplate behind active tab labels. Guarded by
  `e2e/theme.spec.ts:452-495` and `e2e/a11y/axe.spec.ts:696-731`.
- **Proposed Status:** **fixed** — merged with UI-theme (`664568a`, commit `c8c6831`, 2026-12-08);
  `tokens.css:1150-1180` sets `forced-color-adjust: none` with `Highlight`/`HighlightText` on active tabs and selected
  controls (`e2e/theme.spec.ts:452`, `e2e/a11y/axe.spec.ts:696`).

### K28 (Tests)
- **Current Status:** `open — timeout review in Q1`
- **Decision:** **needs a run to decide** (Status text is stale: Q1 is finished and unit timeouts are now tracked in
  K64).
- **Evidence:** `apps/server/src/worker-routing.test.ts` and `apps/web/src/app/commands.test.tsx:203` have not had
  explicit timeout increases; Q1 covered user journeys, not unit-test timeouts. Deciding command:
  `npx vitest run apps/server/src/worker-routing.test.ts apps/web/src/app/commands.test.tsx --maxWorkers=2` under
  normal CI load (or `heavy.sh timeout 3600 dbus-run-session -- npm run ci`).
- **Proposed Status:** `open — Q1 did not cover unit timeouts; track alongside K64`

### K30 (Tests)
- **Current Status:** open — real-iPhone check: in the Home Screen app add two photos, compare them, delete one and
  undo, then close and reopen the app and confirm they are still there.
- **Decision:** **needs a real device or a deploy**.
- **Evidence:** `e2e/body-photos.spec.ts` still skips Blob persistence on Linux/Windows WebKit; real-iPhone check
  remains in `docs/qa/iphone-checklist.md`. Text is accurate.
- **Proposed Status:** unchanged.

### K31 (Data)
- **Current Status:** open — cleanup in a later data task: check the pike push-up's level and whether beginners get it
  as a substitute; pass the curated equipment to `inferDefaults` and prove a zero catalog diff with a full data build.
- **Decision:** **still open**.
- **Evidence:** Verified at `refs/coord/batch18`: `tools/data/src/exercises.ts:493-498` still passes `baseEquipment`
  to `inferDefaults(...)` rather than `overrideEquipment ?? baseEquipment`, and `tools/data/curation/additions.csv:22`
  still lists `pike-push-up` as `intermediate`. Text is accurate.
- **Proposed Status:** unchanged.

### K36 (Tests)
- **Current Status:** `open — since batch 8 (98b29d2, 2026-12-08) …` (ends at batch 12 `e6d27c0`)
- **Decision:** **partly fixed** (batch 19 closes the remaining imperative-import path).
- **Evidence:** All component `React.lazy` chunks are wrapped with `quietLazy`/`retryableLazy` + ESLint ban (batch 12
  `e6d27c0`, batch 14 `84a96e0`) and retry online (batch 15 `6e1cade` R1-reliability). However, imperative `@/sync`
  dynamic `import()` calls (`apps/web/src/sync/index.ts`) still caused `Importing a module script failed.` on WebKit
  when cut off by document reloads in `e2e/account-safety.spec.ts:177` (TEST-RACES review repeat #3). Both sides are
  fixed on batch 19 branches: `origin/Kav1n/test-as177` (`2ed8ae36`, removes post-sign-up `page.goto` reloads) and
  `origin/Kav1n/sync-import-fail` (`df09b9cb`, catches `account.ts`/`lifecycle.ts` import failures in `sync/index.ts`).
- **Proposed Status (now):** partly fixed — all component `React.lazy` chunks are guarded and retried (batches 12, 14,
  15); remaining imperative `@/sync` import failures on WebKit are fixed on batch 19 (`Kav1n/test-as177` `2ed8ae36`
  and `Kav1n/sync-import-fail` `df09b9cb`).
- **Proposed Status (once batch 19 lands):** **fixed** — component chunks guarded in batches 12–15 (`e6d27c0`,
  `84a96e0`, `6e1cade`); imperative `@/sync` import failures and post-signup reload cutoffs fixed in batch 19
  (`Kav1n/sync-import-fail` `df09b9cb`, `Kav1n/test-as177` `2ed8ae36`; `e2e/sync-import-fail.spec.ts:35`,
  `e2e/account-safety.spec.ts:168`).

### K39 (Design)
- **Current Status:** open — follow-up; UI-muscles merged as it is at 15:07 with Kavin's OK (2026-12-08 15:05 UTC):
  derive a middle and lower trapezius region in the generator by clipping the trapezius path, precomputed (a runtime
  `clipPath` with `url(#…)` is not allowed; review option c).
- **Decision:** **still open**.
- **Evidence:** Verified at `refs/coord/batch18`:
  `apps/web/src/features/training/components/muscle-map/generate-body-art.mjs:294-307` and `bodyArt.ts:8,312-316` still
  map `middle-back` to infraspinatus & teres minor with no precomputed clipped mid/lower trapezius region. Text is
  accurate.
- **Proposed Status:** unchanged.

### K40 (Performance)
- **Current Status:** `open — Q3 audit`
- **Decision:** **fixed**.
- **Evidence:** Both halves are fixed and merged:
  1. `/food` CLS (was 0.34 at 390×844): reduced by CH-1 (`e2e/charts.spec.ts:823,883`, `<= 0.28`) and tightened by
     Q3F-2 (`8eb1095` / `62d5aa2b`, merged batch 15 `6e1cade`, 2026-12-09; `DiaryPage.tsx:271-278,390-395`), guarded
     by `e2e/nutrition-layout.spec.ts:435` `[F3]` (`CLS < 0.1` at 100% and 200% text with targets off and on).
  2. Workout finish summary sheet CLS (was 0.64): fixed by Q3F-3a (`b6d6905` / `ab7d3407`, merged batch 15 `6e1cade`,
     2026-12-09; `WorkoutLoggerPage.tsx:216` keeps active layout behind sheet and `FinishSummarySheet.tsx:369` opens
     at final height), guarded by `e2e/training-logger.spec.ts:891` `[TR-9] Q3-3-15 (K40)` (measured `0.0000` CLS at
     1440 and 390 px).
- **Proposed Status:** **fixed** — merged with batch 15 (`6e1cade`, 2026-12-09); Q3F-2 (`8eb1095`) holds `/food` under
  0.1 CLS (`e2e/nutrition-layout.spec.ts:435`) and Q3F-3a (`b6d6905`) drops finish-sheet CLS from 0.64 to 0.0000
  (`e2e/training-logger.spec.ts:891`).

### K41 (Accessibility)
- **Current Status:** `open — Q3 audit`
- **Decision:** **fixed**.
- **Evidence:** Fixed by Q3F-3a (`b6d6905` / `ab7d3407`, merged batch 15 `6e1cade`, 2026-12-09):
  `apps/web/src/features/training/logger/WorkoutLoggerPage.tsx:216` keeps the active layout behind the open finish
  sheet so nothing widens the page at 200% text. Guarded by `e2e/training-logger.spec.ts:921` `[TR-9] K41 the finish
  summary fits 390 px with 200% text` (`documentElement.scrollWidth <= innerWidth`).
- **Proposed Status:** **fixed** — merged with batch 15 (`6e1cade`, 2026-12-09); Q3F-3a (`b6d6905`,
  `WorkoutLoggerPage.tsx:216`) keeps the finish sheet within 390 px at 200% text (`e2e/training-logger.spec.ts:921`).

### K43 (Design)
- **Current Status:** open — follow-up after UI-refresh: components take a prop or a data attribute for each supported
  variation instead of a class-merge library, and 8 px radii move to a token or to sm or md.
- **Decision:** **still open**.
- **Evidence:** Verified at `refs/coord/batch18`: 39 occurrences of raw `rounded-[8px]` remain across 17 files in
  `apps/web/src/` (`Shell.tsx` 6, `TrainHubPage.tsx` 6, `TextField.tsx` 5, `Select.tsx` 3, `Button.tsx` 2,
  `RadioGroup.tsx` 2, etc.), and no systematic `className`-to-prop sweep has run. Text is accurate.
- **Proposed Status:** unchanged.

### K54 (Tests)
- **Current Status:** **mitigated** — merged `0102153` 2026-12-08 14:09 UTC … Left open: under load a modest regression
  passes a batch; Q4 measures the budgets with `E2E_PERF_MODE=strict` at a quiet time.
- **Decision:** **partly fixed** (Status text needs update).
- **Evidence:** The `0102153` mitigation (`e2e/support/perf-budget.ts`) stays active in daytime CI, so a modest
  regression can still slip through a loaded batch; however, Q4, the final gate (`97767a7`, 2026-12-09), and the batch
  17 and 18 gates have since run `scripts/perf/strict-run.sh --require-quiet` at quiet host loads, enforcing strict
  search/query/LCP budgets. The `"Q4 measures the budgets…"` clause is outdated.
- **Proposed Status:** **mitigated** — merged `0102153` (2026-12-08); `e2e/support/perf-budget.ts` relaxes wall-clock
  budgets under load in `auto` mode, while `strict-run.sh --require-quiet` enforces strict budgets at quiet gates
  (final, batch 17, batch 18).

### K61 (Nutrition / UI)
- **Current Status:** `open — Q3 audit`
- **Decision:** **fixed**.
- **Evidence:** Fixed by Q3F-2 (`8eb1095` / `c4895098`, `Q3-2-6`, merged batch 15 `6e1cade`, 2026-12-09):
  `apps/web/src/features/nutrition/diary/DiaryPage.tsx:271-278,390-395,544-552` matches the totals skeleton height to
  targets on/off and gates `<WaterPanel>` behind a matching `LoadingSkeleton` (`label="Loading water"`,
  `min-h-[7.5rem]`) until day/week/entries finish loading. Guarded by `e2e/nutrition-layout.spec.ts:435` `[F3]`
  (`CLS < 0.1` at 100% and 200% text) and `e2e/nutrition-diary.spec.ts:176-181`.
- **Proposed Status:** **fixed** — merged with batch 15 (`6e1cade`, 2026-12-09); Q3F-2 (`8eb1095`, `Q3-2-6`) sizes the
  totals skeleton and gates `WaterPanel` behind a matching `LoadingSkeleton` in `DiaryPage.tsx:544-552`
  (`e2e/nutrition-layout.spec.ts:435`).

### K62 (Robustness / UI)
- **Current Status:** `open — Q3 audit`
- **Decision:** **partly fixed**.
- **Evidence:** Two of the three parts are fixed and merged in batch 15 (`6e1cade`, 2026-12-09):
  1. `useReadinessStart.tsx:16-17` now uses `ReadinessPromptLoading` + `ReadinessChunkBoundary`
     (`ReadinessPromptFallback.tsx`), fixed by Q3F-3b (`f76b772` / `9631e056`, `Q3-3-11`; tested in
     `b6b2-integration.test.tsx:293` and `hv1-integration.test.tsx:260`).
  2. `ProfileFields` and `ProgramOnboardingStep` in `OnboardingPage.tsx` are wrapped in `StepChunkBoundary` (inline
     step error card keeping `Back`/`Skip`), fixed by Q3F-4 (`d416ae87`, `Q3-4-6`; tested in
     `e2e/onboarding-flow.spec.ts` `Q3-4-6` and `StepChunkBoundary.test.tsx`).
  3. Left open (`n-a`): the four visible `<ChunkCardBoundary>` wrappers in
     `apps/web/src/features/training/hosts.tsx:115,125,135,145` (`muscleMap`, `exerciseHistory`, `gymSwitcher`,
     `gymEquipment`) still pass no `minHeight` (though `MuscleMap.tsx` itself reserves height inside its own boundary
     after K86/K93).
- **Proposed Status:** partly fixed — batch 15 (`6e1cade`) fixed `useReadinessStart` (Q3F-3b `9631e056`, `Q3-3-11`)
  and onboarding `StepChunkBoundary` (Q3F-4 `d416ae8`, `Q3-4-6`); left open: `hosts.tsx:115-145` `ChunkCardBoundary`
  wrappers still pass no `minHeight`.

### K64 (Tests)
- **Current Status:** open — rerun alone in each batch; follow-up after the Q phase (longer hook timeouts or a lighter
  set-up).
- **Decision:** **still open**.
- **Evidence:** Verified at `refs/coord/batch18`: `apps/web/src/eslint.security.test.ts` and
  `apps/web/src/features/training/components/ActiveWorkoutBar.test.tsx:143-196` (`timeout === 4000` spy) are
  unchanged; no unit-timeout hardening pass has run. Text is accurate.
- **Proposed Status:** unchanged.

### K66 (UI / Nutrition)
- **Current Status:** open — Q3: size the skeleton to what replaces it (desktop, no targets), or make NU-2 wait for the
  week strip and macro summary before it taps.
- **Decision:** **fixed**.
- **Evidence:** Both options were implemented in batch 15 (`6e1cade`, 2026-12-09) by Q3F-2 (`8eb1095` / `c4895098`,
  `Q3-2-6`): `apps/web/src/features/nutrition/diary/DiaryPage.tsx:274-278,390-395` sizes `summarySkeletonHeight` for
  targets off (`min-h-[210px]`) vs on, and `e2e/nutrition-diary.spec.ts:179-181` waits for `macro-summary` and
  `diary-week-strip` before tapping in `[NU-2]`. Guarded by `e2e/nutrition-layout.spec.ts:435` `[F3]` (`CLS < 0.1`) and
  `e2e/nutrition-diary.spec.ts:176-181`.
- **Proposed Status:** **fixed** — merged with batch 15 (`6e1cade`, 2026-12-09); Q3F-2 (`8eb1095`, `Q3-2-6`) sizes
  `DiaryPage.tsx:274-278` for targets off vs on and `e2e/nutrition-diary.spec.ts:179-181` waits for `macro-summary` and
  `week-strip` before tapping (`e2e/nutrition-layout.spec.ts:435`).

### K67 (Tests / Sync)
- **Current Status:** fix reviewed, joins the next batch — K67 (`9086317`, test only: …), review PASS WITH NITS
  (gemini-4-neon `ctx_885bb677e36e`, `9e90642`: 3 nits).
- **Decision:** **fixed**.
- **Evidence:** Merged with batch 15 (`6e1cade`, pushed 2026-12-09 07:22 UTC; merge commit `bf44b4d8`, code `bdde86f4`
  + nits `60a06446`). Verified at `refs/coord/batch18`: `e2e/signout-multitab.spec.ts:15-19,320-355` (`twoTabs`) waits
  for the leader's confirmation sync to finish before opening tab 2. Status simply never updated after batch 15.
- **Proposed Status:** **fixed** — merged with batch 15 (`6e1cade`, 2026-12-09; K67 `9086317` / `bdde86f` and nits
  `60a0644`); `e2e/signout-multitab.spec.ts:320` waits for the leader's confirmation sync before opening tab 2.

### K73 (Nutrition / Search)
- **Current Status:** `open`
- **Decision:** **still open**.
- **Evidence:** Verified at `refs/coord/batch18`: `apps/web/src/features/nutrition/search/useCatalogSearchGate.ts:49-56`
  reverts `searchedUnderByClient` when `client.refresh` resolves `false`, `client.ts:35,191-199` waits
  `REFRESH_WAIT_MS = 4_000`, and `apps/web/src/workers/search.worker.ts:380,410,641-650` waits `CATALOG_SYNC_WAIT_MS`,
  so repeated queries while IndexedDB is wedged still incur the wait. Text is accurate.
- **Proposed Status:** unchanged (`open`).

### K87 (Tests / Infra)
- **Current Status:** `open — rerun alone in each batch`
- **Decision:** **partly fixed**.
- **Evidence:** The `FATAL dbus_thread_linux.cc:72 D-Bus connection was disconnected` failure was root-caused in K103
  to `systemd` stopping `user@1001.service` after SSH logout and is mitigated by `dbus-run-session --` (`AGENTS.md`,
  2026-12-09). The transient `net::ERR_NETWORK_CHANGED` failure has no separate fix and stays rerun-alone.
- **Proposed Status:** partly fixed — D-Bus abort mitigated by `dbus-run-session --` (see K103); transient
  `net::ERR_NETWORK_CHANGED` stays open (rerun alone in each batch).

### K95 (Performance / Startup)
- **Current Status:** open — report only; follow-up. Batch 18 gate (2026-12-10, counted, batch 18 code): a warm
  `/today` takes 542.7 ms at p95 on desktop-chromium and 1,204 ms on iphone-webkit (batch 17 gate: 1,091 and 1,069), so
  only iphone-webkit is still over 1 s.
- **Decision:** **partly fixed** (in batch 18 `refs/coord/batch18` `587fd104`).
- **Evidence:** Batch 18 (`Kav1n/perf-k100` `3e10e2c`, `587fd104`) cut desktop-chromium warm `/today` p95 from
  `1,079 ms` (`1,091 ms` in batch 17) to `542.7 ms` (well under 1 s), while `iphone-webkit` stays at `1,204 ms` (> 1 s
  line for a finding; `e2e/perf/startup.perf.ts`, report-only in `scripts/perf/strict-run.sh` step 5).
- **Proposed Status:** partly fixed — batch 18 (`Kav1n/perf-k100` `3e10e2c`) cuts desktop-chromium warm `/today` p95 to
  542.7 ms (< 1 s); iphone-webkit stays 1,204 ms (report only).

### K96 (Performance / Training)
- **Current Status:** open again (much faster, still over budget on the full catalog) — … Next: `PERF-K96c` (batch 19
  or 20) confirms the cause from traces of the first ticks.
- **Decision:** **still open**.
- **Evidence:** Batch 18 counted gate (`587fd104`, full catalog, load 5.3–8.1) still measured set-save p95 over 100 ms
  (`110.7 ms` desktop-chromium, `144 ms` iphone-webkit, `112 ms` desktop-webkit); `PERF-K96c` is investigating traces.
  Text is current and accurate.
- **Proposed Status:** unchanged.

### K97 (Performance / WebKit)
- **Current Status:** open — `PERF-MEASURE` merged with batch 17 (`3e60438`): … so the recent food on Chromium needs a
  look (`PERF-K96c`).
- **Decision:** **still open**.
- **Evidence:** Batch 17 `PERF-MEASURE` (`3e60438`) and batch 18 `PERF-HARNESS` (`Kav1n/perf-harness` `1f306c1`:
  in-page timing is now Chromium's verdict too and harness nits N1–N3 are closed) settled measurement, but counted
  batch 18 gate interactions remain over 100 ms on heavy profile (iphone-webkit tick `174 ms`, Add food `165 ms`;
  desktop-webkit tick `133 ms`, recent food `151 ms`; desktop-chromium tick `137.7 ms`, recent food `147 ms`). Text is
  accurate (only the middle sentence `"until PERF-HARNESS (batch 18) makes the in-page time the verdict; harness nits
  N1 to N3"` can be tightened once batch 18 lands).
- **Proposed Status:** unchanged (optional wording trim when batch 18 lands: note `PERF-HARNESS` `1f306c1` closed N1–N3
  and made in-page timing Chromium's verdict).

### K99 (Performance / Startup)
- **Current Status:** open — batch 18 (`PERF-K99`: the catalog ingestion in a Web Worker, or smaller slices that
  yield).
- **Decision:** **fixed** (in batch 18 `refs/coord/batch18` `587fd104`).
- **Evidence:** Batch 18 (`Kav1n/perf-k99` `171356e`, code `6f1142b` + `c8741fd`, review PASS `93ce9e5` / `58f51ef`)
  moved catalog ingestion into module worker `apps/web/src/db/catalog.worker.ts` + `catalogWorker.ts` with ready
  handshake, heartbeat, and in-process fallback. Counted full-catalog Case A cold TBT dropped from `4,322.8 ms` to
  `332.0 ms` (Case B `686.3 ms` to `0.0 ms`). Guarded by `apps/web/src/db/catalog.worker.test.ts:80-147` and
  `apps/web/src/db/catalogWorker.test.ts`.
- **Proposed Status (once batch 18 lands):** **fixed** — batch 18 (`Kav1n/perf-k99` `171356e`, commits `6f1142b` and
  `c8741fd`); `catalog.worker.ts` runs full-catalog ingestion off the main thread (Case A cold TBT 4,322.8 to 332.0 ms;
  `apps/web/src/db/catalog.worker.test.ts:80`, `catalogWorker.test.ts`).

### K100 (Performance / Startup)
- **Current Status:** open — batch 18 (`PERF-K100`: a shallower chunk chain for the Today cards: preload or merge their
  chunks).
- **Decision:** **fixed** (in batch 18 `refs/coord/batch18` `587fd104`).
- **Evidence:** Batch 18 (`Kav1n/perf-k100` `3e10e2c`, code `1ebb5dd` + `6517f6d` + `00d1a5e` + `f1034d6`, re-check 2
  PASS WITH NITS `472643e`) merged Today card chunks in `apps/web/vite.config.ts`, cutting cold `/today` requests from
  ~170 to 25 and deepest chain from 7 to 3 while raising bundle headroom to `15.78 KB`. Counted batch 18 gate painted
  every Today card over slow 4G in `5.3 s` (Case A) and `4.7 s` (Case B) vs `18.8 s` and `18.2 s`. Guarded by
  `scripts/perf/route-chunks.ts` (`npm run perf:chunks` in CI) and `scripts/perf/route-chunks.test.ts:57-116`.
- **Proposed Status (once batch 18 lands):** **fixed** — batch 18 (`Kav1n/perf-k100` `3e10e2c`, commits `1ebb5dd` and
  `6517f6d`); Today cards chunk chain cut from 7 to 3 and slow-4G paint from 18.8/18.2 s to 5.3/4.7 s
  (`scripts/perf/route-chunks.test.ts:57`, `perf:chunks` in CI).

### K101 (Tests / Sync)
- **Current Status:** open — batch 18 (`TEST-RACES`: a reviewed test fix that allows the 401 on `GET /api/account` only
  after the revoke click, with a forced-order check that fails before the fix).
- **Decision:** **fixed** (in batch 18 `refs/coord/batch18` `587fd104`).
- **Evidence:** Batch 18 (`Kav1n/test-races` `5c0a533`, code `9ae59b4`, review PASS WITH NITS `08473e3`):
  `e2e/account-flows.spec.ts:39-45,289-313,363-372` allows the revoked-device `GET /api/account` 401 only after the
  revoke click and enforces the order by holding B's summary request until revoke commits.
- **Proposed Status (once batch 18 lands):** **fixed** — batch 18 (`Kav1n/test-races` `5c0a533`, commit `9ae59b4`);
  `e2e/account-flows.spec.ts:39-45,289-313` allows the revoked `GET /api/account` 401 only after revoke with a
  forced-order guard.

### K102 (Tests / UI)
- **Current Status:** `open — batch 18 (TEST-RACES: wait for the Today cards to finish loading before the scroll)`
- **Decision:** **fixed** (in batch 18 `refs/coord/batch18` `587fd104`).
- **Evidence:** Batch 18 (`Kav1n/test-races` `5c0a533`, code `9ae59b4`, review PASS WITH NITS `08473e3`):
  `e2e/shell.spec.ts:1157-1188` (`[Q3-1-7]`) waits until all text-less loading skeletons in `main` reach count 0 before
  scrolling and measuring clearance above the floating workout bar.
- **Proposed Status (once batch 18 lands):** **fixed** — batch 18 (`Kav1n/test-races` `5c0a533`, commit `9ae59b4`);
  `e2e/shell.spec.ts:1157-1188` waits for all loading skeletons in `main` to clear before scrolling and measuring.

### K103 (Env)
- **Current Status:** mitigated — long Playwright and Lighthouse runs go under `dbus-run-session --`, a private bus
  (`AGENTS.md`, 2026-12-09); the host fix (`loginctl enable-linger kav1nraavii`) is the owner's call.
- **Decision:** **still open** (mitigated).
- **Evidence:** `AGENTS.md` enforces `dbus-run-session --`; host-level `loginctl enable-linger` remains owner's call.
  Text is accurate.
- **Proposed Status:** unchanged.

### K104 (UI / WebKit)
- **Current Status:** open — batch 19 (`FIX-ASKAI-SHIFT`, `803d3e99`: a `ScrollAnchor` wrapper puts the scroll position
  back before paint; in review).
- **Decision:** **still open** (fixed on batch 19 branch `origin/Kav1n/fix-askai-shift` `03e041b1`, not yet merged).
- **Evidence:** `origin/Kav1n/fix-askai-shift` (`03e041b1`, code `4111f20b` + `5aa8cba8`) adds
  `apps/web/src/features/nutrition/add/ScrollAnchor.tsx` around the loading banner in `AddFoodPage.tsx`, restoring
  scroll position before paint when the banner unmounts while WebKit would clamp. Guarded by `ScrollAnchor.test.tsx`
  and `e2e/askai-shift.spec.ts:128,186,246,297`.
- **Proposed Status (now):** open — batch 19 (`Kav1n/fix-askai-shift` `03e041b1`: `ScrollAnchor` restores scroll
  position on banner unmount; `e2e/askai-shift.spec.ts:128`).
- **Proposed Status (once batch 19 lands):** **fixed** — batch 19 (`Kav1n/fix-askai-shift` `03e041b1`, commits
  `4111f20b` and `5aa8cba8`); `ScrollAnchor.tsx` restores scroll position before paint on `AddFoodPage` banner unmount
  (`ScrollAnchor.test.tsx`, `e2e/askai-shift.spec.ts:128`).

### K105 (UI / Nutrition)
- **Current Status:** open — batch 19 (`FIX-SEARCH-STALE`: keep the banner until the answer with the loaded catalog
  arrives; the test helper waits for the banner to hide).
- **Decision:** **still open** (fixed on batch 19 branch `origin/Kav1n/fix-search-stale` `92bbf9c8`, not yet merged).
- **Evidence:** `origin/Kav1n/fix-search-stale` (`92bbf9c8`, code `74aadb5b` + `d1608d0c`) adds
  `apps/web/src/features/nutrition/add/catalogBanner.ts` and updates `AddFoodPage.tsx` so the loading banner stays up
  until the post-load answer lands and clears stale loading answers when the query clears. Guarded by
  `catalogBanner.test.ts`, `AddFoodPage.test.tsx`, `e2e/food-search-catalog-ready.spec.ts:137,200`, and
  `e2e/nutrition-off.spec.ts`.
- **Proposed Status (now):** open — batch 19 (`Kav1n/fix-search-stale` `92bbf9c8`: `catalogBanner.ts` keeps the banner
  until the post-load answer lands; `e2e/food-search-catalog-ready.spec.ts:137`).
- **Proposed Status (once batch 19 lands):** **fixed** — batch 19 (`Kav1n/fix-search-stale` `92bbf9c8`, commits
  `74aadb5b` and `d1608d0c`); `catalogBanner.ts` holds the banner until the post-load answer lands and drops stale
  loading answers on clear (`catalogBanner.test.ts`, `e2e/food-search-catalog-ready.spec.ts:137`).

---

## 3. Apply

### Apply Status (apply now, or at batch 18 landing for K95/K99–K102; batch 19 lines marked)

```text
K2 | mitigated — Linux build server runs source ~/.nvm/nvm.sh && nvm use 26 (AGENTS.md); scripts/env.ps1 is Windows-only
K5 | open — real-iPhone check with user (docs/qa/iphone-checklist.md)
K6 | partly fixed — all four code/data items verified against primary sources (2026-12-08, Q3-4) and code comments updated in batch 15 (6e1cade, Q3F-4 d416ae8); doc-only sync left in docs/research/science.md and docs/design/content.md
K9 | partly fixed — RTS 15.5 ceiling and 0.414 step-length factor verified in Q3-4 (2026-12-08) and commented in exercise-energy.ts in batch 15 (6e1cade, Q3F-4 d416ae8); doc-only sync left in docs/research/science.md
K17 | **fixed** — merged with B6a (4e4b9e3, 16251035), B6b-1 (4fd5201) and B6b-2 (c69cd68); checkWorkoutSize and checkRoutineSize enforce the 40,960 B cap before every write (training-core.test.ts:659, b6b1-unit.test.ts:124, deload.test.ts:1115)
K20 | accepted for v1 — Q2 (docs/security/Q2-report.md §5, §7.1) verified all 4 moderate advisories (glob/minimatch under workbox-build) are dev/build-only and unreachable at runtime; upgrade once upstream ships a non-breaking fix
K22 | **fixed** — merged with B7a1 (f47931a) and B7c (b45c2ad); TargetsEditor warns via customSplitWarningKcal and CheckInPage offers the balanced fallback on customSplit (proposal.test.ts:82, view.test.ts:123, CheckInPage.test.tsx:430)
K26 | **fixed** — merged with UI-theme (664568a, commit c8c6831, 2026-12-08); tokens.css:1150-1180 sets forced-color-adjust: none with Highlight/HighlightText on active tabs and selected controls (e2e/theme.spec.ts:452, e2e/a11y/axe.spec.ts:696)
K28 | open — Q1 did not cover unit timeouts; track alongside K64
K36 | partly fixed — all component React.lazy chunks are guarded and retried (batches 12, 14, 15); remaining imperative @/sync import failures on WebKit are fixed on batch 19 (Kav1n/test-as177 2ed8ae36 and Kav1n/sync-import-fail df09b9cb)
K40 | **fixed** — merged with batch 15 (6e1cade, 2026-12-09); Q3F-2 (8eb1095) holds /food under 0.1 CLS (e2e/nutrition-layout.spec.ts:435) and Q3F-3a (b6d6905) drops finish-sheet CLS from 0.64 to 0.0000 (e2e/training-logger.spec.ts:891)
K41 | **fixed** — merged with batch 15 (6e1cade, 2026-12-09); Q3F-3a (b6d6905, WorkoutLoggerPage.tsx:216) keeps the finish sheet within 390 px at 200% text (e2e/training-logger.spec.ts:921)
K54 | **mitigated** — merged 0102153 (2026-12-08); e2e/support/perf-budget.ts relaxes wall-clock budgets under load in auto mode, while strict-run.sh --require-quiet enforces strict budgets at quiet gates (final, batch 17, batch 18)
K61 | **fixed** — merged with batch 15 (6e1cade, 2026-12-09); Q3F-2 (8eb1095, Q3-2-6) sizes the totals skeleton and gates WaterPanel behind a matching LoadingSkeleton in DiaryPage.tsx:544-552 (e2e/nutrition-layout.spec.ts:435)
K62 | partly fixed — batch 15 (6e1cade) fixed useReadinessStart (Q3F-3b 9631e056, Q3-3-11) and onboarding StepChunkBoundary (Q3F-4 d416ae8, Q3-4-6); left open: hosts.tsx:115-145 ChunkCardBoundary wrappers still pass no minHeight
K66 | **fixed** — merged with batch 15 (6e1cade, 2026-12-09); Q3F-2 (8eb1095, Q3-2-6) sizes DiaryPage.tsx:274-278 for targets off vs on and e2e/nutrition-diary.spec.ts:179-181 waits for macro-summary and week-strip before tapping (e2e/nutrition-layout.spec.ts:435)
K67 | **fixed** — merged with batch 15 (6e1cade, 2026-12-09; K67 9086317 / bdde86f and nits 60a0644); e2e/signout-multitab.spec.ts:320 waits for the leader's confirmation sync before opening tab 2
K87 | partly fixed — D-Bus abort mitigated by dbus-run-session -- (see K103); transient net::ERR_NETWORK_CHANGED stays open (rerun alone in each batch)
K95 | partly fixed — batch 18 (Kav1n/perf-k100 3e10e2c) cuts desktop-chromium warm /today p95 to 542.7 ms (< 1 s); iphone-webkit stays 1,204 ms (report only)
K99 | **fixed** — batch 18 (Kav1n/perf-k99 171356e, commits 6f1142b and c8741fd); catalog.worker.ts runs full-catalog ingestion off the main thread (Case A cold TBT 4,322.8 to 332.0 ms; apps/web/src/db/catalog.worker.test.ts:80, catalogWorker.test.ts)
K100 | **fixed** — batch 18 (Kav1n/perf-k100 3e10e2c, commits 1ebb5dd and 6517f6d); Today cards chunk chain cut from 7 to 3 and slow-4G paint from 18.8/18.2 s to 5.3/4.7 s (scripts/perf/route-chunks.test.ts:57, perf:chunks in CI)
K101 | **fixed** — batch 18 (Kav1n/test-races 5c0a533, commit 9ae59b4); e2e/account-flows.spec.ts:39-45,289-313 allows the revoked GET /api/account 401 only after revoke with a forced-order guard
K102 | **fixed** — batch 18 (Kav1n/test-races 5c0a533, commit 9ae59b4); e2e/shell.spec.ts:1157-1188 waits for all loading skeletons in main to clear before scrolling and measuring
K104 | open — batch 19 (Kav1n/fix-askai-shift 03e041b1: ScrollAnchor restores scroll position on banner unmount; e2e/askai-shift.spec.ts:128)
K105 | open — batch 19 (Kav1n/fix-search-stale 92bbf9c8: catalogBanner.ts keeps the banner until the post-load answer lands; e2e/food-search-catalog-ready.spec.ts:137)
```

### Apply Status once batch 19 lands (replacement lines for K36, K104, K105)

```text
K36 | **fixed** — component chunks guarded in batches 12–15 (e6d27c0, 84a96e0, 6e1cade); imperative @/sync import failures and post-signup reload cutoffs fixed in batch 19 (Kav1n/sync-import-fail df09b9cb, Kav1n/test-as177 2ed8ae36; e2e/sync-import-fail.spec.ts:35, e2e/account-safety.spec.ts:168)
K104 | **fixed** — batch 19 (Kav1n/fix-askai-shift 03e041b1, commits 4111f20b and 5aa8cba8); ScrollAnchor.tsx restores scroll position before paint on AddFoodPage banner unmount (ScrollAnchor.test.tsx, e2e/askai-shift.spec.ts:128)
K105 | **fixed** — batch 19 (Kav1n/fix-search-stale 92bbf9c8, commits 74aadb5b and d1608d0c); catalogBanner.ts holds the banner until the post-load answer lands and drops stale loading answers on clear (catalogBanner.test.ts, e2e/food-search-catalog-ready.spec.ts:137)
```

### Apply issue text

```text
K2 issue | Orca-launched agents may not inherit the Node PATH; on the Linux build server every bash session runs `source ~/.nvm/nvm.sh && nvm use 26` (on Windows PowerShell, `. .\scripts\env.ps1`).
K3 issue | No self-host Docker image is built or tested in this repo; plain `node` self-host is the tested path (ADR-0004, `docs/self-hosting.md`).
K5 issue | Needs a real iPhone (user; full checklist in `docs/qa/iphone-checklist.md`): Argon2id 64 MiB timing/memory, camera barcode focus, Wake Lock past Auto-Lock, `<input switch>` haptics, standalone safe areas, Dynamic Type (`tabular-nums`, rem container queries, English hyphenation), worker `OffscreenCanvas` and Web Share with files, Ask your AI share sheet and EXIF strip, iOS install steps, and NAV-1 section 5 navigation checks. Linux Playwright WebKit covers ~80–85%.
K20 issue | `npm audit` reports 4 moderate advisories from `glob` and `minimatch` under `vite-plugin-pwa` -> `workbox-build` (100% dev/build-only, unreachable at runtime). The CI gate (`--audit-level=high`) passes.
```

---

## 4. Untracked issues (user-noticeable open issues from notes merged since batch 14; 14 items)

| Source note | Area | Issue | Status |
| --- | --- | --- | --- |
| `docs/notes/B16-FOLLOWUPS.md` (`B16-CI-FIX.md`) | Privacy / Navigation | "Sign out & remove data" and "Delete account" without local copy clear only this tab's `sessionStorage` back stack (`castiron.navStack.v1`), leaving other open tabs holding workout, routine, food and search strings until closed. | open |
| `docs/notes/B16-FOLLOWUPS.md` (`NAV-A.md:379`) | Accessibility / Progress | `/progress` scrolls sideways at 320 px with 200% text because of the consistency heat map. | open |
| `docs/notes/B16-FOLLOWUPS.md` (`NAV-A-P9-fix-check.md:68-69`) | UI / Accessibility | At 320 px with 200% text, `ToastCard` (`ui/Toast.tsx:314,380`) leaves ~76 px for text, wrapping notifications to one word per line. | open |
| `docs/notes/Q3F-1.md:400-402` | UI / Accessibility | At 320 px with 200% text, the `/diagnostics` `h1` breaks mid-word as `"Diagnosti / cs"` beside the back link (and the More hub row breaks the same word at 390 px / 200%). | open |
| `docs/notes/B16-FOLLOWUPS.md` (`NAV-A-P9-review.md`) | UI / UX | Shared `Sheet` (including the `+` Add sheet) has no swipe-down dismiss gesture on touch devices (backdrop tap, Escape and Close work). | open |
| `docs/notes/B16-FOLLOWUPS.md` (`B16-SYNC.md`) | Sync / Account | Cross-tab stale sign-out intent mark can show the wrong signed-out banner tone in another open tab after signing out in tab 1. | open |
| `docs/notes/B16-FOLLOWUPS.md` (`B16-UIKIT-recheck2.md`) | Accessibility / UI | In `RadioGroup.tsx:133-135`, a radio card revealed upward on keyboard focus with no sticky bar can stop with its focus ring 4 px above the viewport on WebKit. | open |
| `docs/notes/B16-FOLLOWUPS.md` (`B16-UIKIT2-review.md`) | i18n / Charts | `YEAR_LABEL_RE` (`ui/ChartContainer.tsx:73`) matches only ASCII digits, so non-Latin digit locales miss the expanded chart year-label spacing. | open |
| `docs/notes/B16-FOLLOWUPS.md` (`B16-CI-FIX.md`) | UI / Training | On `/train/exercises/$id` at 390 px, the empty exercise-history text wraps to two lines while its loading state is one line (21 px shift), and exercises with history still shift when stats arrive. | open |
| `docs/notes/B17-FOLLOWUPS.md` (`PERF-K96b-recheck.md`) | UI / Training | Switching exercises on the desktop workout logger flashes `LoadingSkeleton` (`role="status"`) for 40–180 ms, causing a brief height jump above the muscle map and a screen-reader status announcement. | open |
| `docs/notes/Q3F-4.md:298` | Nutrition / Copy | `ProfileFields` activity (PAL) description still says `"Includes your normal daily movement and planned workouts."` when static `"Low PAL + 50% of logged exercise"` mode is selected. | open |
| `docs/notes/Q3F-2.md:268` | Nutrition / Input | Diary clock parser (`features/nutrition/clock.ts`) rejects compact/dotted AM/PM inputs such as `7pm` or `1:30 p.m.` (and does not share Training's `parseClockTime`). | open |
| `docs/notes/B16-FOLLOWUPS.md` (`B16-FOOD-review.md:134`) | UI / Food | On `/food` at 390 px with 200% text, the Fat row stays on one line while Protein and Carbs wrap (`Progress.tsx:63`). | open |
| `docs/notes/PERF-K100-review.md` (`TASKS.md:150`, re-check 2 nit) | UI / Training | On a cold tap of Start for a routine that needs start options, a 0.1–0.3 s blank gap appears between the button's busy spinner ending and `StartRoutineSheet` opening. | open |

---

## 5. Other findings (stale text in closed / accepted rows; left untouched)

- **K8** (`resolved on the integration branch`): Issue text still notes `"Branches cut from 205cc25 still use 4310
  until they merge"`, which is obsolete.
- **K18** (`accepted for v1`): Issue text still says `"the app is dark only since 2026-12-06"`, which became outdated
  when `UI-theme` (`664568a`, 2026-12-08) restored Light and Dark themes (all 4 themes are now checked).
- **K29** (`fixed for db and ui; ...`): Status still says `"F1 branches fix theirs when they merge integration; ... Q4
  re-checks bare imports"`, though all F1 branches and Q4 have merged.
- **K42** (`fixed — 49fc646`): Status still says `"watch e2e/sync.spec.ts:285 on iphone-webkit in the batches"`; that
  test has been clean since batch 15, while the sibling `account-safety.spec.ts:177` WebKit reload cutoff is fixed on
  batch 19 (`origin/Kav1n/test-as177` `2ed8ae36`).
- **K51** (`**fixed** 2026-12-08 11:40 UTC`): Status still says `"the next batch confirms it"`, long since confirmed
  across batches 9–18.
