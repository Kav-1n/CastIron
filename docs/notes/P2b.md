# P2b — Polish round 2b: platform, shell and shared UI

## Outcome

Completed all nine items of P2b on branch `Kav1n/p2b-polish` (branched from `0983ef4`), strictly within the allowed paths and skipping nit N1 (`checkLabel.integration.test.tsx`) per coordinator handoff `msg_64b6121a9f25` (already fixed on the integration branch in `d5de757`).

- **Initial-route bundle (`npm run check:bundle`):**
  - **Baseline (`0983ef4`):** `539.36 KB` raw | **`186.97 KB` gzip** (`69` chunks, `13.03 KB` headroom under `200.00 KB`).
  - **Items 1–8 (before Item 9):** `542.99 KB` raw | **`188.53 KB` gzip** (`70` chunks, `+1.56 KB` gzip).
  - **Final (with Item 9 K32 `shell-shared` codeSplitting):** `540.06 KB` raw | **`181.94 KB` gzip** (`43` chunks, **`-5.03 KB` gzip vs baseline**, **`-6.59 KB` gzip vs pre-Item-9**, **`18.06 KB` headroom**; preload lists `0.08 KB` gzip; `0` forbidden modules; `0` circular chunk imports; lazy chunks also shrank from `637.49 KB` to `634.88 KB` gzip).
- **Targeted verification:** Prettier clean, `npm run lint:changed` (44 files, 0 errors/warnings), `npm run typecheck` (all workspaces + root + `e2e`), Vitest (`62/62` files / `626/626` tests + `9/9` files / `292/292` tests = `918/918` passed), `npm run test:scripts` (`24/24` passed), and single-spec Playwright E2E across 11 specs (`85` passed, `1` skipped by design, `0` failed, `0` retries).

---

## Items completed

### 1. One shared current-day hook & deload midnight rollover
- **What changed:**
  - Created `apps/web/src/lib/useCurrentDay.ts` (DST-safe local midnight scheduling via `new Date(y, m, d + 1, 0, 0, 0, 50)`, `visibilitychange` when visible, `focus` wake-up, and cleanup on unmount). Did not edit `apps/web/src/lib/index.ts`.
  - Replaced `apps/web/src/features/nutrition/useCurrentDay.ts` with a one-line re-export (`export { useCurrentDay } from '@/lib/useCurrentDay';`) so `DiaryPage` (CH-1) did not need changes.
  - Removed `apps/web/src/features/targets/checkin/useToday.ts` and `useToday.test.ts`; updated `CheckInPage.tsx` and `due.ts` to import `useCurrentDay` from `@/lib/useCurrentDay`.
  - Removed the private `useCurrentDay` copy in `apps/web/src/features/today/TodayPage.tsx` (day-hook lines only) and imported `@/lib/useCurrentDay`.
  - Updated `useDeloadBannerState` in `apps/web/src/features/training/progression/deload.ts` (calls `useCurrentDay()` unconditionally; `todayOverride` still wins) and `apps/web/src/features/training/progression/DeloadBanner.tsx:37` (`const today = useCurrentDay()`), addressing `docs/notes/B6b-2-review.md` minor 4.
- **Tests:**
  - New `apps/web/src/lib/useCurrentDay.test.ts` (4 fake-timer tests: midnight rollover + re-arm, spring-forward 23 h & fall-back 25 h DST nights in `America/New_York`, hidden/visible `visibilitychange` + `focus` wake-ups, timer & listener cleanup on unmount).
  - Ran `apps/web/src/features/training/progression/deload.test.ts` (13/13) and `b6b2-integration.test.tsx` (7/7), plus `e2e/training-deload.spec.ts` (4/4), `e2e/checkin-flow.spec.ts` (10/10), `e2e/nutrition-today.spec.ts` (3/3), and `e2e/nutrition-diary.spec.ts` (6/6).

### 2. K33 — `ui/Button` `isPending` live-region `role="img"` fix
- **Root cause confirmed (installed `react-aria-components@1.23.0` / `react-aria`):**
  - `node_modules/react-aria-components/dist/private/Button.cjs:79-92` announces `isPending` transitions via `LiveAnnouncer.announce({ 'aria-labelledby': ariaLabelledby || buttonId }, 'assertive')`.
  - `node_modules/react-aria/dist/private/live-announcer/LiveAnnouncer.cjs:98-107` renders object messages as `<div role="img" aria-labelledby="...">` with a 7,000 ms removal timer. When a pending button unmounts (navigation or modal close) within 7 s, the referenced id is gone and axe reports `role-img-alt` on the next screen.
  - Also confirmed that React Aria's `Button` strips `aria-busy` via `filterDOMProps` and overwrites `aria-disabled` and `data-pending` from its own `isPending` prop.
- **What changed:**
  - Updated `apps/web/src/ui/Button.tsx` (both `Button` and `IconButton`; zero class/style changes) to handle `isPending` in a shared `usePendingButton` hook without passing `isPending` to React Aria's `AriaButton`:
    - Blocks second presses and form submission (`type: 'submit' -> 'button'`, removes `onPress`, `onPressStart`, `onPressEnd`, `onPressChange`, `onPressUp`, `onClick`, sets `aria-disabled="true"`).
    - Synchronizes `aria-busy="true"`, `aria-disabled="true"`, and `data-pending="true"` on the button DOM node after every commit via `useLayoutEffect`.
    - Announces `false -> true` pending transitions via a plain-text polite live region (`<div data-ui="button-live-region" role="status" aria-live="polite" aria-atomic="true" class="sr-only">`, exempt from axe's `region` rule, never `role="img"`, never `aria-labelledby`) and clears it immediately when `isPending` ends or the button unmounts.
  - Covers every existing `isPending` caller (`QuickAddForm`, `AddFoodPage`, `scan/ResultSheet`, `ask-ai/PhotoStep`, `WelcomePage`, `OnboardingPage`) without touching those files.
- **Tests:**
  - Extended `apps/web/src/ui/components.test.tsx` with `blocks second presses, announces busy state, and leaves no role="img" live node after a pending Button unmounts (K33)` and assertions on `aria-busy="true"` + blocked clicks on pending buttons.

### 3. `ui/SyncBadge.tsx:170` accessible name (WCAG 2.5.3)
- **What changed:**
  - Changed `aria-label` in `apps/web/src/ui/SyncBadge.tsx:170` from `` `Sync status: ${copy.shortLabel}` `` to `` `Sync status: ${label}` `` so non-compact badges rendering `copy.desktopLabel` (e.g. `"Synced just now"`) include the visible text in their accessible name (`"Sync status: Synced just now"`), resolving axe `label-content-name-mismatch`.
  - Updated locators/comments in `apps/web/src/ui/components.test.tsx:400`, `apps/web/src/app/Shell.test.tsx:686`, and removed the stale workaround comment at `e2e/account-flows.spec.ts:231-232`. (`e2e/shell.spec.ts` locators matched `'Local only'`, `'Sync needs attention'`, or `/Sync status:/i` and required no changes.)
- **Tests:**
  - Added `names SyncBadge with its visible label in both compact and desktop modes (WCAG 2.5.3)` in `apps/web/src/ui/components.test.tsx`.
  - Verified `e2e/shell.spec.ts` (20/20 on chromium and iphone-webkit) and `e2e/account-flows.spec.ts` (6/6 on chromium).

### 4. Focus return when `ModalDialog` omits `opener`
- **What changed:**
  - Updated `useRestoreFocus` in `apps/web/src/ui/focusRestore.ts` to read `document.activeElement` during render when `isOpen && opener === undefined` — before React commits `<ModalOverlay>` / `<Dialog>` and before React Aria's `FocusScope` moves focus into the dialog — and store that candidate in `capturedOpenerRef` inside `useEffect`. This fixes `ModalDialog`, `AlertDialog`, and `Sheet` automatically without mutating refs during render.
- **Tests:**
  - Added `returns focus to the trigger button on Escape and Close when ModalDialog omits opener` in `apps/web/src/ui/components.test.tsx`.
  - Added `captures the opener before a child dialog steals focus when useRestoreFocus omits opener` in `apps/web/src/ui/focusRestore.test.ts` (proving `useRestoreFocus` restores to the trigger button even without `FocusScope`'s own unmount restore).

### 5. Route chunk failures, `vite:preloadError`, and K36 / batch-5 race analysis & guard
- **What changed:**
  - Added `apps/web/src/app/routeErrorCopy.ts` (calm copy; never exposes error messages, URLs, or stacks).
  - Added `apps/web/src/app/routeChunkGuard.ts`:
    - Tracks `pagehide` / `pageshow` (`isPageUnloading()`).
    - Attaches one `vite:preloadError` listener (`installPreloadErrorLogger`) that logs `warn` `app` `route.preload_failed` with `errorCode(payload)` (skipped after `pagehide`) and **never calls `event.preventDefault()`**.
    - Exports `guardLazyRouteComponent` wrapping every route's `lazyRouteComponent` in `apps/web/src/app/router.tsx`: after `pagehide`, renders `null` and suppresses `.preload`, preventing TanStack Router's `lazyRouteComponent` from running `window.location.reload()` on the old URL or throwing into `CatchBoundary` during an outgoing navigation.
  - Added `apps/web/src/app/RouteErrorScreen.tsx` wired as `defaultErrorComponent` in `apps/web/src/app/router.tsx`: reuses `ErrorState` from `@/ui/Feedback` and `Button` from `@/ui/Button`, adds an `sr-only` `<h1>` for clean heading order, logs `route.chunk_failed` or `route.error` via `@/lib/log` (skipped after `pagehide`), never displays error text or stacks, and offers **Try again** (`router.invalidate()` then `reset()`) and **Reload** (`window.location.reload()`).
- **Item 5(d) root-cause findings (K36 & batch-5 race):**
  1. **Batch-5 reload race (`training-share.spec.ts:187`, `training-deload.spec.ts:361`):** Confirmed in `node_modules/@tanstack/react-router/dist/esm/lazyRouteComponent.js:36-45`. When `page.goto` ran immediately after the SPA URL changed to `/train`, WebKit aborted the in-flight `TrainHubPage` chunk import with `TypeError: Importing a module script failed.`. `isModuleNotFoundError` matched that message and `lazyRouteComponent` called `window.location.reload()` on `/train`, interrupting the outgoing `page.goto`. Guarded after `pagehide` by `guardLazyRouteComponent`.
  2. **Source of `console.error`:** React 19's `createRoot` defaults `onCaughtError` to `defaultOnCaughtError` (`react-dom-client.production.js:6185`), which logs every error caught by an error boundary (`CatchBoundary` or `CardErrorBoundary`) to `console.error`.
  3. **K36 — which import the check-in page starts after a check-in (`e2e/checkin-flow.spec.ts:159-166`):** `CheckInPage` itself starts **no** dynamic import after clicking `Accept`. `useDecisionActions.ts:72` calls `goTo('/today')`, which immediately mounts `TodayPage` and kicks off lazy imports for all Today cards. While nutrition's cards (`NutritionCard`, `WaterCard`) use `retryableLazy` (`quietChunk`, holding unload failures silently), seven other Today cards use plain `React.lazy` without `quietChunk` (`features/targets/lazyParts.tsx` `LowIntakeCard` & `TargetsSetupCard`, `features/targets/checkin/lazyParts.tsx` `CheckInDueCard`, `features/body/TodayCardEntry.tsx` `TodayWeightCard`, `features/training/hosts.tsx` `TrainingTodayCard`, `features/progress/TodayCardEntry.tsx` `TodayCard`, `features/settings/hosts.tsx` `InstallTodayCard`, `features/account/hosts.tsx` `KitCheckTodayCard`). When `checkin-flow.spec.ts:166` immediately calls `openCheckIn(page)` (`page.goto('/check-in')`), WebKit aborts those in-flight Today-card imports and React 19's `defaultOnCaughtError` logs `TypeError: Importing a module script failed.` once per aborted card caught by `CardErrorBoundary`. Those feature host files are outside P2b's allowed paths, so moving them onto a shared unload-quiet `lazy` helper is recorded as a follow-up.
- **Tests:**
  - New `apps/web/src/app/RouteErrorScreen.test.tsx` (4 unit/component tests: chunk-error copy + no raw error/stack + `route.chunk_failed` log + Try again/Reload; generic error copy + `route.error`; `pagehide`/`pageshow` guard on lazy route rendering, reload-once, preload, and logging; `vite:preloadError` logging without `preventDefault` and quiet after `pagehide`).
  - New `e2e/route-error.spec.ts` (intercepts `**/assets/MoreHub-*.js` with 404 across both initial load and TanStack Router's automatic reload, verifies styled screen, no raw error text, axe clean, unblocks chunk, clicks **Try again**, verifies `/more` renders and passes axe): passed on both `desktop-chromium` (1/1) and `iphone-webkit` (1/1).

### 6. Typed sync attention codes
- **What changed:**
  - Added `SYNC_ATTENTION_CODES` and `SyncAttentionCode` in `apps/web/src/sync/attention.ts` (kept in its own module so the runtime array stays tree-shaken out of the initial route), added optional `attentionCode?: SyncAttentionCode | null` to `SyncStatus` in `apps/web/src/sync/shared.ts` (with equality check in `setSyncStatus`), validated & preserved `attentionCode` in `parseSyncStatus` (`apps/web/src/sync/statusShare.ts`), and re-exported from `sync/status.ts` and `sync/index.ts`.
  - Added `STATUS_ATTENTION_CODES` in `apps/web/src/sync/engine.ts` mapping every `STATUS_COPY` key to its typed `SyncAttentionCode` (messages unchanged) and published `attentionCode` on every `publish()` call (`null` when not `needsAttention`).
  - Replaced `classifySyncAttentionMessage` text matching in `apps/web/src/features/settings/diagnostics/report.ts` and `DiagnosticsPage.tsx` with `resolveSyncAttentionCode(syncStatus)` (with allow-list validation in `buildDiagnosticsReport`); removed the dead `classifySyncAttentionMessage` re-export from `apps/web/src/features/settings/index.ts`.
- **Tests:**
  - Updated `apps/web/src/app/Shell.test.tsx` contract test: verifies `Object.keys(STATUS_ATTENTION_CODES)` matches `Object.keys(STATUS_COPY)` (so any new message without a code fails both TS and runtime tests), every code is in `SYNC_ATTENTION_CODES` and not `'other'`, and shared wire error codes (`stale_key`, `quota_exceeded`, `payload_too_large`, `bad_request`, `forbidden`) match `errorCopy(wireCode)`.
  - Updated `apps/web/src/sync/status.test.ts` (valid/invalid `attentionCode` parsing), `apps/web/src/sync/scenarios.test.ts` (all 6 `needsAttention` outcomes assert `attentionCode`), and `apps/web/src/features/settings/settings-screens.test.tsx` (`resolveSyncAttentionCode`).

### 7. Recovery kit reminder on `/account`
- **What changed:**
  - Created `apps/web/src/features/account/copy.ts` (`ACCOUNT_COPY.unverifiedKitReminder` and `ACCOUNT_COPY.unverifiedKitLink`).
  - Added `<UnverifiedKitReminder />` inside State B (signed in) of `apps/web/src/features/account/AccountPage.tsx`: renders one calm, non-blocking line with a `44 px`-tall link to `/account/kit` when signed in and `settings.recoveryKitCheckedAt === null`; renders nothing when set, and never calls `useSettings()` in State A/C (preserving Remove-all sign-out's zero-DB-reopen guarantee).
- **Tests:**
  - Added `[AC-6] shows a calm recovery-kit reminder with a link to /account/kit only when signed in and recoveryKitCheckedAt is null (axe clean)` in `apps/web/src/features/account/account.test.tsx` covering both states and axe.

### 8. P1 review nits (N2–N7, I1; N1 skipped per coordinator mail)
- **N1:** Skipped per coordinator handoff `msg_64b6121a9f25` (fixed on integration in `d5de757`; `checkLabel.integration.test.tsx` untouched).
- **N2/N3:** Added explanatory `{0,4}` bound comment in `packages/core/src/text/assistant-reply.ts:311-318` and added 4-hedge positive + 5-hedge negative test pinning `{0,4}` in `packages/core/src/text/assistant-reply.test.ts`.
- **N4:** Moved `'announces the load error (not "still loading") when the palette runs after a proposal failure'` out of `"already checked in this week"` into its own `describe('proposal load error', ...)` block in `apps/web/src/features/targets/checkin/CheckInPage.test.tsx`.
- **N5:** Updated `onLogMeal` in `apps/web/src/features/nutrition/add/AddFoodPage.tsx:770` to set `flags: { checkLabel: true }` per snapshot via `needsCheckLabel(snapshot.source, snapshot.per)` (matching multi-add), with a new test in `apps/web/src/features/nutrition/add/AddFoodPage.test.tsx`.
- **N6:** Removed the unused `ok` field from `LazyCssPreloadReport` / `checkLazyCssPreloads` and added `formatInitialJsPreloadFailure` in `scripts/check-bundle.ts` so losing `resolveDependencies` emits one aggregated summary `FAIL:` line instead of ~600 lines, covered in `scripts/check-bundle.test.ts`.
- **N7:** Corrected `docs/notes/BND-preload.md:176` to note that `features/training/hosts.tsx` (B6a) was present while B7b's cross-feature import was not yet merged there.
- **I1:** Marked follow-up 4 done in `docs/notes/B5b-2.md:119-121`.

### 9. K32 — `output.codeSplitting` experiment (**kept**)
- **What changed:** Added `build.rolldownOptions.output.codeSplitting` (`includeDependenciesRecursively: false`) with one `shell-shared` group in `apps/web/vite.config.ts` combining the already-initial shared modules (`@tanstack/{react-router,router-core,react-store,store,history}`, `use-sync-external-store`, the 5 `ui/` Lucide icons `circle-check`, `info`, `loader-circle`, `triangle-exclamation-point`, `x`, initial `ui/{BrandMark,Button,controlClasses,Feedback,focusRestore,Toast}`, and initial `lib/{dates,idle,installPrompt,log,storage,updateStatus,useCurrentDay,useIsDesktop}`).
- **Criteria check:**
  - Initial route dropped by **`-6.59 KB` gzip** (`188.53 -> 181.94 KB`, well above the `1 KB` minimum; `-5.03 KB` below the `186.97 KB` baseline).
  - Lazy routes did **not** grow — they shrank by **`-2.61 KB` gzip** (`637.49 -> 634.88 KB`).
  - `check:bundle` passes all guards (`0` Zod/table schemas, `0.08 KB` preload lists, `2` lazy CSS preloads intact).
  - Static import graph verified `0` circular imports (`shell-shared` imports only `rolldown-runtime`, `react`, `react-aria` `Button`, `jsx-runtime`).
  - All 11 E2E specs passed on the resulting production build (`desktop-chromium` + `iphone-webkit`).

---

## Bundle measurements (`npm run check:bundle`)

| Build | Initial chunks | Initial raw | Initial gzip | Delta vs baseline | Lazy chunks | Lazy gzip | Preload lists | Result |
|---|---:|---:|---:|---:|---:|---:|---:|---|
| **Baseline (`0983ef4`)** | 69 | `539.36 KB` | **`186.97 KB`** | — | — | — | `0.08 KB` | PASS (`13.03 KB` headroom) |
| **Control (Items 1–8, no Item 9)** | 70 | `542.99 KB` | **`188.53 KB`** | `+1.56 KB` | 250 | `637.49 KB` | `0.08 KB` | PASS (`11.47 KB` headroom) |
| **Candidate B (`router` + `ui/` + `lib/`)** | 50 | `540.79 KB` | **`183.11 KB`** | `-3.86 KB` (`-5.42 KB` vs control) | 250 | `635.08 KB` | `0.08 KB` | PASS (`16.89 KB` headroom) |
| **Candidate C — kept (`+ 5 ui icons + use-sync-external-store`)** | **43** | **`540.06 KB`** | **`181.94 KB`** | **`-5.03 KB` (`-6.59 KB` vs control)** | **250** | **`634.88 KB`** | **`0.08 KB`** | **PASS (`18.06 KB` headroom)** |

**Item 5 isolated initial-route cost:**
- Modules added to `index-*.js`: `routeChunkGuard.ts` (`1,491 B` rendered), `RouteErrorScreen.tsx` (`1,316 B` rendered), `routeErrorCopy.ts` (`386 B` rendered) = **`3,193 B` rendered** (~`0.85 KB` gzip inside `index-*.js`, reusing `ErrorState`, `Button`, `useRouter`, and `lib/log` already in the initial route; partially offset in `index-*.js` by `-0.35 KB` from `useCurrentDay` moving out of `TodayPage.tsx`).

---

## Files changed

- **Item 1:** `apps/web/src/lib/useCurrentDay.ts` (new), `apps/web/src/lib/useCurrentDay.test.ts` (new), `apps/web/src/features/nutrition/useCurrentDay.ts`, `apps/web/src/features/targets/checkin/useToday.ts` (deleted), `apps/web/src/features/targets/checkin/useToday.test.ts` (deleted), `apps/web/src/features/targets/checkin/CheckInPage.tsx`, `apps/web/src/features/targets/checkin/due.ts`, `apps/web/src/features/today/TodayPage.tsx`, `apps/web/src/features/training/progression/DeloadBanner.tsx`, `apps/web/src/features/training/progression/deload.ts`.
- **Items 2–4:** `apps/web/src/ui/Button.tsx`, `apps/web/src/ui/SyncBadge.tsx`, `apps/web/src/ui/focusRestore.ts`, `apps/web/src/ui/focusRestore.test.ts`, `apps/web/src/ui/components.test.tsx`, `e2e/account-flows.spec.ts`.
- **Item 5:** `apps/web/src/app/routeErrorCopy.ts` (new), `apps/web/src/app/routeChunkGuard.ts` (new), `apps/web/src/app/RouteErrorScreen.tsx` (new), `apps/web/src/app/RouteErrorScreen.test.tsx` (new), `apps/web/src/app/router.tsx`, `e2e/route-error.spec.ts` (new).
- **Item 6:** `apps/web/src/sync/attention.ts` (new), `apps/web/src/sync/shared.ts`, `apps/web/src/sync/status.ts`, `apps/web/src/sync/index.ts`, `apps/web/src/sync/statusShare.ts`, `apps/web/src/sync/engine.ts`, `apps/web/src/sync/status.test.ts`, `apps/web/src/sync/scenarios.test.ts`, `apps/web/src/features/settings/diagnostics/report.ts`, `apps/web/src/features/settings/diagnostics/DiagnosticsPage.tsx`, `apps/web/src/features/settings/index.ts`, `apps/web/src/features/settings/settings-screens.test.tsx`, `apps/web/src/app/Shell.test.tsx`.
- **Item 7:** `apps/web/src/features/account/copy.ts` (new), `apps/web/src/features/account/AccountPage.tsx`, `apps/web/src/features/account/account.test.tsx`.
- **Item 8:** `packages/core/src/text/assistant-reply.ts`, `packages/core/src/text/assistant-reply.test.ts`, `apps/web/src/features/targets/checkin/CheckInPage.test.tsx`, `apps/web/src/features/nutrition/add/AddFoodPage.tsx`, `apps/web/src/features/nutrition/add/AddFoodPage.test.tsx`, `scripts/check-bundle.ts`, `scripts/check-bundle.test.ts`, `docs/notes/BND-preload.md`, `docs/notes/B5b-2.md`.
- **Item 9:** `apps/web/vite.config.ts`.
- **Hand-off:** `docs/notes/P2b.md`.

---

## Checks run (targeted; coordinator batch CI is the gate)

| Check | Command | Result |
|---|---|---|
| Prettier | `npx prettier --check` on all 44 changed/new files | **PASS** |
| Changed-file lint | `npm run lint:changed` (44 files) | **PASS** (0 errors, 0 warnings) |
| Typecheck | `npm run typecheck` (server, worker, web, node, sw, core, data, root, e2e) | **PASS** |
| Vitest batch 1 (`--maxWorkers=2`) | `npx vitest run --maxWorkers=2 apps/web/src/lib apps/web/src/ui apps/web/src/app apps/web/src/sync apps/web/src/features/today apps/web/src/features/targets apps/web/src/features/account apps/web/src/features/settings` | **PASS** (`62/62` files, **`626/626` tests**) |
| Vitest batch 2 (`--maxWorkers=2`) | `npx vitest run --maxWorkers=2 apps/web/src/features/nutrition/add/AddFoodPage.test.tsx packages/core/src/text apps/web/src/features/training/progression/deload.test.ts apps/web/src/features/training/progression/b6b2-integration.test.tsx` | **PASS** (`9/9` files, **`292/292` tests**) |
| Scripts tests | `npm run test:scripts` | **PASS** (`24/24` tests) |
| Build & bundle check | `npm run build && npm run check:bundle` | **PASS** (`181.94 KB` gzip, `18.06 KB` headroom, `0.08 KB` preload lists) |
| E2E `route-error.spec.ts` | `desktop-chromium` + `iphone-webkit` (`nice -n 10 --workers=1`) | **PASS** (`1/1` chromium, `1/1` iphone-webkit) |
| E2E `shell.spec.ts` | `desktop-chromium` + `iphone-webkit` (`nice -n 10 --workers=1`) | **PASS** (`20/20` chromium, `20/20` iphone-webkit) |
| E2E `nutrition-add.spec.ts` | `desktop-chromium` + `iphone-webkit` (`nice -n 10 --workers=1`) | **PASS** (`2/2` chromium, `2/2` iphone-webkit) |
| E2E `nutrition-today.spec.ts` | `desktop-chromium` | **PASS** (`3/3`) |
| E2E `checkin-flow.spec.ts` | `desktop-chromium` | **PASS** (`10/10`) |
| E2E `account-flows.spec.ts` | `desktop-chromium` | **PASS** (`6/6`) |
| E2E `sync.spec.ts` | `desktop-chromium` | **PASS** (`4` passed, `1` skipped by design) |
| E2E `settings-general.spec.ts` | `desktop-chromium` | **PASS** (`3/3`) |
| E2E `nutrition-diary.spec.ts` | `desktop-chromium` | **PASS** (`6/6`) |
| E2E `training-deload.spec.ts` | `desktop-chromium` | **PASS** (`4/4`) |
| E2E `about-diagnostics.spec.ts` | `desktop-chromium` | **PASS** (`3/3`) |

---

## Decisions

1. **Decided, no code (deferred to UI-refresh):** Card title truncation, Card header with three buttons, and Sheet `min-h-0` are deferred to UI-refresh rather than styled here.
2. **No allow-list in `check-bundle`:** Kept `check-bundle.ts` strict with zero allow-list (`BND-preload` review issue 3).
3. **Overlay Escape scope (`K24-shell` follow-up):** Overlays other than Command Palette and Keyboard Shortcuts intentionally continue to close on Escape only while focus is inside them; only the two global shell overlays keep the page-level Escape fallback.
4. **Keep `SYNC_ATTENTION_CODES` out of `sync/shared.ts`:** Placing the runtime array in `sync/attention.ts` keeps the initial-route `sync/shared.ts` chunk free of unused runtime strings while still exposing the typed array through `@/sync`.
5. **Keep `<UnverifiedKitReminder />` inside signed-in State B:** Calling `useSettings()` only when signed in preserves Remove-all sign-out's guarantee that `/account` State A never reopens the deleted Dexie database.
6. **Keep K32 `shell-shared` `codeSplitting` group:** Exceeded every keep criterion (`-6.59 KB` initial gzip, `-2.61 KB` lazy gzip, `0` circular imports, `0` forbidden modules, all E2E green).

---

## `KNOWN_ISSUES.md` status recommendations

- **K32 (Performance — Rolldown shared chunk splitting):** **Can close.** Fixed by `shell-shared` `output.codeSplitting` group in `apps/web/vite.config.ts` (`70 -> 43` initial chunks, `-6.59 KB` initial gzip, `-2.61 KB` lazy gzip).
- **K33 (Accessibility — `ui/Button` `isPending` orphaned `role="img"`):** **Can close.** Fixed centrally in `apps/web/src/ui/Button.tsx` (handles `isPending` locally without invoking `@react-aria/live-announcer`'s `aria-labelledby` `role="img"` node; blocks repeat presses/submits, announces busy state via a plain `role="status"` live region, clears on unmount).
- **K36 (Tests — WebKit `TypeError: Importing a module script failed.` under load):** **Keep open (partially mitigated).** Route-chunk reloads/logs after `pagehide` are now guarded (`routeChunkGuard.ts` + `RouteErrorScreen.tsx`), and the check-in root cause was identified: 7 non-nutrition Today cards still use plain `React.lazy` without `quietChunk`, so an immediate `page.goto` right after navigating to `/today` can still trigger React 19's `defaultOnCaughtError` log in WebKit. Close K36 after those Today-card wrappers adopt a shared unload-quiet `lazy` helper (follow-up 2 below).

---

## Recommended follow-ups

1. **`features/progress/chrome.tsx` `useToday`:** After CH-1 merges, replace `features/progress/chrome.tsx`'s copy of `useToday` with `@/lib/useCurrentDay` (off-limits here because CH-1 owns `features/progress/**`).
2. **Shared unload-quiet `lazy` helper for Today cards (closes K36 completely):** Extract `quietChunk` / `retryableLazy` from `features/nutrition/lazyChunk.ts` into `lib/` (or `ui/`) and wrap the 7 remaining plain `React.lazy` Today cards (`targets/lazyParts.tsx`, `targets/checkin/lazyParts.tsx`, `body/TodayCardEntry.tsx`, `training/hosts.tsx`, `progress/TodayCardEntry.tsx`, `settings/hosts.tsx`, `account/hosts.tsx`) so WebKit navigations leaving `/today` never log `Importing a module script failed.` through React 19's `defaultOnCaughtError`.
3. **Real-iPhone VoiceOver check (K5):** Verify screen-reader announcement of the pending `Button` status live region and `SyncBadge` desktop/compact labels on physical iOS Safari.
