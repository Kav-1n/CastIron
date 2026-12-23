# NAV-RACE: scroll jump when going back, and one unreliable test

Branch `Kav1n/nav-race` from `a01f133d`. Both faults are described in `WARM-START-review.md` (last section).

## 1. A restore ignored input made before its code had loaded (`c8e4d52e`)

- `app/navStack.ts` now owns the cancel listeners. Every change of the pending restore goes through `setRestore`,
  so the listeners exist exactly while a restore is pending (Back, Forward, reload, new navigation, data wipe,
  detach).
- Keys, pointer, wheel and touch cancel from the moment the restore is set.
- `focusin` cancels from two frames after the destination is drawn, or when the restore code starts, whichever is
  first. Before that the app moves focus itself: a field with `autoFocus` (`react-aria` focuses in an effect), a
  closing dialog returning focus. Cancelling on those would stop an ordinary Back from restoring. A person cannot
  focus a control without a touch, click or key, which counts at once; screen-reader focus moves in the first two
  frames are the only input not counted.
- `navRestore.ts` lost its own listeners and the `restoring` flag: `clearRestore()` removes the listeners before
  the restore moves focus.
- Tests: `navStack.test.ts` (input before the restore code runs, focus counted only once watched, listeners
  removed) and two `[NAV-RACE]` cases in `nav-back.spec.ts` that hold the `navRestore` chunk.

Old app code with the new specs: all 6 held-chunk runs (2 cases, 3 projects) failed. With the fix all 6 passed.

## 2. `targets-editor` B16-F1: cards revealed before the summary bar dropped (`0268468e`)

The test now waits for `targets-mobile-summary` to be `position: static` after it scales the text. Old test on this
build: 1 failure in 12 runs (iPhone WebKit).

Not reported as an app fault. A temporary probe measured the drop after the text size changes: 2 frames in every
run (12 of 12). Those frames took 0.6–1 s in headless iPhone WebKit at 200% text, 0.2–0.5 s in desktop WebKit and
under 0.11 s in Chromium, so the slowness is the test machine's rendering. A person would have to Tab into the
radios within two frames of the change. Not checked on a real iPhone.

## Checks

| Check | Result |
|---|---|
| Prettier on the changed files, `npm run typecheck`, `LINT_BASE=a01f133d npm run lint:changed` | pass |
| `vitest run apps/web/src/app --maxWorkers=2` | 139 passed; after a last test edit, `navStack.test.ts` 30 passed |
| `npm run build`, `npm run check:bundle` | pass, 14.34 KB under the 200 KB budget |
| `nav-back`, `nav-backlinks`, `nav-exercise-links`, `page-header*`, `targets-editor` (3 projects) | 145 passed, 11 skipped by the specs |
| `targets-editor` B16-F1, `--repeat-each=4` over 3 projects | 12 of 12 passed |
| `nav-headers`, `shell` (3 projects) | 186 passed |

Browser runs went through `~/orca/shared/heavy.sh`. Not run: full E2E, full CI, unit coverage, speed measurements.

## Left open

- A trackpad or edge-swipe Back whose momentum still sends `wheel` or touch events after the history entry changes
  would now cancel the restore a little earlier than before (the old code already did once the chunk had loaded).
  Not reproduced or tested.
