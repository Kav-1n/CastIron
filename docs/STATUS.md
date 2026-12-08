# STATUS — resume here

_Last updated: 2026-12-08 21:14 UTC by the server coordinator (Claude Opus 5.5 via Antigravity on
google-cloud-orca-server)._

## Current phase
**Phase 3 (build), on the Linux server.** The laptop coordinator handed over on 2026-12-07
(`docs/notes/server-handoff.md`, attachments in `docs/notes/server-handoff/`); its history is in
`docs/CHECKPOINTS.md` and in git (this file before the hand-off). Everything now runs on google-cloud-orca-server
(8 cores, 31 GB RAM, 64 GB disk shared with NotEnoughNotes). No fixed worker cap (owner, 2026-12-07 21:25 UTC): add
a worker whenever the schedule needs it. The server is not being upgraded; both projects follow the server CPU rules
(owner, 2026-12-07 21:42 UTC; AGENTS.md): heavy runs wait in one shared queue for both projects
(`/home/kav1nraavii/orca/shared/heavy.sh`, two at a time, first come first served, niced), Playwright and Vitest are
capped at 2 workers in their configs, workers check only what changed while building (`npm run lint:changed`,
incremental `npm run typecheck`), WebKit runs only where Safari behaviour matters, and E2E runs against one production
build. Keep `df -h /home` above 10 GB free and release finished workers. Orca Run `run_a371e6a90e1a`; Antigravity only.
- Pushed: origin `Kav1n/feat-fitness-nutrition-app` has batch 12 (`e6d27c0`, pushed 2026-12-08 20:07 UTC) with its
  review notes and this docs update: **UI-refresh A** (`a8ee2f8`: the Today and Shell restyle with shared unload-quiet
  lazy chunks; Kavin's OK at 15:48) with **A-f1** (`70f6919`, tip `000d587`: N11–N14, K55's test fix and the notice
  safety-timer mark; re-checks PASS by claude-opus `ctx_e076ff7141b5`, notes `ba29ae5` and `42b6316`), **K59**
  (`b7ec5cf`, tip `faa118c`, test only: FD-7's Undo race; coordinator review) and **K57-K58** (`e6d27c0`, tip `cbd6b80`:
  retryable lazy chunks with an ESLint ban on plain `lazy`, axe waits for finite animations, the Workout times dialog
  reads the clock before paint; review note `f546e65`), on top of everything merged since `be3df69` (P2b, K38, CH-1 and
  its nits, P3, L1 part 1 and its checklist, K42, Q2 with its fix and follow-up, K52, K54 and UI-muscles; CHECKPOINTS).
  **Batch 12** (ticket 165, 18:24–20:03): format, lint, typecheck, the script tests, build and check:bundle (184.72 KB)
  passed; three unit timeouts at a load of about 50 passed when rerun alone (K64); E2E: 1122 passed, 2 failed and 100
  skipped. `chunk-unload.spec.ts:7` [K57] on desktop-chromium is test-side (Chromium logs the test's own aborted chunk
  request as a console error; it failed alone too, and K57 M1 skips it on Chromium), and `nutrition-ask-ai.spec.ts:795`
  [FD-11] on desktop-webkit is K65, a real search race seen in batches 7, 11 and 12 (it passed alone in 9.9 s). Merged
  and pushed with both failures explained. Batches 8–11 were not green (CHECKPOINTS; K36, K55, K57–K59).
  Docs pushed since: `e0a4ff6` (the Q3 spec refresh), `a934e28` (Kavin's UI model rule in MODEL_ROUTING) and `1d37e63`
  (the Q3 and Q4 model lines and Q4's server refresh).
- **Batch 13** (`9f73821` in `ci-batch-b`, heavy ticket 167, 19:33:50–20:53:12; not green, not pushed alone): batch 12
  plus **UI-glyphs** round 5 (`7c7eeb5`, tip `e4b9761`; Kavin 17:58: merge them as they are), **UI-refresh B**
  (`28cf897`, tip `0799dfe`, B1–B10; Kavin 17:59: after A's green batch, in its own batch), **K60** (`c34f562`, tip
  `a5fe7e1`: page titles no longer crush beside header actions) and **K57 M1** (`9f73821`, tip `c14257f`: a card
  boundary for failed muscle-map chunks). Format, lint, typecheck, the script tests, build, check:bundle (185.38 KB) and
  audit passed; the unit run failed only K64's `ActiveWorkoutBar.test.tsx` timer test, which passed alone. E2E: 1193
  passed, 3 failed and 109 skipped, all three failures on desktop-chromium: `charts.spec.ts:765` and `:825` (the diary's
  layout shift, 0.43 and 0.38 over 0.28) failed again alone, and `nutrition-diary.spec.ts:174` [NU-2] passed alone
  (K66). The layout shift is a real regression from K60: claude-opus `ctx_cfa40ef85be8` proved at 20:15 that on `/food`
  at 390 px the late "Day complete" pill pushes the header actions to a second row (header 123 → 157 px). Its fix
  (`fbe651f`) and everything in flight are tested together in batch 14, and B, the glyphs, K60 and M1 merge with it.
- **Batch 14** `40e5c47` (`refs/coord/batch14-candidate`, built 20:35 by `build_batch14_candidate.sh`): `9f73821` +
  **K60-CLS** `fbe651f` + **B11** `12685fa` + **K60b** `55affc4` + **K57 M2** `6f9806e` + **Q1** `955fa96` + **K65**
  `2b72208`; no conflicts, 56 files, lockfile unchanged, no `.shots`. Quick checks green at 20:37 (format, typecheck,
  `lint:changed` on 50 files, build, check:bundle 185.63 KB). Every part passed review: K60-CLS PASS WITH NITS
  (gemini-4-neon `ctx_7f0db6372d19`, note `40575cf` on `Kav1n/k60-cls-review`, 3 nits); B11 review PASS (`2dc3fe1`) and
  polish re-check PASS (gemini-4-neon `ctx_5221b05dc6a1`, `caf5ab1` on `Kav1n/ui-refresh-b-review`, no new issue); K60b
  coordinator review; M2 re-review PASS (claude-opus, `e494653`); Q1 re-check of the re-review 2 fixes PASS WITH NITS
  (claude-sonnet `ctx_7bd88725f4a2`, `69ec1a5` on `Kav1n/q1-review`, 2 nits); K65 re-check and cross-family pass PASS
  WITH NITS (gemini-4-neon `ctx_bd9937767fe9`, `eb1e386` on `Kav1n/k65-recheck`, 4 nits). Its full SHA is in
  `batch14-go`. **Running** since 20:53:13 (heavy ticket 171, `ci-batch`, port 4925, log `ci-batch-14.log`): format,
  lint, typecheck, the unit tests with coverage (all green this time), the script tests, build and check:bundle passed
  by 21:02; E2E since 21:02, result about 22:55 UTC. Kavin's OK at 20:48 (through Elilarasi, `msg_e4652e5acff4`): B11
  merges as it is (the glyph disc on the light grey band, so N1 is dropped) and the phone page headers stay as shown
  (the actions on their own row under the title on the six phone pages); tell him when batch 14 merges.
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
- Server worktrees (`/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/`, all nested in Orca), with E2E ports. Busy:
  `ui-theme-review` 4969 (Q3-0, claude-opus, `Kav1n/q3-capture`) and `p2b-polish` 4964 (Q4, gemini-4-neon,
  `Kav1n/q4-perf-a11y`; B11's review `.shots` stay). Idle but kept for a fix round or a re-check: `ch1-review` 4945
  (K60-CLS's author, on `Kav1n/k60-cls`), `ch1-charts` 4990 (K65's author), `ui-refresh-b` 4959 (B11's author),
  `q1-journeys` 4963 (Q1's author), `ui-glyphs-review` 4961 (K60-CLS's reviewer), `ui-refresh-a` 4970 (K65's re-checker)
  and `ui-muscles-review` 4956 (K65's reviewer). Finished and free for reuse: `ui-glyphs` 4968 (keep it), `ui-muscles`
  4965, `ui-refresh-spec` 4930, `k37-sw-offline` 4958, `ui-directions` 4966, `q2-security` 4962 and `p2b-review` 4985;
  the last six have no `node_modules` and need `npm ci` before use. `ci-batch` (4925) and `ci-batch-b` (4957) are the
  coordinator's batch-CI worktrees, detached at the commit under test (`ci-batch.sh` v3.3 takes the worktree and port
  from `CI_BATCH_WT` and `CI_BATCH_PORT` and runs E2E with `--trace=off`: with `retain-on-failure` each Playwright
  worker keeps its trace data until it exits, and batch 10's grew to 2.75 GB at about 150 MB a minute). Disk: Kavin
  approved removals twice through Elilarasi: at 15:08 (done 15:12–15:14: `/tmp/p1r-scratch`, batch 9's leftover output
  in `ci-batch` and 26 finished, merged worktrees, every branch kept) and at 17:59, once (18:01: `node_modules` in the
  merged, idle `q2-security`, `ui-muscles` and `ui-refresh-spec`, 2,190 MB). Both approvals are used up: delete nothing
  more without his OK through Elilarasi; below 10 GB free, new work pauses. 17,968 MB free at 21:08. Reuse finished
  worktrees for new tasks. Free ports: 4900, 4967 and 4995.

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
  merge with batch 14 because of K60's layout shift).
- **Muscle map (Kavin, 2026-12-08 05:38 and 15:05 UTC):** the react-native-body-highlighter art (MIT), lavender
  primary, teal or a lighter tint secondary, no hatching, in a lazy chunk; merged at 15:07 as it is, middle back
  included.
- **Restyle direction (Kavin, 2026-12-08 15:14, 15:48 and 17:59 UTC):** the early look of UI-refresh A and B is right as
  it is (no button frame for "Custom amount", no larger desktop charts). He saw A's final pictures and at 15:48 said to
  merge A once a full test run on it is green; the fix for the tab labels and the "Measurements" title at 320 px with
  200% text goes to the Q3 audit (K56). He saw B's final pictures and at 17:59 said to merge B after A's batch is green,
  in its own batch, and to tell him when it merges. B11's pictures go to him before B11 merges. Glyph discs (B6,
  coordinator 18:18, option A): 40 px in the logger's exercise band; 32 px in the routine editor and detail, the
  add-exercise sheet and the History workout-detail rows; none in Programs (no row there is one exercise).
- **Initial-route bundle (coordinator, 2026-12-08 18:05 and 18:52 UTC):** ADR-0002's 200 KB gzip budget governs, and
  `check:bundle` enforces it; 184.85 KB was only UI-refresh A's allowance. K57 M1 was accepted at 185.37 KB (an eager
  card boundary), and M2 may reach 185.60 KB because it keeps the once-per-route-change retry. Lazy chunks do not count.
- **Estimate (sent 2026-12-08 03:50 UTC, msg_629971349faa and msg_766b2d45297b; updated 04:24, msg_b35441da3913, 05:48,
  msg_006e418468f6, 13:56, msg_a4134a48b58f, 16:42, msg_9c0127186561, and 20:37, msg_d21f55537e80):** UI-refresh A
  merged with batch 12 (pushed 20:07). Batch 13 found K60's layout shift, so B, the glyphs and K60 merge with batch 14
  (with its fix, B11, K60b, M2, Q1 and K65; about 23:00–23:30 UTC), and the private preview steps go to Kavin after
  batch 14's green push, about 23:30 UTC to 00:30 on Dec 9. The app is ready to deploy (Q1–Q4 with fixes, L1, final gate
  green) about Wed Dec 9 08:00–16:00 UTC, at risk. Deploying needs Kavin's OK and his Cloudflare login, which the
  estimate does not include.

## In flight
See `docs/TASKS.md` (status column) and the Orca Run in its header.

## Exact next steps (hand-off note §12; merge gate §9)
1. **Batch 14** (`40e5c47`, full SHA in `batch14-go`; heavy ticket 171 in `ci-batch`, port 4925, log `ci-batch-14.log`;
   E2E since 21:02, result about 22:55 UTC). When it ends, grep the ✘ lines (the console-guard self-tests are expected
   failures, `test.fail`), copy the error context, and rerun each failure alone with `batch14-reruns.sh` in `ci-batch`
   at `40e5c47` (K36 failures are never flakes; K64's `ActiveWorkoutBar.test.tsx` and K66's
   `nutrition-diary.spec.ts:174` are known flakes). Green or only explained flakes → `--no-ff` merge onto the
   integration branch, a check that the merge differs from the candidate only in docs, a notes commit (K60 `22b4af3`, B
   `ef6546d`, the glyphs `163d5cb`, K57-K58 `e494653`, B11's review `caf5ab1`, Q1's review `69ec1a5`, K65's review
   `372fad2` and re-check `eb1e386`, K60-CLS's review `40575cf`; never `.shots`), push, `ci-batch-last-green`, the docs
   (KNOWN_ISSUES: K60, K63 and K65 fixed), and the status telling Kavin that B, the glyphs, K60 with its fix and K60b,
   B11, M1, M2, Q1 and K65 merged (he asked at 20:48 to be told). A real failure caused by a part goes back to an Opus
   or Neon author, with the other family reviewing, then a new candidate; if the base changes, rebase Q3-0 and Q4.
2. **Private preview:** after batch 14's green push (it brings K60 and its fix), put the commit into the preview steps
   (`relay-preview-steps-draft.txt` in the coordinator's scratch) and send them to Kavin through Elilarasi as a
   question: his own Cloudflare login, a separate `castiron-preview` Worker and D1 database, at a batch-tested commit
   that contains `ba1c693`, the L1 checklist (`f2b22cd`) and K60. Act only after his OK; never run `wrangler login`, a
   deploy, `secret put`, `d1 create` or anything with `--remote` without it.
3. **Q phase** (specs `e0a4ff6` and `1d37e63`; Kavin's 20:51 UI rule): **Q3-0** (the capture harness and screenshot set)
   runs on claude-opus `ctx_0ae79609f2f7` since 20:58 (`ui-theme-review`, port 4969, `Kav1n/q3-capture` from `40e5c47`);
   the claude-sonnet start (`ctx_4f9824eeb7b7`, 20:47) was stopped under the rule, and its draft is not used. When Q3-0
   reports, a gemini-4-neon reviewer checks the harness and the capture set (console guard not loosened, the root
   config's `--list` count unchanged, no app code, the manifest); then the auditors Q3-1 @shell (claude-opus), Q3-2
   @food (gemini-4-neon), Q3-3 @train (claude-opus) and Q3-4 @body (gemini-4-neon) on branches from Q3-0's tip, without
   waiting for batch 14's merge, each with the spec's known items (K40, K41, K56, K61, K62, K66 and the rest); then the
   fix tasks (Opus or Neon authoring, the other family reviewing), folding in the K65, M1, M2 and Q1 nits where they
   fit; then a batch. **Q4** runs on gemini-4-neon `ctx_0892cbe8544b` since 21:04 (`p2b-polish`, port 4964,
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
   chunk hosts with no consumer (`ExerciseHistoryPanel`, `GymSwitcher`, `GymEquipmentChecklist`). Then the final gate.
5. **Bundle:** batch 12 is 184.72 KB of 200 KB, batch 13 185.38 KB and batch 14's candidate 185.63 KB (±0.01 KB is the
   build's embedded commit hash; the muscle map and the glyphs are in lazy chunks).
6. After each merge: status to Elilarasi, update TASKS, STATUS and CHECKPOINTS, delete `apps/web/public/data` after
   fixture changes, keep `df -h /home` above 10 GB free; free disk space only with Kavin's OK through Elilarasi (both
   approvals are used up) and reuse finished worktrees for new tasks.

## Blockers / needs user (ask only when the work reaches them)
- **Private preview and deploy:** decided (`castiron.<his-account>.workers.dev`, iPhone testing on a private preview
  first), but each needs Kavin's explicit OK at the time and his own Cloudflare login (ARCH §15, §19 #14). The preview
  steps go to him after batch 14's green push, which brings K60 and its layout-shift fix (about 23:30 UTC to 00:30 on
  Dec 9).
- **Real-iPhone checks** (K4, K5, K19, K30): Open Food Facts from Safari, Argon2id timing, `-apple-system-body` with
  tabular figures, rem container queries with Dynamic Type, the `switch` attribute, VoiceOver, camera focus,
  `OffscreenCanvas` in workers, Web Share with files (also for Ask your AI and the workout share card, from the Home
  Screen app), dictation punctuation, the status bar in light and dark, progress photos saved, compared and deleted in
  the Home Screen app and still there after a restart.
- **WB-5 support resources and science figures** (K6, K9): verified by the Q3-4 content audit before release.
