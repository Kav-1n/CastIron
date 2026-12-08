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
- [4. Smoke test](#4-smoke-test)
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

## 4. Smoke test

Every `curl` below is `curl.exe` in Windows PowerShell 5.1 (see "Where to run these steps").

Run these in order. Stop at the first failure and look at `npx wrangler tail`.

The expected results below were checked against a local Worker (`wrangler dev --local`) with the production build, not
against a deployed one; the points in item 4 are the ones only a real deploy can confirm.

1. **Health.** `curl -i https://castiron.<account>.workers.dev/api/health` answers `200` with JSON that starts
   `{"ok":true,"version":"0.1.0",...}` and carries `protocol`, `minClientVersion` and `limits`.
2. **Sign-up.** Open the origin in a desktop browser, create an account, and write down the recovery key. A wrong
   `ORIGIN` shows up here as a refused request.
3. **Sync between two browsers.** Log a food and a set in the first browser. Sign in to the same account in a second
   browser (a private window of another browser works) and check that both entries arrive, then change one there
   and check that the first browser follows.
4. **The deploy facts that nothing but a real deploy can show (K12).** KNOWN_ISSUES K12 lists what stayed unverified
   until now. Check each one and write down any difference:

| What | Check | Expected |
|---|---|---|
| The client address the sign-in limit uses | Enter a wrong passphrase six times within one clock minute on the desktop (stay under ten failed sign-ins in total on that username, so the per-account lockout does not trigger), then sign in from a phone on mobile data | The sixth attempt is answered `429` (the limit is 10 auth requests per clock minute per address, and each sign-in sends a pre-login and a login request); the phone, on another address, signs in |
| The manifest's cache header | `curl -sI https://castiron.<account>.workers.dev/data/manifest.json` | `Cache-Control: no-cache` only, with no comma-joined second value |
| A missing data file | `curl -si https://castiron.<account>.workers.dev/data/missing.json` | `404`, not the app's HTML |
| The bare API root | `curl -si https://castiron.<account>.workers.dev/api` and `/api/nothing` | `404` JSON, not the app's HTML |
| `/index.html` | `curl -sI https://castiron.<account>.workers.dev/index.html` | A `307` redirect to `/` |
| The root | `curl -sI https://castiron.<account>.workers.dev/` | `Cache-Control: no-cache` |
| The 1,000 barcode shards | Open `/data/manifest.json`, take the UPC release folder from it, then `curl -sI .../data/upc/<release>/000.json` and `.../999.json` | `200` for both; the deploy itself did not hit the free-plan file limit (section 7) |
| Skipped numbered parameters in D1 queries | Use sync (step 3) and read `npx wrangler tail` | No SQL errors in the log |

If a check differs from the expected value, do not open sign-up to others. Tell the coordinator, who records it in
KNOWN_ISSUES.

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
Home Screen icon. The full checklist, with a line for each item of KNOWN_ISSUES K5, is `docs/qa/iphone-checklist.md`.
Tell the coordinator what failed, if anything: the barcode scanner focus, the screen staying awake, the
passphrase step's timing and the share sheet cannot be tested anywhere else.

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
