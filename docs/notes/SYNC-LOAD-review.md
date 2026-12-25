# SYNC-LOAD review: FIX NEEDED

Reviewed `0b6204cf..ca5e196d` on `Kav1n/sync-load-review`. No app code or test changed. Part 2 (the whole gate and the
full browser suite) was **not run**, because part 1 has medium findings.

## Findings

### 1. Medium: the new message flaps, and each retry announces that everything is backed up
`apps/web/src/sync/lifecycle.ts:141` (`refreshSyncStatus` before every load) with `lifecycle.ts:143-155` (the message
is set again after every failed load).

While the engine keeps failing to load, each evaluation first restores the persisted status (`upToDate`) and then sets
`needsAttention` again. Seen on the tip build, iPhone WebKit and desktop Chromium, with `transport` and `logical-keys`
kept failing and `navigator.onLine` true. At 6.6, 14.6, 30.7 and 62.7 s, and then presumably every 60 s:

- polite: "Synced — All changes encrypted and backed up."
- polite, a few ms later: "Sync needs attention — Sync could not load. Close Castiron and open it again."

So the message is not read out once, and the app repeatedly says it is synced while the engine is not loaded. The badge
flips with it. The Account page banner is `role="alert"` (`ui/Banner.tsx`), so it is probably re-announced too (not
tested). By reading the code, a second tab also flaps on every status the leader tab posts (not tested).

The unit test (`lifecycle.test.ts:164`) has no persisted status row and only waits for the message to appear, so it
cannot see this. A test should seed `syncState.status` and record every status change over several retries.

Possible fix: don't restore the persisted status while the engine load has failed and not yet succeeded (keeping the
signed-out and local-only branches as they are).

Evidence: `probe-flap-browser.log`, `probe-flap-unit.log`. The Chromium probe is marked failed only because the
deliberate aborts log console errors.

### 2. Medium: signed-in start to first sync is about 160 ms slower on desktop Chromium with request delay
`apps/web/src/sync/shared.ts:118-125`. The limit in the task is 100 ms.

Medians of 7 starts per round, 3 alternating rounds, service worker blocked and every request routed (so no HTTP
cache):

| Project, delay per request | First sync, base (3 rounds) | First sync, tip (3 rounds) | Change | App start change |
|---|---|---|---|---|
| Chromium, 0 ms | 483, 497, 474 | 493, 484, 486 | about +3 ms | none |
| Chromium, 150 ms | 2347, 2345, 2353 | 2506, 2506, 2529 | **+159 to +176 ms** | none |
| iPhone WebKit, 0 ms | 741, 743, 718 | 754, 752, 747 | +9 to +29 ms | none |
| iPhone WebKit, 150 ms | 2811, 2781, 2794 | 2848, 2856, 2908 | +37 to +114 ms (median +75) | none |

The likely cause (inferred) is one extra round trip: the levels are fetched one after another and the named chunk only
after them, while the browser would have fetched the named chunk first and found its imports from it. With a service
worker in control the code comes from the precache, so this is the first-visit case. Evidence: `speed.log`.

### 3. Low: "Close Castiron and open it again" can show when waiting would be enough
`lifecycle.ts:146`. The second failure comes as little as 2 s after the first (at once on an `online` event). A short
stall with `navigator.onLine` still true shows the message although the next retry would succeed. In the probe it
appeared about 2 s after the first attempt.

### 4. Low: the fix can stop working silently, and only the engine is covered
`apps/web/vite.config.ts:319`, `shared.ts:119`.
- If the placeholder is not replaced (plugin removed, or a name with a capital or hyphen, which `[a-z]+` does not
  match), `importDepsFirst` loads nothing first and nothing fails at build time.
- The forced test would catch this for the **engine** list on the WebKit projects. No test or build check covers the
  **lifecycle** or **account** lists. A check in `check:bundle` (no `__SYNC_DEPS_` left, and three non-empty lists)
  would cover them.
- By reading the code (not run): renaming `sync/<name>.ts` without the placeholder throws at build; a cycle among the
  lazy chunks overflows `levelOf`, so the build fails, with an unhelpful error; splits and merges are followed because
  the lists come from the real chunk graph. Dev and unit tests load nothing first, by design.

## Part 1 items

| Item | Result |
|---|---|
| 1. Cause | **Confirmed** by my own probe (`cause.mjs`, `probe-cause.log`): in WebKit 27.2 (iPhone and desktop) a failed static dependency stays failed for the root; Chromium 159 fetches it again. A failed `import()` by name is fetched again in both, so loading dependencies by name works. One difference from the author's table: a `?query` on the root loaded fine in my probe, where the dependency was fetched under its own unchanged URL. |
| 2. `syncChunkDeps` | Real tip build: lifecycle, engine and account lists are complete and correctly ordered, no placeholder left (`graph.mjs`, `graph-tip.log`). See finding 4. |
| 3. Correctness | No fault found. Evaluations stay serialized, so no double engine start; the forced test shows no record lost or doubled. Sign-out waits behind a running load, as before (code reading). Protocol, encryption, data format and CSP are untouched by the diff. Sign-out, account change and two tabs during a load were not driven in a browser. |
| 4. Message | **Fails**: findings 1 and 3. It does clear after a successful load (unit test). The wording is plain. |
| 5. Speed | **Fails** in one of four cases: finding 2. |
| 6. Tests | The test changes only add waits and one test; no assertion was removed. The forced test **fails on the `0b6204cf` build on iPhone and desktop WebKit** (Chromium passes) and passes 3 of 3 projects on the tip (`forced-base.log`, `forced-tip.log`). |

## Author's claims
The pass counts in `ch1-review/.shots/sync-load/` match the note: 360 unit files (5289 passed, 3 skipped), 185 browser
tests passed and 4 skipped, forced 9 of 9, 40 of 40 for both repaired tests. I did not rerun those.

## Unproven
- The whole gate and the full browser suite on this tip.
- A real iPhone or a real flaky network.
- The repaired tests' steadiness (author's runs only), and the stated cause of the FD-9 fault.
- Screen reader behaviour with real VoiceOver; the announcements were read from the DOM.
- On the base build this state would presumably show "Synced" without changing (code reading, not run). The flapping
  is new.

## Logs
`.shots/sync-load-review/` (ignored): both builds (`dist-base`, `dist-tip`), probes, job scripts and results. Keep until
checked.
