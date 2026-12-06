# STATUS — resume here

_Last updated: 2026-12-06 10:16 EST by the coordinator (Claude Opus 5.5 Max via Antigravity)._

## Current phase
**Phase 3, build wave 1 (fix rounds and merges) with wave 2 started (B4a).**
- Research (R1–R7), PRD, ARCHITECTURE v1 and ADRs 0001–0007 are done. A1v reviewed the architecture: FIX NEEDED,
  14 issues, all triaged. Most fixes are in the build branches; the ARCH/ADR text amendments (A1x) are still to do.
- Merged into `Kav1n/feat-fitness-nutrition-app`: B0 scaffold, C0 contracts, B1b domain math, D1 design system,
  B1c + C1 (`4c4071e`), B1 core schemas (`dc0998e`, follow-ups `8c77f76` and `a421280`), B1c fix 1 (`d8491e3`),
  **B3 sync server (`20deef3`, fix 3 `317e82d`), S2 specs (`0c2fdff`) and the B5b-1 coordinator amendment
  (`2175496`)**. Full CI is green at `317e82d`; lint and typecheck are green at `a421280`.
- Running: **B4a** phase 1 (web data layer), **B2 fix 2**, the **S1 spec review**, **U1 re-review 1** and **B1c
  re-review 2**. The coordinator is writing review specs for B5b-1, B5b-2, B6b-1, B6b-2, B7b and B4b.
- Specs ready: A1x, B4b, B5a, B6a, B5b-1, B5b-2, B6b-1, B6b-2, B7b. In review: B7a, B7c, B8.

## Decided so far (details in the ADRs, PRD and `docs/CHECKPOINTS.md`)
- **Product:** Castiron, a free, private, offline-first strength-training + nutrition app.
- **Platforms:** iOS + desktop only. Android is out of scope (user, 2026-12-06).
- **Delivery:** an installable PWA (iOS 18.4+ Home Screen, desktop Chromium/Safari) built with React 19, TypeScript,
  Vite 8 and Tailwind 4 (ADR-0001, ADR-0002).
- **Data:** local-first Dexie with per-field HLC merge and a seq-cursor/CAS sync protocol (ADR-0003, ADR-0007).
- **Server:** Hono on one free Cloudflare Worker + D1; Node + SQLite for self-hosting (ADR-0004).
- **Accounts and encryption:** username + passphrase, client-side Argon2id, E2E AES-GCM on by default, recovery kit
  (ADR-0005; amendments from the B3 reviews pending in A1x).
- **Data sources:** bundled USDA FDC (CC0), UPC shards from USDA Branded, live Open Food Facts lookups with consent,
  client-direct (CORS verified 2026-12-06), free-exercise-db metadata (ADR-0006).
- **Custom macro split:** protein in g/kg (0.8–4) plus fat % of energy (20–80), carbs are the remainder
  (science.md §4); `customSplitMinimumKcal` tells the UI the lowest energy a split supports.
- **CSP:** `script-src 'self' 'wasm-unsafe-eval'; style-src 'self'`. Zod runs `jitless` (set once in
  `core/schema/zod.ts`, the only module allowed to import `zod`; ESLint enforces it in core and apps).
- **Toolchain:** Node 26.14.0 LTS user-local. Every PowerShell session runs `. .\scripts\env.ps1`. `npm run ci` is the
  merge gate; run lint right after every merge, before committing it.

## In flight
See `docs/TASKS.md` (status column) and the Orca Run in its header.

## Exact next steps
1. Wait for `worker_done` messages (never poll). Hourly progress update to the user at :42.
2. **U1 re-review 1** (`ctx_fdd5f390745b`): PASS → `git merge-tree` check → merge `Kav1n/u1-shell` → lint → full CI
   → tell B4a (`ctx_c7b848711b3d`) to merge integration and do phase 3. FIX NEEDED → fix round by a new gemini-4-neon
   dispatch in `u1-shell`.
3. **B1c re-review 2** (`ctx_c09020056883`): PASS → merge `Kav1n/b1b-domain-math` → make the FD-8 "under 50 ms"
   check in `packages/core/src/text/food-lines.test.ts` load-tolerant (minimum of 5 timings per input, explicit 30 s
   timeout) → lint → CI.
4. **B2 fix 2** (`ctx_7da0d918692c`) done → re-review 2 by `ctx_d55339e12805` → PASS → merge (barrels: keep both;
   `git grep -n "from 'zod'" -- apps packages` shows only `core/schema/zod.ts`) → lint → CI → B4a phase 2 message.
   Check that B5b-1's `restrictedCirculationClass` name matches the merged `gtin.ts`; put `data:check-dist` in the
   deploy docs (L1) and the ETL bounds in K21/A1x.
5. **S1 review** (`ctx_dd6bcc0e6ceb`): triage, fixes to `ctx_4773c86da4f9` (B7c must use the B1c fix 2 invalid result,
   `getBootSnapshot`, keep the B7a export names), merge `Kav1n/specs-s1`, apply the accepted S1 proposals to
   B4a/B4b/B5a/B6a/content.md; ARCH proposals go to A1x. Write review specs for B7a/B7c/B8.
6. Check and commit the review specs for B5b-1, B5b-2, B6b-1, B6b-2, B7b and B4b.
7. Wave 2: **A1x** after B2, U1 and S1 merge (fold in the S1/S2 ARCH proposals, the B3 precedence note, the B2 ETL
   bounds and deploy guard, the B5b-1 scan-code and `checkLabel` decisions); **B4b** after B4a. Feature wave F1 (B5a,
   B6a, B7a, then B8) after U1 + B4a; B7c after B5a + B7a; F2 (B5b-1 ∥ B5b-2, B6b-1 → B6b-2, B7b) after F1 pieces.
   Then Q1–Q4, optional B9, then L1.

## Blockers / needs user (ask only when the work reaches them)
- **Deploy:** needs the user's Cloudflare login, an origin name, and explicit approval (ARCH §15, §19 #14).
- **iPhone HTTPS testing:** mkcert on the LAN vs Tailscale Serve vs a `workers.dev` preview (user decision).
- **Real-iPhone checks** (K4, K5, K19): Open Food Facts from Safari, Argon2id timing, `-apple-system-body` with
  tabular figures, rem container queries with Dynamic Type, the `switch` attribute, VoiceOver, camera focus,
  `OffscreenCanvas` in workers, Web Share with files, dictation punctuation.
- **WB-5 support resources** (K6): the list must be verified before release.
