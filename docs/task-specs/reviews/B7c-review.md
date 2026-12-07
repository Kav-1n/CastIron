# B7c-review — Independent review of task B7c (weekly check-in)

Read `docs/task-specs/reviews/_feature-review-common.md` first and do everything in it; this file adds the task
specifics and the focus items, and wins where the two differ.

- Reviewer: **gemini-4-neon-high**. Author: **claude-sonnet-5-5-high**. You are a different model family on purpose.
- Task: B7c (`docs/task-specs/B7c.md`): `/check-in`, the `tdee` derived cache, the due logic and its Today card,
  Accept, Keep current, Undo and the maintenance break. Every Accept changes the energy target of every later day,
  so re-check the numbers and the records written, not just the screens.

## Where you are
- The author's worktree `{WORKTREE}` (branch `{BRANCH}`); the author has finished and is idle. Base commit (the
  parent branch when the task started): `{BASE}`. Review `git diff {BASE}...HEAD` plus `git log {BASE}..HEAD`
  instead of the integration branch the common file names. The coordinator fills in the placeholders at dispatch.
- Shell setup (`. .\scripts\env.ps1`, the PowerShell 5.1 rules) and the fixture bundles: as the common file says.

## Hard rules
- **Read-only** except `docs/notes/B7c-review.md`, committed alone as `docs(notes): B7c review`. No source, test
  or config edits; no stash, reset, checkout or branch switch. Probes and screenshots go in the OS temp dir or
  `.shots/`. No logins, deploys or account services.
- Other worktrees run Playwright too, so run `npm run ci` with a free E2E port of your own:
  `$env:E2E_PORT = 4950; npm run ci` (try 4951, 4952 … if it is busy). Say which port you used.

## Read (besides the common list)
- Everything under B7c.md "Read" (lines 19–34), including the core lines it cites; `docs/KNOWN_ISSUES.md` K22, K25.
- `docs/notes/S1-review.md` issues 1, 2, 6, 7, 10, 11, 22, 24, 27, 29, 30 and Re-review 1 #1, #4, #7. The spec was
  fixed for these; the code must not bring them back.

## Do (focus items, in addition to the common checks)
1. **Proposal inputs and the clamp (B7c.md:66–71; S1-review 1, 27).** The proposal is `proposeCheckIn(await
   buildCheckInInput(today))`, and nothing overrides `previousTdee` (the published `dayTargets?.checkIn.tdee`, never
   the cache or `useTdee`) or `previousTargets` (the unshifted `dayTargets?.base`; seed a training-day shift to tell
   them apart). Seed a published estimate of 2,400 kcal and data whose adaptive estimate is well above that: the
   proposal's tdee is exactly 2,520 (`clampWeeklyChange`, limit `max(100 kcal, 5 %)`), counted from the published
   value. The proposal runs off the render path; time it yourself on a 365-day history in Chromium and iPhone
   WebKit against the 50 ms target and compare with the note.
2. **The `tdee` cache (B7c.md:46–54; S1-review 6, 10).** The key is `` `tdee:${day}` `` (after midnight a new key,
   never yesterday's value), the inputs are exactly `[...NUTRITION_DAILY_INPUTS, 'bodyMetrics', 'checkIns',
   'targets', 'settings']` and `TDEE_CALC_VERSION = NUTRITION_CALC_VERSION * 1000 + BODY_CALC_VERSION`, both aliases
   of the core constants. `compute` maps `buildCheckInInput(day)` to `AdaptiveTdeeInput` with `previous` = its
   `previousTdee` and returns `null` for an incomplete profile (the page shows B7a1's incomplete-profile line and a
   `/targets` link). Editing a weigh-in or a diary entry changes the value. The science.md 21-day vector gives
   2,721 ± 1 kcal (2,725 is the core fixed-90 kg value, not this one). If B7b was in `{BASE}`, its Adaptive
   Expenditure card now uses `useTdee` and `adaptiveExpenditure.ts` and its test are gone; if not, nothing under
   `features/progress/` changed.
3. **Due logic and the Today card (B7c.md:56–64).** `targetsStartDay` comes from the earliest live `initial`,
   `lastDecisionDay` from the latest live `adaptive` (omitted before the first decision). Check B1b's examples (a
   Monday start is first due the following Monday; a Tuesday start skips the next Monday), that Keep current also
   clears the card, and that an `adaptive` record arriving as if synced from another device (`seedRecords`) clears
   it without a reload. `checkin.due` (order 10) shows only when due, in adaptive mode, with Numbers-light off and
   life stage `none`; a missed week shows one card, and nothing counts or mentions misses.
4. **Warm-up (B7c.md:78–86; S1-review 1).** Shown for `status === 'hold'` and for `ok` with
   `inputs.adaptive?.status === 'hold'` (the first 14 days after the `initial` check-in): "Days elapsed: 9 / 14 ·
   Weigh-ins: 6 / 8 · Complete food days: 80% (need 70%)" from `coverage` against `TDEE_RULE`, "Log {daysNeeded}
   more days…" and the copy for `confidence` `'initial'` or `'held'`. The counts, `daysNeeded` and `confidence` come
   from `proposal.adaptive` for `hold` and from `useTdee(today)` otherwise; nothing reads `daysNeeded` from
   `inputs.adaptive` (it has none, so the line would show "undefined" or "NaN"). No Accept button.
5. **Every state's copy (B7c.md:73–104; S1-review 11, 30).** `ok`: the weekly rate from `weeklyRateKg`, the intake
   average with "6 of 7 complete days" from the data core used (a manually incomplete day is left out of both),
   "2,721 ± 85 kcal" through `lib/format` (kJ too), "Effective from today (Dec 6)", a real `<table>` diff with no
   red or green judgement, the `warnings` and the `belowBmr` caution. Not adaptive, `adultTargetsOnly`, `lowBmi`
   (with its link), both life-stage shapes (Accept only for `ok`) and "Already checked in this week" each show their
   exact copy. `customSplit` says "energy target" with `energyKcal` and `minimumKcal` formatted in kcal and kJ and
   "Edit split"; Accept appears only when the balanced `fallback` is `ok` and commits `fallback`; nothing recomputes
   `customSplitMinimumKcal` (grep); `manualTargets`, `macroOverflow` and `inputs` show the generic line.
6. **Accept and Keep current (B7c.md:106–116; S1-review 27, 29; Re-review #7).** Inspect the stored row: exactly
   `{ id: crypto.randomUUID(), ...fields, note }`, no `status` key, `note: ''` when empty, one record per decision.
   `unsafe` shows one line per reason and writes nothing (count `checkIns` and `targets` before and after);
   `keepCurrent` returning `null` disables the button with its line. A `RecordTooLargeError` (from
   `@castiron/core/sync`) shows the generic save error, with no size guard of the author's own. After Accept the
   announcement uses the user's energy unit, focus lands on the `/today` heading and the Undo toast (≥ 5 s) removes
   exactly that record.
7. **Undo last check-in (B7c.md:118–120; S1-review 24).** After a confirmation it removes only the latest live
   `adaptive` record: seed `initial`, `adaptive` and `goalChange` records and confirm the other two survive and
   `getDayTargets(today)` falls back. ARCHITECTURE §4.7, not repeated in B7c.md: a seeded `v: 2` adaptive check-in
   shows read-only and Undo leaves it alone; if not, report it and name the spec gap.
8. **Maintenance break (B7c.md:122–127; S1-review 2).** `maintenanceBreakDue(today, continuousDeficitStart(today,
   history), GOAL_RULE.maintenanceBreakWeeks)`, never `breakScheduleWeeks` (an array); `history` in effective order
   with `addBackKcal: inputs.budget?.addBackKcal`. Lose only; hidden in Numbers-light and for life stages other than
   `none`. "Switch to maintain" writes the `goalChange` record and `targets.goal: 'maintain'` in one `putMany` with
   one Undo; "Continue current goal" hides it for this visit only.
9. **Numbers-light, WB-5 and "Why this number?" (B7c.md:94–95, 129–133; WB-2).** With Numbers-light on, the page
   shows the pause copy with the `/settings/wellbeing` link and no energy or weight values anywhere (page, palette
   announcements, `aria-label`s), the Today card is gone, and B7a1's `LowIntakeCard` still renders at the top, as in
   every mode, not re-implemented. The disclosure is React Aria and lists the inputs in plain words with the clamp
   line and `inputs.ruleVersion`.
10. **Imports, contributions and scope (B7c.md:8–10, 38–40, 135–142, 166–175; S1-review 7, 22; Re-review #1, #4).**
    `checkin/` imports B7a1's modules by relative path, never `../index.ts` (grep), and `useWeightTrend` from
    `features/body/index.ts`. "Weekly check-in", "Accept check-in" and "Keep current targets" omit `keys`, which
    needs U1f (`git show {BASE}:apps/web/src/app/contributions.ts` has `readonly keys?: string`); a base without U1f
    or a workaround (invented keys, edits under `app/`) is a **blocker**. The scoped two go through the page's
    module-level ref and, when the button is disabled, only announce why. No quick action, `moreLinks` or coverage
    line; the `TargetsPage.tsx` diff is the one "Weekly check-in" link, shown only in adaptive mode.

## Output: `docs/notes/B7c-review.md`
- First line `VERDICT: PASS` or `VERDICT: FIX NEEDED`; then the `npm run ci` result (with the port), the coverage of
  `features/targets/checkin/**` (B7a1's `targets` line covers it), the initial-route gzip size and your proposal
  timing beside the note's.
- Numbered issues, most severe first, each with **severity** (blocker / major / minor / nit), **file:line**, **what
  is wrong**, **evidence** and **suggested fix**; then the rest of the common Output list (missing deliverables,
  the author's `ui/` candidates and deviations, "Checked and fine", **unverified** items such as the proposal time
  on a real iPhone (K5)).
- Time box and the `worker_done` report: as the common file.
