# STATUS — resume here

_Last updated: 2026-12-07 23:35 UTC by the server coordinator (Claude Opus 5.5 via Antigravity on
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
- Merged on integration (`Kav1n/feat-fitness-nutrition-app`, `5afbc45`): everything through B4b and B5a with their
  polish rounds (see TASKS), the hand-off note (`eb62b28`), the server fixes (K30 skip on Linux WebKit; K34: the crypto
  worker recovers from a failed load and the sync chunks load again after a dropped download), and the CPU rules
  (`bb16001`: 2-worker caps, `npm run lint:changed`, incremental typecheck; `5afbc45`: `scripts/heavy.sh` wraps the
  shared queue).
- In flight (details in TASKS): **B7c** fix round 1 done, in its final gate; **B5c** fix round 1 (the review found 2
  major and 3 minor issues in the extractor and the Ask AI screens); **B5b-1** fix round 1 (the review found a blocker:
  the live Open Food Facts search returns brands as an array, so every branded hit was dropped; plus 3 major); **B5b-2**
  built and in review (+2.18 KB bundle approved); **B6a** fix round 2 done, its final CI killed during E2E by the 23:11
  pkill (below), so only E2E is rerunning; **B8, B6b-1, B7b** building, stacked on B6a's branch at `2fc94e0` (started
  early to cut about 5 hours from the critical path; B6a's open issues are inside its logger, not in the parts they
  build on); **K24-shell** fix in its repeat check (re-queued after the pkill); **BND-preload** trimming Vite's
  preload-dependency lists (about 5.15 KB of the initial route).
- Review rule (coordinator, 2026-12-07 22:55 UTC): the shared queue is the bottleneck (8 runs in line at 22:52), so a
  reviewer skips the full CI when the author's final gate ran on the same app code and runs targeted checks instead
  (lint:changed, typecheck, the changed unit tests, one build with check:bundle, the task's specs one file per run).
  The coordinator's full gate after every merge stays.
- Kill rule (coordinator, 2026-12-07 23:27 UTC; AGENTS.md): at 23:11 a worker's `pkill -f "playwright test"` killed
  every Playwright run on the server, including B6a's final CI, the K24-shell repeat check and a NotEnoughNotes check
  (about an hour of queue time). Workers kill only processes they started, never by pattern or port; every running
  worker, the review template and the NotEnoughNotes coordinator have the rule.
- Reporting: Kavin's questions, decision gates and status updates go to `bot:Elilarasi` (since 2026-12-07 22:00 UTC);
  Arasan still sends instructions.
- Server worktrees (`/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/`, all nested in Orca and `npm ci`'d), with E2E
  ports: `b5b1-scan` 4958 (fix round 1; its re-review will use 4959), `b5b2-library` 4905 (its review uses 4962),
  `b5c-ask-ai` 4960 (fix round 1; its re-review will use 4961), `b6a-training` 4945 (fix round 2; re-review 2 will use
  4985), `b7c-checkin` 4935 (fix round 1; its re-review will use 4955), `b6b1-programs` 4930, `b8-settings` 4995,
  `b7b-progress` 4970, `k24-shell-focus` 4957, `bundle-preload` 4956; `server-verify` is not ours to change. The
  coordinator uses 4925 in the main checkout. Free for new work: 4900, 4963–4969; B6b-2 will use 4990.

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
- **Toolchain:** Node 26.14.0 through nvm on the server; every bash session runs the environment line in AGENTS.md. `npm run ci` is the
  merge gate; run lint right after every merge, before committing it. WebKit-only timeouts in specs a task doesn't
  touch (K24): the worker reruns those files once alone with `--workers=1` and reports any that still time out; the
  coordinator reruns WebKit on the merged code before committing the merge.
- **Estimate (sent 2026-12-07 22:04 UTC, msg_2e784b44a61a):** feature-complete Tue Dec 8 16:00 to Wed Dec 9 00:00
  UTC; ready to deploy (Q1–Q4 with fixes, L1, final gate green) Wed Dec 9 08:00–18:00 UTC; deploying needs Kavin's OK
  and the Cloudflare login, which the estimate does not include. Main risk: fix rounds on the critical path (B6a →
  B6b-1 → B6b-2 → Q1 fixes, about 3 h each), then queue waits (30–60 min per gate) and K24 reruns.

## In flight
See `docs/TASKS.md` (status column) and the Orca Run in its header.

## Exact next steps (hand-off note §12; merge gate §9)
1. **B7c** fix round 1 (claude-sonnet-5-5, `ctx_7fb8f7b9b86c`; fixes at `3e2611b`, final gate queued) → re-review by
   gemini-4-neon high (port 4955; BASE `e972327`, the fix commits against `600f622`) → merge (own merge commit, lint
   right after, full gate through `heavy.sh`, K24 reruns alone, push, status to Elilarasi).
2. **B5b-1** fix round 1 (claude-sonnet-5-5, `ctx_674d148cc4f2`, port 4958) done → re-review by gemini-4-neon high (port
   4959; the fix commits against `ce27d0a`; skip-CI rule) → merge. **B5b-2** review (gemini-4-neon high,
   `ctx_3ca065aa7243`, port 4962, BASE `5afbc45`, skip-CI rule) → merge after B5b-1; the merge makes both
   `HistoryState.prefillCustomFood` declarations `unknown` (B5b-1 has `PrefillCustomFood`, and TypeScript rejects two
   types for one merged property, TS2717). Merge order: B6a, B7c, B5b-1 before B5b-2, B5c when ready; the second of
   B5b-1 and B5c keeps both sides in nutrition `routes.tsx` and `AddFoodPage.tsx`.
3. **B5c** fix round 1 (claude-sonnet-5-5, `ctx_14349df2557f`, port 4960) done → re-review by gemini-4-neon high
   (port 4961; the fix commits against `8effd6e`; skip-CI rule) → merge.
4. **B6a** fix round 2: the `npm run e2e` rerun on `260ea76` (heavy queue) completes its final gate, then its note and
   worker_done → re-review 2 by claude-opus-5-5 high (port 4985, BASE `2fc94e0`, fix commits against `bd96b2a`) → merge.
   Then tell B8, B6b-1 and B7b to merge integration and rerun their checks, and tell B7b whether B7c is in (switch the
   card to `useTdee`, delete `adaptiveExpenditure.ts` and its test).
5. **K24-shell** done → merge (fast-forward if integration has not moved; otherwise the full gate), then update K24.
6. When **B6b-1** merges: worktree `b6b2-readiness` (port 4990), nest it in Orca after about 20 s, `npm ci`, brief from
   `mk_f2.py` (eager about 1.0 KB; the deload banner goes through B6b-1's hub sections array), dispatch gemini-4-neon;
   reviewer claude-sonnet. Reviewers: claude-sonnet for B8 and B6b-1, gemini-4-neon for B7b.
7. **Bundle headroom:** integration is 184.09 KB of 200 KB; B6a adds about 5.4 KB, and the open allowances (B5c 0.41,
   B5b-1 1.21, B5b-2 2.18, B7c about 0.7, B8 1.5, B6b-1 1.0, B7b about 3.15, B6b-2 1.0) sum to about 200.6 KB.
   Vite's preload-dependency lists cost about 5.15 KB of the initial route; **BND-preload** (gemini-4-carbon,
   `ctx_3f76a6fe735f`, port 4956) trims them. When it is done: review by claude-sonnet-5-5 high, merge (B8 edits
   `define` in the same `vite.config.ts`), record the new baseline, and tell the workers to remeasure after merging
   integration.
8. **Q phase:** refresh Q1's spec first (bash lines, CPU rules, B8's harness removal, "Q1 two-device workout sync";
   notes in the coordinator's scratch). B6a's db follow-ups (a typed meta key, ARCH §5.1, an orphan-key sweep) go to a
   polish task, not Q1. Q2 after B8 merges (gemini-4-carbon, claude-opus verifier); Q1 gemini-4-hydrogen with a
   claude-sonnet reviewer; Q3-0 then Q3-1…4; Q4 gemini-4-carbon. Then L1, including the licence question to Kavin.
   Deploy only with Kavin's OK and the Cloudflare login.
9. After each merge: status to Elilarasi, update TASKS, STATUS and CHECKPOINTS, remove the task's worktree (or its
   `node_modules`), delete `apps/web/public/data` after fixture changes, keep `df -h /home` above 10 GB free.

## Blockers / needs user (ask only when the work reaches them)
- **Deploy:** needs the user's Cloudflare login, an origin name, and explicit approval (ARCH §15, §19 #14).
- **iPhone HTTPS testing:** mkcert on the LAN vs Tailscale Serve vs a `workers.dev` preview (user decision).
- **Real-iPhone checks** (K4, K5, K19, K30): Open Food Facts from Safari, Argon2id timing, `-apple-system-body` with
  tabular figures, rem container queries with Dynamic Type, the `switch` attribute, VoiceOver, camera focus,
  `OffscreenCanvas` in workers, Web Share with files (also for Ask your AI), dictation punctuation, the dark status bar,
  progress photos saved, compared and deleted in the Home Screen app and still there after a restart.
- **WB-5 support resources and science figures** (K6, K9): verified by the Q3-4 content audit before release.
- **App licence:** the PRD says free and open source, but `package.json` is `UNLICENSED` and there is no LICENSE file.
- **Exercise animations** (asked 20:12, not blocking): our own looping figures per movement type (recommended),
  CC BY-SA drawings for part of the catalog, or keep the muscle map only for now (ADR-0006 §4).
