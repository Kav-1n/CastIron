# B7a1-review — Independent review of task B7a1 (onboarding, targets editor and wellbeing)

Read `docs/task-specs/reviews/_feature-review-common.md` first and do everything in it; this file adds the task
specifics and the focus items, and wins where the two differ.

- Reviewer: **gemini-4-neon-high**. Author: **claude-sonnet-5-5-high**. You are a different model family on purpose.
- Task: B7a1 (`docs/task-specs/B7a1.md`): welcome, onboarding, the `/targets` editor and the wellbeing layer. It sets
  a new user's first energy target and the safety rules around it, so check the behaviour, not just the code.

## Where you are
- The author's worktree `{WORKTREE}` (branch `{BRANCH}`); the author has finished and is idle. Base commit (the
  parent branch when the task started): `{BASE}`. Review `git diff {BASE}...HEAD` plus `git log {BASE}..HEAD`
  instead of the integration branch the common file names. The coordinator fills in the placeholders at dispatch.
- Shell setup (`. .\scripts\env.ps1`, the PowerShell 5.1 rules) and the fixture bundles: as the common file says.

## Hard rules
- **Read-only** except `docs/notes/B7a1-review.md`, committed alone as `docs(notes): B7a1 review`. No source, test
  or config edits; no stash, reset, checkout or branch switch. Probes and screenshots go in the OS temp dir or
  `.shots/`. No logins, deploys or account services. Open helpline sites read-only; never call or write to them.
- Other worktrees run Playwright too, so run `npm run ci` with a free E2E port of your own:
  `$env:E2E_PORT = 4950; npm run ci` (try 4951, 4952 … if it is busy). Say which port you used.

## Read (besides the common list)
- Everything under B7a1.md "Read" (lines 17–25); `docs/KNOWN_ISSUES.md` K6 and K22.
- `docs/notes/S1-review.md` issues 3, 4, 5, 8, 9, 11, 15, 18, 19, 21, 27, 29 and Re-review 1 #1, #5, #7, and
  `docs/notes/S1.md` follow-ups 1 and 7. The spec was fixed for these; the code must not bring them back.

## Do (focus items, in addition to the common checks)
1. **One finish, one settings put (B7a1.md:89–96, 105–113).** Finish is exactly one `putMany` holding one settings
   put: every slot's `settingsPatch` merged in array order (of two test slots patching one field, the later wins),
   then the profile fields, `wellbeing.numbersLight` and `onboardingCompletedAt`. A slot `commit` that returns a
   `settings` or `targets` op, a throwing `commit` and a throwing `settingsPatch` each abort the finish: nothing is
   written (count every table before and after), the `sessionStorage` draft survives and "Setup couldn't be saved.
   Your answers are kept, so try again." shows. The fake-indexeddb tests must cover each case and fail if it broke.
2. **The targets record (S1-review 3, 4, 5, 29; Re-review #5).** Skip setup, Finish and Save write a full
   `PutInput<'targets'>` merged over `await getTargets()` with `id: SINGLETON_IDS.targets`: seeded `goalWeight`,
   `staticExercise`, `manual` and `trainingDayShift` survive. "Just track", a skipped profile and Mode Off write
   `mode: 'off'` with `goal: 'track'`; `belowFloorAck` is always a boolean; water comes from `waterTargetMl` with no
   `overrideMl` key. The check-in is the ok decision minus `status`, plus a `crypto.randomUUID()` id and `note: ''`.
   A re-run passes `goalChange: true`, the published `dayTargets?.checkIn.tdee` and the unshifted
   `dayTargets?.base` (seed a training-day shift to tell them apart).
3. **First route, welcome and steps (B7a1.md:31–71; S1-review 15, 19).** `initialRouteRedirect` reads only the
   synchronous `getBootSnapshot()`; `$step` is the Zod enum (others not-found; `program` → `summary` without a
   slot); "Step N of 5" counts visible steps; browser Back, focus on the `h1` and a reloaded draft work; only the
   units are written early. `initInstallPrompt()` runs once at the top of `main.tsx` (a synthetic
   `beforeinstallprompt` dispatched at page load through `page.addInitScript` makes the tip offer "Install
   Castiron") and is a no-op in WebKit. The strength focus pre-selects "Just track"; nothing writes
   `castiron.today.cards` (grep).
4. **Numeric input (`_feature-common.md` §7, lines 73–77; S1-review 8).** Every typed number is a `TextField` with
   `inputMode="decimal"` read by `parseDecimal` with `decimalSeparatorFor(locale)`; `NumberField` only for the rate
   slider and steppers, with `useGrouping: false`. In de-DE `72,5` saves and `1.234,5` is refused; in en-US `72.5`
   saves; pre-fills never group digits. Height takes `ft` + `in` when `units.length === 'in'`; storage stays kg,
   cm, kcal and ml.
5. **Safety guards (B7a1.md:63–71, 114–117, 124–128, 143–148; S1-review 11).** Age 12 shows the under-13 line and
   disables Next (Skip setup still works); age 16, pregnancy and lactation leave only Maintain and "Just track"; a
   `lowBmi` goal or goal weight is refused with its copy. Manual: `invalid`, `adultTargetsOnly` and `lifeStage`
   block Save, `ackRequired` needs the acknowledgement, warnings don't block, fiber pre-fills
   `Math.round(energyKcal * 0.014)`. The only floor shown is `userFloorKcal(settings)`; "Use this target" sets
   `belowFloorAck: true`, "Keep safe floor" or leaving Manual sets `false`. Guards come from `proposeCheckIn`
   statuses, never from ages or BMI recomputed in components.
6. **Macros and K22 (B7a1.md:129–142; S1-review 21).** The three protein labels switch exactly at their
   conditions; lean mass is disabled without a `bodyFat` metric. The fit warning shows 1 kcal below
   `customSplitMinimumKcal` but not at it, in kcal and kJ, with its Numbers-light wording, nothing for `null` and
   Save enabled. A `customSplit` proposal keeps the split, writes the check-in with `preset: 'balanced'` and shows
   the K22 line.
7. **Numbers-light everywhere (WB-2; `_feature-common.md` lines 69–71).** Turn it on in onboarding and on
   `/settings/wellbeing`, then search every screen in scope, toasts, live-region text and `aria-label`s for energy
   and body-weight values (summary, rate amount, goal weight, `LIFE_STAGE_KCAL` increments, fit warning, low-intake
   card). Goals narrow to Maintain and "Just track"; macros, fiber and water stay.
8. **Low intake and support resources (WB-5; B7a1.md:169–175; S1-review 18).** `complete` is
   `day.completeness.manual` only, never the automatic flag: seed a drop from 2,200 to 800 kcal a day with no
   manual flags (days the automatic < 50 % rule calls incomplete) and the card must show, in every mode, without
   numbers in Numbers-light; Dismiss hides it for 14 days. The resources are a **K6 release gate**: check each
   name, link and number on the organisation's own site if you can reach it. Unverified is fine (say so); wrong is
   not: a wrong name, link or number is a **blocker**, a missing "Verify before release (KNOWN_ISSUES K6)" header
   or retrieval date is **major**.
9. **Commands and contributions (B7a1.md:183–187; S1.md follow-up 1).** "Edit targets" and "Wellbeing settings"
   omit `keys`, which needs U1f: `git show {BASE}:apps/web/src/app/contributions.ts` has `readonly keys?: string`.
   They appear in the palette (Mod+K), not in the `?` dialog, and no keydown throws. A base without U1f, or a
   workaround (invented keys, edits under `app/`), is a **blocker**. Today cards `targets.lowIntake` and
   `targets.setup` (order 10; setup only while `equationSex === null && onboardingCompletedAt !== null` and not
   dismissed); no `moreLinks`, quick actions or `/check-in` link; exactly the two new `DEVICE_KEYS`.
10. **Saving, read-only and exports (B7a1.md:155–167, 177–181).** Save writes targets and check-in in one
    `putMany`; Undo restores the previous targets field by field and removes the check-in; `unsafe` lists one line
    per reason; other `invalid` shows the generic line; a `RecordTooLargeError` shows the generic save error; a
    seeded `v: 2` targets row shows content.md §4.2 and disables the form. `buildCheckInInput` takes `complete`
    from `manual`, skips excluded weigh-ins and spans `TDEE_RULE.windowDays`. Nothing imports `features/body` or
    adds to `checkin/`; the note documents the slot API for B6b-1.

## Output: `docs/notes/B7a1-review.md`
- First line `VERDICT: PASS` or `VERDICT: FIX NEEDED`; then the `npm run ci` result (with the port), the coverage of
  `features/onboarding/**` and `features/targets/**` and the initial-route gzip size.
- Numbered issues, most severe first, each with **severity** (blocker / major / minor / nit), **file:line**, **what
  is wrong**, **evidence** and **suggested fix**; then the rest of the common Output list (missing deliverables,
  the author's `ui/` candidates and deviations, "Checked and fine", **unverified** items such as the K6 resources).
- Time box and the `worker_done` report: as the common file.
