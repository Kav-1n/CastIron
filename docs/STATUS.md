# STATUS — resume here

_Last updated: 2026-12-08 16:55 UTC by the server coordinator (Claude Opus 5.5 via Antigravity on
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
- Pushed: origin `Kav1n/feat-fitness-nutrition-app` is at `be3df69` (2026-12-08 09:08 UTC): everything through
  **K37** (HV-2, B8, HV-1, P2a, the UI-refresh spec, UI-theme and K37, with their review notes) plus docs.
  Batch 7 (ticket 96, `be3df69`) ran to the end with 9 E2E and 2 unit failures, and each passed when rerun alone
  at a load of 27–35: WebKit module-import errors under load (K36: `nutrition-library.spec.ts:341` on both WebKit
  projects, `progress-exercise.spec.ts:100`, `nutrition-scan.spec.ts:362`), a cancelled account request reported
  as an access-control error (K42: `sync.spec.ts:285`), three waits that ran out under load
  (`nutrition-ask-ai.spec.ts:795`, `nutrition-off.spec.ts:117`, `sync.spec.ts:330`), the TR-1 search p95 (52.8 ms
  against 50 ms), the `barcode.worker.test.ts` time bound and the `b6b1-integration.test.tsx` 30 s timeout.
- Merged in the main checkout, not pushed until a batch is green: **P2b** (`75a9040`, 07:46; review PASS, note
  `3845971`; 182.95 KB with K32's shared shell chunk), **K38** (`b1eeb3a`, 08:00; coordinator review; 183.00 KB),
  **CH-1** (`106bc43`, 08:10; re-review 1 PASS, note `c706f2d`; the charts in lazy chunks), the coordinator's
  `.gitignore` entry for the preview config (`ba1c693`), **P3** (`cc6d536`, 08:40; review PASS, note `dfaf592`),
  the **CH-1 nits** (`dbb8740`, 08:52; coordinator review; 182.99 KB), **L1** part 1 (`325504d`, 09:35;
  re-verification 1 PASS, note `29ba5a9`: the deploy guides and the data download's SHA-256 check), **K42**
  (`49fc646`, 10:57; coordinator review: sign-out stops sync and aborts every request in flight before the
  logout; 182.99 KB), **Q2** (`bfa5145`, 11:00; verification PASS, note `a6c50bf`: the security review's report
  with its first-deploy checklist, 8 unit and 4 E2E security test files; 182.99 KB) and the **L1 checklist**
  (`f2b22cd`, 11:27; re-verification 1 PASS, note `dc0ab2d`; docs only: `deploy-cloudflare.md` §4 is the
  first-deploy security checklist from Q2's §8 with nine corrections, with a pointer in §1.3.5 and six iPhone
  checks in §9). The **Q2 fix** followed (`7fc33d7`, 12:12; re-check PASS, note `359136c`: K45–K50 fixed;
  182.99 KB), the **Q2 follow-up** (`7b1afcd`, 12:36; coordinator review: K53 fixed), **K52** (`f085b3d`,
  13:53; re-check PASS, notes `af9f283`: an account operation holds the sync lock across tabs; 182.99 KB) and
  **K54** (`0102153`, 14:09; coordinator review; test-only: load-aware perf budgets, longer WebKit axe timeouts).
  **UI-muscles** (`f252d48`, 15:07; Kavin's OK at 15:05, middle back included; review notes `d00633f`; the body
  art in lazy chunks; 183.01 KB).
  **Batch 8** (`98b29d2`, P3 and the CH-1 nits, 09:33–10:42) is not green: every stage passed
  except E2E (1025 passed, 8 failed, all WebKit). Five passed when rerun alone (FD-4, FD-7, FD-9,
  `sync.spec.ts:285` and `:330`), but three now fail every time, also alone, with WebKit's "Importing a module
  script failed" (K36: `smoke.spec.ts:129` and `nutrition-library.spec.ts:341` on desktop WebKit,
  `account-flows.spec.ts:126` on the iPhone). UI-refresh A's `quietLazy` fixes K36, so nothing is pushed until a
  batch after A's merge is green. **Batch 9** (`523ffed`: K42 and Q2; 11:13–13:03) is not green: every stage
  passed except E2E (1054 passed, 9 failed, 98 skipped). Failing alone too: AC-4 on desktop-chromium (K52, now
  merged), the TR-1 search p95 (64.1 ms against 50 ms) and the Train axe sweep `theme.spec.ts:865` on both
  WebKit projects (its 90 s timeout; both K54), and the K36 tests `checkin-flow.spec.ts:159` and
  `progress-exercise.spec.ts:100` on the iPhone; WB-5 and WB-6 passed alone. **Batch 10** (`24b52a3`, a
  candidate merge of UI-refresh A's `82b7189`) failed lint and two of A's unit tests (both in A's fix round 3);
  its E2E was stopped at 13:52 for disk space after 381 desktop-chromium passes. **Batch 11** (`bc1e74d`:
  `d00633f` with fix round 3's tip `0dd16f4` merged in; 15:13–16:29) is not green: every stage passed except E2E (1103
  passed, 9 failed, 100 skipped), and none of the 9 is a Part A bug (each rerun alone at a load of about 45, and the
  related ones also on `0ec773f`, the integration branch without A). Failing alone too: the NU-9 forced-colours test
  `charts.spec.ts:532` on desktop-chromium, also without A (K55, a theme race in the test); FD-7
  `nutrition-library.spec.ts:296` on the iPhone (K59: Undo followed at once by a page load leaves the logged meal; it
  failed in batches 5, 6 and 8 too, and passed alone without A); and PG-1 `training-routines.spec.ts:116` on the iPhone
  (K57: WebKit's CSS preload error from the muscle map's lazy chunk, which has no unload guard; it passed alone without
  A, from the same chunk). TR-13 `training-repeat-times.spec.ts:428` on both WebKit projects and FD-11
  `nutrition-ask-ai.spec.ts:795` on desktop WebKit failed axe on the first frame of a button's 75 ms disabled-to-enabled
  colour change (K58); TR-13 passed alone, and FD-11 failed alone on its 60 s food-database wait instead.
  `sync.spec.ts:330` (K44), FD-9 `nutrition-off.spec.ts:191` and PG-1 on desktop WebKit passed alone. K36's three
  always-failing tests passed on every project.
- In flight (details in TASKS): **UI-refresh** Part A passed re-review 3 (claude-opus `ctx_56a618fe42cf`, note `119bcfd`
  on `Kav1n/ui-refresh-a-review`, at `0dd16f4`: 60 of 60 true-cold runs under 0.05 CLS, 184.76 KB; 2 minors, N12 and
  N13, and 2 nits), and Kavin said at 15:48 to merge it once a full test run on it is green (Decided). The merge waits
  on the local branch `Kav1n/ui-refresh-a-merge`: `90431e6` merges `0dd16f4` into `0ec773f` and `708c6ae` adds the
  review note; its tree equals batch 11's apart from coordinator docs and that note. Batch 12 tests it with three fix
  branches cut from `708c6ae`, each reviewed first: A-f1 (gemini-4-neon `ctx_171321b6b48b`, `ui-refresh-a`, port 4970,
  `Kav1n/ui-refresh-a-f1`: N12, N13, the nits N11 and N14, and K55's test fix), K57-K58 (claude-sonnet
  `ctx_d5995f69606e`, `ui-theme-review`, port 4969, `Kav1n/k57-k58-fixes`) and K59 (claude-sonnet `ctx_601f053a6129`,
  `ch1-charts`, port 4990, `Kav1n/k59-undo-race`). Part B's B10 (claude-opus `ctx_9506b53a816b`, `ui-refresh-b`, port
  4959, since 16:25) merges `708c6ae`, drops its two muscle-map workarounds and retakes the pictures; then re-review 3
  (gemini-4-neon `ctx_0de0157ff8d7`) and Kavin's OK. **Q1** (gemini-4-hydrogen `ctx_fb24664c38c5`, `q1-journeys`, port
  4963): the claude-sonnet review of `9b75807` found 6 majors (note `8fe1daa` on `Kav1n/q1-review`); fix round 1
  (`2a2bf85`) fixed five and narrowed the sixth, and re-review 1 passed (claude-sonnet `ctx_11cbf3bb184b`, note
  `9a2f0ea`; 1 minor, N1, and 4 nits). `9e42973` merges the integration branch at `0ec773f`, and its final gate (ticket
  158: all journeys, `--repeat-each=3`, `--trace=off`) runs since 16:29. **UI-glyphs:** re-review 3 of the silhouettes
  (`e1090b3`) found FIX NEEDED (gemini-4-neon `ctx_308f1f9c3506`, note `a1fe403` on `Kav1n/ui-glyphs-review`: 6 pass, 4
  weak, 6 fail); redraw round 4 (claude-opus `ctx_a4688ac7a1dd`, `ui-glyphs`, port 4968) runs since 16:07, and nothing
  merges before Kavin's OK.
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
  his answers come back through the relay session `88537010…`, and Arasan still sends instructions. Questions for
  Kavin go only through Elilarasi, which replies with his answer when he is awake; never pass them to Arasan, even
  when Elilarasi ends a turn without answering (Arasan, 2026-12-08 07:43 UTC). Kavin answered the licence, deploy
  and iPhone-testing questions and picked the look, the Hevy features, the UI models, the glyph quality bar and four
  charts on 2026-12-08, then the muscle map merge, the glyph silhouettes and the restyle direction (Decided).
- Server worktrees (`/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/`, all nested in Orca), with E2E ports in use:
  `q1-journeys` 4963, `ui-refresh-a` 4970 (A-f1), `ui-refresh-b` 4959, `ui-theme-review` 4969 (on `Kav1n/k57-k58-fixes`,
  K57-K58), `ch1-charts` 4990 (on `Kav1n/k59-undo-race`, K59), `ch1-review` 4945 (on `Kav1n/ui-refresh-a-review`, shown
  in Orca as "UI-refresh A review"), `p2b-polish` 4964 (on `Kav1n/ui-refresh-b-review`, shown as "UI-refresh B review"),
  `ui-glyphs` 4968 and `ui-glyphs-review` 4961. Finished, merged and free for reuse: `ui-muscles` 4965,
  `ui-muscles-review` 4956, `ui-refresh-spec` 4930, `k37-sw-offline` 4958 (on `Kav1n/l1-checklist`), `ui-directions`
  4966 (on `Kav1n/l1-checklist-verify`, shown as "UI theme (was UI directions)"), `q2-security` 4962 (on
  `Kav1n/k52-review`) and `p2b-review` 4985 (on `Kav1n/k42-signout-abort`, shown as "K42 sign-out abort"). `ci-batch`
  (4925) and `ci-batch-b` (4957) are the coordinator's batch-CI worktrees, detached at the commit under test
  (`ci-batch.sh` v3.3 takes the worktree and port from `CI_BATCH_WT` and `CI_BATCH_PORT` and runs E2E with
  `--trace=off`: with `retain-on-failure` each Playwright worker keeps its trace data until it exits, and batch 10's
  grew to 2.75 GB at about 150 MB a minute). Disk: Kavin approved three removals at 15:08 through Elilarasi, done
  15:12–15:14: `/tmp/p1r-scratch`, batch 9's leftover output in `ci-batch` (its failure notes kept in the coordinator's
  scratch) and the 26 finished, merged worktrees he listed (every branch kept); 15,105 MB free after it and 13,672 MB at
  16:45. That approval is used up: delete nothing more, not even regenerable output in merged worktrees, without his OK
  through Elilarasi; below 10 GB free, new work pauses. Reuse finished worktrees for new tasks. Free ports: 4900, 4967
  and 4995.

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
- **UI models (Kavin, 2026-12-08 04:09–04:16; MODEL_ROUTING):** every UI task (directions, theme and tokens, glyphs
  and icons, restyles, charts, UI reviews, the Q3 audits) uses Antigravity workers on Gemini 4 Neon and Claude Opus
  5.5, one authoring and the other reviewing; other tasks keep their models.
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
- **Glyphs (Kavin, 2026-12-08 15:09 UTC; replaces his 05:36 outline style):** the 16 movement glyphs are filled
  solid silhouettes, pictogram figures like Apple Fitness workout icons or Olympic sport pictograms, drawn for the
  app (no Apple, Olympic, Hevy or MuscleWiki art): one family with the same figure proportions, a solid
  `currentColor` fill, readable at 32 px in light, dark and forced colours, each figure filling its disc well. The
  app icons stay Lucide. He sees the before-and-after sheet before the merge.
- **Muscle map (Kavin, 2026-12-08 05:38 and 15:05 UTC):** the react-native-body-highlighter art (MIT), lavender
  primary, teal or a lighter tint secondary, no hatching, in a lazy chunk; merged at 15:07 as it is, middle back
  included.
- **Restyle direction (Kavin, 2026-12-08 15:14 and 15:48 UTC):** the early look of UI-refresh A and B is right as it is
  (no button frame for "Custom amount", no larger desktop charts). He saw A's final pictures and at 15:48 said to merge
  A once a full test run on it is green; the fix for the tab labels and the "Measurements" title at 320 px with 200%
  text goes to the Q3 audit (K56). B's final pictures go to him after its retake on top of A, and his OK gates B's
  merge.
- **Estimate (sent 2026-12-08 03:50 UTC, msg_629971349faa and msg_766b2d45297b; updated 04:24, msg_b35441da3913, 05:48,
  msg_006e418468f6, 13:56, msg_a4134a48b58f, and 16:42, msg_9c0127186561):** B8 and HV-1 merged at 05:10 and 05:13 and
  UI-muscles at 15:07. The app is ready to deploy (Q1–Q4 with fixes, L1, final gate green) about Wed Dec 9 06:00–16:00
  UTC, realistically 08:00–16:00, now at risk. The private preview steps go to Kavin about 21:00–22:30 UTC on Dec 8
  (told at 16:42: fixes and reviews done about 19:30, batch 12's result about 21:00), after UI-refresh A's merge on a
  green batch 12. Deploying needs Kavin's OK and his Cloudflare login, which the estimate does not include.

## In flight
See `docs/TASKS.md` (status column) and the Orca Run in its header.

## Exact next steps (hand-off note §12; merge gate §9)
1. **Fix branches for batch 12**, each cut from `708c6ae` and reviewed before the batch with targeted checks (the
   initial route at most 184.85 KB; no change to the console guard, the CSP or `playwright.config.ts`): A-f1
   (gemini-4-neon `ctx_171321b6b48b`: N12, N13, N11, N14 and K55's fix in `charts.spec.ts:532`), re-checked by
   `ctx_56a618fe42cf`; K57-K58 (claude-sonnet `ctx_d5995f69606e`: the unload guard on the four plain lazy chunks with a
   check that stops new ones, axe after running transitions, `WorkoutTimesDialog`'s clock); K59 (claude-sonnet
   `ctx_601f053a6129`: FD-7's Undo race, proven first with a CPU-throttle probe, an audit of every spec for the pattern,
   `--repeat-each=10` on iphone-webkit through the queue). Reviewers: free workers (the UI-muscles reviewer
   `ctx_b8b00721f0a1`, `ui-muscles-review`, for K57-K58) or the coordinator.
2. **Batch 12** (`ci-batch`, port 4925, `--trace=off`; its guard reads the commit from its flag file, which is removed
   during each code merge and its post-merge checks): `708c6ae` with A-f1, K57-K58 and K59 merged (`--no-ff`, each
   followed by lint:changed, typecheck, build and check:bundle), plus Q1 if its gate passed. Copy the error contexts
   after every rerun and rerun each failure alone (`sync.spec.ts:330` per K44). Green → the integration branch takes the
   candidate (a merge commit over the docs commits), is pushed and becomes the last green batch (now `be3df69`); a
   failure only in Q1's new journey files does not hold back A and its fixes.
3. **Private preview:** the steps go to Kavin through Elilarasi after that push (told at 16:42: about 21:00–22:30 UTC),
   at a batch-tested commit that contains `ba1c693` and the L1 checklist (`f2b22cd`): his own Cloudflare login, a
   separate `castiron-preview` Worker and D1 database. Act only after his OK.
4. **K54** is merged (`0102153`, 14:09): the wall-clock budgets are strict only at a load of at most 1.5 per core and
   otherwise a 5× sanity bound, so Q4 measures them with `E2E_PERF_MODE=strict` at a quiet time.
5. **Q1** (gemini-4-hydrogen `ctx_fb24664c38c5`, `q1-journeys`, port 4963): the final gate (ticket 158 on `9e42973`,
   since 16:29) needs 0 failed and 0 flaky on every project. Then N1 (`account-sync.spec.ts:222-225`) and N2
   (`training-session.spec.ts:267-269`), each spec rerun alone on desktop-chromium and iphone-webkit; a failed or flaky
   gate takes N1 and N2 first and goes back in the queue. Merge only `e2e/journeys`, `e2e/support`, `docs/notes/Q1.md`
   and the review note (`9a2f0ea`), after A, and remove the Q1-BUG-1 and K36 `test.fixme`s
   (`training-session.spec.ts:307`, `privacy-no-third-party.spec.ts:24` and `:135`).
6. **UI-refresh B10** (claude-opus `ctx_9506b53a816b`, `ui-refresh-b`, port 4959, since 16:25): merges `708c6ae`, drops
   the muscle-map hide in its 200% text test and that allowance (`ui-refresh-training.spec.ts`), measures the bundle
   (about 184.93 KB) and retakes the pictures; then re-review 3 (gemini-4-neon `ctx_0de0157ff8d7`), the final pictures
   to Kavin through Elilarasi, his OK, the merge with its note, and a batch. B5's glyph part and B6 wait for UI-glyphs.
7. **UI-glyphs** redraw round 4 (claude-opus `ctx_a4688ac7a1dd`, `ui-glyphs`, port 4968, since 16:07) on re-review 3's
   findings (note `a1fe403`: mobility, carry, extension, curl, hinge and horizontalPush fail; the per-glyph length scale
   clamped to 0.95–1.18; the audit's exposed-gap bug). Then re-review 4 (gemini-4-neon `ctx_308f1f9c3506`,
   `ui-glyphs-review`, port 4961) and the before-and-after sheets to Kavin through Elilarasi. His OK → merge
   `Kav1n/ui-glyphs` plus only the review note, then tell UI-refresh B (B5, B6).
8. **Q phase:** Q3-0 then Q3-1…4 after UI-refresh (refresh the spec first, adding K56), with gemini-4-neon and
   claude-opus auditors (K40 and K41 are theirs); Q4 gemini-4-carbon with a claude-sonnet review, its budgets measured
   at a quiet time with `E2E_PERF_MODE=strict`. Then L1 part 2 (README and the guide; claude-sonnet with a gemini-4-neon
   verifier). Follow-ups: the `relative` wrappers in `MiniBarChart.tsx` and `ProposalCards.tsx`, K43, A's local copy of
   the perf-mode helper onto K54's, a Playwright trace setting by environment variable, and FD-11's 60 s food-database
   wait under load.
9. **Bundle:** integration is 183.01 KB of 200 KB at `0ec773f` (±0.01 KB is the build's embedded commit hash; the muscle
   map is in lazy chunks). UI-refresh A is 184.76 KB at `0dd16f4` against its 184.85 KB initial-route cap, which binds
   the batch 12 fixes too; B9 is 184.46 KB and about 184.93 KB once it has A's final tip; UI-glyphs adds nothing to the
   initial route (a lazy chunk).
10. After each merge: status to Elilarasi, update TASKS, STATUS and CHECKPOINTS, delete `apps/web/public/data` after
    fixture changes, keep `df -h /home` above 10 GB free; free disk space only with Kavin's OK through Elilarasi (the
    15:08 approval is used up) and reuse finished worktrees for new tasks.

## Blockers / needs user (ask only when the work reaches them)
- **Private preview and deploy:** decided (`castiron.<his-account>.workers.dev`, iPhone testing on a private preview
  first), but each needs Kavin's explicit OK at the time and his own Cloudflare login (ARCH §15, §19 #14). The preview
  steps go to him at the first batch-tested commit after UI-refresh A's merge (told at 16:42: about 21:00–22:30 UTC).
- **Real-iPhone checks** (K4, K5, K19, K30): Open Food Facts from Safari, Argon2id timing, `-apple-system-body` with
  tabular figures, rem container queries with Dynamic Type, the `switch` attribute, VoiceOver, camera focus,
  `OffscreenCanvas` in workers, Web Share with files (also for Ask your AI and the workout share card, from the Home
  Screen app), dictation punctuation, the status bar in light and dark, progress photos saved, compared and deleted in
  the Home Screen app and still there after a restart.
- **WB-5 support resources and science figures** (K6, K9): verified by the Q3-4 content audit before release.
