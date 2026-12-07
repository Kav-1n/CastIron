# STATUS — resume here

_Last updated: 2026-12-07 22:00 UTC by the server coordinator (Claude Opus 5.5 via Antigravity on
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
- Merged on integration (`Kav1n/feat-fitness-nutrition-app`): everything through B4b and B5a with their polish
  rounds (see TASKS), the hand-off note (`eb62b28`), and the server fixes: K30 skip on Linux WebKit and K34 (the
  crypto worker now recovers from a failed load, and the engine and lifecycle chunks load again after a dropped
  download; `e2e/sync.spec.ts:211` converges in every WebKit run).
- Not merged, snapshots of laptop work pushed as task branches (from `origin/wip/*`, never CI'd): B7c (`591bbba`),
  B5b-1 (`880d422`), B5c (`f47744d`), B5b-2 (`e2b4aaa`). B6a's fix round is committed (`8e453e6`) and waits for
  re-review 1.
- Server worktrees (`/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/`), each `npm ci`'d, with E2E ports:
  `b6a-training` 4985 (reviewer), `b7c-checkin` 4935, `b5b1-scan` 4900, `b5c-ask-ai` 4920, `b5b2-library` 4905;
  the coordinator uses 4925 in the main checkout.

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
- **Estimate given to the user (11:42):** about 30–40 h of agent work, ready to deploy around Tue Dec 8; the three
  additions add about 4–6 h.

## In flight
See `docs/TASKS.md` (status column) and the Orca Run in its header.

## Exact next steps (hand-off note §12)
1. Done: the K30/K34 gate passed and integration is pushed. B6a re-review 1, B5b-1 and B5c are running; the B7c
   review and B5b-2 are dispatched as soon as the load rule allows (no fixed worker cap).
2. **B6a** re-review 1 (claude-opus-5-5 high, brief from `server-handoff/b6a-rereview1-brief.txt`) → merge on PASS
   (own merge commit; `vitest.config.ts`: keep every threshold line with `resolve-union.py`; lint right after) or fix
   round 2 (gemini-4-neon) and re-review 2.
3. **B7c**: `npm run ci` on its branch; failures go to a claude-sonnet follow-up; review gemini-4-neon
   (`reviews/B7c-review.md`); merge.
4. **B5b-1, B5c, B5b-2** re-dispatched to claude-sonnet (resume from the snapshot), reviewers gemini-4-neon; B5b-1
   merges before B5b-2; the second of B5b-1/B5c keeps both sides in nutrition `routes.tsx` and `AddFoodPage.tsx`.
5. After B6a: **B8** (gemini-4-carbon / claude-sonnet; B4b follow-ups in `docs/notes/B4b.md:313-317`), **B6b-1**,
   **B7b** in parallel, then **B6b-2**. Then Q1–Q4 (triage Q1's spec first), optional B9, then L1.
6. After each merge: status to Arasan, remove the task's worktree (or its `node_modules`), delete
   `apps/web/public/data` after fixture changes.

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
