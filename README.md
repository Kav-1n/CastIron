# Castiron

A free, private, offline-first strength-training and nutrition app for iPhone and desktop, with
end-to-end-encrypted sync. See [`docs/PRD.md`](docs/PRD.md) and [`docs/adr/`](docs/adr/) for the product and
architecture decisions, and [`AGENTS.md`](AGENTS.md) for the rules every contributor follows.

## Layout

| Path            | Package            | What                                                                   |
| --------------- | ------------------ | ---------------------------------------------------------------------- |
| `apps/web`      | `@castiron/web`    | React PWA (Vite, Tailwind 4, TanStack Router, Dexie)                   |
| `apps/server`   | `@castiron/server` | Hono API: Cloudflare Worker (`src/worker.ts`) and Node (`src/node.ts`) |
| `packages/core` | `@castiron/core`   | Pure TypeScript domain and sync logic shared by web and server         |
| `tools/data`    | `@castiron/data`   | ETL for the food, UPC and exercise bundles (skeleton)                  |
| `e2e`           | -                  | Playwright smoke tests against the production build                    |

## Develop

Prerequisites: Windows, macOS or Linux with **Node.js 26.14+** (npm 11). On the Windows dev machine Node is
installed user-locally, so every new PowerShell session starts with:

```powershell
. .\scripts\env.ps1
```

On Linux or macOS (bash), `scripts/env.ps1` does not apply. Use Node 26.14 (the build server uses nvm, as
`.node-version` says) and set the same npm environment in each shell:

```bash
source ~/.nvm/nvm.sh && nvm use 26
export CI=; export NPM_CONFIG_FUND=false; export NPM_CONFIG_AUDIT=false
```

Then:

```powershell
npm install            # once, and after pulling dependency changes
npm run dev            # web on http://localhost:5173, API on http://localhost:8787 (/api proxied)
npm run ci             # the merge gate: format:check, lint, typecheck, test:coverage, build, e2e, audit
```

One-time browser install for the E2E suite (Chromium and WebKit):

```powershell
npx playwright install chromium webkit
```

### Ports

| Port      | What                                                                     |
| --------- | ------------------------------------------------------------------------ |
| 5173      | Vite dev server (the app). Proxies `/api` to 8787                        |
| 8787      | API: `npm run dev:server` (Node + `node:sqlite`) or `npm run dev:worker` |
| 4310–4809 | E2E only: production build served by the Node entry (see below)          |

`dev:server` and `dev:worker` both use 8787, so run one or the other. `dev:worker` (`wrangler dev --local`)
needs no Cloudflare login but serves the built PWA, so run `npm run build` first.

E2E picks a port from 4310–4809 derived from the checkout's path, so parallel worktrees don't collide. To choose
the port yourself, set it first: `$env:E2E_PORT = 4999; npm run e2e` (bash: `export E2E_PORT=4999; npm run e2e`).

### Useful scripts

| Script                                  | What                                                                        |
| --------------------------------------- | --------------------------------------------------------------------------- |
| `npm run dev:web` / `dev:server`        | Run just the web app or just the Node API                                   |
| `npm run build`                         | Production build of the PWA into `apps/web/dist`                            |
| `npm test` / `npm run test:coverage`    | Vitest (core, server, web projects), with coverage gates                    |
| `npm run e2e`                           | Playwright (desktop Chromium, iPhone WebKit, desktop WebKit); needs a build |
| `npm run lint` / `typecheck` / `format` | ESLint, `tsc` per package, Prettier (`format:check` verifies)               |
| `npm run audit`                         | `npm audit --audit-level=high`                                              |

The Node API reads `PORT`, `HOST`, `DB_PATH` (default `apps/server/data/castiron.sqlite`) and `STATIC_DIR`
(default `apps/web/dist`). Secrets for the Worker go in `apps/server/.dev.vars` (see
`.dev.vars.example`); never commit them.
