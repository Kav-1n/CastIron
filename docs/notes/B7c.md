# B7c — Weekly check-in flow

## Outcome

Done, except deliverable 2 (the Progress-side part), which moves to whichever of B7b and B7c merges second (see "B7b deliverable 2 handoff").

- `/check-in` is a lazy route with no search params (`validateSearch: () => ({})`, so `/check-in?junk=…` opens the same page). It is one column on iPhone and a centred `max-w-[920px]` two-card grid on desktop. Headings are h1 "Weekly check-in", h2 per card, h3 inside.
- `useProposal(day)` builds the input with B7a1's `buildCheckInInput`, runs `proposeCheckIn` and, for a custom split that no longer fits, `proposeWithFallback` (the balanced split as the one-click fix).
- States, each with the exact spec copy: ready (What changed, diff table, "Effective from today (Dec 7)", "Past days keep earlier targets."), warm-up, not adaptive, adult targets only, low BMI, life stage (both shapes), Numbers-light (paused, no digits anywhere on the page), invalid (custom split versus generic), and already checked in ("Last check-in: … (Accepted · 2,260 kcal)", next due date, "Undo last check-in", `READ_ONLY_NOTICE` for a `v:2` record).
- Accept and Keep current are one write each (`put` to `checkIns`, with the `inputs.decision` marker). They push an Undo toast, navigate to `/today` and focus the Today h1. `unsafe` shows one line per reason and writes nothing. Any other save error shows `SAVE_ERROR_COPY` and stays on the page (this covers `RecordTooLargeError`, which `@/db` does not export, so the page catches generically). The navigating buttons use `isDisabled`, not `isPending`.
- "Undo last check-in" asks first (`AlertDialog`) and only removes the latest live `adaptive` check-in, never the `initial` record or a goal change.
- Maintenance break (TG-7): after 12 weeks in a deficit, "Switch to maintain" writes a `goalChange` check-in and the targets row in one `putMany`, with one Undo; "Continue current goal" hides the card for the visit and writes nothing. It is hidden in Numbers-light and in a life stage.
- `LowIntakeCard` is at the top of the page. "Why this number?" is a disclosure (rule version, clamp, trend weight, adaptive versus published expenditure).
- Today notice `checkin.due` (order 10, "Your weekly check-in is ready", "Review" → `/check-in`), palette commands "Weekly check-in", "Accept check-in" and "Keep current targets", and a "Weekly check-in" link beside the weekday Select in Adaptive mode.

## Files changed

Commits (in order): `63b67eb feat(targets): …`, `f9d74a7 test(targets): …`, `b4f6814 test(e2e): …`, then this note.

- `apps/web/src/features/targets/checkin/` (new): `copy.ts`, `schedule.ts`, `view.ts`, `decide.ts`, `tdee-cache.ts`, `due.ts`, `useProposal.ts`, `useDecisionActions.ts`, `handlers.ts`, `commands.ts`, `routes.tsx`, `lazyParts.tsx`, `focus.ts`, `CheckInPage.tsx`, `ProposalCards.tsx`, `StateCards.tsx`, `LastCheckInCard.tsx`, `MaintenanceBreakCard.tsx`, `WhyThisNumber.tsx`, `CheckInDueCard.tsx`, and tests (`schedule`, `decide`, `tdee-cache`, `view`, `useProposal`, `CheckInPage`) plus the test-only `testkit.ts`.
- `apps/web/src/features/targets/index.ts`: my route, Today card, command and export lines only.
- `apps/web/src/features/targets/sections/ScheduleSections.tsx`: the one "Weekly check-in" link (6 lines).
- `e2e/checkin-flow.spec.ts`, `e2e/checkin-states.spec.ts`, `e2e/fixtures/checkin/data.ts`.
- `docs/notes/B7c.md`.

Eager code is `index.ts`, `routes.tsx`, `commands.ts`, `handlers.ts` and `lazyParts.tsx` of `checkin/`. They import no values from `@castiron/core/schema`, zod or `@/db`. `due.ts` and `tdee-cache.ts` import `@/db` and are only re-exported (`useCheckInDue`, `useTdee`); after `npm run build` the entry chunk contains neither the check-in copy nor Zod (checked by searching the built `index-*.js`), and the page, card and input code land in the lazy chunks `CheckInPage`, `CheckInDueCard`, `checkInInput` and `checkin`.

## Story → test table

| Story | Unit / component | E2E (390×844 iphone-webkit and 1440×900 desktop-chromium/webkit) |
|---|---|---|
| TG-2 warm-up | `view.test.ts`, `CheckInPage.test.tsx` "warm-up" | `[TG-2] explains the warm-up…` (axe) |
| TG-2 ready state, table, why-this-number | `CheckInPage.test.tsx` "ready state", `view.test.ts` | `[TG-2] the ready state shows what changed…` |
| TG-2 invalid split / not adaptive / junk search / Targets link | `CheckInPage.test.tsx` "StateCard", "other states" | `[TG-2] an invalid custom split…` (axe), `not being in Adaptive mode…`, `/check-in opens with unknown search params…`, `Targets links to the weekly check-in…` |
| TG-3 Accept, Keep current, Undo | `decide.test.ts`, `CheckInPage.test.tsx` | `[TG-3] Accept from the Today card…`, `Keep current…`, `after a check-in the page shows the last one…` |
| TG-3 keyboard, palette, focus | `CheckInPage.test.tsx` palette handlers | `[TG-3] Tab reaches…` (Chromium only), `the palette opens the check-in and accepts it…`, `axe is clean on the ready state…` |
| TG-7 maintenance break | `CheckInPage.test.tsx` "maintenance break", `schedule.test.ts` | `[TG-7] … Switch to maintain…`, `Continue current goal…` (axe) |
| WB-2 Numbers-light | `CheckInPage.test.tsx` (no digits), `view.test.ts` | `[WB-2] Numbers-light pauses…` (axe), `also keeps the Today card away` |
| WB-4 lactation | `CheckInPage.test.tsx`, `view.test.ts` | `[WB-4] a lactation stage…` |
| WB-5 low intake | `CheckInPage.test.tsx` | `[WB-5] the low-intake card sits at the top…` |
| Cache / schedule | `tdee-cache.test.ts` (21-day vector), `schedule.test.ts`, `useProposal.test.ts` | — |

Unit totals: 82 tests (schedule 11, decide 13, tdee-cache 7, view 19, useProposal 5, CheckInPage 27). E2E: 18 tests × 3 projects; the Tab-order test is skipped in the two WebKit projects (see Design deviations).

## Public exports added

From `features/targets/index.ts`: `useTdee(day)` (the cached adaptive-TDEE value) and `useCheckInDue()` (a boolean that already includes every gate: adaptive mode, complete profile, weekday and 7-day rule, Numbers-light, life stage). No other cross-feature surface.

## `ui/` candidates

- A `Disclosure` (RAC `Disclosure` with the app's header and chevron styling). I used `react-aria-components/Disclosure`, `/Button` and `/Heading` (v1.23.0) directly in `WhyThisNumber.tsx`; it belongs in `ui/` once a second feature needs it.

## Core proposals

None blocking. Two nice-to-haves: expose `daysNeeded` on an `ok` proposal's `inputs.adaptive` (today only `hold` carries it, so the warm-up screen reads it from the cache), and export `BELOW_BMR_NOTICE` and the macro warning copy from one place (see follow-ups).

## Design deviations

- The Today card stays visible during the warm-up (per the spec); a follow-up could hide it until an Accept is possible.
- "What changed → Expenditure" shows the `useTdee` cache value (raw estimate ± SD); "Why this number?" shows the published (clamped) value and `CLAMP_COPY`. Both are labelled, so the two numbers do not contradict.
- Two extra states beyond the spec, `needsWeight` ("Add a weigh-in…") and `incompleteProfile` (link to Targets), so a user never sees an empty page.
- The proposal is shown at any time; the "already checked in" view replaces it only when a live adaptive check-in exists and the schedule is not due.
- The Tab-order E2E test is skipped in WebKit: Playwright's WebKit follows Safari's default of not tabbing to buttons. It runs in Chromium; the palette commands test runs in all three projects.
- Screenshots are taken in Chromium only (as in B7a2): WebKit's screenshot injects an inline style that the strict CSP blocks, and the console guard reports it.

## Initial-route bundle

`npm run check:bundle` at cb8df77 (before): **176.03 KB** gzip. After this task: **176.75 KB** (23.25 KB headroom of 200 KB), i.e. **+0.72 KB**, within the coordinator's 1.5 KB limit for the branch (message about bebb9a5).

## Console-guard allowances

None. No `allowedConsoleErrors` is used in either spec file.

## Spec-vs-code differences

- The weekday Select is labelled "Weekly check-in day"; the link sits in `sections/ScheduleSections.tsx` (the spec's Allowed paths named `TargetsPage.tsx`); `TargetsPage.tsx` is untouched.
- `useCheckInDue()` returns a boolean, not an object.
- The Today `<h1>` has no `tabIndex`, so `focusPageHeading` (in `focus.ts`) sets one and focuses it after navigation.
- `CheckIn` is not exported from `@/db`'s index, so the code uses `TableRecord<'checkIns'>`. `RecordTooLargeError` is not exported either; the page catches any error and shows `SAVE_ERROR_COPY`.
- `BELOW_BMR_NOTICE` and `WARNING_COPY` are private in `TargetsEditor.tsx`, so `copy.ts` repeats them (I did not touch the editor).
- The test helper `testkit.ts` lives in `checkin/` (imported only by tests).

## Follow-ups

- Share `BELOW_BMR_NOTICE` and the warning copy between the editor and the check-in.
- Hide the Today card while the warm-up holds the Accept button back.
- Move `Disclosure` into `ui/`.
- Real-iPhone pass for the focus move to the Today heading and for the Tab order in Safari (full keyboard access is a user setting there).

## B7b deliverable 2 handoff

Deliverable 2 (B7b's side of the shared TDEE cache: the Progress-side use of `useTdee`) was skipped, as the coordinator said, and `features/progress/` is untouched. It moves to whichever of B7b and B7c merges second. `tdee-cache.ts` and `useTdee(day)` are in this branch and exported from `features/targets/index.ts`; the cache reads `getWeightTrend` through `features/body/index.ts`.

## Measured proposal time

365 days of weigh-ins and diary entries, five runs on this busy machine: input build 2.0–4.5 ms, `proposeCheckIn` 0.3–0.6 ms, total about 2.4–5.1 ms. No memoisation beyond `useProposal`'s own is needed.

## Screenshots

PNG, gitignored, in `.shots/B7c/` (each at `-390` and `-1440`): `warm-up`, `ready` (with "Why this number?" open), `today-card`, `accepted`, `checked-in`, `maintenance-break`, `paused`, `lactation`, `low-intake`, `invalid-split`.

## CI tail and exit codes

CI_PLACEHOLDER
