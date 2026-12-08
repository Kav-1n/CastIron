# STATUS — resume here

_Last updated: 2026-12-08 08:50 UTC by the server coordinator (Claude Opus 5.5 via Antigravity on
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
- Pushed: origin `Kav1n/feat-fitness-nutrition-app` is at `1437354` (2026-12-08 04:20 UTC): everything through
  `d65b64a` (B7b, P1-polish, B6b-2, the AGPL-3.0-only licence, the Hevy shortlist, the HV and UI specs) plus docs.
  Batch 5's CI (ticket 70, `d65b64a`) passed: its five failures were load flakes that pass alone (K24).
- Merged in the main checkout, not pushed until a batch is green: **HV-2** (`1ad27a2`, 04:16; review PASS, note
  `f233546`; 185.01 KB), coordinator docs and the CH-1 spec (`1b468e3`), **B8** (`d0e3fa3`, 05:10; re-review 3 PASS,
  note `d71d044`; 186.97 KB), **HV-1** (`0983ef4`, 05:13; re-review 1 PASS, note `c51e63b`), the coordinator's
  test fix `d5de757`, **P2a** (`1aef4ca`, 06:27; review PASS, note `96eeb1e`; 186.84 KB), the UI-refresh spec
  (`76f942c`, docs only), **UI-theme** (`664568a`, 06:56; re-review 2 PASS, note `224f1be`; 188.09 KB),
  **K37** (`6874130`, 07:31; coordinator review; 188.15 KB), **P2b** (`75a9040`, 07:46; review PASS, note
  `3845971`; 182.95 KB with K32's shared shell chunk), **K38** (`b1eeb3a`, 08:00; coordinator review; 183.00 KB)
  **CH-1** (`106bc43`, 08:10; re-review 1 PASS, note `c706f2d`; 183.00 KB, the charts in lazy chunks), the
  coordinator's `.gitignore` entry for the preview config (`ba1c693`) and **P3** (`cc6d536`, 08:40; review PASS,
  note `dfaf592`; 183.00 KB).
  Batch 6 (`d0e3fa3`) was not green: iphone-webkit `data-portability.spec.ts:68` (K36, load) and FD-11 in
  `nutrition-ask-ai.spec.ts:684` on both WebKit projects (K37: the startup service-worker update check fetched
  `sw.js` offline; fixed in `6874130`). **Batch 7** (ticket 96, `be3df69`: K37 plus docs) started at 07:43 and
  stops at its 80-minute limit at about 09:03, likely before its last E2E tests. Its unit stage had two load
  failures (a 50 ms bound in `barcode.worker.test.ts` took 83 ms; `b6b1-integration.test.tsx` hit its 30 s
  timeout); its E2E failures so far are the TR-1 search p95 on desktop-chromium and three WebKit page errors from
  cancelled requests under load (`nutrition-library.spec.ts:341`, `progress-exercise.spec.ts:100`,
  `sync.spec.ts:285`). Each is rerun alone when it ends. **Batch 8** (ticket 108, `ci-batch-b`, port 4957, two-hour
  limit) takes the head when its slot comes: P2b, K38, CH-1, P3 and whatever merges before then.
- In flight (details in TASKS): **UI-refresh** Part A (Gemini Neon, since 07:53; A1 and A2 pushed) and Part B
  (Claude Opus, since 07:18); the **CH-1** nits round (Gemini Neon, since 08:14; coordinator review); the **L1**
  part 1 verification (Gemini Neon, since 08:41); **Q1** (E2E journeys, Gemini Hydrogen) and **Q2** (security
  review, Gemini Carbon; its WebKit repeat run is next in the queue). Waiting for Kavin's answer through
  Elilarasi (after about 12:00 UTC), and merged only after it: **UI-glyphs** redraw round 2 (`9333ab2`, re-review 2
  15 PASS, 1 WEAK; item 5) and **UI-muscles** (`0aa7f4c`, re-review 1 PASS; its sheet sent at 08:30).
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
  charts on 2026-12-08 (Decided).
- Server worktrees (`/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/`, all nested in Orca), with E2E ports in
  use: `k37-sw-offline` 4958 (now on `Kav1n/l1-docs`), `ui-directions` 4966 (now on `Kav1n/l1-verify`, shown in
  Orca as "UI theme (was UI directions)") and `ui-theme-review` 4969, `ui-muscles` 4965 and `ui-muscles-review`
  4956, `ch1-charts` 4967 (now on `Kav1n/ch1-nits`) and `ch1-review` 4945, `ui-glyphs` 4968 and
  `ui-glyphs-review` 4961, `q2-security` 4962, `p2b-polish` 4964 (now on `Kav1n/p3-polish`) and `p2b-review`
  4985, `q1-journeys` 4963, `ui-refresh-spec` 4930, `ui-refresh-a` 4970 and `ui-refresh-b` 4959. `ci-batch`
  (4925) and `ci-batch-b` (4957) are the coordinator's batch-CI worktrees, detached at the commit under test
  (`ci-batch.sh` v3.1 takes the worktree and port from `CI_BATCH_WT` and `CI_BATCH_PORT`). Kavin's clean-up rule
  (2026-12-08 06:26 UTC): delete only regenerable output (`node_modules`, `dist`, `coverage`, test reports) in
  finished, merged and unused worktrees; 26 were cleaned at 06:31 (3.5 GB). Below 10 GB free, new work pauses and
  nothing is deleted. Free ports: 4900, 4990 (planned for `q2-verify`) and 4995.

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
- **Glyph quality bar (Kavin, 2026-12-08 04:13; UI-glyphs spec amendment):** Lucide's 24 × 24 grid and 2 px stroke
  with round caps and joins, one figure canon and pose logic across the set, believable proportions and joint angles
  drawn from real movement references, clean paths (a test audits them), readable at the real sizes in light, dark and
  increased contrast. The reviewer compares the glyphs at 1x and 2x and rejects generic ones, and Kavin sees the
  contact sheet before the merge.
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
- **Glyphs and muscle map (Kavin, 2026-12-08 05:36 and 05:38 UTC):** the movement glyphs are redrawn in Lucide
  outline style (2 px outline strokes, no solid figures, each figure filling clearly more of its disc), and he sees
  the new sheets before the merge. The exercise muscle map becomes the react-native-body-highlighter art (MIT; one
  recognised model, not a shortlist; MuscleMap by Melih Colpan as the fallback): lavender primary, teal or a lighter
  tint secondary, no hatching, in a lazy chunk, and he sees its sheet before the merge. No Hevy or MuscleWiki art.
- **Estimate (sent 2026-12-08 03:50 UTC, msg_629971349faa and msg_766b2d45297b; updated 04:24, msg_b35441da3913,
  and 05:48, msg_006e418468f6):** B8 and HV-1 merged at 05:10 and 05:13, ahead of the estimate. UI-glyphs merges
  after Kavin sees the outline redraw (sheets before he wakes at about 12:00 UTC); UI-muscles is about 5 agent hours
  and about 20 KB gzip in a lazy chunk, with its sheet before the merge; the restyle runs from about 11:00; and the
  app is ready to deploy (Q1–Q4 with fixes, L1, final gate green) about Wed Dec 9 06:00–16:00 UTC, realistically
  08:00–16:00. The private preview steps go to Kavin after Q2 (Tue Dec 8 evening UTC). Deploying needs Kavin's OK
  and his Cloudflare login, which the estimate does not include.

## In flight
See `docs/TASKS.md` (status column) and the Orca Run in its header.

## Exact next steps (hand-off note §12; merge gate §9)
1. **Batch 7** (ticket 96, `be3df69`; `ci-batch`, port 4925; log in the coordinator's scratch): when it ends,
   rerun each failure alone (the two unit failures and every E2E failure, from `b7-reruns.list`). If it ran to the
   end and every failure passes alone → push `be3df69` and record it as the last green batch (now `d65b64a`); if
   it stopped at its limit, batch 8 supersedes it. **Batch 8** (ticket 108, `ci-batch-b`, port 4957) tests the
   head when its slot comes; green or flake-only → push that head.
2. **CH-1 nits round** (gemini-4-neon `ctx_2fd0b781bab3`, `ch1-charts`, branch `Kav1n/ch1-nits` from `c706f2d`,
   port 4967): on worker_done the coordinator reviews the small diff and merges it after targeted checks.
3. **L1 part 1 verification** (gemini-4-neon `ctx_58525e9d2f70`, `ui-directions`, branch `Kav1n/l1-verify`, port
   4966): PASS → merge `Kav1n/l1-docs` (docs only) plus the verify note; FIX NEEDED → the author
   (`ctx_0b8b86162ae4`, `k37-sw-offline`), who also replaces the `info/exclude` step now that `.gitignore` covers
   the preview config. When Q2's report lands, the author adds the first-deploy checklist (section 4).
4. **P3** is merged (`cc6d536`); its 3 review nits are accepted as they are.
5. **UI-glyphs:** Kavin's answer comes through Elilarasi (its item 5) after about 12:00 UTC. Merge as is → merge
   `Kav1n/ui-glyphs` (`9333ab2`) plus the review note (`fbbf378`), then tell UI-refresh A (A9) and B (B5, B6).
   A quick fix or a redraw → the author (`ctx_7b8a7495a251`), then the reviewer (`ctx_30c173e708c0`).
6. **UI-muscles** (`Kav1n/ui-muscles` at `0aa7f4c`; re-review 1 PASS, note `66b82f7`): Kavin's answer comes
   through Elilarasi after about 12:00 UTC. OK → merge the branch plus only the review note, then tell UI-refresh B
   (B5, B8) and record K39. Changes → the author (`ctx_8db9b5d0227e`, `ui-muscles`, port 4965), then the
   claude-opus reviewer (`ctx_b8b00721f0a1`).
7. **UI-refresh** Part A (gemini-4-neon `ctx_ad4a497d0f9b`, `ui-refresh-a`, port 4970) pushes A1 and A2 early;
   tell Part B when they land. Its first hand-in (about 4 hours) → a claude-opus review. Part B (claude-opus-5-5
   `ctx_7b9781051039`, port 4959; it also has P2a review nits 1, 2, 4 and 5): first hand-in about 10:15 UTC → an
   early gemini-4-neon review; B5, B6 and B8 are handed over as UI-glyphs, UI-muscles and Part A merge. A merges
   first. Kavin sees the screenshots of both parts before the merge.
8. **Q2** (gemini-4-carbon `ctx_f010d9d2c4e6`): on worker_done, a claude-opus verifier in `q2-verify` (port
   4990); findings become fix tasks. Then send Elilarasi the private-preview steps (from L1 part 1; Kavin's own
   Cloudflare login, a separate `castiron-preview` Worker and D1 database); act only after his OK.
9. **Q phase:** Q1 (gemini-4-hydrogen `ctx_fb24664c38c5`, `q1-journeys`, port 4963) merges the integration
   branch after each merge; then a claude-sonnet review. Q3-0 then Q3-1…4 after UI-refresh, with gemini-4-neon
   and claude-opus auditors (K40 and K41 are theirs); Q4 gemini-4-carbon. Then L1 part 2 (README and the guide).
10. **Bundle:** integration is 183.00 KB of 200 KB at `dfaf592`. The CH-1 nits at most +0.05 KB over their
    merged base; UI-glyphs and UI-muscles +0.00 on the initial route (lazy chunks); UI-refresh A at most +0.9 KB
    over its merged base (TD-4 and the K36 helper included) and B at most +0.3 KB.
11. After each merge: status to Elilarasi, update TASKS, STATUS and CHECKPOINTS, clean the task's worktree under
    Kavin's rule (regenerable output only), delete `apps/web/public/data` after fixture changes, keep
    `df -h /home` above 10 GB free.

## Blockers / needs user (ask only when the work reaches them)
- **Private preview and deploy:** decided (`castiron.<his-account>.workers.dev`, iPhone testing on a private preview
  first), but each needs Kavin's explicit OK at the time and his own Cloudflare login (ARCH §15, §19 #14). The preview
  steps go to him after Q2.
- **Real-iPhone checks** (K4, K5, K19, K30): Open Food Facts from Safari, Argon2id timing, `-apple-system-body` with
  tabular figures, rem container queries with Dynamic Type, the `switch` attribute, VoiceOver, camera focus,
  `OffscreenCanvas` in workers, Web Share with files (also for Ask your AI and the workout share card, from the Home
  Screen app), dictation punctuation, the status bar in light and dark, progress photos saved, compared and deleted in
  the Home Screen app and still there after a restart.
- **WB-5 support resources and science figures** (K6, K9): verified by the Q3-4 content audit before release.
