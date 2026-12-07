# B5b-1-review — Independent review of task B5b-1 (barcode scan, Open Food Facts lookup and name search)

Read `docs/task-specs/reviews/_feature-review-common.md` first and do everything in it; this file adds the task
specifics and the focus items.

- Task: B5b-1 (`docs/task-specs/B5b-1.md`), author **claude-sonnet-5-5**. You are a different model family on purpose.
- Worktree: `C:/Users/kav1n/orca/workspaces/fitnessAppAttempt/b5b1-scan` (branch `Kav1n/b5b1-scan`).
- Output: `docs/notes/B5b-1-review.md`, committed alone as `docs(notes): B5b-1 review`.
- Extra reading: PRD §6.2 TD-2, §6.4 FD-3, FD-4, FD-9, §6.12 PL-1, PL-6; `docs/design/screens/food.md` Routes 3–4
  and `screens/today.md`; ADR-0006 §§3 and 5, ADR-0005 §7, ADR-0001 §4; `docs/KNOWN_ISSUES.md` K4, K5;
  `docs/notes/B2.md` (`gtin.ts`), `docs/notes/B4a.md` (D4, D13) and `docs/notes/B5a.md` (routes seam).

## Focus items (in addition to the common checks)
1. **Keyboard path.** From `tab=search`, reach `[Scan]`, open **Enter barcode manually**, type a code and press
   Enter, mouse-free. The desktop `560 px` dialog returns focus to `[Scan]` on Esc and ✕; below `1024 px` the route is
   full-screen with no tab bar; the tray, consent dialog and cards reflow at 320 px. An invalid `$day` is not-found;
   an external `returnTo` (`https://…`, `//x`) is never followed.
2. **No live OFF host.** Both OFF hosts are stubbed (`page.route` or a `fetch` stub) with recorded JSON from
   `e2e/fixtures/nutrition/`, including a 404 product and a `route.abort()`; an unstubbed OFF request fails the test.
   Prove the guard: copy one spec to the OS temp dir with one stub removed and show that it fails.
3. **Consent first.** With `offLookups: 'ask'`: 0 OFF requests before a choice and after the dialog's **Create custom
   food**; **Look up once** does not write the setting; **Always allow** writes `'allow'`. With `'deny'`: 0 requests,
   a silent Not Found and a `/settings/privacy` link. Name search uses the same gate. Requests use
   `credentials: 'omit'`, `referrerPolicy: 'no-referrer'`, `cache: 'no-store'`, an 8 s timeout, no custom
   `User-Agent`, exactly the spec's `fields` and `code = gtin14.slice(1)` for a leading `0`; no OFF image ever loads.
4. **Shared 6,000 ms throttle.** With `page.clock`: a product lookup at 0 s, then a name search at 1 s shows
   "Searching again in a moment" and fires at 6 s. Try the reverse order and two searches in one window (say what the
   second does). Nothing is dropped, and product and search code share one limiter instance.
5. **`scanCodeClass`.** It calls B2's `restrictedCirculationClass` and copies no prefix list. RCN-8 is `'storeItem'`
   only when `format === 'ean_8'` (`20000011`); typed `00012306` is UPC-E and `null`; `009…` is `null`; `/^09[89]/` is
   `'notProduct'`. Manual entry: `07342646` → `00073420000066`, `07203671581` → `00072036715814`; empty and all-zero
   input are rejected; a bad check digit shows "That barcode's digits don't match — …".
6. **Calm cards.** Store, variable-measure and coupon codes make 0 fetches (no shard, no OFF) and show no consent
   dialog. The `'variableMeasure'` **Create custom food** link has no `barcode`, `'storeItem'` keeps it, and
   `'notProduct'` offers only **Search foods**. A custom food saved with a store code is still found by Tier 1.
7. **`checkLabel`.** `shouldCheckLabel` is false at 950 kcal/100 g and 1,425/100 ml, true at 951 and 1,426, and true
   whenever `foodLabelPlausibility` flags; an oil near 900 is not flagged, a ×100-scaled label is. `validate.ts` has
   no diff. A logged Tier 2/3 item stores `flags.checkLabel`; the Banner stays in Numbers-light; **Fix → save as my
   food** sets `?barcode=`, an encoded `returnTo` and `history.state.prefillCustomFood` (check URL and state only).
8. **OFF mapping (B5b-1.md:147–155).** The `*_100g` fields are already normalized, so the mapper ignores `*_unit`
   and `*_value` (grep it; the spec's reference is https://openfoodfacts.github.io/openfoodfacts-server/api/). Use
   fixtures: kJ only (÷ 4.184); no energy with all three macros (4P + 4C + 9F) or with one macro missing (item
   dropped); `sodium_100g: 0.4` with `sodium_unit: "mg"` must give 400 mg; `salt_100g: 1` alone gives 400 mg
   (× 0.4 × 1000); `potassium_100g: 0.35` gives `potassiumMg` 350; unreported nutrients absent, never 0; `polyolsG`
   kept; long names clamped by `normalizeText`; junk JSON shows the failure copy. The ODbL line shows on product and
   search results.
9. **Tiers and offline.** Live, non-archived custom foods win; a `foodCache` hit touches `lastUsedAt` and answers in
   under 300 ms offline with 0 fetches, and `off:${gtin14}` is found from UPC-A and EAN-13 scans of one product; a
   shard 404 moves on to Tier 3; `discontinued` shows its note; offline uses Route 4 #6 copy; a hit announces
   "Found <name>" and focuses the serving sheet heading.
10. **Camera lifecycle.** Make `prepareZXingModule` reject: "Scanner unavailable", manual entry focused, no retry
    loop. Every track is `ended` after close, unmount, a hit and `visibilitychange → hidden`; "Resume camera" shows on
    return; at most one worker call is in flight; `bitmap.close()` is in `finally`; torch needs `capabilities.torch`
    and is never combined with zoom; `focusMode` only when listed. A denied camera uses Route 4 #5 copy.
11. **Fake camera fixture.** The `.y4m` is generated under `test-results/fixtures/` before the browser launches and is
    never committed (`git ls-files` lists no `.y4m` or other binary). Delete it and rerun the Chromium camera test: it
    regenerates, and the note records the launch order.
12. **`returnTo` round trip and rule (B5b-1.md:52–60).** Through `search`, set `returnTo` to
    `/food/library/foods/new?fixEntryId=<uuid>&returnTo=%2Ffood%2F<day>&barcode=00073420000066` (the shape B5b-2's
    `[Scan]` passes), then enter `07203671581`: you land on that pathname with `barcode=00072036715814` only, and
    `fixEntryId` and the inner `returnTo` intact. Any valid `/food/` `returnTo` triggers this return. These are
    ignored and the serving picker opens instead: `//evil.example`, `https://evil.example`, `/food/\evil`,
    `/food/a b`, `/food/` plus a newline, and a 513-character `/food/…` path (512 still returns). The code reads
    `returnTo` only from validated search (a plain parser) with no second `decodeURIComponent`, and every link that builds one
    (**Create custom food**, **Fix → save as my food**) uses `search` or `encodeURIComponent`, never a raw
    `returnTo=${…}`.
13. **Shared files.** `features/nutrition/index.ts` gains only one `quickActions` entry from `scan/contributions.ts`;
    the `routes.tsx` and `tab=search` edits are additive and listed in the note; `tab=mine`, the serving picker,
    entry edit and `search.worker.ts` are untouched. Strings live in `scan/copy.ts` and the note's "Copy for
    content.md". The quick action navigates to `/food/${today()}/scan` with `today()` from `lib/dates.ts`.
