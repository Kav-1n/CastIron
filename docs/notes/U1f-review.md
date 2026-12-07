VERDICT: PASS

Reviewer: claude-sonnet-5-5-high. Reviewed HEAD `59b5cf3` on `Kav1n/u1f-shell-followups` (base `17e98ab`), 2026-12-06.
Issues: 0 blocker, 0 major, 2 minor, 3 nit. Nothing needs to change before merge; the minors are worth fixing in a later task.

## `npm run ci`
My one full run (`E2E_PORT=4930`) exited 1 at the E2E step. All earlier stages passed:
- format, lint and typecheck clean.
- `test:coverage`: 70 files, 1720 tests passed.
- `check:bundle`: `TOTAL raw 391.46 KB | gzip 124.08 KB`, PASS. This matches the note's "after" number, and the note also has a "before" number (123.96 KB).
- E2E: `5 failed, 85 passed (4.7m)`. The `npm run audit` step was therefore not reached in my run (**unverified**; the author reports it passes).

The 5 failures are not from the guard. They happened while the machine was at about 97 % CPU with other worktrees running Playwright:
- All 5 are `iphone-webkit` `shell.spec.ts` tests: the two focus-return tests and the React Aria `<style>` sentinel test ran 1.8 min each, and `renders sidebar at 1440x900 …` and `respects prefers-reduced-motion …` failed after 48 s and 35 s.
- The failure text is only timeouts (`Test timeout of 90000ms exceeded`, `toHaveURL` 10 s, `locator.click`, `page.goto`). I did not map each message to each test.
- None of the failure text contains "Unexpected console errors" or `pageerror`.

Reruns on a quieter machine:
- `npx playwright test e2e/shell.spec.ts --project=iphone-webkit` passed 16/16 (54 s).
- `npx playwright test e2e/console-guard.spec.ts --repeat-each=3` passed 45/45 in all three projects, with no flakes.

So I could not get a single green `npm run ci` myself. I consider the failures environmental (KNOWN_ISSUES K24 describes the same WebKit-under-load behaviour), but the coordinator should rerun `npm run ci` once on a quiet machine before merge.

## Issues
1. **minor** — CI robustness. The 5 timeouts above show how fragile `iphone-webkit` is when several worktrees run E2E at once. The guard adds `context.on('console'|'weberror')` listeners per test and no waits, so I see no new load from it. Evidence: the same tests pass on rerun, and the baseline numbers in the note show 90/90.
2. **minor** — `e2e/support/test.ts:~82–93`, doc comment `:~63–68`. The `securitypolicyviolation` listener is installed with `page.addInitScript`, so only the fixture's own `page` records DOM violation events. A page from `context.newPage()` is covered only by the console-message route (`CSP_CONSOLE_PATTERN`), and the doc comment says "pages opened with `context.newPage()` are covered automatically".
   - In practice the console route catches blocked scripts in Chromium. I did not verify WebKit for `newPage()` pages (**unverified**).
   - Suggested fix: use `context.addInitScript` and read `__cspViolations` from every page in `context.pages()`, or narrow the sentence to "console errors and uncaught errors are covered".
3. **nit** — `U1f.md` Tests, greps: `git grep -n "keys: cmd.keys" -- apps/web/src` is specified to find nothing, but it matches the required `...(cmd.keys ? { keys: cmd.keys } : {})` at `commands.tsx:661`. The note says so honestly and also shows `"keys: cmd.keys,"` is empty. This is a spec wording slip, not a code issue.
4. **nit** — `e2e/console-guard.spec.ts`: the `test.fail()` cases are each caught by two redundant routes (see "Console guard tamper" below), so removing either CSP check alone is invisible. The self-test cannot tell which one broke. This matches the spec; it is only a note for Q1.
5. **nit** — `updateStatus.ts`: `resetUpdateWaitingForTests()` clears all listeners, as the spec says. It is test-only, but it would silently disconnect a mounted `Shell` in any future test that calls it mid-render. The spec asks for this, so no change is requested.

## Deliverables (task spec)
All done; nothing missing.
1. **Optional command keys**
   - (a) `commands.tsx`: all four matchers use `keyedActiveCommands` (`:501`, `:571`, `:591`, `:604`). The dependency array lists it (`:617–622`). No `!` or `as` hides `string | undefined`: `grep "keys!|keys as"` finds nothing.
   - (b) The only `keys: cmd.keys` is the guarded spread (`:661`).
   - (c) `globalCommands` and `scopedCommands` are built from `keyedActiveCommands` (`:681–688`). `CommandOverlays.tsx:57–58` types both as `readonly KeyedCommandContribution[]`.
   - (d) Tests are in `commands.test.tsx`; see tamper results for the no-throw check.
   - `registry.ts:218–229`: unique-id check for every command; blank `keys` throws the exact spec message; `registerBinding` only for keyed commands; keyless commands still go into `registry.commands`. Doc comment and README bullet updated.
2. **Notices first.**
   - `todayCardsStorage.ts` exports `TODAY_NOTICE_ORDER_LIMIT` and `isTodayNoticeCard`.
   - The notices come first, stably sorted by `order`. The rest of `resolveTodayCards` is unchanged; I compared it against the pre-U1f version.
   - `CustomizeTodaySheet.tsx`: notice rows have the switch plus the description "Appears at the top when needed", and no Move buttons. Move up is disabled on `firstMovableIndex`.
   - The doc comment on `TodayCardContribution.order` and the README tiers bullet are present.
   - `TodayPage.tsx` is unchanged.
3. **`useUpdateWaiting()`**
   - `lib/updateStatus.ts` is new; `lib/index.ts` has the one hook export line.
   - `pwa.ts` is a wrapper with every old export and signature kept; the `waiting` handler is the single `setUpdateWaiting(true)` line; `applyUpdate` checks `getUpdateWaiting()`; the module comment is updated.
   - `Shell.test.tsx` is untouched and passes.
   - Greps: `git grep -n "@/app" -- apps/web/src/lib` finds nothing; `git grep -n setUpdateWaiting -- apps/web/src` lists only `lib/updateStatus.ts`, its test and `app/pwa.ts`.
4. **Console guard**
   - `watchConsoleErrors`, `unexpectedErrors` (uses `search`) and the `allowedConsoleErrors` option fixture (default `[]`, `{ option: true }`) are exported. `cspGuard` keeps its name, `auto: true` and the same `page.addInitScript`. Teardown order is csp → violations → unexpected.
   - The doc comment explains `test.use`, `test.describe` and the `browser.newContext()` gap.
   - `e2e/console-guard.spec.ts` has all 5 required cases.
5. **Screenshots**: all 8 exist in `.shots/U1f/`. I viewed `today-notice-390x844`, `customize-today-390x844` and `shortcuts-no-keyless-1440x900`. They match the note, and the temporary `features/today/index.ts` edit is not committed.
6. **Note**: present, with bundle numbers, allowance list, `test.fail()` proofs, tamper checks and the `?` dialog behaviour.

## Console guard (focus item 5): allowance list
- Default `allowedConsoleErrors` is `[]`.
- No existing `e2e/*.spec.ts` was changed (`git diff --name-only` shows only `console-guard.spec.ts` and `support/test.ts`), so there are **zero** allowances in existing specs and no "Known app bug" allowance. Nothing hides a real bug.
- The three allowances in `console-guard.spec.ts` (`/castiron-guard-probe/g`, `/something-else/`, `/.*/`) are narrow to that file, scoped to a `test.describe`, and each has a reason comment.

## Tamper checks and probes (all run by me; every file was restored with `git checkout`, `git diff` empty after each)

Command and keyless tampers (`commands.test.tsx`):

| Tamper | Result |
|---|---|
| Mod+Enter matcher on `activeCommands` | 1 failed: `AssertionError: expected [ ErrorEvent … ] to deeply equal []` (plus `TypeError … reading 'trim'`) |
| `hasChord` on `activeCommands` | 2 failed |
| Direct match on `activeCommands` | 1 failed, same window-error assertion |
| Chord match on `activeCommands` | 1 failed, same window-error assertion |
| `globalCommands` from `activeCommands` | 1 failed |
| `scopedCommands` from `activeCommands` | 2 failed |

- **No-throw test:** it can see a throw, because it asserts the window `error` listener list and a `console.error` spy are empty.
- **`resolveTodayCards`:** with notice pinning removed, `todayCardsStorage.test.ts` and `TodayPage.test.tsx` both fail with the notice buried.
- **`setUpdateWaiting`:** with the notify loop removed, `updateStatus.test.ts` has 3 failed and `pwa.test.ts` has 1 failed.

Console guard tampers (Playwright `console-guard.spec.ts`, desktop-chromium):

| Tamper | Result |
|---|---|
| `weberror` listener disabled | `Expected to fail, but passed.` on the setTimeout test |
| `entry.search(pattern) !== -1` swapped for `pattern.test(entry)` | the `/g` "logged twice" test fails |
| Drop only the `watch.csp` expect, or only the `__cspViolations` expect | CSP probe still fails, because the other route catches it |
| Drop both CSP checks | CSP probe reports `Expected to fail, but passed.` |

- `context.on('console')` removal: the author proved it; I did not repeat it. The `weberror`, `search`/`test` and CSP tampers cover the guard's other paths.

My own temporary probe spec (not committed, deleted), run in all 3 projects, 18/18 passed:
- A `console.error` on a page from `context.newPage()` fails the test.
- An uncaught `setTimeout` throw on a `newPage()` page fails the test.
- An unhandled promise rejection fails the test.
- A missing asset (404 fetch and an `<img>` request) logs "Failed to load resource" and fails the test.
- `console.warn` does not fail a test.
- `allowedConsoleErrors: [/.*/]` does allow a plain `console.error('anything')`, as intended.

## Browser run
I ran a temporary demo, the same kind as the author's: a notice card at order 10, two other cards, and one keyless global command in `features/today/index.ts`. I also hand-edited `castiron.today.cards` in localStorage to `{order:[workout, nutrition, notice]}`. Results at 390×844 and 1440×900:
- Cards render Notice, Workout, Nutrition.
- Customize Today shows the notice row with its description and no buttons. "Move Workout up" is disabled; "Move Nutrition down" is disabled. All four move buttons are 44×44.
- axe on the open Customize sheet: 0 violations at both sizes.
- Tab order: Close, notice switch, workout switch, Move Workout down, nutrition switch, Move Nutrition up, Reset default, Done. Sensible.
- Mod+K lists "Demo keyless command" with no `<kbd>`; choosing it ran it exactly once.
- `g`, `x`, `d`, Ctrl+Enter, `g d` did not run it, and no page errors or console errors occurred.
- The `?` dialog does not list it, and "Current page" is absent.
- With a hand-edited preference `{order:[notice, notice, workout, 'nope'], hidden:[notice]}`, the hidden notice stays hidden and the rest resolve normally.

The temporary edit was reverted; `git status` is clean.

## Other checks
- **Bundle**: `check:bundle` 124.08 KB gzip (before 123.96 KB, +0.12 KB), well within the 200 KB budget.
- **Scope** (`git diff --stat Kav1n/feat-fitness-nutrition-app...HEAD`): 20 files, all inside the allowed paths. Nothing under `db/**`, `boot.ts`, `main.tsx`, `Shell.tsx`, `TodayPage.tsx`, `features/today/index.ts`, `playwright.config.ts`, package files, lockfile or design docs. No `Shell.test.tsx` change.
- **`ui/` candidates, core proposals, design deviations**: the note lists none, and I found none.
- **Follow-ups in the note** (Q1 should use the new helpers; whichever of B4a and U1f merges second reruns the full E2E under the guard; `today.md` line 92 and the new copy for `content.md`): I agree with all three.

## Not verified
- A single green `npm run ci` in my environment. The E2E step hit load timeouts, and the `audit` step was not reached.
- WebKit CSP coverage for `context.newPage()` pages (issue 2).
- Real-iPhone behaviour.
