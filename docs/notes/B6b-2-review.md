VERDICT: FIX NEEDED

# B6b-2 review (readiness, deloads, routine template update, share card)

Reviewer: independent (worker task_e500c8a4896f). Branch `Kav1n/b6b2-review`, fast-forwarded to author tip `5dc4515`.
Reviewed: `git diff bbb69cb...52bab67` (B6b-2's own work) first, then `git show --remerge-diff 9834b89` (6 lines, i.e. a clean merge with
nothing hand-resolved) and `5dc4515`, then `git diff 1f8c77d...HEAD` (26 files, +5885/−93) against B6b-1's fix round 1.

**Full CI: skipped (coordinator ruling 2026-12-08 01:40 UTC; the author's gate, heavy.sh ticket 52, runs on the merged HEAD `5dc4515` and had not
finished when I wrote this).** Instead I ran, outside the queue, on `5dc4515`:

| Check | Result |
|---|---|
| `npm run lint:changed` (59 files) | pass |
| `npm run typecheck` | pass |
| `vitest run apps/web/src/features/training apps/web/src/features/settings` | 117/117 pass |
| `npm run data:ensure`, `npm run build`, `npm run check:bundle` | pass, **194.96 KB** gzip |
| `e2e/training-deload.spec.ts` desktop-chromium | 4/4 |
| `e2e/training-deload.spec.ts` iphone-webkit | 4/4 (also verifies K24 is gone after the fast-forward) |
| `e2e/training-share.spec.ts` desktop-chromium and iphone-webkit | 1/1 each |
| `e2e/training-programs.spec.ts` desktop-chromium (B6b-1 paths after the merge) | 6/6 |

Not run by me: desktop-webkit, the full suite, coverage, real iPhone (**unverified**).

## Why FIX NEEDED

Two spec/behaviour gaps (issues 1 and 2) that the author's tests do not cover. Neither is a data-loss or security problem and both fixes are small.

## Issues (most severe first)

1. **[major] The readiness prompt is skipped on five start paths when `readinessPrompt` is on.** Spec §1: "When `readinessPrompt` is `true`,
   starting a workout opens a lightweight prompt". The prompt exists only in `TrainingTodayCard`, `HubUpNextSection`,
   `HubDesktopRoutinesSection` (`TrainHubProgramSections.tsx`) and the deload banner. These starts never prompt and always write `readiness: null`:
   - `routines/RoutinesPage.tsx:134` (`startWorkoutFromRoutine({ routine })`)
   - `routines/RoutineDetailPage.tsx:62`
   - `hub/TrainHubPage.tsx:233` (`handleStartEmpty`)
   - `history/HistoryPage.tsx:165` (`startEmptyWorkout()`)
   - the quick action `training.startWorkout` (`features/training/index.ts:47`, `startOrResumeScheduledWorkout()`)

   Evidence: `grep -rn ReadinessPromptSheet apps/web/src` finds no use outside the three files above. The note does not list this as an open issue, and no
   test turns the setting on and starts from the Routines page. Mobile users mostly start from Routines or the quick action, so the setting looks flaky.
   Fix: put the prompt in one shared helper or hook (the three components already duplicate the state machine) and use it on every user-initiated start
   path; add an integration test for the Routines page start with the setting on.

2. **[major] The deload banner comes straight back after the user has done the deload.** `buildFatigueSessions` (`deload.ts:80-89`) keeps every
   completed workout in the 14-day window, including `isDeload` ones, and nothing resets the signals when a deload is completed. In the E2E scenario
   (2 declining lifts plus 3 low-readiness sessions), `Start deload` then finishing the deload leaves all five sessions in the window, so the banner shows
   again the next day. The deload session itself (about −10% load, same reps, so a lower e1RM) can also add to `decliningLifts`. Only the scheduled path
   resets (`computeWeeksSinceDeload`, `deload.ts:200-227`). This matches the spec literally (dismissal is only the 7-day snooze), so it is a design gap,
   not a spec deviation. Evidence is by code reading plus the core `deloadSignals` implementation (`progression.ts:283-340`); I did not run a probe.
   Fix: build fatigue sessions only from workouts after the latest completed `isDeload` workout and exclude `isDeload` sessions from `lifts`; add a test
   for "banner is hidden the day after a completed deload".

3. **[minor] "Update routine template" is offered after a deload workout.** `FinishSummarySheet.tsx` (button at ~line 547) never checks
   `workout.isDeload`, so one tap writes the halved set counts and −10% loads into the routine. Undo exists, which limits the harm. Fix: hide the button,
   or confirm, when `workout.isDeload`.

4. **[minor] Today rollover.** `useDeloadBannerState` computes `today` per render and is not reactive to midnight; a tab left open past midnight shows a
   stale banner state until the next render. (Same class as other Today surfaces; **unverified** in a browser.)

5. **[nit] Grammar.** `formatDeloadBannerMessage` (`progression/copy.ts:399-400`) prints "every 1 weeks" when the schedule is 1 week. Use a plural helper.

6. **[nit] Hard-coded copy.** ` · Readiness ${n}/5` in `WorkoutLoggerPage.tsx:1245` is not in `progression/copy.ts`.

7. **[nit] Duplicated error literal (the coordinator's question about B6b-1 strings).** 5dc4515 adds two more inline `'Could not start workout.'`
   fallbacks (`TrainHubProgramSections.tsx:202`, `TrainingTodayCard.tsx:311`). The same literal now appears about 15 times under `features/training/`
   (B6b-2: `TrainHubProgramSections`, `TrainingTodayCard`, `DeloadBanner` "Could not start deload workout."; B6b-1: `RoutinesPage`, `RoutineDetailPage`,
   `index.ts`). B6b-1's fix round 2 moves its strings into `progression/copy.ts`; after that merge these should use the shared constants.

8. **[nit, unverified] iOS Web Share needs transient user activation.** `deliverShareCard` calls `navigator.share` after awaited IndexedDB reads and
   canvas encoding. If Safari rejects with `NotAllowedError`, the code falls back to download (only `AbortError` is treated as cancelled), so the user
   still gets the image. Real-device behaviour is **unverified**.

## Missing deliverables

None. All four capabilities, the settings `Switch`, copy, unit/integration/E2E tests and the hand-off note exist. The note's "Full CI gate" section is
still "pending ticket 52", so I cannot judge the final gate or coverage numbers.

## Views on the author's ui/ candidate, core proposal and design deviations

- **`Sheet` `<Dialog>` needs `min-h-0` (`apps/web/src/ui/Dialog.tsx`).** Agree; `FinishSummarySheet` works around it locally with
  `max-h-[calc(90dvh-11rem)]`. An acceptable follow-up in its own `ui/` task, not a blocker.
- **Decision 4 (engine strips trailing `isDeload` exposures before core `progression()`).** Agree. It is the right place to guarantee "Deloads never
  advance"; it is tested ("never lets a completed deload workout advance…") and the 5/3/1 and GZCLP advance functions skip `isDeload` as well.
- **Decision 8 / K35 (schemeState whole-record merge on dismissal).** Accepted as K35. The code spreads all existing `schemeState` keys, so no other key
  is lost.
- No core change was proposed; none needed.

## Checked and fine

- **Bundle:** initial route **194.96 KB** gzip (B6b-1 at `1f8c77d`: 194.90 KB, +0.06 KB; pre-merge baseline `bbb69cb` 190.42 KB → author's 190.46 KB,
  +0.04 KB; cap +1.0 KB). The deload banner, readiness sheet and share code are separate lazy chunks (`DeloadBanner-*.js`, `ReadinessPromptSheet-*.js`,
  strings in `copy-*.js`) and are not in the `check:bundle` initial list or `index.html`. The share renderer never appears in the initial route.
  Modulepreload growth was not measured separately.
- **Merge paths (B6b-1 fix round 1):** `resolveUpNext(..., completedWorkouts)` is passed by the deload banner after 5dc4515; `handleFinish` ordering,
  exercise-based 5/3/1 and GZCLP tiers, `StartRoutineSheet` `onError` and TM units merged without conflicts; the programs E2E (6/6) passes and the deload
  E2E still shows `isDeload` workouts and the template update working. The merge itself contains no hand-resolved hunks.
- **Readiness prompt:** the sheet is lazy; Esc cancels the start (no workout written), focus returns to the opener; Skip stores `null`; 1–5 stored;
  2 taps when on, 1 tap when off (E2E, desktop-chromium and iphone-webkit, targets ≥44 px, axe clean).
- **Deload logic:** one lift per `exerciseId` per workout; `daysAgo` 0..13; rpe falls back to `10−rir`; `computeWeeksSinceDeload` is floor(diff/7), never
  NaN; snooze `addDays(today, 7)` and with no program it lives only in module memory; `applyDeloadToSlotTarget` keeps warm-ups, −10% load, unloaded
  slots RIR+3 capped at 10. Copy shipped: scheduled "Deload week due — your program plans one every {N} weeks…", fatigue "Deload suggested — {signals}
  over the last 2 weeks…".
- **"Deloads never advance" (focus item 8):** confirmed in `engine.ts` (trailing deload exposures dropped) and in the 5/3/1 and GZCLP advance code.
  The banner does return after a completed deload (issue 2).
- **Routine template update:** eligibility excludes deleted, archived and read-only routines; k-th progression matching counts skipped slots; new slots
  get `{rule:'double', increment:null}`; gym-adapt kept slots are left out of the matching; K17 guards via `validateRoutineSizeGuard`
  (guard code read; the 31-slot and 21-set limits are by reading only, I did not run a probe); Undo restores the previous record; no network.
- **Share card:** 1080×1350, font `600 48px system-ui, …`, colours from CSS tokens (all exist in `tokens.css`, with fallbacks), `fillText` with "…"
  truncation, at most 8 exercises plus "+N more", `BW × n` / `BW +x × n` / `BW −x × n` for bodyweight (never body weight); notes, body weight, kcal and
  readiness are excluded. Cancelled share (`AbortError`) is quiet: no toast, no download. Fallback downloads `castiron-workout-<day>.png` and revokes
  the object URL. No new dependency. Core `LoadType` has no 'assisted' type, so the card cannot show an assisted lift as a positive load.
- **F1 pitfalls checked:** no hard-coded colours in `share/`; no `localStorage` use for the snooze; focus restore on the readiness sheet; keyboard flow
  in E2E; no network call added; Numbers-light share test exists in the integration suite (listed by name, not re-read); no new dependency. Scope: every changed file outside the new `progression/` and `share/` folders is listed in the author's note.
- **K30 / K24:** K24 (shell.spec.ts:92/:133) not triggered after the fast-forward; K30 not relevant to the specs I ran.

## Unverified

Real iPhone share sheet and download; desktop-webkit E2E; the share card at 390×844 on a real device; midnight rollover (issue 4); de-DE decimals on
the card (only reviewed in code, formatters are locale-aware); the author's full gate and coverage.

## Which of my findings 5dc4515 changes

None of issues 1–6 are changed by 5dc4515. It fixes the `resolveUpNext` argument in the deload banner (good) and adds toasts that duplicate the
inline error literal (issue 7).

## Re-review 1

VERDICT: PASS

Reviewed `Kav1n/b6b2-readiness` at `e2d16cf` (fix round 1 plus the B6b-1 round 2 merge `9444433`), merged into this branch as `7e59230`. All eight of my earlier findings are fixed or accepted as a polish item. No blocker, major or minor issue is open. There are four nits (issues 9–12), none of which blocks the merge.

### Checks run (this worktree, single runs, no `heavy.sh`, no full CI)

| Check | Result |
|---|---|
| `prettier --check` on the changed ts/tsx (5dc4515..HEAD) | exit 0 |
| `npm run lint:changed` (32 files) | exit 0 |
| `npm run typecheck` (web, core, data, node, sw) | exit 0 |
| Vitest on `features/training`, `features/settings`, `features/onboarding` (`--maxWorkers=2`) | 14 files, 184/184 tests pass (same as the author) |
| `data:ensure`, `npm run build` | exit 0 |
| `npm run check:bundle` | PASS, initial route 195.04 KB gzip, 4.96 KB headroom under 200 KB, so within the 195.09 KB cap (integration is 184.94 KB). `bundle.log` lists no `programs/actions`, `progression/*` or `useReadinessStart` chunk in the initial route |
| E2E `training-deload` desktop-chromium | 4/4 |
| E2E `training-deload` iphone-webkit (`nice -n 10`, `--workers=1`) | 4/4 |
| E2E `training-programs`, `training-routines`, `training-logger` desktop-chromium | 6/6, 2/2, 5/5 |
| My own browser probes (temporary spec, deleted before commit; desktop-chromium) | 4/4, see below |
| `git merge-tree --write-tree Kav1n/feat-fitness-nutrition-app HEAD` (`17c08bc`) | clean, no conflict lines (tree `22e96dfe…`) |

Not run: desktop-webkit, real iPhone, the full CI (the coordinator runs ticket 52's gate).

### My probes (temporary Playwright spec, readiness on, seeded program plus routine)

- **P1, issue 1:**
  - `/train?start=1` opens "How ready do you feel?" and the URL is cleared to `/train` at once.
  - Esc closes the prompt and writes no workout.
  - A reload and `goBack` do not reopen the prompt.
  - "Start empty workout" on the hub opens the prompt; choosing 2 gives one active workout with `readiness: 2` and the badge "Readiness 2/5".
- **P1b, issue 1:**
  - The routine detail Start opens the prompt.
  - Skip gives one active workout with `readiness: null` and no badge.
- **P2, issue 2:**
  - The fatigue seed plus a completed `isDeload` workout today hides the banner.
  - The control (the author's seed without that workout) still shows it; this is covered by `training-deload.spec.ts` test 2, which passes.
- **P3, issue 9:**
  - Start from the up-next entry with rating 4, then double-click Finish.
  - Result: 1 workout, `completed`, `rotationCursor` 0 → 1 exactly once, readiness badge shown.

### Issues 1–8 from my first review

| # | Sev | Status | Evidence |
|---|---|---|---|
| 1 | major | FIXED | One hook, `progression/useReadinessStart.tsx`. It is used by RoutinesPage (:68), RoutineDetailPage (:51), TrainHubPage (:231), HistoryPage (:54), TrainingTodayCard (:63), TrainHubProgramSections (:75, :351) and DeloadBanner (:41). A grep of `startEmptyWorkout(`, `startWorkoutFromRoutine(` and `startOrResumeScheduledWorkout(` finds no un-prompted user start (StartRoutineSheet gets `readiness` from its callers). Setting off calls `onStart(null)` at once and does not load the lazy sheet. `onOpenChange(false)` clears `pending` without starting. A resume never prompts (`programs/actions.ts` returns `started` before `needsReadiness`). The quick action in `features/training/index.ts` navigates to `/train?start=1` with its code in dynamic imports, and the initial chunk stays flat (bundle above). The intent is consumed in `HubUpNextSection` (`TrainHubProgramSections.tsx` :78, :128–131): the `navigate(replace)` clears the URL first, and `consumedStartIntentRef` guards strict mode and resets when `start` is falsy. Probes P1 and P1b plus the new Vitest and E2E tests confirm it |
| 2 | major | FIXED | `deload.ts` `buildFatigueSessions` (:87–103) takes the latest completed `isDeload` workout (day, startedAt, id), excludes `isDeload` workouts and anything at or before it, then applies the 14-day window. The scheduled path (`computeWeeksSinceDeload`) is unchanged and its reset is tested. `deload.test.ts` covers the hidden banner the day after a deload. Probe P2 passes, and the control still shows the banner |
| 3 | minor | FIXED | `FinishSummarySheet.tsx`: `canShowUpdateRoutine = !workout.isDeload && isRoutineUpdatable(linkedRoutine)`. A test exists in `b6b2-integration.test.tsx` |
| 4 | minor | ACCEPTED (polish item, no code, per ruling) | The note's Follow-ups lists making `useDeloadBannerState`'s `today` reactive to midnight, alongside the other Today surfaces. Not run in a browser |
| 5 | nit | FIXED | `copy.ts` `formatDeloadBannerMessage`: "every week" for 1, "every N weeks" otherwise. Singular and plural unit test in `deload.test.ts` |
| 6 | nit | FIXED | `READINESS_COPY.loggerBadge` (`copy.ts` :354), used in `WorkoutLoggerPage.tsx`. The badge renders ("Readiness 2/5", "Readiness 4/5") in the probes and E2E |
| 7 | nit | FIXED | `PROGRAM_COPY.couldNotStartWorkout` (:319), `couldNotSkipDay` (:318), `programProgressUpdateFailed` (:314) and `DELOAD_COPY.startDeloadError` (:363) are the only places the strings exist. A grep of `features` excluding tests finds no inline copy. The note's "Copy for content.md" list (lines 95–96) matches |
| 8 | nit | FIXED (real iPhone unverified) | `ShareSummaryButton.tsx` pre-renders the PNG on mount (`preparedRef`, :109–144). On tap, `preparedRef.current ?? await preparePromiseRef.current ?? await buildPreparedCard()` (:151), so with a ready blob nothing is awaited before `navigator.share`. A failed pre-render falls back to building on tap, and an error shows a toast. A Vitest test checks one `toBlob` call and one `share` call. The note's Follow-ups lists the real-iPhone check (share sheet with the pre-rendered PNG, the `NotAllowedError` fallback, the card at 390×844) |

### B6b-1 merge check (`9444433`)

`git show --remerge-diff 9444433` shows three conflicts, all single import lines (WorkoutLoggerPage, RoutinesPage, RoutineDetailPage), resolved by keeping both sides. In `WorkoutLoggerPage.tsx` the B6b-1 pieces survive next to B6b-2's:
- the `finishingWorkoutIdRef` guard (:206, :581–589) and `isDisabled={finishing}` on Finish (:1298);
- `finishActiveWorkout` (idempotent rw transaction returning `finishedNow`), with the advance only when `result.finishedNow` (:598);
- the "Finish other" path with advance (:884–905);
- the `PROGRAM_COPY.programProgressUpdateFailed` toasts (:604, :894);
- `LoggerDeloadBanner` (:824), the readiness badge (:1275) and `ShareSummaryButton` (:1307).

Probe P3 confirms one completion and one cursor advance on a double click. `b6b1-integration.test.tsx` (17) and `b6b1-unit.test.ts` (18) pass. No B6b-2 toast duplicates a B6b-1 string any more.

### New issues

| # | Sev | Where | What and evidence | Suggested fix |
|---|---|---|---|---|
| 9 | nit | `docs/notes/B6b-2.md:116` | "`TrainHubPage.tsx` was not modified" is stale: fix round 1 changed it (`handleStartEmpty` through `useReadinessStart`, :231–247) | Edit the line |
| 10 | nit | `progression/deload.ts:68–80` | The `buildFatigueSessions` JSDoc now sits above `compareWorkoutOrder`, and the exported function has none | Move the block to :87 and give the helper a one-line comment |
| 11 | nit | tests | No Vitest test for: the `?start=1` back, reload or strict-mode re-fire; readiness on RoutineDetailPage, the hub empty start or the DeloadBanner's own start. My probes P1 and P1b cover the first three and RoutineDetail and hub empty start by hand; the deload-banner readiness start is not covered by anything | Add a small test for the `?start=1` clearing, and one for the deload banner with the setting on |
| 12 | nit | `ShareSummaryButton.tsx:109–144` | The pre-render runs on every mount of the completed-workout view, calls `computePrCountOnDemand` (`listAll` workouts and sets) when `prCount` is undefined, and re-renders the canvas whenever `workout` or `sets` change identity (live queries). Not a correctness problem and not measured | Optional: key the effect on stable ids and `updatedAt`, or skip it until the sheet is visible |

### Not verified

Real iPhone share behaviour (issue 8), the midnight rollover (issue 4, a polish item), desktop-webkit, and the full CI. Ticket 52 (heavy.sh) is the coordinator's gate.
