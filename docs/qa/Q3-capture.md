# Q3 capture: every screen for the UX audit

Task Q3-0 (spec `docs/task-specs/Q3.md`, deliverable 1). This guide is for the four auditors (Q3-1 to Q3-4) and the
reviewer: where the images are, what each one shows, how to make them again, and what could not be captured.

## Executive summary

- **Where:** `.shots/Q3/` in the worktree that ran the capture (gitignored, never committed). Open
  `.shots/Q3/index.html` first: it links the four area contact sheets (`.shots/Q3/<area>/index.html`), lists every
  known item of spec deliverable 2 with its pictures, and shows the taps-and-time table.
- **What:** every route of `docs/design/ia.md` §2 on an iPhone (WebKit, 390×844 at 2x) and on desktop (Chromium,
  1440×900), loaded and empty, light and dark; then, in dark, the other states of the screen specs (long content,
  loading, error, offline, sheets and dialogs, the workout bar over other screens, Numbers-light, 320×568, and 200%
  text at 320 and 390). 1208 images: 783 captures (145 iPhone light, 286 iPhone dark, 144 desktop light,
  208 desktop dark) plus the first screens of the pages that scroll.
- **How:** `npx playwright test -c e2e/visual/playwright.visual.config.ts` against a production build. One area:
  add `--grep @food` (or `@shell`, `@train`, `@body`, `@flows`). See "Run it".
- **Not captured:** signed-in account screens, sync conflicts, body photos with pictures, the live camera. See
  "What could not be captured, and why".

## Folder layout and names

```
.shots/Q3/
  index.html                 start here: areas, known items, taps and time
  manifest.json              every image (all areas) and every flow record
  shell/ food/ train/ body/  one folder per audit area (Q3-1 … Q3-4)
    index.html               contact sheet of the area, grouped by route
    manifest.json            the area's images
    <slug>__<state>-<theme>__<width>.png         full page
    <slug>__<state>-<theme>__<width>.first.png   first screen, only when the page scrolls
    .meta/*.json             one record per image (the teardown builds the manifests from them)
  flows/<flow>-<project>.json  taps and time of each speed flow, per project
```

- `<slug>` is the route with its parameters named, for example `food-day-add-quick` for `/food/$day/add?tab=quick`,
  `train-routines-id` for `/train/routines/$id`. Each manifest record carries the real `route` too.
- `<state>-<theme>`: the spec's `<route>__<state>__<width>` name with the theme added to the state, because the
  loaded and empty states exist in both themes (`loaded-light`, `loaded-dark`, `empty-light`, `empty-dark`); every
  other state is `-dark` unless the name says otherwise.
- `<width>` is the CSS width: 390 and 320 are the iPhone project (images are at 2x, so 780 or 640 px wide), 1440 is
  desktop at 1x. 200% text is the state `text200`; the manifest's `textScale` says 2.
- Full-page images are the whole document. A page taller than the browser can capture (32767 device pixels) keeps
  its top part; its record has `truncatedAt` and the contact sheet says so.

### Manifest record

```json
{
  "area": "food", "slug": "food-day", "state": "loading", "theme": "dark", "profile": "seeded",
  "note": "…what the picture shows…", "known": ["Q3-2 K66 desktop diary loading skeleton"],
  "route": "/food/2026-12-06", "width": 1440, "height": 900, "fullHeight": 1980,
  "project": "desktop-chromium", "textScale": 1,
  "full": "food/food-day__loading-dark__1440.png", "first": "food/food-day__loading-dark__1440.first.png",
  "test": "@food states › the diary while it loads (skeletons)"
}
```

`first` is `null` when the page fits one screen (then `full` is that screen). Sheets, dialogs and held loading states
are captured as the visible screen only.

## Data, clock and determinism

- **Clock:** Sunday 6 December 2026, 18:30 UTC, time zone UTC, locale en-US (Q1's `installClock` plus
  `page.clock.setFixedTime`, so `Date.now()` and `new Date()` stay frozen across runs and projects without drifting
  live timers while `requestAnimationFrame`, `setTimeout` and `page.clock.runFor` keep working). Dates in the images
  follow from it.
- **Profiles** (`e2e/visual/support/profile.ts`, built with Q1's seeding helpers, fixture-catalog foods, no lorem):
  - `empty`: a first run, nothing stored (`/welcome` and the empty states).
  - `seeded`: 12 weeks of an Upper/Lower 4-day program (sessions and PRs), daily diaries, a recipe, a saved meal,
    daily weigh-ins and waist measurements, targets and a due weekly check-in.
  - `long`: `seeded` plus long names, a 25-entry day and a 12-exercise workout.
  - `active`: `seeded` plus an Upper A workout in progress (bench press done, the row next).
- **Theme:** `emulateMedia({ colorScheme })` and the stored `castiron.theme` preference together (K55).
- **Drawn before the shot:** the route's heading, no skeletons or `aria-busy` loading markers, no muscle-map
  placeholder, every chart drawn, lazy images decoded, fonts ready, the page height and `main aside` height unchanged
  over two frames on three checks in a row, and finite animations finished. `reducedMotion: 'reduce'`, caret hidden, no
  sleeps.
- **Service worker** blocked, so the network stubs (held chunks, failures, Open Food Facts) apply to every request.
- **Console guard:** every capture uses the `e2e/support/test.ts` fixture. Only captures that stub a failure allow
  their own expected messages, in their own describe block (failed chunk, `openfoodfacts.org`, offline asset loads).

## Run it

Every bash session first runs the environment line from `AGENTS.md`, then `export E2E_PORT=<your port>`.

```sh
npm run build                                   # once; Playwright starts the Node server on this build
# one area, one project (the dev loop):
npx playwright test -c e2e/visual/playwright.visual.config.ts --grep @food --project=desktop-chromium --trace=off
nice -n 10 npx playwright test -c e2e/visual/playwright.visual.config.ts --grep @food --project=iphone-webkit --trace=off
# one file:
npx playwright test -c e2e/visual/playwright.visual.config.ts train-states.visual.ts --project=desktop-chromium
# everything (a heavy run: through the shared queue):
scripts/heavy.sh timeout 3600 npx playwright test -c e2e/visual/playwright.visual.config.ts
# refresh the README set (docs/design/screenshots/):
Q3_README=1 npx playwright test -c e2e/visual/playwright.visual.config.ts --grep @readme
```

Tags: `@shell`, `@food`, `@train`, `@body` (the audit areas), `@flows` (taps and time), `@harness` (desktop Chromium
`shoot()` invariant self-check), `@readme` (skipped unless `Q3_README=1`). The global teardown rebuilds every manifest
and contact sheet from what is on disk, so a one-area run refreshes its sheet and keeps the others. Delete `.shots/Q3`
first for a clean set. The root `playwright.config.ts` never matches `*.visual.ts`, so CI does not run the capture.

## Files

| File | What it captures |
|---|---|
| `shell.visual.ts`, `food.visual.ts`, `train.visual.ts`, `body.visual.ts` | every ia.md §2 route of the area: `loaded` and `empty`, light and dark, 390 and 1440 (full page and first screen) |
| `shell-states.visual.ts` | the workout bar over Today at full scroll, Command Palette, shortcuts, Customize Today, a toast, offline, a Today card loading and failing, the route error screen |
| `food-states.visual.ts` | the 25-entry day with long names, the diary loading skeleton, search results and no results, the entry sheet, the scanner (manual, consent, not found, failed), Multi-Add and its review, small and 200% text |
| `train-states.visual.ts` | the logger (active, number pad, rest timer, Add exercise, exercise options, Discard, finish summary, share card), plate calculator, 12-exercise workout, the workout bar over Train screens, readiness prompt held and open, muscle map held and failed, small and 200% text |
| `body-states.visual.ts` | Numbers-light over nine screens, onboarding steps whose chunk fails, small and 200% text |
| `flows.visual.ts` | the design README §3 flows and logging a food from search, with taps and time |
| `harness.visual.ts` | `@harness` self-check verifying desktop Chromium `shoot()` fires no `matchMedia` change or width-changing `resize` events and keeps Today's right rail mounted |
| `readme.visual.ts` | the README set |
| `support/*.ts` | profiles, the capture helpers (`settle`, `shoot`, held and failed requests), the route table, the small-size loop, the teardown |

## What could not be captured, and why

| State | Why | What is captured instead |
|---|---|---|
| Signed-in account screens (`/account` signed in, devices, passkeys, delete account), syncing, sync conflicts, the sync badge in its syncing or error states | They need a running sync server and a real account (a login), which the capture may not create (AGENTS.md: logins go through the user) | `/account/*` signed out, the sync badge "Local only", the offline banner |
| `/body/photos` with photos | Photos are device-only blobs that the seeding helpers do not create | The empty photos screen, both themes and sizes |
| The live camera in the scanner | The capture browsers have no camera; Playwright cannot feed a barcode video | The scanner as it opens without a camera (manual barcode field), then consent, not found and a failed lookup through manual entry |
| Web Share of the summary card on the iPhone | WebKit in Playwright has no share sheet | The share card PNG the app downloads on desktop (`train/share-card__image-dark__1080.png`) and the finish summary on both sizes |
| The "Update ready" toast, "Update installs after your workout", and the browser's own install prompt | They need a waiting service worker or the browser's install event; the capture blocks service workers so that its request stubs apply | Another toast (water added, with Undo) and the Today "Add Castiron to your Home Screen" tip |
| A real slow network | Holding a request shows the loading state as long as needed; no throttling profile is needed | Loading states with the response held (`loading-*` states) |

Known-item captures that depend on timing: K66 and K61 (the diary's loading skeletons, desktop and iPhone) are caught
by holding the diary's chunk, releasing it and shooting the first frame that shows the diary's own skeleton
(`food-day__loading-dark__<width>.png`). If the skeleton resolves before that frame, the test records a
`q3-uncaptured` annotation and only `loading-chunk` and `loaded-after-skeleton` exist. K62 (the readiness prompt while
its chunk loads) is caught by holding the prompt's chunk after tapping Start; the image shows the screen unchanged,
which is the finding.

### States not captured in Q3-0 (and audit extra captures)

Secondary states from `docs/design/screens/*.md` omitted from Q3-0's base set (add via `e2e/visual/q3-<n>-extra.visual.ts`
when an audit or fix task needs them):

- **Body & Check-in (`screens/body.md`):** `MetricSheet` (Log weigh-in / measurement sheet), WB-5 low-intake gentle
  check-in card (standard and number-free variants), and check-in warm-up (`TG-2`) / already-checked-in states.
- **Food (`screens/food.md`):** Completeness pill dialog, Copy-day dialog, and the Quick Add sheet opened from Today.
- **Train (`screens/train.md`):** PG-8 multi-gym states (2+ gyms switcher, Adapt-for-gym start sheet, equipment
  mismatch notice — `seeded` seeds one gym) and PG-5 deload prompt banner.
- **Cross-cutting:** read-only (`v > known`) banner and Data invalid-import error state.

Extra capture files added on audit branches cover additional states beyond Q3-0's base set:

- `e2e/visual/q3-1-extra.visual.ts` (`Kav1n/q3-1-audit`, `c21c65c`): N12 Today check-in notice chunk held past the 6 s
  safety timer then failed (`held`, `released`, `error`), scrolled sticky page headers at 200% text on `/today` and
  `/more`, and the K57 M2 n-3 `ActiveWorkoutBar` chunk-failure error card at 320 px and 390 px.
- `e2e/visual/q3-2-extra.visual.ts` (`Kav1n/q3-2-audit`, `b6e168d`): Food diary chronological `Timeline` mode (`NU-1`),
  `Micronutrients` drawer (`NU-7`), multi-select `BulkBar` (`NU-8`), search `ServingPicker` (`FD-2`), and `Ask your AI`
  steps with the privacy notice dismissed plus its matched/unmatched/skipped review list (`FD-11`).

## Caveats for the auditors

- **Fixed chrome in full-page images.** `shoot()` captures `.first.png` first (at the project's viewport size) before
  the full-page image. On desktop Chromium, full-page shots resize viewport height to the document height (keeping
  width 1440 so Blink does not fire `matchMedia` change events and remount responsive rails), so the sticky `h-dvh`
  sidebar extends to the full-page height and floating bottom chrome sits at the bottom of the full page. On iPhone
  WebKit (`fullPage: true`), the tab bar and floating workout bar sit where they appear in the first screen. Judge
  viewport chrome on `.first.png` (or `screenOnly` images), and long content on the full page.
- **The iPhone project bypasses the CSP** (`bypassCSP: true`): WebKit's screenshot injects a style that the app's
  CSP would refuse, which would trip the console guard. The 200% text captures need it anyway.
- **200% text** is the root font size set to 200% (32 px), the way a browser's text zoom works; it is not iOS Dynamic
  Type.
- **Two images are cut off:** `train/train-routines-id__text200-dark__320.png` and `__390.png`. The routine editor
  at 200% text is taller than 16383 CSS px (32767 device px at 2x), so the image keeps the top part; the record has
  `truncatedAt` and the page height.
- **Not-found screens without an h1:** the `empty` captures of `train-workout-past` and `train-programs-id` (a
  workout or program id that does not exist in a first run) show the EmptyState, whose title is an h2; the page has
  no h1. The capture waits for an h1 or h2 there.
- **Times** in the flows table include Playwright's own overhead (locating, actionability checks, the IndexedDB
  write) on a shared build server; compare them with each other and with the budgets loosely. Q4 measures speed.

## Counts

Captures per area, size and theme from the first full run (each capture is one manifest record; a page that
scrolls has a `.first.png` too, so the PNG count is higher: 1208 PNGs for 783 captures). The flows' final screens
are counted in the area of their route.

| Area | iPhone light | iPhone dark | Desktop light | Desktop dark | Total |
|---|---|---|---|---|---|
| shell | 51 | 89 | 50 | 68 | 258 |
| food | 36 | 73 | 36 | 55 | 200 |
| train | 34 | 77 | 34 | 56 | 201 |
| body | 24 | 47 | 24 | 29 | 124 |
| all | 145 | 286 | 144 | 208 | 783 |

## Route × state matrix

One row per slug; each state lists its widths and themes. Legend: `390` and `320` = iPhone (WebKit, 2x), `1440` =
desktop (Chromium, 1x), `1080` = the share card image; `L` = light, `D` = dark; `²` = 200% text. `empty` is the
first run (no data) and `loaded` the seeded 12-week profile; slugs that share a route are sections or dialogs of that
route. The six signed-out `/account/$flow` slugs (`account-delete`, `account-kit`, `account-passphrase`,
`account-reset`, `account-sessions`, `account-signout`) all redirect to `/account` in the signed-out profiles,
confirming the redirect guard (`Q3-1-12` tracks a signed-in capture).

### shell

| Slug | Route | States: widths and themes |
|---|---|---|
| `about` | `/about` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `about-licenses` | `/about/licenses` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `account` | `/account` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L · **small** 320D · **text200** 320D² 390D² |
| `account-delete` | `/account` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `account-kit` | `/account` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `account-passphrase` | `/account` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `account-recover` | `/account/recover` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `account-reset` | `/account` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `account-sessions` | `/account` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `account-signin` | `/account/signin` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L · **offline** 1440D 390D |
| `account-signout` | `/account` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `account-signup` | `/account/signup` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L · **small** 320D · **text200** 320D² 390D² |
| `data` | `/data` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L · **small** 320D · **text200** 320D² 390D² |
| `diagnostics` | `/diagnostics` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L · **small** 320D · **text200** 320D² 390D² |
| `food` | `/food/2026-12-06` | **workout-bar-bottom** 1440D 390D |
| `more` | `/more` | **empty** 1440D 1440L 390D 390L · **error-route** 1440D 390D 390L · **loaded** 1440D 1440L 390D 390L · **numbers-light** 1440D 390D · **offline** 1440D 390D · **small** 320D · **text200** 320D² 390D² · **workout-bar-bottom** 1440D 390D |
| `not-found` | `/no-such-page` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `progress` | `/progress` | **workout-bar-bottom** 1440D 390D |
| `settings` | `/settings` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L · **small** 320D · **text200** 320D² 390D² |
| `settings-diary` | `/settings/diary` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `settings-equipment` | `/settings/equipment` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `settings-general` | `/settings/general` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L · **small** 320D · **text200** 320D² 390D² |
| `settings-privacy` | `/settings/privacy` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `settings-storage` | `/settings/storage` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `settings-training` | `/settings/training` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `settings-wellbeing` | `/settings/wellbeing` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `today` | `/today` | **empty** 1440D 1440L 390D 390L · **error-card** 1440D 390D · **loaded** 1440D 1440L 390D 390L · **loading** 1440D 390D · **numbers-light** 1440D 390D · **offline** 1440D 390D · **palette** 1440D · **palette-query** 1440D · **sheet-customize** 1440D 390D · **shortcuts** 1440D · **small** 320D · **text200** 320D² 390D² · **toast** 1440D 390D · **workout-bar** 1440D 390D · **workout-bar-bottom** 1440D 390D |

### food

| Slug | Route | States: widths and themes |
|---|---|---|
| `flow-log-food-from-search` | `/food/2026-12-06/add?q=chicken+breast&tab=search` | **flow-saved** 1440D 390D |
| `flow-log-recent-food` | `/food/2026-12-06/add?tab=recent` | **flow-saved** 1440D 390D |
| `flow-quick-add` | `/food/2026-12-06/add?tab=quick` | **flow-saved** 1440D 390D |
| `food` | `/food/2026-12-06` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `food-day` | `/food/2026-12-06` | **loaded-after-skeleton** 1440D 390D · **loading** 1440D 390D · **loading-chunk** 1440D 390D · **long** 1440D 390D · **numbers-light** 1440D 390D · **sheet-entry** 1440D 390D · **small** 320D · **text200** 320D² 390D² |
| `food-day-add-frequent` | `/food/2026-12-06/add?tab=frequent` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `food-day-add-mine` | `/food/2026-12-06/add?tab=mine` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `food-day-add-quick` | `/food/2026-12-06/add?tab=quick` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L · **multi-add** 1440D 390D · **multi-add-review** 1440D 390D · **small** 320D · **text200** 320D² 390D² |
| `food-day-add-recent` | `/food/2026-12-06/add?tab=recent` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L · **long** 1440D 390D |
| `food-day-add-search` | `/food/2026-12-06/add?tab=search` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L · **no-results** 1440D 390D · **no-results-offline** 1440D 390D · **results** 1440D 390D · **small** 320D · **text200** 320D² 390D² |
| `food-day-ask-ai` | `/food/2026-12-06/ask-ai` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `food-day-past` | `/food/2026-12-05` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `food-day-scan` | `/food/2026-12-06/scan` | **consent** 1440D 390D · **empty** 1440D 1440L 390D 390L · **error** 1440D 390D · **loaded** 1440D 1440L 390D 390L · **manual** 1440D 390D · **not-found** 1440D 390D |
| `food-day-scrolled` | `/food/2026-12-06` | **small** 320D · **text200** 320D² 390D² |
| `food-library-foods` | `/food/library/foods` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L · **small** 320D · **text200** 320D² 390D² |
| `food-library-foods-id` | `/food/library/foods/00000000-0000-4000-8000-000000000400` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `food-library-foods-new` | `/food/library/foods/new` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `food-library-meals` | `/food/library/meals` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `food-library-meals-id` | `/food/library/meals/00000000-0000-4000-8000-000000000402` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `food-library-meals-new` | `/food/library/meals/new` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `food-library-recipes` | `/food/library/recipes` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `food-library-recipes-id` | `/food/library/recipes/00000000-0000-4000-8000-000000000401` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `food-library-recipes-new` | `/food/library/recipes/new` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L · **small** 320D · **text200** 320D² 390D² |

### train

| Slug | Route | States: widths and themes |
|---|---|---|
| `flow-log-planned-set` | `/train/workout/00000000-0000-4000-8000-000000000200` | **flow-saved** 1440D 390D |
| `flow-start-workout` | `/train/workout/420db12c-3d44-4b4a-b3b1-51645b8ebc3a` | **flow-saved** 1440D 390D |
| `progress` | `/progress` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L · **numbers-light** 1440D 390D |
| `progress-exercise-id` | `/progress/exercise/fx%3ABarbell_Bench_Press_-_Medium_Grip` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `progress-nutrition` | `/progress/nutrition` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L · **numbers-light** 1440D 390D |
| `progress-strength` | `/progress/strength` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L · **small** 320D · **text200** 320D² 390D² |
| `progress-volume` | `/progress/volume` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `share-card` | `/train/workout/00000000-0000-4000-8000-000000000200` | **image** 1080D |
| `today-readiness` | `/today` | **loading-chunk** 1440D 390D · **sheet** 1440D 390D |
| `train` | `/train` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L · **numbers-light** 1440D 390D · **small** 320D · **text200** 320D² 390D² · **workout-bar** 1440D 390D · **workout-bar-bottom** 1440D 390D |
| `train-exercises` | `/train/exercises` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L · **workout-bar-bottom** 1440D 390D |
| `train-exercises-id` | `/train/exercises/fx:Barbell_Bench_Press_-_Medium_Grip` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L · **small** 320D · **text200** 320D² 390D² |
| `train-exercises-new` | `/train/exercises/new` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `train-history` | `/train/history` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L · **workout-bar-bottom** 1440D 390D |
| `train-programs` | `/train/programs` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L · **small** 320D · **text200** 320D² 390D² |
| `train-programs-id` | `/train/programs/00000000-0000-4000-8000-000000000100` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `train-programs-new` | `/train/programs/new?template=upperLower4` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `train-routines` | `/train/routines` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `train-routines-id` | `/train/routines/00000000-0000-4000-8000-000000000101` | **empty** 1440D 1440L 390D 390L · **error-chunk** 1440D 390D · **loaded** 1440D 1440L 390D 390L · **loading-chunk** 1440D 390D · **small** 320D · **text200** 320D² 390D² |
| `train-routines-new` | `/train/routines/new` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `train-workout-active` | `/train/workout/00000000-0000-4000-8000-000000000200` | **active** 1440D 390D · **dialog-discard** 1440D 390D · **keypad** 390D · **long** 1440D 390D · **menu-exercise** 1440D 390D · **rest-timer** 1440D 390D · **sheet-add-exercise** 1440D 390D · **sheet-finish** 1440D 390D · **sheet-plates** 1440D 390D · **small** 320D · **text200** 320D² 390D² |
| `train-workout-past` | `/train/workout/00000000-0000-4000-8000-000000000300` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L · **small** 320D · **text200** 320D² 390D² |

### body

| Slug | Route | States: widths and themes |
|---|---|---|
| `body` | `/body` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L · **numbers-light** 1440D 390D · **small** 320D · **text200** 320D² 390D² |
| `body-photos` | `/body/photos` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `check-in` | `/check-in` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L · **numbers-light** 1440D 390D · **small** 320D · **text200** 320D² 390D² |
| `onboarding-focus` | `/onboarding/focus` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `onboarding-goal` | `/onboarding/goal` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `onboarding-profile` | `/onboarding/profile` | **empty** 1440D 1440L 390D 390L · **error-chunk** 1440D 390D · **loaded** 1440D 1440L 390D 390L · **small** 320D · **text200** 320D² 390D² |
| `onboarding-program` | `/onboarding/program` | **empty** 1440D 1440L 390D 390L · **error-chunk** 1440D 390D · **loaded** 1440D 1440L 390D 390L · **small** 320D · **text200** 320D² 390D² |
| `onboarding-summary` | `/onboarding/summary` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `onboarding-units` | `/onboarding/units` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `root` | `/welcome, /today` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L |
| `targets` | `/targets` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L · **numbers-light** 1440D 390D · **small** 320D · **text200** 320D² 390D² |
| `welcome` | `/welcome` | **empty** 1440D 1440L 390D 390L · **loaded** 1440D 1440L 390D 390L · **small** 320D · **text200** 320D² 390D² |

## Known items (spec deliverable 2)

Every known item has at least one image; the auditors judge them. The same list, with thumbnails, is on
`.shots/Q3/index.html`.


| Known item | Images |
|---|---|
| Q3-1 /today scrolled to the bottom with the workout bar | `shell/today__workout-bar-bottom-dark__1440.png`<br>`shell/today__workout-bar-bottom-dark__390.png` |
| Q3-1 page header below 42rem | `shell/today__text200-dark__320.png`<br>`shell/today__text200-dark__390.png` |
| Q3-1 sync badge on its own row (/account) | `shell/account__empty-dark__1440.png`<br>`shell/account__empty-dark__390.png`<br>`shell/account__empty-light__1440.png`<br>`shell/account__empty-light__390.png`<br>`shell/account__loaded-dark__1440.png`<br>`shell/account__loaded-dark__390.png`<br>`shell/account__loaded-light__1440.png`<br>`shell/account__loaded-light__390.png`<br>`shell/account__text200-dark__320.png`<br>`shell/account__text200-dark__390.png` |
| Q3-1 sync badge on its own row (/more) | `shell/more__empty-dark__1440.png`<br>`shell/more__empty-dark__390.png`<br>`shell/more__empty-light__1440.png`<br>`shell/more__empty-light__390.png`<br>`shell/more__loaded-dark__1440.png`<br>`shell/more__loaded-dark__390.png`<br>`shell/more__loaded-light__1440.png`<br>`shell/more__loaded-light__390.png`<br>`shell/more__text200-dark__320.png`<br>`shell/more__text200-dark__390.png` |
| Q3-1 tab bar labels at 320 with 200% text | `shell/today__text200-dark__320.png`<br>`shell/today__text200-dark__390.png` |
| Q3-2 /food sticky header at 390 with 200% text | `food/food-day-scrolled__text200-dark__320.png`<br>`food/food-day-scrolled__text200-dark__390.png` |
| Q3-2 K61 water panel while the diary loads | `food/food-day__loading-dark__390.png` |
| Q3-2 K66 desktop diary during its loading skeleton | `food/food-day__loading-dark__1440.png` |
| Q3-3 /progress/strength at 320 with 200% text | `train/progress-strength__text200-dark__320.png`<br>`train/progress-strength__text200-dark__390.png` |
| Q3-3 /train/exercises/new CustomExerciseEditor | `train/train-exercises-new__empty-dark__1440.png`<br>`train/train-exercises-new__empty-dark__390.png`<br>`train/train-exercises-new__empty-light__1440.png`<br>`train/train-exercises-new__empty-light__390.png`<br>`train/train-exercises-new__loaded-dark__1440.png`<br>`train/train-exercises-new__loaded-dark__390.png`<br>`train/train-exercises-new__loaded-light__1440.png`<br>`train/train-exercises-new__loaded-light__390.png` |
| Q3-3 /train/programs page header | `train/train-programs__empty-dark__1440.png`<br>`train/train-programs__empty-dark__390.png`<br>`train/train-programs__empty-light__1440.png`<br>`train/train-programs__empty-light__390.png`<br>`train/train-programs__loaded-dark__1440.png`<br>`train/train-programs__loaded-dark__390.png`<br>`train/train-programs__loaded-light__1440.png`<br>`train/train-programs__loaded-light__390.png`<br>`train/train-programs__text200-dark__320.png`<br>`train/train-programs__text200-dark__390.png` |
| Q3-3 ExerciseDetailView fact labels | `train/train-exercises-id__empty-dark__1440.png`<br>`train/train-exercises-id__empty-dark__390.png`<br>`train/train-exercises-id__empty-light__1440.png`<br>`train/train-exercises-id__empty-light__390.png`<br>`train/train-exercises-id__loaded-dark__1440.png`<br>`train/train-exercises-id__loaded-dark__390.png`<br>`train/train-exercises-id__loaded-light__1440.png`<br>`train/train-exercises-id__loaded-light__390.png`<br>`train/train-exercises-id__text200-dark__320.png`<br>`train/train-exercises-id__text200-dark__390.png` |
| Q3-3 K62 readiness prompt sheet while its chunk is held | `train/today-readiness__loading-chunk-dark__1440.png`<br>`train/today-readiness__loading-chunk-dark__390.png` |
| Q3-3 WorkoutKpiStrip at 320 with 200% text | `train/train-workout-active__text200-dark__320.png`<br>`train/train-workout-active__text200-dark__390.png`<br>`train/train-workout-past__text200-dark__320.png`<br>`train/train-workout-past__text200-dark__390.png` |
| Q3-3 exercise detail title repeated (header and hero) | `train/train-exercises-id__empty-dark__1440.png`<br>`train/train-exercises-id__empty-dark__390.png`<br>`train/train-exercises-id__empty-light__1440.png`<br>`train/train-exercises-id__empty-light__390.png`<br>`train/train-exercises-id__loaded-dark__1440.png`<br>`train/train-exercises-id__loaded-dark__390.png`<br>`train/train-exercises-id__loaded-light__1440.png`<br>`train/train-exercises-id__loaded-light__390.png` |
| Q3-3 routine editor slot name at 390 | `train/train-routines-id__empty-dark__1440.png`<br>`train/train-routines-id__empty-dark__390.png`<br>`train/train-routines-id__empty-light__1440.png`<br>`train/train-routines-id__empty-light__390.png`<br>`train/train-routines-id__loaded-dark__1440.png`<br>`train/train-routines-id__loaded-dark__390.png`<br>`train/train-routines-id__loaded-light__1440.png`<br>`train/train-routines-id__loaded-light__390.png`<br>`train/train-routines-id__text200-dark__320.png`<br>`train/train-routines-id__text200-dark__390.png` |
| Q3-3 workout bar over the Train hub Resume card and last list rows | `train/train__workout-bar-bottom-dark__1440.png`<br>`train/train__workout-bar-bottom-dark__390.png`<br>`train/train__workout-bar-dark__1440.png`<br>`train/train__workout-bar-dark__390.png` |
| Q3-4 /body "Measurements" title at 320 with 200% text | `body/body__text200-dark__320.png`<br>`body/body__text200-dark__390.png` |
| Q3-4 onboarding ProfileFields chunk failure falls back to the route error screen | `body/onboarding-profile__error-chunk-dark__1440.png`<br>`body/onboarding-profile__error-chunk-dark__390.png` |
| Q3-4 onboarding ProgramOnboardingStep chunk failure falls back to the route error screen | `body/onboarding-program__error-chunk-dark__1440.png`<br>`body/onboarding-program__error-chunk-dark__390.png` |

## Taps and time (flows)

From the first full run; `.shots/Q3/index.html` shows the numbers of the latest run. `Taps` counts taps
only; typing is listed in the steps. The design README §3 counts "type energy and tap Add" as one interaction, so
quick add is 2 interactions.


| Flow | Project | Taps | Budget | ms | Steps |
|---|---|---|---|---|---|
| log-food-from-search | desktop-chromium | 3 | no budget (reference) | 1298 | tap: Log food (Today quick action); tap: the Search tab; type: chicken breast; tap: the + quick-log button on the first result |
| log-food-from-search | iphone-webkit | 3 | no budget (reference) | 870 | tap: Log food (Today quick action); tap: the Search tab; type: chicken breast; tap: the + quick-log button on the first result |
| log-planned-set | desktop-chromium | 1 | 1 tap | 140 | tap: the set row check (Set 1, Barbell Bent-Over Row) |
| log-planned-set | iphone-webkit | 1 | 1 tap | 218 | tap: the set row check (Set 1, Barbell Bent-Over Row) |
| log-recent-food | desktop-chromium | 2 | ≤ 3 taps | 1265 | tap: Log food (Today quick action); tap: the + quick-log button on the first recent food |
| log-recent-food | iphone-webkit | 2 | ≤ 3 taps | 836 | tap: Log food (Today quick action); tap: the + quick-log button on the first recent food |
| quick-add | desktop-chromium | 2 | ≤ 2 interactions | 879 | tap: Quick add (Today quick action); type: energy 350 kcal; tap: Add |
| quick-add | iphone-webkit | 2 | ≤ 2 interactions | 638 | tap: Quick add (Today quick action); type: energy 350 kcal; tap: Add |
| start-workout | desktop-chromium | 1 | ≤ 2 taps | 611 | tap: Start Upper A (Today card) |
| start-workout | iphone-webkit | 1 | ≤ 2 taps | 746 | tap: Start Upper A (Today card) |

## README set

Written to `docs/design/screenshots/` only with `Q3_README=1` (each JPEG at most 200 KB; quality 80 at device scale
when it fits). L1 uses them as they are, with this alt text.

| File | Alt text |
|---|---|
| `today-iphone.jpg` | Castiron's Today screen on an iPhone, dark theme: quick actions to log food, quick add, add water, scan a barcode, start a workout and log weight, the weekly check-in card, a tip to add Castiron to the Home Screen, and the Nutrition ring with 979 kcal left. |
| `food-diary-iphone.jpg` | The food diary on an iPhone, light theme: a ring with 979 kcal left, protein, carbs, fat and fiber bars against their targets, the last seven days as a bar chart, and the Sections and Timeline switch. |
| `workout-logger-iphone.jpg` | The workout logger on an iPhone, dark theme: Upper A with duration, volume and sets counters, three completed bench press sets of 87.5 kg for 5, and the bent-over row's sets ready to log. |
| `strength-iphone.jpg` | Strength Score on an iPhone, light theme: 381, Intermediate, marked as heuristic estimates, above a 12-week line chart that rises from 308 to 381. |
| `body-iphone.jpg` | Body on an iPhone, dark theme: the 30-day weight trend chart, trend 82.9 kg and down 0.4 kg in 7 days, above the table of recent weigh-ins. |
| `food-search-iphone.jpg` | Adding food to dinner on an iPhone, light theme: the Recent tab lists recently logged foods with a USDA source label, serving, calories and usual time, each with a one-tap add button. |
| `today-desktop.jpg` | Today on desktop, light theme: the sidebar, a row of quick actions, the weekly check-in, Nutrition with macro bars, water, and the weight trend and progress cards in the right column. |
| `food-diary-desktop.jpg` | The food diary on desktop, dark theme: the calorie ring and macro bars, the last seven days, and breakfast entries with their calories. |
| `workout-logger-desktop.jpg` | The workout logger on desktop, light theme: the set tables on the left and, on the right, the bench press history with personal records, the last three sessions and the muscle map. |
| `progress-desktop.jpg` | The Progress overview on desktop, dark theme: Strength Score 381, weekly volume of 117 hard sets, seven days of nutrition, and the body weight trend chart. |
| `routine-editor-desktop.jpg` | The routine editor on desktop, light theme: Upper A, about 40 minutes, with a front and back muscle map shaded by session volume and the hard sets per muscle. |
| `check-in-desktop.jpg` | The weekly check-in on desktop, dark theme: this week's weight trend, average intake and expenditure next to the proposed targets, with Accept and Keep current. |
