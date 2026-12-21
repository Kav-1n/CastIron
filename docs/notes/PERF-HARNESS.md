# PERF-HARNESS — perf harness fixes (strict-run step 5, in-page wait, Chromium verdict, nits)

## Outcome

- Branch `Kav1n/perf-harness`, based on `f70e666`. Code commit `d9a7109c`; this note is the commit after it.
- All seven items are done. Every item has a proof below.
- Step 5 of `strict-run.sh` (startup) is report-only and can no longer fail the gate.
- The in-page probe waits as long as the spec's own waits (20 s). A slow interaction now gives a slow sample,
  where it used to fail with "never matched".
- Chromium now reports the in-page number as the verdict, as WebKit already did. Event Timing stays as a
  companion block.
- All three planned runs passed (rc 0). Each started above load 12 (24.3 to 32.4), so all are report-only.
  On Chromium the verdict numbers now follow the in-page column: tickSet 1x p95 went from 32 ms (Event Timing) to
  162 ms. The test itself still passes.

## Files changed

- `scripts/perf/strict-run.sh`: step 5 wraps both `perf:startup` lines like step 2b. The echo says
  "report-only, cannot fail the gate". Steps 1–4 and 6 stay fatal.
- `e2e/perf/in-page-probe.ts`:
  - `IN_PAGE_WAIT_MS` 1,000 → 20,000;
  - the wait timer is cleared once the sample arrives;
  - `reportedMs = inPageMs` on every engine;
  - `conditionKind` falls back to `probe-missing` (new `ProbeConditionKind` type);
  - doc comments updated.
- `e2e/perf/interactions.perf.ts`:
  - `requireInPageSample` reports `inPageMs`;
  - on Chromium a new `eventTimingMs` companion block (summary, `samplesMs`, `missingCount`);
  - the console line prints `eventTiming p50/p95` on Chromium instead of `inPage` (the verdict is now in-page);
  - `timingMethod` strings and header comment updated.
- `e2e/perf/today-cards.perf.ts`: new `partitionLcpRuns`. Runs with `lcpSource === 'fcp-fallback'` go to the
  new `noLcpEntryCount` / `noLcpEntryRuns` (JSON) and a `NOTE` console line. They are no longer counted in
  `nonHeadingLcpCount` / `nonHeadingLcpRuns`.
- `docs/notes/PERF-MEASURE.md:334`: `lcpIsH1=true` → `lcpIsHeading=true`.
- `docs/notes/PERF-HARNESS.md`: this note.
- Not touched: app code, budgets, Playwright configs, `scripts/heavy.sh`, coordinator-owned docs.

## Item 1 — strict-run step 5 is report-only

- Both lines now end in `\` + `|| echo "[strict-run] WARN: startup report-only step failed on <project>
  (rc=$?); continuing"`, the same pattern as step 2b.
- Proof: a throwaway `/tmp/ph-b1.sh` under `set -euo pipefail` ran the same two constructs with `bash -c 'exit 1'`
  and `timeout 1 sleep 5`, then `echo "reached next line"`, then `false`. Output:
  - `[strict-run] WARN: startup report-only step failed on desktop-chromium (rc=1); continuing`
  - `[strict-run] WARN: startup report-only step failed on iphone-webkit (rc=124); continuing`
  - `reached next line`. The script then exited 1 at `false`: `set -e` still applies after the wrapped lines.
  - The script was deleted.
- `bash -n scripts/perf/strict-run.sh`: rc 0.

## Item 2 — the in-page window covers the interaction's own wait

- Cause: `finish()` gave the predicate only 1 s after the spec's `expect`. An interaction whose matching frame
  came later than that failed with "never matched" instead of giving a slow sample.
- Fix: `finish()` now waits up to 20 s, the spec's longest wait (`toBeChecked({ timeout: 20_000 })`). The wait
  adds nothing to the sample: the timestamp is taken in the matching frame. When the predicate has already
  matched, `inPageDone` is resolved and `finish()` returns after about two frames, as before.
- Cost: a predicate that never matches now takes 20 s before it fails, on the first sample, so a broken
  predicate costs 20 s once.
- Proof 1, slow interaction. A throwaway copy of the spec (4 runs, `-g "at 1x CPU"`, desktop-chromium) did this:
  - it patched `IDBObjectStore.prototype.put` in the page, so every read-write transaction that writes `sets`
    stays open about 1.5 s (chained `count()` requests). The commit, the liveQuery and the set row's re-render
    therefore land about 1.5 s after the click;
  - it dropped the spec's `expect` after the click, so only the probe's own wait covers the slow interaction.
- Results of Proof 1:
  - New probe (run 22:31:49–22:32:44, load 40.1): four tickSet samples, no error.
    - inPageMs (= reportedMs): 1,762.2, 1,587.1, 1,595.4 and 1,555.5 ms.
    - eventTimingMs for the same samples: 64, 32, 32 and 40 ms. Event Timing does not see the slow state change.
  - Old probe (f70e666), same copy (run 22:32:59, load 32.5): failed at the first tick with
    `in-page predicate set-checkbox never matched for tickSet`.
- Proof 2, wrong predicate. In the same new-probe run, a probe copy that looks for "Ways to add foodX" failed
  with `Error: in-page predicate add-food-panel never matched for openAddFood` (test rc 1). A predicate that
  never matches still fails loudly.
- The copies (`zz-ph-*.ts`) and their test-results were deleted.

## Item 3 (m5) — Chromium verdict is in-page

- `reportedMs` is `inPageMs` on every engine: top-level `p50Ms`/`p95Ms`/`samplesMs`, the `[PASS]/[OVER]` tags
  and the 1x `verdict`. There is no fallback to Event Timing or `legacyMs`; a missing sample still throws.
- JSON fields kept: Chromium keeps the `inPageMs` block, now with the same numbers as the top level. WebKit keeps
  `legacyMs`. A new `eventTimingMs` block is added on Chromium only (summary, `samplesMs`, `missingCount`).
- Budgets are unchanged (`BUDGET_P95_MS = 100`). The spec still asserts only `tickSet.count === RUNS`, so an
  `[OVER]` or a `FAIL` verdict does not fail the test or strict-run step 6.
- Which numbers change meaning, and by how much: 
  - Chromium top-level `p50Ms`/`p95Ms`/`samplesMs`, the `[PASS]/[OVER]` tags and the 1x `verdict` used to be
    Event Timing durations (8 ms granularity, input-to-next-paint of the click only). They are now the in-page
    time to the frame where the new state is on screen. WebKit numbers do not change meaning.
  - By how much, read from the before run (f70e666, load 24.3), where both numbers came from the same samples
    (old verdict Event p50/p95 → in-page p50/p95, which is the new verdict):
    - 1x: tickSet 24/32 → 89/148 (p95 +116 ms). logRecentFood 56/72 → 98.7/236.2 (p95 +164).
      switchTabs 64/80 → 39.8/69.8 (p95 −10). openAddFood 72/88 → 40.2/66 (p95 −22).
      openNumberPad 40/56 → 35.8/47.6 (p95 −8).
    - 4x: tickSet 40/56 → 289.7/578.2. logRecentFood 168/288 → 724.9/1,326.6. switchTabs 128/176 → 135.1/212.6.
      openAddFood 208/280 → 197.3/400.4. openNumberPad 168/184 → 162.2/193.2.
  - So the two interactions that wait on IndexedDB (tickSet and logRecentFood) grow by 2–5x. Event Timing ended at
    the click's own paint and missed the later state change. The three pure UI interactions stay within about
    25 ms, and on Chromium 1x they get slightly lower.
  - Consequence: on a counted (quiet) run, Chromium 1x is now more likely to show `[OVER]` for tickSet and
    logRecentFood and a `FAIL` verdict string. This is the honest number, and it does not fail the test.

## Item 4 — nits

- N1: `conditionKind` falls back to `'probe-missing'`, typed by the new `ProbeConditionKind`. A missing probe
  fails as `in-page predicate probe-missing never matched for <interaction>`.
- N2: `PERF-MEASURE.md:334` now says `lcpIsHeading=true`.
- N3: `partitionLcpRuns` splits non-heading runs into `nonHeading` (`lcp-entry` naming another element) and
  `noLcpEntry` (`fcp-fallback`).
  - Proof: a throwaway `/tmp/ph-n3.ts` took the function's text verbatim and ran it with
    `node --experimental-strip-types` over four made-up runs:
    - h1 entry;
    - fcp-fallback;
    - `p.card` entry;
    - fcp-fallback.
  - Output: `{"nonHeading":[3],"noLcpEntry":[2,4]}` and `N3 PASS`. The old filter `!r.lcpIsHeading` would have
    flagged runs 2, 3 and 4. The script was deleted.

## Item 5 — before/after runs

- All runs: fixture build (`npm run build` rc 0 at 22:26:48, manifest `source=fixtures`, 200 foods,
  142 exercises), `heavy.sh` → `timeout 1500 dbus-run-session -- npx playwright test
  --config=e2e/perf/playwright.perf.config.ts <spec> --project=<p> --reporter=list`.
  - "Before" was a throwaway copy of the f70e666 spec and probe (`zz-before*.ts`, deleted after the run).
  - Load is the spec's own `loadStart` (16 cores here). All runs started above 12, so all are report-only.
- Before, f70e666, desktop-chromium:
  - Run 22:58:08–23:01:32, rc 0, 2 passed. Load at start 24.3 (1x) and 28.0 (4x). Verdict
    `loaded, report only (over budget)`.
  - Reported (Event Timing) p50/p95 in ms, with in-page in brackets:
    - 1x: tickSet 24/32 [89/148], tickSet persist 60.6/101.1, logRecentFood 56/72 [98.7/236.2],
      switchTabs 64/80 [39.8/69.8], openAddFood 72/88 [40.2/66], openNumberPad 40/56 [35.8/47.6].
    - 4x: tickSet 40/56 [289.7/578.2], tickSet persist 172/437, logRecentFood 168/288 [724.9/1,326.6],
      switchTabs 128/176 [135.1/212.6], openAddFood 208/280 [197.3/400.4], openNumberPad 168/184 [162.2/193.2].
- After, this branch, desktop-chromium:
  - Run 23:01:33–23:05:03, rc 0, 2 passed. Load at start 24.9 (1x) and 25.8 (4x). Verdict
    `loaded, report only (over budget)`.
  - Reported (in-page) p50/p95 in ms, with the Event Timing companion in brackets:
    - 1x: tickSet 68.3/162 [32/40], tickSet persist 48.7/121.7, logRecentFood 98.2/209.4 [56/72],
      switchTabs 41.9/103.5 [72/144], openAddFood 61.4/149.5 [88/128], openNumberPad 34.3/38.5 [40/48].
    - 4x: tickSet 232/498.3 [32/80], tickSet persist 130.2/364.4, logRecentFood 577/984.8 [136/248],
      switchTabs 185.9/458.3 [192/304], openAddFood 228.4/332.3 [232/312], openNumberPad 153.6/176.4 [160/176].
  - JSON: `inPageMs` equals the top level, and `eventTimingMs.missingCount` is 0 on every interaction.
- After, this branch, iphone-webkit:
  - Run 23:05:04–23:07:11, rc 0. The 1x test passed and the 4x test was skipped (Chromium only). Load at start
    32.4. Verdict `loaded, report only (over budget)`.
  - Reported (in-page) p50/p95 in ms, with `legacyMs` in brackets: tickSet 63/89 [122/159], tickSet persist 27/43,
    logRecentFood 135/190 [291/352], switchTabs 93/679 [916/1,166], openAddFood 86/717 [212/799],
    openNumberPad 177/248 [391/549].
  - The WebKit code path did not change: `reportedMs` was already `inPageMs`, and the JSON keeps the same fields
    (top level + `legacyMs`). The longer wait only matters when a predicate is late, and the run had no errors.
  - The numbers differ from my PERF-MEASURE re-check (load 6–9: tickSet p95 522, switchTabs p95 203) because
    the load differs (32.4) and run-to-run spread is high. They cannot be compared as a regression check.
- Persist p95 (tickSet IDB): 1x 101.1 → 121.7 and 4x 437 → 364.4. The persist path did not change (same poll
  code, anchored on the same `eventTs`), so this is load noise.

## Item 6 — checks

- `npm run typecheck` (workspaces + root + e2e): rc 0 (22:43, load 15.3).
- `LINT_BASE=f70e666 npm run lint:changed`: "linting 3 changed file(s)", rc 0 (23:01, load 25.2). It ran
  after the zz files were deleted.
- `npx prettier --check` on the three changed `.ts` files: "All matched files use Prettier code style!", rc 0.
  Prettier has no parser for `.sh`; the `.md` files are not in its scope.
- `bash -n scripts/perf/strict-run.sh`: rc 0.
- `set -o pipefail; git diff -U0 f70e666 | grep '^+' | grep -v '^+++' | awk 'length>121'`: no output.

## Open issues and follow-ups

- Chromium 1x verdicts will read worse than before on quiet runs (see m5). Budgets were not touched. The
  coordinator decides whether the PRD budget for IDB-backed interactions needs a note.
- A predicate that never matches now costs 20 s before it fails. This happens on the first sample, so the cost
  is 20 s once per broken predicate.
- None of the runs started at or below load 12, so there is no counted (quiet) before/after pair. A quiet
  re-run of `perf:interactions` on desktop-chromium would give the first counted in-page verdict.
- The `eventTimingMs` companion is not in any budget or verdict. It is there to compare with older reports.
