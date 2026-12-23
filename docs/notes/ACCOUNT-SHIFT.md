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
  text size. The cost is blank space under a short value where the longest one wraps further: one line at 320 px, and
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
