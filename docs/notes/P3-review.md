VERDICT: PASS

# P3 review (polish round 3, Gemini Neon, `71848e6` on `Kav1n/p3-polish`)

Reviewer: Antigravity (independent). Reviewed tree: `Kav1n/p3-review` at `b8fc0b6` = integration `d658642` (CH-1 merged) + `origin/Kav1n/p3-polish` (clean merge). Diff reviewed: `git diff d658642...HEAD` (19 files).

**Counts: blocker 0, major 0, minor 0, nit 3.**

## Issues

All three are nits. None blocks merge.

1. **Nit — `apps/web/src/features/nutrition/diary/DiaryPage.tsx:114`: `sectionKeepsHeading` is a heuristic that depends on `groupEntries` keeping empty named sections.**
   - `section !== undefined && rows.length > 1 && section !== 'other'` is correct today. `groupEntries` (`EntryList.tsx:51-56`) emits a group for every configured section even when it is empty, so a named heading survives deleting its last entry while other rows exist. Only the synthetic `other` group and the whole-day `EmptyState` remove the heading.
   - I checked the multi-section case (the only entry of section A deleted while section B has entries). Heading A stays rendered, so focus on it is right. I raised that case as a hypothesis and it did not hold.
   - The heuristic would break silently if a future change hides empty sections.
   - Concrete fix, optional: at refocus time, pick the heading only if it is still connected after the live query settles. Or keep a one-line comment at the `groupEntries` call site pointing to this coupling.
   - Related: the new test (`DiaryPage.test.tsx:320`) only covers the single-entry-day path. Neither the `other` group case nor a multi-section day is pinned.

2. **Nit — `apps/web/src/db/housekeeping.ts` / `housekeeping.test.ts`: the sweep uses a new 24 h constant, not the Undo constant, while names say "Undo window".**
   - The test title says "older than the Undo window". `DISCARDED_DISMISSAL_TTL_MS` is 24 h, and `DEFAULT_UNDO_DURATION_MS` (8 s) lives in `ui/Toast.tsx`.
   - `db/` cannot import `ui/`, and Undo toasts can be pinned, so 24 h is a defensible deviation. The author documented it in the note.
   - Fix, optional: reword the test title to "older than the dismissal TTL (24 h)".

3. **Nit — `apps/web/src/sync/engine.test.ts:445` (the `@ts-expect-error` guard) runs only under `tsc`.**
   - At runtime under Vitest the test is trivially green. The guard is enforced by `npm run typecheck`, because `apps/web/tsconfig.json` includes tests.
   - I proved it fails there (break 1b below). Nothing to change; just keep `typecheck` in the gate.

## Per-item verdicts (the coordinator's list)

1. **`attentionCode` required at publish sites: OK.**
   - `EngineStatusUpdate` is a discriminated union. `needsAttention` has a required `message: string` and `attentionCode: SyncAttentionCode`. Every other state has `message: null` and `attentionCode: null`.
   - All ~15 `publish(...)` sites in `engine.ts` pass it explicitly. There is no `as` cast in `engine.ts`.
   - `{ ...status, pending }` at `engine.ts:475` is a pending refresh of an already-stored `SyncStatus` and preserves the code.
   - Break 1a and 1b below: both fail under tsc.
2. **`parseSyncStatus`: OK.**
   - An unknown string maps to `'other'`. A number, boolean or object returns `null`. `null`, `undefined` and valid codes pass through.
   - Break 2 fails `status.test.ts`.
3. **`RouteErrorScreen.test.tsx`: OK.**
   - Real `guardLazyRouteComponent(lazyRouteComponent(...))` inside `CatchBoundary` and `Suspense`.
   - First failure: one `reload()`, the sessionStorage flag is set, no screen. After `resetRouteChunkGuardForTests()`, the second failure shows the screen with no second reload.
   - The screen is queried by role and accessible name. `Try again` recovers. The `pagehide`/`pageshow` reset rule is tested.
   - The reload stub dispatches `pagehide`, as a real browser does. The only `app/` file in the diff is this test.
4. **`check:bundle` shell-shared cycle check: OK.**
   - It does a BFS over static imports (normalised with `posix`). It is transitive, and dynamic imports are ignored (tested).
   - Failure is one `FAIL:` line with the chain. The real graph passes: `Shell-shared static import graph: acyclic (1 chunk)`.
   - Break 4 (cycle branch disabled) fails the `test:scripts` test (26/27).
   - `apps/web/vite.config.ts` is unchanged against `d658642`: the diff is empty.
   - **I agree to keep `strictExecutionOrder` off.** The author measured +97.22 KB gzip, 280.22 against a 200 KB budget, plus 35 forbidden initial modules. I did not re-measure; the P3 note's table is plausible and consistent with the budget headroom of 17 KB.
5. **K33 comment in `e2e/fixtures/nutrition/axe.ts`: OK.** Comment only.
6. **`sweepDismissedOrders`: OK.**
   - Discarded older than the TTL is swept. A discard exactly at the boundary is kept (`at < cutoff`). Recent discards, completed and active workouts are kept. Missing or deleted workouts are swept.
   - A `null` `discardedAt` is kept, which is the conservative choice. `endedAt` falls back to the `g:lifecycle` field HLC or the record HLC.
   - `endedAt` is epoch ms, so time zones are irrelevant. A forward clock jump of more than 24 h could sweep a recent discard's row, but that is harmless: `discardWorkout` already clears the rows at discard time, and Undo re-creates them with `setDismissedOrdersMap`. A backward jump only delays the sweep.
   - Break 6a (sweep all discarded) and 6b (sweep completed too) both fail `housekeeping.test.ts`.
7. **Update-check strings: OK.**
   - Exact wording with contractions: offline `You're offline. Check again when you're connected.`, failed `Couldn't check for updates. Try again later.`, unsupported `Update checks aren't available in this browser.`, upToDate `You have the latest version.`.
   - Diagnostics `UPDATE_CHECK_MESSAGES` reuses these four from `SETTINGS_COPY.updateCheck` and keeps its own `waiting` and `throttled` lines. Only the named blocks changed (plus the import).
   - The old strings remain only in historical notes (`docs/notes/K37.md`, `K38.md`). No test or e2e spec still pins them.
8. **`focusAfterDelete`: OK.**
   - Sibling row first, then the heading only when the section stays rendered, then `main[tabindex="-1"]`, then `[data-diary-heading]`.
   - Break 8a (main fallback removed) and 8b (heading always kept, the old behaviour) both fail the new test. `e2e/nutrition-diary.spec.ts` passes 6/6. See nit 1 for the coupling.
9. **`progress/chrome.tsx` uses `@/lib/useCurrentDay`: OK.**
   - It is a re-export. `todayDay()` is used on both sides, so the date format is identical.
   - The old local hook was frozen for the life of the page. The shared hook adds midnight rollover and wake-up refresh, which is the intent of the item. The local hook is deleted and the unused imports removed.
   - The test crosses midnight with fake timers (23:59:30 to 2026-06-16). Break 9 (frozen hook) fails it. Typecheck passes, so all `useToday` consumers compile.

## Commands run and results (worktree `p2b-review`, port 4985, `nice -n 10`)

| Command | Result |
|---|---|
| `npx prettier --check` on the 18 changed non-md files | PASS |
| `LINT_BASE=d658642 npm run lint:changed` | PASS (18 files, no output of errors) |
| `npm run typecheck` | PASS (server, web, core, data, root, e2e) |
| `npm run build` | exit 0 |
| `npm run check:bundle` | PASS: TOTAL 542.97 KB raw / **183.00 KB gzip** (17.00 KB headroom), preload lists 0.08 KB, shell-shared acyclic (1 chunk) |
| `npm run test:scripts` | 27/27 pass |
| Vitest: `apps/web/src/sync`, `settings-screens.test.tsx`, `GeneralSettingsSection.test.tsx`, `RouteErrorScreen.test.tsx`, `housekeeping.test.ts`, `DiaryPage.test.tsx`, `chrome.test.tsx` (`--maxWorkers=2`) | 22 files, 309 tests, all pass |
| `e2e/route-error.spec.ts` (desktop-chromium, 1 worker, one run per spec) | 1 passed |
| `e2e/sync.spec.ts` | 4 passed, 1 skipped (by the spec) |
| `e2e/nutrition-diary.spec.ts` | 6 passed |

### Break proofs (one change each, reverted with `git checkout -- <file>`; `git status` clean afterwards)

| # | Change | Result |
|---|---|---|
| 1a | Deleted the `attentionCode` line at the `staleKey` publish site, `engine.ts:237` | `tsc -p apps/web/tsconfig.json`: `engine.ts(233,23) TS2345 ... Property 'attentionCode' is missing` |
| 1b | `attentionCode?:` optional on the `needsAttention` variant, `engine.ts:78` | `tsc`: `engine.test.ts(445,5) TS2578 Unused '@ts-expect-error' directive` |
| 2 | Unknown string code returns a non-`'other'` value (`statusShare.ts:50`) | `status.test.ts`: 1 failed (`maps an unknown string attentionCode ... to other`), 18 passed |
| 6a | `return true` for every discarded workout (`housekeeping.ts:160`) | `housekeeping.test.ts`: 1 failed, 14 passed |
| 6b | Also sweep completed workouts (`housekeeping.ts:162`) | `housekeeping.test.ts`: 1 failed, 14 passed |
| 8a | Removed the `main[tabindex="-1"]` fallback line | `DiaryPage.test.tsx`: 1 failed (`returns focus to main[tabindex=-1] ...`), 18 passed |
| 8b | `sectionKeepsHeading = section !== undefined` (old behaviour) | same test fails |
| 9 | `useToday` replaced by a frozen `useState(() => todayDay())` | `chrome.test.tsx`: 1 failed |
| 4 | Cycle detection disabled (`if (false && foundPath !== null)`) | `test:scripts`: 26/27 (1 failed) |

(The `tsc exit 0` lines in my script log are a `head` pipe artefact. The error text above is the real tsc output.)

## Checked and fine

- Scope: the 19 changed files match the allowed list. No file in `ui/`, `lib/`, `features/training/`, `packages/`, `apps/server`, root configs, `package.json` or coordinator docs was touched. The only `app/` file is `RouteErrorScreen.test.tsx` (test only). `apps/web/vite.config.ts` is unchanged. `chrome.tsx` and `DiaryPage.tsx` edits stay inside the named function bodies and imports.
- The author's note (`docs/notes/P3.md`) matches the code. Its Vitest figure (24 files, 327 tests) covers two extra files (`TodayCard`, `OverviewPage`) that I did not run; my 22 files all pass.
- The initial-route bundle is unchanged at 183.00 KB gzip.

## Unverified

- The `strictExecutionOrder` measurement (+97.22 KB gzip) is the author's; I did not re-run it.
- Only desktop-chromium was run, as instructed. No WebKit, no repeat or flake loops, no real-device check of the focus behaviour with a screen reader.
- The Diagnostics update-check path was reviewed by reading and by the settings tests, not by a browser run.

## Statement

**No full CI was run.** The coordinator's batch CI is the gate. I ran the targeted checks listed above instead: prettier, `lint:changed`, typecheck, build, `check:bundle`, `test:scripts`, the targeted Vitest set, three single-spec Chromium E2E runs, and the break proofs.
