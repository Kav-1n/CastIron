# LG-1 fix round check — Equipment add-plate `Pairs` widened to `w-40`

- **Verdict:** **PASS WITH NITS**
- **Counts:** `0 blocking, 0 major, 0 minor, 2 nits`
- **Reviewed branch / commit:** `Kav1n/lg-1-stepper` at `adbdb6562406dba5f92b0471b2452be7e26cbaa8` (3 commits on `c22a599`: `2bcfa90`, `cf7a1c4`, `adbdb65`)
- **Review branch:** `Kav1n/lg-1-fix-check`
- **Author / Reviewer:** Claude Opus (author) / Gemini (reviewer)
- **Date:** 2026-12-09

## Executive summary

The fix round cleanly implements Kavin's 2026-12-09 decision: widening the add-plate `Pairs` `NumberField` from `w-36` (144 px) to `w-40` (160 px) in `EquipmentSettingsSection.tsx:593` keeps `Pairs` side by side (`−`, input, `+` on one row) at 100% text across every tested width from 320 to 1440 px, keeps `Plate weight` and `Pairs` on one line from 375 to 1440 px (including 390 px with the 17 px iPhone Dynamic Type root), and falls back cleanly to stacked at 320 px / 200% text with zero overlap, zero clipping, zero horizontal scroll, and `>= 44 px` controls everywhere.

No blocking, major, or minor defects were found. Two nits are logged below (the pre-existing 2 px vertical offset between `TextField` and `NumberField` that becomes visible now that the two sit side by side, and an optional tightening of the new E2E test); neither requires another fix round before batch-15 merge.

## Step 1 — State and scope

- Clean working tree on `Kav1n/lg-1-fix-check` cut from `origin/Kav1n/lg-1-stepper` (`HEAD` = `adbdb6562406dba5f92b0471b2452be7e26cbaa8`).
- `git diff --stat c22a599 adbdb65` shows **only the 3 expected files**:
  1. `apps/web/src/features/training/settings/EquipmentSettingsSection.tsx` (`+3/-1`: `w-36` → `w-40` + 2-line comment)
  2. `e2e/logger-stepper-overlap.spec.ts` (`+69`: new add-plate side-by-side test)
  3. `docs/notes/LG-1.md` (`+101/-5`: Fix round section and updated tables)

## Findings

| ID | File:line | Severity | Summary |
|---|---|---|---|
| N1 | `apps/web/src/features/training/settings/EquipmentSettingsSection.tsx:574` & `apps/web/src/ui/NumberField.tsx:100,106,113` | Nit | `Pairs` box (46 px) and its label sit 2.0 px higher than `Plate weight` (44 px) and its label; visible at 1× |
| N2 | `e2e/logger-stepper-overlap.spec.ts:321-385` | Nit | New test asserts `Pairs` stays side by side and no overflow, but does not assert `Plate weight` + `Pairs` share one line at 390/1440 px |

### Detailed findings

1. **N1 (Nit) — `EquipmentSettingsSection.tsx:574` & `NumberField.tsx:100,106,113` (2 px vertical misalignment):**
   - **Why it matters:** `TextField` (`TextField.tsx:67`) and `Button` (`Button.tsx:159`) render 44 px tall (`min-h-[44px] border` with `border-box`), whereas `NumberField`'s `<Group className="... border ...">` wraps `h-[44px]` buttons and a `min-h-[44px]` input, making `<Group>` **46 px** tall (`44 + 2 px` top/bottom border). Because the add-plate row (`EquipmentSettingsSection.tsx:574`) uses `items-end`, all bottoms align (`384.6 px` at 390 px), pushing `Pairs`'s top border (`338.6` vs `340.6`) and its `Pairs` label baseline (`330.6` vs `332.6`) **2.0 px higher** than `Plate weight (kg)` (and `Add plate` on 768/1440 px). The step is visible at 1×. It is pre-existing in `NumberField.tsx` and surfaced visually once `Pairs` stayed side by side.
   - **Suggested fix:** Leave for a later UI-kit polish pass (e.g., `items-start` on label-bearing field pairs with matching control heights, or a 44 px outer `<Group>` in `NumberField.tsx` while verifying 44 px tap-target checks still pass).

2. **N2 (Nit) — `e2e/logger-stepper-overlap.spec.ts:321-385` (one-line pairing not explicitly asserted):**
   - **Why it matters:** The new test locks in `Pairs` staying side by side from 320 to 1440 px and catches reverting `w-40` → `w-36` (verified in Step 3), but it would not catch a future edit widening `Pairs` to `w-44` that wrapped `Pairs` below `Plate weight` at 390 px / 17 px root.
   - **Suggested fix:** Optional follow-up: assert `Math.abs(weightBottom - pairsBottom) <= 4` at 390 and 1440 px.

## Step 2 — Soundness on `/settings/equipment` (measured boxes)

### 2a. 100% text across mobile (`iphone-webkit`) and desktop (`desktop-chromium`)

Measured on `/settings/equipment` (16 px default root, plus bonus 17 px iPhone Dynamic Type root check at 375 and 390 px):

| Browser & width | Row width | `Plate weight` box (`left..right`, `w×h`) | `Pairs` group (`left..right`, `w×h`) | Share one line? | `Pairs` side by side? | `Add plate` position | Row / page overflow |
|---|---|---|---|---|---|---|---|
| `iphone-webkit` 320 px | 262 px | `29..157` (`128×44`) | `29..189` (`160×46`) | **No** (see note) | Yes (`0 px` overlap) | 8 px below `Pairs` | `0 / 0 px` |
| `iphone-webkit` 375 px | 317 px | `29..157` (`128×44`) | `165..325` (`160×46`) | **Yes** | Yes (`0 px` overlap) | 8 px below `Pairs` | `0 / 0 px` |
| `iphone-webkit` 390 px | 332 px | `29..157` (`128×44`) | `165..325` (`160×46`) | **Yes** | Yes (`0 px` overlap) | 8 px below `Pairs` | `0 / 0 px` |
| `iphone-webkit` 430 px | 372 px | `29..157` (`128×44`) | `165..325` (`160×46`) | **Yes** | Yes (`0 px` overlap) | 8 px below `Pairs` | `0 / 0 px` |
| `desktop-chromium` 768 px | 622 px | `29..157` (`128×44`) | `165..325` (`160×46`) | **Yes** | Yes (`0 px` overlap) | Same line (`333..437`) | `0 / 0 px` |
| `desktop-chromium` 1024 px | 402 px | `577..705` (`128×44`) | `713..873` (`160×46`) | **Yes** | Yes (`0 px` overlap) | 8 px below `Pairs` | `0 / 0 px` |
| `desktop-chromium` 1440 px | 638 px | `577..705` (`128×44`) | `713..873` (`160×46`) | **Yes** | Yes (`0 px` overlap) | Same line (`881..985`) | `0 / 0 px` |
| _Bonus:_ `iphone-webkit` 390 px, 17 px root | 328.5 px | `30.8..166.8` (`136×44`) | `175.3..345.3` (`170×46`) | **Yes** | Yes (`0 px` overlap) | 8.5 px below `Pairs` | `0 / 0 px` |
| _Bonus:_ `iphone-webkit` 375 px, 17 px root | 313.5 px | `30.8..166.8` (`136×44`) | `30.8..200.8` (`170×46`) | No (`314.5 > 313.5`) | Yes (`0 px` overlap) | Same line as `Pairs` (`209.3..320.2`) | `0 / 0 px` |

- **320 px note:** Inside a 320 px viewport the card's inner width is `262 px`, whereas `Plate weight` (`w-32` = 128 px) + `gap-2` (8 px) + `Pairs` (`w-40` = 160 px) needs `296 px`. That was already true on `c22a599` (`128 + 8 + 144 = 280 > 262`), and `docs/notes/LG-1.md:269` accurately reports `Plate weight`, then side-by-side `Pairs`, then `Add plate` 8 px underneath. Keeping `Pairs` side by side (`>= 154 px`) while preserving the full `"Plate weight (kg)"` label cannot share a 262 px line.
- **17 px iPhone root:** Confirms the author's exact `w-40` vs `w-44` claim at 390 px (`136 + 8.5 + 170 = 314.5 <= 328.5` stays on one line). On 375 px at 17 px root (iPhone SE/mini), it misses one line by 1.0 px (`314.5 > 313.5`), wrapping cleanly with `Add plate` beside `Pairs` and zero overlap/overflow.
- Every plate-row stepper above the add-plate row also measured `0 px` overlap, `0 px` clipping, and `>= 44 px` buttons across every width.

### 2b. 150% and 200% text at 320, 390, and 1440 px

| Browser, width & text | Row width | `Pairs` group (`w×h`) | Layout | Overlap / clip | Row / page overflow | Min control height |
|---|---|---|---|---|---|---|
| `iphone-webkit` 320 px, 150% | 234 px | `234×46 px` | Side by side (`> 186 px` threshold), each control on its own line | `0 / 0 px` | `0 / 0 px` | `44 px` |
| `iphone-webkit` 320 px, 200% | 206 px | `206×95 px` | **Stacked** (`< 218 px` threshold; buttons `102.5×44` / `101.5×44`), each control on its own line | `0 / 0 px` | `0 / 0 px` | `44 px` |
| `iphone-webkit` 390 px, 150% | 304 px | `240×46 px` | Side by side, each control on its own line | `0 / 0 px` | `0 / 0 px` | `44 px` |
| `iphone-webkit` 390 px, 200% | 276 px | `276×50 px` | Side by side (`> 218 px` threshold), each control on its own line | `0 / 0 px` | `0 / 0 px` | `44 px` |
| `desktop-chromium` 1440 px, 150% | 618 px | `240×46 px` | Side by side; all 3 on one line | `0 / 0 px` | `0 / 0 px` | `44 px` |
| `desktop-chromium` 1440 px, 200% | 598 px | `320×50 px` | Side by side; `Plate weight` + `Pairs` on one line, `Add plate` 16 px below | `0 / 0 px` | `0 / 0 px` | `44 px` |

Zero plate-row issues (`plateIssues: []`) across all six combinations.

### 2c. Vertical alignment at 390 px, 100% text (`iphone-webkit`)

Measured exact DOM and text-range boxes at 390×844, 100% text:

- `Plate weight (kg)` `<input>`: `top = 340.6`, `bottom = 384.6`, **`height = 44.0 px`**
- `Pairs` `[role="group"]`: `top = 338.6`, `bottom = 384.6`, **`height = 46.0 px`** → **top starts 2.0 px higher**
- `Plate weight (kg)` `<label>`: box `313.6..334.6` (`21 px`), text range `315.6..332.6`
- `Pairs` `<label>`: box `311.6..332.6` (`21 px`), text range `313.6..330.6` → **baseline sits 2.0 px higher**
- **Visible at 1×?** **Yes.** The 2 px upward shift of both the `Pairs` top border and the `Pairs` label is visibly noticeable at 1× in both the 390 px and 1440 px screenshots (logged as Nit N1; pre-existing height difference between `TextField` 44 px and `NumberField` `<Group>` 46 px under `items-end`).

### 2d. Pounds (`lb`) unit at 320 and 390 px (`iphone-webkit`, 100% text)

Switched mass unit to `Pounds (lb)` on `/settings/general` and measured `/settings/equipment` with label `"Plate weight (lb)"`:

- `320 px`, 100%: `weightLabelText = "Plate weight (lb)"`, `weightInput = 128×44`, `pairsGroup = 160×46` (side by side, `0 px` overlap/clip, `0 / 0 px` overflow, `Add plate` 8 px below `Pairs`, `minControlH = 44`). Identical geometry to `kg`.
- `390 px`, 100%: `weightLabelText = "Plate weight (lb)"`, `weightInput = 29..157` (`128×44`), `pairsGroup = 165..325` (`160×46`) — **shares one line**, side by side, `0 px` overlap/clip, `0 / 0 px` overflow, `Add plate` 8 px below `Pairs`, `minControlH = 44`. Identical geometry to `kg`.

### 2e. Taps, reading & Tab order, and accessible name (`desktop-chromium`, 390 px)

- **Taps to add a plate:** Identical to `c22a599` (enter weight in `Plate weight`, optionally tap `+`/`−` or type in `Pairs`, tap `Add plate` → verified adding `0.5 kg` with `3` pairs immediately renders the new `0.5 kg` row with `"Pairs of 0.5 kg plates"`).
- **Reading / DOM order (`ariaSnapshot` of the add-plate row):**
  `Plate weight (kg)` label → `textbox "Plate weight (kg)"` → `Pairs` label → `group` (`button "Decrease Pairs Pairs"`, `textbox "Pairs"`, `button "Increase Pairs Pairs"`) → `button "Add plate"`.
- **Keyboard `Tab` order:** `input[Plate weight (kg)]` → `input[Pairs]` → `button[Add plate]` (React Aria puts `tabIndex={-1}` on stepper buttons, so `Tab` goes cleanly across the three interactive controls in visual order while `ArrowUp`/`ArrowDown` adjust `Pairs`).
- **Accessible name:** The field keeps its accessible name `"Pairs"` (exact match). (Note: the doubled `"Decrease Pairs Pairs"` / `"Increase Pairs Pairs"` button name is pre-existing in `NumberField.tsx:105,127` from `aria-label` + React Aria's `aria-labelledby`, unchanged from `c22a599`.)

## Step 3 — Break-and-revert (`desktop-chromium`)

- Overwrote `apps/web/src/features/training/settings/EquipmentSettingsSection.tsx` with `c22a599`'s copy (`w-36`), rebuilt (`1.91 s`), and ran `e2e/logger-stepper-overlap.spec.ts --grep "add-plate Pairs stays side by side"` (load 26.01): **1 failed (4.7 s)** with exact 3 failures:
  - `"320px 100%: Pairs is stacked, not side by side"`
  - `"390px 100%: Pairs is stacked, not side by side"`
  - `"1440px 100%: Pairs is stacked, not side by side"`
- Restored `EquipmentSettingsSection.tsx` with `git checkout --`, verified `git diff` empty, rebuilt (`1.70 s`), and re-ran the same test (load 23.38): **1 passed (7.7 s)**.

## Step 4 — Static and bundle checks

- `npx prettier --check apps/web/src/features/training/settings/EquipmentSettingsSection.tsx e2e/logger-stepper-overlap.spec.ts`: **exit 0** (clean).
- Lines over 120 characters: **0 added lines** across both changed files (`0` total in `e2e/logger-stepper-overlap.spec.ts`; `5` pre-existing untouched lines in `EquipmentSettingsSection.tsx`).
- `npm run typecheck`: **exit 0** (all workspaces + root + e2e).
- `LINT_BASE=c22a599 npm run lint:changed`: **exit 0** (2 changed files clean).
- `npm run check:bundle`: **PASS**, **`185.72 KB` gzip** (`550.81 KB` raw, `14.28 KB` headroom) — **+0.00 KB change** from `c22a599` (`185.72 KB`).

## Step 5 — E2E specs (each run alone, `nice -n 10`, `--workers=1 --retries=0 --trace=off`)

- `e2e/logger-stepper-overlap.spec.ts` (`desktop-chromium`, load 27.68): **6 passed** (21.9 s).
- `e2e/logger-stepper-overlap.spec.ts` (`iphone-webkit`, load 32.99): **6 passed** (45.0 s).
- `e2e/settings-general.spec.ts` (`desktop-chromium`, load 40.11): **3 passed** (21.3 s).
- `test-results/` deleted after completion.

## Step 6 — Pictures

- Inspected the author's side-by-side comparison shots in `/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ci-batch-b/.shots/LG-1-fix/side-by-side/` (`equipment-plates__390-light-100.png`, `equipment-plates__390-dark-100.png`, `equipment-plates__1440-dark-100.png`, `equipment-plates__320-light-100.png`, `equipment-plates__320-light-200.png`). Visually, `w-40` looks much cleaner and better balanced than the stacked `w-36` across 390 px and 1440 px while preserving the clean stacked fallback at 320 px / 200% text.
- Captured 8 independent screenshots into `.shots/LG-1-fix-check/` and inspected light/dark representatives:
  - `plates__375-{light,dark}-100.png` (`iphone-webkit`)
  - `plates__430-{light,dark}-100.png` (`iphone-webkit`)
  - `plates__390-{light,dark}-150.png` (`iphone-webkit`)
  - `plates__768-{light,dark}-100.png` (`desktop-chromium`)

## Commands run

All bash commands ran with `source ~/.nvm/nvm.sh && nvm use 26; export CI=; export NPM_CONFIG_FUND=false; export NPM_CONFIG_AUDIT=false; export E2E_PORT=4963`. All Playwright runs used `nice -n 10`, `timeout`, `--workers=1 --retries=0 --trace=off`.

| Command | Result | Load (1/5/15 min) |
|---|---|---|
| `git fetch origin && git switch -c Kav1n/lg-1-fix-check origin/Kav1n/lg-1-stepper` + `git diff --stat c22a599 adbdb65` | `HEAD = adbdb65`, clean tree, 3 files | — |
| `nice -n 10 npm run build` (initial on `adbdb65`) | exit 0 (2.27 s, SW 84 ms, 328 precache) | — |
| `npx prettier --check` (2 files), added lines > 120 check, `npm run typecheck`, `LINT_BASE=c22a599 npm run lint:changed`, `npm run check:bundle` | All exit 0; 0 added lines > 120; bundle 185.72 KB gzip (+0.00 KB) | — |
| Throwaway Step 2a/2b/2c + Step 6 probe (`iphone-webkit`) | All 320/375/390/430 (100%, 17 px, 150%, 200%) boxes measured; 6 PNGs saved | `31.27, 44.28, 40.32` |
| Throwaway Step 2d (`lb` unit) probe (`iphone-webkit`) | 1 passed (7.2 s); 320 & 390 px `Plate weight (lb)` measured | `24.97, 39.34, 39.03` |
| Throwaway Step 2a/2b/2e + Step 6 probe (`desktop-chromium`) | 768/1024/1440 (100%, 150%, 200%) boxes measured; 2 PNGs saved; Tab order & add-plate verified | `32.93, 42.34, 39.95` / `24.95, 37.13, 38.30` |
| Step 3 break-and-revert: `EquipmentSettingsSection.tsx` → `c22a599`, rebuild, `--grep "add-plate Pairs stays side by side"` (`desktop-chromium`) | 1 failed (4.7 s: stacked at 320, 390, 1440 px) | `26.01, 36.23, 37.97` |
| Step 3 restore: `git checkout --`, `git diff` empty, rebuild, `--grep "add-plate Pairs stays side by side"` (`desktop-chromium`) | 1 passed (7.7 s) | `23.38, 34.69, 37.40` |
| `npx playwright test e2e/logger-stepper-overlap.spec.ts --project=desktop-chromium` | 6 passed (21.9 s) | `27.68, 34.95, 37.43` |
| `npx playwright test e2e/logger-stepper-overlap.spec.ts --project=iphone-webkit` | 6 passed (45.0 s) | `32.99, 35.56, 37.56` |
| `npx playwright test e2e/settings-general.spec.ts --project=desktop-chromium` | 3 passed (21.3 s) | `40.11, 36.95, 37.91` |
