# STATUS — resume here

_Last updated: 2026-12-06 05:20 EST by the coordinator (Claude Opus 5.5 Max via Antigravity)._

## Current phase
**Phase 3, build wave 1.**
- Research (R1–R7), PRD, ARCHITECTURE v1 and ADRs 0001–0007 are done and committed.
- The B0 scaffold is merged (`423042f`). C0 shared contracts are committed (`7797754`).
- Wave-1 task specs are written: A1v, D1, B1, B1b, B2, B3.

## Decided so far (details in the ADRs)
- **Product:** Castiron, a free, private, offline-first strength-training + nutrition app.
- **Platforms:** iOS + desktop only. Android is out of scope (user, 2026-12-06).
- **Delivery:** an installable PWA (iOS 18.4+ Home Screen, desktop Chromium/Safari) built with React 19, TypeScript,
  Vite 8 and Tailwind 4 (ADR-0001, ADR-0002).
- **Data:** local-first Dexie with per-field HLC merge and a seq-cursor/CAS sync protocol (ADR-0003, ADR-0007).
- **Server:** Hono on one free Cloudflare Worker + D1; Node + SQLite for self-hosting (ADR-0004).
- **Accounts and encryption:** username + passphrase, client-side Argon2id, E2E AES-GCM on by default, recovery kit
  (ADR-0005).
- **Data sources:** bundled USDA FDC (CC0), UPC shards from USDA Branded, live Open Food Facts lookups with consent,
  free-exercise-db metadata (ADR-0006).
- **Toolchain:** Node 26.14.0 LTS user-local. Every PowerShell session runs `. .\scripts\env.ps1`. `npm run ci` is the
  merge gate.

## In flight
See `docs/TASKS.md` (status column) and the Orca Run in its header.

## Exact next steps
1. Dispatch wave 1 through Orca, at most 4 per PowerShell command: B1, B2, B3, D1, then A1v and B1b.
2. When A1v reports, apply its fixes to ARCHITECTURE.md and forward the relevant ones to running workers
   (`orca orchestration send --to dispatch:<id>`).
3. As each worker finishes:
   - review it with a model from a different family;
   - merge with `--no-ff` only after `npm run ci` is green on the merge result;
   - resolve the one-line `index.ts` export and lockfile conflicts;
   - release the worker.
4. Wave 2: U1 (after D1) and B4a (after B1 + B2).
5. Wave 3: B4b, B5, B6, B7, B8, then Q1–Q4, optional B9, then L1.

## Blockers / needs user (ask only when the work reaches them)
- **Deploy:** needs the user's Cloudflare login, an origin name, and explicit approval (ARCH §15, §19 #14).
- **iPhone HTTPS testing:** mkcert on the LAN vs Tailscale Serve vs a `workers.dev` preview (user decision).
- **Argon2id timing** on the user's real iPhone (§19 #3), needed during B4b.
