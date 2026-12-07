# Server hand-off: from the laptop to google-cloud-orca-server

_Written 2026-12-07 15:10 EST by the laptop coordinator (Claude Opus 5.5 Max via Antigravity) when the owner moved the
project and its coordinator to the Google Cloud server. The laptop no longer runs agents. Read this note first,
then `docs/STATUS.md` and `docs/TASKS.md`. The files it mentions as attachments are in `docs/notes/server-handoff/`
(see its `README.md`)._

## Executive summary
- **Phase 3 (build); the whole project is about 77–78% done.** Integration is `Kav1n/feat-fitness-nutrition-app`
  (GitHub's default branch). It has every foundation task plus B4a, B4b, B4c, B5a, B7a1 and B7a2. Its last code
  commit is `971576a` (the B5a polish); the hand-off commit on top of it changes docs only.
- **Nothing is running.** Orca's restart at about 10:10 stopped every laptop worker, and the laptop Orca run
  `run_2b3b26c74f4e` is retired. Start a new run on the server.
- **In flight, none merged:**
  - B6a (training) waits for its re-review 1.
  - B7c (weekly check-in) is code-complete but not reviewed.
  - B5b-1 (barcode scan), B5c (Ask your AI) and B5b-2 (food library) stopped mid-work.
  - Each stopped worker's uncommitted work is one `wip:` commit on a `wip/*` branch, on top of its task branch.
    These commits are not CI-checked (§4).
- **Not started:** B8, B6b-1, B6b-2, B7b, B9 (optional), Q1–Q4 and L1. L2 will likely be skipped.
- **Open work from the owner's server check:**
  - The body-photos WebKit skip must also cover Linux (K30).
  - A real sync bug: a crypto worker that fails to load leaves sync stuck for good (K34).
  - Details in §7.
- **Suggested order on the server:** §12.

## 1. Where the project is
- Phases 0–2 are done:
  - setup, research R1–R7 and the PRD;
  - ARCHITECTURE and ADRs 0001–0008, with the A1x amendments;
  - design D1 and D2;
  - the S1 and S2 feature specs.
  Every remaining build, quality and release task has a spec in `docs/task-specs/` (review specs in `reviews/`),
  except the optional B9.
- Merged build work: B0, C0, B1, B1b, B1c with C1, B1d, B2, B2b, B2c, B3, B3b, U1, U1f, B4a, B4b, B4c, B5a, B7a1 and
  B7a2 (table in §3.1).
- **Initial route:** 183.89 KB gzip of the 200 KB budget, measured on `a35f56c` (B4b + B5a). Nobody measured
  integration after the B5a polish (`971576a`). Run `npm run check:bundle` on the server before you give authors a
  base number.
- **Last full laptop gate**, on `a35f56c` (09:07–09:40, machine at about 100% CPU):
  - Passed: format, typecheck, 166 unit files (3,051 tests passed, 1 skipped), build, check:bundle (183.89 KB),
    `test:scripts` and audit.
  - E2E: 423 passed, 36 skipped, 21 failed. Rerun alone, 20 of the 21 passed (K24). The last one,
    desktop-webkit `e2e/body-photos.spec.ts:237`, passed 2 of 4 runs alone.
- **`971576a`** (the B5a polish, merged 09:52):
  - The coordinator checked the diff.
  - The author's checks on its branch: format, lint and typecheck; nutrition unit tests (25 files, 351 passed);
    build; check:bundle 174.85 KB PASS; nutrition E2E green apart from one desktop-webkit timeout (§5).
  - The coordinator's targeted check on `971576a` stopped with Orca at about 10:10. Typecheck had passed.
- **The owner's server check** (before the move):
  - all 33 branches present;
  - static checks, unit tests, build, bundle check and audit pass;
  - E2E 442 of 480 passed. The two findings in §7 come from its failures.

## 2. Nothing is running
- Orca restarted at about 10:10 and every laptop worker stopped. Their dispatches in `run_2b3b26c74f4e` are dead and
  can't be resumed from the server:
  - B5b-1 `ctx_422639148fa0`, B5b-2 `ctx_8ff2a10992f2`, B5c `ctx_e509363fd6ed`, B7c `ctx_0316d8aae544`;
  - B6a re-review 1 `ctx_a6e1ba93662e` (claude-opus, dispatched 09:59; it wrote nothing).
  - B6a's fix round (`ctx_4962484036f8`) and B5a's polish (`ctx_fb600f6223a8`) had already finished.
- The owner saved the stopped workers' uncommitted changes as the four `wip/*` branches (11:32) and pushed every
  branch (11:39).
- At the wind-down the coordinator checked all 29 laptop worktrees and found nothing else uncommitted or unpushed:
  - The four snapshot worktrees matched their wip commits, apart from three throwaway files: a typecheck log, a
    bundle log and a one-off test-runner script. They were moved out of the repo.
  - Those four laptop worktrees now have their `wip/*` branch checked out. The task branches are unchanged.
  - Every worktree is clean.
- No workspace or branch was deleted. The laptop copies stay until the server copy is confirmed working. The
  coordinator's hourly cron is stopped; don't recreate it on the laptop.

## 3. Tasks: branch, state and next step

### 3.1 Merged into integration
Each tip below is an ancestor of integration.

| Task | Branch | Tip | Merged as |
|---|---|---|---|
| A1x ARCH and ADR amendments | `Kav1n/a1x-arch-amend` | `2f48a01` | `04de921` |
| B0 monorepo scaffold | `Kav1n/b0-scaffold` | `7491783` | `423042f` |
| B1 core schemas | `Kav1n/b1-core-schemas` | `d486e59` | `dc0998e`, `8c77f76`, `a421280` |
| B1b domain math, B1c parser, C1 macro split | `Kav1n/b1b-domain-math` | `c20ece7` | `4c4071e`, `d8491e3`, `4e69a39` |
| B1d gym profiles | `Kav1n/b1d-gym-fit` | `0f233cf` | `729f6b2` |
| B2 data pipeline | `Kav1n/b2-data-pipeline` | `11395d2` | `c30a714` |
| B2b exercise `needs` | `Kav1n/b2b-apparatus` | `6b6cbab` | `4214004` |
| B2c bodyweight gap fill | `Kav1n/b2c-bodyweight` | `2dd2e67` | `6f60c10` |
| B3 sync server | `Kav1n/b3-server` | `8dcd6cd` | `20deef3`, `317e82d` |
| B3b Node backups | `Kav1n/b3b-node-backups` | `e373765` | `8b9da90` |
| B4a web data layer | `Kav1n/b4a-data-layer` | `a2f0395` | `04beb0b`, `d4db8bc` |
| B4b sync engine, crypto worker, account | `Kav1n/b4b-sync` | `918be1a` | `a35f56c`, polish `bebb9a5` |
| B4c entry bundle diet | `Kav1n/b4c-bundle` | `981fe49` | `62b9778` (follow-ups `c1e8529`) |
| B5a food diary | `Kav1n/b5a-food-diary` | `8506f09` | `c1377bc`, polish `971576a` |
| B7a1 onboarding, targets, wellbeing | `Kav1n/b7a1-onboarding` | `932d222` | `f47931a`, polish `1c63500` |
| B7a2 body metrics, weight trend, photos | `Kav1n/b7a2-body` | `44fed85` | `6b075ae` (comment fix `cb8df77`) |
| D1 design system | `Kav1n/d1-design` | `e33a433` | `2cd1fda` |
| D2 dark lavender theme | `Kav1n/d2-dark-lavender` | `3bdcae8` | `6d13007` |
| S1 specs (B7a1, B7a2, B7c, B8) | `Kav1n/specs-s1` | `27efb0d` | `80b4a6f` |
| S2 specs (B5b-1, B5b-2, B6b-1, B6b-2, B7b) | `Kav1n/specs-s2` | `a865d30` | `0c2fdff` |
| U1 app shell | `Kav1n/u1-shell` | `c760e94` | `3667dcc` |
| U1f shell follow-ups | `Kav1n/u1f-shell-followups` | `1bd4286` | `ce06003` |

T00, R1–R7, P1, A1, A1v and C0 have no branch; their work is on integration. `master` (`e03b3b9`) holds only the
repository's initial commit and is unused.

### 3.2 In flight

| Task | Branch @ tip | wip snapshot | State | Author / reviewer |
|---|---|---|---|---|
| B6a training | `Kav1n/b6a-training` @ `8e453e6` | — | in review (re-review 1 not done) | gemini-4-neon-high / claude-opus-5-5-high |
| B7c weekly check-in | `Kav1n/b7c-checkin` @ `b4f6814` | `wip/b7c-checkin` @ `591bbba` | code complete, not reviewed | claude-sonnet-5-5-high / gemini-4-neon-high |
| B5b-1 barcode scan, Open Food Facts | `Kav1n/b5b1-scan` @ `9e5b849` | `wip/b5b1-scan` @ `880d422` | mid-work | claude-sonnet-5-5-high / gemini-4-neon-high |
| B5c Ask your AI | `Kav1n/b5c-ask-ai` @ `b99ef1d` | `wip/b5c-ask-ai` @ `f47744d` | mid-work | claude-sonnet-5-5-high / gemini-4-neon-high |
| B5b-2 food library | `Kav1n/b5b2-library` @ `bebb9a5` (no commits yet) | `wip/b5b2-library` @ `e2b4aaa` | mid-work | claude-sonnet-5-5-high / gemini-4-neon-high |

**B6a (in review).**
- **History.** Built by gemini-4-neon. The first review by claude-opus (`b9b6f0d`, `docs/notes/B6a-review.md` on the
  B6a branch) was FIX NEEDED: 2 blocker, 2 major, 6 minor, 2 nit.
  - The two blockers: the iPhone number pad and desktop ✓ lose or duplicate sets, and suggested rows are matched to
    stored sets by position.
  - The majors: the pages don't read the search parsers' output.
- **Fix round, done 09:53.**
  - All 12 items per the author, plus a SetRow remount fix (`ea17889`).
  - Integration merged twice, each as its own commit: `176734f` brings `bf6a391` and `7909502` brings `cb8df77`.
  - Author's checks:
    - format, lint, typecheck, `test:scripts` and audit pass;
    - vitest 132 files, 2,580 tests passed and 1 skipped, 92.74% lines;
    - check:bundle 183.28 KB;
    - E2E: desktop-chromium 135/135, iphone-webkit 125 passed and 10 skipped, desktop-webkit 122/125. The three
      desktop-webkit failures were load timeouts that passed 3 of 3 alone.
  - The screenshots in `.shots/B6a/` are gitignored and exist only on the laptop.
- **Next.**
  1. Dispatch re-review 1 to claude-opus-5-5-high in a worktree on `Kav1n/b6a-training`, with
     `server-handoff/b6a-rereview1-brief.txt`. Adapt it per the attachments README; the reviewer recaptures the
     screenshots.
  2. On PASS: merge into integration as its own commit. `git merge-tree` shows one conflict, `vitest.config.ts`:
     keep every coverage-threshold line (`resolve-union.py`). Run lint at once, then the full gate (§9).
  3. On FIX NEEDED: send a follow-up to a gemini-4-neon-high author with the findings, then re-review 2.
  4. Merging B6a unblocks B8, B6b-1, B7b and B9.

**B7c (code complete, not reviewed).**
- **Commits** on `cb8df77`: `63b67eb` (the flow: route, proposal, accept, keep and undo, maintenance break, Today
  card), `f9d74a7` (unit and component tests) and `b4f6814` (E2E).
- **The wip commit** adds only `docs/notes/B7c.md`. The note reports:
  - initial route 176.03 → 176.75 KB (+0.72 KB, under the 1.5 KB cap);
  - 82 unit tests; 18 E2E tests × 3 projects, with the Tab-order test skipped in WebKit;
  - nothing blocking.
- The worker never sent `worker_done`, so these numbers are only the note's claim.
- **Next.**
  1. In a worktree on `Kav1n/b7c-checkin`, run `git merge --ff-only wip/b7c-checkin`.
  2. Run `npm run ci` on the branch. Send failures to a claude-sonnet-5-5-high author as a follow-up.
  3. Review by gemini-4-neon-high (`docs/task-specs/reviews/B7c-review.md`), then a fix round if needed.
  4. Merge: `git merge-tree` shows no conflict with integration.
- Deliverable 2 (B7b's side of the shared TDEE cache) was skipped because B7b hasn't merged. It moves to B7b (§6).

**B5b-1 (mid-work).**
- **Commits** on `bebb9a5`: `8f37245` (core barcode helpers) and `9e5b849` (decode worker on zxing-wasm, with unit
  tests).
- **The wip commit** (30 files) adds:
  - the scan UI under `features/nutrition/scan/`: ScanPage, ResultSheet, CheckLabelBanner, the camera and lookup
    clients, prefill and contributions, with unit tests for the page, camera, client and lookup;
  - the Open Food Facts client under `off/`: api, consent, limiter, map, schema and OffSearch, with tests;
  - the barcode worker wiring, plus edits to `AddFoodPage.tsx`, `features/nutrition/index.ts` and `routes.tsx`.
- No E2E spec yet.
- **Next.**
  1. Run `git merge --ff-only wip/b5b1-scan`.
  2. Re-dispatch a claude-sonnet-5-5-high author with `b5b-1-dispatch.txt`, a resume paragraph and
     `f2-polish-merge.txt`. The resume paragraph says: you were stopped by an Orca restart; your uncommitted work
     is the wip commit at HEAD (not CI-checked); read your diff against `9e5b849`, then finish the spec, including
     its E2E.
  3. CI, then review by gemini-4-neon-high (`reviews/B5b-1-review.md`).
  4. It merges before B5b-2.

**B5c (mid-work).**
- **Commit** on `bebb9a5`: `b99ef1d` (core ask-ai prompt and assistant-reply extractor).
- **The wip commit** (27 files) adds:
  - the flow under `features/nutrition/ask-ai/`: AskAiPage, the Ask, Photo, Paste and Review steps, PrivacyNotice,
    flow and photo handling with tests, and its routes;
  - edits to `AddFoodPage.tsx`, `MultiAddPanel.tsx` and `routes.tsx`, plus `lib/storage.ts` with a test;
  - `e2e/nutrition-ask-ai.spec.ts` with fixtures in `e2e/fixtures/nutrition/ask-ai/`;
  - `packages/core/src/text/assistant-reply.test.ts`.
- **Next:** as B5b-1, with `b5c-dispatch.txt` and `reviews/B5c-review.md`.

**B5b-2 (mid-work, no commits yet).**
- **The wip commit** adds 20 files under `features/nutrition/library/`:
  - pages, lists and editors;
  - foods: barcode, draftStore, foodForm, prefill;
  - `meals/mealForm` and `recipes/recipeForm`;
  - no tests yet.
- A typecheck log at 09:55 showed TS2345 at `library/data.ts:77` and `:92`. It also showed TS2307 for
  `./LibraryPage`, which exists now.
- **Next:** as B5b-1, with `b5b-2-dispatch.txt` and `reviews/B5b-2-review.md`. It merges after B5b-1.

**Merge order and conflicts.**
- Order: B6a, then B7c, then B5b-1, B5c and B5b-2 as each passes review.
- `git merge-tree` against `971576a`: only B6a conflicts (`vitest.config.ts`). B7c, the three B5 branches and all
  four wip branches merge cleanly.
- B5b-1 and B5c both add routes and imports in the nutrition `routes.tsx` and `AddFoodPage.tsx`. Whichever merges
  second resolves them by keeping both.
- Each branch may add at most 1.5 KB gzip to the initial route (§6).

### 3.3 Not started

| Task | Waits for | Author / reviewer | Notes |
|---|---|---|---|
| B8 account, settings, data, about, diagnostics, install and update UX | B6a (B4b, B7a1, U1f merged) | gemini-4-carbon-high / claude-sonnet-5-5-high | `mk_f2.py --flag defines=b8`: B4b did not add the `__APP_VERSION__` defines. Add B4b's B8 follow-ups (`docs/notes/B4b.md:313-317`): wire the account screens, `benchmarkKdf()` in Diagnostics, and real UI steps instead of the E2E sync harness, then delete `apps/web/src/sync/testing/` and `e2e/support/sync-harness.ts`. Its other dispatch preconditions in TASKS are met. |
| B6b-1 routines, programs, schedule, onboarding program step, "Adapt for <gym>" | B6a (B7a1, B1d, B2b, B2c merged) | gemini-4-neon-high / claude-sonnet-5-5-high | Laptop worktree name `b6b1-programs`. |
| B6b-2 readiness, deloads, template update, share card | B6b-1 | gemini-4-neon-high / claude-sonnet-5-5-high | Laptop worktree name `b6b2-readiness`. |
| B7b progress screens | B6a (B5a, B7a1, B7a2 merged) | claude-sonnet-5-5-high / gemini-4-neon-high | If B7c has merged first, B7b reads `useTdee` and does deliverable 2 (`B7b.md:134`; B7c's note, "B7b deliverable 2 handoff"). |
| B9 Web Push for the rest timer (Should, optional) | B6a, B3 | chosen at dispatch | No spec yet. |
| Q1 E2E journeys | all build tasks | gemini-4-hydrogen-high | Spec `5123cb8`. The coordinator reviews the spec and triages QA gaps before dispatch. |
| Q2 security review | B4b, B8 | gemini-4-carbon-high, verifier claude-opus-5-5-high | Spec `5123cb8`. Review only. |
| Q3 UX review with screenshots | all build tasks | chosen at dispatch | Spec `5123cb8`: Q3-0 capture, then the Q3-1…4 auditors (Q3-4 owns K6 and K9). |
| Q4 performance and accessibility | all build tasks | gemini-4-carbon-high | Spec `5123cb8`. |
| L1 user guide, self-hosting and deploy docs | Q1–Q4 | chosen at dispatch | Spec `5123cb8`. Asks the owner about the app licence. |
| L2 desktop wrapper | — | — | Likely skipped: ADR-0001 delivers desktop as an installed PWA. |

## 4. The wip branches

| wip branch | Commit | Parent = task branch tip | Files | What it adds |
|---|---|---|---|---|
| `wip/b5b1-scan` | `880d422` | `Kav1n/b5b1-scan` `9e5b849` | 30 | scan UI, Open Food Facts client, worker wiring; no E2E |
| `wip/b5b2-library` | `e2b4aaa` | `Kav1n/b5b2-library` `bebb9a5` | 20 | the library feature, no tests; known type errors |
| `wip/b5c-ask-ai` | `f47744d` | `Kav1n/b5c-ask-ai` `b99ef1d` | 27 | the Ask-your-AI flow, unit tests, E2E spec and fixtures |
| `wip/b7c-checkin` | `591bbba` | `Kav1n/b7c-checkin` `b4f6814` | 1 | only `docs/notes/B7c.md` |

- Each is one commit: "wip: snapshot of uncommitted worker changes on <branch> before the server move (2026-12-07
  11:3x EST). Not CI-checked."
- Its parent is exactly the task branch tip, so the task branch fast-forwards to it.
- **To resume:** check out the task branch in its worktree, run `git merge --ff-only wip/<name>`, then push the task
  branch. Workers commit on top of that; never rewrite the pushed history.
- Keep each wip branch until its task merges.
- Never merge a wip branch into integration by itself.
- Ask the owner before deleting any branch.
- On the laptop, the four worktrees `b5b1-scan`, `b5b2-library`, `b5c-ask-ai` and `b7c-checkin` have their `wip/*`
  branch checked out and are clean.

## 5. Open review findings and follow-ups
- **B6a:** the first review's 12 items are fixed per the author, but no reviewer has verified them yet (§3.2).
- **B4b, B5a, B7a1, B7a2:** their re-reviews passed. The remaining minors and nits went into polish rounds, all
  merged.
- **Quiet-machine rechecks (K24):**
  - desktop-webkit `e2e/nutrition-diary.spec.ts:112` [NU-6][NU-7] timed out alone twice at 100% CPU, running out of
    its 60 s in the second axe pass. It passes in desktop-chromium and iphone-webkit.
  - desktop-webkit `e2e/body-photos.spec.ts:237` passed 2 of 4 alone.
  - Rerun both on the server. A failure at low load is a finding.
- **Follow-ups recorded in worker notes** (none scheduled yet):
  - B7a1 (`docs/notes/B7a1.md`): the Switch's accessible name, ProgressBar's number hooks in the entry chunk, the B8
    install card, B6b-1's onboarding program step, `netExerciseKcal`, and trimming `targets/index.ts`.
  - B5a (`docs/notes/B5a.md`): the `energyDerived` flag, the saved-meal limit copy, the ui/Tabs outline, and
    MacroSummary and FoodRow as ui/ candidates.
  - B6a (`docs/notes/B6a.md` on its branch): seams for B6b, moving MuscleMap and NumberPad to ui/, B8
    `useActiveWorkout`, B9 push rest alerts, Q1 two-device workout sync, and `isDisabled` in ui/Button.
  - B4b (`docs/notes/B4b.md:318-322`): stale A1x docs. Hyphen-joined passphrases are still described at
    ARCHITECTURE.md:951 and `account-settings-data.md:75`. Also the §8.2 `nextSeq` wording, §9.8 details, and
    `TRUST_PROXY` vs `TRUSTED_PROXIES`.
  - Central (coordinator):
    - K32 `codeSplitting` groups;
    - K33 (fix `isPending` in the ui/Button wrapper, or add the rule to `_feature-common.md`);
    - an E2E pre-step that ensures current fixtures (K24);
    - a retryable lazy-import helper;
    - the missing final newline in `docs/notes/B7a1.md`;
    - the Q1 spec triage.

## 6. Coordinator rulings

**Pending: decided, not yet applied.**
1. **B6a merge on PASS:**
   - its own merge commit;
   - `vitest.config.ts` keeps every threshold line;
   - lint right after the merge;
   - then the full gate.
2. **F2 authors merge integration before their final CI** (`f2-polish-merge.txt`, never sent). Merge integration as
   its own commit. On conflicts in `AddFoodPage.tsx`, `MultiAddPanel.tsx` or `routes.tsx`, keep both sides: the
   polish's error states with Try again, its `isDisabled` buttons and its `routes.tsx` comment naming Ask AI as a
   pane child, plus the author's own additions.
3. **Buttons:** a button that navigates or closes uses `isDisabled`, not `isPending` (K33).
4. **Bundle:** each F2 branch, and B7c, may add at most 1.5 KB gzip to the initial route. The author compares
   `check:bundle` before and after its changes, and the coordinator measures the combined total at each merge.
   Integration was 183.89 of 200 KB on `a35f56c`.
5. **B7c's deliverable 2** goes to whichever of B7b and B7c merges second. B7c skipped it, so B7b does it.
6. **B8:** `--flag defines=b8`, plus the B4b follow-ups (§3.3).
7. **Models.** B6b-1 and B6b-2: gemini-4-neon-high author, claude-sonnet-5-5-high reviewer. B5b-1, B5b-2, B5c and
   B7c: reviewed by gemini-4-neon-high (their authors are Claude).
8. **B5b-2** registers `/food/library/*` from the feature's `index.ts`, and it owns "Create food" on no-match rows
   (deferred by B5a).

**Standing rules.**
- **Model policy** (owner, 2026-12-06):
  - no ChatGPT, Codex or GitHub Copilot plans;
  - workers run on the Antigravity account (Gemini and Claude);
  - Claude Code on Claude Pro is the only fallback;
  - reviewers come from the other model family than the author.
- **Merge, then polish:** after a re-review PASS, merge. Remaining minors and nits go to a polish round; the
  coordinator checks that diff with no re-review.
- **Merges:** each merge is its own commit. Run lint right after the merge, before committing it. `npm run ci` is
  the gate.
- **K24:** WebKit-only timeouts in specs a task doesn't touch are rerun once alone with `--workers=1`. The coordinator
  rechecks WebKit on the merged code. Retries stay at 0.
- **Console allowances:** `WEBKIT_CANCELLED_DATA_FETCH` (WebKit only, `e2e/support/test.ts`) is the only standing
  allowance. Any other must be test-scoped and approved by the coordinator.
- **Specs and ADRs:** follow them; a deviation needs a stop-and-ask or a note.

## 7. Open work from the server check
**(a) K30 on Linux: the body-photos Blob tests must skip in Linux WebKit too.**
- `skipWithoutBlobStorage` in `e2e/body-photos.spec.ts:144-149` skips only when
  `browserName === 'webkit' && process.platform === 'win32'` (line 146).
- Linux Playwright WebKit can't store a Blob in IndexedDB either, so on the server the same tests fail
  (16 failures).
- **Fix:** skip in WebKit on win32 and linux, for example `['win32', 'linux'].includes(process.platform)`. Keeping
  macOS in the run is fine, because nobody has checked macOS WebKit. Update the comment (lines 141–143), the skip
  reason (line 147) and K30.
- **Check:** in both WebKit projects the Blob tests skip, and the empty-state, corrupt-file and oversize tests still
  run.

**(b) K34: a crypto worker that fails to load leaves sync stuck (real bug).**
- `e2e/sync.spec.ts:211` ("two devices converge: sign up, Merge, offline edits on both, reconnect") fails
  reproducibly on Linux desktop-webkit, stuck with outbox 1.
- **Cause:** `getCrypto()` in `apps/web/src/sync/crypto-client.ts:23-34` caches the `Worker` and its Comlink remote,
  with no `error` or `messageerror` listener.
  - If the worker script load is aborted, every Comlink call waits forever.
  - The engine takes the cached client on every run (`engine.ts:124`, `const cryptoOf = deps.crypto ?? getCrypto`;
    `engine.ts:153`, `crypto: cryptoOf()`). So its run promise never settles, and every later trigger gets the
    same pending promise (`engine.ts:381-383`).
  - The catch that logs `engine.runFailed` and schedules the backoff retry (2 s doubling to 5 min,
    `engine.ts:390-395`) never runs.
- **Fix (proposed):**
  - Listen for the worker's `error` and `messageerror` events.
  - On either: release the proxy, terminate the worker and set `worker` and `remote` to null, so the next
    `getCrypto()` starts a fresh worker.
  - Reject the calls in flight: race each call against a per-worker failure promise. The engine's catch then
    retries with backoff.
  - If WebKit fires no `error` event for an aborted load, add a ready handshake: the worker posts "ready" when it
    starts, and calls fail if it doesn't arrive in time.
- **Tests:** a unit test with a fake Worker that fails, proving the next call gets a new worker and the engine
  recovers. Then `npx playwright test e2e/sync.spec.ts --project=desktop-webkit --repeat-each=3` on the server.
- On Windows, B4b's fix round ran `sync.spec` with repeat-each 3 and 0 failures; the bug shows only on Linux so far.

## 8. Waiting on the owner
- **Exercise animations** (asked 2026-12-06 20:12; not blocking): our own looping figures per movement type
  (recommended), CC BY-SA drawings for part of the catalog, or only the muscle map for now (ADR-0006 §4).
- **Deploy:** his Cloudflare login, an origin name and explicit approval (ARCH §15, §19 #14).
- **iPhone HTTPS testing:** mkcert on the LAN, Tailscale Serve or a `workers.dev` preview.
- **App licence:** the PRD says free and open source, but `package.json` says `UNLICENSED` and there is no LICENSE
  file. L1 asks.
- **Real-iPhone checks** (Phase 4, with the owner): K4, K5, K19 and K30, ARCHITECTURE §19 #3, #5 and #7, and B6a's
  number pad, rest timer and wake lock.
- **A new estimate:** the last one, given at about 09:42, was "ready to deploy Tue Dec 8, about 18:00–22:00 EST", at
  about 77% done. It came before the 10:10 stop and the move, so give him a new one.

## 9. Server setup
- **Node and npm:**
  - Node 26.14.0 through nvm. `scripts/env.ps1` is Windows-only; ignore it on the server.
  - In bash, before npm: `export CI=; export NPM_CONFIG_FUND=false; export NPM_CONFIG_AUDIT=false`.
- **Laptop briefs:** they say `. .\scripts\env.ps1` and `$env:E2E_PORT = 'NNNN'`. Use the bash exports and
  `export E2E_PORT=NNNN` instead. Give every worktree that runs Playwright its own port; the laptop's are in §10.
- **Parallel load:** the server has 8 cores. On the laptop, six parallel CIs saturated 12 cores and WebKit timed out
  (K24), so run at most three or four CIs at once.
- **Data:** after `npm run data:build`, or after a merge that changes `tools/data/fixtures`, delete
  `apps/web/public/data`, so builds and E2E use the current fixtures (K24).
- **Merge gate.** `npm run ci` is the gate; the laptop coordinator ran its steps one at a time:
  1. lint right after the merge, before committing it;
  2. `npm run format:check`;
  3. `npm run typecheck`;
  4. delete `apps/web/public/data`;
  5. `npx vitest run --coverage` (`--maxWorkers=2` when the machine is busy);
  6. `npm run build`;
  7. `npm run check:bundle`;
  8. `npx playwright test --reporter=list` in all three projects (desktop-chromium, desktop-webkit,
     iphone-webkit) with an `E2E_PORT`;
  9. `npm run test:scripts`;
  10. `npm run audit`.

  Rerun failures alone, per project, with `--workers=1` (K24).
- **Before committing worker output:** scan for control characters and TABs. PowerShell turned a backtick plus a
  letter into one on the laptop, and laptop-made branches may still carry some.
  - `git grep -n -I -P '[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]'`
  - `git grep -n -I -P '\t'`
  - Exit code 1 means none.

## 10. Orca and tooling
- **Dispatch pattern used on the laptop.** Create a new run on the server and record it in the TASKS header.

  ```
  orca orchestration worker-start --environment local --run <run> \
    (--worktree path:<dir> | --worktree new-child --base-branch Kav1n/feat-fitness-nutrition-app) \
    --name <name> --agent antigravity --model <id> --json --spec-file <brief> --task-title "<title>"
  ```

  For an existing branch, create the worktree first (`git worktree add <dir> Kav1n/<branch>`) and pass
  `--worktree path:<dir>`.
- **Model ids** (`docs/MODEL_ROUTING.md`): `claude-opus-5-5-high`, `claude-sonnet-5-5-high`, `gemini-4-neon-high`,
  `gemini-4-carbon-high`, `gemini-4-hydrogen-high`.
- **Lessons from the laptop:**
  - A worker that stops on a model or network error resumes with a short hand-off message to the same dispatch.
  - `worker-list` output is huge, so filter it.
  - Workers set timers for long commands instead of polling.
  - A turn that ends without text fails with an empty-output error.
  - `worker-release` fails on a "ready" dispatch; use `worker-stop`.
  - Commit with `git commit -F <file>`.
- **Laptop E2E ports:** 4900 B5b-1, 4905 B5b-2, 4910 B4b, 4915 B4b review, 4920 B5c, 4925 coordinator, 4935 B7c,
  4940 B5a, 4945 B6a, 4955 B5a review, 4960 B2b review, 4985 B6a review.
- **Git on the laptop:** Git Credential Manager hung on a hidden sign-in prompt, so the wind-down's fetch and push
  used `git -c credential.helper= -c "credential.helper=!gh auth git-credential" <fetch|push> origin`. On the server,
  use whatever credentials the owner set up.

## 11. Attachments (`docs/notes/server-handoff/`)
- `README.md`: what each file is, how to use it, and how to adapt laptop briefs.
- B6a: `b6a-rereview1-brief.txt` and `b6a-fix-round.txt`.
- F2 and B7c: `b5b-1-dispatch.txt`, `b5b-2-dispatch.txt`, `b5c-dispatch.txt`, `b7c-dispatch.txt`, `f2-polish-merge.txt`
  and `b7c-bundle-note.txt`.
- Tools: `mk_f2.py` with `f2-brief-template.txt`, `bundle-attrib.py` and `resolve-union.py`.

## 12. Suggested order on the server
1. Set up (§9), run `npm ci`, and run the gate on integration.
2. Fix K30 for Linux and K34 on integration, as a coordinator commit with tests or a small task. Confirm
   `body-photos` and `sync.spec.ts:211` on Linux desktop-webkit.
3. B6a re-review 1, then merge it (or run fix round 2).
4. B7c: fast-forward to its wip commit, CI, review, merge.
5. Re-dispatch B5b-1, B5c and B5b-2, in parallel with steps 3 and 4 if the server has room.
6. Once B6a merges: B8, B6b-1 and B7b in parallel, then B6b-2.
7. Then Q1–Q4 (triage the Q1 spec first), the optional B9 and L1. Deploy only with the owner's explicit OK.
