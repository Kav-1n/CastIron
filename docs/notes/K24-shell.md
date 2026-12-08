# K24-shell — WebKit focus tests in `e2e/shell.spec.ts`

## Outcome

Both failures were app bugs, not only test races, and one more test race was removed. Focus return no longer
depends on animation frames. Root causes (all reproduced on the server with probes, then verified fixed):

| # | Symptom | Root cause | Evidence |
|---|---|---|---|
| 1 | `shell.spec.ts` "Command Palette (main and button)", iphone-webkit: Escape after Ctrl+K from `<main>` leaves the palette open | Escape is handled only by `onKeyDownCapture` on a div *inside* the palette. In iphone-webkit the search input takes focus ~200 ms after the palette is visible. Escape pressed before that targets `<main>`, which is outside the dialog, so nothing handles it. | Probe with focusin/keydown log (iphone-webkit): `1466 keydown MAIN` (Escape), `1669 focusout MAIN`, `1678 focusin INPUT`, palette still open 3 s later. In desktop-webkit focus arrived at 1308 ms, before Escape at 1446 ms, so it closed. |
| 2 | Same test, desktop-webkit, step 4: after typing "Today" and Escape the sidebar Add button is "inactive" | A **stale deferred restore** from the *previous* close. `restoreFocusAfterModalClose` waits two nested rAFs. React Aria's `FocusScope` restores focus in its own (first) rAF, so the test's `expect(main).toBeFocused()` is satisfied early and the test goes on (`addBtn.focus()`, Ctrl+K). Our second rAF then runs late (126–237 ms after scheduling under load) and moves focus to the old opener (`main`) while the new palette is about to open, so the new palette captures `main` as its opener and returns focus there. | Probe (steps 3 + 4 of the test, rAF wrapped to log wait time): failed 3 of 8 runs; every failing log shows `raf-run (waited 126/237/161)` → `focusout BUTTON` → `focusin MAIN` right after `addBtn.focus()`, before step 4's Ctrl+K (`keydown MAIN`). The probe with step 4 alone passed 6 of 6 (no earlier close pending). My earlier worry that focus return needs frames is not what happens: the frames ran, just late. |
| 3 | `shell.spec.ts:92` Keyboard shortcuts (desktop-webkit), Add button "inactive" at the end, only under load | Same mechanism as #2: the test closes with the Close button (restore to `shortcutsBtn` scheduled), `FocusScope` already put focus there, the test moves on with `addBtn.focus()` and `?`, and the late nested-rAF restore pulls focus back to `shortcutsBtn` (and `?` then records that as its opener). Not reproduced separately; inferred from the same code path, and the test now passes 3/3 in both WebKit projects plus the repeat runs below. | Same code path as #2. |
| 4 | "Gives up when focus is inside a modal" | Real: if the overlay was still mounted/focus still inside it when the restore ran, nothing returned focus later. | Code reading (`run()` returned early). Now it keeps watching until the overlay is gone. |
| 5 | `setShortcutsOpener` inside the `setShortcutsOpen` updater (`?` command) and `setPaletteOpener`/`setPaletteCloseFocusMode`/`setPaletteQuery` inside the `setPaletteOpen` updater (Ctrl+K) | Updaters can run during render and twice in StrictMode. It was **not** the cause of the failures above (activeElement is the same at render time), but it is a side-effect-in-updater smell. | Fixed anyway (below). |

## Fix

- `apps/web/src/ui/focusRestore.ts` — `restoreFocusAfterModalClose` (same exports and signature):
  - first attempt runs immediately; callers (`useRestoreFocus` effects) run it in the commit that unmounted the
    overlay, when focus has already fallen to `<body>`, so no frame is involved;
  - if focus is still inside a dialog, or opener/`<main>` are still `inert`/`aria-hidden` (React Aria clears that
    on unmount), it retries from a `MutationObserver` (child list + `aria-hidden`/`inert`/`hidden` changes) for at
    most 1 s;
  - it finishes without touching focus when focus already sits on a real element outside every dialog (React
    Aria's `FocusScope` or the user already put it there), after any `keydown`/`pointerdown` (the user moved on),
    when a newer restore starts, when a new overlay opens (`useRestoreFocus`), or at the deadline. A restore can
    therefore never steal focus later.
  - `restoreFocusAfterModalClose(null)` (navigating close) still moves focus to `<main>` unless a dialog holds it.
- `apps/web/src/app/commands.tsx`:
  - Escape pressed while focus is on the page behind an open palette or shortcuts dialog now closes it
    (`defaultPrevented` from React Aria/inner handlers still wins; the inner handlers stop propagation, so no
    double handling). Real-user effect: Escape in the first ~200 ms after Ctrl+K is no longer dropped in
    Safari.
  - the `?` command calls `openShortcuts()` (only reachable while closed: the key handler closes an open dialog
    first); the Ctrl+K handler toggles from `isPaletteOpen` instead of calling setters inside an updater.
- `e2e/shell.spec.ts` — after each `toBeVisible` of `paletteSearch`, `await expect(paletteSearch).toBeFocused()`
  (7 places, including the Settings palette test, which types straight after opening and would lose characters
  typed before focus arrived). No sleeps, retries, skips or longer timeouts.

## Files changed

`apps/web/src/ui/focusRestore.ts`, `apps/web/src/ui/focusRestore.test.ts` (new, 8 tests),
`apps/web/src/app/commands.tsx`, `apps/web/src/app/commands.test.tsx` (2 tests), `e2e/shell.spec.ts`,
`docs/notes/K24-shell.md`.

## Commands run and results

| Check | Result |
|---|---|
| Probe loop (steps 3 and 4 of the palette test, rAF-wrapped), before the fix | desktop-webkit: 3 of 8 failed, each with a late `raf-run` then `focusin MAIN` |
| Same probe after the fix | desktop-webkit: 8 of 8 passed (probe spec deleted, never committed) |
| Palette test (`shell.spec.ts:134`) and Keyboard-shortcuts test (`:93`), alone, `--workers=1` | 3 of 3 each in desktop-webkit and iphone-webkit (12 of 12) |
| `cd apps/web && npx vitest run --maxWorkers=2 src/ui src/app` | 10 files, 86 tests passed |
| `npm run lint:changed`, `npm run format:check`, `npm run typecheck` | clean |
| `npm run check:bundle` | initial route +0.18 KB gzip (limit 0.2 KB) |
| `heavy.sh timeout 3000 npx playwright test e2e/shell.spec.ts --repeat-each=5 --workers=2` (all 3 projects) | 255 passed, exit 0, 12 min |
| `heavy.sh timeout 3600 npm run ci` (full gate) | exit 0 (42 min including queue wait): 167 unit files / 3081 tests passed (3 skipped); e2e 444 passed in all 3 projects; `npm audit --audit-level=high` reports only 4 moderate advisories (glob/minimatch via vite-plugin-pwa), which is not a failure |

The first queued repeat run (ticket 15) was killed by another worker's `pkill -f "playwright test"`. It was not
a test failure; the re-queued run (ticket 27) is the one that counts. No WebKit test failed in the full gate,
so no single-test reruns were needed.

## Decisions

- Kept the exports of `focusRestore.ts` unchanged; the "cancel pending restore" hook is module-internal.
- `MutationObserver` + a 1 s deadline instead of timers/rAF polling: it is frame-independent and also the
  smallest code. Initial-route bundle delta is +0.18 KB gzip (184.09 → 184.27 KB, `check:bundle`), under the
  0.2 KB limit; the first, more defensive version (extra poll timer, more event types) was +0.29 KB and was
  trimmed.
- Did not add a `setTimeout` poll: React Aria's cleanup mutates attributes, which the observer sees.

## Open issues / follow-ups

- `useRestoreFocus` captures `document.activeElement` at open when no explicit `opener` is given; for
  `ModalDialog` that effect runs after the dialog has already taken focus (children's effects run first), so
  callers should pass `opener` explicitly (the shortcuts dialog and palette do). Not changed here.
- Other overlays still close on Escape only while focus is inside them; only the palette and the shortcuts
  dialog got the page-level Escape fallback.
