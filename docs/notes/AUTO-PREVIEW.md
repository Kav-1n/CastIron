# AUTO-PREVIEW: the preview updates itself from GitHub

Branch `Kav1n/auto-preview` (from `bc7cbdc3`), 2026-12-25.

## Verdict: works with a limit

The full build fits Cloudflare Workers Builds on the Free plan and needs no payment. It has **never run on Cloudflare**
(no login here): the figures are from this server and the dry run is local. The limits:

- Every build downloads 485 MB of source data again. A source that is down or changes its file fails the build; the
  last deployed version stays.
- Time margin: about 8.5 min here on 2 CPUs against a 20 min timeout (2.4 times). An earlier run of `data:build` alone
  on a heavily loaded machine took 14 min 48 s (`docs/deploy-cloudflare.md` 2.2), which would leave little room.
- Whoever can push to `preview` can act on every Worker in the Cloudflare account (the build token).
- A new database migration stops the build; Kavin applies it by hand.

## Measurement

Fresh `git archive` export of `bc7cbdc3`, empty data folder and empty npm cache, Node 26.14.0, npm 11.21.3, `CI=true`,
each step pinned to 2 CPUs (`taskset -c 0,1`; server: 4 CPUs, 16 GB). `data:build` and `build` ran in the `heavy.sh`
slot; load average was 11.9 at the start and 3.6 at the end. Peak memory is the summed RSS of the process tree,
sampled every 0.5 s.

| Step | Time | Peak memory |
|---|---|---|
| `npm ci` (outside the queue) | 32.5 s | 652 MiB |
| `npm run data:build` | 467.9 s | 1,532 MiB |
| `npm run build` | 6.9 s | 966 MiB |
| `npm run data:check-dist` | 0.5 s | 31 MiB |

| Measure | Here | Cloudflare Free limit |
|---|---|---|
| Time | about 508 s for the four steps, plus clone and upload (not measured) | 20 min per build; 3,000 min per month |
| Memory | 1.5 GiB | 8 GB |
| Disk | about 1.8 GB (`node_modules` 816 MiB, data cache 463 MiB, public data 176 MiB, `dist` 181 MiB, npm cache 167 MiB) | 20 GB |
| Downloads | 484,830,447 bytes of data, plus the npm packages (167 MiB cache) | no figure found |
| Files in `dist` | 1,229 on disk (Wrangler reports 1,234 read) | 20,000 |
| Largest file | 6,782,072 bytes (6.5 MiB, `foods-generic`) | 25 MiB |
| Worker size | 933.53 KiB (162.19 KiB gzip) | 64 MiB uncompressed |

Cloudflare's CPUs may be slower than these. Node's default heap here is 4,192 MB; on an 8 GB builder it may be smaller
(not tested). If a build runs out of heap, the build variable `NODE_OPTIONS=--max-old-space-size=4096` raises it.

**Test data cannot be published.** `preview:build` and `preview:deploy` both end in `data:check-dist` before Wrangler,
and it fails on fixtures (`.shots/auto-preview/check-check-dist-fixtures.log`). This holds only while the dashboard's
deploy command is `npm run preview:deploy`.

**Data build.** Not too heavy, so it stays. If it proves slow or unreliable on Cloudflare, the simplest alternative is
to publish the built `apps/web/public/data` once as a GitHub release asset with a pinned SHA-256, which the preview
build downloads instead of running `data:build`. It is a new published artefact and needs Kavin's OK. The Workers build
cache does not help: it keeps npm's cache and some framework folders, not `tools/data/.cache`.

## Design

- `scripts/preview-config.ts` writes the gitignored `apps/server/wrangler.preview.jsonc` from the committed config and
  seven build variables: `PREVIEW_D1_DATABASE_ID`, `PREVIEW_ORIGIN`, `PREVIEW_MAX_USERS`, `PREVIEW_ALLOW_SIGNUP`,
  `PREVIEW_WORKERS_DEV`, `PREVIEW_PREVIEW_URLS`, `PREVIEW_MIGRATION`. No defaults.
- `npm run preview:build` and `npm run preview:deploy` (root `package.json`).
- Worker and database names are fixed in the code. It refuses: the committed database id, an origin that is not
  `https://castiron-preview.<account>.workers.dev`, unknown top-level keys (routes, other bindings, `env`), `PEPPER` or
  `WRAP_KEY` in `vars`, a hand-written preview file, and in Workers Builds any branch but `preview`.
- It also refuses when `WRANGLER_CI_OVERRIDE_NAME` is not `castiron-preview`. Wrangler 4.171.0 replaces the config's
  `name` with that variable (`wrangler-dist/cli.js` around line 106087), so a repository connected to the live Worker
  would otherwise deploy the preview config over it.
- **Migrations:** `PREVIEW_MIGRATION` names the last one Kavin applied; a newer file stops the build with its name and
  the command. No automatic migration, and no D1 permission needed for the build token. It trusts the variable.
- **Limit of the live-database guard:** the script knows the live database only from the committed id. Today that is the
  all-zero placeholder (no live database is described as existing). Step 3.1 of the guide says to commit the real id;
  if it is kept out of git, the guard cannot catch a pasted live id.

## Sources (all read 2026-12-25)

| Fact | URL |
|---|---|
| Free: 3,000 build minutes a month, 1 concurrent build, 20 min timeout, 2 vCPU, 8 GB memory, 20 GB disk, 64 variables of 5 KB, logs kept 90 days | https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/ |
| Ubuntu 24.04; Node 24.22.1 by default, overridable by `.node-version` (the repo has 26.14.0); npm from `packageManager` | https://developers.cloudflare.com/workers/ci-cd/builds/build-image/ |
| Root directory, build and deploy command, build variables, default variables (`WORKERS_CI`, `WORKERS_CI_BRANCH`), build token permissions (no D1 listed) | https://developers.cloudflare.com/workers/ci-cd/builds/configuration/ |
| Production branch and the switch for builds of other branches | https://developers.cloudflare.com/workers/ci-cd/builds/build-branches/ |
| What the build cache keeps; 10 GB, 7 days | https://developers.cloudflare.com/workers/ci-cd/builds/build-caching/ |
| Monorepos set a root directory per Worker | https://developers.cloudflare.com/workers/ci-cd/builds/advanced-setups/ |
| Worker name must match; 20 min timeout error | https://developers.cloudflare.com/workers/ci-cd/builds/troubleshoot/ |
| GitHub app, check runs, pull request comments | https://developers.cloudflare.com/workers/ci-cd/builds/git-integration/github-integration/ |
| A variable with a secret's name replaces and deletes the secret | https://developers.cloudflare.com/workers/configuration/secrets/ |
| Wrangler does not delete secrets on deploy; it overrides dashboard variables | https://developers.cloudflare.com/workers/wrangler/configuration/#source-of-truth |
| 20,000 files, 25 MiB per file, 64 MiB Worker | https://developers.cloudflare.com/workers/platform/limits/ |
| Access on one Worker covers routes, `workers.dev` and previews | https://developers.cloudflare.com/workers/configuration/cloudflare-access/ |
| `preview_urls: false` turns Version URLs off | https://developers.cloudflare.com/workers/versions-and-deployments/version-urls/ |
| `workers.dev` is public unless Access is on | https://developers.cloudflare.com/workers/configuration/routing/workers-dev/ |
| Rollback; bindings and data are not rolled back | https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/ |

## Access, extra URLs, risks

- **Is a build ever public?** Not by this setup, as long as the Worker and its Access rule exist: a deploy changes the
  Worker, not the Access application (an inference; the docs do not say it outright, and guide 1.3.4 assumed the same).
  Version URLs are off (`preview_urls: false`, copied from Kavin's file) and other-branch builds are switched off.
  A deleted and re-created Worker would be public until Access is set again; the guide says to disconnect first.
- **Who can start a build:** a push to `preview`, or Retry by an account member. Forks and pull requests: the docs do
  not say; a fork cannot push to this repo's branch (inference).
- **Build log:** Worker name, database id, origin, non-secret values. No secrets reach the build. On the public repo a
  check run shows the build id and Worker name.
- **Going back:** dashboard Rollback or `npx wrangler rollback`; the next push replaces it. Data is not rolled back.

## The live app later

The same way would work: a second connection on the Worker `castiron` with a `release` branch, the real id and `ORIGIN`
committed (guide 3.1 and 3.4), and `data:check-dist` before the deploy. It needs its own build scripts (these refuse
`castiron` on purpose), branch protection on `release`, a backup before each migration, and Kavin's decision. Not built.

## Files changed

`scripts/preview-config.ts`, `scripts/preview-config.test.ts` (new), `package.json` (two commands),
`docs/deploy-cloudflare.md` (section 1.9, one line in 1.5, three references), this note.

## Checks

| Check | Result |
|---|---|
| `format:check`, `check:case`, `typecheck`, `lint` | pass |
| `test:scripts` | 66 passed (9 of them new) |
| `vitest run --maxWorkers=2` | 360 files, 5,290 passed, 3 skipped |
| `build` (through `heavy.sh`), `check:bundle` | pass (13.66 KB under the 200 KB budget) |
| `data:check-dist` on that fixture build | fails as it should (`source="fixtures"`) |
| `wrangler deploy --dry-run` on the full-data export, made-up values | exit 0; name, database and variables as designed |
| Same commands with the live Worker's name, or with variables missing | refused, exit 1 |

Logs: `.shots/auto-preview/` in this worktree (`measure.txt`, `*.log`, `dry-run.log`, `check-*.log`, `checks.txt`).

## Not tried (needs Kavin's login)

Every dashboard step in guide 1.9; whether the build image installs Node 26.14.0; whether the auto-generated token is
enough to deploy a Worker with a D1 binding; whether Cloudflare accepts the repository root (no Wrangler config there)
for a Worker whose config lives in `apps/server`, or proposes an automatic-configuration pull request; the real build
time.

## Follow-ups

1. Merge this branch into the integration branch (needs Kavin's OK) before guide step 3.
2. Optional: have `preview:deploy` request `<origin>/api/health` first and refuse if it answers without Access.
