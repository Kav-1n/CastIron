VERDICT: FIX NEEDED

# B7a1-review — Independent Review of B7a1 (Onboarding, Targets & Wellbeing)

- **Reviewer:** Gemini 4 Neon (High) — independent model family from author (`claude-sonnet-5-5-high`)
- **Branch / HEAD:** `Kav1n/b7a1-onboarding` @ `60fa2b1` (base `b39b028`, merged `Kav1n/feat-fitness-nutrition-app` @ `f7a384a` in `df9a3a8`)
- **Diff reviewed:** `git diff Kav1n/feat-fitness-nutrition-app...HEAD` (68 files, +7,705 / −13 lines)
- **Date:** 2026-12-07

## CI, Coverage & Bundle Results (`E2E_PORT=4950`, HEAD `60fa2b1`)

Full `npm run ci` ran on port `4950` (first full CI run on `60fa2b1`):

| Stage | Result | Details |
| --- | --- | --- |
| `format:check` | PASS | Prettier clean across all files |
| `lint` | PASS | ESLint clean (`--max-warnings 0`) |
| `typecheck` | PASS | All 4 workspaces + root + `e2e/tsconfig.json` |
| `test:coverage` | PASS | **115 files passed**, **2,325 passed**, 1 skipped (144.06 s) |
| `build` | PASS | Vite client (14.14 s) + SW precache 58 entries (1,310.16 KiB) |
| `check:bundle` | PASS | **195.45 KB gzip** (`index`: 195.01 KB + `rolldown-runtime`: 0.44 KB; budget 200 KB, 4.55 KB headroom) |
| `e2e` (full, 6 workers) | 197 passed, 2 skipped, **2 failed** | All B7a1 specs (`onboarding-flow`, `onboarding-install`, `targets-editor`, `wellbeing-wellbeing`) passed in all 3 projects (`desktop-chromium`, `iphone-webkit`, `desktop-webkit`). Only 2 untouched `e2e/shell.spec.ts` `iphone-webkit` timeouts under load (see below). |
| `e2e/shell.spec.ts` rerun (`iphone-webkit`, `--workers=1`) | PASS | **16 passed** (4.0 m) — both timed-out tests and `:341` passed cleanly |
| `audit` | PASS | Exit 0 (`--audit-level=high`; 4 moderate `glob`/`minimatch` advisories per K20) |

**Area coverage (threshold: 80% lines):**
- `apps/web/src/features/onboarding/**`: **88.34% lines** (85.46% stmts, 72.10% branches, 79.56% funcs)
- `apps/web/src/features/targets/**`: **91.19% lines** overall (`targets` root 91.19%, `fields/` 92.75%, `sections/` 98.59%, `wellbeing/` 94.64%)
- `apps/web/src/lib/install.ts`: **100% lines** (95.08% stmts, 90.90% branches)

**Untouched WebKit timeouts (K24):** During the parallel 6-worker E2E run, two tests in `e2e/shell.spec.ts` timed out on `iphone-webkit`: `e2e/shell.spec.ts:133` (Command Palette search input locator timeout) and `e2e/shell.spec.ts:230` (Sync dialog locator timeout). Rerunning `e2e/shell.spec.ts` alone on `iphone-webkit` with `--workers=1` passed 16/16 (including `:133`, `:230`, and `:341`). B7a1 does not issue any network fetches on page load, so it does not worsen the `shell.spec.ts:341` navigation-abort flake (fixed in `ec06a91` on integration).

---

## Numbered Issues (Most Severe First)

### 1. [major] `apps/web/src/features/targets/TargetsEditor.tsx:161-164, 373-417` & `apps/web/src/features/targets/sections/ModeGoalSections.tsx:175-202` — Numbers-light (WB-2) leaves Lose/Gain goals active on `/targets` and leaks `kcal`/`kJ` in the Manual below-floor banner

- **What is wrong:**
  1. In Numbers-light mode on `/targets`, `ModeGoalSections.tsx:175-183` only disables `Lose weight` and `Gain weight` when `guards.lifeStage` is true. Both directional weight goals and the weekly rate stepper stay enabled and selectable when `numbersLight` is on (whereas `/onboarding/goal` narrows goals to Maintain / Just track, and `B7a1-review.md` focus #7 requires Numbers-light to narrow goals to Maintain / Just track across screens).
  2. If a user already has `targets.mode === 'manual'` with `manual.energyKcal < floorKcal` (e.g. `900 kcal`) and turns on Numbers-light, `TargetsEditor.tsx:373-417` still renders the below-floor warning banner containing `${formatEnergy(floorKcal, units.energy)}/day` (`"below the general floor of 1,200 kcal/day"`), directly exposing an energy figure in Numbers-light mode (`content.md` §3.3 / WB-2) while `ManualSection` hides the Energy field so the user cannot raise it directly.
- **Evidence:** Live Playwright probe against the built app:
  - `bug2a_numbersLightTargetsGoals`: `{ loseVisible: true, loseEnabled: true, gainEnabled: true }` (also visible in `.shots/B7a1-review/targets-numberslight-1440.png`).
  - `bug2b_numbersLightManualBelowFloorLeak`: `{ leaksKcal: true, match: "is target is below the general floor of 1,200 kcal/day. Very low energy targets carry heal" }`.
- **Suggested fix:** Narrow `/targets` goals to Maintain when `numbersLight` is `true` (matching `GoalStep.tsx:39`), and in `TargetsEditor.tsx:403-405` omit the energy figure from the below-floor banner (or normalize away from an unacknowledged below-floor manual target) whenever `numbersLight` is on.

### 2. [major] `apps/web/src/features/onboarding/GoalStep.tsx:50-55` & `apps/web/src/features/onboarding/finish.ts:48, 70` — Stale `draft.goal` after changing profile restrictions turns pregnancy/lactation targets off on Summary despite "Maintain" appearing checked

- **What is wrong:** `GoalStep.tsx:50-55` uses `shownGoal(draft, today)` to display `Maintain` as checked whenever `goalRestriction(draft, today) !== null` and `draft.goal` is `'lose'` or `'gain'`, but never writes `'maintain'` back to `draft.goal` unless the user actively clicks a different radio. If a user picks `Lose weight`, clicks Back to `/onboarding/profile`, selects pregnancy/lactation (e.g. `pregnancyT2`), clicks Next to `/onboarding/goal` (seeing `Maintain` already selected), and clicks Next to `/onboarding/summary` — or re-runs setup from a saved `goal: 'lose'` and enables pregnancy/lactation — `planOnboarding` (`finish.ts:48`) passes `goalOf(draft)` (`'lose'`) to `proposeCheckIn`, which returns `{ status: 'lifeStage' }` and turns targets `off` instead of proposing maintenance + IOM stage increment. (`FocusStep.tsx:33-37` already resets `goal: 'maintain'` when toggling `numbersLight`, but `ProfileStep` and `finish.ts` do not.)
- **Evidence:** Live Playwright probe (`bug1_pregnancyAfterLose`): `{ maintainCheckedOnGoalStep: true, hasTargetsCard: false, hasLifeStageErrorBanner: true }`.
- **Suggested fix:** Resolve the effective goal in `finish.ts` (`planOnboarding` and `finishOnboarding`) via `shownGoal(draft, today)` (or coerce `draft.goal` to `'maintain'` when `ProfileStep` updates `lifeStage` / `birthYear` into a restricted state), and add a test covering `Lose` → Back → `pregnancyT2` → Next → Summary.

### 3. [major] `apps/web/src/features/onboarding/finish.ts:153-177` & `apps/web/src/features/onboarding/OnboardingPage.tsx:249-266` — Off/track finish preserves stale `waterMl` and `belowFloorAck`, and skipping the Units step leaves `settings.units` out of sync with `draft.units`

- **What is wrong:**
  1. When `plan.mode === 'off'` (e.g. `"Just track"` or skipped profile), `finish.ts:165-167` writes `{ ...plan.targets, mode: 'off', goal: 'track' }` without setting `waterMl: null` or `belowFloorAck: false`. Spec `B7a1.md:109-111` requires `waterMl = null` when off and `belowFloorAck: false` on Finish. On a re-run from a prior targets row with `waterMl: 3000` and `belowFloorAck: true`, choosing `"Just track"` leaves both stale values in IndexedDB.
  2. `OnboardingPage.tsx:249-266` (`skip()`) does not call `saveUnits`, and `finishOnboarding` (`finish.ts:153-163`) never writes `draft.units` into `settings.units`. A US user (`en-US`, where `emptyDraft` defaults `draft.units` to Imperial) who clicks `Skip` on `/onboarding/units` sees Imperial throughout the remaining steps, yet Finish saves `settings.units` as Metric (`kg, cm, ml`) in IndexedDB.
- **Evidence:** Live Playwright probe:
  - `bug3b_rerunJustTrack`: `{ mode: 'off', goal: 'track', waterMl: 3000, belowFloorAck: true, goalWeightPreserved: { value: 65, unit: 'kg' }, trainingDayShiftPreserved: { enabled: true, pct: 15 } }`.
  - `bug3a_usSkipUnits`: `{ imperialChecked: true, savedUnits: { mass: 'kg', length: 'cm', volume: 'ml', energy: 'kcal' } }`.
- **Suggested fix:** In `finish.ts:165-167`, set `waterMl: null, belowFloorAck: false` in the `plan.mode === 'off'` branch as well. Merge `draft.units` into `settings.units` in `finishOnboarding` (or save locale-defaulted units when the user advances/skips Units cleanly).

### 4. [minor] `apps/web/src/features/targets/fields/ProfileFields.tsx:306, 359` — Out-of-range Height/Weight confirmation banner stays hidden until blur while Next is disabled

- **What is wrong:** `ProfileFields.tsx:306` and `:359` render `"Is {value} right?"` only after `heightBlurred` / `weightBlurred` becomes `true`. When a user types an out-of-range Weight (e.g. `350 kg`) as their last field on `/onboarding/profile`, `assessProfile` immediately sets `valid: false` and disables the `Next` button while the confirmation banner is still hidden. Clicking a disabled `Next` button does not blur the input, leaving the user with no explanation until they Tab or click empty space. Additionally, `HeightImperial` (`ProfileFields.tsx:274-285`) does not reset `heightBlurred` on change, so tabbing from Feet to Inches can flash the confirmation banner mid-entry.
- **Evidence:** Live Playwright probe (`bug4_weightOutOfRangeNoBlur`): `{ nextDisabled: true, confirmVisibleBeforeBlur: false, confirmVisibleAfterBlur: true }`.
- **Suggested fix:** Display the `"Is {value} right?"` confirmation banner as soon as the value is finite and outside the typical range (or allow submitting to trigger validation/reveal the banner) and reset `heightBlurred` when imperial feet/inches change.

### 5. [minor] `apps/web/src/features/targets/TargetsEditor.tsx:322`, `sections/ScheduleSections.tsx:20`, `sections/ManualMacroSections.tsx:49` — Inline domain math / constants instead of `@castiron/core` imports

- **What is wrong:** `_feature-common.md` §3 forbids re-implementing domain formulas in components or hooks. `TargetsEditor.tsx:322` computes `profileInput.profile.weightKg / (profileInput.profile.heightCm / 100) ** 2` inline instead of calling `bmi` from `@castiron/core/body`. `ScheduleSections.tsx:20` hardcodes `DEFAULT_SHIFT_PCT = 10` instead of `GOAL_RULE.defaultShiftPct`, and `ManualMacroSections.tsx:49` hardcodes `0.014` instead of `MACRO_RULE.fiberPerKcal`.
- **Evidence:** `TargetsEditor.tsx:322`, `ScheduleSections.tsx:20`, `ManualMacroSections.tsx:49`.
- **Suggested fix:** Import `bmi` from `@castiron/core/body`, `GOAL_RULE.defaultShiftPct` and `MACRO_RULE.fiberPerKcal` from `@castiron/core/nutrition`.

### 6. [minor] `apps/web/src/features/targets/wellbeing/WellbeingSettings.tsx:19-86` — Missing `isReadOnlyRecord('settings', ...)` guard for newer schema versions (`v > known`)

- **What is wrong:** `screens/account-settings-data.md:39` and the dispatch brief require read-only handling (`"Update Castiron to edit this"`) when the `settings` singleton has `v > 1`. `SettingsHost.tsx` does not perform this check globally, and `WellbeingSettings.tsx` neither checks `isReadOnlyRecord('settings', stored)` nor disables its `Switch` and `Select` controls.
- **Evidence:** `WellbeingSettings.tsx:19-86` vs `TargetsPage.tsx:21` (which implements the guard for `targets`).
- **Suggested fix:** Read the raw `settings` record in `WellbeingSettings.tsx`, render `<Banner variant="readonly">Update Castiron to edit this</Banner>`, and disable controls when `isReadOnlyRecord('settings', stored)` is true.

### 7. [minor] `apps/web/src/features/onboarding/WelcomePage.tsx:28-38` — "Skip setup" on `/welcome` does not clear an abandoned `sessionStorage` draft

- **What is wrong:** If a user starts onboarding (creating `castiron.onboarding.draft` in `sessionStorage`), navigates back to `/welcome`, and clicks `"Skip setup and go straight to app"`, `WelcomePage.tsx:28-38` runs `skipSetup()` without calling `clearDraft()`. Later running `"Run setup again"` in the same tab restores the stale abandoned draft instead of the user's stored settings.
- **Evidence:** `WelcomePage.tsx:28-38` never imports or calls `clearDraft()`.
- **Suggested fix:** Call `clearDraft()` after `await skipSetup()` in `WelcomePage.tsx`.

### 8. [minor] `apps/web/src/features/targets/fields/NumericInput.tsx:98-109` & `sections/ScheduleSections.tsx:68-70, 119-121` — Non-integer typing in integer fields desyncs display from state; invalid Shift size / Water inputs silently keep old values

- **What is wrong:**
  1. Typing `1990.5` into Birth Year (`NumericInput` with `maximumFractionDigits={0}`) passes `readNumeric` (`{ ok: true, value: 1990.5 }`), fails `Number.isInteger` in `birthYearMonth` (`profile.ts:72`) with no field error, and on blur formats the input text to `"1991"` while `draft.birthYear` remains `1990.5` (still invalid).
  2. In `ScheduleSections.tsx:69` (`Shift size`) and `:120` (`Daily water`), `onChange` ignores `null` (`if (value !== null) ...`), so clearing the field or typing an out-of-range value leaves the previous valid number in `draft` and keeps `Save targets` enabled.
- **Evidence:** `NumericInput.tsx:98-109`, `profile.ts:72`, `ScheduleSections.tsx:69, 120`.
- **Suggested fix:** Support integer validation when `maximumFractionDigits === 0` in `NumericInput`, and propagate `null` (or an invalid flag) from `ScheduleSection` / `WaterSection` so out-of-range edits block Save.

### 9. [minor] Missing `.shots/B7a1/` screenshots and minor test-assertion gaps

- **What is wrong:**
  1. `_feature-common.md:123-124` requires PNG screenshots of each primary screen at `390×844` and `1440×900` in `.shots/B7a1/` listed in `docs/notes/B7a1.md`. `.shots/` did not exist and `docs/notes/B7a1.md` lists no screenshots (this review generated its own under `.shots/B7a1-review/`).
  2. `onboarding/finish.test.ts:173` tests `settingsPatch` using a non-existent key `restDefaults.compoundSec` (schema field is `compound`; `z.looseObject` passed it through).
  3. `onboarding/finish.test.ts:220-227` tests re-run without seeding a `trainingDayShift` to distinguish `dayTargets.base` from shifted `dayTargets.targets` and without asserting `proposal.inputs.goalChange === true` (verified correct in `finish.ts:59-61`).
  4. `e2e/onboarding-install.spec.ts:14` dispatches `beforeinstallprompt` after `goto('/welcome')` instead of via `page.addInitScript` before mount (verified working on `DOMContentLoaded` in our live probe).
  5. `e2e/wellbeing-wellbeing.spec.ts:81-85` seeds uniform 800 kcal days rather than a 2,200 → 800 kcal drop (verified working in our live probe).
  6. `TargetsEditor.tsx` / `save.ts` do not handle `decideCheckIn` returning `{ status: 'unsafe', reasons }` (`B7a1.md:158`). In current core (`checkin.ts:488-503`), `decideCheckIn(proposal, 'accept')` never returns `'unsafe'` (only `'keepCurrent'` does), so this is unreachable at runtime today, but handling it defensively keeps parity with the return type and spec.
- **Evidence:** `Test-Path .shots` returned `False`; file lines cited above.
- **Suggested fix:** Save the `.shots/B7a1/` PNGs and strengthen those unit/E2E assertions in the fix pass.

### 10. [nit] Minor copy, token, layout, and consecutive-save polish

- `apps/web/src/features/targets/wellbeing/LowIntakeCard.tsx:55`: uses undefined CSS variable `--text-md` (`text-[length:var(--text-md)]`); `tokens.css` defines `--text-base`.
- `apps/web/src/features/targets/sections/ModeGoalSections.tsx:72`: `"Turn off Numbers-light to enter calorie targets."` says `"calorie"` in `kJ` mode (prefer `"energy targets"`).
- `apps/web/src/features/onboarding/GoalStep.tsx:98` & `ModeGoalSections.tsx:188`: `unit="% of body weight"` wraps onto two cramped lines inside `NumberField` at 390 px (`.shots/B7a1-review/onboarding-goal-390.png`).
- `apps/web/src/features/onboarding/SummaryStep.tsx:100`: renders `"After 14 days of logging, Castiron will calibrate this to your real expenditure."` even when Numbers-light is on (when weekly adaptive check-ins pause).
- `apps/web/src/features/targets/TargetsEditor.tsx:342-363`: `Card title="Target mode"` + `RadioGroup label="Target mode"` and `Card title="Goal"` + `RadioGroup label="Goal"` render duplicated headings vertically (`.shots/B7a1-review/targets-390.png`).
- `apps/web/src/features/targets/TargetsEditor.tsx:99, 286-295`: `loaded.base` is not refreshed after `onSave`, so two consecutive saves without leaving `/targets` reuse the pre-first-save `previousTdee`/`previousTargets` on the second save.
- `apps/web/src/features/onboarding/index.ts:17-24` & `steps.ts:18-20`: `$step` validation uses `(STEP_IDS as readonly string[]).includes(value)` rather than `z.enum(...)` (avoids pulling extra Zod usage into the route guard; functionally equivalent for the 6 step ids).

---

## Deliverables, Scope, and Specific Review Questions

### Deliverables status (`docs/task-specs/B7a1.md`)

1. **Routes & `initialRouteRedirect`:** Done (`onboarding/index.ts`, `targets/index.ts`). Uses synchronous `getBootSnapshot()`, never opens IndexedDB; unknown `$step` throws `notFound()`; `program` redirects to `summary` when `onboardingSteps` is empty.
2. **Welcome & `lib/install.ts`:** Done (`WelcomePage.tsx`, `InstallSteps.tsx`, `lib/install.ts`, `main.tsx:11,59`). `lib/install.ts` exports the exact spec API for B8. Verified `beforeinstallprompt` captured on `DOMContentLoaded` before `WelcomePage` mounts and harmless no-op in WebKit.
3. **Onboarding steps & slot API:** Mostly done — Issues #2 (stale `draft.goal`), #3 (skipping Units), #4 (out-of-range confirmation blur). Slot API in `features/onboarding/slots.ts` matches `B7a1.md:72-96` and is documented in `docs/notes/B7a1.md` for B6b-1.
4. **Summary & Finish:** Mostly done — Issues #2 and #3 (`waterMl: null` / `belowFloorAck: false` in off branch). Single `putMany`, slot `settingsPatch` array order, throwing `commit`/`settingsPatch` aborting cleanly, and forbidden `settings`/`targets` slot ops rejecting are all verified and tested.
5. **Targets editor (`/targets`):** Mostly done — Issues #1 (Numbers-light), #5 (inline BMI), #8 (integer/null inputs). Custom split protein basis labels (`lean mass` / `reference weight` / `body weight`), fit warning at vs below `customSplitMinimumKcal`, K22 fallback keeping custom split while writing Balanced check-in, single user floor (`userFloorKcal`), below-BMR warning, and `v: 2` read-only guard all work properly.
6. **Saving & Undo:** Done (`save.ts`, `TargetsEditor.tsx`) — single `putMany` for targets + check-in (+ profile/first weight), Undo restores previous targets and removes check-in in one `putMany`, `RecordTooLargeError` caught with retry banner. (See Issue #9.6 on unreachable `unsafe`.)
7. **Wellbeing settings:** Mostly done — Issue #6 (missing `v > known` read-only guard). Numbers-light switch, life stage with `LIFE_STAGE_KCAL` increments hidden in Numbers-light, WB-4 notice, and links to `/targets` and `/onboarding/units` all work.
8. **Low intake (`WB-5`):** Done (`LowIntakeCard.tsx`, `lowIntake.ts`, `resources.ts`). Uses 20-day window and `day.completeness.manual` only (verified with a 2,200 → 800 kcal drop); hides numbers in Numbers-light; 14-day snooze persists under `castiron.lowIntake.snoozedUntil`.
9. **Exports (`features/targets/index.ts`, `features/onboarding/index.ts`):** Done (`useNumbersLight`, `LowIntakeCard`, `userFloorKcal`, `buildCheckInInput`, `onboardingSteps`, slot types). `features/targets/checkin/` stays empty for B7c; nothing imports `features/body`.
10. **Contributions & `DEVICE_KEYS`:** Done (`targets.lowIntake`, `targets.setup`, `wellbeing` settings section, keyless palette commands `"Edit targets"` and `"Wellbeing"` plus `"Run setup again"`, no `moreLinks`, no quick actions, exact two new keys in `DEVICE_KEYS`).
11. **Hand-off note (`docs/notes/B7a1.md`):** Done except missing screenshot list (Issue #9.1).

### Coordinator Focus Checks

- **Bundle (`195.45 KB` gzip, +3.84 KB over `191.61 KB`):** Inspected `apps/web/dist/assets/index-C1fZ2W0-.js` directly. Zero B7a1 data, proposal, editor, or screen modules (`save`, `finish`, `load`, `checkInInput`, `TargetsPage`, `OnboardingPage`, `WelcomePage`, `TodayCards`, `WellbeingSettings`, `useLiveQuery`) are in the entry chunk. `onboarding/index.ts`'s static `import { getBootSnapshot } from '@/db'` adds 0 bytes because `app/boot.ts` already pulls `bootSnapshot.ts` and `"sideEffects": ["**/*.css"]` keeps `write.ts` and `hooks.ts` lazy. B7a1 code that *could* load lazily instead:
  1. `onboarding/steps.ts`: `TITLES`, `visibleSteps`, and `stepTitle` are only used by lazy `OnboardingPage.tsx`, yet ride into the entry with `isStepId` (~150 B gzip).
  2. `targets/index.ts`: `loadTargetsKit` and lazy `ProfileFields` wrapper are only consumed by lazy onboarding chunks, yet live in the entry chunk along with Vite preload metadata (~250 B gzip).
  3. `lib/install.ts`: `main.tsx` only calls `initInstallPrompt()`, so splitting `useInstallPrompt`/`isStandalone`/`isIosSafari` from a tiny boot listener module would keep them out of the entry (~400 B gzip).
- **Component test timeouts:** Verified `vi.setConfig({ testTimeout: 30_000 })` and `configure({ asyncUtilTimeout: 8000 })` appear **only** inside `onboarding/pages.test.tsx:92-93`, `targets/TargetsEditor.test.tsx:95-96` (plus `:154` `60_000`), and `targets/fields/ProfileFields.test.tsx:39-40`. No global Vitest or Testing Library timeout was modified.
- **`ui/Switch` accessible name:** Owned by U1 (`apps/web/src/ui/Switch.tsx:20-33`), not B7a1. Both label and `description` sit inside `<SwitchButton>`, so the switch's accessible name concatenates them (e.g., `"Numbers-light mode Hide calories, daily energy bars..."`). This **passes WCAG 2.2 AA** (2.5.3 Label in Name, 4.1.2 Name/Role/Value, 2.4.6 Headings & Labels) because the visible label starts the name, but it makes screen-reader announcements verbose. Agree with the author's `ui/` follow-up to associate `description` via `aria-describedby` in U1 later.
- **First-run behavior:**
  - Opening `/` on a fresh DB redirects to `/welcome`.
  - Opening `/today`, `/targets`, `/settings/wellbeing`, or any deep link before completing onboarding opens that route directly without redirecting (`initialRouteRedirect` runs on `/` only, per `_feature-common.md:111`).
  - `Ctrl+K` Command Palette remains available on `/welcome` and `/onboarding/*`, allowing a user to leave onboarding; the `sessionStorage` draft (`castiron.onboarding.draft`) survives leaving and reloading and resumes when returning to `/onboarding/*` or invoking `"Run setup again"` (note Issue #7 if Skip setup is clicked on `/welcome`).
  - Minor note: `getBootSnapshot()` is captured once at `boot()` and not updated in-memory by `putMany`, so only a page reload reflects `onboardingCompletedAt` if something were to navigate in-app to `/` (none of the app's links point to `/`, and `/` uses `replace: true`, so normal navigation is unaffected).
- **Approved scope exceptions:** Inspected `git diff` on `apps/web/src/app/Shell.test.tsx`, `e2e/shell.spec.ts`, `e2e/smoke.spec.ts`, and `e2e/db-sw.spec.ts`. Every edit solely seeds a returning user (`onboardingCompletedAt` set) or navigates to `/today` instead of `/` (plus B7a2's identical empty-hub `todayCards: []` hunks in `Shell.test.tsx`). Zero test assertions were weakened.
- **Spec-vs-core note on `parseDecimal` (`1.234,5` in `de-DE`):** Verified in `packages/core/src/text/decimal.ts:22-23, 64` and live in Playwright (`deDE_manualEnergy`): core's `parseDecimal('1.234,5', { decimalSeparator: ',' })` deliberately parses valid German thousands grouping and returns `{ ok: true, value: 1234.5 }`. Because B7a1 delegates to core's `parseDecimal` as required, `1.234,5` is rejected by range in Weight (`10–700 kg`) and Height (`50–275 cm`), but accepted as `1235` in Manual Energy (`1–20,000 kcal`) and Water (`250–10,000 ml`). This is a core/spec wording discrepancy (`_feature-common.md:81-82` vs `decimal.ts`), not a B7a1 defect; pre-fills (`numberToText`) verified never to group digits (`"2156"`).
- **Author's `ui/` candidates and deviations (`docs/notes/B7a1.md`):**
  - `StepProgress` local component avoiding RAC `ProgressBar`: **accept** (good bundle call; valid `role="progressbar"` with `aria-valuenow/min/max/label`).
  - `ui/Switch` description in accessible name: **accept as U1 follow-up** (see above).
  - Renaming `"Wellbeing settings"` palette command to `"Wellbeing"`: **accept** — verified `e2e/shell.spec.ts:85-89` types `"Settings"` into Command Palette and presses `ArrowDown` + `Enter` expecting `/settings`, which `"Wellbeing settings"` would disrupt.
  - `targets.lowIntake` `order: 5` (spec says `10`): **accept** — stays inside U1f's `< 20` notice tier while sorting above `targets.setup` (`10`) and future `checkInDue` (`10`).
  - Mobile `/targets` preview stacking below form instead of sticky top card: **acceptable v1 deviation**, though a compact summary bar at top would improve mobile ergonomics on a long form.
  - Disabling `Manual` in Numbers-light and offering only `Maintain` in pregnancy/lactation on `/targets`: **accept** (aligns with WB-2 / WB-4 safety goals once Issue #1 is fixed).
  - Omitting iOS 26 `"Open as Web App"` note: **accept** (matches `content.md:129`: *"the steps don't mention it"*).

---

## Checked and Fine

- **K6 Support Resources (`features/targets/wellbeing/resources.ts`):** Verified all four organisations' names and official homepage URLs via web search on 2026-12-07: **ANAD** (US, `https://anad.org/`), **Beat** (UK, `https://www.beateatingdisorders.org.uk/`), **Butterfly Foundation** (AU, `https://butterfly.org.au/`), **NEDIC** (CA, `https://nedic.ca/`). Header `"Verify before release (KNOWN_ISSUES K6)"` and retrieval date `2026-12-06` are present; no hardcoded phone numbers; links open in new tab with `rel="noopener noreferrer"` and `(opens in a new tab)` SR text.
- **WB-1 Copy & Neutral Tone:** Audited all strings across `features/onboarding/**` and `features/targets/**`: zero judgement words, zero weight projections, zero exclamation marks, zero placeholder/lorem text, zero hard-coded colours.
- **WB-5 Low-Intake Safety Card:** Verified 20-day window (`LOW_INTAKE_WINDOW_DAYS === 20`), `complete: day.completeness.manual` (live-tested with a 14-day 2,200 kcal → 20-day 800 kcal drop), single user floor only (`1,200` / `1,350` / `1,500` kcal and `kJ`), number-free Numbers-light copy, and 14-day snooze key `castiron.lowIntake.snoozedUntil`.
- **Targets Math & K22:** Verified `customSplitMinimumKcal`, `splitDoesNotFit` boundary (`energyKcal === minimum` false, `minimum - 1` true, `null` false), K22 balanced fallback preserving custom split in `targets` while writing balanced check-in, `proteinBasis` three-way label condition matching `core/nutrition/macros.ts:65-70`, `waterTargetMl` called without `overrideMl`, `defaultFiberG = Math.round(energyKcal * 0.014)`, and `checkInInput.ts` passing unshifted `dayTargets.base` and `dayTargets.checkIn.tdee`.
- **Accessibility & Visuals (390×844, 1440×900, 320×640):** Axe clean (dark) across `/welcome`, all 5 `/onboarding/$step` screens, `/targets` (standard & manual), `/settings/wellbeing`, and `/today` with `LowIntakeCard` open. Verified `0 px` horizontal overflow at `320×640` across all 8 routes, zero touch targets under `44×44 px` on `/onboarding/profile` at `390×844`, focus moving to `<h1>` on onboarding step navigation, keyless commands appearing in `Ctrl+K` palette and omitted from `?` shortcuts dialog, and crisp dark-lavender visuals in all 13 captured screenshots (`.shots/B7a1-review/*.png`).
- **Offline & Architecture:** Full onboarding completes offline under the built service worker; zero `dexie` or `features/body` imports; zero writes to `castiron.today.cards`; zero console-guard allowances in E2E specs; all 4 new E2E specs import `test`/`expect` from `e2e/support/test.ts`.

## Unverified

- **Real iPhone hardware (`KNOWN_ISSUES` K5):** iOS Safari `"Add to Home Screen"` two-step flow, iOS 26 `"Open as Web App"` switch, standalone `navigator.standalone` / safe-area insets, Dynamic Type scaling, and VoiceOver announcements on iOS.
- **DST transition days & live midnight rollover** during an active `/onboarding` or `/targets` session (dates use `todayDay()` captured once in `useState`, so a tab left open across midnight keeps the mount day until reloaded).
- **Concurrent two-tab edits** on `/targets` or `/settings/wellbeing` (Dexie serializes writes per `B4a`, and `TargetsPage` loads once on mount; cross-tab live conflict UX was not exercised live).
