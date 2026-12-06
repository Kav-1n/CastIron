# ADR-0005: Accounts, sessions and end-to-end encryption

- Status: Accepted (2026-12-06)
- Inputs: `docs/research/sync-backend.md` (R6) §4–6; NIST SP 800-63B-4; OWASP ASVS 5.0 L2; ADR-0003, ADR-0004

## Context
- Body weight, food intake and training history are health data. MyFitnessPal's 2018 breach exposed about 150M
  accounts (R2).
- We want a server breach to leak usernames and ciphertext only, without making sign-in painful.
- Constraints:
  - The Worker has 10 ms CPU per request, so it can't run Argon2id or bcrypt.
  - There's no email provider at $0 without PII and deliverability work.
  - Sign in with Apple needs the $99 Apple program.
  - OAuth redirects are awkward inside iOS standalone apps.

## Decision

### 1. Identity
- **Username + passphrase, no email.** Usernames are normalized with NFKC + lowercase, are 3–32 characters from
  `[a-z0-9_.-]`, and are unique.
- **Passphrase policy (NIST 800-63B-4):**
  - 15–128 characters, no composition rules.
  - Rejected if it is on a bundled blocklist (SecLists common passwords, MIT; filtered to ≥ 15 chars), contains the
    username, or is one repeated character.
  - The signup screen offers a generated **6-word passphrase** from the EFF large wordlist (CC BY 3.0 US, attributed),
    about 77 bits.
- **Accounts are optional.** Local-only mode is the default (ADR-0003). Creating an account turns on sync and uploads
  existing local data.
- Signing in on a device that already has local data asks the user to **merge** it into the account (the default)
  or discard it.
- Passkeys (WebAuthn + PRF to unwrap the DEK) come in **v1.1**, after a real-iPhone spike.

### 2. Key derivation (client side, in `crypto.worker.ts`)
| Key | Derivation |
|---|---|
| `master` | `Argon2id(passphrase_NFKC_utf8, salt16, {m: 65536 KiB, t: 3, p: 1}) → 32 B` (hash-wasm) |
| `authKey` | `HKDF-SHA256(master, info "castiron/auth/v1") → 32 B`, sent to the server |
| `kek` | `HKDF-SHA256(master, info "castiron/kek/v1") → AES-GCM-256` (`wrapKey`/`unwrapKey`), never sent |
| `DEK` | Random AES-GCM-256. Wrapped as `wrappedDEK_pw = iv12 ‖ AES-GCM(kek, DEK)` |
| Recovery key | 30 random Crockford-base32 symbols (150 bits), shown as `XXXXX-XXXXX-XXXXX-XXXXX-XXXXX-XXXXX`. `recoveryAuthKey = HKDF(rk, "castiron/recovery-auth/v1")`; `recoveryKek = HKDF(rk, "castiron/recovery-kek/v1")`; `wrappedDEK_rec = iv12 ‖ AES-GCM(recoveryKek, DEK)` |

- Per-user `kdfParams` are stored so they can be upgraded later.
- Only Argon2id. PBKDF2 is a fallback **only** if the real-iPhone spike fails (K5).
- On each device the DEK is stored in IndexedDB as a **non-extractable** `CryptoKey` (local-only table `keys`,
  together with `userId` and `dekGen`).
- A non-extractable key cannot be re-wrapped. So password change, recovery and kit regeneration all re-derive a key
  and transiently unwrap an extractable copy inside the worker.

### 3. What the server stores and checks
- `auth_hash = HMAC-SHA256(PEPPER, authKey)` and `recovery_hash = HMAC-SHA256(PEPPER, recoveryAuthKey)`, compared in
  constant time. A fast hash is safe because both inputs are high-entropy.
- `wrappedDEK_pw` and `wrappedDEK_rec` are stored **encrypted again with the server secret `WRAP_KEY`**
  (AES-GCM, AAD = `userId|pw` or `userId|rec`). A database dump alone (a leaked export or backup) therefore doesn't
  give an attacker an offline guessing oracle against passphrases. They would also need the Worker secrets.
- `POST /api/auth/prelogin` returns the real `{salt, kdfParams}`. For unknown users it returns a deterministic fake
  salt, `HMAC(PEPPER, "salt|"+username)[0..16]`, with the default params, so usernames can't be enumerated. Login
  compares against a dummy hash in that case, so timing matches.

### 4. Flows (endpoints are listed in ARCHITECTURE)
- **Sign up.** The client generates salt, keys, DEK and the recovery kit, then shows the **recovery kit as a
  mandatory step**: copy, download or print, then re-type two random groups to confirm. Only then does it call
  `register`.
- **Sign in.** `prelogin` → derive keys → `login {username, authKey, deviceName}`. The response carries
  `wrappedDEK_pw` (with the `WRAP_KEY` layer removed). The client unwraps the DEK as non-extractable.
  - Errors are uniform: "Username or passphrase is incorrect".
  - Rate limits: per IP 10/min, and per username 10 per 15 min with exponential backoff. Lockouts are temporary.
- **Change passphrase** (signed in, old passphrase required):
  1. Re-derive the old `kek` and unwrap the DEK as extractable inside the worker.
  2. Derive new salt and keys, then re-wrap the DEK.
  3. The server checks the old `authKey`, swaps in the new material and revokes all other sessions.

  No record is re-encrypted.
- **Forgot passphrase:**
  1. `recover/start {username, recoveryAuthKey}` returns `wrappedDEK_rec` plus a 10-minute single-use token
     (rate-limited like login).
  2. The client sets a new passphrase **and rotates the recovery kit**.
  3. `recover/finish` swaps the material and revokes every session.
- **Regenerate recovery kit** (signed in, passphrase re-entry required).
- **Both secrets lost:** a still-signed-in device can **reset the account**.
  1. The user types a confirmation.
  2. The server wipes all records and sets `min_valid_seq = seq`, so other devices get `410` and must sign in again.
  3. The client creates a new DEK (`dekGen + 1`), passphrase and kit, then re-uploads its local data.

  With no signed-in device left, the cloud copy is unrecoverable by design. The UI says this plainly at signup.
- **Delete account** (passphrase re-entry): hard-delete all rows, sessions and keys immediately. Time Travel copies
  age out within 7 days, and the privacy notice says so. The device then offers to keep a local copy.
- **Sign out:** asks whether to remove this device's local data (the default on shared computers) or keep it as
  local-only.

### 5. Sessions
- Cookie `__Host-sid` = base64url(32 random bytes), `HttpOnly; Secure; SameSite=Strict; Path=/`. In development only,
  plain `sid` without `Secure` is allowed for `http://localhost`.
- The server stores `SHA-256(token)` with the device name and created / last-used / expiry times.
- Expiry slides to 60 days, with an absolute maximum of 400 days. `last_used_at` is written at most once per hour,
  to save D1 writes.
- Session ids rotate at login. Sessions can be listed and revoked. A passphrase change or recovery revokes the others.
- CSRF: `SameSite=Strict` + Hono `csrf()` (Origin / `Sec-Fetch-Site`) + JSON-only bodies (`Content-Type` enforced).

### 6. Record encryption (format v1)
- `blob = 0x01 ‖ dekGen (uint32 BE) ‖ iv (12 random bytes) ‖ AES-256-GCM(DEK, plaintext) incl. 16-byte tag`.
- `plaintext = UTF-8 JSON {"t": <table>, "r": <record incl. envelope fields>}`. The table name lives only inside the
  ciphertext.
- `AAD = UTF-8 "castiron:rec:v1|<userId>|<recordId>|<dekGen>"`. The server can't swap blobs between records or users
  without detection.
- The outer `deleted` flag is a hint for server purging only. Clients trust the decrypted record.
- Payload padding is not done in the MVP. Size can hint at the record type (accepted; noted in the privacy notice).

### 7. Security baseline (ASVS 5.0 Level 2)
- **Headers on every response** (Worker / Node, plus `_headers` for static files):
  - CSP:
    ```
    default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self';
    img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self';
    connect-src 'self' https://world.openfoodfacts.org https://search.openfoodfacts.org;
    worker-src 'self'; manifest-src 'self'; object-src 'none'; base-uri 'none';
    frame-ancestors 'none'; form-action 'self'; upgrade-insecure-requests
    ```
  - `Strict-Transport-Security: max-age=63072000; includeSubDomains`
  - `X-Content-Type-Options: nosniff`
  - `Referrer-Policy: no-referrer`
  - `Cross-Origin-Opener-Policy: same-origin`
  - `Cross-Origin-Resource-Policy: same-origin`
  - `Permissions-Policy: camera=(self), microphone=(), geolocation=(), payment=(), usb=()`
- No third-party scripts, analytics, fonts or images. Open Food Facts product images are **not** loaded: that avoids
  leaking diet data to third parties, and the CC BY-SA attribution burden.
- **E2E tests fail on any `securitypolicyviolation` event.**
- **Authorization:** every query is scoped by the session's `user_id`, never by a value from the request body.
- **Validation:** Zod on every body, with size limits (ADR-0004).
- **Logging:** auth events and errors only. No request bodies, no payloads, no IP storage beyond rate-limit windows.
- **Crypto:** WebCrypto AES-GCM/HKDF/HMAC plus hash-wasm Argon2id only. No custom primitives.
- **Dependencies:** pinned versions; `npm audit` is part of `npm run ci` (high/critical findings fail the build).

## Consequences
- A server or database breach exposes usernames, timestamps, record counts and sizes, not content. With
  `WRAP_KEY`, offline passphrase guessing also needs the Worker secrets.
- Losing both the passphrase and the recovery kit with no signed-in device loses the **cloud** copy. Mitigations:
  mandatory kit confirmation, a periodic "verify your recovery kit" prompt, and encrypted/plain exports.
- Web E2E trusts the code the server ships. A malicious deploy could exfiltrate keys. Mitigations: strict CSP, open
  source, and reproducible builds later. This is the same model as Bitwarden's and Standard Notes' web vaults.
- No server-side features over user data, ever. That fits local-first.

## Alternatives
- **Email + password:** PII, an email provider and deliverability work. Maybe later as an optional recovery channel.
- **Server-side Argon2/bcrypt:** impossible within 10 ms CPU.
- **Optional E2E (off by default):** two code paths and a weaker default for health data.
- **Extractable DEK in IndexedDB:** would allow re-wrapping without the passphrase, but XSS could steal it.
- **Magic links / OAuth / Sign in with Apple:** email, awkward standalone redirects, or a paid program.

## Verification
| Owner | Check |
|---|---|
| B4 | Crypto unit tests: KDF/HKDF test vectors, wrap/unwrap round trips, AAD tamper detection (swapped id, user, dekGen fails), non-extractability asserted. |
| B3 | Prelogin is indistinguishable for unknown users (shape + timing within noise); rate limits; session rotation/revocation; `WRAP_KEY` layer round trip. |
| B4/B8 | Full flows E2E: signup with kit confirmation, second device sign-in, passphrase change, recovery with kit rotation, account reset, delete. |
| Q2 | Independent security review against this ADR and ASVS L2. |
| User (K5) | Argon2id 64 MiB, t=3 timing on a real iPhone (target < 1.5 s); passkey + PRF spike before v1.1. |
