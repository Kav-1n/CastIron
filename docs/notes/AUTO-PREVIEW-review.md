# AUTO-PREVIEW review

Reviewed `bc7cbdc3..53c72b9e` on `Kav1n/auto-preview-review`, 2026-12-25. No Cloudflare login, deploy or `preview` branch.

## Verdict: READY

No blocker. Nothing found lets the normal Workers Builds path touch the live Worker or its database, or removes Access.
The open items are two low script gaps and a build token that is wider than it needs to be.

## Findings

| # | Severity | Where | Finding |
|---|---|---|---|
| 1 | Medium (known, by design) | `docs/deploy-cloudflare.md` 1.9 "What you give away" | A push to `preview` runs its code with a token that can deploy any Worker in the account, including a live one. A Worker editor needs no D1 permission to bind a database ([roles](https://developers.cloudflare.com/workers/authorization/workers/#bindings)), so such a push could also reach live data and secrets. The default token also edits KV, R2 and Workers Routes on all zones, which the guide does not say and this app does not use. See "Limiting the token". |
| 2 | Low | `scripts/preview-config.ts:67` (`ciProblems`), `package.json:34` | `CLOUDFLARE_ENV` is not refused. With `CLOUDFLARE_ENV=production`, Wrangler 4.171.0 reads the generated file as `castiron-preview-production` (only a warning). Run by hand, `preview:deploy` would then create a second Worker with the preview database and no Access rule: public. In Workers Builds `WRANGLER_CI_OVERRIDE_NAME` should restore the name (read in `cli.js`, not run). Never reaches `castiron`. Fix: refuse the variable, or add `--env=""` to the deploy command. |
| 3 | Low | `scripts/preview-config.ts:204` | Started through a symlinked path, the script does nothing and exits 0, so `&& wrangler deploy` would use whatever preview file is there. Reproduced with a symlinked `scripts` folder. A normal clone, as in Workers Builds, is not affected. |
| 4 | Low (known) | `scripts/preview-config.ts:154` | The live database is recognised only by the committed id, still the zero placeholder. A live id pasted into `PREVIEW_D1_DATABASE_ID` is accepted unless the real id is committed. |
| 5 | Nit | `docs/notes/AUTO-PREVIEW.md:99` | "The build log shows the database id": Wrangler's dry run prints the database name, not the id. |

## 1. Attacks on the script (`attack.log`, `dry-run.log`)

- Refused: the live id in upper case, with spaces, newline or no-break space, without dashes, in braces, quoted, as a
  URN or with a zero-width space; a live or look-alike origin; an empty `WRANGLER_CI_OVERRIDE_NAME`; an `env` block in
  the committed config.
- Accepted, harmless: a huge `PREVIEW_MAX_USERS`; `PREVIEW_PREVIEW_URLS=true` (Access for one Worker covers Version
  URLs); `preview_database_id` or `remote` inside the committed D1 entry (carried over; the deploy binds `database_id`).
  New committed `vars` are carried to the preview as well.
- Stale generated file or `preview:deploy` without `preview:build`: the deploy regenerates the file first and runs the
  data check. It does not check that `dist` was built from this commit.
- Another config: `-c` names the file, and Wrangler 4.171.0 also skips automatic configuration when `-c` is given.
- Your hand-made preview file is never overwritten, so both `preview:` commands refuse on your own computer.

## 2. Secrets, Access and the docs

- Secrets survive: supported ([source of truth](https://developers.cloudflare.com/workers/wrangler/configuration/#source-of-truth)).
  A variable with a secret's name would delete it; the script refuses that for committed `vars`, and build variables
  are not copied into `vars`.
- Access stays on: no page says in words that a deploy keeps it. The builder marks this as an inference; agreed.
- Supported: Free limits (3,000 minutes, 1 build, 20 min, 2 vCPU, 8 GB, 20 GB, 64 variables, 90 days), build and
  deploy command, root directory, build variables, default variables, "Enable Preview Builds", Git app and "Only
  select repositories", check run and pull request comment, rollback steps, disconnect, Ubuntu 24.04, Node override.
- Not supported by a page: "a failed build changes nothing" (reasonable, not stated); anything about fork pull
  requests (already marked); that the image can install Node 26.14.0 (it preinstalls 22 and 24; the page says other
  versions can be chosen).

### Limiting the token

- The default token is for one user and has: Account Settings read; Workers Scripts, KV and R2 edit; Workers Routes
  edit on all zones; User Details and Memberships read. You may create or edit your own
  ([configuration](https://developers.cloudflare.com/workers/ci-cd/builds/configuration/#api-token)).
- Safe to try: under **My Profile** > **API Tokens**, remove KV, R2 and Workers Routes (no such bindings or routes).
- One Worker only: Cloudflare has an **Editor** role for a single Worker
  ([roles](https://developers.cloudflare.com/workers/authorization/workers/)), documented for account-owned tokens,
  and Workers Builds says it accepts only user tokens for now. Whether the user token screen offers **Specified
  Workers** is not documented. If it does, choose `castiron-preview` with **Editor**; that would close finding 1.
  Neither change has been tried.

## 3. Config in `apps/server`, root at the repository root

The docs do not say. The name check is about the config "in the specified root directory"
([troubleshooting](https://developers.cloudflare.com/workers/ci-cd/builds/troubleshoot/#workers-name-requirement)),
and the root has none. A setup pull request is promised only when the deploy command is `npx wrangler deploy`; with a
custom command "autoconfig will still run" but opens none
([automatic PRs](https://developers.cloudflare.com/workers/ci-cd/builds/automatic-prs/)). Safest: **Root directory**
empty, deploy command `npm run preview:deploy`, merge no pull request from Cloudflare. Do not set the root to
`apps/server`: the two commands do not exist there, and its `name` is `castiron`, so Cloudflare could propose renaming
the live config. (The monorepo page suggests a per-Worker root; it does not fit this setup.)

## 4. Section 1.9 as a first-time Windows user

- Order and need are right. `<commit>~1:refs/heads/preview` works as typed in PowerShell once `<commit>` is replaced.
- Connecting an existing Worker: the page says a push then triggers a build. An early build would fail on missing
  variables (or a missing script on the older commit) and deploy nothing.
- Can be left out for you: the `git` commands (the coordinator pushes), and the "who can start a build" and "what
  others can see" paragraphs on first reading.
- Wording changed (separate commit): step 4 says what an early build means; step 10 uses the field name
  **Version URLs**.

## 5. and 6. Tests and checks

- `mutations.log`: eight guards removed one at a time (live id, CI name, CI branch, unknown keys, secret in `vars`,
  hand-made file, origin, migration); the tests failed every time.
- `test:scripts` 66 passed, `format:check`, `typecheck`, `lint` pass (logs `check-*.log`). No browser run or build.

Logs: `.shots/auto-preview-review/`.

## Unproven until the first real build

Every dashboard label and screen; Node 26.14.0 on the build image; the root-directory and pull request behaviour; that
the token can deploy this Worker with its D1 binding (the roles page says Editor is enough); a narrowed token; build
time and the 485 MB data download on Cloudflare; that secrets and Access are still in place afterwards (step 10).

## Short steps for Kavin

First the coordinator creates the `preview` branch. All of this is in the Cloudflare dashboard.

1. **Workers & Pages** > `castiron-preview` > **Access** tab: check it is protected for **All traffic**.
2. Open your `apps\server\wrangler.preview.jsonc` and keep it in view: database id, `ORIGIN`, `MAX_USERS`,
   `ALLOW_SIGNUP`, `workers_dev`, `preview_urls`.
3. Same Worker > **Settings** > **Builds** > **Connect**. Choose GitHub and this repository only
   (**Only select repositories**). A build that fails before step 6 is harmless.
4. Set **Git branch** `preview`, **Build command** `npm run preview:build`, **Deploy command**
   `npm run preview:deploy`, **Root directory** empty, **API token** **Create new token**.
5. **Settings** > **Build** > **Build variables and secrets**: add exactly these, without quotes, then **Save**:
   `PREVIEW_D1_DATABASE_ID`, `PREVIEW_ORIGIN`, `PREVIEW_MAX_USERS`, `PREVIEW_ALLOW_SIGNUP`, `PREVIEW_WORKERS_DEV`,
   `PREVIEW_PREVIEW_URLS` (from step 2) and `PREVIEW_MIGRATION` = `0001_init.sql` (if that is the only migration you
   applied).
6. **Settings** > **Build** > **Branch control**: branch `preview`, **Enable Preview Builds** unchecked.
7. Tell the coordinator to send the first build. Watch **Deployments** > **View build history** (up to 20 minutes).
   Merge no pull request that Cloudflare opens.
8. Check the **Access** tab again, and **Settings** > **Domains & Routes** > **Version URLs** is disabled.
9. Open the preview on your iPhone and sign in: your data is still there.
10. Then, if you like: **My Profile** > **API Tokens** > the build token: remove KV, R2 and Workers Routes; if it
    offers **Specified Workers**, pick `castiron-preview` with **Editor**. If the next build fails on permissions, undo.
