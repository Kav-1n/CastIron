# Screen Specs — Account, Settings, Data, About & Diagnostics

**Owner:** B8 (Account, Settings, Data, About, Diagnostics, Install & Update UX).
**Stories:** AC-1 through AC-6, DP-1 through DP-3, PL-1 through PL-5, PL-8, PG-8 (gym profiles), WB-2, WB-4, WB-6, plus ARCH §5.3 & §17.

---

## Route 1: `/settings` and `/settings/$section`

### Purpose
Organises all device and synced preferences (PL-8, PL-3) cleanly without overwhelming forms, using `contributions.settingsSections` (`ARCH §3.4`).

### Layout
- **iPhone (`390×844`):** `/settings` shows a grouped list of sections; tapping any section navigates to `/settings/$section` with a Back button and instant local auto-save (`"Saved"` subtle indicator).
- **Desktop (`1440×900`):** Master-detail split pane — left `260px` section nav list; right `1fr` (max `680px`) active section form.

### Sections (`$section` slugs)
1. **`general` — Units & Display:**
   - Synced preferences: Mass (`kg | lb`), Length (`cm | in`), Volume (`ml | fl oz`), Energy (`kcal | kJ`), Week starts on (`Sunday | Monday`).
   - Device-local preferences (stored in `localStorage` via `apps/web/src/lib/storage.ts`, never synced):
     - **Keyboard shortcuts** switch (`localStorage['castiron.shortcuts.enabled']`, default **on**, WCAG 2.1.4): turns off all single-character shortcuts and `g`-chords while keeping modifier shortcuts (`Cmd/Ctrl+K`, `Cmd/Ctrl+Enter`, `Cmd/Ctrl+Z`) and `Escape` active. Mirrors the switch at the top of `KeyboardShortcutsDialog` (`?`).
     - **Keep undo messages until I dismiss them** switch (`localStorage['castiron.toast.persist']`, default **off**, WCAG 2.2.1): disables the 8-second auto-dismiss timer on undo toasts so touch and screen-reader users can act at their own pace.
   - *(All eight device-local `localStorage` keys — `castiron.today.cards`, `castiron.shortcuts.enabled`, `castiron.toast.persist`, `castiron.lowIntake.snoozedUntil`, `castiron.targetsSetup.dismissed`, `castiron.install.dismissedUntil`, `castiron.kitCheck.snoozedUntil` and `castiron.askAi.noticeSeen` — are registered in `DEVICE_KEYS`, managed through `apps/web/src/lib/storage.ts` and never synced; see [`components.md`](../components.md) §5.2.)*
2. **`diary` — Food Diary:** Default view (`Meal sections | Chronological timeline`), Display mode (`Remaining | Consumed`), Configure meal sections (add/rename/reorder/set start time, default 4 slots), Water presets (`250 ml`, `500 ml`, editable), Micronutrients shown.
3. **`training` — Training & Rest:** Effort tracking (`RIR | RPE | Off`), Auto-start rest timer toggle, Rest defaults (`Heavy compound 3:00`, `Compound 2:00`, `Isolation 1:30`, `High-rep 1:00`), Screen Wake Lock toggle (on by default, notes `"Keeps screen awake during active workouts"`), Haptics toggle, Sound toggle, **Readiness check-in at workout start** (`settings.training.readinessPrompt`, boolean, default `false`, TR-10).
4. **`equipment` — Gyms & equipment (PG-8, TR-6):**
   - **Gyms** (up to 5; one is active): each row shows the gym's name, its preset label (`Full gym`, `Home gym`, `Dumbbells & bench`, `Bodyweight`) or else the labels of its ticked items, and an `Active` badge on the active gym. New users start with one gym named `"Gym"` with everything ticked; onboarding (ON-3) can rename it and set its equipment.
   - **`Add gym`** picks a preset and creates a gym named after it; with 5 gyms it is disabled with `"You can keep up to 5 gyms."`
   - Each gym opens an editor: `Gym name` (1–40 characters; an empty name shows `"Enter a name for this gym."`), the equipment checklist (`Barbell`, `EZ bar`, `Dumbbells`, `Kettlebells`, `Cable`, `Machines`, `Smith machine`, `Bands`, `Other equipment`, `Rack`, `Bench`, `Pull-up bar`, `Dip bars`, with the note `"Bodyweight exercises always count."`) and **`Start from a preset`**, then **`Set as active`** and **`Delete gym`** (`UndoToast` `"Deleted Home gym"` + `Undo`). The last gym can't be deleted (`"You need at least one gym."`); deleting the active gym makes the first remaining one active, and Undo restores both.
   - **Plate math** (below the gyms, shared by every gym in v1): Bars list (default 20 kg / 45 lb, add/edit custom bars), Plates inventory (`weight` + `pairs` count, used by bounded-knapsack plate calculator TR-6), Collar weight, Dumbbell increments.
5. **`wellbeing` — Wellbeing & Safety (WB-2, WB-4):**
   - **Numbers-light mode** toggle with full description (`content.md` §3.2).
   - **Pregnancy & lactation mode** selector (`None`, `Pregnancy — Trimester 1 (+0)`, `Trimester 2 (+340)`, `Trimester 3 (+452)`, `Lactation 0–6 mo (+330)`, `Lactation 7–12 mo (+400)`), explaining deficits are disabled.
   - Link to `/targets` and clinician guidance note.
6. **`privacy` — Privacy & Data Lookups:** Open Food Facts lookups (`Ask each time | Always allow | Never allow`), plain-language summary of what leaves the device (`ARCH §13`), link to `/account` and `/data`.
7. **`storage` — Storage & App (PL-3, ON-4):** Storage usage bar (`e.g. 4.2 MB used of 2.1 GB quota`), Persistence badge (`Persistent storage granted` or `Request persistent storage` button), Install status (`Installed` or 2-step iOS A2HS / desktop install guide), link to `/diagnostics` and `/about`.

### States & Accessibility
- Works 100% offline; read-only guard (`"Update Castiron to edit this"`) if `settings` singleton has newer `v`; every switch/select uses React Aria with ≥ 44 px targets.

---

## Route 2: `/account` (Account & Sync Overview)

### Purpose
Entry point for optional E2E-encrypted sync (AC-1 through AC-6) with plain-language privacy explanations (AC-5).

### Layout — iPhone (`390×844`) & Desktop (`1440×900`)
- **State A — Local-only (no account):**
  - Status card: `"Local only — your data stays on this device."`
  - **Plain-language security card (AC-5):** `"What the server can see"` vs `"What the server cannot see"` vs `"Why your recovery kit matters"` (`content.md` §4.3).
  - Primary CTA: **`Create encrypted account`** (`/account/signup`) + Secondary CTA: **`Sign in to existing account`** (`/account/signin`).
- **State B — Signed in:**
  - Status card: Username (`@alex`), Sync status (`SyncBadge` + last synced timestamp + pending count + **`Sync now`** button), encrypted storage meter (`"1.8 MB of 50 MB used · 1,420 records"`).
  - Optional 90-day reminder card (AC-6): `"Time for a quick recovery-kit check — make sure you can still find your 30-character key."` → `[Verify my kit]` (`/account/kit`) / `[Remind me later]`.
  - Management list (each navigates to `/account/$flow`):
    - `Active sessions & devices` (`/account/sessions`)
    - `Change passphrase` (`/account/passphrase`)
    - `Verify or rotate recovery kit` (`/account/kit`)
    - `Sign out` (`/account/signout`)
    - Danger zone (separated): `Reset encrypted account` (`/account/reset`), `Delete account` (`/account/delete`).
- **State C — Signed out (kept local data) / Needs attention:**
  - Shows explicit reason banner (e.g. `"Your session ended"` or `"Your account was reset on another device"`) with primary **`Sign in again`** button; local data remains untouched and accessible.
- **Desktop (`1440×900`):** Centered `720px` layout (or 2-column status + security summary).

---

## Route 3: `/account/$flow` (All 9 Account Flows & ARCH §5.3 Transitions)

Every flow renders inside a focused single-column card (`max-w-[520px]` on desktop, full width on iPhone) with `[‹ Back to Account]` and zero distractions.

### 3.1 `/account/signup` — Create Account (AC-1, AC-5)
- **Step 1 — Credentials:**
  - `Username` (`3–32 chars, a–z 0–9 _ . -`, live format validation; no email field!).
  - `Passphrase`: pre-filled or 1-tap **`Generate 6-word passphrase`** (EFF wordlist, e.g.
    `copper lantern marrow orbit velvet cedar`, with Copy button), or user-typed `15–128 chars` checked live against
    blocklist/username rules (`ARCH §10`).
  - `Device name` (prefilled e.g. `"iPhone"` or `"Windows Chrome"`, editable).
  - Plain-language note: `"If you lose both your passphrase and recovery kit with no signed-in device left, your cloud data cannot be recovered."`
  - CTA: **`Continue to recovery kit`** (runs Argon2id in `crypto.worker` with non-blocking `"Securing your keys…"` button spinner).
- **Step 2 — Mandatory Recovery Kit (cannot be skipped!):**
  - Displays 30-character Crockford base32 key in `--font-mono` (`XXXXX-XXXXX-XXXXX-XXXXX-XXXXX-XXXXX`) inside a high-contrast card.
  - Action buttons: **`Copy key`**, **`Download kit (.txt)`**, **`Print kit`**.
  - **Confirmation check:** Asks user to re-type **two random groups** (e.g., `"Enter group 2 and group 5 to confirm you saved it"`).
  - CTA: **`Create account & upload local data`** → calls `register`, enqueues all local records, starts initial push, navigates to `/account` with `"Account created · Syncing your local data"`.

### 3.2 `/account/signin` — Sign In & Local-Data Transition (AC-2, ARCH §5.3)
- **Step 1:** `Username`, `Passphrase`, `Device name`, **`Sign in`** button + link **`Forgot passphrase? Use recovery kit`** (`/account/recover`). Uniform error on failure: `"Username or passphrase is incorrect."`
- **Step 2 — Account Transition Choice (ARCH §5.3, shown whenever local data exists on a new device, different user, or changed `dekGen`):**
  - Title: `"This device already has local data"`
  - Radio cards:
    1. **`Merge this device's data into my account` (Recommended / Default):** `"Downloads your account data and combines it with this device. Account settings and targets history take priority if both exist."`
    2. **`Use my account's data and replace this device's local logs`:** `"Clears local workouts and diary entries before downloading your account."` + separate checkbox **`Keep local progress photos on this device`** (since photos never sync, ARCH §5.3!).
  - CTA: **`Continue & sync`**.
- *(Re-signing in as the same user with the same `dekGen` skips Step 2 and resumes smoothly from cursor.)*

### 3.3 `/account/recover` — Recover Account with Kit (AC-4)
- **Step 1:** `Username` + `Recovery key` (30 chars; accepts hyphens/spaces, normalizes `I/L→1`, `O→0` automatically) → verifies via `/api/auth/recover/start`.
- **Step 2:** Set a **new passphrase** (15–128 chars or generated 6-word) + displays **newly rotated recovery kit** (mandatory save + 2-group confirm) → calls `recover/finish` (revokes all other sessions) → `"Account recovered. All other devices have been signed out."`

### 3.4 `/account/passphrase` — Change Passphrase (AC-4)
- Fields: `Current passphrase`, `New passphrase` (with 6-word generator), note `"Changing your passphrase re-wraps your encryption key without re-uploading your data, and signs out your other devices."` → **`Update passphrase`**.

### 3.5 `/account/kit` — Verify or Rotate Recovery Kit (AC-4, AC-6)
- Two actions:
  1. **Verify existing kit (AC-6):** Enter your saved kit (or 2 groups) to confirm it matches — updates `settings.recoveryKitCheckedAt` without rotating.
  2. **Generate a new recovery kit:** Enter current passphrase → generates new kit + mandatory 2-group confirm → invalidates old kit.

### 3.6 `/account/sessions` — Active Sessions (AC-4)
- Lists all sessions from `GET /api/account/sessions`: `Device name`, `"This device"` badge, `Signed in date`, `Last active`. Each other session has a **`Revoke`** `Button` (`44×44 px`) with confirmation + `"Session revoked"` toast.

### 3.7 `/account/reset` — Reset Encrypted Account (AC-4, ARCH §5.3)
- Explains plainly: `"Use this only if you lost your passphrase and recovery kit while still signed in here. It wipes the cloud copy, generates a brand-new encryption key, signs out other devices, and re-uploads this device's data."`
- Requires setting a new passphrase, saving & confirming the new recovery kit, and typing exact confirmation **`RESET <username>`** (`ARCH §8.2`).

### 3.8 `/account/delete` — Delete Account (AC-4, ADR-0005)
- Calm danger card (`--status-danger-soft`): `"Permanently deletes your username, sessions, and all encrypted cloud records immediately (database point-in-time backups age out within 7 days)."`
- Requires `Current passphrase`, checkbox **`Keep a local copy of my data on this device`** (checked by default) vs remove local copy, and **`Delete account permanently`** `danger` button.

### 3.9 `/account/signout` — Sign Out (AC-4, ARCH §5.3)
- Radio choice:
  1. **`Keep my data on this device`** (recommended on personal iPhone/laptop: clears encryption key, keeps local logs and pending outbox for next sign-in).
  2. **`Remove all data from this device`** (recommended on shared computers: deletes the whole IndexedDB database, including local photos, cache and keys, and every registered `castiron.*` device key).
- CTA: **`Sign out`**.

### Common Account States
- **Offline:** Every account flow shows a clear top `Banner` (`"You're offline. Account changes need an internet connection—your local data is unaffected."`) and disables network submit buttons.
- **Loading (Argon2id):** Button shows spinner + `"Deriving encryption key…"` while `crypto.worker` runs without freezing scroll/UI.
- **Rate-limited (429):** `"Too many attempts. Try again in N minutes."`

---

## Route 4: `/data` (Export & Import)

### Purpose
Full offline data ownership and migration (DP-1, DP-2, DP-3). Works with zero account and zero internet.

### Layout — iPhone (`390×844`) & Desktop (`1440×900`)
Two clear sections (stacked on mobile, 2 columns on desktop):

1. **Export your data (DP-1):**
   - **Full Castiron Backup (JSON):** `"Everything except photos, in versioned JSON format for lossless re-import."` → **`Export JSON`** (`castiron-export-YYYY-MM-DD.json`).
   - **Spreadsheets (CSV):** 3 direct buttons — **`Workouts & sets (.csv)`**, **`Food diary (.csv)`**, **`Body metrics (.csv)`** (formatted in user's display units).
   - **Progress Photos (.zip):** `"Bundles all on-device photos into a ZIP archive."` (disabled with `"No photos stored"` if empty).
2. **Import data (DP-2, DP-3):**
   - **Import Castiron JSON backup (DP-2):** File picker → validates every record with Zod → previews counts (`"Found 42 workouts, 610 diary entries, 18 weigh-ins"`) → **`Merge into my data`** (idempotent merge by id; explains `"Existing records aren't duplicated"`).
   - **Import Hevy or Strong workout CSV (DP-3, Should):**
     - Step 1: Select file (`Hevy CSV` or `Strong CSV`, auto-detected).
     - Step 2 — **Exercise Mapping Review:** Lists auto-matched exercises (`"Bench Press (Barbell) → Barbell Bench Press"`) and highlights any unmatched names with an inline `ComboBox` to map to a catalog exercise OR **`Create custom exercise`**.
     - Step 3: **`Import N workouts`** → progress indicator → `"Imported 84 workouts"`.

### States & Accessibility
- **Invalid file / parse error:** Clear inline error (`"This file isn't a valid Castiron export (expected version 1 JSON). No data was changed."`).
- **Large import loading:** Progress bar (`role="progressbar"`, `"Importing batch 2 of 4…"`).

---

## Route 5: `/about` and `/about/licenses`

### Purpose
App version, privacy summary, and complete legal/data attributions (PL-5, AC-5, ADR-0006 §5).

### Layout
- **`/about`:** Castiron mark + `"Castiron v1.0.0"`, 1-paragraph mission (`"Free, private, offline-first strength training and nutrition"`), Plain-language privacy promise (AC-5), Medical disclaimer (WB-6), links to **`Data sources & licences`** (`/about/licenses`) and **`Diagnostics`** (`/diagnostics`).
- **`/about/licenses`:** Structured attribution cards (rendered from B2's generated attributions):
  - **USDA FoodData Central** (CC0 Public Domain — citation & release date)
  - **Open Food Facts** (`"Product data from Open Food Facts, available under the Open Database License (ODbL)"` + link)
  - **free-exercise-db** (Unlicense)
  - **EFF Large Wordlist** (CC BY 3.0 US)
  - **SecLists** (MIT)
  - **Open-source software notices** (React, React Aria, TanStack Router, Dexie, Tailwind, uPlot, lucide-react, MiniSearch, zxing-wasm, hash-wasm, Hono, Zod).

---

## Route 6: `/diagnostics` (In-App Diagnostics)

### Purpose
Zero-Mac real-iPhone debugging dashboard (PL-4, ADR-0001 §9, ARCH §17). Never contains record contents, keys, passphrases, recovery keys, cookies, or usernames.

### Layout — iPhone (`390×844`) & Desktop (`1440×900`)
- **Action Bar (6 buttons, ARCH §17):**
  - Primary: **`Copy report`** (copies sanitized JSON/text summary to clipboard + `"Report copied"` toast)
  - Secondary buttons: **`Sync now`**, **`Check for update`**, **`Reload data bundles`**, **`Retry unreadable records`** (enabled when `foreign > 0`), **`Clear SW caches`** (service worker caches only; never deletes Dexie user data!).
- **Read-only Status Cards (2-column grid on desktop, stacked on mobile):**
  1. **App & Service Worker:** App version, build hash, display mode (`standalone | browser`), SW state (`activated | waiting`), waiting version, feature detections (`wakeLock`, `storage.persist`, `locks`, `getUserMedia`, `switch` input).
  2. **Storage & Catalog:** Storage estimate (`used / quota`), `persisted: true|false`, Dexie version, row counts per store, catalog release & SHA-256 hashes (truncated).
  3. **Sync & Clock:** `state`, `cursor`, `outbox` count, `pendingBatch` size, `lastError`, `needsAttention` reason, `meta.clock`, `nodeId` (first 4 hex digits only), `foreign` unreadable count.
  4. **Recent Logs (last 100 entries):** Filterable monospace log viewer (`timestamp · level · area · code · numeric data`), with `"No errors recorded"` empty state.

---

## Route 7: `*` (Not Found Page)

- **Purpose:** Accessible fallback for unknown URLs (ARCH §3.3).
- **Layout:** Centered card with `h1 "Page not found"`, copy `"There's nothing at this address."`, primary link **`Back to Today`** (`/today`), and secondary link **`Open Food Diary`** (`/food`).
