VERDICT: FIX NEEDED

# U1-review: independent review of U1 (app shell, design system, registry, Today, More)

Reviewer: Claude Sonnet 5.5 (Antigravity). Author: Gemini. Reviewed `HEAD 97f8485` against `Kav1n/feat-fitness-nutrition-app...HEAD` (74 files). Date 2026-12-06.

**Counts: blocker 0, major 2, minor 7, nit 7.**

## `npm run ci`

- **Run 1: exit 1.** `format:check`, `lint` and `typecheck` passed. `test:coverage` failed with `FAIL web src/app/Shell.test.tsx > app shell, Today, More, and SettingsHost: HookTimeoutError: Hook timed out in 10000ms` at `Shell.test.tsx:27` (see issue 2). The machine was under load (27 workers, about 7 s startup each). `build`, `check:bundle`, `e2e` and `audit` never ran.
- `npm run test:coverage` alone then passed (exit 0).
- **Run 2: exit 0.** `build` passed. `check:bundle` printed `TOTAL gzip 122.42 KB, PASS (77.58 KB headroom)`. Playwright reported `63 passed`. `npm audit` reported 4 moderate findings, all in `workbox-build`/`glob`/`minimatch`, a dev-time PWA build dependency. This matches the author's note and is not a U1 issue.

## Issues (most severe first)

### 1. major: closing the Keyboard-shortcuts overlay loses focus (WCAG 2.4.3); closing the palette loses it in Chromium
- **Where:** `apps/web/src/app/CommandOverlays.tsx:142-208` (the shortcuts `ModalDialog` is opened through controlled `isOpen` state, with no `DialogTrigger`), and `apps/web/src/ui/Dialog.tsx:17-70`.
- **Evidence** (my Playwright runs against the production build):
  - On `/settings`, I focused the sidebar "Keyboard shortcuts" button, pressed Enter, then Escape. `document.activeElement` was `BODY` in Chromium and WebKit.
  - Opening the overlay with `?` and closing it also left focus on `BODY` in both browsers.
  - Focus on `main`, then Ctrl+K, then Escape, also left `BODY` in Chromium. WebKit restored `main`.
  - For comparison, the "Add Ctrl+K" button, which uses the same palette, restored focus to the button. The sync popover also restored focus correctly.
- **Impact:** a keyboard or screen-reader user closes a dialog and is back at the top of the document.
- **Fix:** record `document.activeElement` when the overlay or palette opens, however it was opened. On close, refocus it if it is still connected, otherwise focus `main`. Do this in `CommandOverlays` or in `ui/Dialog.tsx`, or set `restoreFocus` explicitly. Add an e2e test: open with the button, `?` and Ctrl+K, press Escape, and assert focus returns to the opener.

### 2. major: `Shell.test.tsx` has a load-dependent hook timeout that fails CI
- **Where:** `apps/web/src/app/Shell.test.tsx:27` (`beforeAll(async () => { await Promise.all([import('@/ui/Dialog'), import('@/ui/Switch')]) })`, no timeout argument, so the 10 s default applies).
- **Evidence:** failed in CI run 1 (`HookTimeoutError`), which skipped every test in that file (7 skipped). The same suite passed on re-run. The author's note describes this lazy-import path as stabilized, but the pre-warm hook is itself the flaky part.
- **Fix:** pass an explicit timeout (`beforeAll(..., 60_000)`) or remove the pre-warm and use `await screen.findBy…` with a longer `timeout`. Do not rely on the default 10 s hook timeout while other worktrees share the machine.

### 3. minor: `package-lock.json` does not record the new `axe-core` dev dependency
- **Where:** `apps/web/package.json:45` adds `"axe-core": "4.14.1"`. The `"apps/web"` workspace block in `package-lock.json` (lines 49-90) does not list it. The lockfile has only the transitive `node_modules/axe-core` 4.14.1 (line 5508) and `"axe-core": "~4.14.1"` at line 105 under `@axe-core/playwright`. `git diff --name-only` contains no `package-lock.json`.
- **Evidence:** `npm ci --dry-run` exits 0 because the transitive copy satisfies the range. The lock metadata is still stale, so the next `npm install` will change the lockfile.
- **Fix:** run `npm install --package-lock-only` and commit the lock change. The spec allows `package-lock.json` for a justified dependency.

### 4. minor: the React Aria CSP sentinel is not covered by any test and depends on internals
- **Where:** `apps/web/index.html:14` (`<meta id="react-aria-pressable-style" name="react-aria-pressable-style" content="external">`) and `apps/web/src/app/styles.css:104-106` (`[data-react-aria-pressable] { touch-action: pan-x pan-y pinch-zoom }`).
- **Evidence:**
  - My grep of `apps/`, `e2e/` and `scripts/` finds the id only in `index.html`.
  - `node_modules/react-aria/dist/private/interactions/usePress.mjs` (about lines 594-618) injects the `<style>` only when `ownerDocument.getElementById('react-aria-pressable-style')` is absent. It also skips injection when `NODE_ENV === 'test'`, so Vitest can never catch a regression.
  - The id and the `data-react-aria-pressable` attribute are private implementation details. `react-aria-components` is pinned exactly (`apps/web/package.json:26`, `1.23.0`). The transitive `react-aria` 3.54.0 only changes when someone bumps that pin or the lock, so an upgrade is a deliberate event.
  - The current build works. On `/today`, `/more` and `/settings` (Chromium and WebKit) there were 0 `<style>` elements, the sentinel resolved to the `<meta>`, 3-4 pressable elements were mounted, and no `securitypolicyviolation` fired.
- **Does the sentinel survive a minor upgrade?** Not guaranteed (**unverified** for any version other than 3.54.0). If React Aria renames the id, CI only notices if the existing e2e CSP checks happen to mount a pressable and see the violation event.
- **Fix:**
  1. Add an e2e assertion on the production build: `document.querySelectorAll('style').length === 0` and `getElementById('react-aria-pressable-style')?.tagName === 'META'` after a hover and a click.
  2. Add a Vitest "upgrade tripwire" that reads the installed `react-aria` `usePress.mjs` and asserts it still contains both `react-aria-pressable-style` and `data-react-aria-pressable`.
  3. Put a comment next to the meta tag naming the upgrade check.

### 5. minor: `z.config({ jitless: true })` is deferred to B4a with no guard, and the order requirement is tighter than the note says
- **Where:** nowhere in the code (`grep jitless` finds nothing). The note's §6 hands it to B4a.
- **Evidence:** in `node_modules/zod/v4/core/schemas.js:1194-1196`, `$ZodObject` reads `globalConfig.jitless` and `util.allowsEval.value` when each schema is constructed. So the probe runs at module evaluation, not at first parse. `util.js:218-221` skips the probe only if `jitless` was already set. U1's initial bundle is clean (`lib/dates.ts` imports only types from `@castiron/core/schema`). The first feature that imports a schema at runtime will fire a CSP violation unless the config ran first.
- **Where it should live:** a web-only side-effect module, `app/boot.ts` (B4a), imported first from `main.tsx`. Each Worker and the service worker (`sw.ts`, `workers/*`) need the same first-import, because their script headers carry the CSP. It should not live in `core/schema`: that package is shared with the server, where JIT is wanted, and `z.config` is global.
- **Fix:** U1 can add a first-line `import './boot-zod'` placeholder in `main.tsx`, or B4a does it. Either way, add a guard test: an e2e that loads a route which parses a Zod schema and asserts that no `securitypolicyviolation` fires. B4a should also add a lint rule that `boot` is the first import in each entry.

### 6. minor: settings section ids are validated only by type, not at runtime
- **Where:** `apps/web/src/app/contributions.ts:12-22` (`SettingsSectionId` union). `apps/web/src/app/registry.ts:97-212` throws on duplicate ids.
- **Evidence:** the registry has no check that `section.id` belongs to the fixed list, or that `order` follows the canonical order. A cast or JS caller could register an unknown slug. The coordinator's brief says slugs are "unique and validated".
- **Fix:** export `SETTINGS_SECTION_IDS` as a runtime array and throw (dev) or ignore (prod) on an unknown id. Add a registry test for it.

### 7. minor: single keys and chords still fire in contexts the code does not guard
- **Where:** `apps/web/src/app/commands.tsx:401` (`isInputLike` only), `428-437` (only `isPaletteOpen` and `isShortcutsOpen` are checked), `378-380` (Escape dismisses the latest toast).
- **Evidence:**
  - With `div[role=textbox]` focused, typing `gt?gs` navigated to `/today` in Chromium and WebKit. This is spec-compliant (the spec lists only input, textarea, select and contenteditable) but surprising.
  - By code reading, **unverified in a browser** because no Today cards or Customize button exist in the production build: chords and `?` also run while the Customize sheet, an AlertDialog or a React Aria listbox, menu or select typeahead is open. The handler never checks `event.defaultPrevented` or `[aria-modal="true"]`. Escape also dismisses a toast while a popover or select is handling that same Escape.
- **Fix:** return early on `event.defaultPrevented`, when `document.querySelector('[aria-modal="true"]')` is non-null, and when the target is inside `[role=textbox|searchbox|combobox|spinbutton|listbox|menu|grid]`. Add tests for the Customize sheet and for `role=textbox`.

### 8. minor: the e2e suite leaves the specified accessibility and CSP states untested
- **Where:** `e2e/shell.spec.ts:37-39` fails only on `serious` or `critical` axe results. There is no test with the palette, a sheet or an Undo toast open, no `prefers-reduced-motion` test, and no 200% zoom test. The 320 px test exists. The Undo toast and the Customize sheet cannot be reached from the production build.
- **Evidence:** I ran axe with all impacts myself (see "Checked and fine"): clean. So the suite's filter hides nothing today but would hide `moderate` regressions later.
- **Fix:** include `moderate` in the axe gate or document why not. Register a test-only Today card and Undo toast behind a dev/test flag so e2e can open the Customize sheet and an Undo toast and re-run axe and the CSP listener. Add a reduced-motion check (`getComputedStyle(...).transitionDuration` is at most 0.01 ms) and a 720 px (200%) reflow check.

### 9. minor: some domain components in `docs/design/components.md` are missing and the note does not say so
- **Where:** `apps/web/src/ui/index.ts` exports. `MacroSummary` (§4.3), `FoodRow` (§4.4) and `ActiveWorkoutBar` (§4.6) are absent. `SetRow`, `WorkoutNumberPad`, `RestTimerBar` and `MuscleMapSVG` are explicitly B6a's (`docs/task-specs/B6a.md:23`). I found no task spec that claims the other three.
- **Evidence:** the U1 spec says "everything `components.md` specifies", with a shell-minimum list. All shell-minimum components are present (Button, IconButton, TextField, NumberField, Switch, Checkbox, Radio, SegmentedControl, Select, Tabs, ModalDialog, Sheet, Popover, ActionMenu, Toast, Banner, Card, ListGroup, EmptyState, Progress and EnergyRing, LoadingSkeleton, ChartContainer, DateStrip, SyncBadge).
- **Fix:** add a line to the U1 note saying which components are deferred and to whom (B5a for `MacroSummary`/`FoodRow`, B6a for `ActiveWorkoutBar`), and make the coordinator assign `MacroSummary`, `FoodRow` and `ActiveWorkoutBar` in a task spec.

### Nits
10. **Hard-coded colours outside the tokens:** `app/Shell.tsx:199` (`bg-black/15` on a kbd chip), `ui/ChartContainer.tsx:116,117,125` (hex fallbacks in `readCssColor`), `ui/BrandMark.tsx:17-26` (brand logo fills). Use a token (or `color-mix`) for the kbd chip; the rest are acceptable if commented.
11. **Sidebar and More links point at routes that do not exist yet** (`/targets`, `/account`, `/data`, `/about`, `/diagnostics`, `/food/library/foods`), so they land on the not-found page until later tasks. The mobile More tab is not highlighted on `/settings`. Mention in the note.
12. **Keys after `g` are always consumed** (`commands.tsx:416-426`, `preventDefault`). Verified: `g` then Tab leaves focus unchanged, so Tab is swallowed for up to 1.5 s. The spec says a cancelling key must not fire its own shortcut; it does not require `preventDefault` for Tab. Let Tab, Shift+Tab and navigation keys cancel the chord without `preventDefault`.
13. **The first Escape in the palette clears the typed query and a second closes it** (standard `SearchField` behaviour; verified). Consider closing the palette on the first Escape, or document it.
14. **Today's heading date is computed at render** and goes stale after midnight on a tab left open. Subscribe to a minute tick or a day-change event.
15. **Toast edge cases (code reading, unverified at runtime):** re-pushing the same id does not restart the timer (effect deps `[item.id, paused, shouldPersist]`); on iPhone the hidden older toasts keep their timers and Mod+Z undoes the newest even if hidden; the region at `ui/Toast.tsx:341-342` is a `div aria-label` with no role.
16. **Mod+K and Mod+Z match `event.key` only.** On non-Latin keyboard layouts the Latin letter is not produced, so the shortcut will not fire. Fall back to `event.code` (`KeyK`, `KeyZ`). **Unverified.**

## Deliverable status (U1.md 1-11)

| # | Deliverable | Status | Evidence |
|---|---|---|---|
| 1 | Tokens and global styles | done | `ui/tokens.css` matches `docs/design/tokens.css` (my script: 739 custom properties each, 0 missing, 0 changed). Cyclic `--font-sans` removed from `app/styles.css`. Reduced-motion block at `styles.css:170-179`; high-contrast and forced-colors blocks in `tokens.css:445,720,1032`. |
| 2 | Theme | done | `public/theme-init.js` (0.25 KB raw, 0.18 KB gzip, classic, try/catch); `lib/theme.ts` `useTheme()`; `viewport-fit=cover` in `index.html`. |
| 3 | Component library | partly done | All shell-minimum components present with 44 px targets (`ui/Button.tsx:28-30`) and tests. `MacroSummary`, `FoodRow`, `ActiveWorkoutBar` missing (issue 9). |
| 4 | Contributions registry | done | `app/contributions.ts`, `app/registry.ts`, `app/README.md`; duplicate checks for route, Today card, quick action, settings section, shell slot, command and More link; type-only feature import; `moreLinks` and `initialRouteRedirect` recorded as ARCHITECTURE proposals. Runtime slug validation gap: issue 6. |
| 5 | Shell | done | Tab bar (verified at 390 px) and sidebar (1440 px), skip link, landmarks, focus to `main` on route change, `sync/status.ts` with "Local only" default. |
| 6 | Routes | done | `/` redirects to `/today`, `/more`, `/settings`, `/settings/$section`, not-found, error boundary. Customize sheet code present, but unreachable in the production build with no cards. |
| 7 | Commands and shortcuts | mostly done | Palette, `?` overlay, chords, Mod+K, Mod+Z, switch, platform modifiers. Edge-case findings: issues 7, 12, 13, 16. |
| 8 | Toasts and live regions | done | Undo toast 8 s default, 5 s floor, persist preference, pause on hover and focus, polite and assertive regions. |
| 9 | Helpers in `lib/` | done | `dates.ts`, `format.ts`, `storage.ts` with `DeviceKey` union (all five keys), tests incl. a DST test. |
| 10 | Bundle check | done | Fail path proven (below). |
| 11 | E2E | done, with gaps | `e2e/shell.spec.ts` on three projects; gaps in issue 8. |

## Checked and fine

- **Scope (item 7):** every changed non-`app/ui/features/today` path is allowed or an approved exception: `index.html`, `public/theme-init.js`, `apps/web/package.json`, `features/*/index.ts` (incl. new `targets`), `lib/*`, `sync/status.ts` and `sync/index.ts` (export lines only), `main.tsx` (import reorder only), `test/setup.ts`, `scripts/check-bundle.ts`, root `package.json` and `tsconfig.json`, `eslint.config.js`, `e2e/shell.spec.ts`, `e2e/smoke.spec.ts`, `docs/notes/U1.md`. `app/boot.ts`, `db/`, `sw.ts`, `workers/` and `packages/core` are untouched.
- **Bundle (item 6):** `npm run build` then `npm run check:bundle` passes at 122.42 KB gzip. Fail path proven: I added a temporary 260 KB random-data module imported from `main.tsx`; the check printed `FAIL: Initial route JS is 378.29 KB gzip, exceeding the 200.00 KB budget (ADR-0002)` and exited 1. I reverted `main.tsx`, deleted the temp file, rebuilt, and the check passed again. `git status` is clean. The script follows only static imports and ignores dynamic imports, as specified.
- **Accessibility, axe (item 4):** I ran axe (tags wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa, best-practice; **all impacts**) on `/today`, `/more` and `/settings` at 390 × 844 and 1440 × 900, light and dark, in Chromium and WebKit: 24 of 24 passed with zero violations of any impact. `/settings` was tested on the empty host.
- **Keyboard-only tab order:**
  - Desktop (Chromium): skip link, brand link, Add (Ctrl+K), Today, Food, Train, Progress, Body, Targets, Food Library, Settings, Account, Data, About, Sync status, Keyboard shortcuts, Diagnostics.
  - Mobile: skip link, Sync status, Today, Food, Train, Progress, More.
  - Every stop showed a focus ring, and every target was at least 44 px.
  - The shortcuts overlay traps Tab inside it (Close button and the switch only). `g t` typed inside it does not navigate.
  - Focus return on close is broken in some cases: issue 1.
- **Reflow and motion:** no horizontal scroll at 320 × 568, 320 × 256 (400% zoom) or 720 × 450 (200% zoom) on the three routes (`scrollWidth === clientWidth`, both browsers). At 720 px the bottom bar is shown and the sidebar is hidden. Under `prefers-reduced-motion: reduce`, computed `transition-duration` and `animation-duration` were 0.01 ms on every sampled control and `scroll-behavior` was `auto`. Forced-colours emulation rendered `/today` (screenshot taken, **not visually inspected in depth**).
- **Shortcut edge cases (item 5, my own Playwright tests, Chromium and WebKit):**
  - `g t` navigates.
  - `g` followed by more than 1.8 s and then `t` does nothing (the timeout is 1.5 s).
  - `g`, Ctrl+K opens the palette and cancels the chord; after Escape, `t` does nothing.
  - Ctrl+Alt+`g`, Ctrl+Alt+`?` and a synthetic Ctrl+Alt+`k` trigger nothing.
  - Typing `gt?gs` in an input, a textarea or a contenteditable triggers nothing; Ctrl+Z is not `defaultPrevented` in any of the three and real Ctrl+Z undoes the typing in input and textarea.
  - Ctrl+Z outside a text field with no toast is not prevented.
  - With `castiron.shortcuts.enabled=false`, `g t` and `?` do nothing and Ctrl+K still opens the palette.
  - The Mod+Z-runs-Undo-outside-text path is covered only by unit tests (no UI pushes a toast in the production build).
- **CSP (item 9):** I served the production build through the repo's Node entry (`apps/server/src/node.ts`), which applies the real security headers (the repo's `security-headers.test.ts` keeps them in sync with `public/_headers`). On `/today`, `/more` and `/settings` in Chromium and WebKit, with the palette (Ctrl+K and typing), the `?` overlay and pressable hovers exercised, no `securitypolicyviolation` fired and `document.querySelectorAll('style').length` was 0. **Unverified:** the Customize sheet and an Undo toast with the CSP, because neither is reachable in the production build (issue 8). The `ModalDialog` and `Sheet` share the same React Aria `Modal` code as the palette and shortcuts overlay.
- **Zod:** `lib/dates.ts` imports only types from `@castiron/core/schema`, so the initial bundle contains no Zod and no probe. Placement guidance: issue 5.
- **Registry:** duplicate Today card, quick action, settings section, shell slot, command and More-link ids throw. Overlapping-scope key clashes throw. All covered in `registry.test.ts` and `commands.test.tsx`.
- **Design-system fidelity:** only the hard-coded colours in nit 10; component states, 44 px targets, focus rings and reduced motion were consistent in the files I read.

## Not verified

- Real-device iOS behaviour, as the author's note also says.
- Screen-reader output (VoiceOver and NVDA).
- Non-Latin keyboard layouts.
- The Customize sheet and Undo toast in the production build with the CSP.
- Toast timer behaviour at runtime (read from code only).
