# B3-review — Independent security and correctness review of task B3 (server: auth, account, sync)

You are an **independent reviewer** on Castiron, a free, private, offline-first strength-training + nutrition app
(iPhone + desktop PWA, end-to-end-encrypted sync). The author was **claude-opus-5-5**; you are a different model
family on purpose. Today is 2026-12-06. This server holds every user's encrypted data and their login secrets, so
review it the way an attacker would.

## Where you are
- You run in the author's worktree: `C:/Users/kav1n/orca/workspaces/fitnessAppAttempt/b3-server` (branch
  `Kav1n/b3-server`). The author has finished and is idle.
- Base commit: `205cc25`. The change under review is `git diff 205cc25...HEAD` plus `git log 205cc25..HEAD`
  (head `23a69c8`).
- `node_modules` is already installed. Start every shell with `. .\scripts\env.ps1` from the worktree root.
  Windows PowerShell 5.1: no `&&`/`||` (use `;` and `$LASTEXITCODE`), no heredocs, no POSIX tools. For HTTP
  requests use `Invoke-WebRequest`/`Invoke-RestMethod` or `curl.exe` with `-d @file.json` bodies.
- Other worktrees may run Playwright at the same time. This branch still uses the fixed port 4310. If `npm run ci`
  fails only because port 4310 is in use, wait a few minutes and run it again, and say so in your review.

## Hard rules
- **Read-only** except one file: `docs/notes/B3-review.md`. Do **not** edit source, tests or configs, and do not
  commit, stash, reset, checkout or switch branches. The author applies the fixes.
- Local only. You may run `npm run dev:secrets`, `npm run dev:server`, `npm run dev:worker` and
  `npx wrangler d1 migrations apply castiron --local`. **Never** run `wrangler login`, `deploy`, `d1 create`, or any
  command with `--remote`, and never contact Cloudflare APIs. Afterwards delete `.dev.vars`, `.wrangler/` and `data/`
  (all gitignored) as the author did. Never print secrets into your review.
- Scratch scripts go in the OS temp dir, not in the repo.

## Read
1. `AGENTS.md`, `docs/task-specs/_build-common.md`, the task spec `docs/task-specs/B3.md` and the author's note
   `docs/notes/B3.md`.
2. ARCHITECTURE §8 (wire protocol), §9 (server, all subsections), §10 (crypto worker, for what the client sends),
   §13 (security and privacy), §14 (testing), §15 (deploy), §19 #1, #2, #4. ADR-0005
   (`docs/adr/0005-auth-and-e2e-encryption.md`) and ADR-0007 (`docs/adr/0007-sync-refinements.md`).
3. The diff. Read every changed file, tests included.

## Do
1. Run `npm run ci` once and record the result (tail of the output). If it fails, say exactly where.
2. Check every deliverable in the spec: present, complete, and behaving as specified. List anything missing.
3. **Push/pull correctness (§9.3, §9.4).** Read the SQL against §9.3 line by line. Look for: lost updates under
   concurrent pushes, a seq that can repeat or go backwards, a batch that half-applies, replay answers that differ
   from the original, `baseSeq = 0` on an existing record, `since` beyond `seq`, `min_valid_seq` and 410 `gone`
   (the author implemented `seq + 1` and says ADR-0005's `seq` is wrong — confirm or refute), pagination
   (`hasMore`, `nextSeq`) that can skip or repeat a change, quota arithmetic (bytes counted on conflict or replay,
   negative deltas on delete), `stale_key`/`dekGen` handling, and the 413 limits. Write at least one property-style
   or randomized concurrent-push script of your own against the Node server or the adapters if the existing tests
   leave doubt.
4. **Auth (§9.5, ADR-0005).**
   - Username enumeration: compare responses **and work done** for known vs unknown usernames on prelogin, login
     and recover/start (fake salt, uniform 401, lockout counting). Look for timing differences from early returns,
     a missing dummy comparison, or different response sizes/headers.
   - Secret comparison is constant time; authKey/recoveryAuthKey are stored only as peppered hashes (check the
     construction against §9 and ADR-0005); session tokens are random 32 bytes and stored hashed.
   - Lockouts and rate limits: can an attacker lock out a victim cheaply, bypass the IP limit (header spoofing on
     Node with and without `TRUST_PROXY`, `CF-Connecting-IP` on Workers), or reset a counter? Is the "successful
     login does not reset the failure counter" decision sound?
   - Account operations: passphrase change, recovery, reset (`confirm` string), delete account (are all rows and
     blobs really gone?), session list/revoke, logout. Can one user touch another user's sessions or records
     (IDOR on `/api/account/sessions/:id` and anywhere else ids come from the client)?
   - Registration: the `MAX_USERS` cap under concurrency, the UNIQUE race, username normalization (try
     homoglyphs, NFKC edge cases, zero-width characters, very long input).
5. **Cookies and CSRF (§9.1, §13).** `__Host-sid` attributes (HttpOnly, Secure, SameSite=Strict, Path=/, no
   Domain), sliding 60 d and absolute 400 d expiry actually enforced server-side, the development `sid` cookie only
   on `http://localhost` with `ENVIRONMENT=development` (try to make production config accept http), the custom
   Origin/`Sec-Fetch-Site` check (try missing Origin, `null` Origin, a different port, a sibling subdomain,
   GET with side effects, `text/plain` bodies), CORS headers (there should be none that widen access), and the
   security headers from B0 still present on API responses.
6. **Input handling.** Body size limit before parsing, content-type rules, JSON parse errors, Zod error messages
   that might echo secrets, base64url strictness, integer overflow on `since`/`baseSeq`/`dekGen`, header
   `X-Castiron-Protocol`/`X-Castiron-Client` gate (426) and version comparison (pre-release strings, garbage).
7. **Privacy.** Logs carry only event names and userId (try to make any path log a username, IP, key, token or
   blob, including error paths and the daily job). Health endpoint leaks nothing sensitive.
8. **Config and secrets.** Startup validation (`PEPPER`, wrap key, `ORIGIN`, limits), `dev:secrets` output
   permissions and gitignore coverage, no secret or `.dev.vars` committed anywhere in the diff
   (`git log -p 205cc25..HEAD` grep for key-like strings), `wrangler.jsonc` safe defaults.
9. **Parity.** The conformance suite really runs the same SQL on `node:sqlite` and local D1; note anything that
   differs between runtimes (JSON subtype handling, `RETURNING`, transactions vs `batch()`, the migrations table).
10. **The author's 10 spec fixes** (note §"Spec problems found"): say for each whether you agree, and whether the
    proposed ARCH/ADR text is right.
11. Where you claim a bug, prove it: a failing input, a quoted line, or a short script you ran (put the script's
    essential lines in the review).

## Output: `docs/notes/B3-review.md`
- First line: `VERDICT: PASS` or `VERDICT: FIX NEEDED`.
- `npm run ci` result.
- Numbered issues, most severe first. For each: **severity** (blocker / major / minor / nit), **file:line**,
  **what is wrong**, **evidence**, **suggested fix**. Security issues get a one-line attack scenario.
- Missing deliverables (if any).
- Your verdict on each of the author's 10 spec fixes.
- "Checked and fine": what you verified and found correct, so the coordinator knows your coverage.
- Mark anything you could not verify as **unverified**.

Time box: 60–90 minutes. Then report with `worker_done`: the verdict, issue counts by severity, and the top 3 issues
in one line each.
