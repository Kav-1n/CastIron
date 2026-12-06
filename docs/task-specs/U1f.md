# U1f — Shell follow-ups the feature tasks need

Common rules: `docs/task-specs/_build-common.md` (read it first; do not repeat what it covers). For UI checks also
follow the accessibility and screenshot parts of `docs/task-specs/_feature-common.md`.
- Model: gemini-4-neon-high (reviewer: claude-sonnet-5-5-high).
- Worktree: new child of `Kav1n/feat-fitness-nutrition-app`; commit there.
- Setup: `. .\scripts\env.ps1; npm ci` in your worktree. Worktrees don't share `node_modules`.
- Depends on U1 and D2 (merged). Must merge before B6a, B7a1, B7a2, B7c and B5c start. Runs in parallel with B4a
  (web data layer), so don't touch `apps/web/src/db/**`, `apps/web/src/app/boot.ts`, `apps/web/src/main.tsx` or
  `docs/notes/B*.md`. B4a adds three export lines to `apps/web/src/lib/index.ts`; your one line there will give a
  trivial merge conflict (keep all lines).
- Line numbers are from integration `729f6b2`; they shift, so the function and variable names are what count.

## Goal
S1's review of the feature specs found four gaps in U1's shell that B6a, B7a1, B7a2 and B7c would otherwise each
patch on their own. Close them once, in the shell:
1. A command can be palette-only: listed in the command palette (Mod+K), with no keyboard shortcut.
2. A notice card on Today can never be buried by the user's saved card order.
3. A feature can tell that an app update is waiting without importing `app/`.
4. Every E2E test fails on an unexpected `console.error` or uncaught page error, not only on CSP violations.

## Read
- `docs/notes/S1.md`: coordinator follow-up 1 (lines 125–142) and follow-up 7 (172–173). They are the findings this
  task closes; their line references are older than the ones below.
- `docs/task-specs/U1.md` deliverable 7 (commands, lines 81–104) and `apps/web/src/app/README.md` (Today card tiers
  at 46–47, the commands bullet at 56–58).
- The tasks that use this one: `B7a1.md` item 10 (183–187), `B7a2.md` 103–106, `B7c.md` 135–139 (two keyless
  commands in `/check-in`), `B6a.md` 141–144 with `docs/design/components.md` §4.6 (line 226: "Update installs after
  your workout"), and `B8.md` item 11 (160–168).
- `docs/design/screens/today.md` 86–92 (card tiers; 10 is "Actionable notices (only when triggered)").
- `docs/task-specs/_feature-common.md` 93–96 (the console rule you implement) and `docs/task-specs/Q1.md` 44–52 (Q1
  will build on your guard; don't build Q1's helpers).
- Code: `apps/web/src/app/{contributions.ts,registry.ts,commands.tsx,CommandOverlays.tsx,pwa.ts}` and their tests,
  `apps/web/src/features/today/{todayCardsStorage.ts,CustomizeTodaySheet.tsx,TodayPage.tsx,TodayPage.test.tsx}`,
  `apps/web/src/lib/index.ts`, `e2e/support/test.ts`, `e2e/shell.spec.ts`, `e2e/smoke.spec.ts`, and
  `apps/server/src/security-headers.ts` (the CSP the E2E server sends).

## Decisions (binding)
1. **Keyless means palette-only.** `CommandContribution.keys` (`apps/web/src/app/contributions.ts:70`) becomes
   `readonly keys?: string;` with the doc comment "absent: palette only, no shortcut". A keyless command is listed
   and runnable in the palette wherever its scope is active, never matches a keydown, takes no binding, and never
   appears in the Keyboard Shortcuts dialog (`?`). This is S1 follow-up 1, with the refinements below.
2. **Narrow once, with a type.** Next to `CommandContribution` add
   `export type KeyedCommandContribution = CommandContribution & { readonly keys: string };`. In `CommandProvider`
   (`commands.tsx`) add one `useMemo` next to `activeCommands` (430–433), `keyedActiveCommands`, that keeps the
   active commands with keys through the type guard
   `(cmd): cmd is KeyedCommandContribution => cmd.keys !== undefined`. Every shortcut match and every shortcut list
   uses it. This is follow-up 1's `cmd.keys !== undefined` guard in one place, and tsc enforces it:
   `normalizeKeyCombo(keys: string)` (`registry.ts:64`) does not accept `string | undefined`, so an unguarded call
   no longer compiles. Never silence that error with `!` or `as`.
3. **Blank keys throw.** In `buildRegistry`'s commands loop (`registry.ts` 217–221) keep `assertUniqueId` for every
   command, keyed or not. If `keys` is present but blank after `trim()`, throw
   `Command "<id>" has blank keys; omit keys for a palette-only command.` Otherwise call
   `registerBinding(cmd.id, cmd.keys, cmd.scope)` only when `cmd.keys !== undefined`, so a keyless command skips the
   binding and the clash check, the way a quick action without `shortcut` already does (178–195). Keyless commands
   still go into `registry.commands`.
4. **Notices are pinned, not frozen.** Today cards with `order < 20` are the notice tier. They always resolve ahead
   of every other card, sorted by `order` (a stable sort: ties keep the registry order), whatever the saved
   `castiron.today.cards` order says; their saved positions are ignored. The other cards keep today's algorithm.
   Hidden flags don't change: the user can still switch a notice off in Customize Today but cannot move it.
5. **"Update waiting" has one source of truth, in `lib/`.** Features may import `lib/` but not `app/` (ADR-0002,
   line 42). The new store `apps/web/src/lib/updateStatus.ts` holds the flag. `app/pwa.ts` stops keeping its own
   copy and wraps the store, so `useUpdateAvailable()` (Shell's "Update ready" toast) and `useUpdateWaiting()` can
   never disagree. Only `app/pwa.ts` calls the setter.
6. **The console guard extends the existing fixture.** Keep `cspGuard`: same name, `auto: true`, the same CSP checks
   and the same `page.addInitScript`. Add the option fixture `allowedConsoleErrors: readonly RegExp[]` (default
   `[]`), set for a file or a `test.describe` group with `test.use({ allowedConsoleErrors: [/…/] })`. A CSP report
   is never allowable, not even by `[/.*/]`. `console.warn` and the other console types are not errors.
7. **No new dependencies,** and no `package.json`, lockfile, Vite or Playwright config changes.

## Deliverables
1. **Optional command keys.**
   - `contributions.ts`: Decisions 1 and 2 (`CommandScope` at 66, `CommandContribution` at 68–74).
   - `registry.ts`: Decision 3. Update the doc comment above `buildRegistry` (109–114).
   - `commands.tsx`, inside `CommandProvider`:
     - (a) In the keydown effect (451–610), `handleKeyDown` (from 452) calls `normalizeKeyCombo(cmd.keys)` in four
       places. Match against `keyedActiveCommands` instead of `activeCommands` in all four:
       - step 3, the Mod+Enter match `activeCommands.find((cmd) => normalizeKeyCombo(cmd.keys) === 'mod+enter')`
         (490);
       - step 6a, the chord match `=== chordCombo` (559);
       - step 6c, `hasChord`, which calls ``normalizeKeyCombo(cmd.keys).startsWith(`${normalized} `)`` (578–580);
       - step 6d, the direct match `=== normalized` (592).

       Update the effect's dependency array (603–610) to match; lint stays clean.
     - (b) The `paletteEntries` memo (612–665) keeps iterating `activeCommands`, because keyless commands belong in
       the palette. Replace `keys: cmd.keys,` (649) with `...(cmd.keys ? { keys: cmd.keys } : {}),` for
       `exactOptionalPropertyTypes`, like the quick-action copy above it (631).
     - (c) Build the `globalCommands` (669–672) and `scopedCommands` (673–676) memos from `keyedActiveCommands`, so
       both are `readonly KeyedCommandContribution[]` and palette-only commands never reach the `?` dialog.
   - `CommandOverlays.tsx`: type the `globalCommands` and `scopedCommands` props (57–58) as
     `readonly KeyedCommandContribution[]` (type import at 18). The palette row already renders `<KbdCombo>` only
     when `entry.keys` is set (153; `PaletteEntry.keys?` at 24), and the two dialog lists (190–196, 219–225) now
     hold only keyed commands, so `<KbdCombo>` renders only when keys exist. Don't add a runtime check there; it
     would be dead code.
   - The Keyboard Shortcuts dialog (`ModalDialog`, 164–232) lists `globalCommands` under "Global" (190), followed by
     two fixed rows, Undo (Mod+Z, 199–202) and Escape (203–206), and `scopedCommands` under "Current page", a section
     rendered only when `scopedCommands.length > 0` (210). After this task keyless commands never appear in either
     section, and "Current page" disappears when every command in the current scope is keyless. Say so in the note.
   - `apps/web/src/app/README.md`, commands bullet (56–58): `{ id, keys?, label, scope, run }` plus one sentence: omit
     `keys` for a palette-only command (in the palette; no shortcut; not in the `?` dialog).
2. **Notice cards first** (`apps/web/src/features/today/todayCardsStorage.ts`, 120 lines).
   - Export `TODAY_NOTICE_ORDER_LIMIT = 20` and
     `isTodayNoticeCard(card: Pick<TodayCardContribution, 'order'>): boolean` (`order < TODAY_NOTICE_ORDER_LIMIT`).
     Keep them out of `features/today/index.ts`; nothing outside the feature needs them.
   - `resolveTodayCards(contributed, pref)` (58–91): notices first (Decision 4), then the other cards exactly as
     today (saved order first, then the rest by `order`, 79–81). Unknown ids stay ignored and `hidden` stays as
     stored. Update its doc comment (52–57).
   - `CustomizeTodaySheet.tsx`: a notice row keeps its visibility `Switch` (67–74), with
     `description="Appears at the top when needed"`, and has no Move up or Move down button. Move up is disabled on
     the first non-notice row: `isDisabled={index === firstMovableIndex}` (now `index === 0`, line 80), where
     `firstMovableIndex = cards.findIndex((c) => !isTodayNoticeCard(c.card))`. Move down stays disabled on the last
     row (90).
   - Add a doc comment on `TodayCardContribution.order` (`contributions.ts:31`): below 20 is the notice tier, always
     shown first and never reordered by the user. Add the same sentence to the README tiers bullet (46–47).
   - `TodayPage.tsx` needs no change. It renders `resolvedCards` (121) in order, and `handleMove` (134–142) moves
     within the resolved ids; with no Move buttons on notices and Move up disabled on the first movable row, no card
     can be moved above a notice.
3. **`useUpdateWaiting()`.**
   - New `apps/web/src/lib/updateStatus.ts`, importing only `react`: `getUpdateWaiting(): boolean`,
     `subscribeUpdateWaiting(listener: () => void): () => void`, `useUpdateWaiting(): boolean`
     (`useSyncExternalStore(subscribeUpdateWaiting, getUpdateWaiting, () => false)`),
     `setUpdateWaiting(value: boolean): void` (notifies only when the value changes; its doc comment says that only
     `app/pwa.ts` calls it), and `resetUpdateWaitingForTests(): void` (back to false, listeners cleared).
   - `apps/web/src/lib/index.ts`: add `export { useUpdateWaiting } from './updateStatus';`. Only the hook goes in the
     barrel; `pwa.ts` imports the rest from `@/lib/updateStatus`. If a lint rule objects to that import, say so in
     the note instead of adding the setter to the barrel.
   - `apps/web/src/app/pwa.ts` (71 lines): delete `updateAvailable` (13), `listeners` (16) and `setUpdateAvailable`
     (18–22). Keep every export with its signature as a wrapper over the store: `subscribeToUpdate` →
     `subscribeUpdateWaiting`, `getUpdateAvailable` → `getUpdateWaiting`, `useUpdateAvailable` → `useUpdateWaiting`.
     The `waiting` handler (45–47) calls `setUpdateWaiting(true)`: that is the "one line in `app/pwa.ts`" that
     `B8.md` item 11 tells B8 to keep. `applyUpdate` (59–63) checks `getUpdateWaiting()`, and
     `resetUpdateStateForTests` (66–71) also calls `resetUpdateWaitingForTests()`. Update the module comment (4–11).
     `Shell.tsx`, `main.tsx` and `Shell.test.tsx` don't change.
4. **Console guard** (`e2e/support/test.ts`, 93 lines).
   - Export `interface ConsoleWatch { readonly csp: string[]; readonly errors: string[] }` and
     `watchConsoleErrors(context: BrowserContext): ConsoleWatch`. It listens on the context, so pages opened with
     `context.newPage()` are covered too:
     - `context.on('console', …)`, type `error` only: a message matching `CSP_CONSOLE_PATTERN` (14) goes to `csp`;
       any other goes to `errors` as `console.error: <text> (<url>:<line>)`, from `message.location()`.
     - `context.on('weberror', …)`, an uncaught exception or unhandled rejection in any page of the context, goes to
       `errors` as `pageerror: <name>: <message>` from `webError.error()`. Check `BrowserContext.on('weberror')` and
       `WebError` in `node_modules/playwright-core/types/types.d.ts` before you use them.
   - Export `unexpectedErrors(errors: readonly string[], allowed: readonly RegExp[]): string[]`, the entries that no
     pattern matches. Match with `entry.search(pattern) !== -1`, not `pattern.test(entry)`: a regex with the `g`
     flag keeps `lastIndex` between calls and would miss the second identical message.
   - `test = base.extend<{ cspGuard: undefined; allowedConsoleErrors: readonly RegExp[] }>`, with
     `allowedConsoleErrors: [[], { option: true }]`; `cspGuard` takes `({ page, context, allowedConsoleErrors }, use)`
     and replaces its `page.on('console')` (36–40) with `watchConsoleErrors(context)`. Teardown order: first
     `expect(watch.csp, 'CSP console errors detected').toEqual([])`; then the existing `__cspViolations` check
     (45–51); then `expect(unexpectedErrors(watch.errors, allowedConsoleErrors), message).toEqual([])` with the
     message `'Unexpected console errors or page errors'`.
   - Rewrite the doc comment (16–21): what fails a test; how to allow an error (`test.use` at file level, or inside
     `test.describe(() => { … })` for one test, always with a comment giving the reason); pages from
     `context.newPage()` are covered, contexts from `browser.newContext()` are not (call `watchConsoleErrors` on
     them, as Q1's `newDevice()` will); "Failed to load resource" lines count; `console.warn` doesn't.
   - Leave `assertNoCspViolations`, `expectNoAxeViolations` and `smoke.spec.ts`'s own console check unchanged.
   - Run the whole E2E suite in all three Playwright projects. If a test logs an error on purpose (for example a
     deliberate failed fetch), allow it in that file with the narrowest pattern and a reason comment. If an error is
     a real app bug outside your allowed paths, don't fix it here: allow it narrowly with a comment starting
     `// Known app bug (U1f note):` and list it under open issues in the note.
   - New `e2e/console-guard.spec.ts`, a self-test that runs in every project. The probe text is
     `castiron-guard-probe`. Wait for each event with `Promise.all([page.waitForEvent(…), page.evaluate(…)])`, so the
     test can't finish before the error arrives:
     1. `test.fail()`: `console.error('castiron-guard-probe')` on `/today` fails the test.
     2. `test.fail()`: an `Error('castiron-guard-probe')` thrown inside a `setTimeout` fails it.
     3. With `allowedConsoleErrors: [/castiron-guard-probe/g]` (note the `g`), the message logged twice passes.
     4. `test.fail()`: an allowance that doesn't match (`[/something-else/]`) still fails.
     5. `test.fail()`: an injected inline `<script>`, blocked by the CSP's `script-src 'self' 'wasm-unsafe-eval'`
        (`apps/server/src/security-headers.ts:10`), fails even with `allowedConsoleErrors: [/.*/]`.

     A `test.fail()` test passes only if the guard really fails it, and Playwright reports "Expected to fail, but
     passed." otherwise. Prove each one: remove its listener (or the CSP routing) for a moment, see that message,
     then restore the code.
5. **Screenshots** in `.shots/U1f/` at 390×844 and 1440×900: Today with a notice card on top although the stored
   order buries it; Customize Today with a notice row; the palette showing a keyless command; the `?` dialog without
   it. No feature contributes these yet, so make them with a temporary, uncommitted edit to
   `apps/web/src/features/today/index.ts` (a notice card at order 10, one other card, one keyless command). Revert it
   before you commit; `git status` must be clean.
6. **Note:** `docs/notes/U1f.md`, with the bundle numbers, the allowance list (file, pattern, reason), the
   `test.fail()` proofs, the tamper checks and the Keyboard Shortcuts dialog behaviour from deliverable 1.

## Allowed paths
In `apps/web/src/app/`: `contributions.ts`, `registry.ts`, `registry.test.ts`, `commands.tsx`, `commands.test.tsx`,
`CommandOverlays.tsx`, `pwa.ts`, `pwa.test.ts`, the commands and Today-card bullets of `README.md`, a new
`CommandOverlays.test.tsx` only if the dialog tests don't fit in `commands.test.tsx`, and `Shell.test.tsx` only if an
existing test breaks (say why in the note). In `apps/web/src/features/today/`: `todayCardsStorage.ts`,
`CustomizeTodaySheet.tsx`, `TodayPage.test.tsx`, and the new `todayCardsStorage.test.ts` and
`CustomizeTodaySheet.test.tsx`. The new `apps/web/src/lib/updateStatus.ts` and `updateStatus.test.ts`, and one export
line in `apps/web/src/lib/index.ts`. `e2e/support/test.ts`, the new `e2e/console-guard.spec.ts`, existing
`e2e/*.spec.ts` files only to declare expected errors with `test.use`, and `docs/notes/U1f.md`.

## Tests and verification
- `registry.test.ts`: two keyless commands in one scope (`/check-in`, like B7c's "Accept check-in" and "Keep current
  targets") build without a clash; a keyless command next to a keyed one in an overlapping scope; keyless commands
  are in `registry.commands`; a duplicate keyless id still throws; `keys: '  '` throws the blank-keys error.
- `commands.test.tsx` (existing pattern: `RegistryContext.Provider` around `CommandProvider` with `pathname` and
  `navigate`, then `fireEvent.keyDown(window, …)`):
  - keyless global and scoped commands are in the palette (the scoped one only on its route) without a `<kbd>`, and
    choosing one runs it exactly once;
  - `g` + letter, single letters, Mod+Enter and `?` never run a keyless command;
  - nothing throws on keydown: add a window `error` listener and a `console.error` spy and assert both stay empty
    (jsdom turns a listener exception into a window `error` event plus a console error and does not rethrow, so
    `expect(…).not.toThrow()` proves nothing);
  - keyed shortcuts (`g t`, `?`) still work next to keyless commands;
  - the `?` dialog lists only keyed commands and has no "Current page" heading when every scoped command is keyless.
- `todayCardsStorage.test.ts` (new): a notice saved last resolves first; a notice missing from the saved order
  resolves first; order 10 comes before 15; the saved order of the other cards is kept; unknown ids are ignored; a
  hidden notice stays first with `hidden: true`; 19 is a notice and 20 is not; `moveTodayCard` and
  `toggleTodayCardHidden` behave as before.
- `CustomizeTodaySheet.test.tsx` (new): notice rows have the switch and its description and no Move buttons; Move up
  on the first non-notice row and Move down on the last row are disabled; the switch calls `onToggleVisible` and
  Move down calls `onMove`; axe-core finds no violations (pattern: `Shell.test.tsx` around line 143, with
  `import axe from 'axe-core'`).
- `TodayPage.test.tsx`: with a stored order that buries a notice card, the notice still renders first.
- `updateStatus.test.ts` (new): false by default; `setUpdateWaiting(true)` notifies once; the same value again does
  not notify; unsubscribe works; `useUpdateWaiting()` re-renders a component; the reset works.
- `pwa.test.ts`: a `waiting` event from the fake Workbox makes `getUpdateWaiting()` true, and
  `resetUpdateStateForTests()` clears it; the existing tests pass unchanged.
- `npx playwright test e2e/console-guard.spec.ts --repeat-each=3` passes in all projects (no flakes).
- Greps: `git grep -n "keys: cmd.keys" -- apps/web/src` and `git grep -n "@/app" -- apps/web/src/lib` find nothing;
  `git grep -n setUpdateWaiting -- apps/web/src` finds only `lib/updateStatus.ts`, its test and `app/pwa.ts`.
- Tamper checks (make the change, see a test fail, undo it, confirm `git diff` is back to your intended changes):
  build `globalCommands` from `activeCommands` again; make `resolveTodayCards` keep a notice's saved position;
  remove `context.on('console', …)`.
- Bundle: run `npm run build; npm run check:bundle` before your first change and at your final commit, and report
  both initial-route totals. The budget stays 200 KB gzip. B4a's branch measures 191.28 KB, so U1f should add well
  under 1 KB.
- `npm run ci` exits 0 (tsc stays clean with `exactOptionalPropertyTypes`).

## Done when
Every deliverable and test above is in; `npm run ci` exits 0; the greps, tamper checks and `test.fail()` proofs are
recorded in the note; the note reports the initial-route bundle before and after (at most 200 KB gzip); and the tree
is clean after your commits.

## Hand-off
Send `worker_done` with the commit SHAs, the bundle before and after, the allowance list (file, pattern, reason) and
these follow-ups for the coordinator:
- `docs/task-specs/Q1.md` 44–52: Q1 should use `allowedConsoleErrors`, `watchConsoleErrors` and `unexpectedErrors`
  instead of building its own `allowConsole(pattern, reason)`.
- B4a's `lib/log.ts` writes to the console, so whichever of B4a and U1f merges second reruns the full E2E suite under
  the new guard before merging.
- `docs/design/screens/today.md` line 92: notices stay on top and can be hidden but not moved; and the new copy
  "Appears at the top when needed" for `docs/design/content.md`.
