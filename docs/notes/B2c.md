# B2c — bodyweight substitutes and catalog fixes (hand-off note)

Worktree `b2c-bodyweight`, branch `Kav1n/b2c-bodyweight`, base `76253a2`. Worker: Antigravity (a Gemini worker started the task but stopped on capacity errors before changing anything).

## Outcome

- **Preview cells:** 15 empty cells across 10 template exercises became **7** (8 filled, 7 still empty on purpose). All 8 fills are chain picks (`fx:cs-*` at the end of the existing chains); no non-chain fallback pick appears in the preview.
- **3 new exercises** (all `bodyweight`, `none`, `reps`, `needs []`): Pike Push-Up, Prone Y-T-W Raise, Single-Leg Calf Raise.
- **7 exercises reclassified** to real bodyweight with bar/dip needs (6 weighted-tracking, 1 equipment/needs only), via one named heuristic constant plus seven partial `exercises.csv` rows (equipment only) and one `needs.csv` row (`One_Handed_Hang`).
- **B2b follow-ups (Deliverable 3) done:** `Chair_Squat`, the two EZ-bar rows, `Snatch_Balance`.
- **Bodyweight_Mid_Row was deliberately NOT reclassified** (safety, see "Reclassification").
- Catalog **900 → 903**, nothing removed, **11 existing ids changed** (all listed below, all traced to D2/D3).
- ARCHITECTURE §2.1, §11.1 and §11.4 updated (the §11.1 text wrongly said `reports/substitution.json`; the preview and fallback sections live in `reports/exercises.json`).

## Commits

| # | SHA | Subject |
|---|---|---|
| 1 | `5fd330d` | feat(data): add bodyweight substitutes to the catalog and chains |
| 2 | `58729df` | fix(data): reclassify bar and dip-bar exercises as bodyweight |
| 3 | `430f5e4` | fix(data): apply B2b follow-up overrides |
| 4 | `55d95ca` | chore(data): regenerate fixtures and reports |
| 5 | see worker_done | docs: update ARCHITECTURE for B2b and B2c and add the B2c note |

A sixth merge commit of `Kav1n/feat-fitness-nutrition-app` (coordinator-authorised, carries the shared bundle fix 74d0181) follows commit 5. Commit 4 also contains the last csv edit (dropping the `Bodyweight_Mid_Row` row from `exercises.csv`, which commit 2 had added) and its test update in `needs.test.ts`; this was done after the full `data:build` as a late safety decision, then `data:exercises` + `data:fixtures` were rerun.

## Files changed

- `tools/data/curation/additions.csv` (+3 rows), `select.json` (+3 ids, 139 → 142), `exercises.csv`, `needs.csv`.
- `tools/data/src/exercises.ts`: exported `WEIGHTED_BODYWEIGHT_NAME_HEURISTIC`; `inferDefaults` gets an `effectiveEquipment` parameter (see Decisions).
- `packages/core/src/training/substitution.ts`: four chain entries appended at chain ends (no existing member moved), doc comment only otherwise.
- Tests: `tools/data/src/needs.test.ts`, `substitution-report.test.ts` (pinned preview updated, 5 new `[PG-8]` tests).
- Regenerated: `tools/data/fixtures/exercises.json`, `tools/data/reports/{exercises,fixtures,manifest}.json`.
- `docs/ARCHITECTURE.md` (§2.1, §11.1, §11.4 only), this note.

## Base bundle and catalog diff

- Base bundle (built at `76253a2` before any change): `C:\Users\kav1n\AppData\Local\Temp\b2c\base-exercises.json`, 900 items, SHA-256 `6f6fe7558daa3c470d445e3520f79ffc221d7ecf9c0a9628f471853ba63558b9`, equal to `output.sha256` in the base `tools/data/reports/exercises.json` (`exercises.6f6fe7558daa.json`).
- Final bundle `exercises.08c7e2d006ad.json`, SHA-256 `08c7e2d006ad904a6ea684f1bdc3f959337bbb57bb02c90ddb134d01aaf1a2cf` (raw 963,856 B, base 961,026; gzip 162,554 / 161,961; brotli 105,514 / 105,046).
- Diff script (`catdiff.mjs`, kept outside the repo):

```js
import fs from 'node:fs';
const [a, b] = process.argv.slice(2);
const base = new Map(JSON.parse(fs.readFileSync(a, 'utf8')).exercises.map((e) => [e.id, e]));
const next = new Map(JSON.parse(fs.readFileSync(b, 'utf8')).exercises.map((e) => [e.id, e]));
console.log(`base ${base.size} -> new ${next.size}`);
for (const [id, e] of next) if (!base.has(id)) console.log('ADDED', JSON.stringify(e));
for (const id of base.keys()) if (!next.has(id)) console.log('REMOVED', id);
let changed = 0;
for (const [id, e] of next) {
  const o = base.get(id);
  if (!o) continue;
  const diffs = [];
  for (const k of new Set([...Object.keys(o), ...Object.keys(e)])) {
    if (JSON.stringify(o[k]) !== JSON.stringify(e[k])) {
      diffs.push(`${k}: ${JSON.stringify(o[k])} -> ${JSON.stringify(e[k])}`);
    }
  }
  if (diffs.length > 0) { changed++; console.log('CHANGED', id, '|', diffs.join('; ')); }
}
console.log('changed ids:', changed);
```

Output (`node catdiff.mjs base-exercises.json exercises.08c7e2d006ad.json`): 3 added, **none removed**, 11 changed. Every change traces to Deliverable 1, 2 or 3:

```text
ADDED {"aliases":["pike pushup","pike press"],"anchor":null,"bodyweightFraction":0.65,"defaultIncrement":{"kg":0,"lb":0},"equipment":"bodyweight","force":"push","id":"fx:cs-pike-push-up","instructions":["Start on the floor with your hands a little wider than your shoulders, straighten your legs and lift your hips high so your body makes an upside-down V.","Bend your elbows to lower the top of your head toward the floor in a short arc in front of your hands, keeping your hips high and stopping about a hand's width above the floor.","Press the floor away to return to the upside-down V, and end the set if you cannot press back up or your neck starts to take weight."],"kx":null,"level":"intermediate","loadType":"none","mechanic":"compound","movementPattern":"verticalPush","name":"Pike Push-Up","needs":[],"primaryMuscles":["shoulders"],"restClass":"highRep","secondaryMuscles":["triceps","chest"],"trackingMode":"reps","unilateral":false}
ADDED {"aliases":["prone ytw raise","ytw raise"],"anchor":null,"bodyweightFraction":0,"defaultIncrement":{"kg":0,"lb":0},"equipment":"bodyweight","force":"pull","id":"fx:cs-prone-y-t-w-raise","instructions":["Lie face down on the floor with your legs straight, your arms reaching overhead in a Y and your thumbs pointing up.","Lift both arms a few inches without arching your lower back, lower them under control, then repeat with your arms out to the sides in a T and bent into a W; one rep is one lift in each of the three positions.","Keep the movements small and slow, and stop if you feel pinching at the front of either shoulder."],"kx":null,"level":"intermediate","loadType":"none","mechanic":"isolation","movementPattern":"isolationUpper","name":"Prone Y-T-W Raise","needs":[],"primaryMuscles":["shoulders","traps"],"restClass":"highRep","secondaryMuscles":["middle-back"],"trackingMode":"reps","unilateral":false}
ADDED {"aliases":["one leg calf raise","single-leg heel raise"],"anchor":null,"bodyweightFraction":0,"defaultIncrement":{"kg":0,"lb":0},"equipment":"bodyweight","force":"push","id":"fx:cs-single-leg-calf-raise","instructions":["Stand on flat floor beside a wall with your fingertips resting on it for balance, then lift one foot off the floor.","Rise onto the ball of the standing foot as high as you can, pause briefly, then lower the heel back to the floor slowly.","Finish all reps on one leg before switching, and use the wall for balance only rather than pulling on it."],"kx":null,"level":"beginner","loadType":"none","mechanic":"isolation","movementPattern":"isolationLower","name":"Single-Leg Calf Raise","needs":[],"primaryMuscles":["calves"],"restClass":"highRep","secondaryMuscles":[],"trackingMode":"reps","unilateral":true}
CHANGED fx:Chair_Squat | equipment: "machine" -> "smith"; loadType: "stack" -> "plateLoaded"
CHANGED fx:Close-Grip_EZ_Bar_Curl | equipment: "barbell" -> "ezBar"
CHANGED fx:Decline_EZ_Bar_Triceps_Extension | equipment: "barbell" -> "ezBar"
CHANGED fx:Gironda_Sternum_Chins | bodyweightFraction: 0 -> 1; defaultIncrement: {"kg":0,"lb":0} -> {"kg":2.5,"lb":5}; equipment: "other" -> "bodyweight"; loadType: "none" -> "bodyweight"; restClass: "highRep" -> "compound"; trackingMode: "reps" -> "weightReps"
CHANGED fx:Mixed_Grip_Chin | bodyweightFraction: 0 -> 1; defaultIncrement: {"kg":0,"lb":0} -> {"kg":2.5,"lb":5}; equipment: "other" -> "bodyweight"; loadType: "none" -> "bodyweight"; restClass: "highRep" -> "compound"; trackingMode: "reps" -> "weightReps"
CHANGED fx:One_Arm_Chin-Up | bodyweightFraction: 0 -> 1; defaultIncrement: {"kg":0,"lb":0} -> {"kg":2.5,"lb":5}; equipment: "other" -> "bodyweight"; loadType: "none" -> "bodyweight"; restClass: "highRep" -> "compound"; trackingMode: "reps" -> "weightReps"
CHANGED fx:One_Handed_Hang | equipment: "other" -> "bodyweight"; needs: [] -> ["pullUpBar"]
CHANGED fx:Parallel_Bar_Dip | bodyweightFraction: 0 -> 1; defaultIncrement: {"kg":0,"lb":0} -> {"kg":2.5,"lb":5}; equipment: "other" -> "bodyweight"; loadType: "none" -> "bodyweight"; restClass: "highRep" -> "compound"; trackingMode: "reps" -> "weightReps"
CHANGED fx:Rocky_Pull-Ups_Pulldowns | bodyweightFraction: 0 -> 1; defaultIncrement: {"kg":0,"lb":0} -> {"kg":2.5,"lb":5}; equipment: "other" -> "bodyweight"; loadType: "none" -> "bodyweight"; restClass: "highRep" -> "compound"; trackingMode: "reps" -> "weightReps"
CHANGED fx:Side_To_Side_Chins | bodyweightFraction: 0 -> 1; defaultIncrement: {"kg":0,"lb":0} -> {"kg":2.5,"lb":5}; equipment: "other" -> "bodyweight"; loadType: "none" -> "bodyweight"; restClass: "highRep" -> "compound"; trackingMode: "reps" -> "weightReps"
CHANGED fx:Snatch_Balance | needs: [] -> ["rack"]
```

The heuristic changes nothing outside the Deliverable 2 list: a scan of every bodyweight exercise whose name matches the pattern shows that the other matches (Chin-Up, Pullups, `Dips_-_*`, Scapular_Pull-Up, V-Bar_Pullup, Wide-Grip_Rear_Pull-Up) already had weighted tracking at base, and the non-bodyweight matches (Band_Assisted_Pull-Up, Dip_Machine, Jerk_Dip_Squat, Ring_Dips, `cs-assisted-*`, Lying_Close-Grip…Press_To_Chin) are unaffected because the heuristic only fires for effective equipment `bodyweight`.

## Preview: 22 templates × 5 gyms (changed cells in bold; `–` = no substitute)

| Exercise | bodyweight | bodyweightPullUpBar | dumbbellsBench | homeGym | fullGym |
|---|---|---|---|---|---|
| Barbell_Bench_Press_-_Medium_Grip | Pushups | Pushups | Dumbbell_Bench_Press | fits | fits |
| Barbell_Curl | – | Chin-Up | Dumbbell_Bicep_Curl | fits | fits |
| Barbell_Deadlift | Single_Leg_Glute_Bridge | Single_Leg_Glute_Bridge | cs-dumbbell-romanian-deadlift | fits | fits |
| Barbell_Incline_Bench_Press_-_Medium_Grip | Decline_Push-Up | Decline_Push-Up | Incline_Dumbbell_Press | fits | fits |
| Barbell_Shoulder_Press | **cs-pike-push-up** (was –) | **cs-pike-push-up** (was –) | Dumbbell_Shoulder_Press | fits | fits |
| Barbell_Squat | Bodyweight_Squat | Bodyweight_Squat | Dumbbell_Squat | fits | fits |
| Bent_Over_Barbell_Row | – | Chin-Up | Bent_Over_Two-Dumbbell_Row | fits | fits |
| Close-Grip_Front_Lat_Pulldown | – | Pullups | One-Arm_Dumbbell_Row | Pullups | fits |
| Dumbbell_Bench_Press | Pushups | Pushups | fits | fits | fits |
| Dumbbell_Shoulder_Press | **cs-pike-push-up** (was –) | **cs-pike-push-up** (was –) | fits | fits | fits |
| EZ-Bar_Skullcrusher | Push-Ups_-_Close_Triceps_Position | Push-Ups_-_Close_Triceps_Position | Lying_Dumbbell_Tricep_Extension | Lying_Close-Grip_Barbell_Triceps_Extension_Behind_The_Head | fits |
| Face_Pull | **cs-prone-y-t-w-raise** (was –) | **cs-prone-y-t-w-raise** (was –) | Reverse_Flyes | Band_Pull_Apart | fits |
| Front_Barbell_Squat | Bodyweight_Squat | Bodyweight_Squat | Dumbbell_Squat | fits | fits |
| Hanging_Leg_Raise | Reverse_Crunch | fits | Flat_Bench_Lying_Leg_Raise | fits | fits |
| Leg_Extensions | Bodyweight_Squat | Bodyweight_Squat | Split_Squat_with_Dumbbells | Split_Squat_with_Dumbbells | fits |
| Leg_Press | Bodyweight_Squat | Bodyweight_Squat | Dumbbell_Squat | Barbell_Squat | fits |
| Lying_Leg_Curls | Single_Leg_Glute_Bridge | Single_Leg_Glute_Bridge | Stiff-Legged_Dumbbell_Deadlift | Seated_Band_Hamstring_Curl | fits |
| Pullups | – | fits | One-Arm_Dumbbell_Row | fits | fits |
| Romanian_Deadlift | Single_Leg_Glute_Bridge | Single_Leg_Glute_Bridge | cs-dumbbell-romanian-deadlift | fits | fits |
| Seated_Cable_Rows | – | Chin-Up | One-Arm_Dumbbell_Row | Bent_Over_Barbell_Row | fits |
| Seated_Calf_Raise | **cs-single-leg-calf-raise** (was –) | **cs-single-leg-calf-raise** (was –) | Dumbbell_Seated_One-Leg_Calf_Raise | Barbell_Seated_Calf_Raise | fits |
| Side_Lateral_Raise | – | – | fits | fits | fits |

Why the 7 remaining `–` cells stay empty (safety over coverage; every candidate was checked against tests 1–4):

| Cell | Reason |
|---|---|
| Barbell_Curl at bodyweight | Every no-equipment elbow-flexion option is either a table/doorframe/towel row (hangs the body from furniture; fails test 2 and 3) or a self-resisted isometric (fails test 1). With a bar (bodyweightPullUpBar) the chain gives Chin-Up. |
| Bent_Over_Barbell_Row, Seated_Cable_Rows, Close-Grip_Front_Lat_Pulldown, Pullups at bodyweight | A horizontal or vertical pull needs something to pull against. Table, doorframe and towel-over-door rows were rejected as unsafe for a beginner alone (test 2) and not repeatable at a known load (test 3); prone floor "pulldowns" do not train the same pattern against any real load (test 1). |
| Side_Lateral_Raise at bodyweight and bodyweightPullUpBar | No bodyweight movement loads the side delt through abduction with a meaningful, progressable load. Pike push-up is a vertical press and prone T is a rear-delt raise (both fail test 1); the only candidate in the catalog, Kneeling_Arm_Drill, is a sprint arm-swing drill (fails test 1). |

## New exercises (Deliverable 1)

Instruction text is written in my own words with a safety cue; no source wording is copied. All three are `bodyweight / none / reps`, `needs []`, and were added to `additions.csv` and `select.json`.

| Id | Level | Pattern / primary | Chain entry appended to | Sources |
|---|---|---|---|---|
| `fx:cs-pike-push-up` | intermediate | vertical push / delts | Barbell_Shoulder_Press, Dumbbell_Shoulder_Press | 2 opened in the fix round (NASM exercise library, Hinge Health), see "Fix round"; the original draft had 0 opened |
| `fx:cs-prone-y-t-w-raise` | intermediate | `isolationUpper` / shoulders, traps (same job as chain members `fx:Band_Pull_Apart` and `fx:Reverse_Flyes`) | Face_Pull | 2 opened papers + 1 extra paper + 1 summary-only (below) |
| `fx:cs-single-leg-calf-raise` | beginner | calf raise / calves | Seated_Calf_Raise | 2 opened (Wikipedia, NASM blog), 1 summary-only (ACE) |

Sources (access dates 2026-12-06 and 2026-12-07):

- Ekstrom RA, Donatelli RA, Soderberg GL. Surface electromyographic analysis of exercises for the trapezius and serratus anterior muscles. JOSPT 2003;33(5):247-58. PMID 12774999, DOI 10.2519/jospt.2003.33.5.247 (abstract opened via Europe PMC). Used for: prone horizontal abduction / external rotation loading the posterior shoulder and lower trapezius.
- Cools AM et al. Rehabilitation of scapular muscle balance: which exercises to prescribe? Am J Sports Med 2007;35(10):1744-51. PMID 17606671, DOI 10.1177/0363546507303560 (opened). Used for: Y/T/W-style prone raises as scapular-balance work, low load.
- Braz J Phys Ther 2022, PMID 35636062 (search summary only, unverified).
- ACE "Prone Scapular (Shoulder) Stabilization Series" (search summary only; the ACE site returned 403, unverified).
- Wikipedia "Calf raises", https://en.wikipedia.org/wiki/Calf_raises (opened 2026-12-07): bodyweight calf raises are effective, one leg can load the calf with more of the body weight, and balance can be a problem on one leg (supports the wall-for-balance cue).
- NASM blog "calf workouts", https://blog.nasm.org/calf-workouts (opened 2026-12-07 and again in the fix round): lists the single-leg calf raise as a way to expose side-to-side differences while adding ankle-stability demand.
- ACE "Standing Calf Raises – Wall" (search summary only, unverified).
- Blocked and not retried, no workaround attempted: ExRx 403, ACE 403, Physiopedia 403, r/bodyweightfitness wiki (empty render), PubMed (cookie wall), Verywell 402, Healthline and NHS 404, fitbod 403, ISSA connection closed, and an earlier NASM URL that returned 404 (the NASM exercise-library page given by the reviewer opens fine; see "Fix round").

Rejected candidates (not added). No source was opened for these; each rejection is my own safety or fit reasoning against the spec's tests, stated here so a reviewer can disagree:

- Doorframe, towel and table rows (tests 2 and 3): they hang the body weight from furniture or a door that was not built for it, so a beginner training alone can slip, tip the table or pull the door off its hinges, and the load cannot be repeated from one session to the next.
- Prone floor pulldowns and self-resisted towel pulls (test 1): there is no real external load, so they do not train the same pattern as a pulldown or row.
- Kneeling_Arm_Drill for Side_Lateral_Raise (test 1): in the catalog it is a sprint arm-swing drill, not a shoulder abduction movement.
- Pike push-up for Side_Lateral_Raise (test 1): a vertical press, not abduction.
- Prone T alone for Side_Lateral_Raise (test 1): it works the rear delt, not the side delt.

## Reclassification (Deliverable 2)

Mechanism: `WEIGHTED_BODYWEIGHT_NAME_HEURISTIC` in `tools/data/src/exercises.ts` (a named heuristic constant, pure and deterministic):
`/^(?!.*(?:bench dip|crunch|stretch)).*\b(?:pull-ups?|pullups?|chin-ups?|chins?|dips?)\b/i`. Bodyweight exercises whose name matches get `loadType bodyweight`, `trackingMode weightReps`, `bodyweightFraction 1`, `restClass compound`, increments 2.5 kg / 5 lb. The per-id `exercises.csv` rows only flip `equipment` to `bodyweight` (so tracking is derived, not hand-set per id). `inferDefaults` previously ran with the upstream equipment before the csv override, so it gained an `effectiveEquipment` parameter (the override equipment, computed before the call); without it the override would not have reached the `bodyweight` branch.

| Id | Equipment | Needs | Tracking / load / fraction / rest / increments |
|---|---|---|---|
| Gironda_Sternum_Chins | other → bodyweight | pullUpBar (unchanged) | reps/none/0/highRep/0 → weightReps/bodyweight/1/compound/2.5 kg, 5 lb |
| Mixed_Grip_Chin | other → bodyweight | pullUpBar | same as above |
| One_Arm_Chin-Up | other → bodyweight | pullUpBar | same as above |
| Rocky_Pull-Ups_Pulldowns | other → bodyweight | pullUpBar | same as above |
| Side_To_Side_Chins | other → bodyweight | pullUpBar | same as above |
| Parallel_Bar_Dip | other → bodyweight | dipBars | same as above |
| One_Handed_Hang | other → bodyweight | `[]` → `[pullUpBar]` (new needs.csv row, spec extension) | time/none unchanged (name does not match the heuristic) |

Left out on purpose:

- **Bodyweight_Mid_Row** — a listed candidate, dropped late. Its upstream steps tuck the knees up, lean back and hook the legs over the bar from a hang, then row until the legs touch the bar: an inverted hang a beginner alone could fall from. Reclassifying it would also have made it the fallback pick at bodyweightPullUpBar for about 20 unrelated exercises (Atlas_Stones, Rack_Pulls, Drag_Curl, upright rows, kettlebell rows…), mostly poor matches (fails tests 1 and 2). It stays `equipment other, needs [pullUpBar]` exactly as at base, and the `needs.test.ts` test pins that.
- **Muscle_Up, Kipping_Muscle_Up** — spec listed them, but the upstream instructions use rings (false grip); they stay `other` like Ring_Dips. Spec deviation.
- **Weighted_Pull_Ups** (plate-loaded), **Weighted_Bench_Dip** (needs bench), **Ring_Dips**, **Suspended_Row**, **Inverted_Row_with_Straps** (rings/straps/suspension), **Gorilla_Chin_Crunch** (abs, matches `chin` but excluded by the `crunch` guard; stays bodyweight/none/reps), **Chin_To_Chest_Stretch** (stretch category never reaches the heuristic).
- Scapular_Pull-Up already had weighted tracking at base (quirk, unchanged).

### Reclassified exercises that became fallback picks at bodyweightPullUpBar (spec: only allowed if reported and passing tests 1, 2, 4)

Ranking code (`substituteFor`, `rankSubstitutes`, `fitsGym`, constants) is untouched. Non-chain picks of the reclassified exercises in the final bundle (`picks.mjs`):

| Reclassified pick | For | Reason | Judgement |
|---|---|---|---|
| Gironda_Sternum_Chins (intermediate, vertical pull, lats) | Elevated_Cable_Rows, Weighted_Pull_Ups, cs-pendlay-row (all gyms with a bar; Elevated_Cable_Rows and Weighted_Pull_Ups also at homeGym) | samePattern / sharedPrimary | Pass 1, 2, 4: same pattern and primary muscle as the pull-up family, hung from a bar with feet free, intermediate level, and the ranking's level guard stops it landing before beginners. cs-pendlay-row is a sharedPrimary (row → chin) match, acceptable but the weakest of these. |
| Side_To_Side_Chins (intermediate, vertical pull, lats) | Kipping_Muscle_Up, Muscle_Up, Rope_Climb (also at homeGym) | samePattern | Pass 1, 2, 4 (pull-up variant, bar-hanging, intermediate). |
| Mixed_Grip_Chin (expert) | Alternating_Renegade_Row (expert) | sharedPrimary | Pass 4 (expert → expert), 2 (ordinary mixed-grip chin-up). Test 1 is weak (row → chin, shared primary only); reported, not suppressed. |

Not picked by anything: One_Arm_Chin-Up (expert), One_Handed_Hang, Rocky_Pull-Ups_Pulldowns, Parallel_Bar_Dip (needs dipBars, which no report gym has). Fallback tables before → after (byReason chain/samePattern/sharedPrimary/null; notFitting):

| Gym | Before | After |
|---|---|---|
| homeGym | 8/357/19/3; 387 | 8/353/19/3; 383 |
| dumbbellsBench | 19/519/18/36; 592 | 19/519/18/36; 592 |
| bodyweight | 12/334/90/293; 729 | 16/385/95/233; 729 |
| bodyweightPullUpBar | 15/361/105/239; 720 | 19/406/108/181; 714 |
| fullGym | all 0; 0 | all 0; 0 |

## Deliverable 3 (B2b follow-ups)

- `Chair_Squat` → `equipment smith`, `loadType plateLoaded` (was machine/stack). Upstream steps set a bar height, unlock the bar off the rack and place the feet about 18 in forward: a Smith-machine chair squat. Increments stay 5 kg / 10 lb (equal for both load types). Sources (both opened 2026-12-07, HTTP 200): GymNation, "Smith Chair Squat", https://gymnation.com/en-bh/exercise-library/smith-chair-squat/ (the exercise is a squat on the Smith machine's fixed bar path that mimics a chair squat, with the feet stepped slightly forward); REP Fitness, "Smith machine squat" guide, https://ca.repfitness.com/blogs/guides/smith-machine-squat (a Smith machine squat is a back squat on a bar with a fixed vertical path, with the feet set slightly in front). Together with the upstream steps they support `smith` / `plateLoaded`. Increments stay as above. Still unverified: no images offline.
- `Close-Grip_EZ_Bar_Curl`, `Decline_EZ_Bar_Triceps_Extension` → `equipment ezBar` (were barbell).
- `Snatch_Balance` → `needs.csv` row `rack` (bar taken from a rack across the shoulders).

## Counts, old → new

| Item | Old | New |
|---|---|---|
| Catalog items | 900 | 903 |
| additions.csv rows | 20 | 23 |
| select.json ids (cap 160) | 139 | 142 |
| Fixture exercises | 139 | 142 |
| Fixture bytes total (cap 1,000,000) | 899,485 | 902,963 |
| Needs: none / bench / pullUpBar / rack / dipBars | 655 / 165 / 19 / 81 / 4 | 656 / 165 / 20 / 82 / 4 |
| Needs audit unresolved hits | 0 | 0 |

Needs arithmetic: pullUpBar +1 (One_Handed_Hang), rack +1 (Snatch_Balance), none +3 additions −2.

## Decisions (drafter items)

- Kept: pike push-up level `intermediate` although a NASM search summary said advanced (sources disagree; the level is no higher than the head of the chain so test 4 holds); `bodyweightFraction 0.65` for pike (true fraction unverified).
- Kept: the heuristic approach rather than per-id csv rows, as the coordinator decided.
- Changed: Muscle_Up / Kipping_Muscle_Up not reclassified (rings); Bodyweight_Mid_Row not reclassified (safety); One_Handed_Hang given a `pullUpBar` need.

## Tests and commands

- `npm run data:build` (full, exit 0, 26 min) before the late Mid_Row decision; then `npm run data:exercises` and `npm run data:fixtures` twice (all exit 0; second run left no diff). Fixtures: foods 200, exercises 142, blocklist 1000.
- `npx vitest run tools/data/src/substitution-report.test.ts`: 8 passed (incl. 5 new `[PG-8]` and the updated pinned preview); `needs.test.ts`: 19 passed (4 new `[PG-8]`: heuristic matrix, reclassification + fitsGym, unaffected non-bodyweight, B2b follow-ups); eslint and prettier clean on touched files.

## Open issues and follow-ups

- Pike push-up level and fraction: NASM's exercise page (opened) labels it advanced and lists push-up and incline push-up strength as prerequisites, while Hinge Health (opened) says it can be scaled down by shortening the range of motion. The catalog keeps `intermediate`; the `bodyweightFraction 0.65` has no source. A level or fraction change needs a data rebuild, so it is left for a follow-up catalog review.
- Chair_Squat Smith classification now rests on two opened vendor pages plus the upstream steps, no image check.
- Bodyweight_Mid_Row remains unreachable for bar gyms; a later task could add a safe rewrite of its instructions.
- Scapular_Pull-Up weighted tracking is a pre-existing quirk.
- cs-pendlay-row → Gironda_Sternum_Chins and Alternating_Renegade_Row → Mixed_Grip_Chin are weak (sharedPrimary) fallback matches.
- Review issue 2 (deferred): `inferDefaults` receives the override equipment only for the weighted-bodyweight heuristic. Passing it for every inference would be cleaner but could change inferred values of older overrides, so it needs a full `data:build` and a fresh catalog review.
- Reviewer catalog follow-ups (not done): `One_Arm_Chin-Up` upstream instructions mention towel assistance and contain the "position.v" typo; `Muscle_Up` and `Kipping_Muscle_Up` needs (rings); pre-existing alias collisions.

## ARCHITECTURE changes

- §2.1: tools/data row now lists the specific `@castiron/core/training` imports.
- §11.1: reports bullet describes the `substitutionPreview` and `fallback` sections of `reports/exercises.json` and `canonicalPrettierJson` (replacing the wrong `reports/substitution.json` reference); fixtures bullet describes the guards and B2c.
- §11.4: B2b bullet rewritten; new B2c bullet.

## Fix round

Applied on top of `76070d3` after the cross-family review (0 blockers, 0 majors).

- **Review issue 1 (minor):** the pike push-up, single-leg calf raise and `Chair_Squat` evidence now names publisher, URL, access date and what each page supports. All six pages were opened on 2026-12-07 (HTTP 200, no login or anti-bot check):
  - Pike push-up: NASM exercise library, https://www.nasm.org/resource-center/exercise-library/pike-push-up (vertical press that shifts load to the deltoids; labelled advanced, with push-up strength as a prerequisite); Hinge Health, https://www.hingehealth.com/resources/articles/pike-push-up/ (bodyweight shoulder exercise, can be scaled by shortening the range of motion).
  - Single-leg calf raise: NASM blog, https://blog.nasm.org/calf-workouts (single-leg raise adds ankle-stability demand); Wikipedia, https://en.wikipedia.org/wiki/Calf_raises (bodyweight is enough, one leg raises the load, balance can be hard).
  - `Chair_Squat`: GymNation, https://gymnation.com/en-bh/exercise-library/smith-chair-squat/ and REP Fitness, https://ca.repfitness.com/blogs/guides/smith-machine-squat (a squat on the Smith machine's fixed bar path).
  - Rejected candidates now carry their safety or fit reasoning (no source was opened for them).
  - The new pike evidence shows NASM rates the exercise advanced while the catalog says `intermediate`; kept as is (a catalog change needs a data rebuild) and listed under follow-ups.
- **Review issue 3 (minor):** `fx:cs-prone-y-t-w-raise` is described as `isolationUpper` / shoulders, traps, the same job as `fx:Band_Pull_Apart` and `fx:Reverse_Flyes`.
- **Review issue 4 (nit):** `substitution-report.test.ts` now looks the chain up with `Object.hasOwn` before indexing.
- **Review issue 2 (deferred):** the `inferDefaults` equipment cleanup is recorded under "Open issues and follow-ups" with the reviewer's catalog follow-ups.
- **Not run on purpose:** `data:build`, `data:fixtures`, E2E; no `apps/web/public/data`. The catalog and fixtures are unchanged.
- **Checks:** `npm run format:check` exit 0 (first run flagged the new test line, rewrapped, rerun clean); `npm run lint` exit 0; `npm run typecheck` exit 0; `npx vitest run tools/data --maxWorkers=2`: 3 files passed, exit 0 (and `substitution-report.test.ts` alone passed again after the rewrap).
