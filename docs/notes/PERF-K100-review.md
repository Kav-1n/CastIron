# PERF-K100 review

- Reviewer: claude-opus (Orca worker), 2026-12-10, task `task_06e02a733f0e`.
- Reviewed: `Kav1n/perf-k100` at `98a439b` against base `892636f` (`git diff 892636f..98a439b`, 15 files).
- Integration moved to `be343c4` / `b1f63cdb` since 892636f with docs-only changes; app code is identical.
- Author note: `docs/notes/PERF-K100.md`. This review writes only this note; `git diff HEAD` was empty after
  every temporary break edit.

## Verdict

- **PASS WITH FIXES** — blocking 0, major 1, minor 5, nit 6.
- The K100 goal is met and verified: Today's initial JS went from 49 chunks to 11, the static chain under
  `today-cards` is 3 deep, `ActiveWorkoutSlot`'s closure fell from 43.4 KB to 0.74 KB, and the guard catches
  4 of 5 regressions I injected.
- The one major finding is a resilience regression the split introduced: a failed `ReadinessBridge` chunk now
  replaces the whole Training card at load, bypassing the Q3-3-11 readiness fallback. Fix before merge (small).
- Minors can land in a follow-up: whole-card failure for the water dialog chunk, a raw import-error toast, a
  swallowed tap on WebKit after a cold double tap, one regression the guard misses, and loose guard caps.

## Findings

### MAJOR

- **M1 — `ReadinessBridge` chunk failure takes down the whole Training card at load.**
  - Where: `apps/web/src/features/training/today/TrainingTodayCard.tsx:35` (`LazyReadinessBridge`) and
    `:139-148` (the `readinessBridge` `<Suspense fallback={null}>` with no error boundary).
  - The bridge mounts at render whenever `readinessEnabled` is true, so a failed chunk throws into the card's
    host `ChunkCardBoundary`, before any tap.
  - Evidence (throwaway probe, tip fixture build, Chromium and WebKit, readiness on, `ReadinessBridge-*.js`
    aborted): `/today` shows "Couldn't load this card … Try again" in place of the Training card; 0 Start
    buttons. On 892636f the bridge code was part of the card chunk, so this failure mode did not exist.
  - The Q3-3-11 fallback still works when only `ReadinessPromptSheet` fails ("Couldn't load the check-in. Try
    again / Start without check-in"), but it is never reached when the bridge itself fails.
  - Fix: wrap the bridge in its own widget boundary, as `features/training/hosts.tsx:135-139` does for
    `GymSwitcher` (`ChunkCardBoundary silent` or a null fallback), and let Start fall back to "start without
    check-in" when the bridge is missing. Alternative: keep `useReadinessStart` in the card and lazy-load only the
    sheet. Add a unit or E2E case that aborts the bridge chunk.

### MINOR

- **m1 — `WaterCustomDialog` chunk failure replaces the whole Water card, presets included.**
  - Where: `apps/web/src/features/nutrition/diary/WaterPanel.tsx:19` and `:201-218` (Suspense, no boundary).
  - Evidence (probe, both engines, chunk aborted, tap "Custom amount"): the Water heading and the working preset
    buttons are replaced by the card error. Base had the dialog in the card chunk.
  - Fix: same widget boundary around the lazy dialog with a small inline message ("Couldn't open custom amount.
    Try again"), so the presets keep working. Same pattern for `LazyStartRoutineSheet`
    (`TrainingTodayCard.tsx:334-355`).
- **m2 — raw technical toast when a click-time import fails.**
  - Where: `TrainingTodayCard.tsx:243-247`, `:282-286` and `:378-381` show `err.message` for any `Error`.
  - Evidence (probe, `actions-*.js` aborted, tap "Start empty"): toast "Failed to fetch dynamically imported
    module: http://localhost:4971/assets/actions-ClA1XcmN.js"; WebKit: "Importing a module script failed.".
  - Fix: detect chunk-load errors (the regex in `apps/web/src/app/routeChunkGuard.ts:5` already matches them) and
    show `PROGRAM_COPY.couldNotStartWorkout` or the shared chunk-failed copy; keep `err.message` for domain errors.
- **m3 — WebKit swallows the first tap after a cold double tap on "Custom amount".**
  - Where: `WaterPanel.tsx:157-167` (`isPending` + `isDisabled` toggled while a press is in flight).
  - Evidence (probe `cold open, second=…`, chunk held, second tap while pending, release, Escape, then 3 taps):
    WebKit `second=force-click` and `second=tap` give `NO,open,open`; `second=none` gives `open,open,open`;
    Chromium gives `open,open,open` for all 3 variants. Button state after: not disabled, no `data-pressed`.
    Warm path (no hold) reopens 3/3 on both engines, tip and base.
  - Impact: on iPhone a user who double taps during the cold chunk load must tap twice to reopen later. Not a
    dead button: the second tap recovers.
  - Fix: keep the button enabled and ignore presses through the ref guard (already present at `:160`) instead of
    `isDisabled={customOpening}`, or keep `isPending` only (React Aria keeps pending buttons focusable and ignores
    presses without toggling `disabled`). Re-run the probe on WebKit.
- **m4 — the guard misses a dynamic hop before `today-cards`.**
  - Where: `scripts/perf/route-chunks.ts:286-335` (`checkTodayCardChunkGraph`) measures only the static graph
    below `today-cards`.
  - Evidence (break b3: `TodayCardEntry` back through the `lazyPages` hop): `perf:chunks` rc 0. That is the exact
    pattern K100 removed (one extra dynamic round trip before any card can paint).
  - Fix: assert that `today-cards` is a direct dynamic import of an initial chunk (dynamic depth 1 from the
    entry), and add a fixture test for the hop.
- **m5 — guard caps are loose against the measured values.**
  - Where: `route-chunks.ts:25` depth 4 (actual 3), `:28` lazy 8 (actual 5), `:31` initial 16 (actual 11),
    `:135-152` `ActiveWorkoutSlot` 45 KiB (actual 0.74 KB).
  - Impact: `ActiveWorkoutSlot` could grow 60x, or 5 initial chunks could come back, without a failure.
  - Fix: cap `ActiveWorkoutSlot` near 2 KB and set the counts to actual + 1 or 2, as the batch 17 caps did.

### NIT

- **n1 — `onReady` effect runs on every `WaterPanel` render.** `WaterCustomDialog.tsx:38-40` depends on
  `onReady`, and `WaterPanel.tsx:83-87` creates `handleCustomReady` each render. Harmless (setState bails out);
  fix with `useCallback` or an empty dependency list plus a ref.
- **n2 — SyncBadge closures are 5–12 B above batch 17** (SyncBadge 2,551 vs 2,546 B; Sidebar 2,967 vs 2,955;
  Today 2,998 vs 2,987), and the note gives them in KiB (2.49/2.90/2.93) while the batch 17 limits are in KB.
- **n3 — note "Files changed" omits 5 files:** `WaterPanel.test.tsx`, `gyms.test.tsx`,
  `TrainingTodayCard.test.tsx`, `ActiveWorkoutSlot.tsx`, `package.json`.
- **n4 — stale note lines:** "Open issues" (~171) says `test:scripts` globs only `scripts/*.test.ts` (the fix
  round added `scripts/perf/*.test.ts`); line 154 says `9/9` (now 13 route-chunks tests); lines 83-87 do not say
  dynamic hops are unmeasured.
- **n5 — note format:** table lines over 120 chars (~37-47, 193-198, 242-249); the `ui-refresh-today` WebKit run at
  load 23.92 (line 330) is above 12 but not marked report-only.
- **n6 — screenshots cover only water** (`.shots/perf-k100/water-{before,pending}-{390,1440}.png`); none show the
  Start / Skip day / Start empty busy states (I checked those states with a probe instead).

### Info (no action required)

- Idle warm-ups fetch up to 21 extra chunks, 68,686 B gzip, after the cards paint (water 8 / 45,651 B; scheduled
  start 15 / 59,847 B; readiness 8 / 42,236 B). On Safari `runWhenIdle` falls back to `setTimeout` 50 ms, and each
  card gates on its own data, not on every card having painted.
  Measured cost on the full build: +126 ms (about 1%) to the catalog download, no harm to `allCards`.
- `WaterPanel` is also on `/food/$day`, so the water warm-up runs there too; acceptable (same button).
- Other routes pay for the shared `today-shared` chunk: author's report-only table shows `/more` JS
  256.3→317.4 KB and `/settings` 255.4→313.4 KB while `h1` improved 39–56%. Worth a later look, not a blocker.

## What was verified

- Scope: all 15 changed files are in scope; lockfile unchanged; `package.json` diff is exactly 2 lines
  (`test:scripts` adds `scripts/perf/*.test.ts`; `ci` adds `npm run perf:chunks`).
- Behaviour equivalence:
  - `ActiveWorkoutSlot` `useLiveQuery(() => getMeta(getDb(),'restTimer'),[])` equals `useMeta('restTimer')`.
  - `hasMultipleGyms ? <GymSwitcher/>` equals before (GymSwitcher returns null below 2 gyms), and it now
    comes from `../hosts` with its own boundary.
  - `TodayCard.test.tsx` only retargets its mock from `./lazyPages` to `./TodayCard` (follows the code).
  - Double-tap guards (refs + `isPending`) on Custom amount, Start, Skip day and Start empty.

## Commands and results

- Env per session: `source ~/.nvm/nvm.sh && nvm use 26; export CI=` plus a distinct `E2E_PORT`.
- Builds (fixture data): base 892636f `npm run build` rc 0; tip rc 0 (loads 20-30, build only).
- Full catalog: `npm run data:build` rc 0 (11 min, load 24.0 at start), `npm run build` rc 0,
  `apps/web/dist/data/manifest.json` `"source": "full"`.
- `npm run perf:chunks` (tip, fixture) rc 0, load 27.9; (tip, full) rc 0, load 21.8. Both: initial 11/16, lazy
  reachable 5/8, depth 3/4, static importers 0, cycles 0; deepest `today-cards → today-shared → schema-zod`;
  widgets ActiveWorkoutSlot 0.74/45.00 KB, SyncBadge 2.50/3.00, Sidebar 2.90/3.50, Today 2.93/3.50.
- Initial JS (from `dist/index.html` + static imports): base 49 chunks / 197,440 B gzip; tip 11 / 188,034 B.
- `npm run check:bundle`: tip PASS, 15.86 KB headroom; base (rebuilt) PASS, 6.80 KB headroom (+9.06 KB).
- `npm run test:scripts` rc 0: 45/45 tests in 16 suites (includes the 13 route-chunks tests).
- `npm run typecheck` rc 0 (41 s, load 23.8).
- `LINT_BASE=892636f npm run lint:changed` rc 0 (13 files).
- `npx prettier --check <15 changed files>` rc 0. Added lines over 120 chars: 1 (`package.json` `ci`, JSON).
- Vitest `--maxWorkers=2` on `nutrition/diary`, `nutrition/today`, `progress/TodayCard*`, `training/today`,
  `training/gyms.test.tsx`, `training/components`: rc 0, 22 files, 221 tests, load 22→27.
- Single E2E specs on the tip fixture build, `nice -n 10 --workers=1 --retries=0 --trace=off`, `dbus-run-session`
  (all loaded, so pass/fail only; per-test counts were cut by my `tail`, rc 0 with `--retries=0` means no failure):
  - `ui-refresh-today` Chromium rc 0 (load 31.2→22.9); WebKit (`iphone-webkit`) rc 0 (22.9→27.2).
  - `nutrition-today` Chromium rc 0 (27.2→24.5); WebKit rc 0 (24.5→27.2).
  - `chunk-recover` Chromium rc 0 (27.2→27.4); `chunk-unload` Chromium rc 0 (27.4→30.2).
  - `db-sw` Chromium rc 0 (30.2→30.0); `about-diagnostics` Chromium rc 0 (30.0→34.2).
  - `shell.spec.ts -g "SyncBadge"` Chromium rc 0 (34.2→34.1).
- Throwaway probes (in a detached `/tmp` worktree, deleted after the review):
  - `k100-probe` (busy states, focus return, double tap, failure behaviour): Chromium all pass (load 24.2→30.5);
    WebKit behaviour probes printed results, then failed only on the console guard ("CSP console errors"),
    which my aborted chunks trigger by design.
  - `k100-reopen` (warm open, Escape/Cancel, reopen ×3): tip 4/4 (load 31.7), base 4/4 (load 39.1).
  - `k100-cold-reopen` (3 variants × 2 engines): 6/6 ran, results in m3 (load 41.0→33.7).
- Break checks (each reverted; `git diff HEAD` empty after each; loads 30.9–32.5), `npm run build && perf:chunks`:
  - b1 `ActiveWorkoutSlot` back to `useMeta`: rc 1 (forbidden today-shared/schema-zod; closure 115.28 KB > 45).
  - b2 `NutritionCard` merged into the `today-cards` group: rc 1 ("Missing E2E-referenced asset NutritionCard").
  - b3 `TodayCardEntry` back through the `lazyPages` hop: **rc 0, not caught** (m4).
  - b4 `MoreHub` statically imports `WaterCard`: rc 1 ("today-cards statically imported by MoreHub").
  - b5 `db-open` group disabled: rc 1 (initial 17 > 16).
- Merge fit: `git merge-tree` of 98a439b is clean with `origin/Kav1n/perf-k99` (7c5ece8d), `test-races`
  (5c0a533b), `perf-harness` (1f306c1c) and integration b1f63cdb. Throwaway merge with perf-k99 (not pushed):
  build rc 0, `check:bundle` PASS (15.79 KB headroom), `perf:chunks` rc 0 with the same numbers, one
  `catalog.worker-*.js` with no imports.
- Full-catalog perf, one `scripts/heavy.sh` ticket under `dbus-run-session`, slot at 03:26 UTC, load 28.6 at start,
  so **report-only** (the server never came under 12 tonight):
  - `E2E_PORT=4959 npm run perf:today-cards -- --project=desktop-chromium` rc 0 (3 runs/case, load 28.6→26.2):
    A-cold FCP 3,716 ms, `h1` 3,702.6, `firstCard` 5,498.1, `allCards` 6,061.8; B-cold FCP 2,912, `h1` 2,900.7,
    `firstCard` 4,683.5, `allCards` 4,757.4. The author's counted values (A 5,476.6 / 5,731.5, B 4,724.5 / 4,797.0)
    are within load noise; the 18-19 s `allCards` of 892636f is clearly gone.
  - `E2E_PORT=4959 npm run perf:lcp` rc 0 (load 26.2→22.6), all 4 cases under budget, marked `[LOADED/UNDER]`:
    A-cold LCP 970.6 ms (p95 993.8), A-warm 712.5 (1,270.6), B-cold 918.6 (951.2), B-warm 239.5 (313.5);
    cold JS transfer 368.8 / 370.3 KB.
- Warm-up A/B (throwaway `e2e/perf/k100-warmup.perf.ts`, deleted after; same full build; slow 4G + 4x CPU; the 21
  warm-up chunks aborted in `nowarm`; 3 runs each; one heavy ticket, load 29.0→27.6, report-only):
  - Catalog data done (`dataEnd`) median 11,754 ms warm vs 11,628 ms without the warm-up (+126 ms, about 1%).
  - `allCards` median 6,163 vs 6,433 ms (no harm; difference is noise). Requests 40 vs 32 (10 warm-up chunks
    fetched for a fresh profile: water + Start empty set).
- Not run (by brief or time): full CI, full E2E, `strict-run.sh`; base-vs-tip other-routes probe (I rely on the
  author's report-only table); base vs tip screenshots; WebKit runs of `chunk-*`, `db-sw`, `about-diagnostics`.

## Clean-up

- Temporary break edits reverted (`git diff HEAD` empty); throwaway specs and `/tmp` worktrees removed; throwaway
  merge branch `k100-review-merge-k99` deleted, never pushed; fixture data restored in `ui-refresh-b`.

## Re-check (fix round 2, `98a439b..9e0260f`)

Reviewer: claude-opus, 2026-12-10 04:05–04:35 UTC, on Kav1n/perf-k100-review (merge of 9e0260f), fixture build.

### Verdict

- **PASS WITH NITS** — 0 blocking, 0 major, 1 minor (r1, new), 3 nits (r2, r3 new; n6 partly open).
- All old findings are resolved: M1, m1–m5, n1, n3–n5. n2 was accepted as-is by the coordinator. n6 is partly
  resolved (see r3).
- r1 is a small regression from fix round 2 itself (the eager sheet import was removed). It has a one-line fix, and
  I recommend landing it before the merge. It shows only when the sheet chunk is cold (the idle warm-up usually
  prefetches it).
- Scope is clean: 12 files, all allowed (app code and its tests, `route-chunks.ts` and its test, the author note).
  No package.json, lockfile, vite.config, budget, timer or console-guard change, and no new E2E case.
- Old tests changed only from `toBeDisabled()` to `aria-disabled="true"` plus `not.toBeDisabled()`. That is the
  m3 change itself, not a looser test.

### Old findings

- **M1 — resolved.**
  - `TrainingTodayCard.tsx:169-177` wraps the bridge in `<ChunkCardBoundary silent widget="readinessBridge">`.
  - `:93-103` `handleReadinessBridgeError` marks the bridge failed and answers a pending request with
    `onStart(null)`. Start then skips the check-in.
  - Probe a (bridge chunk aborted, readiness on), both engines: 2 Start buttons, 0 card errors. Start Upper A
    created a workout (48→49) and went to `/train/workout/<id>`.
  - A unit test rejects the import and expects `startEmptyWorkout({ readiness: null })`.
  - A real render error in the bridge is hidden the same way, but it is logged
    (`training/lazy_render_failed` with widget and errorCode). See Q3.
- **m1 — resolved.**
  - Water: `WaterPanel.tsx:31-82` `WaterDialogBoundary` shows `role="status"` "Couldn't open custom amount." and
    Try again. It is keyed per cold press.
  - Probe b1 (dialog chunk aborted), both engines: heading 1, presets 1, card errors 0. A +250 ml preset logged
    (waterLogs 338→339). Focus stays on Custom amount after the failed open. Try again opened the dialog once the
    chunk was allowed. Focus returned to Custom amount on close, and the next open worked.
  - Start sheet: `TrainingTodayCard.tsx:362-389` `ChunkCardBoundary key={startSheetErrorKey}` shows
    "Couldn't open the start options." and Try again.
  - Probe b2 (two-gym seed, sheet chunk aborted), both engines: heading 1, Start 1, Skip 1, focus on Start. Try
    again opened the sheet.
  - Unit tests: one each, in `WaterPanel.test.tsx` and `TrainingTodayCard.test.tsx`.
- **m2 — resolved.**
  - The regex is shared, not copied: `CHUNK_LOAD_ERROR_RE` and `isChunkLoadError` live in `lib/quietLazy.ts` and are
    re-exported by `routeChunkGuard.ts`.
  - `TrainingTodayCard.tsx:40-45` `workoutActionErrorMessage` is used at `:276`, `:315`, `:384` and `:415`.
  - Probe c (`actions-*.js` aborted, Start empty): the toast says "Could not start workout." on both engines
    (Chromium "Failed to fetch…" and WebKit "Importing a module script failed.").
  - A unit test checks that a domain error keeps its own message.
- **m3 — resolved.**
  - `isDisabled` is gone from Start (`:338`), Skip day (`:349`), Start empty (`:440`) and Custom amount. `isPending`
    and the ref guards remain (`:239`, `:402`).
  - Probe d, cold double tap, both engines, 3 variants each (none, force-click, tap):
    - Custom amount and Start Upper A both reopen `open,open,open`.
    - Pending state: `aria-busy="true"`, `aria-disabled="true"`, `disabled=false`, focus kept, 1 dialog.
    - On WebKit this was `NO,open,open` in review 1.
  - Skip day double tap (actions held): 1 toast, 1 Undo. Start empty double tap: see probe e under Commands.
- **m4 — resolved.**
  - `route-chunks.ts` adds `findDynamicImports` and `buildDynamicImportGraph`. The check now fails on 0 initial
    dynamic importers or on any lazy dynamic hop. A fixture test covers the hop.
  - Break b3 (`TodayCardEntry` through `lazyPages.loadTodayCard`): rc 1, with
    "FAIL: assets/today-cards-GBRvtht0.js is dynamically imported via lazy hop chunk(s): assets/lazyPages-DMBthr8Y.js".
    In review 1 this break gave rc 0.
- **m5 — resolved.**
  - Caps against measured values:
    - depth: cap 4, measured 3;
    - lazy reachable: cap 6, measured 5;
    - initial chunks: cap 13, measured 11;
    - `ActiveWorkoutSlot`: cap 2.00 KB, measured 0.74;
    - SyncBadge: cap 2.90, measured 2.50;
    - Sidebar: cap 3.35, measured 2.90;
    - Today: cap 3.40, measured 2.93 (badges about 16% above).
  - Break `ActiveWorkoutSlot` → `useMeta`: rc 1 (115.49 KB / 2.00 KB, plus a forbidden-chunk FAIL).
  - Break b5 (db-open group off): rc 1 ("Initial JS chunk count is 17 (budget: 13; K100)").
  - The caps match the table in the author note. Its values are KiB, labelled "KB", the same as the script output.
- **n1 — resolved.** The `WaterCustomDialog` effect still runs each render, but it is a no-op through
  `readyCalledRef`.
- **n2 — no change** (accepted by the coordinator).
- **n3, n4, n5 — resolved.** The note lists all files and has no stale lines. 0 lines are over 120 chars, and its
  runs above load 12 are marked report only.
- **n6 — partly resolved.** 16 PNGs now exist; the busy states are good, but the evidence has gaps. See r3.

### New findings

- **r1 (minor) — no response to the Start tap while a cold `StartRoutineSheet` chunk loads.**
  - Where: `TrainingTodayCard.tsx:252-263`. At 98a439b, `:223` awaited `import('../programs/StartRoutineSheet')`
    before opening the sheet. The tip only bumps `startSheetErrorKey` and returns, so `finally` (`:279-280`) clears
    `starting` at once.
  - The sheet then waits in `<Suspense fallback={null}>` (`:367`), so the user sees nothing while the chunk loads.
  - Evidence (probe b3, two-gym seed, sheet chunk held, Start Upper Bench tapped, sampled every ~170 ms):
    `busy=null dlg=0` for the whole 3.2 s on Chromium and 4.2 s on WebKit. The sheet opened as soon as the chunk
    was released.
  - This breaks Kavin's rule that every tap shows a response at once. The idle warm-up usually hides it. It shows
    on a slow first visit or after a failed warm-up.
  - Fix: restore the await, but let it fail into the boundary instead of the toast:
    `await import('../programs/StartRoutineSheet').catch(() => {});` before `setStartSheetErrorKey`. Start stays
    busy until the chunk is in, and on a failure the remounted boundary still shows the inline message.
    Alternative: give the Suspense a pending fallback.
  - Add a unit case: hold the import, expect Start `aria-busy` until the sheet renders.
- **r2 (nit) — `WaterDialogBoundary` duplicates `ChunkCardBoundary`.**
  - Where: `WaterPanel.tsx:31-82` repeats the message, Try again and logging logic of
    `training/components/ChunkCardBoundary.tsx`, with a different log event (`nutrition/widget.chunkFailed`).
  - Fix (later): move `ChunkCardBoundary` to a shared place with a `logEvent` prop, and use it in both cards.
- **r3 (nit) — screenshot gaps (n6).** Under `p2b-polish/.shots/perf-k100/`:
  - The 390 "before" shots of water, start-empty and skip-day are byte-identical (md5 `30dffc46…`). They show
    the page top. start-routine-before-390 also frames the page top.
  - The Training controls are below the fold in all four, while the "pending" shots are scrolled to the card.
    At 390 they are not a like-for-like pair (see Q5).
  - The water pair is dated 01:39, before fix round 2 (03:47). It shows the old greyed `isDisabled` look, not
    the shipped pending look. My probe f shows the shipped look: a full-contrast label with a spinner,
    the same as Training.
  - What the shots do show: each Training pending state appears at once (a spinner replaces the leading icon),
    stays readable, keeps the button width, shifts nothing and loses no action, at 390 and 1440.
  - Fix: retake the "before" shots scrolled to the same card, and retake the water pair on the tip. This is
    evidence only and does not block the merge.

### Coordinator questions

- **Q1, Start busy gap: yes, there is a gap.** See r1: 3.2 s (Chromium) and 4.2 s (WebKit) with no busy state and
  no dialog while the chunk was held.
- **Q2, focus after a sheet remount: it returns.**
  - Probe b3, both engines, 3 Escape/reopen cycles: each close put focus back on Start Upper Bench
    (`startFocused true`), and each reopen opened the sheet.
- **Q3, the bridge boundary: acceptable.**
  - It stays failed only until the card remounts, which happens when the user leaves and comes back to `/today`.
  - Start never goes dead: a failed bridge means starting without the check-in.
  - Any render error is logged with widget and errorCode.
  - Optional nit, not counted: reset the boundary on the next Start press, so a recovered network brings the
    check-in back without leaving the page.
- **Q4, WaterDialogBoundary, the effect and the noticeHints exemption.**
  - The boundary is a maintainability nit (r2). The every-render effect is harmless (n1).
  - The noticeHints exemption is a real parallel prewarm, not a hop:
    - `boot.ts:205-209` imports `noticeHints` alongside `openDb` (300 ms timeout).
    - `noticeHints.ts:246` only preloads `TodayCards`.
    - `app-shell-*.js` imports `today-cards` directly, so the cards never wait on it.
    - The exemption is by file name (`NOTICE_HINTS_CHUNK_RE`), so a rename would surface as a FAIL, not a silent
      pass. That is acceptable.
- **Q5, the 390 "before" shots: not enough as a pair.** The "before" shot should frame the same card as the
  "pending" one (r3). The pending shots alone prove the busy state; the pairs do not prove "no layout shift" at 390.

### Merge fit

- `git merge-tree --write-tree 9e0260f` gives rc 0 (no conflicts) against:
  - origin/Kav1n/perf-k99 7c5ece8d;
  - origin/Kav1n/test-races 5c0a533b;
  - origin/Kav1n/perf-harness 1f306c1c;
  - origin/Kav1n/feat-fitness-nutrition-app cc7dbe99 (moved since be343c4, docs only).
- Throwaway merge with perf-k99 (`/tmp/ph-k100r-merge`, b6b32083, deleted, never pushed):
  - merge rc 0, build rc 0;
  - check:bundle rc 0, "PASS … (15.77 KB headroom)" (the author reports 15.78);
  - perf:chunks rc 0 with the same counts and caps.
  - Exactly one `catalog.worker-Bv6MjlaB.js`, an IIFE with no `import`.

### Commands and results (re-check)

- Build: `npm run build` (fixtures, `"source": "fixtures"`), rc 0, at load 8 (04:05). The rebuild after the
  breaks was also rc 0, at load 23.7 (04:14).
- `npm run typecheck`: rc 0 (load 6.20→6.76). `npm run test:scripts`: rc 0, 46/46 pass.
- `npm run perf:chunks`: rc 0. Initial 11/13; graph lazy 5/6, depth 3/4, static importers 0, initial dyn 1,
  lazy dyn hops 0, cycles 0. Load 6.76.
- `npm run check:bundle`: rc 0, "PASS: Within 200 KB gzip budget (15.85 KB headroom)" (98a439b: 15.86). Load 6.76.
- Break checks, each with `npm run build` then `npm run perf:chunks` and reverted after (`git diff HEAD` empty
  each time). Load 25.0 / 23.6 / 22.7; the outputs do not depend on load.
  - b3 lazyPages hop: rc 1. FAIL "…dynamically imported via lazy hop chunk(s): assets/lazyPages-DMBthr8Y.js".
  - `ActiveWorkoutSlot` → `useMeta`: rc 1. FAIL "pulls forbidden chunk(s)…" and "extra closure is 115.49 KB gzip
    (cap: 2.00 KB…)".
  - b5 db-open group off: rc 1. FAIL "Initial JS chunk count is 17 (budget: 13; K100)".
- Throwaway probe `e2e/k100r-probe.spec.ts` (deleted), `--workers=1 --retries=0 --trace=off`:
  - desktop-chromium: rc 0, 12 passed, load 5.29→6.15 (counted).
  - iphone-webkit: rc 0, 12 passed, load 14.61→32.75 (report only; the results match Chromium).
  - The results are under "Old findings", "New findings" and the coordinator questions.
  - Probe e (Start empty, actions held, click + force-click + tap): busy and `aria-disabled` while pending, focus
    kept. Workouts went 0→1 (one action), both engines.
  - Probe f (shipped water pending look): `aria-busy="true"`, the spinner replaces the icon, the label stays at full
    contrast, the button width does not change, on both engines.
  - Chromium rc 0. WebKit rc 1 only from the known "CSP console errors detected" teardown guard, after the
    output had been printed. Load 31.1→32.3, report only.
- Single specs, `nice -n 10 dbus-run-session`, `--workers=1 --retries=0`. Every run started above load 12
  (16.2–32.1, a CI in ci-batch-b held a heavy.sh slot), so all are **report only**:
  - desktop-chromium:
    - chunk-unload: 5 passed, 1 skipped (load 23.7);
    - chunk-recover: 2 passed (29.1);
    - ui-refresh-today: 10 passed (32.1);
    - nutrition-today: 3 passed (23.8);
    - shell `-g SyncBadge`: 3 passed (21.2).
  - iphone-webkit:
    - chunk-unload: 6 passed (19.8);
    - chunk-recover: 1 passed, 1 skipped (16.2);
    - ui-refresh-today: 7 passed, 3 skipped (16.6);
    - nutrition-today: 3 passed (30.2);
    - shell `-g SyncBadge`: 3 passed (29.5).
  - All rc 0.
- `npx vitest run --maxWorkers=2` on nutrition/diary, training/today, training/components, lib, app and progress:
  rc 0, 71 files, 644 tests passed. Load 28.4→27.1.
- `LINT_BASE=892636f npm run lint:changed`: rc 0, 17 files. Load 34.3→33.6.
- `npx prettier --check` on the 12 changed files: rc 0.
- Added lines over 120 chars in `98a439b..9e0260f`: 0.
- `perf:today-cards` was not rerun, because `vite.config.ts` is unchanged.
- Merge-tree checks and the throwaway perf-k99 merge are listed under "Merge fit".
- Clean-up: the probe file, the throwaway worktree and branch, and the /tmp logs were deleted. The worktree is back
  on Kav1n/perf-harness with the fixture build.

## Re-check 2 (fix round 3, `9e0260f..3b84df3`)

Reviewer: claude-opus, 2026-12-10 04:47–05:01 UTC, on Kav1n/perf-k100-review (merge of 3b84df3), fixture build.
r2, the optional Q3 nit and r3 are out of scope (batch 18 follow-ups and the author's sheet).

### Verdict

- **PASS WITH NITS** — 0 blocking, 0 major, 0 minor, 1 nit (r4, new, optional; it can go to the batch 18
  follow-ups).
- **r1 — resolved.**
- **Scope is clean.** 3 files: `TrainingTodayCard.tsx` (+1 line), `TrainingTodayCard.test.tsx` and
  `docs/notes/PERF-K100.md`.
- **No old test is weaker.** The m1 sheet test moved its seed into `seedUnfittingScheduledRoutine()` and was
  renamed. It now also asserts no toast: no `couldNotStartWorkout` text, no `[data-ui="toast"]` and an empty
  `alert` region. Its old assertions are all kept.

### r1 — resolved

- **Code.** `TrainingTodayCard.tsx:253` awaits `import('../programs/StartRoutineSheet').catch(() => {})` before
  `setStartSheetErrorKey`.
  - `starting` and `startingRef` stay set until that import settles; the guard is at `:239` and `finally` runs at
    `:280-281`.
  - A rejected import is swallowed there, so no toast is shown. The remounted boundary (`:364`) then shows the
    inline error, because the lazy sheet fails again.
  - No new dead path. A hung request keeps Start busy, the same as the other awaited imports in that function
    (`gyms`, `adapt`, `actions`) and as at 98a439b. Start is usable again once the request settles.
- **Unit tests.**
  - `TrainingTodayCard.test.tsx:190`: a held import keeps `aria-busy` and `aria-disabled` (not native `disabled`)
    with no dialog. After resolve, the dialog renders and `aria-busy` clears.
  - `:225`: a rejected import shows the inline message, Try again and Skip day, with no toast.
- **Probe b3** (two-gym seed, sheet chunk held about 3 s, sampled about every 170 ms):
  - desktop-chromium: 17/17 samples `busy=true dlg=0` from 184 ms to 3,073 ms. Release, then the dialog at
    3,460 ms, with `aria-busy` cleared once it was open.
  - iphone-webkit: 15/15 samples `busy=true dlg=0` from 244 ms to 3,063 ms. Release, then the dialog at
    3,529 ms.
  - In review 1 this was `busy=null dlg=0` for the whole 3.2 s and 4.2 s.
  - Focus returned to Start Upper Bench after each of 3 Escape and reopen cycles (`startFocused true`), and each
    reopen opened the sheet, on both engines.
- **Probe b2** (sheet chunk aborted), both engines:
  - "Couldn't open the start options." shows with heading 1, Start 1 and Skip 1.
  - Focus stays on Start, and 0 toasts appear.
  - Try again opens the sheet once the chunk is allowed.
- **Probe d sheet** (cold double tap on Start Upper Bench, chunk held, second = none, force-click or tap), both
  engines:
  - While pending: `aria-busy="true"`, `aria-disabled="true"`, `disabled=false`, focus kept.
  - Then 1 dialog, focus back on Start after Escape, reopen `open,open,open`, and workouts 0→0 (no extra action).

### New finding

- **r4 (nit) — a short blank between the end of the spinner and the sheet (about 0.1–0.3 s).**
  - Where: `TrainingTodayCard.tsx:253-281` and `:368`.
  - Once the import resolves, `finally` clears `starting`. The sheet then mounts through a fresh
    `retryableLazy` `lazy()` in `<Suspense fallback={null}>`, which suspends once. React 19.3.1 delays showing
    the content after a fallback by up to 300 ms (`globalMostRecentFallbackTime + 300` in react-dom).
  - Evidence (b3 rerun, fine sampling after the release, load 35–38, report only):
    - desktop-chromium: release at about 3,205 ms. `busy=null` with no dialog in the DOM at 3,269 and
      3,341 ms; dialog at 3,498 ms.
    - iphone-webkit: release at about 3,166 ms. `busy=null` with no dialog at 3,221, 3,269 and 3,318 ms;
      dialog at 3,437 ms.
  - Impact: very small. The tap already got its response (the spinner). The same pattern existed at 98a439b.
    It is not a regression from this round.
  - Fix (optional, follow-up): keep `starting` true until the sheet reports that it has mounted (an `onReady`
    prop, as `WaterCustomDialog` does). Or render the sheet from the module the await already loaded, so it
    never suspends.

### Commands and results (re-check 2)

- Setup:
  - `git status` was clean on Kav1n/perf-harness, and nothing of mine was running.
  - ff-merge of origin/Kav1n/perf-k100-review, then `git merge --no-edit origin/Kav1n/perf-k100`. `HEAD^2` is
    3b84df3.
  - `npm run build`: rc 0, `"source": "fixtures"`, load 25.6.
- `git diff --stat 9e0260f..3b84df3`: 3 files, +121/−5.
- `npm run typecheck`: rc 0 (load 31.0→34.4).
- `npx prettier --check` on the 3 changed files: rc 0.
- Added lines over 120 chars: 0.
- `npx vitest run apps/web/src/features/training --maxWorkers=2`: rc 0, 45 files, 390 tests passed (load
  37.6→35.7).
- `npm run check:bundle`: rc 0, "PASS … (15.85 KB headroom)" (load 35.7).
- `npm run perf:chunks`: rc 0 (load 35.7). Initial 11/13; lazy 5/6, depth 3/4, static importers 0, initial
  dyn 1, lazy dyn hops 0, cycles 0. Badges: 0.74/2.00, 2.50/2.90, 2.90/3.35, 2.93/3.40 KB.
- `LINT_BASE=892636f npm run lint:changed`: rc 0, 17 files (load 36.6→43.9).
- Throwaway probe `e2e/k100r2-probe.spec.ts` (deleted), `nice -n 10 dbus-run-session`, `--workers=1
  --retries=0 --trace=off`. Every run is report only (load above 12):
  - desktop-chromium: rc 0, 5 passed (load 31.4→32.7).
  - iphone-webkit: rc 0, 5 passed (load 32.7→38.8).
  - b3 fine-sampling rerun: Chromium rc 0, 1 passed (35.7→37.4); WebKit rc 0, 1 passed (37.4→38.1).
- Single specs, same flags. Every run is report only (load 34.0–39.8). All rc 0:
  - desktop-chromium: chunk-recover 2 passed (load 34.9); ui-refresh-today 10 passed (34.6).
  - iphone-webkit: chunk-recover 1 passed, 1 skipped (34.0); ui-refresh-today 7 passed, 3 skipped (34.8).
- Clean-up: the probe and the /tmp logs were deleted. The worktree is back on Kav1n/perf-harness with the fixture
  build.
