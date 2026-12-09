# NAV-A P9 fix-round check (`Kav1n/nav-a-headers`, `e846364`)

- **Verdict:** **PASS**
- **Counts:** `0 blocking, 0 major, 0 minor, 1 nit`
- **Checked tip:** `e84636495a7911258acb20750abe1ca3d03fbde5` (`b967008` fix, `86cd097` tests, `e846364` note, on top of
  `f3d265f`)
- **Scope:** Short check of `git diff f3d265f..e846364` (4 files: `PhoneAddMenu.tsx`, `PhoneAddSheetBody.tsx`,
  `PhoneAddMenu.test.tsx`, `docs/notes/NAV-A.md`) addressing minors 1–3 and nit 4 of `docs/notes/NAV-A-P9-review.md`.

## Findings

- **Nit 1 (`docs/notes/NAV-A.md:496`):** The bundle paragraph writes *"Against `8a02a8b` (189.57 KB gzip in the review's
  run), Part 3 now adds about 1.4 KB gzip."* `189.57 KB` was the `b26d350` build; `8a02a8b` was **`187.76 KB`** gzip
  (the author's `~1.4 KB` delta itself is right: `189.16 - 187.76 = 1.40 KB`).
  - **Suggested fix:** Optional doc edit to cite `187.76 KB` for `8a02a8b`; does not need a fix round.

## Verification summary (Steps 1–6)

- **1. Disk and bundle:** `df -h /` showed `16G` free (>= 10 GB). `npm run build` and `npm run check:bundle` passed at
  `558.13 KB` raw / **`189.17 KB` gzip** (`10.83 KB` headroom; matches the author's `189.16 KB` / `10.84 KB` within
  0.01 KB gzip jitter, saving `0.40 KB` gzip / `0.77 KB` raw vs `b26d350` and bringing NAV-A Part 3's net delta against
  `8a02a8b`'s `187.76 KB` down to `+1.41 KB` gzip).
- **2. Code and `dist/` checks:**
  - **Single `quietChunk` wrap:** Confirmed. `PhoneAddMenu.tsx:46-47` passes plain `() => import('./PhoneAddSheetBody')`
    into `retryableLazy`, which wraps it once in `quietChunk` (`apps/web/src/lib/quietLazy.ts:147`). `PhoneAddMenu.tsx`
    no longer imports `quietChunk`.
  - **Offline preload guard:** Confirmed. `isOffline()` (`PhoneAddMenu.tsx:50-52`) checks
    `typeof navigator !== 'undefined' && !navigator.onLine`; `preload()` (`:96-99`) returns early only when offline.
  - **Error path & retry:** Confirmed. `SheetChunkBoundary.onError` (`PhoneAddMenu.tsx:126-134`) sets `failed=true`,
    closes the sheet (`setOpen(false)` → `aria-expanded="false"`), and pushes one error toast with fixed
    `id: 'phone-add-sheet-failed'` (`:61`), which replaces any prior toast with that ID and restarts its timer
    (`apps/web/src/ui/Toast.tsx:175,264-268`). The next tap clears `failed` and bumps `attempt` to remount the boundary
    and retry (`:113-118`).
  - **`MoreAddAction` without `icon`:** Confirmed. `commands.tsx:672-683` reads only `id`, `label` and `to`. In
    `PhoneAddSheetBody.tsx:32-40`, `runAddAction` accepts `QuickActionContribution | MoreAddAction` and checks
    `'run' in action ? action.run : undefined`, safely dispatching `run` for quick actions and `navigate(action.to)` for
    `MORE_ADD_ACTIONS`. `MORE_ADD_ICONS` (`:23-29`) is keyed by `MoreAddActionId`, so a missing icon fails compilation.
  - **Lazy-only icons in `dist/`:** Confirmed. `grep` found zero references to `clipboard-check`, `ruler` or `camera` in
    `PhoneAddMenu-*.js`, `index-*.js`, `commands-*.js` or `shell-shared-*.js` (`camera-u-GlQTPa.js` is gone from the
    initial-route `check:bundle` list). `apps/web/dist/assets/PhoneAddSheetBody-Dpvy2T77.js` contains `clipboard-check`
    and `ruler` and imports `./camera-u-GlQTPa.js`.
  - **Note fixes (Minor 2 & Nit 4):** Confirmed in `docs/notes/NAV-A.md:209-211` (Train/Progress have no sync badge),
    `:381-383` (Train keeps title and "+" on one row at 200%), `:395-400` (single `retryableLazy` wrap, `+1.81 KB`
    before fix round), and `:443-444` (iPhone step 4 now says tap outside or Close; swiping down is a separate task).
- **3. Break and revert (`PhoneAddMenu.test.tsx`):**
  - Checked out `f3d265f` for `PhoneAddMenu.tsx` and `PhoneAddSheetBody.tsx`: **2 failed / 9 passed** (icon test failed
    on `'icon' in action`; offline test failed on undefined `PHONE_ADD_ERROR_COPY.offline`).
  - Restored `HEAD` (`git diff HEAD` = 0 bytes): **11 passed / 0 failed**.
- **4. Hand probe (`iphone-webkit`, `serviceWorkers: 'block'`, temporary probe deleted):**
  - **Offline tap on `/train` (`390×844`):** Error toast `"You're offline, so Add can't open. Reconnect, then tap +
    again."` appeared in **`2.05 s`** (`2052 ms`). Button stayed enabled (`disabled=false`, `aria-disabled=null`),
    `aria-expanded="false"`, `0` dialogs open.
  - **Toast role & screen reader announcement:** The visual `[data-ui="toast"]` card sits inside
    `role="region" aria-label="Notifications"` with no own role, while `ToastRegion` (`ui/Toast.tsx:148,178-179,
    373-375`) writes `variant: 'error'` into `<div class="sr-only" role="alert" aria-live="assertive"
    aria-atomic="true">` (matching text verified; `role="status"` stays empty). Screen readers announce it assertively
    as an `alert`.
  - **Console messages (0 `pageErrors`):** 1 warning (`Service Worker registration blocked by Playwright`) and 5 errors
    from the deliberate uncached offline import (3× `Failed to load resource: WebKit encountered an internal error`,
    2× `TypeError: Importing a module script failed.`).
  - **Online recovery & online-from-start:** Re-enabling network and tapping "+" opened the `Add` sheet
    (`aria-expanded="true"`). Fresh online run (with due check-in seeded) opened the sheet with all 6 Quick action icons
    (`16×16`) and all 3 `More to log` icons (`20×20`: `clipboard-check`, `ruler`, `camera`) drawn.
- **5. E2E runs (`nice -n 10 --workers=1 --retries=0 --trace=off`):** All 3 runs passed with 0 failures and 0 timeouts.
- **6. Author pictures (`ui-refresh-a/.shots/NAV-A-P9-fix/`, read-only):**
  - Verified `before/` and `after/` `sheet-light-390.png` and `sheet-dark-390.png` are **byte-identical** (matching
    SHA-256 digests).
  - Inspected `toast-{light,dark}-{390,320-200}.png`: `390×844` looks clean (2 lines); at `320×568` with 200% text the
    shared `ToastCard` (`ui/Toast.tsx:314,380`) uses rem-scaled horizontal insets/padding/gaps/icon that leave ~76 px
    for `<p>` (~1 word per line, with `"Reconnect,"` close to the `×` button), yet the shortened wording fits between
    the header (`+` remains visible) and tab bar with `0 px` horizontal overflow. **Verdict on 320/200% toast:** a
    shared `ui/Toast.tsx` follow-up (already logged at `docs/notes/NAV-A.md:557-558`), **not** a blocker for NAV-A.

## Commands run (with 1-minute load average)

- `df -h /` — **PASS** (`16G` available of `61G`, 75% used)
- `npm run build` (load `28.13`) — **PASS**
- `npm run check:bundle` (load `28.13`) — **PASS** (`558.13 KB` raw, `189.17 KB` gzip, `10.83 KB` headroom)
- `vitest run --maxWorkers=2 apps/web/src/app/PhoneAddMenu.test.tsx` (break on `f3d265f` sources, load `25.97`) —
  **2 failed, 9 passed**
- `vitest run --maxWorkers=2 apps/web/src/app/PhoneAddMenu.test.tsx` (restored `e846364`, load `25.25`) —
  **11 passed, 0 failed** (`6.26s`)
- Temporary `iphone-webkit` probe (`e2e/_tmp_p9_fix_probe.spec.ts`, deleted; load `20.85`) — **2 passed, 0 failed**
  (`2052 ms` to toast, `role="alert"` assertive announcement, online recovery + all 9 icons verified)
- `e2e/nav-headers.spec.ts` (`desktop-chromium`, load `20.15`) — **36 passed, 0 failed, 0 skipped** (`38.1s`)
- `e2e/nav-headers.spec.ts` (`iphone-webkit`, load `13.43`) — **36 passed, 0 failed, 0 skipped** (`1.3m`)
- `e2e/shell.spec.ts` (`iphone-webkit`, load `18.72`) — **26 passed, 0 failed, 0 skipped** (`1.4m`)
