# PERF-HARNESS Review (`1f306c1`)

## Verdict and Counts

- **Verdict:** `PASS`
- **Counts:** `0 blocking, 0 major, 0 minor, 0 nit`
- **Target:** `origin/Kav1n/perf-harness` at `1f306c1cb5276a089ca1f1c483bb8113e3b45c0b` (`f70e666..1f306c1`, 2 commits:
  `d9a7109c` + `1f306c1c`).
- **Recommendation:** Ready for batch 18 full CI and gate. Coordinator can update K97 in `docs/KNOWN_ISSUES.md:101`
  after merge to reflect that Chromium now reports `inPageMs` as its verdict (m5) and harness nits N1–N3 are closed.

## Findings

- None (`0 blocking, 0 major, 0 minor, 0 nit`).

## Step 1 — Scope, Diff, and Lockfile

- `git diff --stat f70e666..1f306c1`: 6 files (`+263 / -36`), all within scope:
  - `scripts/perf/strict-run.sh` (`+5 / -3`)
  - `e2e/perf/in-page-probe.ts` (`+26 / -11`)
  - `e2e/perf/interactions.perf.ts` (`+24 / -11`)
  - `e2e/perf/today-cards.perf.ts` (`+37 / -9`)
  - `docs/notes/PERF-MEASURE.md` (`+1 / -1`, line 334 only)
  - `docs/notes/PERF-HARNESS.md` (`+171`, new)
- `git diff f70e666..1f306c1 -- package.json package-lock.json`: 0 lines (no dependency or lockfile changes).
- No app code, budget (`BUDGET_P95_MS = 100`), Playwright config, `scripts/heavy.sh`, or coordinator-owned doc changes.
- Added lines over 120 chars across `f70e666..1f306c1`: `0`.

## Focus Areas (Code Reading and Analysis)

### Focus Area 1 — In-page wait window (`e2e/perf/in-page-probe.ts`)

- `IN_PAGE_WAIT_MS` raised from `1_000` to `20_000` (`in-page-probe.ts:26`), matching the longest per-interaction
  spec wait (`toBeChecked({ timeout: 20_000 })` in `interactions.perf.ts:356,358`). Other spec waits are shorter:
  `logRecentFood` `5_000`, `switchTabs` `10_000`, `openAddFood` `15_000`, `openNumberPad` `10_000`.
- `checkFrame()` starts during `probe.start()` with no timeout and resolves `inPageDone` in the matching frame via
  `MessageChannel`, recording `inPageMs = now - eventTs`. `IN_PAGE_WAIT_MS` starts only in `probe.finish()`.
- Subtlety confirmed by Break Check 1b: when the spec's `expect` waits for the same DOM state as the probe predicate
  (e.g., `tickSet`'s `cb.checked` updates in the same React render as `row.dataset.completed`), `inPageDone` already
  resolves during `expect` before `finish()` starts the timer. `IN_PAGE_WAIT_MS = 20_000` specifically protects
  interactions where `expect` resolves earlier than the stricter probe predicate (`logRecentFood` toast visibility vs
  `/^Added .+ to /i` text; `switchTabs` `h1` vs `nav a[aria-current="page"]`), heavy rAF lag after `expect`, or
  callers without an intervening `expect` (explaining why the author dropped `expect` for the 1 s failure proof).
- Fast runs add zero overhead: `inPageDone` is already resolved before `finish()`, `Promise.all([legacyDone,
inPageWait])` still returns after ~2 rAFs, and `inPageMs` is stamped in the matching frame.
- Cleanup and isolation across 20 runs: `waitTimer` is cleared via `.finally(() => window.clearTimeout(waitTimer))`
  (`in-page-probe.ts:226-228`). `probe.cleanup()` sets `cancelled = true`, cancels rAF, removes capture listeners,
  disconnects `PerformanceObserver`, and resolves `inPageDone`. Leaving `w.__q4Probe` attached until the next
  `probe.start()` safely preserves `eventTs` for `pollSetPersistenceMs` (`interactions.perf.ts:200`), and the next
  `probe.start()` runs `w.__q4Probe?.cleanup()` before overwriting it. No timer, listener, or sample leaks.
- N1 verified: `conditionKind` falls back to `'probe-missing'` typed via `ProbeConditionKind` (`in-page-probe.ts:49,
240`), so a missing probe throws `in-page predicate probe-missing never matched for <interaction>`.

### Focus Area 2 — Worst-case timing

- `interactions.perf.ts` timeouts: 1x CPU `test.setTimeout(360_000)` (`:544`), 4x CPU `test.setTimeout(420_000)`
  (`:598`); `strict-run.sh` step 6 gives `timeout 600` per project (`:153-155`).
- 1 never-matching predicate: fails immediately on iteration `i = 0` inside `requireInPageSample` (`:281-283`). If
  the spec's `expect` passes while the predicate disagrees, it costs `~20 s` once (measured `20,040 ms` in Break
  Check 2). Fits comfortably inside `360 s`, `420 s`, and `600 s`.
- 20 slow samples of `~1.5 s` on one interaction: `~30 s` for that loop plus other interactions; fits easily inside
  `360 s` / `420 s` / `600 s` (normal full Chromium 1x + 4x run took `3.2 m` at load `34-35`).
- Theoretical ceiling: if one interaction took near `20 s` on all 20 runs (`20 * 20 s = 400 s`), that exceeds the
  `360 s` 1x timeout; and on `desktop-chromium` both tests' timeouts sum to `360 + 420 = 780 s > 600 s` in
  `strict-run.sh` (pre-existing cap, not a regression from this branch).

### Focus Area 3 — `m5` Chromium verdict switch and downstream readers

- `e2e/perf/in-page-probe.ts:239` and `e2e/perf/interactions.perf.ts:285` report `inPageMs` as `reportedMs` on every
  engine with no fallback to `eventTimingMs` or `legacyMs` (null `inPageMs` throws).
- `summarizeProbeSamples` (`interactions.perf.ts:292-317`) sets Chromium top-level `p50Ms`/`p95Ms`/`samplesMs` from
  `inPageMs`, keeps `inPageMs` (matching top-level), adds `eventTimingMs` (summary, `samplesMs`, `missingCount`), and
  leaves WebKit unchanged (`legacyMs`). `summarizeSamples([])` returns zeroed stats safely if all Event Timing
  entries are missing, and `logSummary` (`:524-529`) formats `(N missing)` without throwing.
- `timingMethod` strings (`:571-576, 619-622`) accurately describe the new reporting on both 1x and 4x.
- Test assertions unchanged (`expect(results.tickSet.count).toBe(RUNS)` at `:589, 634`), so `[OVER]` / `FAIL`
  verdict strings do not fail tests or `strict-run.sh` step 6.
- Repo-wide grep across `scripts/`, `e2e/`, `docs/`, `package.json`: no script parses `interactions-*.json` or
  `today-cards.json`. `docs/notes/PERF-MEASURE.md:334` fixes N2 (`lcpIsH1=true` -> `lcpIsHeading=true`); earlier lines
  in `PERF-MEASURE.md` are historical notes for that task. `docs/KNOWN_ISSUES.md:101` (coordinator-owned) still says
  Chromium stays Event Timing and can be updated by the coordinator post-merge.

### Focus Area 4 — `today-cards.perf.ts` N3 (`partitionLcpRuns`)

- `LcpSource` (`today-cards.perf.ts:51`) has only two values: `'lcp-entry' | 'fcp-fallback'`.
- `partitionLcpRuns` (`:456-470`) cleanly partitions non-h1 runs into `nonHeading` (`lcpSource === 'lcp-entry' &&
!r.lcpIsHeading`) and `noLcpEntry` (`lcpSource === 'fcp-fallback'`).
- `summarizeCase` (`:513-516`) emits `nonHeadingLcpCount`, `nonHeadingLcpRuns`, `noLcpEntryCount`, and
  `noLcpEntryRuns`. Console output (`:581-599`) prints `FLAG` only for `nonHeadingLcpCount > 0` and `NOTE` for
  `noLcpEntryCount > 0`.

### Focus Area 5 — `strict-run.sh` step 5 report-only wrapping

- `scripts/perf/strict-run.sh:146-150` wraps both `perf:startup` invocations in `timeout ... || echo "[strict-run]
WARN: startup report-only step failed on <project> (rc=$?); continuing"`, matching step 2b (`:134-135`).
- Under `set -euo pipefail`, `$?` expands before `echo` executes and preserves the failing command's exact exit code
  (`1`, `124`, etc.), while `||` suppresses `set -e` only for those two lists; steps 1–4 and 6 remain fatal.

## Step 3 — Break Checks (All Temp Copies Deleted, `git diff HEAD` Empty)

1. **Window + spec `expect` kept (`desktop-chromium`, 1x, throwaway spec importing unmodified `in-page-probe.ts`,
   `IDBObjectStore.prototype.put` delaying `sets` rw tx ~1.5 s via chained `count()`, load `12.49`):**
   - **1a (`20_000 ms` real probe, spec `expect` kept, 4 runs):** Passed in `9.1 s`, zero errors/timeouts.
     `reportedMs = inPageMs`: `1531.5`, `1531.5`, `1533.1`, `1528.6` ms; `legacyMs`: `1838`, `1827`, `1827.4`,
     `1826.4` ms; `eventTimingMs`: `32`, `24`, `24`, `24` ms (misses the 1.5 s IDB delay).
   - **1b (`1_000 ms` copy, spec `expect` kept, 2 runs):** Also passed (`1532.9`, `1529.5` ms) because `expect`
     already waited ~1.5 s for the same DOM state while `checkFrame()` ran, resolving `inPageDone` before `finish()`.
   - **1c (`1_000 ms` copy, `expect` dropped):** Failed cleanly with
     `in-page predicate set-checkbox never matched for tickSet` in `1,012 ms`.
2. **Wrong predicate (`20_000 ms` copy with `add-food-panel` mutated to `"Ways to add foodX"`, `desktop-chromium`):**
   - Spec `addFoodTabs.waitFor` succeeded; `probe.finish()` failed loudly with
     `in-page predicate add-food-panel never matched for openAddFood` in `20,040 ms` (`~20 s`).
3. **`strict-run.sh` step 5/6 (`bash -n` + throwaway `/tmp` copies of lines 146–156 under `set -euo pipefail`):**
   - `bash -n scripts/perf/strict-run.sh`: `rc=0`.
   - Step 5 replaced by `(exit 1)` and `(exit 124)`, step 6 ok: `rc=0`, printed both WARN lines with `rc=1` and
     `rc=124`, and ran all three step 6 lines.
   - Step 6 first line replaced by `(exit 1)`: `rc=1`, aborted before remaining step 6 lines.
4. **N3 `partitionLcpRuns` (Node script extracting function verbatim from `today-cards.perf.ts`):**
   - Input: run 1 h1 `lcp-entry` (`4200`), run 2 non-h1 `lcp-entry` (`9600`), run 3 `fcp-fallback` (`[]`).
   - Output: `nonHeading = [run 2 (size 9600)]`, `noLcpEntry = [run 3 (size 0, "(none)")]`. `fcp-fallback` is excluded
     from `nonHeading`.

## Step 4 — Perf Runs (`scripts/heavy.sh` + `dbus-run-session`)

- Both runs executed sequentially in one `scripts/heavy.sh` slot on a fixture build (`source=fixtures`, 200 foods, 142
  exercises), port `4966`. Both started above load 12, so both are `loaded, report only` (matching author's runs).
- **`desktop-chromium` 1x (rc `0`, `49.6 s`, `loadStart=35.01 -> loadEnd=35.95`; author `loadStart=24.9`):**
  - `tickSet` reported p50/p95: `64.5 / 148.9 ms` (author `68.3 / 162`), Event Timing p95: `40.0 ms` (author `40`),
    `missingCount=0`, `inPageMs === top-level`.
  - `tickSetPersistIdb` p50/p95: `46.8 / 124.7 ms` (author `48.7 / 121.7`).
  - `logRecentFood` reported p50/p95: `97.8 / 127.3 ms` (author `98.2 / 209.4`), Event Timing p95: `72.0 ms` (`72`).
  - `switchTabs` reported p50/p95: `32.0 / 63.9 ms` (author `41.9 / 103.5`), Event Timing p95: `72.0 ms` (`144`).
  - `openAddFood` reported p50/p95: `46.3 / 66.3 ms` (author `61.4 / 149.5`), Event Timing p95: `88.0 ms` (`128`).
  - `openNumberPad` reported p50/p95: `37.9 / 61.4 ms` (author `34.3 / 38.5`), Event Timing p95: `64.0 ms` (`48`).
- **`desktop-chromium` 4x (rc `0`, `2.3 m`, `loadStart=34.19 -> loadEnd=41.64`; author `loadStart=25.8`):**
  - `tickSet` reported p50/p95: `258.2 / 863.6 ms` (author `232 / 498.3`), Event Timing p95: `80.0 ms` (`80`),
    `missingCount=0`, `inPageMs === top-level`.
  - `tickSetPersistIdb` p50/p95: `154.1 / 671.9 ms` (author `130.2 / 364.4`).
  - `logRecentFood` reported p50/p95: `489.8 / 772.8 ms` (author `577 / 984.8`), Event Timing p95: `192.0 ms` (`248`).
  - `switchTabs` reported p50/p95: `158.5 / 194.9 ms` (author `185.9 / 458.3`), Event Timing p95: `168.0 ms` (`304`).
  - `openAddFood` reported p50/p95: `192.2 / 331.6 ms` (author `228.4 / 332.3`), Event Timing p95: `256.0 ms` (`312`).
  - `openNumberPad` reported p50/p95: `155.9 / 230.2 ms` (author `153.6 / 176.4`), Event Timing p95: `240.0 ms` (`176`).
- **`iphone-webkit` 1x (rc `0`, 1 passed + 1 skipped, `1.6 m`, `loadStart=41.93 -> loadEnd=36.05`; author `32.4`):**
  - `tickSet` reported p50/p95: `70.0 / 108.0 ms` (author `63 / 89`), `legacyMs` p95 `180.0 ms` (`159`).
  - `tickSetPersistIdb` p50/p95: `32.0 / 58.0 ms` (author `27 / 43`).
  - `logRecentFood` reported p50/p95: `107.0 / 184.0 ms` (author `135 / 190`), `legacyMs` p95 `290.0 ms` (`352`).
  - `switchTabs` reported p50/p95: `66.0 / 84.0 ms` (author `93 / 679`), `legacyMs` p95 `672.0 ms` (`1,166`).
  - `openAddFood` reported p50/p95: `65.0 / 101.0 ms` (author `86 / 717`), `legacyMs` p95 `263.0 ms` (`799`).
  - `openNumberPad` reported p50/p95: `109.0 / 146.0 ms` (author `177 / 248`), `legacyMs` p95 `342.0 ms` (`549`).
- Every Chromium interaction had `eventTimingMs.missingCount = 0` and exact `inPageMs === top-level` equality;
  IDB-backed interactions (`tickSet`, `logRecentFood`) show the expected gap where Event Timing stops at the click's
  paint while in-page tracks the real state render.

## Step 5 & Step 6 — Static Checks and Merge Fit

- `nice -n 10 npm run typecheck`: `rc=0` (workspaces + root + `e2e`, load ~21.8).
- `LINT_BASE=f70e666 nice -n 10 npm run lint:changed`: `rc=0` (`3 changed file(s)`).
- `npx prettier --check e2e/perf/in-page-probe.ts e2e/perf/interactions.perf.ts e2e/perf/today-cards.perf.ts`: `rc=0`.
- `bash -n scripts/perf/strict-run.sh`: `rc=0`.
- Added lines > 120 chars (`f70e666..1f306c1`): `OVER_120=0`.
- `nice -n 10 npm run build`: `rc=0` (fixture manifest, 344 precache entries).
- `git merge-tree --write-tree 1f306c1`:
  - `origin/Kav1n/perf-k99` (`4a7cc827`): `CLEAN` (`462184152d21e0096984fc433e7e2f8d08be4cde`).
  - `origin/Kav1n/perf-k100`: `ABSENT` (branch not present on `origin`).
  - `origin/Kav1n/test-races` (`a6774a21`): `CLEAN` (`97391af6ca765656ab80aac407eb1fa07c7906d0`).

## Commands Run

- `git diff --stat f70e666..1f306c1` / `git diff f70e666..1f306c1 -- package.json package-lock.json`: `rc=0`, 6 files,
  lockfile unchanged.
- `bash -n scripts/perf/strict-run.sh` & Python `OVER_120` check: `rc=0`, `OVER_120=0` (load `21.82`).
- `git merge-tree --write-tree 1f306c1 origin/Kav1n/perf-k99` & `origin/Kav1n/test-races`: `rc=0`, both `CLEAN`
  (`origin/Kav1n/perf-k100` absent).
- `nice -n 10 npm run typecheck && LINT_BASE=f70e666 nice -n 10 npm run lint:changed && npx prettier --check ... &&
nice -n 10 npm run build`: `rc=0` (`43 s`).
- Break Check 4 (Node verbatim `partitionLcpRuns`) & Break Check 3 (Python `/tmp` copy of `strict-run.sh:146-156`):
  `rc=0`, both passed.
- Break Checks 1a, 1b, 1c, 2 (`timeout 300 dbus-run-session -- npx playwright test ... e2e/perf/_review-break.perf.ts
--project=desktop-chromium --reporter=list --workers=1`, load `12.49`): `rc=0`, 4 passed (`39.2 s`); all throwaway
  files deleted via `trap`.
- `scripts/heavy.sh timeout 2400` running `dbus-run-session -- npm run perf:interactions` sequentially for
  `--project=desktop-chromium` and `--project=iphone-webkit` (`E2E_PORT=4966`): `rc=0` (`desktop-chromium` `3.2 m` at
  load `35.01`/`34.19`, `iphone-webkit` `1.6 m` at load `41.93`).
