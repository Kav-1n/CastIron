# PERF-MEASURE review (batch 17)

- Reviewer: claude-opus (Orca worker), 2026-12-09, 15:51–16:15Z.
- Subject: gemini-4-neon's `Kav1n/perf-measure` at `d43163d` (base `883c5d3`), commits `d9a6213` (code) and
  `d43163d` (note). Reviewed only `git diff 883c5d3..d43163d`.
- Review branch: `Kav1n/perf-measure-review` (this note only).

## Verdict

- **FAIL.** Counts: **1 blocking, 1 major, 5 minor, 6 nits.**
- The measurement work itself is sound: the in-page probe reproduces within a few ms on both engines, K98 reproduces
  the author's numbers within 2 %, the throttling matches Lighthouse's `mobileSlow4G`, and `compressionNote` is
  now true.
- It fails on two harness behaviours: the "report-only" K98 strict-run step adds a new way to fail the whole gate
  (B1), and the in-page probe silently reports a different method when its predicate never matches (M1).
- Both fixes are small (one line in `strict-run.sh`; a null check plus a test failure in `in-page-probe.ts`).

## Findings

### B1 (blocking): the "report-only" K98 step can abort the strict gate

- Where: `scripts/perf/strict-run.sh:133-134`; the script runs under `set -euo pipefail` (`strict-run.sh:17`).
- Evidence: `timeout 600 npm run perf:today-cards -- --project=desktop-chromium` is a bare command. Any non-zero exit
  stops the script before steps 3–6 (search, queries, startup, interactions), and the `EXIT` trap then restores the
  fixture data, so the counted runs of that pass are lost. Ways it exits non-zero:
  - a card renamed or missing, or a card that stays in its `role="status"` skeleton: the 60 s `waitForFunction`
    (`today-cards.perf.ts:318-327`) throws;
  - `expect(c.median.allCardsPaintedMs).toBeGreaterThan(0)` (`today-cards.perf.ts:479`);
  - `timeout 600` firing (exit 124), or the 360 s test timeout (`today-cards.perf.ts:426`).
- Extra risk: the step runs on the **full-catalog** build (`strict-run.sh:95-104`), where a cold profile also
  downloads and ingests the 13,390-food catalog over the throttled 1.47 Mbps link. The author measured K98 only on
  the fixture build (note §3; `manifest` in my run is the fixture too), so the 60 s per-visit margin is untested there.
- Why blocking: the brief asks for a report-only step with gate rules unchanged; a new failure path changes them.
  The step 5 startup lines (`strict-run.sh:146-147`) are also bare, but they predate this change.
- Fix: `timeout 600 npm run perf:today-cards -- --project=desktop-chromium || echo "[strict-run] WARN: K98
  report-only step failed (rc=$?); continuing"` (one line), and say in the step's echo that it cannot fail the gate.

### M1 (major): the in-page probe falls back silently when its predicate never matches

- Where: `e2e/perf/in-page-probe.ts:209-222` and `:227`.
- Evidence (code): `finish()` races `probe.inPageDone` against `setTimeout(r, 250)`; on timeout
  `inPageMs = probe?.inPageMs ?? legacyRaw` (`:222`), so the legacy 2nd-rAF number is reported as `inPageMs` with
  no flag. On WebKit `reportedMs = inPageMs` (`:227`), so the **verdict** number silently changes method. On Chromium
  `reportedMs = eventTimingMs ?? legacyMs` (pre-existing) and `inPageMs` falls back the same way.
- Evidence (break check): a throwaway copy of the probe with the `add-food-panel` label changed to
  `Ways to add foodX` (the reviewed files were not touched) run on iphone-webkit **passed** (rc 0). `openAddFood`
  reported p50/p95 169/224 ms, and all 20 of its `samplesMs` equal their `legacyMs` partners; the other four
  interactions had 0 of 20 equal. The JSON's `timingMethod` still says in-page. A wrong predicate gives a plausible
  legacy number, not a failure.
- In the clean runs no fallback happened: on iphone-webkit no `samplesMs` value equals its `legacyMs` partner
  (0 of 100), and every Chromium Event Timing sample is a multiple of 8 ms (none fell back to legacy).
- Fix: when `probe.inPageMs === null` after the race, return `inPageMs: null` (or throw
  `in-page predicate <kind> never matched`) and have `interactions.perf.ts` fail the test naming the interaction;
  if a soft path is wanted, count it as `inPageFallbackCount` in the JSON and state it in `timingMethod`.

### m1 (minor): a missing or renamed card fails, but the error does not say which

- Where: `e2e/perf/today-cards.perf.ts:318-327`.
- Evidence: the test fails loudly (60 s `waitForFunction` timeout), which is what the brief asks, but the message is a
  generic Playwright timeout; the null entries of `__k98.cards` are not reported. `capture.cards[id] ?? 0` (`:345`)
  is unreachable after that wait.
- Fix: on timeout, read `window.__k98.cards` and throw `K98: cards never ready: progress, water` (the null ids).

### m2 (minor): "paint" overstates what the in-page timestamp is

- Where: `in-page-probe.ts:7-11`, `timingMethod` (`interactions.perf.ts:541-546`), `cardPaintMethod`
  (`today-cards.perf.ts:448-450`).
- Evidence: a task posted from `requestAnimationFrame` runs after the frame's style, layout and paint steps of the
  HTML "update the rendering" algorithm (the "afterframe" technique), but before compositing and presentation, which
  happen off the main thread. In my Chromium run, `switchTabs` in-page is below Event Timing (which ends at
  presentation) in 20 of 20 samples (p50 26.1 vs 48 ms) and `openAddFood` in 19 of 20; so the in-page number is about
  one frame optimistic against pixels on screen.
- It is still a large improvement over legacy for the WebKit verdict (calibration below), and it is consistent.
- Fix: say "end of the frame's main-thread rendering work (rAF + MessageChannel), before presentation" in the three
  strings and the note.

### m3 (minor): two causal claims in the author's note are inferred, not measured

- "3.2–4.1 s of the full-catalog TBT is catalog ingestion (JSON parse + Zod)" (`PERF-MEASURE.md:202-212`): the
  Lighthouse audits were run on the **fixture** build (TBT 627 ms, `:185-186`). The 3.2–4.1 s is the full-catalog
  cold−warm difference from `lcp.json`, which also contains the catalog fetch, SHA-256, `bulkPut`s and any GC; no
  full-catalog trace attributes it to `safeParse`. Plausible, unproven; "Zod validation is 3.2–4.1 s" would be wrong.
- "~30+ serial round trips across ~44 lazy chunks" (`:168-171`): no request count or initiator chain was recorded.
  My count (one cold visit per case on a byte-identical copy of K98 that logs CDP `requestWillBeSent`): **170
  requests, 164 of them JS chunks, 3 data files**, all to one HTTP/1.1 origin; the last request starts at 19.5 s
  (A) and 18.7 s (B), matching all-cards time. The deepest initiator chain is **7** (`/today` → … → `TodayCard` →
  `derived` → `strengthHistory` → `strength`; the initiator is the top stack frame, so this is approximate).
  So the network-bound conclusion holds, but the cause is mostly 164 requests through 6 sockets (about 28 rounds at
  562.5 ms), not a 30-deep serial chain. Production HTTP/2 or HTTP/3 removes the 6-socket cap, so the local number
  overstates the real one.
- Fix: label both as inferences, or take one full-catalog Lighthouse trace with `bootup-time` per function.

### m4 (minor): cold LCP is not reliably the `h1`

- Where: author's note `PERF-MEASURE.md:165-167` and `:222-224` ("exactly 1 LCP candidate: `h1`").
- Evidence: in my request-count visit (Case A, the same K98 code plus a request listener) a second LCP candidate
  appeared: the Today's-workout card's `p` "Ready to train. Start an empty workout whenever you're set." at
  **11,451 px²** (more than twice the `h1`'s 4,968 px²), at 18,708 ms, so LCP was 18.7 s, not 7.1 s. The other six
  Case A/B visits in my 3-run K98 run had only the `h1`. So a card element larger than the `h1` exists, and whether
  it counts as LCP varies between runs (1 of 4 Case A visits here).
- Effect: `3f53eda` did shrink the Nutrition card, but "cold LCP is pinned to `h1`" does not hold; the `perf:lcp`
  gate could flip to a card element on some runs.
- Fix: correct the note; record per-run LCP candidates in `today-cards.json` summaries (they are already in `runs`)
  and flag runs whose LCP element is not the `h1`; look at why the card `p` only sometimes qualifies.

### m5 (minor, pre-existing, now visible): Chromium's verdict cannot see async updates

- Where: `in-page-probe.ts:227` (unchanged Event Timing primary on Chromium, as the brief asks).
- Evidence: Event Timing ends at the first paint after the handlers, so it never includes an IndexedDB round trip.
  My Chromium run: `tickSet` Event Timing p95 32 ms (PASS) while in-page p95 is 1,235.9 ms and IDB persist p95
  1,212.7 ms. Calibration: with a 50 ms or 250 ms async DOM change, Event Timing emitted no entry in most runs
  (p50 shown as -1) and `reportedMs` fell back to legacy (p95 131 and 343.6 ms).
- Not a defect of this diff; the brief keeps Event Timing. Follow-up: make in-page the Chromium primary (Event
  Timing as companion), or at least fall back to in-page rather than legacy.

### Nits

- n1: the author's lint ran with `LINT_BASE=HEAD` (`PERF-MEASURE.md:233`), which lints nothing committed. Rerun with
  `LINT_BASE=883c5d3`: 4 files, exit 0 (below), so no harm.
- n2: `firstFrameMs` is written (`in-page-probe.ts:163`) but never read or reported; drop it or report it.
- n3: K98 "TBT" is long-task blocking between FCP and `allCardsPainted` (`today-cards.perf.ts:91-109`), not
  Lighthouse's FCP→TTI TBT; name it `blockingFcpToCardsMs` or say so in the JSON.
- n4: silent fallbacks in K98: `fcpMs = capture.fcpMs ?? headingPaintedMs ?? 0` and `lcpMs = lastLcp ?? fcpMs`
  (`today-cards.perf.ts:350-352`); record which source was used.
- n5: Case A sets `isMobile` and the Moto G Power viewport but keeps the desktop user agent
  (`today-cards.perf.ts:120-128`); Lighthouse's mobile run also sends a mobile UA. No effect on `/today` today.
- n6: the `selector-text` probe kind (`in-page-probe.ts:24`, `:105-109`) is unused by the specs.

## Brief items a–m

- **a. K97 in-page timing:** OK. `RUNS 20`, `BUDGET_P95_MS 100`, `IDB_POLL_INTERVAL_MS 5`, the test titles, the
  waits and every timeout are unchanged in the diff; `timingMethod` states the method per engine. See M1 and m2.
- **b. Calibration:** rerun on both projects; agrees with the author (table below).
- **c. K98:** cold profile, Case A and B, JSON in `test-results/q4/`, npm script, step after the LCP step, no budget:
  OK. Report-only: **no** (B1).
- **d. TBT and LCP shift:** `3f53eda` (`NutritionCard.tsx`, 62 lines changed) does replace the large Nutrition
  text, but LCP is not always the `h1` afterwards: 1 of 4 Case A visits picked a Training card `p` (m4). TBT
  composition: inferred (m3).
- **e. `compressionNote`:** true. `apps/server/src/node.ts:88` has `app.use('*', compress())`; `curl` with
  `Accept-Encoding: gzip, deflate, br, zstd` on `/assets/index-*.js` returned `content-encoding: gzip`; Hono
  `compress` supports only gzip and deflate.
- **f. No app code:** OK. 7 files, all in `e2e/perf/`, `scripts/perf/`, `package.json` (one script line) and the
  note.
- **g. Bare step under `set -euo pipefail`:** yes, it can fail the gate (B1). `bash -n` passes.
- **h. JSON fields:** all old keys kept in both JSONs (`count, minMs, p50Ms, p95Ms, maxMs, meanMs, samplesMs`,
  `pollIntervalMs`; top level unchanged); new `inPageMs` (Chromium) or `legacyMs` (WebKit) blocks. WebKit
  `samplesMs`/`p95Ms` and its verdict now use the in-page number, as asked.
- **i. `tickSet` predicate:** the same row the run ticks: first `[data-ui="set-row"]` and its checkbox, as
  `firstSwitch` (`interactions.perf.ts:299-303`). Re-queried every frame, so safe on re-render. It requires
  `data-completed`, which follows the IndexedDB write, so in-page tracks the persist time (p95 1,235.9 vs 1,212.7 ms).
- **j. Lint base:** rerun with `883c5d3`: exit 0 (n1).
- **k. Card headings and workers:** titles match the source: `Nutrition`, `Water` (`nutrition/index.ts:21-22`),
  `Today's workout` (`TrainingTodayCard.tsx`), `Weight trend` (`body/index.ts:13`), `Progress`
  (`progress/copy.nav.ts:7`). A missing card fails loudly but unnamed (m1). Workers: cold `/today` spawns none
  (`new Worker` appears only in the search, barcode, JSON-import and crypto clients, none on the Today path), so
  worker throttling is moot; whether CDP throttles dedicated workers is unverified.
- **l. Requests and chain depth:** 170 requests (164 JS), deepest chain about 7 (m3). The Zod claim is plausible but
  unproven: the audits ran on the fixture build.
- **m. `logRecentFood` toast timeout:** not reproduced, 0 timeouts in 40 samples on two projects (see below).

## Measurements

### Calibration (step 4, throwaway spec, 10 runs per delay, deleted afterwards)

- A button that adds `#done` after `setTimeout(delay)` (or synchronously for 0 ms); `selector-text` predicate.

| Project (load) | 0 ms in-page p50/p95 | 50 ms | 250 ms | Legacy p50 at 0/50/250 |
|---|---|---|---|---|
| desktop-chromium (14.06→15.46) | 8.4 / 11.1 | 58.3 / 68.2 | 260.9 / 269.3 | 42 / 121.5 / 327.4 |
| iphone-webkit (15.46→16.61) | 12 / 34 | 61 / 68 | 261 / 265 | 57 / 125 / 339 |

- In-page = delay + 8–12 ms at p50 on both engines (about half a frame plus the frame's work); legacy adds a further
  35–80 ms of Playwright round trips. The author's table (Chromium 9.0/59.5/260.1, WebKit 11/60/258) agrees.

### Perf runs (step 6, one build, through `heavy.sh` slot 2, 15:52:51–15:59:11)

- `perf:interactions --project=desktop-chromium`: rc 0, load 13.44→18.37 (report only, loaded).

| Interaction | Event Timing p50/p95 | In-page p50/p95 | Author (load 10.79) in-page p50/p95 |
|---|---|---|---|
| tickSet | 24 / 32 | 43.7 / 1,235.9 | 40 / 1,006.6 |
| tickSet IDB persist | 22.5 / 1,212.7 | – | – |
| logRecentFood | 48 / 56 | 92.2 / 157.1 | 82 / 131.2 |
| switchTabs | 48 / 64 | 26.1 / 36.9 | 26.3 / 36.2 |
| openAddFood | 64 / 80 | 38.9 / 48.9 | 29 / 38.9 |
| openNumberPad | 40 / 48 | 29.6 / 43.6 | 21.2 / 29 |

- 4x CPU test (informational): passed; in-page p95 tickSet 3,105.6, logRecent 591.2, switchTabs 166.9 ms.
- `perf:interactions --project=iphone-webkit`: rc 0, load 24.20→25.09 (report only). In-page p50/p95: tickSet 49/720,
  logRecent 92/124, switchTabs 59/126, openAddFood 55/146, openNumberPad 87/110 (author at load 9.53: p95 597, 104,
  184, 59, 63). Higher here because the host was at load 24–25.
- `perf:today-cards --project=desktop-chromium`: rc 0, 2.0 min, load 24.20→14.27, fixture manifest.

| Median (ms) | A-cold (mine / author) | B-cold (mine / author) |
|---|---|---|
| FCP = LCP (`h1`) | 7,020 / 7,140 | 6,456 / 6,464 |
| first card | 17,904.9 / 18,001.1 | 17,541.2 / 17,251.2 |
| all cards | 18,890.7 / 18,970.8 | 18,273.7 / 18,278.0 |
| TBT (FCP→cards) | 51 / 38 | 0 / 0 |

- Throttling matches Lighthouse: `@paulirish/trace_engine/.../simulation/Constants.js:11-18` gives `mobileSlow4G`
  rtt 150 × 3.75 = 562.5 ms, 1.6 × 1024 × 0.9 = 1,474.56 Kbps down, 750 × 0.9 = 675 Kbps up, CPU 4x; the
  Kbps→bytes conversion `Math.floor(x * 1024 / 8)` is the same as `lighthouse/core/lib/emulation.js:135-136`.
- Cold profile: a new context per visit, `serviceWorkers: 'block'`, CDP `Network.setCacheDisabled`. OK.

### Item m: the K96 `logRecentFood` toast timeout

- Not reproduced (0 of 40). The loop dismisses all toasts and asserts zero before sampling
  (`interactions.perf.ts:352-356`), so a stale toast is not the cause. The only harness-side candidate I see is
  timing: the first `+` follows straight after the tick loop, whose IndexedDB writes have a p95 of 1.2 s (4.6 s max
  at 4x), and `useFoodUsage` recomputes on the heavy profile, all inside a 5 s `waitFor` on a loaded host.
  Unverified; a trace on failure would settle it. No timeout should be loosened for it.

## Commands (all in the review worktree; load is the 1-minute average)

- `npm ci`: rc 0, 18 s, load 10.1. `npm run build`: rc 0 (15:52:46), load 11.2, fixture manifest.
- `git diff --stat 883c5d3..d43163d`: 7 files, listed in item f.
- `heavy.sh bash -c "perf.sh int-chr …; perf.sh int-iph …; perf.sh cards …"`: rc 0 each (results above).
- `bash -n scripts/perf/strict-run.sh`: rc 0 (15:55, load 19.1).
- `npx prettier --check` on the 5 changed code files: rc 0. (`.md` is not checked by the repo's Prettier setup.)
- Added lines over 120 characters (`git diff -U0 883c5d3..d43163d`): 0.
- `npm run typecheck`: rc 0, 56 s, load 19.1→20.5.
- `LINT_BASE=883c5d3 npm run lint:changed`: rc 0, "linting 4 changed file(s) (since 883c5d3)", load 22.0→23.8.
- `git merge-tree --write-tree d43163d origin/Kav1n/perf-k96` (`1485709`): rc 0, tree `359c119e`, no conflicts;
  `883c5d3` is an ancestor of `perf-k96`.
- Calibration: `npx playwright test … zz-calib.perf.ts --project=<p> --workers=1` under `nice -n 10`, port 4969:
  rc 0 on both (15:59:30–15:59:53).
- Break check: `npx playwright test … zz-break.perf.ts --project=iphone-webkit --workers=1` under `nice -n 10`,
  port 4969: rc 0 (the defect: it should have failed), 16:00:24–16:01:56, load 14.87→29.04.
- Request count: `TODAY_CARDS_RUNS=1 npx playwright test … zz-req.perf.ts --project=desktop-chromium` under
  `nice -n 10`, port 4969: rc 0, 40.8 s, 16:01:56–16:02:38, load 29.04→21.37.
- `curl -D - -H 'Accept-Encoding: gzip, deflate, br, zstd' /assets/index-5frPo9AL.js`: `content-encoding: gzip`.
- All throwaway specs (`zz-calib`, `zz-break`, `zz-break-probe`, `zz-req`) and their `test-results` folders were
  deleted; `git status` was clean before the commit.

## Merge fit

- Clean three-way merge with `origin/Kav1n/perf-k96` (no conflicting files). After merge, rebuild before any perf run.

## Recommended follow-ups

1. B1: make the K98 strict-run step non-fatal (one line), and run it once on the full-catalog build.
2. M1: fail (or count) when the in-page predicate never matches.
3. m1–m4: name the missing cards; reword "paint"; label the TBT and waterfall claims as inferred; fix the
   "LCP is always the `h1`" claim and flag non-`h1` LCP runs.
4. Later (m5): consider in-page as the Chromium primary for async interactions such as `tickSet`.
