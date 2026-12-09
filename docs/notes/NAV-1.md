# NAV-1 — Navigation review (hand-off note)

Worker: claude-opus. First pass: Orca task task_db008f80203e, 2026-12-09 02:24–03:40 UTC. Corrections after the
gemini-4-neon check: Orca task task_88e0014f822f, 2026-12-09 04:46–05:12 UTC. Text corrections after the
confirmation: Orca task task_43866ff6e7e9, 05:24–05:40 UTC. Review only, no app code changed.

## Outcome

- `docs/qa/NAV-1.md`: the report. It opens with a one-page summary for Kavin (four problems, P1–P9 with taps,
  effort, risk and whether each needs his iPhone check, and a before/after tap table), then covers the navigation map
  at 390 and 1440, the tap counts for 31 jobs, the batch-15 effects at the current tips (including the Q3F-3d call)
  and nine ranked proposals.
- `e2e/visual/nav.visual.ts`: the navigation map and tap counter, so the counts can be re-run after batch 16.
  Test code only.
- Pictures in `.shots/NAV-1/` (not committed), with a contact sheet at `.shots/NAV-1/index.html`. Each job has one
  picture per tap, with the tapped element outlined and numbered, and a result picture. `map/` has one picture per
  route. `flows/*.json` holds the counts and `map-*.json` the route data.

## Files changed

- `e2e/visual/nav.visual.ts`
- `docs/qa/NAV-1.md`
- `docs/notes/NAV-1.md`

## Commands run, first pass (worktree p2b-review, branch Kav1n/nav-1, E2E_PORT=4985)

Every bash session first ran `source ~/.nvm/nvm.sh && nvm use 26; export CI=; export NPM_CONFIG_FUND=false; export
NPM_CONFIG_AUDIT=false; export E2E_PORT=4985`. Load averages are the 1-minute value.

1. `df -h /`: 17 GB free. Load ~55.
2. `git fetch origin; git switch -c Kav1n/nav-1 42f749bc…; git merge --no-ff origin/Kav1n/q3-capture-review`: clean
   merge, daa9cb5. Load ~55.
3. `nice -n 10 npm ci`: exit 0, 644 packages, 3 min. Load 59–72.
4. `nice -n 10 npm run build`: exit 0. Load ~60.
5. `npx tsc --noEmit -p e2e/tsconfig.json` (several times while writing the spec): exit 0 at the end. Load 45–60.
6. `npx eslint e2e/visual/nav.visual.ts`: exit 0 at the end. Load ~60.
7. `nice -n 10 timeout … npx playwright test -c e2e/visual/playwright.visual.config.ts e2e/visual/nav.visual.ts
   --project=desktop-chromium --workers=1 --grep "@nav map"`: 2 passed (2.1 min). Load ~55.
8. Same, `--project=iphone-webkit --grep "@nav map"`: 2 passed (2.9 min). Load 54.7.
9. Same, `--project=desktop-chromium --grep "@nav (jobs|index)"`: 27 passed, 3 failed (8.7 min); all three were wrong
   locators in my spec, fixed and re-run in 11. Load 43.1 at start, 61 during.
10. Same, `--project=iphone-webkit --grep "@nav jobs"` (first try): cancelled after 3 jobs to add the scroll
    detection; I stopped its leftover processes by PID after checking each `/proc/<pid>/cwd`. Load 74.2.
11. Same, `--project=iphone-webkit --grep "@nav jobs"`, `timeout 2700`: 28 passed, 1 failed (16.9 min);
    start-routine-from-today used the desktop-only "My Routines" card, fixed and re-run in 13. Load 70.0, 52–65.
12. Same, `--project=desktop-chromium --grep "@nav (jobs|index)"`, `timeout 1500`: 30 passed (6.3 min). Load 51.0.
13. Same, `--project=iphone-webkit --grep "start-routine-from-today"`, `timeout 900`: 1 passed (49.5 s). Load 52.9.
14. Same, `--project=desktop-chromium --grep "@nav index"`, `timeout 600`: 1 passed (8.8 s). Load 55.2.
15. `npx eslint e2e/visual/nav.visual.ts` and `npx tsc --noEmit -p e2e/tsconfig.json`: exit 0 / exit 0. Load 40.6.

## Commands run, corrections (same worktree and branch, from 0cea768)

1. `git fetch` and `git switch Kav1n/nav-1` (at 0cea768). Load about 41.
2. `nice -n 10 npm run build`: exit 0 (6 s). Load about 41.
3. `npx prettier --write e2e/visual/nav.visual.ts`, `npm run typecheck`, `LINT_BASE=42f749b npm run lint:changed`
   (04:49–04:52): exit 0, but the typecheck ran behind a pipe, so step 7 repeats it. Load 45–60.
4. `nice -n 10 timeout 2700 npx playwright test -c e2e/visual/playwright.visual.config.ts e2e/visual/nav.visual.ts
   --project=iphone-webkit --workers=1 --retries=0 --trace=off --reporter=line` (04:50–05:01): 33 passed, 1 failed
   (10.6 min). start-empty-from-today failed with "Element is not attached to the DOM" in the tap overlay's scroll
   (the Train hub re-rendered under load). Load 59.8 at start, 66.2 peak, 47.5 at end.
5. Fixed: the overlay retries the scroll once after 500 ms. Same command with
   `--grep "start-empty-from-today|contact sheet"`, `timeout 900`: 2 passed (22.3 s). Load 46.5.
6. Same command, `--project=desktop-chromium`, `timeout 1500` (05:02–05:08): 34 passed (5.9 min). Load 45.6 at
   start, 26.5 at end.
7. `npx prettier --check e2e/visual/nav.visual.ts`: exit 0; `nice -n 10 npm run typecheck`: exit 0;
   `LINT_BASE=42f749b nice -n 10 npm run lint:changed` (18 changed files): exit 0. Load 23.4–31.5.
8. `awk 'length > 120'` on the three changed files: no output.

Each Playwright command ran one spec file, one project and `--workers=1` under `nice -n 10` and `timeout`, one after
the other, never in parallel. There was no full CI and no full E2E run. I killed no processes in this round.

## Decisions

- **Counting rules.** A tap is any click or tap. Typing is listed as a step and not counted as a tap. A scroll is
  not a tap, but the report marks every tap that needs a scroll first. Two steps are counted and pictured without
  being made: Add photo, which opens the OS picker, and Export JSON, which downloads a file. They are marked
  "(not made)". A result already on the page counts 0 ("on screen"), and a job the page cannot do is "none".
- **Tabs in Add Food are tapped only when they are not already open** (`ensureTab`). This avoids counting a tap
  nobody needs.
- **Seed data.** I reused the Q3 visual harness seed: the profiles `seeded` and `active`, the clock fixed at Sun 6
  Dec 2026, and a check-in due. Counts depend on that seed.
- **Q3F-3d call: keep Resume on the Train hub card** (report §4, P4); its fix round now does this. **Keep the floating
  bar on `/train`**, against the Q3F-3d review's m-3 suggestion to hide it there: the hub card scrolls away when you
  look at recent workouts, and the bar is the one control that is the same on every page.
- **History filters on Back:** Q3F-3d keeps History's filters in the URL, but the past workout's "Back to History"
  and the after-delete navigate go to bare `/train/history`. Fix idea in P3 (c): carry the History href along as a
  validated `from` search param, and go back through the in-app stack when there is one.
- **Active logger tab bar.** I propose keeping it visible, which differs from ia.md §1.1 #3, because hiding it would
  add a tap to "jump to Food mid-workout". This needs an ia.md amendment by the coordinator (P7).
- **Summary tap table and typing (n2).** The check proposed "+ typing" in each Quick add cell. That makes the row
  longer than 120 characters, so the row's label says "(you type them)" and the table's legend says typing is not a
  tap. The §3 list shows "+ 1 typing" in full.
- **I did not write `shoot()` or anything under `.shots/Q3`.** Every NAV-1 output goes to `.shots/NAV-1/`.

## Open issues and questions

1. **LG-1.** No remote branch existed at 02:45 UTC, so its effect is not assessed.
2. **iOS edge swipe in the Home Screen app.** Unverified; Playwright cannot run a standalone WebKit edge swipe. P2,
   P3 and P7 ask Kavin to check it on his iPhone.
3. **Safari's bottom toolbar** is not in the iphone-webkit viewport, which matches the Home Screen app. In Safari the
   More page's Settings row is likely below the fold (P8) and the logger's fixed chrome is about 395 px with a rest
   timer (P7); both unverified.
4. **Q3F-3d and Q3F-1 both add bottom room for the floating bar on `/train`.** Check for double padding when both
   merge.
5. **Q3F-1k, Q3F-2 and Q3F-3c have fix round 2 under way.** §4 is read at the tips listed there; recheck their
   navigation lines when those rounds land.

## Recommended follow-ups

- Batch 16: build the fixes Kavin approves (P1–P3, P5–P8). P4 is done by the Q3F-3d fix round. Then re-run the spec
  for each project, one at a time (report §6), and compare `.shots/NAV-1/flows/*.json`.
- After batch 15 merges, update the job locators that change (the "Search" tab tap disappears, "Resume workout"
  replaces "Start workout", the History sheet replaces the phone "none").

## Corrections after the check

The gemini-4-neon check (`docs/notes/NAV-1-check.md` on `Kav1n/nav-1-check`, 96ff624) failed the first report with
3 blocking, 3 major, 5 minor and 4 nit findings. All were in the report or the spec, not the app. Each is fixed:

- **B1.** Settings sections and account flows already had back links on 42f749b; Q3F-1 only moves them onto the
  shared header. The phone list without back links is now 5 groups / 7 routes (Summary, §2.2, §4, P2).
- **B2.** Desktop past workouts already show the exercise history inspector (0 taps, 1 to switch); on the phone
  Q3F-3a gives 1 tap in active and past workouts. Summary row and P5 corrected; P5 now covers routines, programs,
  Progress PR rows and the exercise page order. New job `history-exercise-from-past-workout` measures it.
- **B3.** After Q3F-2: desktop recent food from the Food tab 1, desktop Ask AI 2, Ask AI from Today through Log food
  3, scan 2 → 1, desktop quick add 2 + typing; Ask AI sits beside Scan only; the fix round is pushed (Summary, §3,
  §4).
- **M1.** `/body/photos` has one back link; the second "Back" was the pose filter. Q3F-4 replaced a truncating header.
  The spec now ignores radios, tabs, toggles and list rows.
- **M2.** §4 now lists all nine batch-15 branches at the current tips, with Q3F-1s, Q3F-3b (Q3-3-7) and Q3F-3c
  (Q3-3-13 on `/progress`). "(Q3-3-13)" is gone from P5's Train hub item.
- **M3.** P3 is 4–6 h with its four risks; P5 is 3–5 h in two slices; P7 names the rest-timer bar stacked above the
  tab bar (about 270 px of fixed chrome in the Home Screen app, about 395 px in Safari, estimated), the inert tab bar
  under the number pad and the label crowding. Every proposal has an effort line; the ranking table no longer calls
  P2, P3, P5 or P7 quick wins.
- **m1.** Exercise records need a scroll at both widths: the spec's `history-exercise` now ends with a "see" step on
  History & PRs (Summary row "3 + scroll / 3 + scroll" with typing in the label; after: "2 to 3, no typing, no
  scroll").
- **m2.** `history-exercise-in-workout` no longer counts a dead-end tap: phone "none (no History item)", desktop
  "0 (on screen)"; §4 says none → 1 for Q3F-3a.
- **m3.** New job `start-program-quick-action` measures Today's "Start workout" quick action; §3.1 explains the card
  path's scroll.
- **m4.** Spec: `tabBar` matches "Bottom navigation"; back detection counts header links, "Back"/"Back to"/"‹"
  labels and chevron links only; `/account/signin` added to the map; long lines split for the 120-character rule.
- **m5.** P6 leaves `/targets` alone on the desktop sidebar; library items are described as a vague "Back" label and
  a screen-reader-only h1, not wrong placement.
- **n1.** "Minimize" (US spelling).
- **n2.** Quick add typing is in the Summary row's label (see Decisions) and in §3.
- **n3.** §4 uses the coordinator's current tips (3d17c4b, 0ea7fa9, 8898d6e, 9301936, b6d6905, f76b772, 2bbb516,
  91aabba, f31c330).
- **n4.** §4 gives the measured diary row (y 733–777, tab bar top 787) and the check's estimate for Q3F-2's buttons
  (y 765–809).
- The check's ten Summary edits are applied, including the Safari toolbar wording. Problem 5 (Train Resume) moved
  into P4 to keep the Summary to one page.

Disagreements: one, mild. n2 asked for "+ typing" in the Summary's tap cells; I put it in the row
label ("you type the name") so the cells stay short and every line stays under 120 characters. The numbers are the
same. I agree with every other finding.

## Corrections after the confirmation

The gemini-4-neon confirmation of 45e35ca (`docs/notes/NAV-1-confirm.md` on `Kav1n/nav-1-confirm`, 3ae5047) was
NOT CONFIRMED: 0 blocking, 2 major, 2 minor, 2 nit. I checked each finding against the code before changing the
text; I agree with all six. No number was in doubt, so nav.visual.ts was not re-run; the spec is unchanged.

- **M1 (P5), fixed.** Checked: Recent PRs (`CalendarCard`) is the last card of `/progress` at 42f749b and at
  q3f-3c-progress, so that path needs a scroll; the hub's My Routines card and the Active Program card's Edit link
  are desktop-only (`hidden lg:block`), so a routine or program day is 4 taps on the phone and 3 on desktop. The
  Summary, the table (one row corrected, one row added for the Progress path), the ranking table and P5's Taps now
  name the journeys P5 changes and give these counts; running and past workouts are named as covered by batch 15.
- **M2 (P4), fixed.** Checked at 94f275a: `TrainHubPage.tsx` leads the active card with Resume workout,
  `TrainHubProgramSections.tsx` returns before both Start buttons while a workout runs, and the hub's bar room is
  `lg:` only. P4 is now "done in batch 15", 0 minutes of new code; what is left is a look at `/train`'s bottom spacing
  on the batch build (about 5 minutes, part of the batch check). §4's Q3F-3d item and call say the same.
- **m1, fixed.** The table legend says "scroll" means you have to scroll to reach a control or to see the result.
- **m2, fixed.** P9 has a Risk (a button more in small phone headers, repeats Today's quick actions) and an iPhone
  check (yes, if built).
- **n1, kept as a follow-up.** The bare `catch` in the overlay retry stays; narrow it to detach errors on the next
  spec edit.
- **n2, fixed.** The past-workout row reads "none (Exercises: 3 + typing + scroll) / on screen"; its label is
  shortened to "Exercise history, past workout" and its last cell is no longer bold (nothing changes after batch 15)
  to keep the line under 120 characters. §4 uses q3f-2-food 8eb1095 and q3f-3d-hub 94f275a; neither newer commit
  changes a route or a tap count.

Commands: `git fetch origin`, `git switch Kav1n/nav-1` (45e35ca, equal to origin); `git show` and `git grep` on
42f749b, 2bbb516 and 94f275a; `npx prettier --check` on the two docs; `awk 'length > 120'` on the two docs.
