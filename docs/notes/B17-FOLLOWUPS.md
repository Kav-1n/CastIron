# Batch 17 follow-ups (open after the merge)

Batch 17 (merge `3e60438`, pushed 2026-12-09 22:00 UTC) fixed the set-save tail of K96 in quiet runs, timed WebKit
interactions inside the page (K97) and added the report-only cold Today cards measure (K98). These items stay open.
The first group is batch 18.

## Batch 18
- **TEST-RACES:** K102 (`e2e/shell.spec.ts:1157` [Q3-1-7]: wait for the Today cards to finish loading before the
  scroll), K101 (`e2e/account-flows.spec.ts:251`: allow the 401 on `GET /api/account` only after the revoke click,
  with a forced-order check that fails before the fix) and, if it is cheap, the desktop-webkit flake in
  `e2e/account-safety.spec.ts:177` (K42 family: WebKit reports the crypto worker's cut-off load as a page error;
  3 of 3 passed alone).
- **PERF-K99:** the catalog ingestion off the main thread (a module worker), so that a cold first visit on the full
  catalog has no multi-second blocking time.
- **PERF-K100:** a shallower chunk chain for the Today cards (preload or merge their chunks).

## Later
- **Interactions, counted:** the batch 17 gate's interaction step ran at load 12 to 40, so it is report only. A
  counted rerun at a quiet time gives K96 its gate-level set-save numbers and K97 its WebKit numbers.
- **K96 leftovers** (`PERF-K96b.md`): a load-time single-request read of `sets` (caller unnamed) can delay the first
  tick at 4x CPU; the Strength screen still reads all sets (paged); one small derived row per exercise viewed is never
  pruned; a desktop-webkit repeat at a low load.
- **Loading flash** (`PERF-K96b-recheck.md`, nit): on each exercise switch the desktop logger's history panel shows
  `LoadingSkeleton` (`role="status"`, polite) for 40 to 180 ms while the new exercise's row is read: a short height
  shift above the muscle map and a possible screen-reader announcement. Keep recently viewed exercises warm, or show
  the skeleton only after about 200 ms.
- **Performance harness** (`PERF-MEASURE.md`, `PERF-MEASURE-recheck.md`): m5 (make the in-page number Chromium's
  verdict too, so that updates that wait for IndexedDB count there); the re-check nits N1 to N3; the startup lines of
  `scripts/perf/strict-run.sh` step 5 are bare under `set -euo pipefail`, so a failed report-only startup run stops the
  gate (wrap them like step 2b); the in-page probe throws if the tick's predicate lags more than 1 s (first at 4x CPU).
- **Server (K103):** the host fix `loginctl enable-linger kav1nraavii` is the owner's call; until then every long
  Playwright or Lighthouse run goes under `dbus-run-session --`.
