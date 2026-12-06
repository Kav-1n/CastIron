# STATUS — resume here

_Last updated: 2026-12-06 09:20 EST by the coordinator (Claude Opus 5.5 Max via Antigravity)._

## Current phase
**Phase 3, build wave 1 (fix rounds and merges) with wave-2 prep.**
- Research (R1–R7), PRD, ARCHITECTURE v1 and ADRs 0001–0007 are done. A1v reviewed the architecture: FIX NEEDED,
  14 issues, all triaged. Most fixes are in the build branches; the ARCH/ADR text amendments (A1x) are still to do.
- Merged into `Kav1n/feat-fitness-nutrition-app`: B0 scaffold, C0 contracts, B1b domain math, D1 design system,
  B1c + C1 (`4c4071e`), **B1 core schemas (`dc0998e`), B1c fix 1 (`d8491e3`), B3 sync server (`20deef3`)**.
  Integration CI is green at `aa63a1b`.
- Fix rounds running: U1 fix 1, S2 fix 1 (splits B5b and B6b in two), B1 follow-up 1 (custom foods `gPerMl`),
  B1c fix 2 (custom-split check-in), B3 fix 3 (minor/nit follow-ups).
- In review: B2 fix 1 (`83ed609`, re-review 1), S1 specs B7a/B7c/B8 (`301fe9f`).
- Specs ready: A1x, B4a, B4b, B5a, B6a (amended `aa63a1b`). In review: B7a, B7c, B8. In fix round: B5b-1, B5b-2,
  B6b-1, B6b-2, B7b.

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
2. **U1 fix 1** (`ctx_3c72eaf80d43`) done → focused re-review by `ctx_d60aa7411f18` against the fix brief and
   `docs/notes/U1-review.md` → PASS → merge `Kav1n/u1-shell` (lint, then full CI).
3. **B2 re-review 1** (`ctx_d55339e12805`): PASS → merge `Kav1n/b2-data-pipeline` (expect barrel conflicts: keep
   both; `git grep -n "from 'zod'" -- apps packages` must show only `core/schema/zod.ts`); FIX NEEDED → fixes to
   `ctx_996f8bedb17b`.
4. **S1 review** (`ctx_dd6bcc0e6ceb`): triage, fixes to `ctx_4773c86da4f9` (B7c must use the B1c fix 2 invalid result),
   merge `Kav1n/specs-s1`, apply the accepted S1 proposals to B4a/B4b/B5a/B6a/content.md; ARCH proposals go to A1x.
   Write review specs for B7a/B7c/B8.
5. **S2 fix 1** (`ctx_f7547d326e0f`) done → re-review by `ctx_ead71687a65a` → merge `Kav1n/specs-s2` → review specs for
   B5b-1, B5b-2, B6b-1, B6b-2, B7b.
6. **B1 follow-up 1**, **B1c fix 2**, **B3 fix 3** done → review (coordinator diff review for B1; `ctx_a5fef9bdf9f2`
   for B1c; `ctx_1aabccb4cf0b` for B3) → merge with CI green.
7. Wave 2: **B4a** after U1 + B2 merge (add the S1 helpers to its spec first); **A1x** after B2 merges (fold in the
   S1/S2 ARCH proposals and the B3 precedence note); **B4b** after B4a. Feature wave F1 (B5a, B6a, B7a, then B8) after
   U1 + B4a; B7c after B5a + B7a; F2 (B5b-1 ∥ B5b-2, B6b-1 → B6b-2, B7b) after F1 pieces. Then Q1–Q4, optional B9,
   then L1.

## Blockers / needs user (ask only when the work reaches them)
- **Deploy:** needs the user's Cloudflare login, an origin name, and explicit approval (ARCH §15, §19 #14).
- **iPhone HTTPS testing:** mkcert on the LAN vs Tailscale Serve vs a `workers.dev` preview (user decision).
- **Real-iPhone checks** (K4, K5, K19): Open Food Facts from Safari, Argon2id timing, `-apple-system-body` with
  tabular figures, rem container queries with Dynamic Type, the `switch` attribute, VoiceOver, camera focus,
  `OffscreenCanvas` in workers, Web Share with files, dictation punctuation.
- **WB-5 support resources** (K6): the list must be verified before release.
