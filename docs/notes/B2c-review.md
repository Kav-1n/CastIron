VERDICT: PASS

# B2c review — Bodyweight substitutes, bar/dip reclassification, and catalog fixes

- **Reviewer:** Gemini 4 Carbon (High) via Antigravity (independent cross-family review), 2026-12-07.
- **Author:** `claude-sonnet-5-5` (Antigravity), worktree `b2c-bodyweight`, branch `Kav1n/b2c-bodyweight`, `HEAD` `cfa8452` (`8640b5e` + coordinator-authorized merge of `Kav1n/feat-fitness-nutrition-app` `f7a384a`), `BASE` `76253a2`.
- **Reviewed against:** `docs/task-specs/reviews/B2c-review.md`, `docs/task-specs/B2c.md`, `docs/task-specs/_build-common.md`, `docs/task-specs/B2b.md`, `docs/notes/B2b.md`, `docs/task-specs/B1d.md`, `packages/core/src/training/substitution.ts`, `docs/ARCHITECTURE.md` (§2.1, §11.1, §11.4), and the coordinator's dispatch brief (`b2c-dispatch-sonnet.txt`).
- **Diffs inspected:** both `git diff 76253a2...HEAD` and `git diff Kav1n/feat-fitness-nutrition-app...HEAD` (14 files, `+998 / -157`), plus per-commit diffs across `5fd330d`, `58729df`, `430f5e4`, `55d95ca`, and `8640b5e`. All scratch scripts, saved source pages, and intermediate outputs were kept in `C:\Users\kav1n\AppData\Local\Temp\b2c-review\`.

**Summary:** **0 blockers, 0 major, 3 minor, 3 nits.** All three new `fx:cs-*` bodyweight exercises (`fx:cs-pike-push-up`, `fx:cs-prone-y-t-w-raise`, `fx:cs-single-leg-calf-raise`) are equipment-free (`equipment: 'bodyweight'`, `needs: []`), safe for an unsupervised beginner at home, accurate against `inferDefaults`, and written in original Castiron coaching language (longest shared word run across 13 saved source documents is 5 words: `"your head toward the floor"`). Leaving the 7 pulling/curl/lateral-raise no-equipment cells empty (`null`) and keeping `fx:Bodyweight_Mid_Row` and the ring `Muscle_Up` variants as `other` are sound safety-first coaching decisions. Independent Python and Node scripts reproduce the catalog diff (`900 → 903`, `0` removed, `11` changed), all `22 × 5 = 110` substitution preview cells, all 5 fallback tables, and all non-chain fallback picks identically, and two full `data:build` + `data:fixtures` runs from `.cache` are byte-for-byte identical with `git status` clean.

---

## CI and Reproducibility Results

### 1. `npm run ci` (`$env:E2E_PORT = '4935'`)
- `format:check` (`prettier --check .`): **PASS** (`All matched files use Prettier code style!`)
- `lint` (`eslint . --max-warnings 0`): **PASS** (0 errors, 0 warnings)
- `typecheck` (`server`, `web` client/node/sw, `core`, `data`, root, `e2e`): **PASS** (0 errors)
- `test:coverage` (`vitest run --coverage`): **PASS** on the first run — **102/102 test files**, **2,216 passed | 1 skipped (2,217 total)**; overall coverage **96.19 % stmts / 89.11 % branches / 95.60 % funcs / 97.16 % lines** (`packages/core/src/training/substitution.ts` **100 %** across all four metrics; all 8 tests in `tools/data/src/substitution-report.test.ts` and all 19 tests in `tools/data/src/needs.test.ts` passed).
- `build` (`npm run data:ensure && npm run build -w @castiron/web`): **PASS** (`dist/sw.js` generated, 24 precache entries).
- `check:bundle`: **PASS** — initial route JS `613.88 KB` raw / **`191.61 KB` gzip** (`8.39 KB` headroom under the `200.00 KB` budget).
- `e2e` (`playwright test` on port `4935`):
  - **`desktop-chromium`:** **39/39 passed, 1 skipped, 0 failed** (100 % green).
  - **`smoke.spec.ts` and `db-sw.spec.ts` rerun alone (`npx playwright test e2e/smoke.spec.ts e2e/db-sw.spec.ts`):** **33/33 passed** across all three projects (`desktop-chromium`, `iphone-webkit`, `desktop-webkit` in `1.3m`).
  - **Known WebKit E2E timeouts (`db-csp`, `db-liveupdate`, `db-locks`, `shell`):** Under parallel worktree load (and with `apps/web/public/data/` holding `source: "full"`, `8,815.31 KiB` precache including `7.5 MB` `foods-generic.9ae73419584f.json` left by the author's `data:build`), those four WebKit specs failed on initial render/lock timeouts before or during boot: `db-csp.spec.ts:131` failed on `expect(page.getByRole('heading', { level: 1, name: /^Today/ })).toBeVisible()` (10,000 ms timeout, `element(s) not found`, before line 138's `diagnosticLines(page, 'catalog')` poll was reached; trace network shows `GET /assets/catalog-D7jKgTVF.js` at `+14.7 s`, `GET /data/manifest.json` at `+16.1 s`, and `GET /data/foods-generic.9ae73419584f.json` at `+18.1 s` after `goto('/today')`, with `0` CSP or console errors); `db-liveupdate.spec.ts:45` failed on the same `getByRole('heading', { name: /^Today/, level: 1 })` 15,000 ms / 60,000 ms timeout (`GET /data/foods-generic.9ae73419584f.json` took `7,447 ms` on its own in the trace); `db-locks.spec.ts:94` timed out at 60,000 ms on `expect.poll(() => isHeld(pageB)).toBe(true)` (passed on `iphone-webkit`, timed out on `desktop-webkit`); and `shell.spec.ts` timed out waiting for `<main>` or navigation clicks (30,000 ms). Per coordinator instructions, these four WebKit specs were not debugged further.
- `audit` (`npm audit --audit-level=high`): **PASS** (exit `0`; only the 4 known moderate `glob`/`minimatch` dev advisories tracked in K20).

### 2. Full Build and Determinism (`npm run data:build` + `npm run data:fixtures`, twice)
- **Run 1 (`02:09:43 → 02:26:24`):**
  - `foods` → `foods-generic.9ae73419584f.json` (`13,390` items, `517,827` B Brotli, SHA-256 `9ae73419584f76c9a8836eeb08e567b96840e884f234fd4918e6634f806b46e4`)
  - `upc` → `1,000` shards (`433,627` items, release `2026-10-29`)
  - `exercises` → `exercises.08c7e2d006ad.json` (`903` items, `105,514` B Brotli, SHA-256 `08c7e2d006ad904a6ea684f1bdc3f959337bbb57bb02c90ddb134d01aaf1a2cf`)
  - `words` → `words.0d2a94f482ab.json` (`7,776` words, `21,226` B Brotli, SHA-256 `0d2a94f482ab0b778487252e31916eb82a9980ea61ae492ae183bee650f8eaec`)
  - `blocklist` → `blocklist.bfb79ac4b853.json` (`15,914` entries, `114,926` B Brotli, SHA-256 `bfb79ac4b85357f04c142a461e3ed34a0dfbdc86a7b4b48113e306dd8019ffb4`)
  - `manifest.json` SHA-256: `272c14d49c9f076bc4ac7047cb36737850985939f9bc40ad4e5dbc3c41c6d732`
  - `data:fixtures` → `902,963` B total (`foods=200`, `exercises=142`, `blocklist=1000`)
  - `git status --short tools/data`: **empty (0 diff)** — every output filename, SHA-256, count, report, and fixture file matches the committed repo byte-for-byte.
- **Run 2 (`02:26:24 → 02:37:41`):**
  - Produced the exact same filenames, item counts, Brotli sizes, and SHA-256 hashes (`manifest.json` `272c14d49c9f…`, `exercises.08c7e2d006ad.json` `08c7e2d006ad…`, `foods-generic.9ae73419584f.json` `9ae73419584f…`, `902,963` B fixtures).
  - `git status --short tools/data` and `git status --short`: **empty (0 diff)** — no `git restore` was even required.
  - `apps/web/public/data/` was deleted afterward per `B2c-review.md` Hard rules so the next web build regenerates from fixtures.

---

## Issues (Most Severe First)

### 1. minor — Missing opened source URLs in `docs/notes/B2c.md` for `fx:cs-pike-push-up`, `fx:cs-single-leg-calf-raise`, `fx:Chair_Squat`, and rejected candidates
- **File:line:** `docs/notes/B2c.md:127–141`, `docs/notes/B2c.md:187`.
- **What is wrong:** `B2c.md` Deliverable 1 test 3 (`B2c.md:78–79`) requires at least two reputable sources per accepted addition with each URL, access date, and what it supports, and Deliverable 6 (`B2c.md:239–240`) requires publisher, URL, and access date for each new exercise and each rejected candidate. In `docs/notes/B2c.md`, `fx:cs-pike-push-up` lists **0 opened sources and 0 URLs** (search summaries only), `fx:cs-single-leg-calf-raise` lists **only 1 opened URL** (`https://en.wikipedia.org/wiki/Calf_raises`, plus an unverified ACE summary without URL), `fx:Chair_Squat` lists 0 URLs, and the rejected candidates (`docs/notes/B2c.md:141`) list no sources or URLs.
- **Evidence:** `docs/notes/B2c.md:127–141,187`. Plain HTTP requests without login or anti-bot workarounds succeed from this machine on reputable sources that confirm every shipped field (saved in `%LOCALAPPDATA%\Temp\b2c-review\sources\` on `2026-12-07`):
  - `fx:cs-pike-push-up`: NASM Exercise Library (`https://www.nasm.org/resource-center/exercise-library/pike-push-up`, HTTP 200) and Hinge Health DPT-reviewed clinical guide (`https://www.hingehealth.com/resources/articles/pike-push-up/`, HTTP 200, reviewed by Dylan Peterson, PT, DPT) both confirm inverted-V vertical pressing mechanics, deltoid primary + triceps/upper-chest/core involvement, 45-degree elbow path, and cervical/shoulder safety cues.
  - `fx:cs-single-leg-calf-raise`: NASM (`https://blog.nasm.org/calf-workouts`, HTTP 200) and Wikipedia (`https://en.wikipedia.org/wiki/Calf_raises`, HTTP 200), alongside Europe PMC clinical heel-rise literature, confirm single-leg standing plantarflexion with wall balance and slow eccentric stretch/control.
  - `fx:Chair_Squat`: GymNation (`https://gymnation.com/en-bh/exercise-library/smith-chair-squat/`, HTTP 200) and REP Fitness (`https://ca.repfitness.com/blogs/guides/smith-machine-squat`, HTTP 200) confirm that the feet-18-inches-forward chair squat is a Smith-machine squat variation.
  Because the exercises and overrides themselves genuinely pass Deliverable 1 test 3 and Deliverable 3 against verified public sources (and the author honestly marked unopened URLs as unverified rather than inventing citations), this is a documentation gap in `docs/notes/B2c.md`, not a data defect.
- **Suggested fix:** Record the verified URLs and access dates in `docs/notes/B2c.md` if touched in a later pass (they are archived in the table below).

### 2. minor — `inferDefaults` only threads `effectiveEquipment` into `isWeightedDipOrPullup`, leaving `switch (equipment)` and `restClass` on `baseEquipment`
- **File:line:** `tools/data/src/exercises.ts:183,281,287,328–331,349,364` and `tools/data/curation/exercises.csv:103`.
- **What is wrong:** Passing overridden equipment into `inferDefaults` was necessary (at base `76253a2`, `transformExercisesCatalog` ran `inferDefaults` on `baseEquipment` `'other'` before reading `ov.equipment`, so partial `exercises.csv` rows would never have triggered `WEIGHTED_BODYWEIGHT_NAME_HEURISTIC`), although it slightly exceeds `B2c.md:302`'s phrasing ("the weighted-bodyweight heuristic only"). However, `inferDefaults` only checks `effectiveEquipment` on line 281 (`isWeightedDipOrPullup`) and duplicates `if (isWeightedDipOrPullup)` inside `case 'other':` (`exercises.ts:328–331`), while `switch (equipment)` (`:287`), `defaultIncrement` (`:349`), and `restClass` (`:364`) still branch on `baseEquipment`. Consequently, a partial equipment-only row for `Chair_Squat` (`machine` → `smith`, `B2c.md:195`) still inferred `loadType: 'stack'` from `case 'machine':`, forcing `exercises.csv:103` (`Chair_Squat,,,smith,plateLoaded,,,,,,,,,,`) to override `loadType` explicitly as well. A future equipment-only `exercises.csv` row reclassifying an `other` push-up to `bodyweight` would miss the `0.65` push-up `bodyweightFraction` (`:320`), and reclassifying a compound `barbell` lift to `ezBar` would retain `heavyCompound` (`:364`).
- **Evidence:** Inspected all 104 `exercises.csv` overrides (`check_infer_eq.mjs`): every record in the current 903-exercise bundle has the exact intended values (`Chair_Squat` sets `plateLoaded` explicitly; both EZ-bar overrides have `mechanic: 'isolation'`, giving `loadType: 'barbell'` and `restClass: 'isolation'` under both `barbell` and `ezBar`; `One_Handed_Hang` returns early on `category === 'stretching'`).
- **Suggested fix:** Follow-up cleanup: pass `overrideEquipment ?? baseEquipment` directly as `equipment` to `inferDefaults`, drop `effectiveEquipment` and the duplicate `if (isWeightedDipOrPullup)` in `case 'other':`, and simplify `Chair_Squat` in `exercises.csv` to `Chair_Squat,,,smith,,,,,,,,,,,` after confirming zero catalog diff.

### 3. minor — `docs/notes/B2c.md` misstates `fx:cs-prone-y-t-w-raise`'s `movementPattern` and omits the chain-member precedent
- **File:line:** `docs/notes/B2c.md:128`.
- **What is wrong:** The Deliverable 1 summary table lists `fx:cs-prone-y-t-w-raise` as `horizontal pull / rear delts + lower traps`, whereas the shipped row (`tools/data/curation/additions.csv:24`, built bundle, and `tools/data/src/substitution-report.test.ts:456`) has `movementPattern: 'isolationUpper'`, `primaryMuscles: ['shoulders', 'traps']`, `secondaryMuscles: ['middle-back']`. Because its chain head `fx:Face_Pull` has `movementPattern: 'horizontalPull'`, `fx:cs-prone-y-t-w-raise` passes Deliverable 1 test 1 through existing chain members (`fx:Band_Pull_Apart` and `fx:Reverse_Flyes`, both `isolationUpper` + `primaryMuscles: ['shoulders']`), which `B2c.md:71–73` asked the note to name.
- **Evidence:** `docs/notes/B2c.md:69` (`"movementPattern":"isolationUpper"`) vs `docs/notes/B2c.md:128` (`horizontal pull`).
- **Suggested fix:** Correct `docs/notes/B2c.md:128` to `isolationUpper / shoulders, traps (same job as chain members fx:Band_Pull_Apart and fx:Reverse_Flyes)`.

### 4. nit — Plain indexing `SUBSTITUTION_CHAINS[head]` in new test instead of `Object.hasOwn`
- **File:line:** `tools/data/src/substitution-report.test.ts:496`.
- **What is wrong:** `B2c.md:250` requires looking up rows, overrides, and chains with a `Map` or `Object.hasOwn`, never with `in` or plain indexing. Line 496 uses `const chain = SUBSTITUTION_CHAINS[head] ?? [];` (`head` comes from local constant `B2C_SUBSTITUTES`, so it is safe at runtime).
- **Evidence:** `tools/data/src/substitution-report.test.ts:496`.
- **Suggested fix:** Use `const chain = Object.hasOwn(SUBSTITUTION_CHAINS, head) ? SUBSTITUTION_CHAINS[head] : [];`.

### 5. nit — Late `Bodyweight_Mid_Row` removal and ESLint `??` cleanup placed in commit 4 (`55d95ca`)
- **File:line:** Commit `55d95ca` (`tools/data/curation/exercises.csv`, `tools/data/src/needs.test.ts`, `tools/data/src/substitution-report.test.ts`).
- **What is wrong:** Commit 2 (`58729df`) added `Bodyweight_Mid_Row` to `exercises.csv` and asserted `equipment: 'bodyweight'` in `needs.test.ts`; commit 4 (`55d95ca`, `chore(data): regenerate fixtures and reports`) removed that row, updated `needs.test.ts` back to `equipment: 'other'`, and removed four redundant `??` operators from commit 1's `substitution-report.test.ts`. All five commits typecheck, and `docs/notes/B2c.md:25` discloses this clearly, but `git revert 58729df` alone would hit a 2-hunk conflict against `55d95ca`.
- **Evidence:** `git show 58729df` and `git show 55d95ca`.
- **Suggested fix:** None required before merge; see Revert Cost Analysis below if striking Commit 2.

### 6. nit — Minor note omissions (`One_Arm_Chin-Up` towel assist; secondary report counters)
- **File:line:** `docs/notes/B2c.md:151,191–203`.
- **What is wrong:** Upstream `fx:One_Arm_Chin-Up` (`free-exercise-db` steps 1–3) loops a towel over the chin-up bar for the assisting hand (and has a trailing typo `"position.v"`), which the note does not mention (`B2c.md:144,165` explicitly expected `One_Arm_Chin-Up` to be reclassified, and it is `expert` level with 0 chain/template/fallback picks). Also, `Counts, old → new` omits the secondary `reports/exercises.json` counters that moved (`overridesApplied` `94 → 104`, `byLoadType`, `byTrackingMode`, `byMovementPattern`, `needsAudit.changed` `45 → 47`, and `fallback.*.scoreBuckets`), none of which are pinned by tests.
- **Evidence:** `tools/data/.cache/free-exercise-db-1932bd844ae8.json` (`One_Arm_Chin-Up`); `git diff 76253a2..HEAD -- tools/data/reports/exercises.json`.
- **Suggested fix:** Informational; full counts are tabulated below.

---

## Missing Deliverables
None. Deliverables 1–6 (new `fx:cs-*` bodyweight substitutes and chain entries, `other → bodyweight` bar/dip reclassification + `WEIGHTED_BODYWEIGHT_NAME_HEURISTIC`, B2b follow-up overrides, regenerated deterministic fixtures/reports + `[PG-8]` tests, `docs/ARCHITECTURE.md` §2.1/§11.1/§11.4 updates, and `docs/notes/B2c.md`) are all present and complete.

---

## Counts Comparison (Spec vs Author vs Reviewer Independent Scripts)

All reviewer numbers come from independent Python (`verify_all.py`, `verify_part2.py`, `recompute_sub.py`, `diff_reports.py`) and Node (`recompute_node.mjs`, `check_additions_defaults.mjs`) scripts run over `base-exercises.json` (`SHA-256` `6f6fe7558daa3c470d445e3520f79ffc221d7ecf9c0a9628f471853ba63558b9`, verified equal to `76253a2:tools/data/reports/exercises.json`), cached `free-exercise-db-1932bd844ae8.json`, and the rebuilt `exercises.08c7e2d006ad.json` (`SHA-256` `08c7e2d006ad904a6ea684f1bdc3f959337bbb57bb02c90ddb134d01aaf1a2cf`).

### 1. Catalog, Fixtures, Apparatus & Audit Counts

| Metric | Base (`76253a2` / B2b) | Spec (`B2c.md`) | Author (`B2c.md` / Reports) | Reviewer | Match |
|---|---:|---:|---:|---:|---|
| Catalog exercises (`outputCount`) | 900 | 900 + accepted D1 (`+3`) | 903 | **903** | Exact |
| `additions.csv` rows | 20 | 20 + accepted D1 (`+3`) | 23 | **23** | Exact |
| `exercises.csv` overrides applied | 94 | 94 + D2 (`+7`) + D3 (`+3`) | 104 (`reports/exercises.json`) | **104** | Exact |
| `needs.csv` rows (`changed` / `confirmed`) | 115 (`45` / `70`) | +`Snatch_Balance`, +`One_Handed_Hang` | 117 (`47` / `70`) | **117 (`47` / `70`)** | Exact |
| `select.json` `exerciseIds` (cap `160`) | 139 | 139 + new chain ids (`≤ 160`) | 142 | **142** | Exact |
| Fixture exercises (`fixtures/exercises.json`) | 139 | 142 | 142 | **142** (`0` byte mismatches vs full) | Exact |
| Fixture folder bytes (cap `1,000,000` B) | 899,485 B | `< 1,000,000` B | 902,963 B | **902,963 B** (`894,127` B excl. `select.json`) | Exact |
| `byNeeds`: `rack` / `bench` / `pullUpBar` / `dipBars` / `none` | 81 / 165 / 19 / 4 / 655 | +1 `rack` (`Snatch_Balance`), +3 `none` additions | 82 / 165 / 20 / 4 / 656 | **82 / 165 / 20 / 4 / 656** (`+1 pullUpBar` on `One_Handed_Hang`, explained in note) | Exact |
| `byLoadType`: `barbell` / `bodyweight` / `dumbbell` / `none` / `plateLoaded` / `stack` | 181 / 9 / 182 / 346 / 73 / 109 | — | 181 / 15 / 182 / 343 / 74 / 108 (report) | **181 / 15 / 182 / 343 / 74 / 108** | Exact |
| `byTrackingMode`: `distanceTime` / `reps` / `time` / `weightReps` / `weightTime` | 19 / 198 / 129 / 547 / 7 | — | 19 / 195 / 129 / 553 / 7 (report) | **19 / 195 / 129 / 553 / 7** | Exact |
| `byMovementPattern` deltas | `verticalPush` 58, `isolationUpper` 190, `isolationLower` 35 | +3 additions | `verticalPush` 59, `isolationUpper` 191, `isolationLower` 36 | **59 / 191 / 36** (all other 10 patterns unchanged) | Exact |
| Unresolved instruction-audit hits (curated / upstream) | 0 / 0 | 0 | 0 / 0 | **0 / 0** | Exact |
| Missing template/chain IDs · unreachable chain members | 0 · 0 | 0 · 0 | 0 · 0 | **0 · 0** | Exact |
| Preview empty (`null`) cells (`22 × 5 = 110`) | 15 (across 10 heads) | Fill safe cells, keep unsafe `–` | 7 (`8` filled via `chain`, `0` non-`–` changed) | **7** (`8` filled via `chain`, `0` non-`–` changed) | Exact |

### 2. Changed Preview Cells (B2b `76253a2` → B2c `cfa8452`)

All **102** previously non-empty cells are unchanged. Exactly **8** cells that were `null` (`–`) in B2b changed, all with `reason: 'chain'`:
1. `fx:Barbell_Shoulder_Press` @ `bodyweight`: `null` → `{ id: 'fx:cs-pike-push-up', reason: 'chain' }`
2. `fx:Barbell_Shoulder_Press` @ `bodyweightPullUpBar`: `null` → `{ id: 'fx:cs-pike-push-up', reason: 'chain' }`
3. `fx:Dumbbell_Shoulder_Press` @ `bodyweight`: `null` → `{ id: 'fx:cs-pike-push-up', reason: 'chain' }`
4. `fx:Dumbbell_Shoulder_Press` @ `bodyweightPullUpBar`: `null` → `{ id: 'fx:cs-pike-push-up', reason: 'chain' }`
5. `fx:Face_Pull` @ `bodyweight`: `null` → `{ id: 'fx:cs-prone-y-t-w-raise', reason: 'chain' }`
6. `fx:Face_Pull` @ `bodyweightPullUpBar`: `null` → `{ id: 'fx:cs-prone-y-t-w-raise', reason: 'chain' }`
7. `fx:Seated_Calf_Raise` @ `bodyweight`: `null` → `{ id: 'fx:cs-single-leg-calf-raise', reason: 'chain' }`
8. `fx:Seated_Calf_Raise` @ `bodyweightPullUpBar`: `null` → `{ id: 'fx:cs-single-leg-calf-raise', reason: 'chain' }`

The **7** cells that remain `null` (`–`) are `fx:Side_Lateral_Raise` @ `bodyweight` and `bodyweightPullUpBar`, plus `fx:Bent_Over_Barbell_Row`, `fx:Seated_Cable_Rows`, `fx:Pullups`, `fx:Close-Grip_Front_Lat_Pulldown`, and `fx:Barbell_Curl` @ `bodyweight`.

### 3. Fallback Tables (`notFitting` and `byReason`: B2b Base → B2c Build)

| Gym Preset | `notFitting` (Base → B2c) | `chain` (Base → B2c) | `samePattern` (Base → B2c) | `sharedPrimary` (Base → B2c) | `null` (Base → B2c) | Score Buckets `30/40/50/60/70/80/90/100` (Reviewer = Report) |
|---|---|---|---|---|---|---|
| `fullGym` | 0 → **0** | 0 → **0** | 0 → **0** | 0 → **0** | 0 → **0** | `0/0/0/0/0/0/0/0` |
| `homeGym` | 387 → **383** | 8 → **8** | 357 → **353** | 19 → **19** | 3 → **3** | `2/4/3/19/50/70/166/58` |
| `dumbbellsBench` | 592 → **592** | 19 → **19** | 519 → **519** | 18 → **18** | 36 → **36** | `16/22/14/18/57/122/237/51` |
| `bodyweight` | 729 → **729** | 12 → **16** | 334 → **385** | 90 → **95** | 293 → **233** | `5/12/23/35/82/145/131/47` |
| `bodyweightPullUpBar` | 720 → **714** | 15 → **19** | 361 → **406** | 105 → **108** | 239 → **181** | `5/9/24/46/90/152/142/46` |

Arithmetic check on `notFitting`:
- `homeGym` (`387 → 383`, `−4`): the 6 reclassified `pullUpBar` exercises (`Gironda_Sternum_Chins`, `Mixed_Grip_Chin`, `One_Arm_Chin-Up`, `One_Handed_Hang`, `Rocky_Pull-Ups_Pulldowns`, `Side_To_Side_Chins`) now fit `homeGym` (`−6`), while the 2 EZ-bar overrides (`Close-Grip_EZ_Bar_Curl`, `Decline_EZ_Bar_Triceps_Extension`, `barbell → ezBar`) stop fitting `homeGym` (`+2`); the 3 new `bodyweight` additions fit `homeGym` (`0`). Net: `−6 + 2 = −4`.
- `bodyweightPullUpBar` (`720 → 714`, `−6`): the 6 reclassified `pullUpBar` exercises now fit (`−6`), `Parallel_Bar_Dip` (`dipBars`) still does not fit (`0`), and the 3 new `bodyweight` `needs: []` additions fit (`0`). Net: `−6`.
- `bodyweight` (`729 → 729`, `0`) & `dumbbellsBench` (`592 → 592`, `0`): none of the 7 reclassified bar/dip exercises fits (all require `pullUpBar` or `dipBars`), none of the D3 overrides changed fit there, and all 3 new additions fit (`0`).

---

## Audit of Each New Exercise (`fx:cs-*`)

| ID | Safe (Test 2) | Same Job (Test 1) | Accurate (`inferDefaults`, Enums, Test 4 & 5) | Original (< 8-Word Shared Run) | Sources Checked |
|---|---|---|---|---|---|
| `fx:cs-pike-push-up` | **Yes** — floor-only inverted V; stops a hand's width above the floor in front of the hands; explicit cue to end the set if unable to press up or if the neck takes weight. | **Yes** — `verticalPush`, `primaryMuscles: ['shoulders']`, `secondaryMuscles: ['triceps', 'chest']`, matching `Barbell_Shoulder_Press` and `Dumbbell_Shoulder_Press`. | **Yes** — `bodyweight`, `needs: []`, `none`/`reps`, `highRep`, `{kg:0, lb:0}`, `bodyweightFraction: 0.65`, `level: 'intermediate'` (`≤` both heads), `compound`/`push`, `unilateral: false`. | **Yes** — max shared run across 13 source files: **5 words** (`"your head toward the floor"` in NASM / Hinge Health); original phrasing. | **Yes** (by reviewer: NASM Exercise Library + Hinge Health DPT guide; author had search summaries only — Issue 1). |
| `fx:cs-prone-y-t-w-raise` | **Yes** — prone on the floor; small controlled lifts without lumbar arch; explicit cue to stop on anterior shoulder pinching; defines 1 rep = Y + T + W. | **Yes** — `isolationUpper`, `primaryMuscles: ['shoulders', 'traps']`, `secondaryMuscles: ['middle-back']`, matching chain members `fx:Band_Pull_Apart` and `fx:Reverse_Flyes` in `fx:Face_Pull`'s chain. | **Yes** — `bodyweight`, `needs: []`, `none`/`reps`, `highRep`, `{kg:0, lb:0}`, `bodyweightFraction: 0`, `level: 'intermediate'` (`≤` `Face_Pull`), `isolation`/`pull`, `unilateral: false`. | **Yes** — max shared run: **4 words** (`"on the floor with"`; max **2 words** `"of the"` against Ekstrom 2003 & Cools 2007); original phrasing. | **Yes** (Ekstrom et al. 2003 PMID `12774999`, Cools et al. 2007 PMID `17606671`, Borms et al. 2022 PMID `35636062` via Europe PMC). |
| `fx:cs-single-leg-calf-raise` | **Yes** — flat floor beside a wall with fingertips for balance only (no stair-edge slip hazard required); slow controlled lowering. | **Yes** — `isolationLower`, `primaryMuscles: ['calves']`, matching `fx:Seated_Calf_Raise` and its existing standing calf-raise chain members (`Standing_Dumbbell_Calf_Raise`, `Standing_Barbell_Calf_Raise`). | **Yes** — `bodyweight`, `needs: []`, `none`/`reps`, `highRep`, `{kg:0, lb:0}`, `bodyweightFraction: 0`, `level: 'beginner'` (`≤` `Seated_Calf_Raise`), `isolation`/`push`, `unilateral: true`. | **Yes** — max shared run: **3 words** (`"to the floor"`; **2 words** `"a wall"` in Wikipedia); original phrasing. | **Yes** (Wikipedia `Calf_raises` + NASM `blog.nasm.org/calf-workouts` + Europe PMC heel-rise abstracts; author opened 1 — Issue 1). |

---

## Revert Cost Analysis (Commits 1–3)

Every commit (`5fd330d`, `58729df`, `430f5e4`, `55d95ca`, `8640b5e`) typechecks. Because Commit 4 (`55d95ca`) regenerated fixtures/reports once for all three parts, striking any of Commits 1–3 requires regenerating `tools/data/reports/*.json` and `tools/data/fixtures/` (`npm run data:exercises && npm run data:manifest && npm run data:fixtures`):

1. **Striking Commit 1 (`5fd330d` — bodyweight substitutes & chains):**
   - Conflicts with Commit 4 (`55d95ca`) in `tools/data/src/substitution-report.test.ts` (the 8 updated pinned preview cells and the `??` cleanup on lines 544–553).
   - Also requires reverting the 8 preview cells in `EXPECTED_SUBSTITUTION_PREVIEW` back to `null`, regenerating `fixtures/exercises.json` (`142 → 139`) and `reports/{exercises,fixtures,manifest}.json` (`903 → 900`, `byNeeds.none` `656 → 653`, `additionsCount` `23 → 20`), and updating the B2c bullet in `docs/ARCHITECTURE.md` §11.1/§11.4.
2. **Striking Commit 2 (`58729df` — bar/dip reclassification & heuristic):**
   - Hits a 2-hunk conflict against Commit 4 (`55d95ca`) on `Bodyweight_Mid_Row` in `tools/data/curation/exercises.csv` and `tools/data/src/needs.test.ts` (Issue 5; resolve by keeping `Bodyweight_Mid_Row` absent from `exercises.csv` and `other` in `needs.test.ts`).
   - Also requires regenerating `reports/{exercises,manifest}.json` (`overridesApplied` `104 → 97`, `byNeeds.pullUpBar` `20 → 19`, `byNeeds.none` `656 → 657`, `byLoadType.bodyweight` `15 → 9`, fallback counts at `homeGym` and `bodyweightPullUpBar`) and removing the reclassification/heuristic sentences in `docs/ARCHITECTURE.md` §11.4. Pinned 22 × 5 preview is unaffected.
3. **Striking Commit 3 (`430f5e4` — B2b follow-up overrides):**
   - Clean `git revert` on code, curation, and tests.
   - Requires regenerating `reports/{exercises,manifest}.json` (`overridesApplied` `104 → 101`, `byNeeds.rack` `82 → 81`, `byNeeds.none` `656 → 657`, `byLoadType.plateLoaded` `74 → 73`, `byLoadType.stack` `108 → 109`, `homeGym` `notFitting` `383 → 381`). Pinned 22 × 5 preview and `fixtures/exercises.json` are unaffected (none of the four exercises is in `select.json`, chains, or templates).

---

## Notes for the Coordinator (Not B2c Fixes)

- **WebKit E2E vs `apps/web/public/data/` (`source: "full"`):** Leaving `apps/web/public/data/` populated from `npm run data:build` (`source: "full"`, `8,815.31 KiB` SW precache including `7.5 MB` `foods-generic.9ae73419584f.json`) causes `npm run build` (`data:ensure`) to keep the full bundles instead of building the small CI fixtures (`source: "fixtures"`), adding multi-second fetch + SHA-256 + Zod-validation load to every fresh WebKit context in Playwright (`7.45 s` just to fetch `foods-generic` under load). `apps/web/public/data/` has been deleted at the end of this review per `B2c-review.md` Hard rules so subsequent builds regenerate from fixtures. Consider having `npm run test:e2e` or a CI pre-step ensure `fixtures` unless testing a release bundle.
- **Coarse `'shoulders'` enum in automatic (non-chain) fallback:** Because `MUSCLES` has one `'shoulders'` value covering anterior, lateral, and posterior deltoids, `fx:cs-prone-y-t-w-raise` (`isolationUpper`, `primaryMuscles: ['shoulders', 'traps']`, `level: 'intermediate'`) becomes the automatic `samePattern` fallback at `bodyweight` / `bodyweightPullUpBar` (score `40–45`) for several `intermediate` lateral/front-raise and shrug exercises (e.g. `fx:Lying_One-Arm_Lateral_Raise`, `fx:Standing_Front_Barbell_Raise_Over_Head`, `fx:Snatch_Shrug`). `fx:Side_Lateral_Raise` (`beginner`) is unaffected because the level guard skips `intermediate` candidates. Splitting deltoid heads would be a breaking schema change, so this is expected v1 behaviour.
- **Catalog follow-ups:**
  - `fx:One_Arm_Chin-Up` upstream instructions describe a towel-assisted progression (`"placing a towel around a chin up bar"`) and end step 3 with `"position.v"`; a future curation pass could rewrite its instructions cleanly.
  - `fx:Muscle_Up` and `fx:Kipping_Muscle_Up` stay `equipment: 'other'` (upstream instructions use gymnastics rings), while B2b rule `P1` still tags them `needs: ['pullUpBar']`; harmless because `other` already gates them on "Other equipment", or a `needs.csv` row could clear `pullUpBar` later.
  - Pre-existing name/alias collisions from B2 (not introduced by B2c; all 3 new `fx:cs-*` rows have 0 collisions): `'parallel bar dip'` (`fx:Dips_-_Triceps_Version` alias vs `fx:Parallel_Bar_Dip` name), `'triceps pushdown'` (`fx:Triceps_Pushdown` vs `fx:Triceps_Pushdown_-_Rope_Attachment` alias), and `'sled push'` (`fx:Sled_Push` vs `fx:cs-sled-push` alias), plus 3 rows in `exercises.csv` (`Pullups`, `Pushups`, `Wide-Grip_Lat_Pulldown`) whose `aliases` list repeats their curated `name` in lowercase.
- **Gastrocnemius vs soleus bias:** Replacing `fx:Seated_Calf_Raise` (bent-knee, soleus-biased) with `fx:cs-single-leg-calf-raise` (straight-knee, gastrocnemius-biased) at no-equipment gyms matches the existing standing calf raises already in `Seated_Calf_Raise`'s chain (`B2c.md:91–92`).

---

## Checked and Fine

- **Catalog diff (§4):** Verified `base-exercises.json` SHA-256 (`6f6fe7558daa…`), ran the author's `catdiff.mjs` and our own Python field-by-field diff (`verify_all.py`). Outputs agree completely: `900 → 903`, `3` added, `0` removed, `11` changed, every single field tracing to Deliverable 1, 2, or 3.
- **Empty cells (§6):** Verified all 7 remaining `–` cells (`Side_Lateral_Raise` × 2, `Bent_Over_Barbell_Row`, `Seated_Cable_Rows`, `Pullups`, `Close-Grip_Front_Lat_Pulldown`, `Barbell_Curl` @ `bodyweight`). Read `fx:Kneeling_Arm_Drill` in full (a kneeling sprint arm-swing conditioning drill, rightly rejected). Confirmed doorframe, towel-on-door, and under-table rows fail beginner-alone home safety (interior door trim/molding can pull off under body weight; doors/chairs/tables move or slip).
- **Chains & preview (§7):** Verified `SUBSTITUTION_CHAINS` appends the 3 new `fx:cs-*` IDs only at the very end of the 4 target chains (`Barbell_Shoulder_Press`, `Dumbbell_Shoulder_Press`, `Face_Pull`, `Seated_Calf_Raise`), leaves existing member order untouched, keeps the doc comment accurate (`Chin-Up` still ends both row chains), and changes nothing else in `packages/core/src/training/`. Both our scratch Node script (`recompute_node.mjs` calling `@castiron/core/training` `substituteFor`) and our independent Python implementation (`recompute_sub.py`) match all `110` preview cells and all `5` fallback tables with `0` differences.
- **Reclassification & fallback picks (§8):** Scanned all `157` base `other` exercises and all upstream `other` records in `free-exercise-db-1932bd844ae8.json` (`verify_all.py`, `verify_part2.py`). Read full upstream instructions for every bar/dip/ring/strap candidate, including `fx:Rocky_Pull-Ups_Pulldowns` to the end (front + behind-the-neck wide-grip pull-ups on a pull-up bar, no cable machine). Confirmed `Bodyweight_Mid_Row` (inverted hang with legs hooked over the bar), `Muscle_Up` / `Kipping_Muscle_Up` (rings), `Ring_Dips` (rings), `Weighted_Pull_Ups` (dip belt), `Weighted_Bench_Dip` (plates + bench), and `Suspended_*` / `Inverted_Row_with_Straps` (straps) stay `other`. Verified all non-chain fallback picks of reclassified exercises (`Gironda_Sternum_Chins`, `Side_To_Side_Chins`, `Mixed_Grip_Chin`) match the author's table and pass tests 1, 2, and 4 (`cs-pendlay-row → Gironda_Sternum_Chins` and `Alternating_Renegade_Row → Mixed_Grip_Chin` are `sharedPrimary` matches, accurately flagged by the author).
- **Heuristic (§9):** Tested `WEIGHTED_BODYWEIGHT_NAME_HEURISTIC` in Node and Python across all singular/plural forms, `Bench Dips`, `Gorilla Chin Crunch`, `Chin To Chest Stretch`, and all `903` exercises (`13` bodyweight matches: `6` D2 reclassifications + `4` pre-B2c matches + `3` `exercises.csv` rows; `7` non-bodyweight name matches all unaffected). Constant is named, exported, and documented as a heuristic.
- **Deliverable 3 overrides (§10):** Verified `Snatch_Balance` (`needs: ['rack']`), `Chair_Squat` (`machine → smith`, `stack → plateLoaded`, confirmed against upstream instructions and two public Smith chair-squat guides), `Close-Grip_EZ_Bar_Curl` and `Decline_EZ_Bar_Triceps_Extension` (`barbell → ezBar`, only `equipment` changed, `Decline_EZ_Bar_Triceps_Extension` keeps `['rack', 'bench']`), and `Gorilla_Chin_Crunch` (`bodyweight`, `none`, `reps`, `fraction: 0`, `needs: ['pullUpBar']`). Confirmed none is in `TEMPLATE_EXERCISE_IDS` or `SUBSTITUTION_CHAINS`.
- **Fixtures & guards (§11):** `select.json` has `142 ≤ 160` IDs (`+3` new chain members only), covers every template and chain ID, `fixtures/` totals `902,963 < 1,000,000` B, all `142` fixture exercises match the full build byte-for-byte, `0` unresolved audit hits (curated and upstream), `0` missing/unreachable chain IDs.
- **ARCHITECTURE, scope, hygiene, licences & merge readiness (§§12–16):**
  - `git diff 76253a2...HEAD -- docs/ARCHITECTURE.md` touches only §2.1, §11.1, and §11.4, does not duplicate A1x, fixes the stale `reports/substitution.json` name to `reports/exercises.json`, and matches the merged code.
  - `git diff --name-only Kav1n/feat-fitness-nutrition-app...HEAD` touches only the 14 allowed files; `packages/core/src/schema/**`, `package.json`, `package-lock.json`, and `docs/DATA_LICENSES.md` are untouched (`DATA_LICENSES.md` §3 already covers `fx:cs-*` additions under CC0 1.0 / The Unlicense).
  - Zero committed files over 1 MB; zero `.cache` or `public/data` files tracked; zero `Date`, `Math.random`, or network/cache reads in transforms or tests; all 9 new unit tests carry `[PG-8]`; zero image/video paths in the built exercise bundle.
  - `git merge-tree --write-tree HEAD Kav1n/feat-fitness-nutrition-app` exits `0` (`61d562be5133770cedf8330c604cc84c23864bdd`, zero conflicts).

---

## Unverified
- Upstream JPG images (`Chair_Squat/*.jpg`, etc.) are intentionally stripped and not cached in this repo (`DATA_LICENSES.md` §3); `Chair_Squat` Smith-machine identity was verified from its upstream instructions and two external exercise guides instead.
- External pages that returned HTTP 403/402/empty-SPA without login or anti-bot challenges (`exrx.net`, `acefitness.org`, `reddit.com/r/bodyweightfitness/wiki`) were not bypassed per project rules; alternative open public sources (`nasm.org`, Europe PMC, `hingehealth.com`, `wikipedia.org`, `gymnation.com`, `repfitness.com`) were opened and verified instead.
- The four WebKit E2E specs (`db-csp`, `db-liveupdate`, `db-locks`, `shell`) timed out in the full loaded CI run and are being checked separately on the integration branch by the coordinator (`desktop-chromium` E2E passed 39/39, and `smoke.spec.ts` + `db-sw.spec.ts` passed 33/33 across all browsers when rerun alone).
