# STATUS — resume here

_Last updated: 2026-12-09 10:42 UTC by the server coordinator (Claude Opus 5.5 via Antigravity on
google-cloud-orca-server)._

## Batch 15b merged (2026-12-09 10:42 UTC); batch 16 in progress
The coordinator's detailed log is `scratch/coord-log.md` in its Antigravity brain folder
(`~/.gemini/antigravity-cli/brain/13568aaf-2ee3-4d12-8873-c17634886755/`). Pictures in `.shots/` stay on the disk
(gitignored). The sections below this one date from 2026-12-08 22:22 and are partly out of date; where they differ, this
one wins.

**State.** The integration branch `Kav1n/feat-fitness-nutrition-app` has batch 15b (app code `f65ba8c`, branch tip
`40a0be7`, pushed at 10:42): batch 15 (`6e1cade`, 17 reviewed tasks) with Q3F-1k (the UI kit; K83 fixed), Q3F-3c
(Progress), the coordinator's K88 test fix (`1e88825`), Q4 (the performance and accessibility tests, `dd2237e`)
and FIX-K85-K86 (`cc53229`), first assembled as `8a02a8b`. Its CI found failures that three more branches fix,
merged on top: Q4 fix round 2 (`Kav1n/q4-fix2` @ `72b6ce2`, test-only: the SPA heading wait and the focus-ring
checks; `axe.spec.ts` with 0 failures on both projects), B15B-AXE286 (`2717b54`: the Settings section route reads
its slug from the route match; claude-opus check PASS WITH NITS) and B15B-FIX (`e68569d`: the Radio padding pinned
in px, the year-aware Sessions date, `charts.spec.ts:453` a fixme until B16-FOOD fixes K92; claude-opus check PASS
WITH NITS, `9c6e525`). Q4's tests mark four app bugs as `test.fixme`: K89 to K92 (Q4-BUG-1 to Q4-BUG-4), all fixed
in batch 16. Kavin got `9f9b1a1` (batch 15) for the private preview at 07:23 and gets `40a0be7` next.
Disk: 15,969 MB free at 10:42.

**Batch 15b CI** (`8a02a8b`, `scratch/ci-batch-15b.log`): 07:58 to 10:26 UTC through `heavy.sh` (2 h 48 min). Format,
file-name case, lint, typecheck, unit tests with coverage (320 files, 4856 passed and 3 skipped; 90.14% statements,
92.01% lines), script tests, build, the bundle budget (12.24 KB headroom) and `npm audit --audit-level=high` passed (4
moderate advisories in glob and minimatch under workbox-build, build-time only, on the follow-up list). E2E: 1628
passed, 10 failed, 171 skipped of 1809. The 10 failures were the known ones that the three fix branches handle: on
desktop-chromium `axe.spec.ts:71`, `:210` (Q4 fix round 2) and `:286` (B15B-AXE286), `charts.spec.ts:453` (a fixme until
B16-FOOD fixes K92), `targets-editor.spec.ts:453` (B15B-FIX A) and `progress-overview.spec.ts:365` (a known load flake);
`journeys/training-session.spec.ts:22` on all three projects (B15B-FIX C, the year-aware date); and
`nutrition-add.spec.ts:168` on iphone-webkit. After the merges (`f65ba8c`: lockfile unchanged, typecheck, lint of the
changed files, 27 unit tests, build and bundle with 12.27 KB headroom) the coordinator reran each failed spec file alone
(one worker, no retries): the three axe tests passed, `charts.spec.ts:453` was skipped (its fixme),
`journeys/training-session.spec.ts` passed on all three projects (2 tests each), `progress-overview.spec.ts:365` passed,
`targets-editor.spec.ts` passed (14 tests) and `nutrition-add.spec.ts:168` passed on iphone-webkit, from 10:29 to 10:34
UTC at load 38 to 72. Nothing failed, so batch 15b merged with app tip `f65ba8c`.

**Batch 16** (assembly at about 14:00 to 16:30 UTC, then its CI). Kavin chose all nine NAV-1 proposals (06:02 UTC,
`msg_66e2ebc871e5`; P4 was already done by Q3F-3d) and option B for P9 (07:14, `msg_d0786aeadc24`: the "+" and its Add
sheet on Train, Progress and More only; Food keeps P1's labelled "+ Add"). His UI rule holds for all of it: keep or
reduce taps, keep back links, keep key actions where users look. Every task gets a review by the other model family,
then a fix round. P2, P3, P7, P8 and P9 need his iPhone check: the steps go with the batch-16 preview.

| Task | Worker, worktree (port) | Branch | Scope | State at 10:42 UTC |
|---|---|---|---|---|
| NAV-A | claude-opus `ctx_614021d0bb9f`, `ui-refresh-a` (4970) | `nav-a-headers` | P1 (a labelled "+ Add" on Food), P8 (Settings gear and sync badge link on More), Q4-BUG-3 (K91), P9 option B | Part 3 (`b26d350`: P9 option B) review PASS WITH NITS 0/0/3/2 (`f3d265f`); fix round done (`e846364`: an offline toast for the "+" sheet, three icons out of the initial bundle, one iPhone step reworded); short gemini-4-neon check about 11:15 |
| NAV-B | claude-opus `ctx_eb4db338ed10`, `p2b-review` (4985) | `nav-b-back` | P3 (a back stack per history entry), P7 (minimise the logger), P6 (tab highlight by origin), P2 on History and the exercise pages; its fix round adds the K56 tab labels, K84 and the missing-workout half of K89 | review FAIL 0/1/3/3 (`8f14ae5`: a page you return to keeps restoring scroll and focus after you scroll or type); the author's fix round about 09:35 to 12:30, then a gemini-4-neon re-check |
| NAV-C | gemini-4-neon `ctx_8ec30d1cdc08`, `ui-directions` (4966) | `nav-c-backlinks` | P2: one back-link style on Body, Targets, Check-in, the Settings pages and the library | ready (`395b8d0`: the fix round passed its claude-opus check with one nit) |
| NAV-D | gemini-4-neon `ctx_c3093eb272a7`, `q1-journeys` (4963) | `nav-d-exercise-links` | P5 (exercise names open the exercise page; PR rows open its progress; History first), P2 on Programs and the routine pages, the missing-program half of K89 | ready (`7b64828`: fix round 2 passed its claude-opus check with two nits) |
| B16-FOOD | gemini-4-neon `ctx_b8dba4fad6bc`, `ch1-charts` (4990) | `b16-food` | Q3F-2 re-check 2 minors and nits, the Remaining and Consumed overflow, the energy ring number, N5, N7, K92 (and `charts.spec.ts:453` back on in its fix round) | review FAIL 1/1/2/5 (`103b2a7`: the week-strip table overflows at 390 px; the m1 test does not guard); fix round done (`8d00adf`: K92 fixed, `charts.spec.ts:453` a plain test again); claude-opus re-check about 11:40 |
| B16-SYNC | claude-opus `ctx_197bcb2cca27`, `ch1-review` (4945) | `b16-sync` | engine retry nits, finishMerge into `merge.ts`, the sign-out intent, K90, K72 | ready (`9e73ea1`): gemini-4-neon review PASS WITH NITS 0/0/1/2 (`389295e`), fix round done |
| B16-TRAIN | claude-opus `ctx_b914ee534d87`, `ui-refresh-b` (4959) | `b16-train` | K80, K81, K82, LG-1 N1 and N2, the equipment Pairs row, K94 (the keypad at large text) | ready (`9f5603b`: review PASS WITH NITS; the older keypad bug K94 fixed in `97e9edc`, gemini-4-neon check PASS) |
| B16-UIKIT | gemini-4-neon `ctx_5a5a23e52b76`, `k37-sw-offline` (4958) | `b16-uikit` | RadioGroup: R2-m1 (a ResizeObserver test) and R2-n1; Q3F-3c r3 (the Volume pill's name); R2-n3 | review FAIL 0/1/2/3 (`0cac1c0`); fix round (`73c5d45`) re-check FAIL 0/2/1/3 (`368fa01`: a focused card taller than the space above the tab bar is no longer revealed; a flaky unit test); fix round 2 about 11:45, then a re-check |
| B16-UIKIT2 | gemini-4-neon `ctx_e25311faf3c3`, `ui-glyphs-review` (4961) | `b16-uikit2` | R-m4 (the Quick tab scrolls into view), the Banner nit, safe-area padding in dialogs, room for year labels on charts, R2-n2 | review FAIL 0/1/1/5 (`ded7073`: a dismissible Banner focuses Dismiss notice first); fix round done (`40bdf27`); claude-opus re-check about 11:30 |
| MM-1N | gemini-4-neon `ctx_2a6312e00c0b`, `ui-muscles` (4965) | `mm-1n` | K93 and the muscle-map nits | ready (`8f3ba87`: claude-opus review PASS WITH NITS, 0/0/0/2) |
| Q4F-2 | gemini-4-neon `ctx_e9e8cffb6d7f`, `p2b-polish` (4964) | `q4f-2` | Q4's other minors and nits (with the re-check's R-3 and R-4), the plain-words iPhone checklist, `strict-run.sh` | done (`b6270f9`); claude-opus review about 11:55 |

**Disk rule (standing since 2026-12-09 01:14 UTC).** Kavin handed storage decisions to Elilarasi (`msg_acf1d7cb42b2`).
When a task is merged and its workspace is idle (head in the integration branch, no process, no CI ticket, queued run
or live worker), delete its `node_modules`, build and test output (`dist`, `test-results`, `playwright-report`,
`coverage`, caches) and its `/tmp` probe, dry-run and review copies. Never delete branches, unmerged or unpushed work,
live workspaces, CI folders in use, or picture sheets Kavin has not seen; anything else, ask Elilarasi. Report the
space freed in the normal status. Below 10 GB free, new work pauses; `npm ci` only at 12 GB free or more.

**Coordinator, next steps:**
1. On each worker report: check that the tree is clean and equal to origin, the scope, the proofs, the pictures and
   the bundle; log it; send the review, fix round or re-check that comes next.
2. Batch 16, assembled at about 14:00 to 16:30 in `ci-batch-b` (it has `node_modules` for the unchanged lockfile)
   from `40a0be7`: every reviewed NAV task and leftover group. A trial assembly at 10:30 (git objects only, today's
   tips) found one conflict, the imports in `apps/web/src/app/Shell.tsx` (NAV-B), resolved by keeping both sets;
   typecheck and build of the trial follow. Its CI through `heavy.sh`; merge; the commit and the iPhone steps to
   Kavin; the batch-16 rows in `docs/qa/iphone-checklist.md`.
3. The final gate: the Q4 strict performance re-run (`scripts/perf/strict-run.sh --require-quiet`), the security
   first-deploy checklist and the plain-words iPhone checklist. Deploy only with Kavin's explicit OK.

**Outlook (10:42):** Batch 16 assembly at about 14:00 to 16:30 once every task has passed its review or re-check;
its CI takes about 3 hours, then the merge and the preview commit with the iPhone steps for P2, P3, P7, P8 and P9
at about 18:00 to 21:00 UTC. The final gate follows (deploy-ready about 23:00 to 02:00 UTC, at risk). The real
deploy waits for Kavin's explicit OK.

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
