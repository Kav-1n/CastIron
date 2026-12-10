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
    > Actions: `"Turn on Numbers-light mode"` · `"Support resources"` (opens the curated country list in
    > `features/targets/wellbeing/resources.ts`, verified HTTP 200 on 2026-12-08 in `docs/qa/Q3-4.md`: ANAD US
    > [anad.org](https://anad.org/), Beat UK [beateatingdisorders.org.uk](https://www.beateatingdisorders.org.uk/),
    > Butterfly Foundation AU [butterfly.org.au](https://butterfly.org.au/), NEDIC CA [nedic.ca](https://nedic.ca/))
    > · `"Dismiss"`.
  - **Numbers-light mode (when already on):**
    > Title: `"Checking in on your intake"`
    > Body: `"Your food log has been lower than our general minimum for two weeks. If you're eating less than you mean to, or tracking feels stressful, talking with someone can help."` *(No energy number and no `"Turn on Numbers-light mode"` action.)*
    > Actions: `"Support resources"` · `"Dismiss"`.
  - **Snooze rule (both modes):** `"Dismiss"` hides the card on this device for **14 days** by saving a local calendar date in `localStorage['castiron.lowIntake.snoozedUntil']` (`YYYY-MM-DD`); if the condition still holds after 14 days, the card reappears.
- **Numbers-light mode description (WB-2 — `/settings/wellbeing`):**
  > `"Hide calories, daily energy bars, and body weight numbers across the app. Your food log, protein, water, and workouts stay right where they are."`

**B7a1 (targets & onboarding):**
- **Low BMI (`lowBmi` — `/onboarding/summary`, `/targets`):**
  > `"Weight-loss targets and goal weights below BMI 18.5 aren't offered; choose Maintain or adjust your`
  > `goal weight."`
- **Custom-split fit warning (`/targets`):**
  - **Standard mode:**
    > `"This split needs at least {minimum}/day. Lower protein or fat, or choose a preset."`
  - **Numbers-light mode:**
    > `"This split doesn't fit your energy target. Lower protein or fat, or choose a preset."`
- **Custom-split fallback (K22 — `/targets`):**
  > `"Your custom split doesn't fit your current energy target, so Castiron is using Balanced for now.`
  > `[Edit split]"`
- **Onboarding setup failure (`/onboarding/summary`):**
  > `"Setup couldn't be saved. Your answers are kept, so try again."`

**B7c (weekly check-in — `/check-in`):**
- **Low BMI (`lowBmi`):**
  > `"Weight-loss targets pause at BMI 18.5 or below. Switch to Maintain on Targets."`
- **Custom-split invalid (`invalid`, `reason: 'customSplit'`):**
  > `"Your custom split no longer fits the new energy target."`
- **Generic invalid (`invalid`, other reasons):**
  > `"Castiron couldn't compute a check-in from your current data. Check your details on Targets."`

**Install (ON-4 — B7a1 welcome tip, B8 Today card `settings.install` and Settings `storage`):**
- **Welcome tip (`/welcome`, iOS Safari outside the Home Screen app):**
  > `"Add to Home Screen to keep your data safe from Safari's 7-day cleanup."` + `"How to install"`
- **Desktop install button (`/welcome` and Settings `storage`, when the browser offers installing):**
  `"Install Castiron"`
- **Today card (iOS Safari outside the Home Screen app, after onboarding):**
  > Title: `"Add Castiron to your Home Screen"`
  > Body: `"Installing keeps your data safe from Safari's 7-day cleanup and enables full-screen workouts. Tap Share,`
  > `then Add to Home Screen."`
  > Actions: `"How to install"` (expands the two steps) · `"Not now"` (hides the card on this device for 30 days).
- **The two steps (behind every `"How to install"`, and in Settings `storage`):**
  > `"1. Tap Share in Safari's toolbar (or tap ⋯, then Share)."`
  > `"2. Choose Add to Home Screen, then tap Add."`
  > *(iOS 26 and later show an "Open as Web App" switch in that sheet, on by default; the steps don't mention it.
  > The real-iPhone checklist confirms the steps on the current iOS.)*
- **Settings `storage` when installed:** `"Installed"`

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
| `unauthorized` (login) | `"Username or passphrase wasn't recognised."` *(Uniform per ADR-0005; never reveal whether username exists)* |
| `username_taken` | `"That username is already taken. Try another one."` |
| `signup_closed` | `"New account sign-ups are closed on this server. You can keep using Castiron locally on this device."` |
| `rate_limited` | `"Too many attempts. Try again in {N} minutes."` / `"Too many attempts. Try again in 1 minute."` *(`{N}` from `Retry-After`, B8 deliverable 6)* |
| `stale_key` (409) | `"Your account was reset on another device. Choose whether to merge this device's data or start fresh from your account."` |
| `quota_exceeded` (507) | `"Your encrypted sync storage is full (50 MB). You can still log locally and export your data."` |
| `payload_too_large` (413) | `"This item is too large to sync (over 40 KB). Split large recipes into two smaller ones."` |
| `update_required` (426) | `"A newer version of Castiron is required to sync. Update the app to continue."` |
| Newer schema record (`v > known`, ARCH §4.7) | `"Update Castiron to edit this"` *(Inline read-only banner on the affected record)* |
| Offline on network action | `"You're offline. This action needs a connection—your local logs still work normally."` |

**B8 (account errors):**

| Error code | User-facing copy |
|---|---|
| `rate_limited` (missing or invalid `Retry-After`) | `"Too many attempts. Try again in a few minutes."` |
| `unauthorized` (`recoverStart`) | `"Username or recovery key wasn't recognised."` |
| `unauthorized` (`verifyKit`) | `"That recovery key didn't match this account."` |
| `unauthorized` (`recoverFinish`) | `"Recovery session expired. Start recovery again."` |
| `unauthorized` (`reauth`: passphrase, kit rotation, delete) | `"Current passphrase wasn't recognised."` |
| `unauthorized` (`session`) | `"Your session ended. Sign in again to resume syncing."` |
| `bad_request` | `"Castiron sent something the server couldn't read. Try again; if it keeps happening, copy a report from Diagnostics."` |
| `forbidden` | `"The server blocked this request for security. Reload Castiron and try again."` |
| `not_found` | `"That item no longer exists on the server."` |
| `gone` | `"Sync is catching up with your account. This can take a moment."` |
| `batch_id_reused` | `"Sync hit a hiccup and will retry automatically."` |
| `server_error` | `"The sync server had a problem. Your data is safe on this device; try again later."` |

### 4.3 Plain-language E2E privacy summary (AC-5)
Used on `/account`, `/account/signup`, and `/about`:
> **What the sync server can see:** your username, how many encrypted records you store, their sizes, and when your devices sync.
> **What the sync server cannot see:** your food diary, workouts, weights, targets, notes, or custom foods—they are encrypted on your device before upload.
> **Important:** Because we never have your passphrase or recovery key, losing both with no signed-in device left means the cloud copy cannot be recovered. Keep your recovery kit somewhere safe.

**B8 (export plaintext notice — `/data`):**
> `"Exports are unencrypted files so you can read and move them anywhere — store them somewhere safe."`

---

## 5. Ask your AI (FD-11)

Copy for `/food/$day/ask-ai` ([`screens/food.md`](./screens/food.md) Route 8; [ADR-0008](../adr/0008-ask-your-ai.md)).
The strings follow §1: sentence case, no exclamation marks, errors in two parts. `{n}` is formatted with
`lib/format.ts`; `{section}`, `{day}` and `{query}` are inserted as plain text. Code keeps these strings in
`apps/web/src/features/nutrition/ask-ai/copy.ts`, except the prompt, which lives in core. The primary button
`"Copy prompt & share photo"` is longer than §1's 1–3 words on purpose: it names both things the tap does.

### 5.1 Prompt (`ASK_AI_PROMPT_VERSION = 1`)
The text between the fences is `ASK_AI_PROMPT` in `packages/core/src/text/assistant-reply.ts`, character for
character: LF line endings, straight quotes, no trailing new line. A unit test compares the two. Changing the text
means bumping the version, editing both places and re-running the extractor tests (ADR-0008 §3). The prompt carries
no user data.

```text
List every food and drink in this photo for my food diary.

Reply with one code block and nothing else. Put one item per line, amount first,
for example "120 g cooked white rice" or "250 ml orange juice".

- Estimate each food's weight as served, in whole grams. Use ml for drinks.
- Give one number per item, never a range.
- Say how it was cooked when you can tell (grilled, fried, boiled).
- Put cooking oil, butter, sauces and dressings on their own lines.
- Add a brand only if you can read it in the photo.
- No calories, macros, totals or comments.
```

Why each line is there: amount-first lines are Multi-Add's own grammar; the code block keeps the list apart from
chat, and chat apps usually give a code block its own copy button; one number avoids ranges; separate lines for fats
target the biggest source of error; "no calories" keeps nutrition in Castiron's database.

### 5.2 Entry and page
| Where | Copy |
|---|---|
| Route 3, Quick tab button | `"Ask AI"` (accessible name `"Ask AI about a meal photo"`) |
| Page heading (`h1`) | `"Ask your AI"` |
| Under the heading | `"{section} · {day}"`, for example `"Lunch · Today"` (day labels per §2.2) |
| Intro | `"Get a food list from ChatGPT, Claude or Gemini, then check it here."` |
| Step headings (screen readers) | Visually hidden prefix `"Step {i} of {total}: "` before each step heading |
| Bottom of the steps | `"Rather type it?"` + button `"Describe instead"` (opens Multi-Add) |

### 5.3 Privacy notice (first use on each device)
> Title: `"Before you send a photo"`
> Body (three short paragraphs):
> `"Your photo goes to the AI app you choose, under that app's privacy terms."`
> `"Castiron removes location and camera details first, and never uploads or keeps your photo."`
> `"Calories and nutrients come from Castiron's food database, not from the AI."`
> Actions: `"Continue"` (primary) · `"Not now"`

### 5.4 Photo step
| Where | Copy |
|---|---|
| Step heading | `"Photo"` |
| Button, no photo yet | `"Choose photo"` |
| Button while working (also announced) | `"Preparing photo…"` |
| Status when ready | `"Photo ready. Location data removed."` |
| Thumbnail alt text | `"Your meal photo"` |
| Buttons with a photo | `"Change photo"` · `"Remove"` |
| Status after Remove | `"Photo removed."` |
| Photo can't be opened | `"Castiron couldn't open this photo. Choose a JPEG or PNG, or describe the meal instead."` |
| Buttons after that error | `"Choose another"` (the photo button) · `"Describe instead"` |

### 5.5 Ask step
Share flow (iPhone):

| Where | Copy |
|---|---|
| Step heading | `"Ask your AI"` |
| Primary button | `"Copy prompt & share photo"` |
| Other buttons | `"Copy prompt"` · `"Save photo"` |
| Hint | `"Pick ChatGPT, Claude or Gemini, then paste the prompt there. If your AI app isn't listed, tap Save Image, then attach the photo in the app."` |
| Links | `"Open:"` `"ChatGPT"` `"Claude"` `"Gemini"`; each link's accessible name adds `", opens in a new tab"` |
| Prompt disclosure | `"See the prompt"` (shows the §5.1 text, read-only and selectable) |
| Instead of the photo buttons, before a photo | `"Choose a photo first."` |

Copy-photo flow (desktop):

| Where | Copy |
|---|---|
| Step 2 heading | `"Copy the photo"` |
| Step 2 button and text | `"Copy photo"` · `"Paste it into a new chat:"` followed by the three links |
| Step 2 other buttons | `"Save photo"` · `"Share photo"` (only when sharing files works) |
| Step 3 heading | `"Copy the prompt"` |
| Step 3 button and text | `"Copy prompt"` · `"Paste it with the photo, then send."` · `"See the prompt"` |

Basic flow (no file sharing and no image copy): step heading `"Ask your AI"`, buttons `"Copy prompt"` ·
`"Save photo"`, the links and `"See the prompt"`, with the hint
`"Save the photo and attach it to a new chat in your AI app. Then copy the prompt and paste it there."`

Statuses and failures (all flows):

| When | Copy |
|---|---|
| Prompt copied (status, 4 s) | `"Prompt copied."` |
| Photo copied (status, 4 s) | `"Photo copied."` |
| Prompt copy failed | `"Couldn't copy the prompt. Try again, or copy it from See the prompt."` |
| Photo copy failed | `"Couldn't copy the photo. Save it instead, then attach it in the chat."` |
| Share sheet failed (not closed by the user) | `"Couldn't open the share sheet. Save the photo instead, then attach it in your AI app."` |
| Share sheet closed by the user | *(nothing)* |
| Save photo | *(nothing; the browser shows its own download prompt; file name `castiron-meal.jpg`)* |

### 5.6 Paste step
| Where | Copy |
|---|---|
| Step heading | `"Paste the answer"` |
| Text box label | `"Your AI's answer"` |
| Help text under the box | `"Paste the whole answer or just the list."` |
| Buttons | `"Paste"` · `"Find foods"` (at ≥ 1024 px a `<kbd>` hint shows `⌘ Enter` on Apple devices, `Ctrl Enter` elsewhere) |
| Paste blocked, touch screen | `"Touch and hold in the box, then tap Paste."` |
| Paste blocked, otherwise | `"Click in the box and press Ctrl+V (⌘V on a Mac)."` |
| Clipboard empty | `"Your clipboard is empty. Copy the answer in your AI app first."` |

Answer problems (`FieldError` under the box; the keys are `extractAssistantFoodLines` errors, see
`docs/task-specs/B5c.md`):

| Key | Copy |
|---|---|
| `empty` | `"There's no answer to read yet. Paste your AI's answer into the box."` |
| `tooLong` (over 10,000 characters) | `"That answer is over 10,000 characters. Copy just the food list and paste it again."` |
| `noFoods` | `"No foods with grams or ml found in this answer. Ask your AI to answer in the format from the prompt, or describe the meal instead."` + `"Describe instead"` |
| `tooManyItems` (over 50 foods) | `"That answer lists more than 50 foods. Paste up to 50 at a time."` |

### 5.7 Review
| Where | Copy |
|---|---|
| Heading | `"Check the foods ({n})"` |
| Banner (every mode, including Numbers-light) | `"AI photo estimates are often off by about a third. Check the grams before you add them."` |
| Chip on every row | `"AI estimate"` (also part of the row's accessible name: `"…, AI estimate"`) |
| Unmatched row (B5a's copy, unchanged) | `"No match found for '{query}'"` · `"Search again"` · `"Create food"` |
| Skipped lines | `"Skipped 1 line."` / `"Skipped {n} lines."` |
| Skipped lines disclosure | `"Show skipped lines"` / `"Hide skipped lines"` |
| Reason next to each skipped line | `"No grams or ml"` · `"Couldn't read this line"` |
| Save button | `"Add all ({n})"` |
| Group label stored on the saved entries | `"AI estimate"` |
| After saving | B5a's Multi-Add Undo toast, unchanged |

Numbers-light mode (§3.3) changes no string on this page: the review hides energy values as Multi-Add does, and the
banner and chips are about grams, so they stay.

---

## 6. Gyms & equipment (PG-8)

Copy for gym profiles and equipment fit: [`screens/train.md`](./screens/train.md) "Gyms and equipment fit (PG-8)",
[`screens/onboarding.md`](./screens/onboarding.md) step 5 and
[`screens/account-settings-data.md`](./screens/account-settings-data.md) section `equipment`. The strings follow §1:
sentence case, no exclamation marks, plain words. `{gym}` is a gym's name, `{program}` a program's name, and
`{exercise}`, `{from}` and `{to}` are exercise names, all inserted as plain text; `{exercises}` is a list of exercise
names joined with `", "`; `{n}` and `{m}` are counts formatted with `lib/format.ts`. Task specs write the same
placeholders as `<gym>`, `<program>` and `<n>`. B6a (Settings, the swap sheet, the chip and the gym switcher) and
B6b-1 (templates, onboarding and adapting) use these strings verbatim.

### 6.1 Gym profiles
| Where | Copy |
|---|---|
| Settings section title | `"Gyms & equipment"` |
| Default gym name (new users) | `"Gym"` |
| Preset names (also the name of a gym added from a preset) | `"Full gym"` · `"Home gym"` · `"Dumbbells & bench"` · `"Bodyweight"` |
| Badge on the active gym | `"Active"` |
| Buttons | `"Add gym"` · `"Set as active"` · `"Delete gym"` · `"Start from a preset"` |
| Name field label | `"Gym name"` |
| Empty name | `"Enter a name for this gym."` |
| `Add gym` with 5 gyms (disabled) | `"You can keep up to 5 gyms."` |
| `Delete gym` on the last gym (disabled) | `"You need at least one gym."` |
| Note under the equipment checklist | `"Bodyweight exercises always count."` |
| After deleting | `"Deleted {gym}"` + `"Undo"` |
| Onboarding disclosure (step 5) | `"Customize equipment"` |

### 6.2 Equipment labels and "Needs …" lines
| Item | Checklist label | In a "Needs …" line |
|---|---|---|
| `barbell` | `"Barbell"` | `"a barbell"` |
| `ezBar` | `"EZ bar"` | `"an EZ bar"` |
| `dumbbell` | `"Dumbbells"` | `"dumbbells"` |
| `kettlebell` | `"Kettlebells"` | `"a kettlebell"` |
| `cable` | `"Cable"` | `"a cable machine"` |
| `machine` | `"Machines"` | `"a machine"` |
| `smith` | `"Smith machine"` | `"a Smith machine"` |
| `band` | `"Bands"` | `"a band"` |
| `other` | `"Other equipment"` | `"other equipment"` |
| `rack` | `"Rack"` | `"a rack"` |
| `bench` | `"Bench"` | `"a bench"` |
| `pullUpBar` | `"Pull-up bar"` | `"a pull-up bar"` |
| `dipBars` | `"Dip bars"` | `"dip bars"` |

A "Needs …" line is `"Needs "` followed by the items `missingFor` returns, in this table's order, joined with `", "`
and a final `" and "` (no serial comma, no full stop): `"Needs a bench"`, `"Needs a barbell and a rack"`,
`"Needs a barbell, a rack and a bench"`. Bodyweight never appears, because bodyweight exercises fit every gym.

### 6.3 Training
| Where | Copy |
|---|---|
| Gym switcher (2 or more gyms) | `"Training at: {gym}"` |
| Filter chip | `"Fits {gym}"` |
| Swap sheet heading | `"Suggested for {gym}"` |
| Swap sheet button | `"Show all equipment"` |
| Reason labels | `"Closest match"` (from the exercise's substitution chain) · `"Same movement"` (same movement pattern) · `"Same main muscles"` (shares a main muscle) |
| Swap sheet with no suggestions | `"Nothing at {gym} is close to {exercise}. Search below, or show all equipment."` |
| Start sheet title | `"{n} exercises don't fit {gym}"` / `"1 exercise doesn't fit {gym}"` |
| Start sheet buttons | `"Adapt for {gym}"` (primary) · `"Start as planned"` |
| Start sheet helper | `"Swaps in the closest exercises for this workout only. Your routine stays the same."` |
| Program notice | `"{n} exercises in {program} don't fit {gym}."` / `"1 exercise in {program} doesn't fit {gym}."` |
| Program notice actions | `"Adapt program"` · `"Not now"` · `"See changes"` |
| Program notice with 2 or more gyms | `"This changes {program} at every gym. To adapt one workout only, start it and choose Adapt for {gym}."` |
| After `Adapt program` | `"Adapted {program} for {gym}: {n} swaps"` / `"Adapted {program} for {gym}: 1 swap"` + `"Undo"` |
| A swap under `See changes` | `"{from} → {to} · {reason}"`, with a reason label from this table |

### 6.4 Programs and onboarding
| Where | Copy |
|---|---|
| Fit line, nothing changes | `"Fits {gym}"` |
| Fit line with swaps | `"{n} swaps for {gym}"` / `"1 swap for {gym}"` |
| Added when exercises are left out | `" · {m} left out"`, for example `"6 swaps for Bodyweight · 2 left out"` |
| Fit line when exercises are left out but nothing is swapped | `"{m} left out for {gym}"` |
| Disabled template (too few exercises fit) | `"Not enough exercises for {gym}"` |
| Disabled 5/3/1 or GZCLP | The §6.2 "Needs …" line, for example `"Needs a barbell and a rack"` |
| A swap in a template preview | `"{from} → {to}"` |
| Left-out list | `"Left out — nothing similar fits {gym}: {exercises}"` |

## 7. Today (TD-1)

### 7.1 Customize sheet
| Where | Copy |
|---|---|
| Sheet title | `"Customize Today"` |
| Sheet description | `"Choose which cards appear on this device and set their order."` |
| Notice row (cards with `order` below 20), under its show/hide switch | `"Appears at the top when needed"` |
| Move buttons (accessible names; notice rows have none) | `"Move {card} up"` · `"Move {card} down"` |
| Footer | `"Reset default"` · `"Done"` |
| No cards contributed yet | `"No summary cards are available to customize yet."` |

---

## 8. Food diary & add food (B5a)

| Where | Copy |
|---|---|
| Micronutrients button and day menu item (NU-7, `/food/$day`) | `"Micronutrients"` *(not `"Micros"`)* |
| Bulk save as meal, nothing selected (`empty`) | `"Select at least one food to save as a meal."` |
| Saved-meal item limit (`tooMany`, over 30 items — NU-8 & FD-7) | `"A saved meal holds up to 30 items."` |
| Saved-meal sync size limit (`tooLarge`, over 40 KB — NU-8 & FD-7) | `"This saved meal is over the 40 KB sync limit. Split it into two smaller meals."` |
| Multi-Add unit mismatch (FD-8, `/food/$day/add`) | `"This food can't be measured that way. Try grams or servings, for example 1 serving."` |
