# B16-SYNC review (`Kav1n/b16-sync`, `2d593ca`)

- **Verdict:** **PASS WITH NITS**
- **Counts:** `0 blocking, 0 major, 1 minor, 2 nit`
- **Reviewed commit:** `2d593ca22de430469fafa21df81b6364ddd53943` on `origin/Kav1n/b16-sync` (base `8a02a8b99b5a2ee0141f72d3593e9cbf3d52b22b` / `refs/coord/batch15b`, 14 files changed, `+496/-54`).
- **Scope check:** `git diff --stat 8a02a8b HEAD` matches the note's "Files changed" list 14/14 with zero extra files.

---

## Findings

| # | Severity | Location | Finding & Suggested Fix |
|---|---|---|---|
| 1 | **Minor** | `apps/web/src/sync/engine.ts:202, 228` (callers `:281, :290, :320, :332, :453, :461, :472`) | **Post-await timer schedulers outside `run()`'s catch lack an `active()` guard.** Nit 2 guards `scheduleRetry()` at `engine.ts:536` (`if (active()) scheduleRetry();`), which fixes the thrown-run case. However, `scheduleRetry()` (`:202`) and `scheduleContinue()` (`:228`) themselves do not check `if (!active()) return;`, so if `stop()` races while `fail()` (`:280, :289, :319, :331`) or `runOnce()` (`:446, :452, :460, :471`) is awaiting `publish()`/`db.outbox.count()`/`getFlag()`, an orphaned timer can still be scheduled (pre-existing on `8a02a8b`). When it fires, `run()`'s `if (!active()) return` (`:507`) makes it a no-op, so no network request escapes. **Why it matters:** Guarding inside `scheduleRetry()` and `scheduleContinue()` closes the entire class of post-`stop()` lingering timers in two lines instead of per call site. **Suggested fix:** Add `if (!active()) return;` at the top of `scheduleRetry()` (`:202`) and `scheduleContinue()` (`:228`). |
| 2 | **Nit** | `apps/web/src/lib/caughtErrors.ts:32-35` | **Dev-mode component stack is dropped in `onCaughtError`.** In production, `console.error(error)` matches React 19's `defaultOnCaughtError(error)` (`node_modules/react-dom/cjs/react-dom-client.production.js:6185-6187`) identically. In development (`vite dev`), React's default logs the component/boundary hint, whereas `onCaughtError` ignores `errorInfo.componentStack`. **Why it matters:** Minor loss of console context when debugging non-chunk boundary crashes during local dev. **Suggested fix:** Optionally log `errorInfo.componentStack` when `import.meta.env.DEV` is true while keeping production `console.error(error)`. |
| 3 | **Nit** | `apps/web/src/features/account/AccountPage.states.test.tsx` | **No explicit unit assertion for `removeData: true` leaving `castiron.signOutIntent` unset.** Verified by inspection at `ManageFlows.tsx:850-856` (`markSignOutIntent()` is strictly inside the `else` branch) and `/account` clears the mark on `noAccount`, so runtime behaviour is sound. **Suggested fix:** Optional short unit test verifying a remove-all sign-out sets no mark in `sessionStorage`. |

---

## Detailed answers (items 2a–2f)

### 2a. Nit 1 — Backoff cap, reset on success, and perpetual pending Merge (`apps/web/src/sync/engine.ts`)
- **Is backoff capped?** Yes. `backoffDelay(attempt, random)` (`engine.ts:144-147`) computes `Math.min(BACKOFF_BASE_MS * 2 ** Math.min(attempt, 30), BACKOFF_MAX_MS)` with `BACKOFF_BASE_MS = 2000` (`:49`), `BACKOFF_MAX_MS = 5 * 60 * 1000` (`:50`), and `JITTER = 0.2` (`:51`), capping delays at `5 min ± 20%` (`240_000..360_000 ms`) without overflow.
- **Does a successful run still reset `attempt` to 0 and clear the retry?** Yes:
  - Drained runs with `firstSyncPending === false`: `engine.ts:475-476` runs `attempt = 0; clearRetry();` right after the `firstSyncPending` check (`:465-474`) and before publishing `needsAttention` (`tooLarge`/`clock`) or `upToDate`.
  - Round-capped continuation runs (`rounds > 0`): `engine.ts:458-459` still resets `attempt = 0; clearRetry();`.
- **Can a Merge that never stops being pending leave the engine retrying forever, and was that already so on `8a02a8b`?** Yes: if something keeps re-setting `STATE.firstSyncPending = true` during every run, `engine.ts:465-474` retries indefinitely — now backing off exponentially up to `5 min ± 20%`. That infinite-retry behaviour was already present on `8a02a8b`, where it was worse because `attempt = 0` ran *before* the check, causing a flat `2 s ± 20%` loop forever.

### 2b. Nit 2 — Scheduling work after `stop()` (`apps/web/src/sync/engine.ts`)
- `run()` catch (`engine.ts:536`) now checks `if (active()) scheduleRetry();`, and `publishRetrying()` (`:551`) already checks `if (!active()) return;`.
- `resign()` (`:656-673`) synchronously sets `leader = false`, clears `debounceTimer`, `retryTimer`, `continueTimer`, `intervalTimer`, unsubscribes `dirty`, and removes DOM listeners. `quiesceRun()` (`:676-684`) aborts any in-flight transport pull/push (`pull` returns `{ ok: false, kind: 'aborted' }`, which `fail()` ignores at `:278`), and `leaving()`'s async `outbox.count().then(() => run('pushOnce'))` (`:599-602`) is a no-op because `run()` checks `if (!active()) return` (`:507`).
- **Remaining timer edge case (Finding #1):** `scheduleRetry()` (`:202`) and `scheduleContinue()` (`:228`) themselves do not check `active()`, so post-await calls in `fail()` (`:281, :290, :320, :332`) and `runOnce()` (`:453, :461, :472`) can still arm a timer if `stop()` runs during the preceding `await publish(...)`/`db.outbox.count()`/`getFlag()`. That timer is harmless when it fires (`run()` returns immediately at `:507`), but guarding inside `scheduleRetry()` and `scheduleContinue()` would prevent any lingering timer after `stop()`.

### 2c. `finishMerge` move (`apps/web/src/sync/engine.ts` → `apps/web/src/sync/merge.ts`)
- **Line-by-line comparison:**
  - Old `engine.ts:384-390` (`8a02a8b`): `dropLocalCheckIns({ db })` → `enqueueAllSynced({ withoutRecordSeq: true, now: now() }, db)` → `setFlag(db, STATE.firstSyncPending, false)` → `log('info', 'sync', 'merge.done', { dropped, queued, resync: true })`.
  - Old `merge.ts:46-49` (`8a02a8b`): `dropLocalCheckIns(deps)` → `enqueueAllSynced({ withoutRecordSeq: true, now: deps.now() }, deps.db)` → `setFlag(deps.db, STATE.firstSyncPending, false)` → `log('info', 'sync', 'merge.done', { dropped, queued })`.
  - New `merge.ts:54-63`: exact same write order (`dropLocalCheckIns` → `enqueueAllSynced` → `setFlag`), exact same log event/fields (`{ dropped, queued, ...details }`), with `completeMerge` (`merge.ts:46`) passing no `details` and `engine.ts:379` passing `{ resync: true }`. (Minor timing difference: `now()` is evaluated before `dropLocalCheckIns` instead of after — milliseconds difference, benign.)
- **Import cycle check:** No cycle. `merge.ts` imports `./pull.ts` and `./state.ts` (plus `../db/*` and `../lib/*`); neither `merge.ts`, `pull.ts`, nor `state.ts` imports `engine.ts`. `engine.ts:26` imports `{ completeMerge, finishMerge } from './merge.ts'`.

### 2d. m-4 — Sign-out intent paths (`ManageFlows.tsx`, `AccountFlowPage.tsx`, `AccountPage.tsx`, `signOutIntent.ts`)
- **Paths walked (unit tests in `AccountPage.states.test.tsx` + code trace):**
  1. **Chosen sign-out (keep data):** `SignOutFlow` (`ManageFlows.tsx:845-861`) calls `signOut({ removeData: false })`; only after `res.ok` does it call `markSignOutIntent()` (`:855`), toast, and navigate to `/account`, which displays the calm `"You're signed out"` copy (verified in `AccountPage.states.test.tsx:93-124`).
  2. **401 while sign-out flow is open:** Because opening `/account/signout` no longer sets the mark, a 401 leaving `signedIn: false` keeps `castiron.signOutIntent` null and `/account` shows `"Signed out — local data is safe"` + `"Sign in again"` (`AccountPage.states.test.tsx:166-200`).
  3. **Leaving sign-out flow without signing out:** Leaves no mark even when navigating directly away from account routes (e.g. to `/data`, `AccountPage.states.test.tsx:202-216`).
  4. **Remove-all sign-out:** `ManageFlows.tsx:850-856` runs `clearDeviceAfterWipe()` in the `if (removeData)` branch and skips `markSignOutIntent()`; `/account` also clears the mark when `noAccount` (`AccountPage.tsx:151-154`).
  5. **Signing in again (sign-in, sign-up, recover):** All three end with `identity.signedIn === true` while `AccountFlowPage` is mounted, triggering `AccountFlowPage.tsx:66-69` (`if (signedIn) clearSignOutIntent();`) (`AccountPage.states.test.tsx:218-241`).
- **Can the clear-on-signed-in effect remove a mark that should stay?** **No.** On `/account/signout`, `useAccountIdentity()` (`data.ts:68-73`) resolves to `signedIn: true` on open (clearing any stale mark before sign-out), and `signOut({ removeData: false })` commits `signedIn: false` to Dexie before returning `{ ok: true }` and before `markSignOutIntent()` executes. Thus `signedIn` transitions `true -> false` (never `false -> true`) after the mark is set, so `useEffect([signedIn])` never clears a fresh chosen-sign-out mark.
- **Cross-tab stale-mark path:** Old (present on `8a02a8b`, where `signOutIntent` already used per-tab `window.sessionStorage` and cleared only on `/account` or on leaving `/account/signout` signed in). Because `AccountFlowPage` now also clears the mark whenever any flow page sees `signedIn`, this path is strictly not worse.

### 2e. Q4-BUG-2 — Recovery-kit link box on `/account` (`AccountPage.tsx:463-473`)
- Independently measured on `2d593ca` (`desktop-chromium`, signed-out `/account`):
  - **`390×844` light:** `width = 230 px`, `height = 44 px` (`x: 29, y: 386.97`), horizontal overflow `0 px` (exact match to author's `after-boxes.json`).
  - **`320×568` light, 200% text:** `width = 238 px`, `height = 126 px` (`x: 41, y: 220.56`), horizontal overflow `0 px` (exact match to author's `after-boxes.json`).
- **Visual check:** The link text, colour, weight, and underline look identical; only its vertical hit target grew from `17 px` to `44 px` (adding ~27 px at the bottom of the signed-out card), and nothing else on `/account` shifts unexpectedly or breaks alignment.

### 2f. K72 — `onCaughtError` and `ChunkBoundary` audit (`caughtErrors.ts`, `quietLazy.ts`, `main.tsx`)
- **Every `ChunkBoundary` / `CHUNK_BOUNDARY_MARK` use audited:**
  - `CHUNK_BOUNDARY_MARK` is applied in **only one place**: the internal `ChunkBoundary` class inside `retryableLazy()` (`apps/web/src/lib/quietLazy.ts:180-203`).
  - Does `quietLazy.ts`'s `ChunkBoundary` ever show its own fallback without rethrowing? **No.** On any caught error, `ChunkBoundary` mounts `ErrorRelay` (`:200`), whose `componentDidMount` (`:164-167`) swaps `current = create()` and triggers `setState({ relay: true })`, throwing `RelayedChunkError(error)` (`:170`); `ChunkBoundary` catches that and unconditionally rethrows the original `error` (`:199`, `if (error && relayed) throw error;`) to the enclosing host error boundary (or uncaught root).
  - Note: `apps/web/src/features/progress/TodayCardEntry.tsx:55` defines a separate local `class ChunkBoundary` that *does* render `<ChunkError>` without rethrowing — it does **not** carry `CHUNK_BOUNDARY_MARK`, so `isMarkedChunkBoundary()` returns `false` and its errors are still logged normally.
- **Does `onCaughtError` match React's default for all other caught errors?**
  - **Production:** Yes — `node_modules/react-dom/cjs/react-dom-client.production.js:6185-6187` is literally `function defaultOnCaughtError(error) { console.error(error); }`, identical to `caughtErrors.ts:34`.
  - **Development:** React's default includes the component/boundary message (`react-dom-client.development.js:9756-9806`), whereas `caughtErrors.ts:34` ignores `errorInfo.componentStack` (Finding #2, Nit).
- **Does a render crash inside a loaded lazy card still log exactly once?** **Yes.** `ChunkBoundary` catches the render error (skipped by `onCaughtError`), relays it through `ErrorRelay` → `RelayedChunkError` (caught by `ChunkBoundary`, skipped by `onCaughtError`), and rethrows the original error to the host boundary, which is unmarked and logs it via `console.error(error)` **once**.

---

## Step 3: Break-and-revert tallies (`2d593ca`)

| Item | Reverted file(s) from `8a02a8b` | Broken run | Restored (`git diff` = 0 bytes) |
|---|---|---|---|
| **3a (Nit 1)** | `engine.ts` `runOnce` reset lines (`attempt = 0; clearRetry()`) | **1 failed / 0 passed** (`[2000, 2000]` vs `[2000, 4000]`, load `29.70`) | **1 passed / 0 failed** (`2.17s`, load `29.97`) |
| **3d (m-4)** | `ManageFlows.tsx`, `AccountFlowPage.tsx` | **3 failed / 7 passed** (`10.71s`, load `29.97`) | **10 passed / 0 failed** (`4.54s`, load `31.24`) |
| **3e (Q4-BUG-2)** | `AccountPage.tsx` (rebuilt, `reflow.spec.ts -g "Q4-BUG-2"`, `desktop-chromium`) | **1 failed / 0 passed** (`height = 17 < 44`, `1.4s`, load `26.90`) | **1 passed / 0 failed** (`3.9s`, load `26.00`) |
| **3f (K72)** | Throwaway `/today` probe aborting `NutritionCard-*.js` (`desktop-chromium`) | Base `main.tsx` (`8a02a8b`, load `22.82`): **2** `TypeError` console errors (+ 2 browser `ERR_INTERNET_DISCONNECTED`) | Fix `2d593ca` (load `21.87`): **1** `TypeError` console error (+ 2 browser `ERR_INTERNET_DISCONNECTED`); restored & rebuilt, probe deleted |

---

## Step 7: Pictures

- **Author captures** (`/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ch1-review/.shots/B16-SYNC/`, all 6 before/after PNGs inspected): every image matches the note — at `390×844` light and dark, the magenta target outline grows cleanly from `230×17` to `230×44` with no broken layout; at `320×568` with 200% text, the link changes from three narrow inline line boxes (`211×130`) to one clean `238×126` block with zero horizontal overflow.
- **Independent review captures** (`.shots/B16-SYNC-review/`):
  - `account-390-light.png` (`230×44`, overflow `0`)
  - `account-320-200text.png` (`238×126`, overflow `0`)
  - Both inspected and clean, matching the author's measurements pixel-for-pixel.

---

## Commands run (with 1-minute load average)

| Command | Load (1m) | Result |
|---|---:|---|
| `df -h /` | — | `20G` free (`69%` used, `>= 12 GB` threshold met) |
| `npm ci` | 27.17 | PASS (`688 packages`, `36s`) |
| `npm run build` (`2d593ca`) | 31.29 | PASS (`1.76s` + SW `68ms`, 339 precache entries) |
| `npx prettier --check <changed files>` | 18.90 | PASS (13 code files) |
| Added lines `> 120` chars (`git diff -U0 8a02a8b HEAD`) | — | 0 code lines (Markdown table rows in `docs/notes/B16-SYNC.md` only) |
| `npm run typecheck` | 21.55 | PASS |
| `LINT_BASE=8a02a8b npm run lint:changed` | 24.67 | PASS (0 errors/warnings) |
| `npm run check:bundle` | 22.61 | PASS (`556.20 KB` raw / `187.95 KB` gzip, `12.05 KB` headroom; `caughtErrors` chunk `0.17 KB` gzip) |
| `vitest run --maxWorkers=2 src/sync src/features/account src/lib/caughtErrors.test.tsx src/lib/quietLazy.test.tsx` | 20.61 | PASS (`24 files, 354/354 tests`, `72.44s`) |
| Break-and-revert 3a (`engine.test.ts -t "nit 1"`) | 29.70 / 29.97 | Broken: `1 failed`; Restored: `1/1 passed` |
| Break-and-revert 3d (`AccountPage.states.test.tsx`) | 29.97 / 31.24 | Broken: `3 failed, 7 passed`; Restored: `10/10 passed` |
| Break-and-revert 3e (`e2e/a11y/reflow.spec.ts -g "Q4-BUG-2"`, `desktop-chromium`) | 26.90 / 26.00 | Broken: `1 failed (17 px)`; Restored: `1/1 passed` |
| Break-and-revert 3f (K72 `/today` probe, `desktop-chromium`) | 21.87 / 22.82 | Fix: `1 TypeError`; Base `main.tsx`: `2 TypeError` |
| `e2e/account-flows.spec.ts` (`desktop-chromium`) | 21.57 | `7 passed, 0 failed, 0 skipped` (`59.7s`) |
| `e2e/a11y/reflow.spec.ts` (`desktop-chromium`) | 20.00 | `6 passed, 0 failed, 2 skipped` (`38.1s`) |
| `e2e/account-safety.spec.ts` (`desktop-chromium`) | 23.19 | `4 passed, 0 failed, 0 skipped` (`46.5s`) |
| `e2e/chunk-unload.spec.ts` (`desktop-chromium`) | 28.66 | `3 passed, 0 failed, 1 skipped` (`32.0s`) |
| `e2e/sync.spec.ts` (`desktop-chromium`) | 28.24 | `4 passed, 0 failed, 1 skipped` (`25.9s`) |
| `e2e/account-flows.spec.ts` (`iphone-webkit`) | 28.51 | `7 passed, 0 failed, 0 skipped` (`1.4m`) |
| `e2e/a11y/reflow.spec.ts` (`iphone-webkit`) | 30.29 | `6 passed, 0 failed, 2 skipped` (`1.1m`) |
