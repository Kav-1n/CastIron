# L1-checklist: first-deploy security checklist in the Cloudflare guide

## Outcome

`docs/deploy-cloudflare.md` section 4 is now "Smoke test and security checks". It covers every item of
`docs/security/Q2-report.md` section 8 that the guide did not already cover, with a command or click and an expected
result for each. Each check is tagged **Preview**, **Preview (browser)** or **Real deploy only**, and a short pointer
in 1.3.5 lists which checks the private preview can use. Section 9 (real iPhone) is now a table of six checks.
`docs/self-hosting.md` has `--user-group` on the `castiron-backup` useradd line.

Nothing was run against Cloudflare, on Windows PowerShell, behind Caddy or on a real iPhone. The status codes, headers
and the rate-limit loop were run against the local Node entry (`node src/node.ts`, port 4958, throwaway secrets,
`DB_PATH` and `BACKUP_DIR` in `/tmp`); everything else was checked against the code and config only.

## Files changed

- `docs/deploy-cloudflare.md`: TOC entry, 1.3.5 pointer paragraph, section 4 (4.1, 4.2, 4.3.1 to 4.3.9), section 9.
- `docs/self-hosting.md`: line 287, `useradd --create-home --user-group --shell /bin/sh castiron-backup`. The only other
  useradd (line 198) already had `--user-group`.
- `docs/notes/L1-checklist.md`: this note.

## Verification table

"Local" means run against the local Node entry on the production build.

| Claim | File:line | Result |
|---|---|---|
| `database_id` is a placeholder zero id that must be replaced | `apps/server/wrangler.jsonc:39` | Confirmed; the guide refers to 3.1 |
| Cron is `17 3 * * *` | `apps/server/wrangler.jsonc:43-46` | Confirmed |
| `vars` hold ENVIRONMENT, MAX_USERS, ALLOW_SIGNUP; ORIGIN is not in the file and must be added | `wrangler.jsonc:47-51`, `config.ts` | Confirmed; vars block shown in 4.3.1 |
| PEPPER and WRAP_KEY are 32 bytes, 43 characters unpadded base64url | `apps/server/src/config.ts:45-56` | Confirmed |
| A bad variable logs `config_invalid` naming variables only, and the Worker answers 500 | `apps/server/src/worker.ts:92-97` | Confirmed |
| CSP, HSTS, Permissions-Policy and the other headers | `apps/server/src/security-headers.ts:8-33`, `apps/web/public/_headers:4-11` | Strings copied exactly |
| HSTS and `upgrade-insecure-requests` left out on http loopback | `security-headers.ts:35-58` | Confirmed; local run shows neither |
| Cache-Control per path | `apps/web/public/_headers:14-39`, `spa.ts` | Local HEAD: `/`, `/sw.js`, `/manifest.webmanifest`, `/data/manifest.json` give `no-cache`; `/assets/*.js` gives `public, max-age=31536000, immutable` |
| Every `/api/*` answer, errors included, is `no-store` | `apps/server/src/pipeline.ts:31-37` | Local: `/api/health`, `/api`, `/api/nope` give `no-store` |
| A missing `/data/...` file is a 404, not the app shell | `spa.ts:98-103`, `servesShell` at `spa.ts:41-46` | Local: `/data/missing.json` gives 404 with `no-store`, also for HEAD |
| `/api` and `/api/nope` give JSON `not_found` | `apps/server/src/errors.ts` | Local: confirmed |
| `/index.html` gives 307 to `/` | Cloudflare `html_handling`, hosted only | Local server gave 307; Cloudflare itself not run |
| Protocol gate needs `X-Castiron-Protocol: 1` and `X-Castiron-Client` of 0.1.0 or later, else 426 | `packages/core/src/sync/protocol.ts:32-33`, `apps/server/src/app.ts:92`, `pipeline.ts:109-121` | Local: 426 without the headers |
| Wrong `Origin` on a state-changing request gives 403 `forbidden` | `pipeline.ts:157-169` | Local: 403 `{"error":{"code":"forbidden","message":"This request is not allowed"}}` |
| Rate limit: 10 per fixed clock minute per address, shared by prelogin, register, login, recover/start | `apps/server/src/rate-limit.ts:7-8`, `25-26`, `43-55`, `routes/auth.ts:95,108,163,210` | Local: ten 200s, then 429 with `retry-after` 57 and `rate_limited` |
| `rate_limits` keys are `ip:`, `user:` or `lock:` plus a 43-character HMAC | `apps/server/src/auth/secrets.ts:65-67` | Local DB: `ip:` keys 46 characters long, `count` 12 after twelve requests |
| Cookie `__Host-sid`, HttpOnly, Secure, SameSite=Strict, Path=/, no Domain | `apps/server/src/auth/session.ts:23-28`, `103-117` | Read from code; attribute order in the header not checked |
| Daily job logs `daily_job` with `tombstonesPurged`, `usersTouched`, `usersRechecked` | `apps/server/src/jobs/daily.ts:89-94` | Confirmed |
| Argon2id 64 MiB (`m=65536`), `t=3` | `packages/core/src/sync/protocol.ts:182` | Confirmed |
| `manifest.source` is `full` on a full build | `tools/data/src/check-dist.ts:76` | Local build gives `"fixtures"`, as expected; `full` not seen |
| `wrangler tail --search`, `secret list`, `d1 migrations list --remote`, `d1 execute --command` | Wrangler 4.171.0 `--help` | Flags exist; nothing was run with `--remote` |
| The env name for the local DB is `DB_PATH` | `apps/server/src/jobs/backup.ts:104-106` | Used for the local run |
| `useradd --user-group` in the backup user line | `docs/self-hosting.md:287` | Changed |

Doc checks: `npx prettier --check` passes on the two guides (and on this note); no prose line over 120 characters
(tables and `[ref]:` lines exempt); no CR; the link and anchor check reports 0 bad of 23 URLs, and nothing links to the
old `#4-smoke-test` anchor. `docs/self-hosting.md` has one TAB at line 174, inside the Caddyfile code block
(`reverse_proxy` indent); it was there before this task and Caddyfile syntax uses it, so I left it.

## The 8 mismatches from `docs/notes/Q2-verify.md` section 6

1. **D1 create and `database_id`.** Not repeated; 4.3.2 refers to step 3.1, which has `d1 create` and the paste.
2. **`wrangler login` and `wrangler deploy`.** Not repeated; they stay in 2.3 and 3.6. Every command in 4.3 runs from
   `apps/server` with `npx wrangler`, and the preview adds `-c wrangler.preview.jsonc`.
3. **Rate limit windows.** 4.3.7 says "fixed clock minute": start 11 requests right after :00, expect ten 200s then 429,
   and rerun if the eleventh was 200.
4. **`ORIGIN` in `vars`.** 4.3.1 shows the whole `vars` block with `ORIGIN`.
5. **`ALLOW_SIGNUP`.** Follows the guide's own sequence (preview 1.3.2 and 1.3.4, no Access 1.4, real deploy 3.4 and
   8.3); 4.3.1 points to them instead of restating the values.
6. **One 404 path.** `/data/missing.json` in 4.2 and 4.3.4.
7. **Cron check.** 4.3.8: Trigger Events shows `17 3 * * *`, and `tail --search daily_job`.
8. **Item 9.** 4.3.9 points to section 9 and to `docs/qa/iphone-checklist.md` "once it exists" (`docs/qa/` does not yet
   exist).

### A ninth mismatch

Q2 item 7's logout `curl` has no `X-Castiron-Protocol` and `X-Castiron-Client` headers, so the protocol gate answers
426 before the Origin check ever runs. 4.3.6 adds both headers (the name is `X-Castiron-Client`, not `...-Version`) and
says why. Local run: 426 without them, 403 `forbidden` with them.

## Additions beyond the brief (flag for the verifier)

- 4.3.1: "For a personal instance use `MAX_USERS` `1` or close sign-up after sign-up (8.3)". This is new wording, not
  copied from another section.
- 4.1 step 4 (revoke a session) is new: Account, "Active sessions & devices", **Revoke**. The labels come from the UI
  code; I did not click through them.
- Section 9 is now a table of six iPhone checks: key derivation timing on `/diagnostics`, pagehide sync, K30 photos,
  camera barcode, Ask-your-AI share sheet (ADR-0008), Open Food Facts from Safari (K4).
- PowerShell forms (`curl.exe`, backtick continuation, `Select-String`, `Set-Content`, `ForEach-Object`) sit next to the
  sh forms.
- Preview rule: the preview is behind Access, so a bare `curl` gets the sign-in redirect. Preview checks use browser
  developer tools; the bare-curl checks (http redirect, 4.3.6, 4.3.7) are real deploy only.

## Open issues

- The http to https redirect code on workers.dev (301 or 308) is unverified; the guide says "301 or 308".
- `CF-Connecting-IP` handling on Cloudflare is still K12; 4.2 and 4.3.7 are the checks.
- The `Set-Cookie` attribute order was not checked; the guide lists attributes without an order.
- The PowerShell loops and `Select-String` forms are untested.
- Cloudflare dashboard labels ("Workers & Pages", "Settings", "Trigger Events") are unverified.
- The `Cache-Control` of the hosted `/index.html` 307 is unknown, so the table says "none required".
- `docs/qa/iphone-checklist.md` does not exist yet; the guide says so.
- Nothing was run against Cloudflare.

## Recommended follow-ups

- When Q3 writes `docs/qa/iphone-checklist.md`, replace "once it exists" in 4.3.9 and section 9.
- After the first real deploy, record the observed redirect code and `/index.html` headers, and update 4.3.3.

## Fix round 1

Verifier note `docs/notes/L1-checklist-verify.md` (513534b): 0 blocker, 1 major, 2 minor, 2 nit. All five fixed in
`docs/deploy-cloudflare.md`; line numbers are those of the file after the fix.

1. **Major, 4.3.2 manifest check (:589-597, 1.3.5 pointer :251).** 4.3.2 is tagged "Preview (browser) for the manifest;
   Preview for the migration list". On the preview, sign in through Access, open `<origin>/data/manifest.json` and find
   `"source"`; the `curl` and PowerShell forms stay for the real deploy. The 1.3.5 list now says "4.3.2 (browser for
   `manifest.json`)".
2. **Minor, section 9 row (:880).** The "Ask your AI" row now says "Photograph a meal and share it through Ask your AI
   (Add Food, **Quick** tab, **Ask AI**)". The button text is `ASK_AI_BUTTON_TEXT = 'Ask AI'`
   (`apps/web/src/features/nutrition/ask-ai/copy.ts:10`); the expected result is unchanged.
3. **Minor, preview `wrangler tail` (:497, :540, :582, :728).** Section 4's introduction now says that every
   `npx wrangler` command runs in `apps/server` and that the preview adds `-c wrangler.preview.jsonc`. The three tail
   commands each show the preview form too (4.2 table, 4.3.1, 4.3.8). Line 487 (section 3, real deploy) is unchanged.
4. **Nit, 4.1 step 1 (:515).** Tagged "Preview (browser)": after the Access sign-in, open `<origin>/api/health` in the
   browser.
5. **Nit, `prelogin.json` (:712).** 4.3.7 now ends with the cleanup after the twelfth request: `rm prelogin.json`
   (PowerShell: `Remove-Item prelogin.json`).

Checks: `npx prettier --check` passes on the changed files; no prose line over 120 characters; no CR; no TAB in the
guide; the link and anchor check reports 0 bad of 23 URLs. Nothing else in the guides changed.
