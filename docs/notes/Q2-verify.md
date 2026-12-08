VERDICT: PASS

# Q2-verify: independent verification of the Q2 security review

Verifier: Antigravity worker, task Q2-verify, branch `Kav1n/q2-verify` (697b0cd = Q2 a26e3fb + `--no-ff` merge of
integration f4154ef). Q2's own base is d0e3fa3. Every run below is on 697b0cd, so it also shows the Q2 tests hold on
current integration code. Logs are in `.shots/Q2-verify/` (gitignored, not committed).

## Summary

- The evidence holds: scope, static checks, the 56 + 2 unit tests and all 4 browser specs (Chromium, and WebKit for
  CSP and service worker) reproduce exactly the author's numbers on current code.
- All three findings reproduce by hand, outside their marked tests, and Low is the right severity for each.
- All four markers carry their `// Q2-FINDING-n` comment and fail on the finding's own assertion when unmarked.
- 17 PASS controls spot-checked against code and the installed libraries: none should be PARTIAL or FAIL.
- Three controls broken in product code one at a time; each matching security test failed; tree restored clean.
- No medium-or-higher issue missed. One new Low finding (IPv6 rate-limit keying), one Info observation.
- Issues: 0 blocker, 0 major, 3 minor, 6 nit. Eight §8 checklist mismatches for L1 (section 6).
- My count: **0 open critical, 0 open high. GO for first deploy** from a security standpoint, once the §8 checklist
  is corrected as in section 6 and run with the user's approval.

## 1. Commands run and results

Every bash session started with the AGENTS.md line plus `export E2E_PORT=4990`.

| # | Command | Result |
|---|---|---|
| 1 | `git diff --stat d0e3fa3 a26e3fb` | 14 files added, 4393 insertions, 0 deletions |
| 2 | `npx prettier --check <the 14 files>` | "All matched files use Prettier code style!", exit 0 |
| 2 | `LINT_BASE=f4154ef npm run lint:changed` | 12 files linted, exit 0 |
| 2 | `npm run typecheck` | exit 0 (all workspaces, root, e2e tsconfig) |
| 3 | `npx vitest run <8 security files> --maxWorkers=2` | 8 files passed; 56 passed, 2 expected fail (58); 33 s |
| 3 | `git grep -l "SEC-"` over test files | only the 12 Q2 files; nothing left out |
| 4 | `npm run build` (once) | built, `dist/sw.js` generated (318 precache entries) |
| 4 | csp.spec.ts, desktop-chromium, `--workers=1` | 1 passed |
| 4 | xss-and-text.spec.ts, desktop-chromium | 1 passed, 1 skipped (Q2-FINDING-3 fixme) |
| 4 | sw-and-signout.spec.ts, desktop-chromium | 3 passed, 1 skipped (Q2-FINDING-2 fixme) |
| 4 | privacy-and-ask-ai.spec.ts, desktop-chromium | 2 passed |
| 4 | csp.spec.ts, iphone-webkit, `nice -n 10` | 1 passed |
| 4 | sw-and-signout.spec.ts, iphone-webkit, `nice -n 10` | 3 passed, 1 skipped |
| 5 | ESLint probes (`ESLint#lintText`, see 5.1) | Q2-1 reproduced |
| 5 | Temporary Playwright probe spec (deleted after the run) | Q2-2 and Q2-3 reproduced |
| 6 | 4 markers unmarked one at a time, then `git checkout` | each fails on the finding's assertion |
| 8 | 3 product-code breaks, matching test, `git checkout` | each test fails; `git status --short` clean |

All E2E runs were under `timeout` (900 s Chromium, 1200 s WebKit); none timed out, no flake, no retry needed.

## 2. Checks 1 to 10

### Check 1. Scope: PASS

`git diff --stat d0e3fa3 a26e3fb` lists exactly 14 added files, all inside the Allowed paths:
8 `*.security.test.ts`, 4 `e2e/security/*.spec.ts`, `docs/security/Q2-report.md`, `docs/notes/Q2.md`.
No app, server, package, config, existing test, `package.json` or lockfile change. Commits abf73db, a26e3fb.

### Check 2. Static: PASS

Prettier, `lint:changed` (base f4154ef) and `typecheck` all exit 0 (table above).

### Check 3. Unit evidence: PASS

The 8 files from the note (item 3) give 56 passed and 2 expected fail, identical to the author. The two expected
failures are the Q2-FINDING-1 and Q2-FINDING-2 `it.fails`. No other test file carries a `SEC-` tag.

### Check 4. Browser evidence: PASS

Per project and spec: 7 passed and 2 skipped (the two fixmes), on desktop-chromium. The author's 3x run on 3
projects (63 passed, 18 skipped) is exactly 7 x 3 x 3 and 2 x 3 x 3, so the numbers agree. On iphone-webkit,
csp.spec.ts (1 passed) and sw-and-signout.spec.ts (3 passed, 1 skipped) hold for Safari's CSP and service worker.

### Check 5. Findings reproduced by hand

**5.1 Q2-1 (ESLint does not ban `dangerouslySetInnerHTML` or `eval`).** Reproduced. The CLI's `--stdin` read no
input in this sandbox (a syntax-error control also exited 0 with no message), so the probe uses `ESLint#lintText`
with `filePath: apps/web/src/main.tsx`, which is what `--stdin --stdin-filename` calls (`.shots/Q2-verify/
eslint-probe.mjs`). Results: syntax-error control → fatal; `<div dangerouslySetInnerHTML=…>` → no message;
`eval(s)` → no message; `(0, eval)(s)` → no message; `el.innerHTML = s` → no message; `new Function(s)` →
`@typescript-eslint/no-implied-eval`; `import { z } from 'zod'` control → `no-restricted-imports`.
`git grep` finds no `dangerouslySetInnerHTML`, `eval(`, `innerHTML =`, `insertAdjacentHTML` or `document.write`
in `apps/*/src` or `packages/*/src` today.
Severity Low is right. Impact: a regression guard is missing; nothing exploitable ships, and the CSP (no
`unsafe-eval`, no `unsafe-inline`) blocks eval and injected scripts at run time anyway.

**5.2 Q2-2 (full 16-hex nodeId in diagnostics).** Reproduced on desktop-chromium after a real sign-up and sync:
`meta.nodeId = 020e0cc54c713c50`; the /diagnostics page text contains it (true); the Copy report text contains it
(true), as `"clock": "1796726899054-0000-020e0cc54c713c50"` next to `"nodeIdPrefix": "020e"`. Without an account
the page still shows the HLC clock (the unmarked fixme test in check 6 fails on it).
Severity Low is right. Impact: a random per-install id (8 bytes, renewed on "remove data") leaks into a report the
user pastes into a bug ticket; it links reports from one install but holds no content, key or identity.

**5.3 Q2-3 (horizontal overflow at 390 px).** Reproduced at 390x844 on desktop-chromium:
- /body with a 400-char unbroken weigh-in note: scrollWidth 4651, clientWidth 390, **overflow 4261 px**
  (the author saw 3732 px on d0e3fa3; integration made it wider).
- /account/sessions with a 100-char unbroken device name (the protocol maximum): scrollWidth 1165, clientWidth
  390, **overflow 775 px** (author: 505 px).
`WeighInHistory.tsx:124` already has `break-words`, but inside the auto-layout table cell it does not constrain
the column; `ManageFlows.tsx:371` has no wrap rule.
Severity Low is right. Impact: layout only, self-inflicted (the user's own note or device name); no script runs,
the text renders as text.

### Check 6. Markers: PASS (two weak markers, see issues 1 and 2)

Each marker, its comment, and the result with the marker removed:
- Q2-FINDING-1 `it.fails` eslint.security.test.ts:44, comment at :41-43. Fails at :50
  `expected 0 to be greater than 0` (the `dangerouslySetInnerHTML` assertion).
- Q2-FINDING-2 `it.fails` diagnostics.security.test.ts:121, comment at :118-120. Fails at :166
  `not to contain '0479a98bb823efe5'`; the setup assertions at :127-128 pass.
- Q2-FINDING-2 `test.fixme` sw-and-signout.spec.ts:329, comment at :327-328. Fails at :354
  `expect(bodyText).not.toContain("fa9616bf50049450")`.
- Q2-FINDING-3 `test.fixme` xss-and-text.spec.ts:291, comment at :287-290. Fails at :313 (helper :40)
  `scrollWidth (4651) > clientWidth (390)`.

None failed on setup (no timeout, no missing selector). Each file was restored with `git checkout -- <file>`, and
`git status --short` was empty after each.

The sw-and-signout.spec.ts:329 fixme is the **first statement** of its test body, so no assertion before it runs
(there is none before it). The same holds for xss-and-text.spec.ts:291. With `test.fixme(true, …)` the whole test
is skipped; nothing in the body executes.

In eslint.security.test.ts the `eval` assertion (:52-53) sits after the failing `dangerouslySetInnerHTML` one, so
with `.fails` it never runs; the probe in 5.1 confirms `eval` is not banned either, so the marker is still right.

### Check 7. PASS spot checks: 17 read, all hold

Each control, the code read, and the verdict:
- SEC-12 originCheck: pipeline.ts:157-170 checks every method but GET/HEAD (OPTIONS too); a present Origin must
  equal ORIGIN; an absent Origin needs `Sec-Fetch-Site: same-origin`. PASS. Hono 4.13.23 `csrf()`
  (node_modules/hono/dist/middleware/csrf) skips GET/HEAD/OPTIONS and every non-form content type and passes on
  Sec-Fetch-Site OR Origin, so "strictly stronger" is true.
- SEC-12 hostCheck: pipeline.ts:81-106 (Node only). PASS. The test covers all 12 non-GET routes (checked against
  the route list).
- SEC-20 cookie: auth/session.ts:103-117 sets HttpOnly, Secure when `__Host-sid`, SameSite Strict, Path /, no
  Domain; `sid` only in development on http loopback. PASS.
- SEC-21/22 sessions: 32-byte token, only SHA-256 stored; 60 d sliding, 400 d absolute, hourly touch; passphrase
  change revokes others; recovery revokes all. PASS.
- SEC-14 rate limits: rate-limit.ts, 10 per fixed 60 s window per IP on prelogin, register, login, recover/start;
  per-user 10 per 15 min with a doubling lock (cap 1 h). PASS (see new finding Q2V-1 for IPv6).
- SEC-3 IP HMAC: secrets.ts:65-66 key = `prefix:` + base64url(HMAC(PEPPER, `prefix|value`)). PASS, matches the
  report.
- SEC-14 XFF trust: client-ip.ts uses the socket address unless the peer is in TRUSTED_PROXIES, then walks right to
  left; unset = trust none. PASS.
- SEC-2 Argon2id: crypto.worker.ts:192-205 with protocol.ts:182 `m=65536 KiB, t=3, p=1`; the server schema accepts
  only V1_KDF. PASS.
- SEC-8 record AAD: crypto.worker.ts:367-369 AAD = `castiron:rec:v1|userId|recordId|dekGen`; the table is inside
  the ciphertext and checked against `expectedTable` (:437). PASS. Binds owner, id and key generation; a blob
  moved between records or users fails.
- SEC-15 DEK at rest: db/keys.ts:48 refuses an extractable key; crypto.worker.ts:357-363 unwraps a non-extractable
  copy. PASS.
- SEC-9 SW prompt update: sw.ts:65-70 calls `skipWaiting` only on a `SKIP_WAITING` message; the built dist/sw.js
  has the same single call. PASS.
- SEC-6 SW and /api: dataRoutes.ts:23,31-33, /api and cross-origin never routed; the navigation denylist covers
  /api and /data. PASS (also covers check 9).
- SEC-19/24 headers: security-headers.ts and public/_headers carry identical CSP, HSTS and Permissions-Policy;
  loopback http drops only HSTS and `upgrade-insecure-requests`. PASS (see issue 6 on test strength).
- SEC-29 import: transfer.ts:417-440, 100 M char cap, `Object.hasOwn`, a Map keyed by known table names only
  (`__proto__` and `constructor` never index an object), per-record MAX_RECORD_BYTES. PASS.
- SEC-30 CSV parser: csv.ts:9-33, 25 MiB and 100 000 row caps. PASS.
- SEC-34 CSV export: transfer.ts:570-588 prefixes `'` on text starting `= + - @ \t \r` (OWASP list); numbers stay
  numbers. PASS.
- SEC-18/35 log redaction: lib/log.ts:60-123 redacts sensitive keys, free-form strings must match a code pattern,
  objects are dropped. PASS (SEC-35 stays PARTIAL for Q2-2).
- SEC-40 recovery kit: AuthFlows.tsx:179 registers first; RecoveryKitStep.tsx:125-130 `useBlocker` with
  `enableBeforeUnload`; groups picked with `crypto.getRandomValues` (:59). PASS, with the documented ADR deviation
  (issue 8).
- SEC-15 sign-out wipe: sync/account.ts:312-317 stops sync, terminates the crypto worker, and `deleteDatabase()`
  (db/account.ts:126-133) deletes the DB and every `DEVICE_KEYS` entry. PASS (Info Q2V-2 on Cache Storage).
- SEC-31 safeReturnTo: returnTo.ts:22-29 requires the `/food/` prefix, no `//`, no backslash, no whitespace or
  control chars, 512 max, never decoded. PASS.
- SEC-26/41 query scoping: every statement in push.ts and pull.ts binds `user_id = ?1` from the session; the PK is
  `(user_id, id)`. PASS.

### Check 8. Test strength: PASS (3 of 3 breaks caught)

Each break (local only, reverted), the test run, and the result:
1. auth/session.ts:112 `httpOnly: true` → `false`; api.security.test.ts `-t SEC-20`: 2 failed (node-sqlite and
   d1), `expected '__Host-sid=…' to contain 'HttpOnly'`.
2. pipeline.ts:166 `origin === config.origin` → `origin.length > 0`; api.security.test.ts `-t SEC-12`: 2 failed,
   `POST /api/auth/prelogin wrong Origin: expected 400 to be 403`.
3. security-headers.ts, delete `"frame-ancestors 'none'"`; headers-config.security.test.ts: 6 failed (the SEC-19
   directive check and 5 Worker SEC-24 cases), 13 passed.

After each, `git checkout -- <file>` and `git status --short` printed nothing. Diffs and output are in
`.shots/Q2-verify/break{1,2,3}.log`. The 13 that still passed in break 3 include the Node SEC-24 cases (issue 6).

### Check 9. Missed issues (about 25 minutes)

New findings are in section 4. Probed with no finding:
- Sync push and pull authorization: every query in push.ts and pull.ts binds the session's `user_id`; SEC-26 test
  (api.security.test.ts:763-860) shows Bob cannot pull Alice's record, a same-id push lands in Bob's partition,
  a body `userId` is a 400, and a cross-user session revoke is a 404.
- Session rotation: a new token on every login; passphrase change revokes other sessions; recovery revokes all.
- Logout and account deletion: DELETE /api/account needs a fresh `authKey` (queries.ts:400) and cascades
  (`ON DELETE CASCADE` on every child table; node-sqlite sets `PRAGMA foreign_keys = ON`, D1 enforces by default).
- Request size: `bodyLimit` 1 MiB on every /api route, auth included (pipeline.ts:128-140).
- X-Forwarded-For on Node: ignored unless the socket peer is listed in TRUSTED_PROXIES (exact IPs, no CIDR).
- Backup modes: temp file `0600` with `wx`, `chmod 0600`, folder created `0700` (jobs/backup.ts:193-219). A
  pre-existing folder keeps its own mode; self-hosting.md:267 says exactly that, and files stay 0600.
- Service worker never caches /api (check 7).
- CSV export formula cells (check 7).
- Open Food Facts JSON: parsed with zod (off/schema.ts), rendered as React text; `img-src` blocks remote images;
  the SEC-10 E2E feeds markup and 10 000-char strings through OFF search.

### Check 10. Docs

- Count: 41 rows; 34 PASS + 0 FAIL + 3 PARTIAL + 3 NOT TESTABLE LOCALLY + 1 NOT TESTED = 41. Matches §1.
- PARTIAL → finding → marked test: SEC-10 → Q2-3 → xss fixme; SEC-11 → Q2-1 → eslint `it.fails`;
  SEC-35 → Q2-2 → diagnostics `it.fails` and sw fixme. Complete.
- Numbers: unit 56 + 2 and E2E 63/18 agree with my runs (checks 3 and 4).
- §8 checklist: eight mismatches, section 6.
- The four doc-versus-code discrepancies (report §7.3 1-3 and the note's 4th) are all real. Line citations:
  - ADR-0005 §4: the text is at **lines 60-62**, not "56-57" (wrong at d0e3fa3 too). Issue 7.
  - ADR-0005 §5 line 97 and amendment 185-190: correct.
  - ARCHITECTURE §17 "line 1562" and §13 XSS row "line 1460": correct at d0e3fa3, but **1564 and 1462** on
    current integration (f4154ef). L1 should use the new numbers.

## 3. Issues

1. **minor**, e2e/security/xss-and-text.spec.ts:284-314. The Q2-FINDING-3 test title and comment cover
   /account/sessions, but the body checks only /body; fixing /body alone would turn it green with sessions still
   overflowing. Evidence: probe, sessions overflow 775 px. Fix: add a sign-up with a 100-char unbroken device name
   and an overflow check on /account/sessions.
2. **minor**, e2e/security/sw-and-signout.spec.ts:324-355. The Q2-FINDING-2 E2E title says "screen and Copy
   report", but it reads only the page body; the Copy report is covered only by the unit `it.fails`. Evidence:
   probe, the report contains the full nodeId. Fix: capture `navigator.clipboard.writeText` as the SEC-18 test at
   :269-277 does and assert on it too.
3. **minor**, docs/security/Q2-report.md §8. The First-Deploy Checklist has gaps and one wrong expectation that L1
   would copy. Evidence: section 6. Fix: apply section 6 before L1 copies it.
4. **nit**, diagnostics.security.test.ts:121-168. The unit `it.fails` passes `clock` into `buildDiagnosticsReport`
   itself, so it tests the builder, not the page's collector. Fix: fine as is with issue 2 fixed; or call the
   collector.
5. **nit**, eslint.security.test.ts:44-55. One `it.fails` covers two bans; once `dangerouslySetInnerHTML` is
   banned, a missing `no-eval` still keeps the test failing, but one fixed ban cannot be seen alone. Fix: split
   into two `it.fails`.
6. **nit**, headers-config.security.test.ts (Node SEC-24 cases). The Node cases compare served headers with the
   module's own `SECURITY_HEADERS`, so they cannot catch a wrong value; only SEC-19 and the Worker/_headers drift
   catch it. Evidence: break 3, Node cases stayed green. Fix: compare Node responses with the literal ADR-0005 §7
   strings.
7. **nit**, Q2-report.md §7.3 item 1 and notes/Q2.md discrepancy 1. ADR-0005 §4 is cited as lines 56-57; the text
   is at 60-62 (`grep -n`). Fix the line numbers.
8. **nit**, Q2-report.md SEC-40 row. Cites RecoveryKitStep.tsx:48-95; the `useBlocker` gate is at :125-130. The
   residual (tab closed after `register`, before the kit is confirmed) is not stated; the kit can be re-issued
   from /account. Fix: cite :125-130 and add the residual to §7.2.
9. **nit**, Q2-report.md and notes/Q2.md have 117 and 40 lines over 120 characters; other repo docs wrap at 120
   (`awk 'length > 120'`). Fix: rewrap prose (tables can stay).

## 4. New security findings

**Q2V-1 (Low, CWE-307 / CWE-770): the per-IP auth rate limit is keyed on the full IPv6 address.**
`rate-limit.ts:47` keys on `clientIp(c)` as is; on Cloudflare that is the full `CF-Connecting-IP`, and on Node the
socket or forwarded address. One home or cloud connection usually holds a whole IPv6 /64, so an attacker can
rotate addresses and skip the 10 per minute limit on prelogin, register, login and recover/start. The per-username
limit (10 per 15 min, doubling lock to 1 h) still bounds online guessing against one account, the client-side
Argon2id makes each guess cost the attacker, and `ALLOW_SIGNUP`/`MAX_USERS` cap sign-up spam, hence Low.
No doc mentions IPv6. Fix: key IPv6 clients by their /64 prefix (and keep IPv4 per address); add a client-ip test.

**Q2V-2 (Info): "Remove all data from this device" leaves Cache Storage.** `deleteDatabase()` removes the
IndexedDB database and device keys, but not the Workbox precache, the `upc-<release>` shard caches or Workbox's
`workbox-expiration` database. The shards are public data; their names show only which 1/1000 barcode buckets were
looked up. ARCH §5.3 promises only the database and device keys, so this is not a broken control. Optional fix:
delete the `upc-*` caches on remove-data.

## 5. Checked and fine

Scope; Prettier, lint, typecheck; all unit and browser evidence on current code; the three findings and their
severity; all four markers; the 17 PASS controls in check 7; Hono `csrf()` claim against node_modules; the three
control breaks; sync authorization; session lifecycle; deletion cascade; body limits; XFF trust; backup modes;
CSV export; OFF rendering; the 41-control count; HSTS, Permissions-Policy, CSP and Cache-Control strings in the
checklist match `_headers` and `security-headers.ts` character for character; cookie name `__Host-sid`;
`PEPPER`/`WRAP_KEY` format (32 bytes, 43-char unpadded base64url, config.ts:48-53); `config_invalid` event name
(worker.ts:94); rate-limit key format `ip:<base64url>` (secrets.ts:66); `/index.html` 307 and the 404 `no-store`
answers (spa.ts:93,101; headers-config test cases).

## 6. §8 First-Deploy Checklist mismatches (for L1, deploy-cloudflare.md §4)

1. **Missing D1 creation.** `apps/server/wrangler.jsonc` has `database_id` all zeros. The checklist goes straight
   to `wrangler d1 migrations apply castiron --remote` (item 4). deploy-cloudflare.md §3 first runs
   `npx wrangler d1 create castiron --no-update-config` and pastes the id into `d1_databases[0].database_id`.
2. **Missing login and deploy steps.** No `npx wrangler login` (a user step: the browser sign-in) and no
   `npx wrangler deploy`; deploy-cloudflare.md has both. Commands also run from `apps/server` with `npx`.
3. **Item 8 rate-limit expectation.** The limiter uses fixed clock-minute windows (`rate-limit.ts:25-26`,
   `Math.floor(now / 60000)`), not a rolling 60 s. "11 requests within 60 s → the 11th is 429" fails when the burst
   straddles a minute boundary. Write "11 requests inside one clock minute (start right after :00)", as
   deploy-cloudflare.md §5 item 4 does ("10 auth requests per clock minute per address").
4. **Item 2 `ORIGIN`.** Correct that `ORIGIN` must be added (it is absent from `vars`), but say "add" and show the
   `vars` block as deploy-cloudflare.md step 3.4 does; the Worker refuses to start without it (config.ts:101-121).
5. **Item 2 sign-up policy.** The checklist says `ALLOW_SIGNUP` "false after owner signup". deploy-cloudflare.md
   ships the first deploy with `"false"` and opens it only after the Access check (preview, `MAX_USERS` 3) or uses
   `"true"` with `MAX_USERS` 1 (personal). Align to the doc's sequence.
6. **Item 6 path.** `GET /data/missing` vs the doc's `/data/missing.json`; both 404, but use one path.
7. **No cron check.** wrangler.jsonc schedules `17 3 * * *` (session, token and rate-limit cleanup); the doc checks
   it in Trigger Events. Add it.
8. **Item 9 Argon2id wording.** "64 MiB, t=3" matches protocol.ts:182 (`m=65536` KiB). Fine; but item 9 has no
   expected value for the camera and share-sheet checks. Point to `docs/qa/` real-iPhone checklist when it exists.

Strings verified as matching code exactly: `Strict-Transport-Security: max-age=63072000; includeSubDomains`;
`Permissions-Policy: camera=(self), microphone=(), geolocation=(), payment=(), usb=()`; `Cache-Control: no-cache` on
`/`, `/index.html`, `/sw.js`, `/manifest.webmanifest`, `/data/manifest.json` (with `! Cache-Control`);
`public, max-age=31536000, immutable` on `/assets/*` and `/data/*`; `no-store` on /api (pipeline.ts:31).

## 7. Not verified

- Live Cloudflare deploy, real iPhone, Web Push (B9): as the report says, not testable locally.
- ESLint `--stdin` CLI path itself: the sandbox's stdin reached ESLint empty; `lintText` was used instead.
- SEC-13 timing medians: the unit test ran (part of the 56) but I did not repeat the timing study by hand.
- `npm run audit` and the lockfile install-script claims (SEC-17): not re-run; out of the brief's checks.
- WebKit for xss-and-text and privacy-and-ask-ai: not run, per the brief.

## 8. Counts and decision

Open after Q2 and this verification: 0 critical, 0 high, 0 medium, 4 low (Q2-1, Q2-2, Q2-3, Q2V-1), 1 info (Q2V-2).
**GO** for first deploy from a security standpoint, with the §8 checklist corrected per section 6 and the user's
explicit approval for the deploy.

## 9. Re-check of the Q2 fix round

VERDICT: PASS

Branch `Kav1n/q2-fix` at `dcf1dd6` (code `1ab2b48`, tests `69dbff8`, docs `dcf1dd6`; base `a6c50bf`), merged into
`Kav1n/q2-verify` at `40a4f2b` (clean merge, `package-lock.json` unchanged, `npm run data:ensure` exit 0). Re-checked
on 2026-12-08 against section 4 and section 6 of this note and the fix brief. Scratch evidence is in the gitignored
`.shots/Q2-recheck/` folder (logs named below); nothing from it is committed.

Open after the fix round: 0 critical, 0 high, 0 medium, 1 low (R-1), 6 info (R-2 to R-7). None of them blocks the
merge. Q2-1, Q2-2, Q2-3, Q2V-1 and Q2V-2 are fixed, and each repro from section 4 is gone.

### 9.1 Findings

**R-1 (Low, check 7). The new `0600` step stops the Node server from starting when it cannot chmod the DB file.**

- Where: `apps/server/src/db/node-sqlite.ts:19-32` (`ensurePrivateDbMode`), called from `createNodeSqliteDb`
  (`:39`), which `apps/server/src/node.ts:60` calls at startup.
- Evidence: `openSync(path, 'a', 0o600)` throws `EACCES` on a read-only DB file (probe
  `.shots/Q2-recheck/sqlite-mode-probe.ts`, log `sqlite-mode.log`: "readonly own file: THROWS EACCES"). `chmodSync`
  needs the caller to own the file (chmod(2): `EPERM` otherwise). So a DB file owned by another user but
  group-writable stops the server at startup with an uncaught `EPERM`, where `a6c50bf` opened it. Not reproduced
  for the other-owner case: that needs a file owned by another user, which needs root here. On a file the server
  owns, a `0664` file comes out `0600` (same probe).
- Impact: the server fails closed with a stack trace. No data is exposed. It affects only self-hosted setups where
  the server user differs from the file owner (a container volume with a different uid, for example). The repo has
  no Dockerfile yet.
- Fix: catch `EPERM` and `EACCES` from the `chmodSync` calls only, log one warning event (for example
  `db_mode_unchanged` with the octal mode and no path) and go on. Or keep the crash and say in
  `docs/self-hosting.md` (L1) that the server user must own the DB file. Either way, add a unit test.

**R-2 (Info, check 5). The rewritten SEC rows dropped some evidence.**

- `docs/security/Q2-report.md:90` (SEC-10) no longer cites `FoodRow.tsx:66-75`,
  `e2e/security/privacy-and-ask-ai.spec.ts` (`[SEC-10]`), or the code reading of `FoodRow.tsx:66` and
  `ExercisesPage.tsx:244`. Those are still the evidence for the food-name and exercise-name XSS part of SEC-10.
- `:94` (SEC-14) shortened the lockout ladder from `15 m → 30 m → 1 h` to "`15 m` → `1 h` cap" and dropped "IP
  parsing" after `TRUSTED_PROXIES`. It also still says "`10 / 60 s`", where §8 now correctly says "clock minute".
- `:108` (SEC-28) replaced `apps/server/src/misconfigured.ts:9-16` (the Worker 500 on bad config) with the new
  `node-sqlite.ts` citation instead of adding it next to it.
- Fix: put the three dropped citations back and write `15 m → 30 m → 1 h` and "10 per clock minute". No verdict
  changes.

**R-3 (Info, check 6). On `/body` the page still scrolls sideways at 200% text, with or without a note.**

- Probe (`.shots/Q2-recheck/probe/q2recheck.spec.ts`, desktop-chromium, log `probe-chromium.log`): with a
  400-character note, `scrollWidth` is 390 at 390 px and 320 at 320 px (no overflow). At 200% root text it is 571
  at both widths, and the same 571 with no note at all. The elements past the right edge are the header actions
  (`div.flex shrink-0 …`, right edge 545) and the uPlot chart (right edge 325 at 320 px). The weigh-in table
  (right edge 615) scrolls inside its own `overflow-x-auto` wrapper (`WeighInHistory.tsx:53`), which is fine.
- So the free-text overflow (Q2-3) is fixed. What is left is the page header and the chart, which UI-refresh A
  rewrites; the fix rightly left `<header>` alone. The xss spec checks only the region and note boxes at 200%
  (`e2e/security/xss-and-text.spec.ts:329-343`), so it does not catch this.
- Fix: none in Q2. UI-refresh A should add a document `scrollWidth` check at 200% text on `/body`.

**R-4 (Info, check 4). The Node and Worker `/64` 429 test uses the real clock.**

- `apps/server/src/client-ip.test.ts:190-330` builds `createApp` and `workerEntry` with no fixed `now`, so the
  limiter uses `Date.now()` with fixed clock-minute windows. If the burst of 11 requests crosses a minute boundary,
  the test fails. The test runs in about 90 ms, so the odds are near 0.15% per run, but it can flake.
- Fix: `vi.useFakeTimers({ toFake: ['Date'] })` and `vi.setSystemTime` at the start of a minute. That covers the
  Worker path too, where `now` cannot be injected.

**R-5 (Info, check 7). Q2V-2 overlap, and a correction to my own section 4.**

- The UI flows already removed every Cache Storage bucket except `workbox-precache-*` after a wipe:
  `apps/web/src/features/account/data.ts:114-130` (`clearDeviceAfterWipe`, called from
  `ManageFlows.tsx:593,669`). My Q2V-2 missed that. The new `deleteUpcCaches()` (`apps/web/src/db/account.ts:120-131`,
  called at `:144`) applies the same rule one layer down, so `sync/account.ts:314-319` `removeAllData()` callers are
  covered without the UI. That is correct defence in depth, with two cleanup lists that use different rules (only
  `upc-*` here, everything except the precache there).
- Fix: none needed. If wanted later, let `clearDeviceAfterWipe` rely on `deleteDatabase()`.

**R-6 (Info, check 5, for L1). `docs/deploy-cloudflare.md` still says "per address".**

- `docs/deploy-cloudflare.md:505` says "10 auth requests per clock minute per address". Since `1ab2b48` the bucket is
  per IPv4 address or per IPv6 `/64`. The f2b22cd copy of §4 also cites `rate-limit.ts:43-55`; the limiter call is
  now at `rate-limit.ts:120-132`. The file was not in Q2-fix's allowed paths, so this is not a fix-round defect.
- Fix (L1): "per IPv4 address or IPv6 /64" and the new line numbers.

**R-7 (Info, check 7). An empty `CF-Connecting-IP` falls into one shared bucket on the Worker.**

- `apps/server/src/app.ts:52,62` uses `CF-Connecting-IP ?? ''`. `rateLimitIpBucket('')` returns `''` (probe
  `ip-bucket.log`), so all such requests share one bucket. This was already so before the fix. Cloudflare sets the
  header on every request that reaches a Worker, so nothing can reach this path in production. No action.

The ADR-0005 amendment (`docs/adr/0005-auth-and-e2e-encryption.md:192-203`) records the sign-up order the
coordinator approved earlier (register on Step 1, msg_9f62dcab0060 #3), the `/64` keying and the `upc-*` wipe. It
documents behaviour and changes no decision, as the brief required. No finding.

### 9.2 Checks and results

1. **Scope: PASS.** All 22 files are in the allowed list. `BodyPage.tsx` changes one token (`min-w-0` at `:107`, on
   the container, not the header). `ManageFlows.tsx:378-382` changes class names and the span wrap only.
   `DiagnosticsPage.tsx` moves `collectDiagnosticsSnapshot` out unchanged. Its one behaviour change is
   `clock: truncateClockNodeId(clockMeta)`, so a malformed clock now shows as `null`.
2. **Fixes 1-8: PASS.**
   - Q2-1 is gone. ESLint probes (`eslint-probe.mjs`, logs `eslint-probes.log`, `eslint-probes2.log`) on
     `main.tsx`, `BodyPage.tsx`, `report.ts`, `apps/server/src/app.ts` and `packages/core/src/units/units.ts`:
     - `no-restricted-syntax` flags `dangerouslySetInnerHTML`, `innerHTML` (`=`, `['innerHTML']`, `+=`),
       `outerHTML`, `insertAdjacentHTML`, `document.write`, `document.writeln` and `window.document.write`.
     - `no-eval` (`allowIndirect: false`) flags `eval`, `(0, eval)`, `window.eval` and `globalThis.eval`.
     - `no-implied-eval` flags `new Function`.
     - Reading `innerHTML` is allowed.
     - The only `innerHTML` exemption is `theme.test.ts` and `focusRestore.test.ts` (`eslint.config.js:452-455`),
       and the other bans still apply there. No later config block overrides these rules.
   - Q2-2 is gone. On the real `/diagnostics` page the HLC line shows `1796731640159-0000-60cd`. The real clipboard
     report has `"clock": "1796731640159-0000-60cd"` and `"nodeIdPrefix": "60cd"`. Neither contains the full nodeId
     `60cd6f649d28fa6e` (probe, desktop-chromium). `HLC_DISPLAY_RE` is at `report.ts:21` and the helper at `:99-107`.
   - Q2-3 is gone. `/body` with a 400-character note shows overflow 0 at 390 px and 320 px. `/account/sessions`
     with a 100-character device name shows overflow 0 at 390 px and 320 px, at 100% and at 200% text. For the
     200% case on `/body`, see R-3.
   - Q2V-1: see check 3. Q2V-2: `deleteUpcCaches` deletes only `upc-*` buckets, guards a missing `caches`, and
     uses `allSettled` inside `try`/`catch`. The sw-and-signout spec passes on both projects.
   - SQLite `0600`: `node-sqlite.test.ts` (7 tests, including the `umask 0002` case) passes, and my probe confirms
     the mode. See R-1 for the edge case.
   - Docs: §8 now has the nine corrections. I compared it with `git show f2b22cd:docs/deploy-cloudflare.md` §4 and
     with the code, item by item:
     - Setup steps: `d1 create --no-update-config`, login and whoami, and the `ORIGIN` `vars` block.
     - Sign-up policy: preview with `ALLOW_SIGNUP` `"false"` and `MAX_USERS` 3; personal with `MAX_USERS` 1.
     - Build: `data:build`, `build` and `check-dist`.
     - Header values; the 307 to `/index.html`; `/data/missing.json` answers 404 with `no-store`; the protocol
       headers on the cross-origin curl.
     - Rate limit: the clock-minute wording and the `ip:<43 base64url>` key. Cron: `17 3 * * *`. The iPhone
       checklist pointer.
     - Error strings (`errors.ts`): "This request is not allowed", "Not found", "Too many requests".
     - `/data/upc/9999/999.json` answers 404. wrangler is 4.171.0.
   - The other doc items: the §7.3 line citations, the SEC-40 `RecoveryKitStep.tsx:125-130` citation, the §7.2
     tab-close residual, the Q2V rows, ARCH §5.3 (line 750) and §13 Threat 4 are all present. The headers test
     compares against the literal ADR strings.
3. **Q2V-1 edge cases and both call sites: PASS.** Both entries reach the limiter through `ipRateLimit` →
   `rate-limit.ts:124` `rateLimitIpBucket(services.clientIp(c))`. On the Worker, `clientIp` is `CF-Connecting-IP`
   (`app.ts:52,62`). On Node, it is `resolveClientIp(socket, X-Forwarded-For, TRUSTED_PROXIES)` (`node.ts:83-84`).
   Probe `ip-bucket-probe.ts` (log `ip-bucket.log`, 29 inputs plus 8 Node-path inputs, no throws):
   - IPv6 in the same /64 (compressed, full, upper-case, bracketed) → one bucket, `2001:db8:1:2::/64`. Another /64 →
     its own bucket.
   - IPv4 and mapped forms: plain IPv4 is keyed per address. `::ffff:a.b.c.d`, `::ffff:cb00:7107` and
     `0:0:0:0:0:ffff:…` all become the plain IPv4 address.
   - Special addresses: `::1`, `::` and `::a.b.c.d` → `0:0:0:0::/64`. `fe80::1%eth0` → `fe80:0:0:0::/64` (the zone
     is removed).
   - Bad input: ports, a leading-zero IPv4, `:::`, 9 groups, a comma list, URL-injection text, empty, blank and a
     5000-character string are each kept as is, as their own bucket. That is safe, because `secrets.rateKey` hashes
     the key.
   - On the Node path, an unparseable or zoned `X-Forwarded-For` falls back to the peer, and a zoned socket address
     drops its zone.
   - The key text varies in form (`0:0:0:0::/64` next to `2001:db8:1:2::/64`), but the same /64 always gives the
     same text.
4. **Break and revert: PASS (3 of 3 caught).** Each break was a local edit, reverted with `git checkout`, and
   `git status --short` was clean after each one.
   - (a) `eslint.config.js:449` without the `innerHTML` selector: `eslint.security.test.ts` fails "rejects assigning
     innerHTML or outerHTML" (`expected [] to include 'no-restricted-syntax'`). Log `break1.log`.
   - (b) `truncateClockNodeId` returns the full clock: `diagnostics.security.test.ts` fails with `expected
     '0000000000000-0000-1e8c616267e0750f' to be '0000000000000-0000-1e8c'`. Log `break2.log`.
   - (c) `rate-limit.ts:124` keyed on the raw address: `client-ip.test.ts` "enforces the shared /64" fails with
     `expected 200 to be 429`. Log `break3.log`.
   - No `it.fails`, `test.fixme` or `Q2-FINDING` marker is left in the code. The only `test.fail()` calls are the
     console guard's own self-tests in `e2e/console-guard.spec.ts`, which were there before.
5. **Report rewrite: PASS (with R-2).** All 41 SEC rows are present in the old and the new report (`rows.diff`).
   The §1 counts are 37 PASS, 0 PARTIAL, 0 FAIL, 3 N/A and 1 deferred, which adds up to 41. The report has no prose
   line over 120 characters; the 47 long lines are all table rows (in `Q2-fix.md`, `Q2.md` and the ADR, too).
   For §8 and the ADR amendments, see check 2 and the paragraph after R-7.
6. **Static checks and runs: PASS.** All exits were 0, and every browser run used `--workers=1`:
   - `npx prettier --check` on the 22 changed files passes. `LINT_BASE=a6c50bf npm run lint:changed` lints 17
     files and passes. `npm run typecheck` passes. Logs: `prettier.log`, `lint-changed.log`, `typecheck.log`.
   - Unit tests: all `*.security.test.ts` files plus `client-ip`, `node-sqlite`, `routes/account`,
     `store-lifecycle`, `account.test.tsx`, `BodyPage.test.tsx`, `settings-screens.test.tsx` and
     `sync/account.test.ts`: 16 files, 282 tests passed (`unit.log`).
   - `npm run build` passes, and `npm run check:bundle` puts the initial route at **183.00 KB gzip**: +0.01 KB over
     182.99, inside the +0.10 allowance, with 17.00 KB headroom.
   - E2E on desktop-chromium: csp 1 passed, xss-and-text 2 passed, sw-and-signout 4 passed and privacy-and-ask-ai 2
     passed, with 0 skipped. On iphone-webkit: sw-and-signout 4 passed and xss-and-text 2 passed.
   - Probe spec: 3 passed on desktop-chromium.
7. **Missed issues (15-minute pass):** R-1, R-5 and R-7 above. The remove-data path keeps the Workbox precache, so
   the app still loads offline (the sw-and-signout spec covers this). ARCH §5.3 now names the `upc-*` wipe.

### 9.3 Not verified in this re-check

- The `EPERM` startup crash for a DB file owned by another user (R-1) was worked out from chmod(2), not reproduced;
  that needs root.
- privacy-and-ask-ai and csp on iphone-webkit: not run. The probe ran on desktop-chromium only.
- The author's full 17-file, 454-test run: I ran the 16-file security and touched-area subset above.
