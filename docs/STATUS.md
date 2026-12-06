# STATUS — resume here

_Last updated: 2026-12-06 08:00 EST by the coordinator (Claude Opus 5.5 Max via Antigravity)._

## Current phase
**Phase 3, build wave 1 (reviews and fix rounds) with wave-2 prep.**
- Research (R1–R7), PRD, ARCHITECTURE v1 and ADRs 0001–0007 are done. A1v reviewed the architecture: FIX NEEDED,
  14 issues, all triaged. Most fixes are in the build branches; the ARCH/ADR text amendments (A1x) are still to do.
- Merged into `Kav1n/feat-fitness-nutrition-app`: B0 scaffold (`423042f`), C0 contracts (`7797754`), B1b core domain
  math (`2626841`, `b80124d`), **D1 design system (`2cd1fda`)**. Integration CI is green at `2cd1fda`.
- In flight (dispatch ids in `docs/TASKS.md`): U1 (shell), B1 fix round 3, B1c follow-up C1, B2 fix round 1,
  B3 fix round 2.
- Specs ready: B4a, B4b, B5a, B6a. Specs still to write: A1x, B5b, B6b, B7a, B7b, B7c, B8.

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
- **Toolchain:** Node 26.14.0 LTS user-local. Every PowerShell session runs `. .\scripts\env.ps1`. `npm run ci` is the
  merge gate.

## In flight
See `docs/TASKS.md` (status column) and the Orca Run in its header.

## Exact next steps
1. Wait for `worker_done` messages (never poll). Hourly progress update to the user at :42.
2. **B1c C1** (`ctx_0ffcbeccc8ba`): review B1c + C1 with `ctx_ec9bc97188f1` (follow-up). PASS → merge
   `Kav1n/b1b-domain-math` with `--no-ff`, CI green, then tell the B1 author (`ctx_3bef00c4e790`) to merge integration
   and add `targets-schema.contract.test.ts`.
3. **B1 fix round 3** (`ctx_3bef00c4e790`): re-review with `ctx_d5ac19cbcff5` (follow-up). PASS → commit
   `docs/notes/B1-review.md` in the worktree, merge with CI green (expect barrel conflicts with B2: keep both).
4. **B2 fix round 1** (`ctx_996f8bedb17b`): re-review by `ctx_9bb4a7f9ecfe` (follow-up), then commit
   `docs/notes/B2-review.md` and merge with CI green.
5. **B3 fix round 2** (`ctx_63dbbe678ca1`): re-review by gemini-4-carbon-high (Codex session quota is nearly spent;
   never Claude, the author is Claude). PASS → merge. Carry the B3 client follow-ups into the B4b spec.
6. **U1** (`ctx_6e8421808d37`): review by a different family (Claude Sonnet 5.5 high or Codex): bundle ≤ 200 KB, axe,
   320 px, shortcut rules (including modifier-during-chord and AltGr). Merge with CI green.
7. **A1x** ARCH/ADR amendment pass: write `docs/task-specs/A1x.md` (all decisions from the reviews, listed in
   `docs/CHECKPOINTS.md`), dispatch, review the diff, verify with a different model family, commit.
8. Write the remaining feature specs (B7a, B8, then B5b, B6b, B7b, B7c) and commit them before dispatch.
9. Wave 2: B4a after B1 + B2 merge; B4b after B4a + B3. Feature wave F1 (B5a, B6a, B7a, then B8) after U1 + B4a;
   F2 (B5b, B6b, B7b, B7c) after F1 pieces. Then Q1–Q4, optional B9, then L1.

## Blockers / needs user (ask only when the work reaches them)
- **Deploy:** needs the user's Cloudflare login, an origin name, and explicit approval (ARCH §15, §19 #14).
- **iPhone HTTPS testing:** mkcert on the LAN vs Tailscale Serve vs a `workers.dev` preview (user decision).
- **Real-iPhone checks** (K5): Argon2id timing, `-apple-system-body` with tabular figures, rem container queries with
  Dynamic Type, the `switch` attribute, VoiceOver, camera focus.
