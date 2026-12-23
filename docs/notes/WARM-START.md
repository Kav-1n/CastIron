# WARM-START — Today's cards without the 300 ms Suspense hold

Branch `Kav1n/warm-start` from `25c8cdb5`. The design is the "Not fixed: warm start" section of
[PERF-START](PERF-START.md). **Kept:** warm start clearly improves and cold start is not worse.

**After [review](WARM-START-review.md) (branch `Kav1n/warm-start-fix1`):** the preload runs only when a service worker
already controls the page. **The cold start gain below is given up on purpose:** offline use must not depend on a card
chunk. A first visit behaves as at `25c8cdb5`.

## What changed (`5f6b67db`)

- `lib/quietLazy.ts`: `retryableLazy` components have `preload()`. A mount after it finished renders the kept
  component directly, without `React.lazy`, chosen once per mount with `useState`. A preload never rejects, reports
  nothing and keeps nothing when it fails, so the card then does its own load, retry and Retry card (K36, K44, K57
  paths unchanged). `progress/TodayCardEntry.tsx` and the phone sync badge in `TodayPage.tsx` have their own version.
- Today card contributions carry `preload`. `app/preloadToday.ts` starts them: cards the user has not hidden and, on
  phones, the sync badge; then, once boot has predicted them, only the hinted notice cards. It does nothing when no
  service worker controls the page or the browser has none (`6adaa2b7`).
- `app/boot.ts` calls it on `/` and `/today` and never waits. A throw is logged as `boot/preload.failed`.
- `vite.config.ts`: `preloadToday` joins the `app-shell` chunk group.

## Measurements

### With the gate (`perf:startup`, iphone-webkit, full catalog, one slot, base then the fix)

| Build | Warm p50 / p95 | Cold p50 / p95 | Load at start |
|---|---|---|---:|
| base `25c8cdb5` | 1,147 / 1,278 | 1,827 / 1,902 | 1.0 |
| gated fix | 581 / 715 | 1,844 / 1,931 | 4.1 |

The warm gain is still there, and cold start is level with the base, as intended. The tables below were measured
before the gate; their warm rows still describe a controlled page, their cold rows no longer apply.

Full catalog, Linux Playwright, one heavy slot, base (`25c8cdb5` app code) then the change, ten visits each. Load is
the 1-minute average. p50 / p95 in ms.

### Warm start, iphone-webkit (`perf:startup`)

| Order in the slot | Build | p50 | p95 | Load |
|---|---|---:|---:|---:|
| 1 | base | 1,498 | 2,090 | 8.1 |
| 2 | change | 773 | 910 | 7.2 |
| 3 | change | 577 | 735 | 5.9 |
| 4 | base | 1,154 | 1,265 | 6.0 |

### Warm start by state, from marks in the page (probe, `.shots/warm-start/ws.perf.ts`)

"Meter" is the first Nutrition meter in the DOM, "settled" the last time a loading skeleton left, "harness" the
`perf:startup` style time (a frame after Playwright sees the meter).

| State | Build | Title (h1) | Meter | Settled | Harness |
|---|---|---|---|---|---|
| readiness prompts off | base | 174 / 500 | 487 / 823 | 526 / 856 | 1,391 / 1,522 |
| | change | 277 / 369 | 335 / 449 | 388 / 513 | 500 / 872 |
| readiness prompts on | base | 178 / 365 | 504 / 699 | 566 / 746 | 1,406 / 1,855 |
| | change | 295 / 391 | 341 / 450 | 431 / 534 | 547 / 807 |
| active workout | base | 157 / 297 | 490 / 615 | 543 / 659 | 1,153 / 1,766 |
| | change | 201 / 1,058 | 250 / 1,084 | 297 / 1,134 | 429 / 1,225 |

Two things to weigh:

- **The page title paints later, by about 45–115 ms at p50.** The first commit now holds the cards too, so there is
  one later, fuller first paint instead of a title and skeletons followed by the cards. The cards are complete about
  140–250 ms sooner. This is the one visible difference besides speed.
- In the DOM the gain is about 150–250 ms. The harness time gains more (about 700–900 ms in these runs) because the
  base also spent long between the meter appearing and the next frame. Do not read the harness gain as DOM time.

### Cold start

| Measure | base | change | Load base / change |
|---|---|---|---:|
| LCP, Chromium 390×844, 150 ms RTT, 1.6 Mbps, CPU 4×, no cache | 3,484 / 3,608 | 3,268 / 3,428 | 5.9 / 6.4 |
| Nutrition meter, same runs | 3,187 / 3,238 | 2,958 / 3,104 | |
| `perf:startup` cold, iphone-webkit, pair 1 | 2,678 / 5,158 | 2,117 / 3,062 | 8.1 / 7.2 |
| `perf:startup` cold, pair 2 | 1,821 / 1,875 | 1,414 / 3,590 | 6.0 / 5.9 |

The LCP probe is not the budget's Lighthouse run (`perf:lcp` was not run). Cold start is no worse at p50 in any pair.
p95 moved both ways in the iPhone pairs.

## WebKit and the `load` event (review findings 1 and 2)

WebKit holds `load` while a module import is pending, and `workbox-window` registers the service worker after `load`.
Without the gate, a card chunk that never answered on a first visit left **no registration for as long as it hung**,
with no bound set by the app. `e2e/first-visit-sw.spec.ts` holds the Nutrition chunk on a first visit: it failed on
both WebKit projects before the gate (registration `none` after 30 s) and passes on all three now. Unit cases cover a
controlled page, an uncontrolled one and a browser without service workers.

On a controlled page a pending preload still delays `load`. Chunks come from the precache there, and only Safari's
progress bar and our "Update ready" check wait for it.

The `goto` change in `shell.spec.ts` is reverted: that test blocks service workers, so it no longer preloads. For the
same reason specs that block service workers do not run the preload path. It is covered by the unit tests, by specs
with a controlling worker and by `perf:startup` warm visits. The review's other option (register after about 10 s) was
not taken.

**Back/forward cache: not verified.** A temporary probe left a controlled Today page and went back, with Chromium's
`--disable-back-forward-cache` flag removed. All three projects loaded a fresh document, so Playwright did not produce
a restore here. Today rendered its Nutrition card after going back. A real iPhone is needed for this check.

## Review points, one by one

1. Taken: the kept component renders without `lazy`, chosen once per mount.
2. `account.kitCheck`, `settings.install`, `checkin.due`, the training card, Progress and the phone sync badge are
   covered. **Not covered:** the shell's `ActiveWorkoutSlot` with `ActiveWorkoutBar`, `ReadinessBridge` and
   `GymSwitcher` inside the training card, and the desktop `SidebarSyncBadge`.
3. Measured with readiness on and off and with an active workout: skeletons are gone 47–90 ms after the meter in
   every state, so no skeleton waits out another hold. **The nested boundaries themselves were not timed.** They have
   `null` fallbacks, which the "settled" mark cannot see. By React's rule the floating workout bar and the readiness
   bridge can still appear one hold after the cards, as before this change. Two or more gyms were not measured.
4. Preloads end in a handled rejection. `chunk-unload`, `nutrition-today` and `sync` are in the browser run below; no
   spec was changed for them.
5. Taken: hidden cards and unpredicted notices are skipped, and the badge is preloaded on phones only.

The review aborted a preloaded chunk on iPhone WebKit: the card recovered, so the failed import was not remembered
there. Real Safari was not tried.

## Diary row memo (optional, not done)

Entry rows get new record objects on every read, and `onToggleSelected` and `onOpenEntry` close over page state, so a
memo needs a comparison by record content and two stabilised callbacks, with its own before and after slot. Not small.
It stays a follow-up; how much of the desktop recent-food tap it would save is not measured.

## Separate fix on this branch (`949b636a`)

PERF-START review finding 1: the number formatter cache shared one key between an explicit locale and no locale. It
stands without the warm-start change. The same commit corrects the three wording nits in PERF-START.md.

## Tests without timing

`quietLazy.preload.test.tsx` (card in the first commit after preload; fallback without it; failed preload still ends
in the card boundary), `TodayCardEntry.preload.test.tsx`, `preloadToday.test.ts` (every Today card has a preload;
hidden and unpredicted cards are skipped) and three cases in `boot.test.ts`. The seven preload and boot-call cases
run against the old sources failed; `preloadToday.test.ts` cannot load there.

## Checks

The gate, on `3abce65d` (later commits change only this note):

| Check | Result |
|---|---|
| `format:check`, `check:case`, `typecheck`, `lint` | pass (`lint` found one error in the new test, fixed in `3abce65d`) |
| `vitest run` (all) | 358 files, 5,268 passed, 3 skipped |
| `test:scripts` | 54 passed |
| `npm run build` (fixture catalog), `check:bundle` | pass, 14.58 KB gzip headroom |
| `perf:chunks` | exit 0; Today cards 5/6 lazy chunks, depth 3/4, no cycles |
| `npm audit --audit-level=high` | exit 0; 1 low and 4 moderate, no dependency change on this branch |
| Full browser suite, three projects | 2,220 tests: 2,019 passed, 200 skipped, **1 failed** |

The suite ran as heavy jobs under 15 minutes, `--retries=0`: shards 1-3, 5, 6 and 8-10 of 10, with shard 4 as 7 and 8
of 20 and shard 7 as 13 and 14 of 20. Shards 4 and 7 first ran over the job's time limit and were rerun in halves.
The web server left by the first of those made shards 5-10 fail at startup once (no test ran), and the queue later
refused shards 8-10 until the unfinished traces were removed (`/home` at 10 GB free).

Failures, both iphone-webkit, each then repeated five times on the tip and on `6e8880af`:

| Test | Where it failed | Tip | `6e8880af` |
|---|---|---|---|
| `nav-back.spec.ts:412` (focus lost while a scroll restore waits) | the 1 failure in the suite (shard 5) | 5 of 5 pass | 5 of 5 pass |
| `targets-editor.spec.ts:650` (radio ring under the tab bar) | once in the shard 7 run that timed out; passed in the rerun | 5 of 5 pass | **2 of 5 fail** |

`targets-editor` is a flake that predates this work (its error text from the timed-out run was not kept).
`nav-back` did not reproduce on either commit, so whether it also fails on `6e8880af` is **not established**.

`perf:lcp` was not run again.
