# STATUS — resume here

_Last updated: 2026-12-08 04:15 UTC by the server coordinator (Claude Opus 5.5 via Antigravity on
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
- Pushed: origin `Kav1n/feat-fitness-nutrition-app` is at `9b93ccc` (2026-12-08 03:03 UTC): everything through
  B6b-1 (`4fd5201`: BND-preload, the sync-test fix `1ef93d7` and B6b-1) plus docs. Batch 4's CI (ticket 56, 02:25–03:02
  UTC) passed with one WebKit load flake that passes alone (desktop-webkit `nutrition-edit.spec.ts:56`, K24).
- Merged in the main checkout, not pushed until batch 5 is green: **B7b** (`f7f9b25`; re-review 2 PASS, note
  `1c8e8f0`), **P1-polish** (`17c08bc`; review PASS, note `31cc763`), **B6b-2** (`c69cd68`; re-review 1 PASS, note
  `249c032`), the **AGPL-3.0-only licence** (`01b61ac`), the Hevy shortlist (`d65b64a`, docs only) and the specs for
  HV-1, HV-2, UI-glyphs and UI-theme with their PRD and ADR changes (`1f4c559`, `6521625`). Integration builds to
  185.01 KB gzip. Batch 5 (ticket 70, worktree `ci-batch`) tests `d65b64a` since 03:33 UTC.
- In flight (details in TASKS): **B8** re-review 2 (fix round 2 at `76c311e`: a failed lazy chunk no longer takes down
  the app, no Today header shift, the licence line on About; 186.84 KB, cap 188.51); **HV-2** review (built at
  `d5d0c59`, +0.00 KB); **HV-1** (Kavin's other two pre-deploy Hevy picks); **UI-glyphs** (movement-pattern glyphs drawn
  for the app); **UI-theme** phase A (light and dark tokens, the theme mechanism, Figtree).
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
  licence, deploy and iPhone-testing questions and picked the look and the Hevy features on 2026-12-08 (Decided).
- Server worktrees (`/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/`, all nested in Orca), with E2E ports in use:
  `b8-settings` 4995 and `b8-review` 4959 (B8), `hv1-repeat-times` 4965, `hv2-rest-estimate` 4967 and `hv2-review` 4969
  (HV-2), `ui-glyphs` 4968, and `ui-directions` 4966 (now on branch `Kav1n/ui-theme`, shown in Orca as "UI theme (was
  UI directions)"); `ci-batch` (4925) and `ci-batch-b` (4957) are the coordinator's batch-CI worktrees, detached at the
  commit under test (`ci-batch.sh` v3.1 takes the worktree and port from `CI_BATCH_WT` and `CI_BATCH_PORT`). Merged and
  idle, with their `node_modules` removed: `b6b1-programs`, `b6b1-review`, `bundle-preload`, `bnd-review`,
  `b7b-progress`, `b7b-review`, `p1-polish`, `p1-review`, `b6b2-readiness`, `b6b2-review`, `hevy-features` and the
  batch-2 worktrees; `server-verify` is not ours to change. Free ports: 4900, 4930, 4945, 4956, 4958, 4961–4964, 4970,
  4985 and 4990.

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
- **Estimate (sent 2026-12-08 03:50 UTC, msg_629971349faa and msg_766b2d45297b):** B8 merges about 05:30–06:30 UTC,
  HV-1 and HV-2 about 09:00–10:00, the restyle runs from about 11:00, and the app is ready to deploy (Q1–Q4 with
  fixes, L1, final gate green) about Wed Dec 9 06:00–16:00 UTC. The private preview steps go to Kavin after Q2 (Tue
  Dec 8 evening UTC). Deploying needs Kavin's OK and his Cloudflare login, which the estimate does not include.

## In flight
See `docs/TASKS.md` (status column) and the Orca Run in its header.

## Exact next steps (hand-off note §12; merge gate §9)
1. **Batch 5** (ticket 70, `d65b64a`): green (a failure that passes when rerun alone with `--workers=1` counts as a
   load flake) → push `d65b64a` plus the docs-only commits after it, record it as the last green batch in the
   coordinator's scratch (`ci-batch.sh` v3.1 skips a batch when nothing outside docs changed since), then status to
   Elilarasi. Red → rerun alone, or dispatch a fix. Batch 6 runs after the B8 merge. To cancel a batch, stop its task,
   then kill its leftover processes by PID after checking that their cwd is the batch worktree.
2. **B8** re-review 2 (claude-sonnet-5-5 `ctx_6f500c9c0dff`). On PASS: `git merge --no-ff --cleanup=strip` of
   `Kav1n/b8-review` (its merge of `01b61ac` already settled `vitest.config.ts`), `npm ci` (B8 adds `fflate`),
   `LINT_BASE=HEAD~1 npm run lint:changed`, typecheck, build and check:bundle (about 186.8 KB). Then tell HV-1, HV-2,
   UI-glyphs and UI-theme to merge the integration branch, hand off UI-theme phase B (the Appearance setting in B8's
   settings and Figtree's licence entries), dispatch Q2 and P2-polish, and refresh Q1's spec.
3. **HV-1, HV-2, UI-glyphs and UI-theme:** on worker_done, a cross-family review with targeted checks
   (claude-sonnet-5-5 for HV-1, HV-2 and UI-theme; gemini-4-neon for UI-glyphs, with its contact sheet), fix rounds,
   then each merges as its own `--no-ff --cleanup=strip` commit with lint:changed, typecheck, build and check:bundle
   right after. Check `git merge-tree` between HV-1 and HV-2 before the second one merges. UI-theme merges after B8,
   HV-1 and HV-2.
4. **UI-refresh** after UI-theme merges: the Graphite Grid restyle (logger cards with glyph discs, framed number cells
   and extra set rows, the KPI strip, the Today rail and toolbar, the shell and navigation; the Today title must not
   truncate as it does in the mock), with the glyphs also in the logger, routines and the add sheet; possibly two
   workers split by area.
5. **P2-polish** (paths disjoint from HV and UI): B6a's db follow-ups (a typed meta key, ARCH §5.1, an orphan-key
   sweep, the delete-and-dismissal transaction), ActiveWorkoutBar, the `useCurrentDay` rollover, Card truncation,
   K32/K33, Sheet and Dialog `min-h-0`, K24-shell follow-ups, B6b-1 nit 17, the `searchExercises` barrel re-export,
   B7c's nit, K36, P1-polish's nits, B6b-2's 4 nits, B8's follow-ups (typed attention codes, the training split), a
   stale-chunk policy (`vite:preloadError` offers a reload) and the real-iPhone share check.
6. **Q phase:** refresh Q1's spec first (bash lines, CPU rules, B8's harness removal, "Q1 two-device workout sync";
   notes in the coordinator's scratch). Q2 after B8 merges (gemini-4-carbon, claude-opus verifier); Q1
   gemini-4-hydrogen with a claude-sonnet reviewer; Q3-0 then Q3-1…4 after UI-refresh; Q4 gemini-4-carbon. Then L1.
7. **Private preview** after Q2: send the relay session the exact steps and the moment (Kavin's own Cloudflare login, a
   separate `castiron-preview` Worker and D1 database); it goes up only after his OK, and so does the real deploy.
8. **Bundle:** integration is 185.01 KB of 200 KB at `c69cd68` (B7b 184.95, P1-polish 184.94, B6b-2 185.01; preload
   lists 0.08 KB, and the guard allows 1 KB). B8 at `76c311e` is 186.84 KB (cap 188.51), HV-2 adds 0.00. UI-theme may
   add 1.5 KB to the initial route and UI-glyphs 0.05 KB.
9. After each merge: status to Elilarasi, update TASKS, STATUS and CHECKPOINTS, remove the task's worktree (or its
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
