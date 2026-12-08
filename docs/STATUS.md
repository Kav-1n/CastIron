# STATUS — resume here

_Last updated: 2026-12-08 12:25 UTC by the server coordinator (Claude Opus 5.5 via Antigravity on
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
  182.99 KB). **Batch 8** (`98b29d2`, P3 and the CH-1 nits, 09:33–10:42) is not green: every stage passed
  except E2E (1025 passed, 8 failed, all WebKit). Five passed when rerun alone (FD-4, FD-7, FD-9,
  `sync.spec.ts:285` and `:330`), but three now fail every time, also alone, with WebKit's "Importing a module
  script failed" (K36: `smoke.spec.ts:129` and `nutrition-library.spec.ts:341` on desktop WebKit,
  `account-flows.spec.ts:126` on the iPhone). UI-refresh A's `quietLazy` fixes K36, so nothing is pushed until a
  batch after A's merge is green. **Batch 9** (`523ffed`: K42 and Q2; `ci-batch`, port 4925) runs in a heavy
  slot since 11:13; so far it shows K36-family failures on WebKit and AC-4 on Chromium (K52).
- In flight (details in TASKS): **UI-refresh** Part A's re-review 1 (claude-opus, `aca2bcb`, 11:55) found FIX
  NEEDED: the check-in notice's space is held for a fixed 800 ms, so on a slow or busy load the notice lands after
  it (CLS 0.26 at 390 px, 0.14 at 1440 px); the Routines list is 260 px, not 340 px; an unhandled import
  rejection at boot. Fix round 2 runs (gemini-4-neon `ctx_76c737c74df6`, since 11:56), then re-review 2.
  Part B's B8 is in (`99f9e82`, 12:03, on top of A's `ed559cd`: 184.47 KB, 7 set rows above the fold, 0 px
  overflow on the training routes except the muscle map's until UI-muscles merges) and its re-review 2 runs
  (gemini-4-neon `ctx_0de0157ff8d7`, since 12:06). Kavin has the early look (A's and B's contact sheets, sent
  through Elilarasi at 11:17). **Q1** (E2E journeys, gemini-4-hydrogen) runs its second WebKit repeat run in a
  heavy slot since 11:45. **K52** (claude-opus
  `ctx_43711ba06f86`, since 12:18): an account operation holds the sync lock until its changes are final, so no
  other tab syncs during it. The **Q2 follow-up** (gemini-4-carbon `ctx_7851864879bb`, since 12:20): R-1 (K53),
  R-2, R-4 and R-6 from the re-check, and the 0600 sentences in `self-hosting.md`.
  Waiting for Kavin's answer through Elilarasi (after about 12:00 UTC), and
  merged only after it: **UI-glyphs** redraw round 2 (`9333ab2`, re-review 2 15 PASS, 1 WEAK; item 5) and
  **UI-muscles** (`0aa7f4c`, re-review 1 PASS; its sheet sent at 08:30).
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
  use: `k37-sw-offline` 4958 (on `Kav1n/l1-checklist`, merged), `ui-directions` 4966 (on
  `Kav1n/l1-checklist-verify`, merged; shown in Orca as "UI theme (was UI directions)") and `ui-theme-review` 4969,
  `ui-muscles` 4965 and `ui-muscles-review` 4956, `ch1-charts` 4990 (now on `Kav1n/k52-multitab-signout`, shown
  in Orca as "K52 multi-tab sign-out") and `ch1-review` 4945 (now on `Kav1n/ui-refresh-a-review`, shown in Orca
  as "UI-refresh A review"),
  `ui-glyphs` 4968 and `ui-glyphs-review` 4961, `q2-security` 4962 (now on `Kav1n/q2-followup`), `p2b-polish` 4964 (now
  on `Kav1n/ui-refresh-b-review`, shown in Orca as "UI-refresh B review") and `p2b-review` 4985 (on
  `Kav1n/k42-signout-abort`, merged; shown as "K42 sign-out abort"), `q1-journeys` 4963, `ui-refresh-spec` 4930,
  `ui-refresh-a` 4970 and `ui-refresh-b` 4959. `ci-batch` (4925) and `ci-batch-b` (4957) are the coordinator's
  batch-CI worktrees, detached at the commit under test (`ci-batch.sh` v3.1 takes the worktree and port from
  `CI_BATCH_WT` and `CI_BATCH_PORT`). Kavin's clean-up permission (2026-12-08 06:26 UTC) was one-off (Elilarasi,
  11:35 UTC): 26 worktrees were cleaned at 06:31 (3.5 GB); `p2b-review`, `k37-sw-offline` and `ui-directions` were
  also cleaned at 11:31 (1.7 GB) before that was clear, and Kavin was told. Delete nothing more, not even regenerable
  output in merged worktrees, without his OK through Elilarasi (she asks him at 15 GB free); below 10 GB free, new
  work pauses. Reuse finished worktrees for new tasks. Free ports: 4900, 4967 and 4995.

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
1. **Batch 9** (`523ffed`, `ci-batch`, port 4925) runs since 11:13. Expect the three K36 failures until
   UI-refresh A merges; copy the error contexts, rerun every other failure alone and check the "passed" lines.
   The first green batch after A's merge is pushed and recorded as the last green batch (now `be3df69`). The
   batch's flag is removed during each code merge and its post-merge checks.
2. **UI-refresh B:** B8 is in (`Kav1n/ui-refresh-b` at `99f9e82`; claude-opus `ctx_e02a2d1b28db`, `ui-refresh-b`,
   port 4959): it merged the integration branch (`dc0ab2d`) and A's `ed559cd`, then `PageHeader` on six training
   pages (the logger keeps its own header to keep the seventh row), A's caps tokens, HistoryPage on `Card`, the
   FinishSummarySheet workaround removed, the Routines list at 340 px, forced-colours axe on Chromium only, the
   volume preview's wrap at 200% text; 7 rows above the fold, 0 px overflow on the 7 training routes at 320 and
   390 px with 200% text except the current muscle map's (56 px and 21 px on routine and program detail, gone
   once UI-muscles merges), 184.47 KB, every B screenshot retaken. Re-review 2 runs (gemini-4-neon
   `ctx_0de0157ff8d7`, `p2b-polish`, port 4964, since 12:06). After A's re-review 2, B merges A's new tip. B5's
   library and detail and B6 wait for UI-glyphs and UI-muscles.
3. **K42** is merged (`49fc646`; `e2e/signout-inflight.spec.ts` fails 9/9 with the fix reverted). Batch 9
   found **K52** (AC-4: another tab syncs during the sign-out and gets a 401): claude-opus `ctx_43711ba06f86`
   (`ch1-charts`, port 4990) fixes it with a two-tab test; then a review and the merge. Until then AC-4 counts
   in a batch only when it passes alone.
   `sync.spec.ts:330` (two devices converge, iphone-webkit) stays flaky under load, also before K42
   (K44): rerun it alone in each batch. **L1** part 1 and the L1 checklist are merged; L1 part 2 (README and the
   guide) comes after the Q phase.
4. **UI-refresh A:** fix round 2 (gemini-4-neon `ctx_76c737c74df6`, `ui-refresh-a`, port 4970, since 11:56):
   the hinted card chunks preloaded at boot, the notice's space held until the card settles (with a safety
   timeout), a CLS guard on a throttled CPU with a break-and-revert proof, the literal 260 px list class when no
   `listWidth` is given (B8 passes 340 px) and a handler for the boot import; at most 184.55 KB (+0.09 KB for the
   settle-based reserve, allowed at 12:13). Then re-review 2
   (claude-opus `ctx_58481de271d5`, `ch1-review`, port 4945). PASS and Kavin's OK on the final pictures → merge
   A plus only the review note, the post-merge checks, then batch 10; FIX NEEDED → the author. Kavin has had the
   early look since 11:17 (A's fix-round and B's contact sheets); his comments go to the authors.
5. **UI-glyphs:** Kavin's answer comes through Elilarasi (its item 5) after about 12:00 UTC. Merge as is → merge
   `Kav1n/ui-glyphs` (`9333ab2`) plus the review note (`fbbf378`), then tell UI-refresh A (A9) and B (B5, B6).
   A quick fix or a redraw → the author (`ctx_7b8a7495a251`), then the reviewer (`ctx_30c173e708c0`).
6. **UI-muscles** (`Kav1n/ui-muscles` at `0aa7f4c`; re-review 1 PASS, note `66b82f7`): Kavin's answer comes
   through Elilarasi after about 12:00 UTC. OK → merge the branch plus only the review note, then tell UI-refresh
   B (B5, B8, and to stop hiding the muscle map in its 200% text test). Changes → the author
   (`ctx_8db9b5d0227e`, `ui-muscles`, port 4965), then the claude-opus reviewer (`ctx_b8b00721f0a1`).
7. **Q2** and its fix round are merged (`bfa5145`, note `a6c50bf`; the fix `7fc33d7`, 12:12, after the re-check
   PASS, note `359136c`): K45–K50 are fixed. The re-check left 1 low and 6 info findings, none blocking. The
   **Q2 follow-up** (gemini-4-carbon `ctx_7851864879bb`, `q2-security`, port 4962, since 12:20) takes R-1 (K53:
   the Node server warns instead of stopping when it cannot set the database file to 0600), R-2, R-4 and R-6,
   and the 0600 sentences for `self-hosting.md`; the coordinator reviews and merges it. R-3 (`/body` at 200%
   text) goes to UI-refresh A. The private-preview steps go to Elilarasi at a batch-tested commit that contains
   `ba1c693` and the L1 checklist (`f2b22cd`), so after A's merge and a green batch (Kavin's own Cloudflare
   login, a separate `castiron-preview` Worker and D1 database); act only after his OK.
8. **Q phase:** Q1 (gemini-4-hydrogen `ctx_fb24664c38c5`, `q1-journeys`, port 4963): its second WebKit repeat
   run (since 11:45), then a claude-sonnet review; whichever of Q1 and UI-refresh A merges second removes the Q1-BUG-1
   `test.fixme`. Q3-0 then Q3-1…4 after UI-refresh, with gemini-4-neon and claude-opus auditors (K40 and K41 are
   theirs); Q4 gemini-4-carbon. Then L1 part 2 (README and the guide).
9. **Bundle:** integration is 182.99 KB of 200 KB at `359136c` (the Q2 fix added +0.00). UI-refresh A may reach
   184.55 KB (TD-4, the K36 helper, `PageHeader` in shell-shared and the settle-based notice reserve); B8 at
   most 184.70 KB once it has A's new tip; UI-glyphs and UI-muscles +0.00 on the initial route (lazy chunks);
   K52 and the Q2 follow-up at most +0.10 KB.
10. After each merge: status to Elilarasi, update TASKS, STATUS and CHECKPOINTS, delete `apps/web/public/data`
    after fixture changes, keep `df -h /home` above 10 GB free; free disk space only with Kavin's OK (ask Elilarasi
    at 15 GB free) and reuse finished worktrees for new tasks.

## Blockers / needs user (ask only when the work reaches them)
- **Private preview and deploy:** decided (`castiron.<his-account>.workers.dev`, iPhone testing on a private preview
  first), but each needs Kavin's explicit OK at the time and his own Cloudflare login (ARCH §15, §19 #14). The preview
  steps go to him once Q2's checklist is in `deploy-cloudflare.md` §4, at a batch-tested commit.
- **Real-iPhone checks** (K4, K5, K19, K30): Open Food Facts from Safari, Argon2id timing, `-apple-system-body` with
  tabular figures, rem container queries with Dynamic Type, the `switch` attribute, VoiceOver, camera focus,
  `OffscreenCanvas` in workers, Web Share with files (also for Ask your AI and the workout share card, from the Home
  Screen app), dictation punctuation, the status bar in light and dark, progress photos saved, compared and deleted in
  the Home Screen app and still there after a restart.
- **WB-5 support resources and science figures** (K6, K9): verified by the Q3-4 content audit before release.
