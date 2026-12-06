# B1-review — Independent review of task B1 (core schemas and sync primitives)

You are an **independent reviewer** on Castiron, a free, private, offline-first strength-training + nutrition app
(iPhone + desktop PWA, end-to-end-encrypted sync). The author was **claude-opus-5-5**; you are a different model family
on purpose. Today is 2026-12-06. Every record the app stores passes through these schemas, and every device's copy is
merged by these primitives. A bug here silently loses or corrupts user data on sync, so prove things, don't skim.

## Where you are
- You run in the author's worktree: `C:/Users/kav1n/orca/workspaces/fitnessAppAttempt/b1-core-schemas` (branch
  `Kav1n/b1-core-schemas`). The author has finished and is idle.
- The branch merged the integration branch at `ae55259`, so review **B1's own changes**:
  `git diff Kav1n/feat-fitness-nutrition-app...HEAD` (merge base `ae55259`, head `bba08a1`), plus
  `git log 205cc25..HEAD --no-merges` (25 commits, three rounds: the original build, fix round 1, fix round 2).
- `node_modules` is installed. Start every shell with `. .\scripts\env.ps1` from the worktree root. Windows
  PowerShell 5.1: no `&&`/`||` (use `;` and `$LASTEXITCODE`), no heredocs, no POSIX tools.
- Other worktrees may run Playwright at the same time. If `npm run ci` fails only because port 4310 is in use, run it
  again with `$env:E2E_PORT = '4391'`, and say so in your review.

## Hard rules
- **Read-only** except one file: `docs/notes/B1-review.md`. Do not edit source, tests or configs, and do not commit,
  stash, reset, checkout or switch branches. The author applies the fixes.
- You may create temporary probe files to test the lint rules or to run your own property tests (for example
  `packages/core/src/sync/zz-review-probe.test.ts`). Delete every one before you finish, and confirm with
  `git status --short` that only your review file is new.
- Other scratch scripts go in the OS temp dir.

## Read
1. `AGENTS.md`, `docs/task-specs/_build-common.md`, the task spec `docs/task-specs/B1.md` and the author's note
   `docs/notes/B1.md` (all three rounds, including "ARCHITECTURE §4 contradictions and gaps").
2. `docs/ARCHITECTURE.md` §2.1–2.2, **§4 (all of it)**, §5.2, §7.2–7.3, §7.7, §14 (Sync primitives row);
   `docs/adr/0003-local-first-data-and-sync.md` and `docs/adr/0007-sync-refinements.md`.
3. `docs/notes/A1v.md` issues 4, 5, 6 and 7: the architecture review findings that B1 must satisfy.
   - **#4.1:** `updatedAt = prev ? max(now, prev.updatedAt) : now`, so `merge(a, stamp(a)) = stamp(a)` holds when the
     clock steps back.
   - **#4.2:** `MAX_HLC_MS` and a typed overflow error, so no HLC ever has 14 digits; arbitraries leave room for `succ`.
   - **#4.3:** untouched additive defaults stay unstamped (fix round 2).
   - **#5:** the write-group table, and the rule that no `superRefine` spans two merge units.
   - **#6:** the import rules, with exactly two extra edges (`core/text` → `core/schema/common.ts`;
     `core/nutrition` → `core/body`).
   - **#7:** `checkIns.goal`, the planned-set snapshot, `PlannedSet.distance`; per-muscle freshness is
     `settings.freshnessResets` (the coordinator kept that name).
4. The diff. Read every changed file, tests included.

## Do
1. Run `npm run ci` once and record the result (tail of the output). If it fails, say exactly where.
2. **Deliverables 1–14 of the spec.** Check each one: present, complete, behaving as specified. List anything
   missing.
3. **Merge laws.**
   - Do the property tests really exercise conflicts? Generators that rarely produce the same id, overlapping units,
     equal HLCs, unknown fields, tombstones or `v` above the known version make a law vacuous. Read the arbitraries
     and say how often each case occurs.
   - If in doubt, write your own fast-check probe that forces those cases:
     - commutativity, associativity, idempotence;
     - `merge(a, stamp(a, …)) = stamp(a, …)` with `now` behind `prev.updatedAt` and behind `prev.hlc`;
     - a causal stamp beating a future-dated unit;
     - delete, restore and resurrect;
     - ties broken by canonical JSON;
     - unknown fields surviving.
   - Check that merge upcasts first, rejects mismatched ids, and merges raw when `v` is above the known version
     (§4.7).
4. **HLC (§4.3).**
   - Parse, format, compare, max, `tick`, `recv` and `succ`.
   - The 4-hex counter carry. Monotonic under any `now` sequence, including backwards clocks.
   - The `future` flag beyond `now + 24 h`.
   - A1v #4.2: what happens at `9999999999999-ffff-…`, and with `now` above `MAX_HLC_MS`? Is the overflow error typed
     and tested?
   - Does every HLC the code can produce match `HLC_RE`?
5. **Canonical JSON and size.**
   - Key order by UTF-16 code unit; `-0` → `0`; shortest round-trip numbers.
   - Typed errors for non-finite numbers and non-plain values: `Date`, `Map`, class instances, `undefined`, sparse
     arrays, `BigInt`, symbols.
   - An own `__proto__` key (from `JSON.parse`).
   - Lone surrogates: does the UTF-8 byte length agree with what `TextEncoder` produces for the canonical string?
   - `MAX_RECORD_BYTES` measured on the stamped record, envelope included, just under and just over.
6. **Stamp (§4.5).**
   - Unchanged units keep their HLC; `deleted` is its own unit.
   - The causal `succ` rule.
   - The fix-round-2 additive-default rule: compare against `applyDefaults(table, prev)`.
   - The author's caveat: the rule protects a **nested** additive field only if writers pass the object through
     without deep-filling defaults. After release, a new field inside an existing object unit (like
     `settings.training`) would be clobbered by the next edit of that unit. Do you agree? Should ARCH §4.7 say
     "after release, add fields only as new top-level fields, or bump `v` with an upcaster"?
   - `RecordTooLargeError` carries the table and the byte count.
7. **Write groups and refinements (§4.4, A1v #5).**
   - Compare `WRITE_GROUPS` with the A1v #5 table (names carry the `g:` prefix). The table includes `g:metric`,
     `g:pause` and `g:source`.
   - Then scan **every** `superRefine` in every table. List each rule with the merge units it reads. Any rule that
     reads two units can turn a merge of two valid records into an invalid one: prove it with a concrete pair.
   - Check that the envelope rejects top-level keys containing `:` (fix round 1), and that `unitsOf` treats unknown
     fields and `deleted` as their own units.
8. **Schemas vs §4.9, field by field, all 16 tables.**
   - `z.looseObject` at every level, so unknown nested fields survive a round trip.
   - No optional keys except `Nutrients`. C0 bounds (`Name`, `Note`, `measure`, ids).
   - Array maximums; singleton ids; logical keys per §4.10; `v` = 1; `defaults`.
   - The B1 additions: `checkIns.goal`, `target.sets: PlannedSet[]`, `PlannedSet.distance`,
     `settings.freshnessResets`, `settings.training.readinessPrompt` (default false), and the `bodyMetrics` kind/unit
     check.
   - List every place where the schema and §4.9 disagree, and say which side is right.
9. **Logical-key dedupe (§4.10).** Deterministic and independent of input order. Tie-breaking documented.
   Tombstones handled as §4.10 says. Returns writes as data and never touches storage.
10. **Upcasters (§4.7).** The chain transforms fields **and** `fieldHlc` keys and never stamps. v1's chain is empty.
    The test-only fixture proves the mechanism.
11. **ESLint (§2.1).**
    - The core rules match §2.1 plus exactly the two A1v #6 edges, and `allowedFiles` blocks every other `schema/`
      path for `core/text`.
    - `fast-check` only in tests and `testing/`. B0's rules are intact.
    - Probe it yourself with temporary files (see Hard rules); stdin linting gives false "allowed" results.
    - Production code never imports `testing/`.
12. **Record sizes.** The author measured (limit 40,960 bytes):
    - 12 slots × 6 planned sets = 17,653 bytes;
    - 40 slots fit at most 2 planned sets each, 20 slots at most 11;
    - both maximums together = 124,949 bytes.

    `Suggestion.reason` is a 2,000-character `Note`, but B1b's progression engine returns short reason codes
    (`reset`, `targetRpe`, `repeat`, `increaseLoad`, `capped`, `increaseReps`; see
    `packages/core/src/training/progression.ts`). The coordinator is considering:
    - (a) `Suggestion.reason` becomes a code (`z.string().min(1).max(32)`, not an enum, so a newer client's codes
      survive). The UI localizes it.
    - (b) Keep `WORKOUT_EXERCISES_MAX` 40 and `PLANNED_SETS_MAX` 20 as validation bounds.
    - (c) B6a never loses input to `RecordTooLargeError`. It checks the size before applying an edit, keeps the
      previous record, disables the control that would overflow, and the routine editor refuses a routine whose
      workout snapshot would not fit.

    Recompute the worst realistic cases with (a). Do the same for the other array-heavy tables: `recipes` and
    `savedMeals` items carrying full `NutritionSnapshot`s with portions, `programs` days × slots × sets, and
    `routines`. Say which ones a normal user could hit, and recommend bounds.
13. **Integration preview (read-only).**
    - `git merge-tree --write-tree HEAD Kav1n/b1b-domain-math`: B1b's fix round 2 moved `KCAL_PER_GRAM` and
      `LABEL_ENERGY_TOLERANCE` into `core/units` and added `core/text/{decimal,food-lines}.ts`.
    - `git merge-tree --write-tree HEAD Kav1n/b2-data-pipeline`: B2 adds `schema/catalog.ts`,
      `nutrition/gtin.ts`, `text/normalize.ts` and index export lines.

    List the conflicts and any lint rule those branches would break.
14. **The author's "ARCHITECTURE §4 contradictions and gaps" and open issues.** Say for each whether you agree and
    whether the proposed ARCH text is right.
15. Where you claim a bug, prove it: a failing input, a quoted line, or a probe you ran (put its essential lines in
    the review).

## Output: `docs/notes/B1-review.md`
- First line: `VERDICT: PASS` or `VERDICT: FIX NEEDED`.
- The `npm run ci` result.
- Numbered issues, most severe first. For each: **severity** (blocker / major / minor / nit), **file:line**,
  **what is wrong**, **evidence**, **suggested fix**.
- Missing deliverables (if any).
- Your recommendation on record sizes (Do 12), with numbers.
- Your verdict on each of the author's ARCH contradictions and gaps.
- "Checked and fine": what you verified and found correct, so the coordinator knows your coverage.
- Mark anything you could not verify as **unverified**.

Time box: 75–100 minutes. Then report with `worker_done`: the verdict, issue counts by severity, and the top 3
issues in one line each.
