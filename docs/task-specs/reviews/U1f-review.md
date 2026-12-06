# U1f-review — Independent review of task U1f (shell follow-ups)

Read `docs/task-specs/reviews/_feature-review-common.md` first and do everything in it; this file adds the task
specifics and the focus items. U1f is shell work, not a feature screen, so some common items shrink: item 3 covers
the shell flows U1f touches (command palette, `?` dialog, Customize Today, the "Update ready" toast); item 4 applies
only as the `lib/` import rule in focus item 4; item 5 applies only to the one new string; item 9 (undo) does not
apply.

- Task: U1f (`docs/task-specs/U1f.md`), author **gemini-4-neon**. You are a different model family on purpose.
- Worktree: `C:/Users/kav1n/orca/workspaces/fitnessAppAttempt/u1f-shell-followups` (branch
  `Kav1n/u1f-shell-followups`).
- Output: `docs/notes/U1f-review.md`, committed alone as `docs(notes): U1f review`.
- Extra reading: `docs/notes/S1.md` follow-ups 1 (lines 125–142) and 7 (172–173), and the files as they were before
  U1f, for example `git show Kav1n/feat-fitness-nutrition-app:e2e/support/test.ts` and
  `git show Kav1n/feat-fitness-nutrition-app:apps/web/src/features/today/todayCardsStorage.ts`.

## Focus items (in addition to the common checks)
1. **Keyless commands: checklist (a)–(d) of deliverable 1.**
   - (a) No unguarded `normalizeKeyCombo(cmd.keys)` is left in `commands.tsx`. All four matchers in `handleKeyDown`
     (Mod+Enter, the chord match, `hasChord`, the direct match) use `keyedActiveCommands`, the effect's dependency
     array lists it, and no `!` or `as` hides `string | undefined`.
   - (b) `git grep -n "keys: cmd.keys" -- apps/web/src` finds nothing; the `paletteEntries` copy uses
     `...(cmd.keys ? { keys: cmd.keys } : {})`.
   - (c) `globalCommands` and `scopedCommands` are built from `keyedActiveCommands`, and `CommandOverlays.tsx` types
     both props as `readonly KeyedCommandContribution[]`.
   - (d) The tests prove that a keyless command runs exactly once from the palette, that no keydown (`g` + letter,
     single letters, Mod+Enter, `?`) runs it, that a keydown never throws, and that it is absent from the `?` dialog,
     whose "Current page" section disappears when every scoped command is keyless. Check that the no-throw test can
     see a throw: in jsdom a listener exception becomes a window `error` event plus a console error and is not
     rethrown, so `expect(…).not.toThrow()` alone proves nothing. `npm run typecheck` is clean.
   - Try it in the browser: add a temporary keyless command (uncommitted; revert it afterwards), find and run it from
     Mod+K, then open `?` and confirm it is not listed.
2. **Registry rules.** Two keyless commands in one scope build. A keyed clash still throws ("Shortcut key clash
   between …"), a duplicate keyless id still throws, and `keys: '  '` throws the blank-keys message from the spec.
   Keyless commands are in `registry.commands`. The `buildRegistry` doc comment and the README commands bullet
   describe palette-only commands.
3. **Notices pinned.** Compare `resolveTodayCards` with the pre-U1f version: notices (`order < 20`) come first,
   sorted by `order` with ties in registry order; their saved positions are ignored; non-notice cards resolve exactly
   as before; hidden flags are kept. Try to bury a notice through the Customize sheet and through a hand-edited
   `castiron.today.cards` value in localStorage. In the sheet, notice rows keep the switch with its description and
   have no Move buttons, Move up is disabled on the first movable row, keyboard focus order makes sense, and axe is
   clean at 390×844 and 1440×900.
4. **`useUpdateWaiting()`.** `git grep -n "@/app" -- apps/web/src/lib` finds nothing, and only the hook is exported
   from `lib/index.ts`. `git grep -n setUpdateWaiting -- apps/web/src` lists only `lib/updateStatus.ts`, its test and
   `app/pwa.ts`. `pwa.ts` keeps no second copy of the flag, so `useUpdateAvailable()` and `useUpdateWaiting()` read
   one store; every old `pwa.ts` export keeps its signature; the `waiting` handler is the single line that `B8.md`
   item 11 tells B8 to keep; `applyUpdate` still does nothing when no update is waiting. `Shell.test.tsx` passes
   unchanged (the "Update ready" toast).
5. **Console guard.** `allowedConsoleErrors` is a real option fixture with default `[]`, usable per file and per
   `test.describe`. A CSP console error or `securitypolicyviolation` event fails a test even with `[/.*/]`. The
   listeners are on the context, so `context.newPage()` pages are covered; uncaught errors arrive through `weberror`.
   `unexpectedErrors` matches with `search`, so a `g` pattern matches a repeated message. The doc comment explains the
   API and the `browser.newContext()` gap. Run `npx playwright test e2e/console-guard.spec.ts --repeat-each=3` in all
   projects. Every allowance added to an existing spec is narrow, has a reason comment and is listed in the note; a
   `// Known app bug (U1f note):` allowance is also an open issue in the note. Judge whether any allowance hides a
   real bug.
6. **Tamper at least two.** Break one rule locally, confirm a test fails, and restore it (`git diff` empty). For
   example: build `globalCommands` from `activeCommands`; let `resolveTodayCards` keep a notice's saved position;
   make `setUpdateWaiting` skip notifying; remove `context.on('console', …)` (the self-test must then report
   "Expected to fail, but passed.").
7. **Bundle.** `npm run build; npm run check:bundle`: the initial route is within 200 KB gzip and matches the note's
   "after" number, and the note also has a "before" number.
8. **Screenshots.** `.shots/U1f/` has Today with a notice on top, Customize Today with a notice row, the palette with
   a keyless command and the `?` dialog without it, at 390×844 and 1440×900. The temporary edit the author used to
   make them (`features/today/index.ts`) is not committed.
9. **Scope.** `git diff --stat Kav1n/feat-fitness-nutrition-app...HEAD` touches only U1f's allowed paths. Nothing
   under `apps/web/src/db/**`, `app/boot.ts`, `main.tsx`, `Shell.tsx`, `TodayPage.tsx`, `features/today/index.ts`,
   `playwright.config.ts`, the package files, the lockfile or the design docs changed, and changes to existing
   `e2e/*.spec.ts` files are only `test.use` allowances.
