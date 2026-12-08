# L1-checklist Verification (Re-verification 2 of L1)

**VERDICT: FIX NEEDED** (0 blocker, 1 major, 2 minor, 2 nit)

- **Commit verified:** `c5535a4` (`origin/Kav1n/l1-checklist`, parent `a6c50bf`), checked out on
  `Kav1n/l1-checklist-verify` (`Kav1n/l1-verify` left untouched at `c5a8840`)
- **Date & environment:** 2026-12-08 UTC, Linux build server, Node `v26.14.0`, Wrangler `4.171.0`, port `4966`
- **Scope check (Check 1):** `git diff --stat a6c50bf..c5535a4` touches only the 3 expected files:
  `docs/deploy-cloudflare.md`, `docs/self-hosting.md`, and `docs/notes/L1-checklist.md`. `package-lock.json` is
  identical to `6585e71`.

## Issues

| # | Severity | File:line | Issue | Fix |
|---|---|---|---|---|
| 1 | major | `docs/deploy-cloudflare.md:587-595` (and `:251`) | 4.3.2 is tagged **Preview** (not **Preview (browser)**), yet its first check is a bare `curl` (`curl -s <origin>/data/manifest.json \| grep "\"source\""` / PowerShell `curl.exe`). Behind Cloudflare Access on the preview, a bare `curl` receives Access's sign-in redirect instead of `manifest.json`, so `grep`/`Select-String` prints nothing and the check fails. | Change the 4.3.2 tag to **Preview (browser) for `manifest.json`; Preview for `wrangler d1 migrations list`** and add a note next to the `curl` command telling preview users to open `<origin>/data/manifest.json` in the browser after Access sign-in and verify `"source": "full"`. Update line 251 to `4.3.2 (browser for manifest.json)`. |
| 2 | minor | `docs/deploy-cloudflare.md:874` | Section 9 row `The "Ask your AI" share sheet (K5, ADR-0008)` says `Share a progress photo through it`. Ask your AI (`docs/adr/0008-ask-your-ai.md`, `apps/web/src/features/nutrition/ask-ai/`) is photo food logging and shares a **meal photo**, not a body progress photo (which stays private in IndexedDB). | Replace `Share a progress photo through it` with `Share a meal photo through it (Add Food -> Quick -> Ask AI)`. |
| 3 | minor | `docs/deploy-cloudflare.md:539,578,723` | `npx wrangler tail` (4.2), `npx wrangler tail --search config_invalid` (4.3.1), and `npx wrangler tail --search daily_job` (4.3.8) are tagged **Preview**, but omit `-c wrangler.preview.jsonc`; without it, `wrangler tail` in `apps/server` targets the production `castiron` Worker instead of `castiron-preview`. | State once in section 4's "What also applies to the private preview" paragraph that every `npx wrangler` command in section 4 adds `-c wrangler.preview.jsonc` for the preview, or add `(preview: -c wrangler.preview.jsonc)` at lines 539, 578, and 723. |
| 4 | nit | `docs/deploy-cloudflare.md:513-515` | 4.1 step 1 gives `curl -i <origin>/api/health` and tags it **Preview** with a parenthetical to open it in the browser after Access sign-in. Per the legend at lines 508-509 (**Preview** = works as written, **Preview (browser)** = make it in the browser), this should be **Preview (browser)**. | Change `**Preview** (after you have signed in through Access, open the address in the browser).` to `**Preview (browser)** (after you have signed in through Access, open <origin>/api/health in the browser).` |
| 5 | nit | `docs/deploy-cloudflare.md:681,684,708` | 4.3.7 writes `prelogin.json` in the working directory (`printf ... > prelogin.json` / `Set-Content ... prelogin.json`) and never deletes it; `prelogin.json` is not in `.gitignore`, leaving an untracked file in the checkout. | Add a short note after the twelfth request to remove `prelogin.json` (`rm prelogin.json`; PowerShell `Remove-Item prelogin.json`). |

---

## Check 2: Code, Header, Path, Cron, Cookie, and `file:line` Audit (at `c5535a4`)

Every command, header value, status code, path, cron expression, cookie attribute, UI label, and `file:line` citation
in `docs/deploy-cloudflare.md` sections 4.1-4.3.9 and 9 was verified against the source at `c5535a4`:

- `apps/server/src/config.ts:45-56` (`docs/deploy-cloudflare.md:559`): `function secret(env: Env, name: string, ...)`
  checks `bytes?.length !== 32` (`43` unpadded base64url chars) and reports by variable name only. Exact match.
- `apps/server/src/worker.ts:92-97` (`:585`): `consoleLogger({ level: 'error', event: 'config_invalid', ... })` and
  `return misconfiguredResponse(request)` (`500`). Exact match.
- `tools/data/src/check-dist.ts:76` (`:595`): `if (manifest.source !== 'full')`. Exact match.
- `apps/server/src/security-headers.ts:8-33` & `apps/web/public/_headers:4-11` (`:634-649`): all 7 header names and
  values (`Content-Security-Policy`, `Strict-Transport-Security`, `X-Content-Type-Options`, `Referrer-Policy`,
  `Cross-Origin-Opener-Policy`, `Cross-Origin-Resource-Policy`, `Permissions-Policy`) verified character-for-character
  identical to `apps/web/public/_headers:5-11`. `security-headers.ts:35-58` (`isPlainHttpLoopback` +
  `securityHeadersFor`) omits `Strict-Transport-Security` and `; upgrade-insecure-requests` on plain-http loopback.
  Exact match.
- `apps/web/public/_headers:14-39` (`:618-629`): `Cache-Control: no-cache` on `/`, `/index.html`, `/sw.js`,
  `/manifest.webmanifest`, and `/data/manifest.json` (with `! Cache-Control` detach); `public, max-age=31536000,
  immutable` on `/assets/*` and `/data/*`; `no-store` on `/api/*` (`apps/server/src/pipeline.ts:31-37`). Exact match.
- `apps/server/src/spa.ts:98-103` & `spa.ts:41-46` (`:653-654`): `staticNotFound()` returns `404` `text/plain` with
  `Cache-Control: no-store`; `servesShell()` rejects `/api`, `/data/*`, `/assets*`, and file-like names. Exact match.
- `apps/server/src/auth/session.ts:23-28` & `103-117` (`:660`): `cookieName()` returns `'__Host-sid'` in production
  (`'sid'` only on plain-http loopback in `development`); `setSessionCookie()` sets `path: '/'`, `httpOnly: true`,
  `secure: name === '__Host-sid'`, `sameSite: 'Strict'`, no `domain`. Exact match.
- `apps/server/src/pipeline.ts:109-121` & `157-169` (`:666`): `protocolGate()` checks `X-Castiron-Protocol: 1` and
  `X-Castiron-Client >= minClientVersion` (`packages/core/src/sync/protocol.ts:32-33`), throwing `426 update_required`
  before `originCheck()` checks `Origin === config.origin` and throws `403 forbidden`
  (`apps/server/src/errors.ts:14`: `'This request is not allowed'`). Exact match.
- `apps/server/src/rate-limit.ts:25-26` & `43-55` (`:676`): `windowStart = Math.floor(now / windowMs) * windowMs`
  (fixed clock minute), `IP_LIMIT = 10` shared by `prelogin`, `register`, `login`, `recover/start`
  (`apps/server/src/routes/auth.ts:95,108,163,210`), throwing `429 rate_limited` with `Retry-After` (`errors.ts:23,65`).
  Exact match.
- `apps/server/src/auth/secrets.ts:65-67` (`:716`): `rateKey(prefix, value)` returns
  `` `${prefix}:${base64urlEncode(await mac(utf8(`${prefix}|${value}`)))}` `` (`ip:`, `user:`, or `lock:` + 43-char
  base64url HMAC). Exact match.
- `apps/server/wrangler.jsonc:43-46` (`:722`): `"crons": ["17 3 * * *"]`. Exact match.
- `apps/server/src/jobs/daily.ts:89-94` (`:724`): logs `{ level: 'info', event: 'daily_job', tombstonesPurged,
  usersTouched, usersRechecked }`. Exact match.
- `packages/core/src/sync/protocol.ts:182` (`:870`): `V1_KDF = { alg: 'argon2id', v: 19, m: 65_536, t: 3, p: 1 }`.
  Exact match.
- UI labels & Wrangler CLI: `AccountPage.tsx:234` & `ManageFlows.tsx:358,411,444` confirm `"Active sessions &
  devices"`, `"Revoke"`, `"Revoke session"`; `DiagnosticsPage.tsx:548` confirms `"Measure key derivation"` at
  `/diagnostics`; `wrangler secret list --help` and `wrangler d1 migrations list --help` confirm the documented flags.
  Only exception: `deploy-cloudflare.md:874` says "progress photo" instead of "meal photo" for Ask your AI (Issue 2).
- `docs/self-hosting.md:287`: updated to `sudo useradd --create-home --user-group --shell /bin/sh castiron-backup`;
  line 198 already has `--user-group`. Confirmed.

---

## Check 3: Live Local Node Verification (Port 4966, Production Build)

Built once with `npm run build` (fixture data), started `node src/node.ts` from `apps/server` with `PORT=4966`,
`ORIGIN=http://localhost:4966`, `ENVIRONMENT=development`, throwaway 43-char `PEPPER`/`WRAP_KEY`, and `/tmp`
`DB_PATH`/`BACKUP_DIR` (`BACKUP_KEEP=0`):

- **4.3.3 headers (`HEAD` on all 9 paths):**
  - `/`, `/sw.js`, `/manifest.webmanifest`, `/data/manifest.json`: `200 OK`, `cache-control: no-cache`
  - `/index.html`: `307 Temporary Redirect`, `location: /`, `cache-control: no-cache`
  - `/assets/AboutPage-Czl4K1DD.js`, `/data/upc/2026-10-29/000.json`: `200 OK`,
    `cache-control: public, max-age=31536000, immutable`
  - `/api/health`: `200 OK`, `cache-control: no-store`
  - `/api/nope`: `404 Not Found`, `cache-control: no-store`
  - All 9 sent the exact 5 loopback security headers (`CSP` without `upgrade-insecure-requests`,
    `X-Content-Type-Options`, `Referrer-Policy`, `COOP`, `CORP`, `Permissions-Policy`; HSTS omitted on `http://localhost`).
- **`/data/missing.json`:** `GET` and `HEAD` both returned `404 Not Found`, `cache-control: no-store`,
  `content-type: text/plain; charset=utf-8` (`GET` body `Not found`, not HTML).
- **`/api` and `/api/nope`:** both returned `404 Not Found`, `cache-control: no-store`, `application/json; charset=UTF-8`,
  body `{"error":{"code":"not_found","message":"Not found"}}`.
- **4.3.6 logout wrong `Origin` (`https://evil.example`):**
  - Without `X-Castiron-Protocol` and `X-Castiron-Client`: `426 Upgrade Required`, `cache-control: no-store`,
    `{"error":{"code":"update_required","message":"This app version is no longer supported; please update"},"minClientVersion":"0.1.0"}`.
  - With `X-Castiron-Protocol: 1` and `X-Castiron-Client: 0.1.0`: `403 Forbidden`, `cache-control: no-store`,
    `{"error":{"code":"forbidden","message":"This request is not allowed"}}`.
- **Cookie attributes (register + login):**
  `Set-Cookie: sid=<43-char>; Max-Age=5183999; Path=/; HttpOnly; SameSite=Strict` (no `Domain`; plain-http loopback
  uses `sid` without `Secure`, matching `session.ts:23-28,103-117` where production uses `__Host-sid` with `Secure`).
- **4.3.7 rate-limit loop (after waiting for a clean `:01` minute boundary):**
  - 11 requests: `200 200 200 200 200 200 200 200 200 200 429`
  - 12th request: `429 Too Many Requests`, `cache-control: no-store`, `retry-after: 59`,
    `{"error":{"code":"rate_limited","message":"Too many requests"}}`.
  - Local SQLite `rate_limits`: `key = 'ip:KkLRzdD9lBJeH6Lfr0ATmfqh1COQId5oFW9u5-pW-Ik'` (length `46`), `count = 12`.
- Cleanup: stopped `node` PID cleanly via `SIGTERM`, removed `/tmp/l1-checklist-verify` and `apps/web/dist`.

---

## Checks 4, 5, 6, 7, and 8 Summary

- **Check 4 (8 Q2-verify mismatches + 9th + cross-section consistency):** All 8 mismatches from
  `docs/notes/Q2-verify.md` §6 and the 9th mismatch (logout CSRF missing `X-Castiron-*` headers) are addressed in
  section 4. Step numbers (1.3.2, 1.3.4, 3.1-3.6, 5, 7, 8.3, 9), `ALLOW_SIGNUP` sequence, `ORIGIN` in `vars`, and
  anchors are consistent across sections 1, 2, 3, 4, 8, and 9.
- **Check 5 (`Preview` / `Preview (browser)` / `Real deploy only` tags):** Sound overall, except **Issue 1** (4.3.2
  bare `curl` of `manifest.json` tagged `Preview.`), **Issue 3** (preview `wrangler tail` missing
  `-c wrangler.preview.jsonc`), and **Issue 4** (4.1 step 1 tagged `Preview` with a browser parenthetical).
- **Check 6 (PowerShell 5.1 syntax — static read only, not run on Windows):** Checked every PowerShell form
  (`curl.exe`, backtick continuation in 4.3.7 without trailing whitespace, `Set-Content -NoNewline -Encoding ascii
  prelogin.json '{"username":"checkuser"}'`, `1..11 | ForEach-Object { ... }`, quoted `--data-binary "@prelogin.json"`,
  `Select-String '"source"'`, zero `&&` or `||`). All are valid Windows PowerShell 5.1 syntax. Not executed (Linux
  build server, no Windows host).
- **Check 7 (`docs/notes/L1-checklist.md` additions & open issues):**
  - *Additions beyond the brief:* (1) 4.3.1 `"MAX_USERS": "1"` / 8.3 personal-instance note — accurate and consistent;
    (2) 4.1 step 4 session revocation — appropriate and matches UI labels; (3) section 9 table of six iPhone checks —
    useful bridge until Q3 writes `docs/qa/iphone-checklist.md`, except row 5 mistakenly says "progress photo" (Issue 2);
    (4) PowerShell 5.1 variants — helpful and syntactically clean; (5) Preview Access rule — right design, marred only
    by 4.3.2 (Issue 1) and 4.1 step 1 (Issue 4).
  - *Open issues:* All 8 open issues are accurate and honest (nothing overstated as verified against Cloudflare or
    Windows).
- **Check 8 (Doc hygiene):** `npx prettier --check docs/deploy-cloudflare.md docs/self-hosting.md
  docs/notes/L1-checklist.md` exited `0`; 0 prose lines > 120 chars; 0 CR; 0 new TABs (1 pre-existing TAB at
  `docs/self-hosting.md:174` inside the Caddyfile); 0 broken anchors or relative links; 0 stale `#4-smoke-test` links
  in the repo.

---

## Re-verification 1 (75369c7)

**VERDICT: PASS** (0 blocker, 0 major, 0 minor, 0 nit)

- **Merged:** `origin/Kav1n/l1-checklist` (`75369c7`, covering `c86e572` + `75369c7`) merged cleanly onto `513534b` on
  `Kav1n/l1-checklist-verify`.
- **Local Node re-run:** Not needed — none of the five fixes changed any tested HTTP command's runtime behaviour.

### Results by Check

1. **Scope — PASS:** `git diff --stat c5535a4..75369c7` touches only `docs/deploy-cloudflare.md` (8 hunks) and
   `docs/notes/L1-checklist.md`. Every hunk in `docs/deploy-cloudflare.md` corresponds strictly to one of the five
   round-1 issues (`:251`, `:497-498`, `:515-516`, `:540`, `:582-598`, `:712`, `:728`, `:880`).
2. **Major issue (4.3.2 manifest check & 1.3.5 pointer) — PASS:** `docs/deploy-cloudflare.md:589` is tagged
   `Preview (browser) for the manifest; Preview for the migration list.`, lines `591-592` describe opening
   `<origin>/data/manifest.json` in the browser after Access sign-in, `curl` and PowerShell `curl.exe` remain for the
   real deploy, and line `251` says `4.3.2 (browser for manifest.json)`.
3. **Minor issue (section 9 Ask your AI row) — PASS:** `docs/deploy-cloudflare.md:880` now instructs:
   `Photograph a meal and share it through Ask your AI (Add Food, **Quick** tab, **Ask AI**)`. UI labels verified in
   `apps/web/src/features/nutrition/diary/DiaryPage.tsx:432` (`Add food`),
   `apps/web/src/features/nutrition/add/AddFoodPage.tsx:93` (`quick: 'Quick'`),
   `apps/web/src/features/nutrition/ask-ai/copy.ts:10` (`ASK_AI_BUTTON_TEXT = 'Ask AI'`, rendered at
   `AddFoodPage.tsx:933`), and `copy.ts:12` (`PAGE_HEADING = 'Ask your AI'`), matching `docs/adr/0008-ask-your-ai.md`.
4. **Minor issue (preview `wrangler tail`) — PASS:** Section 4 intro (`:497-498`) states that every `npx wrangler`
   command in section 4 runs in `apps/server` and adds `-c wrangler.preview.jsonc` for the preview, and all three
   `wrangler tail` commands in section 4 (`:540`, `:582`, `:728`) carry the explicit preview form (only prose mentions
   at `:492` and `:609`, covered by `:497-498`, plus section 3 real deploy at `:487`).
5. **Nit (4.1 step 1 tag) — PASS:** `docs/deploy-cloudflare.md:515-516` is tagged `**Preview (browser)**`: open
   `<origin>/api/health` in the browser after signing in through Access.
6. **Nit (4.3.7 `prelogin.json` cleanup) — PASS:** `docs/deploy-cloudflare.md:712` ends with `rm prelogin.json`
   (PowerShell: `Remove-Item prelogin.json`), valid Windows PowerShell 5.1 syntax (not run on Windows).
7. **Hygiene — PASS:** `docs/deploy-cloudflare.md` and `docs/notes/L1-checklist.md` both have 0 CR, 0 TAB, and 0 prose
   lines over 120 characters (tables and `[ref]:` lines exempt).

### New Issues

None.
