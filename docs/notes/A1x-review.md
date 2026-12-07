VERDICT: FIX NEEDED

# A1x review (architecture amendment pass, docs only)

Reviewer: independent reviewer (different model family from the author, gemini-4-carbon). Range reviewed:
`git diff 04beb0b..6ee2d26` (A1x's commit). Code truth was checked against the merged worktree (`1c13ead`, which
includes the B4a follow-up `d4db8bc`/`60e69ef` and U1f `ce06003`). Contract: `docs/task-specs/A1x.md`
("Record; do not decide").

| Severity | Count |
|---|---|
| blocker | 0 |
| major | 2 |
| minor | 8 |
| nit | 4 |

## Summary

A1x is a careful pass. All 43 items (A.1 to E.7) have a row in `docs/notes/A1x.md`; the ADR rule holds (five
ADRs, pure additions below a new `## Amendments` heading, 0 deletions); only allowed paths changed; added lines
have LF endings, no trailing spaces and none longer than 120 columns; the §3.3 route table matches
`docs/design/ia.md` route for route (34 routes each, `/settings` vs `/settings[/$section]` aside); and the 32
Changelog rows check out against their sources except where listed below. Roughly 300 backticked identifiers
and about 60 numeric limits were checked against the merged code. Two wrong contracts remain (both in the
sections that name built code), plus minor items and the fix-round list for the coordinator's answers.

Top issues:
1. major: ARCH §8.2 `GET /api/health` lists two `limits` fields the server does not return.
2. major: ARCH §5.5 names five `ImportErrorCode` values that do not exist in `transfer.ts`.
3. minor: several statements that are not yet true in code are stated as built (`__APP_VERSION__`,
   `worstCaseWorkoutBytes`, `useUpdateDeferral`), without an owner or "not built yet" marker.

## Issues

### Major

**1. [major] `docs/ARCHITECTURE.md:918` — `/api/health` response lists fields the server does not return.**
- Text: `limits: {maxChanges: 200, maxBodyBytes: 1048576, maxBlobBytes: 65536, maxBlobChars: 87382, pullLimit: 500,
  pullPageBytes: 2097152}`.
- Evidence: `apps/server/src/app.ts:82-87` builds `limits` from exactly `maxChanges`, `maxBodyBytes`,
  `maxBlobBytes` and `pullLimit`. The wire schema `HealthResponse` (`packages/core/src/sync/protocol.ts:311-322`)
  has the same four keys. The base text at `04beb0b` listed those four; A1x added `maxBlobChars` and
  `pullPageBytes` (both are `LIMITS` constants, but not part of the response). Not in the note's mismatch list.
  A B4b client that reads `health.limits.pullPageBytes` would get `undefined`.
- Fix: replace with
  `→ {ok, version, protocol, minClientVersion, limits: {maxChanges: 200, maxBodyBytes: 1048576, maxBlobBytes:
  65536, pullLimit: 500}}` and, if the two other values should stay visible, say they are `LIMITS` constants in
  `core/sync/protocol.ts` that clients import (they are in §4.11 already, ARCH:621-625).

**2. [major] `docs/ARCHITECTURE.md:730-732` — `ImportErrorCode` values are wrong.**
- Text: `ImportErrorCode` report (`IMPORT_TOO_LARGE`, `IMPORT_INVALID_JSON`, `IMPORT_UNSUPPORTED_FORMAT`,
  `IMPORT_UNSUPPORTED_VERSION`, `IMPORT_INVALID_TABLES`).
- Evidence: `apps/web/src/db/transfer.ts:129-139` defines
  `type ImportErrorCode = 'tooLarge' | 'notJson' | 'notExport' | 'unsupportedVersion' | 'badTables'`. The five
  `IMPORT_*` names appear nowhere in code, specs or notes (`git grep` over `apps packages docs`). Only
  `IMPORT_KEY_TOO_LARGE` (`transfer.ts:266`, a `message` string constant, not an error code) exists. B8 builds
  the import screen from this union and would write a `switch` on names that never occur. Not in the mismatch
  list; the Changelog row §5.5 (ARCH:1683) cites `transfer.ts` and `B4a.md` fix 1 #2 for it, but neither says it.
- Fix: replace the parenthesis with `(`'tooLarge'`, `'notJson'`, `'notExport'`, `'unsupportedVersion'`,
  `'badTables'`)` and keep `IMPORT_KEY_TOO_LARGE` as the per-record `message` constant (`ImportFailure.message`).
  The same lines are correct about `IMPORT_MAX_CHARS` = 100,000,000 (`transfer.ts:123`), `IMPORT_BATCH` = 500
  (`:121`) and the `1,000` failure cap (`IMPORT_MAX_FAILURES_LISTED`, `:125`).

### Minor

**3. [minor] `docs/ARCHITECTURE.md:628` — `worstCaseWorkoutBytes` is stated as an existing export.**
- Evidence: `git grep worstCaseWorkoutBytes -- packages apps` finds nothing. The helper is a future B6a deliverable
  (`docs/task-specs/B6a.md` D20; `docs/CHECKPOINTS.md:246`). Not in the note's mismatch list.
- Fix: write "B6a's `worstCaseWorkoutBytes` (not built yet)".

**4. [minor] `docs/ARCHITECTURE.md:727-728` and `:1454` — `__APP_VERSION__` is stated as a build-time global.**
- Evidence: the only define in `apps/web/vite.config.ts:32` is `__UPC_RELEASE__`. The note lists this as its
  mismatch 3, so the gap is known, but the ARCH text itself does not say "planned".
- Fix: see the fix round (coordinator answer, mismatch 3). Until then, say "planned; B8 adds it".

**5. [minor] `docs/ARCHITECTURE.md:296` and `:1367` — `useUpdateDeferral` listed as a `FeatureContributions` member.**
- Evidence: `apps/web/src/app/contributions.ts:105-113` (after the U1f merge) has no such member; the S1.md:180
  row assigns it to B8.
- Fix: append "(added by B8)" at both places.

**6. [minor] Changelog row §15 (`docs/ARCHITECTURE.md:1694`) — cites `package.json:18-28` for `data:check-dist`.**
- Evidence: `data:check-dist` is at `package.json:32`. No `backup` script exists yet (B3b is unmerged).
- Fix: cite `package.json:32` and B3b.md for the backup script.

**7. [minor] Changelog row §3.4 (`docs/ARCHITECTURE.md:1674`) — cites `contributions.ts:1-95`.**
- Evidence: after the U1f merge the interface is at `contributions.ts:105-113`. Stale only because of the
  merge; not an author error.
- Fix: cite `contributions.ts:105-113`.

**8. [minor] Changelog row §3.3 (`docs/ARCHITECTURE.md:1673`) — wrong source for the `?returnTo=` on scan.**
- Evidence: `docs/design/ia.md` has no `returnTo`. The sources are `docs/task-specs/B5b-1.md:48` and
  `docs/design/screens/food.md` (the new `returnTo` section). The ARCH text at `:244` is correct.
- Fix: cite those two files instead of `ia.md`.

**9. [minor] `docs/ARCHITECTURE.md:1437` — "axe on every main screen" contradicts the gate.**
- Evidence: the ADR-0002 amendment and PRD §10 #2 say "every primary screen and open dialog".
- Fix: "axe on every primary screen and open dialog".

**10. [minor] `docs/notes/A1x.md` — mismatches 4-6 are stale; "every citation verified" is too strong.**
- Evidence: mismatch 4 (`contributions.ts` B7a comment) was fixed by the coordinator; mismatch 5 (ESLint gaps) by
  `60e69ef`; mismatch 6 (`wrangler.jsonc` deploy steps lack `data:check-dist`) is fixed in the merged tree. The
  note also claims all citations were checked, but issues 1, 2, 6 and 8 above show otherwise. Stale only because
  of the merge for 4-6.
- Fix: mark 4-6 "resolved" and say "citations spot-checked".

### Nit

**11. [nit] `docs/notes/A1x.md:109`, `:111`, `:203` are over 120 columns.** Rewrap at 115-120.

**12. [nit] ADR-0005 amendment and ARCH §10 cite `protocol.ts:182-188` for the KDF.**
- Evidence: `V1_KDF` is `protocol.ts:182`, `Kdf` is `:185-190`, `WrappedDek` is `:171-173` (cited as `169-179`).
- Fix: cite `:171-190`.

**13. [nit] Changelog header row (`docs/ARCHITECTURE.md:1667`) — cites `B2.md:62-65` for 13,390 foods / 900.**
- Evidence: the counts are at `B2.md:66`, `:295` and `:327`.

**14. [nit] Changelog `stamp.ts:148-156` is shorter than the `148-169` range used in the ADR-0007 amendment.**
- Fix: use `148-169` in both places.

## Checks performed (results)

1. Coverage: PASS. `docs/notes/A1x.md` has 43 rows (A.1-A.8, B.1-B.12, C.1-C.6, D.1-D.10, E.1-E.7); each is
   in ARCH, an ADR, PRD or design, or in the open questions. No item is silently missing.
2. Sources: all 32 Changelog rows (`ARCHITECTURE.md:1667-1698`) opened. Wrong or loose citations are issues
   6, 7, 8 and 13. No invented decision found.
3. Code truth: about 300 identifiers and 60 limits checked. Wrong contracts are issues 1 and 2; names not yet built
   are issues 3, 4 and 5.
4. ADR rule: PASS. ADRs 0002, 0003, 0004, 0005 and 0007 are pure additions below `## Amendments` (0 deletions;
   +14, +11, +28, +34, +18 lines).
5. Scope: PASS. 17 files changed, all in the allowed paths. No code, coordinator-owned or other spec files.
6. Consistency: one wording conflict (issue 9). The §3.3 route table matches `ia.md` (34 routes), the sync
   triggers match ADR-0003, and the §8.1 error precedence matches the code.
7. Note quality: the three open questions lack a decision before `6ee2d26` (STATUS.md:98 for the licence).
   Staleness is issue 10.
8. Format: added lines in ARCH, ADRs, PRD and design are LF, with no trailing spaces and none over 120 columns.
   The note has three long lines (issue 11). `ARCHITECTURE.md:305` is 123 columns but predates A1x.

## Fix round: apply coordinator answers

Source: `docs/CHECKPOINTS.md`, entry "2026-12-06 20:10 EST" (lines 585-614).

- **Mismatch 1 (`G_PER_OZ`).** Code is the truth: oz to g is `lbToKg(qty / 16) * 1000`. ARCH §4.8 (`:471`) names
  no export, so no ARCH change. The note's mismatch 1 and the A.6 row become "resolved: code truth". The
  Changelog and ADRs do not name `G_PER_OZ`.
- **Mismatch 2 (`parseRecord`).** `parseRecord` rejects old versions as `outdated`; callers upcast first via
  `core/sync/upcast.ts`. ARCH §4.7 (`:428-435`) and the Changelog row (`:1679`) already say so; no ARCH change.
  Mark the note's mismatch 2 resolved. The ADR-0007 amendment does not say `parseRecord` upcasts.
- **Mismatch 3 (`__APP_VERSION__`).** Change `:727-728`, `:1454` and the §5.5 Changelog row (`:1683`) to "B4b reads
  the version `boot()` already receives; B8 switches to `__APP_VERSION__`".
- **Mismatches 4, 5, 6.** Fixed in code or config; mark them resolved in the note (issue 10).
- **Open question 1 (B2b `needs`).** B2c records B2b's final counts. Update §2.1 (`:150`), §11.1 (`:1245-1248`),
  §11.4 (`:1315-1317`) and the Changelog §11 row (`:1690`) once B2b merges.
- **Open question 2 (`400`/`413` before the in-batch `401`).** Accepted as built. Add to §8.1 (`:903-910`) and
  §9.3 (`:1098-1100`): "Clients treat `401` as session expiry wherever it appears and never rely on `401`, `403`
  or `413` precedence." Mark the question resolved in the note.
- **Open question 3 (licence).** A user decision before L1 (STATUS.md:98). Stays open. No change.
- **Spec gap 1 (boot wiring).** Settled: B4b adds an optional `startSync` hook in `app/boot.ts` and registers
  `setForeignRetry` when the engine starts. Update the §3.2 sequence line "if syncIdentity exists, join leader
  election" (`:211`) and §5.4 (`:722`).
- **Spec gaps 3 and 4.** Sent to B4b (account reset clears `pendingBatch`, `recordSeq`, `cursor` and `foreign`
  before `enqueueAllSynced()`). §5.3 (`:713`) already says so. Mark resolved.
- **Spec gaps 5, 6, 7, 8.** B5a (`gPerMl`), B6a.md item 15, a B5c proposal, and Q1.md. Mark resolved in the note
  and renumber the open questions.

## Not verified

- A full line-by-line comparison of every ARCH §§8-9 sentence against `apps/server/src`. Checked: pipeline order,
  health, `LIMITS`, rate limit, `pull`, `originCheck`/`hostCheck`, config secrets and loopback.
- §12 `_headers` line numbers (`apps/web/public/_headers:34-39`) and the `maxEntries` 200 / 8 MiB precache values.
- §9.5 and §9.7 job timings.
- Text owned by unmerged tasks (B2b, B3b, B4b, B5a): compared to their specs only, not to code.
- The §18 task-graph rows against `docs/TASKS.md`, and the §16 budget numbers against `Q4.md`.
- The `food.md` "Back to form" copy against B5b-1.md, and the `gymAdapt` size figures (taken from the B1d/B6b notes).
- Numeric values were spot-checked, not all compared.
- Prettier and lint were not run (docs only); `npm ci` was not run (forbidden).
- The per-file format check of the ADRs, PRD and design relied on an earlier script run that flagged no added
  lines; the note and ARCH were checked directly.
