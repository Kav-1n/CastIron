# CLOCK-PARSE review

- Reviewer: Antigravity (Orca task `task_99c8edd0a70b`), 2026-12-10 from 10:57 UTC.
- Under review: `Kav1n/clock-parse` at bfe62f82 (code 7bd6b363, E2E 94d42f61, note bfe62f82), base 869f8e0c.
- Worktree: `ui-refresh-a`, port 4971, review branch `Kav1n/clock-parse-review`.
- Evidence: `.shots/clock-parse-review/` (not committed; kept in the worktree).

**Verdict: FAIL — 0 blocking, 1 major, 0 minor, 2 nits.**

## Summary

The shared parser itself is correct. Over 2,413,404 generated inputs it has zero regressions against both old parsers,
both wrappers match it exactly, every minute of the day round-trips in en-US and en-GB (Node ICU, Chromium and WebKit
strings), all four mutations are caught by the unit tests, static checks pass, the initial bundle grows by 0.00 KB and
the branch merges cleanly with batches 18 and 19.

It fails on one user-facing gap: the diary section **Starts at** field keeps `maxLength={5}`, so most of the 12-hour
forms that the brief and the author's note say it now accepts are cut to five characters by the browser. "1:30 p.m."
saves **01:30** without any error, twelve hours off. Only short forms ("7pm", "7 pm", "12am", "730pm") work there. The
fix is one attribute plus one E2E case, but it changes a file outside the brief's scope list, so it needs a fix round.

## Findings

### M1 (major): "Starts at" truncates 12-hour input and silently saves the wrong time

- `apps/web/src/features/nutrition/settings/DiarySettingsSection.tsx:97` sets `maxLength={5}` on the Starts at input.
  Browsers cut typed and pasted text to 5 characters before `parseClock` sees it.
- The brief requires "1:30 p.m." → 13:30 in this field, and `docs/notes/CLOCK-PARSE.md:12-15` claims it works there.
- Probe on the branch build (bfe62f82), Lunch section, identical in desktop-chromium and iphone-webkit:

  ```text
  initial: 11:00 maxlength=5
  after fill: "1:30 "
  after blur: 01:30 (want 13:30) invalid=null
  after reload: 01:30
  add-food section after: breakfast (want breakfast)
  ```

  No error is shown. The saved start decides which section new entries default to (`nutrition/data.ts:188`
  `sectionAt`), so a 13:30 lunch start becomes 01:30 and reorders the day.
- The same truncation turns "7:30 pm" into 07:30, "10:30 pm" into 10:30 and "1130 pm" into 11:30 (all 12 h off, no
  error). "12 p.m." becomes "12 p." and "1:30pm" becomes "1:30p"; both show the error. Forms of 5 characters or fewer
  work: Snacks "7 pm" → 19:00 saved after reload, add-food section moves from dinner to snacks (both projects).
- The truncation existed at 869f8e0c (base probe: "1:30 p.m." → 01:30 there too), but this branch is what advertises
  12-hour input for the field.
- The entry **Time** field (`apps/web/src/features/nutrition/diary/EntryEditSheet.tsx:89`) has no maxLength; the probe
  confirms "1:30 p.m." → 13:30 there in both projects.
- Fix: raise the limit to at least 10 ("12:30 p.m."), for example 12, and add an E2E case that types "1:30 p.m." into
  Starts at and checks 13:30 after reload.

### Nit 1: valid-case count in the author's note

`docs/notes/CLOCK-PARSE.md:49` says the suite covers 40 valid cases; `lib/clock.test.ts` has 39 valid + 41 invalid +
1 format test. The "81 tests" total in the note is right.

### Nit 2: redundant length guards

`apps/web/src/lib/clock.ts:33` (`body.length >= 3`) and `:61` (`trimmed.length >= 3`) can never change the result,
because `BARE_3_OR_4` already needs at least 3 digits. Harmless; drop them if the file is touched again.

## Scope

`git diff --stat 869f8e0c..bfe62f82`: 7 files, all inside the brief's list. `lib/clock.ts` (+68, new),
`lib/clock.test.ts` (+109, new), `lib/index.ts` (+1, `export * from './clock';`), `nutrition/clock.ts` (now a thin
wrapper), `training/history/workoutTimes.ts` (`parseClockTime` now wraps `parseClock`/`formatClock`),
`e2e/nutrition-edit.spec.ts` (+25), `docs/notes/CLOCK-PARSE.md` (+107). No copy, label or layout change; the lockfile
is unchanged.

## Corpus

A scratch Vitest file (kept outside the repo) copied both old parsers verbatim and compared them with the new code on
402,234 base strings × 6 suffixes (none, "am", "pm", " AM", " p.m.", U+202F "PM") = **2,413,404 inputs**.

| Check | Result |
| --- | --- |
| Inputs accepted by an old parser but rejected or changed by the new one | **0** |
| Nutrition wrapper vs `lib/parseClock` mismatches | 0 |
| Training wrapper `normalized` vs `formatClock` mismatches | 0 |
| Old nutrition vs old training disagreements (baseline) | 0 |
| Newly accepted by nutrition | 32,955 |
| Newly accepted by training | 51,675 |

| Newly accepted pattern (nutrition) | Count |
| --- | --- |
| hour only `d` / `dd` + suffix | 675 + 600 |
| bare `ddd` / `dddd` + suffix | 16,200 + 10,800 |
| `d:dd`, `d.dd`, `dd:dd`, `dd.dd` + " p.m." (old parser already took am/pm, AM, U+202F PM) | 1,620 + 1,620 + 720 + 720 |

Training gains the same patterns plus every separated form with every suffix. Every new acceptance has hour 1–12 and
minutes 00–59; leading zeros are allowed ("01pm", "0100am"); 12 am → 00, 12 pm → 12. Files: `corpus.json`.

## Accept and reject lists

Every accept and reject case in the brief behaves as specified (`lists.txt`). Extra accepts checked: U+202F, NBSP and
tab before the suffix, "7 Pm", "7 pM". Extra rejects checked: "7x", "x7:30", "7:30 pmx", "7:30 am pm", "7 p m",
"7 pm7", "7:30h".

## Round trips

`parseClock(text)` then `formatClock` against the minute that produced the text, for all 1,440 minutes
(`Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' })`):

| Source | en-US | en-GB | Samples |
| --- | --- | --- | --- |
| Node 26.14.0, ICU 78.3 | 1440/1440 | 1440/1440 | "12:00 AM", "1:01 PM"; "0:00", "13:01" |
| desktop-chromium | 1440/1440 | 1440/1440 | same; separator U+0020 |
| iphone-webkit | 1440/1440 | 1440/1440 | same; separator U+0020 |

File: `roundtrip.txt`; browser strings in `browser-intl-*.json`.

## Logic

- `SUFFIX = /^(.*?)\s*([ap])\.?m\.?$/i` (`lib/clock.ts:18`): the lazy body leaves all whitespace to `\s*`. The body is
  tried as separated, then 3–4 bare digits, then hour only; with a suffix the hour must be 1–12 and minutes ≤ 59
  (`:51`), and the meridiem mapping is at `:53`.
- `\s` also accepts tab and newline; harmless in single-line inputs.
- `lib/clock.ts` imports nothing, so the barrel has no cycle; `Clock`, `parseClock` and `formatClock` do not clash with
  other `@/lib` exports. No other clock-text parser exists in `@/lib` (`dates.ts formatTimeOfDay` formats; core's
  `TIME_OF_DAY_RE` validates the schema).

## Training callers

`parseClockTime` is used at `workoutTimes.ts:139`, `:212`, `:223` and `:373`. `WorkoutTimesDialog.tsx` feeds it only
from `type="time"` inputs (`:251-253`, `:268-270`, `:302-304`), whose values are always `HH:MM`; initial values come
from `formatLocalTimeInput` (`workoutTimes.ts:104`). No import, URL or stored-text caller exists. Training behaviour is
unchanged; a browser without `type=time` would now accept 12-hour text and convert it correctly.

## Unit tests and mutations

8 files: lib clock, nutrition clock, hv1-unit, widgets, EntryEditSheet, WorkoutTimesDialog.clock, hv1-integration,
hv1-dst. The source was restored with `git checkout` after each mutation.

| Run | Result |
| --- | --- |
| base (unmutated) | 144/144 pass (`lib/clock.test.ts` 81, nutrition 5, hv1-unit 13, …) |
| (a) drop `\s*` from SUFFIX | 20 fail: lib 18, nutrition Q3-2-11, EntryEditSheet 12-hour case |
| (b) drop `rawHours < 1` | 6 fail: lib 5 ("0:30 am", "0 am", "00 am", …), nutrition 1 |
| (c) 12 am → 12 | 5 fail: lib 4, nutrition 1 |
| (d) dots required | 22 fail: lib 20, nutrition 1, EntryEditSheet 1 |

Training tests never fail under any mutation, as expected (they only see `HH:MM`). Logs: `mut/`.

## Fail-before and pass-after

New E2E case `e2e/nutrition-edit.spec.ts:136` types "7 pm" into entry Time, expects 19:00 on blur (`:152`), saves and
checks the Timeline entry against `/19:00|7:00\s?PM/i` (the seeded time differs, so it checks the saved value).

| Build | desktop-chromium | iphone-webkit |
| --- | --- | --- |
| base 869f8e0c | fails at `:152` (Expected "19:00", Received "7 pm") | fails |
| branch bfe62f82 | passes | passes |

## Single specs on the branch build

| Spec | desktop-chromium | iphone-webkit |
| --- | --- | --- |
| `e2e/nutrition-edit.spec.ts` | 5 passed | 3 passed, 2 skipped (the 390×844 group is desktop-only) |
| `e2e/training-repeat-times.spec.ts` | 4 passed | 4 passed |
| scratch probe (deleted) | 4 passed, 1 failed (M1 Lunch) | 2 passed, 3 failed (see note) |

Probe note: on iphone-webkit the three Starts at tests also tripped the repo's CSP guard ("Refused to apply a
stylesheet …") because the probe called `page.screenshot`, which injects a style tag that WebKit's CSP refuses. This
is a probe artefact, not an app issue: the probe wrote its text results before the screenshot, the Starts at values
match Chromium exactly, and the repo's own specs passed on WebKit with the guard on.

## Static checks

prettier on the 7 files: clean. `npm run typecheck`: rc 0. `LINT_BASE=869f8e0c npm run lint:changed`: rc 0 (6 files).

## Bundle

| Build | Initial gzip (`check:bundle`) | Headroom |
| --- | --- | --- |
| base 869f8e0c | 193.21 KB | 6.79 KB |
| branch bfe62f82 | 193.21 KB | 6.79 KB |

Delta **0.00 KB** initial, same initial chunk list. The parsers used to sit in lazy `micros-*.js` and
`WorkoutLoggerPage-*.js`; the branch adds one lazy chunk `clock-*.js` (763 B raw, 424 B gzip).

## Merge fit

`git merge-tree --write-tree` of bfe62f82 against `refs/coord/batch18` 587fd104, `refs/coord/batch19` 225e1b91,
`Kav1n/catalog-notice` 09fa6eee and `Kav1n/perf-k96c` 587fd104: rc 0 each, no conflicts, no shared files. The author
checked catalog-notice at 92bbf9c8; it is now 09fa6eee and still merges cleanly.

## Commands (load = 1-minute load average at start)

| Command | Load | Result |
| --- | --- | --- |
| `npx prettier --check` (7 files), `npm run typecheck`, `npm run lint:changed` | 24.00–25.77 | clean, rc 0, rc 0 |
| scratch corpus Vitest (`--maxWorkers=1`) | not recorded | 2,413,404 inputs, 0 regressions |
| unit files base / mut a / b / c / d (`--maxWorkers=2`) | 28.43 / 25.40 / 26.24 / 27.71 / 25.60 | see mutations table |
| `npm run build` base (869f8e0c app src) + `check:bundle` | 27.10 | rc 0, 193.21 KB |
| nutrition-edit `-g '7 pm'` base, desktop-chromium | 19.08 | 1 failed (expected) |
| nutrition-edit `-g '7 pm'` base, iphone-webkit | 24.60 | 1 failed (expected) |
| probe Starts at base, desktop-chromium | 29.30 | Snacks rejected, Lunch 01:30, 13pm error |
| `npm run build` branch + `check:bundle` + `perf:chunks` | 30.95 | rc 0, 193.21 KB |
| probe branch, desktop-chromium | 24.71 | 4 passed, 1 failed (M1) |
| probe branch, iphone-webkit | 18.33 | 2 passed, 3 failed (M1 + CSP artefact) |
| nutrition-edit branch, desktop-chromium | 26.69 | 5 passed |
| nutrition-edit branch, iphone-webkit | 42.79 | 3 passed, 2 skipped |
| training-repeat-times branch, desktop-chromium | 79.10 | 4 passed |
| training-repeat-times branch, iphone-webkit | 43.51 | 4 passed |
| scratch round-trip Vitest with browser strings | 38.48 | 6 × 1440/1440 |
| `git merge-tree --write-tree` × 4 | n/a | rc 0, clean |

All Playwright runs used `--workers=1`, `nice -n 10` and `dbus-run-session`, against one production build per commit.
A full CI held the server load at 25–80 for most of the review; runs started after a wait of at most 3 minutes for
load under 20. No heavy.sh run.

## Follow-ups

1. Fix round for M1: raise the Starts at `maxLength` to at least 10 and add an E2E case for "1:30 p.m." → 13:30 after
   reload; then this branch can join batch 20.
2. Correct the valid-case count in `docs/notes/CLOCK-PARSE.md:49` (39, not 40).
3. Optional: drop the redundant guards at `lib/clock.ts:33` and `:61`.
