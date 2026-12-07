# B7a2-review — Independent review of task B7a2 (body metrics, weight trend and progress photos)

Read `docs/task-specs/reviews/_feature-review-common.md` first and do everything in it; this file adds the task
specifics and the focus items, and wins where the two differ.

- Reviewer: **gemini-4-neon-high**. Author: **claude-sonnet-5-5-high**. You are a different model family on purpose.
- Task: B7a2 (`docs/task-specs/B7a2.md`): weigh-ins, the weight trend, measurements with the Navy estimate and
  progress photos. B7b and B7c build on its `useWeightTrend()`, and the photos are the most private data in the
  app, so check the contract and the stored bytes, not just the screens.

## Where you are
- The author's worktree `{WORKTREE}` (branch `{BRANCH}`); the author has finished and is idle. Base commit (the
  parent branch when the task started): `{BASE}`. Review `git diff {BASE}...HEAD` plus `git log {BASE}..HEAD`
  instead of the integration branch the common file names. The coordinator fills in the placeholders at dispatch.
- Shell setup (`. .\scripts\env.ps1`, the PowerShell 5.1 rules) and the fixture bundles: as the common file says.

## Hard rules
- **Read-only** except `docs/notes/B7a2-review.md`, committed alone as `docs(notes): B7a2 review`. No source, test
  or config edits; no stash, reset, checkout or branch switch. Probes, extracted images and screenshots go in the
  OS temp dir or `.shots/`. No logins, deploys or account services, and never upload a photo anywhere.
- Other worktrees run Playwright too, so run `npm run ci` with a free E2E port of your own:
  `$env:E2E_PORT = 4950; npm run ci` (try 4951, 4952 … if it is busy). Say which port you used.

## Read (besides the common list)
- Everything under B7a2.md "Read" (lines 18–29); `docs/KNOWN_ISSUES.md` K5 and K6.
- `docs/notes/S1-review.md` issues 17, 19, 20, 22, 23, 27 and Re-review 1 #1, #2. The spec was fixed for these; the
  code must not bring them back. Where `docs/design/screens/body.md` disagrees with the spec, the spec wins.

## Do (focus items, in addition to the common checks)
1. **The trend contract (B7a2.md:48–55; Re-review #2).** `useWeightTrend()` returns exactly `{ points, latest,
   weeklyRateKg } | undefined` (`undefined` only while loading), exported with its types from
   `features/body/index.ts`; the note states the contract B7b and B7c rely on. The cache is `getDerived('weightTrend',
   ['bodyMetrics'], BODY_CALC_VERSION, compute)` with `BODY_CALC_VERSION` an alias of core `CALC_VERSION`, not a new
   literal; `compute` reads live weight rows only, converts `measure` to kg with `core/units` and passes
   `excludeFromTrend` to `weightTrend`. `latest = points.at(-1)`; `from` is the latest point with
   `day <= addDays(latest.day, -7)`. Try a gap around day −7 (`from` is the next older point), fewer than 8 days
   (`null`), one weigh-in and none at all (no throw: empty `points`, `latest` undefined).
2. **Weigh-ins (B7a2.md:36–46; BD-1).** Several a day; the row is `{ kind: 'weight', day, loggedAt, measure, note,
   excludeFromTrend }` with the entered unit in `measure`. The outlier prompt comes only from `isWeightOutlier`
   (threshold `max(2.5 kg, 3 % of trend)`: with a 100 kg trend 103.1 prompts and 102.9 doesn't; the first weigh-in
   never prompts; body.md:49's "> 2.5 kg" example is not the rule). Its three buttons do what they say and the row
   menu toggles the flag later. Edit and delete restore exactly with Undo; a seeded `v: 2` row shows "Update
   Castiron to edit this" and can't be edited. `/body?sheet=weight|measure` opens the sheet once and removes the
   param with `replace` (reload and Back don't reopen it); an invalid value is dropped, not an error page.
3. **Numeric input (`_feature-common.md` §7, lines 73–77).** Weight, each circumference and body fat are
   `TextField`s with `inputMode="decimal"` read by `parseDecimal` with `decimalSeparatorFor(locale)` (body.md:48
   still says `NumberField`; the rule wins). In de-DE `72,5` saves and `1.234,5` is refused; in en-US `72.5` saves;
   edit pre-fills never group digits. lb and in are stored as entered and converted only for math: log in lb, switch
   to kg, and the trend must agree.
4. **Chart, summary and table (B7a2.md:56–62; S1-review 23).** Ranges 30D (default), 90D, 1Y and All through U1's
   `ChartContainer`, raw points plus the trend line, excluded points marked. The summary reads like "Trend 81.4 kg,
   down 0.3 kg in 7 days": no projection, goal date or judgement word (WB-1). The table (Date, Weight, Trend,
   Excluded) matches the chart; the empty state is body.md Route 1's.
5. **Navy estimate (B7a2.md:68–81; S1-review 20).** Recompute both equations yourself (Python or Node) for a few
   inputs and compare with `navyBodyFatPct` to 0.1. Check each `null` rule at its edges: `neither`; age 17 vs 18;
   height 99.9, 100, 275 and 275.1; a circumference of 14.9, 15, 300 and 300.1; waist ≤ neck (male); no hips
   (female); a result just outside [2, 70]. The UI hides the option for `neither`, under 18 and missing inputs,
   shows 0.1 %, asks before saving and writes the note "US Navy estimate". The constants are a **K6 release gate**:
   unverified against the primary source is fine (say so; the "Primary-source constant check pending (KNOWN_ISSUES
   K6)" comment must be there), but a constant, operator or bound that differs from B7a2.md:73–79 is a **blocker**.
6. **Photo bytes and failure paths (B7a2.md:88–96; S1-review 17, 27).** Check the bytes yourself: save a stored blob
   made from a fixture with EXIF and GPS and walk its JPEG markers: no APP1 (`0xFFE1`). The long edge is 2048 px (320
   for the thumb) at quality 0.85, and a rotated-EXIF fixture comes out upright (`imageOrientation: 'from-image'`). The
   input is `accept="image/*"` with no `capture` attribute at all (any `capture` value, even `"environment"`, hides
   the Photo Library on iOS). `bitmap.close()` runs in `finally`, also when encoding throws; the canvas goes to
   0 × 0 after encoding. A 26 MB file and a corrupt file show "This image couldn't be read."; a mocked
   `QuotaExceededError` shows the storage-full copy with the `/settings/storage` link; none writes a row (count
   `photos` before and after). Delete + Undo restores the same blob; photos never reach `outbox` or the network.
7. **Numbers-light everywhere (WB-2; content.md §3.3; S1-review 19, 23).** Turn it on and search `/body`,
   `/body/photos`, the sheets, toasts ("Weigh-in saved", no digits), live regions and `aria-label`s for body-weight
   values: the chart, table, trend summary, history and Compare's trend weight are gone, and the Today card returns
   `null` (no empty slot). "Log weigh-in" and the calm empty state stay; measurements and body fat stay visible.
8. **Photos screen (B7a2.md:84–87, 97–98).** The local-only callout, pose chips, a grid of 3 columns at 390 px and
   5 at 1440 px, Compare by day and pose (side by side and the React Aria slider with arrow keys and a visible
   label), the body.md delete confirmation. Each thumb's `aria-label` gives pose and full date (B7a2.md:97 and
   body.md:77 word it differently; either is fine, a label without the date is not). With 200 photos the grid shows
   thumbs, not full blobs, and revokes its object URLs on unmount.
9. **Contributions (B7a2.md:100–106; S1-review 22; Re-review #1).** "Log weight", "Log measurement" and "Progress
   photos" omit `keys`, which needs U1f: `git show {BASE}:apps/web/src/app/contributions.ts` has `readonly keys?:
   string`. They show in the palette (Mod+K), not in the `?` dialog, and no keydown throws. A base without U1f, or a
   workaround (invented keys, edits under `app/`), is a **blocker**. The quick action "Log weight" has no
   `shortcut` and goes to `/body?sheet=weight`; the Today card is `body.weightTrend`, order 40; no `moreLinks`.
10. **Independence and scope (B7a2.md:8–10, 125–129).** Nothing imports `features/targets` or
    `features/onboarding` (grep); Numbers-light comes from `useSettings()`. Core changes are only `navy.ts`, its
    test and one export line in `body/index.ts`; `e2e/fixtures/body/` holds small generated or CC0 images with the
    licence in a README there; the only coverage line added is `body`.

## Output: `docs/notes/B7a2-review.md`
- First line `VERDICT: PASS` or `VERDICT: FIX NEEDED`; then the `npm run ci` result (with the port), the coverage of
  `features/body/**` and `navy.ts`, and the initial-route gzip size.
- Numbered issues, most severe first, each with **severity** (blocker / major / minor / nit), **file:line**, **what
  is wrong**, **evidence** and **suggested fix**; then the rest of the common Output list (missing deliverables,
  the author's `ui/` candidates and deviations, "Checked and fine", **unverified** items such as the Navy constants
  against the primary source (K6) and the photo picker and 48 MP photo memory on a real iPhone (K5)).
- Time box and the `worker_done` report: as the common file.
