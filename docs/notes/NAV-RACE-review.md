# NAV-RACE review

Range `a01f133d..dd9e4c26`, branch `Kav1n/nav-race-review`, 2026-12-23. No code changed; this note only.

## Verdict: PASS WITH NITS

Both fixes do what they claim. No blocking or major finding.

## Nits (none needs a change before merge)

1. **Low. Input during the route load now also moves the page to the top and focuses `main`.** By code reading, not
   reproduced. `app/navStack.ts:264-267` clears the restore on the first input; if that happens before the Shell's
   route effect runs, `app/Shell.tsx:617-620` no longer sees a pending restore and runs the forward-navigation
   branch. The old listeners were attached only after the page had rendered. The page is not drawn yet in that window,
   so the cost is focus: a key or tap on the sidebar or tab bar there ends with focus on `main`.
2. **Low. Focus is not counted "from the first moment".** `app/navStack.ts:552-557`: between Back and two frames after
   the draw (or the chunk load, if earlier), `focusin` is ignored, so a screen-reader focus move in that window does
   not cancel. Wheel, touch, pointer and key count at once. This is a reasonable trade for autofocus.
3. **Low. A page that focuses something late can cancel the restore on the first Back of a session.** Same lines. Only
   when the focus lands more than two frames after the draw and before the `navRestore` chunk arrives; the old code
   restored in that case. Once the chunk is cached, old and new behave the same. The two frames are counted in frames,
   so a slow phone stretches them too; work that waits for data or a lazy part is not covered by any frame count. Not
   seen on 14 pages with the chunk held 1.2 s. Not checked on a real iPhone.
4. **Low, older than this change. Scrolls with no wheel, touch, pointer or key event are not seen** (`app/navStack.ts:38`):
   a scrollbar drag or an assistive-technology scroll. Not tested.
5. **Low, from the author's note.** Trackpad or edge-swipe momentum sending `wheel` after Back would cancel the
   restore. The old code did the same once the chunk had loaded. Not testable here.

## Looked for, not found

- **Listeners left behind.** Every change of the pending restore goes through `setRestore` (`app/navStack.ts:260`),
  which stops the previous watch first; `detach` and `clear` use it. The delayed `watchRestoreFocus` calls check the
  pending object's identity. Six quick back/forward pairs at 0-75 ms gaps left 0 of the stack's listeners.
- **The app's own scroll taken for the user's.** `scroll` is not listened to; `scrollTo`/`scrollIntoView` fire none of
  the listed events. `runRestore` clears the listeners before it moves focus.
- **Targets test (`0268468e`).** The added line only waits for `position: static`; the overlap assertions are
  unchanged. With `revealRadioCard` turned off it failed on all 3 projects (ring bottom 545 to 586 px, tab bar top
  487).

## Checks

| Check | Result |
|---|---|
| New `nav-back` `[NAV-RACE]` cases on the old `navStack.ts`/`navRestore.ts`, 3 projects | 6 of 6 failed (restore ran) |
| `targets-editor` B16-F1 with the card reveal turned off, 3 projects | 3 of 3 failed |
| New `navStack.test.ts` cases on the old code | 5 of 5 failed, 25 others passed |
| `nav-back` and `targets-editor` on the branch, 3 projects | 100 passed, 11 skipped by the specs |
| Own probe, iphone-webkit at 420 px height: Back on 14 pages, normal, reduced motion, chunk held 1.2 s | 42 of 42 restored scroll (some pages had little or nothing to scroll: `/data`, `/food/library` at 0) |
| Own probe: quick back and forward | 0 listeners left |
| `npm run typecheck`, Prettier on the changed files, `LINT_BASE=a01f133d npm run lint:changed` | pass |
| `vitest run apps/web/src/app --maxWorkers=2` | 13 files, 139 passed |

Browser runs went through `~/orca/shared/heavy.sh`, both under 15 minutes. The temporary probe spec and source edits
were removed. Not run: full E2E, full CI, real iPhone.
