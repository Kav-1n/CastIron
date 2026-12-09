# Q4F-2 review — gemini-4-neon's Q4 minors, nits, CI split, R-3, R-4

- **Reviewer:** claude-opus (`task_bef3afb24e4a`, dispatch `ctx_c55b788b6c10`), 2026-12-09 10:40–11:55 UTC.
- **Reviewed:** `Kav1n/q4f-2` at `b6270f9`, only `git diff 72b6ce2..b6270f9` (base `Kav1n/q4-fix2`).
- **Sources:** `docs/notes/Q4-review.md` (Minor 1–5, 7–10, 12–14, Nits, §3e), `docs/notes/Q4-recheck.md` (R-3, R-4),
  author note `docs/notes/Q4F-2.md`.
- **Server:** 8 cores, load 11–41 for the whole review (another project and batch 16 running). Playwright always
  `--workers=1 --retries=0 --trace=off`, under `nice -n 10 timeout 1800`; repeat loop through `heavy.sh`.

## Verdict

- **FAIL — 0 blocking, 1 major, 5 minor, 8 nits.**
- The major is one line to fix: the new chart-summary check in `semantics.spec.ts` reads the DOM before the
  lazy muscle map on `/progress/volume` mounts, so it fails every time on `desktop-chromium` here (6 of 6 runs).
  A wait for a chart surface fixes it (proven: 2 of 2 pass with the wait).
- Everything else asked for is in place: the §3e CI split matches the list exactly, the protected blocks are
  byte-identical, R-3 is done, strict-run and lighthouse gates work, and the branch merges cleanly with all six
  batch-16 branches. R-4 works for ordinary controls but still accepts the invisible ring of the opacity-0
  set-complete input (MIN-5).
- After the major is fixed the branch is PASS WITH NITS; the 5 minors can ride a later round.

## Findings

### Major

- **MAJ-1 — chart-summary check races the lazy muscle map on `/progress/volume`.**
  - Where: `e2e/a11y/semantics.spec.ts:88-96` (wait) and `:100-146` (one-shot `page.evaluate`), failing at
    `:148-151` "Expected at least one chart surface on /progress/volume".
  - Evidence: on `/progress/volume` the grid "Hard sets and freshness by muscle" is visible at once, so the
    table-or-toggle wait returns before `MuscleMap` (lazy, `MuscleMap.tsx:59` `import('./muscle-map/…')`, rendered
    inside `[data-testid="volume-map"]` at `VolumeDetail.tsx:221`) mounts. Temporary debug probe: at evaluate time
    `{"mains":1,"vm":1,"maps":[]}` and `surfaceCount: 0`; 3 s later `main [data-ui="muscle-map"]` count is 1.
  - Runs: `se-chr` 1 failed / 7 passed (load 19.4); `se-chr-rep` `--repeat-each=4` 4 of 4 failed (load 31);
    `dbg-chart` failed the same way (load 33.9). The author reports 8 passed at load 70.5, so this is timing
    dependent, and it would break the CI gate on `desktop-chromium`.
  - Fix (verified): after the `tableOrToggle` wait, wait for a surface before the evaluate:
    `await page.locator('main [data-ui="chart-canvas"], main [data-ui="muscle-map"], main [data-ui="energy-ring"],
    main svg[role="img"][aria-label]').first().waitFor({ state: 'attached', timeout: 15_000 });`.
    With that temp edit, `fix-chart` `--repeat-each=2` gave 2 passed (25.8 s, load 33.2). Reverted afterwards.
    `expect.poll` around the whole evaluate is an equal alternative.

### Minor

- **MIN-1 (Minor 2) — the diary assertion in the food-log keyboard flow is vacuous.**
  - Where: `e2e/a11y/keyboard.spec.ts:534-535` (`/food/${today}` `main` contains the oats prefix).
  - Evidence: the seed `buildLoadedA11yDataset` already logs `FIXTURE_OATS` in today's breakfast
    (`e2e/support/helpers.ts:280-288`). Break proof `brk-b-vacuity`: removed the Enter on the serving **Add**
    button and both toast assertions; `-g "food search"` still **passed** (desktop-chromium, load 41). Only the
    toast check (`:531-533`) carries the weight, which is why the author's M2 break was caught.
  - Fix: count oats rows in the diary before and after (expect +1), or assert the breakfast entry count went
    1 → 2, or assert the new entry's amount.
- **MIN-2 (Minor 9) — Frequent and Mine "with results" are not checked to have results.**
  - Where: `e2e/a11y/axe.spec.ts:611` and `:621` wait for `tabpanel` → first `button`.
  - Evidence: the Mine tab always shows filter and **Open library** buttons
    (`apps/web/src/features/nutrition/add/AddFoodPage.tsx:515-536`) and the Frequent empty state has a
    **Search foods** button (`:389-398`), so the wait passes on empty
    states too and the axe scan may run without the result rows the item asked for. Search (`:602`) is correct.
  - Fix: wait for a result row, for example `tabpanel.getByRole('button', { name: /oats/i })` on Frequent and the
    "Your foods" list or a named custom food on Mine.
- **MIN-3 (Minor 12) — the iPhone checklist still packs several actions into many rows and keeps some jargon.**
  - Where: `docs/qa/iphone-checklist.md`, for example PRE-6 (`:45`), VO-3 (`:58`), VO-4 (`:59`), VO-12 (`:67`),
    VO-16 (`:71`); also VO-5–7, VO-9, VO-14, VO-15, VO-18, VO-19, VO-21, A11Y-2, A11Y-4, IOS-2, IOS-7.
  - Evidence: the item asked for one action per row in plain words. Remaining wording: "no lock or store errors"
    (IOS-13 `:111`), "store status" (IOS-14 `:112`), "blocked-request error" (IOS-15 `:113`), "box stays seen"
    (IOS-2 `:100`), "(Keep Awake on)" (IOS-5 `:103`; the app's label is "Keeps screen awake during active
    workouts", there is no "Keep Awake" label), and `` `<gym>` `` in code format (VO-16). A11Y-3 (`:88`) uses the
    visible "+250 ml" but does not say it is on **Food**. Labels I checked against the source all exist.
  - Fix: split each multi-action row into numbered single-action rows, and swap the words above for what the
    user sees ("Sync finishes with no error message", "Shows how much space is used", "Results load", "the box
    stays visible above the keyboard", "with **Keeps screen awake** on in Settings", "Adapt for your gym").
- **MIN-4 (Minor 4) — toast check is broader than asked.**
  - Where: `e2e/a11y/semantics.spec.ts:300-335`.
  - Evidence: the toast passes with its own `role=status|alert` **or** when its text shows up in any
    status/alert live region (`__q4LiveLog`). That is a defensible reading of WCAG 4.1.3, but the review asked to
    require the role; a toast in a plain `region` whose text matches another live region's text would pass.
  - Fix: either require the role on the toast or its container, or match the live-log entry to the toast's own
    live region (`closest('[role=status],[role=alert]')`). Can also be accepted as is with a note in the spec.

- **MIN-5 (R-4) — the focus check still accepts the outline of the invisible set-complete input.**
  - Where: `e2e/a11y/keyboard.spec.ts:222-228` (candidates: the active element first, then
    `label[data-set-complete]`) and `:259-276` (first candidate with a changed outline wins).
  - Evidence: the checkbox is `opacity-0` over its label (`apps/web/src/ui/Switch.tsx:118`), but it still gets
    the global `:focus-visible` outline (`apps/web/src/app/styles.css:106-110`), so it matches before the label
    is looked at. Break proof `brk-o`: made the label outline static (`styles.css:124` selector changed to
    `label[data-set-complete]`, so focus no longer changes anything the user sees on that control);
    `-g "workout start"` still **passed** (3.4 s, load 12.9). The R-4 change only helps controls that are visible.
  - Fix: skip candidates that cannot be seen (`opacity` 0 on the element or an ancestor, `visibility: hidden`,
    or a box under 2x2 px) before testing the outline, so the label's own change is required.

### Nits

- **N-1** `keyboard.spec.ts:650` and `:660` use `toContainText('90')`; "190" or "8090" would pass. Use
  `toHaveText(/^\s*90(\s|$)/)` or an exact match.
- **N-2** `axe.spec.ts:537` takes `alertdialog.or(dialog).first()` for the Delete confirmation; name it
  (`getByRole('alertdialog', { name: /delete/i })`) so an unrelated dialog cannot satisfy it.
- **N-3** The note says 3 test titles over 120 characters remain, all protected. There are 8: keyboard:810,
  reflow:244 (protected), 293, 362, 457 (protected), semantics:235, 405, themes:55. No added line is over 120.
- **N-4** `docs/qa/Q4-report.md:69` says "pipelined over HTTP/1.1's 6 parallel connections"; browsers do not
  pipeline HTTP/1.1. Say "spread over".
- **N-5** `scripts/perf/lighthouse.ts:81-87` still writes `loadStart.counted` and `loadStart.statusLabel`
  (start-based) next to the top-level peak-based `counted` (`:456-479`); drop or rename the inner ones.
- **N-6** `scripts/perf/strict-run.sh:45` still defaults `E2E_PORT` to 4964 instead of the config hash, and
  `:48` reads the load once before a run of up to 2 h. Fine for now; note it in the usage header.
- **N-7** `docs/task-specs/_build-common.md:34` advises `caret: 'initial', animations: 'allow'` as the WebKit
  CSP workaround. Not verified by the author or by me; mark it unverified or drop the claim.
- **N-8** Converting the Q4-report findings table to bullets shortened the Q4-2 owner detail; acceptable, but
  the first-deploy owner should still be named (K12).

## Item by item

| Item | Status | Notes |
|---|---|---|
| Minor 1 (a) | Done | No `isVisible()` left in `e2e/a11y`; phone branch keys on `testInfo.project.name`. |
| Minor 2 (b) | Partial | Toast check real; diary check vacuous (MIN-1); keypad branch asserts Set 2 (N-1). |
| Minor 3 (c) | Done, racy | Real surfaces + visible summary; fails on `/progress/volume` (MAJ-1). |
| Minor 4 (d) | Done | Titles 12/12 distinct; toast rule broader than asked (MIN-4). |
| Minor 5 (e) | Done | `transitionProperty !== 'none'`; SVG `className` guard. |
| Minor 7 (f) | Done | `main *` clip scan with sensible exclusions; label substitution only for checkbox/radio. |
| Minor 8 (g) | Done | `Range.getClientRects` single-line check inside K56 fixme; fixme line unchanged. |
| Minor 9 (h) | Partial | Readiness, weigh-in, Quick Add, picker, Delete added; Frequent/Mine not loaded (MIN-2). |
| Minor 10 (i) | Done | `not.toBeNull()` on both widths before `>= 1`. |
| Minor 12 (j) | Partial | 53 rows, PRE-1 in Operator setup; multi-action rows and jargon remain (MIN-3). |
| Minor 13 (k) | Done | Quiet by default, `--allow-loaded` opt-out, gates before trap (verified, below). |
| Minor 14 (k) | Done | Peak of start/end load counted; server and Chrome inside `try`; port resolution matches. |
| Nits (l) | Done | Cloudflare claim now an expectation (K12); steps 1–5; `applyThemeVariant` kept with reason. |
| §3e (m) | Done | Exactly the listed tests skipped, each with a reason; keyboard/reflow/motion/live on all 3. |
| R-3 (n) | Done | `scrollIntoView` center, `false` outside viewport (scrolls the page as a side effect). |
| R-4 (o) | Partial | Pre-focus snapshot; outline must change; opacity-0 input still counts (MIN-5). |

## Scope and protected code

- 12 files, +1153/−308, all in the allowed list; no app, config or support file changed
  (`e2e/support/helpers.ts`, `records.ts` unchanged). Commits `0784947`, `80fa128`, `ddfc511`, `b6270f9`.
- Byte-identical between base and head (scripted compare): Q4-BUG-1 axe test, Q4-BUG-2 and Q4-BUG-4 tests and
  their exclusions, the K56 `test.fixme` line, keyboard from Q4-BUG-3 to the end of file.
- `docs/notes/Q4.md`: `git diff --word-diff` shows 0 word changes (wrapping only).
- §3e: static listing of every `test.skip(…)` (runtime skips do not show in `--list`): themes contrast/parity,
  non-text contrast, K18 and semantics chart, label-in-name, paste, lang/h1/titles are desktop-chromium only;
  the 7 empty-state axe sweeps skip desktop-webkit. Confirmed by the runs below (`th-dwk` 1/3, `se-dwk` 4/4).

## Commands and results

- Setup: `npm ls` OK; `npm run build` at 10:41 (disk 16 GB free).
- `npm run typecheck` → exit 0 (load about 28).
- `LINT_BASE=72b6ce2 npm run lint:changed` → exit 0, 6 files (load about 28); rerun after all break edits were
  reverted → exit 0, 6 files (load 11.1).
- `npx prettier --check` on the changed non-`.sh` files → PASS. `bash -n scripts/perf/strict-run.sh` → 0.
- Added lines over 120 characters: 0 (scripted over `git diff -U0`).
- `E2E_PORT=4999 timeout 30 bash scripts/perf/strict-run.sh` → ABORT rc=2 at load 18.6, `manifest.json` mtime
  unchanged (no trap ran). `strict-run.sh --bogus` → rc=64.
- `git merge-tree --write-tree b6270f9 origin/Kav1n/<x>` → clean (rc 0) for nav-a-headers `e846364`,
  nav-b-back `b03065d`, nav-d-exercise-links `ca805a6`, b16-sync `9e73ea1`, b16-food `8d00adf`,
  b16-train `97e9edc`.

| Run | Spec | Project | Result | Load at end |
|---|---|---|---|---|
| kb-chr | keyboard | desktop-chromium | 5 passed, 1 skipped (19.6 s) | 16.8 |
| rf-chr | reflow | desktop-chromium | 5 passed, 3 skipped (34 s) | 20.0 |
| se-chr | semantics | desktop-chromium | **1 failed** (chart, MAJ-1), 7 passed | 19.4 |
| th-chr | themes | desktop-chromium | 4 passed (20.7 s) | 18.6 |
| kb-iph1, kb-iph2 | keyboard | iphone-webkit | 5 passed, 1 skipped, twice (no focus flake) | 17.9, 20.0 |
| rf-iph | reflow | iphone-webkit | 5 passed, 3 skipped (44 s) | 18.7 |
| th-dwk | themes | desktop-webkit | 1 passed, 3 skipped | 20.0 |
| se-dwk | semantics | desktop-webkit | 4 passed, 4 skipped | 28.0 |
| se-chr-rep | semantics chart `--repeat-each=4` (heavy.sh) | desktop-chromium | **4 of 4 failed** | 31.0 |
| dbg-chart | same, temp debug probe | desktop-chromium | failed; map mounts after evaluate | 33.9 |
| fix-chart | same, temp wait, `--repeat-each=2` (short, not queued) | desktop-chromium | 2 passed (25.8 s) | 33.2 |
| axe-chr | axe | desktop-chromium | 24 passed, 1 skipped (Q4-BUG-1) (9.3 m) | 12.8 |
| axe-iph | axe | iphone-webkit | 23 passed, 2 skipped (Q4-BUG-1, forced-colors) (9.6 m) | 12.3 |

## Break proofs (temporary edits, all reverted; `git diff HEAD` empty after each)

- **brk-b-vacuity** (Minor 2): removed the serving Add press and both toast checks → `-g "food search"`
  **passed** (load 41). Proves MIN-1.
- **brk-f** (Minor 7): `styles.css` + `main h1 { overflow: hidden; white-space: nowrap; max-width: 60px; }` →
  `reflow -g "320x568"` **failed** with "Clipped horizontal overflow inside main at 320x568 /today" (load 13.9).
  The clip scan works.
- **brk-i** (Minor 10): `data-ui="card"` → `"card-x"` in `Card.tsx` only → forced-colors test still passed,
  because 13 other files also set `data-ui="card"` (not a test gap). **brk-i2**: renamed it in all 14 files →
  **failed** with `Expected [data-ui="card"] on /today` at `axe.spec.ts:731` (load 12.3). The null guard works.
- **brk-o** (R-4): label outline made static → `keyboard -g "workout start"` **passed** (load 12.9). Proves MIN-5.
- After the breaks: `git checkout -- apps/`, `git diff HEAD` empty, `npm run build` again (no `card-x` in dist).

## Merge fit with batch 16

- Text merges are clean with all six branches (above). Semantic overlaps to watch in the merged tree:
  - nav-a-headers turns Q4-BUG-3 into a real test and changes `Shell.tsx` titles, which the new 12/12
    distinct-titles check reads; nav-b-back also touches `Shell.tsx`.
  - nav-d-exercise-links touches `axe.spec.ts`; b16-sync and b16-food touch `reflow.spec.ts`.
  - b16-train changes `WorkoutNumberPad.tsx`, which the new keypad branch in `keyboard.spec.ts` drives.
- Recommended: on the batch-16 merged tree, run `keyboard.spec.ts` on iphone-webkit and
  `semantics.spec.ts -g "distinct"` on desktop-chromium before the gate.

## What is left

- Fix MAJ-1 (one wait), then this branch can merge.
- MIN-1 to MIN-5 and the nits can go to a later round; MIN-3 needs a writer pass on the checklist.
