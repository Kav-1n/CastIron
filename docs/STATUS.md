# STATUS — resume here

_Last updated: 2026-12-08 02:29 UTC by the server coordinator (Claude Opus 5.5 via Antigravity on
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
- Merged on integration (`Kav1n/feat-fitness-nutrition-app`, pushed at `0ab3632` on 2026-12-08 01:46 UTC): everything
  through B4b and B5a with their polish rounds (see TASKS), the hand-off note (`eb62b28`), the server fixes (K30 skip on
  Linux WebKit; K34: the crypto worker recovers from a failed load and the sync chunks load again after a dropped
  download), the CPU rules (`bb16001`, `5afbc45`), and batch 2: **B7c** (`b45c2ad`), **B6a** with fix round 3
  (`4e4b9e3`, `a9a713f`), **B5b-2** (`8191f5a`), **B5b-1** (`075c3cc`), **K24-shell** (`ed948f1`), **B5c** (`bb8cd80`)
  and the coordinator's test-timeout fix (`38a89a3`: async queries 5 s, web tests 20 s).
- Merged in the main checkout, not pushed until a batch CI is green: **BND-preload** (`8d9123e`, review PASS; the
  initial route drops from 193.88 to 183.29 KB gzip), the coordinator's sync-test fix (`1ef93d7`) and **B6b-1**
  (`4fd5201`, re-review 2 PASS; lint:changed, typecheck and build clean; 183.55 KB). Batch 2's CI (ticket 44,
  00:57–01:43 UTC on `f5a09b7`) passed every stage except E2E, where 2 of 774 tests failed under load and passed when
  rerun alone: desktop-chromium `sync.spec.ts:213` (device B's boot catalog check fetched `/data/manifest.json` after
  the test went offline, and the test allowed only `/api/` and `/assets/*.js`; `1ef93d7` adds `/data/`) and
  desktop-webkit `checkin-flow.spec.ts:159` (K36). Batch 3 had started on `0ab3632`, the same code, and was cancelled;
  batch 4 (ticket 56, worktree `ci-batch`) runs on `4fd5201` since 02:25 UTC.
- In flight (details in TASKS): **B8**'s review (note `cb024a4`) says FIX NEEDED (2 major: +6.12 KB on the initial route
  against a 1.5 KB cap, and `app/pwa.test.ts` lost 6 of its 9 tests), and fix round 1 runs (`ctx_97985e6f4eb8`; its
  gate, ticket 57, is cancelled). **B6b-2**'s review (note `7b287ad`) says FIX NEEDED (2 major: the readiness prompt is
  skipped on five start paths, and the deload banner comes back the day after a deload); its gate (ticket 52, on
  `5dc4515`) passed, fix round 1 is committed (`8ef408f`), and it is merging B6b-1's fix round 2. **B7b**'s re-review 1
  (note `76b28eb`) says FIX NEEDED (2 minor: an Undo on an older freshness-reset toast wipes a later reset of another
  muscle, and a table test fails under parallel load; 1 nit), and fix round 2 runs (`ctx_9c8a133fd411`). **P1-polish**
  (10 recorded follow-ups in nutrition, check-in, the text parser and the bundle guard) builds (`ctx_fab5bde48339`).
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
  Arasan still sends instructions. Elilarasi did not answer the three decisions asked at 02:21 UTC (licence, deploy,
  iPhone testing), so they went to the coordinator's owner (Arasan, 02:24), who put them on Kavin's item 5 (due Wed Dec
  9 08:00 UTC) and replies with his answers.
- Server worktrees (`/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/`, all nested in Orca and `npm ci`'d), with E2E
  ports in use: `b6b2-readiness` 4990, `b8-settings` 4995, `b7b-progress` 4970, `p1-polish` 4963, and the reviewers'
  `b7b-review` 4958, `b8-review` 4959 and `b6b2-review` 4962; `b6b1-programs` (4930), `b6b1-review` (4945),
  `bundle-preload` (4956) and `bnd-review` (4961) are merged and idle; `b6a-training`, `b7c-checkin`, `b5b2-library`,
  `b5b1-scan`, `b5c-ask-ai` and `k24-shell-focus` are merged and pushed, with their `node_modules` removed; `ci-batch`
  (port 4925) and `ci-batch-b` (port 4957) are the coordinator's batch-CI worktrees, detached at the commit under test
  (`ci-batch.sh` v3.1 takes the worktree and port from `CI_BATCH_WT` and `CI_BATCH_PORT`); `server-verify` is not ours
  to change. Free for new work: 4900, 4964–4969, 4985.

## Decided so far (details in the ADRs, PRD and `docs/CHECKPOINTS.md`)
- **Product:** Castiron, a free, private, offline-first strength-training + nutrition app.
- **Platforms:** iOS + desktop only. Android is out of scope (user, 2026-12-06).
- **Delivery:** an installable PWA (iOS 18.4+ Home Screen, desktop Chromium/Safari) built with React 19, TypeScript,
  Vite 8 and Tailwind 4 (ADR-0001, ADR-0002).
- **Look:** dark-only with a lavender accent (user, 2026-12-06). Increased contrast and forced colours stay; there is
  no theme setting.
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
- **Estimate (sent 2026-12-07 22:04 UTC, msg_2e784b44a61a):** feature-complete Tue Dec 8 16:00 to Wed Dec 9 00:00
  UTC; ready to deploy (Q1–Q4 with fixes, L1, final gate green) Wed Dec 9 08:00–18:00 UTC; deploying needs Kavin's OK
  and the Cloudflare login, which the estimate does not include. Main risk: fix rounds on the critical path (B6a →
  B6b-1 → B6b-2 → Q1 fixes, about 3 h each), then queue waits (30–60 min per gate) and K24 reruns.

## In flight
See `docs/TASKS.md` (status column) and the Orca Run in its header.

## Exact next steps (hand-off note §12; merge gate §9)
1. **Batch merges:** each branch that passes merges in the main checkout as its own `git merge --no-ff --cleanup=strip`
   commit, with `LINT_BASE=HEAD~1 npm run lint:changed` and `npm run typecheck` right after. Batch 2 is pushed
   (`0ab3632`). In, not pushed: BND-preload (`8d9123e`), `1ef93d7` and B6b-1 (`4fd5201`). Batch 4's CI (ticket 56,
   worktree `ci-batch`, E2E_PORT 4925) runs `ci-batch.sh` v3.1 on `4fd5201` since 02:25 UTC (a batch tests the HEAD of
   the moment its slot comes); it skips when nothing outside the docs changed since the last green batch (recorded in
   the coordinator's scratch, now `f5a09b7`). A failure that passes when rerun alone with `--workers=1` counts as a load
   flake; push only the tested commit plus docs, then status to Elilarasi. To cancel a batch, stop its task, then kill
   its leftover processes by PID after checking that their cwd is the batch worktree (at 01:47 stopping the task alone
   left `ci-batch.sh` and Vitest running). Next in: B7b after fix round 2 and re-review 2 (`git merge-tree` onto
   `4fd5201` is clean); B6b-2 after fix round 1 and re-review 1; B8 after fix round 1 and re-review 1 (it adds `fflate`:
   `npm ci` in the main checkout, and the batch script runs it when the lockfile changes; its own gate was cancelled, so
   its batch should carry few other merges, and that batch's coverage stage checks the settings and account thresholds);
   P1-polish after its review (claude-sonnet).
2. **B6a** is merged with fix round 3 (`a9a713f`; the coordinator reviewed its diff). The delete-and-dismissal
   transaction goes with B6a's db/ follow-ups in the polish task.
3. **B5c** is merged (`bb8cd80`; re-review 2 PASS, note `25098cd`, 1 nit for the polish task: bound `TOTAL_FIRST_WORD`'s
   outer repeat in `core/text/assistant-reply.ts`). The merge kept every side in nutrition `routes.tsx` (`[addRoute,
   scanRoute, askAiRoute]`) and `add/MultiAddPanel.tsx`.
4. **B5b-1** and **B5b-2** are merged (`075c3cc`, `8191f5a`; both re-reviews PASS). The B5b-1 merge resolved the one
   conflict, the serving picker's banner in `add/AddFoodPage.tsx`: an Open Food Facts result shows B5b-1's check-label
   banner with the ODbL line, and any other non-custom food B5b-2's `CheckLabelBanner` when its label looks implausible;
   it also typed `HistoryState.prefillCustomFood` `unknown` in `scan/prefill.ts` (TS2717), and B5b-2's
   `library/foods/prefill.ts` validates the shape B5b-1's `prefillOf` writes. B5b-1's 3 nits go to the polish task.
5. **B7c** is merged (`b45c2ad`); its nit (the palette's Accept and Keep say "still loading" when loading failed)
   goes to the polish task.
6. **K24-shell** is merged (`ed948f1`; the coordinator reviewed the root cause and the diff). Both WebKit failures were
   app bugs: Escape pressed before the palette's search input took focus landed on `<main>` and was dropped, and the
   two-frame focus restore ran late under load and pulled focus back to the previous opener. `ui/focusRestore.ts` (used
   by every modal through `ui/Dialog.tsx`) now restores at once and retries on DOM changes for at most 1 s; its CI
   passed every E2E test with no rerun. After the push, workers no longer treat `shell.spec.ts:92` and `:133` as known
   failures.
7. **B6b-1 and B6b-2** (critical path). **B6b-1** is merged (`4fd5201`): re-review 2 (claude-sonnet-5-5 high
   `ctx_a7605335e068`, note `7a1c1e6`) PASS, issues 13–16 fixed. Fix round 2 (`c1bc18c`) added an atomic guard against a
   double finish (the probe shows one advance, 60 to 65 at stage 0), the advance on Finish other, and the error copy in
   `PROGRAM_COPY`. Nit 17 goes to the polish task: Finish other has no catch around the finish write, and its tests skip
   the sets-used, already-completed and failure cases. **B6b-2** (gemini-4-neon `ctx_ea9dac283820`, worktree
   `b6b2-readiness`, port 4990): review (claude-sonnet-5-5 high `ctx_bc7cfee86c9f`, note `7b287ad`) FIX NEEDED, 0
   blocker, 2 major, 2 minor, 4 nit. The readiness prompt is skipped on five start paths when the setting is on (the
   routines list, routine detail, the Train hub, History and the quick action), and the deload banner returns the next
   day because its fatigue window still counts the pre-deload and deload workouts; the minors are Update routine
   template offered after a deload workout and the Today rollover (polish). Its gate (ticket 52 on `5dc4515`) passed
   every stage. Fix round 1 (brief `b6b2-fix-round1.txt`, committed `8ef408f`): one shared readiness-start hook, the
   deload fatigue window, no template update after a deload, at most +0.3 KB over the post-merge build; then it merges
   B6b-1's fix round 2 (`c1bc18c`; conflicts in `WorkoutLoggerPage.tsx` and two routine pages, keep both sides), and
   re-review 1 runs in `b6b2-review` (issues 1–8 plus the merge). Then it merges into integration, which already has
   B6b-1.
8. **Bundle:** integration is 183.55 KB of 200 KB at `4fd5201` (BND-preload 183.29, B6b-1 +0.26; preload lists 0.08 KB,
   and the guard allows 1 KB). B8's reviewer measured B8 at +6.12 KB like for like (183.26 to 189.38 KB: SyncBadge 2.18,
   though only the desktop sidebar renders it; a 1.14 KB `training-*.js` chunk, 0.49 of it avoidable, because the lazy
   CSV import takes `searchExercises` from `@/features/training`; lucide icon chunks about 1.7; the shared Button chunk
   +1.68). Its fix round 1 must put SyncBadge behind a lazy host and aims at 187.05 KB (B8 at most +3.5) without
   changing Vite's chunking, `training/index.ts` or ui/; above that the coordinator decides a waiver. Measured on the
   old base (193.88 KB, preload lists included): B7b 197.22 after its fix round 1 (+3.34), B6b-2 194.96 (+0.06 over
   B6b-1). With every build task merged the total should be about 190 KB.
9. **Q phase:** refresh Q1's spec first (bash lines, CPU rules, B8's harness removal, "Q1 two-device workout sync";
   notes in the coordinator's scratch). B6a's db follow-ups (a typed meta key, ARCH §5.1, an orphan-key sweep) go to a
   polish task, not Q1. Q2 after B8 merges (gemini-4-carbon, claude-opus verifier); Q1 gemini-4-hydrogen with a
   claude-sonnet reviewer; Q3-0 then Q3-1…4; Q4 gemini-4-carbon. Then L1, with Kavin's licence answer (asked 02:21 UTC;
   item 5). Deploy only with Kavin's OK and the Cloudflare login.
10. After each merge: status to Elilarasi, update TASKS, STATUS and CHECKPOINTS, remove the task's worktree (or its
    `node_modules`), delete `apps/web/public/data` after fixture changes, keep `df -h /home` above 10 GB free.

## Blockers / needs user (ask only when the work reaches them)
- **Deploy:** needs the user's Cloudflare login, an origin name, and explicit approval (ARCH §15, §19 #14). Asked
  2026-12-08 02:21 UTC; on Kavin's item 5, due Wed Dec 9 08:00 UTC.
- **iPhone HTTPS testing:** a private `workers.dev` preview (recommended; it needs the same login and OK as the deploy)
  or Tailscale Serve; mkcert on a LAN does not fit a cloud VM. Asked 02:21 UTC (item 5).
- **Real-iPhone checks** (K4, K5, K19, K30): Open Food Facts from Safari, Argon2id timing, `-apple-system-body` with
  tabular figures, rem container queries with Dynamic Type, the `switch` attribute, VoiceOver, camera focus,
  `OffscreenCanvas` in workers, Web Share with files (also for Ask your AI), dictation punctuation, the dark status bar,
  progress photos saved, compared and deleted in the Home Screen app and still there after a restart.
- **WB-5 support resources and science figures** (K6, K9): verified by the Q3-4 content audit before release.
- **App licence:** the PRD says free and open source, but `package.json` is `UNLICENSED` and there is no LICENSE file.
  Asked 02:21 UTC (recommended AGPL-3.0; or MIT, Apache-2.0, or private for now; item 5). No LICENSE file until he
  answers.
- **Exercise animations** (asked 20:12, not blocking): our own looping figures per movement type (recommended),
  CC BY-SA drawings for part of the catalog, or keep the muscle map only for now (ADR-0006 §4).
