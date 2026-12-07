# STATUS — resume here

_Last updated: 2026-12-07 05:06 EST by the coordinator (Claude Opus 5.5 Max via Antigravity)._

## Current phase
**Phase 3: B4a (web data layer, `04beb0b` and follow-up `d4db8bc`), U1f (shell follow-ups and the E2E console
guard, `ce06003`), A1x (ARCH/ADR amendments, `04de921`), B3b (Node backups, `8b9da90`), B2b (exercise
`needs`, `4214004`) and B2c (bodyweight substitutes and catalog fixes, `6f60c10`) are merged.
Fixing after review: B4b (sync engine), B5a (food diary), B7a1 (onboarding, targets and wellbeing) and B7a2 (body
metrics). In review: B6a (training) and B4c (entry bundle diet: 191.61 → 165.31 KB gzip). The shared bundle fix (`74d0181`, K29) and its rule clarification
(`5f32c3c`) are on integration; B5a, B6a and B7a1 merged them. The `db-csp` WebKit budget fix (K24, `220c7be`) is on
integration.**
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
  **B3b** (nightly SQLite backups and a backup command for the Node self-host entry; `8b9da90`) and **B2b**
  (exercise `needs` for the plan maker: rack 81, bench 165, pull-up bar 19, dip bars 4, none 655; `4214004`) and
  **B2c** (bodyweight substitutes and catalog fixes: catalog 900 → 903, empty bodyweight preview cells 15 → 7;
  `6f60c10`).
- Model policy (user, 13:32): no ChatGPT (Codex) or GitHub Copilot plans. Workers run on the Antigravity account
  (Gemini and Claude); Claude Code on Claude Pro is the only fallback. Reviewers come from the other model family.
- Running (Orca), with worktree and E2E port:

  | Task | Dispatch | Model | Worktree | E2E_PORT |
  |---|---|---|---|---|
  | B4b fix round (review gemini-carbon `ctx_56e2315a4890`: FIX NEEDED) | `ctx_9235e045944a` (follow-up of `ctx_7662c23c4666`) | claude-opus | `b4b-sync` | 4910 |
  | B5a fix round (review gemini-carbon `ctx_d9cf817b5135`: FIX NEEDED) | `ctx_6fd6eeceb137` (follow-up of `ctx_b2d06ee4f1e3`) | claude-opus | `b5a-food-diary` | 4940 |
  | B6a review (built by gemini-neon `ctx_941427a86dee`) | `ctx_acc5b38f8920` | claude-opus | `b6a-training` | 4985 |
  | B7a1 fix round (review gemini-neon `ctx_55a96b58dc98`: FIX NEEDED) | `ctx_d9e3ef1bbd5d` (follow-up of `ctx_21b4881fd4b0`) | claude-sonnet | `b7a1-onboarding` | 4975 |
  | B7a2 fix round (review gemini-neon `ctx_9f70f7137610`: FIX NEEDED) | `ctx_aab3d4fc9f54` (follow-up of `ctx_64bbafe2abcc`) | claude-sonnet | `b7a2-body` | 4980 |
  | B4c review (built by claude-opus `ctx_3aaf085002f2`) | `ctx_0baa8801bbf2` | gemini-carbon | `b4c-bundle` | 4965 |

- Specs ready, not yet dispatched: B5b-1, B5b-2, B5c, B6b-1, B6b-2, B7b, B7c, B8; Q1–Q4 and L1. F1 briefs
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
  once B4c merges, and B4c's `check:bundle` guard names offenders. Core keeps its `sideEffects` list: `false` would
  drop Zod's jitless setting (B4c).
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
   route search parsers, the approved `Shell.test.tsx` blob `f93b59c`) → review by claude-opus `ctx_acc5b38f8920`
   (E2E_PORT 4985, since 05:05) → merge. **B7a2**: built (HEAD
   `c3339a2`) → review FIX NEEDED (0 blocker, 5 major, 6 minor, 3 nit; `5269000`) → fix round sent at 04:22
   (follow-up dispatch `ctx_aab3d4fc9f54`, E2E_PORT 4980; all 14 issues plus a Zod-free `search.ts`) → re-review by
   `ctx_9f70f7137610` → merge. **B7a1**: built (HEAD `60fa2b1`, 195.45 KB gzip) → review FIX NEEDED (0 blocker, 3
   major, 6 minor, 1 nit; `7f0ebc5`) → fix round sent at 04:24 (follow-up dispatch `ctx_d9e3ef1bbd5d`, E2E_PORT
   4975; all issues plus bundle trims: eager `steps.ts`, a split `lib/install.ts` so `main.tsx` imports only the
   listener, `loadTargetsKit`) → re-review by `ctx_55a96b58dc98` → merge. B7a1 also changed `e2e/shell.spec.ts`, `smoke.spec.ts` and `db-sw.spec.ts`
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
   rule) → quick re-review by the same reviewer (`ctx_56e2315a4890`) → merge. When B4b merges, keep the by-file db
   imports in `app/boot.ts` and `main.tsx` and add its `startSync` changes. **B5a**:
   built (worker_done 03:42, HEAD `3b9c7a4`, 195.63 KB gzip) → review FIX NEEDED (2 blocker, 9 major, 3 minor, 1
   nit; `4cfcc0f`, `docs/notes/B5a-review.md`) → fix round sent at 04:51 (follow-up dispatch `ctx_6fd6eeceb137`,
   E2E_PORT 4940; all 15 issues plus a zod-free `returnTo.ts`, plain route search parsers and a typed `staticData`
   layout seam so B5b-1's `/scan` modal and B5c's `/ask-ai` pane never edit `DiaryPage.tsx`) → re-review by
   `ctx_d9cf817b5135` → merge. Its `Shell.test.tsx`
   edit uses B7a2's exact lines. `e2e/shell.spec.ts:329` fails in WebKit when the test's next `page.goto` cancels
   the boot catalog fetch (WebKit reports it as a page error; `db-sw.spec.ts:57` waits for networkidle for the same
   reason): fixed on integration in `ec06a91` (the reflow test waits for network idle before each navigation).
   - **Bundle:** on their own branches B4b reaches 194.24 KB gzip, B5a 195.63 and B7a2 193.70 (base 191.61), and
     their Today cards, settings and data load lazily as the rule asks. Together the F1 branches will pass 200 KB.
     **B4c** (spec `a9a8d91`; claude-opus `ctx_3aaf085002f2`, child `b4c-bundle` from `6f60c10`): built (done
     04:35, HEAD `4495e36`): zod and the table schemas are out of the initial route (191.61 → 165.31 KB gzip, 12
     initial chunks) and a `check:bundle` guard fails on any zod or table-schema module there → review by
     gemini-carbon `ctx_0baa8801bbf2` (E2E_PORT 4965, since 04:39) → fixes by the author → **merge first**, then
     gate. At merge, decide where `chunk-modules.json` lives and whether to add a root `test:scripts` step. No F1
     branch changes `packages/core/src/schema/`, so there are no defaults to move; B4c merges cleanly into
     integration and conflicts only with B4b, in `app/boot.ts`. B4b's own
     `boot.ts`/`main.tsx` change is small (a `startSync` option and a `sync` idle step after the catalog); when both
     have merged, the idle order is rest timer, settings check, catalog, sync, housekeeping.
4. **B2c merged** (`6f60c10`, 03:15): review PASS `76070d3`, fix round `05b50a9` and `2dd2e67`. Merge gate: lint,
   format, typecheck, 2,216 unit tests (1 skipped), build, check:bundle 191.61 KB gzip, desktop-chromium E2E 40 of
   40; WebKit and audit were skipped because the merged code equals the reviewed CI run except one test line and
   integration's `db-csp` budget. Follow-ups in K31 (`inferDefaults`, the pike push-up's level).
5. Next waves: B8 (after B4b, B6a, B7a1), B7c, B5c (after B5a and U1f; check B5a's seams against B5c.md:35–36
   first), B5b-1 ∥ B5b-2, B6b-1 → B6b-2 (B2b and B2c are merged), B7b. Then Q1–Q4, optional B9, then L1.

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
