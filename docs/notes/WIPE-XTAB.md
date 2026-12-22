# WIPE-XTAB — Cross-tab navigation stack wipe (K110)

## Outcome

When a user runs **Sign out, remove data** (`ManageFlows.tsx:851`) or **Delete account** without keeping a local copy
(`ManageFlows.tsx:686`) in one tab, every other open tab of the app in the same browser profile now clears its own
navigation stack — both in memory and in `sessionStorage` (`castiron.navStack.v1`) — immediately without a reload or
tap. Plain sign-outs that keep local data, "Use the account's data" (`wipeSyncedStores`), and database `versionchange`
events from app updates leave other tabs' stacks untouched.

## What changed for the user

- Running either local-data removal wipe in one tab clears the per-tab navigation stack (page titles, focus marks,
  scroll positions, and entry page state) in every other open tab within well under 1 second.
- In those other tabs, any header back control backed by the stack immediately drops its stack-derived label and falls
  back to the screen's fixed parent label (the same immediate update the wiping tab already had). No other visible
  change and no copy changes.
- Plain sign-out (keeping data on this device) continues to preserve other open tabs' navigation stacks and back
  labels.

## Cross-tab signal chosen and why

Chose a dedicated, validated `BroadcastChannel` channel (`DEVICE_CHANNEL = 'castiron-device'`) in
`apps/web/src/lib/broadcast.ts`, carrying `DeviceMessage = { readonly type: 'sessionWipe'; readonly source?: string }`:

1. **Zero `localStorage` residue (preserves SEC-15):** `e2e/security/sw-and-signout.spec.ts` (SEC-15) asserts that
   `localStorage` is completely empty (`{}`) after "Sign out, remove data". A `localStorage` pulse would have to write
   and remove a dummy key, creating a non-empty window, firing two `storage` events per wipe, and failing if
   `localStorage` is quota-full or blocked. `BroadcastChannel` writes nothing to persistent storage.
2. **Matches existing `lib/broadcast.ts` patterns:** Follows the exact conventions of `SYNC_CHANNEL` (`castiron-sync`)
   and `DATA_CHANNEL` (`castiron-data`): typed message, strict runtime guard (`isDeviceMessage`), lazy single sender
   cleaned up by `closeChannels()`, safe no-op when `BroadcastChannel` is absent, and `try/catch` around
   `postMessage`.
3. **Layering (`ADR-0002` and ESLint boundaries):** Everything lives inside `apps/web/src/lib/` (`broadcast.ts` and
   `storage.ts`). `features/account/data.ts` still calls `removeDeviceSessionData()` and `app/navStack.ts` still
   registers `onDeviceSessionDataRemoved(stack.clear)`, with no new imports between `features/` and `app/`.
4. **Loop-free and self-echo-safe:** `lib/storage.ts` splits local cleanup (`clearLocalDeviceSessionData`) from
   broadcasting (`removeDeviceSessionData` runs local cleanup once and calls `postDevice` once). A received
   `sessionWipe` message only calls `clearLocalDeviceSessionData()` — it never re-broadcasts, never removes
   `DEVICE_KEYS`, and never touches IndexedDB. Each tab generates an ephemeral in-memory `SESSION_WIPE_SOURCE` token
   matching `NAME_RE` so a tab's own `subscribeDevice` channel ignores the echo from its own `postDevice` sender (which
   is a separate `BroadcastChannel` instance in the same window); otherwise the wiping tab would clear its stack a
   second time asynchronously after navigating to `/account`.
5. **Scoped strictly to privacy wipes:** Only `clearDeviceAfterWipe()` calls `removeDeviceSessionData()`. Plain
   sign-out (`removeData: false`), "Use the account's data" (`wipeSyncedStores` in `sync/account.ts:285`), and
   `versionchange` from app updates do not call it and therefore do not clear other tabs' stacks.

## Current entry `href` in `NavStack.clear()` (Requirement 5)

`NavStack.clear()` (`apps/web/src/app/navStack.ts:355-367`) deletes every prior entry, removes `castiron.navStack.v1`
from `sessionStorage`, and keeps a single empty in-memory entry for the current location via
`freshEntry(history.location)` (no `title`, `focus`, or `state`, `scrollY: 0`, keeping `history.location.href`). That
does not create a privacy issue in the other tab:

- `castiron.navStack.v1` is removed from `sessionStorage` immediately and is not written back unless that tab later
  navigates or fires `pagehide`.
- `history.location.href` (including any query string such as `?q=olive+oil`) is already the live URL displayed in
  that tab's own address bar and browser history; keeping it in the single empty in-memory entry exposes nothing beyond
  what the open tab already shows, and mutating or rewriting that tab's URL would cause an unwanted visible change.
- No change was made to `NavStack.clear()`.

## bfcache, frozen, and discarded tabs (Requirement 4)

- **Active or background live tabs (Chromium & WebKit):** `BroadcastChannel('castiron-device')` delivers `sessionWipe`
  immediately (< 1 s); both the in-memory stack and `castiron.navStack.v1` in `sessionStorage` are cleared at once.
- **Back/forward cache (bfcache):**
  - *Chromium:* An open `BroadcastChannel` does not block bfcache on its own, but posting a message to a bfcache-cached
    page immediately evicts it from bfcache (`BroadcastChannelMessage` not-restored reason). Returning to that tab
    performs a fresh document load rather than restoring JS memory, so in-memory state is discarded; however, Chromium
    preserves `sessionStorage` across eviction/reload, so the evicted tab's `castiron.navStack.v1` is not cleared.
  - *WebKit (Safari / iOS Safari):* Whether open IndexedDB connections or `BroadcastChannel` listeners prevent WebKit
    page cache in current Safari/WebKit is unverified; if a page were suspended in page cache when the wipe ran, JS
    does not execute while suspended and `BroadcastChannel` messages sent during suspension are not replayed on
    `pageshow`.
- **Tabs that left the app (or lost their app document another way):** This is the largest non-live group. Under the
  HTML spec (`https://html.spec.whatwg.org/multipage/webstorage.html#the-sessionstorage-attribute`), `sessionStorage`
  belongs to the top-level traversable (the tab), not to the document. When a user navigates a tab away from Castiron
  to another site (or the app document is destroyed without closing the tab), `castiron.navStack.v1` stays in that
  tab's `sessionStorage` (written on `pagehide`, `app/navStack.ts:456-458`), and no app document is alive to receive
  `BroadcastChannel`. If the user later presses Back to return to Castiron, the app boots and `attachNavStack`
  (`app/navStack.ts:439-443`) restores the pre-wipe stack from `sessionStorage`. This is the same residual and needs
  the same follow-up (`F-1`) as a discarded tab.
- **Frozen tabs (Page Lifecycle `freeze`/`resume` in Chromium; iOS background suspension in WebKit):**
  - *Chromium:* Tasks on `BroadcastChannel` are paused while frozen and queued messages deliver once the tab resumes
    (clearing memory and `sessionStorage` on thaw), unless the tab is discarded before resuming.
  - *WebKit (iOS):* Background WebContent processes are suspended quickly by iOS; if resumed in memory, queued IPC can
    deliver, but jetsammed background tabs behave like discarded tabs.
- **Discarded tabs (Chromium Tab Discarding / iOS jetsam):** No renderer or `BroadcastChannel` listener is alive when
  the wipe runs, while both browsers preserve `sessionStorage` across discard so the tab can restore when selected.
- **Limitation (why no `pageshow` / durable marker was added):** Detecting a missed wipe after bfcache eviction,
  suspension, or tab discard requires a durable cross-tab wipe generation/epoch marker in `localStorage`, IndexedDB,
  Cache Storage, or a cookie. Leaving any such marker behind after "Sign out, remove data" directly violates SEC-15
  (`localStorage` must be `{}` and `castiron` IndexedDB must not exist), and inspecting `indexedDB.databases()` on
  `pageshow` (`persisted: true`) would miss both Chromium bfcache eviction (which reloads instead of firing persisted
  `pageshow`) and the case where the wiping tab subsequently re-opened the app and recreated an empty `castiron` DB.
  This edge case is therefore recorded as a known limitation.

## Proposed `docs/ARCHITECTURE.md` wording (not edited here)

- **§3.5 "Cross-tab signals" bullet (`docs/ARCHITECTURE.md:332-333`):** append:
  > and `BroadcastChannel('castiron-device')` (`sessionWipe`, sent by `lib/storage.ts` after a local-data wipe so other
  > open tabs clear their `SESSION_KEYS` and in-memory owners).
- **§5.3 "Sign out, remove data" row (`docs/ARCHITECTURE.md:750`):** change `"this tab's"` to:
  > every open tab's (other tabs via `castiron-device`)

## Files changed

- `apps/web/src/lib/broadcast.ts` — added `DEVICE_CHANNEL`, `DeviceMessage`, `isDeviceMessage`, `postDevice`, and
  `subscribeDevice`.
- `apps/web/src/lib/broadcast.test.ts` — added guard, delivery, malformed-message, single-sender, and no-API tests for
  `castiron-device`.
- `apps/web/src/lib/storage.ts` — wired `onDeviceSessionDataRemoved` (reference-counted `subscribeDevice` listener with
  self-echo suppression) and `removeDeviceSessionData` (clears locally then posts `{ type: 'sessionWipe', source }`
  once).
- `apps/web/src/lib/storage.test.ts` — added unit tests for single-broadcast wipe without self-echo, valid cross-tab
  wipe (no re-broadcast and no `DEVICE_KEYS` removal), malformed-message ignore, and `BroadcastChannel`-absent fallback.
- `e2e/security/wipe-xtab.spec.ts` (new) — two-tab E2E test verifying wipe clears page B's stack and back label within
  2 s without reload/tap, plus plain sign-out control case.
- `docs/notes/WIPE-XTAB.md` — this hand-off note.

`apps/web/src/app/navStack.ts`, `apps/web/src/app/navStack.test.ts`, `apps/web/src/features/account/data.ts`, and
`apps/web/src/features/account/data.test.ts` needed no changes and continue to pass unchanged.

## Fail-before vs pass-after (`e2e/security/wipe-xtab.spec.ts`)

- **Fail-before on base `869f8e0c`** (`npm run build -w @castiron/web` on `869f8e0c`):
  - `desktop-chromium` (load `18.52`): test 1 **FAIL** at `e2e/security/wipe-xtab.spec.ts:109` (`page B
    castiron.navStack.v1 is gone or holds only the current empty entry: Expected true, Received false`, 10.5s); test 2
    (plain sign-out control) **PASS** (9.6s).
  - `iphone-webkit` (load `25.25`): test 1 **FAIL** at `e2e/security/wipe-xtab.spec.ts:109` (same predicate timeout,
    14.8s); test 2 (plain sign-out control) **PASS** (12.1s).
- **Pass-after on `Kav1n/wipe-xtab` tip** (`npm run build` on fixed tree):
  - `desktop-chromium` (load `19.68`): **2 passed** (`19.6s`: wipe test `8.1s`, control test `8.5s`).
  - `iphone-webkit` (load `20.58`): **2 passed** (`28.4s`: wipe test `11.7s`, control test `13.4s`).

## Commands run

| Command | Load (1m) | Result |
| --- | --- | --- |
| `nice -n 10 npm run build -w @castiron/web` (base `869f8e0c`) | 23.58 | PASS |
| `playwright test e2e/security/wipe-xtab.spec.ts --project=desktop-chromium` (base `869f8e0c`) | 18.52 | FAIL test 1 / PASS control (expected fail-before) |
| `playwright test e2e/security/wipe-xtab.spec.ts --project=iphone-webkit` (base `869f8e0c`) | 25.25 | FAIL test 1 / PASS control (expected fail-before) |
| `npx prettier --check <5 changed files>` | 31.64 | PASS (all 5 files formatted) |
| `npm run typecheck` | 31.64 | PASS (all workspaces + root + e2e) |
| `LINT_BASE=869f8e0c npm run lint:changed` | 31.64 | PASS (5 changed files, 0 issues) |
| `npx vitest run broadcast.test.ts storage.test.ts navStack.test.ts account/data.test.ts --maxWorkers=2` | 31.64 | PASS (4 files, 39/39 tests: 7 + 9 + 21 + 2) |
| `nice -n 10 npm run build` | 32.02 | PASS (`4316` modules; manifest `fixtures`) |
| `nice -n 10 npm run check:bundle` | 32.02 | PASS (`6.38 KB` headroom under 200 KB gz; was `6.79 KB`) |
| `nice -n 10 npm run perf:chunks` | 32.02 | PASS (`51` initial, `274` lazy, `1` WASM) |
| `playwright test e2e/security/wipe-xtab.spec.ts --project=desktop-chromium --workers=1` | 19.68 | PASS (`2 passed`, 19.6s) |
| `playwright test e2e/security/wipe-xtab.spec.ts --project=iphone-webkit --workers=1` | 20.58 | PASS (`2 passed`, 28.4s) |
| `playwright test e2e/security/sw-and-signout.spec.ts --project=desktop-chromium --workers=1` | 25.03 | PASS (`4 passed`, 23.3s) |
| `playwright test e2e/security/sw-and-signout.spec.ts --project=iphone-webkit --workers=1` | 23.88 | PASS (`4 passed`, 29.1s) |
| `playwright test e2e/account-safety.spec.ts --project=desktop-chromium --workers=1` | 24.74 | PASS (`4 passed`, 48.7s) |
| `playwright test e2e/account-safety.spec.ts --project=iphone-webkit --workers=1` | 45.78 | PASS (`4 passed`, 1.3m) |

All Playwright runs used `nice -n 10 timeout 600 dbus-run-session -- ... --workers=1 --retries=0 --trace=off` with
`E2E_PORT=4964`. Note: server load remained elevated (23–46) during the latter half of the run because both `heavy.sh`
slots (including `ci-batch-b` full CI) were continuously occupied; `wipe-xtab` started under ~20, and the remaining
single-spec runs ran one at a time at `nice -n 10` with `--workers=1` and passed cleanly on the first attempt.

## Merge fit

Checked with `git merge-tree --write-tree HEAD <ref>` after `git fetch origin`:

- `refs/coord/batch18` (`587fd104`): **CLEAN** (no conflicts).
- `refs/coord/batch19` (`225e1b91`): **CLEAN** (no conflicts).
- `origin/Kav1n/clock-parse` (`bfe62f82`): **CLEAN** (no conflicts).

## Open issues and limitations

- **Discarded / bfcache-evicted tabs:** As detailed above, a tab whose renderer process was discarded (or evicted from
  bfcache without running JS) before the wipe ran cannot receive `BroadcastChannel` and keeps its `sessionStorage` if
  reloaded later, because SEC-15 forbids leaving any durable wipe marker in `localStorage`, IndexedDB, Cache Storage,
  or cookies.
- **Bundle headroom:** Pulling `lib/broadcast.ts` into the initial route chunk graph via `lib/storage.ts` used
  `0.41 KB` gzip (`6.38 KB` headroom remaining under the `200 KB` gzip budget).

## Fix round (review `25b2dd79`: m-1, m-2, m-3, n-1..n-4, F-2)

No app code changed in this round (test and note updates only), so no rebuild or browser re-run was needed.

### What changed

- **m-1 (Requirement 4 section above):** Added tabs that left the app for another site (or lost their app document
  another way): `sessionStorage` belongs to the tab, not the document, so on Back `attachNavStack`
  (`app/navStack.ts:439-443`) restores the `pagehide`-persisted stack — the same residual and `F-1` follow-up as a
  discarded tab.
- **m-2 (`apps/web/src/lib/storage.test.ts`):** The cross-tab wipe test now seeds every entry in `DEVICE_KEYS` and
  snapshots all of `localStorage` before posting `sessionWipe`, asserting every device key and `localStorage.length`
  are unchanged afterwards.
- **m-3 (Proposed `docs/ARCHITECTURE.md` wording above):** Replaced the §5.2 reference with the exact §3.5 bullet
  (`:332-333`) and §5.3 "Sign out, remove data" row (`:750`) updates for the coordinator.
- **n-1:** Left `e2e/security/wipe-xtab.spec.ts`'s 2 s poll as-is (no E2E change).
- **n-2:** "Delete account" without keeping a local copy reaches the same `clearDeviceAfterWipe()`
  (`ManageFlows.tsx:686`) as "Sign out, remove data" (`ManageFlows.tsx:851`), so the unit tests cover both wipe paths
  by construction.
- **n-3 (`apps/web/src/lib/storage.test.ts`):** Added a unit test that registers an owner, unregisters it (verifying a
  cross-tab wipe while unregistered does not fire it), registers a new owner, and verifies it receives a subsequent
  cross-tab wipe and clears `SESSION_KEYS`.
- **n-4 (Requirement 4 section above):** Marked the WebKit IndexedDB/page-cache eligibility statement as unverified for
  current WebKit.

### F-2 analysis (reading only; no code change in this round)

- **`castiron.onboarding.draft` (`features/onboarding/draft.ts`):** Stores onboarding answers including personal/health
  profile fields (`equationSex`, `birthYear`, `birthMonth`, `heightCm`, `weightKg`, `activityPal`, `lifeStage`, `goal`,
  `goalWeightKg`, `ratePctPerWeek`, `macroPreset`, `slots`). It **can** hold user data in a tab after a local-data wipe
  if a user started onboarding in a tab without clicking Finish (which calls `clearDraft()`), then wiped device data
  from another tab or after navigating away. **Recommendation:** add `castiron.onboarding.draft` to `SESSION_KEYS` in a
  follow-up (clearing it across all open tabs on wipe).
- **`castiron.signOutIntent` (`features/account/signOutIntent.ts`):** Stores only the boolean string `'1'` (no user
  identity, health data, or personal content). It cannot leak user data, though a stale `'1'` flag can linger in
  another tab's `sessionStorage` after a wipe until cleared. **Recommendation:** low priority, but adding it to
  `SESSION_KEYS` alongside `castiron.onboarding.draft` is cheap and keeps `SESSION_KEYS` a complete inventory of all
  `castiron.*` `sessionStorage` keys.

### Fix-round checks and mutation (c1)

- **Mutation (c1) (`apps/web/src/lib/storage.ts`, temporary, restored via `git checkout HEAD --`):** Adding
  `removeStorage(DEVICE_KEYS[0])` inside the `subscribeDevice` receiver caused `storage.test.ts` to **FAIL** (`1 failed
  | 9 passed` at `:159`, `castiron.today.cards: null` vs `'v-0'`). After restoring `storage.ts`, all tests passed.
- `npx prettier --check` on all 5 changed code files: **PASS**.
- `npm run typecheck`: **PASS**.
- `LINT_BASE=869f8e0c npm run lint:changed`: **PASS** (5 files, 0 issues).
- `npx vitest run apps/web/src/lib --maxWorkers=2`: **PASS** (`14` files, `93/93` tests; `storage.test.ts` `10/10`,
  `broadcast.test.ts` `7/7`).
- **Merge fit (`git merge-tree --write-tree HEAD <ref>`):** **CLEAN** (0 conflicts) against all 7 refs:
  `refs/coord/batch18` (`587fd104`), `refs/coord/batch19` (`c665230f`), `origin/Kav1n/clock-parse` (`df08b630`),
  `origin/Kav1n/pal-note` (`f2f850a0`), `origin/Kav1n/catalog-notice` (`2a956c02`), `origin/Kav1n/perf-k96c`
  (`46e80652`), and `origin/Kav1n/test-fd9-type` (`5239d2be`).
