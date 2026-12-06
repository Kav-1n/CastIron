# MyFitnessPal — Deep-Dive Research (R2)

_Research date: 2026-12-06. Scope: MyFitnessPal (MFP) iOS app & desktop web (`myfitnesspal.com`) as of late 2026._

## Executive summary

- **Market position & monetization:** Founded in 2005 and owned by private equity firm Francisco Partners since late 2020 (reportedly exploring a >$1B sale in 2026), MFP remains the default calorie tracker by brand recognition and database scale (~14M–20M+ entries). Aggressive paywalling—locking barcode scanning behind $19.99/mo ($79.99/yr) Premium on October 1, 2022, and adding $24.99/mo ($99.99/yr) Premium+ for Meal Planner (2024 Intent acquisition)—has driven heavy user churn toward Cronometer and Lose It!.
- **2026 AI push:** MFP acquired viral AI photo-logging app **Cal AI** in March 2026 to modernize capture alongside Premium Meal Scan and Voice Logging.
- **Strengths to steal:** Fast repeat logging (Recents/Frequents, Multi-Add, Copy Yesterday's Meal, Quick Add, URL Recipe Importer), an unmistakable daily equation (`Goal − Food + Exercise = Remaining`), flexible diary slots, and broad Apple Health/wearable links.
- **Core weaknesses we can beat immediately:**
  1. **Polluted database:** Crowdsourced duplicates, missing gram units, and blank micronutrients; peer-reviewed studies confirm under-reporting and poor sodium/cholesterol accuracy.
  2. **Broken strength & exercise-calorie UX:** Strength logs 0 kcal with no progression tooling, while cardio/wearable "eat back calories" defaults confuse users (and disabling it is Premium).
  3. **Desktop neglect:** `myfitnesspal.com` lacks parity with iOS (no Meal Scan, Voice Log, IF, Meal Planner, or modern UI).
  4. **Privacy baggage:** 150M-account 2018 breach (legacy SHA-1 hashes), heavy free-tier ads, App Store cross-app tracking, and an open EU GDPR complaint (`noyb` Case C069 with CNIL).
- **Product takeaway:** Free barcode scanning, provenance-badged USDA/Open Food Facts data, true iOS + desktop parity, integrated Caliber-grade strength training, and zero-ad local-first privacy directly neutralize MFP's top churn drivers.

---

## 1. Positioning & business model

**Audience & ownership:** MFP targets mainstream calorie and macro trackers—from weight-loss beginners (`r/loseit`, `r/CICO`) to experienced lifters and, increasingly in 2025–2026, GLP-1 users. Acquired by Under Armour in 2015 ($475M) and sold to **Francisco Partners** in late 2020 ($345M) ([Business of Apps](https://www.businessofapps.com/data/myfitnesspal-statistics/)), MFP expanded via M&A: acquiring meal-planning app **Intent** in 2024 ([Wikipedia](https://en.wikipedia.org/wiki/MyFitnessPal)), acquiring viral AI photo-logger **Cal AI** (>15M downloads, $30M–$40M+ ARR) in March 2026 ([TechCrunch](https://techcrunch.com/)), and reportedly working with JPMorgan in 2026 on a potential >$1B sale ([Economic Times](https://economictimes.indiatimes.com/)).

**Subscription tiers & pricing (US, late 2026; regional/web/promo pricing varies):**

| Tier | Monthly | Annual | Core entitlements & restrictions |
|---|---|---|---|
| **Free** | $0 | $0 | Food/weight/cardio/water logging, manual search, basic recipes & My Meals, Quick Add calories (no macros), macro % in **5% steps**, basic charts, web + iOS sync. **Heavy ads & upsells.** ([MyFitnessPal](https://www.myfitnesspal.com/)) |
| **Premium** | $19.99/mo | $79.99/yr (~$6.67/mo) | Ad-free; **Barcode Scanner**; **Meal Scan** & **Voice Log**; exact **gram** or 1% macro goals; day-of-week & per-meal goals; Quick Add macros; Net Carbs (US/CA); Food Timestamps; **Exercise Calorie Settings** (disable eat-back); Intermittent Fasting; CSV export; priority support. ([MyFitnessPal Premium](https://www.myfitnesspal.com/premium)) |
| **Premium+** | $24.99/mo | $99.99/yr (~$8.33/mo) | All Premium + **Meal Planner** (Intent): personalized weekly meal plans (macros, budget, prep time, allergies), 1,500+ recipes, one-tap logging, smart grocery lists with Instacart integration, household sharing. Mobile-only; US/UK/CA/IE/AU/NZ. ([MyFitnessPal](https://www.myfitnesspal.com/), [CNET](https://www.cnet.com/)) |

**Paywall history & barcode status:**
- **Oct 1, 2022:** Barcode scanning—free since MFP's early mobile years—moved behind **Premium** in the US (new users lost it Sept 2022) ([MyFitnessPal Support](https://support.myfitnesspal.com/)). Temporary regional exemptions (UK/Canada) spawned Reddit location-spoofing hacks, but by 2026 MFP has standardized the paywall globally and patched most workarounds, though periodic A/B tests still trigger reports on [r/Myfitnesspal](https://www.reddit.com/r/Myfitnesspal/).
- **Other paywalled utilities:** Exact gram macros (free is capped at 5% steps), Quick Add macros, turning off exercise-calorie additions, CSV export, and every newer capture feature (Meal Scan, Voice Log, IF, Meal Planner) require Premium/Premium+.
- **Ads:** Free tier displays third-party banners, inline native cards between diary sections, and frequent full-screen trial upsells.

---

## 2. Feature inventory

_Verified as of 2026-12-06 via [MyFitnessPal Support](https://support.myfitnesspal.com/) and [App Store](https://apps.apple.com/us/app/myfitnesspal-calorie-counter/id341232718)._

| Feature | Tier | How it works | Notes |
|---|---|---|---|
| **Food diary** | Free (timestamps: Premium) | 4 default slots (Breakfast, Lunch, Dinner, Snacks), customizable up to **6 slots** globally. Multi-Add, Recents, Frequents, Copy Yesterday / Copy From Date. | Meal names are global (cannot vary by day). Timestamps require Premium. |
| **Quick Add** | Split (Calories: Free; Macros: Premium) | Direct numeric entry into a meal without searching a food item. | Gating macros forces free users into dummy entries for known restaurant macros. |
| **Food database** | Free | Claims **14M–20M+** items mixing curated/brand entries and crowdsourced submissions. Verified items show a **green checkmark**. | Best brand/restaurant breadth, worst signal-to-noise (duplicates, stale labels, missing grams/micros). |
| **Barcode scan** | Premium | Camera scans UPC/EAN to resolve packaged item + serving selector. | Paywalled Oct 2022; #1 driver of 1-star reviews and churn. |
| **Meal Scan (AI photo)** | Premium | Camera photo identifies foods via CV and proposes editable matches. | Mobile-only (English); struggles on mixed dishes/oils. Likely absorbing **Cal AI** tech post-March 2026. |
| **Voice Logging** | Premium | Natural speech ("two eggs and buttered toast") parsed into multi-item suggestions. | Mobile-only; convenient capture, still needs manual portion edits. |
| **Recipes (create & URL import)** | Free | Manual ingredient builder or **Recipe Importer** ("Add from the Web" URL paste) parses ingredients and divides by servings. | URL import is popular, but auto-matching grabs noisy crowdsourced items; requires English iOS language; lacks native cooked-weight math. |
| **Saved meals ("My Meals")** | Free | Bundle recurring food combos for one-tap logging and copying. | Fast for repeat eaters; distinct from Recipes. |
| **Meal planning** | Premium+ | Intent-powered weekly planner synced to goals, allergies, budget, and Instacart grocery lists. | Mobile-only; English markets only; +$20/yr over Premium. |
| **Nutrient goals** | Split (Basic: Free; Granular: Premium) | Free: calorie budget + macro % in **5% steps**. Premium: **gram** targets, 1% steps, day-of-week goals, per-meal goals, **Net Carbs** (US/CA). | Tracks ~15 FDA-label nutrients; defaults to only **6 micronutrients** (Vit A, Vit C, Calcium, Iron, Potassium, Sodium)—far behind Cronometer (~84). |
| **Intermittent fasting** | Premium | Today-screen timer for **12:12, 14:10, 16:8** windows with manual edits and weekly history. | Phone-only (no iPad/web); does not alter calorie targets. |
| **Water tracking** | Free | Quick-increment water card (cups/oz/mL) with daily goal. | Fast and uncluttered. |
| **Exercise & calorie adjustment** | Free (disable eat-back: Premium) | **Cardio:** MET search auto-adds burn to daily food budget. **Strength:** sets/reps/weight—always logs **0 kcal**. Wearables trigger **Calorie Adjustments** (including optional Negative Adjustments). | Strength UI is barebones (no timers, RPE, progressive overload, or programs). Locking "don't eat back exercise calories" behind Premium is heavily criticized on `r/loseit`. |
| **Steps & wearables** | Free | ~35–50 partners: direct sync with **Apple Health**, **Garmin**, **Fitbit**, **Strava**, Withings; **Oura/Whoop** bridge via Apple Health. | Recurring user complaints about broken syncs, duplicate workouts, and double-counted step calories. |
| **Weight & measurements** | Free | Weigh-ins, progress photos, Neck/Waist/Hips + custom measurements, Apple Health scale sync. | No exponential moving average (EWMA) trend line—exposes users to daily water-weight noise. |
| **Progress charts & reports** | Split (Basic: Free; Insights: Premium) | Weight graph, Nutrition tab (Calories / Nutrients / Macros pie + 7-day average), Food Analysis ("highest in X" on Premium). | Dated visualizations; no adaptive TDEE or macro-vs-weight correlation. |
| **Community / social** | Free | Active web & app **Community Forums**, Friends list, Newsfeed, diary sharing. | Forums remain active as of 2026 despite periodic shutdown rumors, though deemphasized on mobile. |
| **Reminders & widgets** | Free | Meal/water/weight push reminders, iOS widgets, basic Apple Watch app. | Solid daily habit cue. |
| **Data export** | Premium (GDPR/CCPA archive: Free) | Premium emails zipped **CSV** exports of meal-level nutrition, exercise, and progress by date range. | Free users lack self-serve CSV export without a formal privacy request. |
| **Web / desktop & sync** | Free (limited parity) | `myfitnesspal.com` syncs core diary, search, recipes, weight, and forums with iOS. | **Major parity gap:** desktop lacks Meal Scan, Voice, IF, Meal Planner, GLP-1 modules, and modern UI. |

---

## 3. Key user flows, step by step

_Based on current iOS layout: `Today`/Diary hub, bottom tab bar with centered blue `+` FAB, top-right Profile icon replacing legacy `More` tab ([MyFitnessPal Support](https://support.myfitnesspal.com/), [UX Collective](https://uxdesign.cc/)). Tap counts exclude typing._

1. **Onboarding & goal setting (~60+ screens, 2–3+ min):** Sign up → ~40 branching personalization screens (goal, barriers, activity level, sex/DOB/height/weight, weekly rate) → dense **Privacy/Terms wall** injected right before plan reveal → calculated calorie target (UX teardowns note occasional goal/macro mismatch bugs) → **full-screen Premium paywall** (annual plan anchored, small `X` to dismiss). *Friction:* Survey fatigue and legal friction tank momentum right before the paywall, with zero "aha" logging moment first.
2. **Log food via search (4–6 taps + typing):** Tap **`+`** → **Log Food** (or **Add Food** under meal) → type query → sift through unverified duplicates to select a green-checkmark/accurate row → adjust **Servings & Unit** (grams frequently missing) → tap `✓`. *Friction:* Duplicate noise, inconsistent units, inline ads.
3. **Log food via barcode (3–4 taps; Premium only):** Tap **`+`** → **Scan Barcode** (free users hit immediate paywall) → point camera at UPC → confirm serving → tap `✓`. *Friction:* Fast for subscribers; dead end for free users; occasional stale UPC labels.
4. **Quick Add (4 taps + numbers):** Under meal slot tap **Add Food** → **Quick Add** → enter Calories (Free) + Macros (locked for Free) → tap `✓`. *Friction:* Paywalling macro fields breaks a basic utility.
5. **Copy yesterday's breakfast (2–3 taps):** Tap **`...`** on Breakfast header → **Copy Yesterday's Meal** (or **Copy From Date**) → swipe left to drop exceptions. *Friction:* Minimal—under 3 seconds; one of MFP's best flows.
6. **Create a recipe (Manual: 8+ taps; URL Import: 6–7 taps):** Tap **Profile** (top-right) → **My Meals, Recipes & Foods** → **Recipes** → **Create a Recipe** → **Add from the Web** (paste URL) or **Manual** → fix auto-matched ingredients → set name & servings → **Save & Log**. *Friction:* Buried behind Profile; URL matcher picks bad crowdsourced entries; no native "total cooked weight (g)" field (forcing the `servings = total grams` hack).
7. **Log exercise (4–5 taps):** Tap **`+`** → **Exercise** → **Cardio** (search → duration/kcal → `✓`) or **Strength** (search → Sets, Reps/Set, Weight/Set → `✓`, always **0 kcal**). *Friction:* Cannot vary weight/reps across sets in one entry; no previous-session reference, rest timer, or progression charts.
8. **Review daily nutrition (2–3 taps):** Top `Today` card shows Calories Remaining + compact macros. Tap card or Diary **Nutrition** button → switch between **Calories**, **Nutrients** (~15 rows), and **Macros** (pie + Day/Week view). *Friction:* Clear summary, though per-meal macro breakdowns and food-level insights require Premium.

---

## 4. UX & visual design analysis

- **Navigation & IA:** Moving to a card-based **Today** hub with a thumb-reachable blue **`+` button** reduced tap fatigue versus legacy MFP, and relocating `More` to the top-right **Profile** icon decluttered the bottom bar ([MyFitnessPal Support](https://support.myfitnesspal.com/)). Still, power tools (Recipes, Custom Goals, Integrations, Diary Settings) remain buried 3–4 taps deep.
- **Density & clutter:** Free-tier screens suffer severe visual noise—banner ads, native ad cards, Premium lock icons on secondary controls, and upsell banners compete with user data. Even paid tiers show feed bloat (Discover articles, video promos, Plans upsells) pushing core logs down.
- **Ads placement:** Persistent bottom banners, inline cards between meal sections, and occasional interstitial prompts interrupt rapid logging ([r/Myfitnesspal](https://www.reddit.com/r/Myfitnesspal/)).
- **Speed, reliability & parity:** Local scrolling is decent, but users repeatedly report update regressions: forced logouts every few days, false "no internet connectivity" errors, search lag, and wearable sync failures ([App Store](https://apps.apple.com/us/app/myfitnesspal-calorie-counter/id341232718), [Trustpilot](https://www.trustpilot.com/review/myfitnesspal.com)). Worse, **`myfitnesspal.com` desktop** feels abandoned—text-heavy, dated, and missing every 2023–2026 feature.

---

## 5. Strengths to emulate

1. **Effortless repeat logging (Recents, Frequents, Multi-Add, Copy Yesterday):** People eat repetitive meals; turning yesterday's breakfast into a 2-tap action is the #1 retention driver.
2. **Clear daily energy equation:** Large-format `Goal − Food = Remaining` plus compact macros answers the user's primary question in under one second.
3. **Thumb-first universal `+` capture hub:** Centralizing Food, Water, Weight, and Exercise under one persistent button minimizes navigation friction on iPhone.
4. **Saved Meals vs. Recipes split (+ URL import):** Separating quick combos ("My Meals") from multi-serving cooked dishes ("Recipes") mirrors real cooking habits.
5. **High-coverage branded search:** Returning an immediate result for mainstream grocery/restaurant items prevents logging abandonment—if backed by clean provenance.
6. **Ecosystem connectivity:** Apple Health and wearable syncing lowers manual effort for steps and weight.

---

## 6. Shortcomings & user complaints

Ranked by frequency and severity across [App Store reviews](https://apps.apple.com/us/app/myfitnesspal-calorie-counter/id341232718) (4.6–4.8★ aggregate, heavily polarized in recent critical reviews), [Trustpilot](https://www.trustpilot.com/review/myfitnesspal.com) (~4.3–4.5★ across 13k+ reviews, bimodal 5★ vs 1★), [r/loseit](https://www.reddit.com/r/loseit/), [r/Myfitnesspal](https://www.reddit.com/r/Myfitnesspal/), [r/CICO](https://www.reddit.com/r/CICO/), and press:

1. **Paywalling core utilities ("loyalty tax") — Critical:** Moving barcode scanning behind $79.99/yr Premium on Oct 1, 2022—plus gating gram macros, Quick Add macros, CSV export, and disabling exercise eat-back—is the #1 driver of 1-star reviews and churn to Cronometer/Lose It! ([r/Myfitnesspal](https://www.reddit.com/r/Myfitnesspal/), [Trustpilot](https://www.trustpilot.com/review/myfitnesspal.com)).
2. **Database inaccuracy, duplicates & micronutrient gaps — Critical:** Unvetted submissions create conflicting entries, missing gram units, and blank micronutrients; even green-checkmark entries drift on reformulation. Peer-reviewed evidence:
   - **Evenepoel et al. (2020, *JMIR*):** Against Belgium's Nubel reference, cleaned MFP data correlated strongly for energy/macros ($r = 0.90\text{–}0.96$) but poorly for **sodium ($\rho = 0.53$) and cholesterol ($\rho = 0.51$)** ([DOI: 10.2196/18237](https://doi.org/10.2196/18237), [PMC7641788](https://www.ncbi.nlm.nih.gov/pmc/articles/PMC7641788/)).
   - **Chen et al. (2019, *Nutrition*):** Naturalistic users omitted ~18% of items and underestimated intake by ~445 kcal/day (~1,863 kJ), citing portion and database-matching friction ([DOI: 10.1016/j.nut.2018.05.003](https://doi.org/10.1016/j.nut.2018.05.003)).
   - **Griffiths et al. (2018, *Public Health Nutrition*):** Underestimated energy (~4%), protein (~8%), and fat (~14%) vs. NDSR ([DOI: 10.1017/S1368980018000393](https://doi.org/10.1017/S1368980018000393)).
   - **Teixeira et al. (2018, *Nutrition & Dietetics*):** Confirmed systematic underestimation across energy and macros vs. paper reference tables.
3. **Intrusive ads & UI bloat — High:** Free users report slow, ad-cluttered screens and relentless upsell friction ([r/loseit](https://www.reddit.com/r/loseit/)).
4. **Privacy, breach history & ad-tech tracking — High:**
   - **2018 Breach:** In Feb 2018 (disclosed March 29, 2018 under Under Armour), **~150M accounts** were compromised (usernames, emails, hashed passwords); legacy accounts used weak **SHA-1** alongside newer **bcrypt** ([UpGuard](https://www.upguard.com/)).
   - **Ad-tech & App Store tracking:** MFP's [App Store privacy label](https://apps.apple.com/us/app/myfitnesspal-calorie-counter/id341232718) discloses **Identifiers** and **Usage Data** under *"Data Used to Track You"*, plus Health & Fitness linked to identity for advertising/analytics. Outside HIPAA, ad-SDK transmissions intersect with CCPA/CPRA behavioral "sharing."
   - **EU GDPR complaint (`noyb` Case C069):** Filed Sept 14, 2023 with France's **CNIL**, alleging MFP transmitted ad IDs, IP addresses, and device specs to trackers immediately on launch without valid consent; Case C069 remains pending while companion cases from the same batch drew multi-million-euro CNIL fines ([noyb.eu](https://noyb.eu/)).
5. **Broken exercise-calorie math & weak strength logging — High:** Overestimated cardio/wearable burns auto-inflate daily calories (sabotaging fat loss unless users pay to toggle it off), while strength tracking lacks per-set weights/reps, timers, routines, or overload analytics.
6. **Stability, sync glitches & billing friction — Medium-High:** Random logouts, offline-error loops, duplicate wearable workouts, and renewal/cancellation disputes ([Trustpilot](https://www.trustpilot.com/review/myfitnesspal.com), [App Store](https://apps.apple.com/us/app/myfitnesspal-calorie-counter/id341232718)).
7. **Desktop parity gap — Medium:** `myfitnesspal.com` lags years behind iOS, frustrating desktop planners.
8. **Static targets & noisy weight charts — Medium:** No adaptive TDEE from intake vs. trend weight; raw daily weigh-ins amplify water-weight swings.

---

## 7. Opportunities for our app

Actionable improvements aligned with our mission (**Caliber + MFP combined**, iOS + desktop, free/open-source, no paid APIs):

1. **Free, instant client-side barcode scanning:** Browser/PWA camera scanning (`BarcodeDetector` + WASM ZXing/zbar fallback) backed by **Open Food Facts** (ODbL with attribution) + **USDA FoodData Central** (CC0) + local custom foods. Neutralizes MFP's #1 pain point at $0 cost.
2. **Provenance-first, deduplicated food search:** Rank **USDA Foundation & SR Legacy** whole foods (complete micronutrients, reliable gram weights) above USDA Branded / Open Food Facts; badge every entry (`USDA`, `OFF`, `Custom`) and flag broken macro math (`4P + 4C + 9F ≠ kcal`).
3. **Zero paywalls on everyday utilities:** Exact **gram** macro targets, Quick Add with calories + P/C/F, day-of-week macro cycling, Net Carbs toggle, custom meal slots, and one-click **JSON + CSV export** built in free.
4. **Unified strength + nutrition engine:** Never default to eating back exercise calories. Instead:
   - Auto-apply **training-day vs. rest-day calorie/macro targets** tied to scheduled/logged Caliber-style workouts.
   - Pair **EWMA trend weight** with weekly average intake to offer optional **adaptive TDEE calibration** (like MacroFactor) using real weight-change math rather than noisy wrist-tracker estimates.
   - Surface protein/energy adherence directly alongside lifting volume and Strength Score progression.
5. **First-class cooked-weight recipes:** Include a native **"Final cooked weight (g)"** field so logging `185 g` of a cooked dish computes exact fractional nutrition without MFP's `servings = grams` hack, plus optional recipe text/JSON-LD import.
6. **True iOS + desktop parity & offline-first reliability:** Responsive PWA where desktop shines (keyboard-driven logging, split-pane diary + nutrient inspector, rich workout/progress dashboards) backed by local IndexedDB persistence (zero offline lockouts or random logouts) and seamless multi-device sync.
7. **Privacy-by-architecture:** Zero ads, zero third-party tracking SDKs, minimal server metadata, optional E2E encryption, and full user data portability—turning MFP's breach and `noyb` record into a clear trust edge.

---

## 8. Open questions

1. **Apple Health bridge on iOS PWA:** iOS PWAs cannot access HealthKit natively (verify in R4). Should we offer an optional iOS Shortcut bridge (posting weight/steps to our sync API) or defer HealthKit to a future native wrapper?
2. **Food search & ODbL compliance (no paid APIs):** How should we split bundled local USDA whole foods vs. live USDA FDC / Open Food Facts API lookups, and how do we handle Open Food Facts' **ODbL share-alike** obligations if users edit OFF items? (Coordinate with R7.)
3. **Recipe URL import without paid scrapers:** Client-side fetches hit CORS. Should our sync server expose a minimal, SSRF-hardened `schema.org/Recipe` JSON-LD parser endpoint, or stick to paste-ingredients text parsing for MVP?
4. **Voice / AI photo logging:** With paid APIs out of scope, should MVP omit photo AI completely (doubling down on search + barcode + Quick Add + Copy Yesterday) and optionally support free Web Speech API voice search?
5. **Micronutrient disclosure:** Should MVP default to MFP's ~15 FDA nutrients with an expandable "All micronutrients" drawer exposing full USDA Foundation vitamin/mineral data?
6. **Water & intermittent fasting in MVP:** Both are low-complexity retention enhancers—include in MVP or defer to Phase 2?
