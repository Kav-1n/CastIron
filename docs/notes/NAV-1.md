# NAV-1 — Navigation review (hand-off note)

Worker: claude-opus (Orca task task_db008f80203e), 2026-12-09 02:24–03:40 UTC. Review only, no app code changed.

## Outcome

- `docs/qa/NAV-1.md`: the report. It opens with a one-page summary for Kavin, then covers the navigation map at 390
  and 1440, the tap table for 29 jobs, the batch-15 effects (including the Q3F-3d keep-or-change call) and nine ranked
  proposals (eight quick wins, one larger).
- `e2e/visual/nav.visual.ts`: the navigation map and tap counter, so the counts can be re-run after batch 16.
  Test code only.
- Pictures in `.shots/NAV-1/` (not committed), with a contact sheet at `.shots/NAV-1/index.html`. Each job has one
  picture per step, with the tapped element outlined and numbered. `map/` has one picture per route. `flows/*.json`
  holds the counts and `map-*.json` the route data.

## Files changed

- `e2e/visual/nav.visual.ts` (new)
- `docs/qa/NAV-1.md` (new)
- `docs/notes/NAV-1.md` (new)

## Commands run (worktree p2b-review, branch Kav1n/nav-1, E2E_PORT=4985)

Every bash session first ran `source ~/.nvm/nvm.sh && nvm use 26; export CI=; export NPM_CONFIG_FUND=false; export
NPM_CONFIG_AUDIT=false; export E2E_PORT=4985`.

| # | Command | Result | Load average (1 min) |
|---|---|---|---|
| 1 | `df -h /` | 17 GB free (above the 12 GB floor) | ~55 |
| 2 | `git fetch origin; git switch -c Kav1n/nav-1 42f749bc…; git merge --no-ff origin/Kav1n/q3-capture-review` | Clean merge, `daa9cb5` | ~55 |
| 3 | `nice -n 10 npm ci` | exit 0, 644 packages, 3 min | 59–72 |
| 4 | `nice -n 10 npm run build` | exit 0 | ~60 |
| 5 | `npx tsc --noEmit -p e2e/tsconfig.json` (several times while writing the spec) | exit 0 at the end | 45–60 |
| 6 | `npx eslint e2e/visual/nav.visual.ts` | exit 0 at the end | ~60 |
| 7 | `nice -n 10 timeout … npx playwright test -c e2e/visual/playwright.visual.config.ts e2e/visual/nav.visual.ts --project=desktop-chromium --workers=1 --grep "@nav map"` | 2 passed (2.1 min) | ~55 |
| 8 | same, `--project=iphone-webkit --grep "@nav map"` | 2 passed (2.9 min) | 54.7 |
| 9 | same, `--project=desktop-chromium --grep "@nav (jobs\|index)"` | 27 passed, 3 failed (8.7 min). All three failures were wrong locators in my spec (food-recent-from-food, history-workout, history-exercise); fixed and re-run in #11 | 43.1 at start, 61 during |
| 10 | same, `--project=iphone-webkit --grep "@nav jobs"` (first try) | Cancelled after 3 jobs to add the scroll detection to the spec; I stopped its leftover processes by PID after checking each `/proc/<pid>/cwd` was inside this worktree | 74.2 at start |
| 11 | same, `--project=iphone-webkit --grep "@nav jobs"`, `timeout 2700` | 28 passed, 1 failed (16.9 min). start-routine-from-today failed: the hub's "My Routines" card is desktop-only; spec fixed (phones go through the Routines tile) and re-run in #13 | 70.0 at start, 52–65 during |
| 12 | same, `--project=desktop-chromium --grep "@nav (jobs\|index)"`, `timeout 1500`, right after #11 in the same shell | 30 passed (6.3 min) | 51.0 at start |
| 13 | same, `--project=iphone-webkit --grep "start-routine-from-today"`, `timeout 900` | 1 passed (49.5 s) | 52.9 at start |
| 14 | same, `--project=desktop-chromium --grep "@nav index"`, `timeout 600` | 1 passed (8.8 s); index.html rebuilt with all 58 results | 55.2 at start |
| 15 | `npx eslint e2e/visual/nav.visual.ts` and `npx tsc --noEmit -p e2e/tsconfig.json` after the last spec edit | exit 0 / exit 0 | 40.6 |

Each Playwright command ran one spec file, one project and `--workers=1` under `nice -n 10` and `timeout`, one after
the other, never in parallel. There was no full CI and no full E2E run. The only processes I killed were the
leftovers of my own cancelled run #10, each checked by `/proc/<pid>/cwd`.

## Decisions

- **Counting rules.** A tap is any click or tap. Typing is listed as a step and not counted as a tap. A scroll is
  not a tap, but the report marks every tap that needs a scroll first. Two steps are counted and pictured without
  being made: Add photo, which opens the OS picker, and Export JSON, which downloads a file. They are marked
  "(not made)".
- **Tabs in Add Food are tapped only when they are not already open** (`ensureTab`). This avoids counting a tap
  nobody needs.
- **Seed data.** I reused the Q3 visual harness seed: the profiles `seeded` and `active`, the clock fixed at Sun 6
  Dec 2026, and a check-in due. Counts depend on that seed. For example, the check-in card shows only when a
  check-in is due, and logging without a workout uses prefilled values because bench press has history.
- **Q3F-3d call: change it.** Keep Resume on the Train hub card (report §4, proposal P4). The Q3F-3d fix round now
  restores it. **Keep the floating bar on `/train`** too, against the Q3F-3d review's m-3 suggestion to hide it there:
  the hub card scrolls away when you look at recent workouts, and the bar is the one control that is the same on every
  page (report §4).
- **History filters on Back** (raised by the coordinator at 03:15 UTC): Q3F-3d keeps History's filters in the URL,
  but the past workout's "Back to History" and the after-delete navigate go to bare `/train/history`. Fix idea in P3
  (c): go back by history when possible, else carry the History href along as a validated `from` search param.
- **Active logger tab bar.** I propose keeping it visible, which differs from ia.md §1.1 #3, because hiding it would
  add a tap to "jump to Food mid-workout". This needs an ia.md update by the coordinator (P7).
- **I did not write `shoot()` or anything under `.shots/Q3`.** Every NAV-1 output goes to `.shots/NAV-1/`.

## Open issues and questions

1. **LG-1.** No remote branch existed at 02:45 UTC, so its effect is not assessed.
2. **iOS edge swipe in the Home Screen app.** Unverified. Playwright cannot run a standalone WebKit edge swipe.
   Please check it on Kavin's iPhone. The report treats a sub-page with no back link as a dead end there.
3. **The `/settings` hub on the phone still has no back link after Q3F-1.** Q3F-1 adds back links on the settings
   section pages only. P2 adds one to the hub.
4. **`/check-in` highlights More in the tab bar when opened from Today** (P6). Q3F-4's back link is phone-only and
   goes to Today.
5. **The map JSON was taken before `/settings/units` was corrected to `/settings/general` in the spec.** The map
   lists a 404 for `/settings/units`, which is a spec mistake and not an app bug; the map was not re-run. Settings section headers are covered by Q3-1-3 and
   Q3F-1.
6. **Safari's bottom toolbar** is not in the iphone-webkit viewport, which matches the Home Screen app. In Safari the
   More page's Settings row is likely below the fold (P8); unverified.
7. **Q3F-3d and Q3F-1 both add bottom room for the floating bar on `/train`.** Check for double padding when both
   merge.

## Recommended follow-ups

- Batch 16: build the quick wins Kavin approves (P1–P8). P4 is mostly done by the Q3F-3d fix round. Then re-run
  `npx playwright test -c e2e/visual/playwright.visual.config.ts e2e/visual/nav.visual.ts --project=<one> --workers=1 --grep "@nav (jobs|index)"`
  for each project, one at a time, and compare `.shots/NAV-1/flows/*.json`.
- After batch 15 merges, update the job locators that change (the "Search" tab tap disappears, "Resume workout"
  replaces "Start workout").
