# Castiron

Castiron is a fitness app for people who lift and eat with a plan. It puts a strength-training logger and a food
diary in one place: log sets, follow a routine or program, track protein and calories, and see both on one
Progress page.

It runs as an installable web app (a PWA) on iPhone and on desktop (Windows and macOS), and it works offline.
Android is not supported.

<p>
  <img src="docs/design/screenshots/today-iphone.jpg" width="240" alt="Castiron's Today screen on an iPhone, dark theme: quick actions to log food, quick add, add water, scan a barcode, start a workout and log weight, the weekly check-in card, a tip to add Castiron to the Home Screen, and the Nutrition ring with 979 kcal left.">
  <img src="docs/design/screenshots/food-diary-iphone.jpg" width="240" alt="The food diary on an iPhone, light theme: a ring with 979 kcal left, protein, carbs, fat and fiber bars against their targets, the last seven days as a bar chart, and the Sections and Timeline switch.">
  <img src="docs/design/screenshots/workout-logger-iphone.jpg" width="240" alt="The workout logger on an iPhone, dark theme: Upper A with duration, volume and sets counters, three completed bench press sets of 87.5 kg for 5, and the bent-over row's sets ready to log.">
</p>

## Who it is for

Castiron is for lifters who want one app for training and nutrition, and who would like their data to stay theirs.
Picture someone running a push, pull, legs split who also wants to hit a protein target. You can use it with no
account, and you can add an end-to-end encrypted account later to back up and sync between your iPhone and your
computer. There are no ads and no tracking.

## What you can do

- **Train.** A fast set logger with a rest timer, supersets, warm-up sets and plate math. Routines, five program
  templates and gym profiles. Progression suggestions, deload prompts, an optional readiness check-in and a pain flag
  that pauses progression for an exercise. A summary card you can share.
- **Eat.** A food diary with offline search over USDA foods, barcode scanning, Multi-Add, Quick add, water and
  micronutrients. Custom foods, recipes and saved meals. "Ask your AI" turns a meal photo into a list of foods that
  you check before adding.
- **Follow your targets.** Calorie and macro targets, with an optional weekly check-in that suggests changes from your
  logged weight and intake. Expenditure is an estimate, and the app says so.
- **See progress.** Strength Score (an estimate, not a test), personal records, estimated one-rep max, volume per
  muscle, nutrition trends, body weight trend, measurements and progress photos.
- **Choose how much you see.** Numbers-light mode hides calories and body weight numbers and keeps the rest.
- **Move your data.** Export Castiron JSON, CSV and photos. Import Castiron JSON, and Hevy or Strong workout CSV.

<p>
  <img src="docs/design/screenshots/strength-iphone.jpg" width="240" alt="Strength Score on an iPhone, light theme: 381, Intermediate, marked as heuristic estimates, above a 12-week line chart that rises from 308 to 381.">
  <img src="docs/design/screenshots/today-desktop.jpg" width="480" alt="Today on desktop, light theme: the sidebar, a row of quick actions, the weekly check-in, Nutrition with macro bars, water, and the weight trend and progress cards in the right column.">
</p>

<img src="docs/design/screenshots/progress-desktop.jpg" width="720" alt="The Progress overview on desktop, dark theme: Strength Score 381, weekly volume of 117 hard sets, seven days of nutrition, and the body weight trend chart.">

The screenshots show sample data.

## Privacy in short

- Your data lives on your device first. With no account, nothing you log leaves it.
- With an account, Castiron encrypts your records on your device before they sync. The server stores ciphertext plus
  a username, record sizes and timestamps. It cannot read your diary, workouts or weights.
- If you lose both your passphrase and your recovery kit, nobody can recover the account, including whoever runs the
  server.
- A barcode or name lookup on Open Food Facts happens only after you agree, and it sends the barcode or search text and
  your IP address to Open Food Facts. There are no analytics, no telemetry, no crash reporting, no third-party fonts
  and no CDNs.
- "Ask your AI" copies a prompt and a photo for you to paste into an assistant you choose. Castiron makes no network
  request to it.

The full statement is the [privacy page of the guide](docs/guide/privacy.md).

## Install

Castiron is a web app, so there is nothing to download from an app store. Open the address your host gave you.

**iPhone.** Open it in Safari, tap Share (or tap ⋯, then Share), choose Add to Home Screen, then tap Add. Castiron
suggests installing because an installed app is exempt from Safari's 7-day cleanup of site data. That behaviour is
checked in an automated browser only, so treat it as unconfirmed on a real iPhone (K5 in
[KNOWN_ISSUES](docs/KNOWN_ISSUES.md)).

**Desktop.** In Chrome or Edge, use the install button in the address bar, or the browser menu's Install option. In
Safari 18.4 or later on macOS, choose File, then Add to Dock. You can also keep using Castiron in a normal browser
tab.

**Android.** Not supported.

The first load needs a connection. After that the app, the food database and the exercise library work offline, and
account actions need a connection. See [getting started](docs/guide/getting-started.md) and
[offline use](docs/guide/offline-and-data.md).

## Guide and operator docs

- [User guide](docs/guide/README.md): every feature, account and sync, privacy and troubleshooting.
- [Self-hosting](docs/self-hosting.md): run Castiron on your own server with Node.
- [Deploy to Cloudflare](docs/deploy-cloudflare.md): run it on Cloudflare Workers.
- [Data sources and licences](docs/DATA_LICENSES.md): where every dataset comes from.
- [Product requirements](docs/PRD.md) and [architecture](docs/ARCHITECTURE.md).
- [AGENTS.md](AGENTS.md): the rules for people and agents working in this repository.

## Development

You need Node 26.14 or later (`.node-version` pins 26.14.0) and npm 11. The commands below are for bash.

```bash
npm ci                 # install every workspace
npm run data:ensure    # build the food, UPC, exercise and word-list bundles if missing
npm run dev:secrets    # write apps/server/.dev.vars with fresh local secrets (gitignored)
npm run dev            # web on http://localhost:5173, API on http://localhost:8787
```

Open http://localhost:5173. The web dev server proxies `/api` to the API on port 8787. `npm run dev:secrets -- --force`
replaces an existing `.dev.vars`. Never reuse those values in production.

Before you push, run the whole gate:

```bash
npx playwright install chromium webkit   # once; the end-to-end tests use both browsers
npm run ci
```

`npm run ci` runs the format check, lint, typecheck, unit tests with coverage, script tests, the production build, the
bundle-size check, the end-to-end tests and `npm audit`. It is slow and uses every core, so while you work run only
what you changed:

```bash
npm run lint:changed   # ESLint on files changed against the integration branch
npm run typecheck
npm test               # unit tests (Vitest)
npm run build          # needed once before the end-to-end tests
E2E_PORT=4310 npx playwright test e2e/data-portability.spec.ts --project=desktop-chromium
```

End-to-end tests run against one production build, and Playwright starts the Node server on `E2E_PORT`. Without it,
the port comes from a hash of the checkout path (4310 to 4809), so several checkouts can run side by side. The
projects are `desktop-chromium`, `desktop-webkit` and `iphone-webkit`.

### Repository layout

| Path            | What is there                                                                         |
| --------------- | ------------------------------------------------------------------------------------- |
| `apps/web`      | The PWA: React, Vite, Dexie (IndexedDB) and the service worker                        |
| `apps/server`   | The sync API: a Hono app with a Node entry and a Cloudflare Workers entry             |
| `packages/core` | Shared TypeScript with no UI: schema, nutrition, training, body, units and sync logic |
| `tools/data`    | Build scripts for the food, UPC, exercise and word-list bundles                       |
| `e2e`           | Playwright end-to-end tests                                                           |
| `scripts`       | Repository scripts: bundle-size check, changed-file lint, shared run queue            |
| `docs`          | Guide, product and architecture documents, decision records, research and notes       |

Decisions live in `docs/adr/`. Known limitations are in [KNOWN_ISSUES](docs/KNOWN_ISSUES.md).

## Licence

Castiron's own code is licensed under the GNU Affero General Public License, version 3 only (AGPL-3.0-only). The
full text is in [LICENSE](LICENSE). The datasets Castiron ships keep their own licences, listed in
[DATA_LICENSES](docs/DATA_LICENSES.md): USDA FoodData Central is public domain (CC0), and Open Food Facts data is
used under the Open Database License and is never bundled.
