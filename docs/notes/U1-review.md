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

---

## Re-review 1 (fix round 1)

VERDICT (re-review 1): FIX NEEDED

Reviewer: Claude Sonnet 5.5 (Antigravity). Reviewed head `aae4ea9` (fix commits `bdcc46c` and `aae4ea9`; integration `317e82d` merged as `6380406`) against `Kav1n/feat-fitness-nutrition-app...aae4ea9`. Brief: `u1-fix1.txt` (it wins over the first review where they differ). The author did not change this file (`git diff 1fb60ac..aae4ea9 -- docs/notes/U1-review.md` is empty).

**Counts: blocker 0, major 0, minor 2, nit 3.** The two original majors are resolved. One minor is a missed requirement of the brief (palette-command navigation focus); the other is an e2e timeout flake that made the first `npm run ci` exit 1.

### Per-item status (brief items 1 to 16)

| # | Status | Evidence |
|---|---|---|
| 1 focus return | **Partly** | Verified in Chromium and WebKit (scratch Playwright against the production build). Sidebar Keyboard shortcuts button, `?` from a focused button, `?` from `main`, Ctrl+K from `main`, Ctrl+K from a focused button, Ctrl+K from body: both Escape and the Close button return focus to the opener (`main` when the opener was `main` or body). Palette command "Keyboard shortcuts" from a focused Add button carries the opener, so Escape lands on Add. Shared `useRestoreFocus` in `ui/Dialog.tsx` is used by `ModalDialog`, `AlertDialog`, `Sheet` and the palette. `Shell.test.tsx:299` covers the removed-opener fallback to `main`. **Not met:** a palette command that navigates leaves focus on the opener, not `main` (issue 1). Quick-action opener: unit-level only, no quick action exists in the production build (**unverified** in a browser). |
| 2 hook timeout | **Resolved** | `beforeAll(..., 60_000)` in `Shell.test.tsx:38`, `commands.test.tsx:20`, `components.test.tsx:54`. No `testTimeout` or `hookTimeout` change (`git diff ... -- '*vitest*' '*vite.config*'` is empty). `npx vitest run --project web` three times in a row: exit 0 each time, 14 files; durations 65.54 s (cold, right after other heavy runs), 11.58 s, 8.95 s. No other U1 test awaits a lazy chunk under the default timeout (searched `import(`, `lazy`, `beforeAll`). |
| 3 lock | **Resolved** | The lock diff is one line, `+ "axe-core": "4.14.1"` in the `apps/web` devDependencies. `npm ci --dry-run` exit 0. I did not run a real `npm ci` (it would rewrite `node_modules` while the other checks used it); the author reports exit 0, 643 packages. |
| 4 CSP sentinel | **Resolved** | `e2e/shell.spec.ts:168` checks `/today`, `/more`, `/settings` after hover and click on the production build: 0 `<style>`, sentinel `META`, `touch-action` computed. It passes in all three projects. `react-aria-csp.test.ts` reads the installed `usePress.mjs?raw` and `index.html?raw`. **Proof it fails, not skips:** I changed the path to `usePressWRONG.mjs`, ran it: exit 1, `FAIL ... Failed to resolve import`, `1 failed`; restored with `git checkout`. `index.html` comment names both tests. |
| 5 Zod jitless | **Accepted** | No U1 code change, as decided; one line in the author's note (§7.2). `apps/web/src/lib/dates.ts` still only imports types. |
| 6 settings ids | **Resolved** | `order` is gone from `SettingsSectionContribution`. `registry.test.ts:64` asserts canonical order, a throw in dev/test (`isProd: false`), and warn plus skip in production (`isProd: true`, `console.warn` spied). README line 50-52 matches the code. |
| 7 shortcut guards | **Resolved** | `commands.test.tsx:316` covers `defaultPrevented`, `role=textbox` and `role=listbox`, Customize-style sheet open (`g t`, `?`, Ctrl+K do nothing, Escape keeps the toast, Mod+Z still undoes). My browser probes (both browsers): focus in `role=combobox`: `g s` and `?` do nothing; focus on a `menuitem` inside `role=menu`: nothing; capture-phase `preventDefault` on `?`: no overlay; foreign `aria-modal=true` dialog: Ctrl+K does not open the palette and `g s` does not navigate. |
| 8 e2e a11y/CSP | **Resolved** (caveat: issue 2) | `e2e/support/test.ts`: auto fixture records `securitypolicyviolation` and CSP console errors; axe uses `wcag2a/aa/21a/21aa/22aa` and fails on every impact; no disabled rules in e2e (the only disabled rule, `color-contrast` in jsdom, has a comment). **Proof the fixture fails:** I added a temporary spec injecting an inline `<style>` after load; it failed in Chromium and WebKit (`CSP console errors detected`, `2 failed`); I deleted it. `shell.spec.ts` and `smoke.spec.ts`: every old assertion is kept or moved onto the shared helpers (smoke H1 and title changed per the coordinator); expect count 33 to 73. New: axe with palette open and shortcuts overlay open (light and dark), reduced motion, 320 and 720 px reflow, jsdom axe for the Customize sheet (`Shell.test.tsx:148`) and a visible Undo toast (`Toast.test.tsx:264`). Production bundle: none of `expectNoAxeViolations`, `__cspViolations`, `cspGuard`, `axe-core` appears in `apps/web/dist`. (Minified function names such as the `*ForTests` exports are not searchable; those exports are unchanged from the first review and are tree-shaken.) |
| 9 deferrals | **Resolved** | Note §7.2 lists MacroSummary, FoodRow and ProvenancePill for B5a and ActiveWorkoutBar and RestTimerBar for B6a. |
| 10 hard-coded colours | **Resolved** | `Shell.tsx` uses `color-mix(in srgb, var(--text-on-accent) 18%, transparent)`; comments added in `ChartContainer.tsx` and `BrandMark.tsx`. |
| 11 missing routes / More tab | **Partly** | Owners are listed in the note (§7.2). The More tab is current on `/more`, `/settings`, `/settings/general` and contributed `moreLinks` routes (`Shell.test.tsx:259`, e2e on `/more` and `/settings`). `morePaths.ts` still keeps a hard-coded `MORE_STATIC_PATHS` list beside the registered `moreLinks` (nit 4). |
| 12 g chord keys | **Resolved** | `commands.test.tsx:406`: Tab is not `preventDefault`ed and cancels the chord. |
| 13 palette Escape | **Resolved** | `commands.test.tsx:427` and `shell.spec.ts:150-165`: first Escape closes with text typed; next open is empty. |
| 14 Today date | **Resolved** | `TodayPage.test.tsx` covers a midnight crossing with re-arm, spring-forward and fall-back nights, `visibilitychange` and `focus`. I ran the file under `TZ=America/New_York`, `Europe/London`, `Australia/Sydney` and `UTC`: all exit 0. The test does not pin a time zone (nit 3). |
| 15 toasts | **Resolved** | `Toast.test.tsx:162` (same-id re-push restarts the timer; `role=region` named Notifications), `:203` (only the visible toast is mounted on mobile, so a queued toast's timer starts when it shows; `triggerActiveUndo` targets the visible toast). |
| 16 non-Latin Mod+K/Z | **Resolved** | `commands.test.tsx:452`: Cyrillic `л`+KeyK opens, `k`+KeyV opens, `v`+KeyK does not; same for Mod+Z with `я`/KeyZ and `;`/KeyZ. |

### Runs

- **`npm run ci`, first run at `aae4ea9`: exit 1.** `format:check`, `lint`, `typecheck`, `test:coverage` (60 files, 1,549 tests), `build` and `check:bundle` (`TOTAL gzip 123.74 KB`, PASS, 76.26 KB headroom) passed. `e2e` ended `1 failed, 86 passed`: `[iphone-webkit] shell.spec.ts:278 axe clean on /settings (dark)`, `page.goto: Test timeout of 30000ms exceeded`. `audit` did not run.
- **`npm run e2e` rerun, same build: exit 0, 87 passed (2.4 min).** `npm run audit`: exit 0, only the known moderate `workbox-build`/`glob`/`minimatch` findings (not U1).
- Scope: `git diff --stat Kav1n/feat-fitness-nutrition-app...aae4ea9` touches only U1 paths plus the approved `e2e/support/test.ts`, `e2e/smoke.spec.ts`, `package-lock.json`, `scripts/**`, root `tsconfig.json`/`eslint.config.js` (only the `scripts/**/*.ts` additions) and `package.json` (`check:bundle` script and `ci` chain). `scripts/check-bundle.ts` is unchanged since the first review.
- Regression probes (Chromium and WebKit, production build): axe with the `best-practice` tag added, `/today`, `/more`, `/settings`, light and dark: clean (the one `page-has-heading-one` hit on `/settings` in WebKit came from my probe not waiting for the h1; the author's tests do wait).

### Issues

**1. Minor: a palette command that navigates leaves focus on the opener, not `main`.**
Evidence: `commands.tsx` `trackedNavigate` sets the skip flag and `Shell.tsx:370` focuses `main` on `pathname` change, but in Chromium and WebKit, with focus on the sidebar Add button, Ctrl+K, typing "Go to Settings", Enter gives `document.activeElement` = `BUTTON:Add` at 0, 100, 300 and 1000 ms after the URL changes to `/settings`. From `main` or body it ends on `MAIN`; a sidebar link click also ends on `MAIN`. The brief says the route-change rule (focus `main`) wins for palette navigation. A keyboard user is left on the sidebar after "Go to X" and the new page is not announced. No unit or e2e test covers it, and `shell.spec.ts` only covers the non-navigating paths.
Expected fix: after a palette command navigates, make sure `main` gets focus last (for example `restoreFocusAfterModalClose` should focus `main` when `skipRestore` is set, or suppress React Aria's own focus restore for that close). Add an e2e in every project: focus the Add button, Ctrl+K, pick a navigating command, assert `main` is focused on the new route.

**2. Minor: e2e timeout flake made the final gate exit 1.**
Evidence: first `npm run ci` run (above): non-`slow` `axe clean on /settings (dark)` in iPhone WebKit hit the 30 s default on `page.goto`. The new overlay-axe tests take 19 to 30 s in iPhone WebKit under the default worker count (21.6 s, 23.7 s, 19.2 s, 22.5 s in the passing rerun; 30.4 s in the failed run) and 9 to 14 s in desktop WebKit; the same tests take about 3 s in Chromium. The rerun passed 87/87, so this is load-dependent, the same class as original issue 2.
Expected fix: give the WebKit-heavy axe tests headroom (`test.slow()` on every `axe clean ...` test, or a per-project timeout in `playwright.config.ts` if the coordinator allows touching it), and note the observed durations. Re-run `npm run e2e` three times in a row to show it is stable.

**3. Nit: the DST tests do not pin a time zone.** `TodayPage.test.tsx:47` uses US DST dates with host-local `Date`. It passed under New York, London, Sydney and UTC here, but in UTC it degenerates to a plain midnight test. Pin `TZ=America/New_York` for that file (for example in the test's own setup) so the DST claim holds on any machine.

**4. Nit: `morePaths.ts` keeps a hard-coded `MORE_STATIC_PATHS` list** (`/more`, `/body`, `/targets`, `/check-in`, `/food/library`, `/account`, `/data`, `/settings`, `/about`, `/diagnostics`) next to the registered `moreLinks`. The brief asked to derive the set from `moreLinks` and the settings route where possible. It works and is tested; a route added by a feature that is not in the list and not a registered `moreLink` would not light the tab.

**5. Nit: e2e axe tags and sampling.** The shared helper drops `best-practice` (the brief's tag list did not include it; I ran it manually above and it is clean). The reduced-motion e2e checks only the first 20 `button, a, nav, main` elements. Neither blocks the merge.

### Not verified

- Quick-action opener focus return in a browser (no quick action in the production build; unit-level only).
- Customize sheet and Undo toast under the real CSP in the production build (moved to B5a by decision; jsdom axe only).
- A real `npm ci` (dry-run only), real-device iOS, screen readers (VoiceOver, NVDA).
- Dist search for minified identifiers.


## Re-review 2 (fix round 2)

VERDICT (re-review 2): PASS

Reviewer: Antigravity (Claude Sonnet 5.5 High), cross-family reviewer. Head reviewed: `e48651d` (author fix commit `3a7603f`, merged with integration `d36fc62`). Review base: re-review 1 head `3ce7f88`. Worktree was clean before and after every scratch edit (all reverted with `git checkout -- <file>`).

Counts by severity: **0 blocker, 0 major, 0 minor, 2 nit.** All five re-review 1 items are resolved. The two nits are optional improvements that I proved in scratch edits; each has exact replacement code below.

### Item status

| # | Re-review 1 item | Status | Evidence |
|---|---|---|---|
| 1 | Palette navigation left focus on the opener | **Fixed** | See "Item 1 evidence" |
| 2 | WebKit axe timeouts | **Fixed** | See "Item 2 evidence" |
| 3 | DST test did not pin TZ | **Fixed** | See "Item 3 evidence" |
| 4 | `MORE_STATIC_PATHS` hard-coded | **Fixed (docs only, as briefed)** | `git diff 3ce7f88..e48651d -- apps/web/src/app/morePaths.ts` is comment-only (array and `isMoreTabPath` untouched); README `moreLinks` bullet states the rule |
| 5 | `best-practice` dropped, reduced-motion cap | **Reduced-motion fixed; `best-practice` omission acceptable but avoidable (nit 2)** | `.slice(0, 20)` is gone (one `page.evaluate` checks every matched element) |

### Item 1 evidence (focus after a navigating palette command)

- Browser probe on the production build, Chromium and WebKit. Original reproduction (focus the sidebar Add button, Ctrl+K, type "Go to Settings", Enter): `document.activeElement` is `MAIN` at 0, 100, 300 and 1000 ms (round 1 was `BUTTON:Add` at all four). Same result when the opener is `main` or `body`. A sidebar link click still gives `MAIN`.
- Non-navigating command: palette, "Keyboard shortcuts", Escape returns to the Add button (`BUTTON:Add`) in both browsers.
- From the Add button: palette Escape, palette Close button, `?` overlay Escape and `?` overlay Close button all return focus to the Add button in both browsers. From `main`, `?` Escape and Close return to `main`.
- "Go to Today" from `/today` (no route change) ends on `MAIN`, URL unchanged.
- `#root` has `inert` while the palette is open in both browsers (confirms the author's note 8.2 claim).
- Guard probes from re-review 1 (role=combobox, menuitem inside role=menu, capture-phase preventDefault on `?`, foreign `aria-modal` dialog) still pass in both browsers.
- Unit test `Shell.test.tsx` "moves focus to <main> after a navigating Command Palette command...": passes on `e48651d`. **Fails on round-1 sources** (I temporarily restored `commands.tsx`, `CommandOverlays.tsx` and `ui/Dialog.tsx` from `3ce7f88`): `AssertionError: expected <button data-ui="control" ...> to be <main id="main-content" ...>`. Restored afterwards.
- New e2e `keeps focus on <main> after navigating via Command Palette from a control or from <main>` ran once in each project in `npm run ci`: desktop-chromium ok (7.0 s), iphone-webkit ok (11.2 s), desktop-webkit ok (39.2 s).
- No leftover `skipFocusRestore` / `paletteSkipFocusRestore` references (`git grep` over `apps`).

### Item 2 evidence (slow axe tests)

- Every test that calls `expectNoAxeViolations` has `test.slow()`: `axe clean on <route> (<scheme>)` (8 tests), both overlay-axe tests x light/dark (4 tests), and `has no axe violations (<scheme>)` in `smoke.spec.ts` (2 tests). 14 axe tests per project, 42 in total.
- `git diff 3ce7f88..e48651d -- playwright.config.ts` is empty (no timeout, retries or config change).
- Runs of the full e2e suite (90 tests each, 3 projects, exit 0):
  - `npm run ci` run: 90 passed (2.5 m). Slowest axe test per project: desktop-chromium 4.8 s, iphone-webkit 19.1 s, desktop-webkit 17.1 s.
  - Extra run A, executed while I was also running Vitest in parallel (deliberate extra load): 90 passed (3.5 m). Slowest: desktop-chromium 5.1 s, iphone-webkit **46.8 s** (`axe clean with Command Palette open (light)`), desktop-webkit 17.8 s. 46.8 s is above the 30 s default test timeout, so this run would have failed without `test.slow()` (90 s budget).
  - Extra run B: 90 passed (2.2 m). Slowest: desktop-chromium 4.1 s, iphone-webkit 20.5 s, desktop-webkit 16.6 s.
  - Total: three consecutive-style green runs with exit 0, plus the author's three.

### Item 3 evidence (TZ pin)

- `TodayPage.test.tsx` sets `process.env.TZ = 'America/New_York'` at the top, before any import or `Date`, and asserts the UTC offset changes across the spring-forward and fall-back nights (60 minute shift and exact 21.5 h / 24.5 h delays). Vitest configs are unchanged.
- The pin takes effect at module top in the Vitest worker: passes with ambient `TZ=UTC` (clean on 4 later runs), `Australia/Sydney`, `America/New_York`. With the ambient zone `Asia/Kolkata` the test also passes, which is expected because the pin overrides it.
- Scratch change of the pinned zone to `Asia/Kolkata` (no DST): fails loudly, `AssertionError: expected -330 not to be -330`. Restored.
- One `TZ=UTC` run printed `Vitest caught 1 unhandled error` (details not captured; it happened while my e2e suite was running and a Sydney/New York/Kolkata run in the same loop was green). I re-ran `TZ=UTC` five more times, all exit 0 with no unhandled error. **Not reproduced; treated as load noise, cause unknown.**

### Regressions and scope

- `npm run ci` at `e48651d`: exit 0 (format, lint, typecheck, 60 test files / 1552 tests, build, `check:bundle`, 90 e2e, audit). `check:bundle`: **124.13 KB gzip** (matches the author; `scripts/` untouched). Audit prints the existing 4 moderate advisories and exits 0.
- CSP fixture: the e2e CSP assertion runs inside every axe test; `e2e/support/test.ts` changed by a 3-line comment only. The CSP fixture proof and tripwire proof from re-review 1 were not re-run (those files are unchanged; I did not repeat them).
- Scope: the author commit `3a7603f` touches only `apps/web/src/app/*`, `apps/web/src/ui/Dialog.tsx`, new `apps/web/src/ui/focusRestore.ts`, `apps/web/src/features/today/TodayPage.test.tsx`, `docs/notes/U1.md`, `e2e/shell.spec.ts`, `e2e/smoke.spec.ts`, `e2e/support/test.ts`. The `packages/core` test changes in the range come from the integration merge. `playwright.config.ts`, Vitest configs and `docs/notes/U1-review.md` are untouched by the author.
- `focusRestore.ts` imports no React Aria, so `Dialog.tsx` stays lazy (bundle check passes).

### Issues

**1. Nit: the new unit test only proves focus *reaches* `<main>`, not that it *stays* there.** The last assertion is a `waitFor`, which passes as soon as the route-change focus lands on `main`, even if a delayed restore later moves focus back to the Add button. Proof: with only the new `'main'` mode flipped back to `'opener'` in `trackedNavigate` (leaving everything else), the existing test still passes; the e2e test (500 ms wait) would catch it, but the unit test would not (e2e result for that partial revert: not run). Replace the end of the navigating-command test in `apps/web/src/app/Shell.test.tsx`:

```tsx
    await waitFor(() => {
      expect(document.activeElement).toBe(screen.getByRole('main'));
    });
    // Deferred focus restoration (nested requestAnimationFrame) must not steal focus back.
    await new Promise((resolve) => setTimeout(resolve, 200));
    expect(document.activeElement).toBe(screen.getByRole('main'));
  }, 20_000);
```

I ran exactly this: passes on `e48651d` (10/10), and fails on the partial revert (`expected <button ...> to be <main ...>`). Restored.

**2. Nit: `best-practice` can be enabled; the omission is avoidable.** The author's reason is correct and verified (`#root` is `inert` under the modal, so `landmark-one-main` and `page-has-heading-one` fail only while a modal is open). But the helper already supports `disableRules`, so the rest of `best-practice` can run everywhere. I applied the change below in a scratch edit and ran every axe test (`-g axe`, `shell.spec.ts` + `smoke.spec.ts`) in all three projects: **42/42 passed**, exit 0. Reverted afterwards.

In `e2e/support/test.ts`, replace lines 10-13:

```ts
// WCAG 2.0–2.2 A/AA tags plus axe `best-practice` rules. Scans taken while a modal overlay is open
// must disable `landmark-one-main` and `page-has-heading-one` (see the call sites in shell.spec.ts).
const WCAG_AXE_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'];
```

In `e2e/shell.spec.ts`, replace both `await expectNoAxeViolations(page);` calls that follow an overlay opening (`axe clean with Command Palette open` and `axe clean with Keyboard Shortcuts overlay open`; lines 348 and 363) with:

```ts
      // React Aria marks `#root` inert while the modal is open, so the page-level main landmark and
      // h1 are intentionally unreachable in this scan; every other best-practice rule still runs.
      await expectNoAxeViolations(page, {
        disableRules: ['landmark-one-main', 'page-has-heading-one'],
      });
```

Run `npm run format` afterwards (I tested a single-line form of the call; formatting is Prettier's job, `printWidth` 100).

### Not verified

- Quick-action opener focus return in a real browser (no quick action in the production build; unit-level only, and the unit test passes).
- Customize sheet and Undo toast under the real CSP in the production build (moved to B5a by decision).
- e2e result for the partial revert in issue 1; CSP fixture and tripwire proofs not re-run this round.
- Cause of the single unreproduced Vitest "unhandled error" under `TZ=UTC` (see item 3).
- Real-device iOS, screen readers, a real `npm ci`.
