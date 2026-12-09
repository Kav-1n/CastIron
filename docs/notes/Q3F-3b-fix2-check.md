# Q3F-3b Fix Round 2 Check (`f76b772`)

- **Branch reviewed:** `origin/Kav1n/q3f-3b-routines` at `f76b772c83dddf222f4f58b655fd1d942c559d47` (2 commits on `aa4677774dcb76b599153a1d74b30df06dc73031`)
- **Review branch:** `Kav1n/q3f-3b-fix2-check` (worktree `/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ui-glyphs-review`, port `4961`)
- **Verdict:** **PASS**
- **Counts:** `0 blocking`, `0 major`, `0 minor`, `0 nit`

---

## 1. Scope & Hygiene

`git diff --stat aa4677774dcb76b599153a1d74b30df06dc73031 f76b772c83dddf222f4f58b655fd1d942c559d47`:
- `apps/web/src/features/training/routines/VolumePreviewPanel.tsx` (`b0e0e5b`, +14 / -13)
- `docs/notes/Q3F-3b.md` (`f76b772`, +90 / -0)

No other files touched. Zero new lines exceed 120 characters in `b0e0e5b` (five untouched pre-existing lines in `VolumePreviewPanel.tsx` remain > 120 chars: lines 77, 92, 93, 121, 129). Prettier, ESLint (`lint:changed`), TypeScript (`typecheck`), bundle budget (`check:bundle`, 185.72 KB gzip, 14.28 KB headroom), and Vitest (`13/13`) all pass.

---

## 2. Findings

None (`0 blocking`, `0 major`, `0 minor`, `0 nit`).

---

## 3. Checks 2a–2d (Exact Code References & Measured Boxes)

All measurements come from live production builds (`npm run build` at `f76b772`) rendered on `desktop-chromium` and `iphone-webkit`.

### 2a. Row geometry at 390 px and 1440 px, including decimal set counts
- **Code:** `apps/web/src/features/training/routines/VolumePreviewPanel.tsx:119-147`
  - Row `<li>` (`:121`): `flex min-h-[36px] flex-wrap items-center gap-x-3 gap-y-1 py-1.5 text-[length:var(--text-sm)]`
  - Muscle label (`:123`): `flex-1 break-words font-semibold text-fg` (no `min-w-0`, keeping `min-width: auto` so the longest word never collides with the metric group)
  - Metric group (`:126`): `ml-auto flex min-w-0 flex-wrap items-center gap-x-2 gap-y-0.5 tabular-nums`
  - Bar (`:129`): `h-1.5 w-[56px] shrink-0 overflow-hidden rounded-full bg-surface-sunken forced-colors:hidden`
  - Set count (`:136`): `min-w-[4.5rem] text-right text-fg`
  - Weekly band (`:141`): `min-w-[5.5rem] text-[length:var(--text-xs)] ${band.toneClass}`
- **Measured boxes (routine view — no weekly band, 6 rows):**
  - Chromium `1440×900` light: `docOverflow = 0`, all 6 rows single-line, `barX = 1259` on every row, `barW = 56`, `countBoxW = 72`, `bandBoxW = null`, 0 overlaps, 0 clips, 0 broken words.
  - Chromium `390×844` light & WebKit `390×844` light: `docOverflow = 0`, all 6 rows single-line, `barX = 229` on every row, `barW = 56`, `countBoxW = 72`, `bandBoxW = null`, 0 overlaps, 0 clips, 0 broken words.
- **Measured boxes (program detail `Upper/Lower 4-day` — weekly band present, 13 rows, naturally including `"14.5 sets"` and `"13.5 sets"`):**
  - Chromium `1440×900` light & dark: `docOverflow = 0`, all 13 rows single-line, `barX = 1163` on every row, `barW = 56`, `countBoxW = 72`, `bandBoxW = 88`, 0 overlaps, 0 clips, 0 broken words.
  - WebKit `390×844` light & dark: `docOverflow = 0`, all 13 rows single-line, `barX = 133` on every row, `barW = 56`, `countBoxW = 72`, `bandBoxW = 88`, 0 overlaps, 0 clips, 0 broken words.
- **Decimal stress test (`"12.5 sets"` + `"6–20 target"`, `"22.5 sets"` + `"Above 20"`, `"100.5 sets"` + `"6–20 target"` injected on program rows):**
  - Chromium `390×844`: `docOverflow = 0`, `barX = 133` across all 13 rows, `countBoxW = 72`, `bandBoxW = 88`, 0 overlaps, 0 clips, 0 broken words.
  - Chromium `1440×900`: `docOverflow = 0`, `barX = 1163` across all 13 rows, `countBoxW = 72`, `bandBoxW = 88`, 0 overlaps, 0 clips, 0 broken words.
  - `min-w-[4.5rem]` (72 px at 100%, 144 px at 200%) holds decimal set counts cleanly without shifting any row's bar x-coordinate.

### 2b. Reflow at 320 px (100% and 200% text, WebKit)
- **WebKit `320×844` @ 100% text (light & dark):**
  - `docOverflow = 0`, 13 rows, `barX = 63` on every row, `barW = 56`, `countBoxW = 72`, `bandBoxW = 88`, 0 overlaps, 0 clips, 0 broken words.
  - Muscle labels (`"Hamstrings"`, `"Quadriceps"`, `"Middle back"`, etc.) stay intact on line 1; the right-aligned metric group (`bar + count + band`) wraps cleanly to line 2 with all 13 bars vertically aligned at `x = 63`.
- **WebKit `320×844` @ 200% text (light & dark):**
  - `docOverflow = 0`, 13 rows, `barX = 49` on every row, `barW = 56`, `countBoxW = 144`, `bandBoxW = 176`, 0 overlaps, 0 clips, 0 broken words.
  - Muscle label sits on line 1, `bar + set count` sits on line 2, and the weekly band (`"6–20 target"` / `"Below 6"`) wraps cleanly to line 3 — no clipping, no horizontal overflow, and bars remain aligned across all 13 rows.
- **WebKit `390×844` @ 200% text (light):**
  - `docOverflow = 0`, 13 rows, `barX = 49` on every row, `barW = 56`, `countBoxW = 144`, `bandBoxW = 176`, 0 overlaps, 0 clips, 0 broken words.

### 2c. Dark mode and forced-colors
- **Dark mode:** Verified visually in WebKit (`320 100%`, `320 200%`, `390 100%`) and Chromium (`1440`). Labels, bars, set counts, and tone-coded bands (`6–20 target` in green, `Below 6` in muted fg) stay legible with clear contrast.
- **Forced-colors (`forcedColors: 'active'`, Chromium `1440×900`):**
  - `VolumePreviewPanel.tsx:129` carries pre-existing `forced-colors:hidden` on the decorative `aria-hidden="true"` bar (unchanged since `aa46777`, per comment `:108-109`: *"decorative, the set count beside it carries the value"*).
  - Measured in `forcedColors: 'active'`: `docOverflow = 0`, `barDisplay = "none"` (`barW = 0`), while set counts (`countBoxW = 72`) and weekly bands (`bandBoxW = 88`) remain visible, crisp, and vertically aligned across all 13 rows with 0 overlaps and 0 clips.

### 2d. Reading order
- Verified in `VolumePreviewPanel.tsx:123-146`: DOM child order inside each `<li>` is muscle name (`:123-125`) → metric group (`:126-146`) containing decorative `aria-hidden="true"` bar (`:127-135`) → set count (`:136-138`) → optional weekly band (`:139-145`). Identical to `aa46777`.

---

## 4. Break-and-Revert Verification (Step 3)

1. Reverted `apps/web/src/features/training/routines/VolumePreviewPanel.tsx` to `aa4677774dcb76b599153a1d74b30df06dc73031` and ran `npm run build`.
2. Ran only TR-6 on `iphone-webkit` (`loadavg 58.17`):
   - **FAIL** (`28.1s`) at `e2e/ui-refresh-training.spec.ts:833`:
     `Error: Program detail at 320 px, 200% text` — expected `{ boxes: 0, page: 0 }`, received `{ boxes: 137, page: 137 }`.
3. Restored `VolumePreviewPanel.tsx` via `git checkout -- apps/web/src/features/training/routines/VolumePreviewPanel.tsx`, confirmed `git diff` was `0` bytes, and ran `npm run build`.
4. Reran only TR-6 on `iphone-webkit` (`loadavg 49.41`):
   - **PASS** (`58.3s`, `1 passed (1.1m)`).

---

## 5. Visual Comparison (Author Images vs Review Captures)

- **Author images inspected** (`/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ui-glyphs/.shots/Q3F-3b-fix2/`, 24 PNGs present; visually inspected 10 key pairs):
  - `before__program-volume__light__320.png` clearly shows the bar overlapping `"Quadriceps"` and `"Hamstrings"`; `before__program-volume__{light,dark}__320-text200.png` show clipped `"6–2..."` / `"Belo..."` bands overflowing the card.
  - All `after__` images (`light`/`dark`, `320`/`390`/`1440`, `100%`/`200%`, program & routine) show clean wrapping, zero overlap, aligned bars, and intact labels.
- **Independent review captures** (`.shots/Q3F-3b-fix2-check/`, 10 PNGs):
  - `program-1440-{light,dark,forced-colors}.png` (Chromium)
  - `webkit-program-320-100-{light,dark}.png`, `webkit-program-320-200-{light,dark}.png`, `webkit-program-390-100-{light,dark}.png`, `webkit-program-390-200-light.png` (WebKit)
  - Row layout, alignment, wrapping, and contrast match the author's `after__` captures identically. (In the tall WebKit element captures, fixed header/bottom-tab chrome overlaps mid-section due to Playwright tile scrolling during `locator.screenshot()`; DOM measurements confirm zero row overlaps and `docOverflow = 0`.)

---

## 6. Commands Run

| Command | Load avg (1m) | Result |
|---|---:|---|
| `npm run build` (initial at `f76b772`) | — | PASS (`4.94s`, SW `166ms`, 328 precache entries) |
| `npx prettier --check apps/web/src/features/training/routines/VolumePreviewPanel.tsx` | — | PASS (`All matched files use Prettier code style!`) |
| `LINT_BASE=aa4677774dcb76b599153a1d74b30df06dc73031 npm run lint:changed` | — | PASS (1 file, 0 errors, 0 warnings) |
| `npm run typecheck` | — | PASS (all workspaces + `e2e/tsconfig.json`) |
| `npm run check:bundle` | — | PASS (`raw 550.81 KB \| gzip 185.72 KB`, `14.28 KB` headroom) |
| `cd apps/web && nice -n 10 timeout 300 npx vitest run --maxWorkers=2 src/features/training/routines` | — | PASS (`2 files, 13 tests passed`, `44.67s`) |
| Scratch measurement/capture spec (`--project=desktop-chromium --workers=1 --retries=0 --trace=off`) | `65.77` | PASS (`1 passed, 1 skipped`, `48.2s`; scratch files deleted) |
| Scratch measurement/capture spec (`--project=iphone-webkit --workers=1 --retries=0 --trace=off`) | `70.58` | PASS (`1 passed, 1 skipped`, `2.1m`; scratch files deleted) |
| Break test: `git show aa46777:VolumePreviewPanel.tsx > ... && npm run build` + `npx playwright test e2e/ui-refresh-training.spec.ts --project=iphone-webkit --workers=1 --retries=0 --trace=off --grep "\[TR-6\] every training route reflows"` | `58.17` | FAIL as expected (`{ boxes: 137, page: 137 }` at `e2e/ui-refresh-training.spec.ts:833`) |
| Restore + `npm run build` + rerun TR-6 (`--project=iphone-webkit --workers=1 --retries=0 --trace=off`) | `49.41` | PASS (`1 passed`, `58.3s`) |
| `nice -n 10 timeout 600 npx playwright test e2e/ui-refresh-training.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | `56.45` | PASS (`27 passed`, `4.7m`) |
| `nice -n 10 timeout 1200 npx playwright test e2e/ui-refresh-training.spec.ts --project=iphone-webkit --workers=1 --retries=0 --trace=off` | `53.19` | `23 passed, 3 skipped, 1 timed out` (`10.2m`): TR-6 **PASSED** (`28.1s`); unrelated `[TR-3] the finish summary scrolls in the sheet body only` hit the 60s timeout under server load |
| Standalone rerun: `nice -n 10 timeout 180 npx playwright test e2e/ui-refresh-training.spec.ts --project=iphone-webkit --workers=1 --retries=0 --trace=off --grep "\[TR-3\] the finish summary scrolls"` | `60.00` | PASS (`1 passed`, `46.5s`) — confirms load-induced timeout, no regression |
| `nice -n 10 timeout 300 npx playwright test e2e/training-programs.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | `54.55` | PASS (`7 passed`, `1.3m`) |
| `nice -n 10 timeout 300 npx playwright test e2e/training-routines.spec.ts --project=desktop-chromium --workers=1 --retries=0 --trace=off` | `49.89` | PASS (`6 passed`, `1.5m`) |

---

## 7. Cleanup & Tree State

- Deleted `test-results/` and temporary scratch Playwright files.
- Kept `.shots/Q3F-3b-fix2-check/` and all existing `.shots/` folders and branches.
- No app or test files modified; commit contains only `docs/notes/Q3F-3b-fix2-check.md` on `Kav1n/q3f-3b-fix2-check`.
