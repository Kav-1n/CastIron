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
  sit one level below it: `h2` on iPhone, `h3` in the desktop pane (`SectionHeadingLevelContext`, fix round 1).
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
  `{ready} of {total} foods ready. {n} need a fix.` (`reviewReadyAnnouncement`; singular `1 food ready to add` and
  `0 of 1 food ready…` when the total is 1).
- `Skipped lines` (`SKIPPED_LIST_LABEL`, the accessible name of the skipped-lines list).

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
- Clock/duration fields: none. Heading order: h1/h2 page title, steps one level below (h2/h3), axe at both sizes.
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

## Fix round 1 (review `B5c-review.md`, 0 blocker, 2 major, 3 minor, 2 nit)
Commits: `be0c14f` (core), `ddce140` (ask-ai, tests); this note after them. All on `Kav1n/b5c-ask-ai`.

1. **[major] Regex backtracking** (`assistant-reply.ts`). `EMPTY_BRACKETS` now has no bracket inside the pair
   (`\((?:(?![()[\]])[\p{P}\p{S}\s])*\)` and the `[` form); `dropNotes` still peels nested empty pairs from the
   inside out, capped at 16 passes (`EMPTY_BRACKET_PASSES`; an unbounded loop is quadratic on `((((…))))`). The audit
   of every regex found three more quadratic families, now fixed:
   - `MARKDOWN_LINK` on `[[[…`: label and address no longer contain brackets (`\[([^[\]]*)\]\([^()]*\)`).
   - Number-run (`ENERGY_AMOUNT`, `MILLIGRAMS`, `MACRO_AMOUNT`, `MACRO_LABEL`) on `1,1,1…`, `a1.1.1…`, `1.,1.,…`:
     a new strict `NUMBER` grammar (`\d+(?:[.,]\d+)*`, never two separators in a row) and `LEFT_NUMBER`
     (`LEFT` + fixed-width `(?<!\d[.,])`, so a number never starts inside another number). A variable-width
     lookbehind `(?<!\d[.,]+)` is itself quadratic; I tried it first.
   - Space run before a number (`~` + nbsp run + `1`): `\s*` became `\s{0,2}` (collapse only handles space and tab).

   Timings, `extractAssistantFoodLines` on 10,000 characters, median / max of 5 runs after a warm-up, outside Vitest, on
   this server at a load of 25–33 (`/tmp` probes, not committed):

   | Family | Worst input | Before | After |
   |---|---|---|---|
   | Empty brackets and link scan | fenced `[` | 480 / 538 ms | 5–10 ms (`fence open` 5 / 10) |
   | Empty brackets | `(`, `[`, `( `, `(((x`, `) (`, fenced variants | 139–353 / 156–440 ms | ≤ 10 / 20 ms |
   | Number-run | `1,` | 467 / 504 ms | ≤ 9 / 21 ms (`digits` 8.5 / 20.9) |
   | Number-run | `a1.1.`, `1.,`, `1,2,3`, `energy:1.` | 188–395 / 193–404 ms | ≤ 6 / 16 ms |
   | Space run before a number | `~` + nbsp + `1` | 106 / 113 ms | ≤ 5 / 12 ms |
   | Slowest overall (linear: 1,100 short lines) | `rice 1 g` × 1,100 | not measured | 31 / 57 ms |

   Regression test: `describe('running time on the longest answer')` in `assistant-reply.test.ts`: 17 hostile and 3
   always-linear inputs of at most 10,000 characters, a warm-up, the median of 5 runs, bound `< 100 ms`. Under Vitest on
   this server the old source took 0.6–2.4 s on the quadratic cases, the new one is a few ms to ~35 ms, so the margin is
   ×6 or more on both sides. Checked by swapping the old source in: 16 tests fail. Timing uses `Date.now()` (`core` has
   no DOM lib, so no `performance`).
   Behaviour changes (all in noise handling): a stray `)` is no longer swallowed by an empty-bracket pair; a link whose
   label or address contains brackets is no longer a Markdown link; a number that starts right after another number
   and separator is not matched as its own start; nested empty brackets are peeled at most 16 deep.
2. **[major] Labelled energy** (`ENERGY_LABEL` first). `dropNotes` runs `ENERGY_LABEL` before `ENERGY_AMOUNT`, and
   `ENERGY_LABEL` takes an optional trailing energy unit. Tests (`assistant-reply.test.ts`, "nutrition notes and
   hedges"): `(kcal: 180 kcal)`, `(calories: 250 kcal)`, `(energy: 690 kJ)` as items and as skipped lines, plus
   `(kcal: 150-180 kcal)`, `(energy: 690 kJ / 165 kcal)`, `1,200.5`, and a label with no number left alone. The property
   test now includes labelled-energy tails and forbids `calories|energy`. Numbers-light: `AskAiPage.test.tsx` "shows no
   energy word or number in the review rows or the skipped list for labelled energy notes" and the E2E "a labelled energy
   note shows no energy word in the rows or the skipped list" (`ANSWER_LABELLED_ENERGY`). Both check units on the whole
   page and words on the rows and the skipped list only, because the prompt step says "No calories" on purpose.
3. **[minor] Heading levels.** `headingLevel.ts` (`SectionHeadingLevelContext`, 2 by default) and `SectionHeading.tsx`
   (renders `h2` or `h3`); `AskAiPage` provides 3 in the desktop pane. `StepSection` and `AskAiReview` use it. Tests: the
   "heading levels" unit test (iPhone h1/h2, desktop h2/h3, four-step flow) and `expectHeadingLevels` in the E2E share
   and copy-photo tests; the `Check the foods` queries follow the level.
4. **[minor] One label.** `AssistantLinks` takes `showLabel` (default true); the copy-photo step with a photo ready
   passes `false`, so only "Paste it into a new chat:" shows. The "Choose a photo first" state and the basic flow keep
   "Open:". Tests: "with a photo ready the step has one label…" (unit) and the copy-photo E2E (no "Open:", the label, then
   the three links). Screenshot: `.shots/B5c/copy-photo-ready-1440x900-desktop-chromium.png` (gitignored, on disk).
5. **[minor] Estimate helper.** `add/MultiAddPanel.tsx`: the helper span is `hidden` instead of `sr-only` (only that
   span; B5b-2's Create food lines untouched). The name stays `Line N , AI estimate`. E2E `expectEstimateChipsQuiet`
   asserts on an ARIA snapshot of the review that every textbox is named `Line N , AI estimate` and no text node starts
   with a comma; it runs in the share-flow test on desktop-chromium and iphone-webkit (both passed).
6. **[nit] Chevron:** `motion-reduce:transition-none` added on the skipped-lines chevron.
7. **[nit] Gaps.** `SKIPPED_LIST_LABEL` listed under Copy for content.md. `reviewReadyAnnouncement(1, 1)` says
   `1 food ready to add` (new `copy.test.ts`). The unit drift test now compares `UNIT_DEFS` with the test's list through
   `UNIT_TABLE_FOR_TESTS`, exported from `assistant-reply.ts` and imported straight from there; to keep it out of the
   public index, `text/index.ts` now lists its exports by name (`ASK_AI_PROMPT`, `ASK_AI_PROMPT_VERSION`,
   `ASK_AI_REPLY_MAX`, `extractAssistantFoodLines` and the five types) instead of `export *`. Screenshot: as in 4.

Follow-ups: B5a's `MultiAddPanel.tsx:302` still says "1 foods ready" for a single food (B5a's file; left alone).
The reviewer-endorsed `ui/` `Banner` role option (`'status' | 'alert' | 'note'`) and a `lib/` `isMacPlatform()` helper
(dedupe `app/commands.tsx` and `PasteStep.tsx`) remain for the coordinator.

Checks (targeted; the full CI is not run in this round, the coordinator runs it on the merged result), all on the final
code (`ddce140`; `4a6a180` and this note only change docs):
- `npm run format:check`: clean. `npm run lint:changed`: clean. `npm run typecheck`: clean (all workspaces).
- `npx vitest run apps/web/src/features/nutrition packages/core/src/text`: 31 files, 524 passed.
- `npm run build` once, then `npm run check:bundle`: PASS, 15.70 KB headroom of 200 KB (initial route 184.30 KB gzip,
  the same as before this round; `headingLevel.ts` and `SectionHeading.tsx` are in the lazy Ask AI chunk).
- `e2e/nutrition-ask-ai.spec.ts`, one project per run: desktop-chromium 17 passed; iphone-webkit 13 passed, 4 skipped
  (by design, as above). The ARIA-tree check of the estimate helper passed in both engines.
- Ran earlier and not repeated: the 16-test failure of the old source against the new tests (section 1).

## Fix round 2 (re-review 1: 0 blocker, 1 major, 1 minor, 1 nit)
Commits: `7d4b463` (fix, `assistant-reply.ts`), `7c65005` (tests); this note after them. All on `Kav1n/b5c-ask-ai`.

1. **[major] The three remaining quadratic regexes — fixed by removing the shape, not by guarding it.**
   - `NAME_SPLIT`: `[.!?…]+(?=\s|$)` became the single character `[.!?…](?=\s|$)`. A run before a space still splits
     once (at its last character); the rest of the run is trailing punctuation of the part before it, which
     `buildName` trims, so names are unchanged.
   - `TRAILING_PUNCTUATION` and the two tail regexes in `startsOrEndsWithAmount`: replaced by reverse-scan helpers
     `trimEndMatching(text, oneCharRegex)` and `withoutLastBracketGroup(text)` (linear by construction; no regex
     with `$` and a quantified run is left, so there is no engine-specific backtracking behaviour to rely on, in V8
     or in JavaScriptCore). I did not use the review's lookbehind guards; the result is the same and cannot regress.
   - Tests: the 12 new `quadraticBefore` entries (`fenced 1 g … a`, `? a`, `! a`, `. a`, `- a`, `1 g . a`,
     `a nbsp (x 1 g a`, `a 1 g nbsp b`, `a nbsp 1 g a`, `. a 1 g a` = the review's ten, plus `energy 1 repeated` and
     `energy then spaces` for the new colon-less alternative) and the new sweep `describe('running time on the
     longest answer: a sweep of every repeated character')` (35 tests, one per character: `. ! ? … - – — − , ; : ( ) [
     ] | ~ * _ x × `, space, tab, no-break space, narrow no-break space, `1`, a backtick, `> + • · / ≈ a g`; each
     in the four shapes `c…ca`, `1 g c…ca`, `ac…c 1 g a`, `ac…c(x 1 g a`, loose and in a code block = 280 inputs).
     Behaviour tests: "a run of sentence marks splits once and leaves no mark in the name", "a loose line may end with
     one bracket group or punctuation after its amount, nothing else" (covers both exits of
     `withoutLastBracketGroup`).
   - Sweep bound: 100 ms per input (linear inputs take 1 to 12 ms, quadratic ones 180 ms to 6.5 s: a factor of 8 or
     more each way). One warm-up and one timed run; only a run over the bound is repeated, twice at most, and the
     fastest counts, so a load spike cannot fail a linear input while a quadratic one fails all three. The whole
     sweep takes about 0.5 s. It also asserts the answer is not `tooLong` (that would make the timing meaningless).
   - The sweep found nothing quadratic in `food-lines.ts` or `normalize.ts` (every sweep input passes with the new
     `assistant-reply.ts`, and those two files are on the path of every input).
   - **Regex audit of `assistant-reply.ts`** (shape: a quantified run with no left guard, followed by something that
     can fail). Verdicts are from reading and from the sweep (V8 and WebKit):
     | Regex | Verdict |
     |---|---|
     | `NUMBER_SRC` / `NUMBER_SCAN` / `NUMBER_STICKY` | safe: lookbehind on the scan, each number starts once, sticky from the end of the last |
     | `RANGE_SEPARATOR`, `readUnit`'s `\s*`, `UNIT_RES`, `OUNCE_RE` | safe: sticky, one position per number; a space run follows at most one number |
     | `GROUP_SPACE`, `TASK_BOX`, `BLOCKQUOTE`, `LIST_MARKER`, `FENCE_OPEN`, `HORIZONTAL_RULE`, `TOTAL_TABLE_ROW`, `LEADING_ARTICLE` | safe: anchored with `^`, one start; `HORIZONTAL_RULE`'s repeated group must begin with a dash, so no ambiguity |
     | `closing` (code-block end, per line), `isSeparatorRow` | safe: anchored |
     | `MARKDOWN_LINK` | safe: no bracket inside label or address (round 1) |
     | `EMPHASIS_PAIRS`, `EMPHASIS_EDGE` | safe: the quantified `[*_]+` always succeeds on backtrack by one (the lookahead sees `*`), so each run is consumed once |
     | `HEDGES`, `TOTAL_PHRASE` | safe: literals with guards |
     | `TOTAL_FIRST_WORD` | anchored; each repeated group starts with a hedge or `~`/`≈`; Re-review 2 showed the unbounded outer `*` crossed JavaScriptCore YARR's ~4,096-frame JIT stack limit on synthetic `≈` × 10,000 runs (linear ~51–130 ms in WebKit interpreter; 1.5 ms in V8); capped to `{0,4}` in P1 so WebKit stays ≤ 1 ms |
     | `ENERGY_AMOUNT`, `ENERGY_LABEL`, `MILLIGRAMS`, `MACRO_AMOUNT`, `MACRO_LABEL` | safe: `LEFT`/`LEFT_NUMBER` guards (round 1); the `\s*` runs after a literal or a number follow at most one start; the new colon-less alternative adds only `\s+ RANGE_NUMBER \s* UNIT` after a literal label |
     | `EMPTY_BRACKETS` | safe: the inside excludes brackets (round 1), 16 passes at most |
     | `MULTIPLIER` | safe: `LEFT` guard |
     | `collapse`'s `[ \t]+` | safe: nothing after the run can fail |
     | `NAME_SPLIT` | **was quadratic, fixed** (single character) |
     | `TRAILING_PUNCTUATION` | **was quadratic, fixed** (reverse scan) |
     | `startsOrEndsWithAmount` tails (2 regexes) | **were quadratic, fixed** (reverse scans). `TRAILING_BRACKET_GROUP` was checked as the review asked: it was only quadratic through its leading `\s*` on a no-break-space run, not through `[^()[\]]*` |
     | the `\p{L}`, `\p{N}`, `\r\n?` and `/\s/` tests | no quantifier on a run |
   - **Timings** (`/tmp/b5c-probe.mjs`: the module bundled with esbuild as an IIFE, run in Node's V8 and in a Playwright
     WebKit page on `about:blank`; median of 5 runs after a warm-up, ms; server load 26 to 45):

     | Input (10,000 characters) | V8 before | V8 after | WebKit before | WebKit after |
     |---|---|---|---|---|
     | fenced `1 g ` + `…` + a | 4,813 | 2.0 | 891 | 1.0 |
     | fenced `1 g ` + `?` + a | 1,102 | 0.5 | 503 | 0.0 |
     | fenced `1 g ` + `!` + a | 1,782 | 0.7 | 490 | 1.0 |
     | fenced `1 g ` + `.` + a | 1,584 | 0.7 | 490 | 1.0 |
     | `1 g ` + `.` + a | 1,225 | 0.4 | 223 | 0.0 |
     | a + nbsp + `(x 1 g a` | 591 | 0.4 | 277 | 1.0 |
     | `a 1 g ` + nbsp + b | 448 | 0.4 | 283 | 1.0 |
     | a + nbsp + ` 1 g a` | 1,564 | 0.4 | 361 | 0.0 |
     | `.` + `a 1 g a` | 979 | 0.3 | 205 | 0.0 |
     | fenced `1 g ` + `-` + a | 452 | 0.6 | 192 | 0.0 |
     | slowest of the 280 sweep inputs (one timed run) | 6,521 (`…`, fenced) | 12.1 (`\|`, fenced) | 754 (space, fenced) | 78 (`≈`, fenced) |

     Before the fix the sweep also found quadratic space, tab, `,`, `;`, `:`, `–`, `—`, `−` and `\u00a0` runs (the same
     three regexes). After it every input is under 13 ms in V8 and under 80 ms in WebKit. The WebKit 78 ms (and 39 ms
     loose) is one input, a run of `≈` + `a`: it is not quadratic (1 ms up to 4,000 characters, then ~25–51 ms at
     5,000–10,000, proportional). Re-review 2 isolated it to `TOTAL_FIRST_WORD`'s unbounded outer `*` hitting
     JavaScriptCore YARR's ~4,096-frame JIT stack limit and falling back to the YARR interpreter (not a 16-bit string
     fast-path issue); P1 replaced `*` with `{0,4}` to keep it ≤ 1 ms in WebKit as well. It is 20 times under the 100 ms bound in V8 and the sweep in this repo runs in V8 only.
2. **[minor] Bounds.** `QUADRATIC_BOUND_MS = 100` for `quadraticBefore`, `LINEAR_BOUND_MS = 250` for `linearAlways`;
   the comment above them says why they differ (coverage instrumentation at a load of 25 to 35 on the linear
   inputs; the hostile ones keep the review's budget). The two groups are separate `it.each` blocks.
3. **[nit] Colon-less energy labels.** `ENERGY_LABEL` has a second alternative: `(calories|kcal|energy)\s+<number>\s*<energy unit>`.
   A label word with no colon and no energy unit after the number is never stripped. Tests: "an energy label with no
   colon goes whole when an energy unit follows it" (`(calories 250 kcal)`, `(energy 690 kJ)`, `(kcal 180 kcal)`,
   `(Calories 150 to 180 cal)`, as items and as skipped lines, and a loose line) and "a food name that holds an energy
   word with no energy unit after it is never stripped" (`Monster Energy 500 ml`, `Energy bar 40 g`, `Energy drink 250 ml`,
   `30 g calories 2 slices`). The property test now also has `(calories 250 kcal)`, `(energy 690 kJ)` and a
   `Soup (calories 250 kcal)` noise line.

Check results (outside the queue, no full CI, per the ruling):
- `npm run format:check`, `npm run lint:changed`, `npm run typecheck`: pass.
- `npx vitest run packages/core/src/text apps/web/src/features/nutrition/ask-ai apps/web/src/features/nutrition/add`:
  16 files, 412 tests passed.
- Timing block (`-t "running time"`) three times in a row: 68 passed each time (1.4 to 1.5 s).
- Old source swapped in (`git show a8f6c59:…assistant-reply.ts`, then `git checkout`, tree clean): **26 tests fail**: the 10 review
  shapes, "the same shapes still give an answer" (5 s Vitest timeout), 13 sweep characters (`. ! ? … - – — − , ; : `, space and
  tab), the colon-less energy test and the property test (`Soup (calories 250 kcal)` noise); 174 pass.
- `npm run build` then `npm run check:bundle`: PASS, **gzip 184.30 KB** (unchanged from `a8f6c59`; raw 536.55 KB).
- `e2e/nutrition-ask-ai.spec.ts` on desktop-chromium: 17 passed.
- Behaviour changes: `Soup (calories 250 kcal)` style notes without a colon now go whole. No other output changed
  (the existing 200 tests, the AskAiPage tests and the E2E pass unchanged).
