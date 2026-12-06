VERDICT: FIX NEEDED

# S1-review — Independent Review of Feature Specs B7a, B7c, B8 (and S1.md)

- **Reviewer:** Gemini 4 Carbon (High), independent family from drafter (Claude Opus 5.5)
- **Reviewed at:** `301fe9f` (`Kav1n/specs-s1`), 2026-12-06
- **Cross-checked against:** `PRD.md`, `ARCHITECTURE.md`, `ADR-0001`–`0007`, `docs/design/**`, `docs/task-specs/{_build-common,_feature-common,U1,B4a,B4b,B5a,B6a}.md`, sibling S2 drafts (`..\specs-s2\docs\task-specs\{B5b,B6b,B7b}.md`), and real unmerged code in `u1-shell`, `b1-core-schemas`, `b1b-domain-math`, `b2-data-pipeline`, and `b3-server`.

## Issue Counts by Severity

| Severity | Count | Scope breakdown |
| --- | ---: | --- |
| **blocker** | **9** | B7c (#1, #2, #6), B7a (#3, #4, #5), B7a/B7c/B8 × U1 (#7, #8), S1 × B4a/B4b/B6b (#9) |
| **major** | **11** | B7c (#10), B7a/B7c (#11), B8 (#12, #13, #14, #16), B7a/B8 (#15, #17), B7a (#18, #19, #20) |
| **minor** | **7** | B7a (#21, #23), B7a/B7c (#22), B7c (#24), B8 (#25, #26), B7a/B7c/B8 tests (#27) |
| **nit** | **4** | All three headers (#28), B7a (#29), B7c/B8 (#30), `vitest.config.ts` thresholds (#31) |
| **Total** | **31** | |

---

## B7a Size Assessment & Concrete Split (`B7a1` + `B7a2`)

**Assessment: One worker cannot reliably deliver `B7a.md` (`25,074 B`, 275 lines) in a single session at full Castiron quality.**
It is the largest spec in the repo (`B5a` 11.2 KB, `B7c` 13.1 KB, `B7b` 14.0 KB, `B6b` 16.7 KB, `B5b` 19.8 KB, `B8` 21.7 KB, `B6a` 21.8 KB) and spans **three `features/` directories + one `@castiron/core` module**, **11 routes/steps**, canvas/Blob JPEG downscaling + thumbnailing + local IndexedDB storage, a uPlot EWMA chart + outlier sheet + 8 measurement sparklines, a 4-mode safety-gated targets editor with custom macro splits, a 6-step session-drafted onboarding wizard, 3 Today cards, 1 settings section, and **15 Playwright story suites across 3 browsers × 2 viewports (~90+ E2E test runs)** plus 12 light/dark axe sweeps. See **Issue #20** below for the spec replacement.

### Recommended Split (both Wave F1, zero shared feature files, runnable in parallel)

| Part | Name & Model | Deliverables & Stories | Allowed paths | Depends on |
| --- | --- | --- | --- | --- |
| **`B7a1`** | **Onboarding, Targets & Wellbeing** (`claude-sonnet-5-5-high`, reviewer `gemini-4-neon-high`) | Routes `/welcome`, `/onboarding/$step`, `/targets`; `initialRouteRedirect`; Welcome + shared `lib/install.ts` (`ON-4`); 6-step onboarding (`ON-1`, `ON-2`, `WB-3`, `WB-4`, `WB-6`); `/targets` editor + custom split + floors + training-day shift + water + profile quick-edit (`TG-1`, `TG-4`, `TG-5`, `TG-6`); `/settings/wellbeing` + `useNumbersLight`; `LowIntakeCard` (`WB-5`); Today setup + low-intake cards; `More` Targets link; exports `useNumbersLight`, `LowIntakeCard`, `userFloorKcal`, `buildCheckInInput`, onboarding step slot. Reads latest trend weight via core `weightTrend` over `db`'s `bodyMetrics` (no import from `features/body`). | `apps/web/src/features/onboarding/**`, `apps/web/src/features/targets/**` (except `checkin/`), `apps/web/src/lib/install.ts` (+ test), `e2e/{onboarding,targets,wellbeing}-*.spec.ts`, shared `_feature-common.md` files | `U1`, `B4a`, `B1b` (with `B1c`/`C1`), `B2` |
| **`B7a2`** | **Body Metrics, Weight Trend & Progress Photos** (`claude-sonnet-5-5-high`, reviewer `gemini-4-neon-high`) | Routes `/body` (`?sheet=weight\|measure`), `/body/photos`; weigh-in sheet + outlier check + `weightTrend` derived cache + `useWeightTrend()` + uPlot EWMA chart/table (`BD-1`, `PR-5` data, `WB-2`); 8 measurements + `navyBodyFatPct` in `packages/core/src/body/navy.ts` (`BD-2`); local progress photos + compare slider (`BD-3`); Today `WeightTrendCard` (order 40), Quick Action `"Log weight"`, `More` Body link. Reads `settings.wellbeing.numbersLight` via `useSettings()` (no import from `features/targets`). | `apps/web/src/features/body/**`, `packages/core/src/body/navy.{ts,test.ts}`, `packages/core/src/body/index.ts`, `e2e/body-*.spec.ts`, `e2e/fixtures/body/**`, shared `_feature-common.md` files | `U1`, `B4a`, `B1b` (with `B1c`/`C1`), `B2` |

- **Downstream impact:** `B7c` and `B7b` depend on `B7a1 + B7a2`; `B8` depends on `B7a1` (plus `U1`, `B4b`, `B6a`); `B6b` depends on `B6a + B7a1`.

---

## Numbered Issues (Most Severe First)

### 1. [blocker] `docs/task-specs/B7c.md:65-66` & `docs/task-specs/B7c.md:76-79` — Wrong `previousTdee` / `previousTargets` inputs break weekly clamping & `keepCurrent`, and initial 14-day warm-up (`TG-2`) never triggers `proposal.status === 'hold'`

- **What is wrong:**
  1. `B7c.md:65-66` passes `previousTdee` from the `tdee` derived cache (which holds *today's* un-clamped `adaptiveTdee(today)`) instead of the last live `checkIns` record's published `tdee` (`dayTargets?.checkIn.tdee`), and passes `previousTargets` from `getDayTargets(today)` (whose `.targets` includes today's training-day shift) instead of `dayTargets?.base`. Passing cached `tdee` makes `clampWeeklyChange(estimate, estimate)` a no-op (bypassing `±max(100 kcal, 5%)` clamping) and causes `decideCheckIn(..., 'keepCurrent')` to overwrite the kept TDEE; passing shifted `.targets` bakes a training-day shift into the permanent weekly base.
  2. `B7c.md:76-79` renders the warm-up state only on `proposal.status === 'hold'` and reads `daysNeeded` from `proposal`'s adaptive data. In `checkin.ts`, `proposeCheckIn` returns `{ status: 'hold' }` **only** when `previousTdee?.source === 'adaptive'`; during initial 14-day warm-up (after onboarding's `initial` formula check-in, where `previousTdee.source === 'formula'`), Node verification proved `proposeCheckIn` returns `{ status: 'ok', kind: 'static' }` with `proposal.inputs.adaptive.status === 'hold'` and **`'daysNeeded' in proposal.inputs.adaptive === false`**. Initial warm-up never renders on `/check-in`, failing `TG-2`.
- **Evidence:**
  - `B7c.md:65-66`: `` `proposeCheckIn(buildCheckInInput(today))` from B7a, with `previousTdee` from the cache and `previousTargets` from `getDayTargets(today)`. ``
  - `b1b-domain-math/packages/core/src/nutrition/checkin.ts:195-210`: `if (adaptive.status === 'hold') { if (input.previousTdee?.source === 'adaptive' && !input.goalChange) { return { status: 'hold', adaptive }; } ... }` and `const clampedKcal = input.previousTdee?.source === 'adaptive' ? clampWeeklyChange(adaptive.estimateKcal, input.previousTdee.kcal) : adaptive.estimateKcal;`
  - `checkin.ts:318-328`: `summarizeAdaptive` copies `{ status, daysElapsed, weighInDays, completeFoodDays, coverage }` and omits `daysNeeded`.
  - `B4a.md:63`: `getDayTargets(day)` returns `{ targets, base, checkIn, shift } | null`.
- **Exact replacement text:**
  - Replace `B7c.md:65-66` with:
    > `- Call proposeCheckIn(buildCheckInInput(today)) from B7a, passing previousTdee: dayTargets?.checkIn.tdee ?? null (the published tdee on the last live checkIns row, never today's un-clamped tdee derived cache) and previousTargets: dayTargets?.base ?? null (unshifted base targets, never shifted dayTargets.targets). Incomplete days are excluded by core (completeIntakeDays); the page shows "6 of 7 complete days" from the same data.`
  - Replace `B7c.md:76-79` with:
    > `- **Warm-up / hold** (when proposal.status === 'hold' OR (proposal.status === 'ok' && proposal.inputs.adaptive?.status === 'hold')): "Adaptive expenditure is warming up" with "Days elapsed: 9 / 14 · Weigh-ins: 6 / 8 · Complete food days: 80% (need 70%)" read from useTdee(today) (adaptiveTdee's daysElapsed, weighInDays, coverage, daysNeeded) and TDEE_RULE (minDays 14, minWeighInDays 8, minIntakeCoverage 0.7), plus "Log {daysNeeded} more days to unlock your calibrated expenditure." followed by "Your starting formula targets stay active meanwhile." when adaptive.confidence === 'initial' or "Your current targets stay active meanwhile." when adaptive.confidence === 'held'. No Accept button.`

### 2. [blocker] `docs/task-specs/B7c.md:116-118` — `maintenanceBreakDue` passed `GOAL_RULE.breakScheduleWeeks` (an array) fails TypeScript compilation and always returns `false`

- **What is wrong:** `GOAL_RULE.breakScheduleWeeks` is `readonly [6, 12]`, whereas `maintenanceBreakDue`'s 3rd parameter is `scheduledWeeks: number = GOAL_RULE.maintenanceBreakWeeks` (`12`). Passing the tuple fails `tsc` (`TS2345`) and `Number.isFinite([6, 12])` returns `false` at runtime even after 11 months in a deficit (verified in Node).
- **Evidence:**
  - `B7c.md:116-117`: `` `maintenanceBreakDue(today, continuousDeficitStart(today, history), GOAL_RULE.breakScheduleWeeks)` ``
  - `b1b-domain-math/packages/core/src/nutrition/goals.ts:15,17`: `maintenanceBreakWeeks: 12, ... breakScheduleWeeks: [6, 12] as const,`
  - `b1b-domain-math/packages/core/src/nutrition/checkin.ts:53-60`: `export function maintenanceBreakDue(today: string, deficitStartDay: string | null, scheduledWeeks: number = GOAL_RULE.maintenanceBreakWeeks): boolean`
- **Exact replacement text (`B7c.md:116-118`):**
  > `8. **Maintenance break** (TG-7, Should). maintenanceBreakDue(today, continuousDeficitStart(today, history), GOAL_RULE.maintenanceBreakWeeks) with history built from live check-ins ({ effectiveFrom, energyKcal: targets.energyKcal, tdee, addBackKcal: inputs.budget?.addBackKcal }).`

### 3. [blocker] `docs/task-specs/B7a.md:155` & `docs/task-specs/B7a.md:101-110` — `waterTargetMl({..., overrideMl: null})` always returns `null`, and onboarding leaves `targets.waterMl` unset

- **What is wrong:** In `water.ts`, passing `overrideMl: null` explicitly means "disable water target" and returns `null`; only `overrideMl: undefined` (omitted) computes the `3,000 / 2,200 / 2,600 ml` profile default (verified in Node). In addition, `TARGETS_DEFAULTS.waterMl` is `null` (`B5a.md:64` shows water progress only when `targets.waterMl` is set), yet `B7a.md:106-110` never writes `targets.waterMl` on `"Start using Castiron"`, and `B7a.md:101` omits Fiber and Water on `/onboarding/summary` (`onboarding.md:134`).
- **Evidence:**
  - `B7a.md:155`: `` `waterTargetMl({equationSex, lifeStage, trainingHours: 0, overrideMl: null})` ``
  - `b1b-domain-math/packages/core/src/nutrition/water.ts:20-21`: `if (overrideMl !== undefined) { return overrideMl != null && ... ? Math.round(overrideMl) : null; }`
  - `docs/design/screens/onboarding.md:134`: `Macros: Protein (g), Carbs (g), Fat (g), Fiber (g), Water (ml / fl oz).`
- **Exact replacement text:**
  - In `B7a.md:101-102`, add Fiber (`proposal.targets.fiberG`) and Water (`waterTargetMl({ equationSex, lifeStage, trainingHours: 0 })`) to `/onboarding/summary`, and in `B7a.md:106-108` include `waterMl: mode === 'off' ? null : waterTargetMl({ equationSex, lifeStage, trainingHours: 0 })`.
  - Replace `B7a.md:154-156` with:
    > `- **Check-in weekday** (targets.checkInWeekday) and **water** (targets.waterMl): compute the profile default via waterTargetMl({ equationSex, lifeStage, trainingHours: 0 }) (with overrideMl omitted, never null), provide an override field plus "Use default" (writes that computed ml) and "Turn off water target" (writes waterMl: null).`

### 4. [blocker] `docs/task-specs/B7a.md:145-146` — Writing a day into `targets.belowFloorAck` violates the `z.boolean()` schema and aborts Dexie writes

- **What is wrong:** `B7a.md:146` says `"Use this target" writes targets.belowFloorAck (with the day)`, but `targets.ts` and `checkin.ts` type `belowFloorAck` strictly as `boolean`. Any string or object fails `parseRecord('targets', ...)` in `B4a`'s write path.
- **Evidence:**
  - `B7a.md:145-146`: `"Use this target" writes targets.belowFloorAck (with the day), "Keep safe floor" sets the target to the floor.`
  - `b1-core-schemas/packages/core/src/schema/tables/targets.ts:81`: `belowFloorAck: z.boolean(),`
  - `b1b-domain-math/packages/core/src/nutrition/checkin.ts:134`: `belowFloorAck?: boolean;`
- **Exact replacement text (`B7a.md:145-146`):**
  > `A target below it shows content.md §3.2 "Below-floor acknowledgement" with the checkbox; "Use this target" sets targets.belowFloorAck = true, while "Keep safe floor", raising manual energy at or above the floor, or leaving Manual mode resets targets.belowFloorAck = false.`

### 5. [blocker] `docs/task-specs/B7a.md:106-113, 121` — Selecting `"Just track"` (`goal: 'track'`) leaves `targets.mode: 'adaptive'`, so `getDayTargets` keeps returning old calorie targets

- **What is wrong:** `B7a.md:106` writes `mode: 'adaptive'` even when `goal === 'track'`. In `B4a.md:59`, `getDayTargets(day)` returns `null` only when `targets.mode === 'off'` or no check-in exists, so an existing user who switches to `"Just track"` still gets their prior check-in's calorie/macro targets on Today and Food.
- **Evidence:**
  - `B7a.md:106`: `` (`mode: 'adaptive'` unless the goal is "Just track", which writes `goal: 'track'`; ...) ``
  - `B4a.md:59`: `Returns null when targets.mode === 'off' or no check-in applies.`
  - `docs/design/screens/progress.md:158-159`: `/targets` puts `Off` in the Mode selector (`Adaptive | Static | Manual | Off`) and `Lose | Maintain | Gain` under Goal.
- **Exact replacement text:**
  - Replace `B7a.md:106` parenthetical with: `` (`mode: goal === 'track' ? 'off' : (focus === 'strength' ? 'off' : 'adaptive')`, `goal`) ``.
  - Replace `B7a.md:121-122` with:
    > `- **Goal and rate** (TG-1): when Mode is Adaptive or Static, Goal offers lose, maintain, gain (choosing Mode Off sets targets.mode = 'off' and targets.goal = 'track'), with the rate slider as on the onboarding goal step, plus an optional goal weight (targets.goalWeight, never used for projections; hidden in Numbers-light).`
  - Also update `B4a.md:59` (see Proposed Change #1) to return `null` when `targets.mode === 'off' || targets.goal === 'track'`.

### 6. [blocker] `docs/task-specs/B7c.md:46-48` — `getDerived` called with wrong 3-arg signature and non-table `'nutritionDaily'`, breaking `tdee` cache invalidation

- **What is wrong:** `B7c.md:46` calls `getDerived('tdee', key, compute)` (3 arguments) and lists `'nutritionDaily'` as an input. In `ARCHITECTURE.md` §6 and `B4a.md:66`, the signature is 4-arg `getDerived(key, inputTables, calcVersion, compute)`, and `meta.tableVersions` tracks only `SYNCED_TABLES` (`diaryEntries`, `dayStatus`, …), never derived keys like `'nutritionDaily'`. Passing `'nutritionDaily'` means food-diary or `dayStatus` edits never invalidate `tdee`.
- **Evidence:**
  - `B7c.md:46-48`: ``Through B4a's `getDerived('tdee', key, compute)` with an exported `calcVersion` ... Inputs: `nutritionDaily` (via `getNutritionDaily`), `bodyMetrics` ...``
  - `docs/ARCHITECTURE.md:591,604` & `docs/task-specs/B4a.md:66`: `getDerived<T>(key: string, inputTables: SyncedTableName[], calcVersion: string, compute: () => Promise<T>): Promise<T>`
- **Exact replacement text (`B7c.md:46-48`):**
  > `- Through B4a's getDerived(\`tdee:\${day}\`, ['diaryEntries', 'dayStatus', 'bodyMetrics', 'checkIns', 'targets', 'settings'], TDEE_CALC_VERSION, compute) (and useDerived with the same arguments), where TDEE_CALC_VERSION combines core's nutrition CALC_VERSION and body CALC_VERSION, and compute reads intake via getNutritionDaily and trend weight via B7a's weightTrend helper.`

### 7. [blocker] `docs/task-specs/B7a.md:237`, `docs/task-specs/B8.md:201-202`, `docs/task-specs/B7c.md:132` — Registry mismatches with `U1` (`MoreHub` duplicate rows and unconditional `QuickActionContribution`)

- **What is wrong:**
  1. `u1-shell/apps/web/src/app/MoreHub.tsx` already hardcodes `STATIC_MORE_ITEMS` for `/body`, `/body/photos`, `/targets`, `/account` (already displaying `syncCopy.desktopLabel`), `/data`, `/settings`, `/about`, and `/diagnostics`, and appends `registry.moreLinks` **without deduplicating by `to` or `id`**. Contributing `moreLinks` in `B7a` and `B8` renders duplicate iconless rows on `/more`.
  2. `u1-shell/apps/web/src/app/contributions.ts:40-50` defines `QuickActionContribution` with **no `visible` / `useVisible` hook**, and `TodayPage.tsx:134` uses a 6-column grid (`lg:grid-cols-6`, matching `ia.md:107`'s 6 actions). `B7c.md:132`'s `"a quick action 'Weekly check-in' visible only when due"` cannot hide when not due.
- **Evidence:**
  - `u1-shell/apps/web/src/app/MoreHub.tsx:32-122, 161-190`: `STATIC_MORE_ITEMS` contains `/body`, `/targets`, `/account`, `/data`, `/about`, `/diagnostics`; `buildGroups` pushes every `registry.moreLinks` item unconditionally.
  - `u1-shell/apps/web/src/app/contributions.ts:40-50`: `export interface QuickActionContribution { readonly id: string; readonly label: string; readonly to: string; readonly icon?: ...; readonly order?: number; }`
- **Exact replacement text:**
  - In `B8.md:200-202`, delete `moreLinks` (`MoreHub.tsx` already renders Account with live `syncCopy.desktopLabel`, Export & import, About, and Diagnostics).
  - In `B7a.md:237` (or in `U1` review before merge): update `MoreHub.tsx` so `moreLinks` whose `to` matches a `STATIC_MORE_ITEMS` entry override its `subtitle` (e.g., last weigh-in day on `/body`, hidden when `numbersLight` is on per `today.md:169`) instead of appending a duplicate row; only unmatched routes (such as `B7c`'s `/check-in`) append.
  - Replace `B7c.md:131-133` with:
    > `11. **Exports and contributions** (in features/targets/index.ts): the /check-in route, CheckInDueCard (Today card at order 10), moreLinks entry for /check-in (section 'tracking'), CommandContribution "Weekly check-in" (navigates to /check-in), useTdee, and useCheckInDue(). Do not add a quickActions entry (Today already surfaces CheckInDueCard when due, and QuickActionContribution is unconditional).`

### 8. [blocker] `docs/task-specs/B7a.md:46-49`, `docs/task-specs/B7c.md:37-39` vs `u1-shell/apps/web/src/ui/NumberField.tsx` — Numeric input contract clash

- **What is wrong:** `B7a` and `B7c` require every number field to parse raw text via `parseDecimal(text, { decimalSeparator: decimalSeparatorFor(locale) })` and reject mixed separators like `'1.234,5'` (`B7a.md:251`). However, U1's `NumberField` wraps React Aria's `AriaNumberField`, which controls `<Input>` via `@internationalized/number` (`value?: number`, `onChange?: (value: number) => void`), never exposes raw text to `parseDecimal`, and enables thousands grouping unless `formatOptions={{ useGrouping: false }}` is passed.
- **Evidence:**
  - `B7a.md:46-48`: ``Every number field in this task reads input with `parseDecimal(text, { decimalSeparator: decimalSeparatorFor(locale) })` and pre-fills with `new Intl.NumberFormat(locale, { useGrouping: false })` ``
  - `u1-shell/apps/web/src/ui/NumberField.tsx:13-38`: `export interface NumberFieldProps extends Omit<AriaNumberFieldProps, 'children'> ...`
- **Exact replacement text (`B7a.md:46-49` and `B7c.md:37-39`):**
  > `Every free-typed numeric input uses U1's TextField with inputMode="decimal", reading text via parseDecimal(text, { decimalSeparator: decimalSeparatorFor(locale) }) and pre-filling via new Intl.NumberFormat(locale, { useGrouping: false }) (rejecting grouped strings like '1.234,5'); slider or +/- stepper controls (NumberField) pass formatOptions={{ useGrouping: false }} and operate on numbers directly.`

### 9. [blocker] `docs/notes/S1.md:27,43,96-105,124` & `docs/task-specs/B7a.md:98-100` — Mutual punt on `ON-3` with S2's `B6b.md:99`, plus unapplied `B4a.md` / `B4b.md` prerequisites

- **What is wrong:**
  1. `B7a.md:98-100` leaves `/onboarding/program` (`ON-3`, Should) as an empty slot expecting `B6b` to implement it (`S1.md` Proposal 10), while S2's already-drafted `B6b.md:99` states `"Support programs created by B7a's ON-3 onboarding"` and omits `features/onboarding/**` from `Allowed paths` (`B6b.md:178`). Neither task implements `ON-3`.
  2. `STATUS.md:13` marks `B4a.md` and `B4b.md` as `"spec ready"`, so neither contains `S1.md`'s proposed photo/diagnostics/boot-snapshot or `verifyRecoveryKit`/`generatePassphrase`/`checkPassphrase`/`benchmarkKdf` exports yet. Moreover, `S1.md` Proposal 1's `getSettingsSnapshot()` omits `hasAnySyncedRecords: boolean` (needed synchronously by `B7a.md:57` per `ARCHITECTURE.md:190`), and Proposal 2 omits `fetchAccountSummary()` (`GET /api/account` for `B8.md:73-75`) and `normalizeRecoveryKey`.
- **Evidence:**
  - `B7a.md:98-100`: `` `program` (ON-3, Should): hidden. ... B7a ships the step slot ... that B6b can fill ``
  - `..\specs-s2\docs\task-specs\B6b.md:99`: `Support programs created by B7a's ON-3 onboarding, or when the user picks "Start program" from the directory.`
- **Exact replacement text:**
  - Before dispatching `B4a`, `B4b`, or `B6b`, apply Adjusted Proposals #1, #2, #3, and #10 (see table below): add `getBootSnapshot(): { settings: Settings; hasAnySyncedRecords: boolean }` + `restorePhoto` + `usePhotos` to `B4a.md`; add `fetchAccountSummary()`, `normalizeRecoveryKey`, and worker unwrap verification inside `verifyRecoveryKit` to `B4b.md`; and update `B6b.md` Deliverable 5 + `Allowed paths` (`apps/web/src/features/onboarding/programSlot.ts` or registration via `features/training/index.ts`) so `B6b` actually builds the `ON-3` step UI.

### 10. [major] `docs/task-specs/B7c.md:143-144` — Integration test asserts `2,725 ± 1 kcal` on `science.md`'s 21-day vector, which evaluates to `2,721.43 kcal` (`2,721 kcal`) with live EWMA trend weight

- **What is wrong:** `science.md`'s `2,725 kcal` unit-test vector holds `trendWeightKg = 90` constant, whereas seeding raw weigh-ins into IndexedDB feeds live EWMA `weightTrend` (`89.1885 kg` at day 21) into `adaptiveTdee`, yielding `2721.43 kcal` (`2,721 kcal` — outside `2,725 ± 1`, verified in Node against `b1b-domain-math`).
- **Evidence:**
  - `B7c.md:143-144`: ``seed science.md's 21-day vector (intake, weigh-ins, profile) and assert the `tdee` cache gives 2,725 ± 1 kcal``
  - `b1b-domain-math/docs/notes/B1b.md:46`: ``Production callers pass the current trend weight (`89.19 kg` at day 21, giving `2,721 kcal`, within 0.15%).``
- **Exact replacement text (`B7c.md:143-144`):**
  > `- **fake-indexeddb integration:** seed science.md's 21-day vector (intake, weigh-ins, profile) and assert the tdee cache matches adaptiveTdee with the live EWMA trend weight (2,721 ± 1 kcal, vs 2,725 ± 1 kcal in the fixed-90 kg unit test) and the page shows it;`

### 11. [major] `docs/task-specs/B7a.md:111-113, 118-120` & `docs/task-specs/B7c.md:80-94` — Unhandled `lowBmi` and `ackRequired` return statuses, missing `fiberG` in Manual mode, and unreadable proposed energy on `{ status: 'invalid' }`

- **What is wrong:**
  1. `energyGoal` (`goals.ts:60-64`) and `proposeCheckIn` (`checkin.ts:240`) return `{ status: 'lowBmi' }` when `goalWeightKg` BMI `< 18.5` or `goal === 'lose' && currentBmi <= 18.5`; neither `B7a` nor `B7c` handles `'lowBmi'`.
  2. `validateManualTargets` (`checkin.ts:385-409`) returns `adultTargetsOnly | invalid | lifeStage | ackRequired | ok`, and `DailyTargets` (`common.ts:440`, `screens/progress.md:157`) requires `fiberG`, yet `B7a.md:118-120` omits `ackRequired`, `adultTargetsOnly`, and the `fiberG` input.
  3. On `B7c.md:88-90`, `{ status: 'invalid' }` (`checkin.ts:290`) carries **no** proposed energy field, so comparing proposed energy to `customSplitMinimumKcal(...)` requires first running `proposeCheckIn` with `preset: 'balanced'`.
- **Evidence:**
  - `b1b-domain-math/packages/core/src/nutrition/checkin.ts:154-164, 240, 290, 385-409`: `CheckInProposal` includes `{ status: 'lowBmi' }` and `{ status: 'invalid' }` (no energy field); `ManualValidationResult` includes `{ status: 'ackRequired'; floorKcal: number }`.
  - `b1-core-schemas/packages/core/src/schema/common.ts:435-441`: `DailyTargets` requires `energyKcal`, `proteinG`, `carbsG`, `fatG`, `fiberG`.
- **Exact replacement text:**
  - In `B7a.md:111-112`, add `lowBmi` to the handled non-`ok` statuses (`"Weight-loss targets and goal weights below BMI 18.5 aren't offered; choose Maintain or adjust your goal weight"`).
  - Replace `B7a.md:118-120` with:
    > `Manual shows energy, protein, carbs, fat and fiber fields (targets.manual, with fiberG pre-filled as Math.round(energyKcal * 0.014)), validated by validateManualTargets: invalid and adultTargetsOnly block Save with the field/under-18 message, lifeStage {minimumKcal} blocks below the minimum, ackRequired {floorKcal} shows the below-floor acknowledgement block before Save can proceed, and ok {warnings} shows each warning inline (non-blocking). Goal-weight BMI < 18.5 or Lose at current BMI <= 18.5 (lowBmi) blocks Save with calm inline copy.`
  - In `B7c.md:80-94`, add a `lowBmi` state (`"Weight-loss targets pause at BMI 18.5 or below. Switch to Maintain on Targets."` with a link to `/targets`), and in `invalid` specify: `when targets.macros.preset === 'custom', compute fallbackProposal = proposeCheckIn({ ...input, macros: { ...input.macros, preset: 'balanced' } }); if fallbackProposal.status === 'ok' and fallbackProposal.targets.energyKcal < (customSplitMinimumKcal(...) ?? 0), show "Your custom split no longer fits the new energy target." and let Accept commit fallbackProposal.`

### 12. [major] `docs/task-specs/B8.md:121-125` — Mapping non-login `401 unauthorized` to `"Your session ended. Sign in again..."` misleads users on wrong recovery keys, expired recovery tokens, and wrong re-auth passphrases

- **What is wrong:** `b3-server` returns `401 unauthorized` across five distinct contexts: (a) `POST /api/auth/login` (wrong username/passphrase), (b) `POST /api/auth/recover/start` & `verifyRecoveryKit` (wrong username or recovery key — user is **signed out** on `/account/recover`!), (c) `POST /api/auth/recover/finish` (expired/used 10-min recovery token), (d) `provePassphrase` on `/passphrase`, `/recovery-kit`, and `DELETE /api/account` (wrong current passphrase), and (e) expired/revoked session cookies. Showing `"Your session ended. Sign in again to resume syncing."` for (b)–(d) tells the user the wrong thing.
- **Evidence:**
  - `B8.md:123-124`: `` `unauthorized` (login: the uniform content.md line; elsewhere "Your session ended. Sign in again to resume syncing.") ``
  - `b3-server/apps/server/src/routes/auth.ts:192-214, 237` & `account.ts:60-68`: `recover/start`, `recover/finish`, `passphrase`, `recovery-kit`, and `DELETE /api/account` all return `err(c, 401, 'unauthorized', ...)`.
- **Exact replacement text (`B8.md:121-125`):**
  > `Export errorCopy(code: ErrorCode, context: 'login' | 'recoverStart' | 'verifyKit' | 'recoverFinish' | 'reauth' | 'session' = 'session'): string backed by an exhaustive Record<ErrorCode, ...>. For unauthorized: 'login' -> content.md's uniform "Username or passphrase wasn't recognised."; 'recoverStart' -> "Username or recovery key wasn't recognised." (non-enumerating); 'verifyKit' -> "That recovery key didn't match this account."; 'recoverFinish' -> "Recovery session expired. Start recovery again."; 'reauth' -> "Current passphrase wasn't recognised."; 'session' -> "Your session ended. Sign in again to resume syncing."`

### 13. [major] `docs/task-specs/B8.md:84-87, 111` — Account forms omit `@castiron/core/text`'s `checkUsername` (`invalid_separators`, `reserved`, NFKC case-folding) and `@castiron/core/sync`'s `DeviceName` / `resetConfirmation`

- **What is wrong:** `B8.md:84` checks only `3–32 of a–z 0–9 _ . -`, missing `checkUsername`'s NFKC lowercase folding, leading/trailing/consecutive separator rejection (`.alice`, `al__ice`), and 13 reserved names (`admin`, `castiron`, `support`, …), which otherwise fail only on submit with generic `400 bad_request`. Similarly, `DeviceName` rejects C0/C1 control characters and `resetConfirmation(username)` is already in `@castiron/core/sync`.
- **Evidence:**
  - `b3-server/packages/core/src/text/username.ts:28-75`: `checkUsername(raw)` returns `UsernameCheckResult` with `'empty' | 'too_short' | 'too_long' | 'invalid_chars' | 'invalid_separators' | 'reserved'`.
  - `b3-server/packages/core/src/sync/protocol.ts:207-222, 440`: `DeviceName` and `resetConfirmation(username)`.
- **Exact replacement text (`B8.md:84-87` & `111`):**
  > `- **Fields:** username validated live with checkUsername from @castiron/core/text (folding case/NFKC into canonical lowercase and mapping all six UsernameError reasons: empty, too_short, too_long, invalid_chars, invalid_separators, reserved); passphrase 15–128 characters after NFKC via checkPassphrase; device name validated with DeviceName.safeParse from @castiron/core/sync (1–100 code points after trim, no control characters); reset confirmation matched against resetConfirmation(username) from @castiron/core/sync.`

### 14. [major] `docs/task-specs/B8.md:187-194` — Calling `useUpdateDeferral` hooks in a loop breaks `react-hooks/rules-of-hooks`, and showing a persistent toast during an active workout violates `ia.md` §4

- **What is wrong:** `u1-shell/eslint.config.js:134` enables `reactHooks.configs.flat.recommended` with `--max-warnings 0`, so looping over `registry.updateDeferrals` inside `ShellFrame` fails `npm run lint`. In addition, `ia.md:155` and `components.md:129, 226` forbid persistent update toasts from competing with `ActiveWorkoutBar` on 390×844 iPhone (`"Update toasts never appear mid-workout; they queue until the workout finishes or is discarded"`).
- **Evidence:**
  - `B8.md:189-190`: `while any contributed hook returns a message, the toast shows it without the Restart action and applyUpdate() is never called`
  - `docs/design/ia.md:155`: `Active workout banner ... Suppresses non-critical update toasts while active (PL-2).`
  - `docs/design/components.md:226`: `Update toasts never appear mid-workout; they queue until the workout finishes or is discarded.`
- **Exact replacement text (`B8.md:187-192`):**
  > `- Deferral: add optional useUpdateDeferral?: () => string | null to FeatureContributions. Evaluate each static registered hook in its own <UpdateDeferralProbe> child component (never calling hooks in a loop, keeping react-hooks/rules-of-hooks clean). While any probe reports a non-null message, Shell.tsx dismisses/suppresses the persistent castiron.sw.update toast so it never stacks above ActiveWorkoutBar (optionally announcing politely once via announcePolite), and applyUpdate() is a no-op; as soon as all probes return null while an update is waiting, Shell.tsx pushes the persistent "Update ready · Restart" toast.`

### 15. [major] `docs/task-specs/B7a.md:66-69` & `docs/task-specs/B8.md:66-68` — `beforeinstallprompt` fires at page load before lazy routes mount, and features may not import `app/pwa.ts`

- **What is wrong:** `u1-shell/apps/web/src/app/pwa.ts` has no `beforeinstallprompt` listener, both `/welcome` (`B7a`) and `/settings/storage` (`B8`) are lazy-loaded, and `B4a.md:119-120` forbids features from importing runtime code from `app/`. Listening inside lazy route components misses Chromium's startup `beforeinstallprompt` event.
- **Evidence:**
  - `u1-shell/apps/web/src/app/pwa.ts:1-66`: handles only `virtual:pwa-register`, not `beforeinstallprompt`.
  - `B4a.md:119-120`: `apps/web/src/features/*` may not import runtime values from `apps/web/src/app/*`.
- **Exact replacement text:**
  - Add `apps/web/src/lib/install.ts` (+ test) and a one-line `initInstallPrompt()` call in `apps/web/src/main.tsx` to **`B7a`'s (`B7a1`'s) Deliverables and Allowed paths**, capturing `beforeinstallprompt` and `appinstalled` at boot and exporting `useInstallPrompt()`, `isStandalone()`, and `isIosSafari()`. Have `B8.md:66-68, 196-198` import those helpers from `@/lib/install` (`B8` already depends on `B7a`).

### 16. [major] `docs/task-specs/B8.md:135-157` — Export omits plaintext notice, Import JSON lacks `40,960 B` / count / cross-table ID guards, and Hevy/Strong CSV import lacks bounds and column contracts

- **What is wrong:**
  1. `/data` (`B8.md:135-146`) never tells signed-in E2E-encrypted users that exported JSON/CSV/ZIP files are unencrypted plaintext.
  2. `B8.md:147-151` says `"parse in chunks off the main thread if over 5 MB"`, whereas standard `JSON.parse` is monolithic (use a Web Worker for `> 5 MB`), and `parseRecord` in `b1-core-schemas/packages/core/src/schema/registry.ts:108-127` does **not** enforce `MAX_RECORD_BYTES` (`40,960 B`) or cross-table ID uniqueness; importing and enqueuing a `> 40,960 B` record permanently wedges sync on `413 payload_too_large`.
  3. `B8.md:153-157` (`DP-3` CSV) omits file/row/workout size limits, omits naming B6a's `searchExercises` (`B6a.md:221`), and omits Hevy/Strong header columns.
- **Evidence:**
  - `B8.md:147-155`: `file picker (≤ 200 MB...), parse in chunks off the main thread if over 5 MB, B4a validates every record ... Hevy or Strong CSV ... auto-detect by header row`
  - `b1-core-schemas/packages/core/src/schema/registry.ts:108-127`: `parseRecord` checks Zod schema / `Envelope` only, not `40,960 B`.
- **Exact replacement text (`B8.md:135-157`):**
  > `- Show a calm notice at the top of Export: "Exports are unencrypted files so you can read and move them anywhere — store them somewhere safe." Sanitize ZIP entry names with isDay(day), safe pose slug, and UUID_RE.`
  > `- **Import JSON:** file picker (≤ 200 MB), parse inside a Web Worker when > 5 MB, cap total records at 250,000, and require B4a's import validator to reject any record with canonicalByteLength(record) > 40,960 or an id already bound to a different table before enqueueing.`
  > `- **Hevy or Strong CSV:** cap input at ≤ 25 MB and ≤ 100,000 rows; detect Strong by Date,Workout Name,Duration,Exercise Name,Set Order,Weight,Reps,... and Hevy by title,start_time,end_time,description,exercise_title,superset_id,exercise_notes,set_index,set_type,weight_kg|weight_lbs,reps,...; match exercises through B6a's exported searchExercises (B6a.md:221); split or reject any workout exceeding 40 exercises or canonicalByteLength > 40,960 B (K17).`

### 17. [major] `docs/task-specs/B8.md:136` & `docs/task-specs/B7a.md:198-200` — iOS Safari / standalone PWA Blob-URL premature revocation and `<input capture>` / `createImageBitmap` bugs

- **What is wrong:**
  1. Revoking a Blob URL immediately after `anchor.click()` (`B8.md:136`) aborts downloads in WebKit/iOS before the async download/share pipeline reads the blob; on iOS Home Screen standalone mode, multi-MB `.zip` `<a download>` behaviour is **unverified** (K5) and needs `navigator.share({ files })` when `navigator.canShare?.({ files })` is available.
  2. On `/body/photos` (`B7a.md:198`), `<input type="file" accept="image/*" capture>` (boolean `capture` attribute) forces the iOS camera directly and **prevents selecting existing photos from the iOS Photo Library** (MDN HTML `capture` attribute). Also, calling `createImageBitmap` without `{ imageOrientation: 'from-image' }` and `bitmap.close()` in `finally` risks sideways EXIF portraits and WebKit GPU memory exhaustion on 48 MP iPhone photos.
- **Evidence:**
  - `B8.md:136`: ``saved with an `<a download>` Blob URL (revoked after use); iOS opens the share sheet through the same link.``
  - `B7a.md:198`: ``Capture via `<input type="file" accept="image/*" capture>`; decode with `createImageBitmap`...``
- **Exact replacement text:**
  - Replace `B8.md:136-137` with: `saved via a helper that offers navigator.share({ files: [file] }) on iOS standalone when navigator.canShare?.({ files: [file] }) is true and otherwise triggers <a download>, revoking the object URL via setTimeout(..., 60_000) (never synchronously after click()).`
  - Replace `B7a.md:198-200` with: `Select or take a photo via <input type="file" accept="image/*"> (omit bare capture so iOS offers both Photo Library and Take Photo, or provide separate "Choose photo" and "Take photo" inputs); decode via createImageBitmap(file, { imageOrientation: 'from-image' }), draw to canvas (stripping all EXIF/GPS metadata), always call bitmap.close() in a finally block and zero canvas dimensions after blob encoding.`

### 18. [major] `docs/task-specs/B7a.md:218-221, 239-240` — Passing automatic completeness into `IntakeDay.complete` silences the `WB-5` 14-day low-intake safety card

- **What is wrong:** `lowIntakeCheckIn` (`checkin.ts:89,95`) skips only `day.complete === false` (explicit **manual** incomplete override), whereas `completeIntakeDays` (`completeness.ts:35-44`) auto-flags days `< 50%` of the 28-day median when `day.complete == null`. If `B7a` maps `B4a`'s derived auto-completeness boolean into `IntakeDay.complete` instead of raw `dayStatus.complete` (`boolean | null`), any user whose intake drops from 2,200 kcal to 800 kcal/day has every day auto-marked `complete: false`, **completely silencing `LowIntakeCard` (`WB-5`)**.
- **Evidence:**
  - `B7a.md:218-220`: `` `lowIntakeCheckIn(today, intake, floorKcal)` with `intake` from `getNutritionDaily` ... Incomplete and unlogged days are excluded by core``
  - `b1b-domain-math/packages/core/src/nutrition/checkin.ts:89,95`: `if (day && day.logged && day.complete !== false ...)` (vs `completeness.ts:35-44` where `day.complete == null` triggers the `< 50%` median check).
- **Exact replacement text (`B7a.md:218-220` & `239-240`):**
  > `Map each IntakeDay with complete: dayStatus?.complete ?? null (the user's manual dayStatus override: true | false | null — never pre-computing automatic < 50% completeness into complete: false, which would silence lowIntakeCheckIn on sharp intake drops).`

### 19. [major] `docs/task-specs/B7a.md:81-84, 91, 104-110, 231-234` — Contradictions on `WeightTrendCard` in Numbers-light, Today card ordering, `Strength training` focus, imperial `ft/in` height, and re-running onboarding

- **What is wrong:**
  1. `B7a.md:233-234` is self-contradictory (`"omitted entirely in Numbers-light, which shows a 'Log weigh-in' button instead"`); `today.md:90,97` omits the Weight Trend card completely in Numbers-light (`Log weight` is already in Quick Actions).
  2. `u1-shell/apps/web/src/features/today/todayCardsStorage.ts:71-85` places IDs in `pref.order` **ahead** of unmentioned cards, so writing `['training', 'nutrition']` buries `order: 10` notice cards (`LowIntakeCard`, `CheckInDueCard`) below content cards unless notice IDs stay first or `order < 20` is pinned.
  3. `onboarding.md:97, 106` specifies `ft` + `in` inputs when `units.length === 'in'` and sets `targets.mode = 'off'` when focus is `Strength training`.
  4. Re-running onboarding (`B7a.md:60-61, 109-110`) writes a brand-new `kind: 'initial'` formula check-in, wiping an existing user's calibrated adaptive TDEE instead of running `goalChange: true` with `previousTdee`/`previousTargets`.
- **Evidence:**
  - `B7a.md:233-234`: `the weight trend card (order 40: latest trend and 7-day change, omitted entirely in Numbers-light, which shows a "Log weigh-in" button instead).`
  - `docs/design/screens/today.md:97`: `Numbers-light variant: Weight Trend card is omitted entirely...`
  - `docs/design/screens/onboarding.md:97, 106`: `Height (cm or ft/in) ... Strength training -> Today card order puts Workout first; Nutrition targets default to Off unless user opts in at step 4.`
- **Exact replacement text:**
  - `B7a.md:82-84`: when focus is `strength`, default step 4 (`goal`) to `"Just track"` (`mode: 'off'`); when writing `castiron.today.cards`, write only content-card order after notice-tier IDs (or keep `order: 10` cards pinned first).
  - `B7a.md:86`: when `settings.units.length === 'in'`, render `ft` (integer) + `in` (decimal) fields converted to canonical `heightCm`.
  - `B7a.md:109-110`: when `settings.onboardingCompletedAt !== null` and a live check-in exists, call `proposeCheckIn({ ..., goalChange: true, previousTdee: dayTargets?.checkIn.tdee ?? null, previousTargets: dayTargets?.base ?? null })` so re-running setup preserves calibrated expenditure.
  - `B7a.md:233-234`: `the weight trend card (order 40: latest trend and 7-day change; omitted completely when Numbers-light is on — Quick Action "Log weight" remains available).`

### 20. [major] `docs/task-specs/B7a.md:1-275` & `docs/task-specs/B7a.md:188-192` — Oversized single-worker scope (25.1 KB) and unspecified US Navy circumference formula

- **What is wrong:** Beyond the 25.1 KB multi-area scope analyzed in **B7a Size Assessment** above, `B7a.md:188-192` tells the worker to implement `"US Navy circumference equations, with tests against published worked examples"`, but `docs/research/science.md` does **not** contain the US Navy equations, leaving Hodgdon & Beckett (1984) metric log10 Siri vs DoD Instruction 1308.3 centimeter/inch rounding ambiguous.
- **Evidence:**
  - `B7a.md:189-191`: ``using a new pure function `navyBodyFatPct({equationSex, heightCm, waistCm, neckCm, hipsCm})` in `packages/core/src/body/navy.ts` (US Navy circumference equations, with tests against published worked examples...)``
- **Exact replacement text:**
  - Split `B7a.md` into `B7a1.md` and `B7a2.md` per the **B7a Size Assessment** table above.
  - In `B7a2.md` Deliverable 6 (`navy.ts`), specify the exact Hodgdon & Beckett (1984) metric equations (cm):
    - Male: `495 / (1.0324 - 0.19077 * Math.log10(waistCm - neckCm) + 0.15456 * Math.log10(heightCm)) - 450` (require `waistCm > neckCm`).
    - Female: `495 / (1.29579 - 0.35004 * Math.log10(waistCm + hipsCm - neckCm) + 0.22100 * Math.log10(heightCm)) - 450` (require ` hipsCm != null && waistCm + hipsCm > neckCm`).
    - Return `null` when `equationSex === 'neither'`, under 18 (`WB-3` — hide UI button under 18 too), inputs outside `heightCm` 100–275 / circumferences 15–300 cm, or computed result outside `[2, 70]%`; round display to `0.1%`; mark primary-source constant check under `KNOWN_ISSUES` K6.

### 21. [minor] `docs/task-specs/B7a.md:127-129` — Custom split `"g per kg of reference weight"` label condition ignores logged `bodyFatPct`

- **What is wrong:** `B7a.md:127-128` says to label protein `"g per kg of reference weight"` whenever BMI ≥ 30 outside lean-mass mode, but `macros.ts:65-69` uses BMI-25 reference weight **only** when `!leanMassMode && bodyFatPct == null && bmi >= 30` (when `bodyFatPct != null` with `leanMassMode: false`, `proteinBasisKg === weightKg`).
- **Evidence:**
  - `b1b-domain-math/packages/core/src/nutrition/macros.ts:65-69`: `else if (bodyFatPct == null && heightCm != null && bmi(weightKg, heightCm) >= 30) { proteinBasisKg = bmi25WeightKg(heightCm); }`
- **Exact replacement text (`B7a.md:127-128`):**
  > `labelled "g per kg of lean mass" when leanMassMode && bodyFatPct != null, "g per kg of reference weight" when !leanMassMode && bodyFatPct == null && bmi >= 30 (i.e., Math.abs(result.proteinBasisKg - weightKg) > 1e-6), and "g per kg of body weight" otherwise`

### 22. [minor] `docs/task-specs/B7a.md:235-236` & `docs/task-specs/B7c.md:132-133` — Invented single-key shortcuts (`b`, `n`, `m`, `p`, `a`, `k`) contradict `docs/design/ia.md` §5, and `/body` lacks a sheet search param

- **What is wrong:** `ia.md:176` explicitly states `"no n shortcut outside /food in v1"` and defines the full v1 single-key shortcut table (`g t/f/w/p/m`, `/`, `?`, `n` on `/food` only, `Space` on `/workout/active`). Also, Quick Action `"Log weight"` needs `/body?sheet=weight` (validated via Zod search schema) to auto-open the weigh-in sheet when navigated from `/today`.
- **Evidence:**
  - `docs/design/ia.md:176`: `(no n shortcut outside /food in v1)`
  - `B7a.md:235-236`: `with the global shortcut b. Commands scoped to /body: n (new weigh-in), m (new measurement), p (photos).`
- **Exact replacement text:**
  - Validate optional search param `sheet?: 'weight' | 'measure'` on `/body` (`B7a.md:55`) so `"Log weight"` navigates to `/body?sheet=weight`; register Command Palette commands (`Log weight`, `Log measurement`, `Progress photos`, `Accept check-in`, `Keep current targets`) **without** single-key `shortcut` bindings in v1 (matching `ia.md` §5).

### 23. [minor] `docs/task-specs/B7a.md:176-179, 196` — Missing `All` chart range, unspecified `from` point for `weeklyWeightRate`, and Numbers-light weight exposure on Photo Compare

- **What is wrong:** `screens/body.md:20` specifies `30D | 90D | 1Y | All` (`B7a.md:178` omits `All`); `weeklyWeightRate(from, to)` (`trend.ts:55`) takes two `WeightTrendPoint`s without `B7a.md:176-177` specifying which prior point is `from`; and `screens/body.md:70` shows `"Date + trend weight"` on `/body/photos` compare, which `B7a.md:196` forgets to hide when Numbers-light is on.
- **Evidence:**
  - `docs/design/screens/body.md:20, 70`: `Range SegmentedControl: 30D (default) | 90D | 1Y | All` and `Labels: Date + trend weight on that day (if logged and Numbers-light is off).`
  - `b1b-domain-math/packages/core/src/body/trend.ts:55`: `export function weeklyWeightRate(from: WeightTrendPoint, to: WeightTrendPoint): number | null`
- **Exact replacement text:**
  - In `B7a.md:176-179`: pass `to = points.at(-1)` and `from` = latest point in `points` with `day <= addDays(to.day, -7)` into `weeklyWeightRate(from, to)`, and offer ranges `30D | 90D | 1Y | All`.
  - In `B7a.md:196`: append `"(show each photo's date, plus that day's trend weight only when Numbers-light is off)"`.

### 24. [minor] `docs/task-specs/B7c.md:31, 112-114` — Barrel circular-import risk in `features/targets/index.ts` and `"Undo last check-in"` deleting `goalChange` without reverting `targets`

- **What is wrong:** `features/targets/index.ts` re-exports `B7c`'s `checkin/` module; if `checkin/*` imports `buildCheckInInput` / `useNumbersLight` / `LowIntakeCard` back from `features/targets/index.ts`, it creates a Rollup/ESLint barrel cycle. Also, `B7c.md:112` lets `/check-in`'s `"Undo last check-in"` tombstone a `goalChange` check-in without restoring the `targets` singleton (`targets.goal`, `targets.mode`), leaving `targets` and `checkIns` out of sync.
- **Evidence:**
  - `B7c.md:9-10, 31, 112`: `registered through targets/index.ts` ... `B7a's exports (features/targets/index.ts...)` ... `Deletes the latest live adaptive or goalChange record`.
- **Exact replacement text:**
  - In `B7a.md:239-241` & `B7c.md:31`: fix internal module paths `features/targets/checkInInput.ts` and `features/targets/wellbeing/{useNumbersLight.ts,LowIntakeCard.tsx}` so `features/targets/checkin/*` imports them via relative `../` paths rather than `../index.ts`.
  - In `B7c.md:112`: scope `/check-in`'s `"Undo last check-in"` to the latest live `kind: 'adaptive'` weekly check-in (edits on `/targets` have their own transactional Undo that restores `targets`).

### 25. [minor] `docs/task-specs/B8.md:75-78` — `AC-6` 90-day recovery-kit Today card has no offline account creation timestamp when `settings.recoveryKitCheckedAt === null`

- **What is wrong:** `syncState.identity` (`ARCHITECTURE.md:531`) stores `{ userId, username, sessionId, dekGen, e2e }` with **no `createdAt`**, and a Today notice card must never issue a network `GET /api/account` on `/today` mount.
- **Evidence:**
  - `B8.md:75-76`: `due when settings.recoveryKitCheckedAt (or, when null, the account creation time) is 90 or more days ago`
  - `docs/ARCHITECTURE.md:531`: `identity: { userId, username, sessionId, dekGen, e2e } | null`
- **Exact replacement text (`B8.md:75-77`, `100`, `111`, plus `B4b.md`):**
  > `Set settings.recoveryKitCheckedAt = now on signup, recover, kit rotation, and encryption reset; have B4b cache createdAt?: string on syncState.identity whenever /api/account or signup completes; evaluate AC-6 offline from settings.recoveryKitCheckedAt ?? identity?.createdAt ?? null (not due when both are null).`

### 26. [minor] `docs/task-specs/B8.md:162-169, 236-237` — `__APP_VERSION__` reads `apps/web/package.json` instead of root `package.json`, `gen-oss-notices.mjs` omits `@castiron/core` runtime deps (`zod`), and `.d.ts` path is unnamed

- **What is wrong:** `ARCHITECTURE.md:1166` defines the release version on the root `package.json`, not `apps/web/package.json`; `apps/web/package.json` lists `"@castiron/core": "*"` while `zod` lives in `packages/core/package.json` (`account-settings-data.md:166` explicitly expects `Zod` in OSS notices); and `Allowed paths` omits `apps/web/src/vite-env.d.ts`.
- **Evidence:**
  - `B8.md:162, 168-169`: `` `__APP_VERSION__` (from `apps/web/package.json`) `` ... ``every `dependencies` entry of `apps/web/package.json` has a notice``
  - `docs/ARCHITECTURE.md:1166`: `` `__APP_VERSION__` from the root `package.json` ``
  - `docs/design/screens/account-settings-data.md:166`: `React, TanStack Router, Dexie, uPlot, Zod, Argon2 WASM...`
- **Exact replacement text (`B8.md:162-169, 236-237`):**
  > `Read __APP_VERSION__ from root package.json (if B4b has not already defined it), declare globals in apps/web/src/vite-env.d.ts (added to Allowed paths), lazy-load oss-notices.json on /about/licenses, and have scripts/gen-oss-notices.mjs + its completeness test cover the transitive production closure of both apps/web/package.json and packages/core/package.json (excluding @castiron/* workspace self-packages, so zod is included).`

### 27. [minor] `docs/task-specs/B7a.md:256-266`, `B7c.md:136-154`, `B8.md:208-229` — Vague `"in under 2 minutes of scripted input"` test and missing negative test cases

- **What is wrong:** Automated Playwright keyboard input completes in ~2 seconds, so `"in under 2 minutes of scripted input"` (`B7a.md:258`) can never meaningfully fail, while high-risk negative paths lack explicit tests.
- **Evidence:**
  - `B7a.md:257-258`: `ON-2 (all steps by keyboard in under 2 minutes of scripted input, then Today shows the targets)`
- **Exact replacement text:**
  - Replace `B7a.md:257-258` `ON-2` with: `ON-2 (5 visible steps, <= 4 required controls per step, focus lands on each step's h1 on Next/Back, sessionStorage draft survives mid-flow page reload, keyboard-only completion writes targets + initial check-in + weight metric)`.
  - Add negative tests:
    - **`B7a`:** age `< 13` blocks Next and offers only Skip setup; `lowBmi` goal weight rejected; seeded `v: 2` `targets` row renders read-only guard; JPEG re-encode strips APP1 EXIF/GPS bytes (`0xFFE1` absent); `> 25 MB` / corrupt image and mocked `QuotaExceededError` leave zero half-written photo rows.
    - **`B7c`:** weekly clamping test (`> 200 kcal` jump clamped against `checkIn.tdee`, not un-clamped cache); `decideCheckIn` `unsafe` blocks write; seeded `v: 2` `checkIns` row disables Accept.
    - **`B8`:** import rejects a `> 40,960 B` record and cross-table duplicate UUID without wedging sync; CSV import Undo removes all imported workouts/sets; `401` on `recoverStart` vs `verifyKit` vs `reauth` vs `session` renders distinct copy; Diagnostics Copy report omits a seeded canary passphrase/recovery-key/username string.

### 28. [nit] `docs/task-specs/B7a.md:4`, `B7c.md:4`, `B8.md:4` — Header labels reviewer model as `fallback:` instead of `reviewer:`

- **What is wrong:** Following `B5a.md:4`/`B6a.md:4`, all three headers write `(fallback: <model>)`, whereas the S1 brief specifies author + reviewer (`B5b.md`, `B6b.md`, and `B7b.md` in `specs-s2` write `(reviewer: <model>)`).
- **Evidence:** `B7a.md:4`: `- Model: claude-sonnet-5-5-high (fallback: gemini-4-neon-high).`
- **Exact replacement text:** Change `fallback:` to `reviewer:` on line 4 of `B7a.md`, `B7c.md`, and `B8.md`.

### 29. [nit] `docs/task-specs/B7a.md:110, 152, 161-162` — Unstated `StampInput<'checkIns'>` required `id` / `note: ''` fields and `targets.trainingDayShift.pct` `0..50` schema cap

- **What is wrong:** `StampInput<'checkIns'>` requires explicit `id` (`newId()`) and `note: ''`, while `decideCheckIn` returns `CheckInRecordDraft` without `id`/`note`; and `targets.ts:77` caps `trainingDayShift.pct` at `50` (`z.number().min(0).max(50)`), tighter than `goals.ts:138` (`<= 100`).
- **Evidence:** `b1-core-schemas/packages/core/src/schema/tables/targets.ts:77`: `pct: z.number().min(0).max(50)` and `checkIns.ts:59`: `note: Note`.
- **Exact replacement text:** In `B7a.md:110, 161-162`, state `put('checkIns', { id: newId(), ...decision.record, note: '' })`; in `B7a.md:152`, bound the shift input to `0–50%` (matching `targets` schema).

### 30. [nit] `docs/task-specs/B7c.md:90` & `docs/task-specs/B8.md:117-118` — Copy edge cases (`"calorie target"` in `kJ` mode and `Retry-After: 0` / missing header)

- **What is wrong:** `B7c.md:90` hardcodes `"calorie target"` even when `settings.units.energy === 'kj'` (`B7a.md:141` uses `"energy target"`), and `B8.md:118`'s `ceil(seconds / 60)` yields `0 minutes` on `Retry-After: 0` or `NaN` if a reverse proxy strips `Retry-After`.
- **Evidence:** `B7c.md:90`: `"Your custom split no longer fits the new calorie target."`; `B8.md:118`: `with N = ceil(seconds / 60).`
- **Exact replacement text:** Use `"energy target"` in `B7c.md:90`; in `B8.md:118`, use `N = Math.max(1, Math.ceil(seconds / 60))`, falling back to `"Too many attempts. Try again in a few minutes."` when `Retry-After` is absent.

### 31. [nit] `docs/task-specs/_feature-common.md:90` vs multi-folder coverage lines in `vitest.config.ts`

- **What is wrong:** `_feature-common.md:90, 106` tells each task to touch `"the one coverage line in the root vitest.config.ts"`, whereas `B7a` owns 3 feature folders (`onboarding`, `body`, `targets`), `B7c` shares `targets`, and `B8` owns 2 (`settings`, `account`).
- **Evidence:** `_feature-common.md:90`: `add 'apps/web/src/features/<area>/**': { lines: 80 } ... Touch only that line.`
- **Exact replacement text:** State under `Allowed paths` that `B7a1` adds `onboarding` + `targets`, `B7a2` adds `body`, `B7c` adds none (covered by `targets`), and `B8` adds both `settings` and `account`.

---

## Judgement of the 22 `Decision (drafter)` Items (`docs/notes/S1.md:33-69`)

| # | Drafter decision (`S1.md`) | Call | Supporting doc/code lines & exact adjustment |
| ---: | --- | --- | --- |
| 1 | Area split: `B7a` owns `onboarding/`, `body/`, `targets/` (except `checkin/`); `B7c` owns `targets/checkin/`; `B7b` keeps `progress/`. | **Accept** (with `B7a1`/`B7a2` split) | Matches `u1-shell/apps/web/src/app/registry.ts:12-19` (`features/targets/index.ts` already exists) and `specs-s2/docs/task-specs/B7b.md:9`. Split `B7a` into `B7a1` (`onboarding` + `targets`) and `B7a2` (`body`) per Issue #20. |
| 2 | First-run `initialRouteRedirect`: `onboardingCompletedAt === null` and no synced records from B4a's synchronous `boot()` snapshot; Skip writes `onboardingCompletedAt` + `mode: 'off'`. | **Adjust** | `ARCHITECTURE.md:190` requires checking both `onboardingCompletedAt === null` and zero synced records; `S1.md` Proposal 1's `getSettingsSnapshot()` omits `hasAnySyncedRecords: boolean`. Rename to `getBootSnapshot(): { settings: Settings; hasAnySyncedRecords: boolean }` (Issue #9). |
| 3 | Session draft in `sessionStorage` (`castiron.onboarding.draft`), units written immediately, rest in one transaction on finish. | **Adjust** | Good `sessionStorage` choice (avoids `DEVICE_KEYS`), but the finish transaction must also set `targets.waterMl` (without `overrideMl: null`, Issue #3), set `targets.mode = 'off'` when `goal === 'track'` or `focus === 'strength'` (Issues #5, #19), and use `goalChange: true` with `previousTdee`/`previousTargets` on re-run (`onboardingCompletedAt !== null`, Issue #19). |
| 4 | Focus answer only orders default Today cards (`castiron.today.cards`). | **Adjust** | Contradicts `onboarding.md:106` (`Strength training` defaults nutrition targets to `Off`) and `u1-shell/apps/web/src/features/today/todayCardsStorage.ts:71-85` (writing content IDs first buries `order: 10` notice cards). Default step 4 to `"Just track"` (`mode: 'off'`) for `strength`, and keep notice-tier IDs ahead of content IDs (Issue #19). |
| 5 | Program step (`ON-3`) hidden with an exported step slot for `B6b`. | **Adjust** | `..\specs-s2\docs\task-specs\B6b.md:99` currently assumes `B7a` built `ON-3`! Keep the exported slot in `B7a1`, and explicitly update `B6b.md` Deliverable 5 + `Allowed paths` before dispatching `B6b` (Issue #9). |
| 6 | `B7a` builds welcome install tip; `B8` builds Today iOS install card and storage install status. | **Adjust** | UI split is clean, but `beforeinstallprompt` fires at page load before lazy `/settings/storage` mounts (`u1-shell/apps/web/src/app/pwa.ts` does not capture it). Put shared capture + `useInstallPrompt()` in `apps/web/src/lib/install.ts` (`B7a1`), reused by `B8` (Issue #15). |
| 7 | `"Finish setting up targets"` Today notice card after skipped setup. | **Adjust** | `B7a.md:231-232` triggers on `targets.mode === 'off' && onboarding was skipped`, which nag-prompts users who intentionally chose `"Just track"` (`ON-1` / `onboarding.md:112`). Show only when `settings.profile.equationSex === null && settings.onboardingCompletedAt !== null` (and persist dismiss in `DEVICE_KEYS` or `sessionStorage`). |
| 8 | K22 fallback copy on `/targets`, custom-split fit warning, and `B7c`'s two `invalid` strings. | **Adjust** | Change `"calorie target"` to `"energy target"` in `B7c.md:90` (`kJ` support, Issue #30), and specify computing `proposeCheckIn` with `preset: 'balanced'` first on `B7c` `invalid` because `{ status: 'invalid' }` (`checkin.ts:290`) has no energy field (Issue #11). |
| 9 | Water default uses `trainingHours: 0` until B6 exposes a training-hours helper. | **Adjust** | `trainingHours: 0` is fine for v1 (`PRD.md:196`), **but** `B7a.md:155` passes `overrideMl: null`, which makes `waterTargetMl` (`water.ts:20`) return `null`! Omit `overrideMl` (`undefined`) when computing the default (Issue #3). |
| 10 | US Navy body-fat estimate in `packages/core/src/body/navy.ts`; hidden for `neither`. | **Adjust** | Placement and hiding for `neither` match `body.md:45`, `WB-1`, and `ARCHITECTURE.md` §2.1, **but** `science.md` has no Navy equations: write out exact Hodgdon & Beckett (1984) metric formulas, input/output bounds, and hide under 18 (`WB-3`) (Issue #20). |
| 11 | Photos downscaled to `2048 px` (JPEG `0.85`) with `320 px` thumb; `25 MB` input cap. | **Adjust** | Dimensions/cap match `ARCHITECTURE.md:454` and `body.md:57`, **but** drop bare `capture` on `<input type="file">` (blocks iOS Photo Library, MDN), pass `{ imageOrientation: 'from-image' }`, and `bitmap.close()` in `finally` (Issue #17). |
| 12 | Low-intake window: 20 days of `nutritionDaily` (`7 × 14`), runs whenever a floor exists; `resources.ts` with K6 header. | **Adjust** | 20-day window matches `LOW_INTAKE_RULE` (`checkin.ts:28-32`) and running across all modes matches `PRD.md:277`, **but** `IntakeDay.complete` must come from manual `dayStatus.complete` (`boolean | null`), never auto `< 50%` completeness (Issue #18). |
| 13 | `B7a` global shortcut `b` and `/body` commands `n`, `m`, `p`; `B7c` `/check-in` commands `a`, `k`. | **Reject** | Directly violates `docs/design/ia.md:176` (`"no n shortcut outside /food in v1"`) and invents single-key shortcuts outside `ia.md` §5. Keep Command Palette actions without single-key shortcuts (Issue #22). |
| 14 | `Keep current` appends an `adaptive` record via `decideCheckIn(..., 'keepCurrent')`; `TG-7` `"Continue current goal"` needs no storage. | **Accept** | Matches `b1b-domain-math/packages/core/src/nutrition/checkin.ts:434-441` and `docs/notes/B1b.md:122` (once Issue #1's `previousTdee`/`previousTargets` fix is applied). |
| 15 | `AC-6` gets a Today notice card with 14-day device-local snooze; null check date falls back to account creation time. | **Adjust** | Today card + snooze are great UX, **but** `syncState.identity` (`ARCHITECTURE.md:531`) lacks `createdAt` offline. Set `recoveryKitCheckedAt` on `signup`/`recover`/`kit`/`reset` and cache `createdAt` in `syncState.identity` (Issue #25). |
| 16 | Kit verification as `B4b` operation `verifyRecoveryKit(username, recoveryKey)`, counted toward rate limit. | **Adjust** | Good boundary (`B3` has no separate verify endpoint, `auth.ts:192`), **but** `B4b` must also test-unwrap `wrappedDekRec` with the derived KEK in `crypto.worker` before discarding the token, and `401` must say `"That recovery key didn't match this account."` (Issue #12). |
| 17 | Error copy for the six `ARCHITECTURE.md` §8.1 codes `content.md` lacks (`B8` Deliverable 7). | **Adjust** | The 6 new strings are calm and accurate, **but** `unauthorized` needs 5 non-login contexts (`recoverStart`, `verifyKit`, `recoverFinish`, `reauth`, `session`) instead of one `"Your session ended..."` string (Issue #12). |
| 18 | No photo ZIP import in v1; listed as follow-up. | **Accept** | Matches `PRD.md:247` (`DP-2` specifies JSON export import only) and `screens/account-settings-data.md:140`. |
| 19 | OSS notices generated by `scripts/gen-oss-notices.mjs` into committed JSON, with completeness test. | **Adjust** | Walk transitive production dependencies of **both** `apps/web` and `packages/core` (skipping `@castiron/*`, so `zod` is included per `account-settings-data.md:166`), and lazy-load the JSON on `/about/licenses` (Issue #26). |
| 20 | Update deferral via optional `useUpdateDeferral` contribution field read by `Shell.tsx`. | **Adjust** | Right architecture boundary (`B4a.md:119-120`), **but** run hooks via `<UpdateDeferralProbe>` components (not in a loop, avoiding `react-hooks/rules-of-hooks`) and suppress the persistent toast during an active workout per `ia.md:155` & `components.md:226` (Issue #14). |
| 21 | `__APP_VERSION__` / `__BUILD_HASH__` added by `B8` if absent. | **Adjust** | Read `__APP_VERSION__` from **root** `package.json` (`ARCHITECTURE.md:1166`, not `apps/web/package.json`) and list `apps/web/src/vite-env.d.ts` in `Allowed paths` (Issue #26). |
| 22 | Lockout copy uses `Retry-After` minutes rounded up, never client math. | **Adjust** | Matches `b3-server/apps/server/src/rate-limit.ts:19-20, 128`; clamp to `Math.max(1, Math.ceil(seconds / 60))` with a fallback string when `Retry-After` is missing (Issue #30). |

---

## Judgement of the 10 Proposed Changes (`docs/notes/S1.md:96-125`)

| # | Target doc / spec (`S1.md`) | Call | Supporting doc/code lines & exact adjustment |
| ---: | --- | --- | --- |
| 1 | `B4a.md` Deliverable 3: photo helpers, diagnostics helpers, `getSettingsSnapshot()`, `retryForeign()`, `reloadCatalog()`. | **Adjust** | **Must apply before `B4a` runs.** Also include `restorePhoto(photo)` + reactive `usePhotos({from?, to?, pose?})`, replace `getSettingsSnapshot()` with `getBootSnapshot(): { settings: Settings; hasAnySyncedRecords: boolean }` (`ARCHITECTURE.md:190`), return `null` from `getDayTargets` when `targets.goal === 'track'` (`B4a.md:59`), and enforce `canonicalByteLength <= 40,960` + cross-table UUID uniqueness in `db/transfer.ts` (Issues #5, #9, #16). |
| 2 | `B4b.md` Deliverable 6: `verifyRecoveryKit`, `generatePassphrase`, `checkPassphrase`, `benchmarkKdf`, `ErrorCode`. | **Adjust** | **Must apply before `B4b` runs.** Also export `fetchAccountSummary()` (`GET /api/account`, caching `createdAt` on `syncState.identity` for offline `AC-6`), export `normalizeRecoveryKey`, and require `verifyRecoveryKit` to test-unwrap `wrappedDekRec` in `crypto.worker` before discarding the recovery token (Issues #9, #12, #25). |
| 3 | `ARCHITECTURE.md` §10 + `account-settings-data.md` §3.1: generated passphrase words joined with single spaces. | **Accept** | Matches coordinator decision (`S1` brief) and `B4b.md:45` (update `B4b.md:45` too if it still mentions hyphens). |
| 4 | `ARCHITECTURE.md` §9.6 (and `docs/notes/B3.md:106`): lockout cap `24 h` → `1 h`; device name `64` → `1–100` code points. | **Adjust** | Apply both updates to `ARCHITECTURE.md` §9.6 / §8.2 in `A1x` (matching `b3-server/apps/server/src/rate-limit.ts:19-20` and `protocol.ts:212`), **but do not edit `docs/notes/B3.md`** (worker hand-off notes are historical records). |
| 5 | `ARCHITECTURE.md` §12 & §3.4: `useUpdateDeferral` contribution field. | **Adjust** | Accept the §3.4 contribution hook, adjusted so `Shell.tsx` runs each hook in a child `<UpdateDeferralProbe>` component and **suppresses** the persistent toast while a workout is active (`ia.md:155`, `components.md:226`) instead of stacking above `ActiveWorkoutBar` (Issue #14). |
| 6 | `ARCHITECTURE.md` §3.3: `/targets` and `/check-in` area `"progress (B7)"` → `"targets (B7a, B7c)"`. | **Accept** | Matches `u1-shell/apps/web/src/app/registry.ts:12-19`. |
| 7 | `components.md` §5.2 & `account-settings-data.md` Route 1 §1: add `castiron.install.dismissedUntil` and `castiron.kitCheck.snoozedUntil` (7 keys). | **Accept** | Matches `u1-shell/apps/web/src/lib/storage.ts:6-12` (currently 5 keys including `castiron.lowIntake.snoozedUntil`). |
| 8 | `content.md` §4.2 & §3.2: add 6 error codes, session `unauthorized`, K22 fallback, custom-split fit warning, and `B7c` `invalid` strings. | **Adjust** | Add all 5 non-login `unauthorized` context strings (`recoverStart`, `verifyKit`, `recoverFinish`, `reauth`, `session`), add `lowBmi` copy, and use `"energy target"` instead of `"calorie target"` (Issues #11, #12, #30). |
| 9 | `B5a.md` & `B6a.md`: optional adoption of `useNumbersLight()`; `B6a.md` `training` section omits `"Week starts on"`. | **Accept** | Prevents duplicate `"Week starts on"` controls between `/settings/general` (`B8`) and `/settings/training` (`B6a.md:191`). |
| 10 | `B6b` spec: fill `B7a`'s onboarding `program` step slot (`ON-3`). | **Adjust (Urgent)** | `..\specs-s2\docs\task-specs\B6b.md:99, 178` is **already drafted** and assumes `B7a` built `ON-3`! Update `B6b.md` Deliverable 5 and `Allowed paths` before dispatching `B6b` (Issue #9). |

---

## Checked and Fine (Verified Coverage)

- **Template & common rules:** All three specs follow the `B5a`/`B6a` structure (header, Goal, Read, numbered Deliverables, Tests, Allowed paths, closing `_build-common.md` / `_feature-common.md` inheritance without duplication). Header author/reviewer model pairs match `MODEL_ROUTING.md` and the S1 brief.
- **PRD story coverage:** Every story assigned to S1 is covered: `ON-1`, `ON-2`, `ON-4`, `TG-1`–`TG-7`, `BD-1`–`BD-3`, `WB-1`–`WB-6`, `AC-1`–`AC-6`, `DP-1`–`DP-3`, `PL-2`–`PL-5`, `PL-8`, and `PR-5` trend cache (`ON-3` accounted for via Issue #9; `PR-5`/`PR-6` UI in S2's `B7b.md`).
- **B1 schema field-for-field match (`b1-core-schemas`):** Verified `settings` (`profile`, `units`, `training.weekStart`, `wellbeing.numbersLight`, `privacy.offLookups`, `onboardingCompletedAt`, `recoveryKitCheckedAt`), `targets` (`mode`, `goal`, `ratePctPerWeek`, `goalWeight`, `macros`, `staticExercise`, `manual`, `checkInWeekday`, `trainingDayShift`, `waterMl`, `belowFloorAck`), `checkIns` (`effectiveFrom`, `kind`, `goal`, `targets`, `tdee`, `inputs`, `note`), and `bodyMetrics` (`kind`, `day`, `loggedAt`, `measure`, `note`, `excludeFromTrend`).
- **B1b/B1c domain math (`b1b-domain-math`):** Verified `CUSTOM_MACRO_LIMITS` (`0.8..4`, `20..80`, no `lowFat`), `GOAL_RULE.floors` (`1200` / `1350` / `1500`), `LIFE_STAGE_KCAL`, `LOW_INTAKE_RULE` (`7` rolling × `14` consecutive = `20` days), `isCheckInDue`, `decideCheckIn`, `weightTrend`, `isWeightOutlier`, `parseDecimal` + `decimalSeparatorFor`. Confirmed `customSplitMinimumKcal` is tracked as an explicit pre-dispatch dependency (`S1.md:128`).
- **B2 catalog licences (`b2-data-pipeline`):** Verified `DATA_ATTRIBUTIONS` (`usda-fdc`, `open-food-facts` ODbL, `free-exercise-db`, `eff-large-wordlist`, `seclists-10k` with `SECLISTS_MIT_NOTICE`) and `DataAttribution` fields (`licenseUrl`, `sourceUrl`, `attribution`, `notice?`) in `packages/core/src/schema/catalog.ts`.
- **B3 server & crypto/privacy boundaries (`b3-server`, `ARCHITECTURE.md` §8–§10, §13):** Verified all 11 `ErrorCode` values in `protocol.ts:48-60`, `15 min × 2^(k-1)` capped at `1 h` (`3,600 s`) in `rate-limit.ts:19-20`, `DeviceName` `1..100` code points, `B8` never calling `fetch` or touching raw keys outside `B4b`'s worker API, recovery-kit `.txt` omitting the passphrase, Open Food Facts `offLookups` consent (`K4`), and Diagnostics allow-list redaction (`nodeId` truncated to 4 hex chars, zero record/credential fields).
- **U1 & S2 path isolation:** Checked `Allowed paths` across `B5a`, `B5b`, `B6a`, `B6b`, `B7a`, `B7b`, `B7c`, and `B8`: settings slugs (`general`, `diary`, `training`, `equipment`, `wellbeing`, `privacy`, `storage`) match `u1-shell/apps/web/src/app/contributions.ts:11-18` 1-to-1 with no collisions.

## Unverified Items (Explicitly Flagged per Rule 5 & Brief §6)

1. **iOS Home Screen standalone `<a download>` on multi-MB `.zip` blobs (`B8.md:140-144`):** MDN documents `<a download>` and Web Share Level 2, but WebKit standalone PWA handling of large Blob downloads varies across iOS 18.4+ / iOS 26–27 builds — **unverified** without a real iPhone (`KNOWN_ISSUES` K5); Issue #17 adds `navigator.share({ files })` when `navigator.canShare` supports files.
2. **Real-iPhone camera / 48 MP HEIC `createImageBitmap` memory & orientation (`B7a.md:198`):** `{ imageOrientation: 'from-image' }` is in the HTML spec and MDN, but peak canvas memory on iPhone Safari/standalone is **unverified** locally (`K5`); Issue #17 requires `bitmap.close()` in `finally`.
3. **Eating-disorder helpline URLs and phone numbers (`B7a.md:225-227`):** Offline sandbox has no live phone/URL verification for ANAD (US), Beat (UK), Butterfly (AU), and NEDIC (CA) — **unverified**, gated by `KNOWN_ISSUES` K6 before release.
4. **Primary-source check of Hodgdon & Beckett (1984) US Navy circumference constants (`B7a.md:189-191`):** Standard published metric Siri constants are given in Issue #20, but primary-report verification against NHRC Report No. 84-29 is **unverified** (`K6`).


---

## Re-review 1

VERDICT: FIX NEEDED

Reviewed `b505265..55dff92` (`B7a1.md`, `B7a2.md`, `B7c.md`, `B8.md`, `_feature-common.md`, `S1.md`, and deletion of `B7a.md`) against `s1-fix1.txt`, `b4a-data-layer` (`fe1769b`/`7deecd2`), merged U1 (`apps/web/src/app/*`, `lib/*`), merged S2 (`B5b-1`, `B5b-2`, `B6b-1`, `B7b`), `A1x.md`, and `@castiron/core` subpath exports. All 31 round-0 issues and coordinator overrides, the `B7a1`/`B7a2` parallel split (no cross-imports or shared feature paths), and the dark-only sweep (zero light-theme or `castiron.theme` references in the specs) are properly applied, except for the **7 issues** below (**1 blocker, 2 major, 3 minor, 1 nit**).

### 1. [blocker] `docs/notes/S1.md:125-130` (`B7a1.md:173`, `B7a2.md:103`, `B7c.md:136`) — Follow-up #1 (`CommandContribution.keys?: string`) omits `apps/web/src/app/commands.tsx`, breaking `tsc`, keydown handling, and `KeyboardShortcutsDialog`

- **What is wrong:** Follow-up #1 updates only `app/contributions.ts`, `app/registry.ts`, and `app/CommandOverlays.tsx`. In `apps/web/src/app/commands.tsx`, `cmd.keys` is passed unguarded to `normalizeKeyCombo(keys: string)` at lines `490`, `559`, `579`, and `592` (`TS2345` compile errors + `TypeError` on every keydown), assigned as `keys: cmd.keys` into `PaletteEntry` at line `649` (`TS2375` under `exactOptionalPropertyTypes: true`), and passed unfiltered via `globalCommands` / `scopedCommands` (`lines 669-676`) into `KeyboardShortcutsDialog` (`CommandOverlays.tsx:190-228`), listing palette-only commands as keyboard shortcuts with no `<kbd>`.
- **Exact fix:** Expand `docs/notes/S1.md:125-130` (Follow-up #1) to include `apps/web/src/app/commands.tsx`: guard `cmd.keys !== undefined` before `normalizeKeyCombo(cmd.keys)` at lines `490, 559, 579, 592`; spread `...(cmd.keys ? { keys: cmd.keys } : {})` at line `649`; and filter `cmd.keys !== undefined` (narrowing to `CommandContribution & { readonly keys: string }`) in `globalCommands` and `scopedCommands` (`lines 669-676`) so palette-only commands appear in the Command Palette (`Mod+K`) and never in the Keyboard Shortcuts modal (`?`).

### 2. [major] `docs/task-specs/B7a2.md:52-55` vs `docs/task-specs/B7b.md:43-44, 145` & `docs/notes/S1.md:124-171` — `useWeightTrend()` return-type clash with merged `B7b.md` and missing `B7b.md` follow-up

- **What is wrong:** `B7a2.md:52` exports `useWeightTrend(): { points, latest, weeklyRateKg } | undefined`, whereas merged `docs/task-specs/B7b.md:43-44` specifies `useWeightTrend()` `"using core weightTrend's return type directly"` (`WeightTrendPoint[] | undefined`) and still names `B7a` on lines `9, 20, 29, 43-47, 55, 145` — yet `S1.md` has no follow-up bullet for `B7b.md`. Also `B7a2.md:53` says `"for B6a, B7b and B7c"`, but Wave-F1 `B6a` does not depend on `B7a2`.
- **Exact fix:** Add a coordinator follow-up in `docs/notes/S1.md` for `docs/task-specs/B7b.md`: line `9` `"B7a"` → `"B7a1 and B7a2"`; lines `20, 29, 43-47, 55, 145` rename `B7a` → `B7a1` (`useNumbersLight`, `/targets`) or `B7a2` (`useWeightTrend`), and update line `43-44` + `145` to read `{ points, latest, weeklyRateKg } | undefined` from `B7a2`'s `useWeightTrend()`. In `docs/task-specs/B7a2.md:53`, change `"for B6a, B7b and B7c"` to `"for B7b and B7c"`.

### 3. [major] `docs/task-specs/B8.md:152-153` — Diagnostics `"Clear SW caches"` omits the binding precache protection rule (`A1x.md:154-158`, A1v 14.3)

- **What is wrong:** `B8.md:152-153` says `Clear SW caches (confirm user data is untouched; disabled offline)` without forbidding deletion of Workbox's active precache (`workbox-precache-*`). Deleting the precache while the service worker controls the page breaks lazy-route and offline asset loads; `docs/task-specs/A1x.md:154-158` (A1v 14.3) binds §17 `"Clear caches"` to keep the Workbox precache intact while controlled and clear only runtime caches plus `foodCache`.
- **Exact fix:** Replace `Clear SW caches (confirm user data is untouched; disabled offline),` in `docs/task-specs/B8.md:152-153` with: `Clear caches (confirm user data is untouched; disabled offline; deletes only non-precache runtime SW caches — never workbox-precache-* while a service worker controls the page, per A1v 14.3 — plus foodCache once B4a phase 2 exports clearFoodCache),` and add `clearFoodCache()` to `docs/notes/S1.md` Follow-up #14 (`B4a` phase 2).

### 4. [minor] `docs/task-specs/B7c.md:9, 139, 165` & `docs/task-specs/B7a1.md:109, 138` — Unnamed file path for `B7c`'s cross-task link on `/targets`

- **What is wrong:** `B7c.md:9, 139, 165` grants `B7c` an edit to `"B7a1's /targets page"` without `B7a1.md` naming that component's path (or simply rendering the `/check-in` link in `B7a1` directly).
- **Exact fix:** Either have `B7a1.md:138` render a `"Weekly check-in"` link to `/check-in` beside `Check-in weekday` when `mode === 'adaptive'` (removing the cross-task edit from `B7c.md:9, 139, 165`), or name `apps/web/src/features/targets/TargetsPage.tsx` in both `B7a1.md:109` and `B7c.md:165`.

### 5. [minor] `docs/task-specs/B7a1.md:41, 98-101` — `PutInput<'targets'>` requires full `TargetFields` + `SINGLETON_IDS.targets`

- **What is wrong:** `B7a1.md:98` states `settings merged over the current value`, whereas `B7a1.md:41` (`Skip setup`) and `B7a1.md:99-101` (`Finish`) list only a subset of `targets` fields. `B4a`'s `PutInput<'targets'>` (`write.ts:61`) requires `id: SINGLETON_IDS.targets` plus all `TargetFields` (`goalWeight`, `staticExercise`, `manual`, `trainingDayShift`, `belowFloorAck`).
- **Exact fix:** In `B7a1.md:41` and `B7a1.md:99-101`, state that `targets` is merged over `await getTargets()` with `id: SINGLETON_IDS.targets` (resetting `belowFloorAck: false` on Finish).

### 6. [minor] `docs/notes/S1.md:131-139, 145-146` — Missed lines in Follow-ups #2 (`B6b-1.md`) and #5 (`U1.md`)

- **What is wrong:** Follow-up #2 (`S1.md:131-139`) misses `B6b-1.md:9` needing `B1d, B2b` (cf. Follow-up #12) and misses `B6b-1.md:38-39` and `100-101` (which still say `"B7a's onboardingSteps entry point in features/onboarding/index.ts"` instead of `B7a1`'s `features/onboarding/slots.ts` literal array). Follow-up #5 (`S1.md:145-146`) misses `U1.md:41` (`light/dark`) and `U1.md:77` (`units, energy, theme, storage`). (Note: Follow-up #6 is already satisfied on integration by D2.)
- **Exact fix:** Add `B6b-1.md` lines `9` (`+ B1d, B2b`), `38-39`, and `100-101` to Follow-up #2, and add `U1.md` lines `41` and `77` to Follow-up #5.

### 7. [nit] `docs/task-specs/B7c.md:109` & `docs/task-specs/_feature-common.md:1` — `RecordTooLargeError` export module and `_feature-common.md` title list

- **What is wrong:** `B7c.md:109` calls it `"B4a's RecordTooLargeError"`, but `b4a-data-layer/apps/web/src/db/index.ts` does not re-export `RecordTooLargeError` (`put` throws `RecordTooLargeError` from `@castiron/core/sync`). Also `_feature-common.md:1` still lists `(B5a, B5b, B6a, B6b, B7a, B7b, B7c, B8)` instead of the split task IDs.
- **Exact fix:** In `B7c.md:109` (and `B7a1.md:147`), write `` `RecordTooLargeError` (from `@castiron/core/sync`, thrown by `put`/`putMany`) ``; update `_feature-common.md:1` to `(B5a, B5b-1, B5b-2, B5c, B6a, B6b-1, B6b-2, B7a1, B7a2, B7b, B7c, B8)`.
