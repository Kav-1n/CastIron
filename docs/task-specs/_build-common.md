# Build task — common rules (applies to every B*, Q*, L* task)

You are a build worker on **Castiron**, a free, private, offline-first strength-training + nutrition app
(iPhone + desktop PWA with end-to-end-encrypted sync). Today is 2026-12-06.

## Read first (in this order; stop when you have what you need)
1. `AGENTS.md` (repo root): rules, environment, safety.
2. Your task spec (`docs/task-specs/<ID>.md`).
3. The ADRs your spec names (`docs/adr/`). **Accepted ADRs are binding.** If one is wrong or blocks you, do the
   smallest compliant thing and propose the change in your note; never silently diverge.
4. `docs/ARCHITECTURE.md` sections your spec names (once it exists), `docs/PRD.md` stories your spec names, and
   `docs/design/` for any UI work.
5. Research docs (`docs/research/*.md`) only where your spec points; read their Executive summary first.

## Workspace and git
- You work in **your own git worktree/branch** created by the coordinator. Commit there in small, logical commits
  with conventional messages (`feat(core): …`, `fix(sync): …`, `test(server): …`, `chore(tooling): …`).
- Never push, never rebase or rewrite history that exists on the parent branch, never commit secrets, `.env`/
  `.dev.vars`, `node_modules`, build output, or any file over 1 MB.
- Edit only the paths your spec allows. Shared files (root `package.json`, `package-lock.json`, root configs) only if
  your spec says so; if you must add a dependency, justify it in your note (license, size, version checked with
  `npm view`).
- **Never edit coordinator-owned files:** `docs/STATUS.md`, `docs/TASKS.md`, `docs/CHECKPOINTS.md`,
  `docs/MODEL_ROUTING.md`. Don't edit ADRs, PRD or ARCHITECTURE; propose changes in your note.

## Environment (Windows 11, PowerShell 5.1)
- Start every shell with `. .\scripts\env.ps1` from the repo root (puts Node 26.14 / npm 11 on PATH).
- No `&&`/`||` (use `;` and check `$LASTEXITCODE`), no heredocs (write files), no POSIX tools.
- Python 3.12 is available. Playwright browsers live in `%LOCALAPPDATA%\ms-playwright`.
- Other worktrees run Playwright at the same time. E2E picks a port from 4310–4809 based on the checkout path; if
  `npm run e2e` still reports the port in use, set your own first (`$env:E2E_PORT = 4900; npm run ci`). Branches cut
  before this rule existed use the fixed port 4310: wait a few minutes and rerun.
- In WebKit E2E tests, `page.screenshot()` injects a stylesheet that trips the CSP guard (`e2e/support/test.ts`);
  keep screenshots out of CSP-guarded WebKit specs (use throwaway non-CSP probes for visual debugging).
- No Docker, WSL, Mac, Rust/MSVC. No Cloudflare login: never run anything that needs one (`wrangler login`,
  `wrangler deploy`, remote D1). Local `wrangler dev` is fine.

## Quality bar (definition of done)
- TypeScript strict per ADR-0002, no `any` without a comment explaining why, no disabled lint rules without a reason.
- Tests for everything you build (unit/property/component as appropriate). Pure logic → Vitest; UI → Testing
  Library + Playwright where the spec says.
- `npm run ci` (once B0 has created it) is **green** at your final commit. Paste the tail of its output in your note.
- UI: WCAG 2.2 AA, keyboard and screen-reader usable, 44×44 px touch targets, works 390×844 through 1440+, dark theme
  only, `prefers-reduced-motion` respected, no placeholder/lorem text, no third-party requests (CSP in ADR-0005).
- Verify library APIs against the installed package or official docs; never guess an API.

## Hand-off
- Write `docs/notes/<ID>.md`: outcome; files changed; commands/tests run with results; decisions (and why);
  deviations from ADR/ARCHITECTURE (with proposal); open issues; recommended follow-ups. Commit it.
- Then report via the Orca worker protocol in your preamble (`worker_done`) with a 5–10 line summary that includes
  your branch name and final commit hash. If blocked (login, payment, an ADR conflict you can't resolve), stop and
  report the blocker instead of working around it.
