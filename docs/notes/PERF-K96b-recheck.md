# PERF-K96b Re-check (Round 3)

- **Checked branch:** `origin/Kav1n/perf-k96b` at `d755398` (diff `0f89fbe..d755398`: 3 commits, 4 files)
- **Check branch:** `Kav1n/perf-k96b-recheck` (re-check note only; zero app or test edits)
- **Checker:** Antigravity (`gemini-4-neon`)
- **Date:** 2026-12-09
- **Verdict:** **PASS WITH NITS** (ready for full CI and Batch 17 gate)
- **Counts:** 0 blocking, 0 major, 0 minor, 1 nit

## Status of previous review findings (`bb3ff7c`)

- **M-1 (`apps/web/src/db/derived.ts:149-198`):** **FIXED.**
  - `readState` (`derived.ts:48-61`) returns `{ key, row, versions }`, and `state = live?.key === key ? live :
    undefined` (`derived.ts:169`) ensures a `useLiveQuery` row from another key always renders as `loading` (`sig =
    null`, `fresh = false`, `hasValue = false`), with zero frames showing the old key's value and no premature
    `computedKeys.add(key)` or `fresh` mark.
  - `computedKeys` (`Set<string>`) and `awaitingKey` (`string | null`) preserve the K68 rule (`revalidateOnWrite:
    false` computes at most once per key per mount once it has a value; `A -> B -> A` does not recompute `A`) and fix
    2's rule per key. A late result for an old key writes only its own DB row; a late failure of an old key finds
    `awaitingKey.current !== oldKey` and `active === false`, so it only logs `compute.failed` and never touches the new
    key's `computedKeys`, `awaitingKey`, or `failed` state.
  - Proven by Break 3a (`4/4` new key-switch tests fail on `0f89fbe`) and Break 3b (`2/7` fail when `state = live`).
- **m-1 (`apps/web/src/features/training/stats.k96b.test.ts:40-59`):** **FIXED.**
  - Added an equal-`order` (`2000`) completed bench set (`85 kg x 6`) with a lower `id` and later `completedAt` than
    the existing `order: 2000` set (`80 kg x 8`). Proven by Break 3d (removing `sets.sort` at `stats.ts:287` fails
    `stats.k96b.test.ts:107` with those two sets swapped in both sessions).

## New findings

1. **[nit] `apps/web/src/features/training/components/ExerciseHistoryPanel.tsx:82-93`,
   `apps/web/src/ui/Feedback.tsx:58`** — On every exercise focus switch in the desktop logger (even returning
   `Bench -> Squat -> Bench`), reading the new `exerciseStats:<id>` row shows
   `<LoadingSkeleton lines={1} label="Loading exercise history" />` for 40–180 ms. `LoadingSkeleton` renders
   `<div role="status" aria-label="Loading exercise history">` (implicit `aria-live="polite"`), producing a brief
   40–180 ms card height collapse/shift above `MuscleMap`/`Notes` and a polite screen-reader announcement on switches
   lasting long enough for AT to queue it.
   - *Suggested fix:* Acceptable trade-off for Batch 17 (keeps ticks off full `sets` scans); optional follow-up can
     keep a tiny per-mount in-memory warm map for recently viewed keys or suppress `role="status"` / skeleton under
     ~200 ms.

## Scope & caller audit (`0f89fbe..d755398`)

- **Scope:** 3 commits (`7ecb7ef8`, `78fa8d53`, `d755398d`), 4 files (`+276 / -19`): `derived.ts`,
  `derived.k96b.test.tsx` (4 tests added; 3 existing untouched), `stats.k96b.test.ts` (12 lines added in `seedHistory`;
  existing assertions untouched), `docs/notes/PERF-K96b.md`. Zero out-of-scope files, zero loosened tests.
- **All 10 production callers of `useDerived`:** `features/training/stats.ts:349` (dynamic `exerciseStats:<id>` or
  constant `exerciseStats`), `features/progress/derived.ts:90,99` (constant), `overview/useRecentPrs.ts:44` (constant,
  `revalidateOnWrite: false`), `features/nutrition/usage.ts:58` (constant), `training/readinessTrend.ts:195` (constant),
  `training/history/workoutSummaries.ts:248` (constant, `revalidateOnWrite: false`), `features/body/data.ts:92`
  (constant), `targets/checkin/tdee-cache.ts:62` (dynamic `tdeeKey(day)`), `db/derived/nutritionDaily.ts:299` (dynamic
  `nutritionDailyKey(from, to)`). No extra computes or render loops; the other two dynamic-key callers (`tdee-cache`,
  `nutritionDaily`) also benefit from eliminating the one-render stale-key flash.
- **Merge fit:** `git merge-tree --write-tree d755398 origin/Kav1n/perf-measure` (`e914c447`) exited `0` (0 conflicts).

## Answers to the two questions

- **5a (40–180 ms `"Loading exercise history"` flash on switch):** Yes, it is a mild visual and screen-reader
  regression compared to the old synchronous full-map switch: `ExerciseHistoryPanel.tsx:87` mounts `LoadingSkeleton`,
  which renders `role="status"` (`Feedback.tsx:58`, implicit `aria-live="polite"`), so each switch collapses the panel
  to 1 line (shifting `MuscleMap`/`Notes` for 40–180 ms) and can announce `"Loading exercise history"` via the polite
  live region. Rated **nit** (Finding 1 above), not blocking Batch 17.
- **5b (4x worst tick 325–352 ms in round 3 vs 191–214 ms in round 2 — from code only):** Round 3 adds **zero
  meaningful work** on the single-key path. For one unchanging key (`ExerciseHistoryPanel` on the perf logger run),
  `readState` adds one property `key` to an existing object with zero extra IDB calls; `live?.key === key` is one
  string equality check per render; `computedKeys` (`Set` of size 1) and `awaitingKey` (`string | null`) replace two
  booleans with O(1) ref checks; and the `useEffect` dependency array is byte-for-byte identical (with `if (sig ===
  null) return` moving earlier). The 325–352 ms ticks (matching the author's same-day 346.6 ms check on `0f89fbe`'s
  `derived.ts`) are host/schedule variance from load-time background work, not Round 3.

## Break checks (all reverted; `git diff HEAD` empty after each)

- **3a (`0f89fbe` `derived.ts`):** `derived.k96b.test.tsx` (load `16.16`) — **4 failed | 3 passed (7)**: all 4 new
  key-switch tests failed (sw1 stuck `computing`, sw2 `runs` `['k96b-sw2-a']`, sw3 `expected true to be false`, sw4
  stuck `computing`).
- **3b (`state = live` in `d755398` `derived.ts`):** `derived.k96b.test.tsx` (load `13.61`) — **2 failed | 5 passed
  (7)**: sw2 (`runs` stayed `['k96b-sw2-a']` because key A's fresh row prematurely added key B to `computedKeys`) and
  sw3 (`expected true to be false`, flashed key A's value `111` under key B).
- **3c (delete `if (awaitingKey.current !== key) awaitingKey.current = null;` at `derived.ts:183`):**
  `derived.k96b.test.tsx` (load `13.61`) — **0 failed | 7 passed (7)**. Why: line 194 checks `awaitingKey.current ===
  key` (so `'A'` never blocks `'B'`), and in sw4 key B finishes and clears `awaitingKey` at line 185 before key A
  rejects. Line 183 only guards the narrow window where key A rejects *while key B is still `loading` (`sig === null`)*
  to avoid one redundant, functionally harmless `setFailed(sigA)` re-render (`sigA !== sigB`); no functional bug is
  missing a test.
- **3d (remove `sets.sort` at `stats.ts:287`):** `stats.k96b.test.ts` (load `14.84`) — **1 failed | 2 passed (3)**:
  `stats.k96b.test.ts:107` failed with equal-order sets swapped (`85 kg x 6` vs `80 kg x 8` in both sessions).

## Commands run

- Break checks 3a–3d (load `16.16 -> 14.84`) — results above; `git diff HEAD` = 0 lines after each.
- `npx vitest run --maxWorkers=2 apps/web/src/db/derived.k96b.test.tsx apps/web/src/db/derived.test.tsx
  apps/web/src/features/training/stats.k96b.test.ts` (load `15.23`) — **3 files, 26 passed** (`4.28s`).
- `npx vitest run --maxWorkers=2 apps/web/src/db apps/web/src/features/training` (load `15.23 -> 12.77`) —
  **71 files, 831 passed** (`120.33s`).
- `npm run typecheck` (load `12.77`) — **PASS** (`exit 0`).
- `LINT_BASE=1485709 npm run lint:changed` (load `13.96`) — **PASS** (`8 changed files`, `exit 0`).
- `npx prettier --check` on the 4 changed files in `0f89fbe..d755398` (load `15.62`) — **PASS**.
- Added lines > 120 chars (`0f89fbe..d755398`) — **0**.
- `git merge-tree --write-tree d755398 origin/Kav1n/perf-measure` (`e914c447`, load `15.62`) — **PASS** (`exit 0`, 0
  conflicts).
