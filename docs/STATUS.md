# STATUS — resume here

_Last updated: 2026-12-06 03:08 EST by coordinator (Claude Opus 5.5 Max via Antigravity)._

## Current phase
**Phase 1 — Research.** Done + committed: R1 Caliber, R2 MyFitnessPal, R6 sync/backend. Running: R3, R4, R5, R7.

## Decided so far
- Platforms: **iOS + desktop only; Android out of scope** (user, 2026-12-06).
- Toolchain: Node.js **26.14.0 LTS** installed user-locally at `%LOCALAPPDATA%\Programs\node-v26.14.0-win-x64`
  (SHA-256 verified; added to user PATH). Sessions must run `. .\scripts\env.ps1`.
- Machine: Windows 11, no Mac, no WSL, no Docker → iOS native builds impossible locally (see R4).
- Leaning (pending research): PWA-first (React + TS + Vite), local-first IndexedDB (Dexie) + custom sync to a
  Hono/SQLite server (Node/Docker or Cloudflare Workers + D1), optional E2E encryption.

## In flight
See `docs/TASKS.md` (status column). Orca Run: see TASKS.md header.

## Exact next steps
1. When research workers report: read each doc's Executive summary, update TASKS.md, commit the docs.
2. (All research dispatched.) While waiting, draft ADRs that depend only on R6 (sync, backend, auth/E2E).
3. After R4+R6+R7: write ADRs 0001–0006 (platform, frontend stack, local data+sync, backend/hosting, auth/E2E,
   data sources) and `docs/ARCHITECTURE.md`.
4. After R1+R2+R3+R5: write `docs/PRD.md` (MVP scope + differentiators) and dispatch D1 (design system) + B0
   (monorepo scaffold).

## Blockers / needs user
- None yet. Hosted deployment (any cloud account) will need the user's login later — ask at release time.
