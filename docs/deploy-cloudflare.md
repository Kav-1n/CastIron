# Deploying Castiron to Cloudflare

This guide is for the owner. It covers two deployments, in this order:

1. a **private preview** on a separate Worker and database, to try the app on a real iPhone (section 1);
2. the **real deploy** on the permanent origin (sections 2 to 9).

Nothing in this guide is run by an agent. Every command that needs a Cloudflare login, creates a resource or changes
a live Worker is yours to type, **after you have said OK to that specific step**. Both deployments need your explicit
OK at the time, and you type your own Cloudflare login. Nobody else holds your credentials.

Castiron is licensed AGPL-3.0-only. Wherever this guide shows a host name it uses a placeholder:
`<account>` stands for your Cloudflare account's `workers.dev` subdomain (the part before `.workers.dev`).
The permanent origin is `https://castiron.<account>.workers.dev` (ADR-0001 item 7, PRD §13).

## Where to run these steps

Run every step in this guide **on your own computer**, in a terminal, on a machine that has a web browser. Nobody
else's machine is a supported place for them:

- `npx wrangler login` signs you in through a browser. By default Wrangler waits for the answer on `localhost:8976`
  **of the machine that runs Wrangler**, so over SSH on a server without a browser the login ends in "This site can't
  be reached" ([General commands: login][cf-workers-wrangler-commands-general], read 2026-12-08).
- Wrangler's own documentation names a way around this for remote sessions, `npx wrangler login --device` (the
  installed Wrangler 4.171.0 lists the flag in `wrangler login --help`). It still keeps your Cloudflare login in a plain
  file on the machine that ran it by default (same page). The build server that the agents use is shared, so **your
  Cloudflare login does not go there**: use `--device` only on a machine you alone control.
- Agents never run a step from this guide that needs your login, creates a resource or changes a live Worker.

**On Windows (PowerShell 5.1).** The commands are written for a POSIX shell. In Windows PowerShell 5.1:

1. In every new PowerShell window, run `. .\scripts\env.ps1` from the repository root before any `npm` or `npx`
   command. It puts the user-local Node 26 on the `PATH`.
2. `curl` is an alias of `Invoke-WebRequest` in PowerShell 5.1 ([Invoke-WebRequest][ms-invoke-webrequest],
   read 2026-12-08), so `curl -i <url>` does not do what this guide means. Type **`curl.exe`** wherever the guide says
   `curl`. `curl.exe` ships with Windows 10 build 17063 and later ([Tar and Curl Come to Windows][ms-tar-curl],
   read 2026-12-08).
3. Where a command has a different PowerShell form, the guide shows both (step 1.3.2 is the one example). All other
   commands (`git`, `node -e`, `npm`, `npx wrangler`, `cd`) are the same in both shells.

## Contents

- [Where to run these steps](#where-to-run-these-steps)
- [1. Private preview on your iPhone](#1-private-preview-on-your-iphone)
- [2. Before the real deploy](#2-before-the-real-deploy)
- [3. First deploy](#3-first-deploy)
- [4. Smoke test and security checks](#4-smoke-test-and-security-checks)
- [5. The daily job](#5-the-daily-job)
- [6. Backups and restore](#6-backups-and-restore)
- [7. Free-plan limits that matter](#7-free-plan-limits-that-matter)
- [8. Updates, rollback, closing sign-up](#8-updates-rollback-and-closing-sign-up)
- [9. Real-iPhone check on the live origin](#9-real-iphone-check-on-the-live-origin)

## 1. Private preview on your iPhone

You decided on 2026-12-08 to test on your iPhone through a private link on `workers.dev` before the real deploy.
The preview is a second Worker called `castiron-preview` with its own D1 database, `castiron-preview`. Its accounts
and data never touch the permanent origin, and you can delete all of it afterwards (section 1.6).

### 1.1 What you must decide first

| Decision | Why it needs your OK |
|---|---|
| Log in to Cloudflare with Wrangler | `npx wrangler login` opens a browser and you sign in yourself. |
| Create the Worker and the database | They live in your account and count toward the free-plan limits (section 7). |
| Turn on Cloudflare Access | Zero Trust onboarding asks for **payment details even on the Free plan**; the Free plan is not charged ([Cloudflare setup guide][cf-cloudflare-one-setup], read 2026-12-08). Skip this and use section 1.4 instead if you do not want to enter a card. |
| Use the real food data | The full data build downloads about 485 MB and needs several GB of disk (section 2.2). |

If any of these is a no, stop and tell the coordinator.

### 1.2 What keeps the link private, and what does not

| Measure | Keeps the link private? |
|---|---|
| **Cloudflare Access policy on the Worker** (section 1.3) | **Yes.** Cloudflare checks every request before your Worker runs. Anyone who is not on the policy sees a sign-in page. This is the only measure that makes the link private. |
| A hard-to-guess or unlisted Worker name | **No.** The name `castiron-preview` is short and guessable. A URL also leaks through browser history, screenshots, chat previews and referrers. Treat it as public. |
| Not telling anyone | **No**, for the same reason. |
| Closed sign-up (`ALLOW_SIGNUP=false`) or a low `MAX_USERS` | **Partly.** Strangers cannot create accounts or read yours, but they can still load the app and its public data files and call `/api/health`. |
| End-to-end encryption of your records (ARCH §10) | **Partly.** A visitor cannot read your training or food entries even without Access. They can still see the app and send requests, within the limits and lockouts of the server. |
| The Worker's secrets (`PEPPER`, `WRAP_KEY`) | Not a gate. They protect stored data if the database leaks (ARCH §15). |

What Access does **not** cover: anything you add later. Protecting one Worker covers its routes, custom domains,
`workers.dev` hostname and previews ([Cloudflare Access for Workers][cf-workers-configuration-cloudflare-access],
read 2026-12-08), but a second Worker needs its own policy. Also, `workers.dev` runs Browser Integrity Check on every
request and you cannot turn it off ([workers.dev][cf-workers-configuration-routing-workers-dev],
read 2026-12-08): scripts with a bare library User-Agent are blocked with error 1010 before the Worker runs, so use
`curl` or a browser for the checks below.

> [!IMPORTANT]
> The preview Worker is public from its first deploy until the Access check in step 1.3.4 passes. Sign-up is closed
> during that time (`ALLOW_SIGNUP` is `"false"` in the first deploy), so nobody can register. Do not open it, and do
> not create an account, before that check passes.

### 1.3 Steps

Run every command from the repository root unless it says `apps/server`, on your own computer (see "Where to run
these steps" above). You need Node 26.14 or newer (`engines` in `package.json`).

**1.3.1 Get the right code, log in, and build the app with the real data.** The preview must run the commit that was
tested, not whatever is on your disk. The coordinator tells you the commit hash: it is the newest commit of the branch
`Kav1n/feat-fitness-nutrition-app` that passed the full batch tests. Start from a clean working copy (`git status`
shows nothing to commit), then:

```sh
git fetch origin
git checkout <commit>
git rev-parse --short HEAD
npm ci
```

`git rev-parse --short HEAD` must print the first characters of the hash you were given. Git says you are on a
"detached HEAD", which is expected. Then log in and build:

```sh
npx wrangler login
npx wrangler whoami
npm run data:build
npm run build
npm run data:check-dist
```

`wrangler login` is the only step where you type your Cloudflare credentials. `data:check-dist` must print its
success line; it fails by design on the small fixture data that development uses (section 2.2 shows both outputs).
Leave the preview on the real data: the barcode scanner and the food search need it.

**1.3.2 Find your `workers.dev` subdomain, then make a preview config that is not in git.** The config needs
`<account>`, the subdomain of your `workers.dev` addresses, so look it up first: in the Cloudflare dashboard open
**Workers & Pages** and read **Your subdomain**. If your account has none yet, register one there now; the name you
pick becomes `<account>` everywhere in this guide and cannot be guessed from it.

Wrangler reads one config file per deploy, and the committed
[`apps/server/wrangler.jsonc`](../apps/server/wrangler.jsonc) names the real Worker `castiron` and the real database
`castiron`. Do not edit it for the preview. Copy it to `apps/server/wrangler.preview.jsonc` instead and change these
values in the copy:

| Key in the copy | Committed value | Preview value |
|---|---|---|
| `name` | `castiron` | `castiron-preview` |
| `d1_databases[0].database_name` | `castiron` | `castiron-preview` |
| `d1_databases[0].database_id` | an all-zero placeholder | the id printed by step 1.3.3 |
| `vars.ORIGIN` (add it) | not set | `https://castiron-preview.<account>.workers.dev` |
| `vars.MAX_USERS` | `"500"` | `"3"` |
| `vars.ALLOW_SIGNUP` | `"true"` | `"false"` for the first deploy; step 1.3.4 sets it to `"true"` after the Access check |
| `workers_dev` and `preview_urls` (add both at the top level) | not set | `true` and `false` |

`ORIGIN` must be exactly the origin the browser uses: the Worker refuses to start without it, and it rejects every
write request whose `Origin` header differs (`apps/server/src/config.ts`, `pipeline.ts`).
`"preview_urls": false` turns off the extra Version and Preview URLs that Cloudflare would otherwise create for this
Worker, so the one `workers.dev` hostname is the only door
([Wrangler configuration][cf-workers-wrangler-configuration], read 2026-12-08).
All other values (assets, migrations folder, daily job) stay as committed. Paths in the copy are relative to
`apps/server`, so keep the file in that folder.

The repository's `.gitignore` already lists the copy, so it stays out of every commit. Check that your checkout
has the line (the command is the same on Windows PowerShell):

```sh
git check-ignore -v apps/server/wrangler.preview.jsonc
```

It prints the `.gitignore` line that matches, for example `.gitignore:48:apps/server/wrangler.preview.jsonc`. If it
prints nothing, your checkout is older than that line: write one line to the repository's local exclude file instead
(it works in a worktree too), and run the check again:

```sh
echo apps/server/wrangler.preview.jsonc >> "$(git rev-parse --git-path info/exclude)"
```

On Windows PowerShell: `Add-Content (git rev-parse --git-path info/exclude) apps/server/wrangler.preview.jsonc`.

The file holds no secret (a D1 id is an identifier, not a credential), but it is yours and not part of the repository.

**1.3.3 Create the database and apply the schema.** From `apps/server`:

```sh
cd apps/server
npx wrangler d1 create castiron-preview --no-update-config
npx wrangler d1 migrations apply castiron-preview --remote -c wrangler.preview.jsonc
```

Copy the `database_id` that the first command prints into `wrangler.preview.jsonc`, then run the second command.
`--no-update-config` stops Wrangler from editing a config file for you. Wrangler lists the migrations and asks you to
confirm before it applies them. Both commands act on your real Cloudflare account: `d1 create` always creates the
database on Cloudflare, and `d1 migrations apply` does so because of `--remote`.

**1.3.4 Secrets, deploy and protect.** Make two secrets. Each is 32 random bytes as unpadded base64url
(43 characters). Run this twice and keep both values, with an offline copy (a password manager is fine):

```sh
node -e "console.log(crypto.randomBytes(32).toString('base64url'))"
```

Then, still in `apps/server`:

```sh
npx wrangler secret put PEPPER -c wrangler.preview.jsonc
npx wrangler secret put WRAP_KEY -c wrangler.preview.jsonc
npx wrangler deploy -c wrangler.preview.jsonc
```

This first deploy goes out with `"ALLOW_SIGNUP": "false"` (step 1.3.2), so the Worker answers every sign-up with
`signup_closed`. Between the deploy and the end of the Access check the link is public, and with `MAX_USERS` at 3 a
stranger could otherwise register three accounts, fill the preview and leave you no place. Closed sign-up removes
that risk, and the second deploy below opens it once only you can reach the link.

Paste one value at each prompt (the input is hidden). If Wrangler says there is no Worker of that name yet and asks
"Do you want to create a new Worker with that name and add secrets to it?", answer yes: it uploads an empty draft
Worker to hold the secrets, and the deploy that follows replaces it with the real code. (Checked in the Wrangler
4.171.0 source; not run, because it needs a login.) The deploy prints the URL
`https://castiron-preview.<account>.workers.dev`; check that `<account>` is the one you put in `vars.ORIGIN`.

Now turn on Access **before anything else**:

1. In the Cloudflare dashboard open **Zero Trust** and finish the onboarding if you have never used it. This is the
   step that asks for payment details; the Free plan is not charged.
2. Open **Workers & Pages**, select `castiron-preview`, open the **Access** tab and choose
   **Protect this Worker behind Access**.
3. Choose **All traffic** (not "Previews only"), pick **Cloudflare account** as the authentication policy, so only
   members of your account can sign in, and apply it. Raise the session duration if the dashboard offers it, so you
   are not asked to sign in again every day.
4. **Check it.** In a terminal, `curl -i https://castiron-preview.<account>.workers.dev/api/health` (in PowerShell
   `curl.exe -i ...`) must **not** return the health JSON (`{"ok":true,...}`). It should answer with a redirect or an
   error page from Cloudflare Access instead. If you get the JSON, Access is not on: do not go on, fix it first.
5. **Open sign-up.** Only now change `"ALLOW_SIGNUP"` to `"true"` in `apps/server/wrangler.preview.jsonc` and deploy
   the same build again:

   ```sh
   npx wrangler deploy -c wrangler.preview.jsonc
   ```

   The Access policy stays in place; the deploy changes only the Worker's variables.

Steps and screens follow Cloudflare's guide
([Cloudflare Access for Workers][cf-workers-configuration-cloudflare-access], read 2026-12-08); the dashboard labels
may change.

**1.3.5 Try it on the iPhone.**

1. Open `https://castiron-preview.<account>.workers.dev` in **Safari** on the iPhone and sign in to Cloudflare Access
   with your Cloudflare account. Do this in Safari first, then add the app to the Home Screen.
2. After the sign-in, open `/api/health` once. It must show `{"ok":true,...}`.
3. Create an account in the app. Write down the recovery key it shows: with `WRAP_KEY` lost or the passphrase
   forgotten, nothing can recover an account.
4. Add the app to the Home Screen (Share, Add to Home Screen) and open it from the icon.
5. Run through what only a real phone can show (KNOWN_ISSUES K5): the passphrase step takes under 1.5 s (ARCH §19),
   the barcode scanner focuses, the screen stays awake during a workout, safe areas look right in the Home Screen
   app, and the share card and "Ask your AI" share sheet work. Then sign in on a second browser and check that the
   data syncs.

**Security checks.** Then run the checks that section 4 marks **Preview** or **Preview (browser)**: the smoke test
(4.1), the K12 facts (4.2) and 4.3.1, 4.3.2 (browser for `manifest.json`), 4.3.3 (headers only), 4.3.4, 4.3.5 and
4.3.8. Access answers a bare `curl` with its sign-in page, so make them in the browser's developer tools as section 4
explains; the checks marked **Real deploy only** wait for the real deploy.

If a sync or the app stops working after a day or two, the likely cause is that the Access session has expired:
open the URL in Safari, sign in again, and reopen the app. Access answers expired requests with a redirect to
Cloudflare's sign-in page, which a background request cannot follow.

### 1.4 If you choose not to use Access

Skip 1.3.4's Access part only if you accept this: **the link is public.** Then:

- Deploy with `ALLOW_SIGNUP` at `"true"` and `MAX_USERS` at `"1"` (there is no Access to wait for, so this is the one
  case where sign-up must be open from the first deploy), create your account on the iPhone right away, and redeploy
  with `"ALLOW_SIGNUP": "false"` in `vars` so nobody else can sign up. Until you have created the account, a stranger
  who finds the link first can take the one place. A stranger can still load the app
  and its public data files, send requests to `/api/*`, and fill the Worker's free request allowance (section 7).
- Do not store anything in the preview that you would mind seeing leak; your records stay end-to-end encrypted, but
  usernames and device names are plain text on the server (ARCH §15).
- Take it down (section 1.6) as soon as the test is over.

### 1.5 Update the preview

After a code change, check out the commit you are given (step 1.3.1), run `npm ci`, build again and deploy again. The
database and the secrets stay as they are, and `ALLOW_SIGNUP` stays `"true"` in your copy of the config:

```sh
npm run build
npm run data:check-dist
cd apps/server
npx wrangler deploy -c wrangler.preview.jsonc
```

A new schema migration needs `npx wrangler d1 migrations apply castiron-preview --remote -c wrangler.preview.jsonc`
first.

Section 1.9 replaces these steps with a `git push`.

### 1.6 Take the preview down

Do these when the test is over, in this order. Each command asks you to confirm.

```sh
cd apps/server
npx wrangler delete -c wrangler.preview.jsonc
npx wrangler d1 delete castiron-preview
```

1. `wrangler delete` removes the Worker `castiron-preview`, its `workers.dev` URL and its daily job
   ([wrangler delete][cf-workers-wrangler-commands-workers], read 2026-12-08).
2. `wrangler d1 delete` removes the database and every account in it for good
   ([d1 delete][cf-workers-wrangler-commands-d1], read 2026-12-08). Do not count on Time
   Travel to bring a deleted database back, so export first
   (`npx wrangler d1 export castiron-preview --remote --output preview.sql -c wrangler.preview.jsonc`) if you want a
   copy.
3. In **Zero Trust**, **Access**, **Applications**, delete the Access application for the Worker, if you want a clean
   account.
4. Remove the Home Screen icon and delete `apps/server/wrangler.preview.jsonc`.

To pause instead of delete, set `"workers_dev": false` in the preview config and run `npx wrangler deploy -c
wrangler.preview.jsonc` again: the link stops answering and the data stays. Disabling `workers.dev` only in the
dashboard is undone by the next `wrangler deploy` unless the config says `false` too
([workers.dev][cf-workers-configuration-routing-workers-dev], read 2026-12-08).

### 1.7 Why a second Worker and not Cloudflare's Previews feature

Cloudflare's newer Previews feature (`wrangler preview`, Wrangler 4.135 or later) keeps previews under the same
Worker. It needs a `previews` block in the committed config to get its own database, and its routes and cron
triggers still target production ([Previews][cf-workers-previews], read 2026-12-08).
A separate Worker and database keep the test data away from the permanent origin without touching committed files.

### 1.8 What carries over to the real deploy

Nothing from the account side does. Storage, passkeys and push subscriptions are bound to the origin (ADR-0001
item 7), and the preview origin is `https://castiron-preview.<account>.workers.dev`, not the permanent one. After
the real deploy you create a new account on the permanent origin; the preview's database is separate and goes away
with section 1.6. Only the code, the build and the lessons carry over.

### 1.9 Let the preview update itself from GitHub

After this one setup, a push to the GitHub branch `preview` makes Cloudflare build the app with the full food data and
deploy it to `castiron-preview` (Cloudflare **Workers Builds**). Section 1.5 then becomes one `git push`. It is for the
preview only, on the Free plan, and needs no payment.

**What you give away by doing this.** The token Cloudflare creates for the build can edit every Worker in your account,
including the live one later, and the build runs whatever the pushed commit and its npm packages say
([Configuration, API token][cf-builds-configuration], read 2026-12-25). So anyone who can push to `preview` can act on
your account's Workers. Keep the repository's write access to yourself.

**Nobody has tried the dashboard steps.** No agent has a Cloudflare login. Steps marked **(not tried)** follow
Cloudflare's documentation as read on 2026-12-25; labels on screen may differ. The two build commands were run here
without a login, up to a `wrangler deploy --dry-run`.

Before you start: section 1.3 is done, and your own `apps\server\wrangler.preview.jsonc` is on your computer. Run the
commands in PowerShell from the repository root.

1. **Check that Access is on. (not tried)** Dashboard: **Workers & Pages** → `castiron-preview` → **Access** tab: the
   Worker is protected for **All traffic**. Then `curl.exe -i https://castiron-preview.<account>.workers.dev/api/health`
   must **not** print `{"ok":true`. If it does, fix that first (step 1.3.4).
2. **Note your values.** Print your file with `Get-Content apps\server\wrangler.preview.jsonc` and write down:

   | Build variable (step 6) | Copy from your file |
   |---|---|
   | `PREVIEW_D1_DATABASE_ID` | `d1_databases[0].database_id` |
   | `PREVIEW_ORIGIN` | `vars.ORIGIN` |
   | `PREVIEW_MAX_USERS` | `vars.MAX_USERS` |
   | `PREVIEW_ALLOW_SIGNUP` | `vars.ALLOW_SIGNUP` |
   | `PREVIEW_WORKERS_DEV` | `workers_dev` |
   | `PREVIEW_PREVIEW_URLS` | `preview_urls` |

   Type the values without quotes. The seventh, `PREVIEW_MIGRATION`, is the file name of the newest migration you have
   applied to the preview database (`0001_init.sql` if you only ever ran step 1.3.3). If your file differs from step
   1.3.2 in any other key, stop and tell the coordinator: the build would not carry that change.
3. **Create the branch.** The coordinator gives you a commit that includes this section. Put `preview` one commit
   behind it, so that step 8 has something to push:
   `git fetch origin` then `git push origin <commit>~1:refs/heads/preview`
4. **Connect the repository. (not tried)** **Workers & Pages** → `castiron-preview` → **Settings** → **Builds** →
   **Connect**. Authorize the **Cloudflare Workers and Pages** GitHub app and give it **Only select repositories** →
   this one. Connect from `castiron-preview` only, never from `castiron`. Cloudflare's page says a push starts a build; if
   one starts anyway before step 6 is saved, it fails, which is harmless: carry on.
5. **Build settings. (not tried)**

   | Field | Value |
   |---|---|
   | **Git branch** | `preview` |
   | **Build command** | `npm run preview:build` |
   | **Deploy command** | `npm run preview:deploy` |
   | **Root directory** | leave empty (the repository root) |
   | **API token** | **Create new token** |

   Never leave the deploy command at `npx wrangler deploy`. If Cloudflare offers to open a pull request that
   "configures" the project, do not merge it.
6. **Build variables. (not tried)** **Settings** → **Build** → **Build variables and secrets**: add the seven names of
   step 2 with their values, then **Save**. Do **not** add `PEPPER` or `WRAP_KEY` here or anywhere else: they are
   already on the Worker, and a deploy keeps them
   ([Wrangler configuration, source of truth][cf-workers-wrangler-configuration], read 2026-12-25: "Wrangler will not
   delete your secrets … unless you run `wrangler secret delete <key>`").
7. **Only one branch may build. (not tried)** **Settings** → **Build** → **Branch control**: the branch is `preview`,
   and **Enable Preview Builds** (builds for other branches) is **unchecked**.
8. **Start the first build.** `git push origin <commit>:preview`
9. **Watch it. (not tried)** **Deployments** → **View build history**. A good build prints
   `[preview-config] wrote …`, then `[data:check-dist] OK: source=full …` (twice: once in each command), then
   Wrangler's upload and the URL. It has 20 minutes in all
   ([Limits & pricing][cf-builds-limits], read 2026-12-25). Expect most of that to be the food data, which is
   downloaded again on every build (about 485 MB). On 2 CPUs of the build server the install, data and build took about
   8½ minutes (2026-12-25); Cloudflare's machines may be slower. If it ends with `Build was timed out`, tell the
   coordinator.
10. **Check the result. (not tried)** Repeat step 1: the health JSON must still be hidden. Under **Settings** →
    **Domains & Routes**, **Version URLs** is disabled. Then open the app on the iPhone and sign in: your
    account and data are still there.
11. **From now on**, to update the preview: `git fetch origin` then `git push origin <commit>:preview`. A failed build
    changes nothing on Cloudflare; the last good version keeps running.

**When the build stops.** `[preview-config]` names the variable that is missing or wrong. For **new database
migration(s)**, apply them yourself before anything is deployed: check out that commit, then in `apps\server` run
`npx wrangler d1 migrations apply castiron-preview --remote -c wrangler.preview.jsonc` (your hand-made file, after
`npx wrangler login`), set `PREVIEW_MIGRATION` to the name in the message, and retry the build (**View build history**
→ the build → **Retry build**). Nothing checks that you really applied it. A download error or `SHA-256 mismatch` is the
food data source; retry later.

**Who can start a build.** A push to `preview` in this repository, and **Retry build** by a member of your Cloudflare
account. A fork or a pull request from a fork does not push to your `preview` branch; Cloudflare's pages do not say
anything more about forks, so that part is an inference. Never merge a stranger's change into `preview` unread.

**What other people can see.** Build logs are in your Cloudflare dashboard, kept 90 days. They show the Worker's name,
the database id, the origin and your variables' non-secret values: none of these is a credential. On the public GitHub
repository, the commit gets a check mark with the build's id and the Worker's name
([GitHub integration][cf-builds-github], read 2026-12-25), and a commit that is on a pull request also gets a comment.

**Going back.** **Workers & Pages** → `castiron-preview` → **Deployments** → the three dots on the earlier version →
**Rollback** **(not tried)**, or `npx wrangler rollback -c wrangler.preview.jsonc` in `apps\server`. The next push to
`preview` replaces it again. A rollback does not undo a database migration ([Rollbacks][cf-workers-versions-and-deployments-rollbacks],
read 2026-12-25).

**To stop it. (not tried)** **Settings** → **Builds** → **Disconnect**. Do this **before** you take the preview down
(section 1.6). A Worker that is deleted and created again is new, and may not have the Access rule: check step 1 again.

The live app is not covered. The same method could serve it later (a `release` branch connected to `castiron`), but it
needs its own decision: branch protection first, because a push would then reach real users.

## 2. Before the real deploy

### 2.1 Confirm the permanent origin

The production origin is **permanent**: `https://castiron.<account>.workers.dev`, unless you already own a domain you
prefer (ADR-0001 item 7, PRD §13). Browser storage, passkeys and push subscriptions are bound to the origin, so
it is fixed **before any real user data is stored** and never changes afterwards. Two things follow:

- The Worker name `castiron` becomes part of the address. A name used with `workers.dev` must be 63 characters or
  fewer, use only letters, digits and dashes, and not start or end with a dash
  ([workers.dev][cf-workers-configuration-routing-workers-dev], read 2026-12-08).
- Your `<account>` subdomain is chosen once in the Cloudflare dashboard (**Workers & Pages**, **Your subdomain**).
  If you want a different one, change it **now**, before the first real deploy.

Tell the coordinator the final origin before you continue. It goes into `ORIGIN` in step 3.4.

### 2.2 The full data build and the deploy guard

The app ships its food database, exercise catalog and 1,000 barcode shards inside the build. Development uses a
small fixture set; a deploy must use the full data, and `npm run data:check-dist` refuses anything else (the guard
in ARCH §15). From the repository root:

```sh
npm ci
npm run data:build
npm run build
npm run data:check-dist
```

What to expect (measured on a Linux build server, 2026-12-08, on Node 26.14.0):

| Measure | Result |
|---|---|
| Downloads (`tools/data/.cache`) | 463 MiB (about 485 MB): four USDA FoodData Central archives, the exercise list, the password lists |
| Time for `npm run data:build` | 14 min 48 s, with the machine under heavy load from other jobs |
| Memory for `npm run data:build` | Peak 1.58 GB (`Maximum resident set size` 1,577,696 kB) |
| `apps/web/public/data` after the build | 176 MiB in 1,005 files |
| `npm run build` | 12 s, peak 0.7 GB |
| `apps/web/dist` | 181 MiB in 1,316 files, of which 1,005 are data files |
| `node_modules` after `npm ci` | 740 MiB |

Leave about 2 GB of free disk for the data, the build and `node_modules` together, and 2 GB of memory for the data
build. A second `data:build` reuses `tools/data/.cache` and downloads nothing.

The download is checked against the byte count and SHA-256 pinned in `tools/data/sources.json`, and only a file that
matches is kept. The upstream mirror of the large branded-foods file has been seen to serve a different copy of the
same file; the build then deletes the bad copy, downloads again up to 3 times in all, and fails with a message that
names the source and both digests if every copy is wrong. A bad file already in `tools/data/.cache` is deleted and
fetched again by the next run, so nothing needs deleting by hand. If the build still stops with `SHA-256 mismatch`,
run it again later.

`data:check-dist` must pass before every deploy. It checks that `apps/web/dist` exists with no leftover staging
folder, that `dist/data/manifest.json` declares `source: "full"` and 1,000 UPC shards, and that every file the
manifest names exists. With the full data it prints:

```text
> node tools/data/src/check-dist.ts
[data:check-dist] OK: source=full, foods=13390, exercises=903, upcShards=1000 (release 2026-10-29)
```

and on the fixture data (a fresh checkout that has only run `npm run build`; exit code 1):

```text
> node tools/data/src/check-dist.ts
[data:check-dist] Deploy check failed: apps/web/dist/data/manifest.json has source="fixtures" (expected "full").
Run "npm run data:build" before building for deploy.
```

The real message prints the absolute path and is on one line.

The sources and their licences are listed in [`DATA_LICENSES.md`](DATA_LICENSES.md). The bundle holds USDA FoodData
Central data (public domain) and no Open Food Facts records; Open Food Facts (ODbL) is only looked up at run time, and
only when the person agrees.

### 2.3 Tools and login

Node 26.14 or newer is required (`engines` in `package.json`). Wrangler is a dependency of `apps/server`
(version 4.171.0 in `package-lock.json`), so use `npx wrangler` from `apps/server`; a global Wrangler is not needed.
`npx wrangler login` signs you in through the browser, and `npx wrangler whoami` shows which account the commands
will act on. Check that it is the account you intend before any command with `--remote`.

## 3. First deploy

Everything in this section runs only after your explicit OK, with your own login. The order follows
[`apps/server/wrangler.jsonc`](../apps/server/wrangler.jsonc); do not skip ahead, the Worker refuses to start without
its secrets and `ORIGIN`.

**3.1 Create the database.** From `apps/server`:

```sh
cd apps/server
npx wrangler d1 create castiron --no-update-config
```

Paste the printed `database_id` into `d1_databases[0].database_id` in `apps/server/wrangler.jsonc`, replacing the
all-zero placeholder. The id is an identifier, not a credential, so it may be committed. `--no-update-config` stops
Wrangler from editing the file itself.

**3.2 Apply the schema.**

```sh
npx wrangler d1 migrations apply castiron --remote
```

It lists the migration (`0001_init.sql`) and asks for confirmation.

**3.3 Set the secrets.** Generate two values, each 32 random bytes as unpadded base64url (43 characters). Run the
command once for each:

```sh
node -e "console.log(crypto.randomBytes(32).toString('base64url'))"
```

```sh
npx wrangler secret put PEPPER
npx wrangler secret put WRAP_KEY
```

Paste one value at each prompt. If Wrangler offers to create the Worker for the secret, answer yes (see step 1.3.4).

> [!CAUTION]
> Keep an **offline copy of both values** (a password manager entry, or a printout in a safe place) before you
> continue. `WRAP_KEY` wraps each account's recovery material: **if it is lost, every account becomes
> unrecoverable** (ARCH §15). Wrangler never shows a secret again after you set it.

**3.4 Set `ORIGIN`.** The Worker refuses to start without it (ARCH §15, as amended by A1x D.3). Add it to `vars` in
`apps/server/wrangler.jsonc`, next to the existing `ENVIRONMENT`, `MAX_USERS` and `ALLOW_SIGNUP`:

```jsonc
"vars": {
  "ENVIRONMENT": "production",
  "ORIGIN": "https://castiron.<account>.workers.dev",
  "MAX_USERS": "500",
  "ALLOW_SIGNUP": "true"
}
```

Write your real subdomain in place of `<account>`. `ORIGIN` is an origin only: scheme and host, no path, no trailing
slash, and `https`. A mistake here is reported in the Worker log by variable name and answered with a generic
500, never by a value.

**3.5 Build with the full data.** From the repository root, as in section 2.2:

```sh
cd ../..
npm run data:build
npm run build
npm run data:check-dist
```

Skip `data:build` only if `apps/web/public/data` already holds the full data; `data:check-dist` still has to pass.

**3.6 Deploy.**

```sh
cd apps/server
npx wrangler deploy
```

Wrangler uploads the Worker, the `apps/web/dist` static files and the daily job, and prints the URL. It must be the
`ORIGIN` you set in step 3.4. To watch the Worker log while you test, run `npx wrangler tail` in a second terminal.

## 4. Smoke test and security checks

Run this section once after the first deploy (section 3), and again, for the checks marked **Preview**, after the
preview deploy (section 1.3). Run the steps in order and stop at the first failure; then look at `npx wrangler tail`.
`<origin>` below is your Worker's address, `https://castiron.<account>.workers.dev` (the preview is
`https://castiron-preview.<account>.workers.dev`). Every `curl` is `curl.exe` in Windows PowerShell 5.1 (see "Where to
run these steps"); the commands below use double quotes so that they read the same in both shells. Long commands
end a line with a backslash; in PowerShell write the command on one line, or end each line but the last with a
backtick instead. Every `npx wrangler` command in this section runs in `apps/server`; for the preview add
`-c wrangler.preview.jsonc` to it (as in step 1.3.4), or it reaches the production Worker `castiron`.

The expected results were checked in two ways: the status codes and header values of the missing-file, API, wrong
`Origin` and rate-limit checks against the local Node entry on the production build, and every value against
the code (see `docs/notes/L1-checklist.md`). Nothing here was run against Cloudflare. The points that only a real
deploy can confirm are the ones marked K12 and the whole of 4.3.

**What also applies to the private preview.** The preview sits behind Cloudflare Access (step 1.3.4), so a `curl` from
a terminal gets the Access sign-in redirect and never reaches the Worker. For the preview, make the header and cookie
checks in the browser instead: sign in through Access, open the browser's developer tools, choose the **Network** tab
and click the request, and read its **Headers**. The checks that need a bare `curl` (the http redirect in 4.3.3, 4.3.6
and 4.3.7) are for the real deploy only. Each check below says **Preview**, **Preview (browser)** or **Real deploy
only**; the first means the check works as written, the second means make it in the browser.

### 4.1 The smoke test

1. **Health.** `curl -i <origin>/api/health` answers `200` with JSON that starts `{"ok":true,"version":"0.1.0",...}`
   and carries `protocol`, `minClientVersion` and `limits`. **Preview (browser)**: after you have signed in through
   Access, open `<origin>/api/health` in the browser.
2. **Sign-up.** Open the origin in a desktop browser, create an account, and write down the recovery key. A wrong
   `ORIGIN` shows up here as a refused request. **Preview.**
3. **Sync between two browsers.** Log a food and a set in the first browser. Sign in to the same account in a second
   browser (a private window of another browser works) and check that both entries arrive, then change one there
   and check that the first browser follows. This sends registration, login, push, pull and conflict handling through
   the real D1. **Preview.**
4. **Revoke a session.** In the first browser open **Account**, **Active sessions & devices**, and press **Revoke** on
   the row of the second browser, then confirm. The second browser must be asked to sign in again on its next sync.
   **Preview.**

### 4.2 The deploy facts that nothing but a real deploy can show (K12)

KNOWN_ISSUES K12 lists what stayed unverified until now. Check each one and write down any difference:

| What | Check | Expected | Applies to |
|---|---|---|---|
| The client address the sign-in limit uses | Enter a wrong passphrase six times within one clock minute on the desktop (stay under ten failed sign-ins in total on that username, so the per-account lockout does not trigger), then sign in from a phone on mobile data | The sixth attempt is answered `429` (the limit is 10 auth requests per clock minute per IPv4 address or IPv6 `/64`, and each sign-in sends a pre-login and a login request); the phone, on another address, signs in | Preview |
| The manifest's cache header | `curl -sI <origin>/data/manifest.json` | `Cache-Control: no-cache` only, with no comma-joined second value | Preview (browser) |
| A missing data file | `curl -si <origin>/data/missing.json` | `404` with `Cache-Control: no-store`, not the app's HTML | Preview (browser) |
| The bare API root and an unknown endpoint | `curl -si <origin>/api` and `curl -si <origin>/api/nope` | `404` with the JSON `{"error":{"code":"not_found","message":"Not found"}}`, not the app's HTML | Preview (browser) |
| `/index.html` | `curl -sI <origin>/index.html` | A `307` redirect to `/` | Preview (browser) |
| The root | `curl -sI <origin>/` | `Cache-Control: no-cache` | Preview (browser) |
| The 1,000 barcode shards | Open `/data/manifest.json`, take the UPC release folder from it, then `curl -sI <origin>/data/upc/<release>/000.json` and `.../999.json` | `200` for both; the deploy itself did not hit the free-plan file limit (section 7) | Preview (browser) |
| Skipped numbered parameters in D1 queries | Use sync (4.1 step 3) and read `npx wrangler tail` (preview: add `-c wrangler.preview.jsonc`) | No SQL errors in the log | Preview |

If a check differs from the expected value, do not open sign-up to others. Tell the coordinator, who records it in
KNOWN_ISSUES.

### 4.3 Security checks (from the Q2 first-deploy checklist)

These are the items of `docs/security/Q2-report.md` section 8 that the steps above and sections 1 to 3 do not already
cover. Items 1 to 3 of that list are steps 3.3, 3.4 and 3.5; their checks come first.

**4.3.1 Secrets and variables (Q2 items 1 and 2). Preview.** After `secret put` (step 3.3, or 1.3.4 for the preview),
list the names Wrangler holds (the preview adds `-c wrangler.preview.jsonc`):

```sh
cd apps/server
npx wrangler secret list
```

Expected: `PEPPER` and `WRAP_KEY`, by name; Wrangler never prints a value. Then open your offline backup and check that
it holds both values, 43 characters each. A value of the wrong size is refused when the Worker starts, and the log
names the variable (`apps/server/src/config.ts:45-56`). Never paste a secret into a chat, a ticket or a shared shell.

Check `vars` in `apps/server/wrangler.jsonc` (the preview: `wrangler.preview.jsonc`). It must read like this, with your
real subdomain, and with the sign-up values you chose (step 3.4; for the preview, step 1.3.4 and the table in 1.3.2):

```jsonc
"vars": {
  "ENVIRONMENT": "production",
  "ORIGIN": "https://castiron.<account>.workers.dev",
  "MAX_USERS": "500",
  "ALLOW_SIGNUP": "true"
}
```

For a personal instance use `"MAX_USERS": "1"` (the first account fills it, and sign-up is closed by itself) or close
sign-up after you have signed up (section 8.3). `ORIGIN` is exactly the address in the browser bar: `https`, no path,
no trailing slash. Then, with the Worker deployed, run the log from `apps/server` in a second terminal:

```sh
npx wrangler tail --search config_invalid
```

(for the preview: `npx wrangler tail --search config_invalid -c wrangler.preview.jsonc`) and request the health
address from another terminal (`curl -i <origin>/api/health`, or the browser on the preview).

Expected: `200` for the health request (the secrets and variables are accepted), and no `config_invalid` line in the
log (a wrong variable would be logged by name, never by value, and the Worker would answer `500`;
`apps/server/src/worker.ts:92-97`).

**4.3.2 Data and schema (Q2 items 3 and 4). Preview (browser) for the manifest; Preview for the migration list.**
Step 3.5 already runs `npm run data:check-dist`, which fails on fixture data and on a missing shard. Check what was
deployed. On the preview, sign in through Access, open `<origin>/data/manifest.json` in the browser and find the
`"source"` line; on the real deploy, use `curl`:

```sh
curl -s <origin>/data/manifest.json | grep "\"source\""
```

In PowerShell: `curl.exe -s <origin>/data/manifest.json | Select-String '"source"'`. Expected (browser or `curl`):
`"source": "full"` (a build with the test data says `"source": "fixtures"`; `tools/data/src/check-dist.ts:76`). The
two shard requests in 4.2 cover the first and the last of the 1,000 files; `data:check-dist` checked all of them
before the deploy. For the database, from `apps/server`:

```sh
npx wrangler d1 migrations list castiron --remote
```

Expected: no migration waiting (the preview: `castiron-preview` with `-c wrangler.preview.jsonc`). The migration
itself is step 3.2. Registration, login, sync and session revocation (4.1) are the test that production D1 accepts the
numbered `?1` ... `?N` parameters; any SQL error in `wrangler tail` is a failure.

**4.3.3 TLS and headers (Q2 item 5). Preview (browser) for the header checks; the redirect is Real deploy only.**
First the redirect, over plain http:

```sh
curl -sI http://castiron.<account>.workers.dev/
```

Expected: `301` or `308` with a `Location` that starts `https://`. This is what Q2 expects of Cloudflare; the exact
code has not been observed. Then read the headers of each of these on the https address, with `curl -sI <origin><path>`
(or the Network tab):

| Path | `Cache-Control` | Notes |
|---|---|---|
| `/` | `no-cache` | |
| `/index.html` | none required | `307`, `Location: /` |
| `/sw.js` | `no-cache` | |
| `/manifest.webmanifest` | `no-cache` | |
| `/assets/<chunk>.js` | `public, max-age=31536000, immutable` | pick a file name from the Network tab |
| `/data/manifest.json` | `no-cache` | one value only (K12) |
| `/data/upc/<release>/000.json` | `public, max-age=31536000, immutable` | |
| `/api/health` | `no-store` | every `/api/*` answer, errors included |
| `/api/nope` | `no-store` | `404` |

Every one of them must also carry these seven headers, with exactly these values. The Content-Security-Policy is one
line; it is wrapped here for reading:

```text
Content-Security-Policy: default-src 'self'; script-src 'self' 'wasm-unsafe-eval'; style-src 'self';
  img-src 'self' data: blob:; media-src 'self' blob:; font-src 'self';
  connect-src 'self' https://world.openfoodfacts.org https://search.openfoodfacts.org; worker-src 'self';
  manifest-src 'self'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self';
  upgrade-insecure-requests
Strict-Transport-Security: max-age=63072000; includeSubDomains
X-Content-Type-Options: nosniff
Referrer-Policy: no-referrer
Cross-Origin-Opener-Policy: same-origin
Cross-Origin-Resource-Policy: same-origin
Permissions-Policy: camera=(self), microphone=(), geolocation=(), payment=(), usb=()
```

The values come from `apps/server/src/security-headers.ts:8-33` and `apps/web/public/_headers:4-11`. A local server on
plain `http://localhost` leaves out `Strict-Transport-Security` and `upgrade-insecure-requests` on purpose
(`security-headers.ts:35-58`); a hosted https address must send both. Header names may come back in lower case.

**4.3.4 Routing edge cases (Q2 item 6). Preview (browser).** These are the rows of the table in 4.2 for
`/data/missing.json`, `/api`, `/api/nope` and `/index.html`. Use that one missing path, `/data/missing.json`: `404` with
`Cache-Control: no-store`, never a `200` with the app's HTML (`apps/server/src/spa.ts:98-103`; the Worker answers every
miss that is not a page navigation, `spa.ts:41-46`).

**4.3.5 Session cookie (Q2 item 7). Preview (browser).** Sign in over https in a desktop browser. In the developer
tools open the **Network** tab, click the `login` request and read the `Set-Cookie` response header, or open the
**Application** tab (Safari: **Storage**), **Cookies**. Expected: a cookie named `__Host-sid` with `HttpOnly`,
`Secure`, `SameSite=Strict` and `Path=/`, and no `Domain` attribute (the Domain column shows the plain host name,
with no leading dot) (`apps/server/src/auth/session.ts:23-28` and `103-117`). Never copy the cookie's value. On the
iPhone it is enough that sign-in works and survives closing and reopening the app; the cookie is `Secure`, so it is
not stored over http.

**4.3.6 A request from another origin (Q2 item 7). Real deploy only.** A state-changing request whose `Origin` is not
yours must be refused. The Worker first demands the two `X-Castiron-` headers (without them it answers `426`, which
proves nothing about this check), then compares `Origin` (`apps/server/src/pipeline.ts:109-121` and `157-169`):

```sh
curl -i -X POST <origin>/api/auth/logout \
  -H "X-Castiron-Protocol: 1" -H "X-Castiron-Client: 0.1.0" -H "Origin: https://evil.example"
```

Expected: `403` with `{"error":{"code":"forbidden","message":"This request is not allowed"}}`.

**4.3.7 Rate limit and what is stored (Q2 item 8). Real deploy only.** The limit is 10 requests per **fixed clock
minute** per IPv4 address or IPv6 `/64`, shared by prelogin, login, register and recovery start
(`apps/server/src/rate-limit.ts:25-26` and `120-132`). The count restarts at every :00, so a run of 11 that straddles
:00 is never refused. Stay away from the app for that minute (its own sign-ins would count). First write a request body
once:

```sh
printf '{"username":"checkuser"}' > prelogin.json
```

In PowerShell: `Set-Content -NoNewline -Encoding ascii prelogin.json '{"username":"checkuser"}'`. Look at the clock and
start the loop **in the first seconds after :00**:

```sh
for i in $(seq 1 11); do
  curl -s -o /dev/null -w "%{http_code} " -X POST <origin>/api/auth/prelogin \
    -H "X-Castiron-Protocol: 1" -H "X-Castiron-Client: 0.1.0" -H "Origin: <origin>" \
    -H "Content-Type: application/json" --data-binary @prelogin.json
done; echo
```

In PowerShell:

```powershell
1..11 | ForEach-Object {
  curl.exe -s -o NUL -w "%{http_code} " -X POST <origin>/api/auth/prelogin `
    -H "X-Castiron-Protocol: 1" -H "X-Castiron-Client: 0.1.0" -H "Origin: <origin>" `
    -H "Content-Type: application/json" --data-binary "@prelogin.json"
}
```

Expected: ten times `200`, then `429`. Send a twelfth request with `curl -i` (same arguments): `429`, a `Retry-After` of
1 to 60 seconds, and `{"error":{"code":"rate_limited","message":"Too many requests"}}`. If the eleventh answer was
`200`, the run straddled :00; wait for the next minute and start again. After the next :00 a request is answered
`200` again. Remove the body file when you are done: `rm prelogin.json` (PowerShell: `Remove-Item prelogin.json`).
Then see what is stored, from `apps/server`:

```sh
npx wrangler d1 execute castiron --remote --command "SELECT * FROM rate_limits ORDER BY window_start DESC LIMIT 3"
```

Expected: a row whose `key` is `ip:` followed by 43 characters of base64url, and whose `count` is the number of
requests you sent in that minute (12 after the twelfth). Only HMACs are stored: no row shows an address or a username.
Rows you may also see start `user:` or `lock:`, likewise followed by an HMAC (`apps/server/src/auth/secrets.ts:65-67`).
The daily job removes old rows (section 5). The first row of the table in 4.2 is the check that each IPv4 address or
IPv6 `/64` is counted alone: if a second device on another network is refused while this loop runs from yours, the
Worker is not seeing `CF-Connecting-IP`; tell the coordinator.

**4.3.8 The daily job. Preview.** Open **Workers & Pages**, the Worker, **Settings**, **Trigger Events**. Expected:
one cron trigger, `17 3 * * *` (UTC; `apps/server/wrangler.jsonc:43-46`). It fires at 03:17 UTC; to see a run, watch
`npx wrangler tail --search daily_job` (preview: add `-c wrangler.preview.jsonc`) around that time: it logs a
`daily_job` line with `tombstonesPurged`, `usersTouched` and `usersRechecked` (`apps/server/src/jobs/daily.ts:89-94`).
More in section 5.

**4.3.9 The real iPhone (Q2 item 9). Preview and Real deploy.** Section 9 lists what to check on the phone, with the
expected result of each. The step-by-step checklist, once it exists, is `docs/qa/iphone-checklist.md`.

## 5. The daily job

`apps/server/wrangler.jsonc` schedules the Worker's `scheduled` handler once a day, `17 3 * * *` (03:17 UTC). It runs
the daily maintenance of ARCH §9.7: it purges deletion records older than 90 days, removes expired sessions, expired
recovery tokens, old sync batches and old rate-limit rows, and rechecks each user's storage. Nothing for you to run.
To see that it fired, open **Workers & Pages**, `castiron`, **Settings**, **Trigger Events**, or watch `npx wrangler
tail` around 03:17 UTC. Free accounts can have 5 cron triggers in total ([Workers limits][cf-workers-platform-limits],
read 2026-12-08).

## 6. Backups and restore

Records in the database are ciphertext, but a backup also holds plaintext usernames, device names, authentication
hashes and wrapped keys (ARCH §15). **Keep every backup file private**, like the secrets. Each user can also export
their own data from the app.

### 6.1 Time Travel (automatic)

D1 keeps a point-in-time history of the database. You do not turn it on. The Free plan restores to any minute in the
last **7 days** (30 days on the Paid plan), and restores and history cost nothing
([Time Travel][cf-d1-reference-time-travel], read 2026-12-08).

```sh
cd apps/server
npx wrangler d1 time-travel info castiron
npx wrangler d1 time-travel info castiron --timestamp "2026-12-08T10:00:00Z"
npx wrangler d1 time-travel restore castiron --timestamp "2026-12-08T10:00:00Z"
```

`info` prints the current bookmark, or the one for a past time. `restore` **overwrites the database in place**,
cancels in-flight queries, asks you to confirm and prints the bookmark to undo it: keep that bookmark, and run
`restore castiron --bookmark <that bookmark>` if you restored too far. Accounts created and data synced after the
restore point are lost from the server; devices push their local copy again the next time they sync.

### 6.2 `wrangler d1 export` (your own copy)

Time Travel only reaches back 7 days. Keep your own dated copies, for example weekly and before every migration:

```sh
cd apps/server
npx wrangler d1 export castiron --remote --output castiron-2026-12-08.sql
```

The file is a SQL script with the schema and every row. Store it away from the repository and treat it like a
secret. A running export blocks other requests to the database, so run it when nobody needs to sync
([Import and export data][cf-d1-import-export], read 2026-12-08). Castiron has no virtual tables, which D1 cannot
export.

To restore from a copy, restore into a **new** database first and check it before you switch anything:

```sh
npx wrangler d1 create castiron-restore --no-update-config
npx wrangler d1 execute castiron-restore --remote --file=castiron-2026-12-08.sql
npx wrangler d1 execute castiron-restore --remote --command "SELECT COUNT(*) AS users FROM users"
```

If the counts look right, point `database_name` and `database_id` in `wrangler.jsonc` at the restored database,
redeploy, and delete the broken one once you are sure. The `PEPPER` and `WRAP_KEY` secrets stay the same: they belong
to the Worker, not to the database.

## 7. Free-plan limits that matter

All values were read from Cloudflare's own pages on **2026-12-08** and can change; check the page before you rely on a
number. Each row says what it means for Castiron.

| Limit (Workers Free) | Value | What it means here |
|---|---|---|
| Worker requests | 100,000 per day, reset at 00:00 UTC; over it, Cloudflare answers error 1027 ([Workers limits][cf-workers-platform-limits]) | Requests for static files (the app, the data bundles, the barcode shards) are free and unlimited ([Workers pricing][cf-workers-platform-pricing]). Only `/api/*` calls and page navigations that miss a file run the Worker. Local-first means the app keeps working when the limit is hit; sync waits. |
| CPU time per request | 10 ms ([Workers limits][cf-workers-platform-limits]) | The server does no password hashing: the 64 MiB Argon2id runs on the device (ARCH §10). Check **Metrics** after the first sign-ups for "Exceeded CPU Time Limits". |
| Static asset files | 20,000 per Worker version; 25 MiB per file ([Workers limits][cf-workers-platform-limits]) | The full build has 1,316 files, 1,000 of them barcode shards (6.6% of the limit). The largest file is 6.5 MiB. |
| D1 database size | 500 MB per database, 5 GB per account ([D1 limits][cf-d1-platform-limits]) | Every account may store up to `QUOTA_BYTES` (50 MiB by default), so 500 users could in theory outgrow 500 MB. For one owner and a few friends this is not close. Lower `MAX_USERS` or `QUOTA_BYTES` before you open sign-up wider, and check `npx wrangler d1 info castiron` now and then. |
| D1 rows read | 5 million per day ([D1 pricing][cf-d1-platform-pricing]) | A sync pull reads the rows it returns. Far above one person's use. |
| D1 rows written | 100,000 per day ([D1 pricing][cf-d1-platform-pricing]) | Every pushed record writes one row plus its index entries. Reaching the limit makes D1 return errors until 00:00 UTC; the app queues changes and retries. |
| D1 queries per Worker request | 50 ([D1 limits][cf-d1-platform-limits]) | Sync batches stay under it (B3). |
| Databases per account | 10 ([D1 pricing][cf-d1-platform-pricing]) | One for the app, one for the preview while it exists. |
| Cron triggers per account | 5 ([Workers limits][cf-workers-platform-limits]) | One for Castiron, one for the preview while it exists. |
| Time Travel | 7 days ([D1 limits][cf-d1-platform-limits]) | Section 6.1. |

Cloudflare's Free plan also treats a `workers.dev` site as a hobby site, not a business-critical one
([workers.dev][cf-workers-configuration-routing-workers-dev]). If Castiron grows past a few people, move it to a
domain you own and the Paid plan; that changes the origin, so it is a decision for before real data exists
(section 2.1).

## 8. Updates, rollback and closing sign-up

### 8.1 Update

1. `git pull`, then `npm ci` in the repository root.
2. Take a copy first if the release has a migration: `npx wrangler d1 export castiron --remote --output
   castiron-<date>.sql` from `apps/server`.
3. If the release has a new migration (a new file under `apps/server/migrations`), apply it **before** deploying the
   code: `npx wrangler d1 migrations apply castiron --remote`.
4. From the root: `npm run data:build` only when the data sources or the data pipeline changed, then `npm run build`
   and `npm run data:check-dist`. Never skip `data:check-dist`: `npm run build` builds fixture data when the full data
   is missing, and the check is what stops that from reaching users.
5. From `apps/server`: `npx wrangler deploy`. Installed apps pick up the new version through their service worker;
   a person in the middle of a workout is never reloaded.

`MIN_CLIENT_VERSION` in `vars` is a floor for the client version that the server accepts. Leave it alone on ordinary
releases. Raise it only on a breaking protocol or schema change: any client older than the floor then gets a
"please update" answer from `/api/*` until it has updated. It can only be raised, never set below the version built
into the server (ARCH §9.8).

### 8.2 Roll back

```sh
cd apps/server
npx wrangler deployments list
npx wrangler rollback
```

`rollback` without a version id picks the previous stable version by itself, asks for an optional message and a
confirmation, and makes it the active deployment at once. To go back further, pass a version id from `npx wrangler
versions list` (the 10 most recent versions) or from the dashboard: `npx wrangler rollback <version-id>`. `deployments
list` shows only the 10 most recent deployments. Rolling back does **not** undo database changes: if a release applied
a migration, an older Worker meets the newer schema, and Cloudflare warns that errors are possible when the data
structure changed ([Rollbacks][cf-workers-versions-and-deployments-rollbacks], read 2026-12-08). In that case restore
the database with Time Travel (section 6.1) to a point before the migration, or fix forward. Pages already open in a
browser can still ask for the newer version's files for a short time.

### 8.3 Closing sign-up and the user cap

New accounts are refused with `signup_closed` when `ALLOW_SIGNUP` is `false` or the number of accounts has reached
`MAX_USERS`. Existing accounts keep working. To close sign-up after you and your testers have signed up, set it in
`vars` in `apps/server/wrangler.jsonc` and deploy:

```jsonc
"ALLOW_SIGNUP": "false"
```

Lower `MAX_USERS` the same way to cap the number of accounts without closing sign-up (`0` allows none). Change the
values in the file, not in the dashboard: a deploy replaces dashboard-set variables with the ones in the file unless
`keep_vars` is set ([Wrangler configuration][cf-workers-wrangler-configuration], read 2026-12-08).

## 9. Real-iPhone check on the live origin

Once the smoke test passes, repeat on the permanent origin the iPhone checks of section 1.3.5, in Safari and from the
Home Screen icon, and add these (Q2 item 9; the K numbers are in KNOWN_ISSUES). The full checklist, with a line for
each item of K5, will be `docs/qa/iphone-checklist.md` once it exists; until then this list is the one to follow.

| Check | How | Expected |
|---|---|---|
| Key derivation speed and memory (K5) | Open `/diagnostics` and press **Measure key derivation** | Argon2id with 64 MiB and t=3 (`packages/core/src/sync/protocol.ts:182`) finishes in under 1.5 s and the page stays open: no reload, no memory error |
| Sync on leaving the app (K5) | Log a set, press Home at once, then open the same account in a second browser | The set arrives there (the app pushes when the page is hidden) |
| Progress photos survive a restart (K30) | In the Home Screen app add two photos, compare them, delete one and undo, close the app and reopen it | Both photos are still there |
| Camera barcode scan (K5) | Scan a packaged food in the Home Screen app | The camera focuses and the food is found |
| The "Ask your AI" share sheet (K5, ADR-0008) | Photograph a meal and share it through Ask your AI (Add Food, **Quick** tab, **Ask AI**) | The share sheet opens, and the shared image has no location or camera data |
| Open Food Facts from Safari (K4) | Search for a food that only Open Food Facts has | Results appear; no network error |

Tell the coordinator what failed, if anything: the barcode scanner focus, the screen staying awake, the passphrase
step's timing and the share sheet cannot be tested anywhere else.

[cf-workers-wrangler-commands-general]: https://developers.cloudflare.com/workers/wrangler/commands/general/
[ms-invoke-webrequest]: https://learn.microsoft.com/en-us/powershell/module/microsoft.powershell.utility/invoke-webrequest?view=powershell-5.1
[ms-tar-curl]: https://devblogs.microsoft.com/commandline/tar-and-curl-come-to-windows/
[cf-cloudflare-one-setup]: https://developers.cloudflare.com/cloudflare-one/setup/
[cf-workers-configuration-cloudflare-access]: https://developers.cloudflare.com/workers/configuration/cloudflare-access/
[cf-workers-configuration-routing-workers-dev]: https://developers.cloudflare.com/workers/configuration/routing/workers-dev/
[cf-workers-wrangler-configuration]: https://developers.cloudflare.com/workers/wrangler/configuration/
[cf-workers-wrangler-commands-workers]: https://developers.cloudflare.com/workers/wrangler/commands/workers/
[cf-workers-wrangler-commands-d1]: https://developers.cloudflare.com/workers/wrangler/commands/d1/
[cf-workers-previews]: https://developers.cloudflare.com/workers/previews/
[cf-workers-platform-limits]: https://developers.cloudflare.com/workers/platform/limits/
[cf-workers-platform-pricing]: https://developers.cloudflare.com/workers/platform/pricing/
[cf-d1-platform-limits]: https://developers.cloudflare.com/d1/platform/limits/
[cf-d1-platform-pricing]: https://developers.cloudflare.com/d1/platform/pricing/
[cf-d1-reference-time-travel]: https://developers.cloudflare.com/d1/reference/time-travel/
[cf-d1-import-export]: https://developers.cloudflare.com/d1/best-practices/import-export-data/
[cf-workers-versions-and-deployments-rollbacks]: https://developers.cloudflare.com/workers/versions-and-deployments/rollbacks/
[cf-builds-configuration]: https://developers.cloudflare.com/workers/ci-cd/builds/configuration/
[cf-builds-limits]: https://developers.cloudflare.com/workers/ci-cd/builds/limits-and-pricing/
[cf-builds-github]: https://developers.cloudflare.com/workers/ci-cd/builds/git-integration/github-integration/
