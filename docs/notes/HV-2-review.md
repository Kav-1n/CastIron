VERDICT: PASS

# HV-2 review (rest-timer control and estimated routine duration)

Reviewer: independent worker, worktree `hv2-review`, branch `Kav1n/hv2-review`, reviewed HEAD d5d0c59 against base 1f4c559
(`git diff 1f4c559...HEAD`, commits db14b35 and d5d0c59). Contract: `docs/task-specs/HV-2.md` and
`docs/task-specs/reviews/_feature-review-common.md`.

**Counts: 0 blocker, 0 major, 2 minor, 4 nit.**

## CI statement

Full CI was **skipped** (coordinator ruling for reviews on the server); the coordinator's batch CI on the merged result is the
gate. Targeted checks run instead, all on HEAD d5d0c59:

| Check | Result |
|---|---|
| `npx prettier --check` on the changed files | pass |
| `npm run lint:changed` | no errors (13 files) |
| `npm run typecheck` | exit 0 |
| `npx vitest run apps/web/src/features/training` (whole training folder, 2 workers) | 12 files, 144 tests passed |
| `npm run build`, then `npm run check:bundle` | PASS: initial route **185.01 KB gzip, +0.00 KB** vs 185.01 KB base (headroom 14.99 KB; limit for HV-2 was +0.05 KB) |
| `git merge-tree --write-tree Kav1n/feat-fitness-nutrition-app HEAD` | clean, no conflict |
| `git merge-tree` against local `Kav1n/hv1-repeat-times` | clean (that branch has no commits beyond integration yet) |
| `e2e/training-rest-estimate.spec.ts`, desktop-chromium, 1 worker | 3/3 passed |
| same spec, iphone-webkit, 1 worker, `nice -n 10` | 3/3 passed |
| Other single-spec runs, desktop-chromium: `training-routines` 2/2, `training-logger` 5/5, `training-programs` 6/6, `training-deload` 4/4, `training-setrow-reflow` 1/1, `training-library-gyms` 5/5 | all pass, no timeouts |

Each Playwright run was a single spec file on the production build, port 4969. No coverage, no loops.

## Issues

### 1. (minor) Focus after the card-menu path returns to the card's options button, not the Rest trigger
- Where: `apps/web/src/features/training/logger/ExerciseSlotCard.tsx` (menu item "Rest timer duration" opening the control) and
  `RestPresetControl.tsx`.
- Evidence (my probe, desktop-chromium): opening the control from the card menu item puts focus on the selected item in the menu
  (good). After Escape, and after a keyboard pick, focus lands on "Barbell Bench Press options" (the card's menu button) and not on the
  Rest trigger. The direct path (Tab to the Rest trigger, Enter) returns to the trigger after choice, Escape, Custom Save and Cancel.
- Spec says: focus into the menu and back to the trigger, also when opened from the card's menu item. The focus is not lost
  (it lands on a visible, logical control), so this is minor.
- Suggested fix: open the shared menu with the Rest trigger as the anchor and restore focus to it explicitly on close when the
  open came from the card menu item.

### 2. (minor) Tests do not cover the round trip of Off (0) versus Use default (null) through Save as routine, Update routine template and programs
- Evidence: I read `logger/saveAsRoutine.ts:63`, `progression/updateRoutineTemplate.ts:50,157` and `programs/actions.ts:261`; all copy
  `restSec` as is, so 0 and null stay distinct, and the probe shows routine slot 0 starts a workout slot 0 (see probe 2). But no
  test pins this, and the spec lists it as a risk. Also not covered by the author's tests: Custom dialog, de-DE, 320 px, the
  superset note, and the estimate hiding when the last planned set is removed live in the editor.
- Suggested fix: one small unit test per copy path (slot with restSec 0 stays 0, null stays null).

### 3. (nit) `REST_CONTROL_COPY.menuAriaLabel` is dead
- Where: `RestPresetControl.tsx:216-217`, `routines/copy.ts:24`.
- React Aria's `MenuTrigger` overrides the label with `aria-labelledby` pointing at the trigger, so the menu (and its popover) is
  named "Rest 3:00, Barbell Bench Press". That name still contains the exercise name, so it is acceptable, but the copy string never
  reaches the DOM. The E2E matches `/Barbell Bench Press/` and so passes.
- Suggested fix: delete the unused string, or pass a name that is really used.

### 4. (nit) The trigger shows only the effective value
- The trigger reads "Rest 0:45" whether this is an override or the fallback; the menu marks "Use default (0:45)" as the checked item,
  so it is discoverable. In the routine editor the text "Rest 3:00" repeats "Rest" under the "Rest timer" label.

### 5. (nit) The estimate ignores `settings.training.autoStartRest`
- Rest is counted even when auto-start rest is off. Within the spec as written (rules do not mention it); mention only for a later
  decision.

### 6. (nit) On the desktop list card the estimate stays saved-only while a routine is edited in the split pane
- The editor header, the "Estimated time" panel and the detail header update live; only the neighbouring list card shows the saved
  value until save. Expected, and consistent with other card data.

Also noted, not an issue: `programs/adapt.ts:199` (substitution of a replaced slot) sets `restSec: null`, so an Off slot loses Off when
its exercise is substituted. Existing behaviour, outside the spec.

## Deliverables (spec HV-2)

| Deliverable | Status | Evidence |
|---|---|---|
| Shared rest-timer control (Off, presets, Custom 0-3600 step 15, Use default) | done | `routines/RestPresetControl.tsx`; probe 1 and 4 |
| Control on the logger exercise card, directly under the header | done | `ExerciseSlotCard.tsx`; shots at 390 and 1440 |
| Card menu item "Rest timer duration" opens the same control | done | probe 1 (old inline editor removed; focus return see issue 1) |
| Routine editor uses the control; Off stores 0, Use default stores null | done | probe 2 (editor shows "Rest off" for 0, "Use default (1:30)" for null) |
| Estimator with the coordinator's rules | done | `routines/estimate.ts`; probe 3 by hand |
| Estimate on routine card, detail header, editor panel; live in editor; hidden without planned sets | done | probe 3 and 5 |
| No extra IndexedDB reads per routine card | done | `RoutinesPage.tsx` calls `useSettings()` and `useExercisePrefsMap()` once at page level; estimate computed in memory |
| Copy in `copy.ts`, tests, E2E | done | 18 HV-2 Vitest tests, `e2e/training-rest-estimate.spec.ts` |

## Probes (built app, desktop-chromium unless stated; my own Playwright probes in the gitignored `.shots/probe/`)

1. **Logger behaviour.** Menu has 7 items, each 44 px high: Off, 1:00, 1:30, 2:00, 3:00, Custom…, Use default (m:ss). The current
   choice is `aria-checked`. With exercise preference restSec=45 the trigger reads "Rest 0:45" and the item "Use default (0:45)";
   choosing 2:00 then Use default returns to 0:45; with no preference the bench default is 3:00. A running timer kept its `endsAt`
   after a change (durationSec 90); the next completed set started a 120 s timer for 2:00. Off started no timer.
   Custom: focus lands in the input (`inputmode=decimal`), 3700 clamps to 3600, 75 then ArrowUp gives 90 (step 15), Cancel and Save
   return focus to the trigger, 75 saves as "Rest 1:15" with Custom… then checked, 3600 saves as "Rest 1:00:00". axe is clean with
   the dialog open.
2. **Round trip.** Routine slot restSec 0 shows "Rest off" with Off checked; a null slot shows "Use default (1:30)". Starting the
   workout gave slot restSec `[0, null]`; completing a set on the Off slot left the rest timer empty. Save as routine, Update
   routine template and programs: checked by reading (issue 2).
3. **Estimate by hand against the rules.** Plain routine 435 s → 5 min; superset with uneven set counts 525 s → 10 min; warm-up
   rest capped at 60 s 885 s → 15 min; slot with Off 345 s → 5 min; sets with `durationSec` 540 s → 10 min; half boundary 450 s →
   10 min; slot with no sets → no estimate on the card; 40-set routine → "about 2 h 10 min". The detail header and the "Estimated
   time" panel agree on all of them. Editor header goes live from "about 5 min" to "about 25 min" when Off becomes 3:00.
4. **Accessibility and layout.** Name includes visible text and the exercise name, 44 px targets, current choice marked,
   keyboard use works (see issue 1 for the card-menu path). de-DE (390×844): typing "90,5" into Custom saves "Rest 1:30" (the
   field snaps to the step), no error. 320 px with "Runs after round" on a non-last superset slot: scrollWidth equals clientWidth
   (320), the note is on one line, not truncated. Editor at 320, 720×450 (about 200% zoom) and 1440: no horizontal overflow; axe
   clean with the editor menu open. WebKit only through the E2E spec (3/3).
5. **Look.** Row follows `design-directions/logger.html` (accent text with timer icon, tokens only; grep for hard-coded colours in
   `RestPresetControl.tsx` and `VolumePreviewPanel.tsx` is clean). The reference puts the row after the note; HV-2 puts it directly
   under the header, as the spec says. Author's shots in `.shots/HV-2/` look right at 390 and 1440. Focus ring comes from the global
   `:focus-visible` rules (`ui/tokens.css`, `app/styles.css`).
6. **Scope.** Diff touches only allowed paths plus `training-logger.test.tsx`. HV-2 does not touch `actions.ts`, `history/` or
   `logger/WorkoutLoggerPage.tsx`.

## `training-logger.test.tsx` edit (4 lines, near line 596)

Follows from the label change: the item "Rest timer duration" now opens the shared menu, so the old inline "Save rest" button no
longer exists and the test picks `menuitemradio` "2:00". Justified.

## Seams when HV-1 merges

- HV-2 adds **no new props** to `ExerciseSlotCard` (it reuses `onUpdateSlotMeta`, `readOnly`, `workout`, `slot`), so
  `WorkoutLoggerPage.tsx` needs no change from HV-2. The `onUpdateSlotMeta` write path is a plain spread patch, so 0 survives.
- Textual conflict risk: `ExerciseSlotCard.tsx` (HV-2 adds the rest row, removes the inline editor, new imports) and
  `training-logger.test.tsx` (HV-2 edit near line 600). Whoever merges second should re-run both files' tests.
- Merge-tree against integration is clean today.

## Author's candidates

- `ui/`: none proposed, none needed.
- Core: the estimator (`routines/estimate.ts`) could later move to `packages/core` if mobile or server needs it; not needed now.
- Design deviations: none claimed; row position before the note is allowed by the spec.

## Checked and fine

- Bundle rule: +0.00 KB gzip (limit +0.05).
- F1 pitfalls checked: accessible name contains visible text (2.5.3), 44×44 targets, state exposed to assistive technology
  (`aria-checked`), focus into and out of overlays, no hard-coded colours, no horizontal overflow at 320 px and 200% zoom,
  locale-aware number entry, no extra IndexedDB reads per list card, no new props crossing into HV-1-owned files.
- 0 and null never converted into each other in the copy paths I read; `startRestTimer` clears for durationSec ≤ 0.
- The author's note matches my results.

## Unverified

- Real iPhone and VoiceOver behaviour (always unverified here); WebKit only via the E2E spec.
- Save as routine, Update routine template and programs: by code reading only (issue 2).
- Full CI and full E2E were not run (server rules); the coordinator's batch CI is the gate.
