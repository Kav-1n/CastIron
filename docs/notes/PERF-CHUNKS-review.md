# PERF-CHUNKS review — partial review, verdict open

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

## Review so far
Passed: typecheck, `LINT_BASE=587fd104 npm run lint:changed`, `npm run test:scripts` (54/54), db Vitest from root.
Diff read (`587fd104..7f436280`): `useDayTargets` moved from `db/hooks.ts` to `db/targets.ts` with an identical body;
`db/index.ts` still exports it, so the public `@/db` API is unchanged; no cycle seen (targets.ts does not import hooks).
Groups were moved to `CODE_SPLITTING_GROUPS`; dead alternatives removed (`ui/ErrorBoundary`, `db/readOnly`, `wifi-off`).
No blocking issue found yet.

## Still needed
1. `npm run build`, `check:bundle` (headroom, no looser budget), `perf:chunks` via heavy.sh.
2. At least two throwaway mutations that make `perf:chunks` or its test fail, restored with `git checkout -- <file>`.
3. Browser specs: `chunk-unload`, `chunk-recover`, `shell` on desktop-chromium and iphone-webkit.
4. `git merge-tree --write-tree` against Kav1n/feat-fitness-nutrition-app and the listed local branches.
5. Confirm Zod/table schemas stay out of the initial route and acyclic order from the build report; check budgets in
   `scripts/perf/route-chunks.ts` and `check-bundle.ts` did not get looser.
6. Final verdict and findings with file:line.
