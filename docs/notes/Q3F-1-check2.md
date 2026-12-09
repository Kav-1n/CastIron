# Q3F-1 Fix Round 2 Check

- **Branch reviewed:** `origin/Kav1n/q3f-1-shell` at `3d17c4bc8a9ecc1746d61a7f65d9fe9a778a2f58` (`cf00e0e` + `3d17c4b` on top of `7dd43dd`)
- **Prior re-check:** `docs/notes/Q3F-1-recheck.md` on `Kav1n/q3f-1-recheck` (`e917ab6`, `FAIL: 0B/2M/1m/1n`)
- **Verdict:** **PASS WITH NITS** (`0 blocking, 0 major, 0 minor, 1 nit`) — ready to merge into Batch 15.

## 1. Scope and State

`git diff --stat 7dd43dd 3d17c4b` touches only the two test files and the hand-off note; **zero app code changed**:

- `apps/web/src/features/progress/TodayCardEntry.retry.test.tsx` (`+4`)
- `e2e/page-header.spec.ts` (`+6 / -4`)
- `docs/notes/Q3F-1.md` (`+46`, new "Fix round 2" section)

Both Batch-15 major findings from the previous re-check are resolved:

- **Re-check M-1 (fixed):** `e2e/page-header.spec.ts:385` replaces `{ path: '/progress', width: 390, height: 844, zoom: '200%', pinned: false }` with `{ path: '/settings', width: 667, height: 375, zoom: '200%', pinned: false }`, keeping `/progress @ 390x844/100%` (`pinned: true`) and both `/today` phone-portrait unpin cases (`390x844/200%` and `320x568/200%`).
- **Re-check M-2 (fixed):** `apps/web/src/features/progress/TodayCardEntry.retry.test.tsx:49,69` stubs `navigator.onLine` to `false` while the mocked chunk fails, verifies one grace period and the Retry button, then restores `navigator.onLine` before clicking Retry.

## 2. Findings

### Nits (1)

- **n-1 (`e2e/page-header.spec.ts:385`) — narrow `+8.05 px` (`+2.15 pp`) headroom on `/settings @ 667x375/200%`:**
  At `667x375` with `200%` text, the single-line `<PageHeader sticky title="Settings" />` renders at `101.8 px` (`offsetHeight = 102 px`) against the `93.75 px` (25%) cap — `+8.05 px` (`+8.25 px` on `offsetHeight`) above the unpin threshold. None of the seven Batch-15 branches affect it (exact `101.8 px` in both engines before and after merge), so this does not block merge. However, a future one-step token tweak (e.g., tightening `PageHeader` mobile vertical padding from `pt-3 pb-3` to `pt-2 pb-2`, `-16 px` at 200%, or reducing `--text-xl` from `1.375rem` to `1.125rem`, `-9.6 px` at 200%) would drop it under 25% and flip the assertion.
  - **Fix (optional post-merge):** if `PageHeader` vertical padding or `--text-xl` is tightened later, switch the landscape viewport to `568x320` (the landscape twin of the existing `320x568` case at line 384), where `101.8 / 320 = 31.81%` (`+21.8 px` above the `80 px` cap).

*(Carry-over out-of-scope follow-ups from `docs/notes/Q3F-1-recheck.md` — `m-1` sign-out intent ordering in Q3F-1s's `ManageFlows.tsx`, and `n-1` `/diagnostics` h1 word-break at `320 px / 200%` — remain tracked in `docs/notes/Q3F-1.md`.)*

## 3. Soundness Analysis (Step 2)

### `/settings @ 667x375/200%` measured in both engines

Measured via Playwright (`desktop-chromium` and `iphone-webkit`, bundled `Figtree Variable` webfont, `seedRecords(page, {})`) on both `3d17c4b` standalone and the full 7-branch Batch-15 merge (`tmp/q3f1-c2`):

| Build | Engine | Route @ viewport / zoom | `rectH` | `offsetH` | 25% cap | Share (`rectH`) | Margin vs cap | `data-pinned` / `position` |
|---|---|---|---:|---:|---:|---:|---:|---|
| `3d17c4b` | `desktop-chromium` | `/settings @ 667x375/200%` | `101.8 px` | `102 px` | `93.75 px` | `27.15%` | `+8.05 px` | `false` / `static` |
| `3d17c4b` | `iphone-webkit` | `/settings @ 667x375/200%` | `101.8 px` | `102 px` | `93.75 px` | `27.15%` | `+8.05 px` | `false` / `static` |
| `3d17c4b` | `desktop-chromium` | `/settings @ 667x375/100%` | `51.39 px` | `51 px` | `93.75 px` | `13.70%` | `-42.36 px` | `true` / `sticky` |
| `3d17c4b` | `iphone-webkit` | `/settings @ 667x375/100%` | `51.39 px` | `51 px` | `93.75 px` | `13.70%` | `-42.36 px` | `true` / `sticky` |
| `3d17c4b` | `desktop-chromium` | `/today @ 390x844/200%` | `266.59 px` | `267 px` | `211.00 px` | `31.59%` | `+55.59 px` | `false` / `static` |
| `3d17c4b` | `iphone-webkit` | `/today @ 390x844/200%` | `266.59 px` | `267 px` | `211.00 px` | `31.59%` | `+55.59 px` | `false` / `static` |
| `3d17c4b` | `desktop-chromium` | `/today @ 320x568/200%` | `266.59 px` | `267 px` | `142.00 px` | `46.94%` | `+124.59 px` | `false` / `static` |
| `3d17c4b` | `iphone-webkit` | `/today @ 320x568/200%` | `266.59 px` | `267 px` | `142.00 px` | `46.94%` | `+124.59 px` | `false` / `static` |
| `3d17c4b` | `desktop-chromium` | `/progress @ 390x844/200%` | `337.8 px` | `338 px` | `211.00 px` | `40.02%` | `+126.80 px` | `false` / `static` |
| `3d17c4b` | `iphone-webkit` | `/progress @ 390x844/200%` | `337.8 px` | `338 px` | `211.00 px` | `40.02%` | `+126.80 px` | `false` / `static` |
| 7-branch merge | `desktop-chromium` | `/settings @ 667x375/200%` | `101.8 px` | `102 px` | `93.75 px` | `27.15%` | `+8.05 px` | `false` / `static` |
| 7-branch merge | `iphone-webkit` | `/settings @ 667x375/200%` | `101.8 px` | `102 px` | `93.75 px` | `27.15%` | `+8.05 px` | `false` / `static` |
| 7-branch merge | `desktop-chromium` | `/progress @ 390x844/200%` | `169.8 px` | `170 px` | `211.00 px` | `20.12%` | `-41.20 px` | `true` / `sticky` |
| 7-branch merge | `iphone-webkit` | `/progress @ 390x844/200%` | `169.8 px` | `170 px` | `211.00 px` | `20.12%` | `-41.20 px` | `true` / `sticky` |

- **Real unpin case?** Yes. Both engines produce the exact same geometry (`24 px` top padding + `24 px` bottom padding + `52.8 px` `h1` at `44px/52.8px` `Figtree Variable` + `1 px` bottom border = `101.8 px`, `offsetHeight = 102 px`), unpinning reliably (`data-pinned="false"`, `position: static`) and scrolling out of the viewport, while pinning at `100%` (`51.39 px`, `13.70%`). It also directly exercises the bare `<PageHeader sticky title="Settings" />` added by Q3F-1 `m-3`.
- **Could another Batch-15 branch flip it?** No. Inspecting `git diff --name-only 3d17c4b...<branch>` across all seven Batch-15 branches confirms none of them touch `PageHeader.tsx`, `SettingsHost.tsx`, or `--space-3`/`--text-xl`, and the 7-branch merged build measured an identical `101.8 px (27.15%)` in both engines. Sensitivity to future token tweaks is recorded as `n-1`.
- **Is `/progress @ 390x844/200%` covered as pinned anywhere, or should it be?** Currently no E2E spec asserts `data-pinned="true"` on `/progress @ 390x844/200%` (`q3f-3c-progress` `2bbb516` tests `[Q3-3-28]` tab wholeness in `e2e/progress-overview.spec.ts` and `[Q3-3-9]` reflow in `e2e/progress-strength.spec.ts`). `Kav1n/q3f-1-shell` **cannot** assert `pinned: true` for `/progress @ 390x844/200%` standalone, because without `q3f-3c-progress` that header is still `337.8 px (40.02%, unpinned)`. After Batch 15 merges, `/progress @ 390x844/200%` is `169.8 px (20.12%)` in both engines — comfortably below both the 25% cap (`211 px`) and the 22% repin threshold (`185.68 px`). Adding a pinned assertion for `/progress @ 390x844/200%` to `PIN_CASES` (or `e2e/progress-overview.spec.ts`) is an optional post-merge follow-up, not a fix-round-2 requirement.
- **Is the `navigator.onLine` stub restored on every path?** Yes. Line 49 creates `const offline = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)`, line 69 calls `offline.mockRestore()` on the happy path before clicking Retry, and `afterEach` (lines 41–44) runs `vi.useRealTimers(); vi.restoreAllMocks();`. Because `vi.spyOn` registers the getter spy with Vitest's mock registry, `vi.restoreAllMocks()` restores `navigator.onLine` even if an assertion throws between lines 49 and 69, preventing leaks into any other test.

## 4. Batch-15 Throwaway Merge (`tmp/q3f1-c2`, deleted)

Merged all seven Batch-15 branches onto `3d17c4b` with `--no-ff`:

| Order | Branch / SHA | Merge result | Notes |
|---:|---|---|---|
| 1 | `origin/Kav1n/q3f-1k-uikit` (`0ea7fa9`) | **CLEAN** | Auto-merged `e2e/settings-general.spec.ts`, `e2e/shell.spec.ts` |
| 2 | `origin/Kav1n/q3f-1s-account` (`b66655e`) | **CLEAN** | Auto-merged `apps/web/src/features/account/account.test.tsx`, `e2e/account-flows.spec.ts` |
| 3 | `origin/Kav1n/q3f-3c-progress` (`2bbb516`) | **CLEAN** | Auto-merged `apps/web/src/ui/ChartContainer.tsx` |
| 4 | `origin/Kav1n/r1-fix` (`f72cfe0`) | **CLEAN** | Auto-merged `e2e/nutrition-diary.spec.ts` |
| 5 | `origin/Kav1n/q3f-2-food` (`204f20b`) | **TRIVIAL CONFLICT** | EOF-appended tests vs `q3f-1k-uikit` in `e2e/nutrition-add.spec.ts` and `e2e/nutrition-diary.spec.ts` (zero overlap with `q3f-1-shell` or app code); resolved by keeping both test blocks |
| 6 | `origin/Kav1n/q3f-4-body` (`b6aecc4`) | **TRIVIAL CONFLICT** | EOF-appended tests vs `q3f-1k-uikit` in `e2e/body-measure.spec.ts` and `e2e/onboarding-flow.spec.ts` (zero overlap with `q3f-1-shell` or app code); resolved by keeping both test blocks |
| 7 | `origin/Kav1n/q3f-3d-hub` (`03a4dee`) | **CLEAN** | No auto-merges or conflicts |

- Zero conflicts involved `Kav1n/q3f-1-shell` or any application source file.
- `nice -n 10 npm run build` succeeded on the 7-branch merge (`7ea4464`).
- `e2e/page-header.spec.ts` passed **2/2** on `desktop-chromium` and **2/2** on `iphone-webkit` (both K60 including Food diary 150% and the pin guard).
- `TodayCardEntry*` Vitest passed **2/2** files (2/2 tests).
- **R1 `onLine` break-and-revert on the merge:** removing the `navigator.onLine` spy from `TodayCardEntry.retry.test.tsx` caused the test to **FAIL** at line 64 (`Unable to find an accessible element with the role "button" and name /try again|retry/i`; rendered `<div data-testid="today-progress">Progress card</div>` because R1's `quietChunk` auto-retried online). Restoring with `git checkout -- apps/web/src/features/progress/TodayCardEntry.retry.test.tsx` made it **PASS** (1/1).
- Switched back to `Kav1n/q3f-1-check2` and deleted `tmp/q3f1-c2`.

## 5. Standalone Checks on `Kav1n/q3f-1-check2` (`3d17c4b`)

- `npm run typecheck`: **PASS** (0 errors across all workspaces, root, and `e2e/tsconfig.json`).
- `LINT_BASE=7dd43dd3076718b005358cfda49774005de21b9d npm run lint:changed`: **PASS** (2 changed files, 0 warnings/errors).
- `npx prettier --check e2e/page-header.spec.ts apps/web/src/features/progress/TodayCardEntry.retry.test.tsx`: **PASS**.
- Standalone `TodayCardEntry*` Vitest: **PASS** (2/2 files, 2/2 tests).
- Standalone `e2e/page-header.spec.ts` (`desktop-chromium`): pin guard **PASS** (11.1 s); K60 **FAIL** only on the known pre-existing `Food diary (150%) (/food @ 320/150%): title height/lineHeight < 1.6 (single line)` (`Received: 2`), which passes once `q3f-2-food` (`204f20b`) is merged (confirmed above).

## 6. Command Log

| Command | Context | Load (1 m) | Result |
|---|---|---:|---|
| `git diff --stat 7dd43dd 3d17c4b` | `3d17c4b` | — | 3 files (`TodayCardEntry.retry.test.tsx`, `page-header.spec.ts`, `Q3F-1.md`), 0 app files |
| `nice -n 10 npm run build` | `3d17c4b` | `46.88` | **PASS** (13 s) |
| `npm run typecheck` | `3d17c4b` | `43.92` | **PASS** |
| `LINT_BASE=7dd43dd3076718b005358cfda49774005de21b9d npm run lint:changed` | `3d17c4b` | `43.92` | **PASS** (2 files) |
| `npx prettier --check e2e/page-header.spec.ts apps/web/src/features/progress/TodayCardEntry.retry.test.tsx` | `3d17c4b` | `43.92` | **PASS** |
| Inline Playwright Chromium + WebKit header probe (5 viewports/routes) | `3d17c4b` | `40.46` | **PASS** (`/settings @ 667x375/200%` = `101.8 px`, `27.15%`, unpinned in both engines) |
| `nice -n 10 npm run build` | `tmp/q3f1-c2` (7-branch merge) | — | **PASS** (18 s) |
| `nice -n 10 timeout 300 npx playwright test e2e/page-header.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | `tmp/q3f1-c2` | `40.87` | **PASS** (2/2, 25.1 s) |
| `nice -n 10 timeout 300 npx playwright test e2e/page-header.spec.ts --project=iphone-webkit --workers=1 --retries=0 --trace=off` | `tmp/q3f1-c2` | `44.87` | **PASS** (2/2, 1.1 m) |
| `(cd apps/web && npx vitest run --maxWorkers=2 src/features/progress/TodayCardEntry*)` | `tmp/q3f1-c2` | `50.66` | **PASS** (2/2 files, 2/2 tests) |
| Break (remove `navigator.onLine` spy) + Vitest `TodayCardEntry.retry.test.tsx` | `tmp/q3f1-c2` | `49.56` | **FAIL** as expected (R1 online auto-retry skipped Retry button) |
| Revert `TodayCardEntry.retry.test.tsx` + Vitest `TodayCardEntry.retry.test.tsx` | `tmp/q3f1-c2` | `48.16` | **PASS** (1/1) |
| Inline Playwright Chromium + WebKit header probe (`/settings`, `/progress`) | `tmp/q3f1-c2` | `48.47` | **PASS** (`/settings` `101.8 px` unpinned; `/progress` `169.8 px` pinned in both engines) |
| `nice -n 10 npm run build` | `3d17c4b` | `46.30` | **PASS** (rebuilt standalone dist) |
| `(cd apps/web && npx vitest run --maxWorkers=2 src/features/progress/TodayCardEntry*)` | `3d17c4b` | `46.30` | **PASS** (2/2 files, 2/2 tests) |
| `nice -n 10 timeout 300 npx playwright test e2e/page-header.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | `3d17c4b` | `46.58` | Pin guard **PASS** (11.1 s); K60 **FAIL** only on known `Food diary (150%)` |
