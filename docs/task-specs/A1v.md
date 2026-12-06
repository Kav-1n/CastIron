# A1v — Independent review of ARCHITECTURE.md

Common rules: `docs/task-specs/_build-common.md`. Read it, but these differences override it:
- Model: gemini-4-carbon-high (fallback: codex high).
- Worktree: **the coordinator's current worktree** (`--worktree current`).
- **This is a read-only review.**
  - Write only `docs/notes/A1v.md`.
  - Do not edit any other file.
  - Do not commit, stash, reset or switch branches.
  - Do not run `npm install`/`npm ci` (they would touch the shared `node_modules`).

## Goal
`docs/ARCHITECTURE.md` (v1, 1,298 lines) is the build contract for about 15 parallel tasks. Find the defects that would
cause one of these before the builders hit them:
- a build task stalls;
- a task builds the wrong thing;
- a security or privacy bug ships.

Wave-1 builders start at the same time as you: B1, B1b, B2, B3 and D1. The coordinator forwards your findings to them,
so **report first the issues that affect B1 (§4), B3 (§8–9), B2 (§11) and B1b (domain math)**.

## Read
- `docs/ARCHITECTURE.md`, all of it.
- ADRs `docs/adr/0001` to `0007`, all of them.
- `docs/PRD.md` §4–§10: stories, non-functional requirements, calculations, MVP criteria.
- `packages/core/src/schema/common.ts` (C0, the §4.8 contract, already merged) and `packages/core/src/units/units.ts`.
- Research docs, only to check a specific claim (read the Executive summary first):

  | Doc | Use it for |
  |---|---|
  | `docs/research/sync-backend.md` | sync, auth, D1 |
  | `platform.md` | iOS PWA |
  | `data-and-libs.md` | data, libraries |
  | `science.md` | formulas |

## Check
1. **Contradictions.** ARCH against:
   - an ADR;
   - the PRD;
   - itself (e.g. a limit or name stated twice with different values);
   - `common.ts`.
2. **Gaps that block a build task.** Something a §18 task needs that no section defines: a missing field, an undefined
   error path, a file no task owns.
3. **Correctness of the hard parts.**
   - HLC tick/recv/succ, causal stamping, merge (commutative, associative and idempotent as specified?), tombstones and
     restore, logical-key dedupe, schema evolution and upcasters.
   - The §7 sync engine: cursor handling, outbox, CAS conflicts, `min_valid_seq` and 410, `dekGen` and `stale_key`,
     the reset flow, the §7.7 invariants.
   - Crypto (§10, ADR-0005): KDF parameters, key hierarchy, AAD, wrap layers, recovery, passphrase change.
   - The §9.3 push SQL. Does it do what the text says on SQLite **and** D1?
     - `UPDATE … RETURNING` inside a batch, `json_each`, the upsert `WHERE`;
     - the seq arithmetic `hi - k`;
     - the `push_batches` replay path;
     - the byte accounting.

     Walk through a 3-change batch with one conflict by hand.
   - Rate limits (§9.6), the daily job (§9.7), the service-worker update flow (§12), the data-pipeline sizes (§11).
4. **Security and privacy.**
   - Metadata the server can still see.
   - Cookie, CSRF and Origin handling.
   - Username enumeration: fake salt, uniform errors, timing.
   - Recovery and reset, account deletion, logging.
5. **Feasibility.**
   - On an iOS 18.4+ Home Screen PWA and on desktop browsers.
   - Against the §16 budgets: 200 KB gzip JS, LCP < 2 s, search p95 < 50 ms.
6. **The §18 build plan.**
   - Missing dependencies between tasks.
   - §2.2 file-ownership collisions between tasks that run in parallel.

Don't re-argue accepted ADR decisions unless one is wrong: a real bug, a security hole, or something infeasible. Style
preferences are out of scope.

## Output: `docs/notes/A1v.md`
- First line: `VERDICT: SOUND` or `VERDICT: FIX NEEDED`.
- An "Affects wave 1" list: the issue numbers for each task (B1, B1b, B2, B3, D1).
- Numbered issues, most severe first. Each issue gives:
  - **severity**: blocker / major / minor;
  - **location**: section and line numbers;
  - **evidence**: a quote or your reasoning. Cite a URL for any external fact, such as a D1 or Safari behaviour;
  - **proposed replacement text**, ready to paste.
- A "Checked and fine" list of what you verified and found correct, so the coordinator knows your coverage.
- Mark anything you could not verify as **unverified**.

Time box: 60–90 minutes. Report with `worker_done`: the verdict, the issue count by severity and the top 3 issues.
