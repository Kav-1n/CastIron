# AGENTS.md — rules for every agent working in this repo

## Mission
Build a polished, production-ready fitness app that combines the best of **Caliber** (strength training:
workout logging, programs, strength score, coaching) and **MyFitnessPal** (nutrition: food diary, barcode scan,
macros, food database), and **improves on both** (do not clone them).

- **Targets: iOS (iPhone) and desktop** (Windows/macOS), with data synchronized between devices.
- **Android is out of scope** (user decision, 2026-12-06). Spend no effort on Android-specific work.
- Priorities, in order: functionality → modern design & usability → reliability → privacy → maintainability.
- Prefer free and open-source technology. **No paid APIs, paid services or API credits.**

## Resume protocol (read in this order, stop when you have what you need)
1. This file.
2. `docs/STATUS.md` — current phase, last checkpoint, **exact next steps**. Short by design.
3. `docs/TASKS.md` — the task board. Find your task ID.
4. Only the docs your task needs (map below). Every research doc starts with an **Executive summary**;
   read that first and go deeper only if your task needs it. Never redo research that already exists.

## Docs map
| Path | What |
|---|---|
| `docs/STATUS.md` | Resume entry point: phase, checkpoint, next steps, blockers (coordinator-owned) |
| `docs/TASKS.md` | Task board with IDs, owner/model, status (coordinator-owned) |
| `docs/CHECKPOINTS.md` | Append-only progress log (coordinator-owned) |
| `docs/MODEL_ROUTING.md` | Which model/account does which task; quota notes; fallbacks |
| `docs/KNOWN_ISSUES.md` | Open bugs/limitations |
| `docs/research/*.md` | Research outputs (Caliber, MyFitnessPal, competitors, technical, science) |
| `docs/PRD.md` | Product requirements & scope (after Phase 2) |
| `docs/ARCHITECTURE.md` | System architecture (after Phase 2) |
| `docs/adr/NNNN-*.md` | Architecture Decision Records — the source of truth for decisions |
| `docs/design/` | Design system, IA, screen specs |
| `docs/notes/<TASK-ID>.md` | One hand-off note per task (written by the worker) |
| `docs/task-specs/` | Task specs (`_build-common.md`, `_feature-common.md`, `<TASK-ID>.md`); review tasks in `reviews/` |
| `docs/DATA_LICENSES.md` | License and attribution of every dataset (B2) |
| `docs/security/` | Q2 security report and first-deploy checklist (planned) |
| `docs/qa/` | Q3 audits, Q4 report, real-iPhone checklist (planned) |
| `docs/guide/`, `docs/self-hosting.md`, `docs/deploy-cloudflare.md` | User guide and operator docs (L1, planned) |

## Rules for workers
1. **Scope:** do only your task. Edit only files your task spec allows.
2. **Do not edit coordinator-owned files** (`docs/STATUS.md`, `docs/TASKS.md`, `docs/CHECKPOINTS.md`,
   `docs/MODEL_ROUTING.md`). Instead write `docs/notes/<TASK-ID>.md` containing: outcome, files changed,
   commands/tests run with results, decisions made (and why), open issues, recommended follow-ups.
3. **Git:** if you were given your own worktree/branch, commit there with clear messages
   (`feat(nutrition): …`, `fix(sync): …`, `docs(research): …`). If you share the coordinator's worktree
   (`--worktree current`), **do not commit, stash, reset, or switch branches** — the coordinator commits.
4. **Decisions:** follow accepted ADRs. To change one, propose it in your note; don't silently diverge.
5. **Verify, don't assume:** check library versions/APIs against official docs or the installed package;
   cite URLs in research. Mark anything unverified as such.
6. **Quality bar:** production quality, typed (TypeScript strict), tested, accessible (WCAG 2.2 AA),
   responsive (iPhone 390×844 through desktop 1440+). No placeholder/lorem content in shipped UI.
7. **Never** commit secrets, `.env` files, large raw datasets, or `node_modules`.

## Environment (Linux build server, bash) — where agents run since 2026-12-07
- The project runs on google-cloud-orca-server (8 cores, 31 GB RAM, shared with another project). Node 26.14.0 is
  installed through nvm. **Every bash session must first run**
  `source ~/.nvm/nvm.sh && nvm use 26; export CI=; export NPM_CONFIG_FUND=false; export NPM_CONFIG_AUDIT=false`.
  `scripts/env.ps1` is Windows-only; ignore it here.
- Playwright Chromium and WebKit and their system libraries are installed. Every worktree that runs Playwright uses
  its own port: `export E2E_PORT=NNNN`. Run long commands (CI, E2E) under `timeout`; a Playwright worker can hang on
  teardown after the last test.
- **Server load rule (owner, 2026-12-07).** There is no fixed worker count, but full CI and E2E runs are heavy and the
  machine is shared. Run every full `npm run ci`, full `npm run e2e` and Playwright run of more than one spec file
  through `/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/heavy.sh` (a link to `scripts/heavy.sh` in the main
  checkout), for example `heavy.sh timeout 3600 npm run ci`. It starts the command only when the 1-minute load average
  (`uptime`) is at most 12, one start at a time, with at most two of this project's heavy runs at once, and prints
  why it waits. Unit tests, lint, typecheck, build and single-spec Playwright runs don't need it; while the load is
  high, run only the focused specs you need. Keep vitest at `--maxWorkers=2` and Playwright at `--workers=2`. The
  coordinator keeps `df -h /home` above 10 GB free and releases finished workers.
- Laptop-era briefs say `. .\scripts\env.ps1` and `$env:E2E_PORT = 'NNNN'`: use the bash lines above instead.

## Environment (Windows laptop, PowerShell 5.1) — no longer runs agents
- Node.js 26 LTS is installed user-locally. **Every PowerShell session must first run** `. .\scripts\env.ps1`
  (from the repo root) to put `node`/`npm` on PATH. Example: `. .\scripts\env.ps1; npm test`.
- No `&&`/`||` in PowerShell 5.1 — use `;` and check `$LASTEXITCODE`.
- No heredocs. Write multi-line text to a file, then pass the file.
- Python 3.12 is available (`python`). Playwright browsers live in `%LOCALAPPDATA%\ms-playwright`.

## Safety & access (user's rules)
- If anything needs a login, signup, 2FA, payment or account approval, **stop and ask the coordinator**
  (who asks the user). Never work around it.
- Never deploy or publish anything publicly without the user's explicit OK.
- Respect data licenses (e.g. Open Food Facts is ODbL → attribution + share-alike for the DB;
  USDA FoodData Central is public domain/CC0). Record the license of every dataset/asset you add.
