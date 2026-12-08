# Account and sync

An account is optional. It backs up your log and keeps your iPhone and your computer in step. You manage it at More,
then Account & Sync.

Without an account the page says "Local only — your data stays on this device." Castiron works completely offline
with no account.

## What end-to-end encryption means here

Castiron encrypts your records on your device before it uploads them. The key never leaves your devices.

> **What the sync server can see:** your username, how many encrypted records you store, their sizes, and when your
> devices sync.
>
> **What the sync server cannot see:** your food diary, workouts, weights, targets, notes, or custom foods. They are
> encrypted on your device before upload.
>
> **Important:** Because we never have your passphrase or recovery key, losing both with no signed-in device left means
> the cloud copy cannot be recovered. Keep your recovery kit somewhere safe.

In more detail:

- Your passphrase is stretched with Argon2id, using 64 MiB of memory and 3 passes, into a key that protects your
  encryption key. Records are encrypted with AES-GCM, and the key is held in your browser in a form that scripts
  cannot export.
- The server stores ciphertext, your username, record IDs, sizes and timestamps, and the device names of your
  sessions.
- A stolen copy of the server's database gives an attacker ciphertext only. A server operator cannot read or forge your
  records.
- There is a limit to what web apps can promise. Anyone who controls the server could in principle serve a changed copy
  of the app itself. Castiron is open source, and you can host it yourself, to reduce that risk. See
  [Privacy](privacy.md).

Photos do not sync. They stay on the device where you took them.

On a real iPhone, the time that the passphrase step takes has not been measured yet, and may be slower on an older
device.

## Creating an account

Choose Create encrypted account. You enter:

1. A **username** of 3 to 32 characters: lowercase letters, digits, and `_`, `.` or `-`.
2. A **passphrase** of 15 to 128 characters, or let Castiron generate one of six random words. Longer is better. A
   short list of common passphrases is rejected, and that list is on your device.
3. A **device name**, such as "Kavin's iPhone". It appears in your sessions list.

Castiron then shows your **recovery kit**: 30 characters, shown as 6 groups of 5. It is the only way back in if you
forget your passphrase. Save it before you continue. You can:

- **Copy key**, **Download kit (.txt)** or **Print kit**.
- Keep it somewhere that is not this device, such as a password manager or a printed sheet in a safe place.

Castiron asks you to re-type two groups, to check you saved it. It does not let you skip this step.

If the host has closed sign-ups, the page says so, and you can keep using Castiron locally.

## Your passphrase and recovery kit

There are two secrets, and the account can be recovered with either.

- **Lost the passphrase?** Choose "Forgot passphrase? Use recovery kit". You enter your username and the kit. Castiron
  then asks you to set a new passphrase, gives you a new kit, and signs your other devices out.
- **Lost the kit?** If you can still sign in, choose Verify or rotate recovery kit. Castiron reminds you to check your
  kit every 90 days.
- **Lost both, and no signed-in device is left?** Nobody can recover the account. That includes whoever runs the
  server. The cloud copy cannot be decrypted. Unencrypted exports and a signed-in device are your safety net.

Change your passphrase at any time with Change passphrase. It asks for the current one first, and it signs your other
devices out, so you sign in again with the new one.

## Signing in on another device

Choose Sign in to existing account and enter your username and passphrase. If the device already has local data,
Castiron asks what to do:

- **Merge this device's data into my account** combines the two.
- **Use my account's data and replace this device's local logs** replaces what is on the device with your account. A
  checkbox, "Keep local progress photos on this device", keeps your photos. Photos never sync.

Once signed in, changes sync in the background. If your account was reset from another device, Castiron asks you to
merge or start fresh from the account.

## What the sync badge says

| Badge               | Meaning                                                                              |
| ------------------- | ------------------------------------------------------------------------------------ |
| Local only          | Saved on this device. Sign in to sync across devices.                                |
| Synced              | All changes are encrypted and backed up.                                             |
| Syncing…            | Castiron is encrypting and syncing changes.                                          |
| Offline             | Changes are saved on this device and will sync when you are back online.             |
| Retrying sync       | Castiron could not reach the server. Your data is safe locally, and it retries.      |
| Sign in to sync     | Your session ended. Local changes are safe. Sign in again to resume syncing.         |
| Sync needs attention | Something needs you, such as your account being reset on another device, full sync storage, or a device clock that is more than 24 hours off. |
| Update required     | Update Castiron to keep syncing with your other devices.                             |

Sync storage is limited. The default soft limit is 50 MB of encrypted records for each account, and the person who
runs the server can change it. When it is full you can still log locally and export your data.

## Sessions

Active sessions & devices lists the devices signed in to your account. Revoke signs a device out. Do this for a phone
you lost or a computer you no longer use.

## Signing out

Sign out asks one question:

- **Keep my data on this device.** You are signed out and your log stays here. Castiron keeps queuing your changes, and
  the next time you sign in it pushes them.
- **Remove all data from this device.** Castiron deletes this device's database, photos, caches, keys and settings. Your
  account and your other devices are not affected. Photos on this device are deleted, since they were never uploaded.

## Reset and delete

- **Reset encrypted account.** Use this if you have lost both secrets but want to keep the account. It wipes the cloud
  records and starts an empty cloud copy with a new key. You set a new passphrase, save a new recovery kit, and type
  `RESET <username>` to confirm. The device you reset from uploads its local data into the new copy. Your other
  devices then ask whether to merge their data into the account or discard it.
- **Delete account.** "Permanently deletes your username, sessions, and all encrypted cloud records immediately
  (database point-in-time backups age out within 7 days)." It needs your current passphrase. A box, "Keep a local copy
  of my data on this device", is ticked by default. Untick it to remove the local copy as well.

Both actions are under Account & Sync, in a separate danger area at the bottom of the page.

## Good to know

- Look-alike usernames, such as `rn` and `m`, are different accounts.
- The server limits how often you can sign in or sync. If it says "Too many attempts", wait the time it gives.
- Account actions need a connection. Everything else works offline.
