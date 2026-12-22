# PAL-NOTE review (K120)

**Verdict: PASS WITH NITS** (0 blocking, 0 major, 1 minor, 2 nits).

Reviewed `869f8e0c..07fa1bf5` on `Kav1n/pal-note` (2506dcc3 fix, 20f706bf unit tests, 0c3a57cc E2E,
07fa1bf5 note). Reviewer: claude-opus worker, task PAL-NOTE review, 2026-12-10, worktree `ui-refresh-b`.
Load at start: 30.14 (11:34:06 UTC); the host stayed between 24 and 53 throughout, from other runs.

The fix does what K120 asks and nothing more. In Static mode with "Low PAL + 50% of logged exercise" the
Activity level group's description, which is its only `aria-describedby` target, reads exactly
"Not used while Low PAL + 50% of logged exercise is on." The radios stay enabled and keep their value.
Every other state and onboarding render byte-identical DOM to the base, apart from generated ids.
The new E2E case fails on a base build and passes on the tip on both projects.

## Findings

### Minor

**m1. Nothing guards onboarding against getting the note.** Mutation (c) passes the note to onboarding's
`ProfileFields` (`apps/web/src/features/onboarding/ProfileStep.tsx:21`). It survives all 261 Vitest tests in
`features/targets` and `features/onboarding`, and the full `e2e/onboarding-flow.spec.ts` on desktop-chromium
(see Mutations). No onboarding test or spec asserts the Activity level description: a grep for
"Includes your normal" finds it only in the targets tests and the K120 spec. Today the risk is low,
because `ProfileStep` passes no `activityDescription` and the prop is optional. But "onboarding keeps the
default" is part of the K120 contract, and a later edit that shares the targets props would break it silently.
Suggested fix (follow-up, a few lines): in `onboarding/pages.test.tsx` or `onboarding-flow.spec.ts`, assert that
the profile step's `radiogroup "Activity level"` has the accessible description
"Includes your normal daily movement and planned workouts."

### Nits

**n1. The Static mode option note still says "times your activity level."**
`apps/web/src/features/targets/sections/ModeGoalSections.tsx:41` reads "A formula estimate (Mifflin-St Jeor,
or Katch-McArdle when body fat is known) times your activity level." With addBack50 on, the core uses
`ACTIVITY_PAL.seated` instead (`packages/core/src/nutrition/exercise-energy.ts:54-67`). This copy is
pre-existing, and the brief kept option notes unchanged, so this is not a defect of this branch.
It is a copy follow-up for Kavin: for example, add "(or Mostly seated with Low PAL + 50%)".

**n2. The author's note names 0c3a57cc as "after", not the tip 07fa1bf5.** See `docs/notes/PAL-NOTE.md:33,42,58`
and the sheet header. The difference between 0c3a57cc and 07fa1bf5 is only `docs/notes/PAL-NOTE.md`
(`git diff --stat`), so every result carries over to the tip. Several table rows in that note run to 138–307
characters (lines 27–29, 44–45, 57, 65); the prose lines are within 120.

## Scope and string

- Changed files: `TargetsEditor.tsx` (+3), `TargetsEditor.test.tsx`, `copy.ts` (+2), `fields/ProfileFields.tsx`
  (+7/−1), `fields/ProfileFields.test.tsx`, `e2e/targets-editor.spec.ts` (+36, one new test at 879–913),
  `docs/notes/PAL-NOTE.md`. No other file, no style, layout, option-note or onboarding change
  (`git diff --quiet 869f8e0c 07fa1bf5 -- apps/web/src/features/onboarding` → 0).
- `apps/web/src/features/targets/copy.ts:28`:
  `ACTIVITY_LEVEL_UNUSED_NOTE = 'Not used while Low PAL + 50% of logged exercise is on.'`. It uses straight
  characters and one full stop, and its wording matches the option label at `sections/ModeGoalSections.tsx:116`.
  The only other copies are the E2E literal (`e2e/targets-editor.spec.ts:883`) and the author's note.
- `fields/ProfileFields.tsx:35-38` adds the optional prop and `DEFAULT_ACTIVITY_DESCRIPTION`, and `:383` passes
  `activityDescription ?? DEFAULT_ACTIVITY_DESCRIPTION`. The default text is unchanged byte for byte.
- `TargetsEditor.tsx:187` computes `activityUnused`, and `:646` spreads the prop only when it is true
  (this satisfies `exactOptionalPropertyTypes`).

## State walk

The condition is `finalDraft.mode === 'static' && finalDraft.staticExercise === 'addBack50'`
(`TargetsEditor.tsx:187`).

| State | `finalDraft` | Description | Correct? |
|---|---|---|---|
| Saved Adaptive or Off (default seed) | mode ≠ static | default | yes |
| Static + PAL includes exercise | static, palIncludesExercise | default | yes |
| Static + Low PAL + 50% | static, addBack50 | note | yes |
| Back to PAL includes exercise | static, palIncludesExercise | default | yes |
| Static + 50% then Adaptive | adaptive (draft keeps addBack50) | default | yes: Adaptive uses activityPal |
| Adaptive, then back to Static | static, addBack50 restored | note | yes |
| Manual or Off with addBack50 left in draft | mode ≠ static | default | yes |
| Under 18 (Year 2014) in Static + 50% | `normalize` forces mode off | default | yes: no Static math runs |
| Pregnancy or lactation, Numbers-light | goal → maintain; mode and exercise kept | note | yes: core still uses seated |
| Saved Static + 50% targets on load | `targetsDraftFrom(targets)` | note on first render | yes |
| Read-only or saving (`isDisabled`) | unchanged | follows `finalDraft` | yes |
| Incomplete profile (no age) | guards not under 18; mode kept | note | yes |
| Onboarding profile step | no prop passed | default | yes |

`finalDraft` (`TargetsEditor.tsx:168-176`) is the same object that `sectionProps` hands to the Mode and Goal
sections (`:508`). So the note follows exactly the radios the person sees, including the guard-forced Off.
Using `draft` would show the note under 18 while the Mode section shows Off; mutation (a) confirms that a test
catches this.

## DOM and accessibility-tree comparison

A throwaway spec (outside the repo; copied into `e2e/` only while it ran, then deleted) seeded the K120 user and
dumped the Activity level group in five states. It recorded the outerHTML with generated ids normalized, the
`ariaSnapshot`, the `aria-describedby` texts, the group and per-radio boxes, `document.activeElement`, live-region
text and scroll position. It also dumped the onboarding profile step. It ran on base 869f8e0c and tip 07fa1bf5
production builds, on desktop-chromium (1440×900) and iphone-webkit (390×844).

- **Static + 50%:** the only outerHTML difference is the text of the
  `<span slot="description" id=…>`. The aria snapshot differs only in the line
  `text: Activity level Not used while Low PAL + 50% of logged exercise is on.` Every radio name, `[checked]`
  ("Lightly active") and the enabled state are identical.
- **Initial, Static default, back to PAL includes, Adaptive with addBack50 kept:** base and tip are identical on
  every field.
- **`aria-describedby`:** the group has exactly one id in every state on both builds. It resolves to the default
  text, or to the note in Static + 50% on the tip. The same element is reused (react-aria `Text slot`), and only
  its text changes.
- **Nothing announces:** no `aria-live`, `status`, `alert` or `log` element contains either text in any state, on
  either build. The description is a plain `<span>`, not a live region.
- **Focus:** after each click, `document.activeElement` is the clicked radio ("Low PAL + 50%…", then "PAL includes
  exercise (default)"), the same as on the base.
- **Layout:** the group height is constant across all states: 447 px on desktop and 510 px on iPhone. At 390 the
  note wraps to two lines, like the default text. All five radio boxes have the same y and height on base and tip.
  The Exercise radio under the pointer keeps its box after the click: desktop y 583.9 before and after, iPhone
  758.3 → 749.3 with `scrollY` 0 → 9. The iPhone shift is identical on the base build: Playwright and WebKit scroll
  the radio into view on click, so the change did not cause it.
- **Onboarding:** the profile step dump is identical (deep-equal JSON) on base and tip on both projects, with the
  default description.

The author's sheet (`ui-directions/.shots/PAL-NOTE-sheet/`, read only) agrees. The before and after PNGs of Static
+ PAL default and of onboarding have identical md5 sums on desktop and iPhone. In the Static + 50% pair only the
description line differs, and "Lightly active" is checked in both. The preview shows 1,949 kcal in Static + 50%
against 2,156 in the PAL default shot, which is consistent with the seated PAL. The captions match the copy.

## Mutations

Each mutation was applied on the review worktree, then restored (`git checkout`, `git diff --quiet` → clean).
Vitest ran on `src/features/targets` and `src/features/onboarding`, 261 tests, `--maxWorkers=2`.

| Mutation | Vitest | E2E | Caught? |
|---|---|---|---|
| (a) `draft` instead of `finalDraft` at `TargetsEditor.tsx:187` | 1 fail: `TargetsEditor.test.tsx` "(K120) swaps…" at `:511` (under-18 guard step) | not run; K120 spec has no guard step | yes, unit |
| (b) note in every Static mode (drop `&& …addBack50`) | 1 fail: same test at `:487` (Static default step) | not run; K120 spec asserts the Static default at `:900` | yes |
| (c) pass the note to onboarding `ProfileStep` | 0 fail (261 pass) | `onboarding-flow.spec.ts` desktop-chromium on a mutated 07fa1bf5 build: 15 passed | **no** (m1) |

## Commands

All runs used `nice -n 10`. Playwright ran with `--workers=1 --retries=0` under `dbus-run-session` and `timeout`,
against production builds. The tip ran on port 4959; the base worktree `/tmp/pn-base` ran on 4960.

| Command | Load | Result |
|---|---|---|
| `npx prettier --check` (7 changed files) | 30.14 | PASS |
| `npm run typecheck` | 31.25 | PASS |
| `LINT_BASE=869f8e0c npm run lint:changed` | 46.65 | PASS (6 files) |
| `vitest run src/features/targets src/features/onboarding --maxWorkers=2` | 52.49 | PASS 24 files, 261 tests |
| Mutations a, b, c (Vitest as above) | 45.54 / 42.32 / 44.72 | a: 1 fail, b: 1 fail, c: 0 fail |
| `npm run build` (tip 07fa1bf5) | 36.29 | PASS |
| `npm run check:bundle` | 33.98 | PASS, 6.79 KB headroom |
| `npm run perf:chunks` | 33.98 | PASS |
| `npm run build` (base 869f8e0c + tip's spec) | 33.98 | PASS (no note string in dist) |
| DOM dump spec, base / tip, desktop-chromium | 30.51 / 30.96 | 2 passed / 2 passed |
| DOM dump spec, base / tip, iphone-webkit | 29.88 / 33.08 | 2 passed / 2 passed |
| `targets-editor.spec.ts -g K120`, base, desktop-chromium | 35.67 | FAIL at `:903` (received default note) |
| `targets-editor.spec.ts -g K120`, base, iphone-webkit | 34.87 | FAIL at `:903` (received default note) |
| `targets-editor.spec.ts -g K120`, tip, desktop-chromium | 33.04 | 1 passed |
| `targets-editor.spec.ts -g K120`, tip, iphone-webkit | 31.92 | 1 passed |
| `targets-editor.spec.ts`, tip, desktop-chromium | 35.98 | 17 passed |
| `targets-editor.spec.ts`, tip, iphone-webkit | 31.12 | 16 passed, 1 skipped |
| `onboarding-flow.spec.ts`, tip, desktop-chromium | 32.21 | 15 passed |
| `onboarding-flow.spec.ts`, tip, iphone-webkit | 24.45 | 12 passed, 3 skipped |
| `npm run build` + `onboarding-flow.spec.ts` desktop-chromium (mutation c) | 26.43 / 26.07 | build PASS; 15 passed (mutant survives) |
| `git merge-tree --write-tree 07fa1bf5 refs/coord/batch18` (587fd104) | — | clean |
| `git merge-tree --write-tree 07fa1bf5 refs/coord/batch19` (225e1b91) | — | clean |
| `git merge-tree --write-tree 07fa1bf5 origin/Kav1n/clock-parse` (bfe62f82) | — | clean |
| `git merge-tree --write-tree 07fa1bf5 origin/Kav1n/catalog-notice` (e8d62b96) | — | clean |
| `origin/Kav1n/perf-k96c`, `origin/Kav1n/wipe-xtab` | — | absent on origin (not checked) |

The skips on iphone-webkit are the specs' own Chromium-only `test.skip` cases (`targets-editor.spec.ts:312`,
`onboarding-flow.spec.ts:328,557`), and the author reported the same counts. The base E2E run used `869f8e0c`
app code with `e2e/targets-editor.spec.ts` taken from 07fa1bf5.

## Recommended follow-ups

1. m1: add an onboarding assertion for the default Activity level description (unit or E2E).
2. n1: Kavin to decide whether the Static option note should mention the seated start under Low PAL + 50%.

## Round 2 re-check

**Verdict: PASS** (0 blocking, 0 major, 0 minor, 0 nits).

Re-checked `07fa1bf5..f2f850a0` on `Kav1n/pal-note` (49ecc962 tests, f2f850a0 note), merged into this branch.
Reviewer: claude-opus worker, 2026-12-10, worktree `ui-refresh-b`. Load at start: 4.31 (12:27:25 UTC); the host
stayed under 9 for every run. n1 went to Kavin with the sheet and is not part of this re-check.

### Scope

`git diff --stat 07fa1bf5..f2f850a0` touches 3 files: `apps/web/src/features/onboarding/pages.test.tsx` (+8),
`e2e/onboarding-flow.spec.ts` (+3) and `docs/notes/PAL-NOTE.md` (+51). There is no app code and no sheet change, and
no timeout, retry or worker cap was raised. Both checks expect "Includes your normal daily movement and planned
workouts.", byte for byte the text of `DEFAULT_ACTIVITY_DESCRIPTION` (`targets/fields/ProfileFields.tsx:38`), which is
what onboarding shows because `ProfileStep.tsx` passes no `activityDescription`.

### m1: closed

- Vitest `pages.test.tsx:286-292` renders `/onboarding/profile` and reads `findByRole('radiogroup', { name:
  'Activity level' })`, the profile step's own group (`findByRole` would throw if the page had two), then asserts
  its accessible description.
- E2E `onboarding-flow.spec.ts:143-145` makes the same assertion on step 3 of 6. It runs after the URL is
  `/onboarding/profile` and the "About you" heading has focus, and Playwright's strict locator rules out a second
  group.
- **Mutation (c)**, a scratch edit of `ProfileStep.tsx` that adds
  `activityDescription="Not used while Low PAL + 50% of logged exercise is on."` after `today={today}`:
  - Vitest `-t K120` fails (1 failed, 25 skipped). The description received is the note, not the default.
  - On a second build made with the mutation, `onboarding-flow.spec.ts -g "six steps"` on desktop-chromium fails at
    `:145` (Expected "Includes your normal daily movement and planned workouts.", Received "Not used while Low PAL +
    50% of logged exercise is on.").
  - After `git checkout -- ProfileStep.tsx` (`git diff --quiet` clean), the Vitest case passes again. I then rebuilt
    the tip.
  - The 1-minute load was under 9, so I ran the mutated E2E myself instead of relying on the author's evidence. My
    result matches theirs.

### n2: closed

The Round 2 bullet says the Round 1 results recorded against `0c3a57cc` hold for `07fa1bf5` and carry over to the
tip. That is true: `git diff --stat 0c3a57cc..07fa1bf5` is `docs/notes/PAL-NOTE.md` only, and `07fa1bf5..f2f850a0`
adds only the two test files and the note. The browser results on the tip that this re-check ran (below) agree.

### New findings

None.

### Commands (round 2 re-check)

| Command | Load at start | Result |
|---|---|---|
| `npx prettier --check` on `pages.test.tsx`, `onboarding-flow.spec.ts`, `PAL-NOTE.md` | 3.86 | clean |
| `npm run typecheck` | 4.43 | pass |
| `npx tsc -p e2e/tsconfig.json --noEmit` | — | pass |
| `LINT_BASE=869f8e0c npm run lint:changed` | 4.93 | clean (8 files) |
| `npx vitest run src/features/onboarding --maxWorkers=2` | 5.34 | 7 files, 71/71 pass |
| `npm run build` (tip) | 6.05 | OK |
| `onboarding-flow.spec.ts` desktop-chromium (tip), started 12:28:58 | 6.13 | 15 passed |
| `onboarding-flow.spec.ts` iphone-webkit (tip), started 12:29:38 | 6.61 | 12 passed, 3 skipped (the spec's Chromium-only skips) |
| Mutation (c): `vitest run pages.test.tsx -t K120` | 8.67 | 1 failed (mutant caught) |
| Mutation (c): `npm run build` | 8.78 | OK |
| Mutation (c): `onboarding-flow.spec.ts -g "six steps"` desktop-chromium, started 12:30:22 | 8.63 | 1 failed at `:145` (mutant caught) |
| Restored: `vitest run pages.test.tsx -t K120` | 7.85 | 1 passed |
| `npm run build` (tip, after restore) | 8.02 | OK |

Playwright ran with `nice -n 10 dbus-run-session -- npx playwright test … --workers=1 --retries=0`. The logs and the
run summary are in `.shots/pal-note-recheck/` (git-ignored).
