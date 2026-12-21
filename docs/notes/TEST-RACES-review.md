# TEST-RACES Review

- **Reviewed branch:** `origin/Kav1n/test-races` at `a6774a2` (2 commits on `892636f`, 4 files)
- **Review branch:** `Kav1n/test-races-review` (review note only; zero app, test, or doc edits)
- **Reviewer:** Antigravity (`gemini-4-neon`)
- **Date:** 2026-12-09
- **Verdict:** **PASS WITH NITS** (Q3-1-7 and K101 ready for Batch 18; amend Item 3 claim in `TEST-RACES.md`)
- **Counts:** 0 blocking, 0 major, 1 minor, 0 nits

## Findings

1. **[minor] `e2e/account-safety.spec.ts:195-197`, `docs/notes/TEST-RACES.md:13,79,136`** —
   `waitForLoadState('networkidle')` at line 197 does not protect against the `desktop-webkit` flake, and
   `docs/notes/TEST-RACES.md` should not claim Item 3 is fixed.
   - *Evidence:*
     - Probe B1 (`desktop-webkit`, fresh `goto('/account', { waitUntil: 'domcontentloaded' })` with `crypto.worker`
       delayed 2,000 ms): `networkidle` **did** wait `2,877 ms` until after `crypto.worker-xINL4XMj.js` finished.
     - However, right after `signUp` (`createAccountViaUi`), `crypto.worker-xINL4XMj.js` had already finished ~3.5 s
       earlier (`+2112ms` vs `+5693ms`), and Playwright's document-level `networkidle` state was already reached during
       `signUp` (SPA transitions do not reset it). Probe B3 injected an in-flight 2 s request right after `signUp`:
       `await page.waitForLoadState('networkidle')` returned in **`1 ms`** with `holdDone: false`.
     - Repeat 4 (`e2e/account-safety.spec.ts:177 --project=desktop-webkit --repeat-each=6`, load `47.70 -> 43.56`)
       **reproduced the flake (`5 passed, 1 failed`)** on repeat #3 with
       `pageerror: Unhandled Promise Rejection: TypeError: Importing a module script failed.` (a dynamic `import()`
       cancelled mid-flight by a full `page.goto` navigation).
   - *Suggested fix:* Line 197 is harmless and can stay, but update `docs/notes/TEST-RACES.md:13,79,136` so it does not
     claim `networkidle` fixes the `desktop-webkit` flake, and track the `Importing a module script failed` flake
     separately (e.g. avoid full `page.goto` while lazy boot/route chunks load, or use in-app navigation).

## Scope & focus-area verification (`892636f..a6774a2`)

- **Scope:** 2 commits (`9ae59b42`, `a6774a21`), 4 allowed files (`+184 / -3`): `e2e/shell.spec.ts`,
  `e2e/account-flows.spec.ts`, `e2e/account-safety.spec.ts`, `docs/notes/TEST-RACES.md`. Zero app code, `e2e/support/*`,
  Playwright config, assertion, or timeout regressions.
- **Focus 1 — Q3-1-7 (`e2e/shell.spec.ts:1169,1187`):** **Verified solid.**
  - Probe A (`desktop-chromium`, 4x CDP CPU throttle, `RETURNING` empty weigh-ins/workouts): right after `Open Progress`
    became visible, `skeletons` (`main [role="status"]` filtered by `hasNotText: /\S/`) matched **3 skeletons**
    (`"Loading today's nutrition"`, `"Loading your weight trend"`, `"Loading your progress"`), waited `360 ms`, and
    reached `count === 0`.
  - Audited every `role="status"` in `apps/web/src/`: `ToastRegion` (`Shell.tsx:752`), `ActiveWorkoutBar`, and
    `DbEventBanner` sit outside `<main>`; inside `<main>` on `/today` only text-bearing notices (`"Finish setting up
    targets..."`) remain, and `/more` has 0 status nodes. Empty cards render text, not skeletons, so it never hangs.
- **Focus 2 — K101 (`e2e/account-flows.spec.ts:32-44,289-313,363-367`):** **Verified solid.**
  - Pre-revoke steps on Device B never check account summary text, so holding `GET /api/account` changes nothing the
    test checks.
  - Held-request guarantee: `AccountPage.tsx:159-182` fetches `GET /api/account` on mount and again when `lastSyncAt`
    updates (aborting Req #1 and holding Req #2). In normal runs Req #2 stays held until `releaseSummary()` and returns
    `401` (proven by Break 2). Rare edge case: if B's periodic `/api/sync/pull` gets `401` in the ~100 ms between
    revoke commit and `releaseSummary()`, `sync/engine.ts:308` calls `signedOut()` (`signedIn = false`), which aborts
    the held summary request via `AccountPage.tsx:180` before release; the test still proves revoke, merge, and zero
    pre-revoke errors.
  - `expect.poll(() => summariesInFlight.size).toBe(0)` does not pass early in normal flow because `lastSyncAt` already
    settled at lines 340–342 seconds before `releaseSummary()`.
  - Regex precision (Node check): `REVOKED_401_ALLOWANCE[1]` matches `401 (Unauthorized)` on `/api/account:0)` and
    `/api/account:12)` only; rejects `/api/account/sessions:0)`, `/api/accounts:0)`, `/api/account?x=1:0)`,
    `/api/account/0:0)`, and HTTP `500`. Pre-revoke errors (`slice(0, revokeIndex)`) still allow `[]` only (Break 3).
- **Focus 3 — `account-safety.spec.ts:197`:** See Finding 1 above.
- **Merge fit:** Neither `origin/Kav1n/perf-k99` nor `origin/Kav1n/perf-k100` exists on `origin` yet.

## Break checks (all reverted; `git diff HEAD` empty after each)

- **Break 1 (Q3-1-7 forced 4x CDP CPU + 1.5 s pause, load `22.91`):**
  - OLD (`892636f`): **1 failed** — `Today @ 100%: last content block bottom (722.234375) at or above the workout bar
    top (718)`.
  - NEW (`a6774a2`): **1 passed** (`10.3s`).
- **Break 2 (drop K101 `/api/account` allowance, keep forced order, load `39.57`):**
  - `e2e/account-flows.spec.ts -g "signs in a second 390x844"`: **1 failed** at `:371` with
    `console.error: Failed to load resource: the server responded with a status of 401 (Unauthorized)
    (http://localhost:4966/api/account:0)`.
- **Break 3 (pre-revoke 401 on `/api/account`, load `34.28`):**
  - `e2e/account-flows.spec.ts:258`: **1 failed** at `:372` (`watchB.errors.slice(0, revokeIndex)` rejected the 401).

## Runs (next to author's)

- **Single-pass WebKit (`--workers=1 --retries=0 --trace=off`, `dbus-run-session`, `nice -n 10`):**
  - `iphone-webkit`: Q3-1-7 **1/1** (`8.9s`, load `38.72`; author 1/1), K101 **1/1** (`20.5s`, load `40.19`; author
    1/1), Q3-1s-6 **1/1** (`13.3s`, load `41.51`; author 1/1).
  - `desktop-webkit`: Q3-1-7 **1/1** (`5.8s`, load `39.36`; author 1/1), K101 **1/1** (`17.4s`, load `39.32`; author
    1/1), Q3-1s-6 **1/1** (`12.3s`, load `37.03`; author 1/1).
- **Repeat loops via `scripts/heavy.sh` (all started above load 12; `dbus-run-session --retries=0 --trace=off`):**
  - `e2e/shell.spec.ts:1157` (`desktop-chromium` x12, load `25.97 -> 37.74`): **12/12 passed** (`36.0s`; author 12/12).
  - `e2e/account-flows.spec.ts:258` (`desktop-chromium` x12, load `37.74 -> 27.36`): **12/12 passed** (`1.5m`; author
    12/12).
  - `e2e/account-safety.spec.ts:177` (`desktop-chromium` x12, load `27.36 -> 47.70`): **12/12 passed** (`1.4m`; author
    12/12).
  - `e2e/account-safety.spec.ts:177` (`desktop-webkit` x6, load `47.70 -> 43.56`): **5/6 passed, 1/6 failed** (`51.0s`,
    repeat #3 `TypeError: Importing a module script failed.`; author did not repeat on desktop-webkit).

## Commands run

- `df -h /` — `16G` free (`61G` total, `46G` used, `75%`).
- `nice -n 10 npm run build` (`a6774a2`, load `13.02 -> 12.38`) — **PASS**.
- `npm run typecheck` (load `10.47`) — **PASS** (`exit 0`).
- `LINT_BASE=892636f npm run lint:changed` (load `11.82`) — **PASS** (`3 files`, `exit 0`).
- `npx prettier --check` on the 4 changed files (load `16.24`) — **PASS**.
- Added lines > 120 chars (`892636f..a6774a2`) — **0**.
- `git ls-remote origin` for `Kav1n/perf-k99`, `Kav1n/perf-k100` — neither branch exists yet.
- Throwaway probes (all deleted): Probe A (`desktop-chromium`, load `13.11`), Probe B1 (`desktop-webkit`, load `13.26`),
  Probe B2 & B3 (`desktop-webkit`, `waitedMs: 1, holdDone: false`).
- Break checks 1–3 + Node regex precision check — results above; `git diff HEAD` empty after each.
- Single-pass WebKit (6 runs) & `scripts/heavy.sh` repeat loops (4 runs, ticket 179) — results above.
