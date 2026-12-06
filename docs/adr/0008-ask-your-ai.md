# ADR-0008: Ask your AI — photo food logging through the user's own assistant

- Status: Accepted (2026-12-06, user decision)
- Inputs: user decision 2026-12-06 (option 1 of the 3 offered); PRD FD-8, FD-11, WB-2; `docs/research/competitors.md`
  (R3) photo-AI accuracy; ADR-0001 (platform), ADR-0005 (CSP, privacy), ADR-0006 (food data);
  `docs/design/screens/food.md` Route 8; `docs/design/content.md` §5

## Context
- The user asked for photo food logging "like Cal AI" that runs on their own ChatGPT or Claude plan instead of
  credits that Castiron would pay for.
- Castiron uses no paid APIs and calls no AI services (PRD executive summary). The server never processes user
  content, and sync is end-to-end encrypted (ADR-0005). An in-app vision API would break all three.
- Photo AI is good at naming foods and poor at amounts. 2025–2026 evaluations report about 31–36% calorie error,
  driven by portion size, hidden oils and dressings, and meat leanness; GPT-4 systematically underestimates medium
  and large portions (R3 §5; O'Hara et al., *Nutrients* 2025, https://doi.org/10.3390/nu17040607). The 31–36% range
  is weakly sourced; the direction of the error is well supported.
- Castiron already turns text into diary entries. Multi-Add (FD-8) parses lines like "200 g chicken breast" with
  `parseFoodLines` (`packages/core/src/text/food-lines.ts`), matches them against the local food database
  (ADR-0006) and shows a review list before saving.
- On 2026-12-06 we offered the user three options:
  1. **Ask your AI:** Castiron prepares the photo and a prompt; the user sends both to their own assistant app and
     pastes the answer back.
  2. **Connector:** a Castiron app or connector inside ChatGPT or Claude that writes to the diary.
  3. **Account sign-in:** "Sign in with ChatGPT", reusing the user's consumer AI account tokens so Castiron can call
     the model itself.

  The user chose option 1 only.

## Decision
Castiron adds **Ask your AI** (FD-11): the user takes or picks a meal photo, sends it with a ready-made prompt to the
assistant they already use (ChatGPT, Claude or Gemini; free plans work), and pastes the answer back. Castiron turns
the answer into Multi-Add lines, matches them against its own food database, and saves nothing until the user has
checked every row. The AI only names foods and estimates amounts. Calories and nutrients always come from Castiron's
database, never from the AI.

### 1. Flow
1. Food → Add Food → **Quick** tab → **Ask AI** opens `/food/$day/ask-ai?section=<id>` (food.md Route 8).
2. Before first use on each device, a privacy notice says where the photo goes (§7).
3. The user takes or chooses a photo, and Castiron re-encodes it in memory (§2).
4. The user sends the photo and the prompt to their assistant. Castiron picks the way by browser capability, not by
   browser name:
   - **Touch screen that can share files** (iPhone Safari tab and home-screen app): one primary button, "Copy prompt
     & share photo". In the same tap it calls `navigator.clipboard.writeText(prompt)` without awaiting it, then
     `navigator.share({ files: [photo] })`. The user picks ChatGPT, Claude or Gemini in the share sheet (or saves the
     image and attaches it in the app) and pastes the prompt there.
   - **Desktop that can copy images** (Chrome, Edge, Safari, Firefox 127+): numbered steps after the photo step.
     "Copy photo" writes the photo to the clipboard as `image/png`, and the user pastes it into chatgpt.com,
     claude.ai or gemini.google.com. "Copy prompt" follows; the user pastes it and sends, then copies the answer.
   - **Always available:** "Copy prompt", "See the prompt" (the exact text, to read or copy by hand), "Save photo"
     (a download) and plain links to the three assistants. Desktop browsers that can share files also get "Share
     photo".
5. The user copies the assistant's answer and pastes it into Castiron (into the text box, or with the "Paste" button).
6. `extractAssistantFoodLines` (§4) turns the answer into Multi-Add lines. `parseFoodLines` and the local food
   database match them, and the user checks every row, each labelled "AI estimate" (§5), then taps "Add all".
7. "Describe instead" opens Multi-Add (FD-8) at any point, for users who would rather type or whose photo fails.

### 2. Photo handling and privacy
- The photo comes from `<input type="file" accept="image/*">` without `capture`, so iOS offers both the camera and the
  photo library.
- It is re-encoded before anything else: `createImageBitmap(file, { imageOrientation: 'from-image' })`, drawn on a
  canvas with the long edge at most 2,048 px (never upscaled), then `canvas.toBlob(…, 'image/jpeg', 0.85)`.
  Re-encoding keeps only pixels, so EXIF, GPS and maker notes never reach the output. In a local check (Playwright
  Chromium 159 and WebKit 27.2) the output had no APP1 (EXIF) segment; iOS's own JPEG encoder is unverified (§8).
  `bitmap.close()` runs in `finally`, and canvases are shrunk to 0 × 0 after use because iOS caps total canvas memory.
  The 2,048 px cap keeps a canvas at 4.2 MP or less, a quarter of iOS Safari's 16.7 MP canvas area limit.
- The photo lives only in memory: one `File`, plus an object URL for the thumbnail that is revoked when the photo
  changes or the page closes. It is never written to IndexedDB, localStorage, Cache Storage or the sync outbox, never
  synced and never uploaded. Leaving the page discards it.
- Castiron makes **no network request** for this flow: parsing and matching use the local food database. (A search
  the user starts from a review row follows Add Food's usual rules, including consent for Open Food Facts.) The photo
  leaves Castiron only when the user shares, copies or saves it, and it reaches an AI service only when the user sends
  it there, under that service's privacy terms.
- The pasted answer is untrusted text. It is shown as plain text only (never as HTML or markdown), parsed, and
  dropped after saving. Only the resulting diary entries are stored.
- CSP and Permissions-Policy stay unchanged (ADR-0005). The assistant links are top-level navigations in a new tab
  (`target="_blank" rel="noopener noreferrer"`, no query string), share and clipboard are local browser APIs, and the
  thumbnail uses a `blob:` URL, which `img-src` already allows.

### 3. Prompt
- One prompt, versioned `ASK_AI_PROMPT_VERSION = 1`. The exact text lives in `docs/design/content.md` §5.1 and in one
  constant, `ASK_AI_PROMPT`, in `packages/core/src/text/assistant-reply.ts`. A unit test keeps the two identical.
- It asks for one code block with one item per line, amount first ("120 g cooked white rice"), whole grams (ml for
  drinks), one number per item, the cooking method when visible, cooking oil, butter, sauces and dressings on their
  own lines, a brand only if it is readable in the photo, and no calories, macros, totals or comments.
- Why this shape: amount-first lines are Multi-Add's own grammar. A code block keeps the list apart from any chatter,
  and chat apps usually give code blocks their own copy button. Separate lines for fats target the largest known
  error source (R3 §5). "One number" avoids ranges. "No calories" keeps nutrition in Castiron's database
  (ADR-0006 §5 never uses AI-estimated nutrition).
- The prompt carries no user data: no goals, body weight or history.
- Changing the text means bumping the version, updating content.md and the constant together, and re-running the
  extractor tests.

### 4. Reply extraction
`extractAssistantFoodLines(reply)` in `packages/core/src/text/assistant-reply.ts` is pure and deterministic. It turns
a pasted answer into lines that `parseFoodLines` accepts:
- An answer over `ASK_AI_REPLY_MAX` (10,000 characters) is rejected as `tooLong`.
- If the answer has a fenced code block, the first block is read. With no block, or a block with no foods, the whole
  answer is read, and only list items, table rows and lines with an amount count as candidates.
- It strips bullets, numbering, markdown emphasis, links and backticks, "~", "approx." and similar words, and calorie
  or macro notes such as "(~200 kcal)". It accepts amount-first lines, "food - 150 g" (any dash), "food: 150 g",
  "food (150 g)" and table rows ("| food | 150 g |"). It converts kg, oz, lb, l and fl oz to g or ml, turns a range
  into its midpoint, and writes each item as "<whole number> g <food>" or "<whole number> ml <food>".
- Headings, totals and chat around the list are dropped. Lines that look like foods but have no grams or ml, or
  can't be read, are returned as skipped lines with a reason, so the review can count and list them.
- The full rules and the return type are in `docs/task-specs/B5c.md`.

### 5. Review, labelling and accuracy
- The review reuses B5a's Multi-Add review list. Every row is editable (food, amount, unit) and matched against
  Castiron's food database; unmatched rows offer a search or "Create food".
- Every row carries an "AI estimate" chip, and a banner says: "AI photo estimates are often off by about a third.
  Check the grams before you add them."
- Energy and nutrients always come from the matched database food and the checked amount. Anything else the AI wrote
  (calories, macros, totals, comments) is discarded.
- Nothing is saved until "Add all". Saving is one transaction with Undo, as in Multi-Add.
- WB-2 holds: with numbers-light on, the review hides every energy value, as Multi-Add does; macros stay. The banner
  is about grams and shows in both modes.

### 6. Provenance (no schema change)
- Saved entries set the existing `flags.estimated: true` (B5a's "estimated" badge) and share one
  `group: { id, label: 'AI estimate' }`, the existing field that links the entries of one logged meal.
- No photo, prompt, answer text or AI number is stored. A dedicated AI-origin field would be a later schema change;
  it is not part of this decision.

### 7. Privacy notice
- Shown as a dialog before first use on each device. It says that the photo goes to the AI app the user picks, under
  that service's privacy terms; that Castiron never uploads or stores the photo and removes location data first; and
  that calories and nutrients come from Castiron's food database. "Continue" records the notice; "Not now" goes back.
- Recorded in the device key `castiron.askAi.noticeSeen` (value `'true'`), registered in `DEVICE_KEYS` in
  `apps/web/src/lib/storage.ts`, so the account wipe removes it. It is per device and never synced.

### 8. Platform support
Checked on 2026-12-06. "Verified" means an official or primary source says so; anything else is marked, and the
design does not depend on it.

| Capability | Status and source | What Castiron does |
|---|---|---|
| Web Share with files in iOS and macOS Safari | Verified: since Safari 15; needs a secure context and a user tap (transient activation). [MDN canShare](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/canShare), [MDN share](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/share), [MDN share data between apps](https://developer.mozilla.org/en-US/docs/Web/Progressive_web_apps/How_to/Share_data_between_apps) | Feature-detect with `navigator.canShare({ files })` |
| Web Share with files in Chrome and Edge | Verified (release notes, read through a search summary): Windows and ChromeOS since 89, macOS since 128. [Chrome 128 beta](https://developer.chrome.com/blog/chrome-128-beta), [Chrome Status](https://chromestatus.com/feature/4777349178458112) | Desktop shows "Share photo" as an extra when `canShare` passes |
| Web Share in Firefox desktop | Verified: not available (behind a preference only). [MDN share](https://developer.mozilla.org/en-US/docs/Web/API/Navigator/share) | Copy photo (Firefox 127+), Save photo |
| Web Share in an iOS home-screen web app | Partly verified (secondary source): works as in Safari. [MagicBell iOS PWA guide](https://www.magicbell.com/blog/pwa-ios-limitations-safari-support-complete-guide) | Same flow; K5 checks it on a real iPhone |
| One tap: `clipboard.writeText`, then `share()` | Spec-level verified: `share()` needs and consumes transient activation; clipboard writes need activation, and WebKit does not consume it, so copy first and share second. Real-device behaviour unverified. [WebKit user activation](https://webkit.org/blog/13862/the-user-activation-api/), [W3C Web Share](https://www.w3.org/TR/web-share/), [MDN Clipboard API](https://developer.mozilla.org/en-US/docs/Web/API/Clipboard_API) | Start `writeText` without awaiting it, then call `share()`. If the copy fails, the status says so and "Copy prompt" works as a second tap. K5 checks it |
| ChatGPT, Claude and Gemini iOS apps as share targets for images | Unverified: no official documentation found. Anthropic documents App Intents and Shortcuts for Claude, not a share extension. [ChatGPT release notes](https://help.openai.com/en/articles/6825453-chatgpt-release-notes), [Claude App Intents](https://support.claude.com/en/articles/10263469-use-claude-app-intents-shortcuts-and-widgets-on-ios) | Don't depend on it: the hint says to tap Save Image and attach the photo in the app. K5 checks it |
| Image upload and paste in chatgpt.com, claude.ai and gemini.google.com on free plans | Verified, with plan limits. [ChatGPT image inputs FAQ](https://help.openai.com/en/articles/8400551-chatgpt-image-inputs-faq), [Claude: upload files](https://support.claude.com/en/articles/8241126-upload-files-to-claude), [Gemini Apps help](https://support.google.com/gemini/answer/14903178) | Desktop flow pastes the photo into the chat |
| `?q=` prefill | Unofficial: chatgpt.com fills the prompt from `?q=` and has sent it automatically at times (undocumented); claude.ai documents `?q=` only for Claude Code; gemini.google.com ignores it. [searchgptforme](https://searchgptforme.com/chatgpt/), [Claude Code on the web](https://code.claude.com/docs/en/web-quickstart), [Claude Code deep links](https://code.claude.com/docs/en/deep-links), [martech.zone](https://martech.zone/send-to-ai-menu/) | Plain links without a query: a prefilled prompt could be sent before the photo is attached |
| `createImageBitmap` with `imageOrientation: 'from-image'` | Verified (MDN compatibility data, read through a search summary): the option since Safari 15, Chrome 52 and Firefox 93; the `'from-image'` value (the default, which replaced `'none'`) since Safari 16, Chrome 112 and Firefox 111. The iPhone baseline is iOS 18.4. [MDN createImageBitmap](https://developer.mozilla.org/en-US/docs/Web/API/Window/createImageBitmap) | Every photo is decoded this way, so the output is upright. An engine that rejects the option shows the decode-failure state |
| Canvas limits on iOS | Verified (secondary, detailed tests): canvas area at most 16,777,216 px, plus a total canvas memory limit per page. [PQINA: canvas area](https://pqina.nl/blog/canvas-area-exceeds-the-maximum-limit/), [PQINA: canvas memory](https://pqina.nl/blog/total-canvas-memory-use-exceeds-the-maximum-limit/) | Long edge ≤ 2,048 px; canvases shrunk to 0 × 0 after use |
| Re-encoding drops the photo's metadata | Locally checked on 2026-12-06, not a documented guarantee: a test JPEG with EXIF orientation 6, a camera make and a GPS block, re-encoded as above in Playwright Chromium 159 and WebKit 27.2 (Windows builds), came out upright with only JFIF, a colour profile and image data: no APP1, no make, no GPS. iOS's own encoder is unverified. [MDN toBlob](https://developer.mozilla.org/en-US/docs/Web/API/HTMLCanvasElement/toBlob) | B5c's E2E test repeats the byte check in Chromium and WebKit on every CI run |
| HEIC photos from `<input accept="image/*">` | Partly verified (community reports): iOS Safari usually hands over a JPEG copy of HEIC photos for `image/*`, but it is not guaranteed; desktop Chrome and Firefox can't decode HEIC. [Hacker News](https://news.ycombinator.com/item?id=23260987), [Stack Overflow](https://stackoverflow.com/questions/74856178/how-to-convert-heic-to-jpg-in-react) | A decode failure shows a clear message, "Choose another" and "Describe instead". No HEIC decoder is bundled |
| Copy an image: `clipboard.write` with a `ClipboardItem` of `image/png` | Verified: Safari 13.1+ (pass a `Promise<Blob>` so the tap still counts), Chrome 76+, Firefox 127+. [WebKit async clipboard](https://webkit.org/blog/10855/async-clipboard-api/), [web.dev async clipboard](https://web.dev/articles/async-clipboard), [MDN Firefox 127](https://developer.mozilla.org/en-US/docs/Mozilla/Firefox/Releases/127) | Desktop numbered flow when `ClipboardItem` and `clipboard.write` exist |
| Read text: `clipboard.readText` | Verified: Safari shows its own "Paste" button; Chrome asks for permission and rejects with `NotAllowedError` when denied or when the page is not focused; Firefox 125+ shows a paste menu. [WebKit async clipboard](https://webkit.org/blog/10855/async-clipboard-api/), [web.dev async clipboard](https://web.dev/articles/async-clipboard), [MDN Firefox 125](https://developer.mozilla.org/en-US/docs/Mozilla/Firefox/Releases/125) | "Paste" button with a quiet fallback: focus the text box and say how to paste by hand |

## Consequences
- Photo logging costs Castiron nothing and the user nothing beyond the assistant plan they already have. No API keys,
  no server work and no new third-party request from Castiron.
- The photo goes only where the user sends it, without location data, and Castiron keeps no copy.
- Calories stay honest: they come from the database, the amounts are checked by the user, and every entry is labelled.
- The new code is small because the flow reuses Multi-Add's parser, matching and review: one core module and one
  route.
- It takes more steps than a built-in camera AI: switch apps, paste, copy the answer back. It can't be one tap.
- It depends on apps we don't control. Their share-sheet support, copy buttons and answer format can change. The
  extractor is tolerant, the fallbacks need no special support, and "Describe instead" always works.
- Portion error stays at about a third. The labels and the review make it visible; they can't remove it.
- iOS may reload Castiron while the user is in the assistant app. The photo is then gone (by design), but the paste
  step still works because it needs no saved state.

## Alternatives
- **Option 2, a connector or app inside ChatGPT or Claude** (declined by the user): needs a public server endpoint
  that writes the diary, account linking with each AI service, and each platform's review. Writing the diary from a
  server breaks end-to-end encryption.
- **Option 3, "Sign in with ChatGPT" or reusing consumer OAuth tokens** (declined by the user): we found no
  documented, generally available way for a third-party web app to use a person's consumer ChatGPT or Claude plan.
  Reusing tokens would rely on undocumented endpoints, likely breach the services' terms, and keep powerful tokens in
  Castiron.
- **In-app vision API** (Cal AI style, through OpenAI, Anthropic or Google APIs): paid per call, needs a server to
  hold the key (a key in the client leaks), and routes photos through our infrastructure. It breaks "no paid APIs"
  and the privacy model.
- **On-device vision model** (WebGPU or WASM): large downloads, uneven iOS support, and no better at portions.
  Revisit if a small, accurate open model appears.
- **Prefilled links (`?q=`):** undocumented, may send the prompt before the photo is attached, and can't carry a
  photo anyway.
- **Multi-Add only:** the simplest app, but the user asked for photo logging. Multi-Add stays as the fallback.

## Verification
| Owner | Check |
|---|---|
| B5c | Extractor unit tests on synthetic ChatGPT-, Claude- and Gemini-style answers; every output line parses to exactly one `FoodLine`; the prompt equals content.md §5.1; re-encode tests (orientation, long edge ≤ 2,048 px, no upscale, no APP1/EXIF); E2E with mocked share and clipboard (share called once with one `image/jpeg` file, prompt copied first, chips and banner on every row, "Add all" saves entries with `flags.estimated`, notice shown once); request log shows no request to another origin; nothing is stored except the saved entries and the notice key. |
| B5c review | Privacy, labelling, extractor and fallback focus items in `docs/task-specs/reviews/B5c-review.md`. |
| Q2 | The request-log and storage checks include `/food/$day/ask-ai`; CSP unchanged. |
| User (K5) | Real iPhone, Safari tab and home-screen app: one tap copies the prompt and opens the share sheet; ChatGPT, Claude or Gemini appear in the sheet, or the Save Image path works; pasting the answer back works. Real Mac or PC: "Copy photo" pastes into chatgpt.com, claude.ai and gemini.google.com. |
