VERDICT: PASS

# P2b review (reviewer: independent, branch `Kav1n/p2b-review`, HEAD d6c0524 = author c6908d5 + integration db8d182)

Reviewed `git diff db8d182...HEAD` (48 files) and `git log 0983ef4..c6908d5` (8 commits) against `.shots/P2b-review/P2b-task-brief.txt` (items 1-9) and the skip-N1 instruction.

**Full CI was skipped by the coordinator's ruling** (batch CI on the merged result is the gate). Targeted checks run instead, on the built HEAD (K32 included):

- `prettier --check` on the changed files, `npm run lint:changed` (44 files), `npm run typecheck`: all clean.
- Vitest, two batches (2 workers, nice): `lib ui app sync features/today targets account settings` = 64 files, **642/642**; `features/nutrition`, `packages/core/src/text`, deload and b6b2 tests = 64 files, **924/924**. `npm run test:scripts` **24/24**. No failures.
- `npm run build` exit 0 and `npm run check:bundle` PASS. Built twice more for the K32 A/B (below); the final dist is the HEAD build again, `git status` clean.
- E2E on one production build, one spec file per run, desktop-chromium: shell 20, nutrition-add 2, checkin-flow 10, account-flows 6, sync 4 (+1 skipped by the spec), settings-general 3, nutrition-diary 6, training-deload 4, onboarding-flow 9, theme 20, nutrition-today 3: **all pass**. iphone-webkit (nice, 1 worker): `route-error.spec.ts` 1/1 and `data-portability.spec.ts:68` (DP-1) 1/1.
- One red result, caused by me: the first `nutrition-today.spec.ts` run failed (NU-1, console error "Failed to fetch dynamically imported module …ActiveWorkoutSlot…") because I started a probe on port 4985 while the spec was starting its server (`EADDRINUSE` in its log). The rerun alone passed 3/3. Not a finding.
- Merge-tree with the integration branch (`git merge-tree --write-tree Kav1n/feat-fitness-nutrition-app HEAD`, integration still at db8d182): clean, tree ec2da369. The three files both sides touched (`vite.config.ts`, `settings-screens.test.tsx`, `deload.ts`) merged correctly: the UI-theme chunk-modules plugin is intact and only the `codeSplitting` block was added to `vite.config.ts`; `deload.ts` has only the hook lines.

## Issues (none blocker or major)

### Minor

1. **Deload banner midnight rollover has no test.** `apps/web/src/features/training/progression/deload.ts:538-539` (`useCurrentDay()` + `todayOverride ?? currentDay`) and `DeloadBanner.tsx:37`. Evidence: I reverted both files to db8d182 (`git show db8d182:<file>`); `npx vitest run apps/web/src/features/training/progression` still passed 28/28. Only the hook is tested. Code is correct by reading (hook is called unconditionally, override wins). Fix: one test in `deload.test.ts` or `b6b2-integration.test.tsx` that renders `useDeloadBannerState()` with fake timers, crosses midnight and expects the new day. Reverted; tree clean.
2. **`SyncStatus.attentionCode` is optional** (`apps/web/src/sync/shared.ts`), and `resolveSyncAttentionCode` (`settings/diagnostics/report.ts`) falls back to `'other'`. A new publish site that sets `message` and forgets the code still type-checks and shows as `other` in diagnostics. The contract test in `Shell.test.tsx` checks the `STATUS_COPY` / `STATUS_ATTENTION_CODES` tables only, not the publish sites. Evidence: mutation, deleting `forbidden: 'forbidden'` from `STATUS_ATTENTION_CODES` makes `Shell.test.tsx` "pairs every sync/engine STATUS_COPY entry with a typed attentionCode…" fail (good); there is no equivalent guard for a publish that omits the field. Suggest a required `attentionCode: SyncAttentionCode | null` on the engine's publish helper (the wire type can stay optional).
3. **`parseSyncStatus` (`sync/statusShare.ts`) returns null for an unknown attention code** (read from the code, not run): a newer tab version sharing a status with a code this tab does not know drops the whole status instead of degrading to `'other'`. Matters only during a mixed-version window. Suggest mapping an unknown string to `'other'`.
4. **`ui/Button.tsx` busy announcement is hard-coded English** ("<label> — working" / "Working") and the live-region node is created and filled in the same tick (a screen reader may miss the first announcement; unverified, no screen reader available). The real flows keep pending for only ms. Accessible-tree facts I did check: see "Checked and fine".
5. **Test gap in the route chunk guard:** `RouteErrorScreen.test.tsx` covers only the pagehide half (no render, no preload, no log while unloading, reset on pageshow). The half "visible page, real failure -> reload once -> screen" is covered only by `e2e/route-error.spec.ts`, which passed on desktop-chromium and iphone-webkit once each. Whether WebKit fires `pagehide` before the cancelled import rejects (the premise of the guard) is **unverified**; the WebKit run only shows the happy path.
6. **`rolldown` option risk (K32):** Rolldown 1.3.4's own doc for `includeDependenciesRecursively` (`node_modules/rolldown/dist/*.d.mts` ~l.1197-1209) says that with `false` it recommends also `preserveEntrySignatures: false | 'allow-extension'` and `output.strictExecutionOrder: true` "to avoid generating invalid chunks". P2b sets neither. The build and 11+ specs are fine, and I found no cycle: `shell-shared-CXIU_1Ai.js` imports only `rolldown-runtime`, `react`, `jsx-runtime` and `Button-Cj-IzDk9.js`, and none of those import it back. Keep an eye on it when the shared-module list changes; consider adding a unit check in `check-bundle` that `shell-shared` has no circular imports.

### Nits

7. `e2e/fixtures/nutrition/axe.ts:7` and `apps/web/src/features/training/logger/WorkoutTimesDialog.tsx:9` still say to use `isDisabled`, not `isPending`, because of K33. The leak is fixed now; update the comments (the workaround itself is harmless).
8. `lib/useCurrentDay.ts` `handleWake`: both `visibilitychange` and `focus` now return when the document is hidden. Before, a `focus` event while hidden synced. Trivial, arguably better. No action.

## Missing deliverables

None. Items 1-9 are all present; N1 skipped as instructed; `docs/notes/P2b.md` exists. The note's recommendations are right: K32 and K33 can be closed; K36 stays open (below).

## Item verification

1. **useCurrentDay: PASS.** `lib/useCurrentDay.test.ts` (4 tests: midnight rollover and re-arm, DST spring-forward and fall-back nights, visibilitychange and focus wake-ups, cleanup) passes with the default TZ, `TZ=America/Los_Angeles` and `TZ=Europe/London`. Mutations, each reverted: (a) a fixed 24 h delay instead of the local `Date` constructor: the DST test fails ("expected '2026-03-08' to be '2026-03-09'"); (b) removing the listener cleanup: the unmount test fails. `features/nutrition/useCurrentDay.ts` is a one-line re-export; `TodayPage`, `CheckInPage` and `due.ts` use the shared hook; `checkin/useToday.ts` and its test are gone. `features/progress/chrome.tsx` has its own `useToday` (CH-1 file, left alone; fine). The `features/training` diff is only the lines named in the brief (minor 1 above for the missing test).
2. **K33: PASS.** Cause confirmed in `react-aria-components/dist/private/Button.mjs` (~l.61-75): on pending start and end it calls `announce({'aria-labelledby': buttonId}, 'assertive')`, and `LiveAnnouncer.mjs:91` builds a `role=img` node for it, which stays after the button unmounts. The fix in `ui/Button.tsx` handles pending locally: strips `onPress`/`onClick` and `type=submit` while pending, sets `aria-busy`, `aria-disabled`, `data-pending` in a layout effect, and announces once in its own polite `role=status` node (`data-ui=button-live-region`). Probe `.shots/P2b-review/probe-k33.spec.ts`, real Quick add flow on `/food/<day>/add?tab=quick`: live region text "Add to Breakfast — working", cleared within ~45 ms; **0 `role=img` nodes after the sheet closed**; axe clean. I suspected `ariaHideOutside` would aria-hide the body-level live node inside a modal; `probe-live.spec.ts` (Customize Today sheet open, Chromium) disproved it (not hidden): not a finding. Mutation: `Button.tsx` reverted to db8d182: `ui/components.test.tsx` fails 2 tests (the new K33 test "blocks second presses, announces busy state, and leaves no role="img" live node…" and the Button states test). A rebuild of the old Button to reproduce K33 in the built app was not done (unit mutation only).
3. **SyncBadge: PASS.** `ui/SyncBadge.tsx:170` is `aria-label={`Sync status: ${label}`}` and the visible `<span>` renders the same `label` (`compact ? shortLabel : desktopLabel`), so the name contains the visible text by construction. Probe `probe-badge.spec.ts`, built app: at 390 and 1440 the label equals "Sync status: " + visible text ("Local only") and axe's `label-content-name-mismatch` rule has 0 violations and 0 incomplete in both. The desktop "Synced just now" vs compact "Synced" difference is checked only in `ui/components.test.tsx:499-502`. Locators: `shell.spec.ts` and `theme.spec.ts` use regexes (`/Sync status: Local only/i`, `/Sync status: Sync needs attention/i`) that still match, and both specs passed (20 and 20). Changed exact-name locators: `components.test.tsx:402`, `Shell.test.tsx:686`, both pass.
4. **Focus return: PASS.** Fix is in `ui/focusRestore.ts` (the opener is read during render, before the modal takes focus; `Dialog.tsx` unchanged). Probe `probe-focus.spec.ts` (keyboard, desktop-chromium): Customize Today, Escape and Close both return to the Customize button; completeness pill dialog, Escape returns to the pill; Water "Custom amount" sheet returns on Escape and submit; command palette -> Keyboard shortcuts -> Escape returns to the original opener. Mutation: reading `activeElement` in the effect again makes `focusRestore.test.ts` ("captures the opener before a child dialog steals focus…") and `components.test.tsx` ("returns focus to the trigger button on Escape and Close when ModalDialog omits opener") fail; reverted. **Observation, not a P2b issue:** in the diary, deleting the last entry of a section from the entry sheet leaves focus on `<body>`. `EntryEditSheet` passes `closeFocusMode='none'` after delete by design and `DiaryPage.focusAfterDelete` (not touched by P2b) focuses the section heading, which disappears with the section (probe `probe-focus2.spec.ts`: log shows a focus on the H2, then `body`; `<main tabindex=-1>` is focusable). Suggest a fallback to `<main>` in `focusAfterDelete`.
5. **Route error screen: PASS.** `RouteErrorScreen.tsx`, `routeChunkGuard.ts`, `routeErrorCopy.ts`, `router.tsx` (default error component, `guardRouteComponents`, preload logger). Copy: "Couldn't load this page / Check your connection and try again, or reload Castiron. Your local data is safe." with Try again and Reload; no raw error text. `e2e/route-error.spec.ts` passes on desktop-chromium and iphone-webkit. Probe `probe-route-error.spec.ts` (desktop-chromium, forced `/more` chunk 404): light, dark, forced-colors, 320 px, 200% text and 1440: axe clean in each, **no horizontal overflow** (scrollWidth = clientWidth, 390 at 200% text), buttons 168x44 and 138x44. Screenshots: `.shots/P2b-review/route-error-{light,dark,text200,w320,forced,desk}.png` (light, dark, text200 viewed: legible, contrast fine, tab bar stays). The `vite:preloadError` listener only logs `route.preload_failed` and does not `preventDefault` (unit-tested). See minor 5 for the unverified part.
6. **Sync attention codes: PASS.** `sync/attention.ts` (7 codes incl. `other`), `STATUS_ATTENTION_CODES` in `engine.ts`, every publish passes a code (null when none), messages unchanged, `classifySyncAttentionMessage` removed, `DiagnosticsPage` and `buildDiagnosticsReport` use `resolveSyncAttentionCode`, `statusShare` validates. No change to the sync protocol (status only). See minor 2 and 3.
7. **Recovery-kit reminder: PASS.** `AccountPage.tsx` `UnverifiedKitReminder` (shown only in signed-in state B when `recoveryKitCheckedAt === null`), link to `/account/kit` with a 44 px target, copy in `account/copy.ts` ("You haven't verified your recovery kit yet." / "Verify recovery kit"), calm and in voice. It does not double up with `KitCheckTodayCard`: `isKitCheckDue` returns false for `null`, so the card handles "older than 90 days" and the reminder handles "never". `account.test.tsx` AC-6 covers both states with axe. Not run in the built app in light and dark (needs a signed-in session; the unit test and `account-flows.spec.ts` pass): **unverified visually**.
8. **Nits N2-N7, I1: PASS.** `assistant-reply` comment and test, `CheckInPage.test.tsx` move, `AddFoodPage.tsx` `onLogMeal` sets `flags.checkLabel` (test in `AddFoodPage.test.tsx`), `check-bundle.ts` `formatInitialJsPreloadFailure` (tests in `scripts/check-bundle.test.ts`), `BND-preload.md` and `B5b-2.md` edits. All in the passing batches above.
9. **K32: PASS (kept).** Numbers below. No waterfall: `index.html` has 42 modulepreload links including `shell-shared-CXIU_1Ai.js`, and `index-*.js` imports it statically.

## Bundle numbers (my builds, merged tree, `check:bundle`, budget 200 KB gzip)

| | chunks in dist | initial raw | initial gzip | headroom |
|---|---|---|---|---|
| Integration base db8d182 (author-reported by the coordinator) | n/a | n/a | 188.09 KB | n/a |
| HEAD without the K32 `codeSplitting` block (my A/B build) | 323 | 545.76 KB | **189.65 KB** | 10.35 KB |
| **HEAD (with K32)** | 301 | 542.66 KB | **182.90 KB** | 17.10 KB |

K32 effect on the merged tree: initial **-6.75 KB gzip** (author: -6.59), chunks 323 -> 301 files (author 70 -> 43 initial chunks), lazy chunks (all JS gzip sum minus initial): 994.55 -> 985.17 KB total, so lazy about **-2.63 KB** (author -2.61). Net vs integration base: **-5.19 KB**. Preload dependency lists 0.08 KB (budget 1 KB).

Cold-load measurement (`.shots/P2b-review/measure.mjs`, static SPA server over the dist, Chromium, service worker blocked, `networkidle`; JS requests and gzip sum per page):

| Page | no K32 | K32 |
|---|---|---|
| `/today` 390x844 | 179 requests, 387.21 KB gz | **151**, 380.16 KB gz |
| `/today` 1440x900 | 179, 387.19 KB | **151**, 380.13 KB |
| `/train` deep link 390 | 127, 332.93 KB | **99**, 326.08 KB |

Fewer requests and fewer bytes on every route; shell-shared is in the modulepreload list, so there is no serial fetch.

Route error screen's own cost: not isolated; it lives in the lazy default error component path and `routeChunkGuard.ts` (initial-route) and is included in the numbers above. The author's step before K32 (items 1-8 together) cost +1.56 KB gzip.

## Item 10: K36 and DP-1

- **DP-1 result:** `e2e/data-portability.spec.ts:68` on iphone-webkit (`nice -n 10`, 1 worker), one run, **passed in 14.0 s**, load average 27 on the 8-core server (`/proc/loadavg` 26.9 28.5 29.4 at start). `route-error.spec.ts` on iphone-webkit passed too (5.2 s). One passing run under load 27 does not show that K36 is fixed: the earlier failures were intermittent and `d0e3fa3` logged DP-1 twice at load above 20.
- **Does the check-in page explain it? No, not for DP-1.** DP-1 never opens a check-in or `/today`: `seedRecords` loads the dummy `/__e2e/seed.html`, then the test goes to `/data`, `/body/photos` (chromium only), and `/data` again in a fresh context. So the question in K36 ("which import the check-in page starts after a check-in") is about TG-3 (`checkin-flow.spec.ts:159`), not DP-1. For TG-3 the answer (from reading, not reproduced): after a check-in the app navigates to `/today`, and the non-nutrition Today cards use plain `React.lazy` without `quietChunk`: `targets/lazyParts.tsx` (3 lazies), `targets/checkin/lazyParts.tsx` (`LazyDueCard`), `body/TodayCardEntry.tsx`, `training/hosts.tsx` (8 lazies, including `ActiveWorkoutSlot` and `TrainingTodayCard`), `progress/TodayCardEntry.tsx`, `settings/hosts.tsx`, `account/hosts.tsx`. Only the nutrition cards go through `quietChunk`/`retryableLazy` (`features/nutrition/lazyChunk.ts`). A following `page.goto` cuts one of these downloads and WebKit logs "Importing a module script failed". (Evidence that this class of chunk does fail the console guard: my first NU-1 run, when the server dropped, logged exactly `ActiveWorkoutSlot-*.js` as a console error.)
- **For DP-1 the likely class is the same but a different set:** a cold boot at `/data` starts the shell's lazy chunks (`app/Shell.tsx:110-136` sidebar badge, `UpdateDeferralHost` and lazy parts, `app/commands.tsx:31` `LazyCommandOverlays`, `app/router.tsx:25` `LazySettingsHost`, `settings/hosts.tsx`) plus the `DataPage` route chunk; the next `page.goto('/data')` or fresh-context navigation can cut any of them. None are guarded: P2b's `routeChunkGuard` covers only `lazyRouteComponent` (route chunks), not component-level `React.lazy`, and `defaultOnCaughtError` in React 19 logs the rejection to the console. Unverified: I did not reproduce a failure, so which import was cut is not proven.
- **Recommendation for the coordinator:** keep K36 open. A small follow-up (polish round or UI-refresh) should move `quietChunk` and `retryableLazy` from `features/nutrition/lazyChunk.ts` to `lib/` (it is not nutrition code) and wrap every component-level `React.lazy` in the shell, Today cards and settings hosts with it, with a unit test that a rejected import while `pagehide` is set does not reach the error boundary. P2b's route screen is the retry path for route chunks; component chunks that fail on a visible page already show each card's Try again.

## Seams with work in flight

- **UI-refresh:** P2b touches `ui/Button.tsx`, `ui/SyncBadge.tsx`, `ui/focusRestore.ts`, `lib/useCurrentDay.ts` and `app/router.tsx`; none are UI-theme files. A refresh that restyles Button or SyncBadge must keep (a) the K33 local pending announcement and `data-pending`, (b) the `Sync status: <visible label>` name, (c) the shell-shared `test` regex in `vite.config.ts` (it lists `ui/Button`, `Toast`, `Feedback`, `BrandMark`, `focusRestore` and `lib/*` by path: renaming a listed file silently drops it from the chunk, and `check:bundle` would show the cost, not an error).
- **CH-1:** `features/progress/chrome.tsx` still has its own `useToday`; not touched, no conflict. It can switch to `@/lib/useCurrentDay` later.
- **K37:** `app/pwa.ts` and `GeneralSettingsSection` are not in the diff; no seam. `settings/index.ts` only loses the lazy `classifySyncAttentionMessage` wrapper (its replacement is `resolveSyncAttentionCode`); it does not overlap with K37.
- **Q1:** docs only; no conflict. Q1 should expect the route error screen's `h1` "Page unavailable" (sr-only) and `h2` "Couldn't load this page".
- **Merge-tree:** clean (above).

## Checked and fine

- Scope: changed files are within the brief's allowed paths (nothing in UI-theme files, `db/`, `training` beyond the two hook lines, `packages/` beyond the `assistant-reply` comment and test, package files or CSP headers). `e2e/shell.spec.ts` untouched. No secrets or large files.
- Rules of hooks in `useDeloadBannerState` and `DeloadBanner` (hook called before any early return).
- Button: second press blocked while pending (unit test), `aria-busy` and `aria-disabled` set, live region polite, not aria-hidden under a modal (Chromium).
- All light-theme and dark-theme checks of the new route error screen: axe clean, tokens used, no overflow at 320 px or 200% text, forced-colors usable.
- `formatInitialJsPreloadFailure` produces one summary FAIL line (tests pass).

## Unverified

- Real iPhone behaviour (always). WebKit event order (`pagehide` before the import rejects) in a real navigation.
- Screen reader behaviour of the new Button live region (no screen reader here).
- `/account` reminder and the Customize Today / entry sheets on iphone-webkit and in light and dark in the built app; the focus probe ran on desktop-chromium only.
- K33 reproduced in the built app with the old Button (only the unit mutation was run).
- Whether K36 recurs: one DP-1 run at load 27 passed; no failure reproduced.

## Scope confirmation

Review only. Source files were mutated temporarily (`lib/useCurrentDay.ts`, `ui/Button.tsx`, `ui/focusRestore.ts`, `sync/engine.ts`, `features/training/progression/{deload.ts,DeloadBanner.tsx}`, `apps/web/vite.config.ts`) and every one was reverted with `git checkout`/`git show db8d182:`; `git status` was clean before this note. Probes and screenshots are in the gitignored `.shots/P2b-review/`; temp scripts in `/tmp`. Only this file is committed.
