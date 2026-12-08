# Self-hosting Castiron

This guide runs Castiron on one small Linux server: the Node entry of the server (`apps/server/src/node.ts`) behind
Caddy, which fetches and renews the HTTPS certificate on its own. The same server code runs on Cloudflare Workers
(see [deploy-cloudflare.md](deploy-cloudflare.md)); here it uses a SQLite file through `node:sqlite` and serves the
built web app itself, so one process is the whole product.

Castiron is licensed AGPL-3.0-only. If you change the code and let other people use your copy over a network, section
13 of the licence asks you to offer those users the source of your version. Running the unchanged code for yourself or
your friends adds no such duty. The host names below (`fit.example.com`) and addresses (`192.0.2.10`) are examples:
replace them with your own.

No container image is provided. This guide shows a systemd service instead.

## Contents

- [1. What you need](#1-what-you-need)
- [2. Get the code and build it](#2-get-the-code-and-build-it)
- [3. Settings](#3-settings)
- [4. Secrets](#4-secrets)
- [5. Caddy](#5-caddy)
- [6. systemd service](#6-systemd-service)
- [7. Backups and restore](#7-backups-and-restore)
- [8. Updating](#8-updating)
- [9. What was run to check this guide](#9-what-was-run-to-check-this-guide)

## 1. What you need

| Item | Value |
|---|---|
| Operating system | A Linux server with systemd. Other systems work if you replace section 6. |
| Node.js | 26.14 or newer (`engines` in the root `package.json`). Node runs the TypeScript files directly. |
| Caddy | Version 2, installed from your distribution or from the [Caddy install page][caddy-install]. |
| A domain name | One host name (here `fit.example.com`) whose DNS record points at the server. |
| Open ports | 80 and 443 to the world, for Caddy. The Node port is closed to the outside. |
| Download size | About 485 MB of public food and exercise datasets, fetched once (`tools/data/sources.json`). |
| Memory | The full data build peaks at about 1.6 GB. The running server needs far less. |
| Disk | About 2 GB free for the build: 463 MiB of downloads, 176 MiB of generated data, 181 MiB of web app and 740 MiB of `node_modules`. After the build you may delete `tools/data/.cache` (463 MiB). The running server uses the 181 MiB web app, `node_modules` and the database. |

The server holds only encrypted user data plus the account records (section 7 lists what), so a server with one CPU
and 1 GB of memory is enough to run it. Build the data on a machine with 2 GB or more, or add swap while you build.

## 2. Get the code and build it

Get the source of the version you want to run and enter its folder. The rest of this guide calls that folder
`/opt/castiron`. As the user who owns the folder:

```sh
cd /opt/castiron
node --version          # v26.14.0 or newer
npm ci
```

Build the food and exercise data, then the web app, then check the result:

```sh
npm run data:build      # downloads about 485 MB, takes about 15 minutes
npm run build
npm run data:check-dist
```

With the full data the last command prints (measured on 2026-12-08, Linux, Node 26.14.0; the data build took
14 min 48 s with a peak of 1.58 GB of memory, the web app build 12 s):

```text
[data:check-dist] OK: source=full, foods=13390, exercises=903, upcShards=1000 (release 2026-10-29)
```

On a copy that has only the small development fixtures it fails instead, and exits with code 1:

```text
[data:check-dist] Deploy check failed: apps/web/dist/data/manifest.json has source="fixtures" (expected "full").
Run "npm run data:build" before building for deploy.
```

The check is there to stop an empty or fixture-only build from going live: a copy of the repository with only the
small test fixtures fails it on purpose. Do not skip it.

The download is checked against the byte count and SHA-256 pinned in `tools/data/sources.json`, and only a file that
matches is kept. The upstream mirror of the large branded-foods file has been seen to serve a different copy of the
same file; the build then deletes the bad copy, downloads again up to 3 times in all, and fails with a message that
names the source and both digests if every copy is wrong. A bad file already in `tools/data/.cache` is deleted and
fetched again by the next run, so nothing needs deleting by hand. If the build still stops with `SHA-256 mismatch`,
run it again later.

## 3. Settings

The server reads its settings from environment variables. The values you must set are `ORIGIN`, `PEPPER` and
`WRAP_KEY`; everything else has a default. A setting that is wrong stops the server at start-up with a message that
names the setting, never its value.

| Variable | Default | Meaning |
|---|---|---|
| `ORIGIN` | none, required | The public address, `https://fit.example.com`. It must be `https`. Browsers send it as `Origin`; the server rejects writes from any other origin and answers only for this host name. |
| `PEPPER` | none, required | A secret, 32 random bytes in unpadded base64url (43 characters). See section 4. |
| `WRAP_KEY` | none, required | A second secret of the same form. See section 4. |
| `ENVIRONMENT` | `production` | Leave it unset. `development` additionally allows an `http://localhost` origin. |
| `HOST` | `127.0.0.1` | The address the Node server listens on. Keep it on the loopback address behind Caddy. |
| `PORT` | `8787` | The Node server's port. |
| `DB_PATH` | `apps/server/data/castiron.sqlite` | The SQLite file. Use an absolute path. `:memory:` is a throwaway database for tests. |
| `STATIC_DIR` | `apps/web/dist` | The built web app that the server serves. |
| `TRUSTED_PROXIES` | none | Comma-separated exact addresses of proxies in front of the server. Behind Caddy on the same machine: `127.0.0.1,::1`. See below. |
| `BACKUP_DIR` | a `backups` folder next to the database | Where the nightly copies go. Use an absolute path, on another disk if you can. Never the database's own folder. |
| `BACKUP_KEEP` | `7` | How many nightly copies to keep. `0` turns the backups off. |
| `ALLOW_SIGNUP` | `true` | `false` closes registration. Existing accounts keep working. |
| `MAX_USERS` | `500` | Registration closes when this many accounts exist. |
| `QUOTA_BYTES` | `52428800` | Stored data allowed per account, 50 MiB. |
| `SYNC_RATE_PER_MIN` | `120` | Sync requests allowed per account and minute. |
| `MIN_CLIENT_VERSION` | the server's own minimum | Raises, never lowers, the oldest app version the server accepts (section 8). |

`PORT`, `HOST`, `DB_PATH`, `STATIC_DIR`, `TRUSTED_PROXIES`, `BACKUP_DIR` and `BACKUP_KEEP` are read only by the Node
entry. The Worker has no use for them.

**`TRUSTED_PROXIES`.** The server limits sign-in attempts per client IPv4 address or IPv6 `/64`. Without this setting
the client is the address of the socket, which behind Caddy is always `127.0.0.1`: every visitor would share one limit.
With `TRUSTED_PROXIES=127.0.0.1,::1` the server reads the `X-Forwarded-For` header that Caddy sets and takes the first
address that is not a trusted proxy, counting from the right. Entries are exact addresses; ranges (CIDR) are not
accepted. Set it only to proxies you run, because anyone who can reach the Node port directly could otherwise forge
the header.

The older name `TRUST_PROXY` is refused: if it is set, the server does not start.

## 4. Secrets

`PEPPER` and `WRAP_KEY` are made once, by you, and never change afterwards.

- `PEPPER` is mixed into the account password checks, so a stolen database alone cannot be tested against guesses.
- `WRAP_KEY` encrypts the stored copies of each account's wrapped encryption keys at rest.

**If you lose `WRAP_KEY`, every account on the server is unrecoverable**, with the database and its backups intact.
Changing `PEPPER` locks everyone out of sign-in. Keep an offline copy of both values (a password manager, or paper in a
safe place) and never put them in the repository, in a backup folder or in a chat.

Make a value with Node:

```sh
node -e "console.log(crypto.randomBytes(32).toString('base64url'))"
```

It prints 43 characters. Run it twice, once for each secret. Put them in a file that only root can read:

```sh
sudo install -d -m 0755 /etc/castiron
sudo install -m 0600 -o root -g root /dev/null /etc/castiron/castiron.env
sudoedit /etc/castiron/castiron.env
```

with this content, using your own values:

```ini
ORIGIN=https://fit.example.com
PEPPER=<first value>
WRAP_KEY=<second value>
HOST=127.0.0.1
PORT=8787
DB_PATH=/var/lib/castiron/castiron.sqlite
BACKUP_DIR=/var/backups/castiron
BACKUP_KEEP=7
STATIC_DIR=/opt/castiron/apps/web/dist
TRUSTED_PROXIES=127.0.0.1,::1
```

systemd reads this file as root before it starts the service, so the service user itself cannot read the secrets from
the file. systemd takes the lines literally: no `export`, no quotes needed.

## 5. Caddy

Caddy gets a certificate for `fit.example.com` from Let's Encrypt by itself and renews it, as long as the DNS record
points at this server and ports 80 and 443 are reachable ([Automatic HTTPS][caddy-automatic-https]). The whole
configuration, in `/etc/caddy/Caddyfile`:

```caddyfile
fit.example.com {
	reverse_proxy 127.0.0.1:8787
}
```

`reverse_proxy` passes the original `Host` header on and adds `X-Forwarded-For` ([reverse_proxy][caddy-reverse-proxy]),
which is what the server needs. Then check the file and reload:

```sh
caddy validate --config /etc/caddy/Caddyfile
sudo systemctl reload caddy
```

If you put another proxy or a CDN in front of Caddy, three things are needed. Caddy ignores an incoming
`X-Forwarded-For` header from another proxy unless you list that proxy in the `trusted_proxies` option of Caddy's
global `servers` block ([reverse_proxy][caddy-reverse-proxy]). Castiron's `TRUSTED_PROXIES` must then list the exact
addresses of the proxies it sees (ranges are not accepted). The outer proxy must set `X-Forwarded-For` itself rather
than pass the visitor's value on.

## 6. systemd service

Create a user without a login shell, the data folder and the backup folder. The user also needs to read the program
folder `/opt/castiron`; with the usual folder mode 0755 it can:

```sh
sudo useradd --system --user-group --home-dir /var/lib/castiron --shell /usr/sbin/nologin castiron
sudo install -d -m 0700 -o castiron -g castiron /var/lib/castiron /var/backups/castiron
```

`/etc/systemd/system/castiron.service`:

```ini
[Unit]
Description=Castiron server
After=network-online.target
Wants=network-online.target

[Service]
User=castiron
Group=castiron
WorkingDirectory=/opt/castiron/apps/server
EnvironmentFile=/etc/castiron/castiron.env
ExecStart=/usr/bin/env node src/node.ts
Restart=on-failure
RestartSec=5
UMask=0077

NoNewPrivileges=true
PrivateTmp=true
ProtectSystem=strict
ProtectHome=true
ReadWritePaths=/var/lib/castiron /var/backups/castiron

[Install]
WantedBy=multi-user.target
```

`ProtectSystem=strict` makes the whole file system read-only for the service except the two folders in
`ReadWritePaths` ([systemd.exec][systemd-exec]). On Linux and macOS, the server creates `castiron.sqlite` with mode
`0600` (owner read/write only, which SQLite copies onto `-wal` and `-shm`) and tightens any existing database file to
`0600` on start-up regardless of the process umask; keep `UMask=0077` in the systemd unit and the `0700` folder as
defence in depth for directories and logs. When the server user does not own the database file, it starts, logs
`db_mode_unchanged` and leaves the mode as it is, so make the `castiron` user own the data folder and its files.
`Restart=on-failure` starts the server again after a crash but not after a deliberate stop
([systemd.service][systemd-service]). `ProtectHome=true` hides `/home`, so install Node system-wide. If Node lives
under a home folder (nvm, for example), use `ProtectHome=read-only` and the absolute path of the `node` binary in
`ExecStart`. The service runs `node src/node.ts` directly rather than `npm start`, which would also read an
`apps/server/.dev.vars` file; a production server should not have one.

```sh
sudo systemctl daemon-reload
sudo systemctl enable --now castiron
curl -s https://fit.example.com/api/health
```

The server also runs its own daily maintenance job (it purges deletion records older than 90 days, and expired
sessions, recovery tokens, sync batches and rate-limit rows) and its backup job; neither needs cron or a systemd
timer. Both start 60 seconds after the server starts and repeat every 24 hours. The server answers compressed
responses itself, so Caddy needs no `encode` line.

## 7. Backups and restore

### 7.1 What a backup holds

A backup is a full copy of the database file. Your users' food and workout records are in it only as ciphertext, but
the account table is not encrypted: it holds the usernames and device names in plain text, the password hashes
(computed with `PEPPER`) and the wrapped encryption keys (sealed with `WRAP_KEY`). Treat a backup like the database:
keep it readable by the service user and by you only, and do not copy it to a place you do not trust. The backup does
**not** contain `PEPPER` or `WRAP_KEY`. You need both, unchanged, to use a restored database (section 4).

### 7.2 The nightly copy

The database runs in WAL mode. The server copies it once a day with SQLite's `VACUUM INTO`, in a separate thread so
that requests are not held up. The first copy is made 60 seconds after start, and then every 24 hours. Each copy

- is written to a temporary file in `BACKUP_DIR`, checked with `PRAGMA quick_check`, and only then renamed to
  `castiron-YYYYMMDD.sqlite` (the UTC date), so a half-written copy never carries the final name;
- gets mode 0600 inside a folder of mode 0700 (the server creates the folder this way if it does not exist);
- is followed by the removal of the oldest copies, keeping the newest `BACKUP_KEEP` (7). A day's copy that already
  exists is replaced.

Set `BACKUP_KEEP=0` to switch the copies off. The server refuses a `BACKUP_DIR` that is the database's own folder.
The server log tells what happened, with the events `backups_scheduled`, `backup_done`, `backup_failed` and
`backups_off`:

```sh
sudo journalctl -u castiron | grep backup
```

A copy on the same disk does not survive the disk. Copy the folder to another machine as well, once a day. The
folder is mode 0700 and its files are mode 0600, owned by `castiron`, so only root or `castiron` can read them: do not
open them up, and do not log in to the server as root over SSH to fetch them. Let the server push them instead, to a
restricted account on the backup machine that can write into one folder and do nothing else.

On the backup machine (here `backup.example.com`), make the account and the folder:

```sh
sudo useradd --create-home --user-group --shell /bin/sh castiron-backup
sudo install -d -m 0700 -o castiron-backup -g castiron-backup /srv/castiron-backups
```

On the server, make a key that only root can read:

```sh
sudo ssh-keygen -t ed25519 -N '' -C castiron-push -f /etc/castiron/push_key
sudo cat /etc/castiron/push_key.pub
```

On the backup machine, put that public key in `/home/castiron-backup/.ssh/authorized_keys` (folder mode 0700, file mode
0600, owned by `castiron-backup`), as one line: this prefix, a space, and then the whole line of `push_key.pub`:

```text
restrict,command="rrsync -wo -no-del /srv/castiron-backups"
```

`rrsync` comes with rsync (check `command -v rrsync`; on some distributions it is under `/usr/share/doc/rsync/`). With
this line the key can run only rsync, only into `/srv/castiron-backups`, only to write, and cannot delete: a stolen
key cannot read the backups or erase the old ones. On the server, a root job pushes the copies once a day (a
systemd timer does the same as cron). Make the script:

```sh
sudo install -m 0755 /dev/null /usr/local/sbin/castiron-push
sudoedit /usr/local/sbin/castiron-push
```

with this content:

```sh
#!/bin/sh
exec rsync -a --include='castiron-*.sqlite' --exclude='*' \
  -e 'ssh -i /etc/castiron/push_key' \
  /var/backups/castiron/ castiron-backup@backup.example.com:./
```

and the cron line in `/etc/cron.d/castiron-push`:

```text
30 4 * * * root /usr/local/sbin/castiron-push
```

Run `sudo /usr/local/sbin/castiron-push` once by hand first, to accept the machine's host key. The backup machine
keeps every copy it receives, so it needs its own clean-up of the old ones. The key and the copies it holds still
contain the data of section 7.1: keep that machine as private as the server. To restore from there, copy a file back
to the server as root and follow section 7.4.

The `rsync` command and the `rrsync` restriction were run on this build server without `ssh`, with a stand-in for it
(the push worked, a repeat worked, a pull was refused). The `ssh` login, the cron job and the account were not run.

### 7.3 A copy right now

Make a copy before an update or a risky change. The command needs only the three backup settings, not the secrets:

```sh
sudo -u castiron env DB_PATH=/var/lib/castiron/castiron.sqlite BACKUP_DIR=/var/backups/castiron BACKUP_KEEP=7 \
  /usr/bin/env node /opt/castiron/apps/server/scripts/backup.ts
```

It prints one log line, for example `{"level":"info","event":"backup_done","file":"castiron-20261208.sqlite",
"bytes":94208,...}`, and exits with 0. It exits with 1 when backups are off, the settings are wrong or the copy
failed, and with 2 if you pass arguments to it. A copy made on the same UTC day replaces that day's nightly copy;
both are then current. It can run while the server is running. The npm form, `npm run backup -w @castiron/server`,
does the same but also reads an `apps/server/.dev.vars` file if there is one and prints a notice if there is not.

### 7.4 Restore

Restore into the path the server uses. Stop the service first, and set the old database aside rather than deleting it:

```sh
sudo systemctl stop castiron
sudo install -d -m 0700 -o castiron -g castiron /var/lib/castiron/old
sudo sh -c 'mv /var/lib/castiron/castiron.sqlite* /var/lib/castiron/old/'
sudo install -m 0600 -o castiron -g castiron /var/backups/castiron/castiron-20261208.sqlite \
  /var/lib/castiron/castiron.sqlite
sudo systemctl start castiron
curl -s https://fit.example.com/api/health
```

Use the file of the day you want in place of `castiron-20261208.sqlite`. The `mv` line runs in a root shell, because
the folder is private to the `castiron` user and your own shell cannot expand the `*` there. It takes the old database
**with** its `-wal` and `-shm` side files: after a clean stop they do not exist, but after a crash they hold changes
of the old database that must not stay next to the restored file. The new `castiron.sqlite` is a complete database on
its own; the server creates fresh side files when it starts and does not apply a migration it already has.

Then sign in from the app with an existing account and open its data. Accounts and records are exactly as they were
when the copy was made; changes made after that are lost, and a phone that synced later will push its newer changes
again on its next sync. The restore only works with the same `PEPPER` and `WRAP_KEY` as the server that made the copy
(section 4). Delete `/var/lib/castiron/old` once you are sure.

### 7.5 Continuous replication with Litestream

The daily copy can lose up to a day of changes. If that is too much, [Litestream][litestream-getting-started] is an
open-source tool that streams a SQLite database in WAL mode to S3-compatible storage as it changes, and it is
a separate service beside Castiron. Castiron does not need to know about it, and this guide does not set it up: it was
not tested with Castiron. A replica holds the same data as a backup, so section 7.1 applies to it too, and so does
the rule that `PEPPER` and `WRAP_KEY` are kept apart from it.

## 8. Updating

Updating takes a few seconds of downtime, while the service restarts. As the user who owns `/opt/castiron`:

```sh
cd /opt/castiron
git pull
npm ci
npm run data:build        # reuses the files already downloaded in tools/data/.cache
npm run build
npm run data:check-dist
```

Then make a backup copy (section 7.3) and restart:

```sh
sudo systemctl restart castiron
curl -s https://fit.example.com/api/health
```

The new version applies any new database migrations itself when it starts, before it answers requests. Migrations only
go forward: to go back to an older version after a migration has run, restore the backup made before the update
(section 7.4).

**`MIN_CLIENT_VERSION`.** Every request from the app carries its own version. The server refuses a request from an
app older than its minimum with the status 426 and the error `update_required`, and the app then shows "A newer
version of Castiron is required to sync. Update the app to continue." The minimum is built into the server for each
release. Setting `MIN_CLIENT_VERSION` in the settings file can only raise it, for example when you must force
everyone onto a release that fixes a sync bug; a lower value is ignored. Raise it only after the new web app is
built and live, because people whose phone still holds the old web app cannot sync until it has updated.

`GET /api/health` shows the version, the minimum client version and the limits that the running server uses.

## 9. What was run to check this guide

On 2026-12-08, on a Linux build server with Node 26.14.0, with the repository at the commit this guide belongs to:

| Step | Result |
|---|---|
| `npm run data:build`, `npm run build`, `npm run data:check-dist` | As in section 2: 14 min 48 s, passes with `source=full`. |
| Node entry with the production build, `ENVIRONMENT=development`, `ORIGIN=http://localhost:4958`, a file `DB_PATH` and `BACKUP_DIR` in a temporary folder | `migrations_applied`, `backups_scheduled`, `GET /api/health` answered 200 with the version and the limits, `/` and `/data/manifest.json` answered 200. |
| Register and sign in through `POST /api/auth/register` and `/api/auth/login` | Both 200. The sign-in returned the stored wrapped key unchanged. |
| The daily job and the first nightly copy | Ran 60 s after start: `daily_job` and `backup_done` (94,208 bytes). |
| The backup command of section 7.3, twice, with the server running | Exit 0 both times; the second replaced the first. With a pointed-at database folder as `BACKUP_DIR` it exits 1 with `backup_config_invalid`. |
| Modes of the backup folder and file | 0700 and 0600, with the shell's umask at 0002 and 0077. The database file itself was created with mode 0644 under umask 0002, which is why section 6 sets `UMask=0077` and the data folder is 0700. |
| Stop with SIGTERM, restore the copy to a new `DB_PATH`, start | Stopped at once; the database folder then held only `castiron.sqlite` (no `-wal`, no `-shm`). The restored server started without applying a migration and the same account signed in. |
| `systemd-analyze verify` on the unit of section 6 | Exit 0 with no message. This checks the syntax and the `ExecStart` binary only; the user, the folders and the environment file do not exist on this machine. |

**Not run, because this machine has none of it:** Caddy and its certificate (section 5), the systemd service on a real
host (section 6, only the unit syntax was checked), a real domain with DNS, the off-site push over `ssh` between two
machines (section 7.2; only the `rsync` and `rrsync` part was run, through a stand-in for `ssh`), and Litestream. The
Caddyfile and the unit are written from the documentation linked in each section; run `caddy validate` and `systemctl
status castiron` on your server and read the first log lines after a start.

[caddy-install]: https://caddyserver.com/docs/install
[caddy-automatic-https]: https://caddyserver.com/docs/automatic-https
[caddy-reverse-proxy]: https://caddyserver.com/docs/caddyfile/directives/reverse_proxy
[systemd-exec]: https://www.freedesktop.org/software/systemd/man/latest/systemd.exec.html
[systemd-service]: https://www.freedesktop.org/software/systemd/man/latest/systemd.service.html
[litestream-getting-started]: https://litestream.io/getting-started/
