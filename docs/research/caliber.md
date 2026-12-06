# Caliber — Competitive & Product Deep-Dive

_Research date: 2026-12-06. Primary sources: [caliberstrong.com](https://caliberstrong.com/), [iOS App Store listing (v5.18.0)](https://apps.apple.com/us/app/caliber-strength-training/id1482405410), [Caliber Help Center (Freshdesk)](https://caliberstrong.freshdesk.com/support/solutions), [Caliber MCP docs](https://caliberstrong.com/mcp/), [Caliber Feedback Board](https://feedback.caliberstrong.com/), and live App Store customer reviews (2025–2026)._

## Executive summary

- **Core product thesis to adopt:** Caliber wins serious recreational lifters (2M+ lifters, 20M+ workouts, 4.8★ across 7.3K iOS ratings as of 2026-12-06) by centering the entire experience on **progressive overload**, **relative strength** (Strength Score + Strength Balance), and **clean, distraction-free exercise tracking** rather than flashy video classes.
- **Business model creates our biggest opening:** Caliber's free tier is generous for basic logging, but its 2024–2026 monetization put **custom exercises, supersets, Strength Score/Balance, nutrition targets, pre-built plans, and progress photos** behind **Caliber Plus ($12/mo or $72/yr)**—triggering sharp "free ad bait-and-switch" backlash in App Store reviews. Offering these core primitives natively and free immediately differentiates us.
- **Nutrition is a glaring seam:** Caliber has **no built-in food diary**. Users must log meals in Cronometer, MyFitnessPal, or FatSecret and sync macro totals back via API/Apple Health. Combining Caliber-grade lifting with native, low-friction food/barcode logging solves a top user split.
- **Platform & offline gaps match our architecture:** Caliber has **no consumer desktop/web workout app** (only a coach portal at `app.caliberstrong.com` and unverified iOS-on-Apple-Silicon-Mac execution), **no native Apple Watch app**, and recurring **offline/gym-basement reliability bugs**—areas where our local-first iOS + desktop synced PWA wins outright.
- **Progression & analytics can be strictly better:** Caliber relies on **manual progressive overload** (no native set-level RPE/RIR logging or auto-progression), and its weekly **Strength Score** suffers from documented single-week volatility drops when users change exercises or bump weight and drop reps. A transparent, rolling-window score plus optional RPE/RIR auto-progression beats Caliber on its signature feature.
- **Smart 2026 move worth emulating:** Caliber rejected bloated in-app AI chatbots and instead shipped a **free, read-only MCP server** (`https://api.caliberstrong.com/mcp`, Aug 2026) alongside CSV export—framing user data portability as a feature.

---

## 1. Positioning & business model

**Audience & positioning:** Caliber Fitness, Inc. markets Caliber as *"science-based strength training"* built *"by lifters for lifters"* ([caliberstrong.com/workout-app](https://caliberstrong.com/workout-app/)). Unlike class-streaming apps (Peloton, Apple Fitness+) or casual circuit apps, Caliber targets adults pursuing measurable hypertrophy, fat loss, and strength through progressive resistance training. Per Caliber's FAQ, the **average member is 38 years old and 40% are 40+** ([caliberstrong.com/faqs](https://caliberstrong.com/faqs/)). Brand authority leans on *"top 1% vetted accredited coaches,"* a 4.9/5 Trustpilot score, and Garage Gym Reviews' *"Best Free Workout App"* laurel.

**Monetization & funnel (verified 2026-12-06):** A 4-tier ladder uses the ad-free app as top-of-funnel acquisition for software (**Plus**), group coaching (**Pro**), and high-margin human coaching (**Premium**).

| Tier | Pricing (USD, 2026-12-06) | Included | Paywalled / gated |
|---|---|---|---|
| **Caliber Free** | **$0** forever (ad-free) | Unlimited logging, 800+ exercises w/ videos, basic Workout Wizard, Workout Circles & Communities, Apple Health & Strava sync, CSV export, free read-only **MCP server** (ChatGPT/Claude) | Custom exercises, supersets, Strength Score & Balance, 120+ coach plans, Nutrition Wizard targets, Plate Math Calculator, Caliber Lessons, progress photos ([App Store](https://apps.apple.com/us/app/caliber-strength-training/id1482405410), [Account Guide](https://caliberstrong.freshdesk.com/support/solutions/articles/48001257778-account-management-user-guide)) |
| **Caliber Plus** | **$12/mo** or **$72/yr** ($6/mo); App Store also lists promo SKUs at **$6/$9 mo**, **$36/$54 yr**, and **$3/mo** `Supporter` | Free + 120+ coach plans, Strength Score & Balance, Nutrition Wizard targets, Plate Math Calculator, Caliber Lessons, custom exercises, supersets, exercise swaps, progress photos, workout sharing | Human coaching, form-video reviews, monthly refreshed Pro plans |
| **Caliber Pro** (Group) | **$19/mo**, **$49/qtr** ($16.33/mo), or **$169/yr** ($14.08/mo) ([Pro FAQ](https://caliberstrong.freshdesk.com/support/solutions/articles/48001230289-how-much-does-a-pro-membership-cost-)) | Plus + goal-specific Pro group chat, weekday accredited coach, monthly 4-week plans, group-posted form video feedback ([Pro Guide](https://caliberstrong.freshdesk.com/support/solutions/articles/48001257573-caliber-pro-user-guide)) | Private 1-on-1 chat, custom diet coaching, weekend coach replies |
| **Caliber Premium** (1-on-1) | **Starts at $200/mo** (typically 3-month blocks; 30-day refund & 12-week 20% body-comp guarantee) | Plus & Pro + dedicated top-1% human coach, bespoke training/nutrition/habit plan, 24/7 in-app text & async video chat, live Zoom calls, 1-on-1 form critiques, weekly reviews ([FAQs](https://caliberstrong.com/faqs/)) | High cost; cancellation requires emailing `support@caliberstrong.com` |

*Pricing friction:* 2025–2026 App Store reviews show onboarding pushes aggressive Plus/Pro trials (including $19.99 prompts) despite "free app" social ads, driving backlash against the post-2024 Plus boundary.

---

## 2. Feature inventory

| Feature | Tier | How it works | Notes |
|---|---|---|---|
| **Set entry** | Free | Exercise `Track` tab shows set cards with `reps` (or `time`) + `weight` boxes and tappable `↺ Last: X` auto-fill below each field ([App Guide](https://caliberstrong.freshdesk.com/support/solutions/articles/48001257776-caliber-app-user-guide)). | Dumbbells logged **per hand**; barbells **total (bar + plates)**. No mid-workout lbs/kg switch. Custom numpad (v5.4.2) drew complaints. |
| **RPE / RIR** | **Not native** | Set cards record only `reps`/`time` and `weight` (`RPE` has 0 hits in Help Center). Coached clients discuss RPE via chat/notes ([BarBend](https://barbend.com/)). | Key gap for autoregulating intermediates/advanced lifters. |
| **Warm-ups** | Free / Plus | **Smart Warmups** added via template editor or real-time swipe/long-press on an exercise during a session. | Cleanly separates warm-up prep from working sets. |
| **Supersets** | **Paid (Plus)** | Pairs 2+ exercises into alternating rounds; v5.18.0 (Nov 2026) added in-place swaps inside supersets ([App Store](https://apps.apple.com/us/app/caliber-strength-training/id1482405410)). | Paywalling supersets is a frequent complaint. |
| **Rest timer & stopwatch** | Free | Track-card buttons: single-tap starts template rest target; long-press overrides duration. Separate Stopwatch for timed sets. | **Manual start** (no auto-trigger on set log); background alerts depend on iOS push notifications. |
| **Plate Math Calculator** | **Paid (Plus)** | Calculator button on `Track` card computes per-side barbell plates ([Account Guide](https://caliberstrong.freshdesk.com/support/solutions/articles/48001257778-account-management-user-guide)). | Offline Mode support & bug fix shipped in v5.18.0. |
| **Exercise notes** | Free | Auto-saving `Notes` sub-tab per exercise (`Track \| Overview \| History \| Notes`); field expanded in v5.11.1. | Useful for machine pin settings and form cues. |
| **Exercise library & custom** | Library: Free; Custom/swaps: **Plus** | **800+ exercises** (+60 in v5.18.0; Hyrox added v5.16.0) with looping demos, chaptered `Setup`/`Movement` videos, `Key Takeaways`, interactive **Muscles Involved** map, and Favorites (v5.18.0). | Search demands exact wording; missing common machines hurt because custom exercises require Plus. |
| **Programs & plans** | Wizard/custom: Free; 120+ Library: **Plus**; Monthly 4-wk: **Pro** | **Workout Wizard** builds splits by level, days/wk, duration, and equipment. Templates duplicate (v5.7.1) and edit freely. | **Manual progression only:** no auto-increment of weights/reps or algorithmic periodization. |
| **Strength Score** | **Paid (Plus)** | Composite **100–600** relative-strength score across 5 tiers (`Beginner`–`Elite`) and **5 body-mass-weighted muscle groups** (**Legs**, **Chest**, **Back**, **Shoulders**, **Arms**) ([Score Guide](https://caliberstrong.freshdesk.com/support/solutions/articles/48001257574-strength-score-user-guide)). | Recalculates **Sundays 3:00 am EST** from past week's eligible sets + scale weight. Excludes **abs** & **unweighted bodyweight**. Workouts can be excluded (`•••`). |
| **Strength Balance** | **Paid (Plus)** | **0%–100%** symmetry gauge (`Poor`–`Optimal`) + shaded anatomical body map comparing the 5 muscle-group sub-scores. | Highlights imbalances/posture risks; shareable card added v5.10.0. |
| **Progress tracking** | Charts/PRs: Free; Photos: **Plus** | Revamped **v5.13.1 (May 2026)**: customizable charts for Exercises (`1RM`, `Max Weight`, `Max Volume`), Cardio (`Distance`, `Time`, `Calories`, `Pace`), Nutrition, Body Stats (`Weight`, `Body Fat`, `Waist`), Habits. **Realtime PBs** (v5.12.1), PR reset (v5.13.0), revamped **Progress Photos** w/ dark mode & side-by-side comparisons (v5.14.1). | Strongest 2026 upgrade; smooth historical swipe/scroll. |
| **Nutrition** | Sync view: Free; Wizard targets: **Plus**; Coaching: **Premium** | **No built-in food diary or barcode scanner.** Nutrition Wizard sets calorie/macro targets (protein/carbs/fat, phase, 7-day averages). Intake syncs from **Cronometer** (direct OAuth) or **MyFitnessPal / FatSecret** via Apple Health ([Sync Guide](https://caliberstrong.freshdesk.com/support/solutions/articles/48001257617-connected-apps-and-data-syncing-user-guide)). | Major friction seam for users wanting one app for lifting + diet. |
| **Habits & check-ins** | Habits/steps: Free; Lessons: **Plus**; Check-ins: **Premium** | Home day view tracks workouts, cardio, steps, nutrition, and habits; weekly **Caliber Lessons** teach training/nutrition/habit basics. | Light habit tooling for self-guided users; coach check-ins drive Premium accountability. |
| **Human & AI coaching** | Human: **Pro/Premium**; MCP: **Free** | Human coaches handle form videos, messaging, and weekly reviews. **No in-app AI**—instead shipped a **free, read-only MCP server** (`https://api.caliberstrong.com/mcp`, v5.16.0 Aug 2026) for **ChatGPT & Claude** ([caliberstrong.com/mcp](https://caliberstrong.com/mcp/)). | Exposes 12 read-only tools (`getWorkouts`, `getExerciseSessions`, `getPersonalRecords`, `getWorkoutPlans`, `getBodyStats`, `getNutrition`, `getNutritionTargets`, `getSteps`, `getCardioActivities`, `getCalendarOverview`, `searchExercises`, `getUnitPreferences`). |
| **Integrations & wearables** | Free | **Apple Health** (workouts, cardio, nutrition, steps, body stats), **Strava** auto-upload w/ media card (v5.10.1), **Cronometer**, plus **MFP/FatSecret/Garmin** via Apple Health. | **No native Apple Watch app** (App Store Compatibility omits watchOS). Phone required in gym. |
| **Social** | Free | **Workout Circles** (private) & **Public Communities** (v5.8.1, e.g., *"The Gym Floor"*): live exercise status, auto-posted PR cards, threads, emoji reactions, shareable media cards. | Lightweight Slack-style accountability without influencer clutter. |
| **Web / desktop** | **Unavailable for consumers** | Mobile-only (iOS 15.1+ / Android). `app.caliberstrong.com` is the **coach portal**; `members.caliberstrong.com` is billing only. iOS app runs unverified on Apple Silicon Macs (no Windows/web logger). | Top recurring request on `r/caliberstrong` & Frill. |
| **Data export** | Free | **CSV email export** (`Menu > Account Details`, added v5.7.1 Oct 2025) sends full workout & cardio history; plus free read-only **MCP server**. No public REST API. | Standout data-portability stance. |

### Deep-dive: Caliber Strength Score (public specification)

Per [Introducing Strength Score](https://caliberstrong.com/blog/introducing-strength-score/) and the [Strength Score User Guide](https://caliberstrong.freshdesk.com/support/solutions/articles/48001257574-strength-score-user-guide):

1. **Inputs:** Weighted sets (weight & reps) from eligible exercises over the **most recent week**, plus current **bodyweight**, **age**, and **sex**.
2. **Absolute strength (e1RM):** Converts sets across rep ranges to estimated 1RM (Caliber's FAQ example—`200×8 = 250` and `210×6 = 247`—tracks Brzycki/Epley curves; exact formula proprietary).
3. **Muscle-group & sub-group aggregation:** Maps lifts to **5 groups** (**Legs** [quad/hamstring sub-groups], **Chest**, **Back**, **Shoulders**, **Arms**). **Abs** and **unweighted bodyweight** exercises are excluded (weighted pull-ups/dips count).
4. **Relative & demographic normalization:** Multiplies absolute strength by a scale-weight factor (making the score **goal-agnostic** across fat loss and muscle gain) and normalizes by age and sex.
5. **Composite & cadence:** Scores each group into 5 bands (`100–200` to `500–600`), aggregates weighted by muscle-group body mass, and updates **Sundays at 3:00 am EST**.
6. **Documented algorithmic flaws (in Caliber's own FAQs):**
   - *Progression drop:* Bumping load and dropping reps (`200×8 → 210×6`) cuts e1RM (`250 → 247`) and lowers the score ([FAQ 48001225489](https://caliberstrong.freshdesk.com/support/solutions/articles/48001225489-why-did-my-muscle-group-strength-score-drop-even-though-i-increased-weight-on-an-exercise-)).
   - *Exercise-mix cliffs:* Scoring only the most recent week causes sharp 20–30+ pt swings when swapping lifts (e.g., barbell to dumbbell bench) ([FAQ 48001225490](https://caliberstrong.freshdesk.com/support/solutions/articles/48001225490-why-am-i-seeing-a-sudden-drop-in-one-of-my-muscle-group-scores-)).
   - *Opaque whitelist:* Eligible vs. excluded exercises aren't clearly surfaced before logging.

---

## 3. Key user flows, step by step

| Flow | Step-by-step path (verified via User Guides & App Store UI) | Taps / Friction analysis |
|---|---|---|
| **1. Onboarding** | Download → Create account → Questionnaire (goals, experience, days/wk, session length, equipment: gym/home/dumbbells/none) → Workout Wizard generates initial split → Paywall/trial prompt for Caliber Plus / Coaching consultation → Lands on Home w/ Onboarding Widget (v5.8.1). | **Medium–high friction.** Long setup followed by a Plus/trial paywall that angers users acquired by "free app" ads; some users report auth/signup glitches on older builds. |
| **2. Start a workout** | Open app on `Home` (verify current date) → Tap floating crimson `+` FAB → Tap `Strength` → Select workout from active plan → Lands on Workout Overview list of exercises. | **3 taps** (good), *unless* you want to backdate (`Calendar → pick date → ADD ACTIVITY + → Strength → pick workout` = 5 taps) or you haven't created a template yet (empty list trap noted in User Guide). |
| **3. Log a set** | Tap exercise → Opens `Track` sub-tab → Enter `reps` and `weight` (or tap `↺ Last: ...` beneath each box to copy previous value) → Manually tap `Rest Timer` icon (single tap for preset; long-press to change) → Repeat for all sets → Tap red `Complete` button at bottom to return to exercise list (green checkmark appears). | **Moderate friction.** Pros: `Last:` one-tap fill is fast, and `Overview`/`History`/`Notes` sit 1 tap away. Cons: **No auto-start rest timer** on set entry; **per-exercise `Complete` back-and-forth** adds navigation taps vs. single-scroll loggers (Strong/Hevy); custom numpad (v5.4.2+) feels cramped to some users. |
| **4. Finish a workout** | Complete all exercises → Scroll to bottom of Workout Overview → Tap red `Complete` button → If real-time edits/swaps were made, confirm whether to update master template → Revamped **Workout Completion screen** (v5.12.1) shows summary, Realtime PBs, and shareable media cards (Circles/Strava). | **2–3 taps.** Good positive reinforcement (confetti/PR badges + optional template write-back), though offline completion had repeated bugs patched through v5.12.2. |
| **5. Review progress** | *Weekly macro check:* Tap `Strength Score` or `Strength Balance` card on `Home` → `See what changed` → tap muscle group → `View more` (1M/3M/6M). *Granular:* Tap `Progress` bottom tab → view/add custom charts for Exercises (`1RM`/`Max Weight`/`Max Volume`), Cardio, Nutrition, Body Stats, Habits; swipe back through history. | **2–3 taps.** Excellent visual hierarchy after the May 2026 `Progress` revamp; main annoyance is waiting until Sunday 3 am EST for Strength Score updates. |
| **6. Follow a program** | Tap `Plans` bottom tab → `+ Create New` → choose `From Scratch`, `Workout Wizard`, `Coach Library` (Plus), or `Pro Library` (Pro) → reorder exercises via blue reorder icon + drag, set rep/set/rest targets & Smart Warmups → execute workouts in any order via `+` quick-start. | **Flexible, low rigidity** for scheduling, **higher friction for customization** (switching units mid-workout unsupported; adding custom exercises/supersets blocked on Free; no automatic weekly progression of targets). |

---

## 4. UX & visual design analysis

**Navigation:** 5-tab bottom bar (**Home**, **Plans**, **Progress**, **Groups**, **Menu**) with a weekly calendar strip on Home (expandable to a monthly calendar). Workouts and exercises use horizontal underline sub-tabs (`Track | Overview | History | Notes`; `Exercises | Overview | Notes`). A persistent crimson circular `+` FAB anchors quick-start logging.

**Visual system & accessibility:**
- **Palette:** Midnight navy (`#0E1630`) headers/silhouettes; crimson (`#E63238`) CTAs, `+` FAB, active underlines, primary-muscle pills; royal blue (`#3B71E8`) utility buttons and gauges; cool off-white canvas (`#F4F6FA`) with crisp white rounded cards and pastel metadata pills (`4 DAYS / WEEK`, `60 MIN`, `BEGINNER`). Dark Mode was added piecemeal (Plans v5.7.1, Photos v5.14.1) rather than globally from day one.
- **Typography & density:** Clean geometric sans-serif with bold tabular figures; generous whitespace and 2-field set cards (`reps`, `lbs`) avoid spreadsheet clutter.
- **Accessibility:** App Store lists *"The developer has not yet indicated which accessibility features this app supports"*—a clear gap for our WCAG 2.2 AA target.

**What makes it feel premium:** Bespoke anatomical muscle-map thumbnails on every exercise, chaptered coaching videos (`Setup`/`Movement`) + `Key Takeaways` checklists, calm set cards with muted `Last:` values, and celebratory micro-moments (Realtime PR banners, Strength Score `▲ 5 pts` deltas, shareable Strava/social cards).

**iOS App Store screenshots (all 10 inspected 2026-12-06):**
1. *Hero:* Midnight-navy/white diagonal split, red hexagonal `C` + `CALIBER`, Trustpilot 4.9 & Garage Gym Reviews laurels.
2. *Dashboard collage:* `Strength Score 385 ADVANCED (▲ 5 pts)` arc, `"This Week"` S–S strip w/ completion rings, daily cards (Workout, Cardio, Steps `2,650/10,000`, Nutrition `1,800/1,800 cal`), red `+` FAB, and `Muscles Involved` anatomy view.
3. *Coach plans:* `Workout 2: Biceps/Forearms` w/ `Beginner's 4 Day Upper/Lower Strength — Created by Coach Regi` callout, pastel pills, and muscle-map exercise rows.
4. *Active logging (`Track`):* `Sled 45° Leg Press` (`8-12 reps · 4 min rest`), 4 blue utility icons (Rest Timer, Stopwatch, Plate Math, Form Video), and Set 1–4 cards (`10 reps | 230 lbs`, `Last: 9 reps | 230 lbs`).
5. *Tutorials (`Overview`):* `Barbell Deadlift` chaptered video (`1:04 / 1:41`, `Setup` & `Movement`) + `Key Takeaways 💡` checklist.
6. *Strength Balance:* 5-segment semicircular gauge (`79% GOOD`, `▲ 5 pct`), plain-English diagnosis, and shaded anatomical body silhouette.
7. *Caliber Lessons:* Illustrated nutrition card (*"Some High Protein Foods To Focus On"*) with flat vector art and bullets.
8. *Synced Nutrition:* Monthly calendar drawer showing `Energy Breakdown` donut (`315 cal`) and `Macronutrient Targets` progress bars (`Energy 930/1,700`, `Protein 65.2/149g`, `Carbs 98.5/149g`, `Fat 29.7/57g`)—no food-entry UI.
9. *Workout Circles:* `The Gym Floor` (63 members) chat w/ live exercise status (`((•)) Barbell Romanian Deadlift`), PR celebration card (`Hit 2 personal bests!`), threads, and emoji reactions.
10. *1-on-1 Coaching:* `Coach Matthew` thread pairing a user's deadlift clip with the coach's inline video critique.

---

## 5. Strengths to emulate (ranked)

1. **Goal-agnostic relative strength (Strength Score + Balance):** Unifies fat-loss, bulk, and recomp progress into one motivating North Star while surfacing structural imbalances.
2. **In-flow instructional polish:** Chaptered videos, bullet checklists, and interactive muscle diagrams teach proper form without leaving the logger.
3. **One-tap `↺ Last:` recall:** Putting last session's exact reps and load directly beneath each input minimizes cognitive load between heavy sets.
4. **Open data portability (CSV + free read-only MCP):** Empowers power users to analyze history externally in Claude/ChatGPT without bloat or vendor lock-in.
5. **Low-noise social accountability:** Small private Circles with live workout presence and auto-PR cards motivate without algorithmic feed fatigue.
6. **Unified daily overview:** Pairing Strength, Cardio, Steps, and Nutrition on one Home card validates the holistic training + diet loop.

---

## 6. Shortcomings & user complaints (ranked)

1. **"Free app" ads vs. Plus paywalling of basics (High freq / High sev):** 2025–2026 App Store 1–2★ reviews cite bait-and-switch ads followed by paywalls on **custom exercises, supersets, pre-built plans, and Strength Score** ([App Store reviews v5.3–v5.15](https://apps.apple.com/us/app/caliber-strength-training/id1482405410); [JEFIT](https://www.jefit.com/)). Example (`v5.3.1`): *"You don't have 'chest supported row'… and I have to pay $6 just to get that in there?"*
2. **No Apple Watch app & no consumer web/desktop app (High freq / High sev):** Top recurring requests on `r/caliberstrong` and [feedback.caliberstrong.com](https://feedback.caliberstrong.com/); verified absent on App Store Compatibility ([Alpha Progression](https://alphaprogression.com/)).
3. **No built-in food diary (High sev):** Forces a two-app workflow (Cronometer / MFP / FatSecret) with brittle Apple Health sync delays ([Sync Guide](https://caliberstrong.freshdesk.com/support/solutions/articles/48001257617-connected-apps-and-data-syncing-user-guide)).
4. **Strength Score volatility & hidden eligibility (Med–high freq):** Sharp drops after load progressions or exercise swaps, plus wizard exercises excluded ([App Store v5.3.1/v5.4.0](https://apps.apple.com/us/app/caliber-strength-training/id1482405410); [FAQ 48001225489](https://caliberstrong.freshdesk.com/support/solutions/articles/48001225489-why-did-my-muscle-group-strength-score-drop-even-though-i-increased-weight-on-an-exercise-)).
5. **No algorithmic auto-progression or native RPE/RIR (Med–high freq):** Self-guided plans stay static; users must manage double progression manually ([Stronger](https://strongermobileapp.com/)).
6. **Brittle exercise search & missing gym machines (Med freq):** Requires exact naming (`rear delt fly` vs. `deltoid fly`, v5.5.0); missing machines compounded by paywalled custom exercises (v5.16–v5.17).
7. **In-gym UX & offline fragility (Med freq):** Manual rest-timer trigger, cramped custom numpad (v5.4.2), no mid-workout lbs/kg switch, Apple Health write failures (v5.18.0, 2026-11-19), and recurring offline bugs patched through v5.18.0.
8. **Coaching price cliff & email-only cancellation (Low–med freq):** Jump from $6–$12/mo software to $200+/mo coaching; no self-serve Premium cancel ([FAQs](https://caliberstrong.com/faqs/)).

---

## 7. Opportunities for our app

1. **All-in-one Training + Native Nutrition:** Combine Caliber-grade lifting and relative-strength analytics with a fast built-in food diary, barcode scanner, and dynamic macro engine—eliminating third-party sync fragility.
2. **True Desktop + iPhone Parity (Local-First Synced PWA):** Pair a desktop planning/analytics workspace with an offline-first iPhone logger backed by IndexedDB—zero gym-basement dropouts.
3. **Transparent, Low-Volatility Strength Score v2:** Use a **4–6 week exponentially weighted rolling window**, progression-bump smoothing (so heavier weight + fewer reps never drops the score), bodyweight-coefficient + custom-exercise eligibility with visible badges, and **instant post-workout recalculation** instead of waiting until Sunday 3 am EST.
4. **Zero-Friction Active Logging:** Auto-start rest timer on set completion, native iOS numeric keypad, optional **single-scroll workout view**, optional **RPE / RIR** input, mid-workout **kg/lb toggle**, fuzzy synonym exercise search, and **free unlimited custom exercises, supersets, and plate calculator**.
5. **Opt-In Algorithmic Double-Progression Coach:** Deterministic, science-backed weight/rep progression and stall-triggered deload prompts—plus free CSV/JSON export and an optional read-only MCP endpoint.
6. **Day-One Dark Mode & WCAG 2.2 AA:** Unified light/dark tokens, full desktop keyboard navigation, high-contrast gauges, and screen-reader semantics.

---

## Open questions

1. **Strength Score algorithm ownership (coordinate with R5):** Should our relative-strength index use Wilks/DOTS/IPF-GL-inspired allometric bodyweight scaling (to avoid linearly penalizing heavier lifters) plus rolling-window smoothing, and should we include core/abs as an optional 6th category or keep Caliber's 5-group standard?
2. **Apple Watch / HealthKit tradeoff (coordinate with R4):** Since an iOS PWA cannot ship a native watchOS app or write directly to Apple HealthKit, how critical is Apple Health sync vs. positioning our desktop + iPhone offline-first PWA (and optional future Capacitor/native wrapper) as the primary value?
3. **Exercise video media strategy (coordinate with R7):** Caliber's 800+ proprietary coach-filmed videos are a huge moat. Which open-licensed exercise datasets/illustrations (e.g., free-exercise-db, SVG anatomical muscle diagrams, crisp step-by-step cue checklists) give us the highest instructional polish without copyright issues or bloated offline storage?
4. **Social scope for MVP:** Caliber's Workout Circles are loved but require multi-user realtime infra and moderation. Should MVP stay strictly single-user (+ shareable PR/workout summary cards) and defer Circles to post-MVP?
5. **MCP / open export endpoint:** Should our sync server expose a read-only MCP endpoint (matching Caliber's well-received Aug 2026 release) in addition to local CSV/JSON export?
