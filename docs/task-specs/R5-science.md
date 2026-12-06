# Task R5 — Domain science: nutrition & training algorithms

Read `AGENTS.md`, then `docs/task-specs/_research-common.md`, and follow both exactly.
You share the coordinator's worktree: do NOT commit/stash/reset/switch branches. Edit only:
`docs/research/science.md` (deliverable) and `docs/notes/R5.md` (note).

## Goal
The exact formulas, defaults and algorithms our app will implement, with primary-literature citations, so engineers
can code them without further research. **Correctness is critical**: give exact equations with units, worked numeric
examples, valid input ranges, and edge cases. Prefer position stands/meta-analyses (ISSN, ACSM, IOM/NASEM DRIs,
Helms et al., Schoenfeld et al.) over blogs. Target 2,500–4,500 words.

## Required sections (after the Executive summary)
### Nutrition
1. **BMR/RMR equations** — Mifflin-St Jeor (default), Katch-McArdle (when body fat % known), others briefly;
   activity multipliers (PAL) and how to present them; worked examples (metric + imperial).
2. **Adaptive TDEE (expenditure) estimation** from logged intake + weight trend (MacroFactor-style): weight-trend
   smoothing (EWMA with specific alpha / Kalman / linear regression over a window), energy density of tissue change
   (7,700 kcal/kg is a simplification — what better models say, e.g. Hall 2008/2011, Forbes), handling missing
   logging days and partial logging, warm-up period before trusting the estimate, bounds/clamping, update cadence.
   Give a concrete, implementable algorithm (pseudo-code) with defaults and a worked example over ~3 weeks.
3. **Goal setting** — safe rates of loss/gain (% bodyweight/week), calorie target from TDEE and rate, minimum
   calorie floors and when to warn, maintenance phases/diet breaks.
4. **Macro targets** — protein (g/kg ranges for deficit/maintenance/surplus; lean-mass based option), fat minimum,
   carbs as remainder, fiber (14 g/1000 kcal), presets (balanced, high-protein, low-carb, keto) with rationale.
5. **Micronutrients** — which DRIs to track by default (RDA/AI and UL), by sex/age bands; sodium, potassium, fiber,
   sugar (added sugar guidance), saturated fat; source tables (NASEM DRI).
6. **Water** — evidence-based default targets and how to present them (no pseudo-science).
7. **Exercise energy** — MET method (2024 Adult Compendium of Physical Activities), resistance training energy cost,
   steps → kcal, and the **double-counting problem** when combining tracked exercise with adaptive TDEE (recommend a
   design that avoids it).
### Training
8. **Estimated 1RM** — Epley, Brzycki, Lombardi, Mayhew, Wathan; accuracy by rep range (cap at ~10–12 reps);
   RPE/RIR-based e1RM (Tuchscherer/RTS table) with the table values; which to use by default.
9. **Strength standards & a strength score** — how to build a Caliber-like "strength score": bodyweight-relative
   standards by sex/age (e.g. published standards or allometric scaling like Wilks/DOTS/IPF GL — give exact DOTS
   coefficients), per-muscle-group scoring by mapping exercises to muscle groups, score decay with inactivity.
   Propose a transparent, defensible scoring model with formulas. Note licensing of any standards data used.
10. **Progression algorithms** — linear progression, double progression (rep ranges), RPE/RIR autoregulation,
    load increment rules by exercise type (barbell/dumbbell/machine), deload triggers (stalls, fatigue), with
    pseudo-code.
11. **Volume & recovery** — weekly sets per muscle (MEV/MAV/MRV ranges, Schoenfeld 2017 dose-response),
    fractional counting for secondary muscles, frequency, rest intervals by goal, a simple muscle "freshness"
    model (e.g. Fitbod-style recovery) with defaults.
12. **Warm-up sets & plate math** — warm-up ramp scheme algorithm, plate-loading algorithm (kg and lb plates,
    bar weights), rounding rules.
### Safety & ethics
13. **Safety & eating-disorder-aware design** — calorie floors, rate caps, language guidelines, minors, pregnancy,
    medical disclaimers; what reputable apps do.
14. `## Open questions`.
