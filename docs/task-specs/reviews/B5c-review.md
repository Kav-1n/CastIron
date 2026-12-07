# B5c-review — Independent review of task B5c (Ask your AI: photo, prompt, paste, review)

Read `docs/task-specs/reviews/_feature-review-common.md` first and do everything in it; this file adds the task
specifics and the focus items. B5c isn't in that file's title list yet; the common part applies in full.

- Task: B5c (`docs/task-specs/B5c.md`), author **claude-sonnet-5-5-high**. You are a different model family on
  purpose.
- Worktree: `C:/Users/kav1n/orca/workspaces/fitnessAppAttempt/b5c-ask-ai` (branch `Kav1n/b5c-ask-ai`; the
  coordinator confirms both when it starts you).
- Output: `docs/notes/B5c-review.md`, committed alone as `docs(notes): B5c review`.
- Extra reading: `docs/adr/0008-ask-your-ai.md` in full (§8 says what is verified and what only a real iPhone can
  confirm); PRD §6.4 FD-8 and FD-11 (its *AC* is the checklist) and §6.13 WB-1, WB-2; `docs/design/screens/food.md`
  Route 8 in full and Route 3's Quick tab (item 5); `docs/design/content.md` §5 (every string, and the prompt in
  §5.1); ARCHITECTURE §4.9 (`flags`, `group`) and §13; `docs/notes/B5a.md` (the `/food/$day` child-route seam, the
  Multi-Add review and save, the Undo toast and the `estimated` badge) and `docs/notes/U1.md` (`ModalDialog`,
  `Banner`, the live regions).
- What you can't check: the real-iPhone items (one tap on iOS, the AI apps in the share sheet, iOS's own JPEG
  encoder, a 48 MP photo's memory use) and pasting into the real assistants, which needs their logins. Mark these
  **unverified**; the author's note lists them as the K5 checklist for the user. Don't sign in to any assistant.
- Test inputs: build photos at run time as B5c's E2E does (B5c.md:504–508) or with the author's helper in
  `e2e/fixtures/nutrition/ask-ai/`, and keep every file you make in the OS temp dir. A `.mjs` probe there can
  `await import('file:///…/packages/core/src/text/assistant-reply.ts')` directly: Node 26 strips the types.

## Focus items (in addition to the common checks)
1. **Privacy: Castiron keeps and sends nothing** (B5c.md:62–80, 115–127, 318–327; ADR-0008 §2).
   - Grep `features/nutrition/ask-ai/` and `assistant-reply.ts` for `indexedDB`, `localStorage`, `sessionStorage`,
     `caches`, `fetch(`, `XMLHttpRequest`, `sendBeacon`, `WebSocket`, `EventSource` and `console.`. The only storage
     call allowed is the notice key through `readBooleanStorage` / `writeBooleanStorage`.
   - Pick a JPEG with EXIF Orientation 6, a camera make and a GPS block. Walk the segments from SOI to SOS of the
     file `share` receives and of the `Save photo` download, and decode the PNG that `Copy photo` writes: no APP1,
     neither marker string anywhere, upright (red on top for the E2E photo) and a long edge of 2,048 px. List the
     segments you found per engine. A photo already under 2,048 px keeps its size.
   - Never the original file: make decoding fail (a `.heic` of random bytes, a truncated JPEG, a 0-byte file) and,
     in a probe, make `toBlob` give `null`. The share, copy and save controls stay unavailable (`Choose a photo
     first.` or the error state), and no path hands the picked `File` to `share`, a `ClipboardItem` or the download
     link.
   - Object URLs: wrap `URL.createObjectURL` and `URL.revokeObjectURL` in an init script and count the calls through
     a pick, a second pick, `Remove`, a pick that settles after you leave the page, and leaving the page. Every URL
     made is revoked, and `Save photo` reuses the thumbnail's URL. In `photo.ts` (`preparePhoto` and `toPng`),
     `bitmap.close()` and the 0 × 0 canvas run in `finally`, after success and after every failure.
   - Request log: run the whole flow online, then offline, with `context.on('request')`. Every request is
     same-origin, `blob:` or `data:`. None goes to an assistant or to Open Food Facts, unless you start a search from
     an unmatched row, and that one follows Route 3's consent rules.
   - Storage diff: snapshot `localStorage`, `sessionStorage`, Cache Storage and the record count of every IndexedDB
     store before and after a full run through `Add all`. Only the notice key and B5a's saved entries change, and no
     stored record holds a `Blob`, `File`, `ArrayBuffer`, typed array or `data:` URL.
   - The answer stays in React state: put a unique marker word in the answer's intro sentence, then search the URL,
     `history.state`, every store, the console and any error text for it.
   - The answer is text, never markup: paste `<img src=x onerror=alert(1)>`, `<b>Rice</b> – 100 g` and
     `[Rice](https://example.com) – 100 g`, inside a code block and without one. Nothing runs, nothing turns bold and
     no link appears in the box, the review rows or the skipped list. Grep for `dangerouslySetInnerHTML`,
     `innerHTML` and any markdown or linkify import.
2. **Honest "AI estimate" labels** (B5c.md:264–293; ADR-0008 §§5–6; FD-11 *AC*).
   - Every review row, matched or not, shows the `AI estimate` chip, and its accessible name ends with
     `, AI estimate` (read the accessibility tree, not only the visible text). The chip stays after you edit a row's
     amount or food: decision 10 puts it on every row.
   - The estimate note (content.md §5.7, word for word) sits right after the heading as a `role="note"`, with
     Numbers-light on and off. It is not a live region (no `role="status"` or `aria-live`), so it isn't announced on
     every render.
   - Counts: with the E2E answer (B5c.md:485–498) the heading reads `Check the foods (5)`, because the unmatched
     `Gochujang` row counts, and the button reads `Add all (4)`.
   - Saved entries: each has `flags.estimated === true` with its other flags kept, and all entries of one save share
     one `group` `{ id, label: 'AI estimate' }` with a fresh UUID (save twice: two ids). B5a's estimated badge
     shows on each in the diary. Undo removes that save's entries and nothing else.
   - No AI number is used: each saved entry's energy and macros equal the matched database food at the checked
     amount (work one out by hand from the fixture data), never the answer's `260 kcal` or `31 g protein`. Lines whose
     only number is energy or sodium (`Steamed carrots (35 kcal)`, `Soup – 1 bowl (~180 kcal, 900 mg sodium)`, inside
     the code block) are listed as skipped, with no `kcal`, `kJ` or `mg` left in their text.
   - The page's copy matches content.md §5.2–§5.7 word for word and keeps WB-1 (no good or bad foods, no alarms). Any
     string the docs don't give is listed in the note under "Copy for content.md".
3. **Extractor robustness** (B5c.md:128–262).
   - Run every golden example (B5c.md:240–262) through the module yourself, and read the three style tests: each
     asserts every `line`, every skipped entry with its reason and `text`, and `usedCodeBlock`.
   - Feed your own hostile answers and say what each one gives. Nothing may throw, and no energy number may become
     grams. Include at least: `Chicken – 250 kcal`; `Rice 200 g (837 kJ)`; `Chicken 150g 31g protein`;
     `Estimated total: 650 kcal`, `Grand total` and `| Total | 650 kcal |` (dropped) next to `Total cereal – 30 g`
     and `Fage Total 0% yogurt – 170 g` (kept); a table with a header row; two code blocks (once the first yields
     items, the second isn't read); an empty first block; an unclosed fence; CRLF and lone `\r` line ends; `150\u00a0g`
     and `150\u202fg` (no-break spaces) and a zero-width space inside a name; `1/2 kg`, `1 200 g`, `0 g` and `0.4 g`;
     `1,5 l` with `,` and `1,250 g` with `.`; a 13-word name; 50 and 51 items; 10,000 and 10,001 characters.
   - Every item's `line` parses back with `parseFoodLines` to exactly its `parsed` (loop over your whole set), and a
     second run on the same input gives a deep-equal result.
   - Time the worst cases: 10,000-character answers made of `(((…`, `1 1 1 …`, `- - - …` and long runs of spaces or
     digits. Report the slowest run; anything over about 100 ms on desktop is a finding (look for regexes that
     backtrack).
   - Compare the unit table copied from `food-lines.ts`'s private `MEASURE_UNITS` with the original, and read the
     drift test: it must fail if the copy gains a unit that `parseFoodLines` doesn't accept.
   - `prompt.test.ts` reads `docs/design/content.md` itself (not a copy), takes the block under the heading that
     starts `### 5.1 Prompt` and compares it exactly. It also checks that the constant has no `\r`, no curly quote and
     no final new line, and that the version is 1. A test that can't fail is a finding.
   - The known limits in the note match B5c.md:231–233; any other limit you find goes in your review.
4. **Share and clipboard fallbacks on iPhone and desktop** (B5c.md:81–114; food.md Route 8 "Choosing the ask
   step").
   - Read the click handlers. Share: `writeText(ASK_AI_PROMPT)` starts first and `share({ files: [photo] })` second,
     with no `await` or other async step (a `canShare` re-check, a lazy import) before both have started, and the
     share data has only `files`. Copy photo: `clipboard.write([new ClipboardItem({ 'image/png': … })])` runs
     synchronously in the handler with the `Promise<Blob>` itself, not an awaited `Blob`.
   - With the share and clipboard mocks (iphone-webkit, or Chromium with the coarse-pointer mock), drive every
     branch: `AbortError` shows only `Prompt copied.` and adds nothing to the assertive region; `NotAllowedError` or
     any other rejection shows the share failure and announces it assertively; a rejected or missing `writeText`
     shows the prompt-copy failure; `Copy prompt` and `Save photo` stay visible throughout.
   - Flow choice: a `canShare` that returns `false` or throws gives copy-photo when `ClipboardItem` and
     `clipboard.write` exist, and basic otherwise. Delete `navigator.share`, `navigator.canShare` and `ClipboardItem`
     in an init script (like an older Firefox): the basic flow still takes a typed answer to a saved review. On
     desktop, `Share photo` shows only when `canShare` passes.
   - Paste: non-blank text fills the box and runs `Find foods`; blank text shows the empty-clipboard hint; a rejected
     or missing `readText` moves focus to the box and shows the paste-by-hand hint, in the touch wording only with a
     coarse pointer. The box has no `maxLength`: paste 12,000 characters, check that none are cut off and that the
     `tooLong` message shows.
   - Links: `getAttribute('href')` is exactly `https://chatgpt.com`, `https://claude.ai` or
     `https://gemini.google.com` (no path, query or fragment, so no `?q=`), with `target="_blank"` and
     `rel="noopener noreferrer"`. `See the prompt` shows exactly `ASK_AI_PROMPT` as selectable text and toggles
     `aria-expanded`. `Save photo` downloads `castiron-meal.jpg`, which passes the JPEG checks of item 1.
   - The file input has `accept="image/*"`, no `capture`, and takes one file. A large photo (8000 × 6000, about
     48 MP) prepares in Chromium and WebKit without an error and comes out at 2048 × 1536.
   - Grep `ask-ai/` for `userAgent`, `userAgentData`, `navigator.platform` and `vendor`: every hit must be the
     `<kbd>` hint's copy of the `isMacPlatform()` test (B5c.md:344–347).
5. **Privacy notice** (B5c.md:294–307; content.md §5.3).
   - It shows before the page can be used, over an inert page, with focus on `Continue`. `Continue` stores
     `castiron.askAi.noticeSeen` = `'true'`, closes the dialog and focuses the `h1`; after a reload, and in a second
     tab, it stays closed.
   - `Not now`, Escape, the close button and a click outside all store nothing and replace the history entry with
     `/food/$day/add?section=<id>&tab=quick` and router state `{ focusAskAi: true }`. Focus ends on `Ask AI` (read
     `document.activeElement` a few frames later: not `<main>`), and browser Back doesn't bring the notice back.
   - With a `localStorage` that throws (an init script), the notice shows on every visit and the page works after
     `Continue`.
   - The key is appended at the end of `DEVICE_KEYS`, `storage.test.ts` checks the exact list and the count in the
     test name, and the account wipe removes it (set it, run the wipe if your base has one, check that it's gone).
   - The title, the three paragraphs and both actions match content.md §5.3 word for word, and the title is the
     dialog's accessible name.
6. **Route and the Route 3 entry** (B5c.md:53–61, 308–313).
   - `/food/$day/ask-ai` is a lazy child of `/food/$day`: on desktop it opens in the diary's right-hand pane like
     `/food/$day/add`, and on iPhone it is full screen. A missing or unknown `section` falls back to B5a's default
     section, a non-UUID `section` is treated as B5a's add route treats it, a bad `$day` (`2026-13-40`) shows the
     not-found page, and extra search params change nothing.
   - Back (`‹`) returns to that section's Quick tab with focus on `Ask AI`. `Ask AI` sits at the end of the
     `Quick Add | Multi-Add` row, is named `Ask AI about a meal photo`, and links to
     `/food/$day/ask-ai?section=<current id>`.
   - `Describe instead` (under the steps, in the photo error and in the `noFoods` message) opens Multi-Add with focus
     in its text box. Without a router-state flag, the Quick tab behaves exactly as before.
   - Reload `/food/$day/ask-ai` in the middle of the flow (what iOS does when it drops the app in the background):
     the photo is gone, and pasting and the review still work.
7. **Numbers-light (WB-2)** (B5c.md:314–317). Turn it on and go through every state: the notice, the photo and ask
   steps, the paste step and each answer problem, the review, the skipped list, the save and its Undo toast. No
   `kcal`, `kJ` or energy number appears in text, accessible names or live-region text (check the ARIA snapshot
   too), except inside the answer box. The note and the chips stay, and macros follow B5a's Multi-Add. With it off,
   the rows show energy as Multi-Add does.
8. **Accessibility** (B5c.md:333–349; food.md Route 8 Accessibility).
   - With the keyboard only, follow the focus orders of food.md:479–484 for the share and copy-photo flows and check
     every focus move of food.md:485–489.
   - Step headings read `Step {i} of 3: …` in the share and basic flows and `Step {i} of 4: …` in the copy-photo
     flow. The number badges, the `↗` icons and the `<kbd>` hint are `aria-hidden`; each assistant link's name ends
     with `, opens in a new tab`; the thumbnail's alt text is `Your meal photo`.
   - Each status is announced once and politely, failures assertively, and a closed share sheet adds nothing. Answer
     problems are `FieldError`s tied to the box with `aria-describedby`.
   - Cmd+Enter and Ctrl+Enter both run `Find foods` on every platform, and Enter adds a new line. The hint shows only
     at 1024 px and wider: `⌘ Enter` on Apple platforms, `Ctrl Enter` elsewhere.
   - Targets are at least 44 × 44 px, including the link-styled `Save photo` and `Ask AI` and the three assistant
     links. Check 320 px and 200 % zoom with `See the prompt` open and a 100-character skipped line, and
     `prefers-reduced-motion: reduce`.
9. **Offline and bundle** (B5c.md:318–322, 556–569, 581–582).
   - In a fresh context, wait for `navigator.serviceWorker.ready`, go offline and open the page: the lazy chunk comes
     from the precache, and the share flow works through `Add all`.
   - The initial-route sizes before and after (`npm run build`, then `npm run check:bundle`) match the note. Search
     the built chunks the initial route loads for a phrase of the prompt: it must appear only in the lazy chunk of
     `/food/$day/ask-ai`, which shows that core's barrel export didn't pull the extractor into the first load.
10. **Scope** (B5c.md:377–400).
    - `git diff --stat` from the merge base shows only the allowed paths. Untouched: `features/nutrition/index.ts`;
      B5a's `tab=search` and `tab=mine` components, serving picker and entry editing; `scan/`, `off/` and
      `library/`; `apps/web/src/workers/`; `ui/`, `app/`, `db/`, `sync/` and `sw.ts`; `package.json`, the lockfile
      and the other root configs; the CSP and `Permissions-Policy` (`apps/server/src/security-headers.ts`,
      `apps/web/public/_headers`); and every doc except `docs/notes/B5c.md`.
    - `storage.ts` gains one key at the end of `DEVICE_KEYS`, and `storage.test.ts` changes only its list and the
      count. Core gains `assistant-reply.ts`, its test and one export line right after the `food-lines.ts` export,
      and `food-lines.ts` is unchanged. `features/nutrition/routes.tsx` has one additive registration. The root
      `vitest.config.ts` changes only to add the nutrition threshold, and only if B5a hadn't.
    - B5a's files carry only the default-off review and save inputs, the `Ask AI` button and the two router-state
      flags, each listed in the note. B5a's test files are unchanged and pass. Nothing from B5a is forked into
      `ask-ai/`: a copied review list, search or save is a finding.
    - No new dependency, no binary fixture in git, no `?q=` and no `capture`.
    - The E2E keeps U1f's console and page-error guard on and sets no `allowedConsoleErrors`, except the narrow
      offline `Failed to load resource` pattern that B5c.md:476–480 allows. It runs in every project B5c.md
      names, with no WebKit skip unless the coordinator approved one for a Playwright reason, doesn't assert which
      food B5a ranks first, and waits on conditions, not fixed timeouts.
    - The note has the story → test table with one row per clause of FD-11's *AC*, the seam and every B5a edit with
      the final prop and flag names, the `ui/` and `lib/` candidates, "Copy for content.md", the JPEG segments per
      engine, the K5 checklist, the known limits and the ARCHITECTURE proposal. Give your view on each candidate and
      proposal.
