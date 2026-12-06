# B7c — Weekly check-in

Common rules: `docs/task-specs/_build-common.md` and `docs/task-specs/_feature-common.md` (read both first).
- Model: claude-sonnet-5-5-high (reviewer: gemini-4-neon-high).
- Your own child worktree of `Kav1n/feat-fitness-nutrition-app`; commit there.
- Setup: `. .\scripts\env.ps1; npm ci`, then build the fixture bundles as `docs/notes/B2.md` describes.
- Depends on B7a1 and B7a2 (and through them U1, B4a, B1b with B1c and C1, and B2), all merged into your base.
- Area: `apps/web/src/features/targets/checkin/`, your export and contribution lines in `features/targets/index.ts`
  and one link in B7a1's `features/targets/TargetsPage.tsx`. Everything else in `features/targets/` is B7a1's; ask
  the coordinator if an export you need is missing.

## Goal
Build the weekly adaptive check-in: a calm, once-a-week review of trend weight, logged intake and the adaptive
expenditure estimate, ending in one clamped proposal the user accepts or declines. It explains every number ("Why
this number?"), never punishes a missed week, treats incomplete days honestly, steps aside for Numbers-light and
pregnancy or lactation, and keeps the WB-5 safety check visible. This is where Castiron beats MyFitnessPal (no
adaptive targets) and rigid coaching apps (no hidden math, no streak pressure).

## Read
- `docs/design/screens/body.md` Route 3 (`/check-in`, all), `screens/today.md` "Card assembly order",
  `content.md` §2, §3.2, §3.3.
- PRD §6.9 TG-2, TG-3, TG-7, §6.13 WB-2, WB-4, WB-5.
- ARCHITECTURE §3.3, §4.9 (`checkIns` is append-only; delete is undo; a day's targets come from the last live
  check-in with `effectiveFrom ≤ day`), §6 (the `tdee` derived cache), §16.
- `@castiron/core/nutrition` `checkin.ts`: `CheckInInput` (114–137), `isCheckInDue` (39), `maintenanceBreakDue`
  (54), `continuousDeficitStart` (70), `CheckInInvalid` (148–152), `proposeCheckIn` (165; the hold branch 224–231,
  the clamp 233–239, `inputs.adaptive` 390, which has no `daysNeeded`), `decideCheckIn` (488); `tdee.ts`
  (`adaptiveTdee`, its hold result with `daysNeeded` and `confidence` at 153–158, `TDEE_RULE`); `goals.ts`
  (`GOAL_RULE.maintenanceBreakWeeks`); `version.ts` (`CALC_VERSION`); `@castiron/core/body` `CALC_VERSION`.
- B7a1's `docs/notes/B7a1.md` (`buildCheckInInput`, `useNumbersLight`, `LowIntakeCard`) and B7a2's
  `docs/notes/B7a2.md` (`useWeightTrend`). B4a's `getDerived`, `useDerived` (derived.ts:74, :128),
  `NUTRITION_DAILY_INPUTS`, `getNutritionDaily`, `getDayTargets`, `put`, `remove`, `restore`.
- `docs/notes/B1b.md` lines 95 and 122 (`targetsStartDay`, `lastDecisionDay`, `adaptiveSuspended`, both `lifeStage`
  shapes) and `docs/notes/B1c-review.md` issue 3.

## Deliverables
Paths under `apps/web/src/` unless stated. Number entry follows the **numeric-input rule** in `_feature-common.md`.
**Imports:** inside `checkin/`, import B7a1's modules by relative path (`../checkInInput.ts`,
`../wellbeing/useNumbersLight.ts`, `../wellbeing/LowIntakeCard.tsx`), never `../index.ts` (it imports your
routes, so the barrel would be circular); import `useWeightTrend` from `features/body/index.ts`.

1. **Route** `/check-in` (`checkin/routes.tsx`, registered through `targets/index.ts`; TG-2, TG-3, TG-7, WB-5). No
   search params; lazy loaded. iPhone: one column as body.md Route 3; desktop: the centred two-card layout
   (`max-w-[920px]`), "This week's inputs" left and "Proposed targets" right.

2. **`tdee` derived cache** (`checkin/tdee-cache.ts`; ARCHITECTURE §6, TG-2).
   - ``getDerived(`tdee:${day}`, [...NUTRITION_DAILY_INPUTS, 'bodyMetrics', 'checkIns', 'targets', 'settings'],
     TDEE_CALC_VERSION, compute)``, with `TDEE_CALC_VERSION = NUTRITION_CALC_VERSION * 1000 + BODY_CALC_VERSION`
     (aliasing the two core `CALC_VERSION`s). `compute(db)` maps `await buildCheckInInput(day)` to
     `AdaptiveTdeeInput` (`previous` = its `previousTdee`) and returns `adaptiveTdee(...)`, or `null` when the
     profile is incomplete. Export `useTdee(day)` (`useDerived` with the same arguments); B7b reads it.
   - If B7b has merged when you start, switch its Adaptive Expenditure card to `useTdee` and delete
     `features/progress/nutrition/adaptiveExpenditure.ts` and its test (allowed for this change only).
   - No profile: the page shows B7a1's incomplete-profile line with a link to `/targets`.

3. **Due logic and the Today card** (`checkin/due.ts`, `checkin/CheckInDueCard.tsx`; TG-3).
   - `isCheckInDue({ today, weekday: targets.checkInWeekday, targetsStartDay, lastDecisionDay })`:
     `targetsStartDay` is the `effectiveFrom` of the earliest live `initial` check-in, `lastDecisionDay` the
     `effectiveFrom` of the latest live `adaptive` check-in (omitted before the first weekly decision). Accept and
     Keep current both append an `adaptive` record (`inputs.decision` tells them apart), so a decision on one device
     clears the card on the others through sync. Export `useCheckInDue()`.
   - Today card `checkin.due`, order 10: "Your weekly check-in is ready" with "Review" → `/check-in`, shown only
     when due, `targets.mode === 'adaptive'`, Numbers-light off and life stage `none`. A missed week shows one card;
     nothing counts misses.

4. **Building the proposal** (`checkin/useProposal.ts`; TG-2, TG-3): `proposeCheckIn(await
   buildCheckInInput(today))`. `buildCheckInInput` already passes `previousTdee: dayTargets?.checkIn.tdee ?? null`
   (the published tdee on the last live check-in, never the un-clamped cache value) and `previousTargets:
   dayTargets?.base ?? null` (unshifted). Core drops incomplete days; the page shows "6 of 7 complete days" from the
   same data. Keep it off the render path; target under 50 ms on a 365-day history (§16) and log the time in your
   note.

5. **States** (body.md Route 3 "Conditional & Special States"), each with its exact copy:
   - **`ok`:** "What changed" (the weekly trend rate from `useWeightTrend().weeklyRateKg`, the average intake over
     complete days, expenditure "2,721 ± 85 kcal") and "Proposed targets" with "Effective from today (Dec 6)" and
     "Past days keep earlier targets.", the diff `<table>` (Metric, Current, Proposed, Change) for energy, protein,
     carbs, fat and fiber, and the proposal's `warnings` under it. `belowBmr` shows B7a1's BMR caution.
   - **Warm-up** when `proposal.status === 'hold'`, or `proposal.status === 'ok' &&
     proposal.inputs.adaptive?.status === 'hold'` (the first 14 days after the `initial` formula check-in, when core
     returns `ok` with kind `static`): "Adaptive expenditure is warming up" with "Days elapsed: 9 / 14 · Weigh-ins:
     6 / 8 · Complete food days: 80% (need 70%)" from `coverage` (`days`, `weighInDays`, `completeDays / days`)
     against `TDEE_RULE` (`minDays`, `minWeighInDays`, `minIntakeCoverage`), then "Log {daysNeeded} more days to
     unlock your calibrated expenditure." and "Your starting formula targets stay active meanwhile." (`confidence
     === 'initial'`) or "Your current targets stay active meanwhile." (`'held'`). The counts, `daysNeeded` and
     `confidence` come from `proposal.adaptive` when the status is `hold`, otherwise from `useTdee(today)` (core's
     `inputs.adaptive` has no `daysNeeded`). No Accept button.
   - **Not adaptive** (`targets.mode` off, static or manual, or `tracking`): "Adaptive check-ins run when Target Mode
     is set to Adaptive" with a link to `/targets`.
   - **`adultTargetsOnly`:** content.md §3.2 "Under-18 profile notice"; no proposal.
   - **`lowBmi`:** "Weight-loss targets pause at BMI 18.5 or below. Switch to Maintain on Targets." with a link.
   - **Life stage** (WB-4): `adaptiveSuspended: 'lifeStage'` or status `lifeStage` (with or without `minimumKcal`)
     shows content.md §3.2 "Pregnancy & lactation mode" and says the targets use the formula estimate; Accept only
     for an `ok` proposal.
   - **Numbers-light** (WB-2): content.md §3.3 "Weekly check-ins are paused while Numbers-light is on. Turn it off in
     Settings to resume." with a link to `/settings/wellbeing`; no numbers; the low-intake card still renders.
   - **`invalid`** (the typed `CheckInInvalid`): for `reason: 'customSplit'`, "Your custom split no longer fits the
     new energy target." with the proposal's `energyKcal` and `minimumKcal` formatted (kcal or kJ, `lib/format`) and
     "Edit split" → `/targets`; the balanced fallback (KNOWN_ISSUES K22) stays the default: compute `fallback =
     proposeCheckIn({ ...input, macros: { ...input.macros, preset: 'balanced' } })` and offer Accept only when it is
     `ok`, committing `fallback`. Never recompute `customSplitMinimumKcal`. Any other reason (`manualTargets`,
     `macroOverflow`, `inputs`) shows "Castiron couldn't compute a check-in from your current data. Check your
     details on Targets." with a link to `/targets`.
   - **Already checked in this week:** "Last check-in: Sun, Dec 6 (Accepted · 2,260 kcal)", the next due date and
     "Undo last check-in" (deliverable 7).

6. **Accept and Keep current** (TG-3).
   - Accept: `decideCheckIn(proposal, 'accept')`. `{ status: 'unsafe', reasons }` shows one line per reason
     (`adultTargetsOnly`, `invalidTargets`, `belowMinimum`, `lifeStage`, `adaptiveOnly`) and writes nothing.
     Otherwise `const { status, ...fields } = decision;` then `put('checkIns', { id: crypto.randomUUID(), ...fields,
     note })`; announce "Targets updated to {energy} starting today" (Numbers-light can't reach this path), go to
     `/today` and show the Undo toast (≥ 5 s) that removes that record. `RecordTooLargeError` (from
     `@castiron/core/sync`, thrown by `put`/`putMany`) shows the generic save error; add no size guard of your own.
   - Keep current: `decideCheckIn(proposal, 'keepCurrent')`; `null` (no earlier targets) disables the button with
     "There are no earlier targets to keep."; `unsafe` as above; otherwise write it like Accept and return to
     `/today` with "Kept your current targets".
   - An optional note (the schema's `Note`) goes into `note` (`''` when empty).

7. **Undo last check-in** (body.md state 5; ARCHITECTURE §4.9): after a confirmation, `remove` the latest live
   `kind: 'adaptive'` check-in (accepted or kept) only; never an `initial` or `goalChange` record. Announce "Last
   check-in undone"; the day's targets fall back to the previous record.

8. **Maintenance break** (TG-7, Should): `maintenanceBreakDue(today, continuousDeficitStart(today, history),
   GOAL_RULE.maintenanceBreakWeeks)` with `history` from live check-ins in effective order (`{ effectiveFrom,
   targets: { energyKcal }, tdee, addBackKcal: inputs.budget?.addBackKcal }`). When due and the goal is lose: the
   body.md copy "12 weeks in a deficit — consider a 1–2 week maintenance break…" with "Switch to maintain" (a
   `goalChange` proposal with `goal: 'maintain'`, accepted as in deliverable 6, also writing `targets.goal`) and
   "Continue current goal" (hides it for this visit). Hidden in Numbers-light and for life stages other than `none`.

9. **WB-5:** render `LowIntakeCard` at the top of the page (both modes). Don't reimplement its logic.

10. **"Why this number?"** A React Aria disclosure listing the proposal's `inputs` in plain words: trend weights,
    complete days, the intake average, the estimate and SD, the clamp ("changes are limited to ±max(100 kcal, 5%)
    a week"), the goal and rate, and `inputs.ruleVersion`. Energy values are guarded for Numbers-light.

11. **Exports and contributions** (`features/targets/index.ts`): the route, the Today card `checkin.due`, `useTdee`,
    `useCheckInDue`; palette commands "Weekly check-in" (global, → `/check-in`), "Accept check-in" and "Keep current
    targets" (scoped to `/check-in`, calling the page's handlers through a module-level ref the page sets on mount;
    a no-op with an announcement when the button is disabled), all with `keys` omitted (U1f, merged before
    this task, makes `keys` optional). No quick action and no `moreLinks`: `/check-in` is reached from the Today
    card, MoreHub's static "Targets & Check-in" row, the palette and one "Weekly check-in" link (to `/check-in`) you
    add beside "Check-in weekday" in B7a1's `apps/web/src/features/targets/TargetsPage.tsx`, shown when
    `mode === 'adaptive'`; touch nothing else in that file.

12. **Note** `docs/notes/B7c.md`, including the measured proposal time.

## Tests
Everything in `_feature-common.md`, plus:
- Unit: due logic with B1b's examples (a Monday start is first due the following Monday; a Tuesday start skips the
  next Monday); a missed week shows one card; a Keep current record moves `lastDecisionDay` and keeps the targets;
  the warm-up state for both `hold` and `ok` with `inputs.adaptive.status === 'hold'`, with counts from the right
  source; `customSplit` copy with formatted values versus the generic copy for each other reason; Accept on the
  fallback only when it is `ok`; both `lifeStage` shapes; `lowBmi`; the maintenance-break history mapping.
- fake-indexeddb: seed science.md's 21-day vector (intake, weigh-ins, profile) and assert the `tdee` cache matches
  `adaptiveTdee` with the live EWMA trend weight (2,721 ± 1 kcal, against 2,725 ± 1 in the fixed-90 kg unit test)
  and the page shows it; a changed weigh-in or diary entry invalidates the cache; Accept writes one record (UUID
  `id`, `note: ''`), Undo removes it and `getDayTargets(today)` returns the previous targets; Undo never removes the
  `initial` record; manually incomplete days are left out of the average.
- Playwright (390×844, 1440×900), titled with the story id: TG-2 (warm-up, then the seeded ready state), TG-3
  (Accept from the Today card → `/today` with Undo; Keep current; the diff values), TG-7 (Switch to maintain writes
  a goal change), WB-2 (pause copy, no digits), WB-4 (lactation shows the suspension notice), WB-5 (the low-intake
  card on `/check-in`).
- Keyboard: Tab reaches Accept, Keep current and "Why this number?"; the palette commands work; focus lands on the
  `/today` heading after Accept.
- axe (dark) on `/check-in` in the ok, warm-up, paused and invalid states.

## Allowed paths
- `apps/web/src/features/targets/checkin/**`, your export and contribution lines in
  `apps/web/src/features/targets/index.ts`, and the one "Weekly check-in" link in
  `apps/web/src/features/targets/TargetsPage.tsx` (deliverable 11).
- Only if B7b has merged when you start (deliverable 2): B7b's Adaptive Expenditure card file under
  `apps/web/src/features/progress/nutrition/` (B7b.md names no file; it is the component that imports
  `adaptiveExpenditure.ts`), and deleting `features/progress/nutrition/adaptiveExpenditure.ts` and its test.
- `e2e/checkin-*.spec.ts`; `e2e/fixtures/checkin/**` (the seeded vector, small and deterministic).
- `docs/notes/B7c.md`; the shared files listed in `_feature-common.md`. No coverage line (B7a1's `targets` line
  covers `checkin/`).
