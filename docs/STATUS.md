# STATUS — resume here

_Last updated: 2026-12-07 08:47 EST by the coordinator (Claude Opus 5.5 Max via Antigravity)._

## Current phase
**Phase 3: B4a (web data layer, `04beb0b` and follow-up `d4db8bc`), U1f (shell follow-ups and the E2E console
guard, `ce06003`), A1x (ARCH/ADR amendments, `04de921`), B3b (Node backups, `8b9da90`), B2b (exercise
`needs`, `4214004`), B2c (bodyweight substitutes and catalog fixes, `6f60c10`) and B4c (entry bundle diet:
initial route 191.61 → 165.31 KB gzip, `62b9778`; merge gate passed 05:55) are merged. B7a1 (onboarding, targets
and wellbeing; `f47931a`, polish `1c63500`), B7a2 (body metrics, weight trend and progress photos; `6b075ae`),
B5a (food diary; `c1377bc`) and B4b (sync engine, crypto worker and account logic; `a35f56c`) are merged; the merge
gate on `a35f56c` has passed format, typecheck, 166 unit files (3,051 tests, 1 skipped), build and check:bundle
(183.89 KB gzip, 16.11 KB headroom), and its E2E run is in progress. Building: B7c (weekly check-in), B5c (Ask your
AI), B5b-1 (barcode scan) and B5b-2 (food library). Polishing: B5a (B4b's polish is merged, `bebb9a5`). Fixing after
review: B6a (training). Central WebKit E2E fixes (K24: the cancelled catalog fetch, the live-update post count, a
60 s WebKit test budget) are on integration (`2165899`).**
- Research (R1–R7), PRD, ARCHITECTURE v1, ADRs 0001–0008 and the A1x amendment pass (`04de921`) are done.
- Merged into `Kav1n/feat-fitness-nutrition-app`: B0 scaffold, C0 contracts, B1b domain math, D1 design system,
  B1c + C1, B1 core schemas and follow-ups, B1c fixes 1–3, B3 sync server, S2 specs, U1 app shell (`3667dcc`),
  B2 data pipeline (`c30a714`), D2 dark-only lavender theme (`6d13007`), S1 specs (`80b4a6f`), the plan-maker
  specs (`d4ca7ff`, `0781019`, `e8bf3b1`), B1d gym profiles (`729f6b2`), **B4a web data layer (`04beb0b`)** and its
  follow-up round (`d4db8bc`: ESLint layer rules for features and worker tests, 2,135 unit tests). B4a's branch CI
  was green on the merged code (2,105 unit tests, 97 E2E with 2 skipped by design, initial route 191.83 KB gzip of
  200), and **U1f shell follow-ups (`ce06003`)**: optional command keys, the Today notice tier, `useUpdateWaiting`
  and the E2E console and CSP guard on every page a test opens (CI 2,118 unit, 117 E2E + 2 skipped, 191.94 KB gzip),
  **A1x** (ARCH §4.11 size limits and the §20 Changelog, ADR amendments, PRD and design updates; `04de921`),
  **B3b** (nightly SQLite backups and a backup command for the Node self-host entry; `8b9da90`), **B2b**
  (exercise `needs` for the plan maker: rack 81, bench 165, pull-up bar 19, dip bars 4, none 655; `4214004`),
  **B2c** (bodyweight substitutes and catalog fixes: catalog 900 → 903, empty bodyweight preview cells 15 → 7;
  `6f60c10`) and **B4c** (entry bundle diet: Zod and the table schemas out of the initial route, 191.61 → 165.31 KB
  gzip, and a `check:bundle` guard that fails if they come back; `62b9778`, follow-ups `c1e8529`), **B7a1**
  (onboarding, targets editor, wellbeing settings and the install prompt; `f47931a`, polish `1c63500`), **B7a2**
  (body metrics, weight trend and progress photos; `6b075ae`, comment fix `cb8df77`), **B5a** (food diary, Quick
  Add, Multi-Add, water and the Today nutrition card; `c1377bc`) and **B4b** (sync engine, crypto worker and
  account logic; `a35f56c`, polish `bebb9a5`).
- Model policy (user, 13:32): no ChatGPT (Codex) or GitHub Copilot plans. Workers run on the Antigravity account
  (Gemini and Claude); Claude Code on Claude Pro is the only fallback. Reviewers come from the other model family.
- Running (Orca), with worktree and E2E port:

  | Task | Dispatch | Model | Worktree | E2E_PORT |
  |---|---|---|---|---|
  | B6a fix round (review claude-opus `ctx_acc5b38f8920`: FIX NEEDED; told 07:30 to merge integration `cb8df77` before its final CI) | `ctx_4962484036f8` (follow-up of `ctx_941427a86dee`) | gemini-neon | `b6a-training` | 4945 |
  | B7c build (weekly check-in; from `cb8df77`, B7b not merged so deliverable 2 is skipped) | `ctx_0316d8aae544` | claude-sonnet | `b7c-checkin` | 4935 |
  | B5a polish round (merged `c1377bc`; derived-data error states, `isDisabled` buttons, E2E prefixes) | `ctx_fb600f6223a8` (follow-up of `ctx_6fd6eeceb137`) | claude-opus | `b5a-food-diary` | 4940 |
  | B5c build (Ask your AI; from `bebb9a5`) | `ctx_e509363fd6ed` | claude-sonnet | `b5c-ask-ai` | 4920 |
  | B5b-1 build (barcode scan and Open Food Facts; from `bebb9a5`) | `ctx_422639148fa0` | claude-sonnet | `b5b1-scan` | 4900 |
  | B5b-2 build (food library; from `bebb9a5`) | `ctx_8ff2a10992f2` | claude-sonnet | `b5b2-library` | 4905 |

- Specs ready, not yet dispatched: B6b-1, B6b-2, B7b, B8; Q1–Q4 and L1. F1 briefs
  came from the coordinator's `mk_f1.py`; F2 briefs (B5b-1, B5b-2, B5c, B6b-1, B6b-2, B7b, B7c, B8) come from
  `mk_f2.py` (scratch folder).
- Incidents: network outages at about 16:47 and again 18:44–19:11 (DNS failures on the model API host) stopped every
  worker; each time they resumed with a hand-off (last at 19:28). Orca restarted at 16:03 and 16:22 (cron
  recreated). Workers are told to set timers for background commands. Gemini 4 Neon was "temporarily at
  capacity" from about 21:37 to 21:50: B6a resumed with a hand-off, and B2c (no work yet) moved to claude-sonnet.
  At about 22:00, B5a, B6a and B7a1 went over the 200 KB initial-route budget because shared db and ui code was
  moved into the entry chunk (K29); fixed on integration in `74d0181` (entry 191.61 KB gzip). The coordinator
  session crashed and restarted at 23:49 (Antigravity could not start); the workers kept running and nothing was
  lost. With five or six CIs at once, WebKit E2E timed out in `db-csp`, `db-locks`, `db-liveupdate` and `shell`
  (K24): `db-csp` got a budget that covers its own waits (`220c7be`); the rest is machine load (gate under
  Toolchain). Orca was force-stopped at 00:39 and the server restarted at 01:19; every worker exited, and the
  user's monitoring chat resumed all six at 01:20. It happened again (force-stop at 01:28, server restart at
  02:06): the monitoring chat resumed all six at 02:07 and the coordinator recreated its hourly cron. B4c's agent
  did not start at 03:17 and started once the task was resent to the same dispatch (03:19). Orca restarted again at
  about 03:35; at 03:41 every running worker was still live, so none needed resuming.

## Decided so far (details in the ADRs, PRD and `docs/CHECKPOINTS.md`)
- **Product:** Castiron, a free, private, offline-first strength-training + nutrition app.
- **Platforms:** iOS + desktop only. Android is out of scope (user, 2026-12-06).
- **Delivery:** an installable PWA (iOS 18.4+ Home Screen, desktop Chromium/Safari) built with React 19, TypeScript,
  Vite 8 and Tailwind 4 (ADR-0001, ADR-0002).
- **Look:** dark-only with a lavender accent (user, 2026-12-06). Increased contrast and forced colours stay; there is
  no theme setting.
- **Data:** local-first Dexie with per-field HLC merge and a seq-cursor/CAS sync protocol (ADR-0003, ADR-0007).
- **Server:** Hono on one free Cloudflare Worker + D1; Node + SQLite for self-hosting (ADR-0004).
- **Accounts and encryption:** username + passphrase, client-side Argon2id, E2E AES-GCM on by default, recovery kit
  (ADR-0005 and its A1x amendment). "Sign out and remove data" deletes the database and every
  registered `castiron.*` device key.
- **Data sources:** bundled USDA FDC (CC0), UPC shards from USDA Branded, live Open Food Facts lookups with consent,
  client-direct (CORS verified 2026-12-06), free-exercise-db metadata (ADR-0006).
- **Plan maker (user, 2026-12-06):** up to 5 gym profiles (presets plus an equipment checklist); templates substitute
  the closest exercise the gym supports; one-tap "Adapt for <gym>"; 5/3/1 and GZCLP need barbell, rack and bench.
- **Ask your AI (user, 2026-12-06, option 1 only):** the user shares a meal photo with their own ChatGPT, Claude or
  Gemini and pastes the reply back; foods and grams become editable "AI estimate" lines; calories and macros come from
  Castiron's database. No server, keys or OAuth. Connectors and "Sign in with ChatGPT" were declined.
- **Custom macro split:** protein in g/kg (0.8–4) plus fat % of energy (20–80), carbs are the remainder
  (science.md §4); `customSplitMinimumKcal` tells the UI the lowest energy a split supports.
- **CSP:** `script-src 'self' 'wasm-unsafe-eval'; style-src 'self'`. Zod runs `jitless` (set once in
  `core/schema/zod.ts`, the only module allowed to import `zod`; ESLint enforces it in core and apps).
- **Web layers (ARCH §2.1):** features import db and sync only through `@/db` and `@/sync`; ESLint enforces the layer
  rules (tightened for `features/**` and worker tests by the B4a follow-up round).
- **Bundle (K29):** `apps/web` declares `sideEffects` (CSS only); `main.tsx` and `app/boot.ts` import db modules by
  file; a feature's `index.ts` imports nothing from `@/db`, and ui components are imported by file
  (`_feature-common.md`). Eager feature code (`index.ts`, route definitions and their `validateSearch`, commands,
  Today card and settings entries), and any module whose exports it uses, imports no values from
  `@castiron/core/schema` or `zod`: the schema barrel loads Zod and every table schema. Search params use plain
  parsers (B5a's `parseDiarySearch` is the model); constants come from the Zod-free `@castiron/core/schema/base`
  (B4c, merged), and `check:bundle` fails on any Zod or table-schema module in the initial route. Core keeps its
  `sideEffects` list: `false` would drop Zod's jitless setting (B4c).
- **Search params (B6a review, issue 4):** TanStack Router merges a route's validated search over the raw URL
  search, so a key the parser leaves out keeps its raw value. Parsers return every key the route owns (`undefined`
  when invalid), accept numbers and booleans for string params, and pages read the parsed value, never a cast of
  `useSearch({ strict: false })` (`apps/web/src/app/README.md`, `_feature-common.md` §5, ARCHITECTURE §3.3).
- **Toolchain:** Node 26.14.0 LTS user-local. Every PowerShell session runs `. .\scripts\env.ps1`. `npm run ci` is the
  merge gate; run lint right after every merge, before committing it. WebKit-only timeouts in specs a task doesn't
  touch (K24): the worker reruns those files once alone with `--workers=1` and reports any that still time out; the
  coordinator reruns WebKit on the merged code before committing the merge.
- **Estimate given to the user (11:42):** about 30–40 h of agent work, ready to deploy around Tue Dec 8; the three
  additions add about 4–6 h.

## In flight
See `docs/TASKS.md` (status column) and the Orca Run in its header.

## Exact next steps
1. Wait for `worker_done` messages and subagent reports (never poll). Hourly progress update to the user at :42.
2. **F1 wave** (from the U1f merge): **B6a**: built (worker_done 05:01, HEAD `b0b763e`, 195.86 KB gzip, zod-free
   route search parsers, the approved `Shell.test.tsx` blob `f93b59c`) → review FIX NEEDED (2 blocker, 2 major, 6
   minor, 2 nit; `b9b6f0d`, `docs/notes/B6a-review.md`: the iPhone number pad and desktop ✓ lose or duplicate sets,
   suggested rows are matched by position, the pages don't read the search parsers' output; merged with B4c it is
   175.81 KB gzip with no Zod or table modules in the initial route) → fix round sent at 06:16 (follow-up dispatch
   `ctx_4962484036f8`, E2E_PORT 4945, brief `b6a-fix-round.txt`) → told at 07:30 to merge integration (`cb8df77`)
   before its final CI → re-review by `ctx_acc5b38f8920` → merge. **B7a2**: built (HEAD
   `c3339a2`) → review FIX NEEDED (0 blocker, 5 major, 6 minor, 3 nit; `5269000`) → fix round done 05:54
   (`ctx_aab3d4fc9f54`, HEAD `6913204`: all 15 items, integration merged through `c1e8529`, `npm run ci` exit 0,
   169.67 KB gzip) → re-review 1 PASS (gemini-neon `ctx_f0deb01a1915`, `8dfefdc`: 0 blocker, 0 major, 3 minor, 1
   nit) → polish round done 07:16 (`ctx_32edbfab16c4`, `44fed85`: the metric sheet is visible from its first frame,
   Undated for a corrupt photo day, the story-to-test table, chart screenshots wait for the canvas; diff checked by
   the coordinator) → **merged as `6b075ae`** (07:24; `vitest.config.ts` keeps every coverage threshold,
   `Shell.test.tsx` keeps integration's blob `ee6454d`; a stray TAB in a test comment fixed in `cb8df77`) → merge
   gate on `cb8df77`: lint, format, typecheck, 128 unit files with 2,526 tests passed (1 skipped), build,
   check:bundle 176.03 KB gzip PASS, E2E 354 passed and 18 skipped with no failure or rerun, `test:scripts` 8 of
   8, audit exit 0 (07:51; author released). A plumbing simulation of B6a, B4b and B5a on `cb8df77`
   finds conflicts only in `vitest.config.ts` (all three) and `Shell.test.tsx` (B6a and B5a; resolve to `ee6454d`).
   **B7a1**: built (HEAD `60fa2b1`, 195.45 KB gzip) → review FIX NEEDED (0 blocker, 3 major,
   6 minor, 1 nit; `7f0ebc5`) → fix round done 06:08 (`ctx_d9e3ef1bbd5d`, HEAD `0f3d52a`) → re-review 1 PASS
   (gemini-neon `ctx_c9f033bb76bf`, `4d0734a`: 0 blocker, 0 major, 1 minor, 2 nit; 2,375 unit and 211 E2E tests
   passed, 173.40 KB gzip) → **merged as `f47931a`** (06:42) → merge gate passed (07:09: lint, format, typecheck,
   2,375 unit tests, build, 173.40 KB gzip, audit, `test:scripts`; E2E 208 passed with 3 load failures that passed
   alone) → polish round (`ctx_668d2c6e64e5`: required empty numbers flagged, the hidden group label, a test rename)
   checked and merged as `1c63500` (07:12). B7a1 also changed `e2e/shell.spec.ts`, `smoke.spec.ts` and `db-sw.spec.ts`
   (a returning-user seed or `/today`, because first-run users now go from `/` to `/welcome`); `git merge-tree`
   shows no conflict with integration. B5a, B6a and B7a1 merged the bundle fix `74d0181` (told 22:46).
   `Shell.test.tsx`: B5a and B7a2 use the same registry lines and B7a1 adds a returning-user seed; at merge keep the
   registry lines plus B7a1's seed. **Palette axe failure:** once a branch's commands make the palette list overflow,
   `e2e/shell.spec.ts:411` fails on axe `scrollable-region-focusable` (React Aria's Autocomplete field has no combobox
   role, so axe's combobox-popup exemption doesn't apply). Fixed on integration in `ec06a91` (the palette scans
   exempt that rule with a reason, and a new test checks that arrow keys reach and reveal the last command); B5a, B6a
   and B7a1 were told at 03:38 not to change the shell for it.
3. **B4b**: built (worker_done 02:33, HEAD `6b7003a`) → review FIX NEEDED (0 blocker, 5 major, 5 minor, 3 nit;
   `c9e8107`, `docs/notes/B4b-review.md`) → fix round sent to the author at 04:03 (follow-up dispatch `ctx_9235e045944a`,
   E2E_PORT 4910; all 13 issues, fast-check simulation, the bundle split within the features-only-`@/sync` lint
   rule) → fix round done 07:07 (HEAD `0d875cd`: all 13 issues, 2,513 unit tests, 166.75 KB gzip, `sync.spec` repeat-each
   3 with 0 failures) → re-review 1 PASS (`ctx_54c2bd9f33c9`, `8ce9824`: 13 of 13 fixed, 2 nits) → **merged as
   `a35f56c`** (08:25; `vitest.config.ts` adds the sync coverage line, `app/boot.ts` is B4c's plus the sync idle
   step, `main.tsx` passes `startSync` to `boot`) → polish round merged as `bebb9a5` (08:43: a purged-tombstone
   pull test and the current 403 mapping in its note; diff checked by the coordinator; author released).
   **B5a**:
   built (worker_done 03:42, HEAD `3b9c7a4`, 195.63 KB gzip) → review FIX NEEDED (2 blocker, 9 major, 3 minor, 1
   nit; `4cfcc0f`, `docs/notes/B5a-review.md`) → fix round sent at 04:51 (follow-up dispatch `ctx_6fd6eeceb137`,
   E2E_PORT 4940; all 15 issues plus a zod-free `returnTo.ts`, plain route search parsers and a typed `staticData`
   layout seam so B5b-1's `/scan` modal and B5c's `/ask-ai` pane never edit `DiaryPage.tsx`) → fix round done 06:57
   (HEAD `13aac73`: items 1–17, 2,474 unit tests, 174.83 KB gzip) → re-review 1 PASS (`ctx_21015db963b1`,
   `5311dd0`: all 17 items fixed, 1 minor, 1 nit) → **merged as `c1377bc`** (08:19; `vitest.config.ts` keeps every
   threshold, `Shell.test.tsx` keeps `ee6454d`) → polish round (`ctx_fb600f6223a8`: error states for derived data,
   `isDisabled` buttons, E2E story prefixes, a JSDoc fix). Merge gate for both on `a35f56c`: format, typecheck, 166 unit files with 3,051 tests passed (1 skipped), build, check:bundle 183.89 KB gzip PASS (16.11 KB headroom); E2E, `test:scripts` and audit running. At 06:18 B5a got item 17: its pages cast `useSearch({ strict: false })`, so a
   `returnTo` its parser drops still reaches Close (the search-param rule under Decided). Its `Shell.test.tsx`
   edit uses B7a2's exact lines. `e2e/shell.spec.ts:329` fails in WebKit when the test's next `page.goto` cancels
   the boot catalog fetch (WebKit reports it as a page error; `db-sw.spec.ts:57` waits for networkidle for the same
   reason): fixed on integration in `ec06a91` (the reflow test waits for network idle before each navigation).
   - **Bundle:** on their own branches B4b reaches 194.24 KB gzip, B5a 195.63 and B7a2 193.70 (base 191.61), and
     their Today cards, settings and data load lazily as the rule asks. **B4c is merged** (`62b9778`, review PASS
     `981fe49`, follow-ups `c1e8529`: the module report moved out of `dist/`, `test:scripts` joined `npm run ci`):
     integration's initial route is 165.31 KB gzip, so the F1 branches fit together. Its `check:bundle` guard fails
     on any Zod or table-schema module in the initial route; each F1 author merges integration before its final CI
     and fixes what the guard names (told 05:25). B4b resolves the `app/boot.ts` conflict itself: B4c's version
     plus its `startSync` option and a `sync` idle step after the catalog (idle order: rest timer, settings check,
     catalog, sync, housekeeping; ARCHITECTURE §3.2). The coordinator's merge gate for B4c passed on `aab01eb`
     (05:55): lint, format, typecheck, build, check:bundle 165.31 KB, E2E in all projects (121 passed, 2 skipped)
     and audit; vitest ran 103 of 104 files (2,173 passed), and the one file whose worker failed to start under
     load (`db/transfer.test.ts`) passed alone, 58 of 58.
4. **B2c merged** (`6f60c10`, 03:15): review PASS `76070d3`, fix round `05b50a9` and `2dd2e67`. Merge gate: lint,
   format, typecheck, 2,216 unit tests (1 skipped), build, check:bundle 191.61 KB gzip, desktop-chromium E2E 40 of
   40; WebKit and audit were skipped because the merged code equals the reviewed CI run except one test line and
   integration's `db-csp` budget. Follow-ups in K31 (`inferDefaults`, the pike push-up's level).
5. **B7c** dispatched 07:45 (claude-sonnet `ctx_0316d8aae544`, child worktree `b7c-checkin`, E2E_PORT 4935, from
   `cb8df77`, brief `b7c-dispatch.txt`; B7b has not merged, so deliverable 2 moves to whichever merges second; the
   "Weekly check-in" link goes in B7a1's `sections/ScheduleSections.tsx`). F2 nutrition wave dispatched 08:47 from `bebb9a5` (claude-sonnet; base bundle 183.89 KB
   gzip, each branch may add at most 1.5 KB to the initial route; B7c was told the same): B5c `ctx_e509363fd6ed` (`b5c-ask-ai`, E2E_PORT 4920; B5a's seams checked against B5c.md:35–36, no
   stop-and-ask), B5b-1 `ctx_422639148fa0` (`b5b1-scan`, 4900) and B5b-2 `ctx_8ff2a10992f2` (`b5b2-library`, 4905;
   it registers `/food/library/*` from the feature's `index.ts`). Next waves: B8 (after B6a; B4b is merged),
   B6b-1 → B6b-2 (B2b and B2c are merged), B7b. Then Q1–Q4, optional B9, then L1.

## Blockers / needs user (ask only when the work reaches them)
- **Deploy:** needs the user's Cloudflare login, an origin name, and explicit approval (ARCH §15, §19 #14).
- **iPhone HTTPS testing:** mkcert on the LAN vs Tailscale Serve vs a `workers.dev` preview (user decision).
- **Real-iPhone checks** (K4, K5, K19, K30): Open Food Facts from Safari, Argon2id timing, `-apple-system-body` with
  tabular figures, rem container queries with Dynamic Type, the `switch` attribute, VoiceOver, camera focus,
  `OffscreenCanvas` in workers, Web Share with files (also for Ask your AI), dictation punctuation, the dark status bar,
  progress photos saved, compared and deleted in the Home Screen app and still there after a restart.
- **WB-5 support resources and science figures** (K6, K9): verified by the Q3-4 content audit before release.
- **App licence:** the PRD says free and open source, but `package.json` is `UNLICENSED` and there is no LICENSE file.
- **Exercise animations** (asked 20:12, not blocking): our own looping figures per movement type (recommended),
  CC BY-SA drawings for part of the catalog, or keep the muscle map only for now (ADR-0006 §4).
