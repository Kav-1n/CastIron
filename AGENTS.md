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
- **Server CPU rules (owner, 2026-12-07 21:42 UTC).** RAM is not the limit; load spikes come from several whole-repo
  runs starting at once, each using every core. There is no fixed worker count, but every worker follows these rules:
  1. **Heavy runs wait in one shared queue for both projects:** `/home/kav1nraavii/orca/shared/heavy.sh`, also
     reached as `/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/heavy.sh` and `scripts/heavy.sh`. It runs at most
     two heavy runs at a time on the server, first come first served, under `nice -n 10`, and refuses to start (exit
     75) while `/home` has less than 10 GB free. Heavy means a full `npm run ci`, a full E2E run, a Playwright run of
     more than one spec file, a coverage run, and repeat or flake loops. Example: `heavy.sh timeout 3600 npm run ci`;
     `heavy.sh --status` shows the slots and the line.
  2. **Thread caps are in the configs:** Playwright runs 2 workers and Vitest 2. `--workers=1` or `--maxWorkers=1` may
     lower them; never raise them.
  3. **While building, check only what changed:** `npm run lint:changed` (ESLint with its cache on the files changed
     against the integration branch, plus uncommitted and untracked files), `npm run typecheck` (incremental after the
     first run), the unit tests of the files you touch, and single E2E specs. Full lint, typecheck and CI run once, at
     the pre-merge gate, through the queue.
  4. **Long loops and long WebKit runs run under `nice -n 10`** (the queue does this). Run WebKit only where a check
     needs Safari behaviour, and `--project=desktop-chromium` otherwise; the full CI still runs all three projects.
  5. **E2E runs against one production build:** run `npm run build` once, then the specs (Playwright starts the Node
     server on that build); never start a dev server for E2E.

  The coordinator keeps `df -h /home` above 10 GB free and releases finished workers.
- **Kill only processes you started.** Never kill by pattern or port: no `pkill`, `killall` or `fuser -k`. They hit
  other workers' and the other project's runs (2026-12-07 23:11 UTC: one `pkill -f "playwright test"` killed every
  Playwright run on the server). Kill a PID only after checking that `/proc/<pid>/cwd` is inside your worktree, or
  stop your own background task. If a stray process holds your port, tell the coordinator.
- **Run long Playwright and Lighthouse runs under a private D-Bus session** (coordinator, 2026-12-09; KNOWN_ISSUES
  K103): systemd stops the user manager about 10 s after the last SSH login ends, and that kills every Chromium on
  the user bus ("D-Bus connection was disconnected"). Example: `heavy.sh timeout 3600 dbus-run-session -- npm run ci`.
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
