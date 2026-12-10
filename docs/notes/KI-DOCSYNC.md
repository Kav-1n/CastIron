# KI-DOCSYNC — K6/K9 doc sync and stale KNOWN_ISSUES row refreshes

Synced `docs/research/science.md` and `docs/design/content.md` with Q3-4's primary-source checks (`docs/qa/Q3-4.md`,
verified 2026-12-08) and the merged core/wellbeing code (`e1rm.ts`, `exercise-energy.ts`, `micros.ts`, `navy.ts`,
`resources.ts`), and prepared copy-paste `KNOWN_ISSUES.md` updates for `K6`, `K9`, `K8`, `K18`, `K29`, `K42`, and
`K51`. Docs-only; `docs/KNOWN_ISSUES.md` and coordinator-owned files are untouched.

## 1. Outcome

- **K6 & K9 doc sync complete:** removed the stale `(unverified)` markers, dropped the extrapolated RTS `16 -> 57.2`
  row, fixed the step-length vs. stride wording, expanded `"Butterfly AU"` to `"Butterfly Foundation AU"`, and added
  primary-source citations with Q3-4's `2026-12-08` access date.
- **Doc vs. code factual check:** zero factual contradictions found across all five code files (`e1rm.ts`,
  `exercise-energy.ts`, `micros.ts`, `navy.ts`, `resources.ts`). Three minor non-blocking notes are listed in §4.
- **Stale closed/accepted rows:** prepared copy-paste `Apply` blocks in §3 for `K6` and `K9` (Status -> `**fixed**`,
  leaving `<this task>` for the coordinator to fill) and for the stale Issue/Status text of `K8`, `K18`, `K29`, `K42`,
  and `K51`.

## 2. Files changed

### `docs/research/science.md`
- **Lines 3–6 (header note):** recorded the `2026-12-10` update from Q3-4's `2026-12-08` primary-source checks while
  keeping the `(heuristic)` and `(unverified)` legend accurate for the remaining unrelated items.
- **Lines 21–22 (Executive summary, e1RM):** clarified that the RTS RPE table covers 1–15.5 effective reps and clamps
  easier logged sets to RPE 6.5 (matching `packages/core/src/training/e1rm.ts:15-18,60-64`).
- **Lines 232–238 (§5 Micronutrients, Added sugar):** replaced the `(unverified)` DGA 2025–2030 note with the verified
  per-meal cap (`≤ 10 g added sugars per meal`, *Dietary Guidelines for Americans, 2025–2030*, 10th ed.,
  `https://www.realfood.gov/documents/DGA.pdf`, pp. 4–5, accessed `2026-12-08`; `DGA_2025_ADDED_SUGAR_MAX_PER_MEAL_G =
  10`), while noting that daily `addedSugarsG.upper` keeps `< 10%` of kcal (WHO 2015 / DGA 2020–2025 / FDA Daily Value;
  `DAILY_REFERENCE_FRACTION.addedSugars = 0.1` in `packages/core/src/nutrition/micros.ts:4-7,97-105`).
- **Lines 269–274 (§7 Exercise energy, Steps):** replaced `stride ≈ 0.414 × height (unverified rule of thumb)` with
  single-step length ≈ `0.414 × height` **(heuristic)** inside the peer-reviewed `0.38–0.42` comfortable walking
  step-length/stature range (Öberg, Karsznia & Öberg 1993; Bohannon 1997; Hollman, McDade & Petersen 2011; checked via
  PubMed `2026-12-08`), noting that biomechanically `0.414 × height` is one step (not a two-step stride) and code keeps
  the `strideHeightFraction` identifier in `packages/core/src/nutrition/exercise-energy.ts:5-7,15`.
- **Lines 308–329 (§8 Estimated 1RM, RTS table & provenance):** removed the extrapolated `16 -> 57.2` column from the
  table (`lines 315–316`), noted that the official RTS chart stops at 12 reps @ RPE 6.5 (15.5 effective reps = 58.6%)
  and `e1rm.ts:60-64` clamps easier logged sets (RPE < 6.5 / RIR > 3.5) to `minRpe = 6.5`, and updated Data provenance
  (`lines 325–329`) to cite Mike Tuchscherer, *Customizing Your RPE Chart*, Reactive Training Systems (verified
  `2026-12-08`, `docs/qa/Q3-4.md`).
- **Lines 559–563 (§13 Safety, eating-disorder resources):** replaced `**(verify before shipping)**` with the four
  verified v1 resources in `apps/web/src/features/targets/wellbeing/resources.ts` (ANAD US, Beat UK, Butterfly
  Foundation AU, NEDIC CA; all HTTP 200 on `2026-12-08`, `docs/qa/Q3-4.md`).
- **Lines 573–574 (Open questions #6):** marked resolved (`2026-12-08`, Q3-4) with references to §5 and §8.

### `docs/design/content.md`
- **Lines 84–88 (§3.2 WB-5 14-day low-intake check-in actions):** expanded `"Butterfly AU"` to `"Butterfly Foundation
  AU"`, replaced `"verified before release per PRD K6"` with the verified `features/targets/wellbeing/resources.ts`
  list, and added all four primary-source URLs with Q3-4's `2026-12-08` verification date.

## 3. Apply blocks for `docs/KNOWN_ISSUES.md`

### Apply Status

```text
K6 | **fixed** — all four code/data items verified against primary sources (2026-12-08, docs/qa/Q3-4.md), code comments updated in batch 15 (6e1cade, Q3F-4 d416ae8), and docs/research/science.md plus docs/design/content.md synced in <this task>
K9 | **fixed** — RTS 15.5 ceiling and 0.414 single-step length factor verified against primary sources (2026-12-08, docs/qa/Q3-4.md), commented in exercise-energy.ts in batch 15 (6e1cade, Q3F-4 d416ae8), and docs/research/science.md synced in <this task>
K29 | fixed for db, ui and eager Zod: B4c merged (62b9778; check:bundle fails any Zod or table-schema module in the initial route), all F1 branches and Q4 merged (docs/qa/Q4-report.md:31 measured 185.63 KB gzip, 0 Zod/schema modules), and a core unit test asserts sideEffects keeps src/schema/zod.ts
K42 | fixed — 49fc646 (task K42, claude-sonnet; coordinator review): sign-out pauses sync and aborts every request in flight before revoking the session, and Account screens abort requests on unmount and pagehide (e2e/signout-inflight.spec.ts fails 9/9 with the fix reverted). The WebKit "access control checks" error on document leave is mitigated (keepalive plus abort on page leave); e2e/sync.spec.ts:285 has been clean on iphone-webkit since batch 15, and the sibling post-signup reload cutoff in e2e/account-safety.spec.ts:177 is tracked under K36 (fixed on batch 19 origin/Kav1n/test-as177 2ed8ae36)
K51 | **fixed** 2026-12-08 11:40 UTC by the coordinator (5fb9eb6a): the check accepts `-` inside a word (`/^[a-z]+(-[a-z]+)*( [a-z]+(-[a-z]+)*){5}$/`, verified against all 7,776 fixture words) and passed across batches 9–18
```

### Apply issue text

```text
K8 issue | Parallel worktrees collided on the fixed E2E port 4310 (seen in B1b). `playwright.config.ts` now derives a per-checkout port (4310–4809) and honours `E2E_PORT`.
K18 issue | Colour-vision results are simulations (Machado 2009, severity 1.0). Every chart series, core macro, and muscle-role pair meets ΔE76 ≥ 10 under protan and deutan across all four theme states (Light, Light HC, Dark, Dark HC; restored in UI-theme 664568a, checked by `docs/design/tools/contrast.mjs` and `apps/web/src/ui/tokens.contrast.test.ts:418`; lowest chart/macro margins: Light 15.4, Light HC 14.5, Dark 14.1, Dark HC 16.3); tritan is informational. Colour is never the only cue.
```

## 4. Open issues and follow-ups

- **Doc vs. code factual disagreements:** none found across `e1rm.ts`, `exercise-energy.ts`, `micros.ts`, `navy.ts`,
  and `resources.ts`.
- **Minor code-side comment/date hygiene (not edited — docs-only task):**
  - `apps/web/src/features/targets/wellbeing/resources.ts:4,16`: JSDoc still says `"Verify before release
    (KNOWN_ISSUES K6)"` and `SUPPORT_RESOURCES_RETRIEVED` remains `'2026-12-06'` (the initial retrieval date; Q3-4
    re-verified all four URLs HTTP 200 on `2026-12-08`). Update whenever `resources.ts` is next touched.
  - `packages/core/src/nutrition/exercise-energy.ts:15`: the constant keeps the identifier `strideHeightFraction`
    (already documented on lines 5–7 as a single-step length fraction); no rename recommended.
  - `packages/core/src/body/navy.ts:1-22`: Hodgdon & Beckett (1984) US Navy circumference constants (NHRC Reports
    84-11 & 84-29, DoD Instruction 1308.3; verified `2026-12-08`) are documented in `navy.ts:4-5`. Neither
    `docs/research/science.md` nor `docs/design/content.md` had a US Navy section or stale text, so no new section was
    added.

## 5. Checks run

- Docs-only task: no `npm`, `npx`, `node`, or build commands run.
- Verified with `awk` that 0 added/edited prose lines in `docs/research/science.md` and `docs/design/content.md` and
  0 prose lines in `docs/notes/KI-DOCSYNC.md` exceed 120 characters.
- Verified with `awk` that all 7 lines across the two fenced `text` Apply blocks have exactly 1 `|` separator (zero
  embedded pipes).
