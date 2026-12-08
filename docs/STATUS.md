# STATUS — resume here

_Last updated: 2026-12-08 05:05 UTC by the server coordinator (Claude Opus 5.5 via Antigravity on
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
- Merged in the main checkout, not pushed until batch 6 is green: **HV-2** (`1ad27a2`, 04:16; review PASS, note
  `f233546`; 185.01 KB), plus coordinator docs and the CH-1 spec (`1b468e3`). Batch 6 tests the integration branch
  after the B8 merge.
- In flight (details in TASKS): **B8** re-review 3 (fix round 3 at `4ac8ae8`: a stacked phone Today header with an
  icon-only sync badge, render errors logged in the lazy boundaries; 186.97 KB, cap 188.51); **HV-1** fix round 1
  (a locator collision in `training-logger.spec.ts`, the fall-back hour in Edit times, two tests), then a
  re-review; **UI-glyphs** (Claude Opus redraws the set on Lucide's grid under Kavin's quality bar); **UI-theme**
  phase A in review by Claude Opus (built at `dbfe702`, +0.95 KB). **CH-1** (three charts; spec `1b468e3`)
  starts when B8 merges.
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
  use: `b8-settings` 4995 and `b8-review` 4959 (B8), `hv1-repeat-times` 4965 and `hv1-review` 4970 (HV-1), `ui-glyphs`
  4968, `ui-directions` 4966 (now on branch `Kav1n/ui-theme`, shown in Orca as "UI theme (was UI directions)") and
  `ui-theme-review` 4969; CH-1 gets `ch1-charts` on 4967 and the UI-glyphs review `ui-glyphs-review` on 4961;
  `ci-batch` (4925) and `ci-batch-b` (4957) are the coordinator's batch-CI worktrees, detached at the commit under
  test (`ci-batch.sh` v3.1 takes the worktree and port from `CI_BATCH_WT` and `CI_BATCH_PORT`). Merged and idle, with
  their `node_modules` removed: `b6b1-programs`, `b6b1-review`, `bundle-preload`, `bnd-review`, `b7b-progress`,
  `b7b-review`, `p1-polish`, `p1-review`, `b6b2-readiness`, `b6b2-review`, `hevy-features`, `hv2-rest-estimate`,
  `hv2-review` and the batch-2 worktrees; `server-verify` is not ours to change. Free ports: 4900, 4930, 4945, 4956,
  4958, 4962–4964, 4985 and 4990.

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
- **Estimate (sent 2026-12-08 03:50 UTC, msg_629971349faa and msg_766b2d45297b; updated 04:24, msg_b35441da3913):** B8
  merges about 06:00–07:00 UTC (fix round 3); HV-2 is merged and HV-1 is in review, both ahead of the 09:00–10:00
  estimate; UI-glyphs about 08:00–09:30, after Kavin sees the contact sheet; the restyle runs from about 11:00; and
  the app is ready to deploy (Q1–Q4 with fixes, L1, final gate green) about Wed Dec 9 06:00–16:00 UTC, realistically
  08:00–16:00. Charts 1, 2 and 4 add nothing to that path; chart 3 adds 1–2 hours to the restyle. The private preview
  steps go to Kavin after Q2 (Tue Dec 8 evening UTC). Deploying needs Kavin's OK and his Cloudflare login, which the
  estimate does not include.

## In flight
See `docs/TASKS.md` (status column) and the Orca Run in its header.

## Exact next steps (hand-off note §12; merge gate §9)
1. **B8** re-review 3 (claude-sonnet-5-5 `ctx_e2395cc712cc`, targeted checks on issues 13, 14, 10 and 15; its branch
   holds the integration branch at `1b468e3`); FIX NEEDED → fix round 4 by `ctx_e1e9bfca62eb`.
   On PASS: `git merge --no-ff --cleanup=strip` of `Kav1n/b8-review`,
   `npm ci` (B8 adds `fflate`), `LINT_BASE=HEAD~1 npm run lint:changed`, typecheck, build and check:bundle (about
   186.8 KB). Then tell HV-1 (if not merged yet), UI-glyphs and UI-theme to merge the integration branch, hand off
   UI-theme phase B (the Appearance setting in B8's settings and Figtree's licence entries), dispatch CH-1, Q2 and
   P2-polish, refresh Q1's spec, and run **batch 6** through the queue (`ci-batch`, `CI_BATCH_WT` and
   `CI_BATCH_PORT`). Green (a failure that passes when rerun alone with `--workers=1` counts as a load flake) → push,
   and record it as the last green batch in the coordinator's scratch.
2. **HV-1** fix round 1 (gemini-4-carbon `ctx_7cdc69cc2832`), then a re-review by `ctx_b897647bdf86` (it merges
   `Kav1n/hv1-repeat-times`, and the integration branch if B8 has merged, into `Kav1n/hv1-review`;
   `training-logger.spec.ts` 5/5, the HV-1 spec on both projects, the time-zone unit tests, the bundle). PASS → merge
   `Kav1n/hv1-review` (`--no-ff --cleanup=strip`, then lint:changed, typecheck, build and check:bundle).
3. **UI-glyphs** (claude-opus-5-5 `ctx_5221e0d6dfe7`): on worker_done, a gemini-4-neon review in a new
   `ui-glyphs-review` worktree on port 4961 (brief ready, `ui-glyphs-review-brief.txt`: its own sheets at 1x and 2x
   next to Lucide icons, a per-glyph PASS or REDRAW, an independent geometry audit, the CSP fix, contrast, wiring).
   The contact sheets go to Kavin through the relay session, and the merge (after B8) waits for his OK.
4. **UI-theme** phase A review (claude-opus-5-5 `ctx_afc13080a143`). PASS → phase B by `ctx_b69daa9b3005` after B8
   (merge the integration branch and resolve `storage.ts`, `storage.test.ts` and `main.tsx`; the Appearance setting
   at the top of General settings; Figtree in `oss-notices.json` and `DATA_LICENSES.md`), a short Opus re-review,
   then the merge after B8 and HV-1. FIX NEEDED → the fixes ride with phase B.
5. **CH-1** (spec `docs/task-specs/CH-1.md`, `1b468e3`): right after B8, a `ch1-charts` worktree from the integration
   branch (port 4967; brief `ch1-brief.txt` in the coordinator's scratch), gemini-4-neon author, claude-opus
   reviewer in a `ch1-review` worktree; merges before Q3.
6. **UI-refresh** after UI-theme merges (gemini-4-neon author, claude-opus reviewer; a second worker, if the work is
   split by area, is Opus-authored with a Neon review): the Graphite Grid restyle (logger cards with glyph discs,
   framed number cells and extra set rows, the KPI strip, the Today rail and toolbar, the shell and navigation; the
   Today title must not truncate as it does in the mock), the glyphs also in the logger, routines and the add sheet,
   and the Today charts (TD-4).
7. **P2-polish** (paths disjoint from HV and UI): B6a's db follow-ups (a typed meta key, ARCH §5.1, an orphan-key
   sweep, the delete-and-dismissal transaction), ActiveWorkoutBar, the `useCurrentDay` rollover, Card truncation,
   K32/K33, Sheet and Dialog `min-h-0`, K24-shell follow-ups, B6b-1 nit 17, the `searchExercises` barrel re-export,
   B7c's nit, K36, P1-polish's nits, B6b-2's 4 nits, HV-2's 2 minors and 4 nits (`docs/notes/HV-2-review.md`), B8's
   follow-ups (typed attention codes, the training split, the SyncBadge label), a stale-chunk policy
   (`vite:preloadError` offers a reload), the real-iPhone share check, and the batch-5 race in
   `training-share.spec.ts:57` and `training-deload.spec.ts:278` (a `page.goto` interrupted by the app's own
   navigation to `/train` after Finish).
8. **Q phase:** refresh Q1's spec first (bash lines, CPU rules, B8's harness removal, "Q1 two-device workout sync";
   notes in the coordinator's scratch). Q2 after B8 merges (gemini-4-carbon, claude-opus verifier); Q1
   gemini-4-hydrogen with a claude-sonnet reviewer; Q3-0 then Q3-1…4 after UI-refresh, with gemini-4-neon and
   claude-opus auditors; Q4 gemini-4-carbon. Then L1.
9. **Private preview** after Q2: send the relay session the exact steps and the moment (Kavin's own Cloudflare login,
   a separate `castiron-preview` Worker and D1 database); it goes up only after his OK, and so does the real deploy.
10. **Bundle:** integration is 185.01 KB of 200 KB at `1ad27a2` (preload lists 0.08 KB, and the guard allows 1 KB). B8
    at `4ac8ae8` is 186.97 KB (cap 188.51) and HV-1 −0.01. UI-theme may add 1.5 KB to the initial route (about 0.95
    now), UI-glyphs 0.05 KB and TD-4 about 0.6 KB; CH-1 adds nothing.
11. After each merge: status to Elilarasi, update TASKS, STATUS and CHECKPOINTS, remove the task's worktree (or its
    `node_modules`), delete `apps/web/public/data` after fixture changes, keep `df -h /home` above 10 GB free.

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
