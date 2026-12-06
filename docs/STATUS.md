# STATUS — resume here

_Last updated: 2026-12-06 12:30 EST by the coordinator (Claude Opus 5.5 Max via Antigravity)._

## Current phase
**Phase 3, build wave 2 (B4a, B2 fix 3, D2) plus specs for three user-requested additions.**
- Research (R1–R7), PRD, ARCHITECTURE v1 and ADRs 0001–0007 are done. The ARCH/ADR text amendments (A1x) are still
  to do.
- Merged into `Kav1n/feat-fitness-nutrition-app`: B0 scaffold, C0 contracts, B1b domain math, D1 design system,
  B1c + C1, B1 core schemas and follow-ups, B1c fixes 1–3 (`4e69a39`), B3 sync server (`20deef3`, `317e82d`),
  S2 specs (`0c2fdff`) and **U1 app shell (`3667dcc`)**. Full CI is green at `3667dcc`.
- Running (Orca): **B4a** phase 3 (`ctx_b78ac4e3844b`), **B2 fix 3** (`ctx_6f85bc791efb`; re-review 2 passed),
  **D2** dark-only theme with a lavender accent (`ctx_addb16c25d8e`).
- Running (local spec writers in this worktree, no commits): the dark-only sweep of task specs, ARCHITECTURE and
  design docs; the plan-maker specs (B1d, B2b, PRD PG-8); the Ask-your-AI specs (B5c, ADR-0008, PRD FD-11).
- Specs ready: A1x, B4b, B5a, B6a, B5b-1, B5b-2, B6b-1, B6b-2, B7b, D2; Q1–Q4 and L1 (coordinator review pending).
  S1 (B7a, B7c, B8) reviewed, fix round next. Being written: B1d, B2b, B5c.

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
2. **B2 fix 3** (`ctx_6f85bc791efb`): diff check → `git merge-tree` → merge `Kav1n/b2-data-pipeline` → `npm install`
   → lint → full CI → release `ctx_6f85bc791efb` and `ctx_4e1253cdfa61` → tell B4a to do phase 2. Check that B5b-1's
   `restrictedCirculationClass` name matches the merged `gtin.ts`.
3. **D2** (`ctx_addb16c25d8e`): review by claude-sonnet-5-5 high per `reviews/D2-review.md` (worktree
   `d2-dark-lavender`) → fixes → merge → tell B4a to merge integration (`castiron.theme` is gone).
4. **Local writers:** check and commit the dark-only sweep; the plan-maker specs (then dispatch B1d; B2b after B1d and
   the B2 merge; B1d joins B6a's and B6b-1's dependencies); the Ask-your-AI specs (B5c runs after B5a and D2).
5. **S1 fix round** to `ctx_4773c86da4f9` (split B7a into B7a1 and B7a2, the triaged items, dark-only wording), focused
   re-review by `ctx_dd6bcc0e6ceb`, merge, then review specs for B7a1, B7a2, B7c and B8.
6. **QA-gap triage** (29 items from the Q-spec pass) before any Q or L1 dispatch; ARCH/ADR items go to A1x.
7. **A1x** after B2, S1 and the plan-maker specs merge. **B4b** after B4a.
8. Feature waves: F1 (B5a, B6a after B1d, B7a1, B7a2) after B4a and D2; then B8, B7c, B5c, B5b-1 ∥ B5b-2,
   B6b-1 → B6b-2, B7b. Then Q1–Q4, optional B9, then L1.

## Blockers / needs user (ask only when the work reaches them)
- **Deploy:** needs the user's Cloudflare login, an origin name, and explicit approval (ARCH §15, §19 #14).
- **iPhone HTTPS testing:** mkcert on the LAN vs Tailscale Serve vs a `workers.dev` preview (user decision).
- **Real-iPhone checks** (K4, K5, K19): Open Food Facts from Safari, Argon2id timing, `-apple-system-body` with
  tabular figures, rem container queries with Dynamic Type, the `switch` attribute, VoiceOver, camera focus,
  `OffscreenCanvas` in workers, Web Share with files (also for Ask your AI), dictation punctuation, the dark status bar.
- **WB-5 support resources** (K6): the list must be verified before release.
- **App licence:** the PRD says free and open source, but `package.json` is `UNLICENSED` and there is no LICENSE file.
