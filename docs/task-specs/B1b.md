# B1b — Core domain math: nutrition, training, body, quick add

Common rules: `docs/task-specs/_build-common.md` (read it first).
- Model: codex high (fallback: claude-opus-5-5-high).
- Worktree: your own child worktree; commit there.
- Setup: `. .\scripts\env.ps1; npm ci` in your worktree. Worktrees don't share `node_modules`.

## Goal
Implement every calculation Castiron needs, from `docs/research/science.md` and the PRD, as TypeScript in
`packages/core` that is:
- pure;
- versioned;
- tested.

The UI tasks only call these functions; nothing re-implements math in the UI:
- B5: nutrition;
- B6: training;
- B7: onboarding, targets, progress.

## Read
- **`docs/research/science.md`, all 13 sections. It is your spec**: formulas, units, worked examples, heuristics.

  | § | Topic (line) | § | Topic (line) |
  |---|---|---|---|
  | 1 | BMR (31) | 8 | e1RM (278) |
  | 2 | Adaptive TDEE (65) | 9 | Strength score (317) |
  | 3 | Goals (156) | 10 | Progression (389) |
  | 4 | Macros (176) | 11 | Volume & recovery (437) |
  | 5 | Micros (202) | 12 | Warm-ups & plates (474) |
  | 6 | Water (242) | 13 | Safety (510) |
  | 7 | Exercise energy (253) | — | Open questions (543) |

- `docs/PRD.md`:
  - §6.3 NU-4: quick add;
  - §6.5 TG targets (line 149), §6.6 TR training (169), §6.7 PG programs (193), §6.8 PR progress (207), §6.9 BD body
    (221), §6.13 WB wellbeing (261);
  - §7–§9 (lines 271–306).
- `docs/ARCHITECTURE.md`:
  - §2.1–2.2: imports and ownership;
  - §4.1 and §4.8: units, Measure, Nutrients semantics;
  - §4.9: the fields of `checkIns`, `targets`, `settings`, `workouts`, `sets`, `routines`, `programs`, `exercisePrefs`
    and `dayStatus`, so your inputs line up;
  - §6: derived data and caches;
  - §14: the Core domain math row.
- `packages/core/src/schema/common.ts` and `packages/core/src/units/units.ts`. Use them; don't duplicate them.

## Deliverables
All under `packages/core/src/`.

### `nutrition/`
| File | What |
|---|---|
| `energy.ts` | BMR (Mifflin-St Jeor; Katch-McArdle when lean mass is known; the profile's `neither` option), PAL, life-stage additions, kcal↔kJ via `units` |
| `tdee.ts` | The adaptive TDEE estimator of §2: energy-density model, warm-up, smoothing, `sdKcal`, the confidence and source rules. Test vector: the 21-day vector lands on **2,725 kcal** (true value 2,726) |
| `goals.ts` | Goal → rate → daily energy target, floors, the below-floor acknowledgement, the training-day shift |
| `macros.ts` | Macro presets, custom splits, lean-mass mode, rounding rules |
| `micros.ts` | Reference values by profile and life stage (§5). Mark the DGA 2025–2030 added-sugar figure **unverified** unless you confirm it from a primary source |
| `water.ts` | Water target (§6) |
| `exercise-energy.ts` | §7. Exercise must never be double-counted with PAL or adaptive TDEE (the `staticExercise` modes in `targets`) |
| `totals.ts` | Snapshot totals (`per.nutrients × resolvedQty / per.amount`); unit resolution (g/oz/ml/floz/serving/portion → `per.unit`); day totals that keep **absent ≠ 0** |
| `recipes.ts` | Recipe totals from ingredient snapshots, per serving, and per gram of **cooked weight** when `cookedWeightG` is set |
| `validate.ts` | The ±25% plausibility check (4P + 4C + 9F, + 7 × alcohol, against energy) behind "Check the label" |
| `completeness.ts` | The automatic `dayStatus` rule (below) |
| `checkin.ts` | Check-ins (below) |

- **Day totals:** a sum is known only if every entry knows that nutrient. Also return how many entries lack each
  nutrient.
- **`completeness.ts`:** a day "looks incomplete" when its energy is below half the median of the previous 28 logged
  days. Define "logged day", the minimum history, and how a manual `complete` value overrides the rule.
- **`checkin.ts`:**
  - when a check-in is due;
  - the proposed targets, with `inputs` holding `ruleVersion` and every number used (for "why this number");
  - the behaviour PRD TG-7 and WB-5 require.

### `training/`
| File | What |
|---|---|
| `e1rm.ts` | e1RM from weight × reps, with RIR/RPE. Use the RTS RPE table if you can verify it from a primary source, else Epley. Valid only for r ≤ 12; returns null outside the valid range |
| `strength-score.ts` | The Strength Score of science.md §9 (below). Test vectors **333** and **352** |
| `progression.ts` | Double, linear and RPE-based progression; the +10% cap; stall detection derived from sets; deload rules (§10) |
| `volume.ts` | Weekly sets per muscle (a secondary muscle counts 0.5); the freshness/recovery model (vectors **49 / 74 / 86 %**) |
| `warmups.ts` | Warm-up set generation (§12) |
| `plates.ts` | Plate math (below) |
| `rest.ts` | Rest defaults by rest class (`REST_DEFAULTS_SEC` in `common.ts`) and overrides |

- **`strength-score.ts`:**
  - DOTS normalization, with test vector **P(80) = 725.114**.
  - Anchor conversion `kx`. Seeds:

    | Exercise → anchor | `kx` |
    |---|---|
    | DB bench → bench | 0.80 |
    | Incline → bench | 0.85 |
    | Front squat → squat | 0.80 |
    | RDL → deadlift | 0.75 |
    | Lat pulldown → pull-up | 0.90 |

  - Muscle-group weights: Legs 0.40, Back 0.20, Chest 0.15, Shoulders 0.13, Arms 0.12.
  - The rolling window, and the guarantee science.md §9 gives that progressing or swapping exercises can't drop the
    score.
- **`plates.ts`:** a bounded knapsack over the user's plates (in pairs), bar and collars, in kg and lb. Return the
  closest achievable load when the exact one is impossible.

### `body/`
- `trend.ts`: trend weight with the smoothing science.md specifies. Skips `excludeFromTrend` entries and handles gaps.
- `composition.ts`: lean mass and body-fat helpers, used by Katch-McArdle and the lean-mass macro mode.

### `text/`
`quick-add.ts`: the parser for PRD **NU-4**, "Quick add calories with optional protein/carbs/fat and a label".
- Inputs like `450`, `450 kcal 30p 40c 15f`, kJ input, and a free-text label.
- Returns a typed result or a typed error. Never throws on user input.

### Also
- Export lines in each subpath `index.ts`.
- A `CALC_VERSION` constant per module family (nutrition, training, body). Check-ins and derived caches store it
  (ARCH §6). Bump it whenever a formula's output changes.

## Rules
- **Decoupled inputs.** B1 is writing the table schemas in parallel.
  - **Don't import from `schema/tables/*`** or anything else B1 is creating.
  - Define small structural input types per function, holding only the fields it needs.
  - Take canonical metric numbers. Convert `Measure` at the boundary with the `units`/`common.ts` helpers.
  - Document in your note how each table record maps to each input type.
- **Pure functions.**
  - `now`/`today` are passed in; no Date-dependent defaults.
  - Never return NaN or Infinity: return null or a typed error.
- Look up `Nutrients` with `Object.hasOwn` / `Object.entries`, never with `in` or plain indexing that walks the
  prototype.
- **Heuristics.** Every heuristic (strength thresholds, `kx`, freshness constants, conversion coefficients) is a named,
  exported constant. Its doc comment says it is an estimate and cites the science.md section.
- **Files you must not edit:**
  - `nutrition/gtin.ts` and `text/normalize.ts` (B2);
  - `text/username.ts` (B3);
  - anything in `schema/` or `sync/`.

## Tests
- **The §14 Core domain math row.** Every worked example in science.md becomes a test vector, including:
  - Mifflin;
  - DOTS P(80) = 725.114;
  - the 21-day TDEE vector → 2,725 kcal;
  - e1RM and the RPE table;
  - Strength Score 333 and 352;
  - plate math;
  - freshness 49/74/86 %.
- **Property tests** (fast-check):
  - monotonicity where the science says so (e.g. more reps at the same load never lowers e1RM);
  - no NaN;
  - unit round-trips;
  - plate math never uses more plates than the user owns.
- Test titles carry the PRD story id where one applies (`[NU-4] …`).
- Coverage: core ≥ 90% lines.

## Acceptance
- `npm run ci` is green at your final commit.
- `docs/notes/B1b.md` contains:
  - a table: **function → science.md § → test vectors → status** (implemented / estimate / unverified);
  - the record → input mapping;
  - every place where science.md, the PRD and ARCH disagree, with your choice and why.

## Allowed paths
- `packages/core/src/nutrition/**`, except `gtin.ts`.
- `packages/core/src/training/**`.
- `packages/core/src/body/**`.
- `packages/core/src/text/quick-add.ts` and its test.
- The subpath `index.ts` files of those four directories (export lines only).
- `docs/notes/B1b.md`.
