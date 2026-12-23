# ACCOUNT-SHIFT: follow-ups from LOST-CLICK

Branch `Kav1n/account-shift`, from `31fc9331`. One commit per fix:

| Commit | Change |
|---|---|
| `376adcb2` | `/account` reads the stored settings itself and draws everything from the kit card down only once they are read |
| `aff87768` | The storage meter keeps one height for every value (`MeterBar` `reserveValueTexts`) |
| `778afdf4` | A failed or rejected summary request says "Storage use couldn't be loaded" |
| `5ebf38b1` | Test support: `signInViaUi` waits for the figure; `dismissToasts` fails a click that does nothing |

## Choices

- **Kit card.** The wrong line came from `useSettings()`, which starts from the boot snapshot. The status card above
  still appears at once; the kit card, the reminder line, the account rows and the text below them appear together. So
  there is nothing below to move. If another write holds `settings` for long, those rows wait for it.
  `KitCheckTodayCard.tsx` now also exports `KitCheckCard`, which takes the value; Today behaves as before.
- **Meter.** The longest text the quota allows and the two status texts are laid invisibly in the same cell as the real
  value (as CSS generated content, so they are not page text). The height is that of the longest at every width and
  text size. The cost is blank
  space where the longest one wraps further than a short value. It sits **between "Encrypted storage" and the value**
  (the value is placed at the bottom of its box, by the bar), not under the value: one line at 320 px, and
  more at 200 % text. At 390 px and 1440 px with 100 % text there is none, and the old spare line is gone. On phones the
  value now always sits under the label.

## Fails before, passes after

| Test | On `31fc9331`'s app code |
|---|---|
| Unit: kit card and rows with the settings read held (old and recent kit check) | 2 failed |
| Unit: error result, rejected request | 2 failed |
| E2E `[ACCOUNT-SHIFT]` meter height (320, 390, 1440 px; 100 and 200 % text) | 3 projects failed (53 → 74 px, 141 → 183 px at 320 px) |
| E2E `dismiss-toasts`: a click that does nothing | 3 projects failed (the old helper passed it) |

## Checks (on `5ebf38b1`)

| Check | Result |
|---|---|
| `format:check`, `typecheck`, `lint` | pass |
| `vitest run apps/web/src/features/account apps/web/src/ui --maxWorkers=2` | 19 files, 143 passed |
| `npm run build`, `check:bundle` | pass, 14.35 KB gzip headroom |
| `account-flows`, `dismiss-toasts`, `journeys/account-sync`, `account-safety`, `nav-back`, three projects, `--retries=0` | 99 passed, 9 skipped by the specs |
| `journeys/data-portability` (uses `signInViaUi`), three projects, `--retries=0` | 3 passed |

Not run: full `npm run ci`, the whole unit suite, `e2e/visual/q3-1s-signed-in.visual.ts`, a real iPhone, VoiceOver.

## Screenshots (not committed)

In this worktree, `.shots/ACCOUNT-SHIFT/before/` and `.shots/ACCOUNT-SHIFT/after/`, same names in both:
`{loaded,long,failed}-{320,390,1440}-100-{light,dark}.png` and `{loaded,long,failed}-320-200-{light,dark}.png`.
"long" is a stubbed large value; "failed" is an aborted request (before the fix it reads "not loaded yet"). The
temporary spec that took them reported the aborted request as a console error; it was removed.

## Left open

- The Today kit card still starts from `useSettings()`, so it has the same stale start there (not in this task).
- Going offline still removes the meter and adds a banner, which moves the page (unchanged).

## Second round: review findings (branch `Kav1n/account-shift-2`, from `24fbd9f9`)

Code tip `fe065fcc`. Commits:

| Commit | Change |
|---|---|
| `2ed79c6e` | fix(account): the status line keeps its room when the sync status arrives |
| `74858558` | fix(account): the Today kit card starts from the stored settings |
| `29f6e613` | test(account): wait for the settings read before looking for the kit reminder |
| `0e42295e` | perf(ui): keep ReservedText in Progress.tsx, so Today loads no extra chunk |
| `a729827a` | fix(account): both status lines keep their room through the whole load |
| `fe065fcc` | test(account): accept any queued count in the status card test |

### 1. Status card moved while loading (320 px, 200 % text): fixed

- The line first reads the default "Waiting for first sync" (two lines), then "Synced just now" (one): 42 px up.
- A second movement had the same effect the other way: while a queued change uploads, "Device: …" becomes
  "1 local change queued", which wraps to two lines: 42 px down.
- Both lines now keep the room of what they can read during a load. The text column has a width that does not follow its
  text, so "Sync now" does not change rows.
- **Look:** blank space appears where a reserved text wraps further than the shown one. At 320 px and 100 % text there
  is one blank line under "Device: iPhone". At 390 px and 1440 px with 100 % text nothing changes.
- Test `[ACCOUNT-SHIFT] the status card keeps its height while the sync status loads` forces default, syncing and synced
  in order. On the old app code, three projects: 577 → 619 px while syncing and 577 → 535 px once synced. With the fix:
  15 of 15 passed (`--repeat-each=5`).
- My first version of this fix and its test were wrong: the test failed before and after for the second movement, which
  I had not understood, so its first "fails before" result did not show the 42 px shrink. The run above replaces it.

### 2. Header moves 48 px at 390 px: cause found, **not fixed** (affects many pages)

- Cause: the web font swap, not a late back label. In Chromium the title is 148.8 px wide in the fallback font
  ("Figtree Fallback") and 156.8 px in Figtree. With the back link "Create account" (142 px), the 44 px sync badge and
  two 8 px gaps the row then needs about 358.8 px of 358, so the title drops under the back link and the header grows
  from 69 to 117 px.
- Forced: holding `*.woff2` and then releasing it moves the heading from y = 21 to y = 69 (desktop Chromium, 390 px).
  WebKit did not wrap (155.2 px). It needs a load where the font is not there yet at first paint.
- A fix belongs in the shared fallback font (`apps/web/src/app/styles.css`, all text) or the shared `PageHeader`
  (24 files use it), so I stopped here as asked. Options: (a) tune the fallback's `size-adjust` for bold titles, which
  narrows the difference but leaves other borderline widths; (b) preload the font in `index.html`, which makes the late
  swap rarer but not impossible; (c) make the header's wrapping independent of text width, which changes its look.

### 3. Today kit card started from the boot snapshot: fixed

- The card now reads the settings row beside the identity it already waited for, and draws nothing (and keeps its
  reserved slot) until both are read. No other card waits for it.
- Unit test `KitCheckTodayCard.test.tsx` holds the settings read (verified since boot, gone old since boot, old all
  along): 3 failed before, pass now.
- Left: the boot-time hint that reserves the slot still comes from the snapshot, so after a kit check in the same
  session Today keeps an empty slot until the row is read, then closes it.

### Start-up (`npm run perf:startup`, old and new builds alternated, 3 rounds, 30 warm samples each)

| Project | Old: warm median, slow samples | New: warm median, slow samples |
|---|---|---|
| Desktop Chromium | 319 ms, 11 of 30 | 314 ms, 8 of 30 |
| iPhone WebKit | 575 ms | 576 ms |

Cold p50 per round: Chromium 1055–1070 ms old, 1049–1065 new; WebKit 1463–1488 old, 1468–1492 new. Desktop warm start
has two speeds (about 310 and 545 ms) in both builds. The perf data has no account, so it does not draw the kit card.
An earlier version put `ReservedText` in its own file; the extra chunk under `MeterBar` sent desktop warm start to the
slow speed in 3 of 3 rounds (about 540 ms against 300–340), so it lives in `Progress.tsx`.

### Also

- One account unit test looked for the kit reminder before the settings were read (a race from the first fix). It now
  waits.
- The meter note above is corrected: its blank space is between the label and the value.

### Checks (code of `fe065fcc`)

| Check | Result |
|---|---|
| `format:check`, `typecheck`, `lint` | pass |
| All unit tests, `vitest run --maxWorkers=2` | 359 files, 5280 passed, 3 skipped |
| `npm run build`, `check:bundle` | pass, 14.35 KB gzip headroom |
| `account-flows`, `journeys/account-sync`, `nav-back`, `ui-refresh-today`, `nutrition-today`, `account-safety`, `dismiss-toasts`, three projects, `--retries=0` | 135 passed, 15 skipped by the specs |

Not run: full `npm run ci`, a real iPhone, VoiceOver. Screenshots (not committed): `.shots/ACCOUNT-SHIFT/after2/`;
start-up logs and samples: `.shots/ACCOUNT-SHIFT/perf/`.
