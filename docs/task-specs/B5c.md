# B5c — Nutrition: Ask your AI (FD-11)

Common rules: `docs/task-specs/_build-common.md` and `docs/task-specs/_feature-common.md` (read both first; do not
repeat what they cover).
- Model: claude-sonnet-5-5-high (reviewer: gemini-4-neon-high).
- Worktree: new child of `Kav1n/feat-fitness-nutrition-app`; commit there.
- Setup: `. .\scripts\env.ps1; npm ci` in your worktree, then build the fixture data bundles as `docs/notes/B2.md`
  describes (`npm run data:ensure`). Worktrees don't share `node_modules`.
- Depends on B5a (and through it U1, B4a, B1, B1b, B1c and B2), D2 (the dark-only theme) and U1f (the E2E console
  guard), all merged into your base. May run in parallel with B5b-1 and B5b-2, so touch none of their paths;
  Allowed paths names the shared seams.
- Area: `apps/web/src/features/nutrition/ask-ai/` (new), `packages/core/src/text/assistant-reply.ts` (new), and the
  small additive edits named in Allowed paths. PRD story: **FD-11**.
- Size: about 2–3 hours.

## Goal
Build Ask your AI (`docs/adr/0008-ask-your-ai.md`). The user takes or picks a meal photo, sends it with a ready-made
prompt to the assistant they already use (ChatGPT, Claude or Gemini; free plans work) and pastes the answer back.
Castiron turns the answer into Multi-Add lines, matches them against its own food database, and saves nothing until
the user has checked every row, each labelled "AI estimate". Castiron calls no AI service, makes no network request
in this flow, and never stores, syncs or uploads the photo. The AI only names foods and estimates amounts; energy and
nutrients come only from Castiron's database. This is option 1 of the user's decision of 2026-12-06: a connector,
"Sign in with ChatGPT" and any in-app or paid vision API were declined and stay out of scope. WB-1 and WB-2 hold, and
the page is dark-only (D2).

## Read
- `docs/adr/0008-ask-your-ai.md` in full. Its §8 table says what is verified and what only a real iPhone can confirm
  (K5).
- `docs/design/screens/food.md` Route 8 in full (layouts, "Choosing the ask step", States, Accessibility) and Route
  3's Quick tab (item 5: the `Ask AI` button and the `Describe instead` return); `docs/design/ia.md` §1.3 and the
  `/food/$day/ask-ai` row; `docs/design/content.md` §§1–3 and §5 in full (every string, and the prompt in §5.1).
- PRD §1, §6.4 FD-8 and FD-11 (its *AC* is your checklist), §6.13 WB-1 and WB-2.
- ARCHITECTURE §2.1, §3.3 (the route isn't listed there yet; ADR-0008 and `ia.md` fix it, and A1x adds the row), §4.9
  (`diaryEntries`: `flags`, `group`), §5.2, §13 (privacy) and §16.
- `docs/notes/B5a.md`: the `/food/$day` child-route seam, the Quick tab and Multi-Add components, the review and save
  API, the Undo toast and the `estimated` badge. Also `docs/notes/U1.md` and `apps/web/src/app/README.md`.
- Code you build on:
  - `packages/core/src/text/food-lines.ts` (`parseFoodLines`, `FoodLine`, `FoodLineAmount`, `FOOD_LINES_MAX`, and
    the private `MEASURE_UNITS` table your extractor copies), `packages/core/src/text/decimal.ts` (`parseDecimal`,
    `decimalSeparatorFor`), `packages/core/src/schema/common.ts` (`normalizeText`) and
    `packages/core/src/units/units.ts` (`KG_PER_LB`, `ML_PER_US_FL_OZ`);
  - `packages/core/src/schema/tables/diaryEntries.ts` (`flags.estimated`, `group`);
  - `apps/web/src/lib/storage.ts` (`DEVICE_KEYS`, `readBooleanStorage`, `writeBooleanStorage`) and its test;
  - `apps/web/src/ui/` (`ModalDialog`, `Button`, `TextAreaField`, `Banner`, and `announcePolite` /
    `announceAssertive` in `Toast.tsx`), and React Aria Components' `FileTrigger` (check the installed version's
    types under `node_modules/react-aria-components`).

## Decisions (binding)
1. **Option 1 only; nothing new to install.** Build only what ADR-0008 decides: no connector, no sign-in with an AI
   account, no in-app or paid vision API, and no request to any AI service. Add no dependency (no HEIC decoder, EXIF
   library or markdown renderer). The CSP, `Permissions-Policy` and the service worker stay unchanged (ADR-0008 §2):
   the assistant links are navigations, and the page makes no request of its own.
2. **Route.** `/food/$day/ask-ai` is a child route of `/food/$day` (`createRoute` + `lazyRouteComponent`, as
   `apps/web/src/app/README.md` shows), added through the child-route seam B5a's note describes, the same way B5b-1
   adds `/food/$day/scan`. On desktop it renders in the diary's right-hand `SplitPane` pane like `/food/$day/add`; on
   iPhone it is a full-screen sub-route. Validate `?section=<uuid>` with a plain parser (no Zod in route definitions),
   reusing B5a's add-route search parser if it exports one. A missing or unknown id falls back to the section B5a's add route uses in that case
   (`docs/notes/B5a.md`; if B5a defines none, the first diary section in order, noted in yours), and an invalid
   `$day` renders the not-found page. Back (`‹`) goes
   to `/food/$day/add?section=<id>&tab=quick` with router state `{ focusAskAi: true }` (decision 13). There are no
   other search params.
3. **Photo, in memory only** (`ask-ai/photo.ts`; food.md Route 8 States):
   - Pick it with React Aria's `FileTrigger` (`acceptedFileTypes={['image/*']}`, one file, no `defaultCamera`). The
     rendered input has `accept="image/*"` and no `capture` attribute, so iOS offers Photo Library, Take Photo and
     Choose File; a test asserts both.
   - `fitWithin(width, height, maxEdge = 2048)` is pure: whole pixels, each at least 1, the aspect ratio kept (the
     short edge rounded to the nearest pixel), never upscaled.
   - `preparePhoto(file)` decodes with `createImageBitmap(file, { imageOrientation: 'from-image' })`, draws the
     bitmap at the `fitWithin` size on a canvas and encodes with `canvas.toBlob(callback, 'image/jpeg', 0.85)`. It
     returns `{ ok: true; photo: File; width: number; height: number } | { ok: false }`, where `photo` is
     `new File([blob], 'castiron-meal.jpg', { type: 'image/jpeg' })`. A `finally` block calls `bitmap.close()` and
     sets the canvas to 0 × 0. A decode rejection, a `null` blob or a zero size gives `{ ok: false }`. Never fall back
     to the original file: it still carries its EXIF data. The browser functions are injectable, so unit tests can
     fake them.
   - The page component owns the `File` and one object URL for the thumbnail. Picking a new photo drops the old one
     at once; `Remove` and unmount drop it too, and every drop revokes the URL. If the page unmounts or another pick
     starts before `preparePhoto` settles, its result is ignored.
   - Re-encoding applies the orientation and writes no EXIF (checked locally in Chromium and WebKit, ADR-0008 §8). If
     an E2E project finds EXIF in the output or a wrong orientation, stop and ask the coordinator; don't add an EXIF
     library.
4. **Which ask step** (`ask-ai/flow.ts`; food.md "Choosing the ask step"):
   `chooseAskFlow({ coarsePointer, canShareFiles, canWriteImage })` returns `'share'` when the first two are true,
   otherwise `'copyPhoto'` when `canWriteImage` is true, otherwise `'basic'`.
   - `coarsePointer`: `matchMedia('(pointer: coarse)').matches`.
   - `canShareFiles`: `navigator.canShare?.({ files: [file] }) === true`; a throw counts as `false`. Before a photo
     exists, probe with an empty `File` of type `image/jpeg`; check again with the real photo once it is ready.
   - `canWriteImage`: `typeof window.ClipboardItem === 'function'` and
     `typeof navigator.clipboard?.write === 'function'`.
   - The copy-photo flow shows `Share photo` only when `canShareFiles` is true. Never sniff the user agent.
5. **`Copy prompt & share photo`, one tap** (share flow). In the click handler, with no `await` before both calls have
   started, call `navigator.clipboard.writeText(ASK_AI_PROMPT)` and keep its promise, then call
   `navigator.share({ files: [photo] })`. Share the file only, with no `text`, `title` or `url`: the prompt travels on
   the clipboard. Then:
   - the copy resolves: status `Prompt copied.`; it rejects, or `writeText` is missing: the prompt-copy failure;
   - `share()` rejects with `AbortError` (the sheet was closed): the share adds no message and no announcement (the
     copy's own status still shows); any other rejection: the share failure;
   - `Copy prompt` and `Save photo` stay visible in every case, so each part also works as its own tap.
6. **`Copy photo`** (copy-photo flow). In the click handler, with no `await` before it, call
   `navigator.clipboard.write([new ClipboardItem({ 'image/png': toPng(photo) })])`, passing the `Promise<Blob>`
   itself so the write starts inside the tap (Safari needs this; ADR-0008 §8). `toPng(photo)` lives in `photo.ts`: it
   decodes the prepared JPEG, draws it on a canvas and encodes PNG, with the same `close()` and 0 × 0 cleanup. PNG is
   the image type the async clipboard writes in every target browser. The PNG is made per tap and never kept. The
   write resolves: `Photo copied.`; it rejects: the photo-copy failure.
7. **The other ask-step controls** (every flow):
   - `Copy prompt` calls `writeText(ASK_AI_PROMPT)`; a missing API or a rejection shows the prompt-copy failure.
   - `See the prompt` is a disclosure button (`aria-expanded`) that shows `ASK_AI_PROMPT` as read-only, selectable
     plain text that wraps at 320 px.
   - `Save photo` is a link styled as a button: `<a href={thumbnailUrl} download="castiron-meal.jpg">`, reusing the
     thumbnail's object URL, so it is revoked with it. No status.
   - The links go to exactly `https://chatgpt.com`, `https://claude.ai` and `https://gemini.google.com`, with
     `target="_blank"` and `rel="noopener noreferrer"`. Add no path, query or fragment.
   - Before a photo is ready, step 2 shows `Choose a photo first.` in place of `Copy prompt & share photo`,
     `Copy photo`, `Share photo` and `Save photo`; `Copy prompt`, `See the prompt` and the links work without one.
   - Statuses show for 4 s; failures stay until the next action (food.md Route 8 States).
8. **Paste and `Find foods`:**
   - The answer box is U1's `TextAreaField` labelled `Your AI's answer`, 6 rows, with no `maxLength`: an answer over
     10,000 characters is an answer problem, so a long paste is never cut off silently.
   - `Paste` calls `navigator.clipboard.readText()`. Non-blank text replaces the box and runs `Find foods` at once.
     Blank text shows the clipboard-empty hint. A rejection or a missing API moves focus to the box and shows the
     paste-by-hand hint (the touch wording when `coarsePointer` is true).
   - `Find foods` (the button, or Cmd/Ctrl+Enter in the box; Enter adds a new line) calls
     `extractAssistantFoodLines(text, { decimalSeparator: decimalSeparatorFor(locale) })`, with `locale` from the
     same source B5a's Multi-Add uses. An error shows its `content.md` §5.6 copy as a `FieldError` tied to the box
     with `aria-describedby`, moves focus to the box and leaves the review as it was. A success replaces the review
     and moves focus to its heading.
   - The answer is untrusted text. Keep it in React state only, and render it, and every part of it, as text nodes:
     never `dangerouslySetInnerHTML`, a markdown renderer or autolinking.
9. **Extractor** (`packages/core/src/text/assistant-reply.ts`): pure and deterministic, with no DOM and no I/O. Its
   exports (write the types without `readonly`, like `food-lines.ts`):

   ```ts
   export const ASK_AI_PROMPT_VERSION = 1;
   export const ASK_AI_PROMPT = '…'; // content.md §5.1 exactly: LF, straight quotes, no final new line
   export const ASK_AI_REPLY_MAX = 10_000; // characters

   export type AssistantSkipReason = 'heading' | 'total' | 'prose' | 'noAmount' | 'unreadable';
   export interface AssistantSkippedLine {
     replyLine: string; // the answer's line, trimmed
     text: string; // replyLine after rules 3 and 5; the review shows this
     reason: AssistantSkipReason;
   }
   export interface AssistantFoodLine {
     source: string; // equals AssistantFoodItem.line
     amount: { kind: 'measure'; quantity: number; unit: 'g' | 'ml' }; // a whole number, at least 1
     query: string;
   }
   export interface AssistantFoodItem {
     replyLine: string; // the answer's line, trimmed
     line: string; // "<q> g <food>" or "<q> ml <food>"
     parsed: AssistantFoodLine; // the one item parseFoodLines(line) returns
   }
   export type AssistantReplyResult =
     | { ok: true; items: AssistantFoodItem[]; skipped: AssistantSkippedLine[]; usedCodeBlock: boolean }
     | { ok: false; error: 'empty' | 'tooLong' | 'noFoods' | 'tooManyItems'; skipped: AssistantSkippedLine[] };

   export function extractAssistantFoodLines(
     reply: string,
     options?: { decimalSeparator?: '.' | ',' },
   ): AssistantReplyResult;
   ```

   `AssistantFoodLine` must be assignable to `FoodLine`; a compile-time line in the test checks it (for example
   `const check: FoodLine = {} as AssistantFoodLine;`). The rules, in order:
   1. **Normalize.** Apply `normalizeText`, then turn `\r\n` and `\r` into `\n`. A blank answer is `empty`. An answer
      longer than `ASK_AI_REPLY_MAX` (its string length after this step) is `tooLong` before any other work. Both
      return `skipped: []`.
   2. **Pick the lines.** A line that starts, after up to 3 spaces, with 3 or more backticks or tildes opens a code
      block (any info string). The first block runs to the next line made only of the same character, at least as
      many times, or to the end of the answer. Every non-blank line inside it is a candidate. If there is no block,
      or the block yields no item, read the whole answer instead (`usedCodeBlock: false`). In the whole answer, the
      candidates are list items, table rows (lines that start with `|`) and lines that start or end with an amount
      after steps 3–5 (trailing punctuation, or one bracket group right after the amount, may follow it); every
      other non-blank line is `prose`. In both modes, fences, table separator rows (`|---|:-:|`), a table's header
      row (the row just before a separator) and horizontal rules (`---`, `***`, `___`) are dropped with no record.
   3. **Clean each candidate.** Remove a leading list marker (`-`, `*`, `+`, `•`, `·`, `–`, `—`, `1.`, `1)`, `(1)`),
      a blockquote `>`, a task box (`[ ]`, `[x]`), emphasis markers (`**`, `__`, `~~`, and `*` or `_` at a word
      edge) and backticks. Replace a markdown link `[text](url)` with its text. Collapse runs of spaces.
   4. **Skip headings and totals.** A heading starts with `#`, or ends with `:` and holds no amount. A total is a
      line whose first word (after a leading hedge word from step 5, as in `Estimated total: …`) is `total`,
      `totals`, `subtotal` or `sum`, followed by `:`, a dash, `(`, a number or the end; a line that contains
      `grand total`, `meal total`, `in total`, `total weight`, `total calories`, `total energy`, `altogether` or
      `overall`; or a table row whose first cell is `Total` or `Totals`. Matching ignores case. So
      `Total cereal – 30 g` and `Fage Total 0% yogurt – 170 g` stay foods.
   5. **Drop nutrition notes and hedges.** Nothing the AI says about nutrition is kept (ADR-0008 §5):
      - energy: `<number or range> kcal|cal|cals|calorie(s)|kJ|kilojoule(s)`, and `calories|kcal|energy: <number>`;
      - `<number> mg` and the word after it (`450 mg sodium`);
      - macros: `<number> g (of) protein|carb(s)|carbohydrate(s)|fat(s)|fiber|fibre`, but only when the text after
        it, up to the next `,`, `;`, `|`, bracket or the end of the line, is empty (so `30 g protein powder` and
        `20 g fat-free yogurt` stay); and `<macro>: <number> g` or `P|C|F: <number> g`;
      - keep sugar and salt amounts (they can be foods: `5 g sugar`), `0% fat`, `low-fat` and `2% milk`;
      - remove `~`, `≈` and the whole words `about`, `approx`, `approx.`, `approximate`, `approximately`, `around`,
        `roughly`, `est.`, `estimated`, `circa` and `ca.`;
      - then drop brackets left holding only spaces or punctuation and collapse spaces again. A candidate left with
        no letter or digit is dropped with no record.
   6. **Find the amount.** An amount is a number followed by a unit from a copy of `food-lines.ts`'s private
      `MEASURE_UNITS` table (g, kg, oz, lb, ml, l, fl oz and their spellings): any case, an optional dot, with or
      without a space, and followed by the end or a character that is not a letter, digit or `_` (as `food-lines.ts`'s
      `END_WORD`; so `2 large` is not litres).
      - Read numbers with `parseDecimal` and the separator option. A number touching `/` (`1/2 kg`) is not an
        amount. A number grouped with a space, U+00A0 or U+202F (`1 200 g`) makes the line `unreadable`: catch the
        grouping before calling `parseDecimal`, which accepts it. A no-break space between the number and its unit
        (`150`, U+00A0, `g`) is still an amount.
      - A range (two numbers joined by `-`, `–`, `—` or `to`, with the unit after the second number or after both:
        `150-180g`, `120 g - 150 g`) counts as its midpoint.
      - `<n> lb <m> oz` is one amount (`1 lb 2 oz` is 18 oz).
      - Convert to g or ml: oz × 28.349523125, lb × 1000 × `KG_PER_LB`, fl oz × `ML_PER_US_FL_OZ`, kg and l × 1000.
      - Use the line's first metric amount (g, kg, ml, l), otherwise its first imperial one. Two different metric
        values make the line `unreadable`; the same value twice is fine (`150 g (150 g)`).
      - Round half up to a whole number. A result between 0 and 1 becomes 1; exactly 0 makes the line `unreadable`.
      - A line with no amount is `noAmount` if it came from a code block, a list item or a table row, and `prose`
        otherwise.
   7. **Build the name.** Remove every amount from the line. Split what is left at `(`, `)`, `[`, `]`, `|`, `:`,
      `,` and `;`, at a dash with a space on either side or at the end of the text (so `low-fat` stays whole), and
      at `.`, `!`, `?` or `…` followed by a space. Trim each part and its trailing punctuation and drop empty parts;
      run `parseFoodLines(part, { decimalSeparator })` on each: drop it on `missingFood` (`2 tsp`, `1 cup`); when it
      gives one item with a count or portion and a query (`2 large eggs`), keep the query (`eggs`); otherwise keep
      the part as it is. Join the parts with single spaces, then drop multiplier tokens (`x2`, `2x`, `×2`) and a
      leading `of`, `a`, `an` or `the`. In a table row, the name is the first cell that has letters and no amount,
      the amount comes from the first cell that has one, and the other cells are ignored. An empty name, or one over
      12 words or 100 characters, makes the line `unreadable`.
   8. **Write and check the line:** `<q> g <name>` or `<q> ml <name>`, with `<q>` in plain digits (no grouping). It
      must parse back, with the same separator, to exactly one item with a `measure` amount of that unit and
      quantity and a non-blank query; that item is `parsed`. Anything else makes the line `unreadable`: for example
      `Eggs plus 2 apples – 100 g` gives `100 g Eggs plus 2 apples`, which parses as two items.
   9. **Limits and order.** More than `FOOD_LINES_MAX` (50) items is `tooManyItems`; no item is `noFoods`. When
      neither the code block nor the whole answer yields an item, return the code-block result (or the whole-answer
      result when there is no block). `items` and `skipped` keep the answer's order, and `skipped` holds every
      skipped line with its reason. The review shows only `noAmount` and `unreadable` lines, by their `text`;
      headings, totals and prose are dropped without comment.

   Known limits (list them in the note): a food name that starts with a number loses it (`7 Up – 330 ml` gives
   `330 ml Up`) or can't be read (`7-layer dip – 100 g`); `cl` and `dl` are not units; once the first code block
   yields items, later blocks are not read.

   **Golden examples.** Each one is a required test. The input is the only line of a ```` ```text ```` block, except
   the prose row, which is a whole answer with no block, and `\|` in a cell stands for `|`. For an item, assert its
   `line`; for a reason, assert `error: 'noFoods'` and that `skipped` holds that line with that reason (and its
   `text` where given).

   | Input | Result |
   |---|---|
   | `- **Grilled chicken breast** – ~150 g` | `150 g Grilled chicken breast` |
   | `Olive oil – ~10 ml (about 2 tsp)` | `10 ml Olive oil` |
   | `Rice: 1 cup (about 160 g)` | `160 g Rice` |
   | `Ribeye steak – 8 oz (227 g)` | `227 g Ribeye steak` |
   | `2 large eggs – 100 g` | `100 g eggs` |
   | `Chicken 150 g (31 g protein, 165 kcal)` | `150 g Chicken` |
   | `150-180g chicken` | `165 g chicken` |
   | `1 lb 2 oz brisket` | `510 g brisket` |
   | `12 fl oz cola` | `355 ml cola` |
   | `200 g of rice` | `200 g rice` |
   | `2% milk – 250 ml` | `250 ml 2% milk` |
   | `1 medium banana – 118 g` | `118 g banana` |
   | `30 g protein powder` | `30 g protein powder` |
   | `\| Steamed broccoli \| 85 g \|` | `85 g Steamed broccoli` |
   | `1,5 l water` (separator `,`) | `1500 ml water` |
   | `Pasta 100 g dry (250 g cooked)` | `unreadable` (two metric values) |
   | `150 g chicken and 30 g sauce` | `unreadable` (two metric values) |
   | `- **Steamed broccoli** (35 kcal)` | `noAmount`, with `text` `Steamed broccoli` |
   | `Total: ~650 kcal` | `total` |
   | `## Lunch`; `Here's what I see:` (two tests) | `heading` |
   | `The chicken looks grilled to me.` (whole answer, no block) | `prose` |

10. **Review** (food.md Route 8: the review layout and States). B5a's Multi-Add review does the work; this page
    wraps it:
    - Above the list: an `h2` `Check the foods ({n})` (`tabindex="-1"`, the focus target after a success), then the
      estimate banner (content.md §5.7) as a `role="note"`. U1's `Banner` sets `role="status"` (`alert` for
      `danger`), a live region, so render a small local note with `Banner`'s `info` look (the same token classes and
      an `aria-hidden` icon) and list a `role` option for `Banner` as a `ui/` candidate.
    - Give the review `items.map((item) => item.parsed)`, a `FoodLine[]`, not joined text, so it gets exactly the
      amounts the extractor checked. If B5a's review accepts only text, add an optional `lines` input that takes a
      `FoodLine[]`; its text path must behave exactly as before.
    - Add two optional, default-off props to B5a's review (the names are suggestions; record the final ones in the
      note): `estimateChip?: string` shows a chip with that text on every row and appends `, {chip}` to each row's
      accessible name ("Rice, white, cooked, 120 grams, AI estimate"); a save option makes every saved entry
      `estimated` and puts it in one `group` (decision 11). With the props unset, the review renders and saves as
      before, and B5a's tests pass unchanged.
    - Under the list: `Skipped 1 line.` / `Skipped {n} lines.`, counting only `noAmount` and `unreadable` lines, and
      the disclosure button `Show skipped lines` / `Hide skipped lines` (`aria-expanded`), which lists each line's
      `text` with its reason: `No grams or ml` (`noAmount`) or `Couldn't read this line` (`unreadable`). With no
      such lines, neither shows.
    - Matching (B5a's search worker), editing an amount or a match, unmatched rows (`Search again`, `Create food`),
      `Add all ({n})` and its disabled state at 0 stay B5a's; don't re-implement them. Running `Find foods` again
      replaces the whole review.
    - If B5a's components can't take these inputs through small additive edits, stop and ask the coordinator; don't
      fork them into `ask-ai/`.
11. **Save** (food.md Route 8 "Saving"; ADR-0008 §6). `Add all ({n})` uses B5a's Multi-Add save: one `putMany` of
    every ready row and one Undo. Through the save option, each entry gets `flags: { ...flags, estimated: true }`
    (its other flags kept), and every entry of one save gets the same
    `group: { id: crypto.randomUUID(), label: 'AI estimate' }`, made when the user taps `Add all`. On success go
    to `/food/$day` (on desktop the pane closes); B5a's Undo toast shows, and Undo removes every entry of that save.
    On failure B5a's save error shows and the review stays as it was. No schema change: `flags.estimated` and
    `group` already exist (ARCHITECTURE §4.9), and the photo, the prompt and the answer are never saved.
12. **Privacy notice** (food.md Route 8 States; content.md §5.3). On arrival the page reads
    `readBooleanStorage('castiron.askAi.noticeSeen', false)`. When it is `false`, U1's `ModalDialog` (dismissable,
    the default) shows the notice over the inert page, with `autoFocus` on `Continue`.
    - `Continue`: `writeBooleanStorage('castiron.askAi.noticeSeen', true)`, close, and focus the `h1`.
    - Every other way of closing it (`Not now`, Escape, the dialog's close button, a click outside) counts as
      `Not now`: navigate with `replace: true` (so browser Back doesn't reopen the notice) to
      `/food/$day/add?section=<id>&tab=quick` with router state `{ focusAskAi: true }`. Nothing is saved.
    - Pass `closeFocusMode="none"` and move focus yourself, so U1's two-frame focus restore can't land on `<main>`
      after focus has moved; a test checks where focus ends in both cases.
    - If storage throws or the write fails, the notice shows on every visit and the page still works after
      `Continue` (the helpers already catch).
    - Append `'castiron.askAi.noticeSeen'` at the end of `DEVICE_KEYS` in `apps/web/src/lib/storage.ts`, and update
      the exact list and the key count in the test name in `storage.test.ts`. If another task has appended a key in
      the meantime, keep both; the coordinator merges.
13. **Entry on Route 3** (food.md Route 3 Quick tab, item 5; content.md §5.2). In B5a's `tab=quick` component:
    - Add `Ask AI` at the end of the `Quick Add | Multi-Add` toggle row: a link styled as a button, accessible name
      `Ask AI about a meal photo`, to `/food/$day/ask-ai?section=<the current section id>`.
    - Read two router-state flags (TanStack Router `state`): `{ quickMode: 'multi' }` selects Multi-Add and focuses
      its text box (sent by `Describe instead`), and `{ focusAskAi: true }` focuses `Ask AI` (sent by `Not now` and
      by the Ask AI page's Back). Without a flag the tab behaves exactly as before.
14. **Numbers-light (WB-2).** B5c's own parts never show energy (`kcal` or `kJ`), in text or in accessible names, in
    any mode; the review rows show energy only as B5a's Multi-Add does, which is never in Numbers-light mode. The
    skipped list shows each line's `text`, which never holds energy (rule 5). The answer box shows the user's own
    paste unchanged. The banner and the chips are about grams and stay in both modes.
15. **No network; works offline.** The page makes no request of its own: no `fetch`, XHR, `sendBeacon`, WebSocket
    or `EventSource`, and no image, font or script URL other than `blob:` and the app's own precached assets (the
    service worker precaches every built chunk, so the lazy route works offline). Matching uses B5a's search worker
    and the local database; searching Open Food Facts from an unmatched row follows Route 3's consent rules, as in
    Multi-Add.
16. **Privacy** (ADR-0008 §2; ARCHITECTURE §13). Code in `ask-ai/` writes nothing to IndexedDB, the Cache API,
    `localStorage` (except the notice key), `sessionStorage` or the sync outbox; the only stored data is B5a's save
    of the checked entries. The photo, its object URL and the answer live in React state only, never in a URL,
    router state or log, and leaving the page drops them and revokes the URL. Neither `ask-ai/` nor the extractor
    calls `console`, and no error message includes the answer's text.
17. **Copy.** Every visible string, accessible name and announcement comes from `ask-ai/copy.ts`, which holds
    content.md §5.2–§5.7 verbatim; the prompt lives only in core (`ASK_AI_PROMPT`). `{n}` goes through
    `formatNumber` in `lib/format.ts`; `{section} · {day}` uses the section name and the day label the diary header
    uses (content.md §2.2). A string the docs don't give goes in the note under "Copy for content.md"; don't invent
    copy silently.
18. **Accessibility** (food.md Route 8 Accessibility, binding in full):
    - DOM order is the visual order and matches food.md's focus orders for the share and copy-photo flows.
    - Each step is a `section` named by its `h2`, which starts with the visually hidden `Step {i} of {total}: `; the
      number badge is `aria-hidden`.
    - Focus moves: the `h1` on arrival (or the notice's `Continue`); the review heading after a success; the answer
      box after an answer problem or a blocked paste; the photo button keeps focus while its label changes
      (`Choose photo` → `Preparing photo…` → `Change photo`) and gets it back after `Remove`.
    - Statuses go through `announcePolite`, and share and copy failures through `announceAssertive` (U1's
      `Toast.tsx`); a closed share sheet announces nothing; answer problems are the box's `FieldError`.
    - Each assistant link's accessible name ends with the visually hidden `, opens in a new tab`; the `↗` icon is
      `aria-hidden`.
    - `Find foods` shows a `<kbd>` hint at ≥ 1024 px: `⌘ Enter` on Apple platforms and `Ctrl Enter` elsewhere,
      decided by the same test as `isMacPlatform()` in `app/commands.tsx` (features may import only types from
      `app/`, so repeat that check and list it as a `lib/` candidate). The hint is `aria-hidden`, the shortcut
      accepts either modifier everywhere, and this is the page's only platform check.
    - Every button and link is at least 44 × 44 px; the page reflows at 320 px and at 200 % zoom with no sideways
      scrolling; with `prefers-reduced-motion: reduce` the jump to the review doesn't animate.

## Deliverables
All paths are under `apps/web/src/` unless stated. File names other than the core module, `photo.ts`, `flow.ts`,
`copy.ts` and `prompt.test.ts` are suggestions. Components this page needs that U1 lacks live in `ask-ai/` (not in
B5a's `components/` folder) and are listed in the note as `ui/` candidates.

1. **Extractor** (decision 9): `packages/core/src/text/assistant-reply.ts` and `assistant-reply.test.ts`, plus
   `export * from './assistant-reply.ts';` in `packages/core/src/text/index.ts`, right after the `food-lines.ts`
   export.
2. **Route and page** (decisions 2, 12, 16–18): `features/nutrition/ask-ai/routes.tsx` (the route definition),
   `ask-ai/AskAiPage.tsx` (the `h1`, `{section} · {day}`, the intro, the steps, `Describe instead`, the review and
   the notice), and the one additive edit to `features/nutrition/routes.tsx` that registers the route.
3. **Photo step** (decision 3): `ask-ai/photo.ts` (`fitWithin`, `preparePhoto`, `toPng`) and `ask-ai/PhotoStep.tsx`.
4. **Ask step** (decisions 4–7): `ask-ai/flow.ts` (`chooseAskFlow` and its three probes) and `ask-ai/AskStep.tsx`,
   covering the share, copy-photo and basic flows.
5. **Paste step** (decision 8): `ask-ai/PasteStep.tsx`.
6. **Review and save** (decisions 10, 11, 14): `ask-ai/AskAiReview.tsx` (the heading, the estimate note and the
   skipped summary and list, around B5a's review) and the optional props added to B5a's Multi-Add review and save.
7. **Notice** (decision 12): `ask-ai/PrivacyNotice.tsx`, the `DEVICE_KEYS` entry and the `storage.test.ts` update.
8. **Route 3 entry** (decision 13): the `Ask AI` button and the two router-state flags in B5a's `tab=quick`
   component.
9. **Copy** (decision 17): `ask-ai/copy.ts`.
10. **Tests** (see Tests and verification): unit and component tests next to their files, `ask-ai/prompt.test.ts`,
    `packages/core/src/text/assistant-reply.test.ts`, and `e2e/nutrition-ask-ai.spec.ts` with its helpers in
    `e2e/fixtures/nutrition/ask-ai/`.
11. **Note** `docs/notes/B5c.md` (see Hand-off) and the screenshots in `.shots/B5c/`.

## Allowed paths
- New files in `apps/web/src/features/nutrition/ask-ai/`.
- Small additive edits to these B5a files only, each listed in the note with its reason:
  - `apps/web/src/features/nutrition/routes.tsx`: register `/food/$day/ask-ai` through B5a's child-route seam.
    B5b-1 adds `/food/$day/scan` in the same file; the coordinator resolves the imports when the second of the two
    merges.
  - B5a's `tab=quick` component: the `Ask AI` button and the two router-state flags (decision 13).
  - B5a's Multi-Add review and save components: the optional, default-off inputs of decisions 10 and 11, nothing
    else. B5b-2 edits the review's `Create food` link; keep your edits on other lines.
- `apps/web/src/lib/storage.ts` (append the one key) and `apps/web/src/lib/storage.test.ts` (its exact list and the
  count in the test name).
- `packages/core/src/text/assistant-reply.ts`, `packages/core/src/text/assistant-reply.test.ts` and the one export
  line in `packages/core/src/text/index.ts`.
- `e2e/nutrition-ask-ai*.spec.ts` and `e2e/fixtures/nutrition/ask-ai/` (scripts and text only; no binary files: the
  tests build their photo at run time).
- The root `vitest.config.ts`: only the `'apps/web/src/features/nutrition/**': { lines: 80 }` threshold, and only
  if B5a hasn't added it.
- `docs/notes/B5c.md` and `.shots/B5c/`.

Touch nothing else. In particular, not: `features/nutrition/index.ts` (B5b-1 and B5b-2 both edit it, so this task
doesn't use the shared-files default; ask the coordinator if the seam needs it); B5a's `tab=search` and `tab=mine`
components, serving picker and entry editing; `features/nutrition/scan/`, `off/` and `library/`;
`apps/web/src/workers/`, `ui/`, `app/`, `db/`, `sync/` and `sw.ts`; `package.json`, the lockfile, other root configs and
the CSP; any other doc.

## Tests and verification
Everything in `_feature-common.md`, plus the following.

**Extractor** (`assistant-reply.test.ts`; core coverage stays at or above 90 % lines):
- Three synthetic answers, each written in the style of one assistant (not real transcripts; say so in a comment).
  Each test asserts every `line`, every `skipped` entry with its reason and `text`, and `usedCodeBlock`.
  - ChatGPT style: an intro sentence, a ```` ```text ```` block of amount-first lines and a closing sentence; only
    the block is read (`usedCodeBlock: true`).
  - Claude style, no block: bold bullets with `– ~150 g` and `(about 2 tsp)`, a `Total: ~650 kcal` line and a
    closing caveat.
  - Gemini style, no block: a heading, a table with a header row, a separator and a `Total` row, a range
    `120–150 g`, `1 cup (about 160 g)` and a note under the table.
- Every golden example in decision 9.
- Edge cases:
  - limits: empty and whitespace-only answers; 10,000 and 10,001 characters after normalizing; 50 and 51 items;
  - code blocks: an empty block falls back to the whole answer; an unclosed fence runs to the end; `~~~` fences; a
    block with no item falls back, and rule 9 returns the block's result when the whole answer has no item either;
  - markdown: numbered lists (`1.`, `1)`, `(1)`), task boxes, blockquotes and links;
  - amounts: every unit and spelling, with its conversion and rounding; `150g`, `150 G` and `150 grams`; a decimal
    comma with `decimalSeparator: ','`; `1,250 g` with `'.'`, which `parseDecimal` reads as 1250 g; two different
    metric values; `1/2 kg`; `1 200 g`; `0 g`; `0.4 g`, which becomes 1 g;
  - nutrition notes: macros removed next to `protein powder` and `fat-free yogurt`, which stay; sugar and salt
    amounts kept; `0% fat`, `low-fat` and `2% milk` kept;
  - line types: every total form, with `Total cereal – 30 g` and `Fage Total 0% yogurt – 170 g` kept as foods; a
    table header dropped with no record; headings; prose;
  - names: over 12 words or 100 characters; HTML-looking text (`<b>Rice</b> – 100 g`) comes back as a plain string,
    changed only by the rules;
  - drift: every unit word the extractor accepts parses as a measure unit in `parseFoodLines`, so the copied table
    can't drift from the private one.
- A `fast-check` property test (about 200 runs, fixed seed) over generated answers: every item's `line` re-parses
  with `parseFoodLines` to exactly its `parsed`; every quantity is a whole number of at least 1; the same input always
  gives the same output; no `text` holds an energy unit.
- The compile-time check that `AssistantFoodLine` is assignable to `FoodLine`.

**Prompt** (`apps/web/src/features/nutrition/ask-ai/prompt.test.ts`): start with `// @vitest-environment node` and
load `node:fs` the way `apps/web/src/ui/tokens.contrast.test.ts` does (`const nodeFsSpecifier = 'node:' + 'fs'`).
Read `new URL('../../../../../../docs/design/content.md', import.meta.url)`, turn `\r\n` into `\n` (a Windows
checkout may have CRLF), take the ```` ```text ```` block under the heading that starts `### 5.1 Prompt`, and
assert it equals `ASK_AI_PROMPT`. Also assert that the constant has no `\r`, no curly quotes and no trailing new
line, and that `ASK_AI_PROMPT_VERSION` is 1. Core can't hold this test: its lint rules ban Node built-ins and it has
no Node types.

**Web unit tests:**
- `fitWithin`: 4032 × 3024 → 2048 × 1536; 3000 × 2000 → 2048 × 1365; 1000 × 800 unchanged; 2048 × 2048
  unchanged; 1 × 10000 → 1 × 2048; 3024 × 4032 → 1536 × 2048.
- `preparePhoto` with fake browser functions: the decode options, the `toBlob` type and quality, the `File` name and
  type; `close()` and the 0 × 0 canvas after success and after every failure; a decode rejection, a `null` blob and
  a zero size each give `{ ok: false }`. The same checks for `toPng`.
- `chooseAskFlow`: the full truth table; a throwing `canShare` counts as `false`.

**Component tests** (jsdom; mock `navigator.share`, `navigator.canShare`, `navigator.clipboard`, `ClipboardItem`,
`matchMedia`, `URL.createObjectURL` and `URL.revokeObjectURL`; inject a fake `preparePhoto`):
- the notice: shown when the key is unset; `Continue` saves the key and focuses the `h1`; `Not now` and Escape
  navigate with `{ focusAskAi: true }` and save nothing; a throwing storage still lets the page work;
- every state in food.md Route 8 States, in each of the three flows;
- the file input has `accept="image/*"` and no `capture`; each link's `href`, `target` and `rel` are exact;
- share: `writeText` starts before `share`, with no `await` between them; `share` gets `{ files: [photo] }` only;
  `AbortError` adds no message and no announcement beyond the copy's status; any other rejection shows the share
  failure and announces it assertively; a rejected `writeText` shows the prompt-copy failure;
- copy photo: `clipboard.write` is called synchronously in the click handler with a `ClipboardItem` whose
  `image/png` value is a promise;
- paste: non-blank text runs `Find foods`; blank text shows the empty-clipboard hint; `NotAllowedError` and a missing
  API show the hint in both wordings; each answer problem shows its `FieldError`, moves focus to the box and leaves
  the review unchanged;
- the review: the heading and its count, the note, a chip on every row and in its accessible name, the skipped
  summary and list; an answer holding HTML or markdown renders as text;
- the save: every entry is `estimated`, and all entries share one `group` labelled `AI estimate` with one UUID;
- Numbers-light: no `kcal` or `kJ` in the page's text or accessible names outside the answer box;
- unmount revokes the object URL; a `preparePhoto` that settles after unmount or after a newer pick is ignored;
- Route 3: the `Ask AI` button and its accessible name, and both router-state flags.

**Integration** (fake-indexeddb and the real repositories): `Add all` saves N entries, each with `flags.estimated`
true and the same `group`; Undo removes all N.

**E2E** (`e2e/nutrition-ask-ai.spec.ts`; every title starts with `[FD-11]`; all three projects unless a bullet says
otherwise). Import `test`, `expect` and `expectNoAxeViolations` from `e2e/support/test.ts`; keep U1f's console and
page-error guard on and set no `allowedConsoleErrors`. One exception: the offline test may allow a `Failed to load
resource` message for a same-origin URL that the shell (not `ask-ai/`) requests while offline, with the narrowest
pattern and a comment giving the reason, listed in the note. Before a test that matches foods opens the page, load the
app and wait until the food database has finished loading (for example, a search on `/food/<today>/add` finds
`olive oil`). The tests paste this answer, which has a code block, hedges, a portion word, the AI's own nutrition
numbers, a food with no match, a line with no amount and a total outside the block:

````text
Here's my best estimate for this plate:

```text
Cooked white rice – ~180 g
Olive oil – 1 tbsp (about 14 g)
Roasted chicken breast – 150 g (31 g protein, 260 kcal)
Boiled broccoli – 85 g
Gochujang – 15 g
Steamed carrots (35 kcal)
```

Total: ~710 kcal. Portions are estimates from the photo.
````

It gives `180 g Cooked white rice`, `14 g Olive oil`, `150 g Roasted chicken breast`, `85 g Boiled broccoli` and
`15 g Gochujang`, skips `Steamed carrots` as `noAmount`, and never reads the total. No food in the fixture catalog
matches `Gochujang`.

- **Test photo, built at run time** (no binary file in git): draw a 3000 × 2000 canvas in the page, left half red
  and right half blue, and export it with `toDataURL('image/jpeg')`. In Node, splice an EXIF APP1 segment in right
  after SOI, holding Orientation 6, Make `CASTIRON-FIXTURE-MAKE` and a GPS IFD whose GPSMapDatum is
  `CASTIRON-FIXTURE-GPS` (a few dozen lines, no library). Pick it as `meal.jpg` (`image/jpeg`) through the chooser
  that `Choose photo` opens: `page.waitForEvent('filechooser')`, then `setFiles({ name, mimeType, buffer })`.
- **Mocks** (`page.addInitScript`, so they exist before the app loads): `navigator.share`, `navigator.canShare`,
  `navigator.clipboard.writeText`, `readText` and `write`, a recording `ClipboardItem`, and a `matchMedia` wrapper
  that can force `(pointer: coarse)`. Each call is appended to `window.__askAi` in call order. `share` also keeps
  each `File`, and `write` awaits each item's `image/png` value and keeps the `Blob`, so a test can check them in
  the page; decode them there with `createImageBitmap` (fetching a `data:` URL would break the CSP). A per-test
  setting makes `share`, `writeText` or `readText` reject with a `DOMException` of a given name, and makes
  `canShare` return `false`.
- **Notice:** it shows on the first visit; `Continue` closes it and focuses the `h1`; after a reload it stays
  closed; the only change to `localStorage` is `castiron.askAi.noticeSeen` = `'true'`. In a fresh context,
  `Not now` opens the Quick tab with focus on `Ask AI`, saves nothing, and browser Back doesn't show the notice
  again.
- **Share flow** (iphone-webkit and desktop-chromium, both with the coarse-pointer mock forced on):
  - Once the photo is ready, `Copy prompt & share photo` calls `writeText` before `share`, with exactly the prompt:
    read the ```` ```text ```` block under the heading that starts `### 5.1 Prompt` in `docs/design/content.md`
    with `node:fs`, turning `\r\n` into `\n`.
  - `share` gets one argument whose only key is `files`: one file, `image/jpeg`, named `castiron-meal.jpg`.
  - Its bytes start with `FF D8`; walking the segments from SOI to SOS finds no APP1, and the file contains neither
    `Exif\0\0` nor either fixture string (list the segments found in the note). Decoded in the page it is
    1365 × 2048 (± 1 px), red at the top and blue at the bottom, so the orientation was applied.
  - `Paste` (the `readText` mock) fills the box with the answer above and runs `Find foods`. The heading reads
    `Check the foods (5)` and has focus, the estimate note shows, all five rows carry the `AI estimate` chip, the
    `Gochujang` row shows B5a's no-match state, and `Skipped 1 line.` opens to `Steamed carrots` with
    `No grams or ml`. Assert that the other four rows have a match, but not which food B5a ranks first.
  - `Add all (4)` saves: the diary for that day shows the four entries with B5a's estimated badge, and Undo removes
    all four.
- **Share and paste failures:** when `share` rejects with `AbortError`, the page shows only the copy's
  `Prompt copied.`, with no share failure, and U1's assertive live region stays as it was; `NotAllowedError` shows
  the share failure and announces it in the assertive region. A `readText` that rejects with `NotAllowedError` puts
  focus in the box and shows the paste-by-hand hint (the touch wording wherever the mock is on). Typing the answer and
  pressing `Control+Enter` runs `Find foods`.
- **Copy-photo flow** (desktop-chromium and desktop-webkit, no coarse pointer):
  - The four step headings are named `Step 1 of 4: Photo` through `Step 4 of 4: Paste the answer`.
  - `Copy photo` writes one `ClipboardItem` whose `image/png` bytes start with `89 50 4E 47`, decode to
    1365 × 2048 (± 1 px) and hold neither fixture string; `Photo copied.` shows.
  - `Copy prompt` writes exactly the prompt, and `Prompt copied.` shows.
  - `Save photo` starts a download whose `suggestedFilename()` is `castiron-meal.jpg` and whose bytes pass the
    same JPEG checks.
  - `Share photo` shows only when the `canShare` mock returns `true`.
  - Each link's `getAttribute('href')` is exactly `https://chatgpt.com`, `https://claude.ai` or
    `https://gemini.google.com`, with `target="_blank"` and `rel="noopener noreferrer"`. Never click them.
- **Photo that can't be opened:** `meal.heic` (`image/heic`, random bytes) shows the error with `Choose another` and
  `Describe instead`; `Describe instead` opens the Quick tab in Multi-Add with focus in its text box.
- **Answer problems:** an empty box, 10,001 characters and an answer with no amounts (`noFoods`) each show their
  `FieldError` and move focus to the box.
- **Numbers-light:** turn it on through the settings screen if your base has one, otherwise with `seedRecords` and a
  settings record. Once the review shows, neither the page's `innerText` nor its ARIA snapshot
  (`page.locator('body').ariaSnapshot()`) contains `kcal` or `kJ`, leaving out the answer box itself.
- **Offline, and nothing kept:**
  - Wait for `navigator.serviceWorker.ready`, so the precache is complete. Then, before opening the page, record
    the `localStorage` and `sessionStorage` entries, the Cache Storage cache names and entry counts, and the record
    count of every IndexedDB store (`indexedDB.databases()`, then a count per store, closing each connection at
    once).
  - Then call `context.setOffline(true)`, log every request with `context.on('request')`, open the page and run
    the share flow up to the review: it works, and every logged request is same-origin, `blob:` or `data:`.
  - Before `Add all`, the only storage change is the notice key, and no IndexedDB store count has changed. If the
    shell writes to a store in the background, leave that store out and name it in the note.
  - After `Add all`, only the stores B5a's save writes have changed (name them in the note), and none of their
    changed records holds a `Blob`, `File`, `ArrayBuffer` or typed array.
  - If offline navigation can't work in a WebKit project for a Playwright reason (not an app bug), stop and ask the
    coordinator before skipping it there; a skip is `test.skip(browserName === 'webkit', '<reason>')` with a note
    line.
- **axe** (`expectNoAxeViolations`): the notice (while it is open, disable only `landmark-one-main` and
  `page-has-heading-one`, with a comment, as `shell.spec.ts` does), no photo, photo ready, the photo error, an
  answer problem, the review, and the review in Numbers-light mode.
- **Screenshots** of the same states at 390 × 844 (iphone-webkit) and 1440 × 900 (desktop-chromium), saved to
  `.shots/B5c/`.
- Firefox isn't a Playwright project, so say in the note that E2E doesn't cover it. The component tests cover the
  flows it gets: copy-photo in Firefox 127 and later, basic before that.

## Done when
- Every test above passes in each Playwright project it runs in, and `npm run ci` is green at your final commit.
- Coverage holds: core at or above 90 % lines, and `apps/web/src/features/nutrition/**` at or above 80 % lines.
- The initial route stays within the 200 KB gzip budget: the page and the extractor load only with
  `/food/$day/ask-ai`. The note gives the initial-route gzip size before and after.
- The note's story → test table maps each clause of FD-11's *AC* to at least one test.
- The golden examples, the prompt test and the privacy checks (the JPEG walk, the request log and the storage diff)
  pass.
- axe passes on every listed state, the screenshots are in `.shots/B5c/`, and the note is complete.
- With no new prop or router-state flag set, B5a's screens behave exactly as before and B5a's tests pass unchanged.

## Hand-off
Write `docs/notes/B5c.md` as `_build-common.md` and `_feature-common.md` say, commit it, then send `worker_done`
with a 5–10 line summary that names your branch and final commit. The note must also give:
- the story → test table, with one row per clause of FD-11's *AC*;
- the seam: how the route was added, and every edit to B5a's files (file, what changed, why), with the final names
  of the review props and the router-state flags;
- the exports added to `features/nutrition/index.ts` (none are expected; say so);
- `ui/` candidates: the step `section` with its number badge, the skipped-lines disclosure, the button that shows a
  copy status, and a `role` option for `Banner`; and a `lib/` candidate: the platform check behind the `<kbd>`
  hint;
- "Copy for content.md": every string you needed that the docs don't give;
- results: test counts, coverage, E2E per project, the bundle sizes, and the JPEG segments each engine wrote;
- a real-device checklist for K5 (ADR-0008 Verification), for the user to run:
  - iPhone, in a Safari tab and in the home-screen app: one tap copies the prompt and opens the share sheet;
    ChatGPT, Claude or Gemini appear in the sheet, or the Save Image path works; the answer pastes back;
  - iPhone: a 48 MP photo prepares without the page reloading, and the shared photo, saved and opened in Photos,
    shows no location and no camera model;
  - Mac or PC: `Copy photo` pastes into a new chat on chatgpt.com, claude.ai and gemini.google.com;
- what ARCHITECTURE should record (the route row, the privacy lines, the device key and the core module), and the
  `flags.estimated` doc comment in core's `diaryEntries.ts` (it says the user marked the amount as a guess; B5c sets
  it for AI estimates too), as a proposal for the coordinator;
- the known limits: a food name that starts with a number, `cl` and `dl`, only the first code block is read, HEIC
  on desktop browsers that can't decode it, and no E2E run in Firefox.
