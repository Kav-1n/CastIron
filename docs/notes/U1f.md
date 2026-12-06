# U1f — Shell follow-ups hand-off note

## Outcome
Completed all four shell follow-ups on branch `Kav1n/u1f-shell-followups` (child of `Kav1n/feat-fitness-nutrition-app`), with full unit, component, axe, and multi-browser E2E coverage, bundle check, greps, tamper checks, `test.fail()` proofs, and screenshots.

Commits (before this note):
- `f8fc6e6` `feat(shell): support palette-only commands without shortcut keys`
- `ed95598` `feat(today): pin notice-tier cards ahead of saved order`
- `5800de4` `feat(shell): expose useUpdateWaiting store in lib and wrap it in pwa`
- `b3784de` `test(e2e): guard against unexpected console and page errors`

## Files changed
1. **Optional command keys (palette-only commands)**
   - `apps/web/src/app/contributions.ts`: `CommandContribution.keys?: string` ("Absent: palette only, no shortcut.") and `export type KeyedCommandContribution = CommandContribution & { readonly keys: string };`.
   - `apps/web/src/app/registry.ts`: updated `buildRegistry` doc comment; reject blank `keys` (`Command "<id>" has blank keys; omit keys for a palette-only command.`); skip `registerBinding` when `cmd.keys === undefined`; still enforce `assertUniqueId` and push into `registry.commands`.
   - `apps/web/src/app/commands.tsx`: added `keyedActiveCommands` memo with type guard `(cmd): cmd is KeyedCommandContribution => cmd.keys !== undefined`; switched all four `handleKeyDown` matchers (Mod+Enter, chord match, `hasChord`, direct single-key match) and the effect dependency array to `keyedActiveCommands`; switched `paletteEntries` to `...(cmd.keys ? { keys: cmd.keys } : {}),`; built `globalCommands` and `scopedCommands` from `keyedActiveCommands`.
   - `apps/web/src/app/CommandOverlays.tsx`: typed `globalCommands` and `scopedCommands` as `readonly KeyedCommandContribution[]`.
   - `apps/web/src/app/README.md`: documented `{ id, keys?, label, scope, run }` and palette-only commands.
   - `apps/web/src/app/registry.test.ts`, `apps/web/src/app/commands.test.tsx`: added coverage for keyless commands in registry, palette execution without `<kbd>`, no-throw keydown (window `error` listener + `console.error` spy), `?` dialog filtering, and mixed keyed/keyless scopes.
2. **Pinned Today notice tier**
   - `apps/web/src/app/contributions.ts`, `apps/web/src/app/README.md`: documented `< 20` notice tier on `TodayCardContribution.order` and in the `todayCards` README bullet.
   - `apps/web/src/features/today/todayCardsStorage.ts`: exported `TODAY_NOTICE_ORDER_LIMIT = 20` and `isTodayNoticeCard`; updated `resolveTodayCards` to pin notice-tier cards (`order < 20`) first, sorted stably by `order`, ignoring their saved positions while keeping hidden flags and existing non-notice resolution. Kept helpers internal to `features/today/` (not exported from `features/today/index.ts`).
   - `apps/web/src/features/today/CustomizeTodaySheet.tsx`: notice rows keep their visibility `Switch` with `description="Appears at the top when needed"` and render no Move up / Move down buttons; Move up is disabled on `firstMovableIndex`.
   - `apps/web/src/features/today/todayCardsStorage.test.ts` (new), `apps/web/src/features/today/CustomizeTodaySheet.test.tsx` (new, including axe-core), `apps/web/src/features/today/TodayPage.test.tsx`: added unit, component, accessibility, and buried-notice integration tests.
3. **`useUpdateWaiting()` store**
   - `apps/web/src/lib/updateStatus.ts` (new, imports only `react`): `getUpdateWaiting`, `subscribeUpdateWaiting`, `useUpdateWaiting`, `setUpdateWaiting` (notifies only on change; doc states only `app/pwa.ts` calls it), `resetUpdateWaitingForTests`.
   - `apps/web/src/lib/index.ts`: added `export { useUpdateWaiting } from './updateStatus';` (one line only; setter stays out of the barrel).
   - `apps/web/src/app/pwa.ts`: removed duplicate flag/listeners and wrapped `lib/updateStatus.ts`, preserving all export signatures (`subscribeToUpdate`, `getUpdateAvailable`, `useUpdateAvailable`, `registerServiceWorker`, `applyUpdate`, `resetUpdateStateForTests`); `waiting` handler calls `setUpdateWaiting(true)`.
   - `apps/web/src/lib/updateStatus.test.ts` (new), `apps/web/src/app/pwa.test.ts`: verified store notifications, React re-rendering via `useUpdateWaiting`, barrel identity, `waiting` event propagation, and reset.
4. **E2E console & pageerror guard**
   - `e2e/support/test.ts`: exported `ConsoleWatch`, `watchConsoleErrors(context)`, and `unexpectedErrors(errors, allowed)` (using `String.prototype.search` so `/g` regexes match repeated errors); added `allowedConsoleErrors: readonly RegExp[]` option fixture (default `[]`); extended `cspGuard` to watch the `BrowserContext` (`console` errors and `weberror`), enforcing CSP checks before `unexpectedErrors`. Rewrote the JSDoc comment covering `test.use`, `context.newPage()`, `browser.newContext()`, "Failed to load resource", and `console.warn`.
   - `e2e/console-guard.spec.ts` (new): 5 self-tests covering unexpected `console.error`, uncaught `setTimeout` error, repeated error with `/g` allowance, non-matching allowance, and CSP inline-script violation under `[/.*/]`.

## Decisions & behavior notes
- **Keyboard Shortcuts dialog (`?`):** After this task, `globalCommands` and `scopedCommands` are built from `keyedActiveCommands`, so palette-only (keyless) commands never appear under "Global" or "Current page", and the "Current page" section disappears completely when every command in the current route scope is keyless.
- **`BrowserContext.on('console')` location:** Verified `ConsoleMessage.location()` in `node_modules/playwright-core/types/types.d.ts` (Playwright 1.65.2): `location().line` is the non-deprecated 0-based line number (`lineNumber` is deprecated), and `BrowserContext.on('weberror')` emits `WebError` whose `error()` returns an `Error`.
- **Import boundaries:** `app/pwa.ts` imports `setUpdateWaiting` and helpers directly from `@/lib/updateStatus` without triggering any ESLint rule, keeping `apps/web/src/lib/index.ts` limited to the single `useUpdateWaiting` hook export.

## Initial-route bundle size (budget: 200.00 KB gzip)
- **Before (baseline on `Kav1n/feat-fitness-nutrition-app`):** `raw 391.12 KB | gzip 123.96 KB` (headroom: `76.04 KB`)
- **After (final commit):** `raw 391.46 KB | gzip 124.08 KB` (headroom: `75.92 KB`)
- **Delta:** `+0.34 KB raw` / `+0.12 KB gzip` (well under 1 KB).

## Console error allowance list
- Default `allowedConsoleErrors`: `[]` (empty).
- Existing specs (`e2e/smoke.spec.ts`, `e2e/shell.spec.ts`): **0 allowances needed** — all existing tests pass cleanly across all three Playwright projects (`desktop-chromium`, `iphone-webkit`, `desktop-webkit`).

| File | Pattern | Reason |
|---|---|---|
| `e2e/console-guard.spec.ts` | `/castiron-guard-probe/g` | Self-test probe verifying a `/g` allowance matches repeated identical `console.error` messages |
| `e2e/console-guard.spec.ts` | `/something-else/` | Self-test probe (`test.fail()`) verifying a non-matching allowance still fails the test |
| `e2e/console-guard.spec.ts` | `/.*/` | Self-test probe (`test.fail()`) verifying CSP violations cannot be silenced even by a wildcard allowance |

## Commands & test results
All Playwright runs used `$env:E2E_PORT = '4920'`.

- **`npm run ci`**: exited `0`
  - `format:check`: all matched files use Prettier code style
  - `lint`: `eslint . --max-warnings 0` clean
  - `typecheck`: all workspaces + root `tsconfig.json` + `e2e/tsconfig.json` clean (`exactOptionalPropertyTypes` enabled)
  - `test:coverage`: `70 passed (70)` files, `1720 passed (1720)` tests
    - Statements: `95.22% (5303/5569)` · Branches: `87.91% (3966/4511)` · Functions: `93.81% (1061/1131)` · Lines: `96.39% (4705/4881)`
  - `build` + `check:bundle`: `PASS: Within 200 KB gzip budget (75.92 KB headroom)` (`124.08 KB gzip`)
  - `e2e`: `90 passed (1.4m)`, `0 skipped`, `0 failed` across `desktop-chromium`, `iphone-webkit`, and `desktop-webkit`
  - `audit`: exited `0` (`0 high/critical`; 4 pre-existing moderate dev-tooling advisories)
- **`npx playwright test e2e/console-guard.spec.ts --repeat-each=3`**: `45 passed (25.7s)`, `0 skipped`, `0 failed` across all 3 projects.

Tail of `npm run ci` + `console-guard.spec.ts --repeat-each=3`:
```text
Initial route JS bundle check (budget: 200.00 KB gzip):
  assets/index-B7vXewd2.js                   raw 390.88 KB | gzip 123.73 KB
  assets/rolldown-runtime-Dl_DZoUm.js        raw   0.58 KB | gzip   0.35 KB
  TOTAL                                      raw 391.46 KB | gzip 124.08 KB
PASS: Within 200 KB gzip budget (75.92 KB headroom).
...
  90 passed (1.4m)
...
4 moderate severity vulnerabilities
...
Running 45 tests using 6 workers
...
  45 passed (25.7s)
```

## Greps
- `git grep -n "keys: cmd.keys" -- apps/web/src`:
  - Matches only the single guarded spread specified in Deliverable 1(b): `apps/web/src/app/commands.tsx:661: ...(cmd.keys ? { keys: cmd.keys } : {}),`.
  - `git grep -n "keys: cmd.keys," -- apps/web/src` returns nothing (no bare unguarded assignment remains).
- `git grep -n "@/app" -- apps/web/src/lib`: returns nothing (exit 1).
- `git grep -n setUpdateWaiting -- apps/web/src`: matches only `apps/web/src/lib/updateStatus.ts`, `apps/web/src/lib/updateStatus.test.ts`, and `apps/web/src/app/pwa.ts`.

## `test.fail()` proofs (`e2e/console-guard.spec.ts`)
Each `test.fail()` case was temporarily broken in `e2e/support/test.ts`, verified against `npx playwright test e2e/console-guard.spec.ts --project=desktop-chromium`, and restored (`git checkout -- e2e/support/test.ts`):
1. Removed `context.on('console', …)`: tests 1 (`fails on an unexpected console.error`) and 4 (`fails when an allowance does not match the error`) both failed with `Expected to fail, but passed.` (2 failed, 3 passed).
2. Removed `context.on('weberror', …)`: test 2 (`fails on an uncaught error thrown inside setTimeout`) failed with `Expected to fail, but passed.` (1 failed, 4 passed).
3. Disabled CSP routing (`CSP_CONSOLE_PATTERN` branch + `__cspViolations` assertion): test 5 (`fails on an injected inline script blocked by CSP even with [/.*/]`) failed with `Expected to fail, but passed.` (1 failed, 4 passed).

## Tamper checks
Each tamper was applied locally, confirmed to fail its tests, and reverted (`git diff` empty afterwards):
1. Built `globalCommands` from `activeCommands` in `apps/web/src/app/commands.tsx`: `commands.test.tsx` failed (`TypeError: Cannot read properties of undefined (reading 'trim')` in `formatShortcutParts` when rendering `?`; without a cast, `tsc` also rejects it at compile time).
2. Removed notice pinning in `resolveTodayCards` (`apps/web/src/features/today/todayCardsStorage.ts`): both `todayCardsStorage.test.ts` and `TodayPage.test.tsx` failed with the notice buried after saved regular cards.
3. Removed `context.on('console', …)` in `e2e/support/test.ts`: `console-guard.spec.ts` failed with `Expected to fail, but passed.` on tests 1 and 4 (same run as proof 1 above).

## Screenshots (`.shots/U1f/`, gitignored)
Captured against a temporary uncommitted demo contribution in `apps/web/src/features/today/index.ts` (reverted immediately after; `git status` clean) with `localStorage['castiron.today.cards'] = {"order":["demo.nutrition","demo.notice"],"hidden":[]}`. Verified notice-first rendering, Customize Today axe-clean at both viewports, keyless palette execution (navigating to `/settings`), and absence of the keyless command and "Current page" section in `?`:
- `.shots/U1f/today-notice-390x844.png`
- `.shots/U1f/today-notice-1440x900.png`
- `.shots/U1f/customize-today-390x844.png`
- `.shots/U1f/customize-today-1440x900.png`
- `.shots/U1f/palette-keyless-390x844.png`
- `.shots/U1f/palette-keyless-1440x900.png`
- `.shots/U1f/shortcuts-no-keyless-390x844.png`
- `.shots/U1f/shortcuts-no-keyless-1440x900.png`

## Deviations & open issues
- None. No ADR/ARCHITECTURE deviations and no open issues or known app bugs found.

## Recommended follow-ups for coordinator
- `docs/task-specs/Q1.md` lines 44–52: Q1 should use `allowedConsoleErrors`, `watchConsoleErrors`, and `unexpectedErrors` from `e2e/support/test.ts` instead of building its own `allowConsole(pattern, reason)`.
- B4a's `lib/log.ts` writes to the console, so whichever of B4a and U1f merges second should rerun the full E2E suite under the new guard before merging.
- `docs/design/screens/today.md` line 92: note that notices (`order < 20`) stay on top and can be hidden but not moved; add the new copy `"Appears at the top when needed"` to `docs/design/content.md`.
