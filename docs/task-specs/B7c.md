# B7c — Weekly check-in

Common rules: `docs/task-specs/_build-common.md` and `docs/task-specs/_feature-common.md` (read both first).
- Model: claude-sonnet-5-5-high (fallback: gemini-4-neon-high).
- Worktree: your own child worktree (a new child of `Kav1n/feat-fitness-nutrition-app`); commit there.
- Setup: `. .\\scripts\\env.ps1; npm ci` in your worktree, then build the fixture data bundles as `docs/notes/B2.md`
  describes. Worktrees don't share `node_modules`.
- Depends on B5a and B7a (and through them U1, B4a, B1b and B2), all merged into your base.
- Area: `apps/web/src/features/targets/checkin/`, plus your export and contribution lines in
  `features/targets/index.ts`. Everything else in `features/targets/` is B7a's; don't edit it, and ask the
  coordinator if a B7a export you need is missing.

## Goal
Build the weekly adaptive check-in: a calm, once-a-week review of trend weight, logged intake and the adaptive
expenditure estimate, ending in one clamped proposal the user accepts or declines. It must explain every number
("Why this number?"), never punish a missed week, treat incomplete days honestly, step aside for Numbers-light and
pregnancy or lactation, and keep the WB-5 safety check visible. This is where the app improves on MyFitnessPal (no
adaptive targets) and on rigid coaching apps (no hidden math, no streak pressure).

## Read
- `docs/design/screens/body.md` Route 3 (`/check-in`, in full), `screens/today.md` "Card assembly order",
  `docs/design/content.md` §3.2 (WB-5 copy), §3.3 (the check-in pause row), §2 (rounding).
- PRD §6.9 TG-2, TG-3, TG-7, §6.13 WB-2, WB-4, WB-5.
- ARCHITECTURE §3.3 (`/check-in`), §4.9 (`checkIns` is append-only; delete is undo; targets for a day come from the
  last live check-in with `effectiveFrom ≤ day`), §6 (the `tdee` derived cache row), §16.
- Core you call: `nutrition/checkin.ts` (`proposeCheckIn`, `decideCheckIn`, `isCheckInDue`, `maintenanceBreakDue`,
  `continuousDeficitStart`), `nutrition/tdee.ts` (`adaptiveTdee`, `TDEE_RULE`), `nutrition/completeness.ts`
  (`completeIntakeDays`), `nutrition/macros.ts` (`customSplitMinimumKcal`), `nutrition/version.ts`
  (`CALC_VERSION`), `text/` (`parseDecimal`, `decimalSeparatorFor`), `canonicalByteLength` from
  `@castiron/core/sync`.
- B7a's exports (`features/targets/index.ts`, `features/body/index.ts`): `buildCheckInInput`, `useNumbersLight`,
  `LowIntakeCard`, `useWeightTrend`, `userFloorKcal`. B4a's `getDerived`, `getNutritionDaily`, `getDayTargets`.
- `docs/notes/B1b.md` lines 95 and 122 (B7c guidance: `targetsStartDay`, `lastDecisionDay`, `adaptiveSuspended`,
  both `lifeStage` shapes) and `docs/notes/B1c-review.md` issue 3.

## Deliverables
All paths under `apps/web/src/` unless stated. Number entry (the optional note's numeric fields, any manual
correction) reads with `parseDecimal(text, { decimalSeparator: decimalSeparatorFor(locale) })` and pre-fills with
`new Intl.NumberFormat(locale, { useGrouping: false })`, as in B5a.

1. **Route** `/check-in` (`features/targets/checkin/routes.tsx`, registered through `targets/index.ts`; ARCHITECTURE
   §3.3; TG-2, TG-3, TG-7, WB-5). No search params. Lazy loaded. iPhone: one column as body.md Route 3; desktop: the
   centred two-card layout (`max-w-[920px]`), "This week's inputs" left and "Proposed targets" right.

2. **`tdee` derived cache** (`checkin/tdee-cache.ts`; ARCHITECTURE §6, TG-2).
   - Through B4a's `getDerived('tdee', key, compute)` with an exported `calcVersion` built from core's nutrition
     `CALC_VERSION`. Inputs exactly as §6 lists: `nutritionDaily` (via `getNutritionDaily`), `bodyMetrics` (via
     B7a's trend), `checkIns`, `targets`, `settings`. Keyed by day; invalidated when any input changes.
   - Value: the `adaptiveTdee` result (estimate, SD, source, and its status or warm-up data). Export
     `useTdee(day)`. B7b's progress charts read it from here.
   - Edge: no profile → the cache holds `null` and the page shows B7a's incomplete-profile message with a link to
     `/targets`.

3. **Due logic and the Today card** (`checkin/due.ts`, `checkin/CheckInDueCard.tsx`; TG-3).
   - `isCheckInDue({today, weekday: targets.checkInWeekday, targetsStartDay, lastDecisionDay})`, where
     `targetsStartDay` is the `effectiveFrom` of the earliest live `initial` check-in and `lastDecisionDay` is the
     `effectiveFrom` of the latest live `adaptive` check-in, omitted until the first weekly decision (B1b.md line
     122). Both Accept and Keep current append an `adaptive` record (`decideCheckIn` returns one for each, with
     `inputs.decision` telling them apart), so a decision on one device clears the card on the others through sync.
   - A Today card at order 10, "Your weekly check-in is ready" with "Review" → `/check-in`, shown only when due,
     `targets.mode === 'adaptive'`, Numbers-light off and the life stage `none`. Missing a week shows the card
     once, not one per missed week; nothing counts misses.

4. **Building the proposal** (`checkin/useProposal.ts`; TG-2, TG-3).
   - `proposeCheckIn(buildCheckInInput(today))` from B7a, with `previousTdee` from the cache and `previousTargets`
     from `getDayTargets(today)`. Incomplete days are excluded by core (`completeIntakeDays`); the page shows "6 of 7
     complete days" from the same data.
   - Run in a `useMemo`-style hook off the main render path; target under 50 ms on a 365-day history (§16) and log
     the measured time in your note.

5. **States** (body.md Route 3 "Conditional & Special States"), each with its exact copy:
   - **`ok`:** "What changed" (weight trend rate per week from `useWeightTrend`, average intake over complete days,
     expenditure "2,725 ± 85 kcal"), and "Proposed targets" with "Effective from today (Dec 6)" and "Past days keep
     earlier targets.", the diff `<table>` (Metric, Current, Proposed, Change) for energy, protein, carbs, fat, and
     proposal `warnings` listed under it. `belowBmr` shows B7a's BMR caution.
   - **`hold` (warm-up):** "Adaptive expenditure is warming up" with "Days elapsed: 9 / 14 · Weigh-ins: 6 / 8 ·
     Complete food days: 80% (need 70%)" from the proposal's adaptive data and `TDEE_RULE` (`minDays` 14,
     `minWeighInDays` 8, `minIntakeCoverage` 0.7), and "Log N more days to unlock your calibrated expenditure. Your
     starting formula targets stay active meanwhile." No Accept button.
   - **Not adaptive** (`targets.mode` off, static or manual, or `tracking`): "Adaptive check-ins run when Target Mode
     is set to Adaptive" with a link to `/targets`.
   - **`adultTargetsOnly`:** content.md §3.2 "Under-18 profile notice"; no proposal.
   - **Life stage** (WB-4): when the proposal has `adaptiveSuspended: 'lifeStage'` or status `lifeStage` (with or
     without `minimumKcal`, B1b.md line 122), show content.md §3.2 "Pregnancy & lactation mode" and say the targets
     use the formula estimate; Accept is offered only for an `ok` proposal.
   - **Numbers-light** (WB-2): content.md §3.3 "Weekly check-ins are paused while Numbers-light is on. Turn it off in
     Settings to resume." with a link to `/settings/wellbeing`; no numbers; the low-intake card still renders.
   - **`invalid`:** when `targets.macros.preset === 'custom'` and the proposed energy is below
     `customSplitMinimumKcal({weightKg, heightCm, bodyFatPct, deficit, preset: 'custom', leanMassMode, custom})`,
     say "Your custom split no longer fits the new calorie target." with "Edit split" (→ `/targets`, focusing the
     custom split editor) and keep the balanced fallback (KNOWN_ISSUES K22) as the default: Accept writes the
     proposal recomputed with `preset: 'balanced'`. Any other `invalid` cause shows "Castiron couldn't compute a
     check-in from your current data. Check your details on Targets." with a link. Decision (drafter): both strings,
     pending content.md entries.
   - **Already checked in this week:** "Last check-in: Sun, Dec 6 (Accepted · 2,260 kcal)", the next due date and
     "Undo last check-in" (deliverable 7).
   - Read-only: a newer-version `checkIns` or `targets` record shows content.md §4.2 "Update Castiron to edit this"
     and hides Accept.

6. **Accept and Keep current** (TG-3).
   - Accept: `decideCheckIn(proposal, 'accept')`. A `{status: 'unsafe', reasons}` result shows one line per reason
     (adultTargetsOnly, invalidTargets, belowMinimum, lifeStage, adaptiveOnly) and writes nothing. Otherwise check
     `canonicalByteLength(record) ≤ 40,960`, then `put('checkIns', record)` (fields `effectiveFrom`, `kind`, `goal`,
     `targets`, `tdee`, `inputs`, `note`), announce "Targets updated to {energy} starting today" (Numbers-light can't
     reach this path), navigate to `/today` and show the Undo toast (≥ 5 s) that deletes that record.
   - Keep current: `decideCheckIn(proposal, 'keepCurrent')`; `null` (no previous targets) disables the button with
     "There are no earlier targets to keep."; `unsafe` shows the reasons as above; otherwise write the returned
     record exactly like Accept (same size guard and Undo) and return to `/today` with the toast "Kept your current
     targets".
   - An optional note (≤ the schema `Note` limit) goes into the record's `note`.

7. **Undo last check-in** (body.md state 5; ARCHITECTURE §4.9). Deletes the latest live `adaptive` or `goalChange`
   record (accepted or kept) through B4a's delete (tombstone) after a confirmation; never deletes the `initial` record. Announce
   "Last check-in undone"; the day targets fall back to the previous record automatically.

8. **Maintenance break** (TG-7, Should). `maintenanceBreakDue(today, continuousDeficitStart(today, history),
   GOAL_RULE.breakScheduleWeeks)` with `history` built from live check-ins (`effectiveFrom`, `targets.energyKcal`,
   `tdee`). When due and the goal is lose: body.md copy "12 weeks in a deficit — consider a 1–2 week maintenance
   break…" with "Switch to maintain" (a `goalChange` proposal with `goal: 'maintain'`, accepted through deliverable
   6 and also writing `targets.goal`) and "Continue current goal" (hides the card for this visit; it only renders
   while a check-in is due, so it returns at the next due check-in at the earliest). Hidden in Numbers-light and for life stages other than `none`.

9. **WB-5 on this page.** Render B7a's `LowIntakeCard` at the top when its condition holds (both modes; it never
   suggests lowering calories). Do not reimplement its logic.

10. **"Why this number?"** A React Aria disclosure listing the proposal's `inputs` in plain words: trend weights
    used, complete days, the intake average, the estimate and SD, the clamp ("changes are limited to ±max(100 kcal,
    5%) a week"), the goal and rate, and `inputs.ruleVersion`. Energy values are omitted in Numbers-light (unreachable
    in practice; still guarded).

11. **Exports and contributions** (in `features/targets/index.ts`): the route, the Today card, `useTdee`,
    `useCheckInDue()`, and a quick action "Weekly check-in" visible only when due. Command scoped to `/check-in`:
    `a` (Accept) and `k` (Keep current), both disabled when the buttons are.

## Tests
Everything in `_feature-common.md`, plus:
- **Units:** due logic with B1b's examples (a Monday start first due the following Monday; a Tuesday start skips the
  immediate Monday); a missed week shows one card; a Keep current record moves `lastDecisionDay` and keeps the
  previous targets; the custom-split branch
  chooses the specific copy exactly when the proposed energy is below `customSplitMinimumKcal` and the generic copy
  otherwise (including a `null` minimum); both `lifeStage` shapes render the WB-4 state; the warm-up counts match
  `TDEE_RULE`.
- **fake-indexeddb integration:** seed science.md's 21-day vector (intake, weigh-ins, profile) and assert the
  `tdee` cache gives 2,725 ± 1 kcal and the page shows it; a changed weigh-in invalidates the cache; Accept writes one
  record with `goal`, Undo removes it and `getDayTargets(today)` returns the previous targets; an oversized record
  (forced) is refused with a message and nothing is written; incomplete days marked in `dayStatus` are excluded
  from the average.
- **Playwright journeys** at 390×844 and 1440×900, titled with the story id: TG-2 (warm-up state, then the seeded
  ready state), TG-3 (Accept from the Today card → `/today` with Undo; Keep current; the diff table's values),
  TG-7 (Switch to maintain writes a goal change), WB-2 (Numbers-light pause copy, no digits on the page), WB-4
  (lactation stage shows the suspension notice), WB-5 (low-intake card on `/check-in`).
- Keyboard: reach Accept, Keep current and "Why this number?" by Tab; `a` and `k` work; focus lands on the `/today`
  heading after Accept.
- axe (light and dark) on `/check-in` in the ok, warm-up and paused states.

## Allowed paths
- `apps/web/src/features/targets/checkin/**`, and your export and contribution lines in
  `apps/web/src/features/targets/index.ts`.
- `e2e/checkin-*.spec.ts`; `e2e/fixtures/checkin/**` (the seeded vector, small and deterministic).
- The shared files listed in `_feature-common.md`.
