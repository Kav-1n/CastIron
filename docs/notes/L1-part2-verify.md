# L1 Part 2 Verification — README and User Guide (`L1-V2`)

- **Branch verified:** `Kav1n/l1-part2` at `ed4f342fc4e3384c25dcd113791ce760173ef841` (built on `40e5c47`)
- **Verification branch:** `Kav1n/l1-part2-verify`
- **Fix commit:** `dd4bbb11dbe5afbe4447c28e80c1ebda46865be8` (`docs(guide): fix factual errors, UI labels, and formatting`)
- **Verdict:** **PASS WITH FIXES**

## Summary counts

| Metric | Count | Notes |
| --- | ---: | --- |
| User-facing pages verified | 15 | `README.md` + 14 files in `docs/guide/` |
| Distinct factual claims checked | 186 | Screens, labels, defaults, limits, scripts/ports, privacy/CSP, licences |
| Wrong / inaccurate claims found | 24 | Grouped into 18 actionable findings (5 major, 13 minor); 0 blocking |
| Findings fixed directly | 18 | All 5 major + 13 minor fixed in `dd4bbb1` across 10 `docs/guide/` files |
| Nits left unedited | 3 | Recorded below for awareness |
| Relative links & anchors broken | 0 | Checked across all 15 files before and after fixes |
| Screenshots & `alt` text verified | 6 / 6 | All files exist in `docs/design/screenshots/`; `alt` matches `Q3-capture.md:332-341` |
| External URLs checked | 4 / 4 | All HTTP 200 via `curl -sIL` on 2026-12-08 (no gate or CAPTCHA) |
| `L1.md` doc/code mismatches checked | 12 | 10 confirmed, 1 misstated (#5), 1 refuted (#10) |
| `L1.md` open questions answered | 8 | All 8 answered with evidence and decision owner |

`README.md` had zero factual errors: screenshots, `alt` text, Node/npm versions, dev/CI commands, ports (`5173`, `8787`, `E2E_PORT` hash range `4310–4809`), Playwright projects (`desktop-chromium`, `desktop-webkit`, `iphone-webkit`), repo layout, licence (AGPL-3.0-only, USDA CC0, Open Food Facts ODbL), Android out-of-scope note, and K5 real-iPhone caveats all match shipped code.

## Findings

Line numbers in the **Doc (`ed4f342`)** column refer to the pre-fix state at `ed4f342`.

### Blocking

None.

### Major (5 — all fixed in `dd4bbb1`)

1. **Wrong UPC barcode shard digits (3 files).**
   - **Doc (`ed4f342`):** `docs/guide/logging-food.md:47` ("first digits of the barcode"), `docs/guide/privacy.md:11` ("first 3 digits of a barcode"), `docs/guide/data-sources.md:34` ("first digits of a barcode").
   - **Code:** `packages/core/src/nutrition/gtin.ts:154-161` — `shardKey(gtin14)` returns `gtin14.slice(10, 13)`, the **three digits immediately before the check digit** (not the first digits; this matters for privacy too because the prefix is the GS1 manufacturer prefix while the tail digits mix products across manufacturers).
   - **Status:** Fixed in `dd4bbb1` across all 3 files.

2. **Broken blockquote formatting in MIT muscle-map attribution.**
   - **Doc (`ed4f342`):** `docs/guide/data-sources.md:76-78` — stray `>` at the end of line 76 (`ELABBASSI Hicham >`) and mid-line 78 (`upper-back > and gluteal`), with missing leading `>` on lines 77–78, breaking the required MIT attribution quote (`docs/DATA_LICENSES.md:109,182`).
   - **Status:** Fixed in `dd4bbb1`.

3. **Wrong default water presets.**
   - **Doc (`ed4f342`):** `docs/guide/logging-food.md:120` ("250 ml and 500 ml with metric units").
   - **Code:** `packages/core/src/schema/defaults.ts:71` (`waterPresets: [{ value: 250, unit: 'ml' }]`) and `apps/web/src/features/nutrition/diary/WaterPanel.tsx:111`. Onboarding (`apps/web/src/features/onboarding/finish.ts`) does not add a 500 ml preset. Only `250 ml` ships by default (`250 ml, 500 ml` came from `docs/design/screens/account-settings-data.md:24`).
   - **Status:** Fixed in `dd4bbb1`.

4. **Under-18 target behaviour misstated.**
   - **Doc (`ed4f342`):** `docs/guide/targets-and-check-in.md:44` ("Lose and Gain goals and rate controls are turned off. Maintenance and tracking still work.").
   - **Code:** `packages/core/src/nutrition/goals.ts:50`, `packages/core/src/nutrition/checkin.ts:188,457,495`, `apps/web/src/features/targets/TargetsEditor.tsx:102` (`if (under18 || draft.mode === 'off') return { ...draft, mode: 'off', goal: 'track' }`), `apps/web/src/features/onboarding/finish.ts:72-74`, and `apps/web/src/features/targets/checkin/copy.ts:41` ("Targets are turned off for people under 18."). Shipped code turns off **all** calorie/weight targets for users under 18; workout and food tracking work without calorie targets or deficits.
   - **Status:** Fixed in `dd4bbb1`.

5. **Plate-math inventory attributed to individual gym profiles instead of shared equipment settings.**
   - **Doc (`ed4f342`):** `docs/guide/training.md:118-119` ("A profile also holds your bars, plates, collars and dumbbell sizes for plate math.").
   - **Code:** `packages/core/src/schema/defaults.ts:83-112` and `apps/web/src/features/training/settings/EquipmentSettingsSection.tsx:8` ("Plate math below gyms (shared across gyms in v1): bars, plates + pairs, collars, dumbbells."). Bars, plates, collars, and dumbbells live once in `settings.equipment`, shared across all gym profiles.
   - **Status:** Fixed in `dd4bbb1`.

### Minor (13 — all fixed in `dd4bbb1`)

6. **Today "Log food" destination.**
   - **Doc (`ed4f342`):** `docs/guide/today.md:12` ("opens the food search").
   - **Code:** `apps/web/src/features/nutrition/index.ts:31` and `apps/web/src/features/nutrition/today/NutritionCard.tsx:80` navigate to `/food/${todayDay()}/add?tab=recent` (opens Add Food on the **Recent** tab, where Search is one tap away).
   - **Status:** Fixed in `dd4bbb1`.

7. **Today "Start workout" quick action label does not change to "Resume workout".**
   - **Doc (`ed4f342`):** `docs/guide/today.md:16` ("While one is active, the button says Resume workout.").
   - **Code:** `apps/web/src/features/training/index.ts:43` registers a static `label: 'Start workout'`, rendered verbatim by `apps/web/src/features/today/TodayPage.tsx:360`. Tapping it resumes the active workout (`startOrResumeScheduledWorkout`), while **Today's workout** card (`apps/web/src/features/training/today/TrainingTodayCard.tsx:128`) switches to `Resume workout`.
   - **Status:** Fixed in `dd4bbb1`.

8. **Today's workout card button labels (`Skip today` vs `Skip day`, `Start <routine>`, empty state).**
   - **Doc (`ed4f342`):** `docs/guide/today.md:23-24` ("Start workout and Skip today. If nothing is scheduled, it invites you to choose a program or start an empty workout.").
   - **Code:** `apps/web/src/features/training/today/TrainingTodayCard.tsx:232,243,308,324` and `apps/web/src/features/training/progression/copy.ts:281` render **`Start <routine>`** and **`Skip day`** (not `Skip today`), and when nothing is scheduled show `"Ready to train. Start an empty workout whenever you're set."` with **`Start empty workout`** (or the last completed session summary).
   - **Status:** Fixed in `dd4bbb1`.

9. **Install card title typo ("the Home Screen" vs "your Home Screen") in 2 files.**
   - **Doc (`ed4f342`):** `docs/guide/today.md:30` and `docs/guide/getting-started.md:20` ("Add Castiron to the Home Screen").
   - **Code:** `apps/web/src/features/settings/today/InstallTodayCard.tsx:40` renders `title="Add Castiron to your Home Screen"`.
   - **Status:** Fixed in `dd4bbb1`.

10. **Spec-only empty-state quote on Today Nutrition card.**
    - **Doc (`ed4f342`):** `docs/guide/today.md:35` (`"Log your first meal to start tracking today"`).
    - **Code:** That string appears only in `docs/design/screens/today.md:110` and nowhere in `apps/web/src/`. `apps/web/src/features/nutrition/today/NutritionCard.tsx:74` renders `"Nothing logged yet today."`.
    - **Status:** Fixed in `dd4bbb1`.

11. **CSP statement contradicts shipped `connect-src`.**
    - **Doc (`ed4f342`):** `docs/guide/privacy.md:60` ("It never adds a third-party site to its content security policy.").
    - **Code:** `apps/web/public/_headers:5` and `apps/server/src/security-headers.ts:15` allow `connect-src 'self' https://world.openfoodfacts.org https://search.openfoodfacts.org` for optional Open Food Facts lookups (while blocking all third-party scripts, styles, fonts, images, workers, and frames).
    - **Status:** Fixed in `dd4bbb1`.

12. **Wrong navigation path to Data sources & licences (and shortened More item label).**
    - **Doc (`ed4f342`):** `docs/guide/data-sources.md:6` ("Settings, then About, then Data sources & licences") and `docs/guide/getting-started.md:92` (`About`).
    - **Code:** `apps/web/src/app/MoreHub.tsx:117` puts **About & Licences** directly under **More → App** (`StorageSettingsSection.tsx:232` also links `/about` from Settings → Storage & App, not top-level Settings).
    - **Status:** Fixed in `dd4bbb1`.

13. **Omitted Diagnostics action (`Measure key derivation`).**
    - **Doc (`ed4f342`):** `docs/guide/troubleshooting.md:62-70` listed 6 Diagnostics buttons, omitting **Measure key derivation**.
    - **Code:** `apps/web/src/features/settings/diagnostics/DiagnosticsPage.tsx:561` ships **Measure key derivation** (times Argon2id on the device; used by `docs/deploy-cloudflare.md` §9).
    - **Status:** Fixed in `dd4bbb1`.

14. **Training-day shift default state.**
    - **Doc (`ed4f342`):** `docs/guide/targets-and-check-in.md:31` ("The default shift is 10%, and you can change it or turn it off." — implies on by default).
    - **Code:** `packages/core/src/schema/defaults.ts:127` (`trainingDayShift: { enabled: false, pct: 10 }`) — off by default, 10% when enabled.
    - **Status:** Fixed in `dd4bbb1`.

15. **Shipped exercise library count ("about 880" vs 903).**
    - **Doc (`ed4f342`):** `docs/guide/training.md:111` ("about 880 exercises").
    - **Code:** `tools/data/reports/exercises.json` reports `outputCount: 903` (880 upstream from `free-exercise-db` + 23 Castiron additions).
    - **Status:** Fixed in `dd4bbb1`.

16. **Exercise `•••` menu labels shortened.**
    - **Doc (`ed4f342`):** `docs/guide/training.md:42-48` (`Reorder`, `Replace`, `Remove`).
    - **Code:** `apps/web/src/features/training/logger/ExerciseSlotCard.tsx:863-885` renders `Move up`, `Move down`, `Replace exercise`, `Group into superset`, `Rest timer duration`, `Add note`, `Flag pain / discomfort`, `Remove exercise`.
    - **Status:** Fixed in `dd4bbb1`.

17. **Equation sex UI label (`Neither` vs `Prefer not to say`) & micronutrients count clarification & Sessions label.**
    - **Doc (`ed4f342`):** `docs/guide/getting-started.md:51` and `docs/guide/targets-and-check-in.md:40` wrote `Neither` (the internal enum value) instead of the UI radio label `Prefer not to say` (`apps/web/src/features/targets/fields/ProfileFields.tsx:44-45`); `docs/guide/logging-food.md:132` said "shows 11 nutrients" without noting it is 11 by default out of 22 selectable (`packages/core/src/schema/defaults.ts:58-70`, `apps/web/src/features/nutrition/diary/micros.ts:11-34`); `docs/guide/account-and-sync.md:103` wrote `Sessions` instead of `Active sessions & devices` (`apps/web/src/features/account/AccountPage.tsx:217`, `ManageFlows.tsx:358`).
    - **Status:** Fixed in `dd4bbb1`.

18. **JSON import size limit stated only as characters, omitting the UI byte and record caps.**
    - **Doc (`ed4f342`):** `docs/guide/offline-and-data.md:58` ("over 100 million characters").
    - **Code:** `apps/web/src/features/settings/data/jsonImportPreview.ts:10-12` enforces `JSON_IMPORT_MAX_FILE_BYTES = 100 * 1024 * 1024` (100 MB) and `JSON_IMPORT_MAX_RECORDS = 250_000` before `apps/web/src/db/transfer.ts:123` (`IMPORT_MAX_CHARS = 100_000_000`) runs.
    - **Status:** Fixed in `dd4bbb1`.

### Nits (3 — left unedited)

1. **`docs/guide/progress-and-body.md:50-51` vs `apps/web/src/features/progress/copy.ts:182`:** The guide says RTS RPE / Epley works "for sets of up to 12 reps", which accurately matches `packages/core/src/training/e1rm.ts:3,56,79` (`E1RM_RULE.maxReps = 12`, with RTS valid while `reps + 10 - rpe <= 15.5`). The in-app help text (`progress/copy.ts:182`) simplifies this to "1–10 reps at RIR". No guide change needed.
2. **`docs/guide/account-and-sync.md:98` & `troubleshooting.md:12` (`50 MB` vs `50 MiB`):** The server config (`apps/server/src/config.ts:148`) sets `QUOTA_BYTES = 52_428_800` (50 MiB), and the shipped UI (`apps/web/src/features/account/errors.ts:52`, `AccountPage.tsx:23`) displays this as `50 MB`. Keeping `50 MB` in the guide matches the app UI.
3. **`docs/guide/getting-started.md:12` ("On iOS 26 the Add to Home Screen sheet has an Open as Web App switch"):** Unverifiable from this repo or Linux server; left untouched as a platform note.

## Verification of checks 1–4

- **Check 1 (Factual accuracy & no overclaims):** Verified all screens, labels, defaults, numeric caps, and safety rules across onboarding, Today, food diary/Multi-Add/Quick Add/Ask AI/barcode/library, targets/check-in/wellbeing, training/programs/gyms/progression/deloads/readiness/share card, progress/Strength Score/e1RM/volume/body/photos, account/sync/E2EE, offline/export/import, and diagnostics. Confirmed none of the unmerged Q3 fixes (Finish confirmation on incomplete planned sets, iPhone logger exercise history, routine editor layout) or unrun Q4 results are claimed as shipped, and K5/K4/K19 real-iPhone caveats are consistently stated.
- **Check 2 (Privacy, data, licences, health/safety):** Verified every dataset in `docs/DATA_LICENSES.md` appears accurately in `docs/guide/data-sources.md` with pinned USDA dates (`2026-10-29`, `2018-04`, `2024-10-31`), AGPL-3.0-only code licence, CC0 USDA, ODbL/DbCL Open Food Facts (never bundled, opt-in only, no product photos), The Unlicense `free-exercise-db`, CC BY 3.0 US EFF wordlist, MIT SecLists, SIL OFL 1.1 Figtree, MIT `react-native-body-highlighter`, and AGPL-3.0-only movement glyphs. Verified `WB6_DISCLAIMER` (`apps/web/src/features/targets/copy.ts:8-9`) and K6 helpline restraint ("Support resources" only, no unverified phone numbers printed in the guide).
- **Check 3 (Commands, scripts, ports, env vars, paths):** Verified against `package.json`, `.node-version` (`26.14.0`), `apps/web/vite.config.ts` (`5173`, `/api` → `8787`), `apps/server/scripts/dev-secrets.ts` (`apps/server/.dev.vars`, `--force`), `playwright.config.ts` (`E2E_PORT`, hash range `4310–4809`, 3 projects), `e2e/data-portability.spec.ts`, and all top-level directory paths.
- **Check 4 (Links, anchors, images, external URLs, hygiene):** Zero CR, zero TAB, zero TODO/TBD/lorem, zero prose lines > 120 chars, zero broken relative links or heading anchors before and after `dd4bbb1`. All 6 screenshots in `README.md` exist and match `Q3-capture.md:332-341`. All 4 external URLs returned HTTP 200 on 2026-12-08 (`https://fdc.nal.usda.gov/`, `https://fdc.nal.usda.gov/download-datasets` [301→200], `https://world.openfoodfacts.org/terms-of-use`, `https://creativecommons.org/licenses/by/3.0/us/`).

## Verification of the 12 doc/code mismatches (`docs/notes/L1.md:253-274`)

| # | `L1.md` mismatch summary | Verdict | Design doc side | Shipped code side | Which side is right |
| -: | --- | --- | --- | --- | --- |
| 1 | "Check for update" is in Diagnostics, not Settings | **Confirmed** | `docs/design/screens/account-settings-data.md:183` already puts it in Diagnostics (and Settings §Storage has no button), so only older prose/assumptions disagreed | `apps/web/src/features/settings/diagnostics/DiagnosticsPage.tsx:527` | **Code** (and Diagnostics spec); guide correctly points to Diagnostics |
| 2 | Day completeness pill `< 50%` of 28-day median; tooltip names Adaptive TDEE | **Confirmed (not a real code bug; wording choice)** | `docs/design/screens/food.md:82` ("Used by Adaptive TDEE…") | `packages/core/src/nutrition/completeness.ts:4` (`28`, `0.5`); `apps/web/src/features/nutrition/diary/CompletenessPill.tsx:19,26` matches spec verbatim | **Both match**; guide's plain-English phrasing is accurate |
| 3 | Onboarding units step has Metric/Imperial + kcal/kJ, not week start | **Confirmed** | `docs/design/screens/onboarding.md:97-98` (also omits week start) | `apps/web/src/features/onboarding/UnitsStep.tsx:46-57` (Metric/Imperial + kcal/kJ only; `weekStart` is in Settings) | **Code** (and `onboarding.md`) |
| 4 | Energy floor is a soft gate (`I understand…`), under-18 turns off Lose/Gain, pregnancy/lactation turns off deficits | **Confirmed, with nuance on under-18** | `docs/design/screens/progress.md:162` (matches soft gate) | `apps/web/src/features/targets/TargetsEditor.tsx:78,102`; `packages/core/src/nutrition/checkin.ts:188` (under-18 actually turns off **all** targets: `mode: 'off', goal: 'track'`, not just Lose/Gain) | **Code**; fixed in `docs/guide/targets-and-check-in.md:44` |
| 5 | Today's workout card says "Skip today" (spec); Train hub says "Skip day" | **Misstated** | `docs/design/screens/today.md:50` (phone wireframe: `Skip today`), `:87` (desktop wireframe: `Skip day`); `train.md:24` (`Skip day`), `:69` (`Skip today`) | `apps/web/src/features/training/today/TrainingTodayCard.tsx:243` AND `TrainHubProgramSections.tsx:256` **both** render `PROGRAM_COPY.skipDayLabel` = `'Skip day'` (`progression/copy.ts:281`) | **Code** (`Skip day` in both places); fixed `docs/guide/today.md:23` |
| 6 | Settings spec omits Appearance (System, Light, Dark) | **Confirmed** | `docs/design/screens/account-settings-data.md:20-36` omits Appearance | `apps/web/src/features/settings/copy.ts:21-25` ships Appearance (`System`, `Light`, `Dark`, device-local) | **Code** (matches PRD PL-9) |
| 7 | Spec says "Clear SW caches"; code says "Clear caches" | **Confirmed** | `docs/design/screens/account-settings-data.md:183` (`Clear SW caches`) | `apps/web/src/features/settings/diagnostics/DiagnosticsPage.tsx:573,838` (`Clear caches`) | **Code** (and `ARCHITECTURE.md`) |
| 8 | `KNOWN_ISSUES` K18 says app is dark only; PRD PL-9 and code have light and dark | **Confirmed** | `docs/KNOWN_ISSUES.md:22` ("the app is dark only since 2026-12-06") | `docs/PRD.md:314` (PL-9) and `apps/web/src/features/settings/copy.ts:21-25` ship Light and Dark | **Code & PRD**; K18 is stale (coordinator-owned) |
| 9 | Today quick-action labels in spec differ from shipped ones | **Confirmed** | `docs/design/screens/today.md:33-34,129` (`Scan`, `[+250 ml]`, `Weight`, switches to `Resume workout`) | `apps/web/src/features/nutrition/index.ts:27,35,43`, `training/index.ts:43`, `TodayPage.tsx:360` (`Log food`, `Quick add`, `+ Water`, `Scan barcode`, static `Start workout`, `Log weight`) | **Code**; fixed `docs/guide/today.md:16` where the guide had kept the spec's `Resume workout` claim |
| 10 | Today install card has "Not now" hiding it for 30 days; spec does not say so | **Refuted** | `docs/design/screens/today.md:132` **does** specify `"Not now" (hides the card for 30 days)` | `apps/web/src/features/settings/today/InstallTodayCard.tsx:69-72` (`dismissInstall(30)`, `Not now`) | **Both match** (not a mismatch) |
| 11 | Spec About text is "Castiron v1.0.0"; code renders `v{APP_VERSION}` (`0.1.0`) | **Confirmed** | `docs/design/screens/account-settings-data.md:164`, `today.md:170` (`v1.0.0`) | `apps/web/src/features/settings/about/AboutPage.tsx:35`, `buildInfo.ts:7`, `package.json:3` (`0.1.0`) | **Code** (`v{APP_VERSION}`); guide rightly omits a hardcoded version |
| 12 | Spec shows `"Today · Sun, 6 Dec"`; screenshot and code show `"Sun, Dec 6"` | **Confirmed** | `docs/design/screens/today.md:28`, `food.md:23` (`Sun, 6 Dec`) | `apps/web/src/lib/dates.ts:130,134-144` uses `Intl.DateTimeFormat(locale, …)` (`"Today · Sun, Dec 6"` in `en-US`, locale-dependent) | **Code** (locale-formatted, not hardcoded UK order) |

## Answers to the 8 open questions (`docs/notes/L1.md:280-290`)

| # | Open question | Proposed answer | Evidence | Who decides |
| -: | --- | --- | --- | --- |
| 1 | Is "Safari 18.4 or later, File, Add to Dock" the right desktop Safari wording? | Keep as written. macOS Safari's menu path is **File → Add to Dock…** (since macOS Sonoma / Safari 17+) and Castiron's minimum Safari version is 18.4+. | `docs/PRD.md:59-60` ("Safari 18.4+ on macOS (installable via 'Add to Dock')") | **Owner / PRD** (matches PRD §4) |
| 2 | K18 text is outdated (dark only vs light and dark). Who updates it? | The coordinator updates `docs/KNOWN_ISSUES.md` (and notes whether light-theme ΔE76 contrast needs a quick re-check or can be retired with K18). | `AGENTS.md` (coordinator owns `KNOWN_ISSUES.md` edits); `apps/web/src/features/settings/copy.ts:21-25` ships Light & Dark | **Coordinator** (with owner sign-off if light-theme colour-vision audit is re-run) |
| 3 | Should the spec's About text drop the literal `"v1.0.0"`? | Yes — replace with `Castiron v{APP_VERSION}` in `docs/design/screens/account-settings-data.md:164` and `today.md:170` so design specs stop drifting from `package.json`. | `apps/web/src/features/settings/about/AboutPage.tsx:35`, `package.json:3` (`0.1.0`) | **Design docs / Coordinator** |
| 4 | Should the Settings spec gain an Appearance section? | Yes — add `Appearance` (`System`, `Light`, `Dark`, device-local) to `docs/design/screens/account-settings-data.md` so the spec matches PRD PL-9 and shipped Settings. | `docs/PRD.md:314`, `apps/web/src/features/settings/copy.ts:21-25` | **Design docs / Coordinator** |
| 5 | iPhone behaviour for install, Argon2id, camera, wake lock, haptics, Web Share with files, Ask your AI pending K5. | Keep every K5 caveat in the guide until the owner runs the real-iPhone checklist (`K5`) on a real device and removes them in a post-K5 docs pass. | `docs/KNOWN_ISSUES.md` (K5), `docs/PRD.md:386-387` | **Owner** (real-iPhone testing) |
| 6 | What are the production origin and host-specific details? | Keep the placeholder `https://castiron.<account>.workers.dev` in generic docs until the owner picks a production hostname (or custom domain) at deploy time. | `docs/PRD.md:414` (`castiron.<his-account>.workers.dev`) | **Owner** |
| 7 | Helpline list pending K6; keep "Support resources" only in the guide? | Yes — keep "Support resources" in the guide without hardcoding phone numbers or regional lists. The app currently ships 4 organisation links (`ANAD`, `Beat`, `Butterfly`, `NEDIC`, retrieved `2026-12-06`) that still need pre-release verification (`K6`). | `apps/web/src/features/targets/wellbeing/resources.ts:4-34`, `docs/KNOWN_ISSUES.md` (K6) | **Owner** (pre-release K6 verification) |
| 8 | Is the 50 MB soft sync storage limit the same on every host, or per host? | **Per host**, defaulting to `52,428,800` bytes (50 MiB, displayed as `50 MB` in the UI) via `QUOTA_BYTES` env var. `docs/guide/account-and-sync.md:98-99` already states this accurately ("default soft limit is 50 MB … and the person who runs the server can change it"). | `apps/server/src/config.ts:148` (`int(env, 'QUOTA_BYTES', 52_428_800, 0, problems)`), `apps/web/src/features/account/errors.ts:52` | **Code** (already configurable per host; host operator decides value) |

## What could not be checked

- **Live app runtime:** This worktree has no `node_modules` installed and ran static code/data inspection only (no Playwright or dev server run).
- **Real iPhone hardware (K5, K4, K19):** Safari 7-day site-data eviction exemption for Home Screen apps, iOS 26 "Open as Web App" switch wording, Argon2id wall-clock duration on iPhone, barcode camera autofocus, Screen Wake Lock, haptics, Web Share API with PNG/photo files, iOS canvas EXIF stripping in Ask your AI, Open Food Facts lookups on iOS Safari, and iOS dictation punctuation in Multi-Add.
- **Desktop browser install chrome:** Live Chrome/Edge address-bar install button and macOS Safari 18.4 "File → Add to Dock" UI.
- **Live deployments:** Hosted Cloudflare Workers / self-hosted Caddy instances.
