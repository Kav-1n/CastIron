# Server hand-off attachments

The laptop coordinator kept these files in its private scratch folder. They were copied here at the move to the
cloud server (2026-12-07) so the server coordinator has them. They are coordinator inputs, not product code, and
nothing in the build or tests reads them. The briefs are the text as sent, or as prepared, on the laptop. Adapt
their Windows-only lines before you send one (last section). Context: `docs/notes/server-handoff.md`.

| File | What it is | How to use it |
|---|---|---|
| `b6a-rereview1-brief.txt` | The B6a re-review 1 brief. It went to claude-opus `ctx_a6e1ba93662e` at 09:59, which stopped at the 10:10 Orca restart before writing anything. Only change from the sent text: line 31 points to `b6a-fix-round.txt` here instead of the laptop scratch folder. | Dispatch a Claude-family reviewer (claude-opus-5-5-high) on `Kav1n/b6a-training` with it, after the adaptations below. Recapture the screenshots, because `.shots/` is gitignored and B6a's are only on the laptop. |
| `b6a-fix-round.txt` | The B6a fix-round brief (sent 06:12). It records the coordinator's ruling on each of the 12 review items. | The reviewer reads it (the re-review brief points here). Also use it as the reference for any fix round 2. |
| `f2-polish-merge.txt` | Tells the F2 authors to merge integration, which has the B5a polish (`971576a`), into their branch before their final CI, and how to resolve nutrition conflicts. Written 10:04 and never sent. One sentence was removed here: it said a targeted check passed on `971576a`, but that check was cut off at 10:10. | Append it to each F2 re-dispatch (B5b-1, B5c, B5b-2). |
| `b7c-bundle-note.txt` | The 1.5 KB initial-route rule sent to B7c at 08:47. | Reference. The F2 briefs carry the same rule. |
| `b5b-1-dispatch.txt`, `b5b-2-dispatch.txt`, `b5c-dispatch.txt` | The F2 nutrition dispatch briefs sent at 08:47 (from `bebb9a5`, base bundle 183.89 KB gzip). | Re-dispatch each author (claude-sonnet-5-5-high) with its brief, a resume paragraph (hand-off §3.2) and `f2-polish-merge.txt`. |
| `b7c-dispatch.txt` | The B7c dispatch brief sent at 07:45 (from `cb8df77`; B7b not merged, so deliverable 2 skipped). | Context for B7c's review and any fix round. |
| `mk_f2.py`, `f2-brief-template.txt` | The F2 brief generator and its template. It covers B5b-1, B5b-2, B5c, B6b-1, B6b-2, B7b, B7c and B8. | Copy both files to a scratch folder and run them there, because `mk_f2.py` writes `<id>-dispatch.txt` next to itself and would overwrite the briefs here. Adapt template lines 13 and 15 first (below). Example below. |
| `bundle-attrib.py` | Groups the initial-route JS of a fresh build by source area. It reads `apps/web/dist/index.html` and `apps/web/node_modules/.vite/chunk-modules.json`. Changed here: the root default is now `.` instead of the laptop path. | `npm run build`, then from the repo root run `python3 docs/notes/server-handoff/bundle-attrib.py [repo root] [--depth N] [--top N]`. |
| `resolve-union.py` | Resolves simple conflict hunks as the union of both sides: ours, then theirs, with exact duplicate lines dropped. | For the `vitest.config.ts` coverage-threshold conflicts: `python3 docs/notes/server-handoff/resolve-union.py vitest.config.ts`. Then read the result and run lint before committing the merge. |

## `mk_f2.py` examples
Options: `--base` is the integration hash the worktree starts from. `--merged` lists the dependency merges; only
the ones in the task's `DEPS` are printed. `--running` names the tasks that run at the same time. `--port ID=NNNN`
overrides a task's default port. `--bundle` is the current initial route in KB gzip; the default 191.61 is stale, so
always pass the fresh `check:bundle` number. `--eager` is the per-branch cap, 1.5 KB by default. `--flag` takes
`b7b=merged|open` for B7c and `defines=b4b|b8` for B8.

After B6a merges (replace `<…>` with real values):

```
python3 mk_f2.py --base <integration hash> --bundle <KB> \
  --merged "B4b=a35f56c,B6a=<B6a merge>,B7a1=f47931a,U1f=ce06003,B1d=729f6b2,B2b=4214004,B2c=6f60c10,B5a=c1377bc,B7a2=6b075ae" \
  --running "B8,B6b-1,B7b" --flag defines=b8 B8 B6b-1 B7b
```

B4b did not add the `__APP_VERSION__` defines, so B8 gets `--flag defines=b8`. Also add B4b's follow-ups to B8's
brief (`docs/notes/B4b.md:313-317`). B7b's spec already says what to do if B7c has merged first (`B7b.md:134`).
Default ports: B6b-1 4930, B6b-2 4990, B7b 4970, B7c 4935, B8 4995.

## Adapting a laptop brief for the server
- `. .\scripts\env.ps1; npm ci` becomes
  `export CI=; export NPM_CONFIG_FUND=false; export NPM_CONFIG_AUDIT=false; npm ci` (Node 26.14.0 through nvm).
- `$env:E2E_PORT = 'NNNN'` becomes `export E2E_PORT=NNNN`. Give every worktree that runs Playwright its own port.
- `C:/Users/kav1n/orca/workspaces/fitnessAppAttempt/<worktree>` becomes the server worktree path.
- The load paragraphs say "the machine is heavily loaded … `--maxWorkers=2` … `--workers=2`". Keep them if several
  CIs run at once, because the server has 8 cores and the laptop's 12 already timed out WebKit under six CIs (K24).
  Drop them otherwise.
- Integration hashes: the briefs name the morning's integration commits (`bebb9a5`, `cb8df77`, `971576a`). Integration
  now ends with the hand-off docs commit. `git merge Kav1n/feat-fitness-nutrition-app` brings that commit in too,
  and it changes docs only.
- Lines to change: `b6a-rereview1-brief.txt` lines 3 (worktree path), 5–10 (port and load), 73 and 75 (env and port).
  The four dispatch briefs: steps 1 (`npm ci`) and 3 (`E2E_PORT`) under "Setup, in this order". `f2-brief-template.txt`
  lines 13 and 15.

## Server-era briefs (`server/`)
The server coordinator's briefs, as sent, kept here so reviewers and any later coordinator can read them from the
integration branch: `git show Kav1n/feat-fitness-nutrition-app:docs/notes/server-handoff/server/<file>`. They already
use the server's bash lines, ports and CPU rules.

| File | What it is |
|---|---|
| `review-server-template.txt` | The review brief template. Fill `{ID}`, `{TITLE}`, `{AUTHOR_NOTE}`, `{WTNAME}`, `{HEAD}`, `{BASE}`, `{BASE_NOTE}`, `{PORT}`, `{KNOW}`, `{EAGER}` and `{BUNDLE_NOTE}`. It has the 2026-12-07 22:55 rule: a reviewer skips the full CI when the author's final gate ran on the same app code. |
| `b6a-rereview1-server.txt`, `b6a-fix-round2.txt`, `b6a-rereview2-server.txt`, `b6a-fix-round3.txt` | B6a re-review 1 (claude-opus), fix round 2 (gemini-4-neon) with the coordinator's rulings on its 7 issues, re-review 2 (claude-opus; PASS with 1 minor and 1 nit), then fix round 3 (gemini-4-neon) for those two after the merge, with targeted checks only. |
| `b7c-review-server.txt`, `b7c-fix-round1.txt`, `b7c-rereview1-server.txt` | B7c review (gemini-4-neon), fix round 1 (claude-sonnet) with rulings on its 12 issues, then re-review 1 (gemini-4-neon). |
| `b5c-review-server.txt`, `b5c-fix-round1.txt`, `b5c-rereview1-server.txt`, `b5c-fix-round2.txt`, `b5c-rereview2-server.txt` | B5c review (gemini-4-neon), fix round 1 (claude-sonnet) with rulings on its 7 issues, re-review 1 (gemini-4-neon) with targeted checks only, fix round 2 (claude-sonnet): the last quadratic regexes, a character sweep test, JavaScriptCore timings; then re-review 2 (gemini-4-neon): its own sweep, JavaScriptCore timings and an old-versus-new output diff. |
| `b5b1-review-server.txt`, `b5b1-fix-round1.txt`, `b5b1-rereview1-server.txt` | B5b-1 review (gemini-4-neon), then fix round 1 (claude-sonnet) with rulings on its 12 issues, then re-review 1 (gemini-4-neon, targeted checks; it also judges the two nutrition-off iphone-webkit tests that failed under load). |
| `b5b2-review-server.txt`, `b5b2-fix-round1.txt`, `b5b2-rereview1-server.txt` | B5b-2 review (gemini-4-neon), fix round 1 (claude-sonnet) with rulings on its 8 issues, then re-review 1 (gemini-4-neon); from fix round 1 on, fix rounds and re-reviews skip the full CI (the coordinator's CI on the merged result is the pre-merge gate). |
| `b5b-1-server.txt`, `b5b-2-server.txt`, `b5c-server.txt` | The server re-dispatches of the three F2 nutrition tasks after the laptop restart (resume from each WIP snapshot), sent with the laptop dispatch briefs above. |
| `b8-dispatch.txt`, `b6b-1-dispatch.txt`, `b7b-dispatch.txt` | The three F2 tasks dispatched stacked on B6a's branch at `2fc94e0` (from `mk_f2.py`). |
| `b6b-2-dispatch.txt` | B6b-2, dispatched stacked on B6b-1's branch at its note commit `bbb69cb` while B6b-1's CI and review run (from `mk_f2.py --stacked B6b-1`). |
| `b6b1-review-server.txt` | B6b-1 review (claude-sonnet), run in parallel with B6b-1's final CI on the note commit `bbb69cb`: targeted checks only, the approved out-of-scope files, B6b-2's seams and the `schemeState` merge-unit question. |
| `b6b1-fix-round1.txt`, `b6b2-headsup-b6b1-fix.txt` | B6b-1 fix round 1 (cancel the queued gate, merge integration first, rulings on the review's 12 issues, targeted checks) and the note to B6b-2 on the places it changes. |
| `b7b-merge-d2.txt`, `b7b-review-server.txt` | B7b after its final CI: merge integration and do B7c's deliverable 2 (`useTdee`); its review (gemini-4-neon), started in parallel in its own worktree and fast-forwarded to the final commits. |
| `b7b-review-d2-pushed.txt`, `b7b-fix-round1.txt` | B7b: tells its reviewer that deliverable 2 is pushed (fast-forward, then review it); fix round 1 on the review's 11 findings. |
| `b8-merge-integration.txt`, `b8-reply-bnd-merge.txt`, `b8-review-server.txt`, `b8-reviewer-merge-in.txt`, `b8-reviewer-final-head.txt` | B8: merge integration while its gate waits; merge BND-preload after check:bundle failed at 203.12 KB; its review (claude-sonnet) in parallel, and the two notes to the reviewer about the merges and the final head. |
| `bnd-review-server.txt` | BND-preload review (claude-sonnet): verify the Vite claims, the numbers and the guard. |
| `b6b1-rereview1-server.txt`, `b6b1-fix-round2.txt` | B6b-1 re-review 1 (merge the fix round, the 12 issues, B6b-2's seams) and fix round 2 (the finish guard and an idempotent advance, tests, copy strings). |
| `b6b2-merge-b6b1.txt`, `b6b2-review-server.txt`, `b6b2-reviewer-merge-in.txt` | B6b-2: commit the note and merge B6b-1's fix round 1 while its gate waits; its review (claude-sonnet) in parallel; the note to the reviewer that the merge is in. |
| `b6b2-fix-round1.txt`, `b6b2-b6b1fr2-pushed.txt` | B6b-2 fix round 1 (the readiness prompt on every start path through one hook, the deload banner's fatigue window, no template update after a deload) and the note that B6b-1's fix round 2 is pushed (merge it after the gate, keep both sides in the logger page). |
| `b6b1-rereview2-server.txt` | B6b-1 re-review 2 (merge fix round 2, issues 13–16, the B6b-2 merge seam). |
| `b7b-rereview1-server.txt`, `b7b-fix-round2.txt` | B7b re-review 1 (fast-forward to fix round 1, the 11 issues, an Undo after a later reset, the gap-week copy, DataTable selection) and fix round 2 (an Undo reverts only its own muscle, async row queries, the curve copy). |
| `b8-fix-round1.txt` | B8 fix round 1 (cancel the gate, merge integration, SyncBadge behind a lazy host, the 187.05 KB goal, the pwa tests, the share fallback, the CSV fixes). |
| `p1-polish-brief.txt` | P1-polish: 10 recorded follow-ups in nutrition, check-in, the text parser and the bundle guard. |
| `eli-questions-0222.txt`, `owner-questions-0224.txt` | Kavin's three decisions (licence, deploy, iPhone testing), sent to Elilarasi and then to the coordinator's owner. |
| `k24-shell-brief.txt`, `bnd-preload-brief.txt`, `srv-heavy-queue.txt` | K24-shell (WebKit focus tests), BND-preload (Vite preload lists) and SRV-heavy-queue (the shared heavy-run queue). |
| `p1-review-server.txt` | P1-polish review (claude-sonnet, targeted checks). |
| `b7b-rereview2-server.txt` | B7b re-review 2 (fix round 2: the per-muscle Undo, the table test under load, the gap-week copy). |
| `b6b2-rereview1-server.txt` | B6b-2 re-review 1 (issues 1–8 and the merge of B6b-1's fix round 2). |
| `b8-reply-0246.txt` | B8: load the phone Today badge lazily too, with a reserved box. |
| `b8-rereview1-brief.txt`, `b8-fix-round2.txt`, `b8-rereview2-brief.txt` | B8 re-review 1, fix round 2 (lazy-chunk failures, the Today header shift, the sidebar badge on phones, the licence line on About) and re-review 2. |
| `screenrove-probe.txt`, `nen-screenrove.txt` | The Screenrove MCP probe and the note to the NotEnoughNotes coordinator (Antigravity skips MCP servers on this server; the shared `screenrove.py` script is the way in). |
| `ui-directions-brief.txt`, `ui-lavender-handoff.txt` | UI-directions: three Hevy-based light and dark directions, then the lavender revision of Graphite Grid. |
| `hevy-features-brief.txt` | HEVY-features: the shortlist of Hevy features checked against Castiron's code. |
| `kavin-ui-replies-0252.txt`, `reply-accent.txt`, `reply-fonts.txt`, `reply-assets.txt`, `reply-hevy.txt` | Replies to Kavin's UI decisions (the accent, Figtree, no copied Hevy files, the Hevy-based brief). |
| `reply-hevy-shortlist.txt`, `reply-item5-0310.txt`, `reply-ui-directions.txt`, `reply-lavender-0350.txt`, `reply-hevy-estimate-0350.txt` | Replies to Kavin: the Hevy shortlist, the licence, deploy and iPhone answers, the three directions, the lavender shots with hours, and the estimate for the Hevy picks. |
| `hv1-brief.txt`, `hv2-brief.txt`, `hv2-review-server.txt` | HV-1 (repeat a workout, edit times), HV-2 (rest control, routine estimate) and the HV-2 review. |
| `ui-glyphs-brief.txt`, `ui-theme-handoff.txt` | UI-glyphs (movement-pattern glyphs) and UI-theme phase A (the theme mechanism, Figtree, the graphite-lavender tokens). |
| `b8-fix-round3.txt`, `b8-rereview3-brief.txt` | B8 fix round 3 and re-review 3. |
| `hv1-review-server.txt`, `hv1-fix1-brief.txt`, `hv1-rereview1-brief.txt` | HV-1 review, fix round 1 and re-review 1. |
| `ui-glyphs-opus-takeover.txt`, `ui-glyphs-review-brief-final.txt`, `glyphs-redraw-kavin.txt`, `glyphs-review-redraw-note.txt` | UI-glyphs: the Opus takeover, the Neon review, Kavin's outline redraw and the note to the reviewer. |
| `uitheme-review-brief.txt`, `uitheme-fixups-brief.txt`, `uitheme-phaseb-brief.txt`, `uitheme-rereview1-brief.txt`, `uitheme-r1r2-to-phaseb.txt` | UI-theme: the phase A review, the fix-ups, phase B, re-review 1, and its R1 and R2 sent to phase B. |
| `ui-muscles-brief.txt` | UI-muscles: the react-native-body-highlighter muscle map. |
| `ch1-brief.txt`, `q2-brief.txt`, `p2a-polish-brief.txt`, `p2b-polish-brief.txt`, `p2b-skip-n1.txt`, `p2a-review-brief.txt` | CH-1, Q2, P2a and P2b, the note that took N1 off P2b, and the P2a review. |
| `relay-glyph-sheets-0535.txt`, `owner-glyph-sheets-0532.txt`, `reply-glyphs-redraw-0548.txt`, `reply-muscles-0548.txt` | The glyph sheets sent to Kavin, and the replies on the redraw and the muscle map. |
| `reply-charts-0425.txt`, `reply-charts-picked-0430.txt`, `reply-glyphs-opus-0418.txt`, `reply-lightdark-0415.txt`, `reply-ui-models-0415.txt`, `reply-opus-antigravity-0415.txt`, `reply-ui-theme-q-0432.txt` | Replies to Kavin on the charts, the glyph model, light and dark, the UI models and the UI-theme question. |
