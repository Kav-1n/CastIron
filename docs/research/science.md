# R5 — Domain science: nutrition & training algorithms

*Researched 2026-12-06; primary-source checks updated 2026-12-10 from Q3-4 (verified 2026-12-08). Worked examples were
computed with a script, so engineers can use them as unit-test vectors. Lines marked **(heuristic)** are values we
chose for the product, not values from the literature. Lines marked **(unverified)** could not be confirmed from a
primary source.*

## Executive summary
- **BMR:** Mifflin-St Jeor by default; Katch-McArdle when body-fat % is entered. Activity multipliers (PAL) use the
  IOM/FAO bands (1.4–2.2), not the fitness-site 1.2.
- **Adaptive TDEE (core feature):** a daily least-squares slope of raw weigh-ins over ≤ 28 days, converted with the
  **Hall/Forbes energy density** (≈ 5,500–8,100 kcal/kg depending on fat mass, not a fixed 7,700), plus mean intake
  from complete log days. This is **precision-weighted against the formula estimate** and published weekly with a
  clamp. The 21-day test case converges to 2,725 kcal (true value 2,726).
- **No double-counting:** in adaptive mode, exercise is for information only. In static mode, the user picks either
  "PAL includes exercise" or "low PAL + 50% of net exercise eaten back".
- **Goals:** loss 0.25–1.0 %BW/week (default 0.5); gain 0.1–0.5 (default 0.25). Floors are 1,200 kcal (female) /
  1,500 kcal (male), with a warning below BMR. Goal weight ≥ BMI 18.5. No deficits under 18 or in pregnancy.
- **Macros:** protein 1.6 g/kg (2.0 in a deficit; lean-mass option); fat ≥ 20% of kcal; carbs as the remainder;
  fiber 14 g/1,000 kcal. Presets change only the fat/carb split.
- **e1RM:** RTS RPE table (1–15.5 effective reps; easier logged sets clamp to RPE 6.5) when RPE/RIR is logged,
  otherwise Epley. Sets over 12 reps are excluded.
- **Strength Score:** DOTS-normalized e1RM is interpolated through level thresholds (100 points per level, 0–600).
  It uses the best decayed e1RM over 180 days, so progressing or swapping exercises never drops the score.
  Thresholds are **our own heuristics**; calibrate them with OpenPowerlifting (public domain) and opt-in data.
- **Training:** double progression with RIR; increments by equipment; deload every 4–6 weeks or on a stall. Default
  10 sets/muscle/week (6–20), counting **secondary muscles as 0.5 sets** (Pelland). Exponential-decay freshness model.

---

## Nutrition

### 1. BMR/RMR equations
| Equation | Formula (kcal/day; W kg, H cm, A years, LBM kg) | Use |
|---|---|---|
| **Mifflin-St Jeor** (1990, [PubMed 2305711](https://pubmed.ncbi.nlm.nih.gov/2305711/)) | `10W + 6.25H − 5A + 5` (male); `… − 161` (female) | **Default** |
| **Katch-McArdle** | `370 + 21.6·LBM`, where `LBM = W·(1 − BF%/100)` | When BF% is entered (lean or athletic users) |
| Cunningham (1980) | `500 + 22·LBM` | Athletes. Optional; reads about 150 kcal higher than Katch |
| Harris-Benedict (Roza & Shizgal 1984) | M `88.362 + 13.397W + 4.799H − 5.677A`; F `447.593 + 9.247W + 3.098H − 4.330A` | Legacy only. Overestimates by about 5% |

- The ADA systematic review (Frankenfield 2005, J Am Diet Assoc 105:775) found Mifflin to be the most accurate
  equation: within ±10% of measured RMR in about 82% of non-obese and about 70% of obese adults. We should tell users
  the estimate is a starting point that adaptive TDEE will correct.
- **Sex input:** use the "male" or "female" equation constant. For users who choose neither, use the average of the
  two constants (−78). This is the *equation sex*, which we should label clearly and separately from gender identity.
- **Valid inputs:** age 18–100 (block nutrition targets under 18; see §13). Height 120–230 cm. Weight 30–300 kg.
  BF% 3–60. Outside these ranges, ask the user to confirm.
- **Worked example (metric):** female, 35 y, 165 cm, 68 kg → 680 + 1,031.25 − 175 − 161 = **1,375 kcal**.
  × PAL 1.55 = **2,132 kcal**.
- **Worked example (imperial):** male, 28 y, 5′10″ (177.8 cm), 185 lb (83.915 kg; 1 lb = 0.45359237 kg exactly)
  → 839.15 + 1,111.25 − 140 + 5 = **1,815 kcal**. At 18% BF, Katch gives LBM 68.81 kg → **1,856 kcal**.

**PAL presentation.** Doubly-labelled-water data show that free-living sedentary adults have a PAL of about 1.4–1.5,
so the popular ×1.2 "sedentary" multiplier understates energy needs. We should use the IOM (2005,
[NAP 10490](https://nap.nationalacademies.org/catalog/10490)) and FAO/WHO/UNU (2004) bands, described by behaviour:

| Choice shown to user | PAL | Description |
|---|---|---|
| Mostly seated | 1.40 | Desk job, < 5k steps/day, no structured exercise |
| Lightly active | 1.55 | 5–7.5k steps, or 1–3 workouts/week |
| Active | 1.70 | 7.5–10k steps plus 3–5 workouts/week |
| Very active | 1.90 | > 10k steps plus daily training, or a physical job |
| Extremely active | 2.20 | Physical labour plus hard training, endurance athletes |

`TDEE_prior = BMR × PAL`. We should show it as a range (±15%) and label it "initial estimate".

### 2. Adaptive TDEE (expenditure) estimation
**Principle:** energy balance gives `TDEE = mean intake − ρ · (dW/dt)`, where dW/dt is in kg/day and ρ is the
energy density of the tissue gained or lost, in kcal/kg.

**Energy density ρ.** The 7,700 kcal/kg (3,500 kcal/lb) rule assumes the change is pure adipose tissue. Hall (2008,
Int J Obes 32:573, [doi](https://doi.org/10.1038/sj.ijo.0803720)) combines Forbes' body-composition curve
(`FFM = 10.4·ln(FM) + 14.2`, so `dFFM/dFM = 10.4/FM`) with the energy densities of fat (39.5 MJ/kg = 9,441 kcal/kg) and
lean tissue (7.6 MJ/kg = 1,816 kcal/kg):

```
p   = 10.4 / (10.4 + FM_kg)          # fraction of the weight change that is lean tissue
ρ   = p·1816 + (1 − p)·9441          # kcal per kg of weight change
```
| Fat mass | 10 kg | 20 kg | 30 kg | 50 kg |
|---|---|---|---|---|
| ρ (kcal/kg) | 5,554 | 6,832 | 7,478 | 8,128 |

- So the 7,700 rule is reasonable for people with obesity but overstates the deficit for lean users. Hall's work also
  shows this (Hall et al. 2011, *Lancet* 378:826, [doi](https://doi.org/10.1016/S0140-6736(11)60812-X)).
- If BF% is unknown, estimate it with Deurenberg 1991 ([doi](https://doi.org/10.1079/BJN19910073)):
  `BF% = 1.20·BMI + 0.23·A − 10.8·sex − 5.4` (sex = 1 male, 0 female), clamped to 5–55%.
- We should recompute FM from the current trend weight every week.
- Using the same ρ for weight gain is acceptable. Resistance training may shift more of the gain to lean tissue (a
  lower ρ). The adaptive loop absorbs this error.
- **Transients:** the first 1–2 weeks of a new deficit (or of a large change in carbohydrate or sodium) shift
  glycogen and water. Glycogen is stored with about 3 g of water per gram, so this weight is very low in energy. This
  is the main reason for the warm-up period and the prior-weighting below.

**Weight trend (for display).** Use a time-aware EWMA with α = 0.1 per day (the Hacker's Diet,
[fourmilab.ch/hackdiet](https://www.fourmilab.ch/hackdiet/)):
`trend ← trend + (1 − (1 − α)^Δdays)·(w − trend)`.
The display EWMA lags real change by about 9 days, so the **estimator uses an OLS slope on raw weights** instead,
which is unbiased for a linear trend and handles irregular gaps.

**Algorithm (run daily; publish weekly):**
```
CONST WINDOW=28d, MIN_DAYS=14, MIN_WEIGHINS=8, MIN_INTAKE_COVERAGE=0.70,
      SIGMA_PRIOR_FRAC=0.15, KAPPA=1.5 (autocorrelation inflation), RESID_SD_FLOOR=0.30 kg,
      DRIFT_SD=150 kcal (per 28 d), MAX_WEEKLY_CHANGE=max(100, 0.05·published) kcal,
      BOUNDS=[1.0·BMR, 2.5·BMR]

estimate(today):
  win = days in [today−27, today] that are on or after the first data day
  W   = weigh-ins in win, excluding entries the user marked as outliers
        (prompt to confirm when |w − trend| > max(2.5 kg, 3%·trend))
  I   = intake days in win that are COMPLETE
        (a day is incomplete if the user flagged it, or if intake < 50% of the median of complete days,
         unless the user confirms it was complete)
  if span(win) < MIN_DAYS or |W| < MIN_WEIGHINS or |I|/|win| < MIN_INTAKE_COVERAGE:
       return HOLD (keep previous estimate; show "log N more days")
  b, se  = OLS slope of W on day index (kg/day) and its standard error, with s = max(RESID_SD_FLOOR, residual SD)
  ρ      = hallForbesRho(FM from trend weight and BF%)
  obs    = mean(I) − ρ·b
  R      = (KAPPA·ρ·se)² + (sd(I)/sqrt(|I|))²              # variance of the observation
  if dataAge < 56 d: prior = BMR·PAL;            P = (SIGMA_PRIOR_FRAC·prior)²
  else:              prior = estimate(today−28); P = var(today−28) + DRIFT_SD²   # independent window
  w_obs  = P/(P + R)
  est    = clamp(prior + w_obs·(obs − prior), BOUNDS);  var = 1/(1/P + 1/R)
  if est is at a bound: flag "check your logging or weigh-ins"

weeklyCheckIn():   # on a user-chosen day
  published = published + clamp(est − published, ±MAX_WEEKLY_CHANGE)
  target    = published + goalDelta (§3)
```
- **Missing weigh-ins:** OLS uses only the days that have a weight, so gaps need no imputation.
- **Missing intake:** a missing day is *unknown*, not zero. The algorithm holds when coverage drops below 70%.
  MacroFactor is similar: it pauses when more than 3 of the last 7 days are missing, and its V3 infers likely intake
  for unlogged days ([macrofactorapp.com](https://macrofactorapp.com); internal details are **(unverified)**).
- **Cadence:** show the estimate daily (with ±1 SD) but change targets only at the weekly check-in. Small weekly
  steps avoid whiplash.

**Worked example (test vector).** Male, 30 y, 180 cm, 90.0 kg, PAL 1.55 → BMR 1,880; prior 2,914 (σ 437). BMI 27.78
→ BF 24.0% → FM 21.6 kg → p 0.325 → **ρ = 6,965 kcal/kg**. True slope is −0.07 kg/day with ±0.5 kg of noise.

| Day | 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9 | 10 | 11 | 12 | 13 | 14 | 15 | 16 | 17 | 18 | 19 | 20 | 21 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| kg | 90.0 | 90.3 | 89.7 | 89.9 | 89.2 | 90.0 | – | 89.4 | 89.9 | 89.1 | 89.5 | 88.8 | 89.3 | – | – | 89.0 | 89.3 | 88.5 | 88.8 | – | 88.8 |
| kcal | 2250 | 2180 | 2320 | 2100 | 2400 | – | 2050 | 2280 | 2200 | 950* | 2350 | 2150 | – | – | 2300 | 2120 | 2260 | 2400 | 2180 | 2210 | 2290 |

\*Partial day (flagged), so it is excluded.

| At day | Weigh-ins | Complete intake days | Slope (kg/wk) | Mean intake | Observed | SD(obs) | w_obs | **Estimate** |
|---|---|---|---|---|---|---|---|---|
| 7 | 6 | 6/7 | −0.620 | 2,217 | 2,834 | 934 | 0.18 | warm-up: show prior 2,914 (internal 2,900) |
| 14 | 12 | 10/14 | −0.542 | 2,228 | 2,768 | 259 | 0.74 | **2,806 ± 223** |
| 21 | 17 | 17/21 | −0.473 | 2,238 | 2,708 | 129 | 0.92 | **2,725 ± 124** (true 2,726) |

The data and constants above fully define this test vector. Weights are `round(90 − 0.07·(d−1) + noise, 1)`; the
reference script is `tdee_sim.py` in the R5 worker's scratch folder (see `docs/notes/R5.md`). We should port it to a
Vitest fixture with a tolerance of ±1 kcal.

### 3. Goal setting
- `goalDelta (kcal/day) = rate_kg_per_week · ρ / 7`, where `rate = rate_%BW · trendWeight / 100`.
  - Example: 90 kg at −0.5 %/wk = −0.45 kg/wk → −448 kcal/day → target 2,725 − 448 = **2,277 kcal**.
- **Loss:** 0.5–1.0 %BW/week preserves lean mass (Helms et al. 2014, JISSN,
  [doi](https://doi.org/10.1186/1550-2783-11-20); Garthe 2011: 0.7% beat 1.4% for lean-mass retention in athletes).
  - Offer 0.25 / 0.5 (default) / 0.75 / 1.0 %. Hard cap 1.0 %/wk and 1.0 kg/wk, in line with the NHLBI 1998 guidance
    of 0.5–1 kg/week.
- **Gain:** 0.25–0.5 %BW/week for novice/intermediate lifters and about 0.25% for advanced lifters, roughly
  +5–20% kcal (Iraki et al. 2019, *Sports* 7:154, [doi](https://doi.org/10.3390/sports7070154)).
  - Offer 0.1 / 0.25 (default) / 0.5 %.
- **Floors:** hard minimum 1,200 kcal (female equation) or 1,500 kcal (male equation); 1,350 for "neither".
  MyFitnessPal uses the same floors. Show a soft warning when the target is below BMR.
  - Goal weight must be at or above BMI 18.5. If the current BMI is below 18.5, the loss goal is unavailable.
- **Maintenance phases / diet breaks:**
  - MATADOR (Byrne 2018, IJO 42:129) found that 2-week maintenance blocks improved fat-loss efficiency.
  - ICECAP (Peos 2021) found 1-week breaks every 3 weeks had no fat-loss penalty, with possible benefits for hunger
    and adherence.
  - Default: after 12 weeks of continuous deficit, suggest a 1–2 week maintenance phase (target = published TDEE).
    Allow scheduled breaks every 6–12 weeks.

### 4. Macro targets
| Item | Default | Range offered | Basis |
|---|---|---|---|
| Protein, maintenance/gain | 1.6 g/kg | 1.2–2.2 | Morton 2018 meta: plateau at 1.62 g/kg, upper CI 2.2 ([doi](https://doi.org/10.1136/bjsports-2017-097608)); ISSN 1.4–2.0 ([doi](https://doi.org/10.1186/s12970-017-0177-8)); DGA 2025–2030 1.2–1.6 g/kg |
| Protein, deficit | 2.0 g/kg | 1.6–2.4 | Helms 2014 (2.3–3.1 g/kg LBM for lean trained people in a deficit) |
| Protein, lean-mass mode (BF% known) | 2.0 g/kg LBM (maint./gain); 2.6 g/kg LBM (deficit) | 1.8–3.1 | Helms 2014 |
| Protein, BMI ≥ 30 without BF% | base on reference weight = weight at BMI 25 for the user's height | — | **(heuristic)** to avoid excessive targets |
| Fat | 30% kcal | floor 20% (warn below 15%) | AMDR 20–35% (IOM 2005); Helms 15–30% in a deficit |
| Carbohydrate | remainder | warn if < 130 g, unless a low-carb or keto preset is chosen | RDA 130 g (IOM 2005) |
| Fiber | 14 g per 1,000 kcal | — | IOM 2005 AI (M 38/30 g, F 25/21 g for ages 19–50/51+) |

- **Energy conversion:** 4/4/9 kcal per gram, and 7 kcal/g for alcohol.
- **Order of calculation:** protein (g) first, then fat (%), then carbs. Round grams to integers and recompute
  displayed kcal from the rounded grams.
- **Absolute floor:** protein never below 0.8 g/kg (the RDA).
- **Presets:** at matched calories and protein, the macro split barely affects fat loss (Hall & Guo 2017,
  *Gastroenterology*; DIETFITS, Gardner 2018, *JAMA*, [doi](https://doi.org/10.1001/jama.2018.0245)). Presets are
  therefore about preference and adherence.
  - **Balanced:** protein as above, fat 30%.
  - **High-protein:** protein at the top of the range (2.2 g/kg; 2.4 in a deficit), fat 25%.
  - **Low-carb:** carbs 20% of kcal (capped at 130 g), protein 2.0 g/kg, fat as remainder.
  - **Keto:** net carbs 25 g (20–50), protein 1.6 g/kg, fat as remainder.
  - **Custom:** user-defined.
- **Worked example:** 2,277 kcal, 90 kg, deficit, balanced preset → protein 180 g (720 kcal), fat 30% = 76 g
  (683 kcal), carbs (2,277 − 720 − 683)/4 = 218 g, fiber 32 g.

### 5. Micronutrients
**Track by default.** These are the FDA Nutrition Facts label nutrients, because barcode data reliably include them:
- Fiber, sodium, potassium, calcium, iron, vitamin D
- Total and added sugars, saturated fat, trans fat, cholesterol

Everything else appears in an "All nutrients" view when the food source (e.g. USDA FDC) provides it.

**Adult DRIs** (NASEM; summarized by [NIH ODS](https://ods.od.nih.gov/); sodium/potassium 2019:
[NAP 25353](https://nap.nationalacademies.org/catalog/25353)). Format is male / female.

| Nutrient | 19–30 | 31–50 | 51–70 | 71+ | UL (adults) |
|---|---|---|---|---|---|
| Calcium (mg) | 1000 / 1000 | 1000 / 1000 | 1000 / 1200 | 1200 / 1200 | 2500 (≤50), 2000 (51+) |
| Iron (mg) | 8 / 18 | 8 / 18 | 8 / 8 | 8 / 8 | 45 |
| Vitamin D (µg; 1 µg = 40 IU) | 15 / 15 | 15 / 15 | 15 / 15 | 20 / 20 | 100 |
| Magnesium (mg) | 400 / 310 | 420 / 320 | 420 / 320 | 420 / 320 | 350 (supplements only) |
| Zinc (mg) | 11 / 8 | 11 / 8 | 11 / 8 | 11 / 8 | 40 |
| Potassium (mg, AI) | 3400 / 2600 | same | same | same | none |
| Sodium (mg) | AI 1500; **CDRR 2300** (reduce if above) | same | same | same | (CDRR replaces UL) |
| Vitamin A (µg RAE) | 900 / 700 | same | same | same | 3000 (preformed) |
| Vitamin C (mg) | 90 / 75 (+35 smokers) | same | same | same | 2000 |
| Folate (µg DFE) | 400 | same | same | same | 1000 (synthetic) |
| Vitamin B12 (µg) | 2.4 | same | same | same | none |
| Vitamin B6 (mg) | 1.3 / 1.3 | 1.3 / 1.3 | 1.7 / 1.5 | 1.7 / 1.5 | 100 |
| Vitamin E (mg) | 15 | same | same | same | 1000 (supplemental) |
| Vitamin K (µg, AI) | 120 / 90 | same | same | same | none |
| Choline (mg, AI) | 550 / 425 | same | same | same | 3500 |

- **Added sugar:** daily reference upper limit is < 10% of kcal (WHO 2015,
  [link](https://www.who.int/publications/i/item/9789241549028); DGA 2020–2025; FDA Daily Value;
  `DAILY_REFERENCE_FRACTION.addedSugars = 0.1` in `micros.ts`). The AHA suggests ≤ 25 g (women) / 36 g (men).
  *Dietary Guidelines for Americans, 2025–2030* (10th ed., released 2026-01-07,
  [DGA.pdf](https://www.realfood.gov/documents/DGA.pdf), pp. 4–5; accessed 2026-12-08, linked from
  [dietaryguidelines.gov](https://www.dietaryguidelines.gov/)) states that no amount of added sugars is recommended
  and sets a per-meal cap of **≤ 10 g added sugars per meal** (`DGA_2025_ADDED_SUGAR_MAX_PER_MEAL_G = 10`).
- **Saturated fat:** < 10% of kcal; DGA 2025–2030 keeps this.
- **Cholesterol:** no numeric limit.
- **How to present:** a range with the RDA/AI as the goal and the UL as a "high" marker. Never colour intake above
  the RDA red unless it exceeds the UL or CDRR.
- **Population caveat:** these are population values for healthy people. Show a "conditions may change your needs"
  note (for example, chronic kidney disease affects potassium and protein).
- **Licensing:** DRI values are US-government facts that are free to use.

### 6. Water
- NASEM AI for **total** water (food plus drinks): 3.7 L men / 2.7 L women. About 80% comes from drinks, so
  **about 3.0 L / 2.2 L from beverages** ([NAP 10925](https://nap.nationalacademies.org/catalog/10925)).
  - EFSA's figures are lower: 2.5 / 2.0 L total ([doi](https://doi.org/10.2903/j.efsa.2010.1459)).
  - Pregnancy: 3.0 L total. Lactation: 3.8 L total.
- **Default beverage goal:** 3.0 L (male equation) / 2.2 L (female) / 2.6 L (neither). Users can turn it off.
  - Exercise add-on: +0.5 L per hour of training (sweat rates vary from 0.5 to 2 L/h).
  - The ACSM 2007 fluid stand (Sawka et al., MSSE 39:377) aims to keep exercise body-mass loss below 2%.
- **Copy:** "Most healthy adults can drink to thirst; this is a reference amount." Don't use "8×8",
  "half your bodyweight in ounces", or detox claims, and don't count caffeinated drinks as negative.

### 7. Exercise energy
- **MET method** (2024 Adult Compendium, Herrmann et al., JSHS, [pacompendium.com](https://pacompendium.com/)):
  - **Net** kcal = `(MET − 1) · RMR_kcal_per_hour · hours`, where `RMR_kcal_per_hour = BMR/24`.
  - The standard formula `MET·kg·h` assumes 1 kcal/kg/h. That overstates energy for most adults; for the 90 kg
    example it is 90 vs 78 kcal/h.
  - Always subtract 1 MET, because resting energy is already counted in TDEE.
- **Resistance training** (2024 Compendium): code 02054 "multiple exercises, 8–15 reps" = **3.5 MET**; 02052
  squats/deadlifts = 5.0; 02050 powerlifting/bodybuilding, vigorous = 6.0. Default: 3.5 × session duration.
  - Example: 60 min, BMR 1,880 → net (2.5 × 78.3) = **196 kcal**.
- **Steps:** walking net cost ≈ **0.5 kcal/kg/km**, derived from the ACSM walking equation (0.1 mL O₂/kg/m, about
  5 kcal/L). Running ≈ 1.0 kcal/kg/km.
  - Prefer HealthKit distance. Otherwise estimate single-step length ≈ `0.414 × height` **(heuristic)**, which sits
    within the peer-reviewed comfortable walking step-length/stature range of `0.38–0.42` (Öberg, Karsznia & Öberg
    1993, *J Rehabil Res Dev*; Bohannon 1997, *Age Ageing*; Hollman, McDade & Petersen 2011, *Gait & Posture*;
    checked via PubMed 2026-12-08). Biomechanically `0.414 × height` is one **step length** (a stride is two steps,
    ~`0.75–0.85 × height`), so multiplying by `steps` is right; code keeps the `strideHeightFraction` identifier in
    `packages/core/src/nutrition/exercise-energy.ts`.
  - Example: 80 kg, 1.78 m tall, 10,000 steps ≈ 7.37 km → **≈ 295 kcal net**.
- **Wearable "active energy"** errors are 27–93% (Shcherbina 2017, [doi](https://doi.org/10.3390/jpm7020003)).
  Show it, but don't trust it for budgets.
- **Double-counting design (recommended):**
  1. **Adaptive mode (default after warm-up):** the weight trend already captures all expenditure. Exercise and steps
     are shown for information only and are **never added**.
     - Optional "training-day carb cycling" moves calories between days while keeping the weekly total unchanged.
  2. **Static mode:** the user picks either (a) a PAL that *includes* exercise, with no add-back (default), or
     (b) PAL 1.4 (activity excluding workouts) plus **50%** of net logged exercise kcal.
     - Never apply both. If HealthKit steps are used, PAL is fixed at 1.4 and steps feed the add-back.

## Training

### 8. Estimated 1RM
| Formula | e1RM (w = load, r = reps) | 100 kg × 5 |
|---|---|---|
| **Epley** (1985) | `w·(1 + r/30)` | 116.7 |
| Brzycki (1993) | `w·36/(37 − r)` | 112.5 |
| Lombardi | `w·r^0.10` | 117.5 |
| Mayhew et al. (1992) | `100w/(52.2 + 41.9·e^(−0.055r))` | 119.0 |
| Wathan (1994) | `100w/(48.8 + 53.8·e^(−0.075r))` | 116.6 |

- **Accuracy:**
  - LeSuer et al. 1997 (JSCR 11:211; ≤ 10 reps to failure): Mayhew and Wathan were the most accurate for bench, and
    only Wathan was accurate for squat. All equations underestimated the deadlift.
  - Error grows above about 10 reps (Reynolds et al. 2006, JSCR).
  - Epley and Brzycki agree exactly at r = 10.
- **Rules:**
  - r = 1 → e1RM = w. Epley would give 1.033w, so special-case it.
  - Sets with r > 12 are excluded from e1RM and strength scoring. They still count for volume.
  - Warm-ups and sets with w = 0 are excluded.
  - Bodyweight exercises use system load: `BW·k_bw + added`. Use k_bw = 1.0 for pull-ups and dips; push-ups are not
    scored.
- **RPE/RIR-based e1RM (RTS / Tuchscherer table):** `e1RM = w / pct(r + (10 − RPE))`. The table depends only on
  "effective reps" = reps + RIR (Zourdos 2016 RIR-based RPE, [doi](https://doi.org/10.1519/JSC.0000000000001049)) and
  stops at 12 reps @ RPE 6.5 (15.5 effective reps = 58.6%; the official RTS chart has no RPE 6.0 / 16-rep row):

| Effective reps | 1 | 1.5 | 2 | 2.5 | 3 | 3.5 | 4 | 4.5 | 5 | 5.5 | 6 | 6.5 | 7 | 7.5 | 8 | 8.5 |
|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|---|
| %1RM | 100 | 97.8 | 95.5 | 93.9 | 92.2 | 90.7 | 89.2 | 87.8 | 86.3 | 85.0 | 83.7 | 82.4 | 81.1 | 79.9 | 78.6 | 77.4 |
| **Effective reps** | **9** | **9.5** | **10** | **10.5** | **11** | **11.5** | **12** | **12.5** | **13** | **13.5** | **14** | **14.5** | **15** | **15.5** | | |
| %1RM | 76.2 | 75.1 | 73.9 | 72.3 | 70.7 | 69.4 | 68.0 | 66.7 | 65.3 | 64.0 | 62.6 | 61.3 | 59.9 | 58.6 | | |

- **Example:** 100 kg × 5 @ RPE 8 → effective reps 7 → 81.1% → **e1RM 123.3 kg**. Epley gives 116.7 because it
  assumes the set was taken to failure.
- **Which to use:**
  - RPE or RIR logged (reps 1–12) → table (`e1rm.ts` stops at 15.5 effective reps and clamps easier logged sets with
    RPE < 6.5 / RIR > 3.5 to `minRpe = 6.5` so e1RM stays monotone in RIR).
  - No RPE/RIR logged → Epley. Show "e1RM ± ~5%".
  - Optionally offer a per-user calibration from real 1RM tests.
- **Data provenance:** all 30 entries (1.0–15.5 effective reps) were verified cell for cell on 2026-12-08 against
  Mike Tuchscherer, *Customizing Your RPE Chart*, Reactive Training Systems
  ([RTS](https://store.reactivetrainingsystems.com/blogs/advanced-concepts/customizing-your-rpe-chart), embedded
  `E1RM-TABLE-1024x322.png`; `docs/qa/Q3-4.md`). Numeric facts are generally not copyrightable, and we attribute
  "RTS".

### 9. Strength standards & strength score
**Allometric normalization (DOTS).** DOTS is the IPF/BVDK 2019 replacement for Wilks; the coefficients also appear in
the OpenPowerlifting `coefficients` module ([gitlab.com/openpowerlifting](https://gitlab.com/openpowerlifting/opl-data)):
```
P(bw) = a + b·bw + c·bw² + d·bw³ + e·bw⁴ ;   DOTS = liftKg · 500 / P(bw)
Men   (bw clamped to 40–210 kg): a −307.75076, b 24.0900756, c −0.1918759221, d 0.0007391293, e −0.000001093
Women (bw clamped to 40–150 kg): a −57.96288,  b 13.6175032, c −0.1126655495, d 0.0005158568, e −0.0000010706
```
- **Test values:**
  - Men: P(60) = 592.387, P(80) = 725.114, P(100) = 812.327.
  - Women: P(60) = 451.041.
  - A man at 80 kg with a 600 kg total → **DOTS 413.73**.
- **IPF GL alternative:** `GL = total·100/(A − B·e^(−C·bw))`. Classic men: A 1199.72839, B 1025.18162,
  C 0.00921. Same example → GL 84.62.
  - Coefficients for women and for equipped lifting are in the IPF GL documentation
    ([powerlifting.sport](https://www.powerlifting.sport)) **(not reproduced here; unverified)**.
- We use DOTS because it is a simple closed-form polynomial with per-sex coefficients.

**Proposed scoring model (transparent; all parameters shown in-app):**
1. **Exercise strength** `E_x(t) = max over sets s in the last 180 days of e1RM_s × decay(t − t_s)`.
   - `decay(Δ) = 1` for Δ ≤ 21 days, otherwise `max(0.85, 0.99^((Δ − 21)/7))`. This is about 1% per week after a
     3-week grace period, with a floor of 85%.
   - Basis: detraining meta-analyses show strength is maintained for about 3 weeks and then declines (Bosquet 2013,
     Scand J Med Sci Sports). The exact rate is a **(heuristic)**.
   - Taking the best decayed value means **adding weight while doing fewer reps, or swapping exercises, never drops
     the score**. Both are documented Caliber flaws (see `caliber.md`).
2. **Anchor equivalence:** `e1RM_anchor = E_x · k_x`, where k_x converts a variation to its anchor lift
   **(heuristic seed, to be calibrated with in-app paired data)**:
   - DB bench, sum of both dumbbells → bench: 0.80
   - Incline barbell → bench: 0.85
   - Front squat → back squat: 0.80
   - RDL → deadlift: 0.75
   - Lat pulldown → pull-up system load: 0.90
   - Machines are not scored in v1; they count for volume only.
3. **Reference-equivalent ratio:** `R = e1RM_anchor · P(BW_ref)/P(BW) / BW_ref`, with BW_ref = 80 kg (men) or 60 kg
   (women). BW is the current trend weight.
4. **Level score:** thresholds t₁…t₅ (Beginner, Novice, Intermediate, Advanced, Elite) are applied as follows:
   - R < t₁ → `100·R/t₁`.
   - tᵢ ≤ R < tᵢ₊₁ → `100·i + 100·(R − tᵢ)/(tᵢ₊₁ − tᵢ)`.
   - R ≥ t₅ → `min(600, 500 + 100·(R − t₅)/(t₅ − t₄))`.
5. **Muscle-group score** = max over the group's scored exercises. Groups: Legs (quads/hams sub-scores), Back, Chest,
   Shoulders, Arms.
6. **Overall** = Σ wg·Sg over all five groups (Σ wg = 1), with weights Legs 0.40, Back 0.20, Chest 0.15,
   Shoulders 0.13, Arms 0.12. A group with no scored data counts as Sg = 0.
   - Weighting follows muscle mass: the lower body holds about 55% of skeletal muscle (Janssen 2000,
     [doi](https://doi.org/10.1152/jappl.2000.89.1.81)). The exact numbers are a heuristic.
   - Show coverage, e.g. "4/5 groups". Until all five groups are scored, show the overall as "Building · n/5
     groups" with no level label, and name newly scored groups after a workout.
   - **Amended 2026-12-06 (B1b review, coordinator decision):** the first draft divided by the weights of the groups
     that have data. That made the overall drop when a group was trained for the first time (squat only 351.6 →
     300.2 after a first curl), which breaks the PR-1 promise and rewards skipping muscle groups. Counting unscored
     groups as 0 keeps the overall monotone in every set the user logs.
7. **Update cadence:** recompute after every workout. No weekly batch.

**Seed thresholds, as ratios of e1RM to bodyweight at the reference weight (heuristic, NOT from literature):**

| Lift | Men t₁–t₅ | Women t₁–t₅ |
|---|---|---|
| Back squat | 0.75 / 1.00 / 1.50 / 2.00 / 2.50 | 0.50 / 0.75 / 1.10 / 1.50 / 1.90 |
| Bench press | 0.50 / 0.75 / 1.10 / 1.50 / 1.90 | 0.25 / 0.45 / 0.65 / 0.90 / 1.15 |
| Deadlift | 1.00 / 1.25 / 1.75 / 2.25 / 2.75 | 0.60 / 0.90 / 1.30 / 1.75 / 2.20 |
| Overhead press | 0.35 / 0.50 / 0.70 / 0.90 / 1.15 | 0.20 / 0.30 / 0.45 / 0.60 / 0.75 |
| Pull-up (system load) | 0.85 / 1.00 / 1.25 / 1.50 / 1.75 | 0.60 / 0.80 / 1.00 / 1.20 / 1.40 |
| Barbell row | 0.50 / 0.65 / 0.90 / 1.20 / 1.50 | 0.30 / 0.40 / 0.60 / 0.80 / 1.00 |
| Barbell curl | 0.25 / 0.40 / 0.55 / 0.75 / 0.95 | 0.15 / 0.25 / 0.35 / 0.50 / 0.65 |

- **Worked example:** man, 90 kg, bench e1RM 105 kg. The raw ratio is 1.167. R = 105 × 725.114/773.275/80 = **1.231**
  → score 300 + 100 × (1.231 − 1.10)/0.40 = **333** (Intermediate). Squat e1RM 150 kg → R 1.758 → **352**.
- **Licensing:**
  - Strength Level, ExRx/Kilgore and Symmetric Strength tables are proprietary. **Do not copy them.**
  - OpenPowerlifting data are **public domain** ([openpowerlifting.org/data](https://www.openpowerlifting.org/data);
    attribution appreciated). Its code is AGPLv3, so we should not copy the code.
  - Calibration plan: map the t₄–t₅ squat/bench/deadlift thresholds to percentiles of DOTS-normalized raw
    competition lifts. Set the lower tiers from opt-in anonymized in-app data once the user base is large enough.
- **Age adjustment** (masters coefficients such as McCulloch/Foster) is optional. Values are **(unverified)**; see Open
  questions.

### 10. Progression algorithms
**Increments (defaults; user-editable per exercise and per gym profile):**

| Equipment | Default increment | Notes |
|---|---|---|
| Barbell, lower body (squat, deadlift) | 2.5 kg / 5 lb | Novice linear progression may use 5 kg / 10 lb for the first 4–6 weeks |
| Barbell, upper body | 2.5 kg / 5 lb | Switch to 1.25 kg / 2.5 lb if microplates are owned and the lift has stalled |
| Dumbbell | next available DB (typically +2 kg / +2.5 kg / +5 lb per hand) | Relative jumps are large, so prefer wider rep ranges |
| Machine (stack) / cable | 5 kg / 10 lb (stack) · 2.5 kg (cable) | Store per machine |
| Bodyweight | +1 rep up to 12–15, then +2.5 kg added load | Or move to a harder variation |

- ACSM 2009 progression stand ([doi](https://doi.org/10.1249/MSS.0b013e3181915670)) supports 2–10% load increases
  when the lifter exceeds the target reps. Our rule: `increment = max(smallestIncrement, roundLoad(0.025·load))`.

```
doubleProgression(ex, last):            # default for hypertrophy templates (e.g. 3×8–12 @ RIR 2)
  working = last.sets where !warmup
  if all(s.reps >= ex.repMax for s in working) and (s.rir unknown or min(s.rir) >= ex.targetRIR − 1):
       return {load: last.load + inc(ex), reps: ex.repMin}
  if any(s.reps < ex.repMin for s in working):
       ex.misses += 1
       if ex.misses >= 2: ex.misses = 0; return {load: roundLoad(last.load·0.90), reps: ex.repMin}
       return {load: last.load, reps: same}
  ex.misses = 0
  return {load: last.load, reps: each set +1 toward repMax}

linearProgression(ex, last):            # novice strength (e.g. 3×5)
  if all sets hit target reps: load += inc(ex)
  else ex.fails += 1; if ex.fails == 3: load = roundLoad(load·0.90); fails = 0

rpeAutoregulation(ex, plan):            # plan: reps r, target RPE T
  e1 = EWMA(α=0.5) of session RPE-table e1RMs (fall back to Epley)
  topSet = roundLoad(e1 · pct(r + 10 − T))
  after top set with logged RPE L:
     adj      = clamp(−0.02 · (L − T)/0.5, −0.10, +0.10)   # −2% per half RPE above target, +2% per half below
     backoffs = roundLoad(topSet · (1 + adj))
```
- RPE-based loading performs as well as or slightly better than %1RM loading (Helms et al. 2018, Front Physiol,
  [doi](https://doi.org/10.3389/fphys.2018.00247)).
- **Deload triggers:**
  - **(a) Exercise stall:** no e1RM gain of at least 1% over 3 exposures, or 2 consecutive missed sessions →
    exercise reset to −10%.
  - **(b) Global fatigue:** at least 2 of these 3 signals over 14 days: e1RM ≥ 5% down on 2 or more main lifts;
    mean RPE at a matched load up ≥ 1; low readiness on 3 or more sessions → suggest a deload week.
  - **(c) Scheduled:** every 4–6 weeks. Bell et al. 2023 (Sports Med Open) Delphi consensus: about 7 days; cut
    volume by fewer sets and/or reps; raise RIR or lower %1RM; keep the main lifts.
  - Our deload prescription: sets −50%, load −10% (or RIR +3), for 1 week.

### 11. Volume & recovery
- **Dose-response:** Schoenfeld, Ogborn & Krieger 2017 (J Sports Sci, [doi](https://doi.org/10.1080/02640414.2016.1210197))
  found a graded effect: each extra weekly set added about 0.37% growth, and ≥ 10 sets/week beat < 5 (9.8% vs 5.4%).
- **Fractional counting:** Pelland, Remmert, Robinson, Hinson & Zourdos (*Sports Medicine*, 2025/26; meta-regression
  of 67 studies) found that counting **indirect sets as 0.5** fit the data best.
  - Hypertrophy shows diminishing returns: about 4 sets/week is the minimum effective dose, 5–10 is most efficient,
    11–18 intermediate, 19+ lower efficiency.
  - Strength plateaus sooner. Frequency helps strength but not hypertrophy (once volume is equated).
- **App defaults:**
  - Weekly hard sets per muscle (RIR ≤ 4; warm-ups excluded) = direct sets + 0.5 × indirect sets.
  - Target 10, green band 6–20. Above 20, show a note: "more volume, diminishing returns".
  - Practitioner landmarks (MEV/MAV/MRV, Renaissance Periodization) such as chest 8 / 12–20 / 22 and quads
    8 / 12–18 / 20 are **(practitioner heuristics, unverified)**. Use them as tooltips, not limits.
- **Frequency:** ≥ 2 sessions per muscle per week (Schoenfeld 2016 meta). Volume-equated frequency matters little for
  size (Schoenfeld 2019).
- **Rest timer defaults:**
  - Compound strength (≤ 5 reps): 3:00.
  - Compound hypertrophy: 2:00.
  - Isolation: 1:30.
  - ≥ 15 reps: 1:00.
  - Basis: ACSM 2009 (2–3 min for core lifts); Schoenfeld 2016 (3 min beat 1 min); Singer et al. 2024 meta (benefit
    above 60 s, none detectable beyond about 90 s for hypertrophy).
- **Freshness model (heuristic, modelled on Fitbod's 0–100% recovery; full recovery in up to about 6–7 days,
  [fitbod.me](https://fitbod.me)):**
  ```
  effort(RIR) = 1.0 (RIR 0–1), 0.85 (2–3), 0.6 (4+); warm-ups 0
  f_i = share(muscle) · effort      # share: primary 1.0, secondary 0.5
  F_m(t) = Σ f_i · exp(−(t − t_i)/τ_m)
  τ: large (quads, hams, glutes, back) 36 h; medium (chest, delts) 30 h; small (arms, calves, abs) 24 h
     ×1.25 during the user's first 8 weeks (repeated-bout effect)
  freshness_m = 100 · clamp(1 − F_m/10, 0, 1)
  ```
  - Example: 10 hard quad sets → 0% fresh immediately, 49% at 24 h, 74% at 48 h, 86% at 72 h.
  - Users can reset a muscle to 100%.
  - Basis: MPS stays elevated for 24–48 h and strength recovers within 48–72 h after heavy sessions. The model is not
    validated; label it as "estimate".

### 12. Warm-up sets & plate math
```
warmups(W, bar, kind):                 # W = first working load
  if kind == dumbbell or machine: return W >= 2·minInc ? [round(0.5W) × 10] : []
  if W <= bar + 10kg: return [bar × 8]
  steps = [(bar,10), (0.40,5), (0.60,3), (0.80,2)] + ((0.90,1) if workingReps <= 3)
  out=[]; prev=0
  for (p,reps) in steps:
     load = p is bar ? bar : max(bar, roundNearest(p·W))
     if load <= prev or load >= W − inc: continue
     out.append(load × reps); prev = load
  return out
```
Example: W = 140 kg, 20 kg bar → 20×10, 55×5, 85×3, 112.5×2, then 140.

**Plate math:**
- `perSide = (target − bar − 2·collar)/2`, where collar = 0 by default (or 2.5 kg for competition collars).
- With unlimited standard plates, greedy (largest first) is exact.
- With a **limited inventory**, greedy can fail. Example: pairs {25×1, 20×2}, perSide 40 → greedy takes 25 and gets
  stuck, while 20 + 20 works. So we use a bounded-knapsack DP in integer units of the smallest plate that minimizes
  plate count, falling back to the nearest achievable load below *and* above.
- **Plate sets:**
  - kg: 25, 20, 15, 10, 5, 2.5, 1.25 (+0.5, 0.25 change plates).
  - lb: 45, 35, 25, 10, 5, 2.5 (+1.25).
- **Bars:** 20 kg / 45 lb (men's), 15 kg / 35 lb (women's), 10 kg (technique), EZ ~7–12 kg, trap bar ~25 kg. Gym
  profiles store actual bar weights.
- **Examples:** 140 kg → 25 + 25 + 10 per side. 112.5 kg → 25 + 20 + 1.25. 315 lb → 45 × 3. 185 lb → 45 + 25.
- **Rounding:** the loadable step is 2 × the smallest plate (2.5 kg / 5 lb). Prescriptions and warm-ups round to the
  nearest step (ties go down).
- **Units:**
  - Store the value *and unit as entered* (225 lb stays 225 lb). Convert only for display and computation, using
    1 lb = 0.45359237 kg, to avoid drift on round-trips.
  - Keep e1RM at full precision and round only for display (kg 0.5, lb 1).

## Safety & ethics

### 13. Safety & eating-disorder-aware design
- **Floors and caps:** these are the §3 limits. The calorie floor and rate caps are enforced in the UI and in
  sync/server validation. Going below the floor requires an explicit acknowledgement and is never the default.
  - If the 7-day average logged intake stays below the floor for 14 days, show a gentle check-in with support
    resources instead of praise.
- **Language and visuals:**
  - No "good/bad/cheat" foods, "earn"/"burn off", red "over budget" alarms, failure streaks, or "if every day were like
    today you'd weigh X" projections. Use neutral colours for amounts above target.
  - Present weight as a smoothed trend.
  - Offer **"numbers-light" mode**: hide calories and weight, and track habits, protein and training only.
  - Never celebrate rapid loss.
- **Minors:**
  - Respect the App Store age rating and COPPA (minimum 13).
  - Under 18: no deficit targets, BMI goals or rate settings. Offer training and maintenance-energy education only.
- **Pregnancy and lactation:** a toggle that disables deficits and shows IOM energy increments: +0 / +340 / +452 kcal
  in trimesters 1–3, and +330 (0–6 months) / +400 (7–12 months) during lactation (IOM 2005). Point to clinician-guided
  gestational weight-gain ranges (IOM 2009, [NAP 12584](https://nap.nationalacademies.org/catalog/12584)).
- **Disclaimers:**
  - Show "Not medical advice" at onboarding and next to targets.
  - Recommend clinician input for diabetes (insulin/sulfonylureas plus deficits), kidney disease (protein/potassium),
    a history of eating disorders, and GLP-1 medication users (protein emphasis, slower loss is fine).
  - Stay within the FDA *General Wellness* policy
    ([fda.gov](https://www.fda.gov/regulatory-information/search-fda-guidance-documents/general-wellness-policy-low-risk-devices))
    by making no disease claims. Meet App Store guideline 1.4.1
    ([apple.com](https://developer.apple.com/app-store/review/guidelines/)).
- **Training safety:** label e1RM as an estimate and never prompt true 1RM testing. Cap automatic load jumps at 10%
  per session. Pain or injury flags pause progression for that exercise.
- **What reputable apps do:**
  - MyFitnessPal enforces the 1,200/1,500 floors.
  - MacroFactor limits rates and uses neutral, "adherence-neutral" copy.
  - Help centres point users to eating-disorder resources. The NEDA helpline closed in 2023, so Castiron ships a
    maintained per-country list (`apps/web/src/features/targets/wellbeing/resources.ts`, all four HTTP 200 on
    2026-12-08, `docs/qa/Q3-4.md`): ANAD (US, [anad.org](https://anad.org/)), Beat (UK,
    [beateatingdisorders.org.uk](https://www.beateatingdisorders.org.uk/)), Butterfly Foundation (AU,
    [butterfly.org.au](https://butterfly.org.au/)), and NEDIC (CA, [nedic.ca](https://nedic.ca/)).

## Open questions
1. **Seed strength thresholds and k_x coefficients** are our own heuristics. Approve them for v1, or fund a
   calibration task using OpenPowerlifting percentiles plus a beta cohort?
2. **Age normalization** of the Strength Score: include masters coefficients (need a verified source) or show
   age-group percentiles only?
3. **Minimum age** for nutrition targets: 13 with no deficits (proposed), 16, or 18?
4. **"Neither" equation sex:** OK to average the constants and floors (−78 kcal; 1,350 kcal floor)?
5. **Static-mode default:** "PAL includes exercise" (proposed) vs MyFitnessPal-style add-back. This is a product call.
6. **Resolved (2026-12-08, Q3-4):** the **DGA 2025–2030 added-sugar figure** (≤ 10 g/meal, `DGA.pdf` pp. 4–5; §5)
   and the official **RTS chart** (1–15.5 effective reps; §8) were verified against primary sources (`docs/qa/Q3-4.md`).
7. **Adaptive TDEE parameters** (κ = 1.5, 15% prior SD, ±5%/week clamp) should be tuned on real opt-in data. Do we
   want an anonymized telemetry opt-in for this?
8. **Freshness model:** ship in v1 (labelled as an estimate) or defer?
