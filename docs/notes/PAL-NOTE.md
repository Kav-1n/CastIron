# PAL-NOTE (K120): Activity level description in Static Low PAL + 50% mode

## What changed for the user

On the Targets page (`/targets`), when Static mode uses **"Low PAL + 50% of logged exercise"** (`addBack50`), the core
ignores the Activity level choice and starts from Mostly seated plus 50% of logged exercise
(`packages/core/src/nutrition/exercise-energy.ts:60-65`). Previously, the Activity level field in **Your details** still
displayed `"Includes your normal daily movement and planned workouts."` in that mode.

Now, while the editor's effective mode (after `normalize` / safety guards, `finalDraft`) is `static` with
`staticExercise === 'addBack50'`, the Activity level field's description updates immediately before Save to:

> Not used while Low PAL + 50% of logged exercise is on.

Nothing else changes: the field stays enabled, keeps its selected value, position, options, option notes, save behavior,
and focus, and the description remains wired as the `radiogroup`'s accessible description (`aria-describedby`) with no
live announcement. Every other mode (Adaptive, Static with `"PAL includes exercise (default)"`, Manual, Off, or guarded
to Off for under 18) and onboarding (`/onboarding/profile`) keep `"Includes your normal daily movement and planned
workouts."`.

## Files changed

Base: `origin/Kav1n/feat-fitness-nutrition-app` (`869f8e0c`). Branch: `Kav1n/pal-note`.

| Commit | Files | What |
| --- | --- | --- |
| `2506dcc3` | `apps/web/src/features/targets/copy.ts`, `fields/ProfileFields.tsx`, `TargetsEditor.tsx` | Add `ACTIVITY_LEVEL_UNUSED_NOTE`, optional `activityDescription` prop on `ProfileFields`, pass it from `TargetsEditor` when `finalDraft.mode === 'static' && finalDraft.staticExercise === 'addBack50'` |
| `20f706bf` | `apps/web/src/features/targets/fields/ProfileFields.test.tsx`, `TargetsEditor.test.tsx` | Unit tests for `ProfileFields` with/without `activityDescription` (existing `:177` test unchanged) and `TargetsEditor` mode/method/guard transitions |
| `0c3a57cc` | `e2e/targets-editor.spec.ts` | Add `[K120]` E2E test checking accessible description and preserved choice across `addBack50` and `palIncludesExercise` |
| this commit | `docs/notes/PAL-NOTE.md` | Implementation note |

Before/after sheet (gitignored, in worktree): `.shots/PAL-NOTE-sheet/` (`index.html`, `sheet.png`, 15 PNGs in `img/`).
Captures base `869f8e0c` vs tip `0c3a57cc` at `390 x 844` on `iphone-webkit` (light before/after + dark after) and
`1440 x 900` on `desktop-chromium` (light before/after) across three rows: Static + `"Low PAL + 50% of logged
exercise"`, Static + `"PAL includes exercise (default)"`, and onboarding's profile step.

## Fail-before and pass-after

E2E case `[K120] Activity level description notes when Low PAL + 50% of logged exercise ignores it, keeping the choice`
in `e2e/targets-editor.spec.ts`:

| Project | Base `869f8e0c` (fail-before) | Tip `0c3a57cc` (pass-after) |
| --- | --- | --- |
| `desktop-chromium` | **FAIL** at `:903` (received default note instead of unused note; load `25.39`) | **PASS** (17/17 in spec; load `24.14`) |
| `iphone-webkit` | **FAIL** at `:903` (received default note instead of unused note; load `25.49`) | **PASS** (16 passed, 1 skipped; load `31.64`) |

## Commands and results

Server load remained above 12 during the concurrent full CI run (brief noted ~12:30 UTC), so all browser runs are
report-only.

| Command | Start load (1m) | Result |
| --- | --- | --- |
| `npx prettier --check` (6 changed code/test files) | `25.28` | PASS |
| `nice -n 10 npm run typecheck` | `24.93` | PASS |
| `LINT_BASE=869f8e0c nice -n 10 npm run lint:changed` | `32.62` | PASS (6 files) |
| `nice -n 10 npx vitest run .../ProfileFields.test.tsx .../TargetsEditor.test.tsx --maxWorkers=2` | `38.97` | PASS (2 files, 27/27 tests) |
| `nice -n 10 npm run build` (tip `0c3a57cc`) | `38.94` | PASS |
| `npm run check:bundle` | `~40` | PASS (`6.80 KB` headroom within 200 KB gzip budget) |
| `npm run perf:chunks` | `40.22` | PASS (50 initial JS, 274 lazy JS, 1 WASM) |
| `e2e/targets-editor.spec.ts` (`desktop-chromium`) | `24.14` | PASS (17/17) |
| `e2e/targets-editor.spec.ts` (`iphone-webkit`) | `31.64` | PASS (16 passed, 1 skipped) |
| `e2e/onboarding-flow.spec.ts` (`desktop-chromium`) | `32.36` | PASS (15/15) |
| `e2e/onboarding-flow.spec.ts` (`iphone-webkit`) | `22.42` | PASS (12 passed, 3 skipped) |
| `e2e/targets-editor.spec.ts -g "K120"` on base `869f8e0c` (`chromium / iphone`) | `25.39 / 25.49` | FAIL-BEFORE (exit 1 × 2 at `:903`) |

## Merge fit (`git merge-tree --write-tree HEAD <ref>`)

| Ref | Tip | Result |
| --- | --- | --- |
| `refs/coord/batch18` | `587fd104` | CLEAN (`7aadd155`) |
| `refs/coord/batch19` | `225e1b91` | CLEAN (`ba3b2c03`) |
| `origin/Kav1n/clock-parse` | `bfe62f82` | CLEAN (`360fe14d`) |
| `origin/Kav1n/wipe-xtab` | — | Not present on `origin` at check time |

## Open issues

- All browser runs started while host 1-minute load was `22.4`–`32.4` (during the full CI run; initial check dipped to
  `18.52` before rising again), so browser results are report-only until re-run on a quiet host or CI.
- `.shots/PAL-NOTE-sheet/` awaits Kavin's approval before merge; `origin/Kav1n/wipe-xtab` did not exist yet for the
  merge-fit check.

## Round 2 (closing review m1 and n2)

Addresses `origin/Kav1n/pal-note-review` (`PAL-NOTE-review.md` on `07fa1bf5`: PASS WITH NITS — 0 blocking, 0 major,
1 minor, 2 nits). No app code or UI changed; `.shots/PAL-NOTE-sheet/` is unchanged.

- **m1 (minor):** Added unit test `(K120) keeps the default Activity level description on the profile step` in
  `apps/web/src/features/onboarding/pages.test.tsx` (using `renderAt('/onboarding/profile')`) and one
  `toHaveAccessibleDescription` assertion inside `[ON-2] six steps…` in `e2e/onboarding-flow.spec.ts:143-145`
  (commit `49ecc962`). Both assert `"Includes your normal daily movement and planned workouts."` on
  `radiogroup "Activity level"`.
- **n2 (nit):** Every Round 1 result recorded above against `0c3a57cc` holds for `07fa1bf5` (only
  `docs/notes/PAL-NOTE.md` changed between `0c3a57cc` and `07fa1bf5`), and carries over to `49ecc962` plus this note
  commit (no app code changed).
- **n1 (nit):** Pre-existing Static option note (`ModeGoalSections.tsx:41`) went to Kavin with the sheet; unchanged.

### Mutation (c) proof

Scratch-edited `apps/web/src/features/onboarding/ProfileStep.tsx` to pass
`activityDescription="Not used while Low PAL + 50% of logged exercise is on."`, ran both new checks, then reverted
and verified `git diff -- apps/web/src/features/onboarding/ProfileStep.tsx` is empty:

- Vitest `pages.test.tsx -t "K120"` (load `26.69`): **FAIL** (`Expected: Includes your normal daily movement and
  planned workouts.`, `Received: Not used while Low PAL + 50% of logged exercise is on.`).
- E2E `onboarding-flow.spec.ts -g "six steps"` on `desktop-chromium` (load `26.06`): **FAIL** at `:145` (same
  expected vs received).

### Round 2 commands and results

| Command | Start load (1m) | Result |
| --- | --- | --- |
| Mutation (c) Vitest (`pages.test.tsx -t "K120"`) | `26.69` | FAIL (exit 1, mutant caught) |
| Mutation (c) build + E2E (`onboarding-flow.spec.ts -g "six steps"`, `desktop-chromium`) | `26.06` | FAIL at `:145` (exit 1, mutant caught) |
| `npx prettier --check` (2 changed test files) | `26.89` | PASS |
| `nice -n 10 npm run typecheck` | `26.89` | PASS |
| `LINT_BASE=869f8e0c nice -n 10 npm run lint:changed` | `37.17` | PASS (8 files) |
| `nice -n 10 npx vitest run apps/web/src/features/onboarding apps/web/src/features/targets --maxWorkers=2` | `36.45` | PASS (24 files, 262/262 tests) |
| `nice -n 10 npm run build` (`49ecc962`) | `40.96` | PASS |
| `e2e/onboarding-flow.spec.ts` (`desktop-chromium`) | `40.24` | PASS (15/15; report-only) |
| `e2e/onboarding-flow.spec.ts` (`iphone-webkit`) | `60.89` | PASS (12 passed, 3 skipped; report-only) |

### Round 2 merge fit (`git merge-tree --write-tree 49ecc962 <ref>`)

| Ref | Tip | Result |
| --- | --- | --- |
| `refs/coord/batch19` | `225e1b91` | CLEAN (`ef32e9de`) |
| `origin/Kav1n/clock-parse` | `bfe62f82` | CLEAN (`ded0755a`) |
| `origin/Kav1n/catalog-notice` | `e8d62b96` | CLEAN (`0260f888`) |
| `origin/Kav1n/wipe-xtab` | `612e39ac` | CLEAN (`d9e39165`) |
| `origin/Kav1n/test-fd9-type` | `5239d2be` | CLEAN (`609882cd`) |
| `origin/Kav1n/perf-k96c` | `46e80652` | CLEAN (`5835100f`) |
