# B7a — Onboarding, targets, body metrics, wellbeing

Common rules: `docs/task-specs/_build-common.md` and `docs/task-specs/_feature-common.md` (read both first).
- Model: claude-sonnet-5-5-high (fallback: gemini-4-neon-high).
- Worktree: your own child worktree (a new child of `Kav1n/feat-fitness-nutrition-app`); commit there.
- Setup: `. .\\scripts\\env.ps1; npm ci` in your worktree, then build the fixture data bundles as `docs/notes/B2.md`
  describes. Worktrees don't share `node_modules`.
- Depends on U1, B4a, B1b (with B1c and C1) and B2, all merged into your base.
- Area: `apps/web/src/features/onboarding/`, `apps/web/src/features/body/` and `apps/web/src/features/targets/`
  (U1 created all three `index.ts` files). **B7c** extends `features/targets/` later with the weekly check-in: keep
  `features/targets/checkin/` free for it. **B7b** owns `features/progress/`; **B8** owns `features/settings/` and
  `features/account/`.

## Goal
Get a new user from first launch to useful targets in under two minutes, without an account, and keep those targets
honest afterwards. Build the welcome page and the six-step onboarding, the `/targets` editor (modes, goal and rate,
macro presets and the custom split, training-day shift, water, safety floors), body tracking (weigh-ins with an EWMA
trend, measurements, local-only progress photos) and the wellbeing layer every other feature leans on: the
Numbers-light hook, the life-stage and under-18 guards and the 14-day low-intake check. It must beat Caliber and
MyFitnessPal on calm: no weight projections, no judgement words, the user's own floor only, and nothing that
assumes the user wants to lose weight.

## Read
- `docs/design/screens/onboarding.md` (in full), `screens/body.md` Route 1 and Route 2 (Route 3 is B7c's),
  `screens/progress.md` Route 6 (`/targets`), `screens/today.md` "Card assembly order" and "Real copy &
  interactions", `screens/account-settings-data.md` Route 1 "Sections" (the `wellbeing` row only).
- `docs/design/content.md` §2 (units and rounding), §3.1–§3.3 (every wellbeing block and the Numbers-light table).
- PRD §6.1 ON-1, ON-2, ON-4 (ON-3 is B6b's, see deliverable 3), §6.9 TG-1, TG-4, TG-5, TG-6 (TG-2, TG-3, TG-7 are
  B7c's), §6.10 BD-1–BD-3, §6.13 WB-1–WB-6. (The task brief's "BM-x" are the PRD's BD-x.)
- ARCHITECTURE §3.2 (first route), §3.3 (routes), §3.4 (registry), §4.7 (defaults at read time), §4.9 (targets
  and body tables), §5.4 (the photos store is local only), §6 (derived caches), §16 (budgets).
- Core you call (`@castiron/core`): `nutrition/goals.ts` (`GOAL_RULE`, `energyGoal`, `validateManualEnergy`,
  `trainingDayShift`), `nutrition/macros.ts` (`macroTargets`, `CUSTOM_MACRO_LIMITS`, `customSplitMinimumKcal`),
  `nutrition/energy.ts` (`ACTIVITY_PAL`, `LIFE_STAGE_KCAL`, `ageInYears`, `bmr`, `formulaTdee`),
  `nutrition/checkin.ts` (`proposeCheckIn`, `validateManualTargets`, `decideCheckIn`, `lowIntakeCheckIn`,
  `LOW_INTAKE_RULE`), `nutrition/completeness.ts`, `nutrition/water.ts` (`waterTargetMl`), `body/trend.ts`
  (`weightTrend`, `isWeightOutlier`, `weeklyWeightRate`, `WEIGHT_TREND`), `body/composition.ts` (`bmi`,
  `bodyComposition`), `text/` (`parseDecimal`, `decimalSeparatorFor`), `units/`, and `canonicalByteLength` from
  `@castiron/core/sync`. B4a's `db/index.ts` (`useSettings`, `useTargets`, `getDayTargets`, `getDerived`,
  `getNutritionDaily`, the write API, the photo helpers).
- `docs/notes/B1b.md`, `docs/notes/B1c.md` and `docs/notes/B1c-review.md` issue 3 (custom split and `invalid`).
- `docs/task-specs/U1.md` (contributions, `lib/storage.ts` keys, toast and announce helpers, chart wrapper) and
  `docs/task-specs/B6a.md` deliverable 13 (the profile fields the Strength Score reads).

## Deliverables
All paths under `apps/web/src/` unless stated. Every number field in this task reads input with
`parseDecimal(text, { decimalSeparator: decimalSeparatorFor(locale) })` and pre-fills with
`new Intl.NumberFormat(locale, { useGrouping: false })`, as in B5a; stored values are canonical (kg, cm, kcal, ml)
and are converted with `core/units` at the field boundary.

1. **Routes** (each feature's `routes.tsx`), paths exactly as ARCHITECTURE §3.3:
   - `/welcome` (`features/onboarding`); `/onboarding/$step` with `$step` a Zod enum of `units`, `focus`,
     `profile`, `goal`, `program`, `summary`; any other value renders the not-found page. `program` redirects to
     `summary` while no B6b contribution exists (deliverable 3).
   - `/targets` (`features/targets`), `/body` and `/body/photos` (`features/body`).
   - **First route** (ARCHITECTURE §3.2, ON-1): register U1's `initialRouteRedirect` returning `'/welcome'` when
     `settings.onboardingCompletedAt === null` and no synced store has records, from the settings snapshot B4a's
     `boot()` reads before the first render (synchronous, as the hook requires). If B4a exposes no synchronous
     snapshot, ask the coordinator; do not open IndexedDB inside the hook.
   - Visiting `/onboarding/*` after onboarding is complete is allowed (re-run from `/settings/wellbeing`'s "Run setup
     again" link) and never deletes data; it writes a new check-in only on "Start using Castiron".

2. **Welcome** (`/welcome`, onboarding.md Route 1; ON-1, ON-4).
   - The privacy promise, "Get started" (→ `/onboarding/units`), "Sign in" (→ `/account/signin`, B8's route), and
     "Skip setup": writes `settings.onboardingCompletedAt = now` and `targets.mode = 'off'`, then goes to `/today`.
   - ON-4 install tip, exactly as Route 1 "States": on iOS Safari not in standalone mode, the Share → "Add to Home
     Screen" tip; on desktop Chromium, "Install Castiron" calling the saved `beforeinstallprompt` event; hidden in
     standalone mode and on browsers with neither. Decision (drafter): B7a builds only this welcome tip; the Today
     install card and the storage install status are B8's.
   - Edge: a stored but incomplete onboarding (user closed the tab mid-flow) restarts at `units` with the values
     already saved in the in-progress draft (deliverable 3).

3. **Onboarding steps** (`/onboarding/$step`, onboarding.md Route 2 "Step-by-Step Specification"; ON-2, WB-3,
   WB-4, WB-6).
   - Progress: a step indicator ("Step 2 of 5") that counts only visible steps; every step has Back, Next and
     "Skip"; focus moves to the step heading on each step change; the browser Back button moves one step back.
   - Draft: answers live in a session draft (`sessionStorage`, key `castiron.onboarding.draft`, JSON, cleared on
     finish) so a reload keeps them. Nothing is written to IndexedDB before the summary, except the units step's
     unit choices (written immediately so later steps format correctly).
   - `units`: mass, length, volume, energy → `settings.units` (`kg|lb`, `cm|in`, `ml|floz`, `kcal|kj`), defaulted
     from `navigator.language` (US → lb, in, fl oz, kcal; otherwise metric with kcal).
   - `focus`: strength, nutrition, both; the Numbers-light checkbox with content.md §3.2 "Numbers-light mode
     description" → `settings.wellbeing.numbersLight`. Decision (drafter): the focus choice orders the default
     Today cards (U1's `castiron.today.cards`) and is not stored elsewhere.
   - `profile`: equation sex (female, male, "Prefer not to say" = `neither`, with the one-line explanation that it
     only picks the estimation equation), birth year and month (`birthYearMonth`), height, weight, activity level
     (the five `ACTIVITY_PAL` levels with plain descriptions), life stage (`LIFE_STAGES`, labelled as in
     account-settings-data.md Route 1 `wellbeing`).
     - Age from `ageInYears`: under 13 shows the block notice "Castiron is designed for people aged 13 and older."
       with no way forward except "Skip setup" (targets off); 13–17 shows content.md §3.2 "Under-18 profile notice".
     - Range confirmation (not a block): height outside 120–230 cm or weight outside 30–300 kg asks "Is {value}
       right?" with Confirm and Edit. Hard bounds come from the schema (`heightCm` 50–275).
   - `goal` (TG-1): lose, maintain, gain, "Just track". Rate slider: lose 0.25–1.0 %/week (default 0.5), gain
     0.1–0.5 %/week (default 0.25), as % of body weight, in 0.05 steps, with the weekly amount in the user's mass
     unit beside it (hidden in Numbers-light). Under 18, with a pregnancy or lactation life stage, or with
     Numbers-light on, the step shows only Maintain and "Just track" (WB-2, WB-3, WB-4) with the matching content.md
     notice. No goal weight is asked (the PRD treats it as optional; `/targets` offers it).
   - `program` (ON-3, Should): hidden. Decision (drafter): the step needs B6b's programs, and B6b depends on this
     task, so B7a ships the step slot (an `onboardingSteps` entry point exported from `features/onboarding/index.ts`
     that B6b can fill) and hides it while empty. Propose the B6b hook-up in your note.
   - `summary`: "Initial estimate (±15%)" with the energy target, protein, carbs and fat (energy replaced by "Energy
     target set (hidden)" in Numbers-light, content.md §3.3), the WB-6 disclaimer (content.md §3.2), and "Start using
     Castiron".
   - **"Start using Castiron" writes, in one B4a transaction:** `settings.profile` (`equationSex`,
     `birthYearMonth`, `heightCm`, `activityPal`, `lifeStage`), `settings.wellbeing.numbersLight`, the `targets`
     singleton (`mode: 'adaptive'` unless the goal is "Just track", which writes `goal: 'track'`; `goal`,
     `ratePctPerWeek`, `macros: {preset: 'balanced', custom: null, leanMassMode: false}`, `checkInWeekday` = today's
     weekday), one `bodyMetrics` row (`kind: 'weight'`, `day` today, `loggedAt` now, `measure` in the entered unit,
     `excludeFromTrend: false`) so the adaptive model has a trend weight, the first `checkIns` record from
     `decideCheckIn(proposeCheckIn(…), 'accept')` (kind `initial`), and `settings.onboardingCompletedAt`.
   - Edge: if `proposeCheckIn` returns `adultTargetsOnly`, `tracking`, `lifeStage` or `invalid`, write no check-in,
     set `targets.mode` as chosen and show the matching notice on the summary; the user can still finish. Skipping
     the profile step finishes with `mode: 'off'` and the Today setup card (deliverable 10).

4. **Targets editor** (`/targets`, progress.md Route 6 "Controls & Safety Rules"; TG-1, TG-4, TG-5, TG-6, WB-3,
   WB-4, WB-6). Layout per Route 6: one column on iPhone, form plus live preview panel on desktop (`SplitPane`).
   - **Mode** (TG-4): Adaptive, Static (formula), Manual, Off, with one-line explanations. Static shows the
     static-exercise radio (`targets.staticExercise`). Manual shows energy, protein, carbs, fat fields
     (`targets.manual`), validated by `validateManualTargets`: `invalid` blocks Save with the field message,
     `lifeStage {minimumKcal}` blocks below the minimum, `ok {warnings}` shows each warning inline (non-blocking).
   - **Goal and rate** (TG-1): as the onboarding goal step, plus an optional goal weight (`targets.goalWeight`, never
     used for projections; hidden in Numbers-light).
   - **Macros:** the presets `balanced`, `highProtein`, `lowCarb`, `keto`, `custom` (no `lowFat`), the lean-mass
     toggle (`leanMassMode`, enabled only when a `bodyFat` metric exists; otherwise disabled with "Log a body-fat
     estimate on Body to use lean mass"), and the **custom split editor**:
     - protein in g/kg, bounded by `CUSTOM_MACRO_LIMITS.proteinGPerKg` (0.8–4), labelled "g per kg of lean mass" in
       lean-mass mode and "g per kg of body weight" otherwise (when the BMI is 30 or more core uses the BMI-25
       reference weight; say "g per kg of reference weight" then, from `macroTargets`' basis), with the resulting
       g/day beside it;
     - fat as % of energy, bounded by `CUSTOM_MACRO_LIMITS.fatPct` (20–80), with g/day beside it;
     - carbs shown read-only as the computed remainder (g/day and %);
     - out-of-bounds values show the bound inline and block Save.
     - **Fit warning** (coordinator decision, B1c-review issue 3): while editing, compute
       `customSplitMinimumKcal({weightKg, heightCm, bodyFatPct, deficit, preset: 'custom', leanMassMode, custom})`;
       when the current energy target is below it, show "This split needs at least {minimum}/day. Lower protein or
       fat, or choose a preset." (minimum via `lib/format`, kcal or kJ; omitted in Numbers-light, where the text
       reads "This split doesn't fit your energy target. Lower protein or fat, or choose a preset."). Save stays
       enabled. A `null` result (invalid split or body data) shows no fit warning; the field validation covers it.
     - **K22 fallback:** when the saved custom split does not fit (`macroTargets` returns null, so the proposal is
       `invalid`), Save writes the targets with the custom split kept and the check-in computed with
       `preset: 'balanced'`, and `/targets` shows a persistent prompt "Your custom split doesn't fit your current
       energy target, so Castiron is using Balanced for now. [Edit split]". Decision (drafter): copy above, pending
       a content.md entry.
   - **Floors** (TG-5): the user's own floor from `GOAL_RULE.floors[equationSex]` (kJ when `units.energy === 'kj'`).
     A target below it shows content.md §3.2 "Below-floor acknowledgement" with the checkbox; "Use this target"
     writes `targets.belowFloorAck` (with the day), "Keep safe floor" sets the target to the floor. A target below
     BMR shows the Route 6 BMR caution (non-blocking). Never list the other floors.
   - **Guards:** under 18 (WB-3) hides lose and gain, rate, goal weight and BMI wording, and shows content.md §3.2
     "Under-18 profile notice"; a pregnancy or lactation stage (WB-4) disables lose, adaptive deficits and the rate,
     and shows "Pregnancy & lactation mode". Both come from `proposeCheckIn`'s statuses (`adultTargetsOnly`,
     `lifeStage`, `adaptiveSuspended`), not from UI-side age math.
   - **Training-day shift** (TG-6, Should): toggle and percent (`targets.trainingDayShift {enabled, pct}`, default
     `GOAL_RULE.defaultShiftPct`), preview via `trainingDayShift`.
   - **Check-in weekday** (`targets.checkInWeekday`) and **water** (`targets.waterMl`): the default from
     `waterTargetMl({equationSex, lifeStage, trainingHours: 0, overrideMl: null})` with an override field and
     "Use default". Decision (drafter): `trainingHours: 0` for the default until B6 exposes a training-hours helper.
   - **Profile quick-edit** (B6a deliverable 13): equation sex, birth year and month, height, activity level, in a
     collapsible "Your details" group. When any is missing, the Route 6 incomplete-profile banner shows at the top
     and Adaptive and Static are disabled. This is where B6a's Strength Score links.
   - **Save** (TG-1, TG-4): `proposeCheckIn({…, goalChange: true})` then `decideCheckIn(proposal, 'accept')`; write
     the `targets` singleton and one `checkIns` record (`effectiveFrom` today, the returned `kind`, `goal`, `targets`,
     `tdee`, `inputs`) in one transaction; announce "Targets updated" and show Undo (removes the check-in and restores
     the previous `targets` row). `decideCheckIn` returning `{status: 'unsafe', reasons}` blocks Save with one line
     per reason. Guard both records with `canonicalByteLength` ≤ 40,960 bytes before writing.
   - Read-only: a record with a newer schema version shows content.md §4.2 "Update Castiron to edit this" and
     disables the form. Numbers-light: energy values are omitted (content.md §3.3) and the weekly check-in pause line
     shows. The WB-6 disclaimer sits at the bottom.

5. **Weigh-ins and trend** (`/body`, body.md Route 1; BD-1, PR-5 data, WB-2).
   - The weigh-in sheet: value (mass unit), day (default today), time, note (≤ the schema's `Note` limit), more than
     one per day allowed. Writes `bodyMetrics` `{kind: 'weight', day, loggedAt, measure, note, excludeFromTrend}`.
   - **Outlier check:** `isWeightOutlier(weightKg, trendKg)` against the current trend; when true, the body.md
     outlier prompt with [Save normally] / [Save & exclude from trend] / [Edit value]. Exclude sets
     `excludeFromTrend: true`. Each row's menu can toggle it later.
   - **Trend cache:** a `weightTrend` derived cache through `getDerived` with an exported `calcVersion` (from
     `body/version.ts`'s `CALC_VERSION`), recomputed when `bodyMetrics` change, holding `weightTrend(entries)` and
     `weeklyWeightRate`. Export a `useWeightTrend()` hook (B6a, B7b and B7c read trend weight from it).
   - Chart through U1's chart wrapper: raw points and the EWMA line, 30/90/365-day ranges, with the wrapper's text
     summary ("Trend 81.4 kg, down 0.3 kg in 7 days", calm wording, no projection) and table (columns Date, Raw
     weight, EWMA trend, Excluded).
   - Numbers-light: the sheet still saves, the toast says "Weigh-in saved" with no number, and the chart, table and
     trend values are omitted (content.md §3.3); the empty state stays calm.
   - Empty state: body.md Route 1 copy.

6. **Measurements** (`/body`, body.md Route 1; BD-2).
   - Waist, hips, chest, neck, arm, thigh, calf (length unit) and body fat (%) entries, each a `bodyMetrics` row with
     the matching `kind`; a per-kind sparkline and history list with edit and delete (Undo).
   - **Navy estimate** (Should): "Estimate from waist/neck/hips" fills a body-fat value from the latest waist, neck
     (and hips for `female`) and height, using a new pure function `navyBodyFatPct({equationSex, heightCm, waistCm,
     neckCm, hipsCm})` in `packages/core/src/body/navy.ts` (US Navy circumference equations, with tests against
     published worked examples, returning null when inputs are missing, implausible or the logarithm's argument ≤ 0).
     For `neither`, the option is hidden. The user confirms before it saves; the row's note reads "US Navy estimate".

7. **Progress photos** (`/body/photos`, body.md Route 2; BD-3, ARCHITECTURE §5.4).
   - The local-only callout ("Photos stay on this device and are never synced"), pose chips (front, side, back,
     other), a grid (3 columns on iPhone, 5 on desktop), compare (two photos side by side or a slider, chosen by day
     and pose), delete with the body.md confirmation and Undo.
   - Capture via `<input type="file" accept="image/*" capture>`; decode with `createImageBitmap`, downscale to 2048 px
     on the long edge (JPEG 0.85) and a 320 px thumb on a canvas; store `{id, day, takenAt, pose, blob, thumb, width,
     height}` through B4a's photo helpers. If B4a ships no photo helpers, ask the coordinator before writing to the
     store directly.
   - `QuotaExceededError` shows the body.md storage-full copy and links to `/settings/storage`; nothing is half
     written. Images over 25 MB or that fail to decode show "This image couldn't be read."
   - Accessibility: each thumb's `aria-label` follows body.md's pattern ("Front photo, 3 May 2026"); the compare slider
     is a React Aria slider with arrow-key steps.

8. **Wellbeing settings and hooks** (`/settings/wellbeing`, account-settings-data.md Route 1; WB-2, WB-3, WB-4).
   - A `settingsSections` contribution `wellbeing`: the Numbers-light switch with content.md §3.2's description;
     life stage (`settings.profile.lifeStage`) with the stage increments shown (from `LIFE_STAGE_KCAL`, hidden in
     Numbers-light) and the WB-4 notice when on; links to `/targets` and "Run setup again".
   - `useNumbersLight(): boolean` in `features/targets/wellbeing/useNumbersLight.ts`, exported from
     `features/targets/index.ts`: the single read of `settings.wellbeing.numbersLight` through `useSettings()`. U1 and
     B4a define no such hook; B5a, B6a and later features may keep reading the setting directly, and your note
     proposes they adopt the hook.

9. **Low-intake check** (Today card, content.md §3.2 "14-day low-intake gentle check-in"; WB-5).
   - `LowIntakeCard` in `features/targets/wellbeing/`, a Today card at order 10, also exported for B7c's `/check-in`.
   - Condition: `lowIntakeCheckIn(today, intake, floorKcal)` with `intake` from `getNutritionDaily` over the last
     `LOW_INTAKE_RULE.rollingDays + LOW_INTAKE_RULE.consecutiveDays - 1` days (20) and `floorKcal` the user's own
     floor. Incomplete and unlogged days are excluded by core, as B1b's completeness rules say. No profile or
     `targets.mode` gate: it runs whenever there is a floor (an equation sex is set).
   - Standard and Numbers-light copy exactly as content.md §3.2 (the Numbers-light variant has no number and no
     "Turn on Numbers-light mode"). Numbers-light does not hide this card.
   - "Turn on Numbers-light mode" writes the setting and announces it. "Support resources" opens a sheet with the
     curated list (ANAD US, Beat UK, Butterfly AU, NEDIC CA) from `features/targets/wellbeing/resources.ts`, each
     with name, country, URL and phone; the file header says "Verify before release (KNOWN_ISSUES K6)" and lists the
     retrieval date. "Dismiss" stores `castiron.lowIntake.snoozedUntil` = today + 14 days (`lib/storage.ts`, device
     only, never synced).

10. **Contributions.**
    - Today cards: `LowIntakeCard` (order 10); "Finish setting up targets" (order 10, shown when `targets.mode ===
      'off'` and onboarding was skipped, with "Set targets" → `/targets` and a dismiss stored in the session); the
      weight trend card (order 40: latest trend and 7-day change, omitted entirely in Numbers-light, which shows a
      "Log weigh-in" button instead).
    - Quick action: "Log weight" (opens the weigh-in sheet on `/body`), with the global shortcut `b`.
    - Commands scoped to `/body`: `n` (new weigh-in), `m` (new measurement), `p` (photos).
    - `moreLinks`: Body (`tracking`, subtitle the last weigh-in day) and Targets (`tracking`).
11. **Exports** (`features/targets/index.ts`, `features/body/index.ts`, `features/onboarding/index.ts`):
    `useNumbersLight`, `LowIntakeCard`, `useWeightTrend`, `userFloorKcal(settings)`, a `buildCheckInInput(day)`
    helper that assembles `CheckInInput` from settings, targets, trend, `nutritionDaily` and history (B7c uses it),
    and the onboarding step slot. Document every type.

## Tests
Everything in `_feature-common.md`, plus:
- **Units:** `buildCheckInInput` maps settings, targets and trend correctly (lean-mass body fat, life stage,
  previous targets); the custom split editor's fit warning appears exactly when the energy is below
  `customSplitMinimumKcal` and is silent at the minimum; the K22 fallback produces `preset: 'balanced'` targets
  while keeping the stored custom split; `userFloorKcal` returns 1,200/1,350/1,500 by equation sex and the kJ
  conversion formats as `lib/format` does; the low-intake card's window is 20 days and the snooze hides it until the
  stored day passes; `navyBodyFatPct` matches published examples within 0.5 % and returns null for impossible
  inputs; number fields accept `72,5` in de-DE and `72.5` in en-US and reject `1.234,5`.
- **fake-indexeddb integration:** "Start using Castiron" writes settings, targets, one weight metric, one `initial`
  check-in and `onboardingCompletedAt` in one transaction, and a forced failure writes none of them; Skip setup
  writes only `onboardingCompletedAt` and `mode: 'off'`; `/targets` Save then Undo restores the previous targets and
  deletes the check-in; an excluded weigh-in leaves the trend unchanged and the cache's `calcVersion` invalidates.
- **Playwright journeys** at 390×844 and 1440×900, titled with the story id: ON-1 (first launch lands on
  `/welcome`, Skip reaches `/today`, a second launch does not return to `/welcome`), ON-2 (all steps by keyboard in
  under 2 minutes of scripted input, then Today shows the targets), ON-4 (install tip visible only with the
  emulated condition), TG-1, TG-4 (switch to Manual and back), TG-5 (below-floor acknowledgement both ways), TG-6,
  BD-1 (outlier prompt and exclude), BD-2, BD-3 (add, compare, delete with Undo, using a fixture image), WB-2
  (Numbers-light hides weights on `/body` and energy on `/targets`, weigh-in toast has no number), WB-3 (birth year
  making the user 16: only Maintain and Just track), WB-4 (lactation stage disables lose), WB-5 (seeded 20 days
  below the floor show the card; Dismiss hides it; Numbers-light copy has no digits), WB-6 (disclaimer on summary
  and `/targets`).
- axe (light and dark) on `/welcome`, every `/onboarding/$step`, `/targets`, `/body`, `/body/photos` and
  `/settings/wellbeing`.

## Allowed paths
- `apps/web/src/features/onboarding/**`, `apps/web/src/features/body/**`, and `apps/web/src/features/targets/**`
  except `checkin/`.
- New files in `packages/core/src/body/` (`navy.ts` and its test) and their export lines in
  `packages/core/src/body/index.ts`.
- `e2e/onboarding-*.spec.ts`, `e2e/targets-*.spec.ts`, `e2e/body-*.spec.ts`, `e2e/wellbeing-*.spec.ts`;
  `e2e/fixtures/body/**` (one small generated or CC0 test image).
- The shared files listed in `_feature-common.md`.
