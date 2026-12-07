# B5c — Nutrition: Ask your AI (FD-11) — hand-off note

## Outcome
Ask your AI is built as ADR-0008 option 1: the user takes or picks a meal photo, Castiron re-encodes it in memory
(JPEG, long edge ≤ 2,048 px, no EXIF), copies the fixed prompt and opens the share sheet (or copies the photo on
desktop, or offers Save photo and links), the user pastes the assistant's answer back, core's
`extractAssistantFoodLines` turns it into lines, and B5a's Multi-Add review matches and saves them with an
`AI estimate` chip on every row, `flags.estimated: true` and one shared `group { id, label: 'AI estimate' }`. Castiron
calls no AI service and makes no request in the flow; the photo is never stored, synced or uploaded.

Branch `Kav1n/b5c-ask-ai`. Commits after the laptop work (`b99ef1d` core extractor, `f47744d` wip snapshot):
`04a0126` (component, entry, save and route tests; type and lint fixes), `6ce42aa` (merge of integration at
`15be32f`, which includes the B5a polish 971576a, K30 and K34; no conflicts), `f8eeaee` (E2E selector fixes), then
this note.

## Files
New, all under `apps/web/src/features/nutrition/ask-ai/`:
- `AskAiPage.tsx` (route component `AskAiRoute`, page shell, heading, notice gate, steps, review),
  `PrivacyNotice.tsx`, `StepSection.tsx`, `PhotoStep.tsx`, `AskStep.tsx`, `PasteStep.tsx`, `AskAiReview.tsx`;
- `photo.ts` (`fitWithin`, `preparePhoto`, `toPng`, `browserPhotoDeps`), `usePhoto.ts`, `flow.ts` (`chooseAskFlow`,
  `probeCanShareFiles`, platform checks), `linkButton.ts`, `copy.ts` (every string), `routes.tsx` (eager route
  definition + `parseAskAiSearch`; the page itself is lazy);
- tests: `flow.test.ts`, `photo.test.ts`, `prompt.test.ts`, `routes.test.ts`, `AskAiPage.test.tsx`,
  `AskAiEntry.test.tsx`, `AskAiSave.test.tsx`, and fakes in `test/support.tsx`.

New in core: `packages/core/src/text/assistant-reply.ts` (+ `.test.ts`), exported from `packages/core/src/text/index.ts`.

Additive edits: `features/nutrition/routes.tsx`, `add/AddFoodPage.tsx`, `add/MultiAddPanel.tsx` (see Seam),
`lib/storage.ts` + `storage.test.ts` (device key `castiron.askAi.noticeSeen` in `DEVICE_KEYS`).

E2E: `e2e/nutrition-ask-ai.spec.ts` and helpers `e2e/fixtures/nutrition/ask-ai/{jpeg,mocks,photo,shots}.ts`.

## Seam (route and B5a edits)
- **Route:** `askAiRoute(dayRoute)` in `ask-ai/routes.tsx` creates `/food/$day/ask-ai` with
  `staticData: { foodLayout: 'pane' }`, `validateSearch: parseAskAiSearch` (only `section`, ≤ 200 chars; every other
  key dropped) and `lazyRouteComponent(() => import('./AskAiPage'), 'AskAiRoute')`. `features/nutrition/routes.tsx`
  adds it to `DAY_CHILD_ROUTES = [addRoute, askAiRoute]`, so it is a child of the diary day exactly like Add Food: the
  diary's right-hand pane on desktop, full screen on iPhone. The integration doc comment naming Ask AI as a pane child
  is kept.
- **Router-state flags** (`HistoryState` in `routes.tsx`): `quickMode: 'multi'` (B5a's, already present; Describe
  instead sets it to open Multi-Add with focus in its box) and new `focusAskAi?: boolean` (Back and Not now set it:
  the Quick tab opens with focus on the Ask AI link).
- **`add/AddFoodPage.tsx` (Quick tab):** ends the `Quick Add | Multi-Add` row with an `Ask AI` link
  (`ASK_AI_BUTTON_TEXT`, accessible name `Ask AI about a meal photo`) whose href carries only `?section=`; a plain
  click goes through the router, a modified click is left to the browser; reads `focusAskAi` and focuses the link.
  No polish change was made; the polish's error states with Try again and `isDisabled` buttons are untouched.
- **`add/MultiAddPanel.tsx`:** one new optional prop on `MultiAddReview`: `estimateChip?: string`. When set, every row
  shows that chip and the row's accessible name gains it. Unset, B5a's review renders exactly as before, and B5a's
  tests pass unchanged.
- **Save:** no new save option was needed. `logEntries(items, where)` in `features/nutrition/data.ts` already accepts
  `placement.group` and `placement.flags`, so `AskAiReview` passes `{ flags: { estimated: true }, group: { id: uuid,
  label: 'AI estimate' } }` and B5a's Undo toast does the rest.

## Exports added to `features/nutrition/index.ts`
None (none expected).

## Spec vs code differences
- The spec expected a save option on B5a's review; the code needed only `estimateChip?: string`, because
  `logEntries` already takes `group` and `flags` (above).
- `ask-ai/routes.tsx` has its own search parser (`SECTION_MAX = 200`, the same cap as `SEARCH_PARAM_MAX`) instead of
  importing from `../routes`, because `../routes` imports `ask-ai/routes` (it would be a cycle).
- The page title is the page `h1` on iPhone and an `h2` in the desktop pane (the diary's `h1` is beside it); the steps
  continue the levels.
- Router flag is `HistoryState.focusAskAi` (the spec did not fix a name).
- A review row's accessible name is `Line N , AI estimate` (B5a's row label and the chip; the space before the comma
  comes from B5a's label).
- `StepSection` puts an explicit `{' '}` between the sr-only `Step N of M:` prefix and the title: the accessible-name
  algorithm drops the prefix's trailing space otherwise (`Step 1 of 3:Photo`).
- Screenshots: `e2e/fixtures/nutrition/ask-ai/shots.ts` captures in desktop-chromium only, at both 390 × 844 and
  1440 × 900, for the reason `fixtures/nutrition/shots.ts` gives (WebKit's screenshot path injects a `<style>` the
  CSP refuses and the console guard fails the test). The spec asked for 390 × 844 from iphone-webkit.
- Offline test: the app's diagnostics ring (`<db>/diagnostics`, ARCHITECTURE §17) can take a background log line while
  the browser is offline (seen on desktop-chromium and both WebKit projects). The spec says to leave such a store out
  and name it: it is left out of the before-`Add all` IndexedDB comparison. Ask your AI never logs.

## Story → test table (FD-11 AC)
Unit/component tests are in `apps/web/src/features/nutrition/ask-ai/` unless a path says otherwise; E2E titles are in
`e2e/nutrition-ask-ai.spec.ts` (every title starts with `[FD-11]`).

| AC clause | Unit / component | E2E |
|---|---|---|
| Photo re-encoded on device: no EXIF/GPS | `photo.test.ts` preparePhoto (JPEG File, white background, decode with EXIF orientation applied) | share flow "copies the prompt, shares an EXIF-free upright photo…" (JPEG walk: no APP1, `FF D8` start, orientation applied, 1365 × 2048 ± 1); copy-photo "…saves the JPEG…" (saved JPEG walk) |
| Long edge ≤ 2,048 px | `photo.test.ts` fitWithin + "draws at most 2,048 px…", "never upscales" | same share-flow test (decoded size) |
| Kept in memory only; never stored, synced or uploaded | `AskAiPage.test.tsx` "keeps nothing but the notice key…", "revokes the URL on unmount", Remove/new pick revoke; `AskAiSave.test.tsx` stored entries hold no blob | offline test: storage diff (only the notice key before Add all; after it only `castiron/diaryEntries` and `castiron/meta`, no Blob/File/ArrayBuffer/typed array in changed records) |
| No network request in the flow | `AskAiPage.test.tsx` "makes no request of any kind" | offline test: `context.setOffline(true)`, every logged request same-origin, `blob:` or `data:` |
| Privacy notice before first use on each device | `AskAiPage.test.tsx` "Ask your AI: privacy notice" (5 tests, incl. storage that throws); `lib/storage.test.ts` key | "the notice shows on the first visit; Continue…remembered", "Not now opens the Quick tab on Ask AI…" |
| Share flow: Copy prompt & share photo copies a fixed prompt and opens the share sheet | `AskAiPage.test.tsx` share flow (same tap, file only, AbortError silent, failures assertive); `prompt.test.ts` (prompt text = content.md §5.1) | share flow tests (3) |
| Desktop copy-photo flow | `AskAiPage.test.tsx` copy-photo flow (7 tests); `flow.test.ts` chooseAskFlow | "copies a PNG photo and the prompt, saves the JPEG and links to the assistants" (PNG magic checked), "a blocked paste shows the desktop hint" |
| Copy prompt, Save photo, Describe instead remain as fallbacks | basic flow tests; "Copy prompt works before a photo exists"; "Describe instead opens Multi-Add on the Quick tab"; `AskAiEntry.test.tsx` quickMode multi | "a photo the browser cannot decode offers Choose another and Describe instead"; copy-photo test (Save photo download) |
| Pasted reply ≤ 10,000 chars; code block, list or table | `packages/core/src/text/assistant-reply.test.ts` (golden examples: code block, list, table, hedges, portion words, AI nutrition numbers, totals outside the block, limits); paste-step tests | share flow (the spec's answer → five rows), "an empty box, a too-long answer and an answer with no amounts…", "Control+Enter reads an answer typed into the box" |
| Becomes FD-8's review rows with skipped lines counted | `AskAiPage.test.tsx` review tests (skipped summary, disclosure, reasons, Search again, remove row) | share flow (five rows, "Skipped 1 line.") |
| Every row shows an "AI estimate" chip under the "off by about a third" banner | review tests (chip on every row, row name `Line N , AI estimate`, banner text) | share flow; axe in the review |
| Nothing saved until Add all; saved entries marked as estimates | saving tests (one write, `flags.estimated`, one group, second tap saves once, failed write keeps the review); `AskAiSave.test.tsx` (real repos: stored entries, one group, Undo removes all, a second save is its own group) | offline test (Add all → toast, diaryEntries changed) |
| Numbers-light (WB-2) holds | "shows no kcal or kJ anywhere in the page outside the box…" | "shows no kcal or kJ anywhere outside the answer box"; "passes axe in the review in Numbers-light mode" |
| Entry from Add Food → Ask AI | `AskAiEntry.test.tsx` (7 tests) | notice tests open it from the Quick tab |
| Accessibility | `AskAiPage.test.tsx` axe (notice, before/with photo, review, copy-photo, basic) | "passes axe in every state…" at 1440 × 900 and 390 × 844, Numbers-light review |

## Allowances
No `allowedConsoleErrors` anywhere in the spec, including the offline test (no shell `Failed to load resource` showed up).

## `ui/` and `lib/` candidates
- `StepSection` (a `section` with a numbered badge, an sr-only `Step N of M:` prefix and a heading at a given level).
- The skipped-lines disclosure in `AskAiReview.tsx` (summary line + Show/Hide button + list with reasons).
- The copy-status button in `AskStep.tsx` (a button whose status text shows and clears after four seconds,
  announced politely; failures assertive).
- A `role` option for `ui/Banner`: the estimate banner in `AskAiReview.tsx` is a hand-built info banner with
  `role="note"`, because `Banner` has no way to say it is neither a status nor an alert.
- `lib/`: the platform check behind the `<kbd>` hint (`shortcutHint()` in `PasteStep.tsx`: `⌘ Enter` on Apple
  platforms, `Ctrl Enter` elsewhere; the same test as `isMacPlatform()` in `app/commands.tsx`, which features may not
  import).

## Copy for content.md
Strings the docs don't give (all in `ask-ai/copy.ts`):
- `Back to Quick add` (accessible name of the page's Back button).
- `Lines that need a fix are left out until they match a food.` (repeats B5a's Multi-Add note).
- `Matching foods…` (while the search worker matches).
- `Couldn't match these foods. Choose Find foods to try again.` (search worker failed).
- Polite announcement when matching finishes: `{n} foods ready to add` or
  `{ready} of {total} foods ready. {n} need a fix.` (`reviewReadyAnnouncement`).

## Results
- **Unit (final CI, merged code):** 174 files, 3,325 passed, 3 skipped. Ask AI's own: 8 files in `ask-ai/` plus core's
  `assistant-reply.test.ts`; `src/features/nutrition` + `src/lib` alone: 379 passed.
- **Coverage:** all files 94.94 % statements / 96.31 % lines. `packages/core/src/text` 100 % lines;
  `features/nutrition/ask-ai` 95.27 % lines (`photo.ts` 80.28 %: `browserPhotoDeps`, the real canvas path, runs only
  in E2E). Thresholds (core ≥ 90 %, nutrition ≥ 80 %) pass.
- **E2E, this spec, in final CI:** desktop-chromium 16 passed; iphone-webkit 12 passed, 4 skipped; desktop-webkit
  11 passed, 5 skipped. Skips are by design: the share flow runs only where it applies (iphone-webkit,
  desktop-chromium), copy-photo only on a desktop pointer (desktop-chromium, desktop-webkit), the 390 × 844 states only
  where the project isn't already 390 × 844.
- **Final `npm run ci` (via heavy.sh, at `f8eeaee`):** format, lint, typecheck, test:coverage, test:scripts (8/8),
  build, check:bundle passed; E2E 481 passed, 45 skipped, 2 failed, both in `e2e/shell.spec.ts` on WebKit
  (`:92` Keyboard Shortcuts focus return on desktop-webkit, `:133` Command Palette Escape on iphone-webkit). Not my
  area, and K24 (shell.spec WebKit timing under load; B7a1's note records the same `:133` failure). Rerun alone with
  `--workers=1`: desktop-webkit all passed; iphone-webkit `:133` failed again in both reruns (load average 15–27),
  everything else passed. `npm run audit` (run alone): exit 0 (4 moderate, below the audit level).
- **Bundle (initial route, gzip):** before 183.89 KB (integration base, per the dispatch); after 184.30 KB (+0.41 KB,
  cap 1.5 KB; 15.70 KB headroom of 200). The eager part is the route definition, the Ask AI link and its strings;
  the page, photo code and core extractor load only with `/food/$day/ask-ai`.
- **JPEG segments written:** shared photo, Chromium and WebKit (iphone-webkit): `SOI APP0 APP2 DQT DQT SOF0 DHT DHT DHT
  DHT SOS`. Saved photo (copy-photo flow), desktop-chromium and desktop-webkit: the same. No APP1 (EXIF/XMP) in any;
  APP2 is the ICC colour profile the encoder writes (no location or device data).
- **Stores changed by Add all:** `castiron/diaryEntries`, `castiron/meta`. Left out of the before-Add-all comparison:
  `castiron/diagnostics` (shell logging while offline).
- Screenshots: `.shots/B5c/` (gitignored), every state at 390 × 844 and 1440 × 900 (desktop-chromium).

## Real-device checklist (K5, ADR-0008 Verification)
1. iPhone, Safari tab: open Add Food → Quick → Ask AI, choose a photo, tap `Copy prompt & share photo`: the prompt is
   copied and the share sheet opens in the same tap; ChatGPT, Claude or Gemini appear in it, or Save Image works.
2. Same in the home-screen app.
3. In the AI app, paste the prompt with the photo, send, copy the answer, come back and paste: the rows appear.
4. iPhone: a 48 MP photo prepares without the page reloading.
5. Save the shared photo from the AI app (or Save photo), open it in Photos: no location and no camera model.
6. Mac or PC: `Copy photo` then paste into a new chat on chatgpt.com, claude.ai and gemini.google.com: the image
   attaches.

## For ARCHITECTURE (proposal for the coordinator)
- §3.3 route table: `/food/$day/ask-ai?section=` — Ask your AI, child of the diary day, pane on desktop, lazy.
- §13 privacy: the meal photo is re-encoded in memory (no EXIF), never stored, synced or uploaded; the flow makes no
  request; the only thing kept is the device key below and the saved diary entries.
- Device key: `castiron.askAi.noticeSeen` (localStorage, boolean, `DEVICE_KEYS`).
- Core module: `@castiron/core/text` `assistant-reply.ts` (`extractAssistantFoodLines`, `ASK_AI_PROMPT`).
- `flags.estimated` doc comment in core's `diaryEntries.ts`: today it says the user marked the amount as a guess;
  B5c also sets it for AI estimates. Proposed wording: "The amount is an estimate: the user marked it as a guess, or
  it came from an AI estimate (FD-11)."

## Known limits
- A food name that starts with a number (for example `7 Up`) reads the number as the amount.
- `cl` and `dl` are not units the extractor knows (core's `MEASURE_UNITS` doesn't have them).
- Only the first code block of an answer is read.
- HEIC: desktop browsers that can't decode it show "Castiron couldn't open this photo" (Safari decodes it).
- No E2E in Firefox (not a Playwright project). The component tests cover its flows: copy-photo in Firefox 127+,
  basic before that.

## Pitfalls from the F1 reviews (checked)
- Clock/duration fields: none. Heading order: h1/h2 page title, steps one level below, axe at both sizes.
- Lazy chunks: `lazyRouteComponent`, like Add Food; the offline test loads the chunk from the precache.
- One write per action: one `logEntries` call per Add all; a second tap saves once; side effects (navigation, toast)
  only after the write succeeds; a failed write keeps the review.
- Validate before storing: only matched rows with an amount reach `logEntries`.
- Every async state ends: photo preparing → ready or error; matching → review or `MATCH_FAILED` with retry.
- Reuse: energy only through B5a's review and the food database. Numbers-light tested on every state.
- Multi-step: a new photo drops the old one at once; a new answer replaces the review; an answer problem keeps the
  earlier review as it was.
- Public exports: none claimed. Busy buttons: `Add all` uses `isDisabled`; the photo button's busy state doesn't
  navigate or close.

## Open issues and follow-ups
- `e2e/shell.spec.ts:133` (Command Palette Escape) fails on iphone-webkit under the current load in every run here;
  not touched by this branch. Worth a check on integration when the machine is quiet.
- The `ui/` and `lib/` candidates above.
- Integration has moved on since my merge (`bb16001`, `5afbc45`: server CPU rules, config caps); no conflict expected.
