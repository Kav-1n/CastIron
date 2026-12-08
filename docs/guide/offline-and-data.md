# Offline use, export, import and deleting data

## Offline use

Castiron is built to work without a connection. After your first load, it keeps the app, the food database, the
exercise library and the barcode scanner on your device. Logging food and workouts, Today, Progress, targets and
check-ins all work in a tunnel or on a plane.

What needs a connection:

- Account actions, such as creating an account, signing in, changing your passphrase or deleting the account. Offline,
  Castiron says: "You're offline. This action needs a connection—your local logs still work normally."
- Syncing. Changes you make offline are saved and sync when you are back online.
- Open Food Facts lookups, which are optional. The first time you scan a barcode from the USDA data, Castiron may need
  to fetch that barcode's data file. Barcodes you scanned before work offline.
- Checking for a new version of the app.

### Storage on your device

Castiron stores your log in your browser's storage on this device. Browsers can clear that storage in some cases:

- **Safari on iPhone** can clear the data of a website you have not opened for 7 days. An app added to the Home Screen
  is exempt from that, which is why Castiron suggests installing. This is checked in an automated browser but not yet
  on a real iPhone.
- Any browser can clear data when the device runs low on space. Settings, under Storage & App, shows how much space
  Castiron uses and has Request persistent storage, which asks the browser to protect your data from that cleanup.
- Clearing your browser's site data, or removing the installed app, deletes the log on this device.

The safe habit is to create an [account](account-and-sync.md) or keep a recent export.

### Updates

When a new version is ready, a toast says Update ready. Updates never reload the app during a workout, and they apply
the next time you open Castiron. Diagnostics has a Check for update button if you want to look yourself.

## Export

More, then Export & Import, opens the data page. It begins with a notice: "Exports are unencrypted files so you can
read and move them anywhere — store them somewhere safe."

- **Full Castiron Backup (JSON).** Export JSON saves everything that syncs, with its history, as
  `castiron-export-YYYY-MM-DD.json`. Use it for backups and for moving to another device. It does not include progress
  photos.
- **Spreadsheets (CSV).** Three buttons: Workouts & sets (.csv), Food diary (.csv) and Body metrics (.csv). The files
  use ISO dates and your display units. Text that a spreadsheet could read as a formula is prefixed with an
  apostrophe, so opening the file cannot run anything.
- **Progress Photos (.zip).** All the photos on this device in one ZIP file. Photos are not in the JSON backup, and they
  do not sync.

Exports are plain files. Anyone who gets one can read it.

## Import

Import data has two parts.

- **Import Castiron JSON backup.** Choose JSON backup picks a file made by Castiron. Castiron merges by ID, so records
  you already have are not duplicated. Importing the same file twice changes nothing. A file that is not a Castiron
  export, is too large (over 100 MB or 250,000 records), or comes from a newer version than the app understands is
  refused with a message, and nothing is changed. A record that fails checks is skipped and listed in the result.
- **Import Hevy or Strong workout CSV.** Choose workout CSV picks an export from Hevy or Strong. Castiron works out
  which app it came from, matches exercises to its own library, and lets you map the ones it could not match or create
  custom exercises for them. A workout that is already there (same start time and name) is skipped, so importing twice
  does not double your history.

After an import, check a few workouts. Exercise names differ between apps, and a mapping you chose is yours to review.

## Deleting data

- **One item.** Delete an entry, set, workout, photo or custom food where you see it. Many deletions offer an Undo
  toast for a few seconds.
- **This device's copy.** Sign out and choose Remove all data from this device. See
  [Account and sync](account-and-sync.md#signing-out).
- **Your account and its cloud copy.** Delete account. Server backups age out within 7 days. See
  [Account and sync](account-and-sync.md#reset-and-delete).
- **Without an account.** Clearing your browser's site data for Castiron, or removing the installed app, erases the log
  on that device. Export first if you may want it back.

Export before you delete anything you cannot recreate.
