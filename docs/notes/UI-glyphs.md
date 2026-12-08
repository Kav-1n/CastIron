# UI-glyphs — movement-pattern glyphs drawn for Castiron

Worker: Antigravity, Claude Opus (took over from the Claude Sonnet worker, dispatch ctx_30ee17d23a63, at 04:12 UTC).
Reviewer: Gemini Neon. Branch `Kav1n/ui-glyphs`, on top of the Sonnet snapshot `adc5591`.

## Round 5 (Neon re-review 4 of `f24f0e4`)
Input: the fourth Neon re-review (lines 408 to 516 of the review note on `Kav1n/ui-glyphs-review`), verdict FIX
NEEDED: carry, curl and extension FAIL, verticalPull to sharpen, an audit hole (the joint-mouth allowance was
pair-wide), and stale "back pad" comments for legIsolation. This round redraws the three FAILs, sharpens the pull-up,
makes the allowance local to each exposed run and fixes the comments. The other twelve glyphs (squat, hinge, lunge,
horizontalPush, verticalPush, horizontalPull, core, conditioning, mobility, raise, legIsolation, generic) are
byte-identical to `f24f0e4`, shapes and comment lines alike (only the legIsolation comment text changed). The
integration branch was not merged. Generator of record: `.shots/UI-glyphs/tools/mix5.mjs` (the twelve PASS shapes
read straight from the round-4 file, the four new ones from the builders in `cand5.mjs`), spliced into
`movementGlyphs.ts` by `emit5.mjs` (all gitignored).

### The four changed glyphs
| Glyph | Review | k | Fill | Round 5 |
|---|---|---|---|---|
| verticalPull | sharpen | 0.99 (was 0.96) | 74.2 % | Chin over the bar: the bar's lower edge sits level with the bottom of the head, the bar is 20 units wide with short uprights (6 units) down from its ends, the hands grip wide, the elbows sit low and out with the forearms 70° up to the bar (a W), the legs hang 6° apart. No longer a T: the raise holds its arms level and dumbbells at the ends, the press holds straight arms in a Y high above the head. |
| carry | FAIL | 0.96 | 74.7 % | Redrawn: elbows out (upper arms 30° below level), forearms nearly straight down (15° off vertical), an open-handle kettlebell (a white window under each hand) hanging clear of joined legs. The outline now drops straight down from the elbows instead of flaring into a cape or skirt. |
| curl | FAIL | 0.96 (was 0.99) | 74.7 % | Redrawn as the two-arm front curl the review allowed: the upper arms run down and out (55° below level) so the elbows sit at the waist line (elbow y 11.25 against the torso's lower centre at 11.64), the forearms curl up and out 55° in a V, and a level dumbbell sits in each hand beside the head with a clear gap. Distinct from the raise (level straight arms) and the press (straight arms high in a Y). |
| extension | FAIL | 0.96 | 74.7 % | Redrawn as a cable pushdown in the horizontalPull grammar: a weight-stack column 4 units wide at the right, standing from the top of the canvas to the floor, with its top pulley arm running left to the cable; the cable drops straight to a short handle bar (3.5 wide) in the hand; the upper arm is pinned at the side (75° below level), the forearm presses down and forward (20° below level). |

The curl (V arms, dumbbells beside the head, two legs) and the extension (profile, one leg, a column) no longer share
the narrow standing pillar of round 4. All four stay inside `k` 0.95 to 1.18 and fill 66 to 75 % of the disc.

Deviations: the curl's elbows are at the waist line rather than below it. With the canon's limbs, dropping them
further (upper arm 60 to 70°, shoulder set 2.25 to 2.5) brings the elbow within 0.87 to 0.97 units of the thigh or
gives a hairline torso-arm join, which the audit rejects. Byte saving: the dumbbell outlines of the curl and the
carry's handles are written with relative `h` and `v` steps where every edge runs level or upright (same nodes,
fewer bytes), so the largest markup stays under the cap.

### Byte-identity check (`.shots/UI-glyphs/tools/cmp5.mjs`, against `old-r4.ts` = `f24f0e4`)
```
squat           SAME 748 B
hinge           SAME 418 B
lunge           SAME 541 B
horizontalPush  SAME 487 B
verticalPush    SAME 734 B
horizontalPull  SAME 474 B
verticalPull    changed 623 B
carry           changed 715 B
core            SAME 412 B
conditioning    SAME 685 B
mobility        SAME 404 B
curl            changed 661 B
extension       changed 488 B
raise           SAME 704 B
legIsolation    SAME 625 B
generic         SAME 120 B
12 same, 4 changed
```
`git diff -U0 f24f0e4 -- movementGlyphs.ts` touches shape lines only in the verticalPull, carry, curl and extension
entries; the other diff hunks are the header (style and equipment paragraphs) and the five comments named above.

Markup (no size): largest squat 748 B, set 1,843 B gzip-9 (round 4 1,883 B). At 28 px (and at 49 px, the same
length): largest 771 B, set 1,865 B gzip-9 (round 4 774 B and 1,906 B). Caps 800 B and 3 KB.

### Audit hardening: the joint-mouth allowance is local to each exposed run (`movementGlyphAudit.ts`)
Round 4 excused every exposed narrow place on a pair once any one crossing of that pair was covered by a third part,
the run length was the spread of all exposed places, and nothing asked the notch to open out. The review's two
counter-examples passed: (A) a parallel 1.75 × 1 unit slit covered at one end, (B) an exposed 1 unit slit far from
the place a third part covers on the same pair. Now `exposedGap` classifies each outline sample as clear (≥ 1.5),
covered (narrow, the middle of the crossing inside a third part) or exposed, walks the closed outline and judges each
unbroken run of exposed samples on its own. A run passes only as a joint mouth: it starts right at a covered sample
and ends at a clear one (contiguous with the cover, open at the other end), widens at every step away from the cover
by at least the new `MIN_WIDEN` 0.1 unit per unit along the outline, stays at least `MIN_JOIN` 1 wide and runs at
most `MAX_NOTCH` 2 units. An outline with every sample exposed fails. Messages keep their format.

Fixtures in `movementGlyphs.test.ts`: tapering notch (passes), slow taper (`gap 1.104 between shape 0.0 and shape
1.0`), the round-4 parallel short notch (now fails, `gap 1.25`), long notch and crack (fail, unchanged), the review's
A and B (`gap 1 between shape 0.0 and shape 1.0` each).

The hardened rule flags none of the twelve PASS glyphs (nor any round-4 glyph), so nothing was redrawn for it.

Break-and-revert (`.shots/UI-glyphs/tools/br5.mjs`, output `breakrevert-r5.txt`; old = the `f24f0e4` audit):
```
A parallel 1.75 x 1.0 slit         old: []  new: ["gap 1 between shape 0.0 and shape 1.0"]
B disjoint exposed 1.0 slit        old: []  new: ["gap 1 between shape 0.0 and shape 1.0"]
r4 (all 16 f24f0e4 shapes)         old: []  new: []
r3 horizontalPull, r3 curl         old and new: gap 1.25 (both still caught)
now (all 16 round-5 shapes)        old: []  new: []
partly covered gap                 old and new: gap 1.25
fully covered gap                  old: []  new: []
open gap                           old and new: gap 1
short notch 1.5 u, 1.25 wide       old: []  new: ["gap 1.25 between shape 0.0 and shape 1.0"]
long notch 2.5 u, 1.25 wide        old and new: gap 1.25
short crack 1.5 u, 0.75 wide       old and new: gap 0.75
tapering notch (widens 0.15/unit)  old: []  new: []
slow taper (widens 0.1/unit)       old: []  new: ["gap 1.104 between shape 0.0 and shape 1.0"]
```
Revert: with the `f24f0e4` audit copied over `movementGlyphAudit.ts` (`git diff f24f0e4` on it then empty),
`movementGlyphs.test.ts` fails 1 of 77 (the negative-fixtures test: `expected [] to deeply equal [ Array(1) ]`, the
slow taper); with the round-5 audit restored (`cmp` identical) all 77 pass. Output in `revert-r5.txt`.

### Comment nit
The legIsolation comment in `movementGlyphs.ts` and the header's equipment paragraph named a back pad the drawing
does not have; the drawing is torso, arm, working leg, hanging leg, seat pad, seat post, base and ankle roller. Both
now say "a seat pad on a post and a base" (header: "the leg-extension machine adds a base and an ankle roller"), and
the round-4 table row below no longer mentions a back pad. The header also describes the new pull-up bar (a bar with
short uprights at its ends) and the pushdown cable (up to the top pulley arm of a weight-stack column).
`docs/DATA_LICENSES.md`: "poses revised in rounds 4 and 5".

### Checks (targeted; no full CI this round)
| Check | Result |
|---|---|
| Prettier `--check` on the changed source files | clean |
| `LINT_BASE=bcbc61d npm run lint:changed` | exit 0 (5 files) |
| `npm run typecheck` | exit 0 |
| Vitest `movementGlyphs.test.ts`, `MovementGlyph.test.tsx`, `MovementGlyph.integration.test.tsx`, `--maxWorkers=2` | 3 files, 104 tests passed |
| `npm run build`; `npm run check:bundle` | PASS; initial route 183.00 KB gzip (17.00 KB headroom), unchanged |
| `ExerciseDetailView-*.js` gzip | 7,169 B (`gzip -6`), 7,160 B (`-9`); round 4 7,231 / 7,207 |
| Glyph markup | largest 748 B (771 B at 28 or 49 px) of the 800 cap; set 1,843 B gzip-9 (1,865 B at 28 px) of the 3 KB cap |
| `e2e/training-glyphs.spec.ts` desktop-chromium, `GLYPH_SHOT_SCHEME=light` then `dark`, `--workers=1`, nice, timeout | 4 passed, 4 passed (16 app shots, all md5s unique) |
| `e2e/training-glyphs.spec.ts` iphone-webkit, `--workers=1` | 3 passed, 1 skipped (the Chromium-only shot test) |
| `e2e/progress-exercise.spec.ts` desktop-chromium, `--workers=1` | 5 passed |

### Pictures (`.shots/UI-glyphs/`, gitignored; round-4 set moved to `round4-f24f0e4/`)
- `before-after-1x.png`, `before-after-2x.png`: round 2 (outline) → round 5 (filled) in the 32/40/56 discs, light,
  dark, increased contrast and forced colours; the four round-5 changes tagged.
- `changed-r4-r5.png`: only verticalPull, carry, curl and extension, round 4 beside round 5, same sizes and schemes.
- `contact-sheet-1x.png`, `contact-sheet-2x.png`: every round-5 glyph in its discs, four themes plus forced colours.
- `lucide-comparison.png`: the glyphs beside the Lucide icons the app uses.
- `library-list-*` and `library-detail-*` at 1440×900, 390×844 and 200 % text at 390 and 320, light and dark.
- `CHANGED-round5.txt`: the list of changes.
I looked at every glyph at 32 px in light, dark, increased contrast and forced colours beside the PASS glyphs: the
pull-up reads as a figure hanging from a framed bar (W arms) and no longer as a T; the carry drops straight down with
two bells at the hands; the curl's V arms and level dumbbells keep it apart from the raise's flat arms and the press's
high Y; the extension's solid column and top arm read as a cable station beside a standing figure.

### Open issues
- Curl elbows at the waist line, not lower (canon and audit limit above); for Neon re-review 5 to judge.
- The extension column runs the full height of the canvas; at 32 px it is the heaviest single shape in the set.

## Round 4 (Neon re-review 3 of `e1090b3`)
Input: the third Neon re-review (lines 317 to 403 of the review note on `Kav1n/ui-glyphs-review`), verdict FIX
NEEDED with 6 FAIL glyphs, 4 WEAK glyphs, a length-scale range that was too wide and an audit hole. This round
redraws the six FAILs, sharpens the four WEAKs, narrows `k` to 0.95 to 1.18, fixes the audit's gap check and keeps
squat, verticalPush, raise and generic byte-identical (checked by script against `e1090b3`). Lunge and conditioning
keep their PASS poses; only their scale changed (1.37 → 1.18 and 1.25 → 1.18). The integration branch was not merged
this round. Generator of record: `.shots/UI-glyphs/tools/mix.mjs` (round-4 builders in `cand.mjs`, the rest from
`sil4.mjs`, all on the `r3lib.mjs` canon), emitted into `movementGlyphs.ts` by `emit4.mjs` (all gitignored).

### Each glyph (k, fill of the disc diameter, what changed and why)
| Glyph | Review | k | Fill | Round 4 |
|---|---|---|---|---|
| squat | PASS | 1 | 72.9 % | Byte-identical. |
| hinge | FAIL | 1.12 (was 1.2) | 72.0 % | Redrawn: kettlebell deadlift in profile, shins vertical, hips pushed back, flat back 30° above horizontal with the head leading, the arm straight down to the kettlebell; the bell hangs under an open handle (a white window between hand and bell) and a white triangle shows between arm and legs. |
| lunge | PASS | 1.18 (was 1.37) | 66.6 % | Same pose; proportions only. |
| horizontalPush | FAIL | 1.18 (was 1.31) | 67.4 % | Redrawn: lying figure with the arm vertical, a slim side-on barbell 6.75 units above the shoulder (well over 3 units above the chest), bench pad 1.5 units below the torso on its post, simpler legs. |
| verticalPush | PASS | 0.99 | 74.7 % | Byte-identical. |
| horizontalPull | WEAK | 1.15 (was 1.14) | 72.1 % | Sharpened: the elbow flatter (upper arm 172°, forearm −15°) so the hand and the level cable sit higher; the cable keeps 2.50 units from the legs and 2.00 from the head; the elbow is clearly behind the torso. |
| verticalPull | WEAK | 0.96 | 74.5 % | Sharpened: the uprights are gone (a plain bar), the legs spread from 10° to 12° so the shins part by more than 1.5 units. |
| carry | FAIL | 0.96 | 73.0 % | Redrawn: front view, upright dumbbells clear of the legs, legs apart. Deviation below. |
| core | WEAK | 1 (was 0.98) | 71.7 % | Sharpened: forearm plank on an incline of about 19.5° with the toes on the floor at the left and the forearm on the floor under the shoulder, a white triangle under the body. Round 3's builder had sent the legs up and back (toes in the air); fixed. |
| conditioning | PASS | 1.18 (was 1.25) | 69.9 % | Same pose; proportions only. |
| mobility | FAIL | 1.18 (was 1.41) | 67.9 % | Redrawn: sphinx (low cobra) in profile, pelvis and legs flat on the floor, chest arched up on the forearm, upper arm upright, head up. Deviation below. |
| curl | FAIL | 0.99 (was 0.96) | 74.2 % | Redrawn: one-arm dumbbell curl from the front, upper arm by the side, forearm curled up and in (about 60°), a level dumbbell in the hand, a white pocket under the arm. Deviation below. |
| extension | FAIL | 0.96 | 74.7 % | Redrawn: cable pushdown in profile, the elbow clear of the torso in front, the forearm pressing down and forward (20° below level), a vertical cable from the hand to a small centred top bar (3 units wide). Deviation below. |
| raise | PASS | 0.95 | 74.3 % | Byte-identical. |
| legIsolation | WEAK | 1.18 (was 1.24) | 69.7 % | Sharpened: a seat pad on a post that overlaps seat and base, a separate base 1.75 units clear of the resting foot, the working shin raised under an ankle roller, the other leg hanging (no back pad; round 5 corrected this row and the code comments, which had named one). |
| generic | PASS | 1 | 72.9 % | Byte-identical. |

Every figure is now 18 to 20.5 units on its larger side (65.6 to 74.7 % of the disc). Standing figures fill 72 to
74.7 %; the compact poses that hit `k` 1.18 (lunge, horizontalPush, mobility, legIsolation, conditioning) fill 66.6 to
69.9 %, as the review allowed (down to about 65 %).

### Where the canon forced a deviation from the review's guidance
The canon is fixed (head `r` 2.25 with its 1.5 neck gap, torso 4.5 wide, limbs 2.5 thick, segments 3.25 to 4.25 × k),
and with `k` now capped at 1.18 some suggested poses do not fit the 1.5-unit clear-gap rule:
- **carry, arms 32° instead of about 15°.** In a front view the hands sit beside the hips; at 15° a dumbbell or
  kettlebell touches the thigh. Upright dumbbells clear the legs by 1.5 units from about 30°; kettlebells would need
  about 42° and then read as a dress or skirt at 32 px (tried, rejected). So the arms angle out 32° with upright
  dumbbells.
- **mobility, sphinx instead of a straight-arm cobra.** A straight arm (3.5 + 3.25 × k) lifts the chest so high that
  the head leaves the 22.5 canvas or the figure falls under 18 units wide; on the forearm the chest still arches up
  clearly and the legs stay on the floor.
- **curl, front view instead of a side view.** In profile the forearm folds over the upper arm and the dumbbell sits
  on the head's neck gap; a 2-unit pocket is not possible there. From the front the arm curls beside the torso and
  keeps a clear pocket.
- **extension, pushdown instead of an overhead dumbbell extension.** Overhead, the upper arm runs through the head
  disc at every angle the canon allows. The pushdown keeps the review's other option: elbow clear, forearm down,
  cable ending at a small centred top bar. A wider top bar (1.25 or more each side) comes within 1.5 of the head.
- **core incline about 19.5°** (inside the review's 18 to 22°); **hinge back 30°**, as asked.
- **horizontalPull cable gap 2.50** (asked ≥ 2.5): the gap is set by the hand height, not by the leg angle.

### Audit fix: the gap is measured along every exposed stretch (`movementGlyphAudit.ts`)
Round 3's gap check measured the single narrowest crossing between two parts and excused the whole pair when a third
part covered that point, so a slit that a third part covered at one end and left open further along passed (round
3's horizontalPull, cable against thigh, and its curl). The new `exposedGap(p, q, others)` samples both outlines every
0.125 unit; a place narrower than `MIN_GAP` 1.5 is hidden only when the middle of its crossing lies inside a third
part. Exposed narrow places pass only as the short mouth of a joint (an armpit-like notch that continues under a
third part, stays at least `MIN_JOIN` 1 wide and runs no more than the new `MAX_NOTCH` 2 units out from under it);
without that allowance the unchanged squat fails (1.045), so the strict version was rejected. `MIN_EXTENT` 19.25 →
18 so compact poses may fill about 66 % of the disc. Messages keep their format. New negative fixtures in
`movementGlyphs.test.ts`: a partly covered slit (fails), the exact round-3 horizontalPull path (fails with
`gap 1.25 between shape 0.3 and shape 0.4`), a short joint notch (passes), a long notch (fails), a 0.75 crack (fails).

Break-and-revert proof (`.shots/UI-glyphs/tools/breakrevert.mjs`, output in `breakrevert-r4.txt`):
- Round-3 shapes: old audit passes all 16; the new audit fails horizontalPull (`gap 1.25 between shape 0.3 and shape
  0.4`) and curl (`gap 1.25 between shape 0.0 and shape 0.3`) and passes the other 14.
- Round-4 shapes: both audits pass all 16.
- Fixtures: partly covered slit old [] / new fail; fully covered gap both []; open gap both fail; short notch old
  fail / new []; long notch both fail; crack both fail.
- Revert: with the round-3 audit put back in place (only `MIN_EXTENT` set to 18) `movementGlyphs.test.ts` fails 1
  of 77 (the negative-fixtures test: expected `gap 1.25 between shape 0.0 and shape 1.0`, received `[]`); with the
  new audit restored all 77 pass.

### Checks (targeted; no full CI this round)
| Check | Result |
|---|---|
| Prettier `--check` on the 4 changed source files | clean |
| `LINT_BASE=bcbc61d npm run lint:changed` | 0 problems (5 files; a first run flagged two `no-unnecessary-condition` errors from a closure-mutated flag, fixed by an inline loop) |
| `npm run typecheck` | exit 0 |
| Vitest `movementGlyphs.test.ts`, `MovementGlyph.test.tsx`, `MovementGlyph.integration.test.tsx`, `--maxWorkers=2` | 3 files, 104 tests passed |
| `npm run build`; `npm run check:bundle` | PASS; initial route 183.00 KB gzip (round 3: 183.01; the glyphs are not on the initial route, the 0.01 is chunk-hash noise) |
| `ExerciseDetailView-*.js` gzip | 7,231 B (`gzip -6`), 7,207 B (`-9`); round 3 about 7,033 |
| Glyph markup at 28 px | largest 774 B (carry; round 3 771 B) of the 800 cap; whole set 1,906 B gzip at level 9 (round 3 1,758) of the 3 KB cap |
| `e2e/training-glyphs.spec.ts` desktop-chromium, `GLYPH_SHOT_SCHEME=light` then `dark`, `--workers=1`, nice, timeout | 4 passed, 4 passed (shots saved, 16 app shots, all md5s unique) |
| `e2e/training-glyphs.spec.ts` iphone-webkit, `--workers=1` | 3 passed, 1 skipped (the Chromium-only shot test) |
| `e2e/progress-exercise.spec.ts` desktop-chromium, `--workers=1` | 5 passed |

### Pictures (`.shots/UI-glyphs/`, gitignored; round-3 set moved to `round3-e1090b3/`)
- `before-after-1x.png`, `before-after-2x.png`: round 3 (e1090b3) → round 4 in the 32/40/56 discs, light, dark,
  increased contrast and forced colours; changed glyphs tagged.
- `contact-sheet-1x.png`, `contact-sheet-2x.png`: every round-4 glyph in its discs, four themes plus forced colours.
- `lucide-comparison.png`: the glyphs beside the Lucide icons the app uses.
- `library-list-*` and `library-detail-*` at 1440×900, 390×844 and 200 % text at 390 and 320, light and dark.
- `CHANGED-round4.txt`: the list of changes.
I looked at every glyph at 32 px in light, dark, increased contrast and forced colours beside the PASS glyphs: all
sixteen read as distinct silhouettes; the curl and extension are the closest pair (both standing, one arm working)
and stay apart by the dumbbell against the vertical cable.

### Open issues
- The four canon deviations above (carry 32°, sphinx, front-view curl, pushdown) are for Neon re-review 4 to judge.
- Simplification (nit 13) only partly done: horizontalPush (528 → 510 B at 28 px), verticalPull (671 → 644 B,
  uprights removed) and conditioning (741 → 708 B) got shorter, but the redrawn carry (603 → 774 B, now the largest),
  curl (526 → 678 B) and legIsolation (472 → 648 B) gained equipment detail the review asked for; the set grew from
  1,758 to 1,906 B gzip. Both stay inside their caps (800 B, 3 KB).

## Redraw round 3: filled silhouettes (Kavin, 2026-12-08)
Kavin asked for a change of style for the 16 movement glyphs only: filled solid pictograms drawn for Castiron, one
family with the same proportions, solid ink in `currentColor`, readable at 32 px in light, dark and forced colours.
The app's own icons stay Lucide outlines. Nothing is copied, traced or imitated from Apple, Olympic or sports
pictograms, Hevy, MuscleWiki or any other set: every glyph is generated from the written canon below by a small
script (`.shots/UI-glyphs/tools/r3lib.mjs` and `sil2.mjs`, gitignored) and pasted into `movementGlyphs.ts`. This
round also folds in the Neon review's pose guidance (load cue on the squat, hinge in profile with the arms down to
the load, vertical push at lockout and clearly different from the raise, a symmetric front-view pull-up, core
centred, kettlebells for the carry, figures centred near (12, 12) and filling 70 to 75 % of the disc).

The merge of `Kav1n/feat-fitness-nutrition-app` (`d00633f`) came first, as `bcbc61d` (one conflict in
`docs/DATA_LICENSES.md`, resolved by keeping both rows). Round-2 shots moved to `.shots/UI-glyphs/round2-9333ab2/`.

### Canon (header of `movementGlyphs.ts`)
- Head: a solid disc of `r` 2.25 with a clear neck gap of at least 1.5 units above the torso.
- Torso: a solid capsule 4.5 units wide (2.75 long before scaling). Limbs: solid capsules 2.5 thick with round
  ends; upper arm 3.5, forearm 3.25, thigh 4.25, shin 4.25 before scaling. No faces, hands or feet.
- Profiles face right; front views where the movement reads best from the front (squat, vertical push, pull-up,
  carry, raise). Front shoulders sit at the torso's top corners; front legs start inside the torso, so every join
  overlaps.
- Each glyph shows the key moment of the movement.
- Equipment, one grammar: barbell = bar 1.5 thick with plates 2.5 × 7; dumbbell = handle 1.5 between plates
  2 × 4.5; kettlebell = flat-based bell of `r` 2.5 under the hand; cable = a 1.5 line to a weight stack or pulley
  block; bench or seat = a 1.5 pad on a 2.5 post; pull-up bar = a bar on two short uprights.
- Fill: the ink's larger dimension is 19.25 to 20.5 units, centred on (12, 12) within half a unit. The glyph size is
  seven eighths of the disc (`GLYPH_SIZE_FOR_DISC` 32 → 28, 40 → 35, 56 → 49 px, was 26, 33 and 47), so every
  figure fills 70.2 to 74.7 % of the disc diameter.
- **Deviation from "same proportions everywhere":** head radius, neck gap, torso width and limb thickness are fixed
  in every glyph, but the segment lengths carry one scale `k` per glyph (0.95 to 1.41), fitted so that compact poses
  (cobra, lunge, bench press, leg extension, running) fill the canvas as fully as the standing ones; standing
  figures need about 0.95 to 1. With one fixed scale the compact poses would come out roughly a fifth to a quarter
  smaller than the standing ones (an estimate from `k`, not measured). `k` is noted beside each drawing.

### Each glyph
| Glyph | Pose (key moment) | k | Change of movement or load |
|---|---|---|---|
| squat | back squat from the front, bottom; barbell with plates across the shoulders, hands on the bar, knees out | 1 | hands now on the bar |
| hinge | kettlebell Romanian deadlift in profile, bottom; hips back, flat back tipped forward, arms hanging to the bell | 1.2 | load is a kettlebell (the round-2 end-on plate read as a head when filled) |
| lunge | profile, bottom; front thigh level, rear knee near the floor, torso upright, arm hanging | 1.37 | arm hangs (was a hand on the hip) |
| horizontalPush | bench press lockout, lying on the bench (pad and post), head right, arm straight up to the bar | 1.31 | barbell drawn side-on as a bar with plates above the hand (the end-on plate read as a second head) |
| verticalPush | dumbbell press from the front, lockout; arms straight up and out in a Y, dumbbells level, well above the head | 0.99 | none |
| horizontalPull | seated cable row in profile, finish; elbow back past the torso, cable level to a stack beyond the feet | 1.14 | none |
| verticalPull | pull-up from the front, top; chin over the bar, elbows down and out, legs hanging | 0.96 | the bar stands on two short uprights |
| carry | farmer's carry from the front; arms angled out by a kettlebell in each hand, legs apart | 0.96 | flat-based bells; legs apart (legs together read as an arrow) |
| core | forearm plank in profile, centred | 0.98 | none |
| conditioning | running in profile, flight phase; front knee up, rear leg back, arm forward | 1.25 | none |
| mobility | cobra in profile; hips on the floor, chest lifted on a straight arm | 1.41 | none |
| curl | dumbbell curl in profile; upper arm forward, forearm curling up, dumbbell in the hand | 0.96 | none |
| extension | cable triceps pushdown in profile; elbow at the side, forearm pressing down, cable up to the pulley | 0.96 | was an overhead dumbbell extension; with canon arm lengths the overhead pose put the weight behind the head and did not read |
| raise | lateral raise from the front, top; arms level at shoulder height, dumbbells upright | 0.95 | none |
| legIsolation | seated leg extension in profile; seat pad and post, shin up to a square ankle pad | 1.24 | none |
| generic | a dumbbell from the front (bar 20 long, plates 3.5 × 12) | — | none |

Variants rejected (drafts in `.shots/UI-glyphs/tools/`): end-on plate discs for the hinge and bench (read as heads),
an overhead triceps extension (arms too short to clear the head), a narrow Y press (dumbbells collided with the
head), a pull-up with the head under the bar, a carry with the legs together (read as an arrow), and a sharp-elbow
row arm drawn as one capsule (its miter made a spike; the arm is two capsules now).

### Data, rendering and audit
- `GlyphShape` is now `string | [cx, cy, r]`: one filled path (closed, clockwise subpaths) plus the head disc.
  Rounded rectangles, `GLYPH_RECT_RADIUS`, `GLYPH_STROKE_WIDTH` and `glyphStrokeWidth` are gone; `GLYPH_HEAD_RADIUS`
  (2.25) is new. Markup: `<svg viewBox="0 0 24 24" fill="currentColor"><path d="…"/><circle …/></svg>`, no stroke
  attribute. `MAX_GLYPH_MARKUP_BYTES` 600 → 800 (largest glyph, the squat, is 771 bytes at 49 px). `MovementGlyph`
  renders the same shapes with `fill="currentColor"`, keeping `aria-hidden` and `focusable="false"`.
- `movementGlyphAudit.ts` is rewritten for filled shapes: `M L H V A Z` only (absolute or relative), circular arcs
  only, every subpath closed, nothing drawn after `Z`, no repeated or redundant node, no segment under 0.5, every
  node, arc radius and disc on the quarter-unit grid (offset outlines of diagonal limbs need it to keep one limb
  thickness), ink inside 1.5..22.5, every subpath clockwise (so overlaps stay solid under nonzero fill). Spacing
  works on parts (each subpath and each disc): two parts either keep a gap of at least 1.5 units (1.75 px at the
  32 px disc) or overlap with a solid core of at least 1 unit. Two exemptions, both for ink that cannot be seen: a
  hairline overlap whose every overlap sample lies inside a third part, and a narrow gap whose midpoint lies inside
  a third part. Extent 19.25 to 20.5, centre within 0.5 of (12, 12).
- Tests (`movementGlyphs.test.ts`, `MovementGlyph.test.tsx`): house style on the markup (fill `currentColor`, no
  stroke attribute, no other fill, no colour literal, only `svg`, `path` and `circle`, byte cap at the 49 px size),
  the whole set under 3 KB gzip (it is 1,734 B), the 70 to 75 % fill formula, one head disc of `r` 2.25 and one
  path in every figure, every glyph passing the audit and the spacing rules, and negative fixtures for every fault
  class (repeated point, short segment, redundant node, outside the canvas, off grid, unsupported command,
  elliptical arc, unclosed subpath, drawing after `Z`, counter-clockwise subpath, disc off grid, disc without radius,
  disc outside, extent under and over, centre off, gap 1.25 against 1.5, touching parts, hairline join against a
  1 unit core, the two hidden-ink exemptions and their counter-cases, and markup with another fill, a stroke, a
  missing fill, a `rect` or a colour literal). The component test now parses the serialized markup with `DOMParser`
  (the merged ESLint rule forbids assigning `innerHTML`, ARCHITECTURE §13).
- `docs/DATA_LICENSES.md`: the Movement glyphs row now says original filled pictograms, AGPL-3.0-only, no
  third-party source.

### Commands and results (round 3)
All on the Linux server, Node 26, `E2E_PORT=4968`, one spec per Playwright run with `--workers=1`, under `nice -n 10`.
- `npx prettier --check` on the changed files: clean.
- `npm run lint:changed` (9 files): 0 problems (after replacing an `innerHTML` assignment in the component test).
- `npm run typecheck`: exit 0 (server, web, core, data).
- Vitest (`--maxWorkers=2`): `movementGlyphs.test.ts`, `MovementGlyph.test.tsx`, `MovementGlyph.integration.test.tsx`
  and `training-logger.test.tsx`: 4 files, 111 tests passed.
- `npm run build`: exit 0. `npm run check:bundle`: PASS, 16.99 KB headroom (initial route 183.01 KB gzip).
- `e2e/training-glyphs.spec.ts`, desktop-chromium with `GLYPH_SHOT_SCHEME=light` and again with `dark`: 4 passed
  each (axe included). iphone-webkit: 3 passed, 1 skipped (the explicit 390×844 run, which iPhone WebKit already covers at its own size).
- `e2e/progress-exercise.spec.ts`, desktop-chromium: 5 passed.
- Full `npm run ci` not run (pre-merge gate, through the heavy queue).

### Bundle
- Initial route: 183.01 KB gzip (`npm run check:bundle`: PASS, 16.99 KB headroom under the 200 KB budget), the same
  as the brief's figure: the glyphs load with the exercise screens, not with the first route.
- Glyph chunk `ExerciseDetailView-*.js`: 7,043 B gzip, was 5,937 B at `9333ab2` (+1,106 B). The drawings account for
  it: the shape data is 1,756 B gzip now against 644 B in round 2 (filled outlines need both sides of every limb).

### Pictures (`.shots/UI-glyphs/`, gitignored; round-2 pictures in `round2-9333ab2/`)
- `before-after-1x.png`, `before-after-2x.png`: each glyph, round 2 (outline, `9333ab2`, at its 26/33/47 px sizes)
  beside round 3 (filled, 28/35/49 px), in the 32, 40 and 56 px discs, in lavender light, lavender dark, light with
  increased contrast, and forced colours (real Chromium emulation, `forcedColors: 'active'`). Movement or load
  changes are starred; the list is also in `CHANGED-round3.txt`.
- `contact-sheet-1x.png`, `contact-sheet-2x.png`: every round-3 glyph in its three discs, four themes and forced
  colours, with what maps to it and its fixture-catalog count.
- `lucide-comparison.png`: the filled glyphs beside the Lucide icons the app uses, at the three sizes, light and
  dark.
- `library-list-` and `library-detail-` at `390x844` and `1440x900`, plus the 200 % text shots at `390x844` and
  `320x844`, each `-light` and `-dark` (from the E2E spec, Chromium).
- Generated by `node .shots/UI-glyphs/tools/contact3.mjs` (no network: every request is aborted).

### Open issues (round 3)
- The per-glyph length scale `k` (0.95 to 1.41) departs from "same proportions everywhere"; Kavin or Neon may prefer
  one scale with smaller compact poses (cobra, lunge and bench press would shrink the most).
- Weakest at 32 px, by my own look: `extension` (the pulley block reads a little like a signpost), `curl` (the
  dumbbell sits close to the chest) and `hinge` (the forward torso and the bell merge into one mass at 28 px).
- The movement changes (extension → cable pushdown, hinge load → kettlebell, bench barbell side-on) need Kavin's OK.
- Neon's review of this round is next; nothing merges before Kavin sees the before/after sheet and says OK.

### Files changed in round 3 (on top of `9333ab2` and the merge `bcbc61d`)
- `apps/web/src/features/training/components/movementGlyphs.ts` (canon header, data model, the 16 drawings, sizes,
  markup)
- `apps/web/src/features/training/components/MovementGlyph.tsx` (filled rendering)
- `apps/web/src/features/training/components/movementGlyphAudit.ts` (filled-shape audit)
- `apps/web/src/features/training/components/movementGlyphs.test.ts`, `MovementGlyph.test.tsx`
- `docs/DATA_LICENSES.md` (Movement glyphs row), `docs/notes/UI-glyphs.md` (this section)

## Redraw round 2 (re-review 1 of `74834ac`)
Neon's re-review 1 of `74834ac` (`git show 2109088:docs/notes/UI-glyphs-review.md`, section "Re-review 1", per-glyph
table at lines 214 to 225) said FIX NEEDED: `verticalPull` and `extension` FAIL label-free recognition (majors) and
`hinge`, `horizontalPush`, `horizontalPull` and `mobility` are WEAK (minors). This round redraws the two FAIL glyphs,
sharpens the four WEAK ones, and mirrors `core` (the review's optional polish). The other nine glyphs, the sizes, the
disc, the stroke and every round-1 rule are unchanged; the geometry audit passes all 16 with no new exception.

### What changed, per glyph
| Glyph | Review (line) | Round 1 (`74834ac`) | Round 2 |
|---|---|---|---|
| `verticalPull` | FAIL, shield or trophy (219) | Lat pulldown from the front: a closed W pentagon with the head trapped in the middle | **Pull-up from the front, top position**: the bar at `y` 7, chin over the bar (the head ring rests on it), hands wide, elbows pulled down and out below the bar, open at the bottom, torso and two parted legs hanging below. Nothing closes into an outline any more |
| `extension` | FAIL, reads as the letter N (225) | Cable pushdown: body, diagonal arm and vertical cable | **Overhead dumbbell triceps extension in profile**, as the review suggested: the upper arm points straight up beside and behind the head, the forearm drops behind it to an open-ring dumbbell; no cable, no vertical third stroke |
| `hinge` | WEAK, wheelbarrow (214) | Head floating high at (19, 4) | Head brought onto the line of the spine at (20, 5.5), close to the shoulder; the body raised one unit with the arm a unit longer, so the plate ring (unchanged at 14.5, 17.5) now hangs at mid-shin in front of the shins instead of at the knee. The plate keeps `r` 3: it is the end-on barbell of the equipment grammar, and `r` 2.5 would break the grammar shared with `horizontalPush` |
| `horizontalPush` | WEAK, mixed perspective (216) | Side-profile bench with a front-view two-plate barbell above the head | One perspective: side profile throughout, the barbell end-on as one plate ring of `r` 3 directly over the vertical lockout arm (the review's first option) |
| `horizontalPull` | WEAK, laptop or stapler (218) | Reaching forward to a small handle tick | **Finish of the row**: elbow pulled back behind the upright torso, forearm forward to the handle, the cable level to an upright weight-stack stroke at the right edge (`x` 21.5), as the review suggested |
| `mobility` | WEAK, ski jump (223) | Smooth quarter-circle ramp with a floating head | Articulated cobra: legs flat to a clear hip joint, the chest a straight stroke up to a clear shoulder joint, the arm straight down to the floor a little in front, the head on the line of the chest. The arc is gone |
| `core` | PASS, optional mirror (221) | Plank facing left | Mirrored so it faces right like every other profile figure; the shapes are otherwise identical |

The file header now describes the pull-up bar (a plain bar) and the cable (a handle stroke at the hand, then a level
stroke to an upright weight-stack stroke at the edge), and allows a ring to touch a stroke for "a chin on the bar" as
well as "a hand on a weight".

### Extent after round 2 (larger dimension; disc share at the 26, 33 and 47 px glyph sizes)
| Glyph | Larger dimension | Share of the 32 / 40 / 56 px disc |
|---|---|---|
| `hinge`, `horizontalPull`, `verticalPull`, `mobility` | 19.0 units | 71 / 70 / 70 % |
| `horizontalPush`, `core`, `extension` | 19.5 units | 72 / 72 / 72 % |

All seven stay inside the round-1 band (19 to 20 units, 70 to 75 % of the disc, centred within half a unit of 12, 12).

### Variants rejected (drafts in `.shots/UI-glyphs/tools/`, gitignored)
- `verticalPull`: W arms with legs added (still a shield or a trophy), straight arms in a V (a trophy), the head far
  above the bar (reads as a table), a pulldown in profile (unreadable at 32 px). The chin-on-the-bar pull-up was the
  only variant that breaks the closed outline and passes the gap rule.
- `extension`: several pushdown variants with a bent elbow (still an M or an N); an overhead extension with the head
  touching the arm (the elbow then sits too close to the head for the 3.7-unit gap). A tick on the dumbbell was
  dropped because its joint was 18°, under the 30° minimum.

### Merge
The base branch `Kav1n/feat-fitness-nutrition-app` (`db8d182`) is merged as `9551cb8`. The only conflict was
`docs/DATA_LICENSES.md`, resolved with the Figtree row from the base first and the Movement glyphs row after it.

### Commands and results (round 2)
Every bash session started with the `AGENTS.md` lines plus `E2E_PORT=4968`. Targeted checks only.

| Command | Result |
|---|---|
| `node .shots/UI-glyphs/tools/audit2.mjs` (the audit module on all 16) | no issues |
| `npx vitest run apps/web/src/features/training/components/ apps/web/src/features/training/training-logger.test.tsx --maxWorkers=2` | 6 files, 107 tests passed |
| `npx prettier --check` on `movementGlyphs.ts` and this note | clean |
| `npm run lint:changed` | no errors (9 files) |
| `npm run typecheck` | no errors |
| `npm run build && npm run check:bundle` | PASS; initial route 188.09 KB gzip (11.91 KB headroom) |
| `GLYPH_SHOT_SCHEME=light` and `=dark npx playwright test e2e/training-glyphs.spec.ts --project=desktop-chromium --workers=1` | 4 passed each (30.8 s, 32.1 s) |
| `nice -n 10 npx playwright test e2e/training-glyphs.spec.ts --project=iphone-webkit --workers=1` | 3 passed, 1 skipped (the 390×844 copy runs on desktop Chromium only) |
| `git diff origin/Kav1n/ui-glyphs -- apps/web/public/_headers` and `git diff db8d182 -- apps/web/public/_headers apps/web/src/ui/` | empty (the CSP and `ui/` match the base) |

**Bundle.** The initial route grew from 185.01 KB (round 1, before the merge) to 188.09 KB because of the merge
(UI-theme and the Figtree font come in with the base), not the glyphs: the glyph data appears only in the lazy
`ExerciseDetailView` chunk, now 5,937 B gzip (round 1: 5,712 B as I measured it, 5,897 B as Neon measured it).

### Shots (`.shots/UI-glyphs/`, gitignored; round-1 shots moved to `round1-74834ac/`)
The app now has four themes after the merge (light, dark and their increased-contrast versions); the obsolete
"today's dark" columns are gone from the contact sheets.
- `CHANGED-round2.txt`: the seven changed glyphs and why.
- `contact-sheet-1x.png`, `contact-sheet-2x.png`: the 16 glyphs at 26, 33 and 47 px in their discs, four themes; each
  changed row carries a yellow "★ round 2" tag naming the change.
- `lucide-comparison.png`: the glyphs beside Lucide icons, light and dark, with the same tags.
- `library-list-*`, `library-detail-*` at 390×844 and 1440×900, and the 200 % text shots at 390 and 320 px, each
  `-light` and `-dark`, from this branch with the base merged (desktop Chromium). Every file has a unique md5 (19
  files).

### Open issues (round 2)
- `verticalPull` at 32 px: the bar with the figure hanging below it can still read as a person behind a table. It is
  far from the shield, but it is the glyph to watch in the next review.
- `extension`: the 3.7-unit gap between the head ring and the raised upper arm forces the head forward on a long
  neck. It reads as an overhead extension at 40 and 56 px; at 32 px the neck is the weakest detail.
- The three outside 200 % text problems from re-review 1 (muscle map, detail app bar, tab bar) are out of scope and
  unchanged.

### Files changed in round 2 (on top of `74834ac` and the merge `9551cb8`)
| File | Change |
|---|---|
| `apps/web/src/features/training/components/movementGlyphs.ts` | Seven glyphs redrawn or adjusted, pose comments, header grammar |
| `docs/notes/UI-glyphs.md` | This section |

## Redraw round 1 (Kavin, 2026-12-08 05:36 UTC) and the Neon review findings
Kavin asked for the Lucide outline style: "2 px outline strokes like the Lucide icons the app uses, not solid
figures, and each figure filling clearly more of its disc". The Gemini Neon review of `cb31848` (FIX NEEDED: 4 major,
2 minor, 2 nits) was folded into the same redraw. **This section supersedes decisions 2, 4 and 5 and the contrast
table further down** (they describe `cb31848`: solid head dots, stroke equipment, a 2-unit gap with a head exception,
discs on `bg-surface-raised`).

### What changed
- **All 16 glyphs redrawn as outlines in Lucide's construction**: 24 grid, `fill="none"`, `currentColor`, round
  caps and joins; heads are open rings of `r` 2 (a 2.3 px hole at the 32 px disc); equipment is outlined (rings,
  rounded rectangles with `rx` 2); limbs are single strokes. The 16 ids and the mapping are unchanged.
- **Stroke 2 px at every size** (`glyphStrokeWidth`, as before).
- **Bigger figures**: every figure's larger dimension is 19 to 20 units (it was 12.5 to 20), centred on (12, 12),
  and `GLYPH_SIZE_FOR_DISC` grew from {32: 20, 40: 24, 56: 34} to **{32: 26, 40: 33, 56: 47}**, which puts the ink
  at 70 to 75 % of the disc (was 36 to 57 %).
- **Discs sized in px** (`h-[32px] w-[32px]`, `h-[40px] w-[40px]`, `h-[56px] w-[56px]`), so they keep their
  proportion to the px-sized SVG at 200 % text, and drawn on **`bg-surface-sunken` with `border-line`**
  (`--border-default`) and `text-fg`, so the disc no longer blends into the raised list surface.
- **Library rows wrap** (`ExercisesPage.tsx`): the name-and-pills row is `flex-wrap`, the pills container is
  `min-w-0 flex-wrap` instead of `shrink-0`, and the name, the pills and the muscles line use `wrap-anywhere`.
- **Geometry audit moved to `movementGlyphAudit.ts`** (test support; the app never imports it) and tightened (see
  the Neon item 4 below).

| Disc | Glyph box | Ink of a 19-unit figure | Ink of a 20-unit figure |
|---|---|---|---|
| 32 px | 26 px | 22.6 px = 70.6 % | 23.7 px = 74.0 % |
| 40 px | 33 px | 28.1 px = 70.3 % | 29.5 px = 73.8 % |
| 56 px | 47 px | 39.2 px = 70.0 % | 41.2 px = 73.5 % |

Ink = extent × box / 24 + 2 px of stroke. A unit test (`puts a 19 to 20 unit figure at 70 to 75 % of each disc`)
pins this table.

**Extents before and after** (`.shots/UI-glyphs/tools/extent.mjs`, SVG `getBBox` in Chromium):

| Glyph | Before (`cb31848`): units | 32 / 40 / 56 disc | After: units | 32 / 40 / 56 disc |
|---|---|---|---|---|
| squat | 12.5 | 38 / 36 / 37 % | 20.0 | 74 / 74 / 74 % |
| hinge | 19.0 | 55 / 53 / 53 % | 19.5 | 72 / 72 / 72 % |
| lunge | 14.0 | 42 / 40 / 40 % | 19.5 | 72 / 72 / 72 % |
| horizontalPush | 14.5 | 43 / 41 / 42 % | 19.5 | 72 / 72 / 72 % |
| verticalPush | 18.0 | 52 / 50 / 51 % | 20.0 | 74 / 74 / 74 % |
| horizontalPull | 18.5 | 53 / 51 / 52 % | 19.5 | 72 / 72 / 72 % |
| verticalPull | 20.0 | 57 / 55 / 56 % | 19.5 | 72 / 72 / 72 % |
| carry | 18.0 | 52 / 50 / 51 % | 19.5 | 72 / 72 / 72 % |
| core | 18.0 | 52 / 50 / 51 % | 19.5 | 72 / 72 / 72 % |
| conditioning | 16.0 | 47 / 45 / 46 % | 19.0 | 71 / 70 / 70 % |
| mobility | 14.5 | 43 / 41 / 42 % | 19.0 | 71 / 70 / 70 % |
| curl | 18.0 | 52 / 50 / 51 % | 20.0 | 74 / 74 / 74 % |
| extension | 20.0 | 57 / 55 / 56 % | 20.0 | 74 / 74 / 74 % |
| raise | 18.0 | 52 / 50 / 51 % | 20.0 | 74 / 74 / 74 % |
| legIsolation | 16.5 | 48 / 46 / 47 % | 19.5 | 72 / 72 / 72 % |
| generic | 20.0 | 57 / 55 / 56 % | 19.0 | 71 / 70 / 70 % |

### Poses (following the Neon per-glyph table)
| Glyph | Pose |
|---|---|
| squat | Back squat from the front, bottom: the bar across the shoulders with a rounded plate at each end, head above, knees out |
| hinge | Romanian deadlift in side profile: soft knees, hips back, flat back, the arm hanging to an end-on plate ring |
| lunge | Profile, bottom: front thigh level, front shin vertical, rear knee near the floor, hand on the hip |
| horizontalPush | Bench press lockout: the body line rests on the bench post, arm vertical to a front-view bar with rounded plates |
| verticalPush | Dumbbell overhead press from the front at lockout: arms in a Y, dumbbells at the top (the raise holds them at shoulder height) |
| horizontalPull | Seated cable row: legs out, arm to a handle tick, a level cable to the stack |
| verticalPull | Lat pulldown from the front, symmetric: wide bar on its cable, elbows down and out in a W, head centred |
| carry | Farmer's carry from the front: kettlebells (a ring with a handle) in each hand, legs in stride |
| core | Forearm plank in profile, centred: forearm on the floor, upper arm vertical, one line to the feet |
| conditioning | Running, flight phase |
| mobility | Cobra |
| curl | Dumbbell curl in profile: flexed elbow, forearm up, dumbbell ring at the hand, clear of the torso |
| extension | Cable pushdown in profile: forearm pressed down to the handle, the cable up to the pulley tick |
| raise | Lateral raise from the front, top: arms level, a dumbbell ring at each hand |
| legIsolation | Seated leg extension: the thigh is the seat on its post, the arm braces, the shin up to the ankle pad |
| generic | A dumbbell from the front with rounded plates |

**Equipment grammar** (one rule set, in the header of `movementGlyphs.ts`): a dumbbell is a ring of `r` 2 at the
hand; a kettlebell adds a 3-unit handle on top that the arm meets; a barbell end-on is a plate ring of `r` 3; a
barbell from the front is a bar with rounded-rectangle plates 4 wide (`rx` 2); a bench or a machine seat is the body
line itself resting on one post with a short base, drawn only when the exercise uses it, so the lifter always rests
on it; a cable is a straight stroke from the hand to the edge of the live area with a short handle across it.

### Review findings (Neon) and how each is fixed
| # | Finding | Fix | Proof |
|---|---|---|---|
| 1 | Major, recognition: poses did not read | Redrawn per the per-glyph table (above): bar on the back for the squat, hinge in profile, overhead lockout for the push distinct from the raise, a symmetric front pulldown, a centred plank, kettlebells for the carry; open-ring heads `r` 2, `rx` 2 equipment, figures centred and 19–20 units | `contact-sheet-*.png`; the audit's extent and centre checks |
| 2 | Major, 200 % text: rem discs grew to ~80 px, pills clipped at 390 px | Discs in px; row wraps (`flex-wrap`, `min-w-0`, `wrap-anywhere`) | **E2E test** `[TR-1] at 200 % text and 390 px / 320 px, rows and the detail header neither clip nor overflow`: root font 200 %, first 12 rows checked for `scrollWidth` and every descendant inside the row, badges stay 40 px, no page-level horizontal scroll on the list, and on the detail page the 56 px badge and the header row stay on screen without clipping; shots `library-*-text200-*` |
| 3 | Major, desktop E2E clicked the already-selected row; the detail shot duplicated the list | Clicks the first row whose glyph differs from row 0's and asserts the `h2` and the header badge's `data-glyph`; then opens `/train/exercises/$id` directly at 1440, asserts the 56 px badge, runs axe and takes the real detail shot | `e2e/training-glyphs.spec.ts`; unique md5 per shot |
| 4 | Major, audit too loose | `movementGlyphAudit.ts`: spacing at segment granularity across subpaths and shapes; a ring that touches one stroke is still measured against every other stroke (the old `d < 1e-9` skip is gone); `r` must be ≥ 2 (so 0 and negative fail); 3.7-unit centre gap everywhere (2 px clear at the 32 px disc), no neck exception; joints of 30° or more; rectangles ≥ 4×4 inside 2..22; markup check that every `<rect>` has `rx="2"` | `catches every fault class it audits for (negative fixtures)` in `movementGlyphs.test.ts`: one failing and one passing fixture per class, including the curl case (a ring touching the hand 1 unit from the torso) and a subpath gap |
| 5 | Minor, the disc blended into the row | `bg-surface-sunken` + `border-line` (`--border-default`), `text-fg` | Contrast table below; the sheets show the sunken disc on the raised surface |
| 6 | Minor, equipment grammar inconsistent, bodies floating over benches | One grammar (above); bench and seat are the body line on a post | Header of `movementGlyphs.ts`; sheets |
| 7 | Nit, no story→test table | Table below | — |
| 8 | Nit, React keys without the index | Keys are `${index}-…` in `MovementGlyph.tsx` | `MovementGlyph.test.tsx` |

**Contrast with the sunken disc** (WCAG 1.4.11 3:1 for the glyph; the disc edge is decoration):

| Theme | `text-fg` on `surface-sunken` | sunken vs raised | `border-default` vs raised |
|---|---|---|---|
| Today's dark | 16.68:1 | 1.18:1 | 1.40:1 |
| Today's dark, increased contrast | 21:1 | 1.17:1 | 5.92:1 |
| Graphite-lavender light | 15.16:1 | 1.17:1 | 1.52:1 |
| Graphite-lavender light, increased contrast | 18.87:1 | 1.11:1 | 5.83:1 |
| Graphite-lavender dark | 16.45:1 | 1.05:1 | 1.60:1 |
| Graphite-lavender dark, increased contrast | 19.33:1 | 1.06:1 | 5.94:1 |

### Story → test
| Story | Tests |
|---|---|
| TR-1 (glyph in every library row and the detail header) | `e2e/training-glyphs.spec.ts`: `[TR-1] glyph badge in every library row and in the detail header at the project's own size, and pass axe`, the same at 390×844, and `[TR-1] at 200 % text and 390 px / 320 px, rows and the detail header neither clip nor overflow`; `MovementGlyph.integration.test.tsx`: `[TR-1] the library list shows one decorative badge per visible row…`, `[TR-1] the detail header shows a 56 px badge for a catalog exercise`, `[TR-2] the detail header shows a badge for a custom exercise…` |
| PL-9 (one glyph per movement pattern, drawn for Castiron) | `movementGlyphs.test.ts` (set, house style, stroke and size, geometry audit and its negative fixtures, mapping, fixture catalog); `MovementGlyph.test.tsx` (rendering, disc sizes and classes, shapes match the markup, rects); `MovementGlyph.integration.test.tsx` |

### Files changed in this round (on top of `cb31848`)
| File | Change |
|---|---|
| `apps/web/src/features/training/components/movementGlyphs.ts` | 16 outline drawings; `GlyphShape` adds `[x, y, w, h]` rounded rectangles; `GLYPH_RECT_RADIUS`; new sizes; header rules |
| `apps/web/src/features/training/components/movementGlyphAudit.ts` | New: the geometry audit (test support only) |
| `apps/web/src/features/training/components/movementGlyphs.test.ts` | Uses the audit module; `rx` markup rule; negative fixtures per fault class |
| `apps/web/src/features/training/components/MovementGlyph.tsx` | Renders rects; px discs; sunken disc and `border-line`; index keys |
| `apps/web/src/features/training/components/MovementGlyph.test.tsx`, `MovementGlyph.integration.test.tsx` | px disc classes, token classes, rect rendering |
| `apps/web/src/features/training/exercises/ExercisesPage.tsx` | Name-and-pills row wraps |
| `e2e/training-glyphs.spec.ts` | Real detail test and shot at 1440, glyph-change assertion, 200 % text test, optional `GLYPH_SHOT_SCHEME` |

No change to `ui/`, the CSP or the initial route; the glyph data stays in the lazy `ExerciseDetailView` chunk.

### Commands and results (this round)
Every bash session started with the `AGENTS.md` lines plus `E2E_PORT=4968`. Targeted checks only, as the brief
asks (no full CI, no full E2E).

| Command | Result |
|---|---|
| `npx prettier --check` on the changed files | clean |
| `npm run lint:changed` | pass (9 files) |
| `npm run typecheck` | pass |
| `npx vitest run apps/web/src/features/training/components/ apps/web/src/features/training/exercises/` | 3 files, 89 tests passed |
| `npx vitest run apps/web/src/features/training/training-logger.test.tsx` | 7 passed |
| `node .shots/UI-glyphs/tools/audit2.mjs` (the audit module on all 16) | no issues |
| `npm run build && npm run check:bundle` | PASS; initial route 185.01 KB gzip, unchanged (14.99 KB headroom) |
| `npx playwright test e2e/training-glyphs.spec.ts --project=desktop-chromium --workers=1` | 4 passed |
| `nice -n 10 npx playwright test e2e/training-glyphs.spec.ts --project=iphone-webkit --workers=1` | 3 passed (the list and detail test, and both 200 % tests), 1 skipped (the 390×844 copy runs on desktop Chromium only) |
| The same spec on desktop Chromium in a scratch worktree with `origin/Kav1n/ui-theme` merged, `GLYPH_SHOT_SCHEME=light` and `=dark` (for the themed shots) | 4 passed each |
| `git diff origin/Kav1n/ui-glyphs -- apps/web/src/ui/` | empty |

The first 200 % run failed honestly: the rows' pills overflowed by 6 and 59 px at 320 px (the pill container was
`shrink-0`), which led to the `min-w-0 flex-wrap` and `wrap-anywhere` fix; the detail page then failed on the muscle
map (open issues).

### Shots (`.shots/UI-glyphs/`, gitignored; round-0 shots moved to `round1/`)
Themed shots come from a scratch worktree of this branch with `origin/Kav1n/ui-theme` merged (graphite-lavender),
desktop Chromium, `-light` and `-dark`. Every file has a unique md5 (19 files).
- `contact-sheet-1x.png`, `contact-sheet-2x.png`: the 16 glyphs at 26, 33 and 47 px in their 32, 40 and 56 px
  sunken discs on the raised surface, in six themes (today's dark and lavender light and dark, each with increased
  contrast).
- `lucide-comparison.png`: the glyphs beside Lucide icons from lucide-react at the same sizes, lavender light and dark.
- `library-list-390x844-{light,dark}.png`, `library-list-1440x900-{light,dark}.png`.
- `library-detail-390x844-{light,dark}.png`, `library-detail-1440x900-{light,dark}.png` (the real detail page at
  1440, opened by URL).
- `library-list-text200-{390,320}x844-{light,dark}.png`, `library-detail-text200-{390,320}x844-{light,dark}.png`
  (200 % text).

**Why the old detail shot duplicated the list shot:** the desktop spec clicked row 0, which the split pane already
showed, so nothing changed; and `.last()` matched the split-pane badge, so the "detail" assertions passed on the list
page and `/train/exercises/$id` was never opened at 1440. The spec now opens a different row, asserts the change,
then visits the detail URL directly.

### Open issues (this round)
- `verticalPull` is the weakest read of the set: at 32 px the W arms and the bar can read as a shield. The four
  variants I tried (`.shots/UI-glyphs/tools/vp.mjs`) failed the gap rule or read worse.
- The muscle map on the detail page (`MuscleMap.tsx`, outside this task) is rem-sized and two figures wide, so at
  200 % text it overflows the screen by 21 px at 390 px and by 56 px at 320 px. Suggested fix for its owner: size the
  figures in px (as the discs now are) or stack them below 360 px. The 200 % test checks the glyph header, not the
  whole detail page, for this reason.
- Seen in the 200 % shots, outside this task: the detail page's app bar overlaps the "Exercises" back link with the
  truncated `h1` (`ExerciseDetailPage.tsx`), and the bottom tab bar labels run into each other. The full name is in
  the `h2`, which wraps.
- At 320 px with 200 % text the row column is about 126 px wide, so long words in names, pills and muscles break
  mid-word (`wrap-anywhere`). Nothing clips, but a later layout could drop the badge to 32 px or stack it at that
  width.

## Outcome
- 16 glyphs drawn for Castiron: `squat`, `hinge`, `lunge`, `horizontalPush`, `verticalPush`, `horizontalPull`,
  `verticalPull`, `carry`, `core`, `conditioning`, `mobility`, `curl`, `extension`, `raise`, `legIsolation` and
  `generic`. There is no `calfRaise` glyph (see Decisions).
- `movementGlyphFor()` maps every exercise to one of them; `MovementGlyph` and `ExerciseGlyphBadge` (discs of 32, 40
  and 56 px) render them. The library list shows a 40 px badge in every row and the detail header a 56 px badge.
- I reviewed the Sonnet draft (a 32×32 grid with a 1.8 stroke) and redrew every glyph on Lucide's grid and stroke,
  as Kavin asked at 04:13 UTC. I kept the draft's components, wiring, mapping and tests, and fixed its WebKit E2E
  failure.
- Every glyph passes a geometry audit and a spacing audit in the unit tests.

## Files changed (on top of `adc5591`)
| File | Change |
|---|---|
| `apps/web/src/features/training/components/movementGlyphs.ts` | Redrawn on a 24×24 grid with stroke 2; 16 ids; header comment with the canon and the equipment rules; one comment per glyph naming the pose; calves map to `legIsolation` |
| `apps/web/src/features/training/components/movementGlyphs.test.ts` | Checks for the 24 grid and stroke 2; 14–17 ids; calves → `legIsolation`; new geometry audit and spacing audit, plus a test that the audit catches each fault |
| `apps/web/src/features/training/components/MovementGlyph.test.tsx` | viewBox `0 0 24 24` |
| `e2e/training-glyphs.spec.ts` | Screenshots in Chromium only, without an injected `<style>`; one test at the project's own size and one at 390×844 (desktop Chromium only, the repo pattern); checks the 40 px row badge; drops the WebKit `networkidle` wait |
| `docs/DATA_LICENSES.md` | The row says 16 glyphs and notes the Lucide grid |
| `docs/notes/UI-glyphs.md` | This note |

From the Sonnet draft, kept after review (`adc5591`):
- `MovementGlyph.tsx`: it reads `GLYPH_VIEW_BOX` and `GLYPH_STROKE_WIDTH` from the module, so it needed no change.
- `MovementGlyph.integration.test.tsx`.
- `ExercisesPage.tsx`: the row link becomes `flex items-center gap-3`, a 40 px badge comes first, and the existing
  text block moves into a `min-w-0 flex-1` column. Text, classes and test selectors are unchanged and rows stay
  56 px tall.
- `ExerciseDetailView.tsx`: a 56 px badge sits beside the name block in a `flex min-w-0 items-start gap-3` wrapper.
  The name, the chips, the aliases and the needs line are unchanged.

## Commands and results
Every bash session started with the `AGENTS.md` lines, plus `E2E_PORT=4968`.

| Command | Result |
|---|---|
| `npx prettier --write` on the changed files | clean |
| `npm run lint:changed` | pass (8 files) |
| `npm run typecheck` | pass (server, web, core, data) |
| `npx vitest run apps/web/src/features/training/components/` | 3 files, 86 tests passed |
| `npx vitest run` on `training-ui`, `training-logger`, `programs/b6b1-integration` and the components | 6 files, 123 tests passed |
| `npm run build && npm run check:bundle` | PASS; initial route 185.01 KB gzip (14.99 KB headroom) |
| `npx playwright test e2e/training-glyphs.spec.ts --project=desktop-chromium --workers=1` | 2 passed |
| `nice -n 10 npx playwright test e2e/training-glyphs.spec.ts --project=iphone-webkit --workers=1` | 1 passed, 1 skipped (the 390×844 copy runs only on desktop Chromium; iPhone WebKit is already 390×844) |
| `e2e/training-library-gyms.spec.ts` on desktop-chromium | 5 passed |
| `nice -n 10 npx playwright test e2e/training-library-gyms.spec.ts --project=iphone-webkit --workers=1` | 4 passed, 1 skipped (its own skip) |
| `e2e/progress-exercise.spec.ts` on desktop-chromium | 5 passed |
| `node .shots/UI-glyphs/tools/contact.mjs` | wrote the contact sheets and the Lucide comparison |

## Final mapping table
The spec's table, with one change: calves map to `legIsolation` (the spec allows this when no calf glyph is drawn).

| Input | Glyph |
|---|---|
| `squat`, `hinge`, `lunge`, `horizontalPush`, `verticalPush`, `horizontalPull`, `verticalPull`, `carry`, `core`, `conditioning`, `mobility` | the glyph with the same name |
| `isolationUpper`, first muscle biceps or forearms | `curl` |
| `isolationUpper`, first muscle triceps | `extension` |
| `isolationUpper`, any other first muscle or none | `raise` |
| `isolationLower`, any first muscle (calves included) | `legIsolation` |
| no pattern (custom), `trackingMode` `distanceTime` | `conditioning` |
| no pattern: quadriceps | `squat` |
| no pattern: glutes, hamstrings, lower back | `hinge` |
| no pattern: chest | `horizontalPush` |
| no pattern: shoulders | `verticalPush` |
| no pattern: lats | `verticalPull` |
| no pattern: middle back, traps | `horizontalPull` |
| no pattern: biceps, forearms | `curl` |
| no pattern: triceps | `extension` |
| no pattern: abdominals | `core` |
| no pattern: calves, abductors, adductors | `legIsolation` |
| no pattern: neck, or no muscle | `generic` |

In the fixture catalog (142 exercises), these are the counts per glyph:

| Glyph | Count | Glyph | Count |
|---|---|---|---|
| horizontalPush | 22 | core | 10 |
| horizontalPull | 15 | extension | 10 |
| squat | 14 | raise | 10 |
| verticalPush | 13 | curl | 8 |
| legIsolation | 13 | verticalPull | 6 |
| hinge | 12 | lunge | 4 |
| carry | 2 | conditioning | 2 |
| mobility | 1 | generic | 0 |

## Contrast ratios
The glyph is drawn in `text-fg` (`--text-primary`) on `bg-surface-raised`. `text-fg-muted` would also pass 3:1, but
`text-fg` reads better at 20 px.

| Theme | text-fg on raised | text-fg-muted on raised | text-fg, increased contrast | text-fg-muted, increased contrast |
|---|---|---|---|---|
| Today's dark (`ui/tokens.css`) | 14.14:1 | 7.61:1 | 17.99:1 | 13.65:1 |
| Graphite-lavender light | 17.79:1 | 7.79:1 | 21:1 | 13.34:1 |
| Graphite-lavender dark | 15.65:1 | 7.85:1 | 18.29:1 | 13.61:1 |

The disc border against the canvas measures 1.19 to 1.38:1. This is fine because the border is decoration and the
glyph carries the shape (WCAG 1.4.11 does not apply to decorative parts). The lavender values come from
`git show origin/Kav1n/ui-directions:apps/web/public/design-directions/graphite-lavender.css`, used only on the
contact sheet. The app still uses token names only.

## Decisions and why
1. **Lucide's grid and stroke instead of the spec's 32 grid with a 1.8 stroke** (Kavin, 04:13 UTC).
   - At 24 px the draft's stroke rendered at about 1.35 px, lighter than the Lucide icons beside it.
   - Now: a 24×24 `viewBox`, stroke 2, round caps and joins, every coordinate on a whole or half unit, every stroke at
     least 1 unit inside the canvas (centre lines within 2..22), and at least 2 units between separate elements.
   - The figures read at 20 px with this stroke, so I needed no other grid. Proof: `.shots/UI-glyphs/lucide-comparison.png`
     shows the glyphs beside nine Lucide icons from lucide-react 1.88.0, at the same sizes in lavender light and dark.
   - The spec's unit test asked for `viewBox="0 0 32 32"`; it now checks `0 0 24 24` and stroke 2.
2. **One figure canon.** Limb ratios come from adult proportion charts (upper arm about equal to forearm, thigh
   about equal to shin, legs about half the standing height), scaled to a 15–16 unit standing figure. The head is
   larger than life, about 4 heads tall instead of 7.5, as in every pictogram figure, so it still reads at 20 px.
   - Head: a solid dot (`r` 1 under the 2-wide stroke, a 4-unit disc). Lucide's person-standing, person-running and
     person-walking draw the head the same way.
   - Neck: 4 from the head centre to the shoulder, leaving a 1-unit gap as in Lucide's person icons. With a neck of
     5 the heads looked detached.
   - Lengths: torso 5, upper arm 3, forearm 3, thigh 4, shin 4; a straight standing leg is 8.
   - No feet and no hands: at 20 px they turn into blobs.
3. **One pose logic.**
   - Profile figures face right. Front views appear only where the movement is in the frontal plane (overhead press,
     carry, lateral raise) or where a profile cannot show it (deadlift, decision 6).
   - The lowest point of each drawing sits at y 22, and the ground is not drawn.
   - Each glyph shows the position a coach names as the key one. References: the ExRx.net exercise pages, NSCA
     *Essentials of Strength Training and Conditioning* exercise technique chapters, and Rippetoe, *Starting Strength*,
     for the barbell lifts. I did not re-verify the URLs this session.

   | Glyph | Moment drawn |
   |---|---|
   | squat | Bottom: hip crease below the knee, shins forward over the mid-foot, torso inclined, arms forward |
   | hinge | Deadlift floor start, front view: bar and plates on the floor, straight arms, flat back seen foreshortened |
   | lunge | Bottom: front thigh level, front shin vertical, rear knee just off the floor, torso upright |
   | horizontalPush | Bench press lockout on a bench: arm vertical over the shoulder, knees bent, feet down |
   | verticalPush | Dumbbell press start, front view: forearms vertical, weights beside the head |
   | horizontalPull | Seated cable row finish: torso upright, elbow behind the body, cable level |
   | verticalPull | Seated lat pulldown: elbow driven to the side, cable straight up (the seat is left out, as in Lucide's person-sitting) |
   | carry | Farmer's carry, front view: arms straight and pushed out by the kettlebells, mid-stride |
   | core | Forearm plank: one line from ankle to shoulder, upper arm vertical |
   | conditioning | Running, flight phase: arms opposite the legs |
   | mobility | Cobra: hips down, arm straight, chest up |
   | curl | Dumbbell curl at 90°: elbow at the side, forearm level |
   | extension | Triceps pushdown at 90°: elbow at the side, cable rising to the high pulley |
   | raise | Lateral raise top, front view: arms level at shoulder height |
   | legIsolation | Seated leg extension lockout on a bench: thigh and shin form one level line |
   | generic | A barbell from the front |
4. **Equipment drawn one way everywhere.**

   | Equipment | How it is drawn |
   |---|---|
   | Barbell seen end-on | A plate circle, `r` 2.5 |
   | Barbell from the front | A bar with a 5-unit plate stroke at each end |
   | Dumbbell | A 3-unit stroke across the hand |
   | Kettlebell | A circle, `r` 1.5, hanging from the hand |
   | Bench | A pad line on two legs, drawn only when the exercise is done on a bench |
   | Cable | A straight line from the hand to the canvas edge, in the direction of the pull or push |
5. **Clean geometry, enforced by tests** (`movementGlyphs.test.ts`):
   - Only straight segments (M, L, H, V) and true circles.
   - No repeated consecutive points and no redundant collinear nodes. The audit caught one in the row's legs and I
     removed it.
   - No segment shorter than 0.5.
   - Every coordinate on the half-unit grid and inside 2..22.
   - Separate shapes either touch (a hand on a bar, a body on a bench) or keep a 2-unit gap; the gap to the head dot
     may be 1.
   - Markup at most 600 bytes.
   - A test proves the audit catches each fault.
6. **Dropped ideas**, tried on the grid and rejected because they did not read at 20 px:
   - a profile deadlift (the plate hides the legs);
   - an overhead lockout and a pull-up (the arms collide with the head on a 24 grid);
   - a calf raise (the heel lift is under one unit);
   - a hip thrust, a single-leg RDL, a cat stretch and a forward fold (they read as letters or furniture);
   - a bench press without a bench.
7. **`calfRaise` removed.** It was optional in the spec and could not be read at 20 px. Calves map to `legIsolation`
   in both places (`isolationLower`, and custom exercises with no pattern).
8. **WebKit E2E failure (the draft failed 2/2 on iphone-webkit).**
   - Cause: Playwright's WebKit screenshot path injects an inline `<style>`. The app's CSP refuses it ("style-src-elem
     blocked inline"), and the console guard fails the test on that report. The app code creates no inline style
     element.
   - Fix: screenshots are taken in Chromium only, with `caret: 'initial'` and `animations: 'allow'`, the same pattern
     as `e2e/fixtures/nutrition/shots.ts`.
   - The CSP (`apps/web/public/_headers`) and the console guard are unchanged.

## Bundle before and after
Base: 185.01 KB gzip at `d65b64a`; after: this branch.

| Chunk | Before (gzip) | After (gzip) | Change |
|---|---|---|---|
| Initial route (check:bundle TOTAL) | 185.01 KB | 185.01 KB | 0 |
| `ExerciseDetailView` (lazy; holds the glyph data) | 4,367 B | 5,712 B | +1,345 B (1.31 KB) |
| `ExercisesPage` (lazy) | 2,558 B | 2,582 B | +24 B |
| `index.css` | 12,192 B | 12,210 B | +18 B (the `h-14 w-14` disc classes and the new row layout) |

The whole set costs about 1.4 KB gzip, under the 3 KB target. Other chunks moved by ±2 B from hash churn. The two
assets named `commands-*.js` share a name once the hash is stripped, which made a fake +7 KB line in my diff script;
the sizes themselves are unchanged.

## Contact sheets and screenshots (`.shots/UI-glyphs/`, gitignored)
- `contact-sheet-1x.png` and `contact-sheet-2x.png`:
  - every glyph at 20, 24 and 34 px in its 32, 40 and 56 px disc;
  - six themes: today's dark and its increased contrast, graphite-lavender light and dark, and the increased-contrast
    version of each;
  - each row labelled with its id, the patterns and muscles that map to it, and its fixture-catalog count.
- `lucide-comparison.png`: Lucide icons from lucide-react 1.88.0 (dumbbell, timer, play, calendar, scan-barcode, zap,
  pencil, trash, person-arms-spread, person-running) beside the glyphs at 20, 24 and 34 px and in 40 px discs, in
  lavender light and dark.
- `library-list-390x844.png`, `library-list-1440x900.png`, `library-detail-390x844.png`, `library-detail-1440x900.png`:
  from the E2E spec on desktop Chromium.
- `tools/contact.mjs` regenerates the sheets from the real module, with no network. Run it from the repo root:
  `node .shots/UI-glyphs/tools/contact.mjs`. The `tools/` folder also keeps my drafts (v1 to v9) and the
  audit and preview helpers.

## Open issues
- None known in this task's scope.

## Follow-ups for the UI refresh
- Use `ExerciseGlyphBadge` with `size={40}` on the logger exercise cards, routines and the add-exercise sheet, and
  `size={32}` in dense lists.
- UI-theme brings in the graphite-lavender tokens; the badge follows through `bg-surface-sunken`, `border-line`
  and `text-fg`, with no code change.
- v1.1 pick 15 (drawn how-to images) can extend the same canon and equipment rules at a larger grid, for example
  48×48 with stroke 2 and the same proportions doubled.
- If calves get enough exercises to deserve their own glyph, draw it at 34 px first and check it at 20 px before
  adding it to the mapping.
