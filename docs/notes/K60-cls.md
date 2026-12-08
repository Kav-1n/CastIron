# K60-CLS: /food layout shift after K60 (batch 13)

## Outcome

Cause confirmed and fixed. Batch 13 (candidate 9f73821) failed charts:765 (CLS 0.4308), charts:825 (CLS 0.3802)
and nutrition-diary:174 (NU-2, edit sheet never appeared) on desktop-chromium. The two CLS failures come from K60's
PageHeader change. The NU-2 failure did not reproduce and is not caused by the header (see "NU-2" below).

Fix: below a row width of 42rem the inline PageHeader always gives the actions their own row, so the header height
no longer depends on what the actions contain or when they arrive. Branch `Kav1n/k60-cls`, from 9f73821.

## Step 1: measurement (desktop-chromium project, single runs, `--workers=1 --trace=off`)

| Build | charts:765 + :825 | nu2:174 | Load average |
|---|---|---|---|
| batch 12 base e6d27c0 | 2 passed | 1 passed | ~40 |
| candidate 9f73821 | 2 failed, CLS 0.3802 each | 1 passed (did not reproduce) | ~37 |
| candidate + PageHeader.tsx from e6d27c0 | 2 passed | 1 passed | ~34 |

Only PageHeader.tsx differs between the last two rows, so the header is the cause of the two CLS failures.

A probe (kept outside the repo) measured CLS on /food with the same seeds:

| Build | 390x844, seeded week (charts:765) | 390x844, no-cue seed (charts:825) | 1440x900, NU-2 seed |
|---|---|---|---|
| base e6d27c0 | 0.24 | not measured | 0.0325 |
| candidate 9f73821 | 0.4308 | 0.4305 | 0.0301 |
| fix (this branch) | 0.0672 | 0.0692 | 0.0298 to 0.0325 |

### What moves (candidate, 390x844)

- First paint at about 1.45 s: the header is 123 px tall, title and actions on one row.
- At about 1.71 s the "Day complete" completeness pill arrives in the actions box. Title plus actions no longer fit
  in the 358 px row, so the actions box wraps to row 2: it moves from (330, 12) 44x44 to (16, 46) 188x44, the title
  group widens from 306 to 358 px, the header grows to 157 px and the diary body below moves from y 123 to y 157.
  That single shift scores 0.3599.
- A later shift of 0.052 is the entry list itself (present in every build).

In base the same pill arrival instead wrapped the title to two lines (header 123 to 132 px, actions x 330 to 186),
scoring 0.1646. That was under the test's limit; K60's 34 px jump is not.

### Cause in one sentence

K60 sizes the title from its content (`flex-auto`), so when the completeness pill arrives late the title and actions
no longer fit on one row at 390 px, the actions wrap to a second row and the whole diary moves down 34 px.

## Fix

`apps/web/src/ui/PageHeader.tsx` (inline layout only; `stacked-mobile` is unchanged):

- The inline row is a size container (`@container`).
- The actions box gets `max-w-full basis-full @2xl:basis-auto` (Tailwind's `@2xl` container size is 42rem): below a
  42rem row width it always takes a full row of its own; from 42rem it sizes to content beside the title as in K60.

The first version used `@min-[40rem]:basis-auto`. It cost 56 gzip bytes on the initial route (185.44 KB, over the
185.43 KB limit). The built-in `@2xl` name costs 34 bytes (185.41 KB). The 2rem difference changes nothing at the
widths the tests use: a 390 px phone row is about 22rem and a 1440 px desktop row is well over 42rem. Exact sizes
(gzip level 9, same files as `check:bundle`): 9f73821 189,830 bytes; `@min-[40rem]` 189,886; `@2xl` 189,864.
- The title group, the DOM structure (row, then title group and actions box) and the K60 rules are kept.

Why this rule:

- Any rule that depends on the actions' content is unstable when the actions arrive after first paint. A threshold
  on the row width does not depend on the content, so the row count is fixed from first paint.
- `rem` in a container query uses the root font size, so the threshold grows with text size: at 200 % text even a
  wide desktop row counts as narrow and gets the stacked layout. This keeps K60's goal (no crushed titles at 320 px
  with 200 % text).
- React Aria menus and sheets portal to `body`, so the size container does not clip or contain them.

Alternatives rejected:

- Back to `basis-0` for the title: brings back the crushed titles K60 fixed, and still shifted (base CLS 0.24).
- Any content-based basis or `flex-wrap` alone: wraps when the late action arrives (this bug).
- `stacked-mobile` for DiaryPage only: fixes /food but not other late actions (SyncBadge on /account and /more,
  GymSwitcher on /train/programs), which this rule also covers.

### Costs and limits

- At 390 px with 100 % text every inline page with actions now shows its actions on row 2 from first paint, about
  52 px more header: /account, /body, /more, /train/routines, /train/programs and /food. /food ends at 157 px, the
  same final height as K60, but now without the jump.
- An empty actions box still adds the 8 px row gap below 42rem: the Train hub on mobile (its nav is `hidden lg:flex`)
  and MoreHub on desktop at large text (its `lg:hidden` wrapper).
- From 42rem up, a very long title can still push late actions to a second row (K60 behaviour, not seen in tests).

## New checks

- `apps/web/src/ui/PageHeader.test.tsx`: new case "reserves the action row below 42rem whatever the actions contain,
  so late actions keep the height (K60 CLS)". It checks the container class, the box classes, that they stay the
  same after a rerender with an extra "Day complete" button, and that `stacked-mobile` is unaffected.
- `e2e/page-header-stable.spec.ts` (new): at 390x844 and 1440x900 it seeds a food entry for today, samples the
  `main header` height on every animation frame from first paint, waits for the title, the completeness pill and
  the entry, and asserts that only one height was seen. It also checks that the pill and the "More actions for this
  day" button are at least 44 px tall. `e2e/page-header.spec.ts` was not edited.

## Commands and results

All E2E runs single-spec, `--workers=1 --trace=off`, port 4945, against one production build. WebKit under
`nice -n 10`.

| Check | Result |
|---|---|
| `npm run build` | exit 0 |
| PageHeader unit tests (Vitest) | 4 passed |
| page-header-stable, desktop-chromium | 2 passed |
| charts:765 + charts:825, desktop-chromium | 2 passed |
| nutrition-diary:174, desktop-chromium | 1 passed |
| page-header.spec (K60's cases), desktop-chromium | 1 passed |
| page-header.spec, iphone-webkit | 1 passed |
| nutrition-diary:174, iphone-webkit | 1 passed |
| page-header-stable, iphone-webkit | 2 passed |
| `npm run check:bundle` | pass, initial route 185.41 KB gzip (limit 185.38 + 0.05) |
| `npm run typecheck` | exit 0 |
| `LINT_BASE=9f73821… npm run lint:changed` | exit 0 (3 changed files) |
| `npx prettier --check` on the changed files | passed |

All runs in this table are on the final code (e5cbdbc), 20:10 to 20:14 UTC, load average 21 to 34. The first version
(7af384d, 40rem) had already passed the same desktop-chromium runs, the two WebKit runs, typecheck, lint and
prettier; only its bundle was over.

### Break-and-revert

With PageHeader.tsx from 9f73821 put back (tests unchanged), done for 7af384d and again for e5cbdbc:

- Vitest: 1 failed, 3 passed (expected `@container`).
- page-header-stable (1440 passed, 390 failed): "header heights seen from first paint: 123, 157 px".
- charts:765: failed, CLS 0.37804 (first time) and 0.43221 (second time).

With the fix restored and rebuilt, page-header-stable and charts:765 pass again (3 passed).

### K60b compatibility

`git merge --no-commit --no-ff 55affc4` on e5cbdbc: no conflict (only `docs/notes/K60.md` and
`e2e/page-header.spec.ts` change). K60b's page-header.spec on desktop-chromium: 1 passed. That one test covers
the 6 cases at 320 px: /account at 100 % and 200 %, /body, /food, /progress/strength and /progress/volume. Then
`git merge --abort` left the tree clean.

## NU-2 (nutrition-diary:174) is a separate flake

On desktop with the NU-2 seed the header stays 135 px in base and candidate (actions beside the title), so K60 does
not move it. The one large shift there is in the body: the entry section moves from y 593 to y 463 (about 130 px) at
about 1.7 s, the same in base and candidate. The batch failure ("edit sheet never appeared") is most likely a click
that landed during that move. It passed in every local run. Not fixed here.

## Open issues and follow-ups

- Follow-up: find and remove the ~130 px body shift on desktop /food at about 1.7 s (likely the cause of the NU-2
  flake), or make the NU-2 test wait for the list to settle before clicking.
- Optional: hide an empty actions box so it adds no row gap (Train hub mobile, MoreHub at large text).
