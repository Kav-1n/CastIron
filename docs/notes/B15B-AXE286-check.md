# B15B-AXE286 check — `/settings/$section` reads its param from the route match

Reviewer: claude-opus-5-5 (Orca worker), 2026-12-09. Branch `Kav1n/b15b-axe286-check`, cut from
`Kav1n/b15b-axe286` at 85114dd (gemini-4-neon's fix: 8a02a8b plus one commit that changes only
`apps/web/src/app/router.tsx`).

## Verdict: PASS WITH NITS

- Blocking 0, major 0, minor 1 (fixed here), nits 2 (not changed).
- The root cause the author gives is right, and the fix removes it: the new unit test fails 4 of 4 runs on 8a02a8b's
  `router.tsx` and passes on 85114dd and on this branch.
- Minor, fixed here (`fix(router)`): 85114dd decoded the `$section` param a second time. TanStack Router already
  decodes path params, so `/settings/%2567eneral` opened the General section (h1 "Units & Display") instead of
  `NotFound`. 8a02a8b showed `NotFound` there; 85114dd brought that regression in.
- Nits, left as they are:
  1. `useParams({ from: '/settings/$section' })` would be shorter and typed (details below).
  2. The comment in 85114dd wraps at about 100 characters while the repo allows 120. This is cosmetic.

## Answers to the review questions

### 1. Is the author's explanation right? Yes.

- Checked in the installed packages: `@tanstack/router-core` 1.172.0 and `@tanstack/react-router` 1.171.0.
- When a navigation starts, `load-client.js:1056-1059` runs `router.batch(() => { stores.status.set("pending");
  stores.location.set(location); })`. The committed matches stay until the next route has loaded.
- During that wait, `useLocation()` already returns the next URL while the old `/settings/$section` match still
  renders. 8a02a8b sliced the slug out of `useLocation().pathname`, so the slug became `undefined` and
  `SettingsHost` rendered the `/settings` index with `<h1>Settings</h1>` in place of `NotFound`.
- The new unit test shows this directly. On 8a02a8b, while `router.state.status === 'pending'`, the DOM has
  h1 "Settings" and no "Page not found" (`router.settingsSection.test.tsx:82`).
- Likely link to the axe failure, read from `e2e/a11y/helpers.ts:204-217`. This is consistent with the code but was
  not traced in a browser:
  1. `navigateSpaAndWaitForHeading` waits until the path matches and the h1 differs from the previous h1
     ("Page not found").
  2. The flashed "Settings" h1 satisfies that check early, while the next route (`/train/exercises/...`) is
     still loading.
  3. axe then runs during the swap and finds no h1 (`page-has-heading-one`).

### 2. Is `useParams({ strict: false })` right, or would `from: '/settings/$section'` be clearer?

- `strict: false` is correct.
  - It goes through `useMatch`, which reads `router.stores.getMatchStore(nearestRouteId)` (`stores.js:36`).
  - That is the committed match, so during the pending phase it still returns `{ section: 'unknown-section' }`.
- `useParams({ from: '/settings/$section' })` reads the same store through `getMatchStore(routeId)`, so it
  behaves the same.
  - I tried `const { section: rawSection } = useParams({ from: '/settings/$section' });` in place of the
    `unknown` narrowing. `tsc -p apps/web/tsconfig.json` passed with no circularity error.
  - It would remove eight lines of narrowing, but I did not change it, because nothing is wrong with the current
    code (nit 1).
- The repo already uses the `strict: false` pattern:
  - `ProgramDetailPage`, `RoutineDetailPage` and `WorkoutLoggerPage` use the same `unknown` narrowing.
  - `DiaryPage` uses `useParams({ strict: false })` with a typed annotation.

### 3. Is the second `decodeURIComponent` needed, harmful or dead? It was harmful. It is removed here.

- Router-core decodes each path param once: `new-process-route-tree.js:333` sets
  `rawParams[name] = decodeURIComponent(value)`.
- `location.pathname` comes from `decodePath` (`utils.js:257`). `decodePath` keeps `%25` and `%5C` encoded, so
  8a02a8b's single decode of the pathname segment matched the router's own decoding.
- 85114dd decodes the already-decoded param again. The result for each kind of URL:

  | URL | 85114dd | 8a02a8b and this branch |
  |---|---|---|
  | Real section ids (plain slugs with no `%`) | Same result: the second decode did nothing | Same result |
  | `/settings/%2567eneral` | Param `%67eneral` decoded again to `general`: the General section rendered | `NotFound` |
  | A param with a stray `%`, such as `100%` | Second decode throws; the catch keeps `100%` | `100%` |

- The General section showing at that URL was confirmed with a throwaway probe test on 85114dd's router (headings
  "Units & Display | Appearance | …"). The probe file was deleted.
- This is minor: it has no security effect and needs a crafted URL. But it is a regression from 8a02a8b, and it
  breaks the rule that an unknown section shows `NotFound`.
- Fix: `const slug = rawSection;` with a two-line comment. The try/catch is gone.

### 4. Does anything else read the old pathname slug? No.

- `Shell.tsx:229` (document title `Settings · Castiron`) and `morePaths.ts` (active state of the More tab) look at
  the `/settings` pathname prefix only, not the slug. Both are unaffected.
- `SettingsHost.tsx` receives `sectionSlug` from this component only, and renders `NotFound` when no section
  matches.
- No other code slices `/settings/` from the pathname.

## Test added — `apps/web/src/app/router.settingsSection.test.tsx`

1. **keeps NotFound for an unknown section while the next route loads; never the Settings index.**
   - Setup: the real registry plus one extra route, `/b15b-slow-route`, whose loader waits on a promise the test
     holds. Rendered with `createTestRouter('/settings/unknown-section', registry)`.
   - Steps:
     1. Wait for "Page not found".
     2. Start a `MutationObserver` that records every h1 text.
     3. `router.navigate` to the slow route, then wait one macrotask.
   - While the navigation is pending, the test asserts:
     - `status` is `'pending'`;
     - `location.pathname` is the new route;
     - "Page not found" is still shown;
     - there is no h1 "Settings".
   - It then releases the loader and asserts:
     - "Slow route" renders;
     - the recorded h1 texts never included "Settings".
   - It is deterministic. The loader is held, so timing does not matter, and the assertions run before
     `defaultPendingMs` (150 ms) could show `RoutePending`.
2. **decodes the section param only once: /settings/%2567eneral is not the General section.**
   - Asserts that "Page not found" renders and that the match params are `{ section: '%67eneral' }`.

Fail-before / pass-after (Vitest, `--maxWorkers=2`, load 52 to 73):

| `router.tsx` version | Runs | Test 1 (pending) | Test 2 (double decode) |
|---|---|---|---|
| 8a02a8b (base) | 4 + 2 | Fails every run, at `:82` with h1 "Settings" in the DOM | Passes |
| 85114dd (author's fix) | 1 + 3 | Passes | Fails every run: "Page not found" never appears |
| This branch | 1 + 3 + 1 (checks) | Passes | Passes |

## Runs

E2E: desktop-chromium only, each spec alone. Every run used
`nice -n 10 npx playwright test <spec> --project=desktop-chromium --workers=1 --retries=0 --trace=off` against one
production build of 85114dd, with `E2E_PORT=4945`.

| Run | Result | Load (1-min avg) at start → end |
|---|---|---|
| `settings-general.spec.ts` | 7 passed | 43.3 → 41.6 |
| `shell.spec.ts` | 26 passed | 41.6 → 59.4 |
| `journeys/settings-wellbeing.spec.ts` | 1 passed | 59.4 → 60.0 |
| `theme.spec.ts` | 20 passed | 60.0 → 43.6 |
| `a11y/axe.spec.ts -g "not-found routes"`, run 1 | 1 passed | 43.6 → 43.4 |
| `a11y/axe.spec.ts -g "not-found routes"`, run 2 | 1 passed | 43.4 → 47.0 |
| Same test, 8a02a8b's `router.tsx` | 1 failed: `page-has-heading-one` (`axe.spec.ts:36`, `:294`) | 48.6 → 47.5 |

After the base run, `router.tsx` was restored and the fix was rebuilt (exit 0).

Checks on this branch's tip (`router.tsx` fix and the new test):

| Check | Result | Load at start |
|---|---|---|
| `prettier --check` on `router.tsx` and the test | Clean | — |
| Added lines over 120 characters (`router.tsx`, test, this note) | None | — |
| `npm run typecheck` | Exit 0 | 56.5 |
| `LINT_BASE=8a02a8b npm run lint:changed` (2 files) | Exit 0 | 53.5 |
| Vitest `src/app/router.settingsSection.test.tsx --maxWorkers=2` | 2 passed | 50.2 |
| `npm run build` | Exit 0 | 49.1 |
| `npm run check:bundle` | PASS, 12.27 KB headroom under the 200 KB gzip budget | 50.2 |
| `a11y/axe.spec.ts -g "not-found routes"` on this tip's build | 1 passed | 48.5 → 56.3 |

The other E2E specs were not rerun after `fix(router)`. That commit only removes the second decode, which leaves real
section slugs unchanged, and the unit tests cover the change.

## Files changed on this branch

- `apps/web/src/app/router.tsx`: drop the second `decodeURIComponent` of `$section` (−8/+3).
- `apps/web/src/app/router.settingsSection.test.tsx`: new, two tests.
- `docs/notes/B15B-AXE286-check.md`: this note.

## Follow-ups

- Optional: switch to `useParams({ from: '/settings/$section' })` (nit 1). It compiles and behaves the same.
- Batch 15b should take this branch's tip rather than 85114dd, so that the double-decode regression does not ship.
