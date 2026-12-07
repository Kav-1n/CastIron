# B8-review — Independent review of task B8 (account, settings, data, about, diagnostics, install and update)

Read `docs/task-specs/reviews/_feature-review-common.md` first and do everything in it; this file adds the task
specifics and the focus items, and wins where the two differ.

- Reviewer: **claude-sonnet-5-5-high**. Author: **gemini-4-carbon-high**. You are a different model family on purpose.
- Task: B8 (`docs/task-specs/B8.md`): `/account` and its nine flows, settings `general`, `privacy` and `storage`,
  `/data`, `/about`, `/diagnostics`, the install card and update deferral. It holds the user's account, keys and
  exports, so check the behaviour against B3's local server, not just the code.

## Where you are
- The author's worktree `{WORKTREE}` (branch `{BRANCH}`); the author has finished and is idle. Base commit (the
  parent branch when the task started): `{BASE}`. Review `git diff {BASE}...HEAD` plus `git log {BASE}..HEAD`
  instead of the integration branch the common file names. The coordinator fills in the placeholders at dispatch.
- Shell setup (`. .\scripts\env.ps1`, the PowerShell 5.1 rules) and the fixture bundles: as the common file says.

## Hard rules
- **Read-only** except `docs/notes/B8-review.md`, committed alone as `docs(notes): B8 review`. No source, test or
  config edits; no stash, reset, checkout or branch switch. Probes, downloads and screenshots go in the OS temp dir
  or `.shots/`. Accounts only on B3's local server (the root `playwright.config.ts` `webServer`); no deploys.
- Never raise or disable the auth rate limit (`rate-limit.ts`, `TRUSTED_PROXIES`, the `webServer` env); give each
  probe its own `X-Forwarded-For`, as `e2e/support/client-ip.ts` does.
- Other worktrees run Playwright too, so run `npm run ci` with a free E2E port of your own:
  `$env:E2E_PORT = 4950; npm run ci` (try 4951, 4952 … if it is busy). Say which port you used.

## Read (besides the common list)
- Everything under B8.md "Read" (lines 19–28); `docs/KNOWN_ISSUES.md` K5, K12, K17; `docs/task-specs/A1x.md`
  C.1, C.4 and C.5 (lines 156–162, 205–208, 209–212); B4a.md:118–120; B4b.md:59–70, 96–108, 149–152.
- `docs/notes/S1-review.md` issues 7, 12–17, 25–27, 30 and Re-review 1 #3; `docs/notes/S1.md` follow-ups 8, 14 and
  fix-round-2 rows B9, B10. The spec was fixed for these; the code must not bring them back.

## Do (focus items, in addition to the common checks)
1. **Routes and the network boundary (B8.md:31–38, 64–66).** `$flow` takes the nine values through a plain guard, not
   Zod (`/account/foo` is not-found); signed out, the signed-in-only flows redirect to `/account`, and signed in,
   `signup`, `signin` and `recover` do. Grep `features/account` and `features/settings` for `fetch(`, `/api/` and
   `crypto.subtle`: every request goes through B4b's `sync/index.ts`, and code that touches key material is a
   **blocker**. Offline, the Route 3 banner shows and submits are disabled; an unknown B4b result shows the generic
   error and is logged.
2. **Fields, passphrase and kit (B8.md:67–76; S1-review 13).** Feedback comes only from `checkUsername` (core's six
   reasons, `invalid_characters` among them; `.alice`, `al__ice`, `admin` refused; `Alice` → `alice`),
   `checkPassphrase` and `DeviceName.safeParse` (100 code points with emoji pass; 101, blank and control characters
   fail), never the author's regex. A generated passphrase is six words joined by single spaces. The kit: six
   `--font-mono` groups, a .txt without the passphrase (open it), re-typed groups pass in lowercase, with spaces or
   with `O`/`I`/`L`. `recoveryKitCheckedAt` is set after exactly signup, recover, kit check, kit rotation, reset.
3. **`/account` and AC-6 (B8.md:57–62; S1-review 25).** The meter (`fetchAccountSummary()`) shows only on
   `/account` and hides offline. The kit check is due only when `recoveryKitCheckedAt` is set and 90+ days old and
   the snooze has passed (`null` and 89 days are not due, 90 is), with no request made; "Remind me later" snoozes 14
   days; the Route 2 card and Today's `account.kitCheck` (order 10) open `/account/kit`; verifying clears both.
4. **Error copy and A1x C.1 (B8.md:92–110; S1-review 12, 30).** `errorCopy` is a `Record<ErrorCode, …>` (a new code
   fails typecheck) with six distinct `unauthorized` lines, all listed in content.md §4.2 now. The
   pipeline answers 426, 400, 413 and 403 before any handler, signed out too: with `page.route` (B3's error body),
   answer a sign-in and a passphrase change with 426, 400, 413, 403, 401 and 429; each shows its own copy (401 by
   context; a 426 never reads "wasn't recognised"), 403 is not retried, raw codes reach only `log()`. A real POST
   with B4b's version headers, JSON and a foreign `Origin` gets 403 `forbidden` (without the headers: 426). Lockout:
   `Retry-After` 0, 60, 900, 3,600, missing → "1 minute", "1 minute", "15 minutes", "60 minutes", "a few minutes".
5. **Auth E2E (B8.md:195–199; S1.md row B10).** Every B8 spec that calls the auth API uses
   `e2e/support/client-ip.ts`; the deliberate-429 test has its own fixed address. A changed limit, `TRUSTED_PROXIES`
   or `webServer` env, or a retry or skip that hides a 429, is a **blocker**. A test that sends over 10 auth
   requests in 60 s from one address (AC-4 chains five flows) will flake: report it.
6. **The nine flows (B8.md:77–91; ARCHITECTURE.md:569).** Walk AC-1, AC-2 and AC-4 by hand too. `signup_closed`
   keeps the user local; Merge is the default, and "Use my account's data…" keeps photos while the box stays
   checked; recover signs the second context out; the kit page renders all four `verifyRecoveryKit` results, and
   rotation asks for the passphrase; Revoke shows "Session revoked", `not_found` its line plus a refresh, and the
   current session signs out instead; reset needs `resetConfirmation(username)` (trimmed); delete can keep a local
   copy. "Remove all data from this device", confirmed again, leaves no database and no registered `castiron.*` key
   (`indexedDB.databases()`, `localStorage`), also with a second tab open.
7. **Export (B8.md:112–123; S1-review 16, 17).** The plaintext notice is exact. Every file goes through
   `download.ts`: share only when `canShare({ files })`, else `<a download>`; revoke at 60 s, never right after
   `click()`; a cancelled share (`AbortError`) is silent. ZIP: `fflate` loads on demand (not in the initial chunk),
   stored entries named through `isDay`, `PHOTO_POSES` and `UUID_RE` (others skipped and logged, with a test),
   `photos.json`, "No photos stored" at 0, progress over 20, a byte-identical `unzipSync` round trip.
8. **Import (B8.md:124–138; S1-review 16, 27; K17).** Over 100 MB is refused unread (no `file.text()`), over 5 MB
   parses in `parse.worker.ts`, over 250,000 records is refused; preview counts, an indeterminate progressbar and
   each report line. B4a's guards are not copied (only the CSV path uses `MAX_RECORD_BYTES`); an oversized record
   and a cross-table id leave nothing in the outbox while signed in. CSV: quoted newlines, CRLF, BOM, both header
   sets, the 25 MB and 100,000-row caps, workouts over 40 exercises or `MAX_RECORD_BYTES` skipped and listed, an
   unmatched name's ComboBox, one `putMany` whose Undo removes everything.
9. **About, licences, diagnostics (B8.md:140–158; S1-review 26; Re-review 1 #3; A1x C.5).** The version comes from
   the root `package.json`; both about pages work offline. Rerun `scripts/gen-oss-notices.mjs` and diff: `zod` and
   `fflate` in, `@castiron/*` and dev-only packages out; the completeness test fails on a missing one. The report
   omits a seeded canary passphrase, recovery key, username and record value; `nodeId` is 4 hex digits. **Clear
   caches**, in the built preview with the service worker in control and a runtime cache present, keeps every
   `workbox-precache-*` in `caches.keys()` (deleting it is a **blocker**) and drops the runtime caches; `foodCache`
   empties, user data stays, an offline reload works. "Reload data bundles" is hidden until `reloadCatalog` exists.
10. **Updates and install (B8.md:160–172; S1-review 14; S1.md row B9).** `checkForUpdate()` runs at start and on
    becoming visible, at most hourly; one `<UpdateDeferralProbe>` per hook, none in a loop. With an update waiting
    in a workout (rebuild the preview): no toast, nothing above `ActiveWorkoutBar`, at most one polite announcement,
    `applyUpdate()` a no-op, and the bar says "Update installs after your workout" through U1f's `useUpdateWaiting()`
    (the `pwa.ts` line feeding `lib/updateStatus.ts` stays); after Finish, "Update ready · Restart" works. The
    install card shows on iOS Safari outside standalone, after onboarding, unless dismissed (`dismissInstall(30)`).
11. **Settings, contributions, scope (B8.md:40–55, 174–176, 203–211; S1-review 7, 15).** "Week starts on" is the
    only week-start control; shortcuts use `read/writeBooleanStorage` and never import `app/commands.tsx`; no theme
    control; the exact Open Food Facts sentence. No `moreLinks`, quick actions or commands; one new `DEVICE_KEYS`
    entry (`castiron.kitCheck.snoozedUntil`). `lib/install.ts`, `lib/updateStatus.ts` and `clearFoodCache` come
    from `{BASE}` (`git show`), never a local copy; report any that `{BASE}` lacks as a dependency gap
    (`reloadCatalog` may be absent). `app/` and `vite.config.ts` change only as Allowed paths lists.

## Output: `docs/notes/B8-review.md`
- First line `VERDICT: PASS` or `VERDICT: FIX NEEDED`; then the `npm run ci` result (with the port), the coverage of
  `features/settings/**` and `features/account/**`, and the initial-route gzip size without `fflate` and the notices.
- Numbered issues, most severe first, each with **severity** (blocker / major / minor / nit), **file:line**, **what
  is wrong**, **evidence** and **suggested fix**; then the rest of the common Output list (missing deliverables,
  `ui/` candidates and deviations, "Checked and fine", **unverified** items such as Web Share and downloads in an
  iPhone Home Screen app and Argon2id timing on a phone (K5), and the deploy-only items (K12)).
- Time box: 90–120 minutes (largest feature, real server journeys); the `worker_done` report: as the common file.
