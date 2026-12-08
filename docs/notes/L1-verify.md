# L1 Part 1 — Independent Verification

**Verdict: FIX NEEDED** (2 Major, 6 Minor, 4 Nit)

- **Branch / commit verified:** `origin/Kav1n/l1-docs` at `01c402e`, checked out on `Kav1n/l1-verify`
- **Files verified:** `docs/self-hosting.md` (382 lines), `docs/deploy-cloudflare.md` (646 lines),
  `docs/notes/L1.md` (161 lines)
- **Date & environment:** 2026-12-08 UTC, Linux build server (`google-cloud-orca-server`), Node `v26.14.0`
  (npm `11.21.3`), Wrangler `4.171.0`, port `4966`, `package-lock.json` identical to `6585e71`

Both guides are thorough, well-structured, and mostly verified by direct execution. Every environment variable,
default, security header, static route, local D1/Worker smoke check, Node backup/restore step, systemd unit syntax,
relative link, anchor, and external URL (all 23 HTTP 200) matched the code and upstream docs. Two Major issues must
be fixed before Kavin or a self-hoster follows the guides: the preview pause instruction omits
`-c wrangler.preview.jsonc` (risking a deploy to the real `castiron` Worker), and the self-hosting `rsync` command
runs as `backup@` against a `0700`/`0600` `castiron`-owned backup folder (guaranteed `Permission denied`). We also
resolved open questions 2, 3, and 4 directly from Wrangler 4.171.0 source and live local tests, and uncovered a live
upstream USDA mirror hash variance that interacts badly with `tools/data/src/lib/sources.ts`.

---

## Findings

### Finding 1 — Major: Preview pause instruction omits `-c wrangler.preview.jsonc`

- **Location:** `docs/deploy-cloudflare.md:286`
- **Evidence:** Section 1.6 states: `To pause instead of delete, set "workers_dev": false in the preview config and
  run wrangler deploy again: the link stops answering and the data stays.` Running `npx wrangler deploy` from
  `apps/server` without `-c wrangler.preview.jsonc` reads `apps/server/wrangler.jsonc` (the real `castiron` Worker).
  Before the real deploy this fails on the placeholder D1 id / missing `ORIGIN`; once `castiron` is live, it deploys
  the local working tree straight to production instead of pausing `castiron-preview`.
- **Suggested replacement (`docs/deploy-cloudflare.md:286-287`):**

```markdown
To pause instead of delete, set `"workers_dev": false` in the preview config and run
`npx wrangler deploy -c wrangler.preview.jsonc` again: the link stops answering and the data stays.
```

### Finding 2 — Major: Off-site `rsync` fails with `Permission denied` on `0700`/`0600` backups

- **Location:** `docs/self-hosting.md:273` (with `docs/self-hosting.md:189,257`)
- **Evidence:** Line 189 creates `/var/backups/castiron` with mode `0700` owned by `castiron:castiron`, and
  `apps/server/src/jobs/backup.ts:193,214,219` (confirmed empirically under both `umask 0002` and `0077`) creates
  `/var/backups/castiron` as `0700` and each `castiron-YYYYMMDD.sqlite` as `0600` owned by `castiron`. A separate
  unprivileged SSH user `backup@192.0.2.10` cannot traverse `/var/backups/castiron/` or read `0600` files owned by
  `castiron`, so the documented `rsync` command fails immediately with `Permission denied`.
- **Suggested replacement (`docs/self-hosting.md:269-274`):**

````markdown
A copy on the same disk does not survive the disk. Copy the folder to another machine as well, once a day. Because
`/var/backups/castiron` is mode 0700 and its files are mode 0600 owned by `castiron`, an unprivileged remote user
cannot read them directly: either push from the server as `castiron` (or root) to a dedicated backup host, or pull
over SSH with a restricted forced command (for example, `rsync --server --sender` via a dedicated root key):

```sh
rsync -a --include='castiron-*.sqlite' --exclude='*' root@192.0.2.10:/var/backups/castiron/ ~/castiron-backups/
```
````

### Finding 3 — Minor: Step 1.3.2 requires `<account>` for `vars.ORIGIN` before explaining how to find or register it

- **Location:** `docs/deploy-cloudflare.md:136` (and `docs/deploy-cloudflare.md:194,316`)
- **Evidence:** Step 1.3.2 instructs Kavin to set `vars.ORIGIN` to `https://castiron-preview.<account>.workers.dev`
  in `apps/server/wrangler.preview.jsonc`, but does not tell him where to find `<account>` until section 2.1 (line
  316: **Workers & Pages**, **Your subdomain**), and does not mention registering a subdomain until step 1.3.4 (line
  194, after `wrangler deploy`). If Kavin has no `workers.dev` subdomain yet or does not know it at step 1.3.2, he
  cannot write a valid `ORIGIN` without backtracking; a mismatched `ORIGIN` causes every POST request to fail `403`.
- **Suggested replacement (add a paragraph right after the table at `docs/deploy-cloudflare.md:140`):**

```markdown
To find your `<account>` subdomain before editing the file, open the Cloudflare dashboard, go to **Workers & Pages**,
and check **Your subdomain** (register one there now if your account does not have one yet).
```

### Finding 4 — Minor: `wrangler rollback` behavior and `deployments list` count misstated

- **Location:** `docs/deploy-cloudflare.md:598-602`
- **Evidence:** Verified in `node_modules/wrangler/wrangler-dist/cli.js:210922-210960` (`versionsRollbackCommand`)
  and `npx wrangler rollback --help`: running `npx wrangler rollback` with no `[version-id]` does **not** prompt you
  to pick from a list of 100 versions. It automatically selects the latest stable previous version
  (`fetchDefaultRollbackVersionId`), prompts for an optional message and yes/no confirmation, and deploys it to 100%
  of traffic. To roll back to an older version, pass its ID (`npx wrangler rollback <version-id>`). Also,
  `npx wrangler deployments list` displays only the 10 most recent deployments (`wrangler deployments list --help`);
  `npx wrangler versions list` lists older versions.
- **Suggested replacement (`docs/deploy-cloudflare.md:602-603`):**

```markdown
`rollback` without a version ID automatically picks the previous stable version, asks for an optional message and
confirmation, and makes it the active deployment at once. To roll back to an older version (among the 100 most
recent), pass its ID from `npx wrangler deployments list` (last 10) or `npx wrangler versions list`:
`npx wrangler rollback <version-id>`.
```

### Finding 5 — Minor: Step 1.5 ("Update the preview") omits `npm run data:check-dist`

- **Location:** `docs/deploy-cloudflare.md:257-261`
- **Evidence:** `package.json:33` defines `"build": "npm run data:ensure && npm run build -w @castiron/web"`. If
  `apps/web/public/data` was deleted or absent on a fresh checkout, `npm run build` silently builds fixture data.
  Step 1.5 runs `npm run build` and `wrangler deploy` without `npm run data:check-dist`, which could deploy fixture
  data to the preview and break barcode scanning and full food search (contradicting lines 124 and 584).
- **Suggested replacement (`docs/deploy-cloudflare.md:257-261`):**

```sh
npm run build
npm run data:check-dist
cd apps/server
npx wrangler deploy -c wrangler.preview.jsonc
```

### Finding 6 — Minor: Upstream proxy/CDN in front of Caddy also requires Caddy's `trusted_proxies`

- **Location:** `docs/self-hosting.md:179-180`
- **Evidence:** Verified against `https://caddyserver.com/docs/caddyfile/directives/reverse_proxy` (read 2026-12-08):
  by default Caddy ignores incoming `X-Forwarded-For` headers from upstream proxies/CDNs and overwrites them with the
  upstream proxy's IP unless Caddy's `servers { trusted_proxies ... }` global option is configured. Without configuring
  Caddy, Castiron's `resolveClientIp` (`apps/server/src/client-ip.ts:68-82`) skips `127.0.0.1` and the upstream proxy
  and falls back to `127.0.0.1`, causing all visitors to share one rate-limit bucket. Also note Castiron's
  `TRUSTED_PROXIES` accepts only exact IP addresses (no CIDRs), so wide CDN ranges cannot be listed there directly.
- **Suggested replacement (`docs/self-hosting.md:179-180`):**

```markdown
If you put another proxy or a CDN in front of Caddy, configure Caddy's `servers { trusted_proxies ... }` global
option so Caddy trusts its `X-Forwarded-For` header, add the proxy's exact IP addresses to `TRUSTED_PROXIES` (CIDR
ranges are not accepted), and make sure the outer proxy overwrites or appends `X-Forwarded-For` itself.
```

### Finding 7 — Minor: "Both commands use `--remote`" is inaccurate for `wrangler d1 create`

- **Location:** `docs/deploy-cloudflare.md:169-170` (and minor phrasing on `docs/deploy-cloudflare.md:168-169,393-394`)
- **Evidence:** `npx wrangler d1 create --help` confirms `d1 create` has no `--remote` flag — it always creates a
  remote database on Cloudflare. Only `d1 migrations apply` takes `--remote`. In addition, Wrangler 4.171.0
  (`cli.js:120252`) treats `--no-update-config` as `updateConfig = false`, which skips the interactive config-update
  prompt entirely (the "If Wrangler asks..." fallback on lines 168-169 and 393-394 is harmless but unnecessary on
  Wrangler 4.171.0).
- **Suggested replacement (`docs/deploy-cloudflare.md:168-170`):**

```markdown
Copy the `database_id` that the first command prints into `wrangler.preview.jsonc`, then run the second command.
`--no-update-config` stops Wrangler from editing `wrangler.jsonc` (if an older Wrangler asks anyway, answer no).
Wrangler lists the migrations and asks you to confirm before it applies them. Both commands act on your real
Cloudflare account (`d1 create` always targets Cloudflare; `d1 migrations apply` requires `--remote`).
```

### Finding 8 — Minor: Upstream USDA `usda-branded` mirror variance can trap `npm run data:build` on a bad cache file

- **Location:** `docs/self-hosting.md:57` and `docs/deploy-cloudflare.md:347` (root cause in
  `tools/data/src/lib/sources.ts:93-112`)
- **Evidence:** On 2026-12-08, `https://fdc.nal.usda.gov/fdc-datasets/FoodData_Central_branded_food_csv_2026-10-29.zip`
  (behind Azure App Gateway `52.245.234.40`) intermittently served two valid 451,954,262-byte ZIPs with different
  ETags and SHA-256 digests:
  - `ETag: "6aff0739-1af04656"` -> SHA-256 `8083c1ee3d64d34b2ce5339bfca691b5c46cc675e51a938a64cb7c7eb9eab5e5`
  - `ETag: "6ae24372-1af04656"` -> SHA-256 `17f1e52ea91854d8c6c266487597bf1dd6ce63441bfe27c9e61f64e2768440c7`
    (the hash pinned in `tools/data/sources.json`)
  Two initial `npm run data:build` runs hit `6aff0739` and failed with `SHA-256 mismatch for cached usda-branded`.
  Because `tools/data/src/lib/sources.ts:93-112` renames `.part` to `targetPath` *before* verifying SHA-256, a
  mismatched download stays in `tools/data/.cache/` and breaks every retry until deleted manually.
- **Suggested replacement (add one sentence at `docs/self-hosting.md:60` and `docs/deploy-cloudflare.md:347`; also
  file a code follow-up on `tools/data/src/lib/sources.ts` to verify SHA-256 before renaming `.part`):**

```markdown
If `npm run data:build` fails with a `SHA-256 mismatch` for a cached file (an upstream mirror served a mismatched
copy), delete that file in `tools/data/.cache/` and run `npm run data:build` again.
```

### Finding 9 — Nit: `useradd --system` without `--user-group` relies on distro `USERGROUPS_ENAB`

- **Location:** `docs/self-hosting.md:188`
- **Evidence:** Line 189 (`-g castiron`) and line 202 (`Group=castiron`) require a `castiron` group. `useradd --system`
  creates one on Debian/Ubuntu/Fedora (`USERGROUPS_ENAB yes` in `/etc/login.defs`), but not on distros where
  `USERGROUPS_ENAB` is `no`. Passing `--user-group` guarantees the group is created everywhere.
- **Suggested replacement (`docs/self-hosting.md:188`):**

```sh
sudo useradd --system --user-group --home-dir /var/lib/castiron --shell /usr/sbin/nologin castiron
```

### Finding 10 — Nit: Cloudflare daily job description omits 90-day tombstone purge and 7-day push-batch purge

- **Location:** `docs/deploy-cloudflare.md:496`
- **Evidence:** `apps/server/src/jobs/daily.ts:28-88` purges tombstones older than 90 days, push batches older than
  7 days, expired sessions, expired recovery tokens (`recovery_tokens`; spent ones are already deleted in
  `recover/finish`), and rate-limit rows older than 24 hours, and rechecks `bytes_used` for up to 20 users.
- **Suggested replacement (`docs/deploy-cloudflare.md:495-497`):**

```markdown
It runs the daily maintenance of ARCH §9.7: it purges deletion records older than 90 days, removes expired sessions,
expired recovery tokens, old sync batches and old rate-limit rows, and rechecks each user's storage.
```

### Finding 11 — Nit: Inline preview `d1 export` omits `-c wrangler.preview.jsonc`

- **Location:** `docs/deploy-cloudflare.md:280`
- **Evidence:** Verified in `node_modules/wrangler/wrangler-dist/cli.js:120940-120942` (`exportRemotely` calls
  `getDatabaseByNameOrBinding`, which falls back to API lookup by name), so the command works without `-c`, but
  passing `-c wrangler.preview.jsonc` matches the rest of section 1 and avoids loading production `wrangler.jsonc`.
- **Suggested replacement (`docs/deploy-cloudflare.md:280-281`):**

```markdown
so export first (`npx wrangler d1 export castiron-preview --remote --output preview.sql -c wrangler.preview.jsonc`)
if you want a copy.
```

### Finding 12 — Nit: K12 sign-in rate-limit smoke check can specify exact count and fixed-minute window

- **Location:** `docs/deploy-cloudflare.md:481`
- **Evidence:** Verified in `apps/server/src/rate-limit.ts:7-8,43-55`, `apps/web/src/sync/account.ts:396`, and live on
  `wrangler dev --local --port 4966`: each sign-in attempt sends `prelogin` + `login` (2 requests). `IP_LIMIT` is 10
  per fixed UTC clock minute (`Math.floor(now / 60_000) * 60_000`), so 5 attempts return 401 and the **6th attempt**
  returns `429` on `prelogin` (fewer if sign-up occurred in the same clock minute; crossing `:00` resets the counter).
  Separately, 10 failed logins on the same username within 15 minutes trigger `UserLock`, which would block the phone
  too if it tries the same username.
- **Suggested replacement (`docs/deploy-cloudflare.md:481`, Check column):**

```markdown
Enter a wrong passphrase six times within one clock minute on the desktop (staying under ten failed logins total on
that username so the per-account lockout does not trigger), then sign in from a phone on mobile data
```

---

## Verdicts on Author's 6 Mismatches (`docs/notes/L1.md:107-121`)

1. **ARCH §15 "about 450 MB" vs 463 MiB / ~485 MB:** **Confirmed.** `docs/ARCHITECTURE.md:1510` says "about 450 MB".
   Sum of `bytes` in `tools/data/sources.json` is `484,830,447` B (484.83 MB / 462.37 MiB; `du -sh` 463 MiB).
2. **ADR-0004 item 11 "Backups contain only ciphertext" vs ARCH §15:** **Confirmed.**
   `docs/adr/0004-server-and-database.md:91` says "Backups contain only ciphertext."
   `apps/server/migrations/0001_init.sql` stores plaintext `users.username`, `sessions.device_name`, `auth_hash`,
   `recovery_hash`, `wrapped_dek_pw`, and `wrapped_dek_rec`. Both guides accurately follow ARCH §15.
3. **`docs/qa/iphone-checklist.md` does not exist yet:** **Confirmed.** Neither `docs/qa/` nor `docs/security/` exists
   on this branch; both docs cite `docs/qa/iphone-checklist.md` as plain code text, not broken links.
4. **`.nvmrc` does not exist; Node 26.14 only in `package.json` `engines`:** **Confirmed.** `.nvmrc` is absent;
   root `package.json:9` specifies `"node": ">=26.14"`.
5. **`wrangler.jsonc` has no `ORIGIN`, and `wrangler.preview.jsonc` is not in `.gitignore`:** **Confirmed.** Checked
   `apps/server/wrangler.jsonc:47-51` and `.gitignore:1-54`. Using `.git/info/exclude` via
   `git rev-parse --git-path info/exclude` works (including in a git worktree: resolved to
   `/home/kav1nraavii/orca/projects/fitnessAppAttempt/.git/info/exclude`), though adding
   `apps/server/wrangler.preview.jsonc` to `.gitignore` remains a good follow-up.
6. **Database file created mode `0644` under loose umask:** **Confirmed.** Tested empirically on Node 26.14.0 on Linux:
   under `umask 0002`, `castiron.sqlite`, `-shm`, and `-wal` were created `0644` while `BACKUP_DIR` was `0700` and
   backup files `0600`. Under `umask 0077` (matching `UMask=0077` in the systemd unit), `castiron.sqlite`, `-shm`, and
   `-wal` were created `0600`.

---

## Verdicts on Author's 8 Open Questions (`docs/notes/L1.md:123-135`)

1. **Zero Trust Free plan requires payment details:** **Confirmed (by official docs; still open for Kavin's decision).**
   `https://developers.cloudflare.com/cloudflare-one/setup/` (read 2026-12-08) states verbatim: "Complete your
   onboarding by selecting a subscription plan and entering your payment details. If you chose the Zero Trust Free
   plan, this step is still needed but you will not be charged." Properly flagged in `deploy-cloudflare.md:66` as
   Kavin's decision with section 1.4 as fallback.
2. **Does `wrangler secret put` on a non-existent Worker offer to create it?** **Confirmed (resolved from Wrangler
   4.171.0 source).** `node_modules/wrangler/wrangler-dist/cli.js:177994-178001` catches `isWorkerNotFoundError(e)` and
   calls `createDraftWorker` (`cli.js:177845-177881`), which prompts: `There doesn't seem to be a Worker called
   "<scriptName>". Do you want to create a new Worker with that name and add secrets to it?` (default `true`), uploads
   a minimal draft Worker (`export default { fetch() {} }`), and retries `submitSecret()`.
3. **`d1 create --no-update-config` behavior:** **Confirmed (resolved from Wrangler 4.171.0 source).**
   `update-config` is registered as `type: "boolean"` (`cli.js:120291`) with yargs `"boolean-negation": true`
   (`cli.js:22514`). In `createdResourceConfig` (`cli.js:120252`),
   `defaults?.binding ?? defaults?.updateConfig ?? await confirm(...)`:
   - With `--no-update-config`: `updateConfig === false` (non-nullish), so Wrangler prints the snippet with
     `database_id`, skips the confirmation prompt, and does **not** edit `wrangler.jsonc`.
   - Without the flag: `updateConfig === undefined`, so Wrangler prompts `"Would you like Wrangler to add it on your
     behalf?"` (default `true`).
   - With `--update-config`: `updateConfig === true`, so Wrangler edits the config automatically without prompting.
4. **K12 sign-in IP rate limit ("about five attempts" per minute):** **Confirmed locally; deployed `CF-Connecting-IP`
   still open until first deploy.** Confirmed in `apps/server/src/rate-limit.ts:7-8,43-55`, `client-ip.ts`, `app.ts:52`,
   and live on `wrangler dev --local --port 4966`: 5 `prelogin`+`login` attempts (10 requests) returned 200/401, the
   **6th** attempt returned `429 rate_limited` on `prelogin`, and a second IP (`CF-Connecting-IP`) signed in `200`.
5. **Should `wrangler.preview.jsonc` go into `.gitignore`?** **Still open** (coordinator decision; recommended).
6. **Missing `docs/security/Q2-report.md` and `docs/qa/iphone-checklist.md`:** **Confirmed missing; still open**
   (waiting on Q2/Q3).
7. **Windows laptop / PowerShell 5.1 runtime behavior:** **Still open** (not run on Windows; static audit of PowerShell
   5.1 commands found no `&&`, no heredocs, proper `curl.exe` reminders, valid `Add-Content (git rev-parse --git-path
   info/exclude) apps/server/wrangler.preview.jsonc`, valid `node -e "console.log(crypto.randomBytes(32)...)"`, and
   verified `scripts/env.ps1`).
8. **Caddy, real systemd host, `rsync`, Litestream:** **Still open** (not run; static audit found Major Finding 2 on
   `rsync`, Minor Finding 6 on Caddy `trusted_proxies`, and Nit Finding 9 on `useradd --user-group`).

---

## Verification Details by Checklist Item

- **Item 1 (Full data build & `data:check-dist`):**
  - Pre-check `df -h /`: 21G free (above 12 GB threshold).
  - Fixture `data:check-dist` before full build: exit `1`, exact output:
    `[data:check-dist] Deploy check failed: <abs-path>/apps/web/dist/data/manifest.json has source="fixtures"
    (expected "full"). Run "npm run data:build" before building for deploy.`
  - `nice -n 10 /usr/bin/time -v npm run data:build`: first two attempts failed on USDA mirror
    `ETag: "6aff0739-1af04656"` (see Finding 8); succeeded on retry hitting `ETag: "6ae24372-1af04656"`: exit `0`,
    elapsed `12:23.72`, peak RSS `1,740,900 kB` (1.66 GiB / 1.78 GB).
  - `npm run build`: exit `0`, elapsed `0:06.71`, peak RSS `715,568 kB` (0.68 GiB).
  - `npm run data:check-dist`: exit `0`,
    `[data:check-dist] OK: source=full, foods=13390, exercises=903, upcShards=1000 (release 2026-10-29)`.
  - Measured sizes: `tools/data/.cache` 463 MiB (`484,830,447` B); `apps/web/public/data` 176 MiB disk (174 MiB
    apparent) in 1,005 files; `apps/web/dist` 181 MiB disk (178 MiB apparent) in 1,316 files; `node_modules` 739 MiB;
    largest dist file `foods-generic.9ae73419584f.json` (`6,782,072` B = 6.47 MiB).
- **Item 2 (Config variables & secrets):** All 16 variables in `self-hosting.md` §3 match `apps/server/src/config.ts`,
  `node.ts`, `jobs/backup.ts`, and `.dev.vars.example` (9 shared + 7 Node-only). `TRUST_PROXY=true` rejected with exit
  `1` (`TRUST_PROXY is no longer supported; it was replaced by TRUSTED_PROXIES`). Generator command
  `node -e "console.log(crypto.randomBytes(32).toString('base64url'))"` exited `0` and output 43-char unpadded
  base64url. The `update_required` message in `self-hosting.md:349-350` matches
  `apps/web/src/features/account/errors.ts:55`.
- **Item 3 (Node entry on port 4966):** Started with `ENVIRONMENT=development`, `ORIGIN=http://localhost:4966`, temp
  `DB_PATH` and `BACKUP_DIR`. `/api/health`, `/`, `/data/manifest.json` all 200; register and login 200 with matching
  `wrappedDekPw`. At 60 s, `daily_job` (`usersRechecked: 1`) and `backup_done` (`94208` B) fired. Both backup forms
  (`node scripts/backup.ts` twice; `npm run backup -w @castiron/server` printing `.dev.vars not found. Continuing
  without it.`) exited `0`; same-folder `BACKUP_DIR` exited `1` (`backup_config_invalid`); extra arg exited `2`.
  `SIGTERM` exited `0` and removed `-wal`/`-shm`. Restored with `install -m 0600` to new `DB_PATH`, restarted without
  `migrations_applied`, and login succeeded `200` with matching `wrappedDekPw`. Modes: `umask 0002` gave DB `0644`,
  backup dir `0700`, backup file `0600`; `umask 0077` gave DB `0600`, backup dir `0700`, backup file `0600`.
- **Item 4 (`wrangler dev --local --port 4966`):** Ran `npm run dev:secrets`, set `ORIGIN=http://localhost:4966`,
  applied local D1 `0001_init.sql` migration, and verified all 8 smoke checks: `/api/health` 200 `no-store` JSON;
  `/data/manifest.json` 200 `Cache-Control: no-cache` only; `/data/missing.json` 404 `text/plain` `no-store`; `/api`
  and `/api/nothing` 404 JSON `no-store`; `/index.html` `307` to `/`; `/` 200 `Cache-Control: no-cache`; UPC shards
  `000.json` and `999.json` 200 `public, max-age=31536000, immutable`; register and login 200; rate-limit hit 429 on
  attempt 6 `prelogin` for desktop IP while phone IP logged in 200.
- **Item 5 (Wrangler CLI & dry-run):** Ran `npx wrangler <cmd> --help` for all 19 commands/subcommands referenced in
  both docs. `npx wrangler deploy --dry-run -c wrangler.preview.jsonc` exited `0` (read 1,321 asset entries, 930.54 KiB
  / 161.33 KiB gzip upload, bound `castiron-preview` D1 and preview vars); temp preview config deleted immediately.
- **Item 6 (systemd, Caddy, restore, rsync):** `systemd-analyze verify --man=no` on extracted unit exited `0` with no
  warnings. `User`/`Group`, `EnvironmentFile`, `UMask=0077`, `ProtectSystem=strict`, `ProtectHome=true`,
  `ReadWritePaths`, `WorkingDirectory`, and `ExecStart` are internally consistent (`hono/compress` confirmed in
  `node.ts:88`). Restore block quoting, `sudo sh -c 'mv ...'`, and `install -m 0600 -o castiron -g castiron` are
  sound. Found Major Finding 2 (`rsync`), Minor Finding 6 (Caddy `trusted_proxies`), Nit Finding 9 (`useradd`).
- **Item 7 (Links, external facts, Workers Free CPU):** Link/anchor script found 0 broken relative links, 0 broken
  anchors, and 0 unused/missing reference definitions across both docs. All 23 external URLs returned HTTP `200` on
  2026-12-08 and all Cloudflare/Microsoft/Caddy/systemd/Litestream numbers matched the cited pages except `wrangler
  rollback` (Finding 4). **Workers Free 10 ms CPU check:** `apps/server/src/` performs zero Argon2id/scrypt/PBKDF2/
  bcrypt work (all 64 MiB Argon2id runs on the client device); `register` and `login` (`apps/server/src/routes/auth.ts`,
  `auth/secrets.ts`, `auth/crypto.ts`, `auth/session.ts`) run only a handful of native WebCrypto `HMAC-SHA256`,
  `SHA-256`, and `AES-256-GCM` calls on 32-64 B inputs (<1 ms CPU; D1 I/O does not count toward CPU). The doc claim at
  `deploy-cloudflare.md:559` is accurate.
- **Item 8 (Private preview audit for Kavin on Windows PowerShell 5.1):** Order is safe: `ALLOW_SIGNUP` starts
  `"false"`, secrets are set before deploy, Access is verified via `curl.exe -i .../api/health` before opening sign-up,
  separate Worker/D1 (`castiron-preview`) never touches `castiron`, `.git/info/exclude` blocks accidental commits, no
  command leaks secrets to git/config/argv, Zero Trust payment step is flagged as Kavin's decision, and PowerShell 5.1
  syntax (`curl.exe`, no `&&`, no heredocs, `. .\scripts\env.ps1`, `Add-Content ...`) is clean — except Major Finding
  1 (pause deploy omits `-c wrangler.preview.jsonc`), Minor Finding 3 (`<account>` lookup order), Minor Finding 5
  (step 1.5 omits `data:check-dist`), Minor Finding 7 (`--remote` phrasing), and Nit Finding 11 (`d1 export -c`).
- **Item 9 (Cleanup):** Zero processes left running in worktree; deleted `apps/web/public/data`, `apps/web/dist`,
  `apps/server/.dev.vars`, `apps/server/.wrangler`, `apps/server/wrangler.preview.jsonc`, and `/tmp/l1-verify*`;
  restored fixture data with `npm run data:ensure`. Preserved raw download cache at
  `/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ui-directions/tools/data/.cache` (`463 MiB` disk,
  `484,830,447` bytes apparent, 9 verified files). `.shots/` untouched.

---

## Command Log

| Command | Result |
|---|---|
| `git switch -c Kav1n/l1-verify origin/Kav1n/l1-docs` | Exit 0 (`01c402e`); `package-lock.json` matches `6585e71` |
| `df -h / /home` | Exit 0; 21G free on `/` (61G total, 67% used) |
| `npm run data:check-dist` (on existing fixture `dist`) | Exit 1; `source="fixtures" (expected "full")` |
| `nice -n 10 /usr/bin/time -v npm run data:build` (tries 1-2) | Exit 1; USDA `6aff0739` mirror SHA-256 mismatch |
| `nice -n 10 /usr/bin/time -v npm run data:build` (retry) | Exit 0; `12:23.72`, RSS `1,740,900 kB`, 1,000 shards |
| `/usr/bin/time -v npm run build` | Exit 0; `0:06.71`, RSS `715,568 kB`; `dist` 181 MiB, 1,316 files |
| `npm run data:check-dist` (full build) | Exit 0; `OK: source=full, foods=13390, exercises=903, upcShards=1000` |
| `node -e "console.log(crypto.randomBytes(32).toString('base64url'))"` | Exit 0; 43-char unpadded base64url |
| `TRUST_PROXY=true node src/node.ts` | Exit 1; `TRUST_PROXY is no longer supported` |
| Node entry `:4966` (`0002`/`0077`, auth, 60s job, backups, restore) | Exit 0; DB `0644`/`0600`, backup `0700`/`0600` |
| `dev:secrets`, D1 migrate, `wrangler dev --local --port 4966` | Exit 0; 8 smoke checks OK; `429` on 6th attempt |
| `npx wrangler <19 commands> --help` (in `apps/server`) | Exit 0 for all 19 commands; flags verified against docs |
| `npx wrangler deploy --dry-run -c wrangler.preview.jsonc` | Exit 0; 1,321 asset entries, 930.54 KiB upload |
| `systemd-analyze verify --man=no /tmp/l1-verify-castiron.service` | Exit 0, no output |
| Link/anchor checker script (Python, outside repo) | Exit 0; 0 broken links, 0 broken anchors, 0 broken refs |
| `curl -sIL` on all 23 external URLs | All 23 returned HTTP 200 on 2026-12-08 |
| Cleanup + `npm run data:ensure` | Exit 0; fixtures restored, `.cache` kept (463 MiB), `git status` clean |

---

## External URLs Checked (all HTTP 200, read 2026-12-08)

- Cloudflare (15):
  - `https://developers.cloudflare.com/cloudflare-one/setup/`
  - `https://developers.cloudflare.com/d1/best-practices/import-export-data/`
  - `https://developers.cloudflare.com/d1/platform/limits/`
  - `https://developers.cloudflare.com/d1/platform/pricing/`
  - `https://developers.cloudflare.com/d1/reference/time-travel/`
  - `https://developers.cloudflare.com/workers/configuration/cloudflare-access/`
  - `https://developers.cloudflare.com/workers/configuration/routing/workers-dev/`
  - `https://developers.cloudflare.com/workers/platform/limits/`
  - `https://developers.cloudflare.com/workers/platform/pricing/`
  - `https://developers.cloudflare.com/workers/previews/`
  - `https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/`
  - `https://developers.cloudflare.com/workers/wrangler/commands/d1/`
  - `https://developers.cloudflare.com/workers/wrangler/commands/general/`
  - `https://developers.cloudflare.com/workers/wrangler/commands/workers/`
  - `https://developers.cloudflare.com/workers/wrangler/configuration/`
### Microsoft (2)

- https://devblogs.microsoft.com/commandline/tar-and-curl-come-to-windows/
- https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.utility/invoke-webrequest?view=powershell-5.1
- Caddy (3):
  - `https://caddyserver.com/docs/automatic-https`
  - `https://caddyserver.com/docs/caddyfile/directives/reverse_proxy`
  - `https://caddyserver.com/docs/install`
- systemd (2):
  - `https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html`
  - `https://www.freedesktop.org/software/systemd/man/latest/systemd.service.html`
- Litestream (1):
  - `https://litestream.io/getting-started/`

---

## Not Run, and Why

- **Cloudflare authenticated/remote commands** (`wrangler login`, `wrangler login --device`, `wrangler whoami`,
  `d1 create`, `d1 migrations apply --remote`, `secret put`, `deploy`, `deployments list`, `rollback`, `delete`,
  `d1 delete`, `d1 export --remote`, `d1 execute --remote`, `d1 time-travel`, `d1 info`, `tail`, Access setup, live
  K12 deploy checks): **not run (needs Kavin's login)** — safety rule forbids logging in, creating remote resources, or
  publishing without explicit user action.
- **Windows PowerShell 5.1 execution** (`. .\scripts\env.ps1`, `curl.exe`, `Add-Content`, execution policy, laptop
  `data:build`): **not run (Linux build server, no Windows host)**.
- **Real iPhone checks** (section 1.3.5 and section 9): **not run (no real iPhone)**.
- **Caddy & HTTPS certificates, real systemd service start/stop, cross-host `rsync`, and Litestream:** **not run
  (not installed / no root service host or second machine on this build server)**; audited statically and with
  `systemd-analyze verify --man=no`.

---

## Re-verification 1

**Verdict: PASS** (0 Major, 0 Minor, 1 Nit)

- **Commit verified:** `f0c0ae4` on `origin/Kav1n/l1-docs`, merged into `Kav1n/l1-verify` at `edca416`
- **Date & environment:** 2026-12-08 UTC, Linux build server, Node `v26.14.0`, Wrangler `4.171.0`,
  `package-lock.json` identical to `6585e71`, `tools/data/.cache` preserved (`463 MiB`)

All 12 findings from round 1 are fixed and verified. The `sources.ts` code exception is clean, well-tested (52/52
tests pass across 4 files, break-and-revert proof confirmed), and verified live both against the full 463 MiB cache
and on a fresh `.part` download of `eff_large_wordlist.txt`.

### Round-1 Findings Status (F1-F12)

| # | Sev | Status | Evidence |
|---|---|---|---|
| F1 | Major | Fixed | `deploy-cloudflare.md:303-304` adds `-c wrangler.preview.jsonc`; dry-run OK (`castiron-preview`). |
| F2 | Major | Fixed | `self-hosting.md:279-336` root push + `rrsync -wo -no-del`; local test OK (0600, pull/del 12). |
| F3 | Minor | Fixed | `deploy-cloudflare.md:126-129` moves `workers.dev` subdomain lookup/register into step 1.3.2. |
| F4 | Minor | Fixed | `deploy-cloudflare.md:624-627` fixes default `rollback`, `versions list` (10), `deployments list`. |
| F5 | Minor | Fixed | `deploy-cloudflare.md:273-274` adds `data:check-dist` in step 1.5; verified `OK: source=full`. |
| F6 | Minor | Fixed | `self-hosting.md:186-190` adds Caddy global `servers { trusted_proxies }` and exact-IP note. |
| F7 | Minor | Fixed | `deploy-cloudflare.md:182-184,418-419` clarifies `--no-update-config` and `d1 create` vs `--remote`. |
| F8 | Minor | Fixed | `sources.ts` verify-before-rename + 3 retries + 7 tests; guides updated (`:79-84`, `:366-371`). |
| F9 | Nit | Fixed | `self-hosting.md:195` uses `sudo useradd --system --user-group ...`. |
| F10 | Nit | Fixed | `deploy-cloudflare.md:519-521` lists 90-day tombstones, tokens, sync batches, rate limits, recheck. |
| F11 | Nit | Fixed | `deploy-cloudflare.md:297` adds `-c wrangler.preview.jsonc` to inline preview `d1 export`. |
| F12 | Nit | Fixed | `deploy-cloudflare.md:505` specifies six wrong sign-ins per clock minute, under 10 per user (`429`). |

### New Findings

- **N1 — Nit (`docs/self-hosting.md:287`):** `sudo useradd --create-home --shell /bin/sh castiron-backup` on the
  backup host omits `--user-group`, relying on `USERGROUPS_ENAB yes` for `-g castiron-backup` on line 288 (same
  non-blocking distro portability nit as F9). Suggested: add `--user-group`.

### Additional Verification Checks

- **`git check-ignore -v` (`deploy-cloudflare.md:158`):** Ran with `apps/server/wrangler.preview.jsonc` both absent
  and present on disk; printed `.gitignore:48:apps/server/wrangler.preview.jsonc	apps/server/wrangler.preview.jsonc`
  (exact match with line 161), and `git status --short` stayed clean with the file present.
- **Code exception (`sources.ts`, `sources.test.ts`, `pipeline.test.ts`):**
  - `npx vitest run tools/data`: **4 files, 52 tests passed** (`sources.test.ts` 7, `substitution-report.test.ts` 8,
    `needs.test.ts` 19, `pipeline.test.ts` 18).
  - Verified by code read: mismatched download stays in `*.part` and is removed in `finally` (never reaches
    `targetPath`); only `source.sha256` is accepted; network/timeout/HTTP errors throw immediately on attempt 1 (no
    `catch` around `fetch`); spies are restored on assertion failure via top-level `afterEach(() =>
    vi.restoreAllMocks())` in both `sources.test.ts:47-48` and `pipeline.test.ts:93-94`; final error names `id`,
    `source.url` (with filename), `source.sha256`, and `received`.
  - **Break-and-revert proof:** Temporarily moved `await rename(tmpPath, targetPath)` before `verifyFile(...)` in
    `sources.ts`; `npx vitest run tools/data/src/lib/sources.test.ts` failed (`2 failed | 5 passed (7)`: cache left
    non-empty with `wordlist.txt`). Restored with `git checkout -- tools/data/src/lib/sources.ts`; re-run passed 7/7.
  - **Cached build & fresh `.part` path:** `nice -n 10 /usr/bin/time -v npm run data:build` with the 463 MiB cache
    exited `0` in `12:26.59` (peak RSS `1,566,692 kB`, 0 socket messages). Deleting only
    `tools/data/.cache/eff_large_wordlist.txt` and running `npm run data:words` cleanly re-downloaded via `.part`,
    verified SHA-256 `addd35536511597a02fa0a9ff1e5284677b8883b83e986e43f15a3db996b903e` (`108,800` B), renamed to
    `eff_large_wordlist.txt`, and left zero `.part` files.
- **Note, ARCH, ADR-0004, links:** `docs/ARCHITECTURE.md:1510` now says `about 485 MB of cached downloads`.
  `docs/notes/L1.md` closes open questions 2, 3, and 5, marks 4 resolved locally, and keeps ADR-0004 item 11 untouched
  with a clear proposed correction in mismatch 2. Link/anchor check: 0 errors across `docs/self-hosting.md` (16
  headings, 6 refs) and `docs/deploy-cloudflare.md` (28 headings, 17 refs); 0 placeholder markers.
- **F2 `rrsync` details:** Tested locally with `/usr/bin/rrsync` v3.2.8 via fake-ssh `-e` wrapper using the exact
  `rsync -a --include='castiron-*.sqlite' --exclude='*'` and `rrsync -wo -no-del` flags: initial push exited `0`
  (preserving `0600` inside `0700` dir and excluding non-matching files), repeat overwrite exited `0`, `--delete` was
  refused (`option --delete has been disabled`, exit `12`), and pull was refused (`reading from write-only server is
  not allowed`, exit `12`). `ssh-keygen -t ed25519` created `0600` private key and `0644` `.pub`.

### Re-verification 1 Command Log

| Command | Result |
|---|---|
| `git merge --no-ff f0c0ae4` | Exit 0 (`edca416`); `package-lock.json` matches `6585e71` |
| `npx vitest run tools/data` | Exit 0; 4 files, 52 passed (7 in `sources.test.ts`) |
| Break-and-revert proof on `tools/data/src/lib/sources.ts` | Broken: exit 1 (2 failed / 7); restored: exit 0 (7/7) |
| `git check-ignore -v apps/server/wrangler.preview.jsonc` | Exit 0; `.gitignore:48:...wrangler.preview.jsonc` |
| `npx wrangler versions list --help` | Exit 0; confirms "List the 10 most recent Versions" |
| `rsync -a` + `/usr/bin/rrsync -wo -no-del` (fake-ssh `-e`) | Push 0, repeat 0 (0600/0700), `--delete` 12, pull 12 |
| `ssh-keygen -t ed25519 -N '' -C castiron-push -f <tmp>` | Exit 0; private key mode `0600`, `.pub` mode `0644` |
| `nice -n 10 /usr/bin/time -v npm run data:build` (cached) | Exit 0; `12:26.59`, peak RSS `1,566,692 kB`, 0 downloads |
| `npm run build && npm run data:check-dist` | Exit 0; `OK: source=full, foods=13390, exercises=903` |
| `npx wrangler deploy --dry-run -c wrangler.preview.jsonc` | Exit 0; `castiron-preview` bindings, 1,325 asset entries |
| `rm eff_large_wordlist.txt && npm run data:words` | Exit 0; re-downloaded via `.part`, SHA-256 OK, 0 `.part` |
| Link/anchor script + placeholder grep | 0 link/anchor/ref errors; 0 placeholder hits in guides |
| Cleanup + `npm run data:ensure` | Exit 0; fixtures restored, `.cache` kept (463 MiB) |

### Not Run in Re-verification 1

- **Real SSH login, `castiron-backup` account, `/etc/cron.d/castiron-push` job, and two-host push** (`self-hosting.md`
  §7.2): not run (no second host or root SSH service; `rsync` + `rrsync -wo -no-del` tested locally with a stand-in).
- **Cloudflare authenticated/remote commands, Windows PowerShell 5.1, Caddy, real systemd host, Litestream, and real
  iPhone:** not run (same environment and safety rules as round 1).
