# TASKS — board

Status: `todo` · `running` · `review` · `done` · `blocked`. Specs live in `docs/task-specs/`. Each worker writes
`docs/notes/<ID>.md`. Model ids per `docs/MODEL_ROUTING.md`.

Orca Run: `run_2b3b26c74f4e` (all dispatches pass `--run run_2b3b26c74f4e`). Inspect with
`orca orchestration worker-list --environment local` / `worker-show --dispatch <id>` / `worker-read --dispatch <id>`.

## Phase 0 — Setup
| ID | Task | Owner / model | Status |
|---|---|---|---|
| T00 | Repo docs skeleton, Node 26 LTS toolchain, model routing | coordinator | done |

## Phase 1 — Research
| ID | Task | Deliverable | Owner / model | Status |
|---|---|---|---|---|
| R1 | Caliber deep-dive | docs/research/caliber.md | antigravity · gemini-4-neon-high · `ctx_93cdcb684d6d` | done — reviewed (App Store v5.18.0, 100 reviews, Freshdesk guides) |
| R2 | MyFitnessPal deep-dive | docs/research/myfitnesspal.md | antigravity · gemini-4-neon-high · `ctx_db0ec5165396` | done — reviewed; some citations homepage-level (treat Cal AI acquisition & sale rumours as unverified; not decision-critical) |
| R4 | Platform & delivery (iOS PWA limits, desktop, testing) | docs/research/platform.md | antigravity · gemini-4-carbon-high · `ctx_ba7bc4239591` | done — reviewed (PWA-first validated; iOS 27.2 current; Wake Lock fixed 18.4) |
| R6 | Sync, hosting, auth & privacy | docs/research/sync-backend.md | antigravity · claude-opus-5-5-high · `ctx_6c6561070cc4` | done — reviewed (note: custom domain likely NOT required — verify workers.dev on PSL in A1) |
| R3 | Competitors & opportunity map | docs/research/competitors.md | antigravity · gemini-4-neon-high · `ctx_aa3295515fc4` | done — reviewed (14-item opportunity map; AI-photo error 31–36%) |
| R5 | Domain science (nutrition & training algorithms) | docs/research/science.md | antigravity · claude-opus-5-5-high · `ctx_d55bfe37f1b8` | done — reviewed (formulas + script-checked test vectors; thresholds/constants are labelled heuristics) |
| R7 | Open data sources & client libraries | docs/research/data-and-libs.md | antigravity · gemini-4-neon-high · `ctx_d55e78fcf3f4` | done — reviewed (USDA CC0 bundle, OFF live, free-exercise-db, zxing-wasm, npm versions verified) |

## Phase 2 — Product, architecture, design
| ID | Task | Deliverable | Owner / model | Status |
|---|---|---|---|---|
| P1 | PRD: MVP scope, differentiators, user stories | docs/PRD.md | coordinator | todo |
| A1 | Architecture + ADRs | docs/ARCHITECTURE.md, docs/adr/* | coordinator (+ verifier) | running (ADR-0003 written) |
| D1 | Design system, IA, key screen specs | docs/design/* | gemini-4-neon-high | todo |

## Phase 3 — Build (to be refined after Phase 2)
| ID | Task | Owner / model | Status |
|---|---|---|---|
| B0 | Monorepo scaffold, tooling, CI | claude-sonnet-5-5-high | todo |
| B1 | Core domain package (schema, calculators, sync types) | tbd | todo |
| B2 | Data pipeline (food + exercise bundles) | tbd | todo |
| B3 | Sync server + auth | tbd | todo |
| B4 | Client sync engine | tbd | todo |
| B5 | Nutrition UI | tbd | todo |
| B6 | Training UI | tbd | todo |
| B7 | Dashboard, progress & coach UI | tbd | todo |
| B8 | Onboarding, settings, PWA polish | tbd | todo |

## Phase 4 — Quality
| ID | Task | Owner / model | Status |
|---|---|---|---|
| Q1 | E2E suite (Chromium + WebKit iPhone) | gemini-4-hydrogen-high | todo |
| Q2 | Security review | codex (high) | todo |
| Q3 | UX review & polish | tbd | todo |
| Q4 | Performance & accessibility audit | tbd | todo |

## Phase 5 — Release
| ID | Task | Owner / model | Status |
|---|---|---|---|
| L1 | Install/deploy docs (iOS PWA, desktop, self-host, free hosting) | tbd | todo |
| L2 | Optional desktop wrapper | tbd | todo |
