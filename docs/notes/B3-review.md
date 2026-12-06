VERDICT: FIX NEEDED

# B3 independent review

Reviewed `Kav1n/b3-server` at `23a69c8` against `205cc25`. Findings total **2 blocker, 6 major, 7 minor, 0 nit**. Source references are relative to the repository. This review changes only this note.

## CI and local verification

`npm run ci` exited **0** on the first run. Format, lint, both server typechecks, coverage, build, browser smoke tests and the high-severity audit gate passed. No port retry was needed. The audit reported four moderate findings in the existing Workbox/glob/minimatch chain. The lockfile is unchanged.

```text
 Test Files  22 passed (22)
      Tests  498 passed (498)
  27 passed (22.2s)
> npm audit --audit-level=high
4 moderate severity vulnerabilities
```

- Started the Node entry on an ephemeral loopback port with generated dev secrets and in-memory SQLite. Health, register, prelogin, login, push and pull returned 200. Push and pull agreed on sequence 1. Health carried CSP, and registration set the development `sid` with HttpOnly.
- An independent fixed-seed Node SQLite test ran 48 concurrent CAS rounds. Each round submitted two to seven distinct batches, each with a competing update on a shared base and one independent insert. Exactly one update won each round, independent inserts all landed, applied seqs were unique, seq advanced by the full reserved range and byte accounting equaled the sum of stored blob lengths. The essential assertions were:

  ```js
  const replies = await Promise.all(inputs.map((input) => push(ctx, input)));
  const winners = replies.map((r) => r.results[0]).filter((r) => r.status === 'ok');
  assert.equal(winners.length, 1);
  assert(replies.every((r) => r.results[1].status === 'ok'));
  assert.equal(new Set(appliedSeqs).size, appliedSeqs.length);
  assert.equal(after.seq, before.seq + 2 * inputs.length);
  assert.equal(after.bytes_used, after.actual);
  ```

- Competing credential and authorization cases below use source evidence. The independent scripts used synthetic fixtures and in-memory SQLite. CI exercised production SQL through local D1. No remote Cloudflare services were used. Generated `.dev.vars` was removed. No workspace `.wrangler/` or `data/` was created by this review.

## Findings

### 1. Blocker — The server rejects its own full-resync cursor after tombstone cleanup

**Files.** `apps/server/src/sync/pull.ts:31`, `apps/server/src/sync/pull.ts:49`, `apps/server/src/jobs/daily.ts:52`, `docs/ARCHITECTURE.md:673`.

**Problem and evidence.** A full resync starts at 0, which bypasses the watermark. Its next request uses a positive `nextSeq` and immediately becomes subject to the watermark it is trying to recover from. My Node SQLite fixture left 501 live rows with seqs 1–501 and purged a tombstone at seq 502 through the real daily job. The first page returned 500 rows with `nextSeq: 500, hasMore: true`. The continuation returned 410, so the last live row was unreachable through the documented full-resync flow. Even a single-page full resync can restart the loop when its final live row is below the watermark.

```js
await runDailyJob(db, now); // Fixture has live seqs 1–501 and an expired tombstone at seq 502.
const first = await pull(db, userId, { since: '0' });
assert.equal(first.nextSeq, 500);
assert(first.hasMore);
await assert.rejects(pull(db, userId, { since: String(first.nextSeq) }), { code: 'gone' });
```

**Fix.** Specify an explicit full-resync continuation bound to the account generation and purge watermark, then advance a completed resync to its safe high-water cursor. Coordinate the wire change with B4b and test both row- and byte-limited continuations, including a purged last row.

### 2. Blocker — Credential revocation can be followed by a new session or recovery token based on old credentials

**Files.** `apps/server/src/routes/auth.ts:149`, `apps/server/src/routes/auth.ts:183`, `apps/server/src/db/queries.ts:72`, `apps/server/src/db/queries.ts:120`.

**Problem and evidence.** Credential verification reads a user snapshot. Login then inserts via `newSession` without an `onlyIf` guard. Recovery start likewise inserts by user ID and expiry alone. Passphrase change, reset, recovery finish and kit rotation do their revocation work in a transaction separate from those issuance paths. A revocation transaction can therefore commit after the credential snapshot is read and before the unguarded insert. A newly minted session or recovery token survives that revocation. The login response also uses the old generation and wrapped DEK from the original snapshot.

**Security scenario.** Someone with an old compromised passphrase or recovery kit can retain account access across the very rotation meant to invalidate it.

**Fix.** Make issuance conditional on the verified credential generation still being current, in the same transaction as the insert, and build the response from that same generation. Check the affected-row count before issuing any token or cookie. Cover rotation and reset interleavings on both adapters.

### 3. Major — A push can commit old-generation ciphertext after reset

**Files.** `apps/server/src/sync/push.ts:20`, `apps/server/src/sync/push.ts:186`, `apps/server/src/sync/push.ts:217`, `apps/server/src/routes/sync.ts:21`, `apps/server/src/db/queries.ts:214`.

**Problem and evidence.** Generation validation reads outside the batch. S0's only predicate is `WHERE id = ?1`, and the subsequent rows and replay record have no generation condition. A reset committed in between empties the table and changes the DEK. A pending insert can then pass the record CAS and be acknowledged inside the reset account with ciphertext encrypted for the previous DEK. The route also omits the session identity from the transactional push context.

**Security scenario.** A revoked device's in-flight request can put ciphertext back into a wiped account, leaving the active device with records it cannot decrypt.

**Fix.** Enforce generation and current session authorization inside the write transaction, including on upserts and replay-row insertion. Make rejected batches commit no seq, bytes, records or replay state. Keep the generation check close enough to the replay path that an intervening reset cannot revive an old acknowledgment.

### 4. Major — Destructive account changes use stale authorization and failed changes can delete live tokens

**Files.** `apps/server/src/routes/account.ts:124`, `apps/server/src/routes/account.ts:154`, `apps/server/src/db/queries.ts:121`, `apps/server/src/db/queries.ts:172`, `apps/server/src/db/queries.ts:200`, `apps/server/src/db/queries.ts:214`, `apps/server/src/db/queries.ts:285`.

**Problem and evidence.** Reset uses only the user ID once the session middleware has run. Account deletion proves a passphrase in one operation and deletes by user ID in a later one. Passphrase change and kit rotation constrain the old credential, but lack a current session condition, and the passphrase revocation statement checks for the new hash without confirming this request made the swap. Kit rotation and recovery finish have unconditional final deletes of all recovery tokens for the user, even when their guarded UPDATE affected zero rows. Recovery finish also carries the timestamp from before its crypto work into the token-validity predicates.

**Security scenario.** A stale authorized request can undo another device's recovery or revocation decision, and a failed competing recovery operation can invalidate a newly issued token.

**Fix.** Tie each destructive batch to a single transactional authorization and mutation outcome. Guard cleanup and session revocation on that outcome, perform expiry checks at the commit decision, and include the expected account generation where applicable. Return the uniform 401 on failed authorization.

### 5. Major — Pull checks the watermark separately and materializes up to 41.75 MiB per page

**Files.** `apps/server/src/sync/pull.ts:6`, `apps/server/src/sync/pull.ts:27`, `apps/server/src/sync/pull.ts:38`.

**Problem and evidence.** `SELECT min_valid_seq` and the record read are separate database operations. A purge can commit between them, leaving an incremental pull with an accepted cursor and a page that silently omits its purged tombstone. The record query also selects and deserializes all 501 blob values before the JavaScript loop applies the 2 MiB limit. At 87,382 characters per blob this is 43,778,382 characters before result and serialization overhead. Unsuccessful push changes have a related amplification path because `CURRENT_ROWS` materializes up to 200 existing blobs independent of the submitted blob lengths (`apps/server/src/sync/push.ts:60`, `:125`).

**Security scenario.** Ordinary requests on a large account can exhaust shared runtime memory under concurrency. The production failure threshold is **unverified**.

**Fix.** Use one consistent database snapshot for cursor validation and row selection. Select the ordered page with the byte budget in the database before hydrating blob values, with a small look-ahead for `hasMore`. Define a bounded conflict reply mechanism with B4b.

### 6. Major — Lockout escalation can count one burst as multiple lockouts

**Files.** `apps/server/src/rate-limit.ts:64`, `apps/server/src/rate-limit.ts:83`, `apps/server/src/rate-limit.ts:92`, `apps/server/src/routes/auth.ts:67`.

**Problem and evidence.** The lock check precedes verification and failure recording. Every in-flight failure at count 10 or higher can insert a lock whose primary key contains its own millisecond timestamp. Equal timestamps deduplicate. Distinct timestamps accumulate lockouts even when all requests passed the same pre-lock check. The doubling test advances a fixed clock over sequential failures, so it leaves this case uncovered. The spec also makes a targeted lockout inexpensive by design, since the first ten failures alone can prevent legitimate login and recovery.

**Security scenario.** Concurrent bad requests against a known username can extend a single intended lockout and deny the owner access.

**Fix.** Make the per-user counter transition and lock creation one database operation or transaction and permit one escalation per lock cycle. Document the availability trade-off of username-only lockouts. Keeping failures after a successful login is reasonable within an ordinary fixed window because it preserves the guessing budget. Avoid carrying stale windows from a previous account if a username is reused.

### 7. Major — Node trusts the first forwarded address without authenticating the proxy

**Files.** `apps/server/src/node.ts:27`, `apps/server/src/node.ts:49`, `apps/server/.dev.vars.example:22`.

**Problem and evidence.** With `TRUST_PROXY` off, the resolver uses the socket address and ignores forwarded headers. With it on, every peer can supply the first `X-Forwarded-For` value. The example enables the setting for a reverse proxy without stating that the listener must be private and the proxy must replace inbound values. The default host binds all interfaces. The Worker resolver reads `CF-Connecting-IP` solely on the assumption that its ingress supplies a trustworthy value. CI injects that header directly and gives no evidence about managed edge behavior.

**Security scenario.** A reachable origin or a proxy that preserves untrusted forwarding values lets clients choose their Node IP buckets.

**Fix.** Restrict trusted forwarding to configured proxy peers and validate the resolved IP. Document the private listener and header replacement requirements. Keep the Worker resolver coupled to verified edge ingress. Managed Cloudflare header handling is **unverified** in this local review.

### 8. Major — Prelogin and registration leak account existence

**Files.** `apps/server/src/routes/auth.ts:82`, `apps/server/src/routes/auth.ts:97`, `packages/core/src/sync/protocol.ts:162`, `docs/adr/0005-auth-and-e2e-encryption.md:55`.

**Problem and evidence.** Real prelogin responses can contain any accepted stored KDF parameters. Unknown users always return the default. A nondefault profile therefore identifies a real account by response data alone. For default profiles both paths compute the fake salt and query the same index, but the existing-user path materializes a full row via `userByUsername` and performs extra JSON/Zod parsing. The current test proves shape and fake-salt stability. It provides no timing evidence. Separately, registration's required `username_taken` response reveals whether a name is registered even when the cap is full, because the existence check precedes the cap.

**Security scenario.** A party who knows a likely username can confirm an association with the service, depending on the stored profile or signup policy.

**Fix.** Use the fixed v1 KDF profile and equal-format parsing/projection for prelogin until the protocol can handle upgrades without exposing account existence. Explicitly resolve the discrepancy between public username availability and the ADR's enumeration claim. Reduce registration disclosure when signup is unavailable. Ordinary well-formed wrong credentials on login and recovery use the same dummy comparison, log event and response across known and unknown usernames. Timing equivalence is **unverified**.

### 9. Minor — Account and sync responses lack a cache prohibition

**Files.** `apps/server/src/app.ts:50`, `apps/server/src/routes/account.ts:74`, `apps/server/src/routes/sync.ts:15`.

**Problem and evidence.** The cookie-authenticated API returns account metadata, client-wrapped keys and ciphertext via GET. The response path sets security headers and JSON content type but omits an explicit cache policy.

**Security scenario.** A cache configured to retain API GETs could retain private account material and replay it after sign-out or to another session.

**Fix.** Send `Cache-Control: no-store` across private API responses, including failures. Check shared-cache behavior independently of the service worker. No shared-cache disclosure was observed.

### 10. Minor — A future cursor is accepted and echoed

**File.** `apps/server/src/sync/pull.ts:27`.

**Problem and evidence.** The watermark read does not retrieve `users.seq`. The Node fixture accepted `since=9007199254740991` and returned that exact `nextSeq`, empty changes and `hasMore: false`. A corrupted or accidentally reused cursor can leave that device silently waiting for a sequence the server has never issued. §9.4 leaves this case unspecified.

**Fix.** Define a recoverable error for future cursors with B4b and test against a consistent account snapshot. Do not silently move the cursor backwards.

### 11. Minor — SemVer and v1 key-material validation accept unsupported values

**Files.** `packages/core/src/sync/protocol.ts:150`, `packages/core/src/sync/protocol.ts:162`, `packages/core/src/sync/protocol.ts:205`, `apps/server/src/pipeline.ts:24`.

**Problem and evidence.** The version parser permits leading zeros in numeric prerelease components. Direct evaluation of `compareSemver('1.0.1-01', '1.0.0')` returned 1, and `9007199254740992.0.0` compared equal to `9007199254740993.0.0`. For the wire format, `WrappedDek` accepts 44–256 bytes while v1 defines a 60-byte AES-GCM-wrapped DEK. The KDF allows weaker and much heavier profiles than the fixed v1 parameters. A bad client can store key material incompatible with the v1 unlock path.

**Fix.** Reject noncanonical prerelease identifiers and compare numeric components exactly. Pin v1 KDF and wrap shape to the client contract, with an explicit versioned format for extensions. This gate is a compatibility check. Authentication relies on the session and credential checks.

### 12. Minor — Development cookie scope is inferred from configuration alone

**Files.** `apps/server/src/config.ts:77`, `apps/server/src/config.ts:111`, `apps/server/src/auth/session.ts:20`, `apps/server/src/node.ts:27`, `apps/server/src/pipeline.ts:77`.

**Problem and evidence.** Plain HTTP fails production ORIGIN validation. Development accepts localhost, 127.0.0.1 and ::1. The development cookie name is chosen from configured ORIGIN, even if the same process receives a request on another host. The same-origin Fetch Metadata check also has no configured-host requirement. Production ORIGIN validation chooses the Secure cookie and does not enforce HTTPS transport at the Node listener. This relies on Caddy terminating TLS and keeping the Node listener private.

**Security scenario.** A development server exposed through a network listener can issue unprotected development cookies outside the intended loopback context.

**Fix.** Bind dev listeners to loopback by default, enforce expected host and transport through trusted ingress, and codify the intended loopback aliases. Browser-specific behavior for Secure cookies on HTTP localhost is **unverified**.

### 13. Minor — The dev secret file inherits Windows permissions

**File.** `apps/server/scripts/dev-secrets.ts:12`, `:27`.

**Problem and evidence.** File creation passes Unix-style mode `0600`. On this Windows machine the generated file had three inherited ACL entries and an unprotected DACL. This machine's inheritance does not establish broad access on its own. The script grants no independent guarantee on a shared workspace, and changing the mode argument does not repair an existing file on overwrite.

**Security scenario.** A collaborator with read access inherited from a shared Windows workspace could read its development secrets.

**Fix.** Write secrets with platform-appropriate restricted permissions and atomic creation or replacement. Keep the safe default that a repeat run preserves existing secrets.

### 14. Minor — Diagnostics can echo untrusted field names and environment values

**Files.** `apps/server/src/http.ts:36`, `apps/server/src/sync/push.ts:170`, `apps/server/src/config.ts:63`, `apps/server/src/config.ts:103`, `apps/server/src/worker.ts:44`.

**Problem and evidence.** Zod's strict-object issue can contain caller-supplied unknown field names, and the code copies the issue message and paths into JSON error responses. Configuration error messages also interpolate raw invalid values for several non-secret names, including malformed ORIGIN. Thus a secret pasted into the wrong configuration field can reach startup logs despite the Worker comment promising names only. The examined app error and daily-job handlers log event names and error types without raw exception messages.

**Security scenario.** Sensitive text put in a misnamed request field or the wrong configuration variable can be retained by client diagnostics or operator logging.

**Fix.** Render errors with allowlisted field names and short fixed messages, omit raw environment values, and test log and response redaction across error paths.

### 15. Minor — The Worker config-error response skips security headers

**Files.** `apps/server/src/worker.ts:39`, `apps/server/src/worker.ts:50`, `apps/server/src/app.ts:51`.

**Problem and evidence.** Misconfiguration returns `errorResponse(...)` before the Hono app exists. This bypasses all B0 header middleware. Standard API errors and health do pass through that middleware. The config-error body is fixed text in JSON, so the direct exposure is limited.

**Fix.** Apply the B0 header set directly to the early Worker response, or route it through the same response wrapper. Include this path in the Worker test harness.

## Deliverable and coverage check

| Spec deliverable | Review |
| --- | --- |
| Shared protocol and tests | Present for all endpoint payloads, applicable response schemas, error codes, limits and version constants. Minor wire-validation gaps are above. The generic error schema also permits missing extras for 410/426 even though the server sends them. |
| Username normalization and tests | Present. Registration stores normalized names. Tests cover NFKC compatibility spellings, non-Latin homoglyphs, zero-width joiner, soft hyphen, bounds, reserved names and duplicate normalized names. ASCII look-alikes such as variants using letters and digits can still coexist. |
| Migration and runtime parity | Initial migration matches §9.2. Node applies it at startup. Local Worker migration command is documented from the server workspace. The installed Wrangler tracking-table DDL matches the Node runner. Trigger and block-comment parsing are future migration constraints documented in the runner. |
| Auth, accounts, sync, daily, limits and config | All named modules and HTTP routes exist. Core single-request flows work. The concurrent correctness defects and policy gaps above keep this deliverable incomplete. The Node timer is 60 seconds after start then every 24 hours. The Worker scheduled handler and 03:17 UTC trigger are present. |
| Dev secrets and health / Playwright | Scripts and env wiring are present. Independently verified generated values load as two 32-byte keys, are not printed, and a second invocation preserves the file. Ignore rules cover `.dev.vars`, `.wrangler/` and `data/`. Reviewed key-like additions across the commit history. The only assignment-shaped 43-character candidates were the labeled public Playwright fixtures. Health passed on all browser projects and contains only declared version/protocol/limit metadata. |
| §14 tests and handoff | All routes and error statuses are covered by the checked-in HTTP tests in aggregate, with the 500 envelope exercised through an injected static-handler error. The author supplied commands, findings and runnable local examples. Missing cases include interleaved credential rotation and revocation, revoked-session writes, paginated full resync after purge, future cursor, and lockout escalation with concurrent requests on different timestamps. The duplicate-batch HTTP test injects an already-committed competing batch inside the adapter, although the author describes two parallel HTTP pushes. The independent CAS script exercised actual concurrent callers with distinct batch IDs. |

## Verdict on the author's 10 spec fixes

1. **Custom CSRF middleware — agree.** Installed Hono restricts its check to form, multipart and text content types. Update §9.1 and ADR-0005 §5. I would also reject a present mismatched Origin and use Fetch Metadata as a fallback when Origin is absent. The submitted OR condition follows present §9.1. No browser CSRF bypass was established.
2. **Numbered SQL parameters — agree.** `?N` preserves the mappings and the actual SQL passes both local runtimes. The proposed footnote is right.
3. **Reset watermark — agree with `seq + 1`.** A device at the old positive `seq` would pass a strict-less-than check if the watermark were just `seq`. `since=0` remains the documented exception, and other sessions are normally revoked with 401 first. Amend ADR-0005 and also fix full resync after a tombstone watermark, finding 1.
4. **JSON subtype — agree.** Both stored representations are handled. The tests normalize the result and therefore don't establish that these particular local versions differ. A footnote is appropriate. Explicit SQL `json(...)` could make the stored format canonical.
5. **413 versus schema validation — agree for otherwise well-formed input.** The wire needs distinct status codes and the count/blob checks meet that on valid shapes. State the precedence explicitly if malformed and oversized are supplied together. Content type is currently checked ahead of the stream limit.
6. **JSON content type — agree with one wording adjustment.** Body readers require JSON. The pipeline rejects an explicitly non-JSON Content-Type on a body-capable method even when no body is present. Bodyless logout and session revoke work with the header omitted.
7. **Unknown routes — partial.** Unknown paths outside the three mount groups return 404 without negotiation. An unknown path within a group is still gated and can return 426 or 403 first. Define the prefix behavior precisely in §9.1 or align the middleware if every unknown route is intended to be a plain 404.
8. **Development cookie name — agree with making it explicit.** Clarify whether IP loopback aliases are supported and constrain them at ingress. Omit the categorical browser rejection claim unless tested for the supported browsers.
9. **Deploy ORIGIN — agree.** Set it in production vars before serving requests. The Worker fails closed when a request initializes it. The deployment itself can succeed before that check runs. The documented placeholder D1 ID remains in place.
10. **Version mismatch — agree.** Version `0.0.0` would fail negotiation when sent as the client version. Align root app version and server health metadata before B4b starts syncing. Leave the v1 minimum in place.

## Checked and fine

- **SQL parity for §19 #1/#2.** The shared suite imports the same S0, Si, Last, quota and pull SQL the app calls. Local D1 is the installed Wrangler platform proxy with remote bindings and persistence disabled. The Node adapter uses `BEGIN IMMEDIATE` and explicit rollback, and D1 uses a single native batch. Both reported per-statement changes and `RETURNING` rows as expected, and rolled back when the final replay-row insert failed.
- **Ordinary push semantics.** S0's byte-delta eligibility matches the UPSERT's unique-ID CAS rules. A create with `baseSeq=0` conflicts on an existing ID. A CAS miss creates a legal sequence gap. Replay retains the original status and applied seqs without charging bytes again. Conflicts re-read their current state by design in §9.3, so an identical request can return a different conflict payload after intervening writes. A smaller update reduces bytes, including a smaller tombstone. A same-size tombstone retains the same storage charge until purge. Concurrent batches can cross the soft quota using an earlier usage snapshot. Per-transaction byte accounting remains exact.
- **Ordinary pull and validation.** Sorting, 500-row and 2 MiB output limits, one-row minimum and look-ahead agree with §9.4 for an unchanged watermark. Positive old cursors get 410, 0 is accepted, and equality with the highest purged seq is safe because the client already saw that seq. `since` and `baseSeq` use safe integers and `dekGen` is uint32 at the wire boundary. The persisted counters have no explicit exhaustion guard, but advancing them to those bounds through ordinary service use is impractical. Canonical base64url rejects padding, non-URL alphabet, impossible lengths and stray bits. The test suite covers bad JSON, non-JSON media types, size limits, stale generations and malformed protocol headers.
- **Auth basics.** HMAC-SHA256 uses decoded key bytes and the pepper. Failed valid-shaped attempts use a full-length dummy comparison with no early content-dependent exit in the JavaScript loop. The JIT's timing behavior is **unverified**. The extra AES-GCM wrap uses a fresh IV and user/kind AAD. Session and recovery tokens contain 32 bytes of CSPRNG output and are stored as SHA-256 hashes. The account cap is part of one conditional INSERT and normalized username uniqueness is enforced in SQL. The cap and UNIQUE behavior under concurrent D1 traffic were reviewed structurally.
- **Accounts and sessions.** At rest, sessions and sync data are scoped by authenticated user ID, and session revocation uses both ID and user ID. Hard deletion cascades through records, sessions, replay rows and recovery tokens. Pseudonymous auth-limit counters age out separately. Storage-level erasure and managed backup retention are **unverified**. Serial logout, reset, passphrase changes, recovery-kit rotation and recovery finish behave as expected. The 60-day sliding and 400-day absolute checks are enforced server-side. Serial requests observe the one-hour touch interval. Parallel touches may both pass the read check.
- **Cookie and CSRF basics.** In HTTPS configuration the issued session cookie is `__Host-sid`, `HttpOnly`, `Secure`, `SameSite=Strict`, `Path=/`, with no Domain. Normal foreign, sibling, wrong-port, null or absent Origin without same-origin Fetch Metadata fails state-changing requests. The route table gives GET no destructive operations. Authenticated GET can refresh session expiry and pull counts toward the per-user rate limit. No API CORS middleware or permissive CORS header was found. The protocol headers also require an allowed browser preflight for cross-origin scripted access.
- **Privacy and scheduled cleanup.** Successful route logs use opaque user IDs. The rate-limit and cleanup logs carry scope or aggregate counts. The daily task atomically decrements bytes and advances the tombstone watermark for each deletion chunk, filters out revived rows, and removes expired rows and recounts usage. Rate-limit rows older than one day are checked once daily, so §13's literal retention promise of “within a day” is stronger than §9.7's daily schedule.
- **§19 #4.** The installed PSL-derived tldts 7.6.5 data with private domains enabled identified workers.dev as a private suffix. It returned the same registrable domain for two siblings under one account and different registrable domains across accounts. This confirms the same-site analysis against the local snapshot. Siblings still need host-only cookies and same-origin CSRF checks. The live list and browser behavior remain **unverified**. [Public Suffix List](https://publicsuffix.org/list/public_suffix_list.dat)
- **Remaining platform verification.** Production Edge source-header trust, Workers CPU and D1 response ceilings, production scheduled invocation and real-device/browser cookie behavior are **unverified**. The reviewed local D1 suites exercise SQL semantics. Hosted Free-plan limits remain unverified.

## Re-review (fix round 1)

VERDICT: FIX NEEDED

Reviewed `c60282a` on `Kav1n/b3-server` against the coordinator's fix body and addendum. **0 blocker, 3 major, 5 minor, 0 nit** remain. The two original blockers are resolved. The first-parent series also contains `f9b5725`, which implements the other core protocol changes before the device-name commit. `git show --remerge-diff c60282a` showed only the `packages/core/src/text/index.ts` resolution. It retains the username export and all three integration exports for quick add, decimals and food lines.

### Acceptance check

Route tests cited below run on both Node SQLite and local Miniflare D1 unless a row identifies a different test surface.

| Item | Status | Evidence |
| --- | --- | --- |
| F1 | Resolved | The independent 502-row fixture paged with `mode=full`, purged seq 502 between pages, returned the remaining live row and ended at 502 on both adapters. Incremental and full pulls at 502 returned 200. A cursor at 503 returned `cursorAhead` in both modes. Reset produced `seq=minValidSeq=503` and generation 2, and 502 then returned `purged` incrementally. The route and conformance suites cover invalid mode and reset invariants. The core suite requires 410/426 extras. |
| F2 | Resolved | Login and recovery start issue and read their wraps inside one guarded database batch. The F2 suite covers all incompatible rotations and intended passphrase/recovery compatibility. Independently paused login across a passphrase rotation on both adapters and checked the 401, absent cookie and unchanged post-rotation rows. |
| F3 | Partly | Conformance confirms S0, every Si and Last carry user-generation and session guards. Independent revoke/reset tests returned 401/409 with unchanged rows on both adapters. The checked-in parallel HTTP tests confirm one CAS winner and one duplicate application. The timestamp and conflict-read gaps remain in findings 1 and 2. |
| F4 | Partly | Independently reran all 25 ordered race cases per adapter using generated fixture wraps. Every expected loser returned 401 with all six tables unchanged. The existing token-version and expiry cases passed. The recovery finish timestamp still precedes session token hashing, as detailed in finding 1. Cascade and returned-row checks succeeded on both adapters. |
| F5 | Partly | Pull uses one snapshot and the size-first SQL CTE. My observer measured adapter results as well as response pages on both adapters. Twenty-eight maximum-size blobs yielded 23 and 5 on consecutive full pages, always progressing. The conflict request returned 23 current blobs and five refetch variants, stayed within budget and replayed identically with unchanged rows. Conflict hydration lacks the authorizing snapshot. Missing conflict rows still return `current:null` after the prefix goes over budget, discussed under divergence 5. |
| F6 | Resolved | The keyed atomic insertion deduplicates a 15-minute failure window. Independently called the production failure recorder concurrently with 14 distinct millisecond samples in one window. Both adapters stored one 15-minute lock row. Both route suites observed 15/30/60/60 minutes and verified username reuse. |
| F7 | Partly | The Node tests verify untrusted peers ignore forwarding, trusted peers walk right to left, IPv4-mapped addresses normalize, and retired `TRUST_PROXY` is refused. HOST defaults to loopback. Raw malformed IPv4 zone suffixes are silently accepted by the shared normalizer, covered in finding 7. Cloudflare documents direct edge behavior and separate same-zone Worker-subrequest semantics. [Cloudflare HTTP headers](https://developers.cloudflare.com/fundamentals/reference/http-headers/) |
| F8 | Resolved | Prelogin selects salt only, computes fake salt in both paths and returns the same literal KDF. Test suites compare prelogin headers and shape, prioritize `signup_closed` with a taken username and check non-v1 KDF rejection on register, passphrase, recovery finish and reset. Timing itself remains unverified. |
| F9 | Partly | API middleware and the early Worker error set `no-store`. Pipeline tests cover health, unknown routes, protocol rejection and authenticated routes. Bare `/api` can fall through the Worker asset router before the middleware. See finding 3. |
| F10 | Resolved | The original future cursor bug is gone. Both adapters returned 410 `cursorAhead` for `since=seq+1` in both modes. |
| F11 | Resolved | Core SemVer tests reject numeric prerelease leading zeros and unsafe numeric version components used for precedence. Core wrap tests enforce canonical 60-byte base64url. F8 pins the KDF. |
| F12 | Partly | Normal production Host mismatch and dev loopback cases pass. Cookie-name and header tests pass. My Host check for an explicitly configured HTTPS authority on port 80 returned 403, and the source still gives an untested browser rationale. See finding 5. |
| F13 | Partly | Script uses the specified argument array and no shell. A real Windows scratch run created the file, removed inherited ACEs and preserved all bytes on rerun, consistent with the mock tests. The write order leaves a transient inheritance window and the rerun cannot strip unrelated explicit ACEs. See finding 4. |
| F14 | Resolved | Fixed error messages and allowlisted Zod paths. Unknown field names and values are omitted. Config errors name variables only. The pipeline redaction and Worker config tests pass, including the ORIGIN fixture. |
| F15 | Resolved | `misconfigured.test.ts` calls the Worker export with an incomplete config and checks the fixed 500, shared security headers, no-store and variable-name-only diagnostics. |
| Item 1 | Resolved | Pipeline tests cover present wrong/null Origin with Fetch Metadata, absent Origin fallback, and GET/HEAD exceptions. The early unmatched-method 404 still takes precedence. |
| Item 5 | Partly | Tests cover type, length, JSON, shape and protocol limits in order for framed bodies. An untyped body stream without framing headers can reach the size gate first, as independently demonstrated in finding 6. |
| Item 7 | Partly | App tests show unmatched paths inside every route group and wrong methods receive 404 before request gates. Independent Worker assets routing showed a bare `/api` request can bypass the Hono matcher. See finding 3. |
| Item 8 | Resolved | HTTPS uses `__Host-sid` and approved HTTP loopback dev cases use `sid`. The Host handling and browser comment are tracked in F12. |
| V | Resolved | All five package and matching lockfile versions are 0.1.0 with no dependency change. Both entry points import the root metadata, and the core minimum, client fixtures, health tests and E2E agree. |
| A1 | Partly | Node and Worker cache rules and detach ordering agree with the current documentation. Node static tests cover the manifest, hashed bundle, shard and missing shard. A local Miniflare SPA asset check returned HTML 200 for a missing shard on the Worker routing path. See finding 3. [Workers Static Assets headers](https://developers.cloudflare.com/workers/static-assets/headers/) |
| A2 | Resolved | The auth suite compares status, JSON and normalized headers for attempts 1–11 for real/unknown names, for both login and recovery start. Both give the same ten 401s and 429 with Retry-After. |
| A3 | Resolved | The account suite checks all three re-authentication paths share the username lock and existing sessions retain push/pull and normal session/account access. |
| A4 | Resolved | Sync tests cover invalid base64url, under-33-byte blobs, wrong format and mismatched header, all 400. Oversized canonical blob is 413. A matching body and blob with outdated account generation is 409. |
| A5 | Resolved | The sync suite demonstrates net shrink, zero net and positive net when the account is over quota, including a tombstone. The soft-quota decision and usage check remain pre-transaction as in the original implementation. |
| A6 | Resolved | Core and route tests cover 0/201 changes, duplicates, NFC/trim, 100 code points and an invalid 101-code-point device label on every endpoint accepting it. |
| A7 | Partly | The note documents canonical UTF-8 JSON, key order and base64url SHA-256. Hash mismatch beats stale key for valid bodies, including a changed generation plus re-headed blobs. A generation-only change hits the earlier framing check. See finding 8. |

### Divergences from the fix body

1. **A3 extends F6.** Agree with the coordinator's availability trade-off. Someone who already knows the username can trigger the same lock over the public routes. A session gives another channel with a different per-IP budget, but no additional account-wide capability once the lock is active. A per-session failure budget can stay a follow-up. It would supplement the shared username cap.
2. **Recovery start can survive a passphrase change.** Agree. The passphrase transaction leaves both recovery hash and generation intact. On both adapters I paused recovery start, committed a passphrase change, finished recovery with the resulting token and opened both stored DEK wraps with the expected fixture keys. The final stored salt, KDF, auth hash, recovery hash and generation agreed.
3. **Compatible pairs.** The independent fixture ran all 25 requested interleavings on each adapter and checked each compatible pair in reverse commit order with sequential requests using the original inputs. It opened both client wraps after opening the server layer, checked the stored salts and hashes, and checked the plaintext DEK against the generation for every surviving row.

   | Pair | Final material in both orders |
   | --- | --- |
   | Passphrase and kit | Kit first then passphrase preserves the new recovery wrap and writes the new passphrase wrap. In reverse order, the pending kit request using the old auth hash is rejected and the previous recovery wrap remains usable. |
   | Kit and kit | Both can apply. The last kit supplies both recovery fields, with the same generation and passphrase material. |
   | Delete and kit | Kit first then delete removes the account and cascades. Delete first leaves no session or account for the kit request. |
   | Reset and passphrase | Passphrase first then reset installs the entire new generation. Reset first rejects the pending old-passphrase operation and leaves both new-generation wraps intact. |
   | Reset and kit | Kit first then reset replaces both wraps. Reset first rejects the kit operation using the old auth hash and leaves the new material intact. |
   | Recovery finish and passphrase | Passphrase first leaves the token usable, then recovery replaces both wraps for the same generation. Recovery first revokes the previous session and the pending passphrase operation fails. |
   | Recovery finish and revoke | Revoke first has no effect on the recovery token, and recovery installs consistent material. Recovery first revokes the earlier sessions and the old revocation request cannot alter the account. |

4. **Batch mismatch before stale key.** Agree for well-formed pushes. A4 and A7 still need a decision for the generation-only mixed-invalid case, as detailed below.
5. **Missing conflict row.** A bounded missing result is valid protocol data and costs no blob bytes. The implementation returns it even after a previous conflict exhausted the prefix budget. This is useful and safe for convergence, but differs from the literal instruction that every later conflict is `refetch:true`. Specify that missing rows stay `current:null` or carry request positions into the prefix calculation and consistently emit refetch after the cutoff.
6. **Node-only proxy parsing.** Agree with keeping `node:net` outside the Worker bundle. Exact addresses meet scope. Reject malformed addresses before normalization.
7. **Node-only Host check.** Agree with the scoped decision. Cloudflare's direct ingress validates Worker routing separately. Asset paths that do not reach Worker code still require routing coverage under A1 and item 7.
8. **Validating the registration body first.** Agree. The closed/full response still precedes any lookup disclosing username availability for a valid body.
9. **100 code points.** Agree with A6. The NFC result, including supplementary-plane characters, is counted by code point.
10. **SQL paging.** Agree. SQL returns only the included blobs and gives a one-row minimum. The metadata and result are read within one batch. The push conflict snapshot needs its own fix.

### Remaining findings

1. **Major — Push authorizes expiry using a stale timestamp.** `apps/server/src/routes/sync.ts:27`, `apps/server/src/sync/push.ts:191`, `:238`, `:254`, `:279`. The handler captures `now` before hashing and both DB phases, then reuses it in each session predicate after the pause. A real expiry during that interval leaves both `expires_at > ?now` comparisons true at commit even though the session is no longer valid. Recovery finish has a smaller version of this gap \(`apps/server/src/routes/auth.ts:242`\), since the commit timestamp precedes the awaited session token hash. The repo's expiry test advances time before that timestamp. These are source findings. Use fresh time after async preparation and at the write decision. For D1 queueing, prefer one DB-evaluated operation timestamp shared by the guards. Keep created/updated timestamps distinct from authorization if necessary.
2. **Major — Replay hydrates conflicts after releasing the authorizing snapshot.** `apps/server/src/sync/push.ts:151`, `:191`, `:205`, `:302`. The replay batch authorizes the request and reads stored outcomes. It then calls `buildResults`, which executes a new query scoped only by user ID. A concurrent reset or revocation can land after authorization, and the reply can combine old acknowledgments with current rows from a different generation or session state. The same two-phase conflict read follows a fresh push. The unchanged-data replay test passes but cannot establish the epoch invariant. Read replay metadata and bounded conflict rows in one guarded snapshot. For a fresh push, derive conflicts inside the write batch or guard the follow-up read on a stable generation and session before serialization. If normal updates may change replay conflict payloads within the same epoch, call this out explicitly for B4b because F5 deliberately rereads that data.
3. **Major — Worker asset fallback changes a missing shard or bare API root into HTML 200.** `apps/server/wrangler.jsonc:23`, `:24`, `apps/web/public/_headers:30`. The equivalent Miniflare asset configuration served the built shell with HTTP 200 and `text/html` for a missing shard under `/data/upc/` in both CORS and navigation mode. It also served HTML 200 at `/api`. This conflicts with a shard miss being 404 and with the API route rules. A1's tests exercise missing shards through the Node handler and only compare the Worker headers file. Route `/api` and `/api/*` explicitly through the Worker. Separate the SPA navigation fallback from `/data/*`, so missing asset paths always get a plain 404 and existing ones retain their cache directives. Hosted routing remains unverified. [Workers SPA asset routing](https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/)
4. **Minor — Windows ACL restriction occurs after the secret is written.** `apps/server/scripts/dev-secrets.ts:34`, `:62`, `:72`. The new file ends up restricted on this machine, but `writeFileSync(temp, contents(), ...)` writes the plaintext under the inherited ACL before the asynchronous `icacls` call runs. A fresh temp file with inherited read permissions can expose the dev values during that window. On rerun, `/inheritance:r` removes inherited ACEs and `/grant:r` replaces the current user's grants only. Existing explicit grants for other principals are unaffected. Create and restrict an empty temp file before writing keys, and ensure explicit ACLs meet the intended policy when keeping a preexisting file.
5. **Minor — Host comparison canonicalizes ports using the wrong scheme.** `apps/server/src/pipeline.ts:85`, `:96`, `apps/server/src/auth/session.ts:17`. The Host header is parsed as `http://` regardless of ORIGIN. With supported `ORIGIN=https://castiron.test:80`, my app request with matching `Host: castiron.test:80` returned 403 before authentication. HTTP URL parsing discards port 80. The inverse mismatch also follows from the parser for a normal HTTPS origin. Normalize the authority with the configured scheme and test explicit default and non-default ports. Remove the blanket comment about browsers rejecting Secure localhost cookies until browser behavior is measured.
6. **Minor — A streamed body can hit the size limit before Content-Type validation.** `apps/server/src/pipeline.ts:120`, `:145`. A `Request` with a 1,048,577-byte binary body and no Content-Type or length header returned 413 on prelogin. `declaresBody` only looks at HTTP framing headers, and the body limit reads the stream before `readJson` verifies the media type. Use presence of a stream for body-required endpoints and preserve legitimate bodyless logout/session revoke.
7. **Minor — The proxy normalizer discards invalid IPv4 suffixes.** `apps/server/src/client-ip.ts:13`, `:15`, `:38`, `:62`. The code strips everything after a percent sign before calling `isIP`, even for IPv4. A configuration or forwarded chain entry such as `192.0.2.1%bad` becomes `192.0.2.1`, although the original is invalid. Limit zone removal to an explicitly supported IPv6 socket representation and validate forwarded/configured exact IPs as supplied.
8. **Minor — A7's generation-only case is masked by header/body validation.** `apps/server/src/sync/push.ts:198`, `:230`, `apps/server/src/routes/sync.test.ts:279`. If only `dekGen` changes on a known batch and the blobs keep their earlier headers, the handler returns 400 before running the hash check. The checked-in test mutates both fields to reach 422. A4 specifies 400 for the mismatch and A7 specifies 422 for any changed field, so the current tests cannot satisfy both readings. Specify precedence explicitly and add a test for a literal generation-only change.

### Commands, verification and production limits

- `git diff 23a69c8 0012358`, `git show --remerge-diff c60282a` and first-parent log reviewed the changes and conflict resolution.
- `npm run ci` exited **0** on the first run. Vitest reported **32 files and 794 tests**, Playwright **27 tests**. Coverage and audit gates passed. The audit still reported four moderate findings. No port override was needed.
- `npx --offline vitest run --project server --project core` exited **0**, with **29 files and 782 tests**.
- Independent Node script used production app and adapters on fresh fixtures. It repeated the purge/reset, byte-budget/refetch, guarded login issuance and push-vs-revoke/reset checks on both backends. The 5×5 account matrix checked that the losing requests changed no rows after the competing commit. For the 14 compatible pair orders per adapter I compared persisted salt, KDF, hashes and generation, and decrypted both stored wraps using generated fixture keys. The fixture uses a simple key derivation to tie its material together and does not measure Argon2id or exercise the real client.
- **D1 bindings.** A read-only `SELECT ?1 AS a, ?3 AS c` with three supplied parameters returned the expected positions on both adapters. Cloudflare documents SQLite-style indexed parameters and the meaning of the Nth slot. SQLite documents that the highest index determines the count and holes are possible. That is strong support for the local result. D1 does not explicitly guarantee bind arity across holes in its public binding reference, and hosted behavior remains **unverified**. The residual compatibility risk is low but concentrated in account mutations that use gapped guards. Dense numbering would avoid that dependency. [Cloudflare D1 prepared statements](https://developers.cloudflare.com/d1/worker-api/prepared-statements/) [SQLite bind parameter count](https://sqlite.org/c3ref/bind_parameter_count.html)
- **DELETE RETURNING.** The guarded delete and forced row-count check ran through the independent matrix and the cascade suite on both adapters. Node and local D1 agree on the returned user ID. The route correctly uses that row and does not depend on cascade change-count parity.
- **Worker static routing.** The installed Miniflare check used the committed compatibility date, asset route patterns, SPA mode and the built static directory. A placeholder user Worker isolated the asset router. Official docs confirm fallback and header detachment semantics. No hosted Worker/D1, real browser cookie behavior, networking timing equivalence or Free-plan CPU limits were exercised. [Workers SPA asset routing](https://developers.cloudflare.com/workers/static-assets/routing/single-page-application/) [Workers Static Assets headers](https://developers.cloudflare.com/workers/static-assets/headers/)
- **Windows ACLs.** Ran real `icacls` through the exported script in a fresh OS temp directory. Verified the final ACL had no inherited entries and a rerun preserved the file byte-for-byte. Also reviewed its argument-array mock test and confirmed both final and temporary paths are gitignored. No credentials were printed.


## Re-review 2

VERDICT: PASS

Reviewed `130b2cd..6931cf0` on `Kav1n/b3-server` against the fix round 2 brief (`M1`–`M3`, `m4`–`m8`, `X1`, `X2`), the coordinator's `Content-Type` precedence decision (`400 bad_request`, no `415` code), and all open items from re-review 1. Findings total **0 blocker, 0 major, 2 minor, 2 nit**. All three major items (`M1`–`M3`), `m5`–`m8`, `X1` and `X2` are resolved; `m4` is partly resolved (non-blocking local dev-script rerun case). None of the remaining minors or nits block merging `Kav1n/b3-server` or starting `B4b`.

### Scope check

- `git diff --name-status 07616bb..6931cf0` (against the merged `Kav1n/feat-fitness-nutrition-app` tip `07616bb`) touches only allowed B3 and fix-brief paths: `apps/server/**`, `packages/core/src/sync/protocol*.ts`, `packages/core/src/text/{username*,index}.ts`, `apps/web/public/_headers`, version/script entries in the five `package.json` files and `package-lock.json`, `playwright.config.ts`, `e2e/smoke.spec.ts`, and `docs/notes/{B3,B3-review}.md`.
- Excluding the two clean upstream merges (`477239f`, `4255abf`), `130b2cd..6931cf0` modifies only `apps/server/**` and `docs/notes/B3.md`. No Node-only module (`node:net`, `node:fs`, `node:sqlite`) is imported into the Worker bundle (`apps/server/src/worker.typecheck.ts` and `tsc -p tsconfig.worker.json` pass).

### CI, adapter suites and independent verification

- `. .\scripts\env.ps1; npm run ci` exited **0**: Prettier, ESLint (`--max-warnings 0`), all workspace typechecks (including `tsconfig.worker.json`), Vitest coverage (**34 files, 915 tests**; statements 98.13%, branches 93.15%, functions 99.17%, lines 99.41%), PWA production build, Playwright E2E (**27 passed** across Chromium and WebKit), and `npm audit --audit-level=high` (same 4 pre-existing moderate advisories in `workbox-build`/`glob`/`minimatch`).
- `. .\scripts\env.ps1; npx vitest run --project server --project core` exited **0** (**31 files, 903 tests**), running all DB-backed server suites against both `node:sqlite` and local `workerd` D1 (`wrangler` `getPlatformProxy` with `persist: false, remoteBindings: false`).
- An independent scratch verification script (outside the repository worktree) exercised both `node:sqlite` and `workerd` D1, plus real `workerd` static-asset routing via `unstable_dev` reading the committed `apps/server/wrangler.jsonc`:
  - **Push & session expiry (`M1`):** Verified exact-boundary expiry during `sessionLoader`'s hourly touch (`SESSION_BY_TOKEN` passes at `expires_at - 1`, clock advances `1 ms` before `SESSION_TOUCH` → `changes === 0`, returns `401` with no `Set-Cookie` and does not revive the session); exact 400-day `absolute_expires_at` expiry during `pushHash` after keeping sliding expiry alive for 390 days (`401`, all tables unchanged); and expiry landing between a winning duplicate push batch and the losing copy's `catch (isDuplicateBatch)` fallback `snapshot()` (`401`).
  - **Guarded conflict & replay snapshots (`M2`, `X2`):** Ran a 27-change mixed push (`missing` before budget, 24 max-size 64 KiB conflicts exceeding the 2 MiB budget so 23 carry `current` and the 24th emits `refetch: true`, 1 fresh `ok` insert, and 1 `missing` after budget staying `current: null`). Gated `db.batch` immediately after the write batch to commit a competing cross-device edit (`0` DB calls after the write batch; fresh response carried pre-edit state), then replayed the batch with a cross-device reset armed immediately after `snapshot()` (`0` DB calls after `snapshot()`; replay reread the shrunk conflict row so all 24 conflicts fit in budget while preserving the original `ok` `seq` and trailing `current: null`; subsequent replays got `401` on the revoked device and `409 stale_key` on the resetting device). Also verified `REPLAY_CONFLICTS` directly on both adapters when `push_batches.result` stores `applied` as nested JSON text (`"[[...]]"`) as well as a JSON array.
  - **Worker & Node asset routing (`M3`):** Verified identical status, `Cache-Control`, CSP/security headers, and body shapes between `workerd` (`not_found_handling: "none"`, `run_worker_first: ["/api", "/api/*"]`) and Node (`createStaticHandler` + `withHttp1Framing`) across missing UPC shards (`cors` and `navigate` → plain `404`, `no-store`, never HTML `200`), bare `/data`, `/data/`, `/assets`, missing `/assets/missing.js`, bare `/api`, `/api/`, `/api/foo` (`navigate` and `cors` → JSON `404 not_found`, `no-store`), existing shard (`200`, `immutable`), `/data/manifest.json` (`200`, single `no-cache`), and `/today` + `/train/exercises/fx:Barbell_Squat` navigations (`200` shell, `no-cache`). Also probed percent-encoded paths (see finding 3).
  - **Regressions:** Re-verified dense `?1`..`?N` positional binds (`denseChecked`), `push_batches.result` dual representation, `dek_gen` guards, custom `originCheck` CSRF rejection (including forged `Sec-Fetch-Site: same-origin` alongside a mismatched `Origin`), username lockout escalation/deduplication/A3 re-auth rules, and 502-row paginated `mode=full` resync across mid-resync tombstone purges on both adapters.

### Item check

| Item | Status | Evidence |
| --- | --- | --- |
| **M1** (re-review 1 #1: stale expiry timestamp) | **Resolved** | `services.now()` / `ctx.now()` is read synchronously right before each guarded DB call, after every `await` (including token and request hashing): `apps/server/src/sync/push.ts:221,300,315`, `apps/server/src/sync/pull.ts:81`, `apps/server/src/auth/session.ts:48-54,71-101,154-165`, `apps/server/src/routes/auth.ts:125,175,219,236,249`, `apps/server/src/routes/account.ts:75-79,196,213`. Residual D1 queueing window is documented in `docs/notes/B3.md:359-362`. Covered by `sync.test.ts` (`M1`), `auth.test.ts` (`M1`), `account.test.ts` (`M1`), and independent touch/400d/duplicate-fallback checks on both adapters. |
| **M2** (re-review 1 #2: unguarded conflict reads) | **Resolved** | Fresh conflicts run as the final statement (`FRESH_CONFLICTS`) inside the atomic write `db.batch` (`apps/server/src/sync/push.ts:98-101,334,355`). Replay reads `REPLAY_BATCH`, `REPLAY_USER`, `REPLAY_SESSION` and `REPLAY_CONFLICTS` in one `db.batch` (`push.ts:109-115,222-230`). Contract note for `B4b` is in `docs/notes/B3.md:356`. Verified on both adapters by `sync.test.ts:569-655`, `conformance.test.ts:371-410`, and independent 27-change mixed/replay/reset checks (`0` post-batch DB calls). |
| **M3** (re-review 1 #3: Worker asset fallback HTML 200) | **Resolved** | Option (b) implemented and justified in `docs/notes/B3.md:331`: `apps/server/wrangler.jsonc:26-31` sets `not_found_handling: "none"` and `run_worker_first: ["/api", "/api/*"]`; `apps/server/src/app.ts:72` guards bare `/api`; `apps/server/src/spa.ts:13-53`, `apps/server/src/worker.ts:51-61` and `apps/server/src/static.ts:80-86` share miss handling and set `Cache-Control: no-cache` on the shell and `no-store` on 404s. Verified in Miniflare `workerd` (`worker-routing.test.ts:100-148`) and Node (`static.test.ts:200-234`) plus independent checks. |
| **m4** (re-review 1 #4: Windows ACL order & rerun) | **Partly resolved** | Initial creation and `--force` now create an empty `.tmp` file (`flag: 'wx'`), restrict it with `icacls <tmp> /inheritance:r /grant:r <user>:F` (`size === 0` verified in `dev-secrets.test.ts:64`), write secrets in place (`flag: 'r+'`), and rename over `target` (`apps/server/scripts/dev-secrets.ts:77-84`). However, rerun without `--force` (`dev-secrets.ts:70-75`) still calls `restrictToUser(target)` in place instead of rewriting via the restricted temp file, leaving pre-existing explicit third-party ACEs intact (see finding 1). |
| **m5** (re-review 1 #5: Host port canonicalization & comment) | **Resolved** | `hostCheck` parses `Host` with `${origin.protocol}//${raw}` (`apps/server/src/pipeline.ts:91-103`), covered by 19 `http`/`https` port cases including `https://castiron.test:80` in `pipeline.test.ts:329-364`. Unmeasured localhost `Secure` cookie claim removed from `apps/server/src/auth/session.ts:17-22`. |
| **m6** (re-review 1 #6: stream media-type check & 400 precedence) | **Resolved** | `hasBody` (`apps/server/src/http.ts:25-30`) treats `Transfer-Encoding`, non-zero `Content-Length`, and `request.body !== null` as having a body; `bodyRules` (`apps/server/src/pipeline.ts:133-149`) rejects missing/wrong `Content-Type` with `400 bad_request` (no `415` code, per coordinator) before reading `0` bytes of a 1,048,577-byte stream (`pipeline.test.ts:487-494`), while ` application/json` returns `413` (`pipeline.test.ts:496-502`). `withHttp1Framing` (`http.ts:38-51`, `node.ts:73`) and `workerd` (`worker-routing.test.ts:137-147`) preserve bodyless logout and session revoke. |
| **m7** (re-review 1 #7: proxy `%` suffix handling) | **Resolved** | `normalizeIp` rejects any `%` (`apps/server/src/client-ip.ts:17`), `normalizeSocketIp` strips `%zone` only when the prefix is valid IPv6 (`client-ip.ts:34-40`), invalid `TRUSTED_PROXIES` throws a startup `ConfigError` naming only the variable (`client-ip.ts:53-55`, `config.test.ts:154-177`), and invalid forwarded hops stop the right-to-left walk (`client-ip.ts:75-80`, `client-ip.test.ts:106-116`). |
| **m8** (re-review 1 #8: `dekGen`-only replay precedence) | **Resolved** | Blob header check (`apps/server/src/sync/push.ts:279-283`) rejects a `dekGen`-only mutation on a known `batchId` with `400 bad_request (changes.0.blob)` (`sync.test.ts:657-669`), well-formed changed replays return `422 batch_id_reused` (`sync.test.ts:380-404`), and push precedence is documented in `docs/notes/B3.md:340-352` (see nit 4 on wire-vs-handler phrasing). |
| **X1** (dense D1 bind numbering) | **Resolved** | Every SQL statement across `db/queries.ts`, `sync/push.ts`, `sync/pull.ts`, `auth/session.ts`, `rate-limit.ts`, `jobs/daily.ts`, `db/migrate.ts` and routes uses dense `?1`..`?N` parameters with `params.length === N`. Enforced by `bound`/`denseMax` (`apps/server/src/db/queries.ts:23-44`), static builder checks (`apps/server/src/db/params.test.ts:51-147`), and runtime `denseChecked` wrapping every `useDb` test on both backends (`apps/server/src/test/backends.ts:60-79,119`). |
| **X2** (missing-row conflict after byte budget) | **Resolved** | Missing conflict rows carry no blob and remain `{status: 'conflict', current: null}` after `pullPageBytes` is exhausted, both on fresh push and on replay (`apps/server/src/sync/push.ts:76-91,186-188`, `docs/notes/B3.md:338,357`, `sync.test.ts:910-927`, plus independent replay check). |

### Remaining issues (non-blocking)

1. **Minor — `writeDevSecrets` rerun still modifies the existing file's ACL in place, leaving third-party explicit Windows ACEs intact (`m4` partial).**
   - **Evidence.** `apps/server/scripts/dev-secrets.ts:70-75`. When `existsSync(target) && !force`, `writeDevSecrets` calls `restrictToUser(target, deps)` directly and returns instead of writing the preserved bytes through a restricted temporary file and renaming it over `target`. Running `writeDevSecrets` on Windows, granting an explicit `Everyone:(R)` ACE (`icacls .dev.vars /grant *S-1-1-0:(R)`), and rerunning `writeDevSecrets(target, false)` left `Everyone:(R)` on `.dev.vars`, because `/inheritance:r` strips only inherited ACEs and `/grant:r <user>:F` replaces only `<user>`'s explicit grants. Initial creation and `--force` are unaffected.
   - **Expected fix.** On rerun (`existsSync(target) && !force`), read `readFileSync(target)` and write those exact bytes through the same empty `.tmp` → `restrictToUser(temp)` → `r+` write → `renameSync(temp, target)` path so the final file is always a fresh restricted temp file with only `<user>:(F)`, and assert in `dev-secrets.test.ts` that an explicit non-owner ACE is removed on rerun.

2. **Minor — `guardFailure` in `push.ts` checks `dek_gen` without checking session validity, inverting `401 > 409` when both change after `snapshot()`.**
   - **Evidence.** `apps/server/src/sync/push.ts:244-250`, `:305`, `:350`. `snapshot()` (`push.ts:232-235`) checks session validity (`401`) before `dek_gen` (`409`). If a push passes `snapshot()` and a cross-device account reset (which deletes the session and increments `dek_gen`) or a session expiry plus reset commits before `GUARD_PROBE` or `S0_RESERVE`, `guardFailure` runs `SELECT dek_gen FROM users WHERE id = ?1` with no `sessionValid` condition and returns `409 stale_key` instead of `401 unauthorized`. Already-revoked or expired callers cannot reach `guardFailure`, and nothing is written or leaked.
   - **Expected fix.** Check session validity at a fresh `ctx.now()` inside `guardFailure` (for example in one batch with `REPLAY_USER` and `REPLAY_SESSION`), throwing `401` whenever the session is no longer valid and `409 stale_key` only when a valid session sees a changed `dek_gen`.

3. **Nit — `workerAssets` checks raw `url.pathname` without `decodeURIComponent`, diverging from Node on percent-encoded `/data` and `/assets` misses.**
   - **Evidence.** `apps/server/src/worker.ts:53-54` vs `apps/server/src/static.ts:62-64`. In our independent Miniflare `workerd` vs Node check with `Sec-Fetch-Mode: navigate`, `GET /%64ata/foo` and `GET /%61ssets/foo` returned `404 text/plain` (`no-store`) on Node (which decodes `%64`/`%61` before `servesShell`) and `200 text/html` (`no-cache` shell) on `workerd`. Unencoded `/data/*`, `/assets/*`, `/api*`, `/%61pi`, `.json`/`.js` extensions, and `cors` fetches all returned `404` on both.
   - **Expected fix.** Percent-decode `url.pathname` (returning `400` or `staticNotFound()` on invalid encoding) and normalize dot segments before calling `servesShell` in `workerAssets` (or inside `servesShell` itself).

4. **Nit — `denseMax` permits `{0, 2}` (`?0`), and `docs/notes/B3.md`'s push-precedence list compresses pre-auth pipeline checks and in-handler checks.**
   - **Evidence.** `apps/server/src/db/queries.ts:33-39` checks `used.size !== max`, which passes `SELECT ?0, ?2` (`size = 2, max = 2`), though no query uses `?0`, `params.test.ts:45` asserts `[1..max]`, and SQLite rejects `?0`. Separately, `docs/notes/B3.md:344-346` lists JSON/schema/blob-framing (`400`) ahead of body bytes (`413`) and authorization (`401`); in `pipeline.ts:133-148` and `routes/sync.ts:25-26`, the 1 MiB stream limit (`413`) precedes `JSON.parse`, and `requireSession` (`401`) precedes `readJson`/`PushRequest` when a request arrives unauthenticated (matching `ARCHITECTURE.md` §9.1).
   - **Expected fix.** Reject `used.has(0)` and leading-zero parameter indices in `denseMax`, and note the pipeline-vs-handler ordering distinction when folding `B3.md` into `A1x`.


## Re-review 3 (fix round 3)

VERDICT: PASS

Reviewed `aa63a1b..01a0b81` on `Kav1n/b3-server` against the fix round 3 brief (items 1–5), including the fast-forward integration to `aa63a1b`. Findings total **0 blocker, 0 major, 0 minor, 0 nit**. Every item from Re-review 2 and the round 3 brief is resolved.

### Scope, merge and CI check

- **Scope:** `git diff --stat aa63a1b 01a0b81` touches only the 13 allowed files: `apps/server/scripts/dev-secrets.ts`, `apps/server/src/dev-secrets.test.ts`, `apps/server/src/sync/push.ts`, `apps/server/src/routes/sync.test.ts`, `apps/server/src/spa.ts`, `apps/server/src/worker.ts`, `apps/server/src/static.ts`, `apps/server/src/test/routing.ts`, `apps/server/src/static.test.ts`, `apps/server/src/worker-routing.test.ts`, `apps/server/src/db/queries.ts`, `apps/server/src/db/params.test.ts`, and `docs/notes/B3.md`. Nothing in `packages/core` was modified.
- **Zod import rule:** `git grep -n "from 'zod'" -- apps packages` (and double-quoted) matches only `packages/core/src/schema/zod.ts:14:import { z } from 'zod';`. `packages/core/src/sync/protocol.ts` preserves `import { z } from '../schema/zod.ts'`.
- **CI:** `. .\scripts\env.ps1; npm run ci` exited **0** — Prettier, ESLint (`--max-warnings 0`, including B1's `import-rules.test.ts`), all workspace typechecks (`tsconfig.json` and `tsconfig.worker.json`), Vitest coverage (**48 files, 1,464 tests**; statements 98.48%, branches 94.17%, functions 99.34%, lines 99.50%), PWA build, Playwright E2E (**27 passed**), and `npm audit --audit-level=high` (4 pre-existing moderate advisories in `workbox-build`/`glob`/`minimatch`).

### Item check

| Item | Status | Evidence |
| --- | --- | --- |
| **1** (`dev-secrets.ts` rerun ACL) | **Resolved** | `apps/server/scripts/dev-secrets.ts:73-85` reads `kept = existsSync(target) && !force ? readFileSync(target) : null` and runs every call through the empty `.tmp` (`wx`, `0600`) → `restrictToUser(temp)` → `writeFileSync(temp, kept ?? contents(), { flag: 'r+' })` → `renameSync(temp, target)` path, unlinking `temp` on error. All 7 tests in `apps/server/src/dev-secrets.test.ts:51-168` ran (none skipped) on Windows. Independent Windows `icacls` check created `.dev.vars`, granted `*S-1-5-32-545:(R)` (`BUILTIN\Users:(R)`), reran without `--force`, verified `.tmp` was `0` bytes at `icacls` time on both create and rerun, verified `BUILTIN\Users:(R)` was removed and the final `icacls` output matched a fresh write (`<user>:(F)` only, no inherited entries) while preserving exact bytes, and confirmed a simulated restriction failure left no `.tmp` file behind and kept `.dev.vars` intact. |
| **2** (`push.ts` `guardFailure` `401 > 409`) | **Resolved** | `apps/server/src/sync/push.ts:249-260` reads `const now = ctx.now()` immediately before `db.batch([REPLAY_USER, REPLAY_SESSION])` and throws `401 unauthorized` when the user is absent or the session is no longer valid, before checking `user.dek_gen !== gen` (`409 stale_key`). Both callers (`push.ts:315` and `:360`) use it. Covered by 16 tests (`4 scenarios × 2 guard points × 2 adapters`) in `apps/server/src/routes/sync.test.ts:657-719`. Reverting `push.ts` locally to `aa63a1b` failed all 12 `401` assertions (`expected 409 to be 401`, 6 on `node:sqlite` and 6 on `d1`); restoring `HEAD` passed all 16. |
| **3** (`workerAssets` & `static.ts` path parity) | **Resolved** | `apps/server/src/spa.ts:50-92`, `apps/server/src/worker.ts:61-74`, and `apps/server/src/static.ts:67-99` share `staticPath(url.pathname)` (`decodeURIComponent`, NUL check, `\` → `/`, RFC 3986 `removeDotSegments`), answering malformed escapes or NULs with `staticBadRequest()` (`400 text/plain`, `Cache-Control: no-store`), routing non-canonical decoded dot-segment paths as misses, and redirecting `…/index.html` (`307`) on Node to match `workerd`'s `html_handling`. Covered by 23 shared cases in `apps/server/src/test/routing.ts:44-231` across `static.test.ts` and `worker-routing.test.ts`, plus 13 independent `workerd`/Node probes (`/%64ata/foo`, `/data/../index.html`, `/%zz`, `/%2e%2e/index.html`, `/data%2f..%2findex.html`, `/%2564ata/foo`, and 5 parent-directory traversal attempts against an outside canary file) — all agreed on status and content type, and nothing outside `assetsDir` was served. |
| **4** (`denseMax` `?0` and leading zeros) | **Resolved** | `apps/server/src/db/queries.ts:35-42` rejects `/\?0/` before `paramIndexes` / `used.size !== max`. Covered by `apps/server/src/db/params.test.ts:114-129` and independent checks confirming `denseMax` and `bound` reject `?0`, `?00`, `?01`, `?1, ?00`, `?0, ?2`, and `?1, ?02`, while accepting `0` parameters (`SELECT 1`) and dense `?1`..`?20`. |
| **5** (`docs/notes/B3.md` precedence nuance) | **Resolved** | `docs/notes/B3.md:394-403` separates the pipeline (`400` media-type check → `413` 1 MiB stream limit before `JSON.parse`), the route handler's initial `requireSession` (`401` before `readJson`/`PushRequest`), and the authenticated `push()` sequence (`400` → `413` → transactional `401` → `422` → `409` → `507` → conflicts), matching `pipeline.ts:133-149`, `routes/sync.ts:25-26`, and `sync/push.ts:278-365`. |

### Assessment of author's open notes

- **Open item 1 (hosted Workers path handling):** Unverified without deployment (per `AGENTS.md` local-only rules); Miniflare `workerd` via `unstable_dev` with the committed `wrangler.jsonc` and `_headers` is the authoritative local proof.
- **Open item 2 (`307` on `workerd` vs `200` on Node for percent-encoded names of existing files, e.g. `/%64ata/manifest.json`):** **Acceptable as documented.** Independently confirmed `workerd` answers `307 Location: /data/manifest.json` while Node answers `200` directly with `Cache-Control: no-cache`; both resolve to the same file with identical caching and security headers, never return the HTML shell, and emulating Cloudflare's undocumented canonical redirect encoding in Node is unnecessary.
- **Open item 3 (`/` `Cache-Control` and security headers on `workerd`):** Independently verified on live Miniflare `workerd` that **both `GET /` (`200`) and `GET /index.html` (`307 Location: /`) carry all 7 `SECURITY_HEADERS` from `apps/web/public/_headers` (`/*`), including the full `Content-Security-Policy`**. `GET /` receives `Cache-Control: public, max-age=0, must-revalidate` (Workers Static Assets' default when only `/index.html` has an explicit `Cache-Control` block), which still forces revalidation on every load like Node's `no-cache`; adding a `/` `Cache-Control: no-cache` block in `apps/web/public/_headers` (outside this round's allowed paths) can be folded into `A1x` if exact string parity on `/` is desired.

### Remaining issues

None (**0 blocker, 0 major, 0 minor, 0 nit**).
