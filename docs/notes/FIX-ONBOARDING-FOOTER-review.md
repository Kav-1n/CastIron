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
