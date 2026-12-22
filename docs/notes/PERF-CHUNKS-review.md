# PERF-CHUNKS review — verdict: PASS WITH NITS (0 blocking, 0 major, 3 nits)

## Question: do the 86 failing `apps/web/src/db` tests come from PERF-CHUNKS?

**No.** They come from the working directory the tests were started in, not from the change.

- `src/db/import-rules.test.ts` (80 failures) and `src/db/eslint.security.test.ts` (6) lint sample code with
  typed ESLint rules. When Vitest is started from `apps/web/` (`cd apps/web && npx vitest run src/db`), the
  parser resolves the file as `<root>/apps/web/apps/web/src/main.tsx` and fails with
  `Parsing error: ESLint was configured to lint .../apps/web/apps/web/src/main.tsx with type information from
  parserOptions.project` (test text: `AssertionError: Unexpected fatal parse error for sample`).
- Started from the repo root (`npx vitest run apps/web/src/db/...`, as `npm test` does) they pass.

| Ref | cwd | Result |
|---|---|---|
| 7f436280 | apps/web | 2 files failed, 86 tests failed (repeats) |
| 7f436280 | repo root, 3 runs | 143/143 pass each time |
| 587fd104 (base) | apps/web | 2 files failed, 86 tests failed (same) |
| 587fd104 (base) | repo root | 143/143 pass |
| Kav1n/feat-fitness-nutrition-app | apps/web | 86 tests failed (same) |

All with `--maxWorkers=2`, Node 26 via nvm, load ~0.2 on the 4-CPU server. Other 29 db files pass in both places.
The earlier review run used `apps/web` as cwd, which caused the 86 failures; nothing was fixed.
Suggested nit for the repo (not PERF-CHUNKS): the two tests depend on cwd; document "run Vitest from the root".

## Verdict: PASS WITH NITS (blocking 0, major 0, nits 3)

Reviewed `587fd104..7f436280` (author branch `Kav1n/perf-chunks`).

### Done-test answers
1. **Split correct and acyclic:** yes. Groups now live in `CODE_SPLITTING_GROUPS` (`apps/web/vite.config.ts`),
   emitted into `chunk-modules.json`. `check:bundle` reports "Shell-shared static import graph: acyclic"; `perf:chunks`
   reports Today graph `cycles 0`, depth 3/4, 5/6 lazy reachable, deepest path today-cards -> today-shared -> schema-zod.
   New leaves `ui-surfaces` (Card/Banner + 3 icons) and `ui-controls` (React Aria form/radio/meter) sit below `today-shared`.
2. **`useDayTargets` move:** same body, now in `apps/web/src/db/targets.ts` (new `useLiveQuery` import from
   `dexie-react-hooks`, already in `db-open`); `db/index.ts` still exports it from `@/db`; `hooks.test.tsx` import
   updated; no import cycle (targets.ts does not import hooks.ts). Callers (`NutritionCard`, `DiaryPage`) use `@/db`,
   and the tests that mock `@/db` are unaffected. Behaviour identical.
3. **Zod/table schemas out of initial route:** yes. `check:bundle` PASS, initial gzip 183.89 KB / 200 KB
   (16.11 KB headroom), 10 initial chunks (budget lowered 13 -> 12).
4. **Budgets looser:** none. `MAX_INITIAL_JS_CHUNKS` 13 -> 12; new per-route lazy-closure caps added; `check-bundle.ts`
   change is only report parsing. No Playwright config or e2e change.

### Measured route closures (lazy gzip, from `perf:chunks`; cap in parentheses)
MoreHub 7.07 KB (8.50), SettingsHost 3.77 (4.80), AboutPage 4.71 (6.00), General/Privacy/Storage settings
67.5/63.0/62.7 (78/73/73), LicensesPage 73.1 (85), DiagnosticsPage 137.7 (158), sync engine 60.3 (70).
Base had `/more` ~119 KB and `/settings` ~116 KB (the author's note and the mutation below confirm 119.30/116.01 KB when
the split is undone).

### Findings (nits)
1. `scripts/perf/route-chunks.ts:250` comment says DiagnosticsPage measured 137.26 KB; the build gives 137.74 KB
   (cap 158 KB is fine). Stale number only.
2. `apps/web/vite.config.ts:76-77` doc comment says `ui-controls` ~24 KB gz and `schema-zod` ~45 KB gz; the build gives
   15.77 KB and 42.61 KB. Stale numbers only.
3. Caps are about 15-20 % above measured (e.g. MoreHub 8.50 vs 7.07 KB); a regression of ~1.4 KB on `/more` would pass.
   Tighter caps would be better but are not wrong. Also (repo, not this change): `import-rules.test.ts` and
   `eslint.security.test.ts` only pass when Vitest starts from the repo root.

### Mutations (throwaway, on detached 7f436280, restored with `git checkout -- apps/web/vite.config.ts`, worktree clean after)
- **A, dead alternative** (`ui/(?:Card|Banner)` -> `ui/(?:Cardx|Banner)` in `ui-surfaces`), rebuild, `perf:chunks`:
  exit 1, `FAIL: Chunk group "ui-surfaces" alternative "apps/web/src/ui/Cardx\.tsx$" matched no module in the build`.
- **B, pull today-shared into the light routes** (removed `Card|Banner` from `ui-surfaces`, added it to the `today-shared`
  alternative), rebuild, `perf:chunks`: exit 1; MoreHub 119.30 KB (cap 8.50), SettingsHost 116.01 KB (cap 4.80),
  AboutPage and the settings sections also fail; "pulls forbidden chunk(s): schema-zod, today-shared, ui-controls".
Both guards are real. Clean tip after rebuild: `perf:chunks` exit 0.

### Commands and results (7f436280; server 4 CPU; Vitest from repo root)
| Command | Result |
|---|---|
| `npm run typecheck` | pass |
| `LINT_BASE=587fd104 npm run lint:changed` | pass (9 files) |
| `npm run test:scripts` | 54/54 |
| Vitest `apps/web/src/db` from repo root | the 2 cwd-dependent files pass 143/143; from `apps/web` 86 fail on all refs (see above) |
| `heavy.sh npm run build` | ok |
| `npm run check:bundle` | PASS, 183.89 KB gzip, 16.11 KB headroom, acyclic |
| `npm run perf:chunks` | exit 0 |
| Playwright, one spec at a time, `--workers=1 --retries=0` | chunk-unload chromium 5 passed + 1 skipped, webkit 6 passed; chunk-recover chromium 2 passed, webkit 1 passed + 1 skipped; shell chromium 26 passed, webkit 26 passed |

### Merge-tree (`git merge-tree --write-tree`, 7f436280 vs each tip; nothing resolved)
Clean: feat-fitness-nutrition-app, perf-k96c, wipe-epoch, clock-parse, pal-note, catalog-notice, wipe-xtab,
test-fd9-type, k99-ready.
**Conflict: `Kav1n/perf-k96d`, `apps/web/vite.config.ts` only.** K96d edits the old single-regex `today-shared` entry
(`db/(?:derived|hooks|photos|readOnly|targets|write|read/(?:catalog|records)|derived/.*)\.ts$`) to add two new modules,
`catalogExerciseList` and `versionedRead`; PERF-CHUNKS deleted and split that entry, so git cannot place the hunk.
How to combine: keep PERF-CHUNKS' `CODE_SPLITTING_GROUPS` and re-apply K96d's two names by hand. Both new modules import
only `db/meta`, `db/open`, `db/schema` (db-open) and `db/read/records` / `db/read/catalog` (schema-zod) plus
react/dexie-react-hooks, so they are leaves above `schema-zod` and acyclic wherever they go. Recommended: add them to the
`schema-zod` DB alternative next to `hooks|photos|write|read/(?:catalog|records)`, i.e.
`db/(?:catalogExerciseList|hooks|photos|versionedRead|write|read/(?:catalog|records))\.ts$`. Putting them in `today-shared`
(as K96d did) is also acyclic, but then any light route that imports them would pull today-shared again, which the
`/more` and `/settings` guards forbid. Do NOT paste K96d's old alternation back into `today-shared`, because
`hooks|photos|write|read/...` there would overlap the `schema-zod` entries (which group wins an overlapping module depends on Rolldown group order; not verified here). K96d also changes
`db/meta.ts` and `db/schema.ts`, which are in the initial `db-open` chunk: after the merge rerun `check:bundle` (16.11 KB
headroom now) and `perf:chunks` (dead-alternative and light-route checks) and confirm `/more` and `/settings` stay within
caps. This combination was not built; it is a recommendation.
