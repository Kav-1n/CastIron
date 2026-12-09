# STATUS — resume here

_Last updated: 2026-12-09 05:26 UTC by the server coordinator (Claude Opus 5.5 via Antigravity on
google-cloud-orca-server)._

## Batch 15 in progress (resumed 2026-12-09 04:26 UTC after the VM restart)
Kavin said resume at 04:26 UTC (through Elilarasi, `msg_f180b0954a1c`). The VM came back with 16 vCPUs, 31 GB RAM and
17 GB free disk; `/tmp` was wiped. The seven paused workers were reopened at 04:32-04:33 and redid their cut-off runs
first. The sections below this one date from 2026-12-08 22:22 and are partly out of date; where they differ, this one
wins. The coordinator's detailed log is `scratch/coord-log.md` in its Antigravity brain folder
(`~/.gemini/antigravity-cli/brain/13568aaf-2ee3-4d12-8873-c17634886755/`). Pictures in `.shots/` stay on the disk
(gitignored).

**State.** The integration branch `Kav1n/feat-fitness-nutrition-app` has the code of `42f749b` (batch 14 plus WIN-1)
and docs commits since; the private preview runs `42f749b` since 01:53. Batch 15 (Phase 4: the Q3 fixes, Q4, L1 part 2
and Kavin's feedback items) is in review; none of it is merged yet. Disk: 16,077 MB free at 05:26.

**Disk rule (standing since 2026-12-09 01:14 UTC).** Kavin handed storage decisions to Elilarasi (`msg_acf1d7cb42b2`).
When a task is merged and its workspace is idle (head in the integration branch, no process, no CI ticket, queued run
or live worker), delete its `node_modules`, build and test output (`dist`, `test-results`, `playwright-report`,
`coverage`, caches) and its `/tmp` probe, dry-run and review copies. Never delete branches, unmerged or unpushed work,
live workspaces, CI folders in use, or picture sheets Kavin has not seen; anything else, ask Elilarasi. Report the
space freed in the normal status. Below 10 GB free, new work pauses; `npm ci` only at 12 GB free or more.

**Kavin's answers of 03:45, built and in review:** MM-1, the dark and dark high-contrast muscle scales end in a bright
coral red like the light one (candidate A) and calendar workout days go back to the app's purple; LG-1, the Add plate
"Pairs" field stays beside the weight, widened; Q3F-2, a unit never splits from its number in the diary ("P 11 g"),
with a test, Ask AI is on every desktop Add tab, and the phone Food header scrolls away as built. The before and after
pictures of all three went to him at 05:20 (`msg_1ffe9c4fd9fd`); Elilarasi sends any change he wants before batch 15.

**Tasks.** Branches are `Kav1n/<name>` on origin; worktrees are under
`/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/`.

| Task | Branch @ tip | State | Next |
|---|---|---|---|
| Q3F-3b routines | `q3f-3b-routines` @ `f76b772` | READY: check PASS (`q3f-3b-fix2-check` @ `d12d8df`) | Merge first in batch 15 (LG-1 is built on it), with the notes `9c56a0b`, `bbffd54`, `d12d8df` |
| Q3F-1 shell | `q3f-1-shell` @ `3d17c4b` | READY: check 2 PASS WITH NITS 0/0/0/1 (`q3f-1-check2` @ `2e7b877`). The Q3F-3d re-check measured the late `--floating-room` (under 1 s on the first WebKit visit) and the 36-80 px empty band from the 32 px main padding; neither blocks batch 15 (K84) | Batch 15 with the notes `1997269`, `e917ab6`, `2e7b877`; K84 and the padding in batch 16 |
| Q3F-3a logger | `q3f-3a-logger` @ `b6d6905` | READY: re-check PASS WITH NITS 0/0/0/1 (`q3f-3a-recheck` @ `9030885`) | Batch 15 with the notes `f7d57ef`, `9030885` |
| Q3F-3d hub | `q3f-3d-hub` @ `94f275a` (contains K68 and its review) | READY: re-check FAIL 1/0/0/2 only for a type error in a test (`q3f-3d-recheck` @ `ed1fd94`); fix round 2 removed it (`1436257`), the coordinator's typecheck passes | Batch 15 after K68, with the notes `831a2da`, `ed1fd94` |
| Q3F-4 body | `q3f-4-body` @ `f31c330` | READY: re-check 2 PASS WITH NITS 0/0/0/3 (`q3f-4-recheck2` @ `0f4f687`) | Batch 15 with the notes `3bd78aa`, `089a8bc`, `0f4f687`; keep-both test conflicts with Q3F-1k in body-measure and onboarding-flow |
| LG-1 stepper | `lg-1-stepper` @ `adbdb65` | READY: review PASS WITH NITS 0/0/0/3 (`lg-1-review` @ `e53ac86`); the Pairs `w-40` check PASS WITH NITS 0/0/0/2 (`lg-1-fix-check` @ `659832b`) | Batch 15 after Q3F-3b, with both notes |
| Q3F-3c progress | `q3f-3c-progress` @ `2bbb516` | Re-check PASS WITH NITS 0/0/2/3 (`q3f-3c-recheck` @ `06b302a`). Fix round 2 for the two minors (the Overview NutritionCard counts an unfinished today; Tab focus in SectionNav clips edge tabs) and one nit, claude-opus `ctx_cea8152b690b` (ui-glyphs, 4967): fixes committed locally, its repeat run waits in the heavy queue | A short gemini-4-neon check (`ctx_511ae966c039`, ui-glyphs-review, 4961); batch 15 with the notes `f4e1560`, `06b302a` and the new ones |
| Q3F-1k UI kit | `q3f-1k-uikit` @ `0ea7fa9` | Re-check FAIL 0/2/4/4 (`q3f-1k-recheck` @ `e049cf6`): on WebKit the SegmentedControl keeps a stale layout after a runtime text-size change; the Mine "Show" filter is always a 4-row stack. Fix round 2 since 04:47, gemini-4-neon `ctx_316409642c18` (k37-sw-offline, 4958), with TR-3 added at 04:53: the Q3-4-17 Button `py-2` makes every small and medium button 32 px taller at 200% text, so the finish sheet's "Save as new routine" is 73% in view at 320x700 (`ui-refresh-training.spec.ts:484`, iphone-webkit; K83) | Re-check 2 by claude-opus `ctx_7318625895d3` (ui-refresh-a, 4970) |
| Q3F-1s account | `q3f-1s-account` @ `4f69f40` | Re-check PASS WITH NITS 0/0/2/2 (`q3f-1s-recheck` @ `bf9f0cd`). Fix round 2 done (claude-opus): a Merge interrupted by a 410 now finishes in the same run instead of repeating every 5 s, the remove-data test refuses pushes with 400 so no retry races the click, a run that throws shows "retrying", and new copy for offline with nothing pending. Check by gemini-4-neon `ctx_916a2dde8cf4` (ch1-review, 4945) since 05:20 | READY or another round; batch 15 with the notes `ad1cfd1`, `bf9f0cd` and the check's |
| Q3F-2 food (Ask AI) | `q3f-2-food` @ `8eb1095` | Fix round 2 done: Ask AI on every desktop Add tab, CLS under 0.1 at 200% text, the Ask AI button back on screen after "Not now", the desktop pane flush at the page bottom, Kavin's unit rule; 185.64 KB. Re-check 2 by claude-opus `ctx_6c3c12736390` (ch1-charts, 4990) | READY or another round |
| MM-1 muscle colours | `mm-1-muscle-colours` @ `92e2bec` | Fix round done: the Dark and Dark HC ramps end in coral red (adjacent steps 1.38 and 1.43, an exception that cites Kavin's decision), calendar tokens back on the accent purple, nits F3-F7; 185.74 KB. Re-review by claude-opus `ctx_94beac627487` (ui-muscles-review, 4956) | READY or another round |
| NAV-1 navigation | `nav-1` @ `45e35ca` (`docs/qa/NAV-1.md`) | Corrections done (every check finding, section 4 on the batch-15 tips, `nav.visual.ts` rerun on both engines). Confirmation NOT CONFIRMED 0/2/2/2 (`nav-1-confirm` @ `3ae5047`): P5's tap counts were wrong and P4 is already done by Q3F-3d. Text corrections by claude-opus `ctx_e1c02ae525e4` (p2b-review, 4985) since 05:24 | The corrected P1-P9 to Kavin (about 06:00) for his approval for batch 16 |
| Q4 performance and accessibility | `q4-perf-a11y` @ `58ad791` | Resumed, gemini-4-neon `ctx_a9d5a9a20ec6` (p2b-polish, 4964): the h1-focus wait and the a11y repeat run, which holds a heavy-queue slot since 04:48 | Review by claude-opus `ctx_997ce8f39816` (ui-theme-review, 4969) |
| Done, waiting for batch 15 | K67 `k67-signout-test` @ `9086317` (review `9e90642`); R1 `r1-fix` @ `f72cfe0` (review `r1f-review` @ `3f4c385`); R2 `r2f2-review` @ `35d81bf`; K68 `k68-tick-commit` @ `db08b1c` (review `k68-review` @ `0e3a93e`); L1 part 2 `l1-part2-verify` @ `ee86758`; `q3-capture-review` @ `49c574b`; the audits `q3-1-audit` @ `c21c65c`, `q3-2-audit` @ `b6e168d`, `q3-3-audit` @ `4417fec`, `q3-4-audit` @ `01e061c`, `q3-1s-signed-in` @ `762420f` | Reviewed | Merge in batch 15 |

**Coordinator, next steps:**
1. On each worker report: check that the tree is clean and equal to origin, the scope, the proofs, the pictures and
   the bundle; log it; hand out the step in the Next column.
2. The corrected NAV-1 P1-P9 to Kavin after the text corrections; any picture change he asks for before batch 15.
3. Batch 15 once the reviews pass, with the merge gate below: Q3F-3b before LG-1, K68 before Q3F-3d. Expected
   conflicts: Q3F-1k with Q3F-4 (body-measure, onboarding-flow), Q3F-1k with Q3F-2 (nutrition-add, nutrition-diary),
   maybe Q3F-1 with Q3F-1s (`account.test.tsx`). TR-3 must pass on the batch build (K83). Then the pictures and a status
   to Kavin, and the disk cleanup under the rule above.
4. Batch 16: the NAV-1 proposals Kavin approves, the logger items K80-K82, Q3F-2 N5 and N7, Q3F-1 m-4, K84 and the
   floating room padding, Q3F-3a F5, the K56 tab labels, Q3F-3c r3 and r5, Q3F-1s nits 5 and 6, Q3F-1k R-m4, Q3F-3d
   n-2 (a `--floating-w` token) and the History filters kept by Back; then the final gate. Deploy only with Kavin's
   explicit OK.

**Outlook (05:20):** batch 15 about 08:00-09:00 UTC, batch 16 about 11:00-17:00, deploy-ready on Wednesday evening, at
risk from the review rounds and the size of the NAV-1 changes Kavin approves.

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
  until it exits, and batch 10's grew to 2.75 GB at about 150 MB a minute); `ci-batch-b` (4957) holds the LG-1 author's
  pictures. Disk: the standing rule in the top section (2026-12-09 01:14 UTC) replaces Kavin's two one-off approvals of
  2026-12-08 (15:08 and 17:59). Reuse finished worktrees for new tasks. Free ports: 4900, 4968 and 4995.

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
