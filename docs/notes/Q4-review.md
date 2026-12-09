# Q4 review — performance budgets, accessibility audit and iPhone checklist

- **Reviewer:** claude-opus (Orca worker `fb871fcb`), task `task_51ace5ac9e84`, 2026-12-09.
- **Under review:** `Kav1n/q4-perf-a11y` tip `d9dd965` (base `40e5c47`, batch 14), author gemini-4-neon.
- **Review branch:** `Kav1n/q4-review` (this note is its only commit).
- **Method:** read every changed file; re-ran the cheap measurements; broke the app on purpose five times to see whether
  the new tests notice; ran the three filed bugs in a throwaway probe with pictures; merged the branch onto the batch-15
  candidate (`2b4a3d2`) and ran the five a11y specs on desktop-chromium and iphone-webkit. Every Playwright run was one
  spec, one project, `nice -n 10 … --retries=0 --trace=off`, against one production build. Load is the 1-minute load
  average just before the run.

## Verdict

**FAIL — one short, test-only fix round (about an hour), then merge.** The performance work and the reports are
ready; the fix round is three test updates that batch 15 needs (B15-1 to B15-3) plus the two majors.

Counts: **0 blocker, 2 major, 3 merge-required test updates for batch 15, 14 minor, 8 nit.** No app defect
found beyond the three the author filed.

The budgets work is careful and honest: every number I re-ran matched the report, loaded numbers are labelled report
only, and the scripts clean up after themselves. The a11y suite catches all five planted regressions. The two majors
are both tests that cannot fail in the way their titles promise (a focus-ring check that passes with no ring, and an
error-announcement check that passes with no error); both are small test fixes.

On the batch-15 candidate the five a11y specs fail 3 tests on each of desktop-chromium and iphone-webkit. All six
failures are tests that batch 15 made out of date, not app defects; each passes on both projects with a one-line test
change, which I proved in a throwaway copy (section 6). Without those changes CI goes red as soon as Q4 merges.

## Findings

### Major

**M1 — the visible-focus check passes with no visible focus (WCAG 2.4.7).**
`e2e/a11y/keyboard.spec.ts:36-40`: `expectVisibleFocus` counts `el.matches(':focus-visible')`, `data-focus-visible`
or `data-focused` as a focus indicator, on the element, its parent or its label. Any keyboard-focused element matches
`:focus-visible`, so the check is true whatever the styling. Any `box-shadow` on the parent (for example a card's
elevation) also counts. I proved it: with the global focus outline in `apps/web/src/styles.css:109` set to `none`, the
onboarding keyboard test (`keyboard.spec.ts:132`) still **passed** (break b6 below). This is the test the spec relies on
for "visible focus on every step", so a ring regression would ship unnoticed.
**Fix:** drop the `:focus-visible` / attribute shortcut and the parent fallback for box-shadow; require on the focused
element (or its explicitly styled wrapper) either a computed outline ≥ 1 px whose colour is not transparent, or a
box-shadow that differs from the same element unfocused (read it before focusing). Optionally check the ring colour
against the background at ≥ 3:1 with the existing `contrastRatio` helper.

**M2 — "urgent errors are assertive" is never exercised.**
`e2e/a11y/semantics.spec.ts:181-185` counts `[role="alert"], [aria-invalid="true"]` across the whole page after
submitting an invalid Quick Add, but the shell always mounts `[role="alert"][aria-live="assertive"]` (the same test
asserts it at :191). The count is always ≥ 1, so the Quick Add check passes even if the form shows no error at all.
**Fix:** scope the locator to `quickFormErr` and assert the field itself gets `aria-invalid="true"` and an
`aria-describedby` that points at visible error text; to test "assertive", assert that text lands in the assertive
region (the live-region observer the test already installs can record it).

### Minor

1. **Silent skips.** Branches guarded by a non-waiting `isVisible()` skip their assertions when the element is late:
   `axe.spec.ts:328` (scan error) and `:451` (entry edit sheet); `keyboard.spec.ts:267` (+15 s), `:283` (inline vs
   keypad branch), `:307` (Skip rest); `semantics.spec.ts:86`. A slow WebKit run passes with less checked. **Fix:**
   `await expect(x).toBeVisible()` where the element must exist, or branch on the project name instead of on timing.
2. **Food-log keyboard flow has no end assertion.** `keyboard.spec.ts:208` ends without checking a toast or the new
   diary entry; the mobile keypad branch (`:293-303`) never types digits and never asserts completion. **Fix:** assert
   the entry appears in the diary (or the "Logged" toast) on both branches.
3. **Chart text summary not asserted.** `semantics.spec.ts:98-101` only checks the data-table toggle; `main svg` matches
   any icon. **Fix:** assert the chart's text summary element (the `figcaption`/summary paragraph) is present and non-empty.
4. **Loose live-region checks.** `semantics.spec.ts:206` accepts a toast with role `region` (not a status message under
   4.1.3); `semantics.spec.ts:517` allows one duplicate `<title>`. **Fix:** require `status`/`alert`; require all titles distinct
   or name the one allowed pair.
5. **Reduced-motion check ignores `transition-property: all`.** `themes.spec.ts:85` skips elements whose property is
   `all`. No element uses `all` today, so this is latent. **Fix:** treat `all` like any other property.
6. **Focus-ring contrast is token-only.** `themes.spec.ts:129-131` focuses a button but never reads its outline; the ring
   contrast comes from tokens, which `contrast.mjs` already checks. **Fix:** read the computed outline colour of the focused
   button and compare it with the page background.
7. **Reflow checks only the document.** `reflow.spec.ts:102-111` checks `scrollWidth` of the document, so a clipped inner
   container (`overflow: hidden`) passes; the checkbox branch at `:68` accepts any size. **Fix:** also scan
   `main *` for `scrollWidth > clientWidth + 1` on elements with `overflow` hidden or clip.
8. **K56 fixme asserts the wrong thing.** `reflow.spec.ts:307-328` checks only the tab labels, not the mid-word break of
   "Measurements" on /body that its title names. **Fix:** assert the heading's line count or that no word is split.
9. **Sheets not scanned loaded.** `axe.spec.ts:387-475` covers many sheets but not readiness, Quick Add, weigh-in, delete
   confirmations or the exercise picker; the Add Food Search, Frequent and Mine tabs are scanned empty only. **Fix:** add
   them to the loaded overlay sweep.
10. **Forced-colors border checks skip on null.** `axe.spec.ts:577-582` skips a border assertion when the value is null,
    so a missing border passes. (The WebKit skip itself follows the spec.) **Fix:** fail on null.
11. **Q4-BUG-3 title vs fact.** The fixme title says "across all browsers"; the probe shows Chromium already returns
    focus and only WebKit drops it to `<body>` (see Bug evidence). The test is right to run on every project; the comment
    and report should say "WebKit drops focus" so the owner tests the right browser.
12. **iPhone checklist is not plain words for Kavin.** `docs/qa/iphone-checklist.md` has the required columns (action,
    expected, story/K id, empty result) and its labels match batch 15 (tabs Today/Food/Train/Progress/More; Add Food tabs
    Search/Recent/Frequent/Mine/Quick; Show data table; Share summary card; Copy prompt; Copy yesterday; Adapt for; Not
    medical advice; Add to Home Screen). But many rows pack several actions into one cell and use developer terms
    (safe-area-inset, visualViewport, batchId idempotency, Argon2id, barcode-detector). PRE-1 asks the user to set up
    mkcert or Tailscale, which is operator work. A11Y-3 says "Tap Add 250 ml water", which is the button's aria-label
    (`WaterPanel.tsx:126`), not its visible text, and that button is on the /food diary. Android and Web Push are
    correctly absent. **Fix:** one action per row, plain words, move PRE-1 to the operator, use the visible label.
13. **`scripts/perf/strict-run.sh`.** The load ≤ 12 rule is opt-in (`--require-quiet`) and the usage line at `:5` omits
    the flag; load is read once (`:46`). `trap restore_fixtures EXIT` (`:63-72`) also runs on the early load abort (exit
    2), doing `rm -rf apps/web/public/data` and a full rebuild for nothing. **Fix:** make the load gate the default (or
    document the flag), and install the trap after the gate.
14. **`scripts/perf/lighthouse.ts`.** "Counted" uses the load at the start only (`:420`, `:465`), not the higher of start
    and end; the server starts at `:410` and the warm Chrome launches at `:412` outside the `try`, so the server leaks if
    `launchChrome` throws. Default port 4964 (`:26`) is the shared default. **Fix:** use `max(start, end)`, move both into
    the `try`, take the port from `E2E_PORT`.

### Nits

- `docs/notes/Q4.md:146` says "16-vCPU host"; the server has 8 vCPUs (the report says 8 correctly).
- Report Q4-1 "~44 chunks × 562.5 ms RTT" ignores HTTP/1.1's six parallel connections (and HTTP/2 on Cloudflare);
  "Cloudflare will be significantly lower" is unverified — mark it as an expectation.
- K61, K62 and K66 are "tracked/recorded" (`Q4.md:84`, report `:234-236`) with no fixme; acceptable, since no test hits them.
- `applyTheme` (`e2e/a11y/helpers.ts:66`) nearly duplicates `applyThemeVariant` in `e2e/fixtures/charts/records.ts:214`.
- 34 added code lines and 164 doc lines are over 120 characters (mostly test titles and template strings; Prettier passes).
- `keyboard.spec.ts` step numbering skips "3".
- The Q4-BUG-2 fixme comment (`reflow.spec.ts:140-141`) says the link fails WCAG 2.5.8; it fails the 44 px rule, and
  2.5.8 likely passes through the spacing exception (see Bug evidence).
- In WebKit, `page.screenshot()` (Playwright's injected caret/animation stylesheet) trips the CSP guard in
  `e2e/support/test.ts:108`. The suite takes no screenshots, so this only matters to whoever adds one; worth a line in
  the e2e README.

### Checked and fine

- Axe exclusions are narrow and justified: `MODAL_AXE_OPTIONS` (`helpers.ts:44-46`), `PALETTE_AXE_OPTIONS` (`:52-54`),
  the console allowance scoped to the chunk-failure describe (`axe.spec.ts:359-364`), and the Q4-BUG-2 filter in
  `reflow.spec.ts:127-130`.
- No `waitForTimeout`; `applyTheme`'s 220 ms settle and 600 ms cap (`helpers.ts:118-125`) are justified by K55.
- Specs import `test`/`expect` from `../support/journey` and data from `../support/records`; `bypassCSP` only in the
  reflow describe; no app, config, tsconfig or `e2e/support` edits.
- Perf scripts: no `pkill`/`killall`/`fuser`; they kill only their own child and Chrome PIDs; temp dirs are removed in
  `finally`; loops have deadlines; `.perf.ts` files are outside the normal E2E list (0 matches in `--list`).

## Answers to the review steps

### 1. Scope

Clean. 22 files, +6397/−3, all inside the spec's Allowed paths. `git diff --name-only 40e5c47 d9dd965 -- apps
playwright.config.ts tsconfig* e2e/support` is empty. `package.json` adds only the six `perf:*` scripts and two exact
dev dependencies.

### 2. Dependencies

- `lighthouse` 13.7.0 (Apache-2.0, 26 MB) and `chrome-launcher` 1.2.3 (Apache-2.0, 260 KB), exact versions.
- The lockfile adds 44 packages and removes none: 27 MIT, 10 Apache-2.0, 5 BSD-3-Clause, 1 BSD-2-Clause,
  1 "(MIT OR CC0-1.0)". All free and compatible. Together about 81 MB; `node_modules` 754 MB → 791 MB.
- `npm run audit` (`--audit-level=high`): exit 0. Full audit: 4 moderate, 0 high, 0 critical; the base `40e5c47` lockfile
  has the same 4 moderate (workbox-build → glob/minimatch), so none are new.
- Dev-only; nothing reaches the shipped bundle.

### 3. Do the new tests catch regressions? (break tally)

One-line app edits on desktop-chromium, each restored (`git diff` empty) before the next:

| Break | Edit                                                                 | Test                  | Load  | Result                     |
| ----- | -------------------------------------------------------------------- | --------------------- | ----- | -------------------------- |
| b1    | `DiaryPage.tsx:307` removed `aria-label="More actions for this day"` | `axe.spec.ts:194`     | 21.51 | caught (axe violations)    |
| b2    | `commands.tsx` `isInputLike` dropped `'INPUT'`                       | `keyboard.spec.ts:447`| 19.81 | caught (`:468` toHaveValue)|
| b3    | `Button.tsx:159` sm `min-h-[44px]` → `min-h-[32px]`                  | `reflow.spec.ts:114`  | 17.10 | caught                     |
| b4    | `tokens.css:1045` reduced-motion `--duration-fast` 0.01ms → 150ms    | `themes.spec.ts:49`   | 16.82 | caught (`:104`)            |
| b5    | `index.html` `<html lang="en">` → `<html>`                           | `semantics.spec.ts:463`| 17.56| caught (`:503`)            |
| b6    | `styles.css:109` focus outline → `none` (extra probe)                | `keyboard.spec.ts:132`| 21.30 | **missed** → M1            |

**5/5 planned breaks caught.** The extra probe b6 was missed (M1).

### 3d. Bug evidence (probe, pictures in `.shots/Q4-review/`, not committed)

| Bug | Project / size | Measured | Picture |
| --- | --- | --- | --- |
| Q4-BUG-1 | iphone-webkit and desktop-chromium, 390×844, light and dark | `/train/workout/<missing>`: 0 h1, h2 "Workout not found"; `/train/programs/<missing>`: 0 h1, h2 "Program not found" | `bug1-{workout,program}-<project>-<theme>.png` |
| Q4-BUG-2 | iphone-webkit 390×844, light and dark | link box 229.4 × 17 px (Chromium 230 × 17) at x 29 | `bug2-<project>-<theme>.png` (magenta outline) |
| Q4-BUG-3 | desktop-chromium 1440×900 | after Escape focus is back on the "Sync status: Local only" button | `bug3-desktop-chromium-{open,after-escape}.png` |
| Q4-BUG-3 | iphone-webkit | after Escape `document.activeElement` is `<body>` | `bug3-iphone-webkit-{open,after-escape}.png` |

Loads: iphone-webkit 18.72, desktop-chromium 17.22. All three bugs are real and correctly filed.

WCAG mapping and smallest fixes (for the owners named in the fixmes):

- **Q4-BUG-1** — axe `page-has-heading-one` (best practice; supports 1.3.1 A and 2.4.6 AA). Give `EmptyState` a heading
  level prop, or render an `h1` in the not-found branches of the workout and program pages.
- **Q4-BUG-2** — the design system's 44 px rule (D1) and 2.5.5 AAA. It probably does not fail 2.5.8 AA: the link is
  17 px tall, but a 24 px circle centred on it stays clear of the button about 20 px above and of anything below, so
  the spacing exception applies. Still worth fixing on a phone. Add `inline-flex min-h-[44px] items-center` to the link
  in `AccountPage.tsx`.
- **Q4-BUG-3** — 2.4.3 A (focus order) on WebKit. Use `useRestoreFocus`, or focus the trigger on close, in
  `apps/web/src/ui/SyncBadge.tsx:182-195`.

### 3e. CI time (proposal, no edits)

The author measured about 961 s of wall time per CI pass for 49 tests × 3 projects with 2 workers, about 6.5 s of wall
time per test-run. These tests check things that do not depend on the browser engine and could run on desktop-chromium
only (`test.skip(project !== 'desktop-chromium')`):

- themes: `contrast.mjs` + token parity (pure Node), non-text contrast, K18 colour-alone (3 tests);
- semantics: chart summaries, label-in-name, paste/autocomplete, lang/one-h1/titles (4 tests).

That removes 7 × 2 = 14 test-runs. Running the seven empty-state axe sweeps (`axe.spec.ts:42-124`) on desktop-chromium
and iphone-webkit only (not desktop-webkit) removes 7 more. At the average share that is about 21 × 6.5 s ≈ **2.3 min of
the 16 min (≈ 14 %)**; the non-text contrast test is one of the slow ones, so the real saving is likely a bit higher.
Keep keyboard, reflow, reduced motion, the loaded and overlay axe sweeps and the live-region test on all three projects,
since those are where WebKit differs (Q4-BUG-3 is the proof).

### 4. Performance

Re-runs on this server (fixture build):

| Command | Load | Result |
| --- | --- | --- |
| `npm run perf:chunks` | 28.42 | exit 0; 44 initial chunks; 263 lazy chunks 2576.39 KB raw / 841.43 KB gz; 1 WASM 924.13 / 402.59 KB — identical to report §4.1 |
| `npm run perf:search -- --project=desktop-chromium` | 28.29 → 28.83 | exit 0; fixtures, 200 foods, 240 queries, p95 0.40 ms, labelled "loaded, report only (within budget)" |

The report is honest: each budget row has target, median/p95, status, load and tool; §3 has re-run commands; the
worker_done claims match it (3 counted passes — JS 185.63 KB, search p95 7.20 ms Chromium at load 10.72 and 8.00 ms
WebKit at 9.61, query max p95 15.4/24.0/19.0 ms; 0 counted failures; Q4-3 warm startup 1163.2 ms at load 8.55 is a
counted report-only finding; LCP at 25.86/32.43 and interactions at 32.94–40.44 are loaded, report only). K68 lands in
batch 15, so Q4-2 should be measured again after it. Script issues are minors 13 and 14.

### 5. Static checks

| Command | Load | Result |
| --- | --- | --- |
| `npx prettier --check` on the 21 non-shell files | — | pass |
| `npm run typecheck` | 36.23 | exit 0 |
| `LINT_BASE=40e5c47 npm run lint:changed` | — | exit 0 (16 files) |
| `npm run e2e -- --list` | — | 1530 tests in 87 files; 0 `.perf.ts` |
| `npx playwright test e2e/a11y --list` | — | 49 tests in 5 files per project |

### 6. Fit with batch 15

Merged `origin/Kav1n/q4-perf-a11y` into a temporary branch from `refs/coord/batch15-candidate` (`2b4a3d2`), never pushed
and deleted afterwards. The only conflict was `package.json`: kept batch 15's `check:case` and added the six `perf:*`
lines. The lockfile merged by itself (still +44 packages, already in `node_modules`); no `npm ci`. `npm run build`
(load 17.57): exit 0.

| Spec | Project | Load | Result |
| --- | --- | --- | --- |
| axe | desktop-chromium | 16.23 | 22 passed, 1 failed, 1 skipped (3.5 min) |
| axe | iphone-webkit | 14.74 | 21 passed, 1 failed, 2 skipped (7.3 min) |
| keyboard | desktop-chromium | 35.65 | 4 passed, 1 failed, 1 skipped |
| keyboard | iphone-webkit | 33.71 | 4 passed, 1 failed, 1 skipped |
| reflow | desktop-chromium | 32.24 | 4 passed, 1 failed, 2 skipped |
| reflow | iphone-webkit | 28.22 | 4 passed, 1 failed, 2 skipped |
| semantics | desktop-chromium | 32.45 | 8 passed |
| semantics | iphone-webkit | 30.74 | 8 passed |
| themes | desktop-chromium | 31.33 | 4 passed |
| themes | iphone-webkit | 29.61 | 4 passed |

Totals: **desktop-chromium 42 passed, 3 failed, 4 skipped; iphone-webkit 41 passed, 3 failed, 5 skipped.** (Skips are
the four fixmes plus forced-colors on WebKit.) The same three tests fail on both projects, at the same line, so these are
not timeouts or flakes and needed no rerun.

**B15-1 — out of date: `axe.spec.ts:388` "global overlays…", step 6 at `:467-468`.** Q3F-3a (Q3-3-4) added a finish
guard: when planned working sets are undone, Finish opens an `alertdialog` "Finish with N sets undone?" before the
"Workout complete" dialog, and `getByRole('dialog')` does not match `alertdialog`. **Smallest change:** replace the
click and `toBeVisible` with `await finishWorkout(page)` from `e2e/support/finish.ts` (the shared helper batch 15 added
for exactly this). Proved: passes on desktop-chromium (load 19.62) and iphone-webkit (17.09). Better still, scan the
guard with axe before confirming it, since it is a new overlay the sweep does not cover.

**B15-2 — out of date: `keyboard.spec.ts:167` "food search logging…", `:191-192`.** Q3F-2 (Q3-2-8) moved the Add Food
"Search foods" field above the tabs so it stays put on every tab; it is no longer inside the Search `tabpanel`.
**Smallest change:** `page.getByRole('main').getByRole('searchbox', { name: /Search foods/i }).first()`. Proved: passes
on desktop-chromium (21.48) and iphone-webkit (20.96).

**B15-3 — out of date: `reflow.spec.ts:114` "all primary controls meet 44x44 px…".** Q3F-3a (Q3-3-5) made the exercise
name in the logger a button that opens the exercise's history. Its box is 139 × 18.6 px, but its hit area comes from a
`::before` that is 44 px tall (`ExerciseSlotCard.tsx`, `before:min-h-[44px]`), which `getBoundingClientRect` does not
see. I checked the real hit area with `elementFromPoint` at the button's centre and ±10, ±15 and ±21 px: every point
hits the button on both projects (computed `::before` height 44 px). So the target is about 139 × 44 px and meets both
2.5.8 and the 44 px rule. **Smallest change:** in the target collector, use
`Math.max(rect.height, parseFloat(getComputedStyle(el, '::before').height) || 0)` (same for width), or confirm with
`elementFromPoint` at ±22 px before reporting.

No real defects came out of the batch-15 run.

### 7. Docs

`docs/qa/Q4-report.md` and `docs/notes/Q4.md` are complete and match the measurements (nits above).
`docs/qa/iphone-checklist.md` meets the structure the spec asks for and never asks Kavin to run tooling, apart from PRE-1
(minor 12).

## Recommended follow-ups

1. Before Q4 merges, one test-only round on top of batch 15: B15-1 to B15-3 (one line each, proved), M1 and M2.
   It fits the planned merge-up with Q3F-1k and Q3F-3c.
2. Owners of Q4-BUG-1/2/3 apply the one-line fixes above and flip the fixmes to tests.
3. Rewrite the iPhone checklist rows in plain words, one action each, before it goes to Kavin.
4. Re-measure Q4-2 after K68 (batch 15) on a quiet server with `strict-run.sh --require-quiet`.
5. Apply the CI-time split in 3e if the 16 minutes matter.
