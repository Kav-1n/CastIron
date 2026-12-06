# TASKS — board

Status: `todo` · `running` · `review` · `done` · `blocked`.
- Specs live in `docs/task-specs/`; build tasks share `_build-common.md`.
- Each worker writes `docs/notes/<ID>.md`.
- Model ids per `docs/MODEL_ROUTING.md`.
- Dependencies per `docs/ARCHITECTURE.md` §18.

Orca Run: `run_2b3b26c74f4e` (every dispatch passes `--run run_2b3b26c74f4e`). Inspect with:
- `orca orchestration worker-list --environment local`
- `worker-show --dispatch <id>`
- `worker-read --dispatch <id>`

## Phase 0 — Setup
| ID | Task | Owner / model | Status |
|---|---|---|---|
| T00 | Repo docs skeleton, Node 26 LTS toolchain, model routing | coordinator | done |

## Phase 1 — Research
| ID | Task | Deliverable | Owner / model | Status |
|---|---|---|---|---|
| R1 | Caliber deep-dive | docs/research/caliber.md | antigravity · gemini-4-neon-high · `ctx_93cdcb684d6d` | done (reviewed) |
| R2 | MyFitnessPal deep-dive | docs/research/myfitnesspal.md | antigravity · gemini-4-neon-high · `ctx_db0ec5165396` | done (reviewed; acquisition and sale rumours unverified, not decision-critical) |
| R3 | Competitors & opportunity map | docs/research/competitors.md | antigravity · gemini-4-neon-high · `ctx_aa3295515fc4` | done (reviewed) |
| R4 | Platform & delivery | docs/research/platform.md | antigravity · gemini-4-carbon-high · `ctx_ba7bc4239591` | done (reviewed) |
| R5 | Domain science | docs/research/science.md | antigravity · claude-opus-5-5-high · `ctx_d55bfe37f1b8` | done (reviewed; heuristics labelled estimates) |
| R6 | Sync, hosting, auth & privacy | docs/research/sync-backend.md | antigravity · claude-opus-5-5-high · `ctx_6c6561070cc4` | done (reviewed; `workers.dev` is on the PSL, so no custom domain is needed) |
| R7 | Open data & client libraries | docs/research/data-and-libs.md | antigravity · gemini-4-neon-high · `ctx_d55e78fcf3f4` | done (reviewed) |

## Phase 2 — Product, architecture, design
| ID | Task | Deliverable | Owner / model | Status |
|---|---|---|---|---|
| P1 | PRD: MVP scope, differentiators, user stories | docs/PRD.md | coordinator | done (`4bb8e3d`) |
| A1 | Architecture + ADRs 0001–0007 | docs/ARCHITECTURE.md, docs/adr/* | coordinator | done (`71067a4`, `0778d72`); review amendments in A1x |
| A1v | Independent architecture review | docs/notes/A1v.md | antigravity · gemini-4-carbon high · `ctx_d5a8fe23fa68` (sixgill, no commits) | done (`ae55259`): FIX NEEDED, 14 issues (6 blocker, 6 major, 2 minor), all triaged to B1/B2/B3/D1/A1x |
| A1x | ARCH + ADR-0003/0005/0007 amendment pass (A1v, B1 review §4.4/§4.7/§4.9 items, limits table, B1b, B1c, B2, B3 decisions, custom macro split, derived owners, sync triggers) | docs/ARCHITECTURE.md, docs/adr/0003, 0005, 0007 amendments, docs/notes/A1x.md | gemini-4-carbon high, verified by another family | todo (spec ready `4abd80b`; dispatch after B2, U1, S1 and S2 merge; add the S1/S2 ARCH items, the B3 precedence nuance and the B2 ETL bounds + deploy guard) |
| S1 | Draft feature specs B7a, B7c, B8 (+ PRD coverage gaps in the note) | docs/task-specs/B7a.md, B7c.md, B8.md, docs/notes/S1.md | antigravity · claude-opus-5-5 high · `ctx_4773c86da4f9` done (`301fe9f`: 22 drafter decisions, 10 proposed changes to B4a/B4b/ARCH/content.md/B5a/B6a/B6b); reviewer gemini-4-carbon high `ctx_dd6bcc0e6ceb`; worktree `specs-s1` | in review |
| S2 | Draft feature specs B5b, B6b, B7b (+ PRD coverage gaps in the note) | docs/task-specs/B5b-1.md, B5b-2.md, B6b-1.md, B6b-2.md, B7b.md, docs/notes/S2.md | antigravity · gemini-4-carbon high · `ctx_9c48a90ea76d` done (`ac05121`: 8 drafter decisions, amendments proposed for B4a/B5a/B6a/A1x); reviewer claude-opus-5-5 high `ctx_ead71687a65a` (`4d8f643`: FIX NEEDED, 0 blocker, 13 major, 11 minor, 4 nit); fix 1 `ctx_f7547d326e0f` (split B5b and B6b in two each, core strength levels only, "Skip day", OFF CORS verified, B7a names listed) done (`7fc3ae2`); re-review 1 `ctx_10370a7f0c71` (`fed5f93`: FIX NEEDED, minor only: 0 blocker, 0 major, 7 minor, 4 nit, each with replacement text); fix 2 `ctx_d67ea49d9880` (apply R1-1…R1-11 verbatim) done (`a865d30`; coordinator diff check, no further review round); worktree `specs-s2` | done (merged `0c2fdff`; B5b-1 coordinator amendment: store and non-product codes via B2's `restrictedCirculationClass`, `checkLabel` energy ceiling 950 kcal/100 g, 1,425 kcal/100 ml) |
| D1 | Design system, IA, screen specs (not Cloudflare D1) | docs/design/* | antigravity · gemini-4-neon high · author `ctx_4d479f251643`, fix 1 `ctx_5d4f4dab3f19`, fix 2 `ctx_3c6c7440128d` (`0a15c43`); reviewer claude-sonnet-5-5 high `ctx_55bfd9697edb`, re-review 1 `ctx_23adafbaebf9`, re-review 2 `ctx_8fe2292fa2bb` (FIX NEEDED, minor-only: 3 minor, 4 nit); fix 3 `ctx_aecc0c4c971b` done (`7899b3f`, SetRow model 0 px overflow, contrast 456/456); re-review 3 `ctx_be650e823103` PASS (0 blocker, 0 major, 1 minor, 4 nit → B6a spec + A1x); workers released | done (merged `2cd1fda`, CI green) |

## Phase 3 — Build
| ID | Task | Depends on | Owner / model | Status |
|---|---|---|---|---|
| B0 | Monorepo scaffold, CI, headers, DB adapters | — | antigravity · claude-sonnet-5-5-high · `ctx_f9fa72dec6c9` | done (merged `423042f`) |
| C0 | Shared schema contracts `core/schema/common.ts` (ARCH §4.8) | B0 | coordinator | done (`7797754`) |
| B1 | Core schemas + sync primitives (ARCH §4) | C0 | antigravity · claude-opus-5-5 high · author `ctx_640110280a94`, fix 1 `ctx_b3fb64406ad1`, fix 2 `ctx_f8cfccd4a883` (`bba08a1`); reviewer gemini-4-carbon high `ctx_d5ac19cbcff5` (FIX NEEDED: 1 blocker, 3 major, 5 minor, 1 nit; `docs/notes/B1-review.md` untracked in the worktree); fix 3 `ctx_3bef00c4e790` (custom macros `{proteinGPerKg 0.8–4, fatPct 20–80}` + contract test after C1 merges, fieldHlc key rules, defaults on parse, HLC arbitrary, freshness keys, ESLint bypasses, intra-group rules, dedupe, arbitraries, size caps S1–S3; contract test + basis comment `d208c28`; added: Zod `jitless` in `core/schema/zod.ts` for the CSP) done (`922bb8e`: 777 unit + 27 E2E, jitless test fails without the config line); re-review 1 `ctx_f9051a90d2cc` (follow-up of `ctx_d5ac19cbcff5`) PASS (`14e8195`: 0 blocker, 0 major, 0 minor, 1 nit); follow-up 1 `ctx_7a788f12fd08` (custom foods `gPerMl` ≤ `G_PER_ML_MAX` 5, additive default, no `v` bump; comment nit) done (`22e3ac6`, merged `8c77f76`); follow-up 2 `ctx_e73edff11cde` (explicit per-test timeouts for slow core tests and an ESLint warm-up hook; no global timeout change, no retries) done (`d486e59`, coordinator-reviewed); worktree `b1-core-schemas` | done (merged `dc0998e`, `8c77f76`, `a421280`) |
| B1b | Core domain math: nutrition, training, body, quick add | C0 | codex gpt-6.2-sol high · author `ctx_d72d6c160125`, fix 1 `ctx_901c8e5d1136`, fix 2 `ctx_baa4a3593c63` (released); reviewer claude-opus-5-5 high, re-review 2 `ctx_ec9bc97188f1` | done (merged `2626841`, `b80124d`; PASS with 5 minor + 6 nit → B1c) |
| B1c | Text parser hardening: decimal locales, FD-8 multi-add, quick add (B1b review follow-ups) + C1 (custom macro split as protein g/kg and fat %) | B1b | antigravity · gemini-4-carbon high · `ctx_89684adc55bb` done (`adb3354`: 276 unit + 27 E2E, text/ 100% lines); C1 `ctx_0ffcbeccc8ba` done (`6b86f1e`: 277 unit + 27 E2E, `CUSTOM_MACRO_LIMITS`, `lowFat` removed, vectors a–g); reviewer claude-opus-5-5 high `ctx_acc4e012f5e6` (follow-up of `ctx_ec9bc97188f1`, range `ea3407c..6b86f1e`): PASS (`0a659df`: 0 blocker, 0 major, 3 minor, 8 nit); fix 1 `ctx_675216b087c2` (follow-up of `ctx_0ffcbeccc8ba`;unit-word periods only after a quantity, `customSplitMinimumKcal`, parser guidance for B5a/B7a/B7c, nits 4–7) done (`855d26f`: 279 unit + 27 E2E, review vector E = 1,940 kcal); re-review 1 `ctx_a5fef9bdf9f2` (follow-up of `ctx_acc4e012f5e6`) PASS (`f3741d6`: 0 blocker, 0 major, 1 minor, 2 nit); fix 2 `ctx_d3f99940de5e` (a custom split stays valid when the clamped energy reaches `customSplitMinimumKcal`, otherwise `{status: 'invalid', reason: 'customSplit', energyKcal, minimumKcal}`; nits; TG-1 test timeout addendum) done (`3a08659`: typed `CheckInInvalid` reasons, cap + 4.5 kcal rounding tolerance, TG-1 45 s timeout; 1,426 unit + 27 E2E); re-review 2 `ctx_c09020056883` (follow-up of `ctx_a5fef9bdf9f2`) FIX NEEDED (`6a62fc8`: 0 blocker, 0 major, 2 minor test gaps: the whole-kcal rounding of a fractional clamped energy is untested, and the non-custom property compares new code with new code; every code check passed); fix 3 `ctx_0b2decc05c2f` (gemini-4-carbon high: the review's fractional-cap vector plus 40 golden vectors from aa63a1b; tests and docs only) done (`c20ece7`: the vector kills rounding mutations #3 and #4; 1,528 unit + 27 E2E); coordinator diff check and golden re-check against the pre-fix tree (40/40 equal once the new `reason` is ignored); FD-8 made load-tolerant by the coordinator (`5883ac7`: fastest of 5 runs per input, 50 ms bound kept); worktree `b1b-domain-math` | merged `4c4071e`, fix 1 merged `d8491e3`, fixes 2–3 merged `4e69a39` (CI 0); done |
| B2 | Data pipeline (ARCH §11) | C0 | antigravity · gemini-4-carbon high · author `ctx_7e9fa91760c1` (`2617df6`); reviewer claude-opus-5-5 high `ctx_9bb4a7f9ecfe` (FIX NEEDED: 1 blocker, 3 major, 5 minor + nits; `docs/notes/B2-review.md` untracked in the worktree); fix 1 `ctx_996f8bedb17b` (body: energy fallback needs all 3 macros, shardCount literal 1000, crash-safe staging + `source` field, UPC-E preferred, 11-digit recovery, text formatting, licence notices, ETL plausibility drops) done (`83ed609`: 325 unit + 27 E2E, two full builds byte-identical); re-review 1 claude-opus-5-5 high `ctx_d55339e12805` (`3b09a9d`: FIX NEEDED, 0 blocker, 2 major, 3 minor, 9 nit; the original blocker and issues 2–9 resolved); fix 2 `ctx_7da0d918692c` (staging under `tools/data/.cache/staging/` with recovery, `data:check-dist` deploy guard, coordinator bounds per 100 g: energy ≤ 950 kcal, each macro ≤ 105 g, P+C+F ≤ 115 g, sodium ≤ 40,000 mg, ×1.5 per 100 ml, no energy clamping; validate before dedupe; `restrictedCirculationClass` in core `nutrition/gtin.ts`; integration merge + `./zod.ts` import); worktree `b2-data-pipeline` | running (fix round 2) |
| B3 | Server: auth, account, sync (ARCH §8–9) | B0 | antigravity · claude-opus-5-5 high · author `ctx_d43d2de4083f`, fix 1 + addendum `ctx_975fe3e72ba7`; fix 1 done (`c60282a`, 794 unit tests); reviewer codex gpt-6.2-sol high `ctx_76415a3f7fe4` (FIX NEEDED: 2 blocker, 6 major, 7 minor), re-review 1 `ctx_4853e704ae0d` (`130b2cd`: FIX NEEDED, 0 blocker, 3 major, 5 minor); fix 2 `ctx_63dbbe678ca1` (fresh auth time, guarded conflict snapshot, Worker asset 404s, ACL order, Host scheme, media type checked before the stream is read (400, not 413; no 415 code), IPv4 zone, dekGen precedence, dense D1 binds) done (`6931cf0`: 915 unit + 27 E2E); re-review 2 gemini-4-carbon high `ctx_1aabccb4cf0b` PASS (`d051dac`: 0 blocker, 0 major, 2 minor, 2 nit); fix 3 `ctx_d66aaf13373f` (dev-secrets rerun ACEs, session re-check before 409, asset path decoding, `denseMax` `?0`) done (`01a0b81`: 1,464 unit + 27 E2E); re-review 3 `ctx_3393e5b1187b` PASS (`8dcd6cd`: 0 issues; workerd `/` and `/index.html` carry the full CSP; the 307-vs-200 difference on encoded asset names is accepted); worktree `b3-server` | done (merged `20deef3`, fix 3 merged `317e82d`; CI green at `317e82d`; workers released) |
| U1 | Shell, design-system components, registry, Today, More, bundle check | D1 | antigravity · gemini-4-neon high · `ctx_6e8421808d37` done (`97f8485`: 316 unit + 63 E2E/axe, initial JS 122.42 KB gzip, two CSP hazards fixed); reviewer claude-sonnet-5-5 high `ctx_d60aa7411f18` (`1fb60ac`: FIX NEEDED, 0 blocker, 2 major, 7 minor, 7 nit); fix 1 `ctx_3c72eaf80d43` (focus return, test flake, shortcut guards, shared e2e fixture, settings sections without `order`) done (`aae4ea9`: 1,549 unit + 87 E2E, initial JS 123.74 KB gzip); re-review 1 `ctx_fdd5f390745b` (follow-up of `ctx_d60aa7411f18`) FIX NEEDED (`3ce7f88`: 0 blocker, 0 major, 2 minor, 3 nit: a navigating palette command leaves focus on the opener instead of `main`; an iPhone-WebKit axe e2e hit the 30 s timeout under load; DST test time zone, `MORE_STATIC_PATHS`, axe tags); fix 2 `ctx_41e1b2b1bf87` (follow-up of `ctx_3c72eaf80d43`: focus `main` after a navigating command, `test.slow()` on the axe tests and three e2e runs, pinned TZ with a precondition, `best-practice` tag if clean) done (`e48651d`: `focusRestore.ts`, slow axe tests, three e2e runs 90/90, `best-practice` left out because two rules fail only behind a modal; initial JS 124.13 KB gzip); re-review 2 `ctx_e971ead4887c` (follow-up of `ctx_fdd5f390745b`); worktree `u1-shell` | re-review 2 running |
| B4a | Web data layer, catalog loader, service worker (ARCH §5, §6, §12) | B1, B1b, B2, U1 | antigravity · claude-opus-5-5 high · `ctx_c7b848711b3d` (worktree `b4a-data-layer`, new child of integration at `317e82d`) / reviewer gemini-4-carbon-high (review spec `reviews/B4a-review.md`, S1 helpers `927d472`) | running, phased: phase 1 (everything that needs neither B2 nor U1) now; phase 2 (catalog loader, `reloadCatalog`, catalog status hook and read helpers, `foodCache` helpers, SW data caching) after B2 merges; phase 3 (`main.tsx`, `setDiagnosticsLogger`, `e2e/db-csp.spec.ts`) after U1 merges |
| B4b | Sync engine, crypto worker, account logic (ARCH §7, §10) | B4a, B3 | claude-opus-5-5-high / codex high | todo (spec ready, B3 contract follow-ups `421ea41`; dispatch after B4a merges) |
| B5a | Food diary, Quick Add, Multi-Add, water, Today nutrition card | U1, B4a, B1b, B1c, B2 | claude-opus-5-5-high / gemini-4-carbon-high (review spec `reviews/B5a-review.md`) | todo (spec ready; FD-8 locale separator rule; MacroSummary, FoodRow and the shell e2e added `aa63a1b`) |
| B5b-1 | Barcode scan and Open Food Facts lookups | B5a | claude-sonnet-5-5-high / gemini-4-neon-high | todo (spec ready `0c2fdff` + coordinator amendment; worktree `b5b1-scan`) |
| B5b-2 | Food library: custom foods, recipes, saved meals | B5a | claude-sonnet-5-5-high / gemini-4-neon-high | todo (spec ready `0c2fdff`; runs in parallel with B5b-1; worktree `b5b2-library`) |
| B6a | Exercise library, workout logger, rest timer | U1, B4a, B1b | gemini-4-neon-high / claude-opus-5-5-high (review spec `reviews/B6a-review.md`) | todo (spec ready; ActiveWorkoutBar, `toScoredSets` and `worstCaseWorkoutBytes` added `aa63a1b`) |
| B6b-1 | Routines, programs, schedule, onboarding program step | B6a, B7a | gemini-4-neon-high / claude-sonnet-5-5-high | todo (spec ready `0c2fdff`; worktree `b6b1-programs`) |
| B6b-2 | Readiness, deloads, template update, share card | B6b-1 | gemini-4-neon-high / claude-sonnet-5-5-high | todo (spec ready `0c2fdff`; worktree `b6b2-readiness`) |
| B7a | Onboarding, targets, body metrics, wellbeing | U1, B4a, B1b, B1c fix 1 (`customSplitMinimumKcal`, merged `d8491e3`) | claude-sonnet-5-5-high / gemini-4-neon-high | todo (spec drafted `301fe9f`, in S1 review) |
| B7b | Progress screens (strength score, volume, freshness, trends) | B5a, B6a, B7a | claude-sonnet-5-5-high / gemini-4-neon-high | todo (spec ready `0c2fdff`; worktree `b7b-progress`) |
| B7c | Weekly check-in flow | B5a, B7a, B1c fix 2 | claude-sonnet-5-5-high / gemini-4-neon-high | todo (spec drafted `301fe9f`, in S1 review) |
| B8 | Account, settings, data, about, diagnostics, install/update UX | U1, B4b, B7a, B6a | gemini-4-carbon-high / claude-sonnet-5-5-high | todo (spec drafted `301fe9f`, in S1 review) |
| B9 | Web Push for the rest timer (Should) | B6, B3 | chosen at dispatch | todo |

## Phase 4 — Quality
| ID | Task | Depends on | Owner / model | Status |
|---|---|---|---|---|
| Q1 | E2E journeys across all features (Chromium + WebKit) | B5–B8 | gemini-4-hydrogen-high | todo |
| Q2 | Security review (ARCH §13) | B4b, B8 | codex high | todo |
| Q3 | UX review with screenshots | B5–B8 | chosen at dispatch | todo |
| Q4 | Performance & accessibility (ARCH §16) | B5–B8 | gemini-4-carbon-high | todo |

## Phase 5 — Release
| ID | Task | Owner / model | Status |
|---|---|---|---|
| L1 | User guide, self-hosting and deploy docs | chosen at dispatch | todo |
| L2 | Optional desktop wrapper | — | likely skipped: ADR-0001 delivers desktop as an installed PWA |

## Backlog (not in this release)
| Item | Source |
|---|---|
| `dayStatus.note`: a free-text note on a diary day | S2 amendment, rejected 2026-12-06: no story or route specifies it |
