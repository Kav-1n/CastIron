# MM-1 re-review: muscle colours fix round

- **Reviewed:** `Kav1n/mm-1-muscle-colours` at `92e2bec4bb81f73309f14fa766f6f317d2b76630` (fix round on `f8321cf`:
  `37fcc8f` fix, `2bfa160` tests, `92e2bec` note).
- **Against:** the first review `fe83861` (`Kav1n/mm-1-review`) and Kavin's binding values of 2026-12-09 03:45 UTC.
- **Reviewer:** Claude Opus, task `task_70716cc6a150`, 2026-12-09 05:11–05:45 UTC. Review only: no code edits.

## Verdict: PASS WITH NITS (0 blocking, 0 major, 0 minor, 2 nits)

Every finding of the first review is fixed as Kavin decided. The Dark and Dark HC ramps now run grey → amber →
orange → red with exactly the binding hex values in all nine token blocks of both copies. The adjacency exception is
limited to Dark 1.38 and Dark HC 1.43 in both checkers. The calendar uses the accent. The forced-colours legend
rules load eagerly. All three break-and-revert probes fail and recover as they should. Every check and every E2E
run passes, and the branch merges cleanly with all four batch-15 branches. The two nits are about how the
exception is shown in a table and about a test selector. Neither needs another fix round.

## Findings

### N1 (nit): the ramp table shows 1.5:1 as the minimum for the Dark rows that pass at 1.38–1.40

- **Where:** `docs/design/tools/contrast.mjs:608` prints `pair.min` as the only "Min" value. The printed table is in
  `docs/design/tokens.md:111-114`. For example, `--muscle-1` vs `--muscle-0` reads `1.5:1 | … | 1.40:1 | 1.45:1 | PASS`.
- **Why it matters:** a reader sees a 1.40:1 value marked PASS under a 1.5:1 minimum and may think the checker is
  broken, or may "fix" the ramp. The exception is explained in the tokens.css comment (`tokens.css:224`) and in the
  tokens.md summary row, but not next to the numbers. The column already showed only the Light/Dark minimum before
  this round (HC minimums were never printed), so this is a presentation gap, not a wrong check.
- **Suggested fix:** print the per-theme minimum when it differs, for example `1.5:1 (D 1.38, DHC 1.43)`, or add a
  footnote under the ramp rows. Regenerate the tokens.md table.

### N2 (nit): the calendar check in muscle-colours.spec.ts takes the first `svg[role="img"]` on the page

- **Where:** `e2e/muscle-colours.spec.ts:303`.
- **Why it matters:** today the calendar is the first such SVG on `/progress` in this seed, so the check is right and
  it fails when CalendarCard is reverted (break iii). If the Body trends card above it ever draws a chart with
  `role="img"` and data points with circles, the check would read the wrong SVG. Q3F-3c is reworking the overview now.
- **Suggested fix:** scope the query to the calendar, for example the SVG next to `[data-testid="calendar-summary"]`
  or `svg[aria-label="<COPY.overview.calendarLabel>"]`.

### Observations (not findings)

- **Thin margins by design.** Dark `--muscle-3` vs `--muscle-2` is 1.3821:1 against the 1.38 floor, and Dark HC
  `--muscle-2` vs `--muscle-1` is 1.4323:1 against 1.43. Any later change to these hex values will trip the checkers.
  That is the intended lock on Kavin's chosen values.
- **Closest pairs in Dark.** Step 1 (`#704b09`) vs step 2 (`#aa4c0e`), brown vs burnt orange, are the closest
  pair to the eye and for protanopia (ΔE76 7.4 Dark, 7.9 Dark HC on steps 1→2 and 2→3). Kavin accepted this. The
  legend labels and the numeric table carry the values without colour.
- **Author follow-up stays open:** `VolumePreviewPanel.tsx:6` still says "zero red alarm styling" (outside MM-1's
  allowed files).

## Answers to the coordinator's questions

### 1. Scope

- Tree clean; `HEAD` = `origin/Kav1n/mm-1-muscle-colours` = `92e2bec`.
- `git diff --stat f8321cf 92e2bec`: 13 files, +527/−171. These are the 11 MM-1 files, the new
  `MuscleMapLegend.css` (+75) and `CalendarCard.tsx` (+4/−1).
- `CalendarCard.tsx`: the only change is the `fill` line at 156, which Prettier wraps to 4 lines.
- `components.md`: one hunk (`@@ -246,14`), inside §4.8 `MuscleMapSVG` only.

### 2a. Ramps in every block, copies equal, Light unchanged except F6

- `cmp apps/web/src/ui/tokens.css docs/design/tokens.css`: equal.
- Per block (line numbers in `apps/web/src/ui/tokens.css`):

| Block (line) | `--muscle-0..4` | `--muscle-body` | `--calendar-day-active` / `--accent` | `--calendar-day-empty` |
|---|---|---|---|---|
| Light `:root` (27) | `#d0d0d0 #d69c0a #d46410 #be261a #780e0e` | `#d0d0d0` | `#6046b8` / `#6046b8` | `#d0d0d0` |
| Dark media (263), Dark attr (366) | `#3d3d3d #704b09 #aa4c0e #f32b24 #ff6455` | `#3d3d3d` | `#b8a6f8` / `#b8a6f8` | `#3d3d3d` |
| Light HC media (477), attr (575) | `#d0d0d0 #ca9106 #c25408 #a81c12 #5c0808` | `#d0d0d0` | `#442899` / `#442899` | `#d0d0d0` |
| Dark HC (680, 779, 878, 976) | `#363636 #6a4709 #a64a0d #f32b24 #ff6a5c` | `#363636` | `#c8b8ff` / `#c8b8ff` | `#363636` |

- `git diff -U0 f8321cf 92e2bec -- apps/web/src/ui/tokens.css` changes only `--muscle-0..4` in the 6 dark blocks,
  `--muscle-0` in the 2 Light HC blocks (`#c8c8c8` → `#d0d0d0`, F6), the two calendar tokens in all 9 blocks, and
  the ramp comment. Light and the other Light HC values are unchanged.

### 2b. The exception, contrast and CVD numbers, and meaning without colour

- `tokens.contrast.test.ts:262-270` and `contrast.mjs` ramp rows: `darkMin: 1.38, darkHcMin: 1.43` only on the
  four adjacent rows. Light and Light HC use `min`/`hcMin` 1.5. Step 0 vs `--surface-raised` 1.5, span 3.0 and the
  monotonic test are unchanged. Both comments cite "Kavin's 2026-12-09 03:45 UTC decision"; so does
  `tokens.css:224`.
- `node docs/design/tools/contrast.mjs`: rc 0, "85 contrast pairs across 4 themes + 96 CVD pairs (532 checks): ALL
  PASS".
- My own Python recomputation (WCAG 2.2 plus Machado 2009 severity 1.0 on linear RGB, CIELAB ΔE76) matches the
  author's table:

| Theme | Step 0 vs card | Adjacent ratios | Span | Adjacent protan ΔE76 (min) | Adjacent deutan ΔE76 (min) |
|---|---:|---|---:|---|---|
| Light | 1.54 | 1.580 1.531 1.617 1.864 | 7.29 | 70.9 20.8 27.1 19.2 (**19.2**) | 70.6 13.5 17.5 23.8 (**13.5**) |
| Light HC | 1.54 | 1.800 1.657 1.608 1.902 | 9.12 | 68.8 23.3 23.8 22.5 (**22.5**) | 68.7 15.5 17.0 27.6 (**15.5**) |
| Dark | 1.59 | 1.396 1.389 1.382 1.391 | 3.73 | 41.8 7.4 8.2 16.9 (**7.4**) | 41.9 15.2 14.0 16.7 (**14.0**) |
| Dark HC | 1.51 | 1.449 1.432 1.437 1.441 | 4.30 | 40.5 8.5 7.9 19.3 (**7.9**) | 40.5 16.5 15.4 19.4 (**15.4**) |

- **Meaning without colour:** the built-in key reads "No sets … More sets" with the swatches in order. The Volume
  legend labels every step ("None", "Under 6 sets", "6 to 10 sets", "10 to 20 sets", "More than 20 sets"; freshness
  "Fully fresh" … "25% fresh or less"). The table under the map gives the set count and band for every muscle (seen in
  `.shots/MM-1-recheck/volume-page-dark-390.png`). So the Dark protan minimum of 7.4 never carries meaning alone.

### 2c. Red-hue test

- `tokens.contrast.test.ts` "uses saturated red hues for the top two heat steps" checks `--muscle-3` and `--muscle-4`
  in all four palettes: hue within 15° of red and saturation over 60%. Tip values: Light 4.4°/75.9% and 0.0°/79.1%;
  Light HC 4.0°/80.6% and 0.0°/84.0%; Dark 2.0°/89.6% and 5.3°/100%; Dark HC 2.0°/89.6% and 5.2°/100%.
- It fails on the old Dark ramp (break i: "Dark --muscle-3 (#f59322) hue 32.1° should be within 15° of red").

### 2d. Calendar

- Tokens are right in all 9 blocks (table in 2a). Contrast rows exist in both checkers (active vs card 3.0/HC 4.5,
  empty vs card 1.5, active vs empty 3.0/HC 4.5; HC is stricter than the brief asked). Values: active vs card 6.85,
  10.45, 8.10, 10.24; empty vs card 1.54, 1.54, 1.59, 1.51; active vs empty 4.44, 6.78, 5.09, 6.76 (Light, Light HC,
  Dark, Dark HC). The equality test "matches calendar tokens to --accent and --muscle-0, and aligns --muscle-0 with
  --muscle-body" covers all four palettes.
- `CalendarCard.tsx:156-159` uses `var(--calendar-day-active)` / `var(--calendar-day-empty)`.
- **Forced colours** (Chromium emulation, probe): SVG fills are not forced, so a workout day keeps the accent fill
  (Light `rgb(96, 70, 184)`, Dark `rgb(184, 166, 248)`) and an empty day keeps grey (`rgb(208, 208, 208)`,
  `rgb(61, 61, 61)`). The workout day also has the centre dot, a shape cue. They are told apart
  (`.shots/MM-1-recheck/calendar-forced-{light,dark}-390.png`).

### 2e. F3–F7

- **F3:** `MuscleMapLegend.css` is imported by `MuscleMap.tsx:32` (eager). The lazy `muscle-map/MuscleMap.css` is
  imported only by `MuscleMapCanvas.tsx:12` and has no swatch, legend or `volume-legend` rule left (only the header
  comment mentions them), so nothing is duplicated. The build emits `assets/MuscleMap-*.css` as its own preload.
  **First-paint probe:** forced colours on, with the `MuscleMapCanvas` JS/CSS request held (1 request held, the
  placeholder still showing). Every swatch already had its system colours and `forced-color-adjust: none`, the same
  as after the chunk loaded, in the heat key (routine editor), the roles legend (exercise detail) and the Volume
  legend. Heat tiers: `Canvas`+1px `CanvasText`, `Canvas`+2px `Highlight`, `GrayText`, `LinkText`, `Highlight`;
  roles: `Highlight` fill and `Canvas` fill with a `Highlight` border. No empty boxes.
- **F4:** `checkFits(selector, expectedSwatchCount)` asserts 5 for the heat key and the Volume legend and 2 for the
  roles legend. The new freshness block checks fatigued Chest = `--muscle-4`, fresh Abdominals = `--muscle-0` and all
  5 legend swatches, in Light and Dark.
- **F5:** heat-key swatches use `SWATCH_BASE_CLASS` (`h-3.5 w-3.5`). The 320 px / 200% test now asserts
  `swatchScalesAt200` (min swatch ≥ 24 px). TR-6 passes (below).
- **F6:** Light HC `--muscle-0` is now `#d0d0d0` = `--muscle-body`. On the Light HC map, untrained muscles now look
  the same grey as the rest of the body. Before, they were a slightly darker grey (`#c8c8c8`), a faint outline of
  every untrained muscle. Light, Dark and Dark HC already worked this way, so all four themes now match. Step 1 vs
  step 0 in Light HC goes up to 1.80, and step 0 vs card goes to 1.54 (still ≥ 1.5).
- **F7:** no added line over 120 characters in any code file (`git diff 42f749b 92e2bec -- '*.ts' '*.tsx' '*.css'
  '*.mjs'`). The long added lines are Markdown prose and tables in `components.md`, `tokens.md` and `MM-1.md`, as
  before.

### 2f. The author's six sheets (`ui-muscles/.shots/MM-1-fix/compare/`)

- **Dark map at 390, step 1 (`#704b09`):** visible. Glutes, hamstrings and calves in `progress-volume-390.png` read
  as brown against the grey body (`#3d3d3d`, ratio 1.40) and the light outline. My own capture shows the same
  (`volume-map-dark-390.png`).
- **Steps 3 and 4 (`#f32b24`, `#ff6455`):** told apart. Lats/triceps are a saturated red and the chest is a lighter
  coral, in both the volume and the freshness sheets (ratio 1.39, deutan ΔE76 16.7).
- **Body trends skeleton in the before calendar:** timing only. In the Light "before" panel of
  `progress-calendar-390.png` the Body trends card is still loading (skeleton bars). The Dark "before" panel, built
  from the same commit and seed, shows the loaded empty state, the same as both "after" panels. The calendar itself
  is unaffected.
- The 1440 sheets and the routine sheet show the same ramps. The calendar after-panels show accent workout days with
  the dot, in Light and Dark.

## 3. Break-and-revert (each once; tree back at `92e2bec`, `git diff` empty, rebuilt)

| Probe | Broken result | Restored result |
|---|---|---|
| (i) f8321cf Dark ramp only (both copies, Dark media + attr blocks) | Vitest 1 failed / 7 passed: red-hue test ("Dark --muscle-3 (#f59322) hue 32.1°"). E2E `-g "(dark)"` desktop-chromium: 1 failed, "heat tier 1 fill: Expected rgb(112, 75, 9), Received rgb(166, 49, 29)" | Vitest 8/8. E2E pass (full muscle-colours run below, 3/3) |
| (ii) `darkMin: 1.5` in both checkers | Vitest 1 failed / 7: the WCAG row reports the 4 Dark adjacent pairs (1.40, 1.39, 1.38, 1.39 < 1.5). `contrast.mjs` rc 1, "4 FAILED", the same 4 Dark cells. Dark HC still passes | Vitest 8/8; `contrast.mjs` rc 0, 532 ALL PASS |
| (iii) f8321cf `CalendarCard.tsx:156` | E2E `-g "(light)"` desktop-chromium: 1 failed, "calendar active day fill: Expected rgb(96, 70, 184), Received rgb(190, 38, 26)" | E2E pass (full muscle-colours run below, 3/3) |

Tally: 3/3 probes fail when broken and pass when restored.

## 4. Checks (load average at start, 1/5/15 min)

| Command | Result | Load |
|---|---|---|
| `npm run build` (tip) | rc 0 | 33.9 |
| `npx prettier --check <13 changed files>` | rc 0 | 22.0 |
| `npm run typecheck` | rc 0 | 22.0 |
| `LINT_BASE=42f749bc… npm run lint:changed` | rc 0 (7 files) | 22.5 |
| `vitest run --maxWorkers=2 src/ui/tokens.contrast.test.ts src/features/training/components src/features/progress` (apps/web) | rc 0, 34/34 files, 328/328 tests, 47.4 s | 25.3 |
| `npm run check:bundle` | PASS, initial route 185.74 KB gzip (matches the author's claim), 14.26 KB headroom | 22.6 |
| `node docs/design/tools/contrast.mjs` | rc 0, 532 checks ALL PASS | 22 |

## 5. E2E (one spec, one project per run, `nice -n 10`, `--workers=1 --retries=0 --trace=off`, tip build)

| Spec | Project | Result | Load at start |
|---|---|---|---|
| `muscle-colours.spec.ts` | desktop-chromium | 3 passed (24.6 s) | 36.8 |
| `muscle-colours.spec.ts` | iphone-webkit | 3 passed (37.7 s) | 38.0 |
| `muscle-map.spec.ts` | desktop-chromium | 3 passed (9.3 s) | 37.4 |
| `progress-volume.spec.ts` | desktop-chromium | 5 passed (28.0 s) | 35.3 |
| `progress-overview.spec.ts` | desktop-chromium | 10 passed (42.3 s) | 38.8 |
| `theme.spec.ts` | desktop-chromium | 20 passed (2.2 m) | 30.6 |
| `ui-refresh-training.spec.ts -g "TR-6"` | iphone-webkit | 11 passed, 3 skipped (3.0 m); the skips are the two forced-colours tests and the workout-row layout check, which are Chromium-only by design (`ui-refresh-training.spec.ts:767,845`). The 320/390 px 200% reflow test (`:785`) ran and passed | 32.1 |

No test timed out, so no single-test reruns were needed. `test-results/` was deleted afterwards.

## 6. Batch-15 fit (`git merge-tree --write-tree --name-only 92e2bec <branch>`)

| Branch | Tip | Result | Files changed on both sides |
|---|---|---|---|
| `origin/Kav1n/q3f-3c-progress` | `2bbb5168ebb7` (unchanged since 2bbb516) | clean, rc 0, tree `3d8e0be9` | `CalendarCard.tsx` (auto-merged) |
| `origin/Kav1n/q3f-1k-uikit` | `0ea7fa9dd392` | clean, rc 0, tree `fb34508c` | none |
| `origin/Kav1n/q3f-4-body` | `f31c330521ac` | clean, rc 0, tree `9adca68b` | none |
| `origin/Kav1n/lg-1-stepper` | `adbdb6562406` | clean, rc 0, tree `273db617` | none |

- No conflicts. The one shared file, `CalendarCard.tsx`, auto-merges with Q3F-3c's rewrite (100+/52−). The merged
  file keeps the `--calendar-day-*` fill (merged line 169), uses no `--muscle-*` token, and keeps the
  `g > rect + circle` structure the spec's calendar check reads. So the check should keep working after the merge
  (see N2 for hardening it).
- Q3F-3c and Q3F-1k are still in progress. Rerun this check against their final tips before batch 15.

## 7. Pictures (`.shots/MM-1-recheck/`, gitignored, 390 × 844, desktop-chromium at iPhone width)

- `volume-page-dark-390.png`, `volume-page-dark-hc-390.png`: full Volume page (map, legend, per-muscle table) with
  all five steps in use. Chest 24 (step 4), lats/shoulders/triceps 13–15 (step 3), quads/biceps/middle back 7–9 (step
  2), calves/glutes/hamstrings/lower back/forearms 1–4 (step 1), abs/neck/traps 0 (step 0). Fixed bars hidden for the
  shot.
- `volume-map-dark-390.png`, `volume-map-dark-hc-390.png`: the map alone.
- `calendar-light-hc-390.png`, `calendar-dark-hc-390.png`: "Last 12 weeks" in Light HC and Dark HC.
- `forced-heat-key-first-paint-390.png` / `-loaded-390.png`: the heat key with forced colours on, before and after
  the lazy chunk (identical). The same pairs exist for `forced-roles-legend-*` and `forced-volume-legend-*`.
- `calendar-forced-light-390.png`, `calendar-forced-dark-390.png`: calendar with forced colours on.

The probe (`e2e/_mm1c-probe.spec.ts`, deleted after use) seeded the muscle-colours fixture plus six extra
sessions for a spread of set counts and calendar days. It ran 4 + 1 + 1 + 3 times on desktop-chromium, all passing
(one earlier attempt hit the CSP console guard because of Playwright's `style` screenshot option, so I switched to
hiding the fixed bars through the CSSOM).

## 8. Cleanup

Deleted `/tmp/mm1c`, the probe spec and `test-results/`. Kept the worktree, `.shots/` and all branches.
