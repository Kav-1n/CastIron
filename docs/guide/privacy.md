# Privacy

Castiron is built so that your log stays yours. This page lists everything that leaves your device, who gets it, and
when. It follows the security and privacy section of the [architecture](../ARCHITECTURE.md#13-security-and-privacy).

## What leaves your device

| Where it goes                    | What                                                                                      | When                         |
| -------------------------------- | ----------------------------------------------------------------------------------------- | ---------------------------- |
| The Castiron server              | Encrypted records, with record IDs, sizes, deleted flags and timestamps; your username; the salt, key settings and wrapped keys that the server needs to log you in; the device names of your sessions | Only with an account |
| The Castiron server              | Requests for the app's static files. That includes which barcode data file was fetched: the three digits before the barcode's check digit, one of 1,000 files | Normal use |
| The Castiron server, briefly     | Your IP address. Rate limits store only a keyed hash of it, the rows are deleted within a day, and IP addresses are never logged | Account actions |
| Open Food Facts                  | The barcode or search text you looked up, and your IP address                             | Only after you agree         |
| The AI assistant you choose      | Only what you yourself paste or share outside Castiron: a re-encoded photo and the prompt | Only when you use Ask your AI |
| Anyone else                      | Nothing. No analytics, telemetry, crash reporting, third-party fonts, CDNs or product photos | Never                        |

In plain words:

- With no account, the Castiron server learns nothing about your log. It sees only the requests any website sees, such
  as the app's files.
- With an account, your records are encrypted on your device first. See [Account and sync](account-and-sync.md).
- Open Food Facts is asked only when you agree, either once or always. You can change your mind in Settings, under
  Privacy & Data Lookups.
- Ask your AI makes no network request from Castiron. The photo is re-encoded on your device. Location and camera data
  (EXIF and GPS) are removed, the long edge is at most 2,048 pixels, and the photo is held in memory only. It is never
  stored, synced or uploaded by Castiron. What you do with it in the assistant is up to you, and that assistant has its
  own terms. Only the foods you save are kept.
- The place that hosts Castiron, and the network between you and it, can see that your device connects. That is true
  of any website.

## What the sync server cannot see

Your food diary, workouts, weights, targets, notes and custom foods. They are encrypted before upload.

## Threats and limits

| Threat                                | What protects you                                                                                       |
| ------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| Someone steals the server's database  | They get ciphertext, plus usernames and session device names. Guessing a passphrase also needs two server secrets and costs one slow Argon2id step per guess. |
| A malicious server operator           | They cannot read or forge your records. They could replay old copies or withhold data, which affects availability only. |
| A malicious copy of the app itself    | This is the known limit of end-to-end encryption on the web. It is reduced by open source code, self-hosting, updates that wait for you to apply them, and a strict content security policy. |
| Cross-site scripting                  | Castiron has no inline scripts or styles, escapes everything it shows, and treats pasted and remote text as plain text. |
| Request forgery against your account  | A strict same-site cookie and an origin check on every request that changes data.                       |
| Guessing a username or passphrase     | Rate limits, uniform error messages that do not reveal whether a username exists, and a rejected-passphrase list. |
| A lost or stolen device               | Your phone's passcode and disk encryption protect data at rest. Castiron's key cannot be exported by scripts. You can revoke the device's session from another device. |
| A weak passphrase                     | 15 to 128 characters, a list of common passphrases that are rejected, and a generated six-word option. |
| Supply chain                          | Exact dependency versions, an audit in every build, and no third-party code at runtime.                 |

What Castiron cannot protect against: a device that someone else controls while you are signed in, and a passphrase and
recovery kit that you both lose. No one can recover the account in that case.

## Exports

Exports are unencrypted files so you can read and move them anywhere. Store them somewhere safe. See
[Offline use, export, import and deleting data](offline-and-data.md).

## Rules Castiron follows

- It never logs record contents, keys, passphrases, recovery keys, cookies, usernames or IP addresses.
- Its content security policy blocks all third-party scripts, styles, fonts, images and frames; the only external hosts
  it allows are Open Food Facts in `connect-src` for opt-in lookups.
- It shows text from remote sources as plain text.

Several details depend on a real iPhone and have not been confirmed yet. They are listed in
[KNOWN_ISSUES](../KNOWN_ISSUES.md) as K5.
