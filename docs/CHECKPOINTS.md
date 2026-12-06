# CHECKPOINTS — append-only log

Newest last. One entry per milestone: what changed, where, and verification.

## 2026-12-06 02:50 EST — Phase 0 complete
- Repo was empty (initial commit only), branch `Kav1n/feat-fitness-nutrition-app`, no remote.
- Installed Node.js 26.14.0 LTS user-locally (SHA-256 verified against nodejs.org SHASUMS256.txt); npm 11.21.3.
- Created AGENTS.md (+ CLAUDE.md import), scripts/env.ps1, .gitignore, docs/{STATUS,TASKS,CHECKPOINTS,
  MODEL_ROUTING,KNOWN_ISSUES}.md, research task specs R1–R7 in docs/task-specs/.
- User clarified: iOS + desktop only, no Android.
- Quotas at start: Antigravity (purdue) fresh; Claude Code session exhausted until 03:00; Codex session 68%.

## 2026-12-06 03:02 EST — Research wave 1 running; R2 done
- Orca Run `run_2b3b26c74f4e`; R1/R2/R4/R6 dispatched 02:50 (see TASKS.md), R7 dispatched 03:00 after R2 finished.
- R2 MyFitnessPal deep-dive committed (docs/research/myfitnesspal.md).
- AGENTS.md: the line "Never scrape sites that forbid it…" was removed at 02:51 by someone outside the agent
  system (transcripts of all workers checked: no edits). Treated as an owner edit and kept; licence/safety rules
  remain in AGENTS.md.

## 2026-12-06 03:08 EST — R1 + R6 done; wave 2 fully dispatched
- R1 Caliber deep-dive (docs/research/caliber.md) and R6 sync/backend/auth/privacy (docs/research/sync-backend.md)
  reviewed and committed with their notes. R6 confirms: Dexie + custom seq-cursor/CAS/per-field-HLC sync, Hono on
  one free Cloudflare Worker + D1 (Node + SQLite + Litestream for self-host), username + password with client-side
  Argon2id, recovery kit, E2E (AES-256-GCM DEK) on by default.
- R3 dispatched 03:05 (`ctx_aa3295515fc4`), R5 dispatched 03:06 (`ctx_d55bfe37f1b8`). Running: R3, R4, R5, R7.
- Quotas 03:06: Antigravity buckets 0% used; Claude Code session 7% (resets 08:00), weekly 28%; Codex session 68%.

## 2026-12-06 03:20 EST — Phase 1 research complete
- R3 competitors, R4 platform, R7 data/libs committed in 7a03b7d; R5 science (docs/research/science.md + notes/R5.md)
  reviewed and committed now. All seven research docs are done.
- Coordinator verified `workers.dev` is on the Public Suffix List, so `__Host-` cookies work there and a custom
  domain is **not** required (R6 overstated this).
- Product decisions taken on R5 open questions: heuristic thresholds approved for v1 (labelled estimates, K7); no age
  normalization in v1; users 13+, no deficit targets under 18; "neither" sex averages constants; static-mode default
  "PAL includes exercise" (no eat-back); no telemetry; freshness model ships labelled as an estimate.
- Working product name: **Castiron** ("Plates" rejected: an existing iOS app "PLATES – Gym & Calorie Tracker"
  does the same thing; "Kettle" is also taken).
- ADR-0003 written; ADRs 0001/0002/0004/0005/0006 in progress.

## 2026-12-06 04:40 EST — Phase 2 docs done; B0 merged
- ADRs 0001–0006 committed (`71067a4`). The PRD (Castiron v1.0 MVP stories) committed (`4bb8e3d`).
- ARCHITECTURE v1 (§1–19) and ADR-0007 (sync refinements: one HLC per device, causal stamps, tombstones keep fields)
  committed (`0778d72`).
- The B0 scaffold (claude-sonnet-5-5-high, `ctx_f9fa72dec6c9`) was reviewed and merged with `--no-ff` (`423042f`):
  - an npm-workspaces monorepo: core, server (Hono with node:sqlite and D1 adapters), web (Vite PWA shell), tools/data;
  - `npm run ci` is green with 60 unit and 27 E2E tests on Chromium plus both WebKit projects;
  - TypeScript is pinned to 6.0.3 because typescript-eslint doesn't support 7.

## 2026-12-06 05:20 EST — C0 done; wave-1 specs written
- C0 `packages/core/src/schema/common.ts` (the ARCH §4.8 shared types) committed (`7797754`):
  - 208 tests;
  - coverage 98.8 % statements, 95.7 % branches;
  - gate green.
- Wave-1 specs written in `docs/task-specs/`: A1v (architecture review), D1 (design), B1 (schemas + sync primitives),
  B1b (domain math), B2 (data pipeline), B3 (server).
- Quotas 05:15:
  - Antigravity (purdue) all buckets 0 %;
  - Codex session 0 %, weekly 50 %;
  - Claude Code session 18 %, weekly 30 %.
