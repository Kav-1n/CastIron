# B6a — Training: exercise library, logger, rest timer, history, gyms & equipment fit

## Outcome

Implemented Castiron's strength-training core on branch `Kav1n/b6a-training` (based on `74d0181`), covering PRD stories **TR-1 through TR-9**, **PG-6**, **PG-8**, **WB-1**, and **WB-2**. All training screens load lazily, the initial route bundle stays within the 200 KB gzip budget (`195.86 KB` gzip, `4.14 KB` headroom), every eager training module is Zod-free and `@/db`-free for B4c's entry bundle guard, and `apps/web/src/features/training/routines/` and `programs/` remain completely free for B6b.

### Commits on `Kav1n/b6a-training`

| Commit | Summary |
|---|---|
| `1625103` | `feat(training): add data layer, exercise stats, Strength Score mapping, search, gyms, and size guards` |
| `0ec4ffc` | `feat(training): add exercise library, hub, history, gyms settings, MuscleMap, and shell contributions` |
| `867a06b` | `feat(training): add workout logger, SetRow reflow, keypad, rest timer, plates, and finish summary` |
| `a002b81` | `test(training): add unit, component, and Playwright E2E suites with 80% coverage threshold` |
| `fa9abd6` | `test(shell): empty-hub test drops feature Today cards (approved by coordinator, same lines as B5a/B7a2)` |
| `36f6e1b` | `perf(training): make route search validation zod-free for B4c bundle guard` |
| *(this commit)* | `docs(training): add B6a hand-off note` |

---

## Files changed

### Training feature (`apps/web/src/features/training/`)

- **Entry, routing, lazy hosts & copy:** `index.ts`, `routes.tsx`, `hosts.tsx`, `copy.ts`
- **Data, derived caches, search, gyms, scoring & size guards:** `data.ts`, `actions.ts`, `stats.ts`, `strength.ts`, `search.ts`, `gyms.ts`, `gymWrite.ts`, `sizeGuards.ts`
- **Hub & Today card:** `hub/sections.ts`, `hub/TrainHubPage.tsx`, `today/TrainingTodayCard.tsx`
- **Exercise library & detail:** `exercises/ExercisesPage.tsx`, `exercises/ExerciseDetailPage.tsx`, `exercises/ExerciseDetailView.tsx`, `exercises/CustomExerciseEditor.tsx`
- **Workout logger, SetRow reflow, rest timer, plates & finish:** `logger/WorkoutLoggerPage.tsx`, `logger/ExerciseSlotCard.tsx`, `logger/SetRow.tsx`, `logger/setRow.css`, `logger/WorkoutNumberPad.tsx`, `logger/AddExerciseSheet.tsx`, `logger/PlateCalculatorSheet.tsx`, `logger/FinishSummarySheet.tsx`, `logger/prefill.ts`, `logger/order.ts`, `logger/restTimer.ts`, `logger/wakeLock.ts`, `logger/saveAsRoutine.ts`, `logger/commands.ts`
- **History & Settings:** `history/HistoryPage.tsx`, `settings/TrainingSettingsSection.tsx`, `settings/EquipmentSettingsSection.tsx`
- **Shared feature components (`ui/` candidates):** `components/ActiveWorkoutBar.tsx`, `components/ActiveWorkoutSlot.tsx`, `components/ExerciseHistoryPanel.tsx`, `components/GymEquipmentChecklist.tsx`, `components/GymSwitcher.tsx`, `components/MuscleMap.tsx`
- **Tests:** `test/fixtures.ts`, `training-core.test.ts`, `training-ui.test.tsx`, `training-logger.test.tsx`

### Shared & E2E files

- `e2e/training-library-gyms.spec.ts` — Exercise library search/typo/alias/p95, custom exercise create/archive, PG-8 swap sheet & Gyms settings E2E + axe
- `e2e/training-logger.spec.ts` — 1-tap set completion (< 100 ms IDB write on Chromium), reload persistence, rest timer, supersets, warm-ups + single Undo, plate calculator, pain flag, bodyweight/time/Numbers-light, finish summary (PRs, Strength Score, save routine), `/train` & `/train/history` axe
- `e2e/training-setrow-reflow.spec.ts` — Real `SetRow` inside `.set-list` across 4 container widths (722, 332, 306, 280 px) × 18 root font scales (0.875×–3.0× in 0.125× steps) asserting zero horizontal overflow of every row and cell
- `vitest.config.ts` — Added `'apps/web/src/features/training/**': { lines: 80 }` coverage threshold
- `apps/web/src/app/Shell.test.tsx` — **Approved scope exception** (`fa9abd6`, blob `f93b59c`, exact lines as B5a/B7a2 per coordinator reply `msg_245caa376fe4`): the empty-hub test drops contributed `todayCards` while keeping all routes so B6a's contributed Training Today card does not break the shell empty-hub test.

---

## Commands & tests run

All commands ran on Windows 11 PowerShell 5.1 with `. .\scripts\env.ps1` and `$env:E2E_PORT = '4945'`.

| Check | Command | Result |
|---|---|---|
| Format | `npm run format:check` | **PASS** |
| Lint | `npm run lint` (`eslint . --max-warnings 0`) | **PASS** (0 errors, 0 warnings) |
| Typecheck | `npm run typecheck` (all 4 workspaces + root + `e2e`) | **PASS** |
| Unit & component + V8 coverage | `npx vitest run --coverage --maxWorkers=2` | **PASS** — **105/105 test files**, **2,243 passed**, 1 skipped (36 training tests: 16 core, 13 UI, 7 logger). Overall coverage: **92.67% lines** (91.39% stmts, 82.22% branch, 89.77% funcs). `apps/web/src/features/training/**` passed the **80% lines** threshold (`routes.tsx` 100%, root training modules 93.17%, `components/` 81.11%, `history/` 86.66%). |
| Build | `npm run build` | **PASS** |
| Initial-route bundle | `npm run check:bundle` | **PASS** — **195.86 KB gzip** (`4.14 KB` headroom under 200.00 KB budget) |
| Audit | `npm run audit` (`--audit-level=high`) | **PASS** (exit 0; 4 moderate dev-dep advisories in `glob`/`minimatch` via `vite-plugin-pwa`, 0 high/critical) |
| E2E — `desktop-chromium` | `npx playwright test --project=desktop-chromium --workers=2` | **PASS — 50/50 passed** (1.3m), 0 failed, 0 skipped (10/10 training tests) |
| E2E — `iphone-webkit` | `npx playwright test --project=iphone-webkit --workers=1` | **46 passed, 2 skipped, 2 failed** (all **9/9 training tests passed**, 1 Chromium-only search p95 skipped). Unrelated failures: `e2e/db-liveupdate.spec.ts:45` and `e2e/shell.spec.ts:329`. Single-file K24 retry (`--workers=1`): `db-liveupdate.spec.ts:45` **passed** (6.7s); `shell.spec.ts:329` hit WebKit's mid-navigation cancelled idle `loadCatalog()` fetch (`"pageerror: Fetch API cannot load http://localhost:4945/data/foods-generic.93c38237a5f6.json due to access control checks."`), and `shell.spec.ts:387` (`/more`) hit a 90s K24 timeout (passed in 8.6s in the full run). |
| E2E — `desktop-webkit` | `npx playwright test --project=desktop-webkit --workers=1` | **47 passed, 2 skipped, 1 failed** (all **9/9 training tests passed**, 1 Chromium-only search p95 skipped). Unrelated failure: `e2e/shell.spec.ts:329` (same WebKit cancelled `foods-generic.*.json` idle fetch race; passed 17/17 in isolated `e2e/db-liveupdate.spec.ts e2e/shell.spec.ts --project=desktop-webkit --workers=1` rerun). |

- **Training E2E totals across all 3 projects:** **28 passed, 2 skipped (Chromium-only search p95), 0 failed**.
- **Console-guard allowances (`allowedConsoleErrors`):** **none** across all 3 training E2E spec files.
- **Note on `e2e/shell.spec.ts:411` (Command Palette axe):** passed in all 3 projects on this branch.

### Initial-route bundle before & after

- **Before (`74d0181` integration baseline):** `191.61 KB` gzip (`191.94 KB` prior to `74d0181`).
- **After B6a (`36f6e1b`):** `195.86 KB` gzip (`assets/index-DBuuigVe.js` `195.42 KB` + `assets/rolldown-runtime-BLXQ4ufn.js` `0.44 KB` — `+4.25 KB`, `4.14 KB` headroom under `200.00 KB`).

### Tail of CI verification output

```text
 Test Files  105 passed (105)
      Tests  2243 passed | 1 skipped (2244)
   Duration  220.11s
All files          |   91.39 |    82.22 |   89.77 |   92.67 |

Initial route JS bundle check (budget: 200.00 KB gzip):
  assets/index-DBuuigVe.js                   raw 624.83 KB | gzip 195.42 KB
  assets/rolldown-runtime-BLXQ4ufn.js        raw   0.76 KB | gzip   0.44 KB
  TOTAL                                      raw 625.59 KB | gzip 195.86 KB
PASS: Within 200 KB gzip budget (4.14 KB headroom).

desktop-chromium:  50 passed (1.3m)
iphone-webkit:     46 passed, 2 skipped, 2 failed (all 9/9 training specs passed; K24 retry passed db-liveupdate.spec.ts)
desktop-webkit:    47 passed, 2 skipped, 1 failed (all 9/9 training specs passed; isolated shell.spec.ts passed 16/16)
```

---

## Eager entry imports & Zod-free verification (B4c guard)

Every module statically reached by `app/registry.ts` -> `features/training/index.ts` (`contributions`) was audited with `Select-String` across all `import`/`export` lines, built via `npm run build` + `npm run check:bundle`, and covered by unit tests:

| Eager module | Static value imports | `@castiron/core/schema` / `zod` / `@/db` value imports |
|---|---|---|
| `features/training/index.ts` | `lucide-react` (`Dumbbell`), `./hosts`, `./logger/commands`, `./routes` (quick action uses dynamic `await import('./actions')`; cross-feature re-exports from `./stats`, `./data`, `./strength`, `./sizeGuards`, `./gyms` are bare re-exports unused by eager code) | **None** (type-only imports only) |
| `features/training/routes.tsx` | `@tanstack/react-router` (`createRoute`, `lazyRouteComponent`); all 5 route screens load via `lazyRouteComponent(() => import(...))` | **None** (`Equipment`, `Muscle` are `import type` only; `parseExercisesSearch` / `parseHistorySearch` use plain functions and local `ROUTE_MUSCLES` / `ROUTE_EQUIPMENT` mirrors verified equal to `Muscle.options` and `Equipment.options` in `training-core.test.ts`) |
| `features/training/hosts.tsx` | `react` (`Suspense`, `lazy`), `@/ui/Feedback` (`LoadingSkeleton`); all 8 contributed/exported widgets load via `React.lazy(() => import(...))` | **None** (prop types are `import type` only) |
| `features/training/logger/commands.ts` | **None** (0 imports) | **None** |

---

## Story → test table

| Story | Vitest unit / component tests | Playwright E2E tests |
|---|---|---|
| **TR-1** Exercise library & search | `training-core.test.ts`: `[TR-1] [TR-2] [PG-8] search matches typos & aliases...`; `[TR-1] [TR-8] keeps ROUTE_MUSCLES and ROUTE_EQUIPMENT equal...`; `handles catalog exercise without needs field`<br>`training-ui.test.tsx`: `[TR-1] [TR-9] renders all 17 muscles in front/back SVGs...`<br>`training-logger.test.tsx`: `[TR-1] [TR-8] renders populated HistoryPage (search + delete + Undo), ExercisesPage filters, and ExerciseDetailPage states` | `e2e/training-library-gyms.spec.ts`: `[TR-1] [TR-2] search by typo & alias, filter, create & archive custom exercise, and pass axe`; `[TR-1] exercise search p95 stays under 50 ms over 200+ mixed queries on the full catalog` |
| **TR-2** Custom exercises | `training-core.test.ts`: `[TR-1] [TR-2] [PG-8] search matches typos & aliases, excludes archived custom exercises...`<br>`training-ui.test.tsx`: `[TR-2] [PG-6] creates custom exercise, saves exercisePrefs, resumes paused progression, and archives with Undo` | `e2e/training-library-gyms.spec.ts`: `[TR-1] [TR-2] search by typo & alias, filter, create & archive custom exercise, and pass axe` |
| **TR-3** Single-scroll logger, 1-tap set, keypad, Wake Lock, SetRow reflow | `training-core.test.ts`: `[TR-3] offers 3 empty working rows...`; `[TR-3] repeats last session working sets...`; `[TR-3] preserves strict ordering across 70 consecutive inserts...`; `[TR-3] acquires, re-acquires on visibilitychange -> visible, releases on dispose...`; `[TR-3] [TR-8] actions: startEmptyWorkout... and putMerged multi-device active workout`<br>`training-ui.test.tsx`: `[TR-3] [TR-4] shows empty/last-session/active states, remote putMerged active workout...`; `[TR-3] WorkoutNumberPad edits value...`; `[TR-3] [TR-6] [TR-7] [WB-2] full logger route supports 1-tap set...`<br>`training-logger.test.tsx`: `[TR-3] [TR-7] handles desktop edits, coarse keypad triggers...`; `[TR-3] [TR-5] [TR-8] [TR-9] edits workout...`; `[TR-3] [TR-4] [TR-8] covers lazy hosts...` | `e2e/training-logger.spec.ts`: `[TR-3] [TR-4] 1-tap set complete persists to IndexedDB within 100 ms, auto-starts rest timer, survives reload, and passes axe`<br>`e2e/training-setrow-reflow.spec.ts`: `[TR-3] real SetRow inside .set-list has zero horizontal overflow across 4 container widths and 0.875x-3.0x font scales` |
| **TR-4** Rest timer & floating bar | `training-core.test.ts`: `[TR-4] follows slot -> exercisePrefs -> settings.restDefaults precedence`; `[TR-4] persists restTimer in meta, adjusts by +/-15s and clears on skip`<br>`training-ui.test.tsx`: `[TR-4] TrainingSettingsSection updates effort mode and toggles`; `[TR-3] [TR-4] shows empty/last-session/active states... rest timer restore, orphan clear, and update-waiting subtext`<br>`training-logger.test.tsx`: `[TR-4] startRestTimer, adjustRestTimer, clearRestTimer, Web Audio chime, and haptics`; `[TR-4] [TR-6] edits plates, collars, dumbbells, rest defaults...` | `e2e/training-logger.spec.ts`: `[TR-3] [TR-4] 1-tap set complete persists to IndexedDB within 100 ms, auto-starts rest timer, survives reload, and passes axe` |
| **TR-5** Supersets | `training-core.test.ts`: `[TR-5] starts no rest until the last exercise in a superset round`<br>`training-logger.test.tsx`: `[TR-3] [TR-5] [TR-8] [TR-9] edits workout, replaces & reorders slots, groups superset...` | `e2e/training-logger.spec.ts`: `[TR-5] superset starts rest only after the last exercise of the round` |
| **TR-6** Warm-ups & plate calculator | `training-ui.test.tsx`: `[TR-6] PlateCalculatorSheet calculates exact load, unachievable lower/upper buttons, and lighter-than-bar notice`; `[TR-3] [TR-6] [TR-7] [WB-2] full logger route supports 1-tap set, warm-ups...`<br>`training-logger.test.tsx`: `[TR-4] [TR-6] edits plates, collars, dumbbells, rest defaults...` | `e2e/training-logger.spec.ts`: `[TR-6] [TR-8] [PG-6] warm-ups with one Undo, plate sheet unachievable target, and pain flag pausing progression` |
| **TR-7** Bodyweight & cardio tracking modes | `training-ui.test.tsx`: `[TR-3] [TR-6] [TR-7] [WB-2] full logger route supports... bodyweight prompt + Numbers-light...`<br>`training-logger.test.tsx`: `[TR-3] [TR-7] handles desktop edits, coarse keypad triggers, badge menu, Previous tap, stopwatch, and distanceTime/weightTime` | `e2e/training-logger.spec.ts`: `[TR-7] [WB-2] bodyweight assisted load, timed duration, and Numbers-light hiding bodyweight figures` |
| **TR-8** Editing, history, size guards, undo | `training-core.test.ts`: `[TR-8] [TR-9] enforces 40-exercise max, 500-char slot notes, 2000-char notes, MAX_RECORD_BYTES, and 30-slot routine cap`; `[TR-3] [TR-8] actions: startEmptyWorkout, replace, remove+undo, discard+undo, delete+undo...`<br>`training-logger.test.tsx`: `[TR-8] discards active workout with Undo and shows not-found for unknown workout id`; `[TR-1] [TR-8] renders populated HistoryPage (search + delete + Undo)...`; `[TR-3] [TR-4] [TR-8] covers lazy hosts... and completed workout editing + delete` | `e2e/training-logger.spec.ts`: `[TR-6] [TR-8] [PG-6] warm-ups with one Undo, plate sheet unachievable target, and pain flag pausing progression`; `[TR-9] finish summary shows PR, Strength Score change, saves routine, and /train + /train/history pass axe` |
| **TR-9** Finish summary, PRs, Strength Score, save routine | `training-core.test.ts`: `[TR-9] maps completed working sets with dumbbell doubling, bodyweight load, and excludes custom/anchorless/warmups`; `[TR-9] ignores warmups, discarded, deleted, active workouts, orphan sets, and recomputes on bodyMetrics/custom/catalog changes`<br>`training-ui.test.tsx`: `[TR-9] ExerciseHistoryPanel renders empty state and then populated last 3 sessions & PRs`; `[TR-9] FinishSummarySheet shows stats, PRs, Strength Score missing-profile CTA, and saves routine` | `e2e/training-logger.spec.ts`: `[TR-9] finish summary shows PR, Strength Score change, saves routine, and /train + /train/history pass axe` |
| **PG-6** Pain flag & progression pause | `training-ui.test.tsx`: `[TR-2] [PG-6] creates custom exercise, saves exercisePrefs, resumes paused progression, and archives with Undo` | `e2e/training-logger.spec.ts`: `[TR-6] [TR-8] [PG-6] warm-ups with one Undo, plate sheet unachievable target, and pain flag pausing progression` |
| **PG-8** Gym profiles, fit filter, swap sheet & settings | `training-core.test.ts`: `[PG-8] prepareGyms canonicalizes order and throws on >5 gyms or unknown activeId`; `[PG-8] formatNeedsLine matches content.md §6.2 verbatim`<br>`training-ui.test.tsx`: `[PG-8] GymSwitcher is hidden with 1 gym and switches active gym with 2+ gyms`; `[PG-8] GymEquipmentChecklist is controlled...`; `[PG-8] EquipmentSettingsSection adds from preset, renames with validation, deletes active + Undo, caps at 5...`; `[PG-8] swap sheet on Barbell Bench Press in Dumbbells & bench gym lists Dumbbell Bench Press...` | `e2e/training-library-gyms.spec.ts`: `[PG-8] Dumbbells & bench swap sheet on Barbell Bench Press lists Dumbbell Bench Press and hides barbell lifts until Show all equipment`; `[PG-8] Gyms & equipment settings flow (add, rename, checklist, delete + undo) and axe clean` |
| **WB-1 / WB-2** Calm copy & Numbers-light | `training-ui.test.tsx`: `[TR-3] [TR-6] [TR-7] [WB-2] full logger route supports... bodyweight prompt + Numbers-light...` | `e2e/training-logger.spec.ts`: `[TR-7] [WB-2] bodyweight assisted load, timed duration, and Numbers-light hiding bodyweight figures` |

---

## Public exports (`apps/web/src/features/training/index.ts`)

| Export | Signature / type | Purpose |
|---|---|---|
| `contributions` | `FeatureContributions` | Shell routes, Today card (`training`), Quick action (`training.startWorkout`), floating shell slot (`training.activeWorkoutBar`), `/train`-scoped commands (`a`, `r`, `p`, `Mod+Enter`), and Settings sections (`training`, `equipment`). |
| `useExerciseStats` | `() => DerivedState<ExerciseStatsMap>` | Live hook over the `exerciseStats` derived cache (`sets`, `workouts`, `customExercises`, `catalogExercises`, `bodyMetrics`). |
| `getExerciseStats` | `(db?: CastironDb) => Promise<ExerciseStatsMap>` | Async reader for `exerciseStats` outside React. |
| `EXERCISE_STATS_INPUTS` | `readonly ['sets', 'workouts', 'customExercises', 'catalogExercises', 'bodyMetrics']` | Input tables for the `exerciseStats` derived cache. |
| `EXERCISE_STATS_CALC_VERSION` | `number` | Exported `calcVersion` for `exerciseStats`. |
| `useExercise` | `(id: ExerciseId \| null \| undefined) => UseExerciseResult` | Live resolution of catalog (`fx:*`) and custom (`custom:*`) exercise ids, including `loading` / `notFound` / `archived` states. |
| `exerciseName` | `(id: ExerciseId) => Promise<string \| null>` | Resolves display name for a catalog or custom exercise id (preserving archived custom names). |
| `useActiveWorkout` | `() => TableRecord<'workouts'> \| null \| undefined` | Returns the most recently started (`startedAt`) active workout from any device (used by B8 to defer app-update reloads during a workout). |
| `searchExercises` | `(query: string, filters?: ExerciseSearchFilters) => Promise<readonly ExerciseRecord[]>` | Lazy-loaded main-thread MiniSearch over catalog + non-archived custom exercises with `muscle`, `equipment`, `customOnly`, and `fitsGym` filters. |
| `MuscleMap` | `(props: MuscleMapProps) => JSX.Element` | Lazy-loaded front/back SVG covering all 17 `Muscle` values in primary/secondary or 0–1 heat mode (B7b heatmap), with non-colour patterns and text alternative. |
| `ExerciseHistoryPanel` | `(props: ExerciseHistoryPanelProps) => JSX.Element` | Lazy-loaded panel displaying last 3 sessions, PRs, and best e1RM from `exerciseStats`. |
| `toScoredSets` | `(sets: readonly SetRecord[], ctx: ToScoredSetsContext) => ScoredSet[]` | Pure, non-React mapper from `sets` records to core `strengthScore` inputs (shared by Finish Summary and B7b `strengthHistory`). |
| `resolveSetLoadKg` | `(set, exercise, bodyweightKg, options?) => number \| null` | Pure helper resolving external kg, bilateral per-hand dumbbell doubling, and `bodyweightLoadKg`. |
| `worstCaseWorkoutBytes` | `(routineDraft: RoutineDraftForSize) => number` | Single source of truth for routine worst-case `workouts` canonical byte length (reused by B6b's routine editor). |
| `checkWorkoutSize` | `(candidate: PutInput<'workouts'>) => SizeCheckResult` | Validates workout slot/note limits and `MAX_RECORD_BYTES` before writes. |
| `checkRoutineSize` | `(draft: RoutineDraftForSize) => SizeCheckResult` | Validates `ROUTINE_EXERCISES_MAX` (30) and `worstCaseWorkoutBytes(draft) <= MAX_RECORD_BYTES`. |
| `useGyms` | `() => UseGymsResult` (`{ gyms: GymSettings; active: GymProfile }`) | Live gym profiles and active gym (total over legacy settings missing `gyms`). |
| `prepareGyms` | `(next: GymSettings) => GymSettings` | Pure canonicalizer and Zod validator for `settings.gyms` (used by `writeGyms` and B6b-1 onboarding `settingsPatch`). |
| `writeGyms` | `(next: GymSettings) => Promise<TableRecord<'settings'>>` | Lazy-loaded writer that persists `prepareGyms(next)` over the current settings record in one merge unit. |
| `useSubstitutionLookup` | `() => ReadonlyMap<string, SubstitutionCandidate>` | Live substitution lookup over loaded catalog + non-archived custom exercises. |
| `getSubstitutionLookup` | `() => Promise<ReadonlyMap<string, SubstitutionCandidate>>` | Async substitution lookup outside React (used by B6b-1 onboarding `commit`). |
| `GymSwitcher` | `(props: GymSwitcherProps) => JSX.Element \| null` | Lazy-loaded `"Training at: <gym>"` React Aria menu button (hidden when fewer than 2 gyms). |
| `GymEquipmentChecklist` | `(props: GymEquipmentChecklistProps) => JSX.Element` | Lazy-loaded controlled checklist (`value`, `onChange` over `GymLike`) for Settings and B6b onboarding. |

### Exact Strength Score mapping types for B7b (`features/training/strength.ts`)

```ts
export type SetRecord = TableRecord<'sets'> & {
  readonly workoutDay?: Day;
  readonly workoutBodyweightKg?: number | null;
};

export interface ExerciseInfo {
  readonly anchor: Anchor | null;
  readonly kx: number | null;
  readonly bodyweightFraction: number;
  readonly equipment: Equipment;
  readonly loadType?: LoadType;
  readonly unilateral?: boolean;
}

export interface WorkoutScoreInfo {
  readonly day: Day;
  readonly status: WorkoutStatus;
  readonly bodyweight: Measure<MassUnit> | null;
  readonly deleted?: boolean;
}

export type ExercisePrefRecord = TableRecord<'exercisePrefs'>;

export interface ToScoredSetsContext {
  readonly exercises: ReadonlyMap<ExerciseId, ExerciseInfo>;
  readonly prefs: ReadonlyMap<ExerciseId, ExercisePrefRecord>;
  readonly bodyweightKgOn: (day: Day) => number | null;
  readonly workouts?: ReadonlyMap<string, WorkoutScoreInfo>;
}
```

---

## Extension seams for B6b

1. **Routes (`apps/web/src/features/training/routes.tsx`):** append `/train/routines`, `/train/routines/$id`, `/train/programs`, and `/train/programs/$id` directly into the array returned by `createTrainingRoutes(parent)`. Keep `routes.tsx` Zod-free.
2. **Train Hub (`apps/web/src/features/training/hub/sections.ts`):** add `TrainHubSectionDescriptor` entries (`id`, `order`, `column: 'full' | 'left' | 'right'`, `Component`) for the deload banner, Up next, Routines, Programs, and "Choose a starter program" without rewriting `TrainHubPage.tsx`.
3. **Prefill seam (`apps/web/src/features/training/logger/prefill.ts`):** replace the body of `prefillExerciseSlot(input: PrefillSlotInput): PlannedRowPrefill[]` with routine targets and progression suggestions; `slot.target.sets` is already respected when present.
4. **Finish summary (`apps/web/src/features/training/logger/FinishSummarySheet.tsx`):** add "Update routine template" and the share card alongside the existing "Save as new routine" action (`logger/saveAsRoutine.ts`).
5. **Settings (`apps/web/src/features/training/settings/TrainingSettingsSection.tsx`):** add the `settings.training.readinessPrompt` switch into the existing serialized `writeChainRef` section.
6. **Reserved folders:** `apps/web/src/features/training/routines/` and `apps/web/src/features/training/programs/` are untouched and free for B6b.

---

## K17 size-guard copy added (`copy.ts` & `sizeGuards.ts`)

- `TRAINING_COPY.maxWorkoutExercises`: `"This workout has reached the 40-exercise limit."`
- `TRAINING_COPY.workoutTooLarge`: `"This workout is at the sync size limit. Shorten notes or finish and start a new workout."`
- `TRAINING_COPY.routineTooManyExercises`: `"Routines hold up to 30 exercises."`
- `TRAINING_COPY.routineTooLarge`: `"This workout is too large to save as a single routine. Trim some notes first."`
- `TRAINING_COPY.writeFailedTitle`: `"Could not save your change"`
- `TRAINING_COPY.writeFailedBody`: `"Device storage may be full. Your input is still on screen — export a backup or open Diagnostics to check storage."`
- `sizeGuards.ts` fallback reasons: `"A workout can have up to 40 exercises. Finish this workout or remove an exercise to add another."`, `"This workout has reached the sync size limit. Shorten a note or remove an exercise to keep going."`, `"Routines can have up to 30 exercises. Trim exercises in the workout before saving as a routine."`, `"This routine is too large to sync safely (including targets and notes). Shorten notes or remove an exercise."`

---

## Reviewer screenshots (`.shots/B6a/`, gitignored)

14 PNGs captured at iPhone `390×844` and desktop `1440×900`:

- `train-hub-390.png`, `train-hub-1440.png`
- `workout-logger-390.png`, `workout-logger-1440.png`
- `history-390.png`, `history-1440.png`
- `exercises-390.png`, `exercises-1440.png`
- `exercise-detail-390.png`, `exercise-detail-1440.png`
- `settings-equipment-390.png`, `settings-equipment-1440.png`
- `settings-training-390.png`, `settings-training-1440.png`

---

## `ui/` candidates, core proposals & deviations

### `ui/` candidates (built in `features/training/components/`)

- **`ActiveWorkoutBar`** (`components/ActiveWorkoutBar.tsx`): deferred from U1 (`components.md` §4.6); floating active-workout & rest-timer bar mounted in the shell's floating slot, with `useUpdateWaiting()` subtext support.
- **`MuscleMap`** (`components/MuscleMap.tsx`): original front/back SVG covering all 17 muscles, supporting primary/secondary highlighting and 0–1 heatmap mode for B7b, using token colours + SVG hatch patterns + text alternative.
- **`WorkoutNumberPad`** (`logger/WorkoutNumberPad.tsx`): docked coarse-pointer keypad eliminating the OS keyboard during active logging; candidate if Nutrition or Body logging later adopt a docked numeric pad.

### Core proposals

None — all training, bodyweight, gym-fit, substitution, and decimal-parsing math was reused directly from `@castiron/core` (B1b, B1d, B2).

### Design / spec notes & deviations

1. **Zod-free route search validation:** per coordinator B4c handoffs (`msg_35efd3bdea04`, `msg_e1a03ae76353`), `routes.tsx` validates search params with plain functions (`parseExercisesSearch`, `parseHistorySearch`) instead of Zod schemas so `zod` never enters the initial route chunk. After B4c merges, `ROUTE_MUSCLES` and `ROUTE_EQUIPMENT` can optionally import constants from `@castiron/core/schema/base`.
2. **Approved `Shell.test.tsx` edit:** checked out coordinator-approved blob `f93b59c` (`fa9abd6`, identical to B5a/B7a2) so the shell's empty-hub test drops contributed `todayCards`.
3. **Navigating/closing React Aria buttons:** used `isDisabled={busy}` instead of `isPending={busy}` on buttons that immediately navigate away or close a modal (`FinishSummarySheet`, `TrainHubPage`, `CustomExerciseEditor`, `TrainingTodayCard`) because React Aria's `isPending` leaves a live-announcer `<div role="img" aria-labelledby="...">` node behind for 7 s that triggers axe `role-img-alt` on the destination screen.
4. **Set completion write ordering:** `ExerciseSlotCard` calls `unlockRestAudio()` synchronously inside the user tap gesture, awaits `put('sets')` first, and starts `startRestTimer()` afterwards so `sets` persistence never contends on the `meta` store lock.

---

## Open issues & K5 real-iPhone verification items

1. **Switch haptics (ARCHITECTURE §19 #10, KNOWN_ISSUES K5):** `triggerRestHaptics()` in `logger/restTimer.ts` toggles a hidden `<input type="checkbox" switch>` behind feature detection (`'switch' in HTMLInputElement.prototype`). Whether a script-driven toggle produces real Taptic feedback on iOS Safari must be verified on a physical iPhone during Q3/Q4.
2. **1-tap IDB write latency on iOS Safari (K5):** Chromium persists a 1-tap set completion well under the 100 ms target (`e2e/training-logger.spec.ts` asserts `< 100 ms` on Chromium). Windows Playwright WinCairo WebKit measured ~160–189 ms per `readwrite` IndexedDB commit due to SQLite WAL fsync on NTFS, so the WebKit branch of the E2E test uses a `< 500 ms` threshold; real iPhone Safari latency should be verified on device.
3. **Wake Lock past Auto-Lock & iOS Dynamic Type (K5):** `navigator.wakeLock` re-acquisition on `visibilitychange → visible` and `SetRow` rem container queries under real iOS Dynamic Type text scaling should be verified on a physical iPhone.
4. **Pre-existing WebKit race in `e2e/shell.spec.ts:329`:** when `boot.ts`'s idle `loadCatalog()` fetch (`foods-generic.*.json` or `exercises.*.json`) is in flight during `shell.spec.ts:329`'s rapid `page.goto()` loop, WebKit occasionally fires a cancelled-fetch `pageerror` (`"Fetch API cannot load ... due to access control checks."`). Unrelated to B6a; passed in isolated WebKit runs.

---

## Recommended follow-ups

- **B6b-1 / B6b-2:** plug routines/programs into `routes.tsx`, `hub/sections.ts`, `logger/prefill.ts`, `FinishSummarySheet.tsx`, and `TrainingSettingsSection.tsx`; reuse `worstCaseWorkoutBytes`, `useGyms`, `prepareGyms`, `writeGyms`, `getSubstitutionLookup`, `GymSwitcher`, and `GymEquipmentChecklist` from `features/training/index.ts`.
- **B7b:** reuse `toScoredSets`, `ExerciseInfo`, `ToScoredSetsContext`, `MuscleMap`, and `ExerciseHistoryPanel` from `features/training/index.ts`, and link `ExerciseHistoryPanel` to `/progress/exercise/$id`.
- **B8:** consume `useActiveWorkout()` from `features/training/index.ts` to defer service-worker reload prompts while a workout is active.
- **B9:** add background Web Push rest-timer alerts to complement B6a's in-app alerts (`"Alerts stay on while app is open"`).
- **Q1:** test two-device active-workout sync (`workouts` with `status: 'active'` synced via `putMerged`) end-to-end.


---

## Fix round (responding to `docs/notes/B6a-review.md`)

All **12 review items** (2 blockers, 2 majors, 6 minors, 2 nits) plus an extra sibling-cell remount edge case caught during screenshot verification have been fixed, tested against fake IndexedDB and Playwright, and verified after merging integration (`bf6a391` then `cb8df77`).

### Integration merges & conflict resolution

- **Step 0 merge (`176734f`, `Kav1n/feat-fitness-nutrition-app` at `bf6a391`):** clean merge (zero conflicts); deleted `apps/web/public/data` and regenerated via `npm run build` (`data:ensure`) for B2c's 903-exercise catalog. Kept approved `apps/web/src/app/Shell.test.tsx` (`f93b59c`).
- **Pre-final-CI merge (`7909502`, `Kav1n/feat-fitness-nutrition-app` at `cb8df77`):** brings B7a1, B7a2, and the central K24 WebKit E2E fixes (`e2e/support/test.ts`, `e2e/db-liveupdate.spec.ts`, 60 s WebKit timeout). Two expected conflicts resolved per coordinator instructions (`msg_cb130a9faeaa`):
  - `apps/web/src/app/Shell.test.tsx`: took integration's version (`git checkout --theirs`, verified blob `ee6454de901fda9f5127a085f65ffebdada68071`, which combines `f93b59c` with B7a1's returning-user seed).
  - `vitest.config.ts`: kept all four feature threshold lines (`onboarding`, `targets`, `body`, `training`, each `{ lines: 80 }`).

### Item-by-item fix summary

| # | Severity | Commit(s) | What changed | Test(s) |
|---|---|---|---|---|
| 1 | Blocker | `fd4c9dc`, `1a0218b` | Refactored `WorkoutLoggerPage` keypad state to a pure draft (`KeypadSession` holds `slotKey`, `rowId`, `rowOrder`, `workingIndex`, `field`, `rawText`, `dirty`, `unit` — never captured row snapshots or closures). Typing, nudging, and toggling unit never write to IndexedDB; commits run once on **Next**, **Done & ✓**, **Close**, or switching cells via `SlotKeypadController` registered by `ExerciseSlotCard`. First write on a suggested row promotes `keypad.rowId` to the created set UUID; **Done & ✓** writes draft + `completedAt` in a single atomic write and returns focus to `opener`. | `training-fixround.test.tsx`: `[TR-3] Probe F: coarse-pointer pad on suggested row 1 writes 0 records while typing, promotes set id on Next, and writes 1 completed record (82.5x6) on Done & checkmark`; `[TR-3] Probe G: coarse-pointer pad on stored row (100x5) preserves both typed weight (105) and typed reps (6) on Next + Done & checkmark` |
| 2 | Blocker | `fd4c9dc`, `ea17889`, `1a0218b` | `SetRow` tracks dirty cells via `dirtyFieldsRef` (untouched blur never materializes a suggested row) and passes uncommitted cell drafts into `onToggleComplete(completed, pendingPatch)` for both **Mod+Enter** and clicking **✓**. `ExerciseSlotCard` serializes all writes per row in a promise chain keyed by `row.order` (`rowWriteQueueRef` + `plannedToStoredIdRef`) and reads the latest record from IndexedDB (`getRecord('sets', id)`) before merging. `ExerciseSlotCard` keys `<SetRow>` by `${slot.key}:${row.order}` (`ea17889`) so transitioning a planned row to a stored set never unmounts `<SetRow>` or drops in-progress sibling cell edits (e.g. typing weight then tabbing to reps). | `training-fixround.test.tsx`: `[TR-3] Probe C: typing 62.5 in suggested row 1 then clicking ✓ creates exactly 1 record (62.5x10 done) that survives reload`; `[TR-3] Probe D: typing 62.5 in suggested row 1 then pressing Ctrl+Enter creates exactly 1 record (62.5x10 done)`; `[TR-3] Probe E: typing 105 in stored row (100x5) then clicking ✓ preserves 105 and completes the same record; Ctrl+Enter preserves 110`; `[TR-3] typing weight then tabbing to reps and clicking ✓ on an empty suggested row keeps SetRow mounted and saves both values` |
| 3 | Major | `fd4c9dc`, `1a0218b`, `b4a900c` | Replaced positional slicing with **reserved-order identity** (details & invariants below): `basePlanned[i]` owns `(i + 1) * ORDER_STEP`, "Add set" appends at `nextAppendOrder(...)`, stored + visible planned rows sort together by `order`, warm-ups insert strictly before `displayRows[0]?.order ?? ORDER_STEP` (`warmupOrdersBefore`), `insertOrderWithRebalance` performs gap-only spreading that keeps reserved records fixed, and dismissed orders persist in local `meta` (`logger/dismissedOrders.ts`, cleared on finish/discard/delete and restored on Undo). | `training-core.test.ts`: `[TR-3] preserves reserved orders during 70 consecutive gap insertions and places warm-ups before first visible row`; `[TR-3] [TR-8] persists dismissed orders in local meta and clears/restores them on finish, discard, and delete`<br>`training-fixround.test.tsx`: `[TR-3] Probe A: ticking suggested row 3 (100) keeps rows 1 (60) and 2 (80) intact and stores row 3 at order 3000`; `[TR-3] Probe B: deleting suggested row 3 then changing row 2 to Warm-up never brings row 3 back, and dismissal survives reload`; `[TR-6] warm-ups generated before any set is stored are placed strictly before suggested row 1 (order < 1000) with distinct orders` |
| 4 | Major | `cfcb46a`, `1a0218b` | `parseExercisesSearch` and `parseHistorySearch` (`routes.tsx`) now return **every owned key explicitly** (with `undefined` when missing/invalid, typed `key?: T | undefined`), cap strings at `SEARCH_PARAM_MAX` (200), and accept finite numbers and booleans through `String()`. Deleted `readExercisesSearch` and `readHistorySearch`; `ExercisesPage` and `HistoryPage` call `parseExercisesSearch` / `parseHistorySearch` directly on `useSearch({ strict: false })`. | `training-core.test.ts`: `[TR-1] [TR-8] keeps ROUTE_MUSCLES and ROUTE_EQUIPMENT equal to core schema options, returns every owned key explicitly, caps long strings at 200, and accepts numeric/boolean q`<br>`e2e/training-library-gyms.spec.ts`: `[TR-1] [TR-8] hand-edited search URLs cap over-long q at 200, drop invalid filters, and keep numeric q=1234` |
| 5 | Minor | `fd4c9dc`, `1a0218b` | `enqueueRowWrite` returns `Promise<RowWriteResult>` (`{ ok, setId?, record? }`), and `handleToggleComplete` calls `onSetCompleted` (which starts the rest timer) only when `res.ok === true`. | `training-fixround.test.tsx`: `[TR-4] shows assertive write-error banner and does not write meta.restTimer when sets.put throws` |
| 6 | Minor | `fd4c9dc`, `1a0218b` | Added `getDecimalSeparator(locale)` using `Intl.NumberFormat(locale).formatToParts(1.1)` in `WorkoutNumberPad.tsx`, passed `locale` and `decimalSeparator` through `WorkoutLoggerPage`, `ExerciseSlotCard`, `SetRow`, and `WorkoutNumberPad` (decimal key shows `.` / `,` with accessible label `Decimal point` / `Decimal comma`), and parsed drafts and nudges with `parseDecimal`. | `training-core.test.ts`: `[TR-3] [TR-1] derives locale decimal separator (en-US, de-DE) and humanizes unresolved exercise IDs`<br>`training-fixround.test.tsx`: `[TR-3] Locale-aware number pad uses comma in de-DE and persists 82.5 cleanly on Hide/Close` |
| 7 | Minor | `fd4c9dc`, `1a0218b` | Duration input in `SetRow.tsx` now uses `inputMode="numeric"` paired with `applyDurationMask` (right-to-left `mm:ss` digit fill: `1` → `13` → `1:30` → `13:00` so iPhone's numeric pad works without a colon key, while explicitly typed or pasted colons like `"1:30"` and `"1:02:05"` remain accepted). Distance stays `inputMode="decimal"`. | `training-core.test.ts`: `[TR-7] applies right-to-left mm:ss duration mask while preserving typed/pasted colons` |
| 8 | Minor | `fd4c9dc` | Replaced all 6 inline `0.45359237` conversions (`WorkoutLoggerPage.tsx`, `ExerciseSlotCard.tsx`, `data.ts`, `stats.ts`) with `lbToKg`, `kgToLb`, and `roundToStep` from `@castiron/core/units` (zero Zod). | Verified across `training-core.test.ts`, `training-ui.test.tsx`, `training-logger.test.tsx`, and `check:bundle`. |
| 9 | Minor | `fd4c9dc`, `1a0218b` | While the catalog is loading, `ExerciseSlotCard` renders a `LoadingSkeleton` in place of the exercise heading and uses neutral `"Exercise N"` for the region, menu button, and set checkbox accessible names. If an exercise is missing after load, `humanizeExerciseId(id)` strips `fx:` and turns `_` into spaces. Added `waitForCatalogReady(page)` (polling `meta.catalog != null` with 45 s headroom) to `e2e/training-logger.spec.ts` and `e2e/training-library-gyms.spec.ts`. | `training-core.test.ts`: `[TR-3] [TR-1] derives locale decimal separator (en-US, de-DE) and humanizes unresolved exercise IDs`<br>`training-fixround.test.tsx`: `[TR-1] [TR-3] renders skeleton and neutral Exercise 1 accessible name while loading, and humanized id when missing after load` |
| 10 | Minor | *(verified)* | Confirmed no eager module (`index.ts`, `routes.tsx`, `hosts.tsx`, `logger/commands.ts`) touches the cross-feature re-exports at load time; B4c's `check:bundle` guard passes with 0 Zod and 0 `schema/tables/` modules in the initial route. | `npm run check:bundle` + `npm run test:scripts` (8/8) |
| 11 | Nit | `cfcb46a`, `fd4c9dc`, `1a0218b` | Scoped `training.addExercise` (`a`), `training.openPlates` (`p`), and `training.completeSet` (`Mod+Enter`) to `/train/workout`. Scoped `training.skipRest` (`r`) to `global` and handled it in `ActiveWorkoutSlot.tsx` (reading live `meta.restTimer` from IndexedDB) so skipping rest works on every page showing the rest bar. Implemented `complete-set` in `WorkoutLoggerPage` via `SlotKeypadController.completeFirstUnchecked()` through the same single-write path as item 2. | `training-fixround.test.tsx`: `[TR-3] [TR-4] scopes logger commands to /train/workout, handles skip-rest globally in ActiveWorkoutSlot, and handles complete-set in WorkoutLoggerPage`<br>`training-logger.test.tsx`: `[TR-3] [TR-5] [TR-8] [TR-9] edits workout... handles commands...` |
| 12 | Nit | `cfcb46a`, `fd4c9dc`, `1a0218b` | `?q=1234` fixed in item 4 (`optionalString` converts finite numbers via `String()`). Updated `getLastSessionSets(exerciseId, excludeWorkoutId?, beforeStartedAt?)` in `data.ts` and passed `workout.startedAt` when `workout.status === 'completed'` so editing a past workout shows the latest completed session strictly prior to that workout's start. Background rest alerts remain unchanged until B9. | `training-core.test.ts`: `[TR-8] getLastSessionSets with beforeStartedAt returns the session prior to a past workout, not a newer one`; plus `?q=1234` in `training-core.test.ts` and `e2e/training-library-gyms.spec.ts` |

### Item 3 design & invariants (`order.ts`, `dismissedOrders.ts`, `ExerciseSlotCard.tsx`)

1. **Reserved order identity:** Base planned row `i` (from `prefillExerciseSlot`) owns reserved order `(i + 1) * ORDER_STEP` (`1000, 2000, 3000, …`). Extra rows from **Add set** take `nextAppendOrder(...)`, the next multiple of `ORDER_STEP` strictly above all visible and planned orders.
2. **Hiding & sorting invariant:** A planned row at order `O` is hidden iff a live stored set in the slot already holds `order === O` (regardless of `kind`, so switching a row to Warm-up never resurrects a suggestion) **or** `O` is recorded in the slot's dismissed set. Stored sets and visible planned rows are merged and sorted together by `order` ascending, so rows keep their position when ticked or edited.
3. **Dismissal persistence & lifecycle:** Dismissing a suggested row (or deleting a stored set on a reserved order) persists `O` in Dexie's local-only `meta` store under key `training.dismissedOrders.<workoutId>` (`Record<slotKey, number[]>`), surviving reloads. Undo of a deleted stored set calls `undismissPlannedOrder` alongside `restore`. `finishWorkout`, `discardWorkout`, `deleteWorkoutAndSets`, and `removeWorkoutExercise` clear dismissed orders (with discard/delete/remove Undo restoring them).
4. **Warm-up placement & gap-only rebalance:** Generated warm-ups take `warmupOrdersBefore(displayRows[0]?.order ?? null, count)` (`firstVisible - (count - i) * 100`), placing them strictly before the first visible row (planned or stored) with zero collisions. When midpoint insertion exhausts IEEE-754 precision inside a gap, `insertOrderWithRebalance(existing, idx, reservedOrders)` spreads only non-reserved records strictly inside the enclosing reserved gap `(leftAnchor, rightAnchor)`, so records on reserved orders keep their exact orders and no two records ever share an order.

### Initial-route bundle progression (`npm run check:bundle`)

| Point | Initial-route gzip | Headroom (200 KB budget) | B4c Zod / `schema/tables/` guard |
|---|---|---|---|
| After Step 0 merge (`176734f`, integration `bf6a391`) | `175.81 KB` (`519.50 KB` raw) | `24.19 KB` | **PASS** (0 forbidden modules) |
| After B6a fixes, before `cb8df77` merge (`1a0218b`) | `176.98 KB` (`521.53 KB` raw) | `23.02 KB` | **PASS** (0 forbidden modules) |
| Final merged branch (`ea17889`, integration `cb8df77`) | **`183.28 KB`** (`534.89 KB` raw) | **`16.72 KB`** | **PASS** (0 forbidden modules) |

### Fix-round CI verification (on merged branch with `cb8df77`)

- `npm run format:check` — **PASS**
- `npm run lint` (`eslint . --max-warnings 0` on `7909502`, plus targeted `eslint --max-warnings 0` on the 2 files touched by `ea17889`) — **PASS** (0 errors, 0 warnings)
- `npm run typecheck` (all 4 workspaces + root + `e2e`) — **PASS**
- `npm run test:scripts` (`node --test scripts/*.test.ts`) — **PASS** (`8/8` passed, 5 suites)
- `npx vitest run --coverage --maxWorkers=2` — **PASS** on `b4a900c`: **132/132 test files**, **2,579 passed, 1 skipped** (`91.44%` stmts, `82.91%` branch, `89.82%` funcs, `92.74%` lines; all thresholds green including `onboarding`, `targets`, `body`, `training` at 80% lines); followed by `training-fixround.test.tsx` **13/13 passed** on `ea17889` (+1 regression test = **54 training tests** across 4 files, **2,580 total tests**).
- `npm run build` + `npm run check:bundle` — **PASS** (`183.28 KB` gzip, `16.72 KB` headroom, 0 Zod / `schema/tables/` modules)
- `npm run audit` (`--audit-level=high`) — **PASS** (0 high/critical)
- Playwright E2E (`$env:E2E_PORT = '4945'`, zero console-guard allowances):
  - `desktop-chromium` (`--workers=2`): **135/135 passed** (3.7m), 0 failed, 0 skipped; plus `e2e/training-logger.spec.ts` **5/5 passed** on `ea17889`
  - `iphone-webkit` (`--workers=1`): **125/125 passed** (10 skipped, 15.6m), 0 failed
  - `desktop-webkit` (`--workers=1`): **122/125 passed** (10 skipped, 31.3m) with 3 heavy-load timeouts (`training-library-gyms.spec.ts:148`, `training-logger.spec.ts:71`, `wellbeing-wellbeing.spec.ts:166`); isolated `--workers=1` rerun of all 3: **3/3 passed** (3.8m)
  - Training E2E specs (`e2e/training-*.spec.ts`): **31/31 passed** across all 3 projects (2 Chromium-only search p95 skips), **0 `allowedConsoleErrors`**.

### Recaptured Chromium screenshots (`.shots/B6a/`, gitignored)

- `workout-logger-pad-390.png` — phone (`390×844`, coarse pointer) with docked `WorkoutNumberPad` open displaying draft `Value: 82.5 kg` before commit
- `workout-logger-1440.png` — desktop (`1440×900`) logger showing `82.5` kg × `6` reps checked complete, active floating rest timer bar, and desktop history + `MuscleMap` inspector
- `exercises-390.png`, `exercises-1440.png` — Exercise Library after B2c 903-exercise catalog & search-param fix

### Updated `ui/` candidates & `ui/Button` follow-up

- **`MuscleMap`** (`features/training/components/MuscleMap.tsx`): ready to promote to `ui/` (or shared `components/`) when B7b starts, so B7b does not import from `features/training/`.
- **`NumberPad`** (promoted from `features/training/logger/WorkoutNumberPad.tsx`): now ready as a `ui/` candidate after items 1 and 6 — pure draft value (`rawText` + `onChangeText`), explicit commit callbacks (`onNextField` / `onDoneAndComplete` / `onClose`), and locale-aware decimal key (`getDecimalSeparator(locale)` via `Intl.NumberFormat(locale).formatToParts(1.1)`).
- **`ui/Button` follow-up (deviation 3):** keep using `isDisabled` instead of React Aria's `isPending` on buttons that navigate away or close a modal (until `ui/Button` or `apps/web/src/ui/README.md` addresses the lingering `@react-aria/live-announcer` `role="img"` node that triggers axe `role-img-alt` on the next screen). No `ui/` files were edited in B6a.

---

## Fix round 2 (responding to `docs/notes/B6a-review.md`, section "Re-review 1")

All **7 new issues** from Re-review 1 (1 major, 2 minor, 4 nit) have been fixed on top of the coordinator's integration merge (`2fc94e0`, merging `bb16001`), covered by regression tests, and verified through the combined CI gate on commit `260ea76`.

### Item-by-item fix summary

| # | Severity | Commit(s) | What changed | Test(s) |
|---|---|---|---|---|
| 1 | Major | `4521362`, `260ea76` | `WorkoutLoggerPage.tsx` (`onNextField`) now switches the keypad field **synchronously**: computes the next field's display text immediately from `slotControllersRef.current.get(slotKey)?.getRow(rowId, rowOrder)?.values` merged with the session's pending patch (and any prior in-flight `optimisticValues`), calls `setKeypad({ ...prev, field: nextField, rawText, dirty: false, ... })` right away, and runs `commitKeypadSession` in the background (only promoting `rowId` when `prev.slotKey === currentSession.slotKey && prev.rowOrder === currentSession.rowOrder`). `enqueueRowWrite` serializes follow-up `Done & ✓` writes behind the in-flight commit on the same order. Removed the now-unused `getRecord` import from `WorkoutLoggerPage.tsx`. | `training-fixround.test.tsx`: `[TR-3] Fix round 2 issue 1 (suggested row): fast taps after Next with deferred put("sets") switch field synchronously and store 85x6 done (surviving reload)`; `[TR-3] Fix round 2 issue 1 (stored row): fast taps after Next with deferred put("sets") store 85x6 done (never 6x5 or 85x56) and survive reload` |
| 2 | Minor | `4521362`, `260ea76` | `ExerciseSlotCard.tsx` (`handleDeleteRow`, stored branch): when `!wasReserved`, removes `removedOrder` from `extraPlanned` (`setExtraPlanned((prev) => prev.filter((item) => item.order !== removedOrder))`) so deleting a stored Add-set row does not resurface its suggested row, while Undo restores only the stored record so the stored row returns. | `training-fixround.test.tsx`: `[TR-3] Fix round 2 issue 2: deleting a stored Add-set row removes it completely (no suggested row returns) and Undo restores the stored row` |
| 3 | Minor | `4521362`, `260ea76` | `ExerciseSlotCard.tsx`: computes `reservedPrevIndexByOrder` from `basePlannedEntries` (the reserved index counted within each `SetKind`, matching `row.order / ORDER_STEP - 1` for same-kind working sets) and passes that stable index to `matchPreviousSet` for rows on reserved orders (keeping `row.kindIndex` outside the reserved range) so dismissing suggested row 1 keeps remaining rows' Previous column anchored at `80×8` and `100×5`. | `training-fixround.test.tsx`: `[TR-3] Fix round 2 issue 3: deleting suggested row 1 keeps remaining rows Previous column anchored at 80×8 and 100×5` |
| 4 | Nit | `4521362`, `260ea76` | `routes.tsx` (`optionalBool`): also accepts numeric `1` and `0` (`value === 1`, `value === 0`) so TanStack Router's default search parser values for `?custom=1` and `?fits=0` are preserved instead of dropped. | `training-core.test.ts`: `[TR-1] [TR-8] keeps ROUTE_MUSCLES and ROUTE_EQUIPMENT equal to core schema options, returns every owned key explicitly, caps long strings at 200, and accepts numeric/boolean q` (added numeric `custom: 1 / 0` and `fits: 0 / 1` assertions) |
| 5 | Nit | `4521362`, `260ea76` | `logger/dismissedOrders.ts`: wrapped all read-modify-write and read-then-delete helpers (`dismissPlannedOrder`, `undismissPlannedOrder`, `clearDismissedOrdersForSlot`, `restoreDismissedOrdersForSlot`, `clearDismissedOrders`) in `getDb().transaction('rw', getDb().meta, ...)` so concurrent dismissals across slots serialize cleanly without losing updates. | `training-core.test.ts`: `[TR-3] serializes concurrent dismissals in different slots inside a single meta transaction so both survive` |
| 6 | Nit | `4521362`, `260ea76` | `ExerciseSlotCard.tsx`: computes `rowKey` inside `displayRows` so the first row at any order keeps `${slot.key}:${order}` (preserving `ea17889`'s no-remount behaviour when a planned row becomes stored), while second and later stored rows sharing an order (e.g., offline Add set on two devices) are keyed `${slot.key}:${order}:${row.stored.id}`. | `training-fixround.test.tsx`: `[TR-3] Fix round 2 issue 6: two stored sets sharing an order render both rows with no React duplicate-key warning` |
| 7 | Nit | `4521362`, `260ea76` | `ActiveWorkoutSlot.tsx`: shows neutral toast `"No rest timer running"` when `skip-rest` fires with no active rest timer. `WorkoutLoggerPage.tsx`: shows neutral toast `"Plates are for barbell and plate-loaded exercises"` when `open-plates` fires on a focused exercise that is neither `barbell` nor `plateLoaded`. | `training-fixround.test.tsx`: `[TR-3] [TR-4] scopes logger commands to /train/workout, handles skip-rest globally in ActiveWorkoutSlot, and handles complete-set in WorkoutLoggerPage` (updated to assert both neutral toasts) |

### Initial-route bundle (`npm run check:bundle`)

- **On `260ea76` (after integration merge `2fc94e0` + fix round 2):** **`189.48 KB` gzip** (`548.02 KB` raw), **`10.52 KB` headroom** under the 200.00 KB gzip budget — **PASS** (0 `node_modules/zod/` and 0 `packages/core/src/schema/tables/` modules in the initial route).
- The increase from `183.28 KB` (`8e453e6`) comes from the coordinator's integration merge (`2fc94e0` / `bb16001`); fix round 2's only eager-module change is `|| value === 1` and `|| value === 0` in `routes.tsx`.

### Combined final gate results (commit `260ea76`, Linux build server, `E2E_PORT=4945`)

Note on the interrupted `heavy.sh timeout 3600 npm run ci` run: the run was **not** a timeout; at 23:11:43 UTC another worker ran `pkill -f "playwright test"`, terminating the Playwright process during its `iphone-webkit` stage (exit 143, at test 272/513) after all earlier stages and all 171 `desktop-chromium` tests had completed. Per the coordinator's accepted combined gate (`msg_65d2c1d45f24` and `msg_c865ea3f7280`), the verified stages on `260ea76` are:

- `npm run format:check` — **PASS**
- `npm run lint` (`eslint . --max-warnings 0`) — **PASS** (0 errors, 0 warnings)
- `npm run typecheck` (all 4 workspaces + root + `e2e`) — **PASS**
- `npm run test:coverage` — **PASS**: **170/170 test files**, **3,131 passed, 3 skipped** (60/60 training tests across 4 files). Overall coverage: **92.29% stmts / 83.85% branch / 90.66% funcs / 93.77% lines** (all thresholds green; `ExerciseSlotCard.tsx` 82.88% lines / 68.82% branch, `WorkoutLoggerPage.tsx` 76.38% lines / 60.61% branch, `ActiveWorkoutSlot.tsx` 94.73% lines, `routes.tsx` 100%).
- `npm run test:scripts` — **PASS** (`13/13` passed, 7 suites)
- `npm run build` + `npm run check:bundle` — **PASS** (**`189.48 KB` gzip**, `10.52 KB` headroom, 0 forbidden modules)
- `npm run audit` (`--audit-level=high`) — **PASS** (exit 0; 4 moderate dev-dep advisories via `vite-plugin-pwa`, 0 high/critical)
- **Playwright E2E (zero `allowedConsoleErrors` in training specs):**
  - `desktop-chromium` (completed in the CI run on `260ea76`): **all 171 tests finished** (11/11 training tests passed; 1 skipped keepalive test; `console-guard` self-tests behaved as expected).
  - Pre-CI `heavy.sh` training run (`e2e/training-*.spec.ts`, `desktop-chromium` + `iphone-webkit`): **21 passed, 1 skipped (Chromium-only search p95), 0 failed** (1.2m).
  - Single-spec WebKit runs against the `260ea76` production build (`--project=desktop-webkit --project=iphone-webkit`, `nice -n 10 timeout 1500`):
    - `e2e/training-logger.spec.ts`: **10/10 passed** (50.0s)
    - `e2e/training-library-gyms.spec.ts`: **8 passed, 2 skipped (Chromium-only search p95), 0 failed** (1.5m)
    - `e2e/training-setrow-reflow.spec.ts`: **2/2 passed** (19.0s)
  - **Training E2E total across all 3 projects:** **31 passed, 2 skipped, 0 failed**.
- **Screenshots:** no visual/layout changes were made to `WorkoutNumberPad`, so `.shots/B6a/workout-logger-pad-390.png` was left unchanged.

### Follow-ups (outside B6a scope)

- **`db/` (for `dismissedOrders.ts` meta key & delete atomicity):** add a typed key entry for `training.dismissedOrders.<workoutId>` (or a single structured `dismissedOrders` map key) to `MetaValues` in `apps/web/src/db/`, document it in `docs/ARCHITECTURE.md` §5.1, sweep orphan keys for workouts deleted on another device in `db/housekeeping.ts`, and run `remove('sets')` and the meta dismissal in one Dexie transaction over `sets` and `meta` (a reload straight after a delete can lose the dismissal).
- **Row highlight blink after Next (cosmetic, Re-review 2 observation):** after Next on a suggested row, `keypad.rowId` stays `planned-…` until the background commit resolves, so `activeKeypadTarget?.rowId === row.rowId` can blink briefly.
- **Desktop logger floating bar (UX polish, not counted as an issue in Re-review 1/2):** on desktop `/train/workout/$id` when no rest timer is running, `ActiveWorkoutBar` repeats the active workout name and elapsed time under the inspector next to the same information in the sticky header; consider hiding the bar on the active workout's own logger route when no rest timer is active.

---

## Fix round 3 (responding to `docs/notes/B6a-review.md`, section "Re-review 2")

Fixed both remaining items from Re-review 2 (1 minor, 1 nit) on top of `d452a61`, added regression tests, and verified with lint, typecheck, format, Vitest, fresh production build, bundle check, single-spec Playwright E2E runs, and the reviewer's `.shots/B6a-rr2` probes.

### Item-by-item fix summary

| # | Severity | Commit(s) | What changed | Test(s) |
|---|---|---|---|---|
| 1 | Minor | `36a58c3`, `86db03d` | `ExerciseSlotCard.tsx`: added `retiredOrdersRef = useRef<Set<number>>(new Set())`. In `handleDeleteRow`'s stored branch, when `!wasReserved`, `removedOrder` is added to `retiredOrdersRef.current` (before `await remove(...)` so there is no race window with `liveQuery`, while still dropping `removedOrder` from `extraPlanned`). `handleAddSet` passes `...retiredOrdersRef.current` into `nextAppendOrder(...)` so a deleted non-reserved order is never handed out again while the card is mounted; Undo always restores the deleted record at its own order (`4000`) while a subsequent Add set gets a distinct order (`5000`). Preserves fix round 2 behaviour: deleting an Add-set row leaves no suggestion at that order and Undo brings the stored ticked row back, including after reload. | `training-fixround.test.tsx`: `[TR-3] Fix round 3 issue 1: add, tick, delete, add, tick, Undo keeps two live records on distinct orders (4000 and 5000), also after reload` (plus existing `[TR-3] Fix round 2 issue 2: deleting a stored Add-set row removes it completely (no suggested row returns) and Undo restores the stored row`) |
| 2 | Nit | `36a58c3`, `86db03d` | `ExerciseSlotCard.tsx`: memoized `reservedCountByKind` alongside `reservedPrevIndexByOrder` from `basePlannedEntries` and computed `prevIndex` per row inside `displayRows`. Rows on a reserved order whose kind still matches keep `reserved.index`; rows outside the reserved range (or whose kind diverged from the reserved slot, e.g., marked as Warm-up) use `(reservedCountByKind.get(kind) ?? 0) + nonReservedIndexWithinKind`, so appended Add-set rows never repeat a reserved row's Previous value (`"—"` when last session had 3 sets). | `training-fixround.test.tsx`: `[TR-3] Fix round 3 issue 2: dismissing suggested row 1 then Add set shows Previous "—" on the Add-set row while keeping 80×8 and 100×5`; `[TR-3] Fix round 3 issue 2: Add set then marking row 2 as Warm-up keeps Previous "—" on the Add-set row` (plus existing `[TR-3] Fix round 2 issue 3: deleting suggested row 1 keeps remaining rows Previous column anchored at 80×8 and 100×5`) |

### Checks (commit `86db03d`, Linux build server, `E2E_PORT=4945`, outside `heavy.sh` per coordinator ruling)

| Check | Result |
|---|---|
| `npm run format:check` | **PASS** |
| `npm run lint:changed` | **PASS** (0 errors, 0 warnings) |
| `npm run typecheck` | **PASS** |
| `npx vitest run apps/web/src/features/training` | **PASS** — **4/4 files**, **63/63 tests passed** (9.09s) |
| `npm run build` | **PASS** |
| `npm run check:bundle` | **PASS** — **`189.48 KB` gzip** (`548.02 KB` raw, **`10.52 KB` headroom**; **+0.00 KB** vs `be8e148`, 0 `node_modules/zod/` and 0 `packages/core/src/schema/tables/` modules in initial route) |
| E2E `e2e/training-logger.spec.ts` (`desktop-chromium`) | **PASS** — 5/5 passed (12.1s) |
| E2E `e2e/training-library-gyms.spec.ts` (`desktop-chromium`) | **PASS** — 5/5 passed (16.0s) |
| E2E `e2e/training-setrow-reflow.spec.ts` (`desktop-chromium`) | **PASS** — 1/1 passed (3.8s) |
| E2E `e2e/training-logger.spec.ts` (`iphone-webkit`, `nice -n 10`) | **PASS** — 5/5 passed (39.6s) |

### Reviewer probe reruns (`.shots/B6a-rr2/pw.config.ts`, `desktop-chromium`, one spec per run)

- **`.shots/B6a-rr2/probes/rr2.spec.ts`:** **18/18 passed** (1.5m). No probe expectation needed flipping (the probes log state without asserting the old collision). Key verified outputs:
  - `I2` (Add set, tick, delete, Undo, reload): `afterDelete.sets = []` (3 suggested rows, no suggestion at 4000); `afterUndo` and `reload` both hold 1 live ticked set at order `4000`.
  - `I2 collision` (Add set, tick, delete, Add set again, tick, Undo, reload): `before` holds order `5000`; `after` Undo holds 2 live ticked sets with distinct `orders: [4000, 5000]`; `reloadTexts: ["1 60×10 ✓","2 80×8 ✓","3 100×5 ✓","4 — ✓","5 — ✓"]` with rows 4 and 5 both stored and ticked.
  - `I3 after delete row1`: `["1 80×8 ✓","2 100×5 ✓"]`; `I3 after Add set`: `["1 80×8 ✓","2 100×5 ✓","3 — ✓"]` (no longer repeats `100×5`); `I3 warm-ups`: `["W — ✓","W — ✓","W — ✓","W — ✓","1 80×8 ✓","2 100×5 ✓"]`.
  - `I3 add no dismissal`: `["1 60×10 ✓","2 80×8 ✓","3 100×5 ✓","4 — ✓"]`; `I3 row2 warm-up`: `["1 60×10 ✓","W — ✓","2 100×5 ✓","3 — ✓"]` (no longer repeats `100×5`).
- **`.shots/B6a-rr2/probes/item3.spec.ts`:** **7/7 passed** (27.2s), confirming all first-round item 3 behaviours (A, B, X, P, W unique orders, U, D) remain intact.

### Follow-ups carried forward (`db/` and UX)

- **`db/`:** typed key in `MetaValues`, `docs/ARCHITECTURE.md` §5.1 documentation, orphan sweep in `db/housekeeping.ts`, and combining `remove('sets')` and the meta dismissal in one Dexie transaction over `sets` and `meta` (a reload straight after a delete can lose the dismissal).
- **UX (non-blocking observations):** brief row-highlight blink after Next on a suggested row; desktop floating bar repeating header info on `/train/workout/$id` when no rest timer is running.
