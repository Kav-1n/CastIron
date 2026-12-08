# Troubleshooting and Diagnostics

## Quick fixes

**The app does not show the latest version.** Castiron updates on the next launch after a new version is ready. Open
More, then Diagnostics, and choose Check for update. If an Update ready toast appears, close and reopen the app. It will
never reload in the middle of a workout.

**The sync badge says Sync needs attention.** Open More, then Account & Sync. The page says why, for example:

- Your account was reset on another device. Choose whether to merge this device's data or start fresh from your account.
- Your encrypted sync storage is full (50 MB). You can still log locally and export your data.
- This device's clock is more than 24 hours off. Fix the clock.

**The badge says Sign in to sync.** Your session ended. Your local changes are safe. Sign in again.

**The badge says Retrying sync or Offline.** Castiron could not reach the server. Your log is safe on the device, and it
retries by itself.

**"Update required."** A newer version of Castiron is needed to sync. Update the app. Records from a newer version show
"Update Castiron to edit this" until you do.

**"Too many attempts."** The server limits how often you can try to sign in. Wait the time it shows.

**"Username or passphrase wasn't recognised."** The message is the same whether the username or the passphrase is wrong,
on purpose. Check the username's spelling. Look-alike usernames, such as `rn` and `m`, are different accounts.

**A barcode does not scan.** Hold the code steady in good light and try again, or type the barcode. If the camera is
blocked, allow camera access for Castiron in your device settings, then choose Resume camera. If nothing finds the food,
create a custom food.

**A barcode lookup says Open Food Facts could not be reached.** Try again, or create a custom food. Lookups need a
connection and your agreement. See [Logging food](logging-food.md#open-food-facts-lookups).

**A food is missing.** Create a [custom food](food-library.md), or use Quick add.

**A calorie or macro total looks off.** Open the entry. A "Check the label" warning means the food's data looks wrong.
Fix it with "Fix → save as my food".

**The food diary jumped as it loaded on desktop.** On a large screen, the diary moves a little for a moment while it
loads the day. Wait a moment before you tap.

**My photos are gone after I signed in on a new device.** Photos never sync, so they only exist on the device where
you took them. If you chose to replace local data, tick "Keep local progress photos on this device" next time.

**I lost my passphrase and recovery kit.** Nobody can recover the account. See
[Account and sync](account-and-sync.md#your-passphrase-and-recovery-kit).

## Diagnostics

Diagnostics is at More, then Diagnostics ("Storage, sync queue and logs"). It helps you, and anyone helping you, see
what the app is doing. It has no telemetry. Nothing on it is sent anywhere unless you copy it and send it yourself.

It shows:

- The app version and build, and the state of the service worker, which keeps the app available offline.
- How much storage Castiron uses, and whether the browser protects it from cleanup.
- Row counts for each kind of record, and the food and exercise data releases.
- The sync status, the queue of changes waiting to sync, and the last error.
- The last 100 log lines.

Its actions are:

- **Copy report** copies a report you can paste into a message.
- **Sync now** asks Castiron to sync immediately.
- **Check for update** looks for a newer version.
- **Reload data bundles** fetches the food and exercise data again.
- **Retry unreadable records** tries again on records that came from a newer version or could not be read.
- **Measure key derivation** times how long the passphrase step (Argon2id) takes on this device.
- **Clear caches** clears the barcode data and food lookups that Castiron saved while you worked. It never deletes the
  offline copy of the app or your own data.

The report never includes record contents, keys, your passphrase, your recovery key, cookies or your username. It has
numbers, codes and IDs only. Read it before you share it.

If a problem is not here, copy the report and include it when you ask for help.

## Known limits

- Several things have not been checked on a real iPhone yet: how long the passphrase step takes, camera focus for
  barcodes, keeping the screen awake during a workout, haptics, sharing a picture from the share sheet, and the Ask
  your AI flow. The pages on those topics say so. See K5 in [KNOWN_ISSUES](../KNOWN_ISSUES.md).
- Rate limits and the storage limit on the server are best-effort, and a heavy burst can briefly exceed them.
- Some USDA records are missing because they failed data checks. Add what you need as a custom food.
