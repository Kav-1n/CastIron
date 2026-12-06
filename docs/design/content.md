# Content, Formatting & Wellbeing Copy Guidelines

Defines how Castiron speaks, formats numbers/units/dates, reports errors, and upholds eating-disorder-aware wellbeing rules (PRD WB-1 through WB-6, `docs/research/science.md` §13).

---

## 1. Voice and tone

Castiron sounds like a **calm, knowledgeable training partner** — never a salesperson, never a drill sergeant, and never a cheerleader.

| Trait | Do | Don't |
|---|---|---|
| **Direct & concise** | `"Log set"`, `"2,140 kcal remaining"`, `"All sets hit 12 → +2.5 kg"` | `"Awesome job crushing it! Let's smash your next set!"` |
| **Honest about math** | `"Initial estimate (±15%)"`, `"Estimated freshness"`, `"Data incomplete for 2 items"` | Presenting formula TDEE or freshness as exact medical fact |
| **Adherence-neutral** | `"140 kcal above target"`, `"3 of 4 planned sessions this week"` | `"Over budget!"`, `"You broke your 12-day streak!"` |
| **Plain-language privacy** | `"Your phone encrypts this before it leaves your device. We cannot read it."` | `"Military-grade zero-knowledge AES-256-GCM cloud vault"` |
| **Action-oriented errors** | `"Couldn't reach Open Food Facts. Check your connection or create a custom food."` | `"Error 503: Upstream fetch failed"` |

**Typography & capitalisation rules:**
- Use **sentence case** everywhere (headings, buttons, tabs, labels, toasts): `"Add custom food"`, `"Strength Score"` (proper feature name), `"Copy yesterday"`.
- Keep button labels to 1–3 strong verb-led words: `"Save food"`, `"Start workout"`, `"Accept targets"`, `"Keep current"`.
- No exclamation marks in routine UI copy, notifications, or error states. One restrained exclamation is acceptable only in a rare explicit milestone (e.g., `"New personal record"` needs no `!`).

---

## 2. Numbers, units, decimals & dates

All display formatting uses browser `Intl.NumberFormat` and `Intl.DateTimeFormat` respecting the user's locale for decimal/thousands separators, paired with CSS `font-variant-numeric: tabular-nums`.

### 2.1 Units & rounding rules
Values entered by the user are **stored as entered** (`Measure = { value, unit }`, ARCH §4.1) and rendered without conversion drift. Conversions happen only for cross-unit display or core math (`packages/core/src/units`).

| Quantity | Metric display | Imperial display | Precision & rules |
|---|---|---|---|
| **Energy** | `kcal` or `kJ` (per `settings.units.energy`) | `kcal` or `kJ` | Whole integers (`2,140 kcal`, `8,954 kJ`). Conversion `1 kcal = 4.184 kJ`. |
| **Macros (P / C / F / Fiber)** | `g` | `g` | Totals: integer (`162 g`). Single food < 10 g: 1 decimal (`4.5 g`), else integer (`28 g`). |
| **Micronutrients** | `mg` or `µg` (mcg) | `mg` or `µg` | Sodium/potassium/calcium/cholesterol: integer `mg`. Iron/Vit C: 1 decimal `mg`. Vit D: 1 decimal `µg`. |
| **Food serving mass/vol** | `g`, `ml` | `oz`, `fl oz` (plus `g`/`ml` always selectable) | Up to 1 decimal for `oz`/`fl oz` (`3.5 oz`); integers for `g`/`ml` unless user typed a decimal (`12.5 g`). |
| **Water** | `ml` or `L` (`≥ 1,000 ml` may show `2.25 L` or `2,250 ml` consistently with target) | `fl oz` | Whole `ml` (`250 ml`, `2,250 / 2,500 ml`); whole `fl oz` (`8 fl oz`, `72 / 84 fl oz`). |
| **Lifting load** | `kg` | `lb` | Display exact entered precision up to 2 decimals (`62.5 kg`, `135 lb`, `1.25 kg` microplates). Never show trailing `.0` (`80 kg`, not `80.0 kg`). |
| **e1RM (estimated)** | `kg` | `lb` | Round to `0.5 kg` or `1 lb` (science §12). Always pair with `e1RM` or `"est."` label. |
| **Body weight & EWMA trend** | `kg` | `lb` | Always 1 decimal (`78.4 kg`, `172.8 lb`) for calm comparability. Weekly rate: signed 2 decimals (`−0.35 kg/wk`, `+0.50 lb/wk`). |
| **Body measurements** | `cm` | `in` | 1 decimal (`81.5 cm`, `32.0 in`). Body fat: 1 decimal (`16.4%`). |
| **Distance (cardio)** | `m` or `km` | `mi` | `km` / `mi`: 2 decimals (`5.00 km`). `m`: integer (`500 m`). |
| **Durations & rest timer** | `m:ss` or `h:mm:ss` | `m:ss` or `h:mm:ss` | Rest countdown: `2:00`, `0:45`, `0:09`. Workout elapsed: `42 min` in summaries, `42:18` while active. |
| **Strength Score** | `0–600` integer | `0–600` integer | Integer + level label (`352 · Intermediate`, `4/5 groups`). |
| **Uncertainty ranges** | `±` notation | `±` notation | Use true minus (`−`, U+2212) and plus-minus (`±`, U+00B1): `2,725 ± 85 kcal/day`, `−0.40 kg/wk`. |

### 2.2 Dates & times
- **Diary days (`YYYY-MM-DD`)** are local calendar dates and never shift when travelling across time zones (ARCH §4.1).
- **Relative day labels:** `"Today"`, `"Yesterday"`, `"Tomorrow"`, followed by short weekday & date (`"Today · Sun, 6 Dec"` or `"Sun, Dec 6"` per `Intl.DateTimeFormat`).
- **Timestamps within a day:** Respect device 12h/24h preference via `Intl.DateTimeFormat(undefined, { hour: 'numeric', minute: '2-digit' })`.
- **Last synced:** `"Synced just now"` (< 1 min), `"Synced 4m ago"` (< 60 min), `"Synced at 14:20"` (today), `"Synced Dec 5"` (older).

---

## 3. Wellbeing-safe wording (PRD WB-1 through WB-6)

### 3.1 Forbidden vs. preferred copy (WB-1)
| Never write | Write instead |
|---|---|
| `"Over budget"` / `"Exceeded limit"` / `"Cheat meal"` / `"Bad food"` / `"Guilty pleasure"` | `"+140 kcal above target"` / `"Logged"` |
| `"Earn your food"` / `"Burn off dinner"` / `"Exercise calories earned"` | `"Estimated workout energy (informational)"` |
| `"Streak lost"` / `"0-day streak"` / `"You missed yesterday"` | `"5 days logged this week"` / `"Skipped"` |
| `"If every day were like today, you'd weigh X in 5 weeks"` | *(Never show weight projections)* |
| `"Great job losing 2 kg this week!"` (rapid loss praise) | `"Trend weight changed −0.45 kg/wk"` (neutral statement) |
| `"Ideal weight"` / `"Normal weight"` | `"Goal weight"` (enforcing ≥ BMI 18.5 silently/calmly as a safety bound) |

### 3.2 Mandatory wellbeing copy blocks
- **Medical disclaimer (WB-6 — Onboarding summary, `/targets`, `/about`):**
  > `"Not medical advice. Targets and scores are general wellness estimates, not clinical guidance. Talk with a clinician before changing your diet or training if you have diabetes, kidney disease, a history of eating disorders, or take GLP-1 or blood-sugar medication."`
- **Under-18 profile notice (WB-3 — Onboarding & `/targets`):**
  > `"Because you're under 18, Castiron turns off weight-loss and weight-gain targets. You can log workouts, build strength, and track food without calorie deficits."`
- **Pregnancy / lactation mode (WB-4 — Settings & `/targets`):**
  > `"Pregnancy & lactation mode is on. Weight-loss targets are disabled, and your energy estimate includes IOM stage increments (+340 kcal for trimester 2). Follow your clinician's guidance for weight gain."`
- **Below-floor acknowledgement (TG-5 — `/targets`):**
  > `"This target is below the general floor of {floor}/day. Very low energy targets carry health risks and should only be used under clinician supervision."`
  > Where `{floor}` is strictly the user's own floor from `GOAL_RULE.floors` (`1,200 kcal` female, `1,350 kcal` neither, `1,500 kcal` male, converted to `kJ` when `settings.units.energy === 'kj'`; never hard-code `1,200` or list all three).
  > Checkbox: `"I understand and want to use this target"` → Button: `"Use this target"` / `"Keep safe floor"`.
- **14-day low-intake gentle check-in (WB-5 — Today card & `/check-in`):**
  - **Standard mode:**
    > Title: `"Checking in on your intake"`
    > Body: `"Your 7-day average has been below {floor} for two weeks. If you're eating less than intended or tracking feels stressful, you can pause calorie numbers in Numbers-light mode or talk with someone who can help."` *(Uses the user's own `{floor}` in their energy unit from `GOAL_RULE.floors`, never a hard-coded `1,200`.)*
    > Actions: `"Turn on Numbers-light mode"` · `"Support resources"` (opens curated, verified country list — ANAD US, Beat UK, Butterfly AU, NEDIC CA — verified before release per PRD K6) · `"Dismiss"`.
  - **Numbers-light mode (when already on):**
    > Title: `"Checking in on your intake"`
    > Body: `"Your food log has been lower than our general minimum for two weeks. If you're eating less than you mean to, or tracking feels stressful, talking with someone can help."` *(No energy number and no `"Turn on Numbers-light mode"` action.)*
    > Actions: `"Support resources"` · `"Dismiss"`.
  - **Snooze rule (both modes):** `"Dismiss"` hides the card on this device for **14 days** by saving a local calendar date in `localStorage['castiron.lowIntake.snoozedUntil']` (`YYYY-MM-DD`); if the condition still holds after 14 days, the card reappears.
- **Numbers-light mode description (WB-2 — `/settings/wellbeing`):**
  > `"Hide calories, daily energy bars, and body weight numbers across the app. Your food log, protein, water, and workouts stay right where they are."`

### 3.3 Numbers-light mode rules (PRD WB-2 — single source of truth)

Every screen spec references these normative rules when `settings.wellbeing.numbersLight === true`:

| Aspect | Rule |
|---|---|
| **Hidden everywhere** | Every energy figure (`kcal` or `kJ`: diary row energy, meal-section totals, daily totals, remaining energy, energy targets, adaptive TDEE, exercise burn estimates, food search-result energy, serving-sheet energy preview, custom food/recipe/meal energy previews) AND every body-weight figure on every screen (weigh-in values, EWMA trend numbers, weight charts, goal weight). |
| **Still visible** | Weights lifted, sets, reps, RIR/RPE, macros (protein, carbs, fat), fibre, water, micronutrients, and non-weight body measurements/notes. |
| **Visual replacement** | Energy rings and energy progress bars are replaced by the **protein bar** (`--macro-protein`). Hidden figures are simply **omitted** (never replaced with placeholder dashes `—` or blurred text). Section and daily totals rows display macros only (e.g., `"Breakfast · P 26 g · C 37 g · F 3 g"`). |
| **Quick Add (NU-4)** | **Standard mode:** Energy (labelled in user's energy unit), Protein (g), Carbs (g), Fat (g), Label (optional), Section — each number optional on its own, at least one required; blank Energy with macros shows `"About {energy} from macros"` and saves with a `"from macros"` text marker. Non-blocking warnings: `zeroEnergyWithMacros` (takes precedence when energy is `0` with macros) and `macrosExceedEnergy` (macro kcal exceeds entered energy by more than `LABEL_ENERGY_TOLERANCE` = 25%). Blocking errors: `noValue`, `invalidAmount` (`"Enter a number of 0 or more."`), `labelTooLong` (200 chars). **Numbers-light mode:** the Energy field is **not rendered (hidden, not optional)**, Protein is auto-focused, at least one macro is required, and no energy figure or preview appears anywhere; derived `4P + 4C + 9F` is still stored. |
| **Weekly adaptive check-ins vs. WB-5 safety check** | TG-3 weekly adaptive check-ins pause while Numbers-light is on (coordinator-amended PRD WB-2): the Today check-in card is hidden, and `/check-in` plus `/targets` show `"Weekly check-ins are paused while Numbers-light is on. Turn it off in Settings to resume."` **WB-5 is a safety check, not a TG-3 weekly adaptive check-in, so this pause does not cover it — WB-5 keeps running while Numbers-light is on using its number-free copy above.** |
| **Weigh-in logging** | Still available so users can continue logging quietly if desired, but the confirmation toast never echoes the number (`"Weigh-in saved"`), and weight charts/trend figures remain hidden. |
| **Onboarding summary** | Shows the protein target and the text `"Energy target set (hidden)"` instead of the kcal figure when Numbers-light was ticked on `/onboarding/focus`. |
| **Training** | Unchanged except hiding body-weight figures (e.g., bodyweight-exercise load notes showing the user's body weight) and any exercise energy burn estimate. |

---

## 4. Error message patterns & sync copy

Every error message follows a **two-part structure**: (1) what happened in plain language, (2) what the user can do next. Never expose raw HTTP status codes, stack traces, or server error strings directly in primary UI (those go to `/diagnostics`).

### 4.1 Sync status badge copy (ARCH §7.6)
| `useSyncStatus().state` | Short pill label | Accessible / expanded detail |
|---|---|---|
| `localOnly` | `"Local only"` | `"Saved on this device. Sign in to sync across devices."` |
| `upToDate` | `"Synced"` (desktop: `"Synced 2m ago"`) | `"All changes encrypted and backed up."` |
| `syncing` | `"Syncing…"` (with pending count if > 0: `"Syncing (3)…"`) | `"Encrypting and syncing changes."` |
| `offline` | `"Offline"` (if pending: `"Offline · 4 saved"`) | `"Changes are saved on this device and will sync when you're back online."` |
| `retrying` | `"Retrying sync"` | `"Couldn't reach the sync server. Your data is safe locally; retrying automatically."` |
| `signedOut` | `"Sign in to sync"` | `"Your session ended. Local changes are safe—sign in again to resume syncing."` |
| `needsAttention` | `"Sync needs attention"` | Contextual action (e.g., `"Your account was reset on another device"`, `"Sync storage is full"`, or `"Device clock differs by over 24 hours"`). |
| `updateRequired` | `"Update required"` | `"Update Castiron to keep syncing with your other devices."` |

### 4.2 Auth & API error mapping (ARCH §8.1, ADR-0005)
| Error code | User-facing copy |
|---|---|
| `unauthorized` (login) | `"Username or passphrase is incorrect."` *(Uniform per ADR-0005; never reveal whether username exists)* |
| `username_taken` | `"That username is already taken. Try another one."` |
| `signup_closed` | `"New account sign-ups are closed on this server. You can keep using Castiron locally on this device."` |
| `rate_limited` | `"Too many attempts. Try again in {N} minutes."` |
| `stale_key` (409) | `"Your account was reset on another device. Choose whether to merge this device's data or start fresh from your account."` |
| `quota_exceeded` (507) | `"Your encrypted sync storage is full (50 MB). You can still log locally and export your data."` |
| `payload_too_large` (413) | `"This item is too large to sync (over 40 KB). Split large recipes into two smaller ones."` |
| `update_required` (426) | `"A newer version of Castiron is required to sync. Update the app to continue."` |
| Newer schema record (`v > known`, ARCH §4.7) | `"Update Castiron to edit this"` *(Inline read-only banner on the affected record)* |
| Offline on network action | `"You're offline. This action needs a connection—your local logs still work normally."` |

### 4.3 Plain-language E2E privacy summary (AC-5)
Used on `/account`, `/account/signup`, and `/about`:
> **What the sync server can see:** your username, how many encrypted records you store, their sizes, and when your devices sync.
> **What the sync server cannot see:** your food diary, workouts, weights, targets, notes, or custom foods—they are encrypted on your device before upload.
> **Important:** Because we never have your passphrase or recovery key, losing both with no signed-in device left means the cloud copy cannot be recovered. Keep your recovery kit somewhere safe.
