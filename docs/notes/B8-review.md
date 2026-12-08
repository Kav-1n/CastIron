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

---

## Re-review 2

VERDICT: FIX NEEDED

Reviewed `Kav1n/b8-settings` fix round 2 (`76c311e`, code at `bdcdda8`) merged into this branch (`b2ffc07`, clean merge). Open: **0 blockers, 1 major (13), 1 minor (14), 2 nits (10 still open, 15)**. Issue 8 is partly fixed (its remaining part is tracked in 13). Issues 7, 9, 11 and 12 are fixed. The major is new: the Today heading is cut off on a 390 px phone because of the badge row. It is not in the earlier rounds' checks, so it is not a regression of fix round 2, but fix round 2's measurements (`h1` width 87.95 px) recorded it without noticing.

### Checks run (no full CI, no coverage, no queue)

| Check | Result |
| --- | --- |
| `prettier --check` on the 12 fix-round-2 files | PASS (exit 0) |
| `npm run lint:changed` (75 files) | exit 0 |
| `npm run typecheck` | exit 0 |
| Vitest, `app`, `features/settings`, `features/account`, `features/today`, `lib`, `sync` (2 workers, nice) | 39 files, **398/398 passed** (author: same) |
| `npm run build` + `check:bundle` | exit 0, **186.84 KB** gzip (author: same) |
| E2E desktop-chromium, one spec per run, `--workers=1` | shell 19/19, account-flows 6/6, settings-general 3/3, about-diagnostics 3/3, data-portability 2/2, sync 4 passed + 1 skipped |
| E2E iphone-webkit, `nice -n 10`, `--workers=1` | shell 19/19, first run, no retries |
| `git merge-tree --write-tree Kav1n/feat-fitness-nutrition-app HEAD` | clean (tree `1dbc4b93`), no conflict |
| Merge resolution (`4681b1c`) | `git diff Kav1n/feat-fitness-nutrition-app HEAD` touches only B8 files plus docs that integration added after `01b61ac`. `vitest.config.ts` has the B7b `features/progress`, B8 `features/settings` and `features/account` lines. `vite.config.ts` differs from integration only by the `__APP_VERSION__` and `__BUILD_HASH__` defines. No B7b, P1 or B6b-2 behaviour dropped that I could find. |

### Bundle (gzip, `check:bundle`, my own build of `b2ffc07`)

| Item | Value |
| --- | --- |
| Total | **186.84 KB** (raw 539.05 KB) |
| Integration `01b61ac` (coordinator's number) | 185.01 KB |
| Change | **+1.83 KB** (author: +1.83) |
| Cap (`01b61ac` + 3.50 KB) | 188.51 KB, so **1.67 KB under** |
| Headroom under 200 KB | 13.16 KB |
| Preload lists | 0.08 KB (`routes-CQrCW9ZR.js`) |
| Not in the initial-route list | `SidebarSyncBadge`, `SyncBadge`, `SyncBadgePopover`, `TodaySyncBadge`, `UpdateDeferralHost`, `updateDeferral`. All six exist in `dist/assets`; none of them is listed. |
| Still in the list | `Shell` 5.23, `commands` 7.47, `training` 0.92, `hosts` 0.62, `pwa` 2.63, `log` 0.82 |

My number equals the author's to the hundredth, and the coordinator's baseline plus the author's delta gives the same total, so I did not rebuild a baseline. The `training-*.js` chunk (follow-up 1 in the author's note) is still on the initial route.

### Status of issues 7 to 12

7. **Lazy-chunk failures (major): FIXED.**
   - Code: `app/Shell.tsx:42-49` (`SidebarSyncBadgeFallback`), `:51-62` (`InertBoundary`), `:64-87` (`UpdateDeferralFallback`), `:104-139` (`.catch` in both builders, one `lazy_chunk_failed` warn per chunk via module flags), `:382-403` (sidebar boundary and Suspense), `:476-485` and `:577-593` (host). `features/today/TodayPage.tsx:37-47`, `:49-59`, `:67-81`, `:243-259` (same pattern, area `today`).
   - Probe (own server on the production build, Chromium, `serviceWorkers: 'block'`, route-abort of one chunk per run), 1440x900 and 390x844:

     | Aborted chunk | Navigation | Today `h1` | "Something went wrong" | Reserved box | Toast / live text | Diagnostics ring |
     | --- | --- | --- | --- | --- | --- | --- |
     | `SidebarSyncBadge` at 1440 | sidebar visible | yes | 0 | sidebar placeholder 215x44 | none | `app.lazy_chunk_failed {chunk: SidebarSyncBadge}` once |
     | `SyncBadge` at 1440 | sidebar visible | yes | 0 | sidebar placeholder 215x44 | none | sidebar once, today once |
     | `TodaySyncBadge` at 1440 | sidebar visible | yes | 0 | real sidebar badge 215x44 | none | `today.lazy_chunk_failed` once |
     | `SidebarSyncBadge` at 390 | tab bar visible | yes | 0 | request never made (issue 9); Today badge 118x44 | none | none for sidebar |
     | `SyncBadge` at 390 | tab bar visible | yes | 0 | Today placeholder 118x44 | none | `today.lazy_chunk_failed` once |
     | `TodaySyncBadge` at 390 | tab bar visible | yes | 0 | Today placeholder 118x44 | none | `today.lazy_chunk_failed` once |

     No `pageerror` in any run. Logs were read from the IndexedDB `diagnostics` store (the only `pwa.register.failed` warn in each run comes from `serviceWorkers: 'block'`, expected).
   - The host chunk cannot mount in a probe without a waiting update, so its evidence is the unit test (`Shell.test.tsx:766`, "survives rejected SidebarSyncBadge and UpdateDeferralHost imports, logs warn once each, and releases deferral so Update ready toast shows") plus mutation M4 below.
   - Mutations (each restored; `git status` clean after the runs), vitest on the matching test file:

     | Mutation | Result |
     | --- | --- |
     | M1 sidebar `.catch` throws instead of returning the fallback | 15/15 pass (the boundary still catches the rejection) |
     | M3 `InertBoundary` always renders children | 15/15 pass (the `.catch` still handles the import failure) |
     | **C1 = M1 + M3** | **1 failed**, 14 passed |
     | M2 host `.catch` throws | 15/15 pass (boundary fallback is the same `UpdateDeferralFallback`) |
     | **C3 = M2 + M3** | **1 failed** |
     | **M4 remove `setUpdateDeferred(false)` in `UpdateDeferralFallback`** | **1 failed** (`expected true to be false`) |
     | M5 remove `updateDeferralHostFailed = true` | 15/15 pass (nothing pins that flag, see nit in 14) |
     | M6 Today `.catch` throws | 6/6 pass (boundary covers it) |
     | M7 Today boundary renders children | 6/6 pass (`.catch` covers it) |
     | **C2 = M6 + M7** | **1 failed** |

     So the pair of guards is pinned, and each guard alone is redundant for an import failure. The boundary exists for render-time errors, and no test throws at render time (see 14).
   - The boundaries wrap only the lazy badge or host and their Suspense. An error inside is **not logged** (see 14).

8. **Phone Today header shift (minor): PARTLY FIXED.**
   - Signed-out (Local only) state: fixed. iphone-webkit at 390x844, `TodaySyncBadge` held with `page.route`, then released: heading `{x16, y17.5, w87.95, h33}`, Customize `{x115.95, y12, w131.92, h44}`, Quick actions `{x16, y85, w358, h160}`, identical before and after (0.00 px on every field). The new test `e2e/shell.spec.ts:544` passes on desktop-chromium and iphone-webkit.
   - The test does fail when the fallback is narrowed. I did not rebuild `dist` (a rebuild would race the E2E runs); I emulated the narrowing at run time on the production build: with the held fallback forced to 44 px wide, releasing the chunk moves Customize by **-74.1 px** and the heading by -74.1 px, far beyond the test's 1 px tolerance on `x` and `width`. This is an emulation, not a source mutation.
   - Other states: the badge width depends on the label, and the header is `justify-between` with a `shrink-0` group on the right, so any label other than "Local only" moves Customize and resizes the heading. I could not sign in through a fixture here, so I swapped the label text in the loaded badge at 390 px (DOM edit, an approximation of the real badge): Synced +19 px, Sign in to sync -31.6 px, Retrying sync -24.8 px, Sync needs attention -75.7 px, Update required -43 px on Customize's `x`. This is the main part of issue 13.

9. **Phones download the desktop sidebar badge chunk (nit): FIXED.**
   - `app/useIsDesktop.ts` (`useSyncExternalStore`, `matchMedia('(min-width: 1024px)')`, unsubscribes on cleanup) is shared: `SettingsHost.tsx:8,56` and `Shell.tsx:40,306` use it. `DesktopSidebar` renders the lazy badge only when `isDesktop`.
   - Probe: at 390 px, load to idle requests `TodaySyncBadge` and `SyncBadge` only, **no `SidebarSyncBadge`**. At 1440 px `SidebarSyncBadge` and `SyncBadge` are requested and the sidebar badge renders ("Sync status", one button in the sidebar). `/settings` at 390 shows the section list; at 1440 the split pane with the first section ("Units & Display", "Measurement units", "Calendar", "On this device", "Related"). Unchanged.
   - Test: `Shell.test.tsx:652` (the author's note names it differently).

10. **No-throw assertion on register failure (nit): NOT FIXED (assertion added but it does not catch the regression).**
    - `app/pwa.test.ts:84-113` now has `expect(() => registerServiceWorker()).not.toThrow()`, the log check, and an `unhandled` list fed by `process.on('unhandledRejection')` and `window` `unhandledrejection`, asserted empty.
    - Mutation: re-throw in the `.catch` of `registerServiceWorker` (`pwa.ts` after the `register.failed` log). Result: **12/12 tests pass**; vitest exits 1 only through its own "Unhandled Rejection: Error: nope" report. The new `expect(unhandled).toEqual([])` runs before Node emits the rejection event, so it never sees it. Same outcome as in re-review 1, so the added code does nothing.
    - Fix: `await new Promise((r) => setTimeout(r, 0))` (or `vi.waitFor` on `unhandled.length`) before asserting, then re-run the mutation. Dropping the log fails the log check (M9: 1 failed), as before.
    - The note's description of the test (`await expect(Promise.resolve().then(...)).resolves.toBeUndefined()`, "flushed microtasks twice") does not match the file; the file has `await expect(Promise.resolve()).resolves.toBeUndefined()`, which asserts nothing.

11. **Attention-code contract test (nit): FIXED, with the test-only export kept for a stated reason.**
    - `app/Shell.test.tsx:837`, "classifies every sync/engine STATUS_COPY and attention errorCopy entry without falling back to other", iterates `Object.values(STATUS_COPY)` (imported from `@/sync/engine`, `:17`) and three `errorCopy` wire codes. A seventh `STATUS_COPY` entry is now checked automatically. `errorCopy` is a function, not a map, so the three-code list is acceptable.
    - `features/settings/index.ts:51` still exports the async `classifySyncAttentionMessage` wrapper, used only by this test. The note gives the reason (the feature-layer lint rule bans `features/` importing `@/sync/engine`, and `STATUS_COPY` is not in `sync/index.ts`). Kept export with a reason: nit at most, accepted.

12. **About page licence line (addition): FIXED.**
    - `features/settings/about/AboutPage.tsx:~70-88`: card "Software licence" with `SETTINGS_COPY.aboutCastironLicense` and a link "Read the licence". It sits directly above "Legal & technical", which holds "Data sources & licences" (probe: link at y 1031, "Data sources" row at y 1139 at 390 px; 792 and 900 at 1440 px).
    - Probe: `href` `https://www.gnu.org/licenses/agpl-3.0.html`, `target="_blank"`, `rel="noopener noreferrer"`. Link box **116.3x44 px** at both 390 and 1440 (at least 44x44). Page text still contains the Open Food Facts (ODbL) and USDA (public domain) lines (the diff only adds the card).
    - axe (wcag2a, wcag2aa, wcag21a, wcag21aa, wcag22aa, best-practice) on `/about` at 390 and 1440: **0 violations**; `about-diagnostics` E2E also passes.
    - Text is in `features/settings/copy.ts` (title, licence line, label, href); test at `settings-screens.test.tsx` (~388-396: text, href, target, rel). The three strings are listed under "Copy for content.md" in the note (the href is shown next to the label).

### New issues (most severe first)

13. **MAJOR: the Today heading is cut off on a 390 px phone, and its width and the Customize position depend on the sync label.**
    - The header (`TodayPage.tsx:~243-259`) is `flex justify-between gap-3`: `h1` (`min-w-0 truncate`) on the left, a `shrink-0` group (Customize button + the always-visible phone badge) on the right. At 390 px the group takes 132 + 8 + 118 px, leaving the `h1` **88 px** of the 216 px that "Today · Tue, Dec 8" needs. Rendered text: "Toda…" (screenshot at `.shots/rr2-probe/today-390-local.png`, local only, not committed). The author's fix-round-2 table records `h1` width 87.95 px without noting that this is a truncated title. On the integration branch (no badge) the group is only Customize, so the heading has about 214 px.
    - With the real labels the heading is worse (DOM label swap at 390 px, heading width): Synced 107 px, Update required 45 px, Sign in to sync 56 px, Retrying sync 63 px, **Sync needs attention 12 px (heading effectively gone)**. At 360 px: Local only 58 px, Sync needs attention **0 px**. At 430 px: 128 px with Local only.
    - The e2e test passes because it only asserts that the heading box does not move and that the heading is "visible" (a 12 px box is visible).
    - Customize also shifts by 19 to 76 px when the label changes (see issue 8), which is the layout-shift problem again for signed-in users after the first sync status change.
    - Fix options (author's choice): make the phone badge an icon-only 44x44 control with the label in the accessible name, or move the badge to its own row or into the status area below the header, or use a shorter heading ("Tue, Dec 8") with the label in `aria-label`. Add a test at 390 and 360 px that asserts the `h1` is not truncated (`scrollWidth <= clientWidth`) in at least two labels.
    - Why major: the primary screen on the primary phone viewport (AGENTS.md: 390x844) shows a clipped title, and the state that matters most to a user (sync needs attention) removes it.

14. **MINOR: the lazy boundaries swallow render errors without logging them, and render-time failures are untested.**
    - Both `InertBoundary` (`Shell.tsx:51-62`) and `InertBadgeBoundary` (`TodayPage.tsx:49-59`) implement only `getDerivedStateFromError`, with no `componentDidCatch` and no `log()` call. If the loaded `SidebarSyncBadge`, `TodaySyncBadge` or `UpdateDeferralHost` throws while rendering, the user sees the placeholder and diagnostics see nothing (the ring only gets the import-failure warn from the `.catch`). The dispatch asked that an error inside the boundary be logged.
    - No test throws at render time: M3 and M7 pass (see issue 7 table). Add `componentDidCatch(error)` that calls `log('warn', area, 'lazy_render_failed', { chunk, error: errorCode(error) })`, and one unit test per boundary with a component that throws.
    - Nit inside this issue: M5 (removing `updateDeferralHostFailed = true`) is undetected, so the "do not re-defer after a failed host chunk" branch is unpinned. A second update after a host-chunk failure should be asserted not to set the deferral.

15. **NIT: desktop widths still fetch the phone Today badge chunk.** At 1440 px the probe saw `TodaySyncBadge-*.js` requested (the wrapper is `lg:hidden`, but `LazyTodaySyncBadge` is still mounted). It is about a 0.2 KB chunk and its content is hidden, but issue 9's fix (`useIsDesktop`) could be applied here as well: render the phone badge only when `!isDesktop`.

### Other findings

- Listener leaks: none. `useIsDesktop` removes its `change` listener on cleanup; `Shell` and `SettingsHost` each hold one subscription to the same query, which is fine. No layout shift at lg: the sidebar placeholder is 215x44, equal to the loaded badge.
- Coverage thresholds for `features/settings` and `features/account`: not run (no coverage runs allowed). The new branches in this round are the About card (tested) and nothing else in those folders; I see no risk to the 80% lines.
- Author's note, test names: item 9 and item 10 test names/descriptions do not match the files (see issue 10 and 9). The note's `Shell.test.tsx` 15/15 and `TodayPage.test.tsx` 6/6 match my run.
- `e2e/support/sync-harness.ts` and `sync/testing/e2eSync.ts` are deleted by B8's `752993f`; integration still has them. `merge-tree` is clean and nothing on this branch imports them. Mentioned so the coordinator knows B8 removes them when it merges.
- Probe scripts live in `.shots/rr2-probe/` (ignored, not in the repo); mutation runs and logs are in `/tmp/rr2-*`.

---

## Re-review 3

VERDICT: PASS (0 blockers, 0 major, 0 minor, 0 new issues; 2 observations below, neither blocks the merge)

Reviewed `Kav1n/b8-settings` fix round 3 (`4ac8ae8`, code at `7d1aabd`) merged into this branch (`f3619dc`), then integration `1b468e3` with HV-2 (`1ad27a2`) merged on top (`c0b8ff6`). Both merges were clean and `package-lock.json` did not change. Issues 13 (major), 14 (minor), 10 and 15 (nits) are **fixed**. Issues 7, 9, 11 and 12 stayed fixed.

### Checks run (no full CI, no coverage, no queue)

| Check | Result |
| --- | --- |
| `prettier --check` on the fix-round-3 files | PASS (exit 0) |
| `npm run lint:changed` (76 files) | exit 0 |
| `npm run typecheck` | exit 0 |
| Vitest, `app`, `features/settings`, `features/account`, `features/today`, `features/training`, `lib`, `sync` (2 workers, nice) | 52 files, **545/545 passed**, exit 0 (includes HV-2 `hv2-integration.test.tsx`) |
| `npm run build` + `check:bundle` | exit 0, **186.97 KB** gzip (author: same) |
| E2E desktop-chromium, one spec per run, `--workers=1` | shell 20/20, nutrition-today 3/3, smoke 9/9, settings-general 3/3, training-rest-estimate 3/3 (HV-2 merge check) |
| E2E iphone-webkit, `nice -n 10`, `--workers=1` | shell 20/20, nutrition-today 3/3, first run, no retries, no timeouts |
| Merge | both merges clean, tree clean after the mutation runs |

### Bundle (gzip, `check:bundle`, my own build of `c0b8ff6`)

| Item | Value |
| --- | --- |
| Total | **186.97 KB** (raw 539.36 KB) |
| Integration `01b61ac` (coordinator's number) | 185.01 KB |
| Change | **+1.96 KB** (author: same; HV-2 adds +0.00) |
| Cap (`01b61ac` + 3.50 KB) | 188.51 KB, so **1.54 KB under** |
| Headroom under 200 KB | 13.03 KB |
| Preload lists | 0.08 KB (`routes-DL9aG130.js`) |
| Not in the initial-route list | `SidebarSyncBadge`, `SyncBadge`, `SyncBadgePopover`, `TodaySyncBadge`, `UpdateDeferralHost`. All exist in `dist/assets`; `grep -iE "SyncBadge|Deferral"` on the `check:bundle` output prints nothing. |

### Status of issues 13, 14, 10, 15

13. **Today header at phone widths (major): FIXED.**
   - Code: the header is `flex flex-col gap-2 lg:flex-row`, so the `h1` has its own row. The second row holds the badge on the left (`!isDesktop` only) and Customize with `ml-auto`. `TodaySyncBadge` is icon-only: `h-11 w-11 ... [&>span]:hidden`. `SyncBadge` keeps `aria-label="Sync status: <label>"` and `aria-expanded`.
   - Probe (own server on the production build, Chromium, signed out, `.shots/rr3-p13.mjs out`; long date "Wed, Sep 30" faked with `page.clock`):

     | Viewport | `h1` text | `h1` width | Fits (no clip) | Badge (name, size) | Customize (x, y, w x h) | Badges in DOM | h-scroll | Header height |
     | --- | --- | --- | --- | --- | --- | --- | --- | --- |
     | 390x844 (and long date) | Today · Tue, Dec 8 | 358 | yes | Sync status: Local only, 44x44 | 242.1, 53, 131.9x44 | 1 | no | 110 |
     | 360x780 (and long date) | same | 328 | yes | 44x44 | 212.1, 53, 131.9x44 | 1 | no | 110 |
     | 430x932 (and long date) | same | 398 | yes | 44x44 | 282.1, 53 | 1 | no | 110 |
     | 1023x800 | same | 991 | yes | 44x44 | 875.1, 53 | 1 | no | 110 |
     | 1024x800 | Today · Tuesday, December 8 | 441.2 | yes | sidebar badge 215x44 with text | 868.1, 20 | 1 | no | 81 |
     | 1440x900 | same | 441.2 | yes | sidebar badge 215x44 | 1284.1, 20 | 1 | no | 81 |

     - Resize sequence 1024, 1023, 1024, 1023, 800, 1100: exactly **1 visible badge and 1 badge in the DOM at every step**, no duplicate at the breakpoint edge.
   - Signed-in states (`.shots/rr3-p13s.mjs`, sign-up once, then `page.route('**/api/sync/**')` scenarios at 390 and 360). The states I reached live were **Syncing (1)…**, **Offline · 1 saved** and **Sign in to sync** (the other scenarios stayed in whichever state was reached first; I did not reach Synced, Update required or Sync needs attention live, so those are argued below, not measured). For every scenario and both widths: `textFits` true, `h1` 358 / 328 px, badge 44x44 with no visible text, exactly one badge, **Customize `dCustX = 0`, `dCustY = 0`** against the initial state.
   - Why the other labels cannot move Customize: the label `span` is `hidden` and the badge is a fixed 44 px square, so no label length reaches the layout. The three measured labels have different lengths and gave 0 px each.
   - Keyboard and pointer (`.shots/rr3-p13.mjs keyboard`, 390 and 360): Enter on the focused badge opens the dialog (`aria-expanded="true"`, focus inside the dialog, dialog box 266x82 at x=29, y=122, fully inside the viewport); Escape returns focus to the badge; a pointer click opens it and Escape returns focus to the badge. Accessible name is `Sync status: <label>`. Screenshots: `.shots/B8-review/today-{360,390,430,1023,1024,1440}-localonly.png`, `today-{360,390,430}-longdate.png`, `popover-{360,390}.png`.
   - Chunk fetch (`.shots/rr3-net.mjs`): at 1440 and 1024 only `SidebarSyncBadge` and `SyncBadge` are requested; at 1023 and 390 only `TodaySyncBadge` and `SyncBadge`.
   - Two-row phone header: 110 px tall, so quick actions sit one row lower than before. That is the cost of the fix and it is acceptable.

14. **Render-time failure logging (minor): FIXED.** `Shell.tsx:64-68` (`InertBoundary.componentDidCatch`, area `app`) and `TodayPage.tsx:55-59` (`InertBadgeBoundary.componentDidCatch`, area `today`) log `lazy_render_failed` as a warn with `{chunk, error: errorCode(error)}` only. The new tests throw at render time (canary text in the error message) and assert fallback, Shell/Today still up, the warn entry and no canary in the serialized logs. Mutations, each restored (`git status` clean afterwards), vitest on the matching file:

   | Mutation | Result |
   | --- | --- |
   | Remove the `log(...)` call in `InertBoundary.componentDidCatch` | `Shell.test.tsx`: 1 failed, 15 passed, `AssertionError: expected [] to deeply equal [ ObjectContaining{…} ]` |
   | Remove the `log(...)` call in `InertBadgeBoundary.componentDidCatch` | `TodayPage.test.tsx`: 1 failed, 6 passed, same assertion |

10. **`pwa.test.ts` unhandled-rejection assertion (nit): FIXED.** Re-throw after the `register.failed` log in `pwa.ts` `.catch`: `pwa.test.ts` 1 failed, 11 passed, `AssertionError: expected [ Error: nope ] to deeply equal []` at `expect(unhandled)`.

15. **One shared desktop hook (nit): FIXED.** `lib/useIsDesktop.ts` is the only home of `DESKTOP_MEDIA_QUERY`; `Shell.tsx`, `SettingsHost.tsx` and `TodayPage.tsx` import it, `app/useIsDesktop.ts` is gone, and `lib/useIsDesktop.test.ts` covers it. No Chromium request for the phone badge chunk at 1024/1440.

### New issues

None.

### Other findings (not issues)

- The new `setTimeout(0)` wait in `pwa.test.ts` is redundant: with it removed and the re-throw mutation applied, the test fails with the same assertion, because the preceding `waitFor` already crosses a macrotask turn. It is harmless and documents intent. Nit-level, no action needed.
- The phone badge now shows only an icon, so a sighted user sees the sync state through icon and tone and reads the text by opening the popover. The accessible name has the full text. It matches the issue 13 fix I asked for; consider a text label in the popover trigger only if users miss it (design, not a defect).
- Other copies of `(min-width: 1024px)` matchMedia exist outside B8 (`nutrition/useMediaQuery.ts`, `progress/overview/CalendarCard.tsx`, `training/{exercises,history,routines}`, `ui/Toast.tsx`). They are not B8 code and are out of scope; a follow-up could point them at `lib/useIsDesktop`.
- Scratch files: probes in `.shots/rr3-*.mjs` (gitignored) and `/tmp/rr3-*`.
