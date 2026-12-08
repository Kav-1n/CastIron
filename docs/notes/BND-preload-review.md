VERDICT: PASS

# BND-preload review

Reviewer: independent (task_453b045ffdab). Branch `Kav1n/bnd-review`, HEAD 5535a76, diff `2846a52...HEAD`
(`apps/web/vite.config.ts`, `scripts/check-bundle.ts`, `scripts/check-bundle.test.ts`, note). No blocker, no major.
Three minor findings and three nits.

## CI statement

**Full CI skipped (coordinator ruling 2026-12-07 22:55).** The author's final gate (`heavy.sh npm run ci`, 443 E2E
passed, one known K24 failure `iphone-webkit shell.spec.ts:133`) ran on the same app code as HEAD, so the coordinator's
batch CI on the merged result covers it. Instead I ran, outside the queue:

| Check | Result |
|---|---|
| `npm run lint:changed` | pass |
| `npm run typecheck` | pass |
| `npm run test:scripts` | 17/17 pass |
| `npm run build` | pass (151 precache entries, 2310.21 KiB) |
| `npm run check:bundle` | pass: initial route **178.34 KB** gzip (headroom 21.66 KB), preload lists **0.00 KB** (budget 1.00 KB) |
| desktop-chromium `nutrition-today.spec.ts` | 3/3 |
| desktop-chromium `sync.spec.ts` | 4 pass, 1 skipped by design |
| desktop-chromium `db-sw.spec.ts` | 2/2 |
| iphone-webkit `nutrition-today.spec.ts` (includes "Try again") | 3/3 |

## Issues

1. **minor** — `apps/web/vite.config.ts:141`. The comment says cold-cache 4G navigation "adds at most ~55 ms… cached
   visits add 0 ms". The ~55 ms holds at 40 ms RTT / 9 Mbps, but at 70 ms RTT / 4 Mbps I measured +80 to +102 ms for
   Add food and +168 to +170 ms for /settings from a cold /more (table below); the note's own harsh numbers are
   +107 to +184 ms. The "0 ms cached" part is supported (SW-warm run below). Fix: reword to "about 50 ms at 40 ms RTT,
   100 to 170 ms at 70 ms RTT, once per first visit; zero once the SW precache is warm".
2. **minor** — `apps/web/vite.config.ts` (resolveDependencies) and `scripts/check-bundle.test.ts`. Nothing pins the CSS
   behaviour: when `resolveDependencies` empties a 'js' list, Vite re-appends CSS deps
   (`node_modules/vite/dist/node/chunks/node.js:28508-28517`), so a lazy chunk that imports CSS keeps a
   `__vite__mapDeps([0])` and `m.f=["assets/x.css"]`. The real app already has this: lazy
   `assets/BodyPage-*.js` keeps `m.f=["assets/uPlot-*.css"]`. The brief's "one CSS file" statement is outdated
   (`index-*.css` and `uPlot-*.css` exist now). It is correct (CSS must load before the lazy chunk runs), but a future
   edit that also drops CSS deps would silently cause an FOUC. Fix: one comment line saying CSS deps stay on purpose,
   plus a guard test with a CSS-only `m.f` list (no case exists today).
3. **minor** — first-visit cost: harsh /settings from a cold /more is +170 ms, above the 150 ms bar I applied. It is
   a one-time cost before the SW precache finishes, so I do not make it a fix. The note's /settings metric is
   insensitive (unthrottled 331 ms vs 4G 330 ms: a fixed floor), so only the Add food and /more cases are informative.
   Optional mitigation (estimated, not verified): in `resolveDependencies`, keep 'js' lists for a small allow-list of
   likely first-tap lazy chunks (Add food, Settings). It must stay under the 1 KB guard.
4. **nit** — `scripts/check-bundle.ts:12`. The 1 KB budget comes from the brief. The comment says the expected cost is
   0 B but does not say why 1 KB. Unit tests cover the emptied `[]` list, strip/replace, the unrecognised-format throw,
   a clean pass and an over-budget fail, but not the exact threshold or the `main()` exit path. I ran `main()` against
   the real base build: it prints the per-chunk breakdown, FAIL, exit 1.
5. **nit** — `resolveDependencies` is `@experimental` in `index.d.ts:3052-3078`. A Vite upgrade could change it. The
   guard fails the build if lists come back, and throws on an unrecognised `mapDeps` form, so breakage is loud. Worth
   one sentence in the config comment.
6. **nit** — note follow-up 1 (hosts.tsx split) names no file for the wrapper, and the claim that it is "largely
   neutralized" cannot be checked: B6a and B7b are not on this branch. Marked optional, not urgent.

## Focus items

1. **Vite facts: all confirmed** (installed vite 8.4.1, `node_modules/vite/dist/node/chunks/node.js`).
   - html host `:17623-17633` (`hostType:"html"` at 17630); js host `:28508-28517` (`hostType:"js"` at 28515).
   - `depsArray` logic `:28506`; an emptied list renders as `[]` at `:28526`. The `mapDeps` declaration is emitted only
     if `fileDeps.length>0` (`:28531-28532`).
   - Only CSS deps return a Promise (`:28204`, `:28254`).
   - `handlePreloadError` dispatches a cancelable `vite:preloadError` and rethrows (`:28269-28280`). `scriptRel` is at `:28285`.
   - Polyfill injection `:17552`, polyfill plugin `:34520`, option merge `:35049-35058`.
   - hostType takes only `"html"|"js"` for modulePreload.
   - dist/index.html: HEAD and base both have 42 `<link rel="modulepreload">` tags and 1 module script. The diff is
     hash changes only (7 chunk names). `detectScriptRel` moved into preload-helper and the polyfill left `index-*.js`.
2. **Failure behaviour: fine.** Chromium probe (SW blocked, `page.route` aborting `**/assets/NutritionCard-*.js`):
   HEAD and base both show "Try again", no card, and after unroute plus click the card renders. `vite:preloadError`
   fired 1 time on HEAD and 2 on base. No `vite:preloadError` listener exists in the repo (author's grep; I did not
   redo it). The sync reload path (`retryLoadLater`, lazy `lifecycle.ts` and `account.ts`) is covered by the
   `sync.spec.ts` convergence test.
3. **CSS:** see issue 2. Verified in a scratch Vite project with the same config (lazy module with CSS keeps
   `__vite__mapDeps([0])`; without CSS renders `[]`) and in the real build (BodyPage).
4. **Polyfill and browser targets: fine.** `build.target` is safari18.4, chrome130, firefox130, edge130 (ARCHITECTURE
   line 10, ADR-0001 line 28). caniuse `link-rel-modulepreload`: ios_saf 17, chrome 66, firefox 115, edge 79. Below
   iOS 17 (already below the supported floor) only the hint is lost; `detectScriptRel()` falls back to `rel=preload` and
   modules still load. No functional risk.
5. **Numbers: reproduced.** I built base 2846a52 in `/tmp/bnd-base` (`git archive`). Base: 184.09 KB initial, 5.54 KB
   preload lists (Shell 0.16, catalogStatus 0.12, commands 1.76, index 0.97, routes 1.32, targets 1.22). HEAD: 178.34 KB,
   0.00 KB. Saving 5.76 KB (5,895 B). Per-file values match the note's "chosen" column. The "before" table
   reproduces exactly, hashes included. The task cuts the initial route and adds nothing to it.
6. **First-visit cost: small, one-time.** Method: fresh context, SW blocked, cleared cache, CDP throttling, networkidle,
   click timed with `performance.now()` plus a MutationObserver; 1 warm-up and 5 measured runs, base and HEAD
   interleaved. 4g = 40 ms RTT / 9 Mbps; harsh = 70 ms RTT / 4 Mbps.

   | Case | Base median (ms) | HEAD median (ms) | Delta (ms) |
   |---|---|---|---|
   | Add food from /today, 4g, round 1 | 222 | 267 | +45 |
   | Add food from /today, 4g, round 2 | 211 | 262.5 | +51 |
   | /settings from /today, 4g, round 1 | 379 | 377 | -2 |
   | /settings from /today, 4g, round 2 | 349 | 383 | +34 |
   | Add food from /today, harsh, round 1 | 364 | 466 | +102 |
   | Add food from /today, harsh, round 2 | 350 | 431 | +81 |
   | /settings from /more, harsh, round 1 | 682 | 852 | +170 |
   | /settings from /more, harsh, round 2 | 670 | 839 | +168 |

   The same JS files are fetched in both builds (15 for Add food, 10 for /settings, 34 for /settings from /more). The
   cost is only sequential module hops (about 1 to 2.5 hops × RTT). **SW-warm check** (harsh profile, SW precache warm,
   Add food, 5 runs): base median 141.1 ms, HEAD median 93.2 ms. There is no penalty with a warm precache (run-to-run
   noise exceeds the difference), which supports "cached visits add 0 ms". Judgement: the penalty is one-time, in the
   few seconds before the SW precache finishes (`clientsClaim`/`skipWaiting`), so it does not matter against a 5.76 KB
   gain on every first load. A cheap mitigation exists (issue 3) but I do not require it.
7. **Guard: fine.** `check-bundle.ts` matches Rolldown's real output
   (`const __vite__mapDeps=(i,m=__vite__mapDeps,d=(m.f||(m.f=[...])))=>i.map(i=>d[i]);` plus `__vite__mapDeps([..])`
   calls). Run against the real base build it prints the per-chunk breakdown, FAIL, exit 1. See issue 4 for the gaps.
8. **Scope and quality: fine.** `git diff --stat`: 4 files, +340 lines, all allowed. The config comment explains the
   choice. The note is complete and honest. The B8 `define` overlap is not a finding.

## Checked and fine

- All Vite source citations in the note (item 1) and the 42 `modulepreload` tags in dist/index.html.
- Base and HEAD bundle numbers, per-chunk values and hashes.
- Failure path ("Try again", preloadError count) on HEAD, in a probe and in the E2E.
- Guard against the real base build, plus 17/17 script tests.
- Lint, typecheck, build, check:bundle and the E2E specs listed above.
- Ports 4961 and 4962 are free; all my servers are stopped.

## Unverified

- Real iPhone behaviour (Safari, real network).
- The note's Options b, c2 and c3 numbers (I did not re-measure rejected options).
- The full CI (skipped by ruling; the note records the author's gate).
- The "largely neutralized" claim for follow-up 1 (B6a and B7b are not on this branch).
- The allow-list mitigation in issue 3 (estimate only).
