VERDICT: FIX NEEDED

# B8 review (Account, settings, data, about, diagnostics, install and update UX)

Reviewer: Claude Sonnet 5.5 High. Reviewed HEAD `7a728e2` (author's branch `Kav1n/b8-settings`, fast-forwarded into `Kav1n/b8-review`). B8's own work is `git diff 2fc94e0...HEAD`; the integration merge `9a06c07` (`git show --remerge-diff`: only the two `DEVICE_KEYS` hunks in `lib/storage.ts` and `storage.test.ts`, both keys kept, test renamed to "eight") and the bundle-preload merge `ea5fd19` (remerge-diff empty) were reviewed only as merges. `7a728e2` is a Prettier-only commit: whitespace-insensitive diff of all 18 files shows only line re-wrapping.

## Full CI, coverage, bundle

- **Full CI: skipped** (coordinator ruling 2026-12-08 01:25 UTC; the author's gate, heavy.sh ticket 51, runs on the merged HEAD). At review time the author's note still said "pending" for that gate.
- **Run instead, on the final HEAD `7a728e2`, outside the queue:** `npm run lint:changed` (66 files) exit 0; `npm run typecheck` exit 0; unit tests of the changed files, 14 files / 118 tests passed (account, settings, app/, dataRoutes, sync/account, storage); `apps/server` `static.test.ts` + `worker-routing.test.ts` 79/79 (run on `2f7d20a`, server code unchanged since); `npm run build` + `npm run check:bundle` exit 0.
- **E2E (one spec file per run, final build, workers=1):** desktop-chromium: account-flows 6/6, settings-general 3/3, data-portability 2/2, about-diagnostics 3/3, sync 4 passed + 1 skipped (the WebKit-only keepalive test, as at base), shell 17/17. iphone-webkit: settings-general 3/3, data-portability 2/2, about-diagnostics 3/3, sync 5/5, shell 17/17 (K24-shell fix works), account-flows 5/6; the one failure (`:126` sign-up, "console.error: TypeError: Importing a module script failed", `index-*.js:7`) passed 3/3 when rerun alone with `--workers=1`, so I count it as load (K24-type), not a finding; see "Unverified". Build/E2E ran on `1d0cec0`; `7a728e2` changes formatting only, so I reran lint, typecheck, unit, build and bundle on it, not the E2E.
- **Coverage of `features/settings/**` and `features/account/**`:** not run by me (coverage runs are heavy). `vitest.config.ts` has 80% line thresholds for both and the gate enforces them; the author's targeted coverage run on `2f7d20a` reports settings > 81% and account > 82%. The merged-HEAD gate numbers had not landed in the note when I finished.
- **Initial-route JS (gzip), `check:bundle`:** HEAD `189.38 KB` (10.62 KB headroom, preload lists 0.08 KB, no Zod, no `schema/tables`, no forbidden modules). `fflate` (`browser-*.js` 2.58 KB) and `oss-notices` (10.07 KB) are separate lazy chunks, not in the initial route; account/data/diagnostics pages are not in it either. **Without B8** (a throwaway copy of integration `0ab3632` with HEAD's `vite.config.ts` and `check-bundle.ts`): `183.26 KB`. B8's own growth is therefore **+6.12 KB gzip against the 1.5 KB cap**, see issue 1. For information, `9a06c07` (before bundle-preload) built at 203.12 KB and failed the 200 KB check because of preload lists; bundle-preload fixed that, not B8.
- `scripts/gen-oss-notices.mjs` rerun: `git status` clean, 46 packages, includes `zod` and `fflate`, no `@castiron/*`, no dev-only packages.

## Issues (most severe first)

1. **MAJOR: B8's initial-route growth is 6.12 KB gzip, four times the 1.5 KB cap; the note's "about 1.2 KB" does not reproduce.** Evidence: like-for-like builds (above) give 183.26 KB (integration `0ab3632` + bundle-preload config) and 189.38 KB (HEAD); preload lists are 0.08 KB in both. Chunk-by-chunk: 13 chunks are new on the initial route (`SyncBadge` 2.18, `training` 1.14, lucide icon chunks `stethoscope`/`zap`/`target`/`user`/`refresh-cw`/`circle-check`/`status`/`download` about 1.7, `diagnosticsSearch`, `flowIds`, `useRouter`), the shared `Button-*` chunk grows 15.84 to 17.52 KB gzip, `Shell` shrinks 1.15, `commands` grows 6.69 to 6.78. `Shell.tsx` itself is +3.9 KB rendered (`check-bundle` module list: 16.24 to 20.18 KB). Part of this is Rolldown splitting modules that B8's lazy pages now share with `Shell` into extra files, not new B8 code, but those bytes are shipped on the first load. The 200 KB budget still holds with 10.62 KB headroom, so this is a cap violation, not a budget failure. Suggested fix: the author (or coordinator) attributes the 6.12 KB (module-level `rolldown` stats or a bisect on `Shell.tsx`, `features/settings/index.ts`, `features/account/index.ts`, `contributions.ts`) and either trims B8's eager surface (for example keep `SyncBadge` and the icon imports out of paths B8 touched, keep search/flow-id helpers behind the lazy hosts) or the coordinator explicitly waives the cap against the 10.62 KB headroom and records the new baseline.

2. **MAJOR (test regression): `app/pwa.test.ts` lost 6 of its 9 tests, and the code they covered changed.** `git show 2fc94e0:apps/web/src/app/pwa.test.ts` had: registers `/sw.js`; does nothing without service-worker support; survives a registration failure; `applyUpdate` only when waiting; no-op before registration; "reloads on controlling only after the user applied the update"; unsubscribes listeners; the `lib/updateStatus` store sync. The new file (`pwa.test.ts:45-117`) has 3 tests, all about the hourly check and the deferral. Nothing now exercises `registerServiceWorker()` (`pwa.ts:116-138`, whose `.then(reg => ... checkForUpdate())` and `log('warn','pwa','register.failed')` are new) or the `controlling` handler's "reload only if `applying`" rule (`pwa.ts:123-126`), which is the guard against reloading an open workout because another tab updated. `grep` finds no other test of `registerServiceWorker` or `controlling`. Fix: restore those tests (they only need the `FakeWorkbox` the old file had) next to the new ones.

3. **MINOR: an expired-user-activation share has no download fallback.** `features/settings/download.ts:36-41`: only `AbortError` is swallowed; any other `navigator.share` rejection (notably `NotAllowedError` on iOS when the transient activation has expired, which is likely after the long Photos ZIP build in `DataPage.tsx:~137-152`) is re-thrown, and `handleExportPhotosZip` then shows "Couldn't package progress photos right now. Try again.", although the ZIP was built, and the user cannot save it. Suggested fix: on any non-abort share error fall through to the `<a download>` path (or offer a "Save file" button in that state). Unverified on a real iPhone (see below).

4. **MINOR (follow-up): `features/settings/data/workoutCsvImport.ts:34` imports `searchExercises` from the `@/features/training` barrel.** That function is declared in `training/index.ts:116` (an async wrapper that dynamically imports `search.ts`), unlike `useActiveWorkout`/`checkWorkoutSize` which are plain re-exports, so Rolldown pulls `training/index.ts` + `hosts.tsx` into a new initial-route chunk `training-*.js` (3.06 KB raw / 1.14 KB gzip). Measured in a throwaway copy with a deep import of `@/features/training/search` (a lint violation, used only to measure): total 189.38 to 188.89 KB, so the avoidable cost is only 0.49 KB, and `commands-*.js` does **not** shrink correspondingly (19.36 to 19.68 KB raw), contrary to the note. Nothing else from training reaches the initial route. The clean fix is a one-line public re-export in `training/index.ts` (`export { searchExercises } from './search'`-style) by the training owner; acceptable as a follow-up, not a blocker.

5. **NIT: `report.ts:97-108` `classifySyncAttentionMessage` classifies by substrings of user-facing copy** (`'reset on another device'`, `'storage is full'`, `'too large to sync'`, `'clock differs'`, `"couldn't read"`, `'blocked this request'`). I checked every string exists today (`sync/engine.ts:54-62`, `account/errors.ts`), but a copy edit silently turns the code into `other`. Prefer exporting the engine's attention codes.

6. **NIT: CSV import details.** `workoutCsvImport.ts:604,644,672` generate fresh `crypto.randomUUID()` ids, so importing the same Strong/Hevy CSV twice duplicates workouts (the spec does not ask for dedupe, but the preview does not warn); `Number("82,5")` (line 183) drops decimal-comma weights silently. Low risk (Strong and Hevy export with a dot).

## Missing deliverables

None found. Checked against `docs/task-specs/B8.md`: settings sections and `/settings/$section`, `/account` and every `/account/$flow` route with flow guard, the two-step signup and recover with the recovery-kit Step 2 blocker, kit check card and snooze key in `DEVICE_KEYS`, sessions, passphrase change, kit verify and rotation, reset, delete, sign-out choices, `/data` (JSON export/import with worker and caps, CSVs, photos ZIP, workout CSV import), About and Licenses, Diagnostics (allow-listed report, Sync now, Check for update, Clear caches), install card, hourly `checkForUpdate`, update deferral, `docs/notes/B8.md`. "Reload data bundles" is correctly hidden because `reloadCatalog` does not exist in the base.

## `ui/` candidates, core proposals, deviations

- `ui/`: no files changed (`git diff 0ab3632 HEAD -- apps/web/src/ui` is empty). The author's follow-up that `SyncBadge`'s `aria-label` and visible text disagree (`ui/SyncBadge.tsx:170`) is a `ui/` owner item; I agree it belongs outside B8.
- Core proposals: none made, none needed.
- Approved deviations, built and tested as approved: the lazy `loadUpdateDeferral` loader (Shell logic checked: a pending loader defers, a rejected import is logged and counts as none), the two-step signup/recover flows, the additive `sync/account.ts` change (6 lines), the `/data` routing change.
- Deleting `e2eSync.ts`, its test, and `e2e/support/sync-harness.ts` and migrating `e2e/sync.spec.ts` onto the real screens is a B4b follow-up the note records. All 5 original sync tests survive by name and pass (4 chromium + 1 intentional skip; 5/5 WebKit).
- `__BUILD_HASH__` is defined in `vite.config.ts:103` (the note once said `__BUILD_DATE__`; code and Diagnostics use `BUILD_HASH`). No deviation.

## Checked and fine

- **`/data` routing (probed against the built server, own PID, killed after).** Navigation (`Sec-Fetch-Mode: navigate`) to `/data`, `/data?x=1`, `/DATA`, `/Data` gets the shell (HEAD too); non-navigation fetches of the same paths get 404 `no-store`; `/data/`, `/data/x` get 404 for navigation and non-navigation; `/data/manifest.json` is served as JSON, never the shell; `/data/../api/health` resolves to the API as a path-normalising client would. `static.test.ts` 46/46 and `worker-routing.test.ts` 33/33 (Miniflare) pass; `dataRoutes.ts` service-worker denylist keeps `/data/*` and `/api` out of the navigation fallback while allowing exact `/data`.
- Error copy (426/400/413/403/401/429, lockout minutes) matches `errors.test.ts` and the 429/pipeline E2E; `lockoutCopy` never shows "0 minutes".
- Recovery kit: six groups, input normalised (case, spaces, O/I/L), `.txt` omits the passphrase, `useBlocker` + `beforeunload` on Step 2, `markRecoveryKitChecked` at signup, recover, verify, rotate, reset; the snooze (`snoozedUntil >= today`) matches the spec wording (reappears the day after the snooze day), so the 14-day boundary is not a defect.
- Diagnostics report is a strict allow-list (counts, booleans, codes, versions; `nodeId` cut to 4 hex digits; no usernames, device names or food/workout text). Clear caches keeps `workbox-precache-*` (E2E).
- `features/account` and `features/settings` contain no `fetch(`, `/api/`, `crypto.subtle` or dexie imports outside tests; no changes to the auth rate limit, `TRUSTED_PROXIES`, or the Playwright `webServer` env; each account E2E test uses its own client IP (`clientIpHeaders`), and the 429 test its own dedicated IP.
- Photo ZIP: `fflate` imported lazily, entry names validated, skipped photos logged; JSON import: 100 MB refusal before reading, worker above 5 MB, 250,000-record cap; workout CSV commits in one `putMany` with a whole-import Undo and enforces the record and workout size caps.
- `DEVICE_KEYS` entry and the count test updated at the merge; `vitest.config.ts` thresholds present; the `app/` changes stay inside the allowed files.

## Unverified

- Web Share and file downloads in an iPhone Home Screen app (PWA) (needs a real device; issue 3 is predicted, not observed).
- Argon2id timing on a real phone (K5); the Diagnostics button works in E2E on desktop only.
- Deploy-only items (K12).
- The one iphone-webkit failure, "Importing a module script failed" in `account-flows` `:126` under load, passed alone 3/3 (24.4 s, 19.4 s, 24.8 s). It happened after the bundle-preload merge dropped lazy preload lists, so a lazy import aborted by a navigation is plausible; I did not reproduce it, so I call it load (K24), but the author's gate on WebKit is worth a glance.
- Merged-HEAD coverage numbers and the author's full gate result (ticket 51): not available when I finished.

---

## Re-review 1

VERDICT: FIX NEEDED

Reviewer: Claude Sonnet 5.5 High. Reviewed merged HEAD `18769ca` (= author's `Kav1n/b8-settings` fix round 1 at `030ec33`, merged cleanly into `Kav1n/b8-review`). Result: **0 blockers, 1 major, 1 minor, 3 nits** open. Issues 1, 2, 3, 5 and 6 are fixed, issue 4 stays a recorded follow-up as ruled. One new major (issue 7) comes from the lazy-badge fix: a failed badge chunk now takes the whole app down, which check 1 forbids. The bundle is `185.06 KB`, inside the `187.05 KB` ruling.

### Checks run (no full CI, no coverage, no queue)

| Check | Result |
| --- | --- |
| `prettier --check` on the changed files | PASS (the only error was a deleted file in my list, `e2e/support/sync-harness.ts`, removed by B8's own `752993f`, not new) |
| `npm run lint:changed` (72 files) | exit 0 |
| `npm run typecheck` | exit 0 |
| Unit tests, `app`, `features/settings`, `features/account`, `features/today`, `lib/storage.test.ts`, `sync` | 31 files, **350/350 passed** (`pwa.test.ts` 12, `data-transfer.test.ts` 5, `Shell.test.tsx` 14) |
| `npm run build` + `check:bundle` | exit 0, `185.06 KB` gzip |
| E2E desktop-chromium, one spec per run, `--workers=1` | shell 17/17, account-flows 6/6, data-portability 2/2, settings-general 3/3, about-diagnostics 3/3, sync 4 passed + 1 skipped |
| E2E iphone-webkit, `nice -n 10`, `--workers=1` | shell 17/17, account-flows 6/6 (both first run, no retries) |
| `git merge-tree --write-tree Kav1n/feat-fitness-nutrition-app HEAD` | one conflict only: `vitest.config.ts` (B7b progress line vs B8 settings and account lines; keep all three). `apps/web/vite.config.ts` auto-merges. No other conflict. |
| Unchanged as ruled | `git diff 4fd5201 HEAD` on `apps/web/src/features/training/index.ts` and `apps/web/src/ui` is empty. `vite.config.ts` differs only by B8's `__APP_VERSION__` and `__BUILD_HASH__` defines (no chunking change). |

### Bundle (gzip, `check:bundle`, my own builds)

| Build | Total | Headroom | Preload lists |
| --- | --- | --- | --- |
| `4fd5201` alone (throwaway copy in /tmp) | **183.55 KB** | 16.45 KB | 0.08 KB |
| Merged HEAD `18769ca` | **185.06 KB** | 14.94 KB | 0.08 KB |
| Difference | **+1.51 KB** (author: 185.05 and +1.51) | | |
| First review HEAD `7a728e2` | 189.38 KB | | |

Reproduces the author's number within 0.01 KB. Below the `187.05 KB` ruling by 1.99 KB, so nothing has to move now. Per-chunk delta, HEAD minus `4fd5201` (only chunks that changed by more than rounding):

| Chunk | `4fd5201` | HEAD | Delta |
| --- | --- | --- | --- |
| `Shell` | 8.90 | 4.80 | -4.10 |
| `open` (Button/React Aria) | 32.82 | 32.21 | -0.61 |
| `Toast` | 2.14 | 2.04 | -0.10 |
| `routes` (3 chunks) | 2.66 | 2.48 | -0.18 |
| `training` (new split chunk) | none | 1.28 | +1.28 |
| `pwa` (new) | none | 2.63 | +2.63 |
| `log` (new) | none | 0.82 | +0.82 |
| `commands` | 6.80 | 6.87 | +0.07 |
| `diagnostics` | 0.47 | 0.61 | +0.14 |
| `index` | 68.26 | 68.35 | +0.09 |
| small new chunks: `download` 0.21, `circle-check` 0.21, `user` 0.20, `zap` 0.23, `stethoscope` 0.25, `target` 0.18, `useRouter` 0.16 | none | 1.44 | +1.44 |
| bootSnapshot, catalogStatus, storage, useMatch, useSearch, todayCardsStorage | | | net +0.03 |

This matches the author's attribution table in `docs/notes/B8.md` (Shell and update-deferral trim, `SyncBadge` out, `ui/Progress` out of `DataPage`, `training` split, small-chunk fragmentation). `ui/SyncBadge.tsx` and `useSyncStatus` are **not** in the initial-route module list (largest-modules list shows none; `SyncBadge-*.js`, `SidebarSyncBadge-*.js`, `TodaySyncBadge-*.js`, `UpdateDeferralHost-*.js` are lazy chunks). Items left, none above the ruling: `training` split 1.28 KB gzip (the follow-up for the `searchExercises` barrel re-export; author estimates 0.49 KB net saving) can wait for the polish task; small-chunk fragmentation of about 1.4 KB can wait for Q4 chunk grouping (K32).

### Status of issues 1 to 6

1. **Bundle growth (major): FIXED.** +1.51 KB over `4fd5201` (was +6.12 KB), total 185.06 KB, under the 187.05 KB goal (the 1.5 KB cap is exceeded by 0.01 KB; the coordinator ruling set the goal at 187.05 KB, so I do not count it). Evidence: my two builds above; the `Shell-*.js` chunk drops from 8.90 to 4.80 KB; `app/SidebarSyncBadge.tsx`, `features/today/TodaySyncBadge.tsx` and `app/UpdateDeferralHost.tsx` are separate chunks. Side effects of the fix are issues 7, 8 and 9.
2. **pwa tests lost (major): FIXED.** `app/pwa.test.ts` now has 12 tests (`:66-:234`). I broke each rule in a scratch edit of `app/pwa.ts`, ran `pwa.test.ts`, and restored the file (`git status` clean after each):
   - remove `void checkForUpdate()` after register (`pwa.ts:133`) fails "registers /sw.js and runs the first checkForUpdate once registered";
   - drop the `serviceWorker in navigator` guard in `registerServiceWorker` (`:117`) fails "does nothing where service workers are unsupported";
   - remove the `register.failed` log (`:137`) fails "logs pwa register.failed and survives a registration failure without throwing";
   - re-throw in that `.catch`: all 12 assertions pass but vitest exits 1 on the unhandled rejection, so it is caught only by the exit code (nit 10);
   - drop `!getUpdateWaiting()` in `applyUpdate` (`:144`) fails "applyUpdate asks the waiting worker to take over, and only then";
   - drop `!workbox` there fails "applyUpdate is a no-op before registration";
   - reload without the `applying` flag (`:125`) fails "reloads on controlling only after this user applied the update";
   - `subscribeToUpdate` returning a no-op unsubscribe fails "unsubscribes listeners";
   - drop `setUpdateWaiting(true)` on `waiting` (`:121`) fails 5 tests, including "updates the shared lib/updateStatus store".
3. **Share fallback (minor): FIXED.** `features/settings/download.ts:36-45`: `AbortError` returns `'cancelled'` silently; any other rejection logs `settings` `download.shareFallback` and falls through to the `<a download>` path (no toast, no throw). `data/data-transfer.test.ts:44-90` covers `AbortError` (no anchor click) and `NotAllowedError` (anchor click, `'downloaded'`, log entry, 60 s revoke). Mutation: replacing the fallback with `throw err` fails that test (restored, tree clean). The note's real-iPhone list (`docs/notes/B8.md`, "Unverified items" 1, second bullet) has the Home Screen share and post-ZIP fallback check.
4. **Training barrel import (minor): follow-up, as ruled.** `features/training/index.ts` unchanged. The `training-*.js` chunk (1.28 KB gzip) is still on the initial route and is listed as follow-up 1 in the author's note.
5. **Attention-message matching (nit): FIXED with a nit.** `app/Shell.test.tsx:740-751` runs `classifySyncAttentionMessage` over all six exported `STATUS_COPY` constants (`sync/engine.ts:52-63`) and three `errorCopy` codes; a copy edit that breaks the substring match fails the test. The typed attention-code follow-up is listed (follow-up 3). Nit 11 below.
6. **CSV (nit): FIXED.** `workoutCsvImport.ts` uses `parseDecimal`; `data-transfer.test.ts:467-497` parses a quoted `"82,5"` as `82.5 kg`, `"1,25"` as `1.25 km`, `"90,5"` as `90.5`. Duplicates (same start minute and name) are counted and skipped by default (`duplicateCount`, test expects 0 then 1); `DataPage.tsx:716,731` shows `csvAllDuplicates` / `csvDuplicatesSkipped`; `settings-screens.test.tsx:571-577` covers the UI. I did not count the added lines against the ruling's 60-line guide.

### New issues (most severe first)

7. **MAJOR: a failed lazy badge chunk crashes the whole app, not just the badge.** Probe (own server on the production build, Playwright, `serviceWorkers: 'block'`, route-abort of the chunk): aborting `SidebarSyncBadge-*.js` (or `SyncBadge-*.js`) at 1440x900 **and** at 390x844 renders only "Something went wrong! / Show Error": no sidebar, no navigation, no content. Aborting `TodaySyncBadge-*.js` at 390x844 replaces the Today page with the route error panel ("This section ran into an unexpected error"). Cause: `app/Shell.tsx:37-39` and `:273` (`LazySidebarSyncBadge` in `<Suspense>` at `:265-291`), `:41-43` and `:458-465` (`LazyUpdateDeferralHost`, `Suspense fallback={null}`), and `features/today/TodayPage.tsx:22-24,189-198`: none of them has an error boundary or a `.catch` on the dynamic import, and a rejected `React.lazy` throws during render. The only boundary in `Shell` is `<ErrorBoundary area="route">` around the outlet (`:433-435`), so the sidebar badge failure reaches the root. Before the fix the badge was eager and could not fail. A stale or evicted chunk after a deploy is exactly when this happens. Check 1 says a failed badge chunk must not break the sidebar. Fix: wrap each lazy badge and the deferral host in a small boundary with an inert fallback, or end the loader with `.catch(() => ({ default: () => null }))` (logging `log('warn', ...)`), and add a test that rejects the dynamic import and asserts the sidebar and Today page still render. `LazyUpdateDeferralHost` is mounted when an update waits or any deferral probe is registered; I could not make it mount in the probe, so its failure behaviour is from code reading only, same missing boundary.
8. **MINOR: layout shift on mobile Today when the badge loads.** At lg and up there is no shift: sidebar nav boxes are identical before and after the chunk resolves (primary `12,136,215x236`, secondary `12,397,215x284`), nothing is announced (live regions empty, fallback is `aria-hidden`), and the badge appears with no console errors. At 390x844 the Today header reflows: the fallback (`TodayPage.tsx:189-196`) reserves `min-w-[44px]`, but the real compact badge is 118x44 ("Sync status: Local only"). Measured: heading width 162 -> 88, "Customize" `190,16` -> `116,12`, content below (Quick actions) `y` 92 -> 85, a 7 px jump. Fix: reserve the real pill size (`min-w-[118px]` or the same pill markup with an empty label) or hide the label text in the compact variant, so `Quick actions` keeps its position.
9. **NIT: phones download the desktop sidebar badge chunks.** The hidden desktop sidebar still mounts `LazySidebarSyncBadge`, so at 390 px the browser also fetches `SidebarSyncBadge-*.js` (my abort probe saw the request) next to `TodaySyncBadge-*.js`. Small, off the initial-route budget, but the sidebar could skip rendering below `lg`.
10. **NIT: "no throw on register failure" is caught only by vitest's unhandled-rejection exit code**, not by an assertion (see issue 2 mutation). Add `expect(...).resolves`-style or an `unhandledrejection` assertion if the rule matters.
11. **NIT: the attention-code contract test lists the six constants by hand** (`Shell.test.tsx:741-746`) and `classifySyncAttentionMessage` is exported from `features/settings/index.ts:51` only for that test. A seventh `STATUS_COPY` entry would not be caught. Iterating `Object.values(STATUS_COPY)` and asserting none returns `'other'` closes it; the typed-code follow-up is the real fix.

### Other findings

- Listener leaks in `UpdateDeferralHost.tsx`: none found. The mount ref and the probe cleanups report `settled: false` on unmount; the logic matches the old `Shell` behaviour (pending loader defers, rejected loader logs `deferral.loadFailed` and settles, polite announcement once, toast dismissed while deferred). `Shell.tsx:361-369` keeps `setUpdateDeferred(true)` synchronously on first update arrival while the host chunk loads.
- Coverage: not run. New branches in `features/settings` and `features/account` all have tests (`authGuard` through `account.test.tsx`, CSV and share branches above, diagnostics via `settings-screens.test.tsx`), so I see no risk to the 80% line thresholds; the gate still enforces them.
- `features/today/TodayPage.tsx` and `TodaySyncBadge.tsx` are outside B8's usual paths; covered by coordinator message `msg_cda522187efa` (author's note).
- Probe scripts live in /tmp (`rr1-probe/`), not in the repo.
