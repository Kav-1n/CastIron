# STATUS — resume here

_Last updated: 2026-12-06 08:45 EST by the coordinator (Claude Opus 5.5 Max via Antigravity)._

## Current phase
**Phase 3, build wave 1 (reviews and fix rounds) with wave-2 prep.**
- Research (R1–R7), PRD, ARCHITECTURE v1 and ADRs 0001–0007 are done. A1v reviewed the architecture: FIX NEEDED,
  14 issues, all triaged. Most fixes are in the build branches; the ARCH/ADR text amendments (A1x) are still to do.
- Merged into `Kav1n/feat-fitness-nutrition-app`: B0 scaffold (`423042f`), C0 contracts (`7797754`), B1b core domain
  math (`2626841`, `b80124d`), D1 design system (`2cd1fda`), **B1c text parsers + C1 custom macro split (`4c4071e`)**.
  Integration CI is green at `4c4071e` (277 unit, 27 E2E).
- In review: U1 shell (`97f8485`), B3 server fix round 2 (`6931cf0`), S1 specs B7a/B7c/B8 (`301fe9f`).
- Fix rounds running: B1 round 3 (+ Zod `jitless` for the CSP), B1c round 1 (`customSplitMinimumKcal`, parser
  nits), B2 round 1. S2 is drafting the B5b, B6b and B7b specs.
- Specs ready: A1x, B4a, B4b, B5a, B6a. Drafted and in review: B7a, B7c, B8. Being drafted: B5b, B6b, B7b.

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
  free-exercise-db metadata (ADR-0006).
- **Custom macro split:** protein in g/kg (0.8–4) plus fat % of energy (20–80), carbs are the remainder
  (science.md §4); the UI falls back to balanced when a split does not fit the energy target.
- **CSP:** `script-src 'self' 'wasm-unsafe-eval'; style-src 'self'`. Zod runs `jitless` (set once in
  `core/schema/zod.ts`, the only module that imports `zod`).
- **Toolchain:** Node 26.14.0 LTS user-local. Every PowerShell session runs `. .\scripts\env.ps1`. `npm run ci` is the
  merge gate.

## In flight
See `docs/TASKS.md` (status column) and the Orca Run in its header.

## Exact next steps
1. Wait for `worker_done` messages (never poll). Hourly progress update to the user at :42.
2. **S1 review** (`ctx_dd6bcc0e6ceb`): apply accepted findings (S1 author `ctx_4773c86da4f9` fixes the specs), then
   merge `Kav1n/specs-s1` and apply the accepted proposals to B4a/B4b/B5a/B6a/content.md myself; ARCH proposals go
   to A1x. Write review specs for B7a/B7c/B8 from `reviews/_feature-review-common.md`.
3. **B3 re-review 2** (`ctx_1aabccb4cf0b`): PASS → merge `Kav1n/b3-server` with CI green; FIX NEEDED → fixes to
   `ctx_63dbbe678ca1`.
4. **U1 review** (`ctx_d60aa7411f18`): PASS → merge `Kav1n/u1-shell`; FIX NEEDED → fixes to `ctx_6e8421808d37`.
5. **B1 fix 3** done → re-review with `ctx_d5ac19cbcff5` (brief in the coordinator scratch `b1-rereview1.txt`);
   PASS → merge (expect barrel conflicts with B2: keep both).
6. **B1c fix 1** done → focused re-review by `ctx_acc4e012f5e6`; PASS → merge. `customSplitMinimumKcal` must be on
   the integration branch before B7a/B7c start.
7. **B2 fix 1** done → re-review by `ctx_9bb4a7f9ecfe`; PASS → merge.
8. **S2** done → review like S1, merge, write review specs.
9. Wave 2: B4a after B1 + B2 + U1 merge; A1x after B1 + B2 + B3 merge; B4b after B4a + B3. Feature wave F1 (B5a,
   B6a, B7a, then B8) after U1 + B4a; B7c after B5a + B7a; F2 (B5b, B6b, B7b) after F1 pieces. Then Q1–Q4, optional
   B9, then L1.

## Blockers / needs user (ask only when the work reaches them)
- **Deploy:** needs the user's Cloudflare login, an origin name, and explicit approval (ARCH §15, §19 #14).
- **iPhone HTTPS testing:** mkcert on the LAN vs Tailscale Serve vs a `workers.dev` preview (user decision).
- **Real-iPhone checks** (K5): Argon2id timing, `-apple-system-body` with tabular figures, rem container queries with
  Dynamic Type, the `switch` attribute, VoiceOver, camera focus.
- **WB-5 support resources** (K6): the list must be verified before release.
