# FIX-ONBOARDING-FOOTER review

Reviewer: claude-opus (Orca task `task_2cfbb17253b5`), 2026-12-10, from 06:12 UTC. Reviewed
`Kav1n/fix-onboarding-footer` at `ded4783d` (fix commit `c5dccf33`, note `ded4783d`) against base `ffac5161`.

**Verdict: PASS WITH NITS — 0 blocking, 0 major, 3 minor, 4 nits.**

The fix does what it says: on desktop the onboarding footer no longer moves when a lazy step, the summary plan or
"Loading setup" resolves (0–1 px in every state I measured, against +87 to +531 px on the base), a press that
straddles the commit now lands, and the new spec fails on the base and passes on the fix. The minor findings are a
34 px document scroll that `min-h-dvh` adds on iPhones with a home-indicator inset (a one-class change avoids it), the
desktop card that now always fills the viewport (a design call for the owner), and a pre-existing "Use this program"
tap during the skeleton that commits a program the user never saw. None blocks the merge.

## Findings

### F1 (minor): `min-h-dvh` adds a 34 px scroll on short steps on iPhones with a bottom inset

- `apps/web/src/features/onboarding/OnboardingPage.tsx:420` (form) and `:83` ("Loading setup" wrapper) use
  `min-h-dvh`, but the form sits inside `main`, which carries `pb-[var(--safe-bottom)]` when the chrome is hidden
  (`apps/web/src/app/Shell.tsx:696`). `--safe-bottom` is `env(safe-area-inset-bottom)` and `index.html` sets
  `viewport-fit=cover`, so on a real iPhone (34 px inset in portrait, always in the installed app) the document is
  100dvh + 34 px tall.
- Evidence (my probe, iphone-webkit 390×844, `--safe-bottom: 34px` set on `<html>` to emulate the inset):

  | Step  | Base `ffac5161`: form / scrollHeight | Fix `ded4783d`: form / scrollHeight |
  | ----- | ------------------------------------ | ----------------------------------- |
  | Units | 810 / 844 (no scroll)                | 844 / 878 (**34 px scroll**)        |
  | Focus | 810 / 844 (no scroll)                | 844 / 878 (**34 px scroll**)        |

  Without the inset both builds are 844 / 844. The footer stays sticky, so nothing jumps, but a short step now
  rubber-bands by 34 px; a `data-shell-banners` banner above `main` (`Shell.tsx:684`) would add its own height the
  same way. `min-h-full` did not do this.
- Smaller fix, verified: the desktop bug came only from `lg:my-auto lg:min-h-0`. On the base build with only those two
  neutralised (form keeps `min-h-full`; injected through a constructed stylesheet), the footer is pinned exactly as on
  the fix: Program loading → loaded 837 → 838 at 1440×900 and 657 → 658 at 1280×720, Units 837 / 657, and with
  the 34 px inset Units stays at scrollHeight = innerHeight (900, 720, 844). So `mx-auto flex min-h-full w-full …` on
  the form (and `min-h-full` on the loading wrapper) is the one-class fix without the iPhone scroll.

### F2 (minor): the desktop card now always fills the viewport and Next sits at the bottom (Kavin's UI rule)

- At ≥ 1024 px the card is 100dvh tall on every step. On short steps Next moves from right under the content to the
  viewport bottom: Units and Focus at 1440×900 from y 553 / 539 to 837 (+284 / +298 px), Summary from 394 to 837
  (+443 px); at 1280×720 to 657. Goal, Profile and Program were already taller than the viewport, so their Next was
  already at the bottom (sticky) and is unchanged. The card's rounded top and bottom borders now touch both viewport
  edges. Screenshots: base vs fix Units at 1440 (my probe), and the sheet's `onb-units-before/after-1440-light.png`.
- Rating: minor. Tap count, copy and order are unchanged, and the position is now the same on every step (before, it
  alternated between under-content and bottom depending on content length), so it can be argued either way; but it is
  a visible desktop layout change that the bug did not require, and on short steps Next is further from where the eye
  finishes reading.
- Smaller fix that keeps the old desktop card: restore the content-sized card at `lg:` and remove the cause of the lost
  press instead of the footer move: (a) in `go(next)` import the next lazy step first and show Next as pending, so the
  previous step stays on screen and the skeleton only appears on deep links and reloads; (b) while a slot or profile
  step is suspended, render the footer actions disabled (for example the Suspense fallback sets the slot invalid), so
  a press during the skeleton cannot straddle the commit. (a) warms chunks, so `check:bundle` and `perf:chunks` must
  be re-run. If the owner prefers the full-height card, F1's `min-h-full` variant gives it without the iPhone scroll.

### F3 (minor, pre-existing, also on `ffac5161`): "Use this program" works during the Program skeleton

- `OnboardingPage.tsx:232` defaults `slotValid` to `true` until the slot component calls `setValid`, and the primary
  slot button (`:529`, `isDisabled={busy || !canContinue}`) is therefore enabled while `<Suspense>` (`:481`) shows the
  skeleton. My probe clicked it before "Recommended for you" rendered, on both builds and at every viewport: it went to
  `/onboarding/summary` with the summary line "Starter program: Upper/Lower 4-day", a program the user never saw.
- The fix does not cause this, but it makes the footer stable and clickable during the skeleton on desktop, and the
  sheet caption (`.shots/B18-sheet/index.html:197`) presents it as a benefit: "taps on Not now or Use this program
  during loading always register". "Not now" during the skeleton is fine (it skips the step).
- Suggested follow-up: default `slotValid` to `false` for slot steps until the component reports, or disable the
  primary slot action while the step is suspended (same mechanism as F2 (b)).

### Nits

- N1. `e2e/onboarding-footer.spec.ts:25` says "0 px footer jump" but asserts ≤ 1 px (the lg border). Rename to
  "≤ 1 px".
- N2. The spec covers Program and Profile only. The summary plan ("Working out your targets") also jumped on the base
  (+87 px at 1280 and 1440, see the table), and "Loading setup" grew from 128 px to the full card; neither has a
  regression test. On iphone-webkit both tests pass on the base too, so mobile runs add press coverage but no
  footer-move detection (expected: the bug is desktop only).
- N3. The author's note `docs/notes/FIX-ONBOARDING-FOOTER.md:42` calls Goal a short step (it is 965–971 px, taller
  than the viewport), and "Open issues: None" (`:107`) misses F1 and F3.
- N4. The sheet caption quoted in F3 overclaims; the rest of the addendum matches the builds (see Sheet).

## Mechanism and the new spec (checks 2–3)

- The new spec's first test is the mechanism probe (hold `ProgramOnboardingStep-*.js`, `mouse.down` on "Not now"
  during the skeleton, release the chunk, wait for "Recommended for you", `mouse.up`). I ran it on a base build
  (`ffac5161` worktree with the spec copied in) and on the fix build:

  | Build  | desktop-chromium                                    | desktop-webkit       | iphone-webkit |
  | ------ | --------------------------------------------------- | -------------------- | ------------- |
  | Base   | 0/2: press lost (stays on `/program`), Profile +491 | 0/2: same two errors | 2/2           |
  | Fix    | 2/2                                                 | 2/2                  | 2/2           |

  This matches the author's before/after claims and the CI trace frames (skeleton with the footer a third of the way
  down, then the footer at the viewport bottom ~160 ms later).
- Deterministic: yes. The chunk is held with `page.route` until the test releases it, and service workers are
  blocked, so no cached chunk can bypass the hold. If the chunk name changed, the hold would miss and the test would
  most likely fail on the `toHaveCount(0)` skeleton check rather than pass silently.
- Regression detection: a change that lets the footer move on desktop fails both tests (lost press → URL check, and
  the ≤ 1 px checks). On iphone-webkit it cannot fail (N2).

## Footer table (check 4)

Footer action top y in CSS px, loading → loaded; "dis" = disabled while loading. Base `ffac5161` / fix `ded4783d`.
390 = iphone-webkit 390×844; 1280 and 1440 = desktop-chromium 1280×720 and 1440×900; "200 %" = root font size
200 %. States: each step with its chunk or data held (ProfileFields chunk, ProgramOnboardingStep chunk, summary plan
reads held at IndexedDB, "Loading setup" reads held at IndexedDB after Get started); Units, Focus and Goal have no
loading state (single y).

| State (footer actions)         | 390 base / fix | 1280 base      | 1280 fix | 1440 base      | 1440 fix |
| ------------------------------ | -------------- | -------------- | -------- | -------------- | -------- |
| Units (Next)                   | 782 / 782      | 553            | 657      | 553            | 837      |
| Focus (Next)                   | 782 / 782      | 539            | 657      | 539            | 837      |
| Goal (Next)                    | 782 / 782      | 658            | 658      | 838            | 838      |
| Profile held (Next, dis)       | 782→782 both   | 347→658 (+311) | 657→658  | 347→838 (+491) | 837→838  |
| Program held (Use, Not now)    | 724/782 both   | 307→658 (+351) | 657→658  | 307→838 (+531) | 837→838  |
| Summary held (Start, dis)      | 782→782 both   | 307→394 (+87)  | 657→657  | 307→394 (+87)  | 837→837  |
| Loading setup wrapper h → Next | 128 / 844 →782 | 128 → 553      | 720→657  | 128 → 553      | 900→837  |

At 200 % text the fix and the base are identical except where the base card was shorter than the viewport:

| State at 200 %                     | 390 base = fix | 1280 base = fix | 1440 base     | 1440 fix  |
| ---------------------------------- | -------------- | --------------- | ------------- | --------- |
| Units / Focus / Goal (Next)        | 764            | 640             | 820           | 820       |
| Profile, chunk held (Next, dis)    | 764→764        | 640→640         | 704→820       | 819→820   |
| Program, chunk held (Use, Not now) | 653,764 → same | 601→601         | 660→781       | 780→781   |
| Summary, plan held (Start, dis)    | 725→725        | 640→640         | 660→820       | 819→820   |
| Loading setup wrapper → Units      | 256 → 764      | 256 → 640       | 256 → 820     | 900 → 820 |

- Fix: every loading → loaded change is 0–1 px (the 1 px is the lg border once the card outgrows the viewport). No
  footer move remains in any state or viewport. Horizontal positions never changed.
- Taps while loading: Profile Next and Summary "Start using Castiron" are visibly disabled; "Not now" works and only
  skips the step; "Use this program" works and acts on unseen content (F3); Back and Skip in the header stay enabled
  (only `busy` disables them), as on the base. "Loading setup" has no footer.
- Raw data: `onb-probe-{base,fix}.jsonl` in the reviewer's scratch folder (not in the repo); the probe specs were
  throwaway and are not committed.

## Sheet (check 6)

- `p2b-polish/.shots/B18-sheet/index.html`: all 72 `<img>` sources exist and are valid PNGs (18 in the addendum:
  1170×2532 at 390, 1440×900 at 1440). Not edited.
- The images match my builds: base Program loading at 1440 has the footer at ~y 307–357 and the fix at the bottom;
  the loaded Program images are byte-identical before/after (expected, the loaded state did not change); the 390
  Units and Program images are byte-identical before/after, matching my 390 measurements.
- Captions: accurate except the "Use this program during loading always register" sentence (F3, N4).

## Accessibility (check 7)

- Focus order: the footer stays the last child of the form, after the step body, so DOM and Tab order are unchanged;
  `e2e/a11y/keyboard.spec.ts` "onboarding flow is keyboard-complete with visible focus" passes on the fix (commands).
- Loading semantics: unchanged. `LoadingSkeleton` is `role="status"` with an `aria-label` ("Loading", "Loading setup",
  "Working out your targets"); its bars are `aria-hidden` and pulse only under `motion-safe:`, so reduced motion gets
  static bars. The fix only changes min-height.
- axe: `e2e/a11y/axe.spec.ts` "onboarding & welcome routes pass axe in light and dark" (all six steps) passes on the
  fix on desktop-chromium and iphone-webkit.

## Bundle (check 8)

No chunk warming in the fix. `npm run check:bundle` on my fix build: PASS, 193.20 KB, 6.80 KB headroom, as the author
says. `perf:chunks` is not needed.

## Scope and static checks (checks 1, 10, 11)

- Files: `apps/web/src/features/onboarding/OnboardingPage.tsx` (+10/−2), `e2e/onboarding-footer.spec.ts` (new),
  `docs/notes/FIX-ONBOARDING-FOOTER.md` (new). No `Feedback`, playwright.config, guard, timeout, retry or worker-cap
  change; `[ON-2]` in `e2e/onboarding-flow.spec.ts` is unchanged. No added line is longer than 120 characters.
- Merge fit: `git merge-tree --write-tree ded4783d` is clean (rc 0, 0 conflicts) against origin/Kav1n/test-races
  (`5c0a533b`), origin/Kav1n/perf-harness (`1f306c1c`), `171356e6` (perf-k99), `3e10e2ca` (perf-k100) and `4695222b`
  (fix-ro-loop).

## Commands

Load at start: 16.19 (06:12:55 UTC). Every Playwright run started above load 12, so all E2E results are report only.

All Playwright runs: `nice -n 10 dbus-run-session -- npx playwright test … --workers=1 --retries=0 --trace=off`, fix
build `ded4783d` on port 4959, base build `ffac5161` (separate worktree) on port 4961.

| Command                                                          | Result (load at start)            |
| ---------------------------------------------------------------- | --------------------------------- |
| `npm run build`, base and fix                                    | rc 0 both (16)                    |
| `npm run check:bundle`, fix                                      | PASS, 193.20 KB, 6.80 KB (16)     |
| `npx prettier --check`, 3 changed files                          | rc 0 (10.76)                      |
| `npm run typecheck`                                              | rc 0 (10.76)                      |
| `LINT_BASE=ffac5161 npm run lint:changed`                        | rc 0, 2 files (10.76)             |
| `npx vitest run apps/web/src/features/onboarding --maxWorkers=2` | 7/7 files, 70/70 tests (10.76)    |
| `git merge-tree --write-tree ded4783d`, 5 refs                   | rc 0, 0 conflicts each (18.33)    |
| `onboarding-footer.spec.ts`, base: desktop-chromium              | 0/2, expected failures (17.79)    |
| `onboarding-footer.spec.ts`, base: desktop-webkit                | 0/2, expected failures (19.58)    |
| `onboarding-footer.spec.ts`, base: iphone-webkit                 | 2/2 (19.73)                       |
| `onboarding-footer.spec.ts`, fix: 3 projects                     | 2/2 each (21.42–21.84)            |
| Throwaway footer probe, both builds, 3 viewports × 100/200 %     | all states recorded (12.83–23.46) |
| Throwaway `min-h-full` variant probe, base, 3 viewports          | 3/3, see F1 (38.78)               |
| `onboarding-flow.spec.ts`: desktop-chromium                      | 15/15 (40.20)                     |
| `onboarding-flow.spec.ts`: iphone-webkit / desktop-webkit        | 12 + 3 skipped each (41.70/45.33) |
| `onboarding-install.spec.ts`: 3 projects                         | 3/3 each (37.12–47.10)            |
| `a11y/axe.spec.ts -g onboarding`: desktop-chromium / iphone      | 1/1 / 1/1 (47.55/43.84)           |
| `a11y/keyboard.spec.ts -g onboarding`: desktop-chromium / iphone | 1/1 / 1/1 (47.55/43.84)           |
| heavy.sh loop: `onboarding-flow.spec.ts:186` + footer spec, 2 webkit projects × 5 | 30/30 in 1.6 m (19.74 → 13.54) |

The heavy.sh loop (ticket 233, port 4962) waited from 06:19:48 and ran 06:39:15–06:40:50 on the fix build (the
checkout was at the review commit, which differs from `ded4783d` only by this note): 10/10 `[ON-2]` and 20/20 footer
tests across desktop-webkit and iphone-webkit, no flake.

## Recommended follow-ups

1. Before or right after merge: change `min-h-dvh` to `min-h-full` on the form and the loading wrapper (F1).
2. Owner decision on the desktop card height (F2); if the content-sized card is preferred, the preload plus disabled
   suspended footer in F2 replaces the layout change.
3. Disable "Use this program" until the program step has rendered (F3), and add summary and "Loading setup" cases to
   `e2e/onboarding-footer.spec.ts` (N2).

---

## Round 2 re-check

Reviewer: claude-opus (Orca task `task_a754c0bfb1e3`), 2026-12-10, from 07:13 UTC. Re-checked
`Kav1n/fix-onboarding-footer` at `d02b198c` (fix `5c219483`, tests `ba5e4f6a`, note `d02b198c`) against base
`ffac5161`. Round 2 keeps the content-sized desktop card (the alternative named in F2). Next now moves to a lazy
step inside a React transition: the current step stays on screen with Next pending until the chunk is ready. While a
skeleton shows (on a reload or deep link), every footer action is disabled (`stepSuspended`), and a slot step starts
invalid (`slotValid` defaults to false).

**Verdict: PASS WITH NITS — 0 blocking, 0 major, 1 minor, 4 nits.**

Round 1's F1, F2 and F3 are fixed. The 390 px form has no scroll at any inset, the desktop card is content-sized
again, and "Use this program" can no longer commit a program the user has not seen. With the chunks loaded, every
footer position is identical to the base and the screenshots differ by 0 pixels. A footer button now moves only while
it is disabled. The new spec fails on the base (3 of its 6 tests) and passes on the fix in all three projects. The one
minor finding (R2-F1) is that a chunk that never loads leaves Next pending on Goal with no timeout. Every browser run
started above load 12, so all E2E results are report only.

### Findings

#### R2-F1 (minor): a stalled step chunk leaves Next pending with no way forward except Back

`OnboardingPage.tsx:365–370` starts the transition and has no timeout. If the Program chunk neither resolves nor
fails (a network that hangs rather than errors, which matters most on the first visit before the service worker has
precached the chunk), Goal stays on screen with a spinner on Next indefinitely. The header Skip does not help: on a
step that is not suspended, `skip()` calls `transitionTo(after)` again (`:453–454`), which joins the same pending
transition (probe T3: Skip while pending keeps Next pending and sets `skippedGoal`). Only Back works (T2). On the base
the user saw the skeleton at once and "Not now" moved on. An aborted chunk is fine: it shows the error card after
about 100 ms with "Not now" and Try again (T5).

Suggested fix: after about 4–5 s pending, commit with `goImmediate(pendingTarget)` so the disabled skeleton shows and
the header Skip (which uses `goImmediate` while `stepSuspended`, `:453`) works; or let Skip call `goImmediate`
while `isTransitionPending`. A test can hold the route and assert the skeleton appears after the timeout.

#### Nits

- R2-N1. `ProfileStep.tsx` now suspends as a whole, so during a Profile reload skeleton the intro paragraph ("Used
  only on your device…") is hidden (probe T7: count 0; base 1). It is loading-only copy, but the base showed it.
- R2-N2. `e2e/onboarding-footer.spec.ts:77` and `:120` use `getByRole('status', { name: 'Loading' })`, which is a
  substring match and also matches "Loading setup" and "Loading questions". The tests stay valid (the later
  `toBeDisabled` waits, and strict mode would fail on two matches), but `exact: true` says what is meant.
- R2-N3. The ON2 sheet captions overclaim in two places. "No longer flashes a jumping skeleton on desktop or mobile":
  on mobile the base footer did not move (Next 782 → 782 at 390). The trade-off caption "pushes Next roughly 284–443
  px below the content": measured as Next top y, the full-height card put Next at 838 against 553 (Units), 539
  (Focus) and 577 (Summary) at 1440, which is 261–299 px; I could not reproduce 443. The 1440 shots are full
  viewport, not framed on the card as the round 2 brief asked.
- R2-N4. The author's note "Open issues (Round 2)" does not list the stalled-chunk case (R2-F1).

### Round 1 findings and nits

| Item | Status | Evidence |
| --- | --- | --- |
| F1, 34 px scroll at 390 with inset | Fixed | Form classes as on `ffac5161` (`:477–481`); s34 form 810, no scroll |
| F2, full-height desktop card | Fixed (content-sized card kept) | Loaded footer y identical to base, 0 px diff |
| F3, "Use this program" in skeleton | Fixed | Disabled during skeleton (T6/T7, measure); base spec test 3 fails |
| N1, spec titles vs assertions | Fixed | Titles describe pending, disabled and enabled states that the tests assert |
| N2, summary and Loading setup cases | Fixed | Two new tests; iPhone still adds press coverage, not position checks |
| N3, author's note wording | Fixed | "Goal is 965–971 px" (`:42`, `:125`); open issues list F1 and F3 |
| N4, sheet caption | Fixed | "always register" is gone; see R2-N3 for the new captions |

### Behaviour (checks 3–4)

Throwaway probe (`zz-onb-behave`, deleted), fix build, desktop-chromium 9/9 and iphone-webkit 11/11 (T9 and T10 ran
on WebKit only). The route for `ProgramOnboardingStep-*.js` (or `ProfileFields-*.js`) is held, then released.

| Probe | Fix | Base |
| --- | --- | --- |
| T1 Next on Goal, chunk held | 50 ms: Next busy and focused; "Next — working"; URL still /goal | Skeleton, footer on |
| T1 Enter / double click while pending | No effect; after release /program, h1 focused, "Step 5 of 6" | — |
| T2 Back while pending | /profile, h1 focused, stays after release; Next then goes to Goal | — |
| T3 header Skip while pending | Stays pending, `skippedGoal` true; lands on Program after release | — |
| T4 browser back while pending | /profile, stays after release; focus stays on Next (also on base) | Same focus |
| T5 chunk aborts after Next | About 100 ms pending, then error card; "Use this program" off | Error card |
| T6/T7 reload, chunk held | Every footer action `disabled`; forced click and Enter do nothing | Click advanced |
| T8 reload, back/forward, deep link | Right step each time | Same |
| T9 Enter twice in "Goal weight" while pending | No effect; one step to Program after release | — |
| T10 browser back, nothing pending | Focus on Next, not the h1: T4 is the general back behaviour | Same |

### Footer table (check 7)

Footer button top y in CSS px. "D" means `disabled`. Loaded rows are base = fix in every config; skeleton rows show
base → fix. Program has two buttons ("Use this program" / "Not now"); where they share a row, one y is given.

| Config | Loaded: units, focus, goal, profile, program, summary | Profile skel. | Program skel. | Summary skel. |
| --- | --- | --- | --- | --- |
| 390, light and dark | 782 each; program 724/782 | 782 → 782 D | 724/782 → 724/782 D | 782 D both |
| 390, safe-bottom 34 | short steps 714, tall steps 748 | 714 → 714 D (then 748) | — | — |
| 390, 200 % text | 764; program 653/764 | 764 → 764 D | 653/764 → 653/764 D | 725 D both |
| 1280×720 | 553, 539, 658, 658, 658, 577 | 347 → 307 D (then 658) | 307 → 307 D (then 658) | 307 D both |
| 1280×720, 200 % text | 640; program 601 | 640 → 576 D (then 640) | 601 → 601 D | 640 D both |
| 1440×900 | 553, 539, 838, 838, 838, 577 | 347 → 307 D (then 838) | 307 → 307 D (then 838) | 307 D both |

- Next pending on Goal keeps its y: 658 (1280), 838 (1440), 782 (390), 748 (s34). At 200 % text it moves 1 px
  (764 → 763, 640 → 639) while `aria-disabled`, from sub-pixel rounding of the spinner row.
- On the base, the enabled Profile Next (347 → 658/838) and the enabled Program buttons (307 → 658/838) moved when the
  chunk arrived. On the fix the same moves happen only while every footer action is disabled, and the Next path never
  shows the skeleton. At 390 with a 34 px inset the base Profile Next also moved while enabled (714 → 748).

### Pixel diff (check 8)

`fullPage` screenshots, base `ffac5161` vs fix `d02b198c`, compared pixel by pixel (throwaway script).

| Viewport | Units | Goal | Profile | Program | Summary |
| --- | --- | --- | --- | --- | --- |
| 390×844 light | 0 | 0 | 0 | 0 | 0 |
| 390×844 dark | 0 | 0 | 0 | 0 | 0 |
| 1440×900 light | 0 | 0 | 0 | 0 | 0 |

The pending state differs by design (base: Program skeleton; fix: Goal with a pending Next).

### Kavin's UI rule (check 9)

Passes. Copy, step order and tap counts are unchanged (except R2-N1, loading-only). Back and Skip stay in the header.
Every loaded footer action sits where it sat on the base. Next answers a tap within about 50 ms with a spinner and the
"working" announcement. The skeleton footer is visibly disabled, so it no longer invites a tap that moves. R2-F1 is
the one place where a tap can wait without an end.

### Accessibility (check 11)

- Pending Next keeps focus: `usePendingButton` sets `aria-busy` and `aria-disabled` (not `disabled`), drops the press
  handler and announces "Next — working". After the commit, focus moves to the step h1 and "Step N of 6: …" is
  announced (`:324–334`, which waits for the URL to match).
- The skeleton is `role="status"` with `motion-safe:animate-pulse`, so reduced motion is respected. Disabled
  skeleton buttons drop out of the tab order; Back and Skip stay reachable.
- Browser back leaves focus on Next instead of the h1, with or without a pending transition (T4, T10). The base does
  the same, so it is not a regression.
- `a11y/axe.spec.ts -g onboarding` passes on desktop-chromium and iphone-webkit (the spec skips desktop-webkit), and
  `a11y/keyboard.spec.ts -g onboarding` passes in all three projects (Commands).

### Bundle, scope, ON2 sheet and merge fit (checks 1, 10, 12, 15)

- Scope: 4 files (`OnboardingPage.tsx`, `ProfileStep.tsx`, `e2e/onboarding-footer.spec.ts`, the author's note).
  `onboarding-flow.spec.ts`, `playwright.config.ts` and `e2e/support` are unchanged. No added line is over 120
  characters. The spec's `allowedConsoleErrors` (abort test only, `:242`) is the same pattern as
  `onboarding-flow.spec.ts:534`, so the console guard is not loosened. The lazy `ProfileFields`
  (`features/targets/index.ts:107`) is used only by onboarding; `TargetsEditor.tsx:26` imports the fields directly.
- Bundle: `check:bundle` PASS, 193.20 KB, 6.80 KB headroom (unchanged); `perf:chunks` rc 0.
- ON2 sheet: 26/26 PNGs present and valid (390 shots 1170×2532, 1440 shots 1440×900). The held-Next and
  reload-skeleton shots match the builds; see R2-N3 for the captions.
- Merge fit: `git merge-tree --write-tree d02b198c` is clean (rc 0, 0 conflicts) against origin/Kav1n/test-races
  (`5c0a533b`), origin/Kav1n/perf-harness (`1f306c1c`), `171356e6` (perf-k99), `3e10e2ca` (perf-k100), `4695222b`
  (fix-ro-loop) and refs/coord/batch18 (`587fd104`).

### Spec determinism

- Tests 1–3 (pending Next, Back while pending, reload on Program) hold the chunk route, so they are deterministic,
  and they fail on the base. They check `aria-busy`, URL, the skeleton and the disabled state, not position; a press
  that straddles a commit cannot happen by design.
- The summary test holds `kit-*.js` and passes on the base too: coverage only, not a regression guard.
- "Loading setup" uses an IndexedDB gate and passes on the base: coverage only.
- The abort test aborts the route, so it is deterministic.

### Commands (round 2)

Load at start: 45.61 (07:15 UTC). Every Playwright run started above load 12, so all E2E results are report only. No
heavy.sh run in this task; the repeat loop is still to do. Playwright: `nice -n 10 dbus-run-session -- npx playwright
test … --workers=1 --retries=0 --trace=off`, fix build (review merge `1863c8bc`, app code = `d02b198c`) on port
4959, base build `ffac5161` (separate worktree) on port 4961.

| Command | Result (load at start) |
| --- | --- |
| `git merge origin/Kav1n/fix-onboarding-footer` into the review branch | `1863c8bc`, clean (45.61) |
| `npm run build`, fix; `check:bundle`; `perf:chunks` | rc 0; PASS 193.20 KB, 6.80 KB; rc 0 (37.12) |
| `npm run typecheck` | rc 0 (38.09) |
| `LINT_BASE=ffac5161 npm run lint:changed` | rc 0 (38.09) |
| `npx prettier --check`, 4 changed files | rc 0 (38.09) |
| `npx vitest run apps/web/src/features/onboarding --maxWorkers=2` | 70/70 tests (38.09) |
| `git merge-tree --write-tree d02b198c`, 6 refs | rc 0, 0 conflicts each (not recorded, git only) |
| `onboarding-footer.spec.ts`, base: 3 projects | 3/6 each, expected failures (36.55–37.04) |
| `onboarding-footer.spec.ts`, fix: desktop-chromium / iphone / desktop-webkit | 6/6 each (23.75/22.83/23.29) |
| `onboarding-flow.spec.ts`, fix: desktop-chromium | 15/15 (27.21) |
| `onboarding-flow.spec.ts`, fix: iphone-webkit / desktop-webkit | 12 + 3 skipped each (28.03/30.02) |
| `onboarding-install.spec.ts`, fix: 3 projects | 3/3 each (29.40–31.16) |
| `a11y/axe.spec.ts -g onboarding`, fix: chromium / iphone / desktop-webkit | 1/1 / 1/1 / skipped by spec (27.5–27.7) |
| `a11y/keyboard.spec.ts -g onboarding`, fix: 3 projects | 1/1 each (28.84–33.04) |
| Throwaway behaviour probe, fix: desktop-chromium / iphone-webkit | 9/9 / 11/11 (33.32 / 34.65) |
| Throwaway behaviour probe, base: desktop-chromium | 7/9, failures expected (36.95) |
| Throwaway footer measure, base and fix, 7 configs | all states recorded (29.33–39.36), see below |
| Throwaway pixel diff, 3 viewports × 5 steps (shots from the measure runs) | 0 px each |

The 390 light and dark measure runs end "2 failed, 1 passed" on both builds. The failures come from the console guard
at teardown: `screenshot({ animations: 'disabled' })` injects a style that the CSP refuses. Every state was recorded
before teardown.

### Recommended follow-ups (round 2)

1. Add a pending timeout (or let Skip commit at once while pending) so a stalled chunk cannot strand the user on Goal
   (R2-F1).
2. Use `exact: true` on the `Loading` status locators in the new spec (R2-N2).
3. Fix the two sheet captions and frame the 1440 shots on the card (R2-N3).
4. Run the heavy.sh repeat loop on the footer spec and `[ON-2]` across both WebKit projects before merge.
