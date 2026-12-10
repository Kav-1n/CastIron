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

## Round 3 re-check

Reviewer: Antigravity (Orca task `task_5ebf51a25e91`), 2026-12-10, from 07:57 UTC. Re-checked
`Kav1n/fix-onboarding-footer` at `9fad3199` (fix `ad6e19a6`, tests `81678bc1`, note `9fad3199`) against round 2
`d02b198c` and base `ffac5161`. Round 3 bounds the pending Next transition with `STEP_TRANSITION_TIMEOUT_MS = 4_000`
(`OnboardingPage.tsx:208`, `:397–409`): when the timer fires it calls `goImmediate(target)`, so the target step's
skeleton shows with a disabled footer. The header Skip calls `goImmediate(after)` while a transition is pending
(`:492`). The Profile skeleton now shows `PROFILE_STEP_INTRO` (`:227–234`, `:564`).

**Verdict: PASS WITH NITS — 0 blocking, 0 major, 0 minor, 3 nits.**

R2-F1 is fixed. With the Program chunk held, Next shows its pending state within 62–263 ms. At about 4.1 s the
Program skeleton shows with both footer buttons `disabled`. Header Back, header Skip and browser back all work from
there, and finishing onboarding works while the chunk is still held. Back, browser back or Skip before 4 s cancel the
timer for good, and nothing ever skips a step or starts a second timer. R2-N1 to R2-N4 are fixed. Loaded steps differ
from round 2 by 0 pixels at 390 and 1440, and no button moves while enabled. The 2 new tests fail on the round 2 app
code in all 3 projects and pass on round 3. The 3 nits are about test timing, the ON2 sheet and a spinner left over
from round 2. Every browser run started above load 12, so all E2E results are report only.

### Findings

No blocking, major or minor findings.

#### Nits

- R3-N1. Test 7 (`e2e/onboarding-footer.spec.ts:268`) depends on timing: `toHaveURL(…program, { timeout: 3_000 })`
  (`:286`) and `Date.now() - t0 < 2_500` (`:287`). It tells "Skip commits at once" from "the 4 s timer committed"
  only while the time between the Next tap and the Skip tap stays under about 1.5 s. Under heavy load it could also
  fail on a correct build if one click takes more than 2.5 s. Test 6 (`:239`) waits through the real 4 s timer;
  that is deterministic, because `expect` waits up to 10 s, leaving 6 s of headroom inside the 30 s (chromium) or
  60 s (WebKit) test timeout. `page.clock` (Playwright 1.65.2, already used in `e2e/signout-multitab.spec.ts` and
  others) would make both tests exact: `install()` before `goto`, then in test 6 `runFor(4_000)`, and in test 7 keep
  the clock paused so the timer cannot fire and Skip alone has to commit.
- R3-N2. ON2 sheet:
  - Row 4 shots were taken while the progress fill was still animating (`transition-[width]`, `:130`). At 390 the
    fill is at 4/6 (ends at 605 of 38–886 px in the shot) and at 1440 at about 73 % (ends at x 461 of 77–603), while
    the label reads "Step 5 of 6". Row 2's skeleton shots show 5/6.
  - Row 4 uses a 2-column strip, so its 390 shot is drawn about twice the size of the 390 shots in rows 1–3, which
    use 4 columns.
  - Row 3a is captioned "Program loaded (unchanged)", but before and after differ in the footer, by up to 24/255 at
    1440 (y 838–887) and 9/255 at 390. The "Use this program" accent is lighter (rgb 107, 83, 189 against 96, 70,
    184), which is hover or colour-transition capture state. It is not a build change: my d02b198c and 9fad3199
    shots of the loaded Program differ by 0 px.
  - The header names the round 3 fix `ad6e19a6`, but the 390 shots in rows 1–3 are from 07:06–07:07, before
    `ad6e19a6` (07:51). The states they show do not change in round 3 (0 px diff, below), so they still match.
- R3-N3. A Skip on a step that is not suspended still starts a transition (`skip()` → `transitionTo`, `:493`). If the
  next chunk is slow, the spinner and "Next — working" appear on Next, not on the Skip the user tapped. Probe F2:
  first Skip on Profile with the Program chunk held leaves the URL on /profile with Next `aria-busy`. This is not new:
  round 2 behaves the same way (T3). A second Skip now commits at once, and the 4 s timer bounds the wait.

### Round 2 findings and nits

| Item | Status | Evidence |
| --- | --- | --- |
| R2-F1, stalled chunk strands Next | Fixed | Timer `:397–409`; probe A: skeleton at 4.06–4.16 s, footer `disabled`, Skip, Back, browser back work |
| R2-N1, Profile intro hidden in skeleton | Fixed | Probe G: same `P`, class, top/left/size, font 16/24 400, colour at 390 and 1440 |
| R2-N2, `Loading` substring locators | Fixed | `exact: true` at `:77`, `:120` and in both new tests |
| R2-N3, sheet captions, 1440 framing | Fixed | Row 1 and Alternative captions match round 2 measures; 1440 shots 680×900 on the card; see R3-N2 |
| R2-N4, open issues miss stalled chunk | Fixed | R2-F1 is fixed; Round 3 open issues name the card growing after a timeout skeleton |

### Behaviour (checks 2–3)

Throwaway probe (`zz-r3-behave`, deleted), round 3 build, desktop-chromium and desktop-webkit. The route for
`ProgramOnboardingStep-*.js` (or `ProfileFields-*.js`) never answers until it is released or aborted. Times are from
an in-page clock (live regions) or the test runner.

| Probe | Chromium | WebKit |
| --- | --- | --- |
| A Next on Goal, chunk held | `aria-busy` at 62 ms, "Next — working" | 263 ms, same |
| A timeout | Skeleton and "Step 5 of 6" at 4.06 s; URL /program; history +1 | 4.16 s, same |
| A skeleton footer | Both `disabled`, `cursor: not-allowed`, bg rgb(234, 237, 242), no `aria-busy` | Same |
| A forced click and Enter on skeleton | No effect: URL /program, no slot saved | Same |
| A browser back, forward, header Back | /goal with Next idle; skeleton again; /goal, stays there for 4.5 s | Same |
| A Skip from skeleton, chunk still held | /summary; "Start using Castiron" enabled, not busy; goes to /today | Same |
| B release after timeout | Program renders, URL /program, "Use this program" on, h1 focused | Same |
| B abort after Next | Error card; "Not now" on, "Use this program" off; Try again renders Program | Same |
| C header Back at 1.5 s, then wait | /profile at +4.5 s and after release | Same |
| C browser back at 1.5 s, then wait | /profile at +4.5 s and after release | Same |
| C Skip at 1.5 s | /program at once, `skippedGoal`; second Skip /summary; stays after release | Same |
| D double click and Enter twice | URL /goal at 1 s; no extra step | Same |
| D Next, Back, Next | Program 4.1 s after the second Next, not 4 s after the first; history +3 | Same (4.3 s) |
| E leave for /about while pending | /about at +5 s; no console error | Same |
| F Skip parity (5 cases) | Same final URL and draft as a plain Skip | Same (2 cases rerun as F2/F3) |
| G Profile skeleton intro | Same element and style as the loaded step | Same |

- Skip parity (check 3). On Goal, a plain Skip and a Skip while Next is pending both end on /program with
  `skippedGoal=true` and no slot, and so does the release afterwards. On Profile, a plain Skip and a Skip with
  the Program chunk held (the first Skip pends, the second commits) both end on /program with `skippedProfile` and
  `skippedGoal` true. Focus → Profile with `ProfileFields` held → timeout skeleton (intro shown) → Skip ends the same
  way. The pending transition cannot undo a Skip: `goImmediate` queues a plain-value `setStepSync` after the
  transition's updater, so React applies the Skip last. Probe C confirms that the step and URL stay put after release.
- Stale step (check 2). The timer calls the `goImmediate` closure from the render that started the transition. A URL
  change to any other step clears the timer (`:325–331`). Every `transitionTo` and `goImmediate` clears it first, and
  so do the commit effect and unmount. The one narrow case is the timer firing between the transition's commit and
  its effect: that is at most a second `navigate` to the same URL. The probes never saw a duplicate history entry.
- The first WebKit run of B and of C (browser back) failed only at teardown: a trace file went missing because my
  own concurrent spec run cleaned `test-results`. Every probe assertion had passed, and the C rerun passed. WebKit F
  failed twice at `page.goto` after the probe's `/about` hop ("interrupted by another navigation"), a probe artefact.
  Its last 2 cases passed as separate tests (F2, F3).

### Footer and frame traces (check 6)

Loaded footer top y (CSS px) is identical on d02b198c and 9fad3199. At 390: 782 on every step, Program 724/782. At
1440: Units 553, Focus 539, Profile 838, Goal 838, Program 838, Summary 577.

Per-frame trace (rAF) of header and footer buttons from Goal: Next (or Skip) is tapped, the Program chunk is held
for 5.5 s, then released. Each row gives the time of a change and the button's top y, left x and state (E enabled,
D disabled).

| Viewport, path | 9fad3199 | d02b198c |
| --- | --- | --- |
| 390, Next | 94 ms Next 782 D; 4100 ms skeleton, Use 724 D, Not now 782 D; 5868 ms both E, same y | Next 782 D until 5874 ms |
| 390, Skip | 112 ms Next 782 D; 4115 ms skeleton 724/782 D; 5911 ms E, same y | Next 782 D until 5912 ms |
| 1440, Next | 81 ms Next 838 D; 4086 ms skeleton, both 307 D; 5786 ms both 838 E | Next 838 D until 5702 ms |
| 1440, Skip | 111 ms Next 838 D; 4105 ms skeleton 307 D; 5809 ms 838 E | Next 838 D until 5876 ms |

- No button changes top or left while enabled. Header Back and Skip keep 8/16 and 8/308 (390), 13/457 and 13/917
  (1440) in every frame.
- The only enabled-state change is press feedback: at 390 the tapped button's left moves 16 → 19 (Next) or
  308 → 309 (Skip) for one frame. That is the press scale, the same on d02b198c.
- At 1440 the timeout skeleton puts the disabled footer at 307 and it returns to 838 when the step loads. That is the
  round 2 reload-skeleton layout, which the author lists as an open issue; every footer action is disabled across
  both moves. At 390 the skeleton footer keeps the loaded y.

### Pixel diff (check 6)

`fullPage` light screenshots of the loaded steps, d02b198c vs 9fad3199, compared with `sharp` (any channel delta > 0).

| Viewport | Units | Focus | Goal | Profile | Program | Summary |
| --- | --- | --- | --- | --- | --- | --- |
| 390×844 (iphone-webkit) | 0 | 0 | 0 | 0 | 0 | 0 |
| 1440×900 (desktop-chromium) | 0 | 0 | 0 | 0 | 0 | 0 |

No region differs. The intro change in `ProfileStep.tsx` renders the same text in the same element.

### Kavin's UI rule and screen reader (check 7)

Passes. Copy, step order and tap counts are unchanged. The Profile skeleton intro is the loaded step's own copy, now
shared through `PROFILE_STEP_INTRO`. Back and Skip stay in the header and never move. Every tap answers at once: Next
shows its spinner in 62–263 ms, and Skip while pending changes the URL immediately. 4 s is a sound value. A chunk that
is merely slow loads well inside it, so the timeout skeleton appears only on a stalled network. 4 s is also well under
the roughly 10 s after which people give up on a wait with no change, and the spinner covers the wait until then.
After the timeout the user sees where they are going (step 5 heading and a skeleton) instead of an open-ended
spinner, and Skip and Back are where they always are.

Screen reader, from the live-region log (probe A, both engines):

1. Tap Next: "Next — working". The button is `aria-busy` and `aria-disabled` and keeps focus.
2. At 4 s: the skeleton's `role="status"` "Loading", then "Step 5 of 6: Pick a starter program". Focus moves to the
   h1. The disabled footer buttons leave the tab order; Back and Skip stay reachable.
3. On load: no new announcement, and focus stays on the h1.
4. Back from the skeleton: "Step 4 of 6: Your goal".

### ON2 sheet (check 8)

Read-only: `index.html`, `sheet.png` (1584×11345) and `img/`, viewed and measured from outside the folder. All 28
`img` references exist, all are valid PNGs and none is unused. The 390 shots are 1170×2532; the 1440 shots are 680×900,
framed on the 560 px card. Row 4 (timeout skeleton) shows step 5's heading, a 4-line skeleton, both footer buttons
visibly disabled and header Back and Skip active, matching probe A. Its 1440 footer at y≈330 in the crop matches the
307 CSS px measured. Captions match the measures (Units 553, Focus 539, Summary 577 against 838). Problems are listed
in R3-N2.

### Bundle, scope, static checks and merge fit (checks 1, 9, 11, 12)

- Scope: `git diff --stat d02b198c 9fad3199` lists 4 files (`OnboardingPage.tsx` +46, `ProfileStep.tsx` 6,
  `e2e/onboarding-footer.spec.ts` +64, the author's note +90). `playwright.config.ts`, `e2e/support`, the console
  guard and `allowedConsoleErrors` are unchanged. No retries, worker caps or test timeouts were raised; the only new
  timeouts are the per-assertion `10_000` and `3_000` in tests 6 and 7. No added line is over 120 characters.
- Bundle: `check:bundle` PASS, 193.21 KB gzip, 6.79 KB headroom (+0.01 KB against round 2's 193.20 KB, the
  intro constant and the timer). `perf:chunks` rc 0 (275 entries). No added initial-route weight beyond that 0.01 KB.
- Static: `npm run typecheck` rc 0; `LINT_BASE=ffac5161 npm run lint:changed` rc 0 (3 changed files, 0 problems);
  `prettier --check` on the 3 changed code files clean (`docs/` is in `.prettierignore`).
- Merge fit: `git merge-tree --write-tree 9fad3199` is clean (rc 0, 0 conflicts) against `refs/coord/batch18`
  (`587fd104`), origin/Kav1n/test-as177 (`cd1d2ba1`), origin/Kav1n/segctrl-ro (`d6af4722`),
  origin/Kav1n/sync-import-fail (`496eec7e`) and origin/Kav1n/fix-askai-shift (`bc964cd2`). None of them touches a
  file that round 3 changes.

### New tests (check 5)

| Test | d02b198c app code | 9fad3199 | Kind |
| --- | --- | --- | --- |
| 6, timeout falls through to the step 5 skeleton (`:239`) | Fails in 3 projects: URL stays /goal (`:254`) | Passes in 3 projects | Deterministic; real 4 s wait |
| 7, Skip while pending commits at once (`:268`) | Fails in 3 projects: URL stays /goal (`:286`) | Passes in 3 projects | Timing-based (R3-N1) |

Both tests hold the chunk and never release it. Test 6 spends about 4 s of real time per project.

### Commands (round 3)

Load at start: about 22 (07:57 UTC, merge). Every Playwright run started above load 12, so all E2E results are report
only. No heavy.sh run (batch 18 CI holds the queue); the repeat loop is still to do. Playwright: `nice -n 10
dbus-run-session -- npx playwright test … --workers=1`, port 4945 (4946 for the spec chain). Base build = review
branch with the two onboarding app files checked out from `d02b198c`, the only app files that differ. Fix build =
review merge `2feacb1a`, app code = `9fad3199`.

| Command | Result (load at start) |
| --- | --- |
| `git merge origin/Kav1n/fix-onboarding-footer` into the review branch | `2feacb1a`, clean (~22) |
| `npm run build`, d02b198c app code | rc 0 (18.97) |
| New tests 6 and 7, d02b198c: desktop-chromium / iphone-webkit / desktop-webkit | 0/2 each, expected (23.10/25.91/22.95) |
| Throwaway measure, d02b198c: iphone-webkit / desktop-chromium | states and shots recorded (21.20/21.05) |
| `npm run build`, 9fad3199; `check:bundle`; `perf:chunks` | rc 0; PASS 193.21 KB, 6.79 KB; rc 0 (19.66) |
| Throwaway measure, 9fad3199: iphone-webkit / desktop-chromium | states and shots recorded (19.34/15.18) |
| Throwaway behaviour probe, 9fad3199: desktop-chromium | 9/10, C browser back probe bug; rerun 2/2 (15.98, 22.28) |
| Throwaway behaviour probe, 9fad3199: desktop-webkit | 7/10, see Behaviour; reruns C 1/1, F2/F3 2/2 (18.83, 22.28, 23.30) |
| Throwaway pixel diff (`sharp`), 2 viewports × 6 steps | 0 px each |
| `npx vitest run apps/web/src/features/onboarding --maxWorkers=2` | 70/70 tests (18.83) |
| `onboarding-footer.spec.ts`: desktop-chromium / iphone-webkit / desktop-webkit | 8/8 each, new tests 6 and 7 included; chromium first run 7/8 (trace ENOENT from my concurrent run), rerun 8/8 (21.20 rerun; 22.39/22.11) |
| `onboarding-flow.spec.ts`: desktop-chromium / iphone-webkit / desktop-webkit | 15/15; 12 + 3 skipped; 12 + 3 skipped (19.44/23.52/22.55) |
| `onboarding-install.spec.ts`: desktop-chromium / desktop-webkit | 3/3 each (21.98/19.34) |
| `a11y/axe.spec.ts -g onboarding`: desktop-chromium / desktop-webkit | 1/1 / skipped by spec (20.19/19.03) |
| `a11y/keyboard.spec.ts -g onboarding`: desktop-chromium / desktop-webkit | 1/1 each (19.13/19.59) |
| `npm run typecheck`; `LINT_BASE=ffac5161 npm run lint:changed`; `prettier --check` | rc 0; rc 0, 3 files; clean (12.94/17.00/17.13) |
| `git merge-tree --write-tree 9fad3199`, 5 refs | rc 0, 0 conflicts each (git only) |

The iphone-webkit measure runs end "1 failed, 2 passed" on both builds. As in round 2, the failure is the console
guard at teardown: `screenshot({ caret: 'hide' })` injects a style that the CSP refuses. Every state was recorded
first.

### Recommended follow-ups (round 3)

1. Optional: move tests 6 and 7 to `page.clock` so they are exact and do not spend 4 s of real time (R3-N1).
2. Optional: retake the Row 4 shots after the progress animation ends, and give Row 4's 390 shot the same width as
   the other rows (R3-N2).
3. Run the heavy.sh repeat loop on the footer spec and `[ON-2]` across both WebKit projects before merge.

## Round 4 re-check

Reviewer: Antigravity (Orca task `task_3a36cce412f7`), 2026-12-10, from 09:32 UTC. Re-checked
`Kav1n/fix-onboarding-footer` at `82107e46` (fix `371a2ac4`, tests `d077b514`, note `82107e46`) against round 3
`9fad3199`. Round 4 adds `pendingTrigger` (`'next' | 'skip' | null`, `OnboardingPage.tsx:256`). The header Skip shows
the pending state when it started the transition (`skipPending`, `:259`, `:547`); Next and "Use this program" show it
otherwise (`nextPending`, `:258`, `:649`, `:671`), and both are disabled while Skip is pending (`:650`, `:672`).
Tests 6 and 7 move to `page.clock`, and a new test 8 covers the pending Skip. `git diff 371a2ac4 82107e46` touches only
the spec and the author's note, so nothing users see changed after `371a2ac4`.

**Verdict: FAIL — 0 blocking, 1 major, 0 minor, 2 nits.**

The app change is right. R3-N3 is fixed: with the next chunk held, a Skip on Profile or Goal puts the spinner, "Skip —
working" and focus on Skip; Next is disabled with no spinner, and no enabled control moves. Loaded steps differ from
round 3 by 0 pixels at 390 and 1440. Test 8 fails on the round 3 app code in all 3 projects and passes on round 4.
R3-N2 (sheet) is fixed. R3-N1 is not: `page.clock.install()` does not pause time in Playwright 1.65.2, so the
fake clock keeps running in real time. Test 6 then has about 100 ms of real-time margin, and it **failed on the
correct round 4 build** in both WebKit projects (R4-F1). Test 7 passes whether Skip or the timer commits. The fix is
small (`page.clock.pauseAt` after load, verified in 3 projects). The 2 nits are a spinner flash that round 3 also
had and the 24 px growth of the pending Skip box. Every browser run started above load 12, so all E2E results are
report only.

### Findings

#### Major

- R4-F1. Tests 6–8 assume the installed clock is paused; it is not, so test 6 fails on a correct build under load
  and test 7 cannot fail when it should.
  - Playwright 1.65.2 `page.clock.install()` installs fake timers that **keep advancing with real time** until
    `pauseAt()` is called. Throwaway probe (`zz-r4-clock`, deleted), both engines: after `install()`, 1.5 s of real
    time moved `Date.now()` by 1,520 ms, `requestAnimationFrame` ran 95 times and a 50 ms `setTimeout` fired.
  - Test 6 (`e2e/onboarding-footer.spec.ts:239`). The 4 s timer is armed during the Next click (`:250`). Before
    `runFor(3_900)` (`:255`) the clock has already moved by the real time of the click, `toHaveAttribute` (`:251`)
    and `toHaveURL` (`:252`). Once that is more than 100 ms, `runFor(3_900)` crosses 4 s and the URL check at `:256`
    sees /program. Round 4 build, `onboarding-footer.spec.ts`: iphone-webkit (load 20.63) and desktop-webkit
    (25.39) each **1 failed, 8 passed**; test 6 failed at `:256` ("Expected /goal, received …/onboarding/program",
    the step 5 skeleton in the snapshot). Traces: the click starts at 16,350 ms and `runFor` at 16,520 ms
    (iphone-webkit), 19,097 and 19,408 ms (desktop-webkit), so 170–310 ms of real time had passed since the tap.
    desktop-chromium passed 9/9 (its click and checks are faster). Probe `zz-r4-clock2`: adding 300 ms of real
    delay before `runFor(3_900)` ends on /program in both engines.
  - Test 7 (`:274`). The comment at `:284` ("The installed clock only advances when told, so the 4 s fallback timer
    cannot fire") is false. Probe: after Next, 4.5 s of real time and no `runFor` end on /program in both engines.
    Skip runs well inside 4 s, so the test passes, but it would also pass if Skip were a no-op and the timer
    committed, and it no longer checks the elapsed time as round 3 did. It cannot catch the regression it names.
  - Test 8 (`:305`) passes, but its 6 checks at `:324–:329` must finish within 4 s of real time after the Skip tap,
    or the timer commits early and `:327` fails.
  - The author's note says "Test 7 leaves the installed clock paused" (`docs/notes/FIX-ONBOARDING-FOOTER.md:337`).
    That is the same wrong reading I gave in round 3: R3-N1 said "keep the clock paused so the timer cannot fire",
    as if `install()` paused it. My advice was wrong and led here.
  - Fix: keep `install()` before `goto`, and after the step has loaded call
    `await page.clock.pauseAt(Date.now() + 1_000)` (any time ahead of the page clock), then fix the comment at `:284`
    and the author's note line. Verified with a scratch copy of the spec (deleted) that adds `pauseAt` to tests 6–8,
    600 ms of real delay before `runFor(3_900)` in test 6, and a 4.5 s real wait after Next in test 7 that checks
    the URL is still /goal: 3/3 in iphone-webkit, desktop-webkit and desktop-chromium (loads 22.78/24.54/23.40).
  - Why major: a test that fails on a correct build in 2 of 3 projects at today's load will fail CI or the merge
    gate, and test 7 gives false confidence. Users see nothing of it; the app code passes every behaviour probe.

#### Nits

- R4-N2. At the timeout commit the disabled "Use this program" shows its spinner and `aria-busy` for 1–2 frames.
  `goImmediate` sets `pendingTrigger` to `null` (`:398`) while `isTransitionPending` is still true, so `nextPending`
  (`pendingTrigger !== 'skip'`, `:258`) turns true until the transition ends. Frame traces: chromium 4,071–4,086 ms
  (about 15 ms), WebKit 4,205–4,242 ms (about 37 ms), on the Next and Skip paths alike. Round 3 does the same (7 ms
  and 50 ms), so it is not new. No announcement fires, because the button mounts busy. One-line fix:
  `nextPending = isTransitionPending && pendingTrigger === 'next'`.
- R4-N3. While Skip is pending its box grows from 66 to 90 px to fit the spinner, leftwards: its left edge moves 24 px
  (917 → 893 at 1440, 308 → 284 at 390). The right edge, the "Skip" label and every other control stay put, and the
  box is `aria-disabled` while it grows, so it meets Kavin's rule. Reserving the spinner width or placing the spinner
  inside the existing width would remove the shift. Optional.

### Round 3 nits

| Item | Status | Evidence |
| --- | --- | --- |
| R3-N1, tests 6 and 7 timing | Not fixed (R4-F1) | `install()` does not pause the clock; test 6 failed on the fix build in both WebKit projects |
| R3-N2, ON2 sheet Row 3a, Row 4 | Fixed | Row 3a before/after PNGs byte-identical; Row 4 fill at 5/6, same columns as other rows |
| R3-N3, pending Skip shows spinner on Next | Fixed | Probe B, D, F and frame traces: busy and "Skip — working" on Skip, Next disabled, no spinner |

### Behaviour (checks 2–3)

Throwaway probe (`zz-r4-behave`, deleted), round 4 build, desktop-chromium (load 29.26) and desktop-webkit (29.54):
12/12 pass in each, and the 30 recorded snapshots are identical across the two engines. The route for
`ProfileFields-*.js` or `ProgramOnboardingStep-*.js` never answers until released or aborted; timers are counted by
wrapping `setTimeout` and `clearTimeout`.

| Probe | Result (both engines) |
| --- | --- |
| A Skip on Units | Focus commits in the same frame, no busy state seen; the 4 s timer is created and cleared |
| B Skip on Focus, `ProfileFields` held | Skip busy, Next disabled, Back enabled, "Skip — working", focus on Skip; release → /profile |
| C1 second forced Skip while pending | No change, 1 timer; release → /program (not /summary); `skippedProfile`, `skippedGoal` true |
| C2 Enter in Height while pending | No effect; release → /program; 1 timer |
| C3 forced Next while pending | No effect (focus goes to `main`, a forced click on a disabled button); release → /program |
| C4 header Back while pending | /focus; after release + 5 s still /focus, the timer never fired |
| C5 browser back while pending | /focus; after release + 5 s still /focus; 2 timers created, none fired |
| C6 timeout | Program skeleton, both footer buttons disabled, Skip enabled and idle; Skip → /summary, program slot removed |
| C7 abort | Still pending on /profile at 150 ms, then /program with "This step didn't load"; Try again loads Programs |
| D Skip on Goal | Skip busy; release → /program, `skippedGoal` true |
| E Next pending, then header Skip | /program skeleton within 150 ms (`goImmediate`), as in round 3 |
| F Space on Skip, then Space and Enter | Busy; the repeat keys do nothing; focus stays on Skip, then moves to the new h1 |

- Check 2 (no stale or double step). Nothing ever skipped a step, started a second timer or committed after Back.
- Check 3 (commit Skip immediately instead?). Scratch patch, reverted and rebuilt: `skip()` calls `goImmediate(after)`
  instead of `transitionTo(after, 'skip')` (`:500`). Cold Profile → Program, desktop-chromium, 3 runs: the skeleton
  shows for 305–310 ms (92 → 402, 70 → 379, 84 → 392 ms) and the disabled footer jumps from y 307 to 838 (+531 px).
  iphone-webkit 390, 2 runs: 308–325 ms of skeleton (124 → 449, 199 → 507 ms); the footer stays at 724/782. The
  author measured about 315 ms and 294 → 825. With the transition kept (round 4), the same cold Skip shows Skip
  pending for 146–163 ms (90 → 236 ms at 1440, 89 → 252 ms at 390) and then the loaded Program, with no skeleton and
  no jump. Keeping the transition is the better choice under Kavin's rule.
- Observation, not a defect: header Back or browser back during a pending Skip keeps the skip flags already set by
  `skip()` (C4, C5). This has been so since round 3. It is harmless: every path to /summary passes Profile again, and
  Profile's Next clears both flags; all steps stay listed (`stepList.ts`).

### Footer and frame traces (check 6)

Per-frame (rAF) traces of header and footer buttons, round 4 build vs round 3 (`9fad3199` app code), chunk held.

| Path | Round 4 | Round 3 |
| --- | --- | --- |
| Skip on Profile, Program held, 1440 | Skip `aria-disabled`, busy, spinner, box 893–983; Next 457,838 disabled, no spinner; Back 457,13 | Skip idle at 917; Next busy with spinner, "Next — working" |
| Same, 390 | Skip box 284–374, busy; Next 16,782 disabled, no spinner; Back 16,8 | Next busy with spinner |
| Live region and focus | "Skip — working", focus on Skip; on commit focus on h1, "Step 5 of 6: Pick a starter program" | "Next — working", focus on Skip |
| Next on Goal, Program held | Next busy; Skip 917, 66 wide, idle | Same |
| Timeout at about 4.07 s | Skeleton, footer 307 at 1440, both disabled; 838 once loaded, still disabled; R4-N2 flash | Same, flash 7/50 ms |

- No enabled control changes top or left in any frame. The only geometry change is R4-N3, on a disabled button.
- The 1440 timeout skeleton footer at 307 is the round 2 reload-skeleton layout the author lists as an open issue.

### Pixel diff (check 6)

`fullPage` light screenshots of the loaded steps, round 3 vs round 4 app code (throwaway `zz-r4-measure`), compared
pixel by pixel (any channel delta > 0). Each shot was checked to show the loaded step, not a skeleton.

| Viewport | Units | Goal | Profile | Program | Summary |
| --- | --- | --- | --- | --- | --- |
| 390×844 (iphone-webkit) | 0 | 0 | 0 | 0 | 0 |
| 1440×900 (desktop-chromium) | 0 | 0 | 0 | 0 | 0 |

### Kavin's UI rule and screen reader (check 7)

Passes. Copy, step order and tap counts are unchanged. Every tap answers where the user tapped: Skip shows its
spinner within about 90 ms and Next within 60–150 ms. No enabled control moves; Back and Skip stay in the header.
Next is disabled while Skip is pending, so a second action cannot race the first, and Back still works. The cold Skip
avoids the 310 ms skeleton flash an immediate commit would show (check 3).

Screen reader (live-region log, both engines): Skip on Profile announces "Skip — working" from the polite live region
(`Button.tsx:118`), and focus stays on Skip. On commit focus moves to the step 5 h1 and "Step 5 of 6: Pick a starter
program" is announced. Next is `disabled` while Skip is pending and leaves the tab order; Back stays reachable.

### ON2 sheet (check 7)

Read-only, viewed from outside the folder. All 32 `img` references exist and are valid PNGs; `sheet.png` is
1584×12792. The header names round 4 `371a2ac4`. Row 3a and 3b before/after PNGs are byte-identical (no hover tint).
Row 4 shows the fill settled at 5/6 and uses the same columns as the other rows. The new Row 5 (Skip held: before
`9fad3199`, after `371a2ac4`, 390 and 1440) shows the spinner on Next before and on Skip after, with Next grey and
disabled; that matches my traces. Captions match the measures, including "Skip while Next is pending commits at
once" (probe E) and the 310–330 ms immediate-commit skeleton (check 3).

### Bundle, scope, static checks and merge fit (checks 1, 8, 10, 11)

- Scope: `git diff --numstat 9fad3199 82107e46` lists 3 files: `OnboardingPage.tsx` +15/−7, the spec +53/−6, the
  author's note +92. `playwright.config.ts`, `e2e/support`, the console guard and `allowedConsoleErrors` are
  unchanged; no retries or worker caps were raised. Round 3's `toHaveURL` timeouts `10_000` and `3_000` are gone; the
  only added timeout is test 8's `toBeHidden({ timeout: 15_000 })` for "Loading questions", the spec's existing
  pattern. No added line is over 120 characters.
- Bundle: `check:bundle` PASS, 193.20 KB gzip, 6.80 KB headroom (round 3: 193.21 KB). `perf:chunks` rc 0, 275
  entries; the lazy `OnboardingPage` chunk is 7.44 KB gzip.
- Static: `npm run typecheck` rc 0; `LINT_BASE=ffac5161 npm run lint:changed` rc 0 (3 changed files, 0 problems);
  `prettier --check` on the 2 changed code files clean.
- Merge fit: `git merge-tree --write-tree 82107e46` is clean (rc 0, 0 conflicts, no shared files) against
  `refs/coord/batch18` (`587fd104`), origin/Kav1n/test-as177 (`2ed8ae36`), origin/Kav1n/segctrl-ro (`a139e4fd`),
  origin/Kav1n/sync-import-fail (`3a14d96d`) and origin/Kav1n/fix-search-stale (`79b87f5e`).

### Tests before and after (checks 5, 9)

| Test | `9fad3199` app code | `82107e46` | Kind |
| --- | --- | --- | --- |
| 6, timeout falls through (`:239`) | Not run (tests round 3 behaviour) | Pass desktop-chromium; **fail in both WebKit projects** at `:256` | Real-time race (R4-F1) |
| 7, Skip while Next pending (`:274`) | Not run | Pass in 3 projects | Cannot tell Skip from timer (R4-F1) |
| 8, Skip pending on Skip (`:305`) | Fails in 3 projects at `:324` (`aria-busy` null) | Pass in 3 projects | Needs `:324–:329` within 4 s real |

Other suites on the round 4 build pass (see Commands): `onboarding-flow` 15/15 (chromium) and 12 + 3 skipped (each
WebKit project), `onboarding-install` 3/3, axe and keyboard onboarding checks, and Vitest 70/70.

### Commands (round 4)

Load at start: about 20 (09:32 UTC). Every Playwright run started above load 12, so all E2E results are report only.
Playwright: `nice -n 10 dbus-run-session -- npx playwright test … --workers=1 --output=/tmp/<unique>`, port 4971.
Base build = round 4 review merge with `OnboardingPage.tsx` checked out from `9fad3199`, the only app file that
differs. Fix build = review merge `20f42d19`, app code = `82107e46`. Throwaway specs `zz-r4-*` are deleted.

| Command | Result (load at start) |
| --- | --- |
| `git merge origin/Kav1n/fix-onboarding-footer` into the review branch | `20f42d19`, clean |
| `npm run build`, 9fad3199 app code | rc 0 |
| Test 8, 9fad3199: desktop-chromium / iphone-webkit / desktop-webkit | 0/1 each at `:324`, expected (30.98/30.95/27.89) |
| Throwaway measure, 9fad3199: desktop-chromium / iphone-webkit | states, traces and shots recorded (30.50/25.94) |
| `npm run build`, 82107e46 | rc 0 (19.80) |
| Throwaway measure, 82107e46: desktop-chromium / iphone-webkit | 5/5 each; states, traces and shots recorded (21.83/25.01) |
| Throwaway pixel diff, 2 viewports × 5 steps | 0 px each |
| Throwaway behaviour probe, 82107e46: desktop-chromium / desktop-webkit | 12/12 each (29.26/29.54) |
| Throwaway clock probes `zz-r4-clock`, `zz-r4-clock2`: chromium / webkit | Clock runs in real time; `pauseAt` holds it |
| Scratch immediate-commit patch: desktop-chromium 3 runs, iphone-webkit 2 runs | skeleton 305–325 ms; reverted, rebuilt |
| `onboarding-footer.spec.ts`: desktop-chromium / iphone-webkit / desktop-webkit | 9/9; **8/9**; **8/9**, test 6 at `:256` (16.62/20.63/25.39) |
| `onboarding-flow.spec.ts`: desktop-chromium / iphone-webkit / desktop-webkit | 15/15; 12 + 3 skipped; 12 + 3 skipped (24.25/23.87/28.43) |
| `onboarding-install.spec.ts`: desktop-chromium / desktop-webkit | 3/3 each (35.13/31.68) |
| `a11y/axe.spec.ts -g onboarding`: desktop-chromium / desktop-webkit | 1/1 / skipped by spec (35.23/30.86) |
| `a11y/keyboard.spec.ts -g onboarding`: desktop-chromium / desktop-webkit | 1/1 each (32.45/31.11) |
| Scratch spec with `pauseAt` and extra real delays, tests 6–8: 3 projects | 3/3 each (22.78/24.54/23.40) |
| `npx vitest run apps/web/src/features/onboarding --maxWorkers=2` | 70/70 tests (26.86) |
| `check:bundle`; `perf:chunks` | PASS 193.20 KB, 6.80 KB headroom; rc 0 |
| `npm run typecheck`; `LINT_BASE=ffac5161 npm run lint:changed`; `prettier --check` | rc 0; rc 0, 3 files; clean (24.48/28.01) |
| `git merge-tree --write-tree 82107e46`, 5 refs | rc 0, 0 conflicts each (git only) |

The heavy.sh repeat loop was not run. R4-F1 already fails test 6 on single runs, and the test has to change before a
loop says anything useful about it; run the loop after follow-up 1.

### Recommended follow-ups (round 4)

1. Required: in tests 6–8 call `page.clock.pauseAt(...)` once the step has loaded, so the 4 s timer only moves on
   `runFor`; fix the comment at `:284` and the author's note line 337 (R4-F1). Then rerun the footer spec in all 3
   projects and the repeat loop below.
2. Optional: `nextPending = isTransitionPending && pendingTrigger === 'next'` (R4-N2).
3. Optional: reserve the Skip spinner width so the pending box does not grow (R4-N3).
4. Run the heavy.sh repeat loop on the footer spec and `[ON-2]` across both WebKit projects after follow-up 1.

## Round 5 re-check

Reviewer: Antigravity (Orca task `task_51f9270c8520`), 2026-12-10, from 10:20 UTC. Re-checked
`Kav1n/fix-onboarding-footer` at `ab9e8c93` (app fix `c4591a59`, tests `60dd2fe0`, notes `fc5ebb02` and `ab9e8c93`)
against round 4 `82107e46`. The app change is one line: `nextPending = isTransitionPending && pendingTrigger ===
'next'` (`OnboardingPage.tsx:258`). The spec change adds `await page.clock.pauseAt(Date.now() + 1_000)` once the step
has loaded in test 6 (`e2e/onboarding-footer.spec.ts:248`), test 7 (`:286`) and test 8 (`:319`), and rewrites the
test 7 comment (`:285`). Review merge: `1db32edb`; its app code equals `ab9e8c93`.

**Verdict: PASS WITH NITS — 0 blocking, 0 major, 0 minor, 1 nit.**

R4-F1 is fixed. With the clock paused after load, the 4 s timer moves only on `runFor`: extra real delays of 600 ms
(test 6) and 4.5 s (tests 7 and 8) no longer change any result, and a no-op Skip now fails test 7 in all 3 projects,
so the test catches the regression it names. The author's heavy.sh loop ran the footer spec and `[ON-2]` 100 times
across both WebKit projects with 0 failures. R4-N2 is fixed: the timeout commit shows "Use this program" disabled with
no busy state or spinner in any frame, and the pending states on Next, "Use this program" and Skip still appear at
once. R4-N3 stays open as an optional follow-up, as the author proposed. The one nit is a wrong line number in the
author's note. The branch can join the next batch; Kavin still chooses on the ON2 sheet.

### Findings

No blocking, major or minor findings.

#### Nits

- R5-N1. Two small text slips, no code or test impact.
  - The author's note says the test 7 comment was fixed "at `:287`" (`docs/notes/FIX-ONBOARDING-FOOTER.md:412`).
    The comment is at `e2e/onboarding-footer.spec.ts:285`; `:287` is the `nextBtn` declaration.
  - ON2 sheet Row 5 captions say "Spinner shown on header Skip (Next idle)". Next is idle and disabled, as the
    caption paragraph says; "(Next disabled, no spinner)" would match the screen. Optional.

### Round 4 findings

| Item | Status | Evidence |
| --- | --- | --- |
| R4-F1, clock not paused in tests 6–8 | Fixed | `pauseAt` at `:248`, `:286`, `:319`; delay proofs 3/3 in 3 projects; no-op Skip fails test 7 at `:295` in 3 projects; loop 100/100 |
| R4-N2, spinner flash at timeout commit | Fixed | Frame traces at 1440 (chromium) and 390 (webkit): no busy or spinner on "Use this program" at 4,062–4,066 ms |
| R4-N3, pending Skip box grows 24 px leftwards | Open, optional | Unchanged by design: 893,13,90×44 at 1440 and 284,8,90×44 at 390 while pending; follow-up 1 |

### Clock proofs (check 2)

Scratch copy of the round 5 spec (`zz-r5-delay`, tests 6–8 only, `--retries=0`, kept out of the repo) adds 600 ms of
real delay before `runFor(3_900)` in test 6, a 4.5 s real wait after Next in test 7 followed by a check that the URL
is still /goal, and a 4.5 s real wait after the Skip tap in test 8. Result: **3/3 in each project**, desktop-chromium
(load 9.33), iphone-webkit (9.09) and desktop-webkit (8.64). In round 4 the first two of these delays sent the page to
/program.

Mutation: `if (isTransitionPending) return;` at the top of `skip()`, so a Skip during a pending Next does nothing and
only the timer could commit. Built, then restored and rebuilt (`OnboardingPage-DjmxCO2H.js`, same hash as the first
fix build). Test 7 (`-g "clock paused"`) **fails in all 3 projects** at `:295` ("Expected /program, received
…/onboarding/goal"), loads 5.38/5.07/4.47. In round 4 it passed on the same kind of change.

Does the paused clock hide an app timer the tests should see? The timers on these paths are the heading focus
`setTimeout(0)` after a commit (`OnboardingPage.tsx:367`), the 4 s transition timer (`:407`), `withTimeout` in
`boot.ts:172` (boot ends before the pause), `requestAnimationFrame` in `navRestore.ts` and `RadioGroup`, and the toast
dismiss timer. React's scheduler uses `MessageChannel`, which the fake clock does not replace, Dexie runs on promises,
and `announcePolite` (`Toast.tsx:132`) is synchronous. So after `pauseAt` only the focus `setTimeout(0)` and rAF work
wait for the clock. Tests 6–8 assert URL, `aria-busy`, enabled state and the live region, not focus after the commit,
so no assertion depends on a stalled timer; focus after commit is covered by the frame traces below and by
`onboarding-flow`. The test 7 comment at `:285` and the author's note line 337 are now accurate.

### R4-N2 frame traces (check 3)

Scratch measure spec (`zz-r5-measure`), 6/6 at desktop-chromium 1440 (load 11.81) and iphone-webkit 390 (9.40). Traces
and shots are in `.shots/onb-r5-review/fix/` (gitignored).

| Path | Round 5, both engines | Round 4 |
| --- | --- | --- |
| Next on Goal, chunk held, timeout | 4,062–4,066 ms: "Use this program" disabled, no busy, no spinner; 390: skeleton at 4,066, loaded and enabled at 6,159 | busy + spinner 4,071–4,086 (chromium), 4,205–4,242 (webkit) |
| Skip on Profile, chunk held, timeout | Same as above: disabled, no busy, no spinner | Same flash as above |
| Next pending at once | `aria-disabled`, busy, spinner and "Next — working" at 53/55 ms (chromium), 59 ms (webkit) | Same |
| "Use this program" pending at once | busy, spinner and "Use this program — working" at 63 ms (chromium), 56 ms (webkit); summary at 81/72 ms | Same |
| Skip pending | Skip `aria-disabled`, busy, spinner at 60–63 ms; Next disabled, no spinner; "Skip — working" | Same |

The timeout traces have 5 frames where round 4 had 6; the missing one is the flash frame. `startStepTransition` is
called only from `transitionTo`, whose callers are `advance()` (`:465`, `'next'`; Next and "Use this program" both
submit the form) and `skip()` (`:500`, `'skip'`), so every pending state still sets `pendingTrigger` first, as the
author says.

### Repeat loop (check 4)

Author's loop log `p2b-polish/.shots/onb-r5/loop.log` (read only): heavy.sh ticket 249, slot 2, 10:12:36–10:16:19
UTC, load 14.55 → 5.77. **100 passed, 0 failed**: 50 iphone-webkit and 50 desktop-webkit, each of the 10 tests
(`onboarding-flow.spec.ts:186` and footer `:61`, `:90`, `:111`, `:149`, `:168`, `:239`, `:275`, `:307`, `:365`) 10
times. The line numbers match the round 5 spec. It ran on scratch merge `0ce778cf` (`fc5ebb02` + batch18 `587fd104`);
`fc5ebb02` has the same code as `ab9e8c93`. It started above load 12, which for these tests makes a pass stronger, not
weaker: round 4's failures came from real-time slack under load.

### Single specs (check 5)

Fix build = `1db32edb` (app code `ab9e8c93`). Runs that started above load 12 are report only.

| Spec | desktop-chromium | iphone-webkit | desktop-webkit |
| --- | --- | --- | --- |
| `onboarding-footer.spec.ts` | 9/9 (3.84) | 9/9 (6.19) | 9/9 (16.37, report only) |
| `onboarding-flow.spec.ts` | 15/15 (17.23, report only) | 12 + 3 skipped (13.14, report only) | 12 + 3 skipped (13.04, report only) |
| `a11y/axe.spec.ts -g onboarding` | 1/1 (9.66) | — | skipped by spec (8.57) |
| `a11y/keyboard.spec.ts -g onboarding` | 1/1 (8.86) | — | 1/1 (8.57) |

### ON2 sheet (check 7)

Read only, in p2b-polish. 32 `img` sources, none missing; `sheet.png` 1584×12792; header names round 5 `c4591a59`.
The "after" images are unchanged since 09:21, which matches the author's 0 px diff. Spot check on the fix build with
`animations: 'disabled'`, rows 1 (Next held), 3 (program loaded), 4 (timeout) and 5 (Skip held), at 390 (full
iphone-webkit viewport) and 1440 (680×900 crop at 380,0): **0 px on all 8**. The first 1440 shots of rows 1 and 5
differed (26,221 px in Next, 3,889 px in the Skip box, max delta 18); that was the hover tint from the pointer resting
on the clicked button, and retakes with the mouse at 0,0 gave 0 px. Row 5 caption: see R5-N1.

### Bundle, scope, static checks and merge fit (checks 1, 6, 8)

- Scope: `git diff --numstat 82107e46 ab9e8c93` touches `OnboardingPage.tsx` (+1/−1), the spec (+4/−1) and the
  author's note (+93/−2). No change to `playwright.config.ts`, `e2e/support`, `allowedConsoleErrors`, timeouts,
  retries or workers. No added prose line over 120 characters.
- Static: `npm run typecheck` rc 0; `LINT_BASE=ffac5161 npm run lint:changed` rc 0 (3 files); `prettier --check` on
  the 2 code files clean; Vitest onboarding 7 files, 70/70.
- Bundle: `check:bundle` PASS, 193.20 KB gzip, 6.80 KB headroom (unchanged); OnboardingPage lazy chunk 7,436 B gzip;
  `perf:chunks` rc 0, 275 entries.
- Merge fit: `git merge-tree --write-tree ab9e8c93` rc 0, 0 conflicts and no shared files with `refs/coord/batch18`
  (`587fd104`), origin/Kav1n/test-as177 (`2ed8ae36`), segctrl-ro (`a139e4fd`), sync-import-fail (`df09b9cb`),
  fix-askai-shift (`03e041b1`) and fix-search-stale (`92bbf9c8`), the same SHAs the author lists.

### Commands (round 5)

Load at the first command: 2.34 (static checks). Playwright: `nice -n 10 dbus-run-session -- npx playwright test …
--workers=1 --output=/tmp/<unique>`, port 4971. Scratch specs `zz-r5-*` lived outside the repo; nothing was committed
but this note. No heavy.sh run.

| Command | Result (load at start) |
| --- | --- |
| `git merge origin/Kav1n/fix-onboarding-footer` into the review branch | `1db32edb`, clean |
| `git diff --numstat 82107e46 ab9e8c93`; config and support diff | 3 files; none |
| `npm run typecheck`; `LINT_BASE=ffac5161 npm run lint:changed`; `prettier --check` | rc 0; rc 0, 3 files; clean (2.34–2.76) |
| `npx vitest run apps/web/src/features/onboarding --maxWorkers=2` | 70/70 tests |
| `npm run build`, ab9e8c93 | rc 0 (2.39) |
| `check:bundle`; `perf:chunks` | PASS 193.20 KB, 6.80 KB headroom; rc 0, 275 entries |
| `onboarding-footer.spec.ts`: desktop-chromium / iphone-webkit / desktop-webkit | 9/9 each (3.84/6.19/16.37) |
| `onboarding-flow.spec.ts`: desktop-chromium / iphone-webkit / desktop-webkit | 15/15; 12 + 3 skipped; 12 + 3 skipped (17.23/13.14/13.04) |
| `a11y/axe.spec.ts -g onboarding`: desktop-chromium / desktop-webkit | 1/1 / skipped by spec (9.66/8.57) |
| `a11y/keyboard.spec.ts -g onboarding`: desktop-chromium / desktop-webkit | 1/1 each (8.86/8.57) |
| Scratch `zz-r5-delay`, tests 6–8 with extra real delays: 3 projects | 3/3 each (9.33/9.09/8.64) |
| No-op Skip mutation build; test 7 in 3 projects; restore and rebuild | fails at `:295` in each (5.38/5.07/4.47); same chunk hash after restore |
| Scratch `zz-r5-measure`: desktop-chromium 1440 / iphone-webkit 390 | 6/6 each; traces recorded (11.81/9.40) |
| ON2 spot check, 4 rows × 2 viewports, `scratch/cropdiff.cjs` | 0 px each (after hover retake) |
| `git merge-tree --write-tree ab9e8c93`, 6 refs | rc 0, 0 conflicts each (git only) |

### Recommended follow-ups (round 5)

1. Optional: reserve the Skip spinner width so the pending box does not grow 24 px leftwards (R4-N3).
2. Optional: fix `:287` → `:285` in the author's note and "(Next idle)" in the ON2 Row 5 captions (R5-N1).
3. Optional: rerun the heavy.sh loop at low load once batch 19 is assembled, as a final check on the clock fix.
