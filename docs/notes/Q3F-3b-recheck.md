# Q3F-3b Re-check — Fix Round Verification

- **Branch reviewed:** `Kav1n/q3f-3b-routines` (re-check branch `Kav1n/q3f-3b-recheck`)
- **Base commit (initial review tip):** `d288f5b37a90e9c2422662d5e6efd087d7aa734e`
- **Fix-round tip:** `aa4677774dcb76b599153a1d74b30df06dc73031` (5 commits: `5160cc6`, `5878092`, `8473d0b`, `1c2298a`, `aa46777`)
- **Date:** 2026-12-09
- **Verdict:** **PASS**
- **Counts:** `0 blocking, 0 major, 0 minor, 0 nit`

## Summary

Every finding from the initial Q3F-3b review (`M-1`, `m-2`, `m-3`, `m-4`, `m-5`, `n-7`, `n-8`) is resolved cleanly in `d288f5b...aa46777`, `n-6` is recorded as a follow-up without touching `programs/actions.ts`, both new regression guards (`M-1` on `iphone-webkit` and `n-7` in Vitest) failed when broken against `d288f5b` and passed when restored, static checks and bundle budget (`185.72 KB` gzip, `14.28 KB` headroom) pass, and both the author's screenshots and our own Q3-0 WebKit capture confirm zero overlap, clipping, or stray separators at 320 px and 390 px with 200% text.

## Scope check (`d288f5b...aa46777`)

`git diff --stat d288f5b37a90e9c2422662d5e6efd087d7aa734e...aa4677774dcb76b599153a1d74b30df06dc73031` touches **8 files** (`+585 / -41`), all within Q3F-3b's own file list:

1. `apps/web/src/features/training/routines/RoutineEditorView.tsx`
2. `apps/web/src/features/training/routines/activeWorkoutGuard.tsx`
3. `apps/web/src/features/training/progression/ReadinessPromptFallback.tsx`
4. `apps/web/src/features/training/progression/useReadinessStart.tsx`
5. `apps/web/src/features/training/programs/b6b1-integration.test.tsx`
6. `apps/web/src/features/training/progression/useReadinessStart.chunk.test.tsx`
7. `e2e/training-routines.spec.ts`
8. `docs/notes/Q3F-3b.md`

Verified zero changes to configs, console guard, `e2e/support/**`, `quietLazy`, coordinator-owned docs, or `apps/web/src/features/training/programs/actions.ts`.

## Findings

None (`0 blocking, 0 major, 0 minor, 0 nit`).

## Soundness checks (`3a`–`3g`)

- **3a (`M-1` — collapsed set row wrapping & accessible name):** Verified in `apps/web/src/features/training/routines/RoutineEditorView.tsx:1027-1067`. The row button uses `flex-wrap items-baseline gap-x-2 gap-y-0.5` (`:1034`), keeps the chevron and `Set {setNumber}` inside `inline-flex shrink-0 items-center gap-1.5` (`:1036`), and places the summary in `min-w-0 flex-[1_1_8rem] flex-wrap items-baseline` (`:1053`). At 100% text (`8rem = 128 px`) the summary stays beside `Set 1` at 390 px and 1440 px; at 200% text (`8rem = 256 px`) it wraps cleanly under `Set 1` at 390 px and 320 px while staying inside the button beside the 44 px remove button. Each summary part renders in `whitespace-nowrap` with its own trailing `' ·'` except the last, preceded by `' '` when `partIdx > 0` (`:1054-1065`), and `<span className="sr-only">,</span>` (`:1049`) keeps the accessible name `"Set 1, Working · 8–12 reps · RIR 2"` with no doubled or missing separator and no leading dot on wrapped lines. `e2e/training-routines.spec.ts:312-388` (`[Q3F-3b M-1]`) explicitly asserts all rows start collapsed (`getByRole('button', { name: /^Set \d+/, expanded: true })` count `0` and `aria-expanded="false"`).
- **3b (`m-3` — invalid stored distance, Save guard, error clearing, and navigation state):** Verified in `apps/web/src/features/training/routines/RoutineEditorView.tsx`:
  - `saveBlockedByGuard` (`:402-417`) keeps Save enabled only when `currentSizeGuard.code === 'invalidSchema' && hasInvalidStoredDistance`.
  - `handleSave` (`:637-710`) runs `validateDraftSlots`, opens offending distance rows via `setOpenSetRows` (`:686`) and returns early (`:687`); once distances are valid, `:700-704` still runs `validateRoutineSizeGuard(record)` before `put('routines', record)` (`:709`), so no invalid record can be written even if another schema error coexists with a bad stored distance.
  - `toggleSetRow` (`:561-586`) clears `ROUTINE_COPY.invalidDistance` only when `closing && !otherRowOpen && slot.sets.every((ps) => ps.distance === null || ps.distance.value > 0)` — it never clears load-increment errors and never clears while another invalid distance remains.
  - `prevSyncKey !== syncKey` (`:351-364`, where `syncKey = existing ? "${existing.id}:${existing.hlc}" : 'new'` at `:295`) resets `openSetRows` whenever the routine ID changes (`/train/routines/A` → `/train/routines/B`) and preserves open rows only for Save/sync updates on the same routine.
  - `handleRemoveSlot` (`:526-535`) prunes both `openSetRows` and `slotErrors`.
- **3c (`m-4` — `aria-controls` on collapsed set rows):** Verified at `apps/web/src/features/training/routines/RoutineEditorView.tsx:1027-1028`: `aria-expanded={isOpen}` and `{...(isOpen ? { 'aria-controls': panelId } : {})}`. Collapsed rows omit `aria-controls`; expanded rows point to the mounted `role="group"` panel (`:1084-1086`).
- **3d (`m-5` — `ReadinessPromptFallback` reset on reopen):** Verified in `apps/web/src/features/training/progression/ReadinessPromptFallback.tsx:101,119-125`. `static getDerivedStateFromProps` resets `failed: false` synchronously when `props.isOpen !== state.wasOpen && props.isOpen`. Subsequent renders while open return `null`, so a real chunk failure after reopening still trips `getDerivedStateFromError` once the grace timer elapses, and `"stays quiet while the page is leaving"` still passes (`5/5` in `useReadinessStart.chunk.test.tsx`).
- **3e (`n-7` — single-flight `"Start without check-in"`):** Verified in `apps/web/src/features/training/progression/useReadinessStart.tsx:48,78-87`. `selectingRef` guards `handleSelect` inside `try { await req.onStart(score); } finally { selectingRef.current = false; }`: it resets on resolution, async rejection, and synchronous throw; closing without selecting never sets it; unmounting drops the ref while `finally` still runs. `"Start without check-in"` cannot be permanently locked.
- **3f (`m-2` & `n-8` — blank workout name and bundle headroom note):** Verified `activeWorkout?.name.trim() || 'Workout'` at `apps/web/src/features/training/routines/activeWorkoutGuard.tsx:66` (covered by `[Q3F-3b m-2]` in `b6b1-integration.test.tsx`). Verified `docs/notes/Q3F-3b.md:245,358` reports `185.72 KB` gzip / `14.28 KB` headroom, matching `npm run check:bundle` byte-for-byte.
- **3g (`n-6` & `sizeGuard.ts` follow-up):** `n-6` is logged as a follow-up in `docs/notes/Q3F-3b.md` and `apps/web/src/features/training/programs/actions.ts` is untouched. **Ruling on the `sizeGuard.ts` follow-up (`sizeGuard.ts:96` raw Zod message `"Too small: expected number to be >0"` in the top warning banner for a corrupted/synced stored `distance <= 0`):** **may wait until after release.** Normal UI writes cannot create `distance <= 0`, `m-3` keeps Save enabled and surfaces the plain-English slot error banner while opening the offending set row, and `sizeGuard.ts` is outside Q3F-3b's scope.

## Break-and-revert checks

1. **`n-7` (`useReadinessStart.tsx`):**
   - **Broken (`d288f5b:useReadinessStart.tsx`):** `nice -n 10 npx vitest run --maxWorkers=2 apps/web/src/features/training/progression/useReadinessStart.chunk.test.tsx` (loadavg `57.20 56.82 48.39`) → **FAIL 1/5** (`a double press of Start without check-in starts one workout (Q3F-3b review n-7)`: `AssertionError: expected "vi.fn()" to be called 1 times, but got 2 times` at `useReadinessStart.chunk.test.tsx:124:21`).
   - **Restored (`aa46777`):** same command (loadavg `53.97 56.06 48.35`) → **PASS 5/5**.
2. **`M-1` (`RoutineEditorView.tsx` on `iphone-webkit`):**
   - **Broken (`d288f5b:RoutineEditorView.tsx`, rebuilt):** `timeout 240 nice -n 10 npx playwright test e2e/training-routines.spec.ts --project=iphone-webkit --workers=1 --retries=0 --trace=off --grep "Q3F-3b M-1"` (loadavg `48.60 54.02 48.17`) → **FAIL 1/1** (`Error: "Working" at 390 px, 200% text — expect(part.right).toBeLessThanOrEqual(geometry.button.right + 1) — Expected: <= 289, Received: 305.456787109375` at `e2e/training-routines.spec.ts:371:36`).
   - **Restored (`aa46777`, rebuilt):** same command (loadavg `51.98 54.10 48.54`) → **PASS 1/1** (`20.4s` test / `30.8s` total).

## Pictures checked

- **Author captures** (`/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ui-glyphs/.shots/Q3F-3b-fix/`):
  - `train-routines-id__text200-dark__320.png` — `> Set 1` on line 1; `Working ·` / `87.5 kg ·` / `5–7 reps ·` / `RIR 2` wrapped inside the row border beside the trash button; zero clipping, overlap, or leading dots.
  - `train-routines-id__text200-dark__390.png` — `> Set 1` on line 1; `Working ·` / `87.5 kg ·` / `5–7 reps · RIR 2` wrapped cleanly inside the row border; zero clipping or overlap.
  - `train-routines-id__loaded-light__390.png` — 100% text light theme; summary sits beside `Set 1` with clean spacing and borders.
  - `train-routines-id__loaded-dark__1440.first.png` and `train-routines-id__loaded-dark__1440.png` — 100% text desktop dark; compact rows with single-line summary beside `Set 1` and sticky volume preview pane.
- **Own Q3-0 WebKit capture** (`.shots/Q3F-3b-recheck/`, captured with `e2e/visual/playwright.visual.config.ts` `train-states.visual.ts --grep "train-routines-id small" --project=iphone-webkit`):
  - `train-routines-id__small-dark__320.png` — 320 px @ 100% text: `> Set 1` with `Working · 87.5 kg ·` / `5–7 reps · RIR 2` neatly beside it, zero clipping or overlap.
  - `train-routines-id__text200-dark__320.png` — matches author capture: `> Set 1` on line 1, whole summary parts with trailing `·` wrapped cleanly below.
  - `train-routines-id__text200-dark__390.png` — matches author capture: `> Set 1` on line 1, whole summary parts with trailing `·` wrapped cleanly below beside the delete button.

## Commands run

| Command | Loadavg (before) | Result | Notes |
|---|---|---|---|
| `nice -n 10 npm run build` | `~50` (initial build) | **PASS** | 4,298 modules, `dist/sw.js` built (`11.04s` + `263ms`) |
| `npx prettier --check <7 changed code files>` | `56.51 52.13 44.29` | **PASS** | All 7 files formatted |
| Line-length audit (`> 120` chars on added lines of 7 code files) | — | **OK** | 3 Tailwind `className` lines in `RoutineEditorView.tsx` (`:1034`, `:1036`, `:1053`) and 2 `it(...)` titles (`b6b1-integration.test.tsx:502`, `useReadinessStart.chunk.test.tsx:128`); matches repo Prettier/Tailwind style |
| `nice -n 10 npm run typecheck` | `56.51 52.13 44.29` | **PASS** | All workspaces + root + `e2e` |
| `LINT_BASE=d288f5b37a90e9c2422662d5e6efd087d7aa734e nice -n 10 npm run lint:changed` | `56.51 52.13 44.29` | **PASS** | 7 changed files, 0 errors/warnings |
| `npm run check:bundle` | `56.51 52.13 44.29` | **PASS** | `185.72 KB` gzip / `200.00 KB` budget (`14.28 KB` headroom) |
| `(cd apps/web && nice -n 10 npx vitest run --maxWorkers=2 src/features/training/routines src/features/training/progression src/features/training/programs/b6b1-integration.test.tsx)` | `60.09 53.62 45.16` | **5/6 files PASS (55/55 tests)** | `deload.test.ts` (14), `hv2-integration.test.tsx` (3), `estimate.test.ts` (10), `useReadinessStart.chunk.test.tsx` (5), `b6b1-integration.test.tsx` (23); `b6b2-integration.test.tsx` failed to load from `apps/web` cwd due to pre-existing `resolve(process.cwd(), 'tools/data/fixtures/exercises.json')` at `:68` (verified identical on `d288f5b`) |
| `nice -n 10 npx vitest run --maxWorkers=2 apps/web/src/features/training/progression/b6b2-integration.test.tsx` (repo root) | `61.62 56.87 47.63` | **PASS (15/15)** | Confirms `b6b2` is green when run from repo root (`50.35s`) |
| Break-and-revert `n-7` (`useReadinessStart.chunk.test.tsx`) | `57.20` (break) / `53.97` (restore) | **FAIL 1/5 → PASS 5/5** | See Break-and-revert section |
| Break-and-revert `M-1` (`e2e/training-routines.spec.ts --project=iphone-webkit --grep "Q3F-3b M-1"`) | `48.60` (break) / `51.98` (restore) | **FAIL 1/1 → PASS 1/1** | Rebuilt before each run; `dist/` restored to `aa46777` |
| `timeout 240 nice -n 10 npx playwright test e2e/training-routines.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | `50.98 52.86 48.79` | **PASS (6/6)** | `1.5m` |
| `timeout 360 nice -n 10 npx playwright test e2e/training-routines.spec.ts --project=iphone-webkit --workers=1 --retries=0 --trace=off` | `55.36 53.81 49.56` | **5/6 passed (1 pre-existing WebKit race)** | All 4 Q3F-3b tests + test 1 passed; untouched test 2 (`[PG-1] routine size guard…` at `:237`) hit WebKit `page.goto("/train/routines/new")` interrupted by navigation to `"/train/routines"` under load `55.36` |
| `timeout 180 nice -n 10 npx playwright test e2e/training-routines.spec.ts --project=iphone-webkit --workers=1 --retries=0 --trace=off --grep "routine size guard"` | `62.06 58.39 52.34` | **PASS (1/1)** | Confirms test 2 failure above was a pre-existing WebKit-under-load navigation race (`42.3s` / `57.8s`) |
| `timeout 240 nice -n 10 npx playwright test e2e/training-programs.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | `59.51 58.54 52.87` | **PASS (7/7)** | `1.0m` |
| `timeout 240 nice -n 10 npx playwright test -c e2e/visual/playwright.visual.config.ts train-states.visual.ts --grep "train-routines-id small" --project=iphone-webkit --workers=1 --retries=0 --trace=off` | `57.09 58.51 53.45` | **PASS (1/1)** | Saved 6 PNGs to `.shots/Q3F-3b-recheck/` (`52.5s` / `1.0m`) |
