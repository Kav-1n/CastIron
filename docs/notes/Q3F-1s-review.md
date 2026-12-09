# Q3F-1s review — account and sync fixes from the Q3-1s audit

- **Reviewed branch / tip:** `Kav1n/q3f-1s-account` at `b66655eaba082f86c8e851141aaba4cbad6ff623` (5 commits on `762420f8a67763cae1aa3016d6ff329f517ed6bd`).
- **Review branch:** `Kav1n/q3f-1s-review` (code unchanged; only this note committed).
- **Author:** Claude Opus (`docs/notes/Q3F-1s.md`). **Reviewer:** Gemini 4 Neon.
- **Audit reference:** `docs/qa/Q3-1s.md` (items in scope: Q3-1s-1, -2, -3, -5 engine half, -6, -7, -8, -12, -13, -15, and withdrawal of -14; out of scope for this branch: Q3-1s-4, -5 UI half, -9, -10, -11 in `AccountPage.tsx`).

## Verdict

**FAIL** — **0 blocking, 1 major, 3 minor, 4 nit**

The three P1 fixes (Q3-1s-1 backlog continuation, Q3-1s-2 delete confirmation, Q3-1s-3 scrollable `AlertDialog`) and the remaining P2/P3 fixes are fundamentally solid, cleanly scoped, well-tested, and navigation-friendly. However, one major data-loss truthfulness bug remains inside the Q3-1s-6 sign-out remove-data dialog (it promises `"Everything else is backed up to your account."` whenever `pending === 0`, even when sync has failed or a Merge pull has not yet enqueued local records), alongside three minor issues in the dialog/E2E suite that are quick to fix in a short follow-up pass before merge.

---

## Scope verification

`git diff --name-status 762420f8a67763cae1aa3016d6ff329f517ed6bd...b66655eaba082f86c8e851141aaba4cbad6ff623` shows **15 files** — exact match with the task brief:

- Modified: `apps/web/src/sync/engine.ts`, `apps/web/src/sync/account.ts`, `apps/web/src/sync/account.test.ts`, `apps/web/src/sync/index.ts`, `apps/web/src/ui/Dialog.tsx`, `apps/web/src/ui/Banner.tsx`, `apps/web/src/features/account/flows/ManageFlows.tsx`, `apps/web/src/features/account/flows/PassphraseField.tsx`, `apps/web/src/features/account/account.test.tsx`, `e2e/account-flows.spec.ts`, `e2e/visual/q3-1s-signed-in.visual.ts`.
- Added: `apps/web/src/sync/engine.backlog.test.ts`, `apps/web/src/features/account/flows/ManageFlows.test.tsx`, `e2e/account-safety.spec.ts`, `docs/notes/Q3F-1s.md`.
- `apps/web/src/features/account/account.test.tsx` contains **only** the two coordinator-approved edits: line 646 (`'Confirmation phrase'` label) and lines 660, 668–669 (`checkAccountPassphrase` spy + clicking `'Delete permanently'` in the alertdialog).
- Confirmed **zero** edits to `AccountPage.tsx`, `AccountFlowPage.tsx`, `PageHeader.tsx`, `lib/quietLazy.ts`, `e2e/sync.spec.ts`, router, config, `e2e/support/**`, console guard, coordinator-owned docs, or `package.json`, and no temporary or log files committed.

---

## Findings

### Major (1)

1. **`SignOutFlow` remove-data dialog promises `"Everything else is backed up to your account."` whenever `pending === 0`, even when sync failed or a Merge pull has not yet enqueued local data**
   - **Location:** `apps/web/src/features/account/flows/ManageFlows.tsx:909-931` (interacting with `apps/web/src/sync/merge.ts:43-50`).
   - **Severity:** Major.
   - **Why it matters:** The dialog branches solely on `pending > 0`. When `pending === 0`, it unconditionally displays `"Everything else is backed up to your account."` regardless of `syncStatus.state`. Specifically:
     - After a Merge sign-in (`completeMerge`, `merge.ts:43-50`), local records are only enqueued *after* `pullAll` completes (`enqueueAllSynced` at line 47). While `pullAll` is in flight (`state === 'syncing'`) or if it fails (`state === 'offline' | 'retrying' | 'needsAttention' | 'signedOut'`), `db.outbox.count()` is still `0` even though none of this device's local workouts or food logs have been uploaded yet — yet the wipe dialog explicitly tells the user everything else is backed up right before `deleteDatabase()`.
     - Even outside Merge, showing `"Everything else is backed up to your account."` when `syncStatus.state` is `'offline'`, `'retrying'`, `'needsAttention'`, `'updateRequired'`, or `'signedOut'` contradicts the sync badge and misleads the user before an irreversible wipe.
   - **Suggested fix:** Gate `"Everything else is backed up to your account."` on `pending === 0 && syncStatus.state === 'upToDate'`. When `pending === 0` and `syncStatus.state !== 'upToDate'`, display a truthful notice (e.g. `"Sync hasn't finished yet — your latest changes may not be backed up."` or `"Last sync failed — check your connection before removing local data."`) and offer `"Sync now"` when online and not already syncing.

### Minor (3)

2. **`SignOutFlow` remove-data dialog gives no feedback inside the modal when `"Sync now"` fails or is disabled offline**
   - **Location:** `apps/web/src/features/account/flows/ManageFlows.tsx:909-926`.
   - **Severity:** Minor.
   - **Why it matters:** When `pending > 0` and the user clicks `"Sync now"` inside the dialog, `void syncNow()` runs; if sync fails (500 → `retrying`, 507 quota full → `needsAttention`, 401 → `signedOut`), the button briefly reads `"Syncing…"` and silently snaps back to `"Sync now"` with no explanation inside the modal (the background page is dimmed and inert, and `/account/signout` does not display sync error banners). When `syncStatus.state === 'offline'`, `"Sync now"` is disabled with no reason text inside the dialog.
   - **Suggested fix:** Below the `"Sync now"` button (or replacing it when offline), render a concise status line reflecting `syncStatus.state` (`offline`: `"You're offline — reconnect to sync before removing data."`; `retrying`: `"Couldn't reach the sync server. Try again in a moment."`; `needsAttention`: `syncStatus.message`).

3. **`e2e/account-safety.spec.ts` has a WebKit worker-load teardown flake in `openFlow` and applies 200% text *after* opening the Delete dialog (bypassing WebKit's `--text-*` scale)**
   - **Location:** `e2e/account-safety.spec.ts:44-49` and `e2e/account-safety.spec.ts:246-248`.
   - **Severity:** Minor.
   - **Why it matters:**
     - On our first `iphone-webkit` run (load 57.84), test 4 passed all assertions and failed in teardown `cspGuard` with `pageerror: Cannot load http: /localhost:4945/assets/crypto.worker-xINL4XMj.js due to access control checks.` (passed 4/4 on rerun at load 54.47). Back-to-back `page.goto('/account/...')` calls in `openFlow` only wait for `h1` visible, so navigating away aborts the booting engine's `crypto.worker` fetch on WebKit.
     - In test 4 (`lines 246-247`), `deleteDialogOpen(page, creds)` opens the Delete dialog at 100% text and then calls `setTextScale(page, 2)`. In WebKit, changing `documentElement.style.fontSize` while a dialog is already mounted updates `rem` padding but does not recompute `:root` `--text-base` / `--text-lg` CSS custom properties inside the open dialog (reproduced directly in our training AlertDialog capture: font size stayed 1× until set *before* open, where `h2` computed to `36px` and `scrollHeight` jumped from `164` to `669`). Consequently, test 4 on `iphone-webkit` was not actually asserting true 200% text height for the Delete dialog (the visual capture `q3-1s-signed-in.visual.ts:553-558` sets text scale *before* opening and did catch true 200% text).
   - **Suggested fix:** Wait for `await page.waitForLoadState('networkidle')` in `openFlow` (or navigate via SPA links), and call `setTextScale(page, 2)` *before* opening the Delete dialog.

4. **Delete confirm `"Delete permanently"` label overflows its red button borders at 320×568 with 200% text**
   - **Location:** `apps/web/src/features/account/flows/ManageFlows.tsx:766` (observed in `.shots/Q3F-1s/after/q3-1s-account-delete__text200-confirm-dark__320.png` and `.shots/Q3F-1s-review/q3-1s-account-delete__text200-confirm-dark__320.png`).
   - **Severity:** Minor.
   - **Why it matters:** At 320 px with 200% text, the 11-character word `"permanently"` inside the dialog footer's danger button is wider than the button's inner width (doubled `px-5` footer padding + doubled button horizontal padding), causing the first `'p'` and trailing `'y'` to spill outside the red button background on both sides. The button stays inside the viewport and passes the 44 px target check, so it is usable, but text spilling outside button chrome is a visible layout defect at a target WCAG 1.4.4 / 1.4.10 size.
   - **Suggested fix:** Shorten the button label slightly while keeping the action explicit (e.g. `"Delete account"`, matching `"Delete @user permanently?"` in the title), or allow `break-words` / tighter footer horizontal padding at narrow widths.

### Nit (4)

5. **`Banner` `break-words` splits common English words without hyphens (and lone punctuation) at 320 px / 200% text**
   - **Location:** `apps/web/src/ui/Banner.tsx:55` (observed in `.shots/Q3F-1s/after/q3-1s-account-delete__text200-dark__320.png` and `q3-1s-account-reset__text200-dark__320.png`).
   - **Severity:** Nit.
   - **Why it matters:** `break-words` fixes Q3-1s-15's right-edge text clipping without altering 100%-text layouts, which is acceptable for this branch. However, at 320 px / 200% text the side-by-side 40 px icon + 24 px gap leaves only ~80–123 px for the text column, producing `Perman`/`ent`, `username`/`,`, `encrypte`/`d`, and `immediat`/`ely`.
   - **Suggested fix:** In a UI-kit follow-up, stack the banner icon above the text at narrow widths (recovering ~64 px so most words fit unbroken) and/or add `hyphens-auto` (`apps/web/index.html:2` already sets `<html lang="en">`).

6. **`AlertDialog` `ModalOverlay` does not include safe-area insets**
   - **Location:** `apps/web/src/ui/Dialog.tsx:150`.
   - **Severity:** Nit.
   - **Why it matters:** Matches `ModalDialog` (`Dialog.tsx:57`) with `p-4` and `max-h-[90dvh]`. On iPhone portrait (844 px), `5dvh` (~42 px) clears the 34 px home indicator, though in standalone PWA mode it sits slightly under a 47–59 px top Dynamic Island inset; in landscape (390 px height), `5dvh` (~19.5 px) is marginally tighter than the 21 px landscape home indicator.
   - **Suggested fix:** Apply `pt-[max(1rem,var(--safe-top))] pb-[max(1rem,var(--safe-bottom))] pl-[max(1rem,var(--safe-left))] pr-[max(1rem,var(--safe-right))]` on `ModalOverlay` (for both `AlertDialog` and `ModalDialog`) in a UI-kit follow-up.

7. **`engine.ts`: local write during an in-flight capped run triggers an immediate `rerun` bypassing `CONTINUE_DELAY_MS`, and `stop()` during the 5 s pause lacks an explicit unit test**
   - **Location:** `apps/web/src/sync/engine.ts:491-507, 524-530` and `apps/web/src/sync/engine.backlog.test.ts`.
   - **Severity:** Nit.
   - **Why it matters:** If a local write's 2 s debounce fires *while* `runOnce` is still pushing rounds 1–5 (`running !== null`, `continueTimer === null`), `run('full')` sets `rerun = 'full'`; when `runOnce` finishes and schedules the 5 s pause, the `while` loop at line 498 immediately starts another full run (clearing `continueTimer` at line 373) without pausing 5 s. It is bounded (cannot loop without continuous writes, and 429 `Retry-After` still wins). Separately, `stop()` clearing `continueTimer` is verified by code inspection (`engine.ts:613, 699`), but `engine.backlog.test.ts` only tests `stop()` against the `offline` event, not during the 5 s pause.
   - **Suggested fix:** In `run()`, ignore or defer `rerun` when `continueTimer !== null` (or let `onDirty` check `running` as well), and add one `engine.backlog.test.ts` case stopping the engine mid-pause and advancing timers past `CONTINUE_DELAY_MS` to assert zero pushes.

8. **`ResetAccountFlow` mismatch copy says `"exactly as shown"` despite case/space-insensitive matching, and empty/weak new passphrase still uses the top banner**
   - **Location:** `apps/web/src/features/account/flows/ManageFlows.tsx:537-539, 549, 554-565`.
   - **Severity:** Nit.
   - **Why it matters:** Minor copy/consistency polish: `"Type RESET, a space and your username exactly as shown."` is slightly stricter than the matcher (which ignores case and repeated spaces), and `ResetAccountFlow` does not yet pass `errorMessage` to its `PassphraseField` for empty or `weakPassphrase` errors (those still render in the top danger banner).
   - **Suggested fix:** Optionally soften mismatch copy (or leave as-is since guiding users to type the exact phrase is harmless) and wire `newPassphraseError` onto `PassphraseField` to match `ChangePassphraseFlow`.

---

## Navigation & flow judgment (Kavin's 2026-12-09 feedback)

- **Delete Account (`/account/delete`):** Adds one deliberate confirmation tap (`AlertDialog`) for an irreversible destructive action (`components.md` line 124, ADR-0005). Keeps `< Back to Account`, keeps form state on Cancel, and prevents one-tap or accidental-Enter account loss. Justified.
- **Sign Out (`/account/signout`):** Adding `"Sync now"` *inside* the remove-data dialog **reduces taps** when unsynced changes exist (no back-out to `/account` and return). Keeps `< Back to Account` and the radio choice intact.
- **Active Sessions (`/account/sessions`):** Sorting "This device" first puts the user's own session immediately at the top without scrolling, and promotes `"Sign out"` to a 44 px button matching `"Revoke"` (same 1-tap path to `/account/signout`, much easier to spot and tap).
- **Reset Account & Change Passphrase:** Keeping the reset button enabled with inline field validation removes a dead-end disabled button; case/space-insensitive matching reduces mobile typing friction; inline errors on passphrase fields keep feedback right where the user is looking. All `< Back to Account` links are preserved.

---

## Soundness answers (3a–3k)

### 3a. Q3-1s-1 (`apps/web/src/sync/engine.ts`)
- **Continuation after cap:** When `runOnce` exhausts `MAX_PUSH_ROUNDS` (`5`, `engine.ts:52`) without `pushRound` returning `'idle'` and `(await db.outbox.count()) > 0` (`engine.ts:392-425`), it resets `attempt = 0`, calls `clearRetry()`, publishes `{ state: 'syncing', lastSyncAt, message: null, attentionCode: null }` (with live `pending = await db.outbox.count()` via `publish()`, `engine.ts:189-192`), and for `mode !== 'pushOnce'` calls `scheduleContinue()` (`CONTINUE_DELAY_MS = 5000`, `engine.ts:58, 215-221, 437-441`). `runOnce('continue')` skips `pull` (`engine.ts:378`) and pushes up to 5 more rounds.
- **`upToDate` only when outbox is empty (including writes landing during a push):**
  - If a write lands during rounds 1–4, the next loop iteration picks it up.
  - If a write lands during round 5 (the cap round), `drained` is still `false` and `db.outbox.count()` at line 425 is `> 0`, so it stays `syncing` and schedules a continuation rather than publishing `upToDate`.
  - If a write lands in the brief millisecond window *after* `buildBatch` sees an empty outbox (`idle`) and before `publish()` at line 461, `publish()` records the non-zero `pending` and `onDirty()` triggers a full run 2 s later (self-healing). Held (`tooLarge`) rows publish `needsAttention` (`engine.ts:446-452`); unreadable/newer-client rows stay in outbox by design (`engine.ts:390`).
  - Minor nuance: if `onDirty`'s 2 s debounce fires *while* a capped run is still in flight, `rerun = 'full'` runs immediately without waiting 5 s (Nit #7).
- **No-progress backoff:** If `!drained` and `rounds === 0` (every iteration spent on 413 halving or 422 `batchReused` with zero accepted rounds, up to `MAX_PUSH_ITERATIONS = 14`, `engine.ts:60, 427-434`), it logs `engine.noProgress`, publishes `retrying`, and calls `scheduleRetry()` (exponential backoff 2 s → 5 min with ±20% jitter, `engine.ts:49-51, 144-147, 200-207`) instead of scheduling a 5 s continuation.
- **429 and `Retry-After`:** `runOnce` calls `clearContinue()` at entry (`engine.ts:373`). On 429 `rate_limited`, `fail()` (`engine.ts:300-305`) sets `delay = Math.max((retryAfterSec ?? 0) * 1000, backoffDelay(attempt, random))`, sets `rateLimitedUntil = now() + delay`, publishes `retrying`, and calls `scheduleRetry(delay)` — never reaching `scheduleContinue()`. Both `run()` (`engine.ts:477-490`) and its `while` loop (`engine.ts:498`) block all triggers until `now() >= rateLimitedUntil`.
- **Lock and leader rules:** Only the tab granted Web Lock `castiron-sync` (`requestLock()`, `engine.ts:656-678`) calls `becomeLeader()` and runs `runOnce`/`scheduleContinue()`. A follower's `requestSync()` posts `{ type: 'dirty' }` (`engine.ts:706-708`), which rides on the leader's `continueTimer` (`engine.ts:528`). On lock steal (`stepDown()`, `engine.ts:641-649`), `resign()` clears `continueTimer` and sets `leader = false`. A second tab never doubles the rate.
- **Rate vs `SYNC_RATE_PER_MIN` (`120`/min/user, `apps/server/src/config.ts:149`, `apps/server/src/rate-limit.ts:204-238`):** `SyncLimiter` counts all `/api/sync/*` requests per `userId` in a 60 s fixed window across all devices. One device draining a backlog sends 5 push requests per `(5 s + burst duration)` → at most **60 req/min** (plus 1 initial pull, and extra pulls only on `refetch` conflicts). **Two devices pushing >1,000-row backlogs simultaneously** combine to **~120 req/min** (or slightly above with initial pulls / `refetch` conflicts), touching the 120/min ceiling; if tripped, the server answers 429 with `Retry-After` and the engine cleanly backs off and finishes once the window rolls over.
- **`stop()` and sign-out during the 5 s pause:** `signOut()` (`account.ts:451`) calls `pauseSync()` (`lifecycle.ts:264-272`), which steals `SYNC_LOCK` (causing any other leader tab to `stepDown()` → `resign()` → `clearContinue()`) and calls `stopEngine()` → `engine.stop()` (`engine.ts:692-703`), which calls `resign()` (`engine.ts:607-624`, synchronously calling `clearContinue()` at line 613 and setting `leader = false`) and `await quiesceRun()`. No timer survives and no push can fire after sign-out.
- **What the user sees during a long drain:** `SyncBadge` (`ui/SyncBadge.tsx:61-68`) shows `Syncing (N)…` with a spinning icon (updating `pending` after each 5-round burst, every ~5 s) and detail `"Encrypting and syncing changes."` until `pending === 0`, when it switches to `Synced`.

### 3b. Q3-1s-5 engine half (`apps/web/src/sync/engine.ts`)
- **Listeners & cleanup:** `becomeLeader()` registers `window` `'online'` (`onOnline` → `run('full')`) and `'offline'` (`onOffline` → `clearContinue()` + publish `offline`) at `engine.ts:591-592`. `resign()` (called by `stop()` and `stepDown()`) removes both at `engine.ts:618-619`. Verified by `engine.backlog.test.ts:266-274`.
- **Starting offline when `navigator.onLine` is `false` (iOS Safari / Home Screen PWA false-offline risk):** `becomeLeader()` (`engine.ts:598-602`) skips the initial `run('full')` and calls `onOffline()` when `!navigator.onLine`. iOS Safari and standalone Home Screen PWAs are known to occasionally report a stale `navigator.onLine === false` on cold launch or wake while actually online, without firing an `online` event.
  - **Does the engine get permanently stuck offline?** **No.** `startInterval()` already ran on line 595 (before the `navigator.onLine` check), and `run()` does **not** check `navigator.onLine`. Therefore, any local write (`onDirty`, 2 s), app foregrounding (`visibilitychange`), or the 5-minute interval (`INTERVAL_MS`) still calls `run('full')`, reaches the server, and transitions status to `upToDate`.
  - **Caveat:** Until one of those triggers fires (up to 5 min if idle), `/account` shows Offline and disables `"Sync now"` (note `AccountPage.tsx` and `AccountFlowPage.tsx` also read `navigator.onLine` independently, which predates Q3F-1s).

### 3c. Q3-1s-3 (`apps/web/src/ui/Dialog.tsx` `AlertDialog`)
- **All 8 callers checked at 100% text:** `ManageFlows.tsx` (lines 465, 741, 874), `RecoveryKitStep.tsx` (line 295), `PhotosPage.tsx` (line 225), `DiagnosticsPage.tsx` (lines 817, 847), `LastCheckInCard.tsx` (line 95), `HistoryPage.tsx` (line 468), `WorkoutLoggerPage.tsx` (lines 1762, 1794), and `RoutineEditorView.tsx` (line 1253). None overflow `90dvh` at 100% text, so `bodyScrolls` stays `false`, no scrollbar appears, and all spacing/borders/widths (`max-w-[440px]`, `px-5 py-4`, `px-5 py-3`) match base identically (confirmed visually on `WorkoutLoggerPage`'s "Discard this workout?" dialog at 390×844).
- **Focus trap, first focus, focus return, Escape:** React Aria `ModalOverlay` + `Modal` + `Dialog role="alertdialog"` maintains the focus trap and handles Escape dismissal (`isDismissable={false}` disables scrim click while leaving keyboard Escape enabled; `DeleteAccountFlow` and `LastCheckInCard` guard `onOpenChange` while busy). Focus return is handled by React Aria's `FocusScope` plus `useRestoreFocus` (`Dialog.tsx:122-125`, `ui/focusRestore.ts:105-160`). When `bodyScrolls` is `true`, Tab from the dialog enters `data-ui="dialog-scroll"` (`tabIndex={0}`, `role="region"`, `aria-label={title}`, with visible inset focus ring `focus-visible:ring-2`) before moving to the footer buttons; when `false`, Tab goes straight to the first footer button.
- **Overflow detection & updates:** `bodyRef` callback (`Dialog.tsx:128-143`) runs `measure()` (`node.scrollHeight > node.clientHeight + 1`) on mount and attaches a `ResizeObserver` to `node` **and** every direct child of `node` (both the title wrapper and `data-ui="dialog-body"`). Viewport resizes, footer button wrapping, dynamic content changes (e.g. `SignOutFlow`'s pending block disappearing after Sync now), and text-size changes resize either `node` or its children and re-run `measure()`; unmount disconnects the observer cleanly.
- **`max-h-[90dvh]` on iOS Safari with keyboard open:** On iOS Safari, `dvh` tracks the dynamic browser chrome, **not** `visualViewport.height` when the software keyboard is open. None of the 12 `AlertDialog` instances contain text inputs, and pressing Enter from `DeleteAccountFlow`'s password input moves focus into the non-editable dialog (dismissing the iOS keyboard), so this is low-risk in practice and matches `ModalDialog` (`Dialog.tsx:61`).
- **Home-indicator safe area:** `ModalOverlay` uses `p-4` without `var(--safe-bottom)` / `var(--safe-top)`. In portrait (844 px), `5dvh` (~42 px) clears the 34 px home indicator; in landscape (390 px), `5dvh` (~19.5 px) is tight against the 21 px home indicator (Nit #6).

### 3d. Q3-1s-2 (`DeleteAccountFlow` & `checkAccountPassphrase`)
- **What `checkAccountPassphrase` compares against (`apps/web/src/sync/account.ts:661-672`):** Fetches `{ salt, kdf, wrappedDekPw, dekGen }` from `GET /api/account/keys` (`transport.accountKeys()`) and calls `crypto().prepareKitRotation(passphrase, keys.value)` (`workers/crypto.worker.ts:780-789` → `openWithPassphrase`, `lines 637-645`), which derives `{ authKey, kek }` via Argon2id (`m=64 MiB, t=3, p=1`) + HKDF and authenticates/unwraps `wrappedDekPw` with AES-GCM. Any unwrap failure returns `{ ok: false, error: 'credentials' }`.
- **Wrong passphrase never opens dialog:** `ManageFlows.tsx:655-661` returns early and sets `formError` whenever `!res.ok`; `setConfirmOpen(true)` is only reached on `res.ok === true`.
- **Enter cannot skip dialog:** `<form onSubmit={handleSubmit}>` (`ManageFlows.tsx:691-695`) only checks the passphrase and opens the dialog; `if (!isOnline || busy) return` (`line 647`) ignores rapid double-Enter; dialog buttons are `type="button"`.
- **Secret hygiene:** `checkAccountPassphrase` logs nothing (`log()` is not called) and discards `proven` immediately before returning `{ ok: true }`. (Minor implementation quirk: `prepareKitRotation` builds and returns a throwaway kit over Comlink to the main thread just to prove the passphrase, though nothing stores or logs it.) `passphrase` stays only in React component state until `handleConfirm` or unmount.
- **Extra KDF latency & busy labels:** Both KDF derivations (~1–1.5 s each on iPhone) display dedicated busy labels for their entire duration:
  - Check phase (`ManageFlows.tsx:653-664`): `phase === 'checking'` disables input, switch, and submit button and displays `"Checking passphrase…"` (`line 736`).
  - Delete phase (`ManageFlows.tsx:668-685`): `phase === 'deleting'` disables both dialog buttons, blocks Escape dismissal (`line 744`), displays `"Deleting account…"` (`line 766`), and keeps `phase === 'deleting'` on successful navigation (`left = true`) to avoid a pre-unmount label flash.

### 3e. Q3-1s-6 (sign-out remove dialog, `ManageFlows.tsx:795-936`)
- **Pending count:** Reads `pending` from `useSyncStatus()`. When `pending > 0`, displays singular/plural `"1 change hasn't synced yet and will be lost."` / `"N changes haven't synced yet and will be lost."` (`data-testid="signout-pending"`) and names progress photos once with `"this device"` copy.
- **`Sync now` (success, failure, offline):**
  - Success: disables as `"Syncing…"` while `syncStatus.state === 'syncing'`; once drained (`pending === 0`), switches to `"Everything else is backed up to your account."` and removes the button.
  - Failure & offline: **no feedback inside the dialog** (Minor #2).
- **When `"Everything else is backed up to your account."` shows:** Currently whenever `pending === 0` — **including** when the last sync failed (`retrying`, `offline`, `needsAttention`, `updateRequired`, `signedOut`) or during an incomplete Merge pull (`merge.ts:43-50`) before `enqueueAllSynced` runs (**Major #1**).

### 3f. Q3-1s-7 and -8 (`ResetAccountFlow`, `ManageFlows.tsx:500-629`)
- **Case/space-insensitive compare vs canonical server payload:** `expectedPhrase = resetConfirmation(username)` (`ManageFlows.tsx:534`). `phraseMatches` (`lines 537-539`) normalizes via `confirmText.trim().replace(/\s+/g, ' ').toUpperCase() === expectedPhrase.toUpperCase()`. On match, `resetAccount(expectedPhrase, newPassphrase)` (`line 561`) sends the canonical `expectedPhrase` (`RESET <normalizedUsername>`) to `account.ts:631-636` and the server.
- **Field error wiring (`aria-invalid`, `aria-describedby`):** `TextField` (`ui/TextField.tsx:41-97`) passes `isInvalid={phraseError !== null}` and `errorMessage={phraseError}` alongside `aria-describedby="reset-phrase"` (`ManageFlows.tsx:609, 616-617`). Verified directly in `node_modules/react-aria/dist/private/label/useField.mjs:34-38`: React Aria merges `[descriptionId, errorMessageId, props['aria-describedby']].filter(Boolean).join(' ')`, so both `"reset-phrase"` and the `<FieldError>` ID stay attached to the input when invalid.
- **Code block at 320 px / 200% text:** `<p id="reset-phrase">` wraps `<code className="block ... [overflow-wrap:anywhere]">` (`ManageFlows.tsx:601-606`) — valid HTML phrasing content rendered as a block that wraps long usernames cleanly with `0` horizontal overflow (verified in E2E and `.shots/Q3F-1s/after/q3-1s-account-reset__text200-dark__320.png`).

### 3g. Q3-1s-12, -13, -15
- **Q3-1s-12 (`PassphraseField.tsx`, `ChangePassphraseFlow`):** `PassphraseField` adds `errorMessage?: string` (`PassphraseField.tsx:21, 90-94`) with live worker rule checks taking precedence while non-empty and form errors showing on empty submit or server `weakPassphrase`. `ChangePassphraseFlow` (`ManageFlows.tsx:46-75, 95-118`) places empty and `credentials` errors on `Current passphrase`, empty and `weakPassphrase` errors on `New passphrase`, clears each field's error on edit (and on "Generate 6-word passphrase"), and keeps server/network/session errors in the top banner.
- **Q3-1s-13 (`SessionsFlow`, `ManageFlows.tsx:310-315, 401-459`):** Stable sort `Number(b.current) - Number(a.current)` puts "This device" first. `sessionIcon` maps `ipad|tablet` → `Tablet`, `iphone|android|phone|pixel|galaxy|mobile` → `Smartphone`, `imac|desktop|\bpc\b|workstation` → `Monitor`, default `Laptop` — aligns well with `inferDefaultDeviceName` (`errors.ts:156-182`). "This device" now uses the same 44 px `<Button variant="secondary" size="sm">` navigating to `/account/signout`.
- **Q3-1s-15 (`Banner.tsx:55`):** `break-words` stops text from touching/bleeding into the right padding at 320 px / 200% text without changing 100% layouts. Splitting words without hyphens (`Perman`/`ent`, `username`/`,`) is acceptable as an immediate overflow fix, with icon stacking or `hyphens-auto` recommended as a UI-kit follow-up (Nit #5).

### 3h. Q3-1s-14 withdrawn
- Confirmed: `RecoveryKitStep.tsx:125-130, 295-326` already guards both in-app navigation (`useBlocker` with `"Leave without confirming your recovery kit?"` `AlertDialog`) and tab close (`enableBeforeUnload`). Both `RecoveryKitManageFlow` (`ManageFlows.tsx:146-160`) and `ResetAccountFlow` (`ManageFlows.tsx:514-531`) render `RecoveryKitStep`.
- Confirmed: `e2e/account-safety.spec.ts:198-206` clicks `"Back to Account"` while the new kit is unconfirmed and asserts the `alertdialog` is visible; without `useBlocker`, clicking `"Back to Account"` would navigate directly to `/account` and fail the assertion. Withdrawal is valid.

### 3i. Test edits audit
- `apps/web/src/features/account/account.test.tsx`: 2 coordinator-approved edits (`'Confirmation phrase'` label + delete confirm dialog click); **no weakened or removed assertions** (stronger: asserts `alertdialog`).
- `e2e/account-flows.spec.ts`: updates reset label and clicks `'Delete permanently'` in `alertdialog`; **no weakened or removed assertions**.
- `e2e/visual/q3-1s-signed-in.visual.ts`: asserts both passphrase field errors, submits a real reset mismatch and asserts inline error, asserts & snaps the delete confirm dialog, asserts `Sync status: Offline`, replaces `Escape` with clicking `Cancel` on the 200% sign-out dialog, and adds 200% delete dialog snaps + `Cancel` clicks; **every edit strengthens coverage, zero assertions weakened or removed**.

### 3j. Light-theme `iphone-webkit` `"Sync status: Synced"` timeout after sign-up (load 56)
- **Can continuation delay `Synced` after sign-up or sign-in? Yes, directly — by design.**
  - In `q3-1s-signed-in.visual.ts:85-129`, the `seeded` profile contains >1,000 synced records (`docs/qa/Q3-1s.md:32` records 55 left after the first 1,000 on sign-up, 1,855 after reset).
  - On base (`762420f`), `runOnce` published `upToDate` (`Synced`) immediately after round 5 (1,000 rows), so `drainOutbox` saw `Synced` right away and clicked `Sync now` with 0 s pause and a fresh 60 s wait per loop iteration.
  - On the fix (`b66655e`), `runOnce` stays `syncing` after round 5, waits `CONTINUE_DELAY_MS` (5 s), and only publishes `upToDate` after the continuation empties the outbox. Under load 56 on `iphone-webkit`, all encryption + 6+ pushes + 5 s pause must complete inside one 60 s `waitForSyncStatus` window — enough to occasionally exceed 60 s under heavy CPU contention (in our review run at load 65.84, the light-theme `iphone-webkit` capture passed on the first attempt in 3.9 min).
- **Can offline start delay `Synced` after sign-up or sign-in?** No in online Playwright runs: `createAccount`/`signIn` just completed `/api/auth/register` or `/login` with `navigator.onLine === true`, so `engine.ts:598` does not trigger.

### 3k. Merge with Q3F-1 (`Kav1n/q3f-1-shell`, `4824833`)
- `git merge-tree --write-tree b66655e 4824833` succeeded cleanly (`ae8010bf8294f2bacd70ce1166210a6a6976b039`) with **zero conflicts**.
- **Overlapping files verified in the merged tree:**
  - `apps/web/src/features/account/account.test.tsx`: Q3F-1 edits lines 275, 361, 560, 598 (sentence-case headings); Q3F-1s edits lines 646, 660, 668–669 (reset label, delete dialog). Disjoint and compatible.
  - `e2e/account-flows.spec.ts`: Q3F-1 edits voluntary sign-out State C assertions + adds flow-header tests at EOF; Q3F-1s edits lines 424–444 (reset label, delete dialog). Disjoint and compatible.
- **Semantic behavior together:**
  - **Sessions `"Sign out"` → `/account/signout` + `signOutIntent.ts`:** Works cleanly. Navigating from `/account/sessions` to `/account/signout` flips `signOutFlowOpen` to `true` in Q3F-1's `AccountFlowPage.tsx:66-76`, calling `markSignOutIntent()`. Keeping data leaves `identity.signedIn === false` so `/account` shows the calm `"You're signed out"` card; removing data leaves `identity === null` so cleanup + `AccountPage` clear the mark; backing out still signed in clears the mark.
  - **Sentence-case flow headings (`AccountFlowPage.tsx:26-36`):** Q3F-1s's `ManageFlows.test.tsx` uses case-insensitive regexes (`/delete/i`, `/sign out/i`), and `e2e/account-safety.spec.ts` / `q3-1s-signed-in.visual.ts` use Playwright `getByRole('heading', { level: 1, name: '...' })` without `exact: true` (case-insensitive by default), so all pass against Q3F-1's sentence-case headings.
  - **Sync status & offline (`Q3-1s-1`, `Q3-1s-5`, `Q3-1s-9`):** Q3F-1s's immediate `offline` publish and sustained `syncing` during backlog continuation feed directly into Q3F-1's `AccountPage.tsx` (`offline` banner, disabled `"Sync now"` while syncing/offline, and `"Syncing N changes…"` status line).

---

## Break-and-revert tallies

Working tree restored cleanly to `b66655e` (`git diff` empty) and rebuilt after each check.

| Suite | Base code swapped in | Base tally | Fix (`b66655e`) tally | Load |
|---|---|---|---|---|
| `apps/web/src/sync/engine.backlog.test.ts` (8) | `apps/web/src/sync/engine.ts` (`762420f`) | **6 failed, 2 passed** (1,200 rows, local write, 429, no progress, offline event, starts offline fail; exact cap & after-stop guards pass) | **8/8 passed** (in Step 5 vitest run) | 50.81 |
| `apps/web/src/features/account/flows/ManageFlows.test.tsx` (6) | `ManageFlows.tsx` + `PassphraseField.tsx` (`762420f`) | **6 failed, 0 passed** | **6/6 passed** (in Step 5 vitest run) | ~49 |
| `e2e/account-safety.spec.ts -g "Q3-1s-3"` (`desktop-chromium`) | `apps/web/src/ui/Dialog.tsx` (`762420f`, rebuilt) | **1 failed** (`Expected: <= 568.5, Received: 893` — button bottom below viewport) | **1/1 passed** (4/4 in Step 6) | 47.22 |

---

## Pictures checked

### Author's before/after images inspected (`.shots/Q3F-1s/before/` vs `after/`)
- `q3-1s-account-signout__text200-confirm-dark__320.png` (before vs after): before clipped title & both buttons off-screen; after keeps both buttons on screen above the fold with scrollable header+body.
- `q3-1s-account-delete__text200-confirm-dark__320.png` (after): both buttons stay on screen; **caught Minor #4** (`"permanently"` spills slightly past the red button edges).
- `q3-1s-account-delete__text200-dark__320.png` (before vs after): before banner text touched right edge; after stays inside padding with mid-word breaks (`Perman`/`ent`, `username`/`,`) (**Nit #5**).
- `q3-1s-account-reset__text200-dark__320.png` (before vs after): before widened the page ~30%; after has zero horizontal overflow and wraps the code block cleanly inside the card.
- `q3-1s-account-delete__confirm-light__390.png` & `__1440.png`, `q3-1s-account-signout__confirm-light__390.png` & `__1440.png`: clear typography, contrast, and spacing.
- `q3-1s-account-sessions__two-devices-dark__1440.png`: "This device" listed first with monitor icon and 44 px `Sign out` button; `Pocket iPhone` second with phone icon and `Revoke`.
- `q3-1s-account-passphrase__error-empty-dark__390.png`, `q3-1s-account-reset__typo-dark__1440.png`, `q3-1s-account__offline-dark__1440.png`: all verified clean.

### Reviewer captures saved in `.shots/Q3F-1s-review/` (all inspected)
- `q3-1s-account-delete__confirm-light__1440.png` & `__390.png` — light-theme delete confirm dialogs match author's shots cleanly.
- `q3-1s-account-signout__confirm-light__1440.png` & `__390.png` — light-theme sign-out remove-data dialogs clean.
- `q3-1s-account-delete__text200-confirm-dark__320.png` & `q3-1s-account-signout__text200-confirm-dark__320.png` (`iphone-webkit`) — confirm buttons on screen; reproduces Minor #4 on `"Delete permanently"`.
- `training-discard__alertdialog-100-dark__390.png` & `training-discard__alertdialog-200-dark__390.png` (`iphone-webkit`, Workout Logger "Discard this workout?" `AlertDialog`) — 100% text looks identical to base (`tabIndex: null`, `role: null`, `scrollHeight === clientHeight === 164`); 200% text (set before open) scales `h2` to `36px`, activates scrollable region (`tabIndex: "0"`, `role: "region"`, `scrollHeight: 669 > clientHeight: 497`), and keeps both buttons (`Keep training`, `Discard workout`, `98px` tall) completely inside the `844px` viewport (`bottom: 663` and `777`).

---

## Commands, results, and load averages

All runs used `E2E_PORT=4945`, `nice -n 10`, `--workers=1 --retries=0 --trace=off` for Playwright, and `--maxWorkers=2` for Vitest. `test-results/` and temporary `/tmp` files were deleted afterwards; `.shots/Q3` and `.shots/Q3F-1s` remain untouched.

| Command | Result | Load (1m / 5m / 15m) |
|---|---|---|
| `df -h /` | 17G free (73% used) | 40.55 / 46.96 / 49.54 |
| `nice -n 10 npm run build` | PASS (16s) | 39.54 / 46.65 / 49.42 |
| `git merge-tree --write-tree b66655e 4824833` | Clean merge (`ae8010bf...`), 0 conflicts | — |
| Break-and-revert: `vitest run src/sync/engine.backlog.test.ts` (base `engine.ts`) | 6 failed, 2 passed (8) | 50.81 / 48.48 / 49.07 |
| Break-and-revert: `vitest run src/features/account/flows/ManageFlows.test.tsx` (base `ManageFlows` + `PassphraseField`) | 6 failed (6) | ~49 |
| Break-and-revert: `playwright test e2e/account-safety.spec.ts -g "Q3-1s-3" --project=desktop-chromium` (base `Dialog.tsx`, rebuilt) | 1 failed (button bottom 893 > 568.5) | 47.22 / 47.87 / 48.81 |
| `npx prettier --check <15 changed files>` | PASS | 47.26 / 47.77 / 48.73 |
| `nice -n 10 npm run typecheck` | PASS | 47.24 / 47.76 / 48.72 |
| `LINT_BASE=762420f8a67763cae1aa3016d6ff329f517ed6bd nice -n 10 npm run lint:changed` | PASS (14 files) | 47.81 / 47.67 / 48.60 |
| `npm run check:bundle` | PASS (14.36 KB headroom under 200 KB gzip budget) | 50.58 / 48.29 / 48.78 |
| `(cd apps/web && nice -n 10 npx vitest run --maxWorkers=2 src/sync src/features/account src/ui)` | PASS (28 files, 366 tests, 331.5s) | 50.58 / 48.29 / 48.78 |
| `playwright test e2e/account-safety.spec.ts --project=desktop-chromium` | 4 passed (1.3m) | 64.47 / 61.64 / 54.78 |
| `playwright test e2e/account-safety.spec.ts --project=iphone-webkit` (run 1) | 3 passed, 1 failed (test 4 teardown `pageerror` aborting `crypto.worker` load, 3.0m) | 57.84 / 59.90 / 54.81 |
| `playwright test e2e/account-safety.spec.ts --project=iphone-webkit` (run 2, rerun) | 4 passed (2.1m) | 54.47 / 59.19 / 55.65 |
| `playwright test e2e/account-flows.spec.ts --project=desktop-chromium` | 6 passed (1.3m) | 50.08 / 55.29 / 54.70 |
| `playwright test e2e/account-flows.spec.ts --project=iphone-webkit` | 6 passed (6.3m) | 45.64 / 52.30 / 53.68 |
| `playwright test e2e/sync.spec.ts --project=desktop-chromium` | 4 passed, 1 skipped (1.4m) | 73.60 / 63.66 / 58.20 |
| `playwright test e2e/signout-inflight.spec.ts --project=desktop-chromium` | 3 passed (42.7s) | 74.17 / 66.66 / 59.81 |
| `playwright test e2e/signout-multitab.spec.ts --project=desktop-chromium` | 3 passed (39.3s) | 73.31 / 67.83 / 60.67 |
| `playwright test e2e/settings-general.spec.ts --project=desktop-chromium` | 3 passed (59.9s) | 63.12 / 65.95 / 60.44 |
| `playwright test e2e/about-diagnostics.spec.ts --project=desktop-chromium` | 3 passed (53.6s) | 67.10 / 66.36 / 61.00 |
| `playwright test e2e/body-photos.spec.ts --project=desktop-chromium` | 14 passed (1.5m) | 68.93 / 67.35 / 61.75 |
| `playwright test e2e/checkin-flow.spec.ts --project=desktop-chromium` | 10 passed (44.0s) | 65.60 / 66.98 / 62.23 |
| `playwright test e2e/training-deload.spec.ts --project=desktop-chromium` | 4 passed (36.8s) | 54.84 / 63.72 / 61.41 |
| Visual capture: `q3-1s-signed-in.visual.ts --project=desktop-chromium --grep "delete \(light\)"` | 1 passed (1.8m) | 56.45 / 60.76 / 60.55 |
| Visual capture: `q3-1s-signed-in.visual.ts --project=iphone-webkit --grep "delete \(light\)"` | 1 passed (3.9m) | 65.84 / 62.90 / 61.36 |
| Visual capture: `q3-1s-signed-in.visual.ts --project=iphone-webkit --grep "320 and with 200% text"` | 1 passed (5.2m) | 51.97 / 56.62 / 59.10 |
| Training AlertDialog capture (`iphone-webkit`, 390×844, 100% & 200% text) | PASS (16s + 21s) | 50.00 / 52.95 / 56.64 & 52.64 / 53.39 / 56.57 |
