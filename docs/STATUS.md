# STATUS — resume here

_Last updated: 2026-12-10 09:18 UTC by the server coordinator (Claude Opus 5.5 via Antigravity on
google-cloud-orca-server)._

## Batch 18 passed its gate (2026-12-10 09:07 UTC); the merge waits for Kavin's OK on the sheet
The coordinator's detailed log is `scratch/coord-log.md` in its Antigravity brain folder
(`~/.gemini/antigravity-cli/brain/13568aaf-2ee3-4d12-8873-c17634886755/`). The sections below are older; where they
differ, this one wins.

**State.** The integration branch `Kav1n/feat-fitness-nutrition-app` has batch 17 and docs (`d5dd4f15`); Kavin's private
preview stays at `883c5d3`. Batch 18 (`refs/coord/batch18` = `587fd104`: TEST-RACES, PERF-HARNESS, PERF-K99, PERF-K100
and FIX-RO-LOOP with their review notes) passed CI v2 apart from three triaged failures, and the counted gate. It merges
after Kavin's OK on the before/after sheet (`p2b-polish/.shots/B18-sheet/index.html` in the workspaces folder), which
went to him through the relay at 09:14 UTC; he is asleep until about 12:00 UTC.

**CI v2** (`587fd104`, 06:57 to 08:46 UTC, exit code 1): every step before E2E passed (coverage 343 files, 5,027 tests
passed; bundle 15.78 KB headroom); E2E 1,897 passed, 3 failed, 200 skipped. All three are timing races older than batch
18 that its faster loading exposed, each a batch 19 task: [AskAI] `nutrition-layout.spec.ts:822` on iphone-webkit (K104,
FIX-ASKAI-SHIFT), [ON-2] `onboarding-flow.spec.ts:186` on desktop-webkit (FIX-ONBOARDING-FOOTER) and [FD-9]
`nutrition-off.spec.ts:172` on desktop-webkit (K105, FIX-SEARCH-STALE).

**Gate** (`scripts/perf/strict-run.sh --require-quiet` through `heavy.sh` and `dbus-run-session`, 08:48 to 09:07 UTC,
exit code 0, full catalog; every step counted, at load 2.7 to 8.1):
- Bundle 15.78 KB under the 200 KB budget (batch 17: 6.80). LCP of `/today` (budget 2 s): cold 0.91 to 0.95 s, warm 0.16
  to 0.51 s. Food search p95 6.5 and 8.0 ms (budget 50). Database queries passed on all three projects (the worst
  budgeted p95 14 ms).
- K98 step (report only, slow 4G): the title paints at 3.3 s (Case A) and 2.8 s (Case B) and every Today card at 5.3 and
  4.7 s (batch 17: the title at 6.9 and 6.4 s, the cards at 18.8 and 18.2 s).
- Startup (report only): a warm `/today` takes 542.7 ms at p95 on desktop-chromium and 1,204 ms on iphone-webkit (K95).
- Interactions (report only): saving a ticked set took 110.7 ms at p95 on desktop-chromium, 144 on iphone-webkit and 112
  on desktop-webkit, no better than batch 17's counted rerun (109.0, 155 and 77). On WebKit only the first two to four
  ticks are over 100 ms; on desktop-chromium ticks 6 and 7 of 20. K96 stays open: PERF-K96c. Since PERF-HARNESS
  desktop-chromium is judged by in-page timing too: a recent food takes 147 ms at p95 in the page against 40 ms by Event
  Timing (K97), which PERF-K96c looks into as well.

**Coordinator, next steps:**
1. Kavin: the OK on the B18 sheet; then the merge (a merge commit: only docs differ), the landing docs and a status. The
   iPhone check on the preview (`docs/qa/iphone-checklist.md`) and the real deploy wait for him as before.
2. Batch 19 (rows in TASKS): TEST-AS177, SEGCTRL-RO, SYNC-IMPORT-FAIL, FIX-ONBOARDING-FOOTER, FIX-ASKAI-SHIFT and
   FIX-SEARCH-STALE, then its own CI and gate (GATE-B19). Four of them change what users see (the ON2, SYNC-IMPORT,
   ASKAI and SEARCH-STALE sheets), so batch 19 merges only after Kavin's OK on each.
3. Later: PERF-K96c (the set-save tail and the Chromium recent-food time), PERF-CHUNKS (the shared Today and Zod chunks
   off `/more` and `/settings`), and the batch 16 UI follow-ups with Kavin's iPhone findings in one round.

## Batch 17 merged (2026-12-09 22:00 UTC); the preview build stays `883c5d3`
The coordinator's detailed log is `scratch/coord-log.md` in its Antigravity brain folder
(`~/.gemini/antigravity-cli/brain/13568aaf-2ee3-4d12-8873-c17634886755/`). The sections below are older; where they
differ, this one wins.

**State.** The integration branch `Kav1n/feat-fitness-nutrition-app` has batch 17, the performance follow-ups (merge
`3e60438`, pushed at 22:00), assembled on `93c72c3` from three reviewed branches: PERF-K96 (`1485709`: the
once-a-day housekeeping purge reads in short pages and deletes in short re-checked writes), PERF-K96b (`d755398`: the
workout logger's history reads only the shown exercise's sets, and `useDerived` keeps its state per key) and
PERF-MEASURE (`e914c44`, tests only: WebKit interactions timed inside the page; a report-only measure of when the
Today cards paint on a cold visit). Kavin's private preview stays at `883c5d3` (app code `c833382`). The new tip is
deploy-ready too and adds faster set saves on a long history; switching is Kavin's choice.

**Checks.** Cross-family reviews: PERF-K96 PASS WITH NITS; PERF-MEASURE FAIL, then PASS WITH NITS after a fix round;
PERF-K96b FAIL (a stale state when the exercise changes), then PASS WITH NITS after round 3. CI run 2 on `3e60438`
(19:27 to 21:04 UTC): every step before E2E passed (coverage 337 files, 4,978 tests passed; bundle 6.80 KB headroom);
E2E had 1,887 passed and 4 failed, all triaged with repeat runs and none from batch 17: two browser crashes from the
server's session stop (K103), the Q3-1-7 race (K102, which fails 5 of 12 on the preview's code too) and a WebKit
flake that passed 3 of 3 alone. `npm audit` is as before (K20). Run 1 (18:17 to 19:17) hit its time limit at test
1,301 of 2,091.

**Gate rerun** (`strict-run.sh --require-quiet` through `heavy.sh`, 21:22 to 21:48 UTC, exit code 0; full catalog):
- Bundle 6.80 KB under the 200 KB budget. LCP of `/today` (budget 2 s, counted): cold 0.92 to 0.99 s, warm 0.16 to
  0.55 s. Food search p95 11.7 and 10.0 ms (budget 50). Database queries passed on all three projects (the worst
  budgeted p95 42 ms, on desktop-webkit).
- New K98 step (report only): on a cold `/today` under applied slow 4G the title paints at 6.9 s (Case A) and 6.4 s
  (Case B) and every Today card at 18.8 and 18.2 s. The app-side fixes are K99 and K100, for batch 18.
- Startup (report only): a warm `/today` takes 1,091 ms at p95 on desktop-chromium and 1,069 ms on iphone-webkit (K95).
- Interactions: report only, because another project's runs raised the load to 12 to 40 during the step. Saving a
  ticked set took 132.6 ms at p95 on desktop-chromium (final gate: 1,021.5), 228 on iphone-webkit (547) and 313 on
  desktop-webkit (533). Counted runs at a lower load by the author and the reviewers: 64.3 to 93.7 ms on
  desktop-chromium, 31 to 38 ms on iphone-webkit and 28 ms on desktop-webkit (budget 100), all on the 200-food
  fixture build. The counted rerun on the full catalog (2026-12-10 01:24 to 01:28 UTC, load 3.4 to 4.4) gave
  109.0 ms on desktop-chromium, 155 on iphone-webkit and 77 on desktop-webkit: far faster than the final gate, but
  over the budget on two projects, so K96 is open again (KNOWN_ISSUES).

**Server finding (K103).** systemd stops the user manager about 10 s after the last SSH login ends, and that kills
every Playwright Chromium, which joins the user D-Bus session. Long Playwright and Lighthouse runs now go under
`dbus-run-session --` (AGENTS.md). The host fix, `loginctl enable-linger kav1nraavii`, is the owner's call.

**Coordinator, next steps:**
1. Kavin: the iPhone check on the preview (`docs/qa/iphone-checklist.md`) and his OK; the real deploy only with it.
   The batch 16 UI follow-ups (`docs/notes/B16-FOLLOWUPS.md`) wait for his findings, so that they go in one round.
2. Batch 18 runs on its own branches (rows in TASKS). TEST-RACES (K101, K102; claude-opus) and PERF-HARNESS (the harness
   follow-ups; claude-opus) passed their reviews; the TEST-RACES note says the desktop-webkit flake in
   `account-safety.spec.ts` stays open. PERF-K99 (the catalog load in a worker; claude-opus) passed its re-check after a
   fix round that added a ready handshake, a heartbeat and a bounded wait before the in-process fallback. PERF-K100 (a
   shallower chunk chain for the Today cards; gemini-4-neon) passed its second re-check after three fix rounds: on the
   slow 4G test the Today cards now finish loading in about 5 s instead of about 19 s. CI v1 on the four branches
   together (`bf267bad`, 04:07 to 05:47 UTC) failed 6 of 2,091 tests, all triaged from traces: four came from tests that
   did not allow for the catalog worker (a PERF-K99 CI fix round, tests only, re-check PASS), one is a ResizeObserver
   page error on Progress → Nutrition (an older app bug, fixed by FIX-RO-LOOP: review PASS WITH NITS) and one a lost tap
   on the onboarding footer on desktop (also older; the review of FIX-ONBOARDING-FOOTER left three minor findings, one a
   design call, so it moved to batch 19 with its own sheet). CI v2 on the five branches started at 06:57 UTC; then
   the gate (GATE-B18). Batch 18 adds small visible states (a busy spinner on Start, Skip day, Start empty and Custom
   amount during a slow first tap, and two inline messages when a code chunk fails), so it merges only after Kavin's OK
   on the before/after sheet, which is ready (paths in `docs/notes/PERF-K100.md` on `Kav1n/perf-k100`, section Sheet).
   The other open items are in `docs/notes/B17-FOLLOWUPS.md`.
3. K96 is open again (above): every save over the budget is among the first five ticks, likely while the first
   boot's catalog load still writes. The batch 18 gate measures it on the full catalog with K99's worker; if the
   tail stays, it becomes a batch 19 task.

## The final gate passed (2026-12-09 15:10 UTC); deploy-ready apart from Kavin's iPhone check and his OK
The coordinator's detailed log is `scratch/coord-log.md` in its Antigravity brain folder
(`~/.gemini/antigravity-cli/brain/13568aaf-2ee3-4d12-8873-c17634886755/`). The sections below are older and partly out
of date; where they differ, this one wins.

**State.** The integration branch `Kav1n/feat-fitness-nutrition-app` passed the final gate, the Q4 strict performance
re-run (`scripts/perf/strict-run.sh --require-quiet` through `heavy.sh` in `ci-batch-b`), on its second run, at
`97767a7` (pushed at 15:04). Its app code is batch 16's `c833382`; on top are only the batch 16 docs (`2474b84`), a fix
to a performance test (GATE-INT, `1a88318`) and docs. So `97767a7`, or this docs commit after it (the same app code), is
the build for Kavin's private preview. The performance findings left (K95 to K98, below) are report-only measures, a
limit of the test method and a gap in what is measured; none blocks the preview unless Kavin says so.
Disk: 24,235 MB free at 15:07.

**Run 1** (on `c833382`, to 14:13 UTC) stopped at the interaction test on desktop-chromium, a fault in the test and not
in the app: its "+" lookup (`getByRole('button', { name: /^Log .+ to /i }).first()`) found the diary's "Log food to
Lunch" button, which batch 15b added to empty meals after the Q4 test was written, so it opened Add for Lunch and no
"Added" toast came; also, a toast left from one run could satisfy the next run's wait. **GATE-INT** (`Kav1n/gate-int` @
`97767a7`, gemini-4-neon, the Q4 author; test only) finds "+" inside the Recent tab's list, checks that every run adds
its food (the toast's text, and 20 new diary entries in IndexedDB at the end), clears the toasts outside the timed part
and scopes the navigation, tab and keypad lookups; the budgets, run counts, timeouts and timing method are unchanged.
It failed on the old test and passed after it on all three projects; the coordinator read the diff.

**Run 2** (on `97767a7`, 14:34 to 14:55 UTC, exit code 0; every measurement counted, at load 1.9 to 6.3 on 16 cores).
The data check passed on the full catalog (13,390 foods, 903 exercises, 1,000 barcode shards, release 2026-10-29); the
fixtures were put back afterwards.
- Bundle: passed, 6.79 KB under the 200 KB budget.
- LCP of `/today` (budget 2 s, median of 5, two runs; Lighthouse's simulated slow 4G): Case A (4x CPU) cold 984 and
  979 ms, warm 518 and 500 ms; Case B (iPhone 15 Pro, 1x CPU) cold 925 ms in both runs, warm 147 and 143 ms. On a
  cold visit (a fresh browser profile) the largest element is now the page title "Today · <date>", which paints with
  the first paint; in Q4 it was a Today card's text, at 7.1 to 7.3 s. So the gate no longer shows when the cards fill
  in on a first visit over slow 4G, and Q4-1 stays open as a measurement follow-up (K98).
- Food search (budget p95 50 ms): p95 6.4 ms on desktop-chromium and 6.0 ms on iphone-webkit.
- Database queries on the two-year profile: all passed on the three projects (the worst p95 11 ms; the reference query
  of one exercise's sets over all time takes 74 to 88 ms at p95 and has no budget).
- Startup, report only: a warm `/today` takes 1,079 ms at p95 on desktop-chromium and 1,134 ms on iphone-webkit (p50 593
  and 944 ms), over the 1 s line for a finding, so Q4-3 stays (K95; Q4 had 1,163 ms on Chromium).
- Interactions on the two-year profile (p95, budget 100 ms, report only): on desktop-chromium at 1x CPU ticking a set
  (24 ms), adding a recent food (48), switching tabs (64), opening Add food (56) and opening the number pad (32) are in
  budget, but saving a ticked set to IndexedDB takes 17.5 ms at p50, 1,021.5 ms at p95 and 1,786 ms at most (K96; Q4 had
  2,306 ms at p95 before K68). Linux WebKit is over budget on every interaction (K97): iphone-webkit 843, 174, 276, 211
  and 138 ms in the same order and 547 ms for the save; desktop-webkit 902, 378, 290, 371, 103 and 533 ms. On WebKit the
  test times from the event to the second frame after Playwright has seen the change, so its numbers include Playwright
  round trips and two frames: an upper bound, to be checked on the real iPhone. Chromium at 4x CPU (information only) is
  over budget on all but the tick.

**Coordinator, next steps:**
1. Kavin: the private preview from the build above, which he deploys himself (`docs/deploy-cloudflare.md` §1,
   Cloudflare workers.dev), and the iPhone checklist on it (`docs/qa/iphone-checklist.md`, 111 checks; section 5
   covers batch 16's navigation).
2. At the first deploy, with Kavin's Cloudflare login: the security first-deploy checklist (`docs/security/Q2-report.md`
   §8; the operator copy is `docs/deploy-cloudflare.md` §4.3). None of it can be tested locally.
3. The real deploy only with Kavin's explicit OK.
4. Batch 17, the performance follow-ups, on their own branches (TASKS rows PERF-K96, PERF-MEASURE, PERF-K96b).
   PERF-K96 (the set-save tail, 697 to 66 ms at p95) passed its cross-family review at 16:08 with two nits.
   PERF-MEASURE (WebKit timing inside the page; when the Today cards fill in on a cold visit) passed its re-check
   at 16:47 after a fix round for two harness faults. PERF-K96b (the logger's history now reads only the shown
   exercise's sets, so no tick waits behind a read of all of them) finished its second round at 17:15 with the
   save p95 at 1x back under budget (67.7 and 93.7 ms on desktop-chromium); its review runs since 17:17.
   Then the CI and a new gate before anything merges. The K98 measure shows the cards fill in at about 18 s on a cold
   visit under applied slow 4G over the local HTTP/1.1 server; its app-side follow-ups (the catalog's validation off
   the main thread, a shallower chunk chain for the Today cards) are proposed for batch 18. The batch 16 follow-ups
   (`docs/notes/B16-FOLLOWUPS.md`) wait for Kavin's iPhone findings, so that the UI fixes go in one round.

**Outlook (15:10):** Deploy-ready now, apart from Kavin's iPhone check and his OK (promised for 18:00 to 21:00 UTC).
Batch 17 does not change the preview build: it joins the branch only after its reviews, the CI and a new gate, and
Kavin decides whether the real deploy waits for it.

## Batch 16 merged (2026-12-09 13:52 UTC); the final gate next
The coordinator's detailed log is `scratch/coord-log.md` in its Antigravity brain folder
(`~/.gemini/antigravity-cli/brain/13568aaf-2ee3-4d12-8873-c17634886755/`). Pictures in `.shots/` stay on the disk
(gitignored). The sections below this one date from 2026-12-08 22:22 and are partly out of date; where they differ, this
one wins.

**State.** The integration branch `Kav1n/feat-fitness-nutrition-app` has batch 16 (app code `c833382`, branch tip
`c833382`, pushed at 13:52), assembled on `4011b10` (batch 15b) from eleven reviewed branches: all nine NAV-1 proposals
(K78) as NAV-A to NAV-D, and the leftover groups B16-SYNC, B16-UIKIT, B16-UIKIT2, B16-TRAIN, B16-FOOD, MM-1N and
Q4F-2. Every task was reviewed by the other model family, then had fix rounds and a check where its review asked for
one. The merge had two conflicts: the imports in `apps/web/src/app/Shell.tsx` (both sets kept) and the K56 test in
`e2e/a11y/reflow.spec.ts` (NAV-B's version, whose line check covers the "Measurements" heading that Q4F-2's added
block checked). The coordinator turned the last `test.fixme` in `e2e/a11y/axe.spec.ts` (the missing-workout page,
K89) into a test. The batch 16 CI then found that the Ask your AI privacy test did not allow NAV-B's back stack in
sessionStorage, a real layout shift on the exercise page and two test races; the fix round B16-CI-FIX fixed all four.
It also removes the back stack with the rest of the data and gives Ask your AI and Scan their own back titles.
KNOWN_ISSUES closes K56, K72, K78, K80 to K82, K84 and K89 to K93, and adds K94 as fixed. Kavin gets `c833382` for the
private preview, with his iPhone steps in section 5 of `docs/qa/iphone-checklist.md`.
Disk: 21,347 MB free at 13:52.

**Batch 16 CI** (`1a747f0`, `scratch/ci-batch-16.log`): 11:32 to 13:01 UTC through `heavy.sh` (1 h 29 min). Format,
file-name case, lint, typecheck, unit tests with coverage (332 files, 4958 passed and 3 skipped; 90.26% statements,
92.17% lines), script tests (32), build, the bundle budget (6.99 KB headroom, down from 12.24 KB at batch 15b) and `npm
audit --audit-level=high` passed (the same 4 moderate advisories in glob and minimatch under workbox-build, build-time
only, on the follow-up list). E2E: 1885 passed, 6 failed, 200 skipped of 2091. The failures: the Ask your AI privacy
test `security/privacy-and-ask-ai.spec.ts:172` on all three projects, because NAV-B's per-tab back stack
(`castiron.navStack.v1` in sessionStorage) was not among the storage the test allows; and three on one project each:
`checkin-states.spec.ts:142` TG-3 on desktop-chromium (a race: the Tab walk began while the check-in still loaded),
`muscle-map.spec.ts:243` TR-1 on desktop-chromium (layout shift 0.0176 instead of 0 on the exercise page) and
`a11y/axe.spec.ts:436` on iphone-webkit (a race: the test's next page load raced the app's move to Train after the
workout summary closed). The fix round B16-CI-FIX (`Kav1n/b16-ci-fix` @ `c833382`, from `1a747f0`, claude-opus, the
NAV-B author) fixed all four and two gaps found on the way: the privacy tests check the stored back stack for leaks
(in-app paths only, nothing of the meal) instead of comparing it; the data wipe removes the stack and clears it in
memory (`lib/storage.ts`, a unit test and SEC-15); Ask your AI and Scan get their own back titles (on desktop the stack
named Ask your AI after the diary); TR-1's layout shift was real and came from NAV-D's card order (the exercise
history's loading state was 96 px high, its empty state 21 px), and a one-line loading state fixes it (CLS 0.0176 to 0,
10 of 10 repeats; pictures in `p2b-review/.shots/B16-CI-FIX/`); the axe sweep waits for Train, and the check-in tests
wait for the load. The coordinator's checks on `c833382` passed: typecheck, lint:changed (13 files), 68 unit test files
(769 tests), build, the bundle budget (6.79 KB headroom) and 18 reruns of the changed and nearby specs (the privacy test
on all three projects; sw-and-signout, nutrition-ask-ai, checkin-states, muscle-map, the axe open-sheets tests, nav-back
and nav-exercise-links on desktop-chromium and iphone-webkit; training-logger on desktop-chromium), one at a time
without retries: 137 passed, 17 skipped, none failed (13:41 to 13:52 UTC, load 3.0 to 9.7). So batch 16 merged with app
tip `c833382`.

| Task | Branch @ tip | Scope | Review chain |
|---|---|---|---|
| NAV-A | `nav-a-p9-fix-check` @ `c1201e7` | P1 (a labelled "+ Add" on Food), P8 (Settings gear and sync badge link on More), Q4-BUG-3 (K91), P9 option B (the "+" and its Add sheet on Train, Progress and More) | claude-opus build; gemini-4-neon reviews PASS WITH NITS (`4687a83`, `f3d265f`); fix round `e846364`; check PASS (`c1201e7`) |
| NAV-B | `nav-b-recheck` @ `5e1415e` | P3 (a back stack per history entry with scroll restore), P7 (minimise the logger), P6 (tab highlight by origin), P2 on History and the exercise pages, K56 tab labels, K84, the missing-workout half of K89, NAV-C's F3 | claude-opus build; gemini-4-neon review FAIL (`8f14ae5`); fix round `398ca1b`; gemini-4-neon re-check PASS WITH NITS (`5e1415e`) |
| NAV-C | `nav-c-fix-check` @ `395b8d0` | P2: one back-link style on Body, Targets, Check-in, the Settings pages and the library | gemini-4-neon build; claude-opus review FAIL (`67f7cdb`); fix round `cef9d34`; check PASS WITH NITS (`395b8d0`) |
| NAV-D | `nav-d-fix2-check` @ `7b64828` | P5 (exercise names open the exercise page; PR rows its progress page), P2 on Programs and the routine pages, the missing-program half of K89 | gemini-4-neon build; claude-opus review FAIL (`e4e2234`); two fix rounds; check PASS WITH NITS (`7b64828`) |
| B16-SYNC | `b16-sync` @ `b003341` | engine retry nits, finishMerge into `merge.ts`, the sign-out intent, K90, K72 | claude-opus build; gemini-4-neon review PASS WITH NITS (`389295e`); fix round `9e73ea1`; test fix `b003341` |
| B16-UIKIT | `b16-uikit-recheck2` @ `6424f85` | RadioGroup R2-m1 and R2-n1, the Volume pill's name, R2-n3, the B15B-FIX check minors (a focused target card scrolls clear of the tab bar) | gemini-4-neon build; claude-opus review FAIL (`0cac1c0`); fix round `73c5d45`, re-check FAIL (`368fa01`); fix round 2 `5c0d1ea`; re-check 2 PASS WITH NITS (`6424f85`) |
| B16-UIKIT2 | `b16-uikit2` @ `47e16d2` | R-m4 (the Quick tab scrolls into view), Banner wrapping and order, safe areas in dialogs, chart year labels, R2-n2 | gemini-4-neon build; claude-opus review FAIL (`ded7073`); fix round `40bdf27`; re-check PASS WITH NITS (`0b80268`); fix round 2 `47e16d2` |
| B16-TRAIN | `b16-train-k94-check` @ `9f5603b` | K80, K81, K82, LG-1 N1 and N2, the equipment Pairs row, K94 | claude-opus build; gemini-4-neon review PASS WITH NITS (`34c3239`); K94 fix `97e9edc`; check PASS (`9f5603b`) |
| B16-FOOD | `b16-food` @ `1135ed1` | the open Food findings (Ask AI link, Remaining and Consumed at 320 px, the energy ring number, N5, N7), K92 | gemini-4-neon build; claude-opus review FAIL (`103b2a7`); fix round `8d00adf`; re-check PASS WITH NITS (`066b998`); fix round 2 `1135ed1` |
| MM-1N | `mm-1n-review` @ `8f3ba87` | K93 and the muscle-map nits | gemini-4-neon build; claude-opus review PASS WITH NITS (`8f3ba87`) |
| Q4F-2 | `q4f-2` @ `553dd4d` | Q4's other minors and nits, the plain-words iPhone checklist, `strict-run.sh`, `lighthouse.ts`, the CI-time split, R-3 and R-4 | gemini-4-neon build; claude-opus review FAIL 0/1/5/8 (`7d68284`: a chart check read the page before the lazy muscle map mounted); fix round `553dd4d` (all 14 findings; the coordinator read the diff and reran the changed specs) |
| B16-CI-FIX | `b16-ci-fix` @ `c833382` | the batch 16 CI failures: the Ask your AI privacy test (NAV-B's back stack in sessionStorage), TR-1 (a layout shift from NAV-D's card order: the exercise history loading state is now one line high), the axe sweep and TG-3 races; the back stack removed with the data; Ask your AI and Scan back titles | claude-opus build (the NAV-B author); small round: the coordinator read the diff, took the loading-state pictures and reran the specs |

**Disk rule (standing since 2026-12-09 01:14 UTC).** Kavin handed storage decisions to Elilarasi (`msg_acf1d7cb42b2`).
When a task is merged and its workspace is idle (head in the integration branch, no process, no CI ticket, queued run
or live worker), delete its `node_modules`, build and test output (`dist`, `test-results`, `playwright-report`,
`coverage`, caches) and its `/tmp` probe, dry-run and review copies. Never delete branches, unmerged or unpushed work,
live workspaces, CI folders in use, or picture sheets Kavin has not seen; anything else, ask Elilarasi. Report the
space freed in the normal status. Below 10 GB free, new work pauses; `npm ci` only at 12 GB free or more.

**Coordinator, next steps:**
1. The final gate: the Q4 strict performance re-run (`scripts/perf/strict-run.sh --require-quiet`), the security
   first-deploy checklist (`docs/security/`) and Kavin's iPhone checklist (`docs/qa/iphone-checklist.md`, with the
   batch-16 navigation checks in section 5).
2. Batch-16 follow-ups (none blocks the preview): the shared Toast shows one word per line at 320 px with 200% text; the
   Add sheet cannot be swiped down yet (outside taps and Close work); the NAV-D Cancel and header-back guards (NAV-D
   fix-2 N1 and N2); NAV-B's open items (`usePinGuard` on the logger's sticky header at 320 × 568 with 200% text, its
   hooks out of `ui/PageHeader.tsx`, a `--floating-w` token) and a firmer scroll settle in shell Q3-1-7, which now has 8
   px to spare above the floating bar; a RadioGroup card revealed upward can stop with its focus ring 4 px above the
   viewport on WebKit, and a test comment promises a check the test does not make (n-1 and n-2 of the second B16-UIKIT
   re-check); the UIKIT2 RR-1 test waits a fixed 100 ms; `docs/notes/NAV-A.md:496` should cite 187.76 KB; the other
   review nits (MM-1N n1 and n2, UIKIT2 n5, NAV-C N1, B16-TRAIN); the SYNC cross-tab sign-out case; the known flaky
   tests (`keyboard.spec.ts:328` on WebKit, `progress-overview` and `nutrition-add` under load); after a data wipe,
   other open tabs keep their own back stack until they close; at 390 px the exercise history panel still moves the
   cards below by 21 px, and more when an exercise has history; 4 moderate npm audit advisories (glob and minimatch
   under workbox-build, build time only). The full list, with the source of each item and the older follow-ups, is
   `docs/notes/B16-FOLLOWUPS.md`.
3. Deploy only with Kavin's explicit OK.

**Outlook (13:52):** The final gate next: the strict performance re-run through `heavy.sh` on a quiet host (about 1
to 2 hours), the security first-deploy checklist and Kavin's iPhone checklist. Deploy-ready, apart from Kavin's
iPhone check and his OK, at about 18:00 to 21:00 UTC. The real deploy waits for Kavin's explicit OK.

## Current phase
**Phase 4 (quality), on the Linux server.** The laptop coordinator handed over on 2026-12-07
(`docs/notes/server-handoff.md`, attachments in `docs/notes/server-handoff/`); its history is in `docs/CHECKPOINTS.md`
and in git (this file before the hand-off). Everything now runs on google-cloud-orca-server (16 vCPUs since the
2026-12-09 restart, 31 GB RAM, 64 GB disk shared with NotEnoughNotes). No fixed worker cap (owner, 2026-12-07 21:25
UTC): add a worker whenever the schedule needs it. Both projects follow the server CPU rules (owner, 2026-12-07 21:42
UTC; AGENTS.md): heavy runs wait in one shared queue for both projects (`/home/kav1nraavii/orca/shared/heavy.sh`, two at
a time, first come first served, niced), Playwright and Vitest are capped at 2 workers in their configs, workers check
only what changed while building (`npm run lint:changed`, incremental `npm run typecheck`), WebKit runs only where
Safari behaviour matters, and E2E runs against one production build. Keep `df -h /home` above 10 GB free and release
finished workers. Orca Run `run_a371e6a90e1a`; Antigravity only.
- Pushed: origin `Kav1n/feat-fitness-nutrition-app` has **batch 14** (the merge `84a96e0` of the candidate `40e5c47` and
  the review notes `b582e9b`, pushed 2026-12-08 22:10 UTC) on top of batch 12 (`e6d27c0`, pushed 20:07; CHECKPOINTS):
  **UI-glyphs** round 5 (`e4b9761`; Kavin 17:58), **UI-refresh B** (`0799dfe`, B1–B10; Kavin 17:59) with **B11**
  (`12685fa`; Kavin 20:48: B11 and the phone page headers are OK as shown), **K60** (`a5fe7e1`) with its layout-shift
  fix **K60-CLS** (`fbe651f`) and **K60b** (`55affc4`), **K57 M1** (`c14257f`) and **M2** (`6f9806e`), **Q1**
  (`955fa96`) and **K65** (`2b72208`), each after a cross-family review (the notes are in `b582e9b`). **Batch 14**
  (heavy ticket 171, 20:53–22:07, `ci-batch`, port 4925): format, lint, typecheck, the unit tests with coverage, the
  script tests, build, check:bundle (185.63 KB) and audit passed; E2E: 1272 passed, 2 failed and 109 skipped, both
  failures explained. `signout-multitab.spec.ts:223` on desktop-chromium is K67, a set-up race in the test: confirming
  the recovery kit arms the leading tab's 2 s sync debounce, which can fire just before the other tab's sign-out click
  (the coordinator's forced probe failed 8 of 10 runs at the predicted click times and none of 10 at other times).
  `sync.spec.ts:330` on iphone-webkit is K44: most likely the test's offline toggle cut a lazy chunk that device B was
  still loading, and React logged the caught error (every sync check had passed); it passed alone in 13.8 s. Batch 13
  (`9f73821`, with K60's layout shift) was not pushed alone. Kavin was told at 22:11 (`msg_8ab95e54488c`).
- **K67** (test only, `e2e/signout-multitab.spec.ts`): `9086317` (fix `bdde86f`, claude-opus `ctx_68acf5fb8e93`,
  `ui-muscles-review`, branch `Kav1n/k67-signout-test` from `40e5c47`): the two-tab set-up waits until the leading tab
  has finished the confirmation's sync (a pull at least 2 s after the click, a push after it, nothing in flight and an
  empty outbox), and the strict assertion is unchanged; the forced probe failed 5 of 6 before and passed 6 of 6 after.
  Review PASS WITH NITS at 22:12 (gemini-4-neon `ctx_885bb677e36e`, `ui-refresh-a`, note `9e90642` on
  `Kav1n/k67-review`: 0 blocking, 0 major, 0 minor, 3 nits; its own forced probe failed 3 of 6 on the old set-up and
  passed 6 of 6 with the fix; the spec passed 3 of 3 on each project). K67 joins the next batch; its nits are follow-ups
  (next steps).
- Review rule (coordinator, 2026-12-07 22:55 UTC): the shared queue is the bottleneck (8 runs in line at 22:52), so a
  reviewer skips the full CI when the author's final gate ran on the same app code and runs targeted checks instead
  (lint:changed, typecheck, the changed unit tests, one build with check:bundle, the task's specs one file per run).
  Since 23:50 fix rounds and their re-reviews also run targeted checks only (about 2.5 hours of runs were in the
  queue). The coordinator's full CI on the merged result, through the queue and before the push, is the pre-merge
  gate (AGENTS.md: full CI once, at the pre-merge gate).
- Kill rule (coordinator, 2026-12-07 23:27 UTC; AGENTS.md): at 23:11 a worker's `pkill -f "playwright test"` killed
  every Playwright run on the server, including B6a's final CI, the K24-shell repeat check and a NotEnoughNotes check
  (about an hour of queue time). Workers kill only processes they started, never by pattern or port; every running
  worker, the review template and the NotEnoughNotes coordinator have the rule.
- Reporting: Kavin's questions, decision gates and status updates go to `bot:Elilarasi` (since 2026-12-07 22:00 UTC);
  his answers come back through the relay session `88537010…`, and Arasan still sends instructions. Questions for Kavin
  go only through Elilarasi, which replies with his answer when he is awake; never pass them to Arasan, even when
  Elilarasi ends a turn without answering (Arasan, 2026-12-08 07:43 UTC). Kavin answered the licence, deploy and
  iPhone-testing questions and picked the look, the Hevy features, the UI models, the glyph quality bar and four charts
  on 2026-12-08, then the muscle map merge, the glyph silhouettes, the restyle direction, the glyph merge and the order
  of Part B's merge (Decided).
- Server worktrees (`/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/`, all nested in Orca), with E2E ports: the
  Tasks table in the top section says which worker uses which. `ci-batch` (4925) is the coordinator's batch-CI worktree,
  detached at the commit under test (`ci-batch.sh` v3.3 takes the worktree and port from `CI_BATCH_WT` and
  `CI_BATCH_PORT` and runs E2E with `--trace=off`: with `retain-on-failure` each Playwright worker keeps its trace data
  until it exits, and batch 10's grew to 2.75 GB at about 150 MB a minute); `ci-batch-b` (4926) is the second batch-CI
  worktree (batch 15b), with the LG-1 author's pictures. Disk: the standing rule in the top section (2026-12-09 01:14
  UTC) replaces Kavin's two one-off approvals of 2026-12-08 (15:08 and 17:59). Reuse finished worktrees for new tasks.
  Free ports: 4900, 4968 and 4995.

## Decided so far (details in the ADRs, PRD and `docs/CHECKPOINTS.md`)
- **Product:** Castiron, a free, private, offline-first strength-training + nutrition app.
- **Platforms:** iOS + desktop only. Android is out of scope (user, 2026-12-06).
- **Delivery:** an installable PWA (iOS 18.4+ Home Screen, desktop Chromium/Safari) built with React 19, TypeScript,
  Vite 8 and Tailwind 4 (ADR-0001, ADR-0002).
- **Look (Kavin, 2026-12-08; PRD PL-9, ADR-0002 amendment of 2026-12-08):** light and dark themes with a System,
  Light or Dark setting (System by default), replacing dark-only; the Graphite Grid direction (cool grey light, deep
  blue-black dark, framed 44 px number cells, extra set rows) with Castiron's lavender as the action accent (`#6046b8`
  light, `#b8a6f8` dark) and teal for Energy and the strength tier; Figtree, self-hosted (OFL-1.1); about 14
  movement-pattern glyphs drawn for the app on exercise cards. Increased contrast and forced colours stay. The look
  applies when the features are complete: UI-theme merges after B8, HV-1 and HV-2, then UI-refresh restyles.
- **Licence (Kavin, 2026-12-08):** AGPL-3.0-only (`LICENSE`, `package.json`; `01b61ac`). Open Food Facts data keeps
  ODbL with attribution; USDA data stays public domain.
- **Hevy picks (Kavin, 2026-12-08; `docs/research/hevy-features.md`, PRD TR-12–TR-14, PG-9 and §12):** before deploy,
  repeat a past workout and edit a workout's start and end time (HV-1), and the rest-timer pill on the exercise card
  and in the routine editor and the estimated routine duration (HV-2). Twelve more are v1.1 (PRD §12), among them
  exercise how-to images drawn for the app. Not picked: pinned exercise notes, the lock-screen rest alert (B9, Web
  Push) and Apple Health export.
- **Deploy and preview (Kavin, 2026-12-08):** the app goes to `castiron.<his-account>.workers.dev`; iPhone testing
  first on a private `workers.dev` preview. Both need his explicit OK at the time, and he types his Cloudflare login
  himself.
- **UI models (Kavin, 2026-12-08 04:09–04:16, widened at 20:51 UTC, amended at 21:13 UTC; MODEL_ROUTING):** anything UI
  related (UI design, front-end feature work, UI fix rounds, UI reviews and re-checks, the Q3 audits and Q4, whose
  accessibility half is a UI review) runs on Claude Opus 5.5 or Gemini 4 Neon inside Antigravity, one family authoring
  and the other reviewing. Gemini 4 Carbon may also author or review UI design work when it helps the design, paired
  with Opus (21:13). Sonnet, Argon, Hydrogen and Flash stay off UI work. Work already running at 20:51 may finish on its
  model, but its review or re-check is Opus or Neon. Other tasks (E2E journey tests that change no app code, docs,
  security, server code) keep their models.
- **Glyph quality bar (Kavin, 2026-12-08 04:13; UI-glyphs spec amendment):** one figure canon and pose logic across
  the set, believable proportions and joint angles drawn from real movement references, clean paths (a test audits
  them), readable at the real sizes in light, dark and increased contrast. The reviewer compares the glyphs at 1x
  and 2x and rejects generic ones, and Kavin sees the contact sheet before the merge. Its Lucide 24 × 24 grid and
  2 px stroke no longer apply to the movement glyphs: they are filled silhouettes since 15:09 (below).
- **Charts (Kavin, 2026-12-08 04:13 and 04:24; PRD §9, TR-15, NU-9, TD-4, PR-8):** a chart only where it genuinely
  helps (a trend, progress, a distribution or a comparison), loaded with its screen and inside the bundle budget, with
  a text summary and a data table (PR-6); every v1.1 spec names its chart. v1 adds four: the session comparison on the
  finish summary, the diary week strip and the readiness trend on Progress (CH-1, after B8), and the Today weight
  sparkline and week training bars (TD-4, in UI-refresh).
- **Data:** local-first Dexie with per-field HLC merge and a seq-cursor/CAS sync protocol (ADR-0003, ADR-0007).
- **Server:** Hono on one free Cloudflare Worker + D1; Node + SQLite for self-hosting (ADR-0004).
- **Accounts and encryption:** username + passphrase, client-side Argon2id, E2E AES-GCM on by default, recovery kit
  (ADR-0005 and its A1x amendment). "Sign out and remove data" deletes the database and every
  registered `castiron.*` device key.
- **Data sources:** bundled USDA FDC (CC0), UPC shards from USDA Branded, live Open Food Facts lookups with consent,
  client-direct (CORS verified 2026-12-06), free-exercise-db metadata (ADR-0006).
- **Plan maker (user, 2026-12-06):** up to 5 gym profiles (presets plus an equipment checklist); templates substitute
  the closest exercise the gym supports; one-tap "Adapt for <gym>"; 5/3/1 and GZCLP need barbell, rack and bench.
- **Ask your AI (user, 2026-12-06, option 1 only):** the user shares a meal photo with their own ChatGPT, Claude or
  Gemini and pastes the reply back; foods and grams become editable "AI estimate" lines; calories and macros come from
  Castiron's database. No server, keys or OAuth. Connectors and "Sign in with ChatGPT" were declined.
- **Custom macro split:** protein in g/kg (0.8–4) plus fat % of energy (20–80), carbs are the remainder
  (science.md §4); `customSplitMinimumKcal` tells the UI the lowest energy a split supports.
- **CSP:** `script-src 'self' 'wasm-unsafe-eval'; style-src 'self'`. Zod runs `jitless` (set once in
  `core/schema/zod.ts`, the only module allowed to import `zod`; ESLint enforces it in core and apps).
- **Web layers (ARCH §2.1):** features import db and sync only through `@/db` and `@/sync`; ESLint enforces the layer
  rules (tightened for `features/**` and worker tests by the B4a follow-up round).
- **Bundle (K29):** `apps/web` declares `sideEffects` (CSS only); `main.tsx` and `app/boot.ts` import db modules by
  file; a feature's `index.ts` imports nothing from `@/db`, and ui components are imported by file
  (`_feature-common.md`). Eager feature code (`index.ts`, route definitions and their `validateSearch`, commands,
  Today card and settings entries), and any module whose exports it uses, imports no values from
  `@castiron/core/schema` or `zod`: the schema barrel loads Zod and every table schema. Search params use plain
  parsers (B5a's `parseDiarySearch` is the model); constants come from the Zod-free `@castiron/core/schema/base`
  (B4c, merged), and `check:bundle` fails on any Zod or table-schema module in the initial route. Core keeps its
  `sideEffects` list: `false` would drop Zod's jitless setting (B4c).
- **Search params (B6a review, issue 4):** TanStack Router merges a route's validated search over the raw URL
  search, so a key the parser leaves out keeps its raw value. Parsers return every key the route owns (`undefined`
  when invalid), accept numbers and booleans for string params, and pages read the parsed value, never a cast of
  `useSearch({ strict: false })` (`apps/web/src/app/README.md`, `_feature-common.md` §5, ARCHITECTURE §3.3).
- **Toolchain:** Node 26.14.0 through nvm on the server; every bash session runs the environment line in AGENTS.md. `npm
  run ci` is the merge gate; run lint right after every merge, before committing it. WebKit-only timeouts in specs a
  task doesn't touch (K24): the worker reruns those files once alone with `--workers=1` and reports any that still time
  out; the coordinator reruns WebKit on the merged code before committing the merge.
- **Glyphs (Kavin, 2026-12-08 15:09 and 17:58 UTC; replaces his 05:36 outline style):** the 16 movement glyphs are
  filled solid silhouettes, pictogram figures like Apple Fitness workout icons or Olympic sport pictograms, drawn for
  the app (no Apple, Olympic, Hevy or MuscleWiki art): one family with the same figure proportions, a solid
  `currentColor` fill, readable at 32 px in light, dark and forced colours, each figure filling its disc well. The app
  icons stay Lucide. At 17:58 he saw round 5's before-and-after sheet and said to merge them as they are, with no
  further round for the extension or curl glyphs, through the normal checks and a test batch (tested in batch 13; they
  merged with batch 14 because of K60's layout shift).
- **Muscle map (Kavin, 2026-12-08 05:38 and 15:05 UTC):** the react-native-body-highlighter art (MIT), lavender
  primary, teal or a lighter tint secondary, no hatching, in a lazy chunk; merged at 15:07 as it is, middle back
  included.
- **Restyle direction (Kavin, 2026-12-08 15:14, 15:48, 17:59 and 20:48 UTC):** the early look of UI-refresh A and B is
  right as it is (no button frame for "Custom amount", no larger desktop charts). He saw A's final pictures and at 15:48
  said to merge A once a full test run on it is green; the fix for the tab labels and the "Measurements" title at 320 px
  with 200% text goes to the Q3 audit (K56). He saw B's final pictures and at 17:59 said to merge B after A's batch is
  green, in its own batch, and to tell him when it merges. At 20:48 he saw B11's pictures and said B11 and the phone
  page headers (the actions on their own row under the title on the six phone pages) are OK as shown; both merged with
  batch 14. Glyph discs (B6, coordinator 18:18, option A): 40 px in the logger's exercise band; 32 px in the routine
  editor and detail, the add-exercise sheet and the History workout-detail rows; none in Programs (no row there is one
  exercise).
- **Initial-route bundle (coordinator, 2026-12-08 18:05 and 18:52 UTC):** ADR-0002's 200 KB gzip budget governs, and
  `check:bundle` enforces it; 184.85 KB was only UI-refresh A's allowance. K57 M1 was accepted at 185.37 KB (an eager
  card boundary), and M2 may reach 185.60 KB because it keeps the once-per-route-change retry. Lazy chunks do not count.
- **Estimate (sent 2026-12-08 03:50 UTC, msg_629971349faa and msg_766b2d45297b; updated 04:24, msg_b35441da3913, 05:48,
  msg_006e418468f6, 13:56, msg_a4134a48b58f, 16:42, msg_9c0127186561, and 20:37, msg_d21f55537e80):** UI-refresh A
  merged with batch 12 (pushed 20:07); B, the glyphs, K60 with its fix, B11, K60b, M1, M2, Q1 and K65 merged with batch
  14 (pushed 22:10, ahead of the 23:00–23:30 estimate), and the private preview steps went to Kavin at 22:11. The app is
  ready to deploy (Q1–Q4 with fixes, L1, final gate green) about Wed Dec 9 08:00–16:00 UTC, at risk. Deploying needs
  Kavin's OK and his Cloudflare login, which the estimate does not include.

## In flight
See `docs/TASKS.md` (status column) and the Orca Run in its header.

## Exact next steps (hand-off note §12; merge gate §9)
1. **Private preview:** the steps went to Kavin through Elilarasi at 22:11 as a question (`msg_5f662f4190ea`, body
   `relay-preview-steps.txt` in the coordinator's scratch; Elilarasi put it on his item 1): commit `b582e9b` (batch 14,
   with `ba1c693`, the L1 checklist `f2b22cd` and K60 with its fix), `docs/deploy-cloudflare.md` section 1 (1.1,
   1.3.1–1.3.5, 1.4 and 1.6) and the section 4 "Preview" checks, run on his Windows laptop with his own Cloudflare
   login, a separate `castiron-preview` Worker and D1 database. It asks for his OK and his choice on Access (a card, or
   the public link of 1.4). Act only on his answer and help only as asked; never run `wrangler login`, a deploy, `secret
   put`, `d1 create` or anything with `--remote` without his explicit OK.
2. **Next batch:** K67 (`9086317` with its review note `9e90642`), the Q-phase fixes and Q4's accessibility specs, built
   as a new candidate on the integration branch with batch 14's procedure: the full CI through heavy.sh in `ci-batch`;
   grep the ✘ lines (the console-guard self-tests are expected failures, `test.fail`), copy the error context and rerun
   each failure alone (K36 failures are never flakes; K64's `ActiveWorkoutBar.test.tsx`, K66's
   `nutrition-diary.spec.ts:174` and K44's `sync.spec.ts:330` are known); green or only explained failures → a `--no-ff`
   merge, a check that the merge differs from the candidate only in docs, a notes commit (never `.shots`), push,
   `ci-batch-last-green`, the docs and a status to Kavin. A real failure caused by a part goes back to an Opus or Neon
   author, with the other family reviewing, then a new candidate.
3. **Q phase** (specs `e0a4ff6` and `1d37e63`; Kavin's UI rules): **Q3-0** (the capture harness and screenshot set) runs
   on claude-opus `ctx_0ae79609f2f7` since 20:58 (`ui-theme-review`, port 4969, `Kav1n/q3-capture` from `40e5c47`; its
   capture holds a heavy slot since 21:56); the claude-sonnet start (`ctx_4f9824eeb7b7`, 20:47) was stopped under the
   rule, and its draft is not used. When Q3-0 reports, a gemini-4-neon reviewer checks the harness and the capture set
   (console guard not loosened, the root config's `--list` count unchanged, no app code, the manifest); then the
   auditors Q3-1 @shell (claude-opus), Q3-2 @food (gemini-4-neon), Q3-3 @train (claude-opus) and Q3-4 @body
   (gemini-4-neon) on branches from Q3-0's tip in the finished worktrees with `node_modules`, each with the spec's known
   items (K40, K41, K56, K61, K62, K66 and the rest); then the fix tasks (Opus or Neon authoring, the other family
   reviewing; Carbon may pair with Opus on design), folding in the K65, M1, M2, Q1 and K67 nits where they fit; then the
   next batch. **Q4** runs on gemini-4-neon `ctx_0892cbe8544b` since 21:04 (`p2b-polish`, port 4964,
   `Kav1n/q4-perf-a11y` from `40e5c47`): budgets counted only at a load of 12 or less (K54), both themes (K55); a
   claude-opus review when it reports; app fixes go to Opus or Neon, and its accessibility specs join the next batch.
   Then **L1 part 2** (README and the guide; claude-sonnet with a gemini-4-neon verifier) once Q3-0's README screenshots
   exist (`docs/design/screenshots/`); its worktree may need `npm ci` (check `df` first).
4. **Follow-ups** (with or after the Q phase; UI ones on Opus or Neon): the `relative` wrappers in `MiniBarChart.tsx`
   and `ProposalCards.tsx`; K43; new app icons; K39; `training-logger.spec.ts:386-387`; a parity test for
   `noticeHints.ts` against core; a notice chunk that fails after the 6 s safety timer still shifts the page twice; K57
   review n2; K64 (unit timeouts under load and the `ActiveWorkoutBar.test.tsx` timer flake); A's local copy of the
   perf-mode helper onto K54's; a Playwright trace setting by environment variable; K57 M2's nits (`e494653`: n-1 the
   workout-controls message into the lazy slot chunk, about 0.03 KB; n-2 an error code in the silent boundary's log; n-3
   "Try again" wraps at 320 px; n-4 the focus wrapper stays after recovery); K65's nits (`372fad2`: n-2, n-4, n-5 and an
   `ItemPicker` gate test; `eb1e386`: r-1 the gate's last-searched release is kept per component, so a remount during
   the worker's own 0.2–1.3 s catalog re-read can keep an empty answer, fix: keep it per `SearchClient`; r-2 a failed
   re-read on the loading → ready edge is never retried, fix: `refresh()` reports success or the key reverts; r-3
   waiters parked before `dispose()`, a test hook only; r-4 the unused `key` and a second catalog live query in
   `SearchTab`); Q1's nit R3-N1 (`69ec1a5`: the reconnect drain idles 5 s on Chromium); the app-side update check that
   can be in flight when the network drops (`pwa.ts` `reg.update()`, under K37; Q1 re-review 2 R2-2); the last control
   on Today sits 9 px under the floating bar at full scroll (`main`'s bottom padding leaves out the 62 px bar); three
   chunk hosts with no consumer (`ExerciseHistoryPanel`, `GymSwitcher`, `GymEquipmentChecklist`); K44's chunk failure in
   batch 14 (retry a failed component chunk on `online`, or let `sync.spec.ts` wait for device B's chunks before its
   offline toggle); K67's nits (`9e90642`: n-1 an `onupgradeneeded` guard in `outboxCount`, n-2 time the wait from the
   dirty broadcast instead of the click, n-3 a `finally` around the request listeners) and its note's step 6 (a
   navigation 2 s or more after the recovery-kit confirmation could cancel a sync on WebKit in
   `signout-inflight.spec.ts` and SEC-18; a shared leader-idle helper if they ever flake). Then the final gate.
5. **Bundle:** batch 14 (pushed) is 185.63 KB of 200 KB (batch 12 184.72 KB, batch 13 185.38 KB; ±0.01 KB is the build's
   embedded commit hash; the muscle map and the glyphs are in lazy chunks).
6. After each merge: status to Elilarasi, update TASKS, STATUS and CHECKPOINTS, delete `apps/web/public/data` after
   fixture changes, keep `df -h /home` above 10 GB free; free disk space under the standing disk rule in the top section
   and reuse finished worktrees for new tasks.

## Blockers / needs user (ask only when the work reaches them)
- **Private preview and deploy:** decided (`castiron.<his-account>.workers.dev`, iPhone testing on a private preview
  first), but each needs Kavin's explicit OK at the time and his own Cloudflare login (ARCH §15, §19 #14). The preview
  steps went to him at 22:11 UTC (`msg_5f662f4190ea`, at `b582e9b`); waiting for his OK and his choice on Access.
- **Real-iPhone checks** (K4, K5, K19, K30): Open Food Facts from Safari, Argon2id timing, `-apple-system-body` with
  tabular figures, rem container queries with Dynamic Type, the `switch` attribute, VoiceOver, camera focus,
  `OffscreenCanvas` in workers, Web Share with files (also for Ask your AI and the workout share card, from the Home
  Screen app), dictation punctuation, the status bar in light and dark, progress photos saved, compared and deleted in
  the Home Screen app and still there after a restart.
- **WB-5 support resources and science figures** (K6, K9): verified by the Q3-4 content audit before release.
