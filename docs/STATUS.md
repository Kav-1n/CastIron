# STATUS — resume here

_Last updated: 2026-12-08 07:45 UTC by the server coordinator (Claude Opus 5.5 via Antigravity on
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
  (`76f942c`, docs only), **UI-theme** (`664568a`, 06:56; re-review 2 PASS, note `224f1be`; 188.09 KB) and
  **K37** (`6874130`, 07:31; coordinator review; 188.15 KB). Batch 6 (`d0e3fa3`) was not green: iphone-webkit
  `data-portability.spec.ts:68` (K36, load) and FD-11 in `nutrition-ask-ai.spec.ts:684` on both WebKit projects
  (K37: the startup service-worker update check fetched `sw.js` offline; fixed in `6874130`). **Batch 7** tests
  the head through the queue (ticket 96, first in line at 07:35).
- In flight (details in TASKS): **K38** (claude-sonnet: the settings Check for updates goes through
  `checkForUpdate`); **P2b** in claude-sonnet review (built `c6908d5`, initial route 181.94 KB on its base);
  **UI-glyphs** re-review 2 of redraw round 2 (`9333ab2`, Gemini Neon; the sheets go to Kavin before the merge);
  **UI-muscles** fix round 1 (Gemini Neon; 3 major and 4 minor review findings; its sheet goes to Kavin before
  the merge); **CH-1** fix round 1 (Gemini Neon, then a Claude Opus re-check); **UI-refresh** Part B (Claude
  Opus; Part A starts after P2b merges); **Q1** (E2E journeys, Gemini Hydrogen) and **Q2** (security review,
  Gemini Carbon; its WebKit repeat run waits in the queue).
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
  his answers come back through the relay session `88537010…`, and Arasan still sends instructions. Kavin answered the
  licence, deploy and iPhone-testing questions and picked the look, the Hevy features, the UI models, the glyph
  quality bar and four charts on 2026-12-08 (Decided).
- Server worktrees (`/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/`, all nested in Orca), with E2E ports in
  use: `k37-sw-offline` 4958 (now on `Kav1n/k38-update-check`), `ui-directions` 4966 (branch `Kav1n/ui-theme`,
  shown in Orca as "UI theme (was UI directions)") and `ui-theme-review` 4969, `ui-muscles` 4965 and
  `ui-muscles-review` 4956, `ch1-charts` 4967 and `ch1-review` 4945, `ui-glyphs` 4968 and `ui-glyphs-review` 4961,
  `q2-security` 4962, `p2b-polish` 4964 and `p2b-review` 4985, `q1-journeys` 4963, `ui-refresh-spec` 4930 and
  `ui-refresh-b` 4959. `ci-batch` (4925) and `ci-batch-b` (4957) are the coordinator's
  batch-CI worktrees, detached at the commit under test (`ci-batch.sh` v3.1 takes the worktree and port from
  `CI_BATCH_WT` and `CI_BATCH_PORT`). Kavin's clean-up rule (2026-12-08 06:26 UTC): delete only regenerable output
  (`node_modules`, `dist`, `coverage`, test reports) in finished, merged and unused worktrees; 26 were cleaned at
  06:31 (3.5 GB). Below 10 GB free, new work pauses and nothing is deleted. Free ports: 4900, 4970
  (planned for `ui-refresh-a`), 4990 (planned for `q2-verify`) and 4995.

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
1. **Batch 7** (ticket 96; `ci-batch`, `CI_BATCH_WT`, `CI_BATCH_PORT`; log in the coordinator's scratch) tests
   the head with K37: rerun each failure alone; green or flake-only → push that SHA (plus docs-only commits)
   and record it as the last green batch (now `d65b64a`).
2. **K38** (claude-sonnet-5-5 `ctx_e880ca2d9abf`, branch `Kav1n/k38-update-check`, port 4958): on worker_done
   the coordinator reviews the diff and merges it, before UI-refresh Part A starts.
3. **UI-glyphs** re-review 2 (gemini-4-neon `ctx_30c173e708c0`, `ui-glyphs-review`): PASS or acceptable WEAKs →
   the contact sheets, the Lucide comparison and the library shots go to Kavin through the relay session before
   about 12:00 UTC; merge only after his OK, then tell UI-refresh (A9, B5 and B6). FIX NEEDED → the author
   (`ctx_7b8a7495a251`).
4. **P2b** review (claude-sonnet-5-5 `ctx_43bd0372c9de`, `p2b-review`, port 4985): PASS → merge
   `Kav1n/p2b-polish` (K32 and K33 close; K36 stays partly open), tell UI-refresh B to merge the integration
   branch (the deload banner is then free) and start **UI-refresh Part A** (gemini-4-neon, `ui-refresh-a`, port
   4970). FIX NEEDED → the author (`ctx_33be8d2d9080`).
5. **UI-muscles** fix round 1 (gemini-4-neon `ctx_111525446833`, `ui-muscles`, port 4965): on worker_done the
   reviewer (`ctx_365dec3615f2`, `ui-muscles-review`) re-checks; PASS → the sheet goes to Kavin, and it merges
   after his OK.
6. **CH-1** fix round 1 (gemini-4-neon `ctx_04c0aabf992c`, `ch1-charts`, port 4967): on worker_done the reviewer
   (`ctx_15a7cd3f4355`, `ch1-review`) re-checks with targeted checks (initial route at most +0.05 KB over its
   merged base). It merges before Q3; then UI-refresh gets TD-4 (A8).
7. **Q2** (gemini-4-carbon `ctx_f010d9d2c4e6`): on worker_done, a claude-opus verifier in `q2-verify` (port
   4990); findings become fix tasks. Then send the relay session the private-preview steps (Kavin's own
   Cloudflare login, a separate `castiron-preview` Worker and D1 database); act only after his OK.
8. **UI-refresh** Part B (claude-opus-5-5 `ctx_7b9781051039`, `ui-refresh-b`, port 4959): first hand-in about
   10:15 UTC → an early gemini-4-neon review; the library and detail (B5), the glyphs (B6) and B8 are handed
   over as UI-glyphs, UI-muscles and Part A merge. Part A merges first. Kavin sees the screenshots before the
   merge.
9. **Q phase:** Q1 (gemini-4-hydrogen `ctx_fb24664c38c5`, `q1-journeys`, port 4963) merges the integration
   branch after each merge; then a claude-sonnet review. Q3-0 then Q3-1…4 after UI-refresh, with gemini-4-neon
   and claude-opus auditors (K40 and K41 are theirs); Q4 gemini-4-carbon. Then L1. P2a's 5 nits and 2
   follow-ups go to a later polish round.
10. **Bundle:** integration is 188.15 KB of 200 KB at `6874130`. P2b brings it to about 183.2 KB (at most
    188.39 KB); UI-glyphs and UI-muscles +0.00 on the initial route (lazy chunks); CH-1 at most +0.05 KB over
    its merged base; K38 at most +0.10 KB; UI-refresh A at most +0.9 KB (TD-4 included) and B at most +0.3 KB.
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
