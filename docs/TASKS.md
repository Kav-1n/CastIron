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
| A1 | Architecture + ADRs 0001–0007 | docs/ARCHITECTURE.md, docs/adr/* | coordinator | done (`71067a4`, `0778d72`); fixes from A1v pending |
| A1v | Independent architecture review | docs/notes/A1v.md | gemini-4-carbon-high / codex high (current worktree, no commits) | running (`ctx_d5a8fe23fa68`, gemini-4-carbon high, current worktree, 05:15) |
| D1 | Design system, IA, screen specs (not Cloudflare D1) | docs/design/* | gemini-4-neon-high / claude-sonnet-5-5-high | running (`ctx_4d479f251643`, gemini-4-neon high, worktree `d1-design`, 05:14) |

## Phase 3 — Build
| ID | Task | Depends on | Owner / model | Status |
|---|---|---|---|---|
| B0 | Monorepo scaffold, CI, headers, DB adapters | — | antigravity · claude-sonnet-5-5-high · `ctx_f9fa72dec6c9` | done (merged `423042f`) |
| C0 | Shared schema contracts `core/schema/common.ts` (ARCH §4.8) | B0 | coordinator | done (`7797754`) |
| B1 | Core schemas + sync primitives (ARCH §4) | C0 | claude-opus-5-5-high / codex high | running (`ctx_640110280a94`, claude-opus-5-5 high, worktree `b1-core-schemas`, 05:14) |
| B1b | Core domain math: nutrition, training, body, quick add | C0 | codex high / claude-opus-5-5-high | running (`ctx_d72d6c160125`, codex gpt-6.2-sol high, worktree `b1b-domain-math`, 05:15) |
| B2 | Data pipeline (ARCH §11) | C0 | gemini-4-carbon-high / gemini-4-neon-high | running (`ctx_7e9fa91760c1`, gemini-4-carbon high, worktree `b2-data-pipeline`, 05:14) |
| B3 | Server: auth, account, sync (ARCH §8–9) | B0 | claude-opus-5-5-high / codex high | running (`ctx_d43d2de4083f`, claude-opus-5-5 high, worktree `b3-server`, 05:14) |
| U1 | Shell, design-system components, registry, Today, More, bundle check | D1 | gemini-4-neon-high / claude-sonnet-5-5-high | todo (spec ready; dispatch after D1 merges) |
| B4a | Web data layer, catalog loader, service worker (ARCH §5, §6, §12) | B1, B2 | claude-opus-5-5-high / gemini-4-carbon-high | todo (spec ready; dispatch after B1 + B2 merge) |
| B4b | Sync engine, crypto worker, account logic (ARCH §7, §10) | B4a, B3 | claude-opus-5-5-high / codex high | todo (spec ready; dispatch after B4a + B3 merge) |
| B5 | Nutrition: diary, search worker, scanner, foods, recipes, meals | U1, B4a, B1b, B2 | claude-sonnet-5-5-high / gemini-4-neon-high | todo |
| B6 | Training: logger, routines, programs, exercises, rest timer | U1, B4a, B1b | gemini-4-neon-high / claude-sonnet-5-5-high | todo |
| B7 | Onboarding, targets, check-ins, body, progress, wellbeing | U1, B4a, B1b | claude-sonnet-5-5-high / gemini-4-neon-high | todo |
| B8 | Account, settings, data, about, diagnostics, install/update UX | U1, B4b | gemini-4-carbon-high / claude-sonnet-5-5-high | todo |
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
