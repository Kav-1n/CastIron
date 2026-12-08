# Q2 — Security Review Report (ARCHITECTURE §13, ADR-0005, OWASP ASVS 5.0 Level 2)

## 1. Executive Summary

Independent Q2 review (`d0e3fa3` / `a26e3fb`), independent verification (`Q2-verify.md`), and the `Q2-fix` round on
integration `a6c50bf` (`1ab2b48`, `69dbff8`) evaluated **41 controls** (`SEC-1`..`SEC-41`) against `ARCHITECTURE.md`
§13, `ADR-0005`, `B4b`'s checklist, and **OWASP ASVS v5.0.0 Level 2**.
- **Control status counts (41 total):** `37 PASS`, `0 FAIL`, `0 PARTIAL`, `3 NOT TESTABLE LOCALLY`, `1 NOT TESTED`.
- **Findings (5 total, all FIXED in `1ab2b48` / `69dbff8`; open: `0 Critical, 0 High, 0 Medium, 0 Low, 0 Info`):**
  4 Low (`Q2-1` ESLint DOM/eval bans, `Q2-2` 4-hex HLC `nodeId`, `Q2-3` `320/390 px` text wrap, `Q2V-1` IPv6 `/64` rate
  limit) and 1 Info (`Q2V-2` `upc-*` cache wipe), plus POSIX `0600` SQLite file-mode hardening (`SEC-28`).
- **Key strengths:** E2E AES-256-GCM with AAD `castiron:rec:v1|userId|recordId|dekGen` and inner table binding, Argon2id
  (`64 MiB, t=3, p=1`), non-extractable `CryptoKey` DEKs, `PEPPER`/`WRAP_KEY` envelope protection, strict CSP, custom
  `originCheck` + `hostCheck`, anti-enumeration salts, HMAC IPv4 / IPv6-`/64` rate keys, and zero third-party calls.
- **Release recommendation (PRD §10 criterion 4 — zero open High/Critical findings):** **PASS / GO FOR FIRST DEPLOY**,
  with `docs/deploy-cloudflare.md` §4 as the operator copy of the §8 First-Deploy Checklist.

---

## 2. Scope

- **Reviewed & fixed commits:** Initial review on `Kav1n/q2-security` (`d0e3fa3` → `a26e3fb`, merged at `bfa5145`);
  verified in `docs/notes/Q2-verify.md`; remediated on `Kav1n/q2-fix` from integration `a6c50bf` (`1ab2b48`, `69dbff8`).
- **Included merged work:** `B0`, `C0`, `B1`, `B1b`, `B1c`, `B1d`, `B2`, `B2b`, `B2c`, `B3`, `B3b`, `U1`, `U1f`, `D1`,
  `D2`, `B4a`, `B4b`, `B4c`, `B5a`, `B5b-1`, `B5b-2`, `B5c` (`ADR-0008`), `B6a`, `B6b-1`, `B6b-2`, `HV-1`, `HV-2`,
  `B7a1`, `B7a2`, `B7b`, `B7c`, `CH-1`, and `B8`.
- **Out of scope / deferred:**
  - Live Cloudflare Workers edge, production D1, custom domain TLS/HSTS, and Workers Static Assets routing
    (`NOT TESTABLE LOCALLY` → §8 First-Deploy Checklist and `docs/deploy-cloudflare.md` §4, including `K12`).
  - Physical iPhone Safari & Home Screen PWA checks (`NOT TESTABLE LOCALLY` → §8 and `docs/qa/iphone-checklist.md`,
    `K4` / `K5` / `K30`).
  - Task `B9` (Web Push for the rest timer, Should-have, not built → `SEC-39` `NOT TESTED`).
  - Android (explicitly out of scope per `AGENTS.md`).

---

## 3. Method

1. **Standards & specification baseline:**
   - Project specifications: `docs/ARCHITECTURE.md` (§5.3, §5.5, §7.4, §8, §9, §10, §12, §13, §17, §19), `docs/adr/0003`
     through `docs/adr/0008` (primary: `docs/adr/0005-auth-and-e2e-encryption.md` with A1x and Q2-fix amendments),
     `docs/PRD.md` (§6.12–13, §9–13), `docs/task-specs/B4b.md` ("Security checklist"), `docs/task-specs/B8.md`, and
     `docs/KNOWN_ISSUES.md` (`K10`–`K14`, `K20`).
   - **OWASP Application Security Verification Standard (ASVS) v5.0.0 Level 2**
     (`https://github.com/OWASP/ASVS/tree/v5.0.0/5.0/en` and
     `https://owasp.org/www-project-application-security-verification-standard/`, accessed `2026-12-08`).
2. **Local-only verification (zero external network calls, zero third-party scanners):**
   - **Server integration & conformance tests:** `apps/server/src/api.security.test.ts`,
     `apps/server/src/headers-config.security.test.ts` (comparing responses against literal `ADR-0005` §7 strings),
     `apps/server/src/client-ip.test.ts`, and `apps/server/src/db/node-sqlite.test.ts` across `node:sqlite`, local
     Cloudflare `d1` (`denseChecked`), `node.ts` child-process probes, `worker.ts` isolates, and Miniflare `workerd`.
   - **Client crypto, sync, transfer, lint & diagnostics unit tests:** `apps/web/src/workers/crypto.security.test.ts`,
     `apps/web/src/sync/sync.security.test.ts`, `apps/web/src/db/eslint.security.test.ts`,
     `apps/web/src/db/transfer.security.test.ts` (`fast-check` fuzzing), `apps/web/src/db/store-lifecycle.test.ts`,
     `apps/web/src/features/settings/data/csv-import.security.test.ts`, and
     `apps/web/src/features/settings/diagnostics/diagnostics.security.test.ts` (`62/62` security unit tests passing).
   - **Browser E2E verification:** `e2e/security/{csp,xss-and-text,sw-and-signout,privacy-and-ask-ai}.spec.ts` against a
     production build (`npm run build`) served by `apps/server/src/node.ts` across `desktop-chromium`, `desktop-webkit`,
     and `iphone-webkit` (`9/9` active security E2E tests passing, `0` skipped).
   - **Static & supply-chain audit:** `npm run audit`, `npm audit --json`, `package-lock.json` `hasInstallScript` vs
     `allowScripts`, exact-version checks across all `package.json` manifests, `apps/web/dist/` URL scan, `dist/sw.js`
     inspection, and codebase-wide grep of DOM sinks, dynamic `href`s, `message` listeners, and `log(` call sites.

---

## 4. Control Inventory (`SEC-1`..`SEC-41`)

### 4.1 Non-Applicable OWASP ASVS 5.0 Chapters

- **V9 (Self-contained Tokens):** Not applicable — Castiron issues only opaque 256-bit random session and recovery
  tokens verified via database `SHA-256` lookup, with zero JWTs or self-contained signed/encrypted tokens.
- **V10 (OAuth and OIDC):** Not applicable — Castiron uses first-party zero-knowledge passphrase and recovery-key
  authentication (`ADR-0005`) and acts as neither an OAuth/OIDC client, authorization server, nor resource server.
- **V17 (WebRTC):** Not applicable — Castiron uses no WebRTC peer connections, STUN/TURN servers, or media streaming
  (`getUserMedia` feeds a local `<video>`/`OffscreenCanvas` barcode decoder on-device only).

### 4.2 Control-by-Control Verification Table

| ID | Control Summary | Source (Doc, Section & ASVS 5.0) | Implementation (`file:line`) | Evidence (Test, Command, or Code Reading) | Status |
|---|---|---|---|---|---|
| `SEC-1` | Sync & account data leave device only when signed into an account; synced payloads are E2E ciphertext blobs | ARCH §13 What leaves 1; ADR-0005 §6; ASVS V14.2.1 | `apps/web/src/sync/engine.ts:186-195`, `apps/web/src/workers/crypto.worker.ts:372-393`, `apps/server/src/sync/push.ts:287-366` | `e2e/security/privacy-and-ask-ai.spec.ts` (`[SEC-1]`), `apps/server/src/api.security.test.ts` (`[SEC-1]`) | **PASS** |
| `SEC-2` | Static & catalog fetches reveal at most a 3-digit UPC shard prefix (`1/1,000`) to Castiron's own origin | ARCH §12, §13 What leaves 2; ADR-0006 §2; ASVS V14.2.4 | `apps/web/src/db/dataRoutes.ts:19-45`, `apps/web/src/sw.ts:33-43` | `e2e/db-sw.spec.ts:25-108`, `e2e/security/sw-and-signout.spec.ts` (`[SEC-2]`) | **PASS** |
| `SEC-3` | Client IP stored transiently only as `HMAC(PEPPER, "ip\|" + bucket)` in `rate_limits`, purged after 24 h by `runDailyJob`, never logged | ARCH §9.6, §13 What leaves 3; ADR-0005 §7; ASVS V14.2.4, V16.3.1 | `apps/server/src/auth/secrets.ts:65-67`, `apps/server/src/rate-limit.ts:120-132`, `apps/server/src/jobs/daily.ts:27-55` | `apps/server/src/api.security.test.ts` (`[SEC-3]`), `apps/server/src/jobs/daily.test.ts` | **PASS** |
| `SEC-4` | Open Food Facts barcode & text lookups fire only after explicit user consent (`settings.privacy.offLookups`) | ARCH §13 What leaves 4; ADR-0006 §3; ASVS V14.2.3 | `apps/web/src/features/nutrition/off/consent.ts:14-35`, `apps/web/src/features/nutrition/off/OffSearch.tsx:209-220` | `e2e/nutrition-off.spec.ts:65-105`, `e2e/security/privacy-and-ask-ai.spec.ts` (`[SEC-4]`) | **PASS** |
| `SEC-5` | Ask your AI (`FD-11`): on-device JPEG re-encode (long edge ≤ 2,048 px, EXIF/GPS stripped), memory-only photo, 0 cross-origin requests, only `diaryEntries` & `castiron.askAi.noticeSeen` persist | ARCH §13 What leaves 5; ADR-0008 §1–§4; ASVS V5.2.1, V14.3.1 | `apps/web/src/features/nutrition/ask-ai/usePhoto.ts:30-125`, `apps/web/src/features/nutrition/ask-ai/AskStep.tsx:115-125,182` | `e2e/security/privacy-and-ask-ai.spec.ts` (`[SEC-5]`), `e2e/nutrition-ask-ai.spec.ts` | **PASS** |
| `SEC-6` | Zero third-party traffic: no analytics, telemetry, crash reporting, third-party fonts, CDNs, or Open Food Facts product images | ARCH §13 What leaves 6; ADR-0005 §7; ASVS V3.4.3, V14.2.3 | `apps/web/public/_headers:1-25`, `apps/web/src/workers/barcode.worker.ts:43-52` (`locateFile` local WASM) | `e2e/security/privacy-and-ask-ai.spec.ts` (`[SEC-6]`), static `dist/` URL scan (§5.4) | **PASS** |
| `SEC-7` | Stolen server DB protection: ciphertext records + `HMAC-SHA256(PEPPER, authKey)` + `AES-256-GCM(WRAP_KEY, wrappedDek, AAD=userId\|kind)` + Argon2id (`64 MiB, t=3, p=1`) | ARCH §10, §13 Threat 1; ADR-0005 §2–§3; ASVS V6.2.5, V11.5.1, V11.6.1 | `apps/server/src/auth/secrets.ts:53-80`, `apps/web/src/workers/crypto.worker.ts:192-213` | `apps/server/src/api.security.test.ts` (`[SEC-7]`), `apps/web/src/workers/crypto.security.test.ts` (`[SEC-7]`) | **PASS** |
| `SEC-8` | Malicious server operator defense: AES-256-GCM AAD `castiron:rec:v1\|userId\|recordId\|dekGen` + inner `{"t","r"}` `expectedTable` check; swapped blobs quarantined to `foreign`; older HLC replays ignored | ARCH §7.2, §13 Threat 2; ADR-0005 §6; B4b checklist; ASVS V11.3.1 | `apps/web/src/workers/crypto.worker.ts:367-448`, `apps/web/src/sync/apply.ts:61-90,175-225`, `packages/core/src/sync/merge.ts` | `apps/web/src/workers/crypto.security.test.ts` (`[SEC-8]`), `apps/web/src/sync/sync.security.test.ts` (`[SEC-8]`) | **PASS** |
| `SEC-9` | Malicious web deploy mitigations: prompt-mode SW updates (`skipWaiting()` only on `SKIP_WAITING`, deferred during active workouts), open source, self-hosting, strict CSP | ARCH §12, §13 Threat 3; ADR-0005 Consequences; ASVS V14.3.2 | `apps/web/src/sw.ts:65-70`, `apps/web/src/app/pwa.ts:55-120`, `apps/web/src/app/UpdateDeferralHost.tsx:1-80` | `e2e/security/sw-and-signout.spec.ts` (`[SEC-9]`), static `dist/sw.js` inspection (§5.4) | **PASS** |
| `SEC-10` | Runtime XSS defense & `320/390 px` / `200%` layout safety: stored, imported, bundled, OFF, and AI text rendered as plain JSX text with safe URLs (`safeReturnTo`), 0 requests, 0 violations, and 0 horizontal overflow | ARCH §13 Threat 4 & Rule 3, §16; Q2 Deliv. 4; ASVS V1.1.1, V1.2.1, V1.2.2, V1.3.1 | `apps/web/src/features/nutrition/components/FoodRow.tsx:66-75`, `apps/web/src/features/nutrition/returnTo.ts:22-37`, `apps/web/src/features/body/BodyPage.tsx:107`, `apps/web/src/features/body/WeighInHistory.tsx:52-54,121-128`, `apps/web/src/features/account/flows/ManageFlows.tsx:378-382` | `e2e/security/xss-and-text.spec.ts` (`[SEC-10]` XSS + `/body` & `/account/sessions` wrap at `390 px`, `320 px`, `720 px`, and `200%` text; `Q2-3` fixed in `1ab2b48` / `69dbff8`), `e2e/security/privacy-and-ask-ai.spec.ts` (`[SEC-10]`), code reading of `FoodRow.tsx:66` & `ExercisesPage.tsx:244` | **PASS** |
| `SEC-11` | Build-time lint enforcement banning `dangerouslySetInnerHTML`, `eval`, `new Function`, `innerHTML`/`outerHTML` assignment, `insertAdjacentHTML`, and `document.write` | ARCH §13 Threat 4; Q2 Deliv. 7; ASVS V15.2.1 | `eslint.config.js:357-460` (`no-eval`, `@typescript-eslint/no-implied-eval`, `no-restricted-syntax` `DOM_SINK_BANS`) | `apps/web/src/db/eslint.security.test.ts` (6 passing `[SEC-11]` tests, 1 per ban; `Q2-1` fixed in `1ab2b48` / `69dbff8`) | **PASS** |
| `SEC-12` | CSRF & DNS-rebinding defense: custom `originCheck` (`Origin === ORIGIN` or absent `Origin` + `Sec-Fetch-Site: same-origin` on all non-`GET`/`HEAD` `/api/*`), Node `hostCheck`, JSON-only bodies, `SameSite=Strict` | ARCH §9.1, §13 Threat 5; ADR-0005 §5 & A1x; ASVS V3.5.1 | `apps/server/src/pipeline.ts:81-106,133-170`, `apps/server/src/http.ts:15-48` | `apps/server/src/api.security.test.ts` (`[SEC-12]`) — verified strictly stronger than Hono 4.13 `csrf()` (§5.6) | **PASS** |
| `SEC-13` | Account enumeration prevention: deterministic fake salt `HMAC(PEPPER, "salt\|" + username)[0..16]`, timing medians within noise over ≥ 200 requests, uniform `401 unauthorized` & UI copy, `signup_closed` before `username_taken` | ARCH §9.5, §13 Threat 6; ADR-0005 §3 & Verification; B4b checklist; ASVS V6.3.2 | `apps/server/src/routes/auth.ts:58-160`, `apps/server/src/auth/secrets.ts:57-64`, `apps/web/src/features/account/errors.ts:45-95` | `apps/server/src/api.security.test.ts` (`[SEC-13]`: 220-sample interleaved timing median delta < 1.5 ms) | **PASS** |
| `SEC-14` | Online guessing & IP spoofing defense: shared `10` per clock minute per IP (IPv6 per `/64`, mapped IPv4 as IPv4), per-username `10 / 15 m` across login/recover/reauth, doubling lockouts (`15 m → 30 m → 1 h` cap), `Retry-After`, right-to-left `TRUSTED_PROXIES` IP parsing | ARCH §9.6, §13 Threat 7; ADR-0005 §4 A1x & Q2-fix; ASVS V2.4.1, V6.3.1 | `apps/server/src/rate-limit.ts:6-198` (`rateLimitIpBucket`), `apps/server/src/client-ip.ts:13-82`, `apps/server/src/routes/account.ts:58-72` | `apps/server/src/api.security.test.ts` (`[SEC-14]`), `apps/server/src/client-ip.test.ts` (`[SEC-14]` Node & Worker `/64` tests; `Q2V-1` fixed in `1ab2b48` / `69dbff8`) | **PASS** |
| `SEC-15` | Lost/stolen device protection: non-extractable `CryptoKey` DEK (`exportKey` rejects), 10 m worker `handle` TTL + `forget()`, remote session revoke (`AC-4`), and complete IndexedDB + `localStorage` + `upc-*` Cache Storage wipe on sign-out with "remove data" | ARCH §5.3, §10, §13 Threat 8; ADR-0005 §4–§5; ASVS V7.4.1, V7.4.2, V11.6.1, V14.3.1 | `apps/web/src/db/keys.ts:43-60`, `apps/web/src/workers/crypto.worker.ts:584-611,847-851`, `apps/web/src/sync/account.ts:312-319,432-465`, `apps/web/src/db/account.ts:120-147` | `apps/web/src/workers/crypto.security.test.ts` (`[SEC-15]`), `apps/web/src/db/store-lifecycle.test.ts`, `e2e/security/sw-and-signout.spec.ts` (`[SEC-15]`; `Q2V-2` fixed in `1ab2b48` / `69dbff8`) | **PASS** |
| `SEC-16` | Passphrase & recovery-key policy: NFKC normalization (no separator rewriting), 15–128 code points, SecLists/NCSC blocklist (fail-closed if unavailable), username & repeated-char checks, 6-word EFF generator, 30-symbol Crockford Base32 recovery key | ARCH §10, §13 Threat 9; ADR-0005 §1–§2 & A1x; ASVS V6.2.1, V6.2.4, V6.2.7 | `apps/web/src/workers/crypto.worker.ts:457-475,649-654`, `apps/web/src/db/keys.ts:84-107` | `apps/web/src/workers/crypto.security.test.ts` (`[SEC-16]`) | **PASS** |
| `SEC-17` | Supply-chain hardening: exact versions in all `package.json` files (`.npmrc` `save-exact=true`), `allowScripts` (`esbuild@0.28.2`, `workerd@1.20261201.1` only), `npm run audit` (`--audit-level=high`, 0 high/critical), clean `dist/` URLs | ARCH §13 Threat 10; ADR-0005 §7; Q2 Deliv. 7; ASVS V15.1.1 | `package.json:63-66`, `.npmrc:1-2`, `package-lock.json` | CLI audit & static lockfile/`dist/` verification (§5.1–§5.4) | **PASS** |
| `SEC-18` | Zero secrets/PII in server or client logs: structured single-line JSON server logs (`error.name` only on unhandled errors) and client `sanitizeLogData` redacting sensitive keys and free-form strings | ARCH §13 Rule 1, §17; ADR-0005 §7; B4b checklist; ASVS V16.2.1, V16.3.1, V16.4.1 | `apps/server/src/log.ts:1-25`, `apps/server/src/app.ts:108-114`, `apps/web/src/lib/log.ts:24-140` | `apps/server/src/api.security.test.ts` (`afterEach` canary guard), `apps/web/src/sync/sync.security.test.ts` (`[SEC-18]`), `e2e/security/sw-and-signout.spec.ts` (`[SEC-18]`), `log(` audit (§5.5) | **PASS** |
| `SEC-19` | CSP origin discipline: zero third-party origins added to CSP beyond Open Food Facts (`world.openfoodfacts.org`, `search.openfoodfacts.org`) | ARCH §13 Rule 2; ADR-0005 §7, ADR-0008 §3; ASVS V3.4.3 | `apps/server/src/security-headers.ts:8-24`, `apps/web/public/_headers:3` | `apps/server/src/headers-config.security.test.ts` (`[SEC-19]`), `e2e/security/privacy-and-ask-ai.spec.ts` (`[SEC-19]`) | **PASS** |
| `SEC-20` | Session cookie hardening: `__Host-sid` with `HttpOnly; Secure; SameSite=Strict; Path=/` and no `Domain` in production HTTPS; plain `sid` allowed only in `ENVIRONMENT=development` on HTTP loopback (`localhost`, `127.0.0.1`, `[::1]`) | ADR-0005 §5 & A1x; ASVS V3.3.1, V3.3.2 | `apps/server/src/auth/session.ts:23-28,103-122`, `apps/server/src/config.ts:79-83,118` | `apps/server/src/api.security.test.ts` (`[SEC-20]`) | **PASS** |
| `SEC-21` | Session token entropy & hashed persistence: 32 CSPRNG bytes (43 base64url chars); DB stores only `SHA-256(token)` (`token_hash`) alongside metadata, never the raw token | ADR-0005 §5; ASVS V7.2.1, V7.2.2 | `apps/server/src/auth/session.ts:31-54,71-101` | `apps/server/src/api.security.test.ts` (`[SEC-21]`) | **PASS** |
| `SEC-22` | Session lifecycle: distinct session minted at login, 60-day sliding timeout, 400-day absolute cap, hourly `last_used_at` write throttle, revocation of other sessions on passphrase change/recovery/reset, 401 on expired/revoked tokens | ADR-0005 §5; ASVS V6.2.2, V7.3.1, V7.4.1 | `apps/server/src/auth/session.ts:9-15,134-187`, `apps/server/src/routes/account.ts:104-176`, `apps/server/src/routes/auth.ts:233-281` | `apps/server/src/api.security.test.ts` (`[SEC-22]`) | **PASS** |
| `SEC-23` | Request/error precedence, strict `application/json` `Content-Type`, and body/count/blob limits (1,048,576 B body incl. chunked stream without `Content-Length`, 200 changes, 87,382 base64url chars/blob, 401 before 409 on push guard failure) | ADR-0004 §6, ADR-0005 §5 & §7; B3.md Precedence; ASVS V2.2.1, V4.1.1, V4.2.1, V5.2.1 | `apps/server/src/pipeline.ts:47-149`, `apps/server/src/http.ts:15-82`, `apps/server/src/sync/push.ts:218-366`, `packages/core/src/sync/protocol.ts:42-68` | `apps/server/src/api.security.test.ts` (`[SEC-23]`) across `node:sqlite` and `d1` | **PASS** |
| `SEC-24` | ADR-0005 §7 security headers (`CSP`, `HSTS`, `X-Content-Type-Options`, `Referrer-Policy`, `COOP`, `CORP`, `Permissions-Policy`) on `/`, `/index.html`, hashed asset, `/manifest.webmanifest`, `/data/manifest.json`, API 200, API 404, and `/%zz` on Node & Worker | ADR-0005 §7; ASVS V3.2.1, V3.4.1–V3.4.6 | `apps/server/src/security-headers.ts:8-75`, `apps/server/src/static.ts:64-114`, `apps/server/src/worker.ts:61-74`, `apps/web/public/_headers` | `apps/server/src/headers-config.security.test.ts` (`[SEC-24]`, pinned to literal ADR-0005 §7 strings in `69dbff8`), `apps/server/src/worker-routing.test.ts` | **PASS** |
| `SEC-25` | Browser CSP runtime enforcement & E2E guard: browser blocks injected inline `<script>` (`addScriptTag`) and `javascript:` URLs with `securitypolicyviolation`; `e2e/support/test.ts` `cspGuard` fails any E2E test on a violation | ADR-0005 §7; ARCH §13, §14; ASVS V3.4.3 | `apps/server/src/security-headers.ts:8-24`, `e2e/support/test.ts:88-130` | `e2e/security/csp.spec.ts` (`[SEC-25]` on Chromium & WebKit), `e2e/console-guard.spec.ts:61-93` | **PASS** |
| `SEC-26` | Authorization & IDOR/mass-assignment prevention: every SQL query scoped by `session.userId`; cross-user record IDs partitioned by `(user_id, id)`; `userId` in JSON bodies rejected 400 (`z.strictObject`); cross-user session revoke returns 404 | ADR-0005 §7; ASVS V8.2.1, V8.2.2 | `apps/server/src/db/queries.ts:1-245`, `apps/server/src/sync/push.ts:30-60`, `apps/server/src/routes/account.ts:207-220`, `packages/core/src/sync/protocol.ts:330-460` | `apps/server/src/api.security.test.ts` (`[SEC-26]`) across `node:sqlite` and `d1` | **PASS** |
| `SEC-27` | Account lifecycle operations: `POST /api/account/reset` requires exact `RESET <username>` and advances `min_valid_seq = seq + 1`; recovery token is `SHA-256`-stored, 10 m TTL, single-use; `DELETE /api/account` deletes all user rows across every table | ADR-0005 §4 & A1x; ASVS V2.3.1, V6.4.1, V15.3 | `apps/server/src/routes/account.ts:146-205`, `apps/server/src/routes/auth.ts:210-281`, `apps/server/src/db/queries.ts:140-235` | `apps/server/src/api.security.test.ts` (`[SEC-27]`) across `node:sqlite` and `d1` | **PASS** |
| `SEC-28` | Startup & Worker misconfiguration fail-closed: missing/bad `PEPPER` or `WRAP_KEY`, invalid `TRUSTED_PROXIES`, or set `TRUST_PROXY` exits Node (code 1) and returns generic `500 server_error` on Worker with security headers + `no-store`, logging variable names never values; POSIX `0600` DB & `0700`/`0600` backups | ARCH §9.8, §15; ADR-0005 §3; B3b; ASVS V13.1.1, V13.4.1, V16.5.1 | `apps/server/src/config.ts:45-145`, `apps/server/src/node.ts:45-57`, `apps/server/src/worker.ts:81-99`, `apps/server/src/misconfigured.ts:9-16`, `apps/server/src/db/node-sqlite.ts:21-81`, `apps/server/src/jobs/backup.ts:189-260` | `apps/server/src/headers-config.security.test.ts` (`[SEC-28]`), `apps/server/src/db/node-sqlite.test.ts` (`umask 0002` `0600` & `db_mode_unchanged` `EPERM`/`EACCES` tests), `apps/server/src/jobs/backup.test.ts` | **PASS** |
| `SEC-29` | Approved cryptographic primitives & parameters: WebCrypto `AES-256-GCM`, `HKDF-SHA256` (4 domain-separated info strings), `HMAC-SHA256`, `SHA-256`, `timingSafeEqual`, and `hash-wasm` Argon2id (`v=19, m=65536, t=3, p=1, 32 B`); 12-byte CSPRNG IVs unique over 10,000 encryptions | ADR-0005 §2, §6, §7; ARCH §10; ASVS V11.2.1, V11.3.1, V11.4.1, V11.5.1 | `apps/web/src/workers/crypto.worker.ts:42-47,192-277,372-393`, `apps/server/src/auth/crypto.ts:1-95` | `apps/web/src/workers/crypto.security.test.ts` (`[SEC-29]`), `apps/web/src/workers/crypto.worker.test.ts` | **PASS** |
| `SEC-30` | Client memory zeroing & post-signup storage hygiene: `.fill(0)` overwrites passphrase UTF-8 bytes, Argon2id output, HKDF auth bytes/IKM, recovery-key random bytes, and decrypted plaintext buffers; post-signup leaves 0 secret canaries in `localStorage`, URLs, IndexedDB, or `diagnostics` | B4b checklist; ARCH §10, §13; ASVS V14.2.1, V14.3.1 | `apps/web/src/workers/crypto.worker.ts:208-212,257-261,323,391,446`, `apps/web/src/sync/account.ts:338-375` | `apps/web/src/workers/crypto.security.test.ts` (`[SEC-30]`), `apps/web/src/sync/sync.security.test.ts` (`[SEC-30]`) | **PASS** |
| `SEC-31` | Service Worker isolation & Cache Storage hygiene: built `dist/sw.js` never touches `castiron` IndexedDB; after an authenticated session + UPC shard fetch, Cache Storage contains zero `/api/` and zero cross-origin entries | ARCH §12; Q2 Deliv. 4; ASVS V14.3.2 | `apps/web/src/sw.ts:27-62`, `apps/web/src/db/dataRoutes.ts:10-45` | `e2e/security/sw-and-signout.spec.ts` (`[SEC-31]` on Chromium & WebKit), `e2e/db-sw.spec.ts` | **PASS** |
| `SEC-32` | JSON import security: `__proto__`/`constructor`/`prototype` at any depth leave `Object.prototype` untouched; deep nesting & > 100M-char files fail within time bounds; wrong `format`/`version`, cross-table/duplicate IDs, & > `MAX_RECORD_BYTES` (40,960 B) rejected into `report.failed` while valid siblings import; fuzzing never throws; 1 live row per logical key | ARCH §5.5; Q2 Deliv. 5; ASVS V1.4, V2.2.1, V5.2.1, V15.2 | `apps/web/src/db/transfer.ts:184-552`, `apps/web/src/features/settings/data/jsonImportPreview.ts:35-133` | `apps/web/src/db/transfer.security.test.ts` (`[SEC-32]`), `apps/web/src/features/settings/data/csv-import.security.test.ts` (`[SEC-32]`) | **PASS** |
| `SEC-33` | Workout CSV import resilience: `parseCsv` & `prepareWorkoutCsvImport` handle UTF-8 BOM and CRLF/LF, reject malformed/unclosed quotes, enforce 25 MiB & 100,000-row limits, and skip workouts with > 40 exercises or > `MAX_RECORD_BYTES` | B8 Deliv. 8; Q2 Deliv. 5; ASVS V2.2.1, V5.2.1 | `apps/web/src/features/settings/data/csv.ts:9-159`, `apps/web/src/features/settings/data/workoutCsvImport.ts:492-805` | `apps/web/src/features/settings/data/csv-import.security.test.ts` (`[SEC-33]`) | **PASS** |
| `SEC-34` | CSV export formula-injection defense (CWE-1236): `sets.csv`, `diary.csv`, and `body.csv` prefix string cells starting with `=`, `+`, `-`, `@`, `\t`, or `\r` with `'` while keeping negative numeric values unprefixed | ARCH §5.5; Q2 Deliv. 5; ASVS V1.2 | `apps/web/src/db/transfer.ts:570-594,654-834` | `apps/web/src/db/transfer.security.test.ts` (`[SEC-34]`) | **PASS** |
| `SEC-35` | Diagnostics privacy & `nodeId` truncation: `Copy report`, `/diagnostics` collector, and `diagnostics` ring exclude usernames, passphrases, recovery keys, cookies, keys, record contents, and food names, and truncate `nodeId` and `meta.clock`'s node suffix to 4 hex digits | ARCH §17; B8 Deliv. 10; Q2 Deliv. 6; ASVS V14.2.4, V16.3.1 | `apps/web/src/features/settings/diagnostics/report.ts:89-108,216-220`, `apps/web/src/features/settings/diagnostics/DiagnosticsPage.tsx:118-213,742-748` | `apps/web/src/features/settings/diagnostics/diagnostics.security.test.ts` & `e2e/security/sw-and-signout.spec.ts` (`[SEC-35]` screen + `Copy report` clipboard check; `Q2-2` fixed in `1ab2b48` / `69dbff8`) | **PASS** |
| `SEC-36` | Hosted TLS 1.2+/1.3 configuration, automatic HTTP → HTTPS redirect, and live HSTS header enforcement on the production domain | ADR-0005 §7; ARCH §15; ASVS V12.1.1, V12.2.1 | `apps/server/src/security-headers.ts:27`, `apps/web/public/_headers:4` (header definitions verified locally; edge TLS requires live deploy) | Deferred to §8 First-Deploy Checklist & `docs/deploy-cloudflare.md` §4 (local test servers bind HTTP loopback) | **NOT TESTABLE LOCALLY** |
| `SEC-37` | Hosted Cloudflare Workers + Static Assets + production D1 deployment verification (`K12`, live `__Host-sid` browser cookie over HTTPS, `CF-Connecting-IP`, `_headers` `! Cache-Control` detach, `ORIGIN`, `ALLOW_SIGNUP`, Cron Trigger, offline secret backup) | ARCH §15; KNOWN_ISSUES `K12`; ASVS V13.1.1, V13.2 | `apps/server/wrangler.jsonc`, `apps/server/src/worker.ts:46-115` | Deferred to §8 First-Deploy Checklist & `docs/deploy-cloudflare.md` §4 (no public deployment without explicit user approval) | **NOT TESTABLE LOCALLY** |
| `SEC-38` | Real iPhone Safari & Home Screen PWA verification: Argon2id 64 MiB `t=3` latency (< 1.5 s), `pagehide` `keepalive` fetch, IndexedDB `Blob` persistence, and direct Open Food Facts CORS on iOS | ADR-0005 Verification; ARCH §19 #3 & #5; `K4`, `K5`, `K30` | `apps/web/src/workers/crypto.worker.ts:854-861`, `apps/web/src/sync/lifecycle.ts` | Deferred to §8 First-Deploy Checklist & `docs/qa/iphone-checklist.md` (Playwright `iphone-webkit` verified locally) | **NOT TESTABLE LOCALLY** |
| `SEC-39` | Web Push rest-timer endpoint & Service Worker `push` handler (`B9`, Should-have) | ARCH §12, §18 (`B9`) | Not implemented (deferred post-MVP Should-have task) | Task `B9` is not merged/scheduled for MVP; schedule security check if `B9` lands | **NOT TESTED** |
| `SEC-40` | Signup recovery-kit confirmation gate: Step 1 registers account and Step 2 blocks in-app/browser navigation (`useBlocker` + `enableBeforeUnload`) until two random 5-char groups are confirmed | ADR-0005 §4 & 2026-12-08 amendment; B8 `msg_9f62dcab0060` #3; ASVS V2.3.1 | `apps/web/src/features/account/flows/AuthFlows.tsx:179-195`, `apps/web/src/features/account/flows/RecoveryKitStep.tsx:59,125-130` | `e2e/account-flows.spec.ts:126-210`, code reading (§7.2 item 6 records tab-close residual; §7.3 item 1 records ADR-0005 §4 lines 60–62 amendment) | **PASS** |
| `SEC-41` | SQL injection prevention: 100% bound `?1.. ?N` parameterized SQL statements across server queries, rate limits, sessions, and sync batches | ADR-0005 §7; ASVS V1.2 (CWE-89) | `apps/server/src/db/queries.ts:1-245`, `apps/server/src/sync/push.ts:30-123`, `apps/server/src/test/backends.ts:46-79` (`denseChecked`) | `apps/server/src/api.security.test.ts` (`[SEC-41]` SQLi & CRLF probes across `node:sqlite` and `d1`) | **PASS** |

---

## 5. Supply Chain, Static Review & Protocol Notes (Deliverables 2, 6, 7)

1. **`npm run audit` & `npm audit --json` (`K20`):**
   - `npm run audit` (`npm audit --audit-level=high`) exits `0`.
   - `npm audit --json` reports `0 critical`, `0 high`, `4 moderate`, `0 low`, `0 info` across `glob@11.1.0`
     (`GHSA-3g3m-2fjr-6pw4`, `GHSA-c6wh-w8c3-cv3g`) and `minimatch@10.2.6` (`GHSA-g3hv-75wg-m249`,
     `GHSA-c859-jr93-m5j4`), pulled in exclusively via `vite-plugin-pwa@2.0.0` → `workbox-build@7.4.1`.
   - **Runtime reachability:** **Not reachable at runtime.** Every affected package has `"dev": true` in
     `package-lock.json` and runs only at build time (`vite build`) over trusted repository asset filenames in
     `apps/web/dist/`. Neither `apps/web/dist/` nor `apps/server` imports `glob`, `minimatch`, or `workbox-build`.
2. **Install scripts (`hasInstallScript` vs `allowScripts`):**
   - Root `package.json:63-66` sets `"allowScripts": { "esbuild@0.28.2": true, "workerd@1.20261201.1": true }`.
   - Scanning all entries in `package-lock.json` for `"hasInstallScript": true` found **3** packages, all `"dev": true`:
     `node_modules/esbuild` (`0.28.2`), `node_modules/workerd` (`1.20261201.1`), and `node_modules/fsevents` (`2.3.3`,
     `"optional": true` macOS file watcher, blocked from running scripts by `allowScripts`). Matches `ARCHITECTURE.md`
     §13.
3. **Pinned versions in `package.json`:**
   - `.npmrc` enforces `save-exact=true` and `engine-strict=true`. Every external dependency and devDependency across
     `package.json`, `apps/web/package.json`, `apps/server/package.json`, `packages/core/package.json`, and
     `tools/data/package.json` uses an exact `X.Y.Z` version (no `^`, `~`, `>=`, or URL ranges; internal workspace
     references `@castiron/core: "*"` resolve locally within npm workspaces).
4. **URLs in built `apps/web/dist/` & `dist/sw.js` inspection:**
   - Extracting all `http://` and `https://` strings from `apps/web/dist/` (excluding `data/` JSON content) found:
     - **Open Food Facts API hosts:** `https://world.openfoodfacts.org` and `https://search.openfoodfacts.org`
       (`_headers`, `api-*.js`, `schema-*.js`).
     - **Static external `<a target="_blank" rel="noopener noreferrer">` links (user-clicked, never auto-fetched):**
       dataset & OSS licence URLs (`fdc.nal.usda.gov`, `opendatacommons.org`, `creativecommons.org`, `gnu.org`,
       `opensource.org`, `unlicense.org`, `eff.org`, `github.com/...`), `ADR-0008` assistant launchers
       (`https://chatgpt.com`, `https://claude.ai`, `https://gemini.google.com` in `AskStep.tsx:119`), and PRD `WB-5`
       eating-disorder helplines (`anad.org`, `beateatingdisorders.org.uk`, `butterfly.org.au`, `nedic.ca` in
       `LowIntakeCard.tsx:87`).
     - **Inert library constants / dead fallback strings:** XML/SVG/MathML/JSON-Schema namespace URIs,
       React/Dexie/Workbox error-doc URLs, and `zxing-wasm`'s default `fastly.jsdelivr.net` URL template inside
       `barcode.worker-*.js` — which `createZxingReader()` (`apps/web/src/workers/barcode.worker.ts:46-48`) overrides
       via `overrides: { locateFile: () => wasmUrl }` to load the local same-origin `/assets/zxing_reader-*.wasm` asset
       (and which CSP `connect-src` would also block).
   - **`apps/web/dist/sw.js`:** Contains **0** occurrences of `castiron` (its only `indexedDB` calls belong to
     Workbox's `workbox-expiration` timestamp store for `upc-<release>`) and **1** call to `self.skipWaiting()`, gated
     inside `t.type === "SKIP_WAITING"`.
5. **DOM sinks, dynamic `href`s, `message` listeners & `log(` call sites:**
   - Grep across `apps/`, `packages/`, and `tools/` found **0** production uses of `dangerouslySetInnerHTML`,
     `innerHTML` / `outerHTML` assignment, `insertAdjacentHTML`, `document.write`, `srcdoc`, `eval(`, or `new Function`
     (`apps/web/src/lib/theme.test.ts` and `apps/web/src/ui/focusRestore.test.ts` are jsdom unit test fixtures).
   - Every dynamic `href=` in `apps/web/src/` is a TanStack Router internal path, a `blob:` download URL from
     `URL.createObjectURL`, a static constant array (`DATA_ATTRIBUTIONS`, `SUPPORT_RESOURCES`, `AI_ASSISTANTS`), or
     validated by `safeReturnTo()` (`apps/web/src/features/nutrition/returnTo.ts:22-29`, enforcing `/food/` prefix, no
     `//`, no `\`, no control/whitespace chars).
   - Zero `window.addEventListener('message', ...)` handlers exist; message listeners exist only on dedicated `Worker`
     instances (`crypto-client.ts:106`, `jsonImportPreview.ts:164`, `parse.worker.ts:14`), same-origin
     `BroadcastChannel` (`lib/broadcast.ts:85`), and `sw.ts:65` (`SKIP_WAITING`).
   - Auditing all `log(` call sites in `apps/web/src/` and `apps/server/src/` confirmed every call passes numeric
     counts, HTTP status codes, table names, or `errorCode(err)` identifiers — never record contents, food names,
     usernames, passphrases, keys, cookies, or IPs (`backups_scheduled` in `apps/server/src/jobs/backup.ts:442` logs
     `{ dir, keep }` on Node startup per `docs/task-specs/B3b.md:125`).
6. **CSRF (`originCheck` vs Hono `csrf()`) & `register` enumeration notes (Deliverable 2):**
   - **CSRF:** `B3`'s `originCheck` (`apps/server/src/pipeline.ts:157-170`) is **strictly stronger** than Hono 4.13's
     built-in `csrf()` middleware: Hono's `csrf()` skips requests whose `Content-Type` is `application/json`, whereas
     `originCheck` enforces `Origin === config.origin` (or `Sec-Fetch-Site: same-origin` when `Origin` is absent) on
     **every** non-`GET`/`HEAD` `/api/*` request regardless of `Content-Type`, backed by JSON-only `bodyRules()` and
     Node's `hostCheck()`.
   - **What `POST /api/auth/register` reveals:** When signups are open (`ALLOW_SIGNUP=true` and users `< MAX_USERS`),
     registering an existing normalized username returns `409 { error: { code: "username_taken" } }` — unavoidable for
     interactive username selection and bounded by the shared `10` per clock minute per-IP (IPv6 per `/64`) rate limit
     (`SEC-14`). When signups are closed (`ALLOW_SIGNUP=false` or `count >= MAX_USERS`), `403 signup_closed` runs
     **before** the username check (`apps/server/src/routes/auth.ts:116-127`), revealing nothing on closed instances.

---

## 6. Findings (`Q2-1`..`Q2-3`, `Q2V-1`, `Q2V-2`)

### `Q2-1` — ESLint configuration did not ban `dangerouslySetInnerHTML`, DOM HTML sinks, or `eval()`
- **Status:** **FIXED** in `1ab2b48` (tests split & enabled in `69dbff8`).
- **Severity:** **Low** — Zero exploitable sinks existed in shipped code and browser CSP (`script-src 'self'
  'wasm-unsafe-eval'`) blocked `eval()` at runtime, but a future change introducing `dangerouslySetInnerHTML` or
  `.innerHTML =` would have passed `npm run lint` (`SEC-11`).
- **CWE / ASVS 5.0:** CWE-79, CWE-95 / OWASP ASVS 5.0 `V1.2.1`, `V15.2.1`
- **Location & Fix:** `eslint.config.js:357-460` now enables `'no-eval': 'error'` across all JS and TS files and
  enforces `no-restricted-syntax` across `apps/**/*.{ts,tsx}` and `packages/**/*.{ts,tsx}` banning
  `dangerouslySetInnerHTML`, `innerHTML`/`outerHTML` assignment, `insertAdjacentHTML`, and
  `document.write`/`document.writeln` (only the two jsdom setup files `apps/web/src/lib/theme.test.ts` and
  `apps/web/src/ui/focusRestore.test.ts` are exempted from `innerHTML` assignment). Verified by 6 separate passing tests
  in `apps/web/src/db/eslint.security.test.ts` (`69dbff8`).
- **Owner task:** `B0` / `Q2-fix`.

### `Q2-2` — `/diagnostics` and `Copy report` exposed the full 16-hex `nodeId` inside `sync.clock`
- **Status:** **FIXED** in `1ab2b48` (unit & E2E tests enabled in `69dbff8`).
- **Severity:** **Low** — `nodeId` is a random 64-bit local HLC tie-breaker rather than a credential, but emitting all
  16 hex digits in `sync.clock` defeated the 4-hex-digit truncation of `nodeIdPrefix` (`B8.md:158`, `Q2.md:110`) and
  allowed bug reports from the same install to be linked (`SEC-35`).
- **CWE / ASVS 5.0:** CWE-359 / OWASP ASVS 5.0 `V14.2.4`
- **Location & Fix:** Shared helper `truncateClockNodeId()`
  (`apps/web/src/features/settings/diagnostics/report.ts:100-108`) cuts the trailing node segment of HLC strings to its
  first 4 lowercase hex digits in both `collectDiagnosticsSnapshot()` (`DiagnosticsPage.tsx:210`) and
  `buildDiagnosticsReport()` (`report.ts:219`). Verified in
  `apps/web/src/features/settings/diagnostics/diagnostics.security.test.ts` and `e2e/security/sw-and-signout.spec.ts`
  (`69dbff8`), and documented in `docs/ARCHITECTURE.md` §17.
- **Owner task:** `B8` / `Q2-fix`.

### `Q2-3` — Unbroken long strings in `/body` weigh-in notes and `/account/sessions` device names overflowed `390 px`
- **Status:** **FIXED** in `1ab2b48` (E2E test expanded & enabled in `69dbff8`).
- **Severity:** **Low** — All strings rendered safely as plain text (zero XSS), but unbroken 400-char notes on `/body`
  (`WeighInHistory.tsx`) and 100-char unbroken device names on `/account/sessions` (`ManageFlows.tsx`) caused horizontal
  overflow at `390×844` (`SEC-10`).
- **CWE / ASVS 5.0:** CWE-20 (UI layout/reflow degradation) / ARCH §16 & Q2 Deliverable 4
- **Location & Fix:** Added `min-w-0` to `BodyPage.tsx:107` and `WeighInHistory.tsx:52-53,121` with bounded
  `[overflow-wrap:anywhere]` on the weigh-in note (`WeighInHistory.tsx:125`), and `min-w-0 max-w-full
  [overflow-wrap:anywhere]` on `session.deviceName` (`ManageFlows.tsx:378-381`). Verified on both `/body` and
  `/account/sessions` at `390 px`, `320 px`, `720 px` (`200%` zoom), and `200%` root text in
  `e2e/security/xss-and-text.spec.ts` (`69dbff8`).
- **Owner task:** `B7a2` / `B8` / `Q2-fix`.

### `Q2V-1` — Per-IP auth rate limit keyed on the full IPv6 address instead of `/64` (`Q2-verify.md` §4)
- **Status:** **FIXED** in `1ab2b48` (Node & Worker tests added in `69dbff8`).
- **Severity:** **Low** — Keying `ipRateLimit` on the full IPv6 address allowed a client holding a residential or cloud
  IPv6 `/64` allocation to rotate interface identifiers past the `10` per clock minute per-IP auth limit on `prelogin`,
  `register`, `login`, and `recover/start` (`SEC-14`), while per-username lockouts (`10 / 15 m`) and client Argon2id
  remained intact.
- **CWE / ASVS 5.0:** CWE-307, CWE-770 / OWASP ASVS 5.0 `V2.4.1`, `V6.3.1`
- **Location & Fix:** `rateLimitIpBucket()` in `apps/server/src/rate-limit.ts:52-112` (using Web-standard `URL` IPv6
  canonicalization with zero Node-only imports so both Worker and Node entries share it) keys IPv4 and IPv4-mapped IPv6
  (`::ffff:a.b.c.d`) per full IPv4 address, keys other IPv6 addresses (including compressed `::`, bracketed, and `%zone`
  forms) by their `/64` prefix (`h0:h1:h2:h3::/64`), and falls back to the raw string on invalid input. Verified across
  both Node and Worker entries in `apps/server/src/client-ip.test.ts` (`69dbff8`).
- **Owner task:** `B3` / `Q2-fix`.

### `Q2V-2` — "Remove all data from this device" left `upc-*` Cache Storage caches (`Q2-verify.md` §4)
- **Status:** **FIXED** in `1ab2b48` (unit & E2E tests added in `69dbff8`).
- **Severity:** **Info** — `deleteDatabase()` wiped IndexedDB and `DEVICE_KEYS` as promised by `ARCHITECTURE.md` §5.3,
  but left `upc-<release>` public barcode shard caches in Cache Storage (`SEC-15`).
- **CWE / ASVS 5.0:** CWE-212 / OWASP ASVS 5.0 `V7.4.2`, `V14.3.1`
- **Location & Fix:** `deleteUpcCaches()` in `apps/web/src/db/account.ts:120-129` deletes every Cache Storage bucket
  whose name starts with `upc-` during `deleteDatabase()`, preserving Workbox's precache so offline shell loads still
  work and ignoring missing or failing `caches` APIs. Verified in `apps/web/src/db/store-lifecycle.test.ts` and
  `e2e/security/sw-and-signout.spec.ts` (`69dbff8`), and documented in `docs/ARCHITECTURE.md` §5.3.
- **Owner task:** `B4a` / `Q2-fix`.

---

## 7. Accepted & Residual Risks and Doc Discrepancies (Deliverables 8 & 10)

### 7.1 Re-Assessment of Tracked Known Issues (`K10`, `K11`, `K13`, `K14`, `K20`)

| ID | Current Accuracy | Assessed Severity | Q2 Recommendation |
|---|---|---|---|
| `K10` | **Still accurate.** `SyncLimiter` (`apps/server/src/rate-limit.ts:204-238`, `120 req/min/user`) is stored in per-isolate/per-process memory to avoid D1 write amplification on every push/pull, whereas security-critical `ip:`, `user:`, and `lock:` rate limits are persisted globally in SQLite/D1. | **Low** (availability / resource fairness only; requires authenticated session) | **Keep accepted for v1.** Revisit with Cloudflare Durable Objects or Workers Rate Limiting binding only if multi-isolate sync abuse is observed. |
| `K11` | **Still accurate.** `QUOTA_BYTES` (`50 MiB` default) is checked in `push.ts:309-319` before the write batch (`S0_RESERVE` updates `bytes_used` atomically, and `runDailyJob` recomputes `bytes_used` from `SUM(records.size)` daily). Two concurrent 1 MiB pushes can overshoot `QUOTA_BYTES` once by < 1 MiB, after which all net-positive pushes return `507 quota_exceeded`. | **Info / Low** (bounded by 1 MiB per concurrent request; shrinking/delete pushes remain allowed by design) | **Keep accepted for v1.** Bounded overshoot cannot exhaust D1 storage while `MAX_USERS` (`500`) and `1 MiB` `bodyRules` hold. |
| `K13` | **Still accurate.** `normalizeUsername` (`packages/core/src/text/username.ts`) NFKC-normalizes, lowercases, and restricts usernames to `[a-z0-9_-]{3,32}`, so visual homoglyphs (`rn` vs `m`, `1` vs `l` if typed, `0` vs `o`) are distinct accounts. Castiron has zero social/sharing/messaging features between accounts. | **Info** (zero cross-user attack surface) | **Keep accepted for v1.** Revisit only if multi-user coaching or sharing features are ever added. |
| `K14` | **Still accurate.** Authenticated re-auth failures (`passphrase`, `recovery-kit`, `DELETE /api/account` in `apps/server/src/routes/account.ts:58-72`) increment the same `user:<hmac>` counter as unauthenticated `login` / `recover/start`, so a stolen session cookie can trigger up to a 1 h username lockout — which anyone who knows the username can already trigger via `/api/auth/login`. Active sessions continue syncing normally during a username lockout. | **Low** (temporary 1 h lockout on credential-change/new-login actions only; bounds online passphrase guessing if a cookie leaks) | **Keep accepted for v1.** Optional v1.1 enhancement: separate `reauth:<sessionId>` counter that revokes the offending session after 10 failures instead of locking the username. |
| `K20` | **Still accurate.** `npm audit --json` reports the same 4 `moderate` advisories (`glob` / `minimatch` via `vite-plugin-pwa` → `workbox-build`); `npm run audit` (`--audit-level=high`) passes with 0 high/critical. Verified 100% dev/build-only (`"dev": true` in `package-lock.json`) and unreachable at runtime in both `apps/web` and `apps/server`. | **Low** (build-time dev tooling on trusted repo files only; `npm audit fix --force` would downgrade `workbox-build` across breaking versions) | **Keep accepted for v1.** Upgrade `vite-plugin-pwa` / `workbox-build` cleanly once upstream publishes a non-breaking release with `glob >= 14.0.6`. |

### 7.2 Design-Accepted Residual Risks (ARCHITECTURE §13 & ADR-0005)

1. **Malicious web deployment (`ARCH §13`, `ADR-0005` Consequences):** As with every browser-based E2E encrypted web
   vault, a compromised origin serving trojanized JavaScript could capture a passphrase on next entry. Mitigated by
   open-source code, self-hosting (`apps/server/src/node.ts`), user-approved prompt-mode SW updates (`SEC-9`),
   non-extractable `CryptoKey` DEK at rest (`SEC-15`), and strict CSP (`connect-src` restricted to `'self'` and Open
   Food Facts).
2. **Server withholding or replaying encrypted records (`ARCH §13`):** A compromised server cannot forge or read records
   (`SEC-8`), and replaying an older valid blob is ignored by deterministic HLC LWW/field-level CRDT merge
   (`packages/core/src/sync/merge.ts`), while withholding blobs affects cloud sync availability only (local IndexedDB
   copy remains intact and exportable).
3. **No ciphertext length padding in protocol v1 (`ADR-0005 §6`):** Record `size` is visible to the server
   (`records.size`) and may hint at record type (e.g., multi-slot workout vs water log). Disclosed in the `/account`
   privacy summary (`AccountPage.tsx`).
4. **Metadata visible to server & SQLite files (`ARCH §13`, `§15`):** Server operators and SQLite database/backup files
   (`castiron.sqlite` and `-wal`/`-shm` enforced `0600` on POSIX in `node-sqlite.ts:21-72`, logging `db_mode_unchanged`
   if non-owner `chmod` returns `EPERM`/`EACCES`, and `castiron-YYYYMMDD.sqlite` created `0600` inside `0700`
   `BACKUP_DIR` in `backup.ts:193-220`) hold plaintext usernames, session device names, record counts/sizes/timestamps,
   and transient HMAC-hashed IP buckets, never health/workout/nutrition content or keys.
5. **Unused 10-minute recovery token after `verifyRecoveryKit` (`apps/web/src/sync/account.ts:534-552`):** Verifying an
   existing recovery kit calls `POST /api/auth/recover/start` without `recover/finish`, leaving one `SHA-256`-hashed
   single-use token in `recovery_tokens` until its 10-minute expiry (`runDailyJob` purges expired rows). Because the
   raw token travels only in the TLS response to the authenticated user's browser and is discarded in memory, it is
   unexploitable.
6. **Browser tab closed between sign-up `register` and recovery-kit confirmation (`SEC-40`, `ADR-0005 §4`):** Step 1
   (`AuthFlows.tsx:179`) registers the account on the server and Step 2 (`RecoveryKitStep.tsx:125-130`) blocks leaving
   via `useBlocker` + `enableBeforeUnload`. If the tab crashes or is force-closed before Step 2 completes, the account
   exists without a confirmed kit; the signed-in device stays functional and the user can re-issue a fresh recovery kit
   from `/account`.

### 7.3 Documentation-vs-Code Discrepancies Found (All Resolved in `Q2-fix`)

1. **`docs/adr/0005-auth-and-e2e-encryption.md` §4 (lines 60–62) vs `AuthFlows.tsx:179` &
   `RecoveryKitStep.tsx:125-130`:** ADR-0005 §4 originally stated the client confirms two recovery-kit groups *before*
   calling `register`, whereas B8 registers on Step 1 and blocks navigation on Step 2 per coordinator decision
   `msg_9f62dcab0060` #3 (`SEC-40`). **Resolved:** Recorded in `ADR-0005` under the `2026-12-08` Amendments section.
2. **`docs/adr/0005-auth-and-e2e-encryption.md` §5 (line 97) main body vs Amendments (lines 185–190):** Line 97 in §5
   reads `Hono csrf()`, while the A1x amendment at lines 185–190 documents its replacement by `originCheck` +
   `hostCheck`. **Resolved:** Added an explicit `2026-12-08` cross-reference note in `ADR-0005` Amendments pointing line
   97 to lines 185–190.
3. **`docs/ARCHITECTURE.md` §17 (line 1564) & §13 Threat 4 (line 1462):** `ARCHITECTURE.md` line 1564 listed
   `meta.clock` without noting 4-hex node truncation (`Q2-2`), and line 1462 stated `lint-enforced` before `Q2-1`
   landed. **Resolved:** Truncated `meta.clock` in code (`1ab2b48`), enforced the ESLint bans (`1ab2b48`), and updated
   `ARCHITECTURE.md` §5.3, §9.6, §13 (lines 1462 and 1465), and §17 (line 1564).

---

## 8. First-Deploy & Real-iPhone Security Checklist (`NOT TESTABLE LOCALLY`)

> [!IMPORTANT]
> **`docs/deploy-cloudflare.md` §4 is the step-by-step operator copy of this checklist** (covering both the Cloudflare
> Access preview and the production deploy). Execute every item below only with explicit user approval and the user's
> own Cloudflare login (`SEC-36`, `SEC-37`, `SEC-38`). Run all `wrangler` commands from `apps/server` with `npx`.

- [ ] **1. Wrangler authentication & D1 database creation (`deploy-cloudflare.md` §2.3, §3.1–3.2, `K12`):** From
  `apps/server`, sign in via `npx wrangler login` and confirm the target account with `npx wrangler whoami`. Create the
  database with `npx wrangler d1 create castiron --no-update-config`, paste the printed `database_id` into
  `d1_databases[0].database_id` in `apps/server/wrangler.jsonc` (replacing the all-zero placeholder), and apply the
  schema with `npx wrangler d1 migrations apply castiron --remote` (`npx wrangler d1 migrations list castiron --remote`
  shows no pending migrations).
- [ ] **2. Offline generation & backup of `PEPPER` and `WRAP_KEY` (`ARCH §15`, `ADR-0005 §3`, `deploy-cloudflare.md`
  §3.3):** Generate two independent 32-byte CSPRNG unpadded base64url secrets (43 chars each, never committed to git),
  upload from `apps/server` via `npx wrangler secret put PEPPER` and `npx wrangler secret put WRAP_KEY` (`npx wrangler
  secret list` confirms both names), and store an offline backup copy — losing `WRAP_KEY` renders all cloud-wrapped DEKs
  permanently unrecoverable.
- [ ] **3. Add `ORIGIN` & set sign-up policy in `wrangler.jsonc` (`ARCH §9.8`, `deploy-cloudflare.md` §1.3, §3.4):**
  Add `ORIGIN` to `vars` in `apps/server/wrangler.jsonc` (it is absent by default and the Worker refuses to start
  without it):
  ```jsonc
  "vars": {
    "ENVIRONMENT": "production",
    "ORIGIN": "https://castiron.<account>.workers.dev",
    "MAX_USERS": "500",
    "ALLOW_SIGNUP": "true"
  }
  ```
  Align sign-up policy to the deployment mode: for a preview behind Cloudflare Access, deploy first with
  `"ALLOW_SIGNUP": "false"` and `"MAX_USERS": "3"`, verify unauthenticated `/api/health` is blocked by Access, and only
  then redeploy with `"ALLOW_SIGNUP": "true"`; for a personal instance without Access, deploy with
  `"ALLOW_SIGNUP": "true"` and `"MAX_USERS": "1"`, create the owner account immediately, and redeploy with
  `"ALLOW_SIGNUP": "false"`.
- [ ] **4. Full production dataset build, deploy & D1 parameter check (`ARCH §15`, `deploy-cloudflare.md` §3.5–3.6,
  §4.1, `K12`):** From repo root run `npm run data:build && npm run build && npm run data:check-dist` (confirming
  `manifest.source === "full"` and all 1,000 UPC shards exist), then from `apps/server` run `npx wrangler deploy`. Watch
  `npx wrangler tail` (confirming zero `config_invalid` or SQL errors), verify `/api/health` returns `200`, verify
  `/data/upc/<release>/000.json` and `999.json` return `200`, and run registration, login, two-browser sync (including
  conflict resolution), and session revocation against production D1 (`?1.. ?N` binding check).
- [ ] **5. Live TLS, HTTP → HTTPS redirect, and ADR-0005 §7 headers (`SEC-36`, `K12`, `deploy-cloudflare.md` §4.3.3):**
  Fetch `http://<domain>/` (confirm `301` or `308` redirect to `https://`), then inspect response headers on
  `https://<domain>/`, `/index.html` (`307` → `/`), `/sw.js`, `/assets/<chunk>.js`, `/manifest.webmanifest`,
  `/data/manifest.json`, `/data/upc/<release>/000.json`, `/api/health`, and `/api/nope`:
  - Full `Content-Security-Policy` including `upgrade-insecure-requests`
  - `Strict-Transport-Security: max-age=63072000; includeSubDomains`
  - `X-Content-Type-Options: nosniff`, `Referrer-Policy: no-referrer`, `Cross-Origin-Opener-Policy: same-origin`,
    `Cross-Origin-Resource-Policy: same-origin`, `Permissions-Policy: camera=(self), microphone=(), geolocation=(),
    payment=(), usb=()`
  - `Cache-Control: no-cache` only (single value, no comma-joined second value) on `/`, `/sw.js`,
    `/manifest.webmanifest`, and `/data/manifest.json` (`! Cache-Control` detach rule in `_headers`, `K12`), `public,
    max-age=31536000, immutable` on `/assets/*` and `/data/upc/*`, and `no-store` on `/api/*`.
- [ ] **6. Live Workers Static Assets routing edge cases (`K12`, `deploy-cloudflare.md` §4.2, §4.3.4):** Confirm `GET
  /data/missing.json` and `GET /data/upc/9999/999.json` return `404` with `Cache-Control: no-store` (never `200` SPA
  HTML), and `GET /api` and `GET /api/nope` return `404` JSON `{"error":{"code":"not_found","message":"Not found"}}`.
- [ ] **7. Live `__Host-sid` cookie & cross-origin `Origin` check (`SEC-20`, `SEC-12`, `deploy-cloudflare.md`
  §4.3.5–4.3.6):** Sign in over HTTPS in a desktop browser and iOS Safari; verify `Set-Cookie` sets `__Host-sid` with
  `HttpOnly; Secure; SameSite=Strict; Path=/` and no `Domain`. Then send a cross-origin write probe including the two
  required protocol headers (because `protocolGate` in `pipeline.ts:109-121` runs before `originCheck` at `:157-169` and
  otherwise returns `426 update_required`):
  ```sh
  curl -i -X POST https://<domain>/api/auth/logout \
    -H "X-Castiron-Protocol: 1" -H "X-Castiron-Client: 0.1.0" -H "Origin: https://evil.example"
  ```
  Confirm `403` with `{"error":{"code":"forbidden","message":"This request is not allowed"}}`.
- [ ] **8. Edge `CF-Connecting-IP` rate limit & Cron Trigger (`K12`, `SEC-14`, `deploy-cloudflare.md` §4.3.7, §5):**
  Start right after `:00` so all 11 requests fall inside **one fixed clock minute** (`10` auth requests per clock minute
  per IPv4 address or IPv6 `/64` prefix) and send 11 `POST /api/auth/prelogin` requests (with `X-Castiron-Protocol: 1`,
  `X-Castiron-Client: 0.1.0`, `Origin: https://<domain>`, and JSON body); confirm ten `200`s followed by `429
  rate_limited` with `Retry-After` (while a second device on mobile data still signs in). Run `npx wrangler d1 execute
  castiron --remote --command "SELECT * FROM rate_limits ORDER BY window_start DESC LIMIT 3"` to confirm only
  `ip:<43-char-base64url>` HMACs are stored. Confirm the `17 3 * * *` daily maintenance Cron Trigger fires cleanly in
  Cloudflare **Workers & Pages → `castiron` → Settings → Trigger Events** (or `npx wrangler tail` at 03:17 UTC).
- [ ] **9. Real iPhone Safari & Home Screen PWA verification (`K4`, `K5`, `K30`, `SEC-38`):**
  - Run `/diagnostics` → `Measure key derivation` on the physical iPhone and confirm Argon2id (`64 MiB, t=3`) completes
    in `< 1.5 s` without memory eviction.
  - Verify `pagehide` `keepalive` push sync when backgrounding/closing the Home Screen PWA, IndexedDB `Blob` persistence
    for progress photos across app restarts (`K30`), and direct Open Food Facts CORS lookup (`K4`).
  - Execute the camera barcode autofocus, Wake Lock, standalone safe-area, share-card, and Ask your AI share-sheet
    checks against their expected pass criteria in `docs/qa/iphone-checklist.md` (`docs/qa/`).
