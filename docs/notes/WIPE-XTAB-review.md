# WIPE-XTAB review

Reviewer: claude-opus (Orca worker). Branch reviewed: `Kav1n/wipe-xtab` at `612e39ac` (code `f4c6cc7e`, E2E
`5948c0b7`, note `612e39ac`), base `869f8e0c`. Review branch: `Kav1n/wipe-xtab-review`.

**Verdict: PASS WITH NITS — 0 blocking, 0 major, 3 minor, 4 nits.**

The fix does what K110 asks: both local-data wipes now clear the navigation stack of every other live tab, in memory
and in `sessionStorage`, with no reload or tap, and the three paths that must not clear anything do not reach the
new code. The signal is lint-confined to `lib/`, a received message only runs the local clear, and every new check
fails before and passes after. The findings are about the note's coverage of tabs with no live app document, one
mutation the unit tests miss, and the proposed ARCHITECTURE wording.

## Scope

`git diff --stat 869f8e0c..612e39ac` touches exactly the six allowed files: `apps/web/src/lib/broadcast.ts`,
`broadcast.test.ts`, `storage.ts`, `storage.test.ts`, `e2e/security/wipe-xtab.spec.ts` and `docs/notes/WIPE-XTAB.md`.
`app/navStack.ts`, `features/account/data.ts` and the `ManageFlows.tsx` call sites are unchanged.

## Findings

### Minor

**m-1. Tabs with no live app document keep their stack, and the note under-describes that set.**
`docs/notes/WIPE-XTAB.md:62-87`. The note lists bfcache, frozen and discarded tabs. The largest group is missing: a
tab that left the app for another site (or whose app document was destroyed for any reason other than discarding)
keeps the app origin's `sessionStorage` for that tab, because session storage belongs to the top-level traversable,
not to the document ([HTML, "session storage"][html-session-storage]).
No document is there to receive the message. When the user presses Back, the app boots and `attachNavStack`
(`app/navStack.ts:439-443`) restores the old stack with its titles from `castiron.navStack.v1` (the stack was written
on `pagehide`, `navStack.ts:456-458`). This is the same residual as a discarded tab and needs the same fix
(follow-up F-1); the note should name it. Not blocking: K110 is about open tabs, and the brief asks only to describe
these cases.

**m-2. Mutation (c) survives when the receiver removes a different device key.** `apps/web/src/lib/storage.test.ts`
("runs owners and removes session keys on a valid cross-tab wipe …") checks only `castiron.askAi.noticeSeen`. A
receiver that removes `DEVICE_KEYS[0]` (`castiron.today.cards`) passes all 39 unit tests and the E2E spec (which
does not look at `localStorage` in page B). Fix: seed every `DEVICE_KEYS` entry (or snapshot `localStorage`) before
the message and assert it is unchanged after.

**m-3. The proposed ARCHITECTURE wording names the wrong section and misses the row it makes stale.**
`docs/notes/WIPE-XTAB.md:89-95` proposes adding the channel to "§3.5 ('Cross-tab signals') and §5.2 (channel
list)". §3.5 "State" exists and its "Cross-tab signals" bullet (`docs/ARCHITECTURE.md:332-333`) is the right home.
§5.2 is "Write path (`db/write.ts`)" (`ARCHITECTURE.md:715`); it mentions channels only for what a commit posts, so
a wipe signal does not belong there. The line that this change makes inaccurate is the §5.3 "Sign out, remove data"
row (`ARCHITECTURE.md:750`), which says "this tab's `castiron.*` sessionStorage keys … and the in-memory stack"; it
should say every open tab's (via `castiron-device`). Suggested wording is in "Proposed ARCHITECTURE wording" below.

### Nits

- **n-1.** `e2e/security/wipe-xtab.spec.ts:96-110`: the 2 s poll starts only after page A shows "Local only", so it
  does not measure the time from the wipe to page B's clear, and 2 s is looser than the brief's "about 1 s". Polling
  from the confirm click with a 1 s budget would test the requirement as written.
- **n-2.** Only "Sign out, remove data" is exercised across tabs in E2E. "Delete account" without a local copy reaches
  the same `clearDeviceAfterWipe()` (`ManageFlows.tsx:686`), so the unit tests cover it by construction; a one-line
  mention in the note would make that explicit.
- **n-3.** The ref-counted unsubscribe (`storage.ts:182-192`) has no direct test. It is exercised only implicitly:
  each test's `offOwner()` drops the last owner, and the next test's owner must resubscribe for its cross-tab
  assertions to pass. A test that registers, unregisters, registers again and receives a message would pin it.
- **n-4.** The note says WebKit makes pages with open IndexedDB connections "generally" ineligible for the page
  cache (`WIPE-XTAB.md:71-73`). I could not verify that for current WebKit; see the requirement 4 table.

## Signal checks (requirement 2)

| Claim                                                                                                                                                             | Source                                                                                                                                                                                                                                                           | Result                                                                                                                                                                                                                                                                                                                  |
| ----------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| A message reaches every other `BroadcastChannel` of the same name and storage key, including other objects in the same window; only the posting object is skipped | [HTML §9.5.2 `postMessage()` steps](https://html.spec.whatwg.org/multipage/web-messaging.html#dom-broadcastchannel-postmessage) ("Remove source from destinations"); [MDN `BroadcastChannel`](https://developer.mozilla.org/en-US/docs/Web/API/BroadcastChannel) | Verified. `lib/storage.ts` subscribes with a second object (`broadcast.ts:102-118`), so the wiping tab hears its own post; `source` is what stops the second clear. Mutation (a) proves it: the owner runs twice in the unit test, and in E2E the late echo wipes the wiping tab's new `/account` stack (SEC-15 fails). |
| A message posted just before the sender navigates is still delivered                                                                                              | Same steps: destinations are collected and a task is queued on each destination's event loop synchronously inside `postMessage()`; later steps do not depend on the sender                                                                                       | Verified from the spec. In this app the wiping tab does only a same-document navigation to `/account` after posting, so its document stays alive anyway.                                                                                                                                                                |
| Only fully active documents are destinations                                                                                                                      | Same steps, "eligible for messaging" ([definition](https://html.spec.whatwg.org/multipage/web-messaging.html#eligible-for-messaging))                                                                                                                            | Verified; this is why a bfcached document never gets the message (requirement 4).                                                                                                                                                                                                                                       |

**Token format.** `NAME_RE` is `/^[A-Za-z][A-Za-z0-9_-]{0,63}$/` (`broadcast.ts:38`). The `randomUUID` form is `t` + 32
hex digits = 33 characters; the fallback is `t` + up to 11 base-36 digits from `Math.random()` (empty in the
`0` edge case) + 8 base-36 digits of `Date.now()` = 9 to 20 characters. Both start with a letter and use only
`[a-z0-9]`, so both pass `isDeviceMessage`. `crypto.randomUUID` needs a secure context, so a self-hosted
plain-HTTP origin uses the fallback; that is fine.

**Receiver.** The subscription callback (`storage.ts:170-175`) returns on its own token and otherwise calls only
`clearLocalDeviceSessionData()` (`storage.ts:159-168`): the registered owners and `sessionStorage.removeItem` for
`SESSION_KEYS`. No `postDevice`, no `DEVICE_KEYS`, no IndexedDB: `lib/` may not import `db/` (ESLint rule,
`eslint.config.js:60`), and the function touches no `indexedDB` global. Mutations (b) and (c2) confirm the unit
tests catch a re-send and a removal of the checked key.

## Subscription lifetime (check 3)

- `onDeviceSessionDataRemoved` is called from `attachNavStack` (`app/navStack.ts:445-449`), which `createAppRouter`
  calls at module load for the browser router (`app/router.tsx:197`, `export const router = createAppRouter()` at
  `:201`, imported eagerly by `main.tsx:6`). So the listener exists from boot in every app tab, on every route
  (onboarding, sign-in, `/account` after a wipe, the route error screen), and the returned unsubscribe is never
  called in the app. Test routers pass `persist: false` and do not register.
- Ref count: the last owner's unsubscribe closes the channel and resets `unsubscribeSessionWipe` to `null`, so the
  next `onDeviceSessionDataRemoved` opens a new one (`storage.ts:182-192`). Correct, including the no-API case, where
  the stored no-op is reset the same way (n-3).
- Write-back: `SESSION_KEYS` has one entry, `castiron.navStack.v1`, owned only by `app/navStack.ts`. After `clear()`
  the stack writes again only on the next navigation or `pagehide`, and then holds only the current, empty entry.
  `useNavEntryState` keeps its value in React state keyed by the entry key (`ui/PageHeader.tsx:149-155`); `clear()`
  keeps the key, so no page state is written back unless the user changes it, and then only to the new entry.

## Callers of `removeDeviceSessionData()` (check 4)

One production caller: `clearDeviceAfterWipe()` (`features/account/data.ts:121`), called only from
`ManageFlows.tsx:686` (delete account, `!keepLocalCopy`) and `:851` (sign out, `removeData`). The three paths that
must clear nothing never reach it:

- Plain sign-out: the `removeData === false` branch of `executeSignOut` calls `markSignOutIntent()` instead
  (`ManageFlows.tsx:850-856`, the call at `:855`). E2E test 2 confirms page B's stack is unchanged.
- "Use the account's data": `sync/account.ts:285` calls `wipeSyncedStores` (`db/account.ts:102`), which is in `db/` and
  cannot import the account feature.
- `versionchange`: handled in `db/open.ts:59-63`, `db/keys.ts:22`, `sync/start.ts:88` and `sync/lifecycle.ts:182`;
  none of them calls the wipe helpers.

## Requirement 4: bfcache, frozen and discarded tabs

| Case                                      | Note's claim                                                                                                        | Check                                                                                                                                                                                                                                                                                                          | Status                                                                                                                                  |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------- |
| Live tab, foreground or background        | Clears at once                                                                                                      | E2E on three projects                                                                                                                                                                                                                                                                                          | Verified                                                                                                                                |
| bfcache, Chromium                         | Open channel does not block; a message evicts the page; Back reloads; sessionStorage kept, so the stack is restored | Chrome's not-restored reasons list a BroadcastChannel-message eviction ([bfcache notRestoredReasons](https://developer.chrome.com/docs/web-platform/bfcache-notrestoredreasons), [web.dev bfcache](https://web.dev/articles/bfcache)); sessionStorage survives because it is per traversable (HTML link above) | Consistent with the docs; not reproduced (Playwright's Chromium runs without bfcache)                                                   |
| bfcache, WebKit                           | Page cache ineligible "generally" because of IndexedDB; messages during suspension not replayed                     | Non-delivery matches the spec ("eligible for messaging" needs a fully active document). The IndexedDB eligibility claim is unverified for current WebKit                                                                                                                                                       | Partly verified (n-4). If the page is cached, `pageshow` with `persisted: true` restores the old in-memory stack, and nothing clears it |
| Frozen, Chromium                          | Tasks paused, delivered on resume                                                                                   | A frozen document is still fully active, so it is a destination, and its task queues resume on thaw ([Page Lifecycle API](https://developer.chrome.com/docs/web-platform/page-lifecycle-api))                                                                                                                  | Consistent with the spec and docs; not reproduced                                                                                       |
| Frozen or suspended, iOS                  | Delivered if resumed in memory; jetsam behaves like discard                                                         | No primary source found                                                                                                                                                                                                                                                                                        | Unverified                                                                                                                              |
| Discarded                                 | No listener; sessionStorage kept; restored on reload                                                                | Page Lifecycle API: a discarded tab reloads and `document.wasDiscarded` is true; sessionStorage survives as above                                                                                                                                                                                              | Consistent with the docs; not reproduced                                                                                                |
| Tab left the app (other site, not cached) | Not covered                                                                                                         | See m-1                                                                                                                                                                                                                                                                                                        | Gap, same as discard                                                                                                                    |

**Can a small change close the gap without a marker? (follow-up only, not built.)** Not a one-liner, but a contained
one is possible. ARCHITECTURE §4.3 (`ARCHITECTURE.md:392`) says "sign out and remove data" makes a new
`meta.nodeId`. The stack could store a short fingerprint of the `nodeId` it was built under (in its own
`sessionStorage` payload, not in `localStorage` or IndexedDB), and on start and on `pageshow` with `persisted: true`
drop the stack when the database's current `nodeId` differs or the database is gone. After "Sign out, remove data"
this leaves nothing behind (SEC-15 holds: no `castiron` database, empty `localStorage`), and it covers bfcache,
discard and tabs that left the app. Costs: `app/navStack.ts` must read `meta` asynchronously, so a restored label
could show for a moment before the check clears it, and the fingerprint must not be the raw `nodeId` if that is
considered identifying. "Use the account's data" keeps `nodeId`, so it would still not clear. I would file it as a
separate task (F-1).

## Requirements 5 and 6

- **Kept href (requirement 5).** The reasoning is right. `clear()` keeps one entry with the current
  `history.location.href` and the same key (`navStack.ts:355-367`). That URL is in the tab's address bar and in the
  browser's own session history, which the app cannot clear; rewriting it would be a visible change. Earlier hrefs,
  titles, focus marks and page state are gone.
- **Visible change (requirement 6).** `clear()` keeps the entry key, so `ShellFrame`'s entry key
  (`app/Shell.tsx:554-558`) and `useNavEntryState` values do not change: no focus move, no scroll, no filter reset.
  The only visible effect is the back control falling back to the fixed parent label (`data-back-source` `stack` to
  `fallback`), which E2E test 1 asserts. No copy changed (`git diff` touches no UI file).
- **ARCHITECTURE wording.** See m-3. Proposed replacement:
  - §3.5 bullet: add "and `BroadcastChannel('castiron-device')` (`sessionWipe`, sent by `lib/storage.ts` after a
    local-data wipe so other open tabs clear their `SESSION_KEYS` and in-memory owners)".
  - §5.3 "Sign out, remove data" row: "this tab's" becomes "every open tab's (other tabs via `castiron-device`)",
    and the "Delete account" behaviour follows from the same helper.

## Mutations (check 7)

Each mutation was applied to the working tree with a script, tested, and reverted with `git checkout`; none was
committed. Unit = the four Vitest files (39 tests).

| Mutation                                               | Unit result                                                                                                                               | E2E result (desktop-chromium)                                                                                                                                                                                                                                                                                  |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| (a) drop the `source` check                            | 1 failed: "broadcasts sessionWipe once per wipe and does not double-run local owners via self-echo" (owner called 2 times)                | wipe-xtab: 2 passed (page B still clears). SEC-15 (`sw-and-signout.spec.ts:128`): **failed** at `:211`, the wiping tab's stack after the wipe is `undefined` instead of `/account/signout`, `/account`: the echo arrives after the navigation to `/account` and wipes the new stack too. 3 other tests passed. |
| (b) receiver calls `removeDeviceSessionData()`         | 1 failed: "runs owners and removes session keys on a valid cross-tab wipe without re-sending …" (2 messages seen)                         | not run (unit catches it; no E2E looks at the echo)                                                                                                                                                                                                                                                            |
| (c1) receiver also removes `DEVICE_KEYS[0]`            | **0 failed (survives, m-2)**                                                                                                              | not run (the spec does not read page B's `localStorage`)                                                                                                                                                                                                                                                       |
| (c2) receiver also removes `castiron.askAi.noticeSeen` | 1 failed: same test as (b) (`expected null to be '1'`)                                                                                    | not run                                                                                                                                                                                                                                                                                                        |
| (d) drop the `postDevice` call                         | 1 failed: "broadcasts sessionWipe once per wipe …" (0 messages)                                                                           | wipe-xtab test 1 **failed** at `wipe-xtab.spec.ts:109` ("page B castiron.navStack.v1 is gone or holds only the current empty entry"); test 2 passed                                                                                                                                                            |
| (e) `isDeviceMessage` accepts any string `source`      | 3 failed: "rejects malformed messages", "ignores malformed messages from other contexts", "ignores malformed messages on castiron-device" | not run                                                                                                                                                                                                                                                                                                        |

## Fail before, pass after (check 8)

"Before" is a build of this tree with `869f8e0c`'s `lib/broadcast.ts` and `lib/storage.ts` (the only app files the
branch changes) and the new spec; "after" is a build of `612e39ac`. The dist was rebuilt from `612e39ac` afterwards
and checked to contain `castiron-device` (same chunk hash as the first build).

| Build  | Project          | Test 1 (wipe clears page B)                                                                     | Test 2 (plain sign-out control) | Load  |
| ------ | ---------------- | ----------------------------------------------------------------------------------------------- | ------------------------------- | ----- |
| before | desktop-chromium | **failed** at `wipe-xtab.spec.ts:109` (poll message "page B castiron.navStack.v1 is gone or …") | passed                          | 53.61 |
| before | iphone-webkit    | **failed** at `:109`, same message                                                              | passed                          | 58.81 |
| after  | desktop-chromium | passed                                                                                          | passed (2 passed, 18.9 s)       | 26.69 |
| after  | iphone-webkit    | passed                                                                                          | passed (2 passed, 22.1 s)       | 25.22 |
| after  | desktop-webkit   | passed                                                                                          | passed (2 passed, 31.9 s)       | 26.89 |

Test 2 passes before and after, as a control should.

## Regression on 612e39ac (check 9)

All passed on the first attempt (`--retries=0`). The skips in `nav-back.spec.ts` are the spec's own per-project skips.

| Spec                                  | desktop-chromium                           | iphone-webkit                              |
| ------------------------------------- | ------------------------------------------ | ------------------------------------------ |
| `e2e/security/sw-and-signout.spec.ts` | 4 passed (31.2 s, load 45.88)              | 4 passed (26.9 s, load 25.31)              |
| `e2e/account-safety.spec.ts`          | 4 passed (57.0 s, load 34.93)              | 4 passed (55.7 s, load 27.02)              |
| `e2e/signout-multitab.spec.ts`        | 3 passed (31.9 s, load 40.08)              | 3 passed (28.6 s, load 29.51)              |
| `e2e/signout-inflight.spec.ts`        | 3 passed (16.7 s, load 32.44)              | 3 passed (23.9 s, load 21.24)              |
| `e2e/nav-back.spec.ts`                | 14 passed, 4 skipped (2.4 min, load 30.25) | 17 passed, 1 skipped (2.3 min, load 20.63) |

## Static checks and bundle (check 10)

- `npm run typecheck`: pass. `LINT_BASE=869f8e0c npm run lint:changed`: 5 files, 0 problems. Prettier `--check` on
  the 5 changed code files: pass. Vitest (4 files, `--maxWorkers=2`): 39 passed.
- `npm run build` then `check:bundle`: 6.38 KB headroom at `612e39ac` against 6.80 KB for a build of `869f8e0c`'s
  `lib/broadcast.ts` and `lib/storage.ts` in the same tree, so the branch costs **0.42 KB gzip** of the 200 KB
  initial-route budget. The cost is one new initial chunk, `broadcast-*.js` (0.91 KB raw, 0.44 KB gzip), which was
  lazy before and is now pulled in by `lib/storage.ts`; the other initial chunks only change hash or move by 0.01 KB.
  The author's 6.38 KB matches; CLOCK-PARSE's 6.79 KB is the same base within rounding. `perf:chunks`: pass (275
  entries in the inventory).

## Merge fit (check 11)

`git merge-tree --write-tree 612e39ac <ref>`: no conflicts with `refs/coord/batch18` (`587fd104`),
`refs/coord/batch19` (`225e1b91`), `origin/Kav1n/clock-parse` (`bfe62f82`), `origin/Kav1n/pal-note` (`07fa1bf5`),
`origin/Kav1n/catalog-notice` (`e8d62b96`), `origin/Kav1n/perf-k96c` (`46e80652`) or `origin/Kav1n/test-fd9-type`
(`5239d2be`). None of them touches `lib/storage.ts`, `lib/broadcast.ts`, `app/navStack.ts` or
`features/account/data.ts`; `test-fd9-type` changes only `e2e/security/xss-and-text.spec.ts` in that folder.

## Follow-ups

- **F-1** (privacy, K110 residual): clear a restored stack that was built before a wipe (bfcache restore, discarded
  tab, a tab that left the app), using the `nodeId` fingerprint above. Needs its own task and an SEC-15 re-check.
- **F-2** (pre-existing, outside this task): `castiron.onboarding.draft` (`features/onboarding/draft.ts`) and
  `castiron.signOutIntent` (`features/account/signOutIntent.ts`) live in `sessionStorage` but are not in
  `SESSION_KEYS`, so no wipe removes them in any tab. The draft can hold onboarding answers (profile and goal). Worth
  a decision on whether they join `SESSION_KEYS`; with this change that would also clear them in other tabs.
- m-2, m-3 and the nits can be folded into the next touch of these files; none needs its own round.

## Commands

All Playwright runs: `nice -n 10 timeout 900 dbus-run-session -- npx playwright test <spec> --project=<p> --workers=1
--retries=0 --output=test-results/wxr-… --reporter=line`, `E2E_PORT=4945`. Load is the 1-minute average at the start.

| Time (UTC)        | Load        | Command                                            | Result                       |
| ----------------- | ----------- | -------------------------------------------------- | ---------------------------- |
| 11:54:40          | 23.53       | `npm run typecheck`                                | pass                         |
| 11:55:38          | 29.43       | `LINT_BASE=869f8e0c npm run lint:changed`          | pass, 5 files                |
| 11:55:56          | 26.66       | `npx prettier --check` on the 5 changed code files | pass                         |
| 11:55:57          | 28.05       | `npx vitest run` (4 files) `--maxWorkers=2`        | 39 passed                    |
| 11:56:22          | 28.64       | `npm run build` (`612e39ac`)                       | pass                         |
| 11:56:26          | 29.15       | `npm run check:bundle`; `npm run perf:chunks`      | pass, 6.38 KB headroom; pass |
| 11:56:39          | 26.69       | wipe-xtab, desktop-chromium (after)                | 2 passed                     |
| 11:56:59          | 25.22       | wipe-xtab, iphone-webkit (after)                   | 2 passed                     |
| 11:57:24          | 26.89       | wipe-xtab, desktop-webkit (after)                  | 2 passed                     |
| 11:57:32          | 28.94       | Vitest, mutation (a)                               | 1 failed                     |
| 11:57:37          | 30.15       | Vitest, mutation (b)                               | 1 failed                     |
| 11:57:44          | 33.74       | Vitest, mutation (c1)                              | 0 failed (survives)          |
| 11:57:50          | 34.96       | Vitest, mutation (c2)                              | 1 failed                     |
| 11:57:55          | 35.93       | Vitest, mutation (d)                               | 1 failed                     |
| 11:58:02          | 38.76       | Vitest, mutation (e)                               | 3 failed                     |
| 11:58:32          | 36.04       | `npm run build` (mutation d)                       | pass                         |
| 11:58:38          | 35.87       | wipe-xtab, desktop-chromium (mutation d)           | 1 failed, 1 passed           |
| 11:59:09          | 36.82       | `npm run build` (mutation a)                       | pass                         |
| 11:59:16          | 41.42       | wipe-xtab, desktop-chromium (mutation a)           | 2 passed                     |
| 11:59:42          | 42.59       | sw-and-signout, desktop-chromium (mutation a)      | 1 failed (SEC-15), 3 passed  |
| 12:00:25          | 48.22       | `npm run build` (before)                           | pass                         |
| 12:00:32          | 53.61       | `npm run check:bundle` (before)                    | pass, 6.80 KB headroom       |
| 12:00:34          | 53.61       | wipe-xtab, desktop-chromium (before)               | 1 failed, 1 passed           |
| 12:01:14          | 58.81       | wipe-xtab, iphone-webkit (before)                  | 1 failed, 1 passed           |
| 12:02:07          | 71.99       | `npm run build` (`612e39ac` again)                 | pass                         |
| 12:07:31–12:21:11 | 20.63–45.88 | 10 regression runs (table above)                   | all passed                   |
| —                 | —           | `git merge-tree --write-tree` against 7 refs       | no conflicts                 |

The 1-minute load stayed between 20 and 72 because other projects' CI was running; the regression runs each waited
(up to 5 minutes) for a load under 35, and every result above came on the first attempt.

[html-session-storage]: https://html.spec.whatwg.org/multipage/webstorage.html#the-sessionstorage-attribute

## Fix round re-check (`a367fbbc`)

**Verdict: PASS WITH NITS** — 0 blocking, 0 major, 0 minor, 3 nits (r-n1..r-n3). m-1, m-2, m-3, n-2, n-3 and n-4 are
fixed; n-1 is left as briefed. The round is merge-ready; the nits can ride with F-1/F-2.

Scope: `git diff --stat 612e39ac..a367fbbc` touches only `apps/web/src/lib/storage.test.ts` and
`docs/notes/WIPE-XTAB.md` (commits `9c815488` tests, `a367fbbc` note). No app code, timeout, retry or worker-cap
change, so browser runs were skipped: the E2E results above (`612e39ac`) still hold for unchanged app code.

### Status of the first review's findings

- **m-1: fixed.** `WIPE-XTAB.md:75-82` adds tabs that left the app. The HTML spec link is right (sessionStorage
  belongs to the tab), and both line refs check out: `app/navStack.ts:456` is the `pagehide` listener and `:439-443`
  is `createNavStack` with `storage: sessionStore()` and `restoreOnStart`.
- **m-2: fixed.** The cross-tab test seeds every `DEVICE_KEYS` entry as `v-<index>`, snapshots them before and after,
  and asserts `localStorage.length === DEVICE_KEYS.length`. (c1) and two new mutations now fail (table below).
- **m-3: fixed.** The proposal names `docs/ARCHITECTURE.md:332-333`, the "Cross-tab signals" bullet under
  `### 3.5 State` (`:325`), and `:750`, the "Sign out, remove data" row with "this tab's" under
  `### 5.3 Account transitions` (`:737`). Both line refs and the wording match the file at `a367fbbc`.
- **n-1: left as briefed.** `WIPE-XTAB.md:194` records "Left … the 2 s poll as-is (no E2E change)" but not why (r-n1).
- **n-2: true.** `ManageFlows.tsx:679` `deleteAccount(passphrase, { keepLocalCopy })` then `:685-686`
  `if (!keepLocalCopy) await clearDeviceAfterWipe();`; sign-out reaches the same call at `:851`.
  `clearDeviceAfterWipe()` (`features/account/data.ts:114`) calls `removeDeviceSessionData()`, which posts the wipe.
- **n-3: fixed.** The new test registers, unregisters, posts (owner not called), registers a second owner, posts
  (called once, `SESSION_KEYS` null, first still not called). Mutation r1 below kills it.
- **n-4: fixed.** `WIPE-XTAB.md:71-74` now marks the WebKit page-cache claim as unverified.

### New nits

- **r-n1.** `docs/notes/WIPE-XTAB.md:194`: n-1 says the poll was left as-is but gives no reason (for example, "the
  coordinator chose to keep the E2E unchanged"). One clause would close it.
- **r-n2.** `docs/notes/WIPE-XTAB.md:75` and `:82`: "the largest non-live group" is not backed by any data, and `F-1`
  is defined only in this review (`WIPE-XTAB-review.md:213`), never in the author's note. Drop the claim and add a
  one-line definition or link.
- **r-n3.** `docs/notes/WIPE-XTAB.md:204-210`: the F-2 draft recommendation ("add it to `SESSION_KEYS`") is not
  enough on its own. `OnboardingPage.tsx:267-270` writes the in-memory draft back on every change, so the key also
  needs an owner (see the F-2 assessment below).

### F-2 assessment

- **`castiron.onboarding.draft`.** It holds every onboarding answer, including sex, birth year and month, height,
  weight, activity level, life stage, goal, goal weight, rate, macro preset and slots (`features/onboarding/draft.ts:9`,
  `:66-88`). On "Run setup again" it is seeded from the stored settings, targets and the latest logged weight
  (`load.ts:56-73`), so it can also hold data read from the database. Today only Finish
  (`OnboardingPage.tsx:332`) and Skip (`WelcomePage.tsx:35`) clear it. `clearDeviceAfterWipe()` does not, in any
  tab, including the tab that runs the wipe.
  - Exposure: tab B is mid-onboarding and tab A wipes. Tab B shows "Your data on this device was erased in another
    window. Reload to continue." (`db/DbEventBanner.tsx:22`). After Reload, `loadOnboarding()` prefers the stored
    draft (`load.ts:59`), so the pre-wipe profile and weight are shown again. Finish then writes them into the new,
    empty database. The same happens in the wiping tab itself if it left onboarding unfinished. This is user health
    data surviving a "remove data" choice.
  - Recommendation: agree with the author, as a follow-up task. Add the key to `SESSION_KEYS` and register an owner
    through `onDeviceSessionDataRemoved` in `OnboardingFlow`. The owner must reset or drop the in-memory draft;
    otherwise the effect at `OnboardingPage.tsx:267-270` writes it back on the next change. A unit test should cover
    the "wipe, then reload" read returning `null`.
- **`castiron.signOutIntent`.** It holds only `'1'` (`features/account/signOutIntent.ts:12`, `:26`). It is set
  after a sign-out that keeps data (`ManageFlows.tsx:855`) and cleared on `/account` once signed in or with no
  account (`AccountPage.tsx:153`) and on account flow pages after sign-in (`AccountFlowPage.tsx:68`).
  - Exposure: none. It holds no user data and changes only which signed-out card `/account` shows. After a wipe the
    identity is `null`, so `/account` clears it once it renders with no identity.
  - Recommendation: optional. Adding it to `SESSION_KEYS` with no owner is harmless and keeps the registry a complete
    inventory, but it should not hold up anything.

### Mutations

Each mutation was applied to `apps/web/src/lib/storage.ts`, then the file was restored with `git checkout --` and
`git diff --quiet` was checked. Command: `npx vitest run src/lib/storage.test.ts src/lib/broadcast.test.ts
--maxWorkers=2` (17 tests).

| ID  | Change                                                                       | Result                                          |
| --- | ---------------------------------------------------------------------------- | ----------------------------------------------- |
| c1  | receiver adds `removeStorage(DEVICE_KEYS[0]);`                               | killed: 1 failed (cross-tab test)               |
| c2  | receiver adds `window.localStorage.clear();`                                 | killed: 1 failed (cross-tab test)               |
| c3  | receiver adds `removeStorage(DEVICE_KEYS[DEVICE_KEYS.length - 1]);`          | killed: 1 failed (cross-tab test)               |
| r1  | `onDeviceSessionDataRemoved` drops `unsubscribeSessionWipe = null;`          | killed: 2 failed (cross-tab and re-subscribe)   |
| —   | restored file                                                                | 17 passed                                       |

### Merge fit

`git merge-tree --write-tree a367fbbc <ref>`: rc 0, no conflicts with `refs/coord/batch18` (`587fd104`),
`refs/coord/batch19` (`c665230f`), `origin/Kav1n/clock-parse` (`df08b630`), `origin/Kav1n/pal-note` (`f2f850a0`),
`origin/Kav1n/catalog-notice` (`2a956c02`), `origin/Kav1n/perf-k96c` (`46e80652`) or `origin/Kav1n/test-fd9-type`
(`5239d2be`).

### Commands (re-check)

Load is the 1-minute average at the start. No `heavy.sh`, no build, no Playwright.

| Time (UTC) | Load  | Command                                                                   | Result                  |
| ---------- | ----- | ------------------------------------------------------------------------- | ----------------------- |
| 12:42:58   | 21.19 | Vitest, mutations c1, c2, c3, r1 and restored (2 files, `--maxWorkers=2`) | all 4 killed; 17 passed |
| 12:43:36   | 27.22 | `npx prettier --check` on `storage.test.ts` and `WIPE-XTAB.md`            | pass                    |
| 12:43:37   | 27.52 | `npm run typecheck`                                                       | pass                    |
| 12:44:35   | 30.22 | `LINT_BASE=869f8e0c npm run lint:changed`                                 | pass, 5 files           |
| 12:45:00   | 31.18 | `npx vitest run apps/web/src/lib --maxWorkers=2`                          | 14 files, 93 passed     |
| 12:44:10   | —     | `git merge-tree --write-tree a367fbbc <ref>` (7 refs)                     | 0 conflicts             |
