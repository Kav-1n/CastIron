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
