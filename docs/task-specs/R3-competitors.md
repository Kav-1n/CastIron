# Task R3 — Competitors, shortcomings & opportunity map

Read `AGENTS.md`, then `docs/task-specs/_research-common.md`, and follow both exactly.
You share the coordinator's worktree: do NOT commit/stash/reset/switch branches. Edit only:
`docs/research/competitors.md` (deliverable) and `docs/notes/R3.md` (note).
If `docs/research/caliber.md` / `myfitnesspal.md` exist, skim their Executive summaries to avoid duplication.

## Goal
Find the best-in-class pattern for every capability a combined training + nutrition app needs, and the unmet
needs users have that neither Caliber nor MyFitnessPal solves.

## Required sections (after the Executive summary)
1. **Competitor profiles** (short, ~120 words each: positioning, standout features, pricing 2026, top complaints):
   Nutrition — MacroFactor, Cronometer, Lose It!, Yazio, Lifesum, Carbon Diet Coach, Foodvisor/Cal AI-style photo
   apps. Training — Hevy, Strong, Fitbod, JEFIT, Boostcamp, Alpha Progression, RP Hypertrophy, Liftosaur.
   Open source — wger, OpenScale, any notable OSS loggers. Platform — Apple Fitness/Health.
2. **Capability matrix** — rows = capabilities (fast food logging, food DB accuracy, barcode, photo/AI logging,
   recipes, adaptive calorie targets, micronutrients, workout logging speed, program generation/adaptation,
   progression guidance, strength scoring, body metrics, habit/coaching, offline, cross-device/web, data export,
   privacy, price), columns = apps; mark best-in-class per row and say WHY it is best.
3. **Best-in-class patterns** — for each capability, the specific UX/algorithm pattern worth adopting
   (e.g. MacroFactor's adaptive expenditure & "timeline" logging, Hevy's set-row entry and previous-values hints,
   Strong's rest timer, Cronometer's verified data, Fitbod's muscle recovery heatmap). Be concrete.
4. **Unmet needs & pain points** — synthesize from Reddit/App Store threads (e.g. people asking for "MyFitnessPal +
   Hevy in one app", complaints about juggling two apps, double-counting exercise calories, paywalls, ads, privacy).
   Rank by how often they appear; link evidence.
5. **AI features landscape 2025–2026** — photo/voice/text meal logging accuracy, LLM coaching; what users like and
   distrust; what is feasible with free/on-device or no-AI approaches (we cannot pay for AI APIs).
6. **Opportunity map for our app** — the 10–15 highest-leverage differentiators, each: user problem, our solution,
   which competitor does it best today, effort (S/M/L).
7. `## Open questions`.
