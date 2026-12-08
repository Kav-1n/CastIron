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

## Contents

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
> The preview Worker is public from its first deploy until you finish section 1.3. Do 1.3 straight after the
> deploy, and do not create an account before the Access check in step 1.3.4 passes.

### 1.3 Steps

Run every command from the repository root unless it says `apps/server`. You need Node 26.14 or newer
(`engines` in `package.json`) and `npm ci` done once.

**1.3.1 Log in, and build the app with the real data.**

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

**1.3.2 Make a preview config that is not in git.** Wrangler reads one config file per deploy, and the committed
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
| `workers_dev` and `preview_urls` (add both at the top level) | not set | `true` and `false` |

`ORIGIN` must be exactly the origin the browser uses: the Worker refuses to start without it, and it rejects every
write request whose `Origin` header differs (`apps/server/src/config.ts`, `pipeline.ts`).
`"preview_urls": false` turns off the extra Version and Preview URLs that Cloudflare would otherwise create for this
Worker, so the one `workers.dev` hostname is the only door
([Wrangler configuration][cf-workers-wrangler-configuration], read 2026-12-08).
All other values (assets, migrations folder, daily job) stay as committed. Paths in the copy are relative to
`apps/server`, so keep the file in that folder.

Then keep the copy out of every commit. This writes one line to the repository's local exclude file; it works in a
worktree too:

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

Copy the `database_id` that the first command prints into `wrangler.preview.jsonc`, then run the second command. If
Wrangler asks whether to add the database to a config file, answer no. Wrangler lists the migrations and asks you to
confirm before it applies them. Both commands use `--remote`, so they touch your real Cloudflare account.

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

Paste one value at each prompt (the input is hidden). If Wrangler says the Worker does not exist yet and offers to
create it for the secret, answer yes. The deploy prints the URL
`https://castiron-preview.<account>.workers.dev`. If your account has no `workers.dev` subdomain yet, Wrangler asks
you to register one; the name you pick becomes `<account>` and cannot be guessed from this guide.

Now turn on Access **before anything else**:

1. In the Cloudflare dashboard open **Zero Trust** and finish the onboarding if you have never used it. This is the
   step that asks for payment details; the Free plan is not charged.
2. Open **Workers & Pages**, select `castiron-preview`, open the **Access** tab and choose
   **Protect this Worker behind Access**.
3. Choose **All traffic** (not "Previews only"), pick **Cloudflare account** as the authentication policy, so only
   members of your account can sign in, and apply it. Raise the session duration if the dashboard offers it, so you
   are not asked to sign in again every day.
4. **Check it.** In a terminal, `curl -i https://castiron-preview.<account>.workers.dev/api/health` must **not**
   return the health JSON (`{"ok":true,...}`). It should answer with a redirect or an error page from Cloudflare
   Access instead. If you get the JSON, Access is not on: do not go on, fix it first.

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

- Deploy with `ALLOW_SIGNUP` still `"true"` and `MAX_USERS` at `"1"`, create your account on the iPhone right away,
  and redeploy with `"ALLOW_SIGNUP": "false"` in `vars` so nobody else can sign up. A stranger can still load the app
  and its public data files, send requests to `/api/*`, and fill the Worker's free request allowance (section 7).
- Do not store anything in the preview that you would mind seeing leak; your records stay end-to-end encrypted, but
  usernames and device names are plain text on the server (ARCH §15).
- Take it down (section 1.6) as soon as the test is over.

### 1.5 Update the preview

After a code change, build again and deploy again. The database and the secrets stay as they are:

```sh
npm run build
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
   Travel to bring a deleted database back, so export first (`npx wrangler d1 export castiron-preview --remote --output
   preview.sql`) if you want a copy.
3. In **Zero Trust**, **Access**, **Applications**, delete the Access application for the Worker, if you want a clean
   account.
4. Remove the Home Screen icon and delete `apps/server/wrangler.preview.jsonc`.

To pause instead of delete, set `"workers_dev": false` in the preview config and run `wrangler deploy` again: the
link stops answering and the data stays. Disabling `workers.dev` only in the dashboard is undone by the next
`wrangler deploy` unless the config says `false` too
([workers.dev][cf-workers-configuration-routing-workers-dev], read 2026-12-08).

### 1.7 Why a second Worker and not Cloudflare's Previews feature

Cloudflare's newer Previews feature (`wrangler preview`, Wrangler 4.135 or later) keeps previews under the same
Worker. It needs a `previews` block in the committed config to get its own database, and its routes and cron
triggers still target production ([Previews][cf-workers-previews], read 2026-12-08).
A separate Worker and database keep the test data away from the permanent origin without touching committed files.

[cf-cloudflare-one-setup]: https://developers.cloudflare.com/cloudflare-one/setup/
[cf-workers-configuration-cloudflare-access]: https://developers.cloudflare.com/workers/configuration/cloudflare-access/
[cf-workers-configuration-routing-workers-dev]: https://developers.cloudflare.com/workers/configuration/routing/workers-dev/
[cf-workers-wrangler-configuration]: https://developers.cloudflare.com/workers/wrangler/configuration/
[cf-workers-wrangler-commands-workers]: https://developers.cloudflare.com/workers/wrangler/commands/workers/
[cf-workers-wrangler-commands-d1]: https://developers.cloudflare.com/workers/wrangler/commands/d1/
[cf-workers-previews]: https://developers.cloudflare.com/workers/previews/
