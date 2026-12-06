# B4a-review — Independent review of task B4a (web data layer, catalog loader, service worker)

You are an **independent reviewer** on Castiron, a free, private, offline-first strength-training + nutrition app
(iPhone + desktop PWA, end-to-end-encrypted sync). The author was **claude-opus-5-5**; you are a different model
family on purpose. Today is 2026-12-06. Every feature (B5–B8) and the sync engine (B4b) build on this layer, so a
defect here spreads everywhere: review it as the foundation it is.

## Where you are
- You run in the author's worktree: `C:/Users/kav1n/orca/workspaces/fitnessAppAttempt/b4a-data-layer` (branch
  `Kav1n/b4a-data-layer`). The author has finished and is idle.
- The change under review is `git diff Kav1n/feat-fitness-nutrition-app...HEAD` (three dots: from the merge base)
  plus `git log Kav1n/feat-fitness-nutrition-app..HEAD`.
- `node_modules` is already installed. Start every shell with `. .\scripts\env.ps1` from the worktree root.
  Windows PowerShell 5.1: no `&&`/`||` (use `;` and `$LASTEXITCODE`), no heredocs, no POSIX tools.
- Other worktrees run Playwright at the same time. If `npm run ci` reports the E2E port in use, set your own first
  (`$env:E2E_PORT = 4950; npm run ci`).

## Hard rules
- **Read-only** except one file: `docs/notes/B4a-review.md`. Do not edit source, tests or configs, and do not stash,
  reset, checkout or switch branches. When the review is written, commit **only that file** as
  `docs(notes): B4a review`.
- To test lint rules without writing files, pipe code to ESLint: `Get-Content <tmpfile> | npx eslint --stdin
  --stdin-filename apps/web/src/features/x/probe.ts`.
- Scratch scripts and probe files go in the OS temp dir, never in the repo. No logins, no deploys.

## Read
1. `AGENTS.md`, `docs/task-specs/_build-common.md`, the task spec `docs/task-specs/B4a.md` (the contract) and the
   author's note `docs/notes/B4a.md`.
2. ARCHITECTURE §2.1 (import rules), §3.2 (startup), §3.5, §4 (what B1 built: envelope, `stamp`, `merge`, HLC receive
   rule, logical keys, `applyDefaults`, upcasters), **§5, §6 and §12 in full**, §7.2 (only what `putMerged` and
   `foreign` are for), §11, §16, §17, §19 #6, #7, #9. ADR-0003, ADR-0006 and ADR-0007.
3. `docs/notes/B1.md`, `docs/notes/B1b.md` ("Record mapping for B5, B6 and B7"), `docs/notes/B2.md`.
4. The diff. Read every changed file, tests included.

## Do
1. Run `npm run ci` once and record the tail of the output. If it fails, say exactly where.
2. Check every deliverable 1–14 and every listed test of B4a.md: present, complete, behaving as specified. Compare
   `db/schema.ts` with ARCHITECTURE §5.1 store by store and index by index, and list every difference.
3. **Write path (§5.2), highest priority.**
   - One read-write transaction per call over the touched tables + `outbox`, `meta`, `syncState`. Look for any
     non-IndexedDB `await` inside a transaction (WebCrypto, `fetch`, timers, `navigator.*`): in Dexie that commits
     the transaction early and later writes fail or run outside it.
   - HLC: the stamp must come from `meta.clock` read **inside** the same transaction, so two tabs writing at once
     can never issue equal or backwards stamps. Write a two-connection `fake-indexeddb` script (two `Dexie`
     instances on one database) that interleaves writes and checks monotonicity.
   - A Zod failure leaves records, outbox and meta byte-for-byte unchanged. Outbox `rev` increments and `queuedAt`
     is kept on update. `tableVersions` bumps once per transaction, not once per record. No outbox row and no
     `dirty` message without `syncState.identity`. The `tables` message is posted after commit, never before or on
     abort.
   - `putMerged(table, record, {enqueue}?)`: never stamps; advances `meta.clock` by B1's receive rule; writes,
     bumps and posts nothing when the record canonically equals the stored row (`canonicalJson`), with and without
     `enqueue`; with `enqueue: true` it upserts the outbox only when the stored row changed and identity exists.
   - `remove` → `restore` round-trips exactly (Undo), including the outbox state; `navigator.storage.persist()` is
     called once, its result stored, and `false` or a missing API handled.
4. **Catalog loader (§3.2, §11).** Unchanged hashes fetch nothing; only changed bundles are fetched; every record is
   validated with B2's schemas before anything is written; bulk puts in transactions of 2,000; keys absent from the
   new bundle are deleted after the bundle is fully written and before the `meta.catalog` swap; `meta.catalog` is
   written last; a failure at any point (fetch, JSON, validation, mid-write) leaves the previous catalog fully
   usable and logs a diagnostic. Say what happens when two tabs load at the same time. The swap transaction bumps
   `meta.tableVersions` for every catalog store it changed and posts a `tables` message (D6): after a catalog load, a
   derived cache that reads `catalogExercises` recomputes.
5. **Import and export (§5.5).** Export format exactly as §5.5 (envelopes included, tombstones excluded, and nothing
   from `syncState`, keys or other secrets). Import: every record Zod-validated, `merge` by id in transactions of
   500, no new stamps, logical-key dedupe, outbox only when signed in, **importing the same file twice changes
   nothing** (check `tableVersions`, outbox and `meta.clock` too), a bad file reports which records failed and imports
   nothing invalid. Try hostile files: wrong types, unknown tables, future `schemaVersion`, duplicate ids, a huge
   string, prototype-pollution keys (`__proto__`, `constructor`). CSV: RFC 4180 quoting, unicode, display units, and
   formula-injection prefixing for cells starting with `=`, `+`, `-`, `@`, tab or CR.
6. **Derived data (§6).** `getDerived`/`useDerived` staleness by `calcVersion` and by input `tableVersions`;
   stale-while-revalidate renders the stored value first; recompute at idle. `nutritionDaily`: totals from scaled
   snapshots match B1b's math; a micronutrient missing from an entry is counted as unknown, never as 0; tombstoned
   entries and water logs excluded; the manual `dayStatus` override is reported next to the automatic state; empty
   days included and flagged; the range read uses one indexed query per input table (count the queries).
7. **Day targets (`db/targets.ts`).** Base = last live check-in with `effectiveFrom ≤ day`, ordered by
   `(effectiveFrom, hlc, id)`; `mode: off` → `null`; no check-in → `null`; TG-6 shift only on scheduled weekdays of a
   `weekdays` program inside `startDay`..`endedDay`, none for `rotation`, and a week's total equals seven unshifted
   days; `getTargetsRange` equals the per-day results and does not query once per day.
8. **Housekeeping (§5.4).** Purge boundaries (89 vs 91 days, with and without an outbox row), `recordSeq` dropped
   with the purge, `foodCache` LRU at 5,000, diagnostics trim, the Web Lock and its unlocked fallback,
   `setForeignRetry` no-op until registered, `meta.housekeepingAt`. Every `foodCache` write, LRU eviction included,
   bumps `meta.tableVersions.foodCache` and posts a `tables` message (D4).
9. **Service worker (§12).** Precache includes `data/*.json` and excludes `data/upc/**`; 8 MiB limit; UPC shards
   `CacheFirst` in `upc-<release>` with `maxEntries: 200`; `__UPC_RELEASE__` really reaches the SW bundle (run
   `npm run build` and grep the emitted SW); `activate` deletes other `upc-*` caches and nothing else; navigation
   denylist `/api/` and `/data/`; `/api/*` and cross-origin requests untouched; the SW never opens IndexedDB; B0's
   prompt-mode update messages still work.
10. **Lint rules and coverage.** Prove each new `no-restricted-imports` rule fires with `--stdin` probes: a feature
    importing `dexie`; a worker importing `db/write`; a feature importing a value (not a type) from
    `app/contributions.ts`; `lib/` importing `db/`. A worker importing `comlink`, `minisearch`, `hash-wasm`,
    `zxing-wasm`, a `?url` asset, `lib/**`, `db/read/**`, `db/keys.ts` or `@castiron/core/*` passes (D13). The
    `apps/web/src/db/**` threshold (lines 90, branches 85) is configured and met.
11. **Startup and banners.** `boot()` order per §3.2; `blocked`/`versionchange` emit typed events and never reload by
    themselves; `meta.nodeId`/`meta.clock` created once (format §4.5); the `main.tsx` diff is minimal.
12. **Query budget (§16).** The seed is deterministic and as heavy as specified; `e2e/db-perf.spec.ts` measures the
    five queries in a real browser with enough samples for a meaningful p95 and does not measure warm in-memory
    results only. §19 #6, #7 and #9 are reported honestly, with real-iPhone behaviour marked unverified.
13. **Privacy.** `log()` data holds only numbers, codes and ids on every path (errors included); no food names, notes
    or usernames reach diagnostics.
14. **Scope.** Only B4a's allowed paths changed (not `db/keys.ts`, `app/` other than `boot.ts`, `ui/`, `features/`,
    `sync/`, `workers/` or `packages/core`); only `workbox-expiration@7.4.1` added unless justified in the note.
15. **CSP guard (D11).** `e2e/db-csp.spec.ts` uses `e2e/support/test.ts` on the production build: `/today` boots,
    parses settings with Zod and validates a catalog bundle with no `securitypolicyviolation`. Remove the `jitless`
    line from `core/schema/zod.ts` locally and confirm the test fails, then restore it.
16. **S1 helpers (D4, D6, D7, D11).** Photo and diagnostics helpers behave as specified (filters, newest-first
    order, delete then `restorePhoto` round-trips exactly, `photoCount`). Diff the outbox and `meta.clock` around
    every local-only write: both must be unchanged. Force a `QuotaExceededError` and confirm the typed error with
    nothing written. `getBootSnapshot()` is synchronous, filled before the first render, ignores the `settings` row,
    counts a tombstone and costs one `limit(1)` read per store. `reloadCatalog()` returns each of its three results;
    `retryForeign()` resolves `false` with no registered callback.
17. Where you claim a bug, prove it: a failing input, a quoted line, or a short script you ran (put its essential
    lines in the review).

## Output: `docs/notes/B4a-review.md`
- First line: `VERDICT: PASS` or `VERDICT: FIX NEEDED`.
- `npm run ci` result.
- Numbered issues, most severe first. For each: **severity** (blocker / major / minor / nit), **file:line**, **what
  is wrong**, **evidence**, **suggested fix**.
- Missing deliverables (if any), and your view on each proposal in the author's note.
- "Checked and fine": what you verified and found correct, so the coordinator knows your coverage.
- Mark anything you could not verify as **unverified**.

Time box: 60–90 minutes. Then report with `worker_done`: the verdict, issue counts by severity, the top 3 issues in
one line each, and the commit hash of the review.
