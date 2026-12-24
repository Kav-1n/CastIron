# TODAY-LOST-CLICK review (task_213ee78cbc70)

Reviewed `00e2150a..6e66cb66` with `docs/notes/TODAY-LOST-CLICK.md` as claims. No app code changed.

## Verdict: READY TO MERGE (whole line into `31fc9331`)

No blocker and no major fault introduced by this change. **The lost tap on Today is only partly fixed** (M1): that
needs its own task. `31fc9331` is an ancestor of `6e66cb66`, so the merge is a fast-forward;
`git merge-tree --write-tree 31fc9331 6e66cb66` gives the tip's own tree (`8b00ff36…`), no conflicts.

## Findings

### M1 (follow-up, existed before): the card still changes height on every load, and that move can still lose a tap

`NutritionCard.tsx:52-56` keeps the fixed 192/196 px placeholder until the targets are read. The note calls late
targets a case that changes the height "once". In fact every load starts with that placeholder, so every load can move.

Forced on this tip (targets read held, mouse down on Start, release), on the three projects:

| Scene, 100% text | Move of "Today's workout" | Press |
|---|---|---|
| Targets set, nothing logged | +135 to +168 px | lost |
| Targets set, one food logged | +102 to +106 px | lost |
| No targets, nothing logged | −52 px desktop, −19 px phone | lost on desktop, survived on phone |
| No targets, one food logged | −19 px desktop, −15 px phone | survived (move smaller than the button) |

Holding `checkIns` or `settings` gives moves up to +356 px (they also hold back other cards).

Unforced, per-frame on desktop Chromium: the card changed from the placeholder to its real height 11 to 128 ms after
"Today's workout" was first drawn at normal text (old code: 10 to 240 ms). The size of the move is the same before and
after: −52 to +199 px at normal text, up to +823 px at 390 px width with 200% text.

**Likelihood compared with the fixed case:** higher. The fix only helps while targets are read and totals are not.
In the old code the same single move happened when both had arrived; now it happens when the targets have. So the
window is equal or shorter, but where both arrive together (many of the loads measured) it is unchanged.

### M2 (follow-up, existed before): other cards above Start also move it

Measured with the loaded test profile, old and new alike:

- "Checking in on your intake" notice (201 px at 1440, 309 px at 320) and "Your weekly check-in is ready"
  (143/140 px) arrive after the other cards are drawn. On navigation inside the app they move Start by +218 px (1440) to
  +473 px (320), the largest movers. On a full page load, where a notice slot is partly reserved, the later move from
  them was −6 to +41 px.
- The Water card grows 113 → 124 px (+11) when its total arrives, also on a light profile.

### N1 (minor, new): the loading status is inserted twice

`NutritionCard.tsx:52-56` and `:120-121` are two different nodes with the same "Loading today's nutrition" status.
When the targets arrive, one is removed and the other added. Counted insertions: 3 per load, 2 on `00e2150a`. A screen
reader may announce it twice. Not tried with a real screen reader.

## The six questions

1. **Hidden content while loading:** not reachable. In all four scenes on three projects, the hidden buttons and radios
   were not hit by `elementFromPoint`, could not be focused and were not in the Tab walk; clicking or tapping their
   positions stayed on `/today`. The accessibility snapshot of the region has only the heading, "Open diary" and the
   loading status. The card's visible text was empty, so no "0 kcal" or count without totals is shown. Double status:
   N1. (Tab on the WebKit projects was Alt+Tab.)
2. **`useByDay` read:** no extra render. React commits old = new: 2 on load, 1 per diary write (3 runs each, temporary
   unit probe). Food tap on desktop WebKit, `logRecentFood` p50 / p95 in ms, 4 alternated runs each, one heavy job,
   load 3.6 to 6.2:

   | | `00e2150a` | `6e66cb66` |
   |---|---|---|
   | `--trace=off` p50 | 110, 112, 110, 111 | 111, 113, 113, 104 |
   | `--trace=off` p95 | 134, 139, 133, 135 | 134, 131, 133, 131 |
   | configured trace p50 | 95, 95, 121, 95 | 95, 84, 94, 93 |
   | configured trace p95 | 145, 134, 138, 135 | 138, 128, 135, 141 |

   No slowdown. Both are over the 100 ms budget, as before.
3. M1.
4. M2.
5. **Forced test on `00e2150a`:** fails, 9 of 9 (3 scenes × 3 projects): the card below moves −52 to +124 px and no
   dialog opens. On this tip it passed 27 of 27 (`--repeat-each=3`).
6. **Device name** (`AccountPage.tsx:288`): the new status-card check fails on all 3 projects with the old code ("text
   outside the column") and passes in this gate.

## Gate on `6e66cb66`

| Check | Result |
|---|---|
| `format:check`, `check:case`, `typecheck`, `lint` | pass |
| Unit tests | 359 files, 5280 passed, 3 skipped |
| `test:scripts` | 54 passed |
| `build`, `check:bundle`, `perf:chunks` | pass; initial JS 185.66 KB gzip of 200 |
| `npm audit` | 1 low, 4 moderate; `--audit-level=high` exit 0 |
| Browser suite, 3 projects, `--retries=0`, 16 shards | 2049 passed, 200 skipped, **1 failed** |

The failure is in shard 3, desktop Chromium: `e2e/nutrition-layout.spec.ts:435`, "/food at 390x844 (200% text) stays
under 0.1 CLS with targets on" (skeleton 536 px against a 942 px card). It is a flake that exists on `31fc9331`: with
only `apps/web/src` taken from `31fc9331` it failed 7 of 60 with the same numbers, on the tip 3 of 60 (an earlier 20
runs on `31fc9331` all passed; `00e2150a` failed 1 of 10). It is on `/food`, which this change does not touch. Worth
its own task.

## Not proven

- No real iPhone and no real screen reader.
- How often a person presses Start inside the 11 to 240 ms window; the timings are from this server.
- The frame-by-frame load measurements are desktop Chromium only.
