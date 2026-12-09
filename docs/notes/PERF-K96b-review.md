# PERF-K96b Review

- **Reviewed branch:** `origin/Kav1n/perf-k96b` at `0f89fbe` (6 commits across rounds 1–2 on `1485709`, 9 files)
- **Review branch:** `Kav1n/perf-k96b-review` (review note only; zero app or test edits)
- **Reviewer:** Antigravity (`gemini-4-neon`)
- **Date:** 2026-12-09
- **Verdict:** **FAIL** (needs a short fix round for `M-1` and `m-1` before Batch 17)
- **Counts:** 0 blocking, 1 major, 1 minor, 0 nits

## Findings

1. **[major] `apps/web/src/db/derived.ts:149-198` (hit via `WorkoutLoggerPage.tsx:1573`)** — `useDerived` never resets
   `computedOnce` or `awaitingValue` when `key` changes, and does not guard against `useLiveQuery` returning the
   previous `key`'s `state.row` for one render while the new `key`'s `readState` is pending (`isDerivedFresh` does not
   check `row.key === key`). Round 2 switched `useExerciseStats(exerciseId)` from constant `'exerciseStats'` to dynamic
   `'exerciseStats:<id>'`, while `WorkoutLoggerPage.tsx:1573` keeps `<ExerciseHistoryPanel`
   `exerciseId={focusedExercise.id} revalidateOnWrite={!isActive} />` mounted across exercise switches (no
   `key={focusedExercise.id}`).
   - *Evidence (reproduced in Vitest with `revalidateOnWrite: false`):*
     1. Switching `key` from `'ex:A'` to `'ex:B'` while `'ex:A'` is still computing (`awaitingValue.current === true`)
        left `'ex:B'` permanently stuck at `{ status: 'computing', stale: true }` (`runs: ['ex:A']`, never computed
        even after `'ex:A'` resolved and 200 ms elapsed). On the desktop logger, focusing a second exercise before the
        first finishes leaves the inspector stuck on `"Loading exercise history"` forever.
     2. Switching `key` from a finished `'ex:A'` (`computedOnce.current === true`) to `'ex:B'` whose cached row is
        stale (`value: 0`, actual `1`) never recomputed `'ex:B'` (`runs: ['ex:A']`, stuck on
        `{ value: 0, status: 'stale', stale: true }`). Stale per-exercise history is not recomputed when focusing a
        second exercise during an active workout.
   - *Suggested fix:* Return `{ key, row, versions }` from `readState` and treat `state === undefined || state.key !==
     key` as `loading` (`sig = null`, preventing a one-render flash of key A's value or `fresh` setting `computedOnce`
     for key B); track `keyRef.current` in `useDerived`, resetting `computedOnce.current = false` and
     `awaitingValue.current = false` whenever `key` changes and guarding `.catch` with `keyRef.current === key`. Add
     both key-switch regression tests to `apps/web/src/db/derived.k96b.test.tsx`.
2. **[minor] `apps/web/src/features/training/stats.k96b.test.ts:40-59`** — Dropping the `id` sort at
   `apps/web/src/features/training/stats.ts:287` does not fail `stats.k96b.test.ts` (all 3 tests still pass,
   `BREAK3A_RC=0`). Although line 40 notes *"Ids in reverse completion order, so the index order differs from the id
   order"*, the two working sets (`ids[1]`, `ids[2]`) have distinct `order` values (`2000`, `3000`), and
   `computeAllExerciseStats` (`stats.ts:175`) sorts each session's sets by `a.order - b.order`, masking the missing
   `id` sort. (Narrowing the index range upper bound does fail test 2.)
   - *Suggested fix:* Give two completed working sets in the same workout equal `order` (e.g. `2000`) with distinct
     weights/reps and reversed `id` vs `completedAt` order, so `stats.ts:175`'s stable sort relies on `id` order and
     dropping `stats.ts:287` fails the equality test.

## Scope & round-2 deep checks (`1485709..0f89fbe`)

- **Scope:** 6 commits, 9 files (`+765 / -25`): `derived.ts`, `derived.k96b.test.tsx`, `housekeeping.paged.test.ts`
  (K96 nit 1: `expired[600]` -> `expired[4]`), `db/index.ts`, `read/records.ts`, `read/records.paged.test.ts`,
  `stats.ts`, `stats.k96b.test.ts`, `docs/notes/PERF-K96b.md`. Zero out-of-scope files, zero leftovers from dropped
  `lib/writeActivity.ts`, zero unused helpers (`listAllPaged` is used by `readAllExerciseStats` for `StrengthDetail`),
  zero loosened existing tests, no perf/schema/UI edits.
- **Same values & `sets.completedAt` audit:**
  - `computeAllExerciseStats` (`stats.ts:97-212`) and `packages/core/src/training/stats.ts:9-50` have no cross-exercise
    set dependencies (bodyweight resolves from `workout.bodyweight` or `bodyMetrics`, never other sets).
  - Every production write path to `sets.completedAt` — logger (`ExerciseSlotCard.tsx:431,591,635,831` via `write.ts`),
    sync pull (`apply.ts:167,171`), import (`transfer.ts:287,469`), seed (`seed.ts:295`), and E2E fixtures — enforces
    `EpochMs.nullable()` (`z.int().min(0)` or `null`, `packages/core/src/schema/common.ts:38`) via `parseRecord`. Zero
    production callers bypass `parseRecord`, and `DB_VERSION = 1` has no migrations. Thus `completedAt` is always `null`
    (omitted by `[exerciseId+completedAt]` and skipped at `stats.ts:117`) or an integer in `0..Number.MAX_SAFE_INTEGER`
    (in the index range). `readExerciseStats(id)` equals `readAllExerciseStats()[id] ?? null` for all valid data.
- **Derived keys (`exerciseStats:<id>`):** `derived` is local-only (`LOCAL_STORE_INDEXES`, never synced/exported).
  `clearUserData` (`db/account.ts:106`) clears the whole `derived` store, `deleteAllData` (`db/account.ts:133`) deletes
  the DB, `calcVersion` mismatch hides and invalidates rows (`derived.ts:40,202`), and `getDerived` records table
  versions before reading. Staleness works on mount/fresh reads; the only gap is dynamic `key` switching (`M-1` above).
- **Callers audit (full-map vs per-exercise):**
  - Per-exercise (`useExerciseStats(id)`): `ExerciseHistoryPanel.tsx:80` (mounted in `WorkoutLoggerPage.tsx:1573,1776`
    and `ExerciseDetailView.tsx:228`) and `features/progress/exercise/ExerciseDetail.tsx:169`.
  - Full-map (`useExerciseStats()`): only `features/progress/strength/StrengthDetail.tsx:269`.
  - `getExerciseStats`: full-map, tests/re-export only (no production caller).
  - No screen mounts both paths together, so a full-map value can never disagree with a per-exercise value on screen.
- **Caller evidence in note:** `docs/notes/PERF-K96b.md:28-50` proves `ExerciseHistoryPanel` -> `useExerciseStats` ->
  `listAll('sets')` caused the 1.3–1.7 s 4x / 0.4 s iPhone read-only `[sets]` block; the separate load-time
  single-request `[sets]` read (#33/#36) remains honestly documented as an open item.
- **UI & inspector timing:** `e2e/training-logger.spec.ts` passed on `desktop-chromium` (`17 passed, 7 skipped`;
  `K68 F1` and `Q3-3-5` pass) and `iphone-webkit` (`21 passed, 3 skipped`). Our UI probe confirmed the desktop inspector
  (`1440x900`) rendered `Barbell Bench Press — history` + `Personal records` in `1,796 ms` (`< 2 s` even at load
  `19.63`, `overflow: false`) and the phone history sheet (`390x844`) opened in `1,080 ms` (`overflow: false`).
- **Merge fit:** `git merge-tree --write-tree 0f89fbe origin/Kav1n/perf-measure` (`e914c447`) exited `0` (0 conflicts).

## Break checks (all reverted; `git diff HEAD` empty after each)

- **Break 1 (`1485709` `derived.ts` & `stats.ts`):** `derived.k96b.test.tsx` + `stats.k96b.test.ts` (load `28.52`) —
  **4 failed | 2 passed (6)**: `k96b-ticks` (`expected 2 to be 1`), `readAllExerciseStats` (`toArray` called 1 time),
  and both `readExerciseStats` tests (`readExerciseStats is not a function`).
- **Break 2 (staleness rule: record `inputs` after `compute` in `getDerived`):** `derived.k96b.test.tsx` +
  `records.paged.test.ts` (load `28.52`) — **3 failed | 4 passed (7)** (`isDerivedFresh` returned `true` when stale).
- **Break 3a (drop `sets.sort` in `readExerciseStats` at `stats.ts:287`):** `stats.k96b.test.ts` (load `28.88`) —
  **0 failed | 3 passed (3)** -> logged as Finding 2 (`m-1`).
- **Break 3b (narrow index range upper bound to `2026-12-02`):** `stats.k96b.test.ts` (load `28.88`) —
  **1 failed | 2 passed (3)**: `readExerciseStats(BENCH)` missed `2026-12-03` (`maxLoadKg: 90` vs `95`).
- **Break 4 (remove `&& queued[i] === undefined` in `housekeeping.ts:107`, K96 nit 1):** `housekeeping.paged.test.ts`
  (load `29.03`) — **1 failed | 1 passed (2)**: `expected 1199 to be 1198`.

## Perf (`scripts/heavy.sh timeout 900 npm run perf:interactions -- --project=<p>`)

- **`desktop-chromium` run 1 (COUNTED):**
  - 1x (`loadStart 10.78 -> 8.63`): persist `p50 34.3`, **`p95 70.0`** (`< 100` & `< 84 ms`), `max 137.0`; UI `p95 40`.
    - `samplesMs`: `27.3, 137, 70, 66.7, 60.6, 60.7, 51.5, 32.4, 32, 38.2, 33.1, 34.6, 48.5, 33.7, 38.1, 31.2, 34.3,
      31.9, 30.7, 17.8`.
  - 4x (`loadStart 8.63 -> 16.17`): persist `p50 104.3`, `p95 193.0`, **`max 200.6`** (`<= 600 ms`); UI `p95 48`.
    - `samplesMs`: `200.6, 193, 180, 146.5, 134.5, 141, 174.4, 82, 118.7, 87.2, 90.7, 101.3, 102.6, 101, 106, 117.3,
      87, 104.3, 89.8, 104`.
  - Author counted runs (`load 6.79 / 6.97`): 1x `p95 67.7 / 93.7`, 4x `max 191.2 / 213.9`.
- **`desktop-chromium` run 2 (report only, `loadStart 15.52 / 13.64`):**
  - 1x: persist `p50 31.4`, **`p95 89.6`** (`< 100 ms`), `max 180.9`; UI `p95 32`.
    - `samplesMs`: `180.9, 89.6, 84.6, 88.2, 61.8, 38.7, 39, 31.2, 32.4, 34.1, 31.4, 30.3, 41, 28.1, 28.8, 27.1, 16.5,
      15.9, 17.2, 17.2`.
  - 4x: persist `p50 95.2`, `p95 176.3`, **`max 187.2`** (`<= 600 ms`); UI `p95 48`.
    - `samplesMs`: `171.2, 84, 149.5, 187.2, 171.6, 156.4, 176.3, 117.6, 135.4, 99.2, 81.2, 109.6, 79.1, 90.3, 81.8,
      94.3, 87.7, 59.3, 95.2, 79.4`.
- **`iphone-webkit` (COUNTED, `loadStart 11.5 -> 19.83`):**
  - 1x: persist `p50 18.0`, **`p95 31.0`** (`< 100 ms`, better than round 1's `45 ms`), `max 53.0`; UI `p95 126`.
    - `samplesMs`: `53, 29, 24, 23, 24, 23, 17, 17, 17, 17, 18, 31, 15, 19, 18, 17, 20, 17, 18, 15`.
  - Author counted (`load 6.11`): `p95 35`, `max 48`.
- **`desktop-webkit` (report only, `loadStart 19.86 -> 20.83`; host stayed > 12 while another project held slot 1):**
  - 1x: persist `p50 21.0`, **`p95 45.0`** (`< 100 ms`), `max 48.0`; UI `p95 185`.
    - `samplesMs`: `48, 45, 21, 32, 34, 18, 17, 18, 33, 25, 16, 18, 10, 18, 28, 11, 23, 21, 23, 15`.
  - Author counted (`load 11.41 -> 16.65`): `p95 28`, `max 46` (round 1 at `load 5.27`: `21 ms`).

## Commands run

- `df -h /` — `19G` free (`61G` total, `43G` used, `70%`).
- Throwaway `useDerived` probe (`_derived-key-switch-probe.test.tsx`, deleted) — reproduced `M-1` repro 1 & 2.
- Break checks 1, 2, 3a, 3b, 4 (load `28.52 -> 29.03`) — results above; all reverted (`git diff HEAD` empty).
- `npx vitest run --maxWorkers=2 apps/web/src/db apps/web/src/features/training` (load `21.95 -> 21.54`) —
  **71 files, 827 passed** (`125.45s`).
- `npm run typecheck` (load `21.54`) — **PASS** (`exit 0`).
- `LINT_BASE=1485709 npm run lint:changed` (load `16.02`) — **PASS** (`exit 0`).
- `npx prettier --check` on all 9 changed files (load `14.57`) — **PASS**.
- Added lines > 120 chars (`1485709..0f89fbe`) — **0**.
- `git merge-tree --write-tree 0f89fbe origin/Kav1n/perf-measure` (`e914c447`) — **PASS** (`exit 0`, 0 conflicts).
- `nice -n 10 npm run build` + `npm run check:bundle` (load `13.96`) — **PASS** (`193.21 / 200 KB`, `6.79 KB` headroom).
- `e2e/training-logger.spec.ts` (`E2E_PORT=4966`, `nice -n 10 --workers=1 --retries=0 --trace=off`):
  - `desktop-chromium` (load `14.75 -> 11.27`): **17 passed, 7 skipped** (`1.3m`).
  - `iphone-webkit` (load `11.27 -> 19.63`): **21 passed, 3 skipped** (`2.5m`).
- Throwaway UI timing probe (`_k96b-ui-probe.spec.ts`, deleted): `desktop-chromium` (`1,796 ms`, load `19.63`),
  `iphone-webkit` (`1,080 ms`, load `21.92`) — both **1 passed**.
- `scripts/heavy.sh timeout 900 npm run perf:interactions`: `desktop-chromium` x2 (`2.3m`, `2.4m`), `iphone-webkit`
  (`1.1m`), `desktop-webkit` (`1.5m`) — all passed (`exit 0`), results above.
