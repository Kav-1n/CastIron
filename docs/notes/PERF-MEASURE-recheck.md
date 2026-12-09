# PERF-MEASURE re-check (claude-opus)

- Scope: `git diff 9029d7a..e914c44` on `Kav1n/perf-measure` (gemini-4-neon's fix round), against my review
  `docs/notes/PERF-MEASURE-review.md`.
- m5 (Event Timing as the Chromium verdict) is not in this round and stays a follow-up.
- Worktree `ui-refresh-b`, branch `Kav1n/perf-measure-recheck` from `e914c44`, fixture build.
- Runs on 2026-12-09, 16:40–16:47 UTC.

## Verdict

- **PASS WITH NITS.**
- Of the 12 review items in scope, 12 are fixed: B1, M1, m1–m4 and n1–n6.
- 0 are partly fixed and 0 are open.
- New findings: 0 blockers, 0 majors, 0 minors and 3 nits (N1–N3 below). None blocks the merge.
- `git merge-tree` against `origin/Kav1n/perf-k96b` (7038722) is clean.

## Scope check

- `git diff --stat 9029d7a..e914c44` shows 5 files, all inside the brief:
  - `docs/notes/PERF-MEASURE.md`;
  - `e2e/perf/in-page-probe.ts`;
  - `e2e/perf/interactions.perf.ts`;
  - `e2e/perf/today-cards.perf.ts`;
  - `scripts/perf/strict-run.sh`.
- `package.json` and the configs are not changed.
- No check was loosened:
  - the interaction loop waits are still 5, 10, 15 and 20 s;
  - `TODAY_CARDS_RUNS` still defaults to 3;
  - the K98 `waitForFunction` is still 60 s;
  - the Playwright worker caps are unchanged.
- The only new wait is `IN_PAGE_WAIT_MS` 250 → 1,000 ms (`in-page-probe.ts:19`). It runs after `finish()`, outside the
  measured timestamp, and only while the predicate has not matched (`inPageDone` resolves on match).

## Item status

### B1 (strict-run step 2b could fail the gate): fixed

- Evidence, `strict-run.sh:133-135`:
  - `timeout 600 npm run perf:today-cards ... \`
    `|| echo "[strict-run] WARN: K98 report-only step failed (rc=$?); continuing"`;
  - the step echo now says "cannot fail the gate".
- Why it cannot stop the gate: the script runs `set -euo pipefail` (line 17). A command on the left of `||` is exempt
  from `set -e`, and `echo` returns 0. The `trap restore_fixtures EXIT` (line 93) is unaffected.
- Throwaway proof (`/tmp/pmr-b1.sh`, deleted afterwards), run under `set -euo pipefail` with the same `|| echo` form:
  - `timeout 5 bash -c 'exit 3'` printed `WARN (rc=3)`;
  - `timeout 1 sleep 5` printed `WARN (rc=124)`;
  - `false | cat` printed `WARN pipe (rc=1)`;
  - then `reached`, and the script exited 0. So `$?` also reports the real exit code.
- Full-catalog claims (author's run, not repeated here: the brief forbids `data:build`):
  - total 1.9 min, about 19.4 s per visit, against the 360 s test and 600 s step timeouts (more than 3x margin);
  - `source=full` (13,390 foods, 903 exercises);
  - A-cold FCP = LCP 7,024 ms, all cards 18,785.6 ms; B-cold FCP 6,440 ms, all cards 18,239.2 ms.
- These are plausible next to my fixture run below (A 6,944 / 18,735.7 ms, B 6,424 / 18,243 ms). Catalog ingestion is
  idle-scheduled after first paint, so cold paint on the applied slow 4G profile stays network-bound.
- The extra main-thread work shows up as blocking (48 ms against 20 ms between FCP and the last card), not as later
  paints.

### M1 (in-page silently fell back to legacy): fixed

- `in-page-probe.ts:220-221`: `inPageMs` is the probe value or `null`. No code path assigns `legacyMs` to `inPageMs`.
- WebKit `reportedMs` is `inPageMs` (line 226). The Chromium `eventTimingMs ?? legacyMs` fallback is older code and
  belongs to m5.
- `interactions.perf.ts:277-288`: `requireInPageSample` throws
  `in-page predicate <kind> never matched for <interaction>`. All 5 interactions (tickSet, logRecentFood, switchTabs,
  openAddFood, openNumberPad) go through it on both engines.
- Break check (throwaway copies `zz-break-probe.ts` and `zz-break.perf.ts`, deleted afterwards):
  - change: the tablist label `Ways to add food` became `Ways to add foodX` at `in-page-probe.ts:101`;
  - run: iphone-webkit, 16:43:02–16:43:49, load 6.46 → 8.43;
  - result: rc 1, `Error: in-page predicate add-food-panel never matched for openAddFood`, which names the interaction.

### m1 (K98 timeout did not name the card): fixed

- `today-cards.perf.ts`, around lines 336-366: on a `waitForFunction` timeout the test reads `__k98.cards` and throws
  `K98: cards never ready: <ids>`, keeping the timeout as `cause`. A `missingAfter` check also runs after capture.
- Card check (throwaway `zz-m1.perf.ts`, deleted afterwards):
  - change: the title `Progress` became `ProgressX`;
  - run: `TODAY_CARDS_RUNS=1`, desktop-chromium, 16:43:49–16:44:59, load 8.43 → 5.24;
  - result: rc 1, `Error: K98: cards never ready: progress`, with
    `[cause]: TimeoutError: page.waitForFunction: Timeout 60000ms exceeded`.

### m2 ("presentation" wording): fixed

- The probe doc comment, the `timingMethod` strings, `cardPaintMethod` and the note now say "end of the frame's
  main-thread rendering work (rAF + MessageChannel), before presentation".

### m3 (inferred waterfall stated as fact): fixed

- The catalog-ingestion split and the old "~30+ serial round trips" claim are now labelled as inferred.
- My CDP counts were added: 170 requests, 164 JS, depth about 7.
- A direct full-catalog Lighthouse Case A audit was added: TBT 5,329.3 ms; `open-*.js` 5,248.1 ms; 8 long tasks
  consistent with `CATALOG_CHUNK_SIZE` 2,000. The note still labels the split per function as inferred.
- I read these numbers but did not rerun them (that needs `data:build`).

### m4 ("LCP is always h1"): fixed

- The claim is corrected.
- `summarizeCase` adds `nonHeadingLcpCount` and `nonHeadingLcpRuns` (run, lcpMs, size, element).
- The console prints a `FLAG [id]: n/N run(s) had non-h1 LCP` line when the count is above 0 (around lines 558-569).
- `lcpIsHeading` is `lastLcp?.tagName === 'h1'`, and tagName is lower-cased at capture (line 239).
- My run's `today-cards.json` has `nonHeadingLcpCount: 0` in both cases, so no FLAG line was printed.
- The FLAG branch was checked by reading only.
- The reasoning checks out against the source:
  - the Suspense fallback is `h-[283px]` (`nutrition/lazy.tsx:18`);
  - the inner skeleton is `h-[192px]` (`NutritionCard.tsx:48`);
  - Nutrition (order 20) and Water (21) sit above Today's workout;
  - the empty-state `<p>` is "Ready to train..." (`TrainingTodayCard.tsx:308`);
  - Case B uses the iPhone 15 Pro viewport, 393x659.
- The data agrees in all 7 Case A visits I have:
  - in my earlier non-h1 visit, nutrition settled before training (18,592.2 against 18,681 ms);
  - in the 3 earlier and 3 new h1 visits, training painted before nutrition (for example 18,708 against 18,784.2 ms).
- No layout was measured, so this is strong correlation, not proof. That is acceptable for a report-only metric.

### Nits n1–n6: all fixed

- n1: the author's lint now uses `LINT_BASE=883c5d3`. I reproduced it: rc 0, 4 files.
- n2: `firstFrameMs` is removed from the probe.
- n3: `tbtMs` is renamed `blockingFcpToCardsMs`, with `blockingMetricNote` in the JSON (present in my run).
- n4: every run has `fcpSource` and `lcpSource` (all 6 runs: `paint-entry` and `lcp-entry`).
- n5: `caseAUserAgent` comes from Lighthouse `defaultConfig.settings.emulatedUserAgent` (moto g power, Chrome 136).
- n6: the `selector-text` condition kind is removed.

## New findings (all nits)

- **N1** `e2e/perf/in-page-probe.ts:227`: `conditionKind = probe?.conditionKind ?? 'set-checkbox'`.
  - When `__q4Probe` is missing (for example after a full navigation), the M1 error names `set-checkbox` for any
    interaction.
  - Fix: use `'unknown'` or `'probe-missing'`.
- **N2** `docs/notes/PERF-MEASURE.md:334`: the note says `lcpIsH1=true`, but the JSON field is `lcpIsHeading`.
- **N3** `e2e/perf/today-cards.perf.ts:412`: a run with no LCP entry (`lcpSource=fcp-fallback`) has
  `lcpIsHeading=false`.
  - It is then flagged as "non-h1 LCP" with element `(none)`.
  - This is harmless: it errs toward flagging, and `lcpSource` tells the cases apart.
- Residual risk (not a finding): M1 now throws if tickSet's `data-completed` predicate lags more than 1 s.
  The 4x Chromium run would show this first. The author's 4x run passed with all samples matched.

## Runs (fixture build, `npm run build` rc 0 at 16:40:27, load 7.15)

- All perf runs went through `scripts/heavy.sh` as ticket 111, in slot 1 from 16:42:22, port 4959.
- **`perf:interactions --project=iphone-webkit`:**
  - rc 0, 1 passed and 1 skipped, 58.1 s;
  - load 6.12 → 9.42, counted;
  - my break run overlapped from 16:43:02, so the tails are noisier.
- In-page p50/p95 in ms, with the author's run (load 12.8) in brackets:
  - tickSet 30/522 [31/422];
  - logRecentFood 57/70 [55/78];
  - switchTabs 35/203 [28/56];
  - openAddFood 46/64 [41/54];
  - openNumberPad 31/81 [34/49].
- Medians match. The p95 tails vary with load: switchTabs p95 is 203 here against 126 in my earlier run at load 24–25.
- **`perf:today-cards --project=desktop-chromium`:**
  - rc 0, 1.9 min;
  - load 8.91 → 5.54, counted;
  - my m1 run overlapped from 16:43:49 to 16:44:59.
- A-cold, with the author's fixture run in brackets:
  - FCP = LCP 6,944 ms [6,796];
  - all cards 18,735.7 ms [18,636.7];
  - blocking 20 ms [21];
  - wall 19,350 ms per visit.
- B-cold:
  - FCP = LCP 6,424 ms [6,396];
  - all cards 18,243 ms [18,150.0];
  - blocking 0 ms;
  - wall 18,840 ms.
- All 6 runs have an h1 LCP. Every K98 number is within 2.2% of the author's and of my earlier run (A 7,020 / 18,890.7).
- **Break check** (iphone-webkit) and **card check** (`TODAY_CARDS_RUNS=1`, desktop-chromium):
  - port 4969, `nice -n 10`, 1 worker;
  - both rc 1 as expected (see M1 and m1).

## Static checks (load 5–9)

- `npm run typecheck`: rc 0.
- `LINT_BASE=883c5d3 npm run lint:changed`: rc 0, 4 files, run after the throwaway specs were deleted.
- `npx prettier --check` on the 3 changed `.ts` files and the note: rc 0.
- `bash -n scripts/perf/strict-run.sh`: rc 0.
- Added lines over 120 characters (`git diff -U0 9029d7a..e914c44 | grep '^+' | grep -v '^+++' | awk 'length>121'`): 0.
- `git merge-tree --write-tree e914c44 origin/Kav1n/perf-k96b`: rc 0, tree `7fde471`, no conflicts.
- B1 throwaway script: see B1.

## Left / follow-ups

- m5 (deferred).
- N1–N3: optional, one-line fixes.
- The author's follow-up stands: wrap step 5 `perf:startup` (`strict-run.sh:146-147`) the same way as step 2b.
- The full-catalog K98 and Lighthouse numbers come from the author's run and were checked for plausibility only.
- Cleanup: the throwaway specs, `/tmp/pmr-*` and `test-results/` were deleted, and the worktree went back to
  `Kav1n/b16-train`.
