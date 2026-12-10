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
