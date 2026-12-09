# MM-1 review: muscle-map colours (Kav1n/mm-1-muscle-colours @ f8321cf)

Reviewer: Claude Opus worker (task task_959c4fc706b5, dispatch ctx_b864de1717f6). Base 42f749b, reviewed tip f8321cf
(bc47438 feat, 7915d47 test, f8321cf note).

**Verdict: FAIL** (0 blocking, 1 major, 1 minor, 5 nits). The build, all checks, the seven E2E runs and both
break-and-revert cases are green, and the code is sound. The branch fails on finding 1: in Dark and Dark HC the most-trained
muscles are gold rather than red, which goes against the red convention Kavin asked for. Kavin decided at 03:45: Dark runs
like Light (grey, amber, orange, red) with a bright coral red at the top step (candidate A below), and calendar workout days
go back to the app's purple (finding 2). The author's fix round covers both and findings 3-7. A re-review should check
that round.

## Findings

| # | Severity | Where | Finding | Suggested fix |
|---|---|---|---|---|
| 1 | Major | `apps/web/src/ui/tokens.css` 341-349, 443-451 (Dark), 746-754, 842-850, 938-946, 1033-1041 (Dark HC); same lines in `docs/design/tokens.css` | The Dark and Dark HC heat ramps run grey, ember red, orange, amber, gold, so the most-trained muscles are gold, while Light ends at crimson and the Dark roles use red for primary. The meaning of "red" flips on a theme switch, and in freshness mode "25% fresh or less" is gold in Dark but dark red in Light. The key mitigates it, but it contradicts the red convention Kavin asked for. | Kavin chose candidate A (2b). A relaxes the Dark/Dark HC adjacent-step minimum from 1.5 to 1.38/1.43, so the 1.5 ramp rows in `tokens.contrast.test.ts:249-252` and `contrast.mjs:493-496` need a recorded per-theme exception (or a lower threshold) in the same change. |
| 2 | Minor | `apps/web/src/features/progress/overview/CalendarCard.tsx:156` (line 167 on origin/Kav1n/q3f-3c-progress) | The streak calendar borrows `--muscle-3` / `--muscle-0`, so workout days became red (#be261a) in Light and orange (#f59322) in Dark. Red on a streak calendar reads as "flagged". Not in MM-1's file list; the author flagged it. | Add `--calendar-day-active` (= accent) and `--calendar-day-empty` (= body grey) to every theme block and swap the one line. Verified: merges cleanly with q3f-3c-progress (numbers in 2c). |
| 3 | Nit (settled after the captures) | `MuscleMap.tsx:155-225`, `muscle-map/MuscleMap.css:55-193` | The heat key and the roles legend render outside the `Suspense` boundary, but their forced-colours rules live in `MuscleMap.css`, which loads with the lazy `MuscleMapCanvas` chunk (`MuscleMapCanvas.tsx:12`). Until that chunk arrives, forced colours flatten the inline swatch fills to Canvas, so the key briefly shows empty boxes. Short-lived; no flash in normal colours, because the fills come from the global `tokens.css`. Settled as a nit: the window is the same one in which the map itself still shows its placeholder (so no wrong information is shown), and once the chunk loads the five swatches are distinct (forced-colours capture). The Volume `Legend` (`VolumeDetail.tsx:255-280`) has the same dependency. | Move the swatch forced-colours rules into a CSS file that `MuscleMap.tsx` imports eagerly (or into `tokens.css`'s forced-colours block). |
| 4 | Nit | `e2e/muscle-colours.spec.ts:327-332` | The 320 px fit check computes `swatchCount` but never asserts it, so a key with no swatches would still pass. Freshness mode (`?mode=freshness`) is not checked by the spec, although the brief lists it under Progress > Volume. | Add `swatchCount: 5` (2 for roles) to `toMatchObject`, and one freshness-mode fill check. |
| 5 | Nit | `MuscleMap.tsx:218` | Heat-key swatches are a fixed `h-[14px] w-[14px]`, so at 200% text the labels double and the swatches do not; the roles legend (`:179`, `:194`) and the Volume legend use `h-3.5 w-3.5` (rem). | Use `h-3.5 w-3.5`. |
| 6 | Nit | `tokens.css` 549-557 and the Light HC attribute block | Light HC `--muscle-0` is #c8c8c8 while Light HC `--muscle-body` is #d0d0d0, so "no sets" in heat mode and "not worked" in roles mode differ slightly in Light HC only. | Make them equal, or note why they differ. |
| 7 | Nit | `MuscleMap.tsx:179, 194, 210`, `VolumeDetail.tsx` swatch `className`, `tokens.contrast.test.ts:394`, `contrast.mjs:592` | Added code lines over 120 characters (long class strings and a test title; Prettier passes because it does not break strings). | Optional: split the class strings with a `cn()`/array join. |

Counts: 0 blocking, 1 major (1), 1 minor (2), 5 nits (3-7).

Out of scope (pre-existing at 42f749b, not counted): in Chromium's emulated forced colours, heat tier 3 (`LinkText`) and
tier 4 (`Highlight`) are both blue and differ mainly by stroke weight (`MuscleMap.css:112-122`), so they are hard to tell
apart on the map. Worth a look in a later forced-colours pass.

## Answers to 2a-2f (done)

- **2a Tokens:** all theme blocks carry `--muscle-body/primary/secondary` and `--muscle-0..4` (Light `:root` 224-232; the
  `[data-theme='light']` block at 247 only sets `color-scheme` and inherits). `cmp` of the two `tokens.css` copies:
  identical. No hex in components (swatches use `var(--muscle-*)`). `node docs/design/tools/contrast.mjs` (load 25.6):
  rc 0; the muscle rows match the note's tables (body vs card 1.54/1.54/1.59/1.51; primary vs body 3.67/5.51/3.18/4.60;
  secondary vs body 2.07/3.12/6.74/9.40; primary vs secondary 1.78/1.76/2.12/2.04 for Light/Light HC/Dark/Dark HC).
  The ramp rules (step 0 vs card 1.5, adjacent 1.5, span 3) were already encoded at 42f749b and still pass; the new test
  adds monotonic ordering. The ramp has no CVD group (as before); adjacent protan/deutan ΔE76 minimums are Light 19.2/13.5,
  Light HC 22.5/15.5, Dark 20.6/16.8, Dark HC 23.2/18.9.
- **2b Heat direction:** Major (finding 1). Pure red has relative luminance at most 0.2126, and five 1.5x steps up from a
  dark card force step 4 to L >= about 0.41, so a saturated red cannot be the brightest step with every rule at 1.5. Two
  candidates (computed with the same WCAG and Machado 2009 maths as `contrast.mjs`):

  | Candidate | Theme (card) | Ramp 0-4 | Step 0 vs card | Adjacent | Span | Adjacent CVD ΔE76 min | Rule relaxed |
  |---|---|---|---|---|---|---|---|
  | A | Dark (#171b22) | #3d3d3d #704b09 #aa4c0e #f32b24 #ff6455 | 1.59 | 1.40 1.39 1.38 1.39 | 3.73 | protan 7.4, deutan 14.0 | adjacent 1.5 -> 1.38 |
  | A | Dark HC (#11151c) | #363636 #6a4709 #a64a0d #f32b24 #ff6a5c | 1.51 | 1.45 1.43 1.44 1.44 | 4.30 | protan 7.9, deutan 15.4 | adjacent 1.5 -> 1.43 |
  | B | Dark (#171b22) | #3d3d3d #7d4c0a #a96109 #ff5447 #ff958d | 1.59 | 1.51 1.51 1.50 1.50 | 5.14 | protan 13.2, deutan 15.0 | none numeric; step 4 is salmon hsl(4,100%,78%) |
  | B | Dark HC (#11151c) | #363636 #744609 #9e5b08 #ff3c2e #ff867d | 1.51 | 1.51 1.51 1.50 1.51 | 5.15 | protan 11.0, deutan 16.2 | none numeric; step 4 is light coral hsl(4,100%,75%) |

  A keeps saturated red at the top but drops adjacency up to about 8% and protan ΔE between orange and red below 10. B
  keeps every rule; its step 3 (#ff5447) matches the Dark primary (#f25449), so "red" means the same in roles and heat, but
  step 4 may read pink. My preference was B; **Kavin chose A** (03:45), so A's numbers are the ones the fix round uses,
  with the adjacency exception noted under finding 1.
- **2c Calendar:** Minor (finding 2). Proposed `--calendar-day-active` = accent (#6046b8, #442899, #b8a6f8, #c8b8ff) and
  `--calendar-day-empty` = body grey (#d0d0d0, #c8c8c8, #3d3d3d, #363636) for Light/Light HC/Dark/Dark HC:

  | Theme | active vs card | empty vs card | active vs empty | dot (`--surface-raised`) on active |
  |---|---|---|---|---|
  | Light | 6.85 | 1.54 | 4.44 | 6.85 |
  | Light HC | 10.45 | 1.67 | 6.25 | 10.45 |
  | Dark | 8.10 | 1.59 | 5.09 | 8.10 |
  | Dark HC | 10.24 | 1.51 | 6.76 | 10.24 |

  All pass (empty >= 1.5 vs card). The dot appears only on active days. Merge check: a throwaway detached commit
  (302bea2, never pushed, its worktree removed) with the tokens in all 9 blocks of both copies plus the one-line swap;
  `git merge-tree --write-tree` against origin/Kav1n/q3f-3c-progress: clean (tree 5141835), and the merged
  `CalendarCard.tsx:167` carries the new tokens. Note the swapped line is over 100 characters, so Prettier will wrap it.
- **2d Heat key:** shows unless `showLegend={false}` (`MuscleMap.tsx:206`; only `VolumeDetail.tsx:227` opts out and renders
  its own `Legend`). `aria-hidden` is right: the routine preview pairs the map with a `<ul aria-label>` of set counts
  (`VolumePreviewPanel.tsx:98-120`), and Progress > Volume has a text legend plus the `DataTable`. Fit at 320 px with 200%
  text: passes in the spec on both engines; the author's picture shows "More sets" wrapping to its own line (cosmetic).
  No normal-colour flash. Forced colours: see finding 3 (the steady state has rules for every tier, including the Volume
  legend via `[data-testid='volume-legend']`).
- **2e Roles legend:** present in all three roles places (Exercise detail `ExerciseDetailView.tsx:218`, logger
  `WorkoutLoggerPage.tsx:1434`, finish summary `FinishSummarySheet.tsx:527`; none pass `showLegend={false}`). The logger
  panel is still desktop-only (`WorkoutLoggerPage.tsx:1554`, `hidden lg:block`); the branch does not touch `logger/`.
- **2f Spec:** covers all five places in Light and Dark (logger panel on desktop only, by design) and the 320 px fit for the
  routine preview, Volume and Exercise detail. No fixed waits (`expect.poll` and locator waits only). Gaps: finding 4.

## Break-and-revert (done; tree back at f8321cf, `git diff` empty, rebuilt)

| Break | Unit | E2E (desktop-chromium) | After restore |
|---|---|---|---|
| (a) 42f749b tokens in both `tokens.css` copies | `tokens.contrast.test.ts`: 2 failed / 6 (WCAG pairs, CVD) | `muscle-colours.spec.ts`: 2 failed / 3 (Light and Dark fills, e.g. expected rgb(197, 40, 40), received rgb(0, 0, 0)); the 320 px test passed | unit 6/6; spec 3/3 |
| (b) heat key removed from `MuscleMap.tsx` | `MuscleMap.test.tsx`: 1 failed / 5 (the heat-key test) | 320 px test: failed (key not found) | unit 5/5; spec 3/3 (on the final rebuild) |

## Commands and results

| When (UTC) | Load (1 min) | Command | Result |
|---|---|---|---|
| 03:23 | ~28 | `npm run build` | rc 0 |
| 03:24 | 25.6 | `node docs/design/tools/contrast.mjs` | rc 0, numbers as above |
| 03:28 | 36.9 | `npx prettier --check` on the changed files | clean |
| 03:28 | 36.9 | added lines over 120 characters | finding 7 |
| 03:28 | 36.9 | `npm run typecheck` | rc 0 |
| 03:29 | 35.1 | `LINT_BASE=42f749bc… npm run lint:changed` | rc 0 (6 files) |
| 03:29 | 32.1 | `npx vitest run --maxWorkers=2 src/ui/tokens.contrast.test.ts src/features/training/components src/features/progress/volume` | 15 files, 182 tests passed |
| 03:29 | 33.1 | `npm run check:bundle` | pass, 14.37 KB headroom (185.63 KB, matches the author) |
| 03:30 | 33.7 | `muscle-colours.spec.ts` desktop-chromium | 3 passed (28.5 s) |
| 03:30 | 36.4 | `muscle-colours.spec.ts` iphone-webkit | 3 passed (57.3 s) |
| 03:31 | 40.7 | `muscle-map.spec.ts` desktop-chromium | 3 passed |
| 03:31 | 40.6 | `progress-volume.spec.ts` desktop-chromium | 5 passed |
| 03:32 | 43.9 | `progress-overview.spec.ts` desktop-chromium | 10 passed |
| 03:33 | 43.1 | `theme.spec.ts` desktop-chromium | 20 passed (3.3 min) |
| 03:37 | 41.3 | `ui-refresh-training.spec.ts` iphone-webkit | 24 passed, 3 skipped (8.4 min) |
| 03:46-03:47 | 43-47 | break-and-revert runs | as tabled above |
| 03:47-03:49 | 39-42 | probe captures (iphone-webkit, then desktop-chromium) | 13 PNGs written; webkit tests ended with the screenshot CSP message |
| 04:33 | 4.9 | `npm run build` (after the restart) | rc 0 |
| 04:33 | 11.6 | probe 320 px test, iphone-webkit, once | same CSP message, explained under Pictures |

All E2E runs: `nice -n 10`, `--workers=1 --retries=0 --trace=off`, output under `/tmp/mm1r`. Lockfile unchanged.

## Pictures

- Author's side-by-sides (read only) looked at: Progress > Volume 390, freshness 390, routine preview 390 and 320 at 200%,
  calendar 390, Exercise detail 390. They match the token values and show findings 1 and 2.
- My captures (`.shots/MM-1-review/`, temporary probe spec seeded with the Q3-0 `seeded` profile), run 03:47-03:49 at
  load 39-42: all 13 files were written (volume heat, heat legend and freshness 390 light/dark; Exercise detail 390
  light/dark; calendar 390 light/dark; routine preview 320 at 200%; Volume and routine preview in forced colours at 1440).
  The two iphone-webkit probe tests ended with the console guard's "CSP console errors detected" after the screenshots.
  I reran the 320 px probe test once after the restart (04:33, load 11.6): same result, and the message is "Refused to
  apply a stylesheet because its hash, its nonce, or 'unsafe-inline' does not appear in the style-src directive". That is
  WebKit's `page.screenshot` injecting a `<style>`. It is a known problem: the Q3-0 harness sets `bypassCSP: true` on its
  WebKit project for exactly this reason (`e2e/visual/playwright.visual.config.ts:53-57` on origin/Kav1n/q3-capture-review).
  It comes from the probe, not from the app; the real specs passed on WebKit with the CSP guard on. The 320 px probe measured zero horizontal scroll and an 80 px tall key spanning x 49-271. In forced colours (steady
  state) the five heat swatches resolve to distinct system colours (Canvas with CanvasText border, Canvas with Highlight
  border, GrayText, LinkText, Highlight), so finding 3 is only about the moment before the lazy chunk loads.
- What the captures show:
  - Volume heat 390 Dark: the muscles with the most sets are amber or orange, the lightest colours on the map, while
    Light's are the darkest red (finding 1).
  - Calendar 390 Light: with the 48-workout seeded profile, the 12-week grid is mostly red squares, which reads as a wall
    of warnings (finding 2).
  - Exercise detail 390 Light and Dark: the roles legend shows red primary and amber secondary swatches that match the
    fills.
  - Freshness 390: the freshness legend is visible and uses the same ramp.
  - Routine preview 320 at 200% text: the key fits with no horizontal scroll. "More sets" wraps under the swatches, and
    the 14 px swatches stay small next to the doubled text (finding 5).
  - Forced colours 1440: the Volume legend and the built-in key both show five distinct swatches in the steady state.

## Pause and resume (VM shutdown, 2026-12-09)

- Paused at 03:49 during step 6 (pictures), after steps 1-5 were done; the partial note was pushed as ef66b25.
- Resumed at 04:33 on the restarted VM (16 vCPUs): HEAD equalled origin/Kav1n/mm-1-review (ef66b25), the 13 captures were
  still on disk, and `/tmp/mm1r` was gone. `npm run build` (load 4.9): rc 0. I reran one probe test (iphone-webkit, 320 px)
  once to recover the CSP message (see Pictures), looked at the captures, and settled finding 3 as a nit.
- Cleanup: deleted `/tmp/mm1r`, the untracked probe `e2e/_mm1r-probe.spec.ts` and `e2e/_mm1r/`, and their test output.
  The throwaway merge-check worktree was removed at 03:27. The worktree, `.shots/MM-1-review/` and all branches are kept.
