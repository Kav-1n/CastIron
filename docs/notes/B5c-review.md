VERDICT: FIX NEEDED

# B5c-review — Independent review of task B5c (Ask your AI: FD-11)

- **Branch / commit reviewed:** `Kav1n/b5c-ask-ai` at `6bd2740` (base `5afbc45`, 35 files changed, +6,779 / −6 lines).
- **Reviewer:** independent review on Linux build server (Node 26.14.0, Playwright Chromium & WebKit).
- **Overall assessment:** The architecture, privacy boundary, EXIF-free photo re-encoding, share/clipboard fallbacks, privacy notice, route seam, offline support, bundle hygiene, and test depth are strong. Two real bugs in `packages/core/src/text/assistant-reply.ts` (quadratic regex backtracking over the 100 ms budget, and a regex ordering bug that leaks `"kcal"`/`"calories"`/`"energy"` into extracted items and skipped-line text) plus three minor UI/a11y issues should be fixed before merge.

---

## `npm run ci` result

Executed at `6bd2740` through `heavy.sh timeout 3600 npm run ci` (`E2E_PORT=4960`, slot 1): **exit 0 (all green)**.

- `format:check`: PASS (Prettier clean).
- `lint`: PASS (`eslint . --max-warnings 0`).
- `typecheck`: PASS (all workspaces, root, `e2e`).
- `test:coverage`: PASS — **174 files, 3,325 passed, 3 skipped** (`assistant-reply.test.ts`: 122, `AskAiPage.test.tsx`: 75, `photo.test.ts`: 23, `flow.test.ts`: 14, `AskAiEntry.test.tsx`: 7, `routes.test.ts`: 7, `AskAiSave.test.tsx`: 3, `prompt.test.ts`: 3).
  - Overall coverage: **94.95% statements / 88.27% branches / 93.28% functions / 96.31% lines**.
  - `packages/core/src/text`: **100% lines** (threshold ≥ 90%).
  - `apps/web/src/features/nutrition/ask-ai`: **95.27% lines** (`photo.ts` 80.28% lines; `browserPhotoDeps` lines 56–89 exercised in E2E). Nutrition threshold (≥ 80%) passes.
- `test:scripts`: PASS.
- `build` & `check:bundle`: PASS — **184.30 KB gzip** (15.70 KB headroom under 200 KB; +0.41 KB vs 183.89 KB base, within the 1.5 KB cap). `ASK_AI_PROMPT` and the extractor exist only in lazy chunk `apps/web/dist/assets/AskAiPage-*.js`.
- `e2e`: PASS — **483 passed, 45 skipped, 0 failed** across `desktop-chromium`, `iphone-webkit`, and `desktop-webkit` (22.2 m). No K24 `shell.spec.ts` flakes occurred in this run.
  - `e2e/nutrition-ask-ai.spec.ts`: `desktop-chromium` 16 passed; `iphone-webkit` 12 passed, 4 skipped (copy-photo & duplicate 390×844 states); `desktop-webkit` 11 passed, 5 skipped (share flow & duplicate 390×844 states).
- `audit`: PASS — exit 0 (4 moderate vulnerabilities in `glob`/`minimatch` via `vite-plugin-pwa`, below `--audit-level=high`).

Tail of CI output:
```text
  ✓  527 [desktop-webkit] › e2e/wellbeing-wellbeing.spec.ts:204:3 › wellbeing (WB-2 to WB-6) › [WB-5] normal intake shows no card (4.1s)
  ✓  528 [desktop-webkit] › e2e/wellbeing-wellbeing.spec.ts:214:3 › wellbeing (WB-2 to WB-6) › [WB-6] the disclaimer is on the targets editor and axe is clean on the wellbeing settings (4.5s)

  45 skipped
  483 passed (22.2m)

> castiron@0.1.0 audit
> npm audit --audit-level=high
...
4 moderate severity vulnerabilities
```

---

## Issues

### 1. [major] `EMPTY_BRACKETS` backtracks quadratically on repeated unclosed brackets (> 100 ms budget)
- **File:** `packages/core/src/text/assistant-reply.ts:327`
- **What is wrong:** `const EMPTY_BRACKETS = /\(\s*[\p{P}\p{S}\s]*\)|\[\s*[\p{P}\p{S}\s]*\]/gu;` includes `(` and `[` inside `\p{P}` (Unicode Punctuation), and overlaps `\s*` with `[\p{P}\p{S}\s]*`. On a 10,000-character string of unclosed open brackets, the engine scans to the end of the string from every open bracket in O(N²) time (and runs twice when fenced, because `blockPass` yields 0 items and falls back to `wholePass`). `B5c-review.md` sets ~100 ms on desktop as the threshold for worst-case 10,000-character answers.
- **Evidence:** Timed in Node 26 directly against `extractAssistantFoodLines`:
  - `'('.repeat(10_000)`: **119.50–172.60 ms**
  - `'( '.repeat(5_000)`: **142.63 ms**
  - `'['.repeat(10_000)`: **287.10 ms**
  - `` '```\n' + '('.repeat(9_990) + '\n```' ``: **284.30 ms**
  (All other 10k worst cases — `'1 '.repeat(5000)` 23.09 ms, `'- '.repeat(5000)` 0.11 ms, `'9'.repeat(9990) + ' g rice'` 0.57 ms, spaces 0.19 ms — were well under 100 ms.)
- **Suggested fix:** Exclude bracket delimiters from the inner class and remove the redundant `\s*` prefix — `dropNotes` already loops to peel nested empty brackets from the inside out:
  ```ts
  const EMPTY_BRACKETS = /\([^\p{L}\p{N}()[\]]*\)|\[[^\p{L}\p{N}()[\]]*\]/gu;
  ```
  (Or, if only punctuation/symbols/spaces should match, use `/\((?:(?!\(|\)|\[|\])[\p{P}\p{S}\s])*\)|\[(?:(?!\(|\)|\[|\])[\p{P}\p{S}\s])*\]/gu` or `/v` set subtraction `[\p{P}\p{S}\s--[()[\]]]*`.) Add a regression timing test or hostile-bracket test in `assistant-reply.test.ts`.

### 2. [major] `ENERGY_AMOUNT` runs before `ENERGY_LABEL`, leaking `"kcal"`, `"calories"`, and `"energy"` into food names and skipped lines (WB-2)
- **File:** `packages/core/src/text/assistant-reply.ts:313, 364-366`
- **What is wrong:** In `dropNotes()`, `ENERGY_AMOUNT` runs before `ENERGY_LABEL`. When an AI reply uses a labelled energy note that also includes a unit — e.g. `(kcal: 180 kcal)`, `(calories: 250 kcal)`, or `(energy: 690 kJ)` — `ENERGY_AMOUNT` strips the number and unit first, turning `(kcal: 180 kcal)` into `(kcal: )`. `ENERGY_LABEL` (`(?:calories|kcal|energy)\s*:\s*<number>`) then fails to match because the number is gone, leaving the energy label behind. In Numbers-light mode (WB-2), `"kcal"` leaks into the review row text and into the visible "Skipped lines" list; in standard mode, it also pollutes food search queries.
- **Evidence:** Direct probe in Node 26:
  ```js
  extractAssistantFoodLines('```text\nChicken 150 g (kcal: 250 kcal)\nSoup (kcal: 180 kcal)\n```')
  // items:   ['150 g Chicken kcal']
  // skipped: [{ reason: 'noAmount', text: 'Soup (kcal: )', ... }]

  extractAssistantFoodLines('```text\nChicken 150 g (calories: 250 kcal)\nSteamed carrots (calories: 35 kcal)\n```')
  // items:   ['150 g Chicken calories']
  // skipped: [{ reason: 'noAmount', text: 'Steamed carrots (calories: )', ... }]

  extractAssistantFoodLines('```text\nChicken 150 g (energy: 690 kJ)\nCarrots (energy: 150 kJ)\n```')
  // items:   ['150 g Chicken energy']
  // skipped: [{ reason: 'noAmount', text: 'Carrots (energy: )', ... }]
  ```
- **Suggested fix:** Allow an optional trailing energy unit in `ENERGY_LABEL` and run `ENERGY_LABEL` **before** `ENERGY_AMOUNT`:
  ```ts
  const ENERGY_LABEL = new RegExp(
    LEFT +
      '(?:calories|kcal|energy)\\s*:\\s*' +
      RANGE_NUMBER +
      '(?:\\s*(?:kcal|cals?|calories?|kj|kilojoules?)' +
      END_WORD +
      ')?',
    'giu',
  );
  // In dropNotes(): .replace(ENERGY_LABEL, ' ').replace(ENERGY_AMOUNT, ' ')
  ```
  Add unit tests in `assistant-reply.test.ts` for `(kcal: 180 kcal)`, `(calories: 250 kcal)`, and `(energy: 690 kJ)`.

### 3. [minor] Desktop heading hierarchy flattens step and review headings to `<h2>` siblings of the `<h2>` pane heading
- **File:** `apps/web/src/features/nutrition/ask-ai/StepSection.tsx:19`, `AskAiReview.tsx:144`, `AskAiPage.tsx:98`
- **What is wrong:** On desktop (≥ 1024 px), `AskAiPage` renders the pane title `"Ask your AI"` as `<h2>` (correct, because the diary column owns `<h1>`). However, `StepSection` and `AskAiReview` both hardcode `<h2>`, making every step and the review heading siblings of `"Ask your AI"` rather than `<h3>` sub-headings beneath it. `docs/notes/B5c.md:62-63` also inaccurately reports that "the steps continue the levels". (Axe does not fail because `h2 → h2` skips no level.)
- **Evidence:** Playwright DOM inspection at 1440×900:
  `["H2:Ask your AI", "H2:1Step 1 of 4:  Photo", "H2:2Step 2 of 4:  Copy the photo", "H2:3Step 3 of 4:  Copy the prompt", "H2:4Step 4 of 4:  Paste the answer"]` (and `H2:Check the foods (1)`).
- **Suggested fix:** Pass `headingLevel={isDesktop ? 3 : 2}` (or `HeadingTag = isDesktop ? 'h3' : 'h2'`) into `StepSection` and `AskAiReview`, and update `AskAiPage.test.tsx` / `e2e/nutrition-ask-ai.spec.ts` queries that assert `level: 2` on desktop.

### 4. [minor] Copy-photo flow shows a redundant `"Open:"` label under `"Paste it into a new chat:"`
- **File:** `apps/web/src/features/nutrition/ask-ai/AskStep.tsx:108-130, 289-292`
- **What is wrong:** `content.md:289` and `screens/food.md:382-384` specify Step 2 in the copy-photo flow as `"Paste it into a new chat:"` followed directly by the three links (`ChatGPT ↗`, `Claude ↗`, `Gemini ↗`). Because `AssistantLinks` unconditionally renders `<span>{ASK_OPEN}</span>` (`"Open:"`), desktop copy-photo mode with a photo ready displays `"Paste it into a new chat:"` followed on the next line by `"Open:"` and then the links.
- **Evidence:** Observed in `/tmp/b5c-copy-photo-1440x900.png` (captured during review at 1440×900 with a photo ready; `.shots/B5c/` had no desktop copy-photo photo-ready screenshot).
- **Suggested fix:** Add an optional `showLabel?: boolean` (default `true`) prop on `AssistantLinks` and pass `showLabel={false}` at `AskStep.tsx:292` (or pass `label={ASK_PASTE_PHOTO_INTO}` so the label and links stay in one wrapper).

### 5. [minor] Review row's `sr-only` estimate-chip span exposes an extra `", AI estimate"` text node in the accessibility tree
- **File:** `apps/web/src/features/nutrition/add/MultiAddPanel.tsx:184-195`
- **What is wrong:** The visible chip text is `aria-hidden="true"`, while a sibling `<span id={...} className="sr-only">{`, ${estimateChip}`}</span>` supplies the `aria-labelledby` target for `<TextField>`. Because `sr-only` stays in the accessibility tree, screen-reader users in browse/virtual-cursor mode encounter an extra standalone text node starting with a leading comma right after the textbox that already announced `"Line N , AI estimate"`.
- **Evidence:** Playwright ARIA snapshot of `[data-ask-ai-review]`:
  ```yaml
  - listitem:
    - text: Line 1
    - textbox "Line 1 , AI estimate": 150 g Roasted chicken breast
    - text: ", AI estimate"
  ```
- **Suggested fix:** Hide the `, AI estimate` helper span with `hidden` (per WAI-ARIA AccName 1.2, `aria-labelledby` still computes the name from `hidden` elements while excluding the leading-comma node from the browse tree), or remove `aria-hidden="true"` from the visible chip and reference it directly so browse mode reads `"AI estimate"` without a stray comma.

### 6. [nit] `Show skipped lines` chevron omits `motion-reduce:transition-none`
- **File:** `apps/web/src/features/nutrition/ask-ai/AskAiReview.tsx:195`
- **What is wrong:** `AskStep.tsx:144` applies `motion-reduce:transition-none` to the `See the prompt` chevron rotation, but `AskAiReview.tsx:195` uses `className="size-4 transition-transform ..."` without `motion-reduce:transition-none`.
- **Suggested fix:** Add `motion-reduce:transition-none` to the `ChevronDown` class in `AskAiReview.tsx:195`.

### 7. [nit] Minor gaps in `docs/notes/B5c.md`, `.shots/B5c/`, and the unit drift test
- **File:** `docs/notes/B5c.md:112-120`, `apps/web/src/features/nutrition/ask-ai/copy.ts:120, 141-145`, `packages/core/src/text/assistant-reply.test.ts:755-813`
- **What is wrong:**
  1. `SKIPPED_LIST_LABEL` (`'Skipped lines'`, `copy.ts:120`) is not listed under "Copy for content.md" in `docs/notes/B5c.md`.
  2. `reviewReadyAnnouncement(1, 1)` (`copy.ts:143`) announces `"1 foods ready to add"` (plural `"foods"` for 1; matches B5a's `MultiAddPanel.tsx:302`).
  3. `.shots/B5c/` has no screenshot of the desktop copy-photo flow with a photo ready (`e2e/nutrition-ask-ai.spec.ts:687` forces `coarse: true` in `states`, so all 1440×900 screenshots except `notice` show the share flow).
  4. The drift test (`assistant-reply.test.ts:755-813`) checks a hardcoded list of 37 spellings (omitting `floz`, though `floz` is tested at line 415). Because `UNIT_DEFS` is private, adding an unsupported unit to `UNIT_DEFS` without also adding it to `spellings` would not fail the drift test.
- **Suggested fix:** Add `SKIPPED_LIST_LABEL` to the note, handle singular `"1 food ready to add"`, capture a desktop copy-photo photo-ready screenshot, and include `'floz'` (or export a test-only list of unit patterns/examples from `assistant-reply.ts`) in the drift test.

---

## Deliverables & story → test check

All 11 deliverables of `docs/task-specs/B5c.md:356-375` are implemented:
1. **Extractor:** `packages/core/src/text/assistant-reply.ts`, `assistant-reply.test.ts`, and `packages/core/src/text/index.ts:14` (one export line right after `food-lines.ts`).
2. **Route & page:** `ask-ai/routes.tsx`, `ask-ai/AskAiPage.tsx`, additive registration in `features/nutrition/routes.tsx:26, 126`.
3. **Photo step:** `ask-ai/photo.ts`, `ask-ai/usePhoto.ts`, `ask-ai/PhotoStep.tsx`.
4. **Ask step:** `ask-ai/flow.ts`, `ask-ai/AskStep.tsx`, `ask-ai/linkButton.ts`.
5. **Paste step:** `ask-ai/PasteStep.tsx`.
6. **Review & save:** `ask-ai/AskAiReview.tsx`, additive `estimateChip?: string` prop in `add/MultiAddPanel.tsx:117`.
7. **Privacy notice:** `ask-ai/PrivacyNotice.tsx`, `'castiron.askAi.noticeSeen'` appended at end of `DEVICE_KEYS` (`apps/web/src/lib/storage.ts:13`), `storage.test.ts:20, 28` updated (7 keys).
8. **Route 3 entry:** `Ask AI` link + `focusAskAi` handling in `add/AddFoodPage.tsx:598-603, 786-807` (`quickMode: 'multi'` already present from B5a).
9. **Copy:** `ask-ai/copy.ts` matches `content.md` §5.2–§5.7 verbatim.
10. **Tests:** All required unit, component, integration (`AskAiSave.test.tsx`), prompt (`prompt.test.ts`), and E2E (`e2e/nutrition-ask-ai.spec.ts` + `e2e/fixtures/nutrition/ask-ai/{jpeg,mocks,photo,shots}.ts`) suites are present and pass.
11. **Hand-off note & screenshots:** `docs/notes/B5c.md` and `.shots/B5c/` (14 PNGs) are present. Every clause of PRD §6.4 FD-11 *AC* maps to real passing unit/component and E2E tests in the story → test table.

---

## Views on author's candidates, proposals, and declared deviations

- **Spec vs code differences (`docs/notes/B5c.md:57-74`):**
  - *`estimateChip` instead of a save option on `MultiAddReview`:* **Good decision.** `logEntries` already accepts `placement.group` and `placement.flags`, so keeping `MultiAddPanel.tsx`'s diff minimal (one optional prop) is cleaner and reduces merge risk with B5b-2.
  - *Local `parseAskAiSearch` (`SECTION_MAX = 200`) to avoid an import cycle with `../routes`:* **Good decision.** Matches `parseAddFoodSearch` behaviour (verified by `routes.test.ts:41-45`).
  - *`h1` on iPhone and `h2` in desktop pane:* **Good for the page title**, matching `AddFoodPage.tsx:699`, but see Issue 3 regarding step/review heading levels.
  - *`HistoryState.focusAskAi`:* **Good.** Clear, typed, works cleanly with `Not now` and Back.
  - *Explicit `{' '}` in `StepSection`:* **Good.** Correctly fixes accessible name spacing (`Step 1 of 3: Photo`).
  - *Chromium-only screenshots in `shots.ts`:* **Reasonable** given WebKit's CSP `<style>` injection, matching B5a's `fixtures/nutrition/shots.ts`. (Still add a desktop copy-photo photo-ready screenshot — see Issue 7.)
  - *Diagnostics ring excluded from offline IndexedDB comparison:* **Acceptable and explicitly permitted** by `B5c.md:563-564`. Verified `ask-ai/` never logs.
- **`ui/` and `lib/` candidates (`docs/notes/B5c.md:101-110`):**
  - *`Banner` `role` option (`'status' | 'alert' | 'note'`):* **Strongly endorse.** Avoids duplicating Banner token classes in features when a static note shouldn't be a live region.
  - *`lib/` `isMacPlatform()` helper:* **Strongly endorse.** Removes the duplication between `app/commands.tsx` and `PasteStep.tsx`.
  - *`StepSection`, skipped-lines disclosure, copy-status button:* **Keep feature-local for now** (promote to `ui/` only when a second feature needs them; YAGNI).
- **ARCHITECTURE proposal (`docs/notes/B5c.md:157-165`):** **Agree with all five additions** (§3.3 route row, §13 privacy lines, `DEVICE_KEYS` entry, core module listing, and updating `diaryEntries.ts`'s `flags.estimated` doc comment to mention AI estimates).

---

## Checked and fine

1. **Privacy (Focus item 1):**
   - Static grep across `features/nutrition/ask-ai/` and `assistant-reply.ts` found zero calls to `indexedDB`, `localStorage`, `sessionStorage`, `caches`, `fetch(`, `XMLHttpRequest`, `sendBeacon`, `WebSocket`, `EventSource`, `console.`, `dangerouslySetInnerHTML`, `innerHTML`, or markdown/linkify libraries. Only `readBooleanStorage`/`writeBooleanStorage` for `castiron.askAi.noticeSeen`.
   - **JPEG segments (independently verified on both engines with EXIF Orientation 6 + `CASTIRON-FIXTURE-MAKE` + `CASTIRON-FIXTURE-GPS`):**
     - Chromium: `1365×2048`, upright (top `[254,0,0]` red, bottom `[0,0,254]` blue), `problems=[]`, segments `SOI APP0 APP2 DQT DQT SOF0 DHT DHT DHT DHT SOS` (no APP1, no `Exif\0\0`, neither fixture string).
     - WebKit: `1365×2048`, upright (top `[254,0,0]` red, bottom `[0,0,254]` blue), `problems=[]`, segments `SOI APP0 APP2 DQT DQT SOF0 DHT DHT DHT DHT SOS` (no APP1).
   - Photo under 2,048 px (`640×480`) keeps its exact size (`640×480`).
   - Decode failures (random-byte `.heic`, truncated JPEG, 0-byte file, and `HTMLCanvasElement.prototype.toBlob` returning `null`) all leave share/copy/save controls hidden and never hand the original `File` to share, clipboard, or download.
   - Object URLs (wrapped in init script): pick 1 → `Save photo` reuses thumbnail URL (1 created, 0 revoked) → pick 2 revokes URL 1 (2 created, 1 revoked) → `Remove` revokes URL 2 (2 created, 2 revoked) → pick 3 → Back revokes URL 3 (3 created, 3 revoked, all matched). A slow `toBlob` settling after leaving the page created 0 URLs (`{ created: 0, revoked: 0 }`). `bitmap.close()` and 0×0 canvas cleanup run in `finally` in both `preparePhoto` and `toPng`.
   - Request log & offline storage diff: verified in E2E across all 3 projects; only same-origin, `blob:`, or `data:` requests; only `castiron.askAi.noticeSeen` before save and B5a's diary stores after save, with zero `Blob`/`File`/`ArrayBuffer`/typed-array records.
   - Unique marker word (`UNIQUE_SECRET_MARKER_98765`) in answer intro: absent from URL, `history.state`, `localStorage`, `sessionStorage`, all IndexedDB stores, and console after `Find foods` and `Add all`.
   - Markup safety: `<img src=x onerror=alert(1)>`, `<b>Rice</b> – 100 g`, and `[Rice](https://example.com) – 100 g` (both inside a code block and without one) rendered strictly as plain text — no `<img>`, `<b>`, or external `<a>` elements created.
2. **Honest AI estimate labels & DB math (Focus item 2):**
   - Every review row (matched and unmatched) shows the `AI estimate` chip and has accessible name matching `/^Line \d+\s*,\s*AI estimate$/`; chip and accessible name persist after editing a row's amount and blurring.
   - Estimate banner sits directly after `Check the foods ({n})` as `role="note"` (no `role="status"` or `aria-live`), word-for-word `content.md` §5.7, in both standard and Numbers-light modes.
   - Counts: E2E answer gives `Check the foods (5)` and `Add all (4)`.
   - Saved entries: `flags: { checkLabel: false, estimated: true }`, shared `group: { id: <uuid>, label: 'AI estimate' }`; saving twice generates two distinct UUIDs; Undo removes all saved entries of that batch.
   - Database math verified directly: edited 200 g roasted chicken breast saved as `330 kcal` and `62.04 g` protein (exact 2× USDA per-100 g: 165 kcal / 31.02 g), never the AI's `260 kcal` / `31 g protein`. `Steamed carrots (35 kcal)` and `Soup – 1 bowl (~180 kcal, 900 mg sodium)` skipped cleanly as `Steamed carrots` and `Soup – 1 bowl` with no `kcal`/`kJ`/`mg`.
   - Copy matches `content.md` §5.2–§5.7 word for word; WB-1 respected throughout.
3. **Extractor (Focus item 3):**
   - All 22 golden examples, all 3 synthetic assistant style tests, and all 200 `fast-check` property runs pass.
   - Hostile inputs probed directly in Node 26 (all deterministic, zero throws, every emitted `line` round-tripped back via `parseFoodLines` to `item.parsed`): `Chicken – 250 kcal` (`noAmount`), `Rice 200 g (837 kJ)` (`200 g Rice`), `Chicken 150g 31g protein` (`150 g Chicken`), totals dropped alongside `Total cereal – 30 g` and `Fage Total 0% yogurt – 170 g` kept, headered table, two code blocks (second ignored), empty first block fallback, unclosed fence, CRLF and lone `\r`, `150\u00a0g` and `150\u202fg` and ZWSP inside name, `1/2 kg` (`noAmount`), `1 200 g` (`unreadable`), `0 g` (`unreadable`), `0.4 g` (`1 g`), `1,5 l` with `,` (`1500 ml`) and `1,250 g` with `.` (`1250 g`), 13-word name (`unreadable`), 50 ok / 51 `tooManyItems`, 10,000 ok / 10,001 `tooLong`. (See Issues 1 and 2 for the two extractor findings.)
   - `UNIT_DEFS` matches `food-lines.ts`'s `MEASURE_UNITS` verbatim; `prompt.test.ts` reads `docs/design/content.md` directly and checks `ASK_AI_PROMPT` and `ASK_AI_PROMPT_VERSION === 1`.
4. **Share and clipboard fallbacks (Focus item 4):**
   - `copyAndShare` calls `writeText(ASK_AI_PROMPT)` then `share({ files: [photo] })` synchronously in the tap handler with no `await` and only `{ files }`. `copyPhoto` calls `navigator.clipboard.write([new ClipboardItem({ 'image/png': toPng(photo) })])` synchronously with the `Promise<Blob>`.
   - `AbortError`, `NotAllowedError`, missing/rejected `writeText`, `readText`, and `canShare` throwing/false all verified in unit + E2E.
   - Basic flow (deleting `navigator.share`, `navigator.canShare`, `ClipboardItem`): renders 3 steps and takes a typed answer through to a saved diary entry.
   - Paste box has no `maxLength`: 12,000-char paste stays intact (`length === 12000`) and triggers `tooLong`.
   - Assistant links have exact `href` (`https://chatgpt.com`, `https://claude.ai`, `https://gemini.google.com`), `target="_blank"`, `rel="noopener noreferrer"`, no query string. `See the prompt` shows `ASK_AI_PROMPT` as selectable text and toggles `aria-expanded`.
   - File input has `accept="image/*"`, no `capture`, `multiple === false`. 48 MP photo (`8000×6000`) prepared cleanly to `2048×1536` in **both Chromium and WebKit**.
   - Only `navigator.platform` / `navigator.userAgent` hit in `ask-ai/` is `shortcutHint()` (`PasteStep.tsx:38`).
5. **Privacy notice (Focus item 5):**
   - Shown over inert page with focus on `Continue`; `Continue` stores `castiron.askAi.noticeSeen = 'true'`, closes dialog, focuses heading; stays closed on reload and in a second tab.
   - All four dismissals (`Not now`, `Escape`, close button `×`, backdrop click) store nothing, replace history with `/food/$day/add?section=<id>&tab=quick` + `{ focusAskAi: true }`, land focus on `Ask AI` (verified still on `data-ask-ai-link` 8 animation frames later — not `<main>`), and browser Back does not reopen the notice.
   - Throwing `localStorage` shows notice every visit and works after `Continue`.
   - Account wipe (`apps/web/src/db/account.ts:130`) iterates `DEVICE_KEYS` and removes `castiron.askAi.noticeSeen` (covered by `store-lifecycle.test.ts`).
6. **Route, Route 3 entry, locale & units (Focus item 6 & common §3–§4):**
   - Lazy child route `/food/$day/ask-ai` opens in desktop right pane and full screen on iPhone.
   - Hand-edited URLs (missing `section`, unknown `section=not-a-real-uuid`, over-long 250-char `section`, numeric `section=1234`, extra params `q`/`tab`/`evil`) all open cleanly and fall back to the default section. Bad `$day` (`/food/2026-13-40/ask-ai`) renders the not-found page.
   - Back (`‹`) returns to Quick tab with focus on `Ask AI` (verified 8 frames later); `Describe instead` opens Multi-Add with focus in its box.
   - Reloading mid-flow drops the photo (`Choose photo`) while pasting and review still work.
   - `de-DE` locale decimal comma (`0,15 kg olive oil` → `150 g olive oil`) and `kJ` energy unit (`3,699 kJ`, no `kcal`) both verified in Chromium.
7. **Numbers-light (Focus item 7):** Verified across notice, photo/ask/paste steps, review, skipped list, and Undo toast (`"Added Oil, olive, salad or cooking to Snacks\n\nUndo"`): zero `kcal`/`kJ` outside the answer box (except the extractor leak in Issue 2).
8. **Accessibility (Focus item 8):**
   - Share-flow and copy-photo focusable DOM orders match `screens/food.md:495-500` exactly.
   - Every button and link on Ask AI and Route 3's `Ask AI` link measured ≥ 44×44 px (`smallTargets: []`; `Ask AI` 90×44 px).
   - 320 px and 720 px (200% zoom of 1440) reflow with `See the prompt` open and a 100-char unbroken skipped line had zero horizontal overflow (`scrollWidth === clientWidth`).
   - Global shortcuts (`?`, `/`, `g`) do not fire while typing in the textarea; `Cmd+Enter` and `Ctrl+Enter` trigger `Find foods`; `Enter` inserts a newline; `<kbd>` hint is `aria-hidden` and shown only at `lg:` (≥ 1024 px).
   - `prefers-reduced-motion: reduce` disables smooth scroll to review (unit-tested).
9. **Offline & bundle (Focus item 9):** Verified in `npm run ci` across all 3 Playwright projects and via `npm run check:bundle` + dist chunk grep.
10. **Scope (Focus item 10):** `git diff --stat 5afbc45...HEAD` touches only allowed paths. Untouched: `features/nutrition/index.ts`, B5a search/mine/serving/edit components and B5a tests (all pass unchanged), `scan/`, `off/`, `library/`, `workers/`, `ui/`, `app/`, `db/`, `sync/`, `sw.ts`, `package.json`, lockfile, root configs, CSP/`_headers`, and all other docs. Zero new dependencies, zero binary fixtures, zero `allowedConsoleErrors`.
11. **F1 pitfalls checked:** heading order (see Issue 3), lazy chunks (precached and offline-tested), one write per action (`saveGuard` + `isDisabled` on `Add all`), side effects after write (`onSaved` only when `ids !== null`), validate before storing (only matched ready rows reach `logEntries`), every async state ends (`preparing` → `ready`/`error`; matching → review/`MATCH_FAILED`), reuse of B5a review/data/units, Numbers-light across states (see Issue 2), multi-step state reset (new photo drops old immediately; new `Find foods` mounts fresh review via `key={review.seq}`; answer problem preserves prior review), no unexported public API claims, busy buttons (`isDisabled` on `Add all`; `PhotoStep`'s `isPending` does not navigate or close a modal).

---

## Unverified

- **Real-iPhone checks (K5 / ADR-0008 Verification):** one-tap `clipboard.writeText` + `navigator.share({ files })` transient user activation in iOS Safari tab and Home Screen PWA; ChatGPT, Claude, and Gemini appearing in the iOS share sheet; iOS's native JPEG encoder stripping EXIF/GPS (verified only on Linux Chromium and WebKit); 48 MP photo memory survival on a real iPhone without page reload; pasting into real ChatGPT, Claude, and Gemini accounts/apps (requires logins, out of scope).
