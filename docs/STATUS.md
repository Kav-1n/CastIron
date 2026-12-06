# STATUS — resume here

_Last updated: 2026-12-06 16:35 EST by the coordinator (Claude Opus 5.5 Max via Antigravity)._

## Current phase
**Phase 3: core data layer (B4a) in review fixes; B2b (exercise `needs`) and U1f (shell follow-ups) building;
the B3b spec is being written. Feature wave F1 starts once B4a and U1f merge.**
- Research (R1–R7), PRD, ARCHITECTURE v1 and ADRs 0001–0007 are done. The ARCH/ADR text amendments (A1x) are still
  to do.
- Merged into `Kav1n/feat-fitness-nutrition-app`: B0 scaffold, C0 contracts, B1b domain math, D1 design system,
  B1c + C1, B1 core schemas and follow-ups, B1c fixes 1–3, B3 sync server, S2 specs, U1 app shell (`3667dcc`),
  B2 data pipeline (`c30a714`), D2 dark-only lavender theme (`6d13007`), S1 specs (`80b4a6f`), the plan-maker
  specs (`d4ca7ff`, `0781019`, `e8bf3b1`) and **B1d gym profiles (`729f6b2`)**. Full CI is green at `6d13007` (1,657
  unit tests, 75 E2E, initial route 123.96 KB gzip of 200); B1d's branch CI was green (1,707 unit, 75 E2E) and lint +
  typecheck pass on `729f6b2`.
- Model policy (user, 13:32): no ChatGPT (Codex) or GitHub Copilot plans. Workers run on the Antigravity account
  (Gemini and Claude); Claude Code on Claude Pro is the only fallback. Reviewers come from the other model family.
- Running (Orca): **B4a fix 1** (`ctx_ca0f7345c7ec`, claude-opus; worktree `b4a-data-layer`; review FIX NEEDED
  `b75dba0`), **B2b** (`ctx_71a7f95a1013`, gemini-carbon; worktree `b2b-apparatus`), **U1f**
  (`ctx_2e1ad570d32f`, gemini-neon; worktree `u1f-shell-followups`, E2E_PORT 4920).
- Running (local, in this worktree, no commits): the B3b spec writer (`715e8c2c`), rewriting B3b and its review
  spec after the Orca restart lost its draft.
- Orca restarted at 16:03 and 16:22: the three Orca workers resumed on their own; the idle B4a reviewer exited and
  was released; the hourly-update cron was recreated.
- Specs ready: A1x, B2b, B4b, B5a, B6a, B5b-1, B5b-2, B5c, B6b-1, B6b-2, B7a1, B7a2, B7b, B7c, B8; Q1–Q4 and L1.
  Ask your AI (ADR-0008, PRD FD-11, B5c and its review spec) is committed.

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
  (ADR-0005; amendments from the B3 reviews pending in A1x). "Sign out and remove data" deletes the database and every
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
- **Toolchain:** Node 26.14.0 LTS user-local. Every PowerShell session runs `. .\scripts\env.ps1`. `npm run ci` is the
  merge gate; run lint right after every merge, before committing it.
- **Estimate given to the user (11:42):** about 30–40 h of agent work, ready to deploy around Tue Dec 8; the three
  additions add about 4–6 h.

## In flight
See `docs/TASKS.md` (status column) and the Orca Run in its header.

## Exact next steps
1. Wait for `worker_done` messages and subagent reports (never poll). Hourly progress update to the user at :42.
2. **B4a fix 1** (`ctx_ca0f7345c7ec`) → check commits, notes and CI → re-review 1 of the fix delta by a new
   gemini-4-carbon-high dispatch (base `b75dba0`, port 4950) → merge `--no-ff` with CI green → lint + typecheck →
   release → **B4b** (claude-opus, reviewer gemini-4-carbon-high).
3. **B2b** → review (claude-opus, `reviews/B2b-review.md`, base `729f6b2`) → fixes → merge → release.
4. **U1f** (`ctx_2e1ad570d32f`) → review (claude-sonnet, `reviews/U1f-review.md`) → fixes → merge → release.
5. **B3b spec** (local writer `715e8c2c`) → coordinator review → commit → dispatch (gemini-4-neon-high, reviewer
   claude-sonnet-5-5-high).
6. **A1x** (gemini-4-carbon-high, verified by Claude) after B4a merges and the Ask-your-AI docs are committed.
7. Feature waves: F1 (B5a, B6a, B7a1, B7a2) after B4a and U1f; then B8, B7c, B5c (after B5a and U1f; check
   B5a's seams first), B5b-1 ∥ B5b-2, B6b-1 → B6b-2 (needs B2b), B7b. Then Q1–Q4, optional B9, then L1.

## Blockers / needs user (ask only when the work reaches them)
- **Deploy:** needs the user's Cloudflare login, an origin name, and explicit approval (ARCH §15, §19 #14).
- **iPhone HTTPS testing:** mkcert on the LAN vs Tailscale Serve vs a `workers.dev` preview (user decision).
- **Real-iPhone checks** (K4, K5, K19): Open Food Facts from Safari, Argon2id timing, `-apple-system-body` with
  tabular figures, rem container queries with Dynamic Type, the `switch` attribute, VoiceOver, camera focus,
  `OffscreenCanvas` in workers, Web Share with files (also for Ask your AI), dictation punctuation, the dark status bar.
- **WB-5 support resources and science figures** (K6, K9): verified by the Q3-4 content audit before release.
- **App licence:** the PRD says free and open source, but `package.json` is `UNLICENSED` and there is no LICENSE file.
