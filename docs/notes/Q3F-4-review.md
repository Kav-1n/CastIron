VERDICT: FAIL (1 blocking, 1 major, 4 minor, 14 nits)

Independent review of Q3F-4 (body, onboarding, targets, check-in and wellbeing fixes from `docs/qa/Q3-4.md`) by the
other model family. Branch `Kav1n/q3f-4-body` at tip `d416ae87e3b610d6a1191f60d18b1217110fbabd` (5 commits on the Q3-4
audit tip `01e061c`, merge base `c34b9f5`), 43 files, +1814/−292. No `ui/`, router, config or `package.json` changes;
the `packages/core` changes are comments only. Reviewer branch `Kav1n/q3f-4-review` adds only this note.

Most of the work is sound: the reflow fixes (Q3-4-1, 2, 4, 5, 12, 16) hold up at 320/390 px with 200% text and break
their own tests when reverted, the wellbeing settings page is clearly better, and the bundle and layer rules hold. Two
things hold sign-off:

1. **Blocking:** the new unit test `TargetsEditor.test.tsx` "(Q3-4-10) …" fails on every run (5/5) on this tip, so
   `npm run ci` is red. The note says it passes.
2. **Major:** after a step chunk fails, going Back and returning leaves Next disabled with no error card and no Try
   again (stale `chunkFailedStep`). Reproduced on desktop-chromium and iphone-webkit, with and without R1's
   `quietLazy`.

## Findings

### B1 (blocking): the Q3-4-10 unit test cannot pass

- `apps/web/src/features/targets/TargetsEditor.test.tsx:438-444`. Five runs at the tip, five failures (one in the
  full file set, four with `-t "Q3-4-10"`): `expected <button …>Why these numbers?</button> to be null` at :443.
- Two separate defects in the test, not in the app (`TargetsPreview.tsx:88-98,164` hides the estimate and the
  disclosure when `numbersLight` is true):
  1. A race. :442 waits only for `Save targets`, which renders before the settings record loads, so `numbersLight`
     is still `false`. The other Numbers-light tests in this file wait for `NUMBERS_LIGHT_GOAL_NOTICE` first (:261,
     :277).
  2. The regex at :444, `/Formula estimate|kcal|kJ/i`, is case-insensitive and matches the Target mode radio note
     "A formula estimate (Mifflin-St Jeor, …)" (`sections/ModeGoalSections.tsx:41`, unchanged since `01e061c`). With
     a temporary `waitFor` on :443 the test got past :443 and failed at :444 on that span. File restored with
     `git checkout`.
- The note's line 89 claims "After: PASS" and line 191 claims 564/564.
- Fix: wait for the Numbers-light banner (`NUMBERS_LIGHT_TARGETS_NOTICE`) or use `waitFor` before :443, and scope the
  :444 check to the preview (for example `within(previewSection)` or query `data-testid="targets-preview-energy"`)
  or make it case-sensitive (`/Formula estimate \(|kcal|kJ/`). Rerun the whole file.

### M1 (major): stale `chunkFailedStep` leaves Next disabled after Back

- `apps/web/src/features/onboarding/OnboardingPage.tsx:198` (state), `:241-245` (setter), `:294-296` (Next disabled
  while `chunkFailedStep === step`), `:142-186` (boundary). The flag is cleared only by Try again (`:176`). The
  boundary is keyed by step (`:436`, `:442`), so leaving the step unmounts it without clearing the flag.
- Repro (temporary capture spec, both projects, original and R1 builds): seed a valid draft, make the profile chunk
  fail, press Back, let the chunk load again, press Next to return to About you. The fields render with valid values,
  but Next stays disabled and there is no error card or Try again. `STALE_NEXT_ENABLED false` on desktop-chromium and
  iphone-webkit. The only ways out are Skip (drops the step) or a reload.
- Why it matters: the user is stuck on a filled-in step with no explanation. That is exactly the dead end Q3-4-6 set
  out to remove.
- Fix: clear the flag in the boundary's `componentWillUnmount` (`onFailedChange(step, false)` when `state.failed`),
  or reset `chunkFailedStep` when `step` changes. Add an E2E for "fail, Back, return healthy, Next enabled".
- Picture: `.shots/Q3F-4-review/onboarding-profile__stale-after-back-dark__{390,1440}.png` (not committed).

### Minor

- **m1. GoalStep kcal preview differs from the summary and /targets for returning users.**
  `GoalStep.tsx:70-105` builds the preview with formula-only `proposeCheckIn` (no weigh-ins or intake), while the
  summary uses `planOnboarding` with data-based expenditure. In the author's shots of the seeded re-run, the goal
  step says "about 2,346 kcal/day" while the summary shows 1,858 and /targets 1,854 (about 490 kcal apart). For a new
  user the figures agree (1,829 in my low-BMI capture). Fix: feed the preview the same input as `planOnboarding`, or
  label it a formula estimate when history exists.
- **m2. Targets editor: the aside comes first in the DOM.** `TargetsEditor.tsx:656-668` copies the SplitPane grid
  (including `data-split-pane="main-inspector"` at :660) and puts the `<aside>` (preview and Save, :663) before the
  form, placing it in column 2 with `lg:col-start-2 lg:row-start-1`. On desktop, reading and focus order start in the
  right-hand column (WCAG 1.3.2 and 2.4.3). On phones, Save sits far above the inputs it saves. Q3-4-10 asked for
  "Your targets" first on mobile; progress.md 150-151 asks for a sticky summary. Fix: a SplitPane option in the UI
  kit, or keep the DOM order and add a sticky summary bar on mobile.
- **m3. A hidden goal weight is still stored.** `GoalStep.tsx:114` hides the field when a restriction applies or
  the goal is track, but `finish.ts:59` and `:190-193` null `goalWeightKg` only for Numbers-light. Under the
  life-stage restriction, a goal weight entered earlier is saved while hidden, and a low one gives the core `lowBmi`
  result (`packages/core/src/nutrition/goals.ts:60-63`) on a field the user cannot see. Fix: null it whenever
  `!showGoalWeight`.
- **m4. The author's note has wrong figures.** Bundle: base `01e061c` measures **185.63 KB** and the tip
  **186.23 KB**, so the delta is **+0.60 KB** (all in the eager `targets-*.js` chunk, 1.03 → 1.63 KB). The note says
  base 184.77 and +1.46 KB. Tests: see B1.

### Nits

1. After Try again, focus lands on an unlabelled `div tabindex=-1` (`OnboardingPage.tsx:135`, `:164`), not on the
   step heading (`:426-432`). The same pattern is in the wellbeing `lazyParts` `focusOnMount`. Focus the heading.
2. `TargetsPreview`: the "Why these numbers?" disclosure touches the Save targets button (0 px gap) at 320, 390 and
   1440.
3. Check-in stacked mode (320/390, 200% text): no gap between the last proposal row ("Change −2 g") and "Note
   (optional)", and Energy's proposed value wraps under its label while the other rows stay inline.
4. The wellbeing error card in `lazyParts` is hand-rolled. Onboarding reuses `ui/Feedback`'s ErrorState (`:172`);
   doing the same here would trim some of the +0.60 KB eager bytes. The skeleton and boundary must stay eager.
5. The wellbeing skeleton is 280 px tall but the loaded first group is 349 px (1440) and 396 px (390), so the page
   still shifts 69–116 px on load. Size it to the loaded card.
6. `::before { content: attr(data-label) }` labels in `ProposalCards` and `WeighInHistory` are read by some screen
   readers on top of the table headers, so cells can be announced twice.
7. The ProfileFields activity (PAL) copy assumes the PAL mode and reads wrong when the add-exercise mode is chosen.
8. `LOW_BMI_NOTICE` (`targets/copy.ts:11-12`) is the spec copy (content.md 95-96) but does not say the optional field
   can simply be cleared. The message is clear and offers a way forward (Maintain or a new goal weight).
9. Under 18 the macro preset is hidden, but a preset seeded from settings is still applied.
10. `TargetsPreview.tsx:3` imports `react-aria-components/Disclosure` directly instead of a `ui/` wrapper.
11. `ProgramOnboardingStep` disabled cards use `text-fg-disabled` for whole descriptions; check contrast against the
    disabled-state rule.
12. The author's after-shots lack `body__loaded-{light,dark}__390` and the three `numbers-light-dark__1440` shots that
    the before set has. My captures fill the body gap.
13. Brittle tests: the Q3-4-13 unit tests count buttons by the class `bg-accent`; the Q3-4-15 focus check only asserts
    `activeElement !== jump`.
14. No unit test covers `StepChunkBoundary`; only the E2E does (which is also how M1 slipped through).

Not counted: with R1's `quietLazy` the console shows the import error twice (R1 retries once, React logs the caught
error twice). That belongs to R1. The re-run maps a Custom macro split to Balanced (`load.ts` `macroPresetFrom`); it
predates this task.

## Answers to the soundness questions

- **3a (Q3-4-6, StepChunkBoundary).** Back, Skip and the progress bar stay usable; Continue is disabled only for the
  failed step; Try again really re-imports (the E2E counts a second network request, and Next is enabled after the
  retry). R1 compatibility: with R1's `quietLazy.ts` copied in, `pages.test`, `wellbeing/components.test` and
  `TargetsPage.test` passed 45/45, the build exited 0, and E2E `onboarding-flow -g Q3-4-6` passed 2/2 and
  `wellbeing-wellbeing -g Q3-4-7` 1/1 (file restored afterwards). Logging: `componentDidCatch` runs once per failure;
  the host `log()` (`:156-158`) is not console-visible in production, and the console shows one failed request and
  one dynamic-import error (two each with R1). Focus: see nit 1. Defect: M1.
- **3b (wellbeing skeleton and error card).** Skeleton has `aria-busy`, is 280 px, and the error card offers Try
  again (pictures below). Real bundle delta +0.60 KB, all eager (`targets-*.js`). The eager part could shrink by
  reusing ErrorState (nit 4); the skeleton and boundary must stay eager. Layout shift: nit 5.
- **3c (Q3-4-14, goal weight and macro preset).** Stored as `goalWeight: {value, unit: 'kg'}` (`finish.ts:190-193`),
  matching `proposal.ts:61`. Old drafts load through `.default(null)` and `.default('balanced')` (`draft.ts:83-84`);
  old settings load (`load.ts` converts lb). Units follow the unit choice. Validation blocks a goal weight under BMI
  18.5 with the spec copy, in red under the field, and Next is disabled; the way forward is Maintain or another
  weight (nit 8). Skipping the step keeps `null` and the default preset. Targets match /targets for new users; the
  preview differs for returning users (m1). Design: matches onboarding.md 117-122 (optional, BMI ≥ 18.5, presets,
  hidden for under-18 and Numbers-light), except that a hidden goal weight is still stored (m3).
- **3d (Q3-4-1, 2, 4, 5).** At 320/390 with 200% text: check-in proposals stack into readable label/value rows
  (nit 3), birth month and year stack, the targets macro grid stacks, weigh-in rows keep Actions visible. At 1440 the
  tables render as tables with real headers. Below 19rem the stacked layout changes `display` but keeps the table
  elements with explicit `role="table"`, `rowgroup`, `row`, `columnheader`, `rowheader` and `cell`
  (`ProposalCards.tsx:153-200`, `WeighInHistory.tsx:56-159`), so the semantics survive in Safari; the column headers
  go `sr-only` and visual labels come from `data-label` (nit 6). The scroll containers are `relative`
  (`ProposalCards.tsx:152`, `WeighInHistory.tsx:54`). Each fix fails its test when reverted (tallies below).
- **3e (Q3-4-13 and 16).** `ProgramOnboardingStep` is loaded only through `training/programs/onboardingHost.tsx:10`
  (onboarding only), and now has one primary button. CheckInPage and PhotosPage use `PageHeader` with one h1, never
  truncated, and a 44×44 back link (components.md 114).
- **3f (targets/index.ts re-exports).** OK. In the build, `ManualMacroSections` is its own lazy chunk; the eager
  targets chunk imports only runtime, React, shell-shared, jsx-runtime, preload-helper and handlers. `MeasureInput`
  imports only `./NumericInput` and RAC; `ManualMacroSections` imports types from core/schema and core/nutrition
  values. No layer violation.
- **3g (e2e edits).** No assertion was removed or weakened. The only changed lines are `onboarding-flow.spec.ts:126`
  and `:129` (`'176.37 lb'` → `'176.4 lb · 5 ft 10 in'`, `'80 kg'` → `'80.0 kg · 178 cm'`); that is the "test-harness
  fix", and it is stricter. `pages.test` changed `'Strength training'` to `/^Strength training/` because focus options
  now have descriptions. New chromium-only skips are on the 200%-text and chunk-failure tests. Weak spots: nit 13.
- **3h (cross-area risks).** E2E for check-in states, the body tabs (weight, measure, photos), settings wellbeing,
  progress-body and onboarding-to-targets pass (table below). I did not run a Today spec. Today imports only from
  `features/targets`; `checkin/CheckInDueCard.tsx` is unchanged, and the `lazyParts.tsx` diff does not touch
  `LowIntakeCard` (its unit tests pass, 6/6). The barrel's eager part grew by 0.60 KB.
  Numbers-light: the Q3-4-10 path hides the estimate and math in the app (the failing test is a test defect, B1);
  goal weight is hidden and nulled. Programs onboarding from /train is unchanged apart from the button styles.

## Break-and-revert tallies (step 4)

Each change reverted alone on the tip, its test run, then the tree restored and rebuilt.

| Item | Revert | Test | Broken | Restored |
|---|---|---|---|---|
| Q3-4-1 | `ProposalCards.tsx` from `01e061c` | `checkin-flow -g "Q3-4-1"` (chromium) | 1 failed (`maxCellRight 535 > cardRight 288`, 320 px 200%), 1 passed (the grep also matches Q3-4-16) | full spec PASS (step 6) |
| Q3-4-5 | `WeighInHistory.tsx` from `01e061c` | `body-weight -g Q3-4-5` (chromium) | 1 failed (`actionRight 322 > cardRight 304`, 320 px 100%) | full spec PASS (step 6) |
| Q3-4-6 | removed `getDerivedStateFromError` and `componentDidCatch` | `onboarding-flow -g Q3-4-6` (chromium) | 2 failed (element not found) | full spec PASS (step 6) |
| Q3-4-14 | `GoalStep.tsx` from `01e061c` plus a stub `isGoalWeightLowBmi` | `pages.test -t Q3-4-14` | 1 failed (no "About … a week … kcal" text) | 1 passed |

## Checks run

On `/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ui-refresh-b`, Node 26.14.0, `E2E_PORT=4959`, tree at
`d416ae8` (only my untracked temporary specs, deleted before lint).

| Check | Result |
|---|---|
| `npx prettier --check $(git diff --name-only 01e061c d416ae8)` | PASS |
| `npm run typecheck` | PASS |
| `LINT_BASE=c34b9f5… npm run lint:changed` | PASS (42 files) after deleting my temporary probe spec (it was the only error) |
| `npx vitest run --maxWorkers=2` on the 8 changed web test files plus `packages/core/src/{body,nutrition}` | **FAIL**: 1 failed, 311 passed (18 files); the failure is B1 |
| `npx vitest run … TargetsEditor.test.tsx -t "Q3-4-10"` × 4 (load 39–45) | **FAIL** 4/4 (B1) |
| `npm run check:bundle` (tip build) | PASS, 186.23 KB (13.77 KB headroom); base `01e061c` 185.63 KB |
| R1 `quietLazy.ts` swap: vitest 3 files, build, 2 E2E greps | 45/45, exit 0, 2/2, 1/1 |

E2E, one spec per run: `nice -n 10 timeout 1200 npx playwright test <spec> --project=<p> --workers=1 --retries=0
--trace=off`.

| Spec | Project | Result | Load (1 min) |
|---|---|---|---|
| `onboarding-flow` | desktop-chromium | PASS 12/12 | 39.4 |
| `checkin-flow` | desktop-chromium | PASS 12/12 | 32.6 |
| `body-weight` | desktop-chromium | PASS 22/22 | 31.9 |
| `onboarding-flow` | iphone-webkit | PASS 9, 3 skipped (chromium-only 200%-text and chunk tests) | 31.0 |
| `checkin-flow` | iphone-webkit | PASS 11, 1 skipped | 36.4 |
| `body-weight` | iphone-webkit | PASS 20, 2 skipped | 36.5 |
| `targets-editor` | desktop-chromium | PASS 13/13 | 50.1 |
| `wellbeing-wellbeing` | desktop-chromium | PASS 9/9 | 50.4 |
| `body-measure` | desktop-chromium | PASS 17/17 | 49.2 |
| `body-photos` | desktop-chromium | PASS 15/15 | 53.1 |
| `checkin-states` | desktop-chromium | PASS 12/12 | 59.0 |
| `journeys/onboarding-targets` | desktop-chromium | PASS 1/1 | 60.5 |
| `journeys/progress-body` | desktop-chromium | PASS 1/1 | 62.6 |
| `journeys/settings-wellbeing` | desktop-chromium | PASS 1/1 | 60.4 |

No timeouts, so no reruns. The temporary capture spec (both projects) passed 3/3 each; the temporary console probe
ran on the original and R1 builds. Both were deleted, as were the `test-results/` folders my runs created.

## Pictures checked

Author's set `.shots/Q3F-4/` against the Q3 before set (`q3-shots-58b48a3`):

- check-in `text200-dark` 320/390 (fixed, nit 3), `loaded-light` 390;
- onboarding-profile `text200-dark` 320 (month and year no longer clipped);
- targets `text200-dark` 320, `loaded-light` 390, `loaded-dark` 1440 (grid stacks; nit 2; m2);
- body `small-dark` 320 (weigh-in cards with Actions);
- onboarding-goal `loaded-dark` 390 and onboarding-summary `loaded-light` 390 (m1);
- onboarding-summary `empty-dark` 390 (targets-off notice);
- body-photos `empty-dark` 390 (PageHeader back link, one primary);
- settings-wellbeing `loaded-light` 390 (cards and link rows, clearly better than before).

My captures in `.shots/Q3F-4-review/` (temporary spec, both projects, not committed):

- `body__loaded-{light,dark}{,.first}__{390,1440}`: real table at 390 and 1440, Actions visible;
- `settings-wellbeing__loading-{light,dark}__{390,1440}`: skeleton (nit 5);
- `settings-wellbeing__error-{light,dark}__{390,1440}`: error card with Try again;
- `onboarding-goal__lowbmi-dark{,.full}__{390,1440}`: low-BMI message, Next disabled;
- `onboarding-profile__chunkfail-dark__{390,1440}`: error card, Back/Skip/progress kept;
- `onboarding-profile__stale-after-back-dark__{390,1440}`: M1.

## Recommended fixes before merge

1. B1: fix the two test defects, then rerun `TargetsEditor.test.tsx` in full.
2. M1: clear `chunkFailedStep` on unmount or step change, and add the E2E.
3. m1–m3 in the same round if cheap; correct the note's bundle and test figures (m4).
