# PERF-K96c — first set saves while the catalog loads

## Outcome

**Partly done.** The main cause of slow first set saves while the catalog loads is fixed: a tick no longer waits for
a 2,000-row catalog chunk (about 100 ms on Chromium, 190–280 ms on WebKit) or a whole-store key read. The fix is three
constants and one Dexie middleware in `apps/web/src/db`: catalog-only write transactions get relaxed durability, foods
load in chunks of 400, the delete pass reads keys in pages, and the tombstone purge reads pages of 50. At comparable
(high) load the 1x persist p95 fell from 229.6 / 159.4 to 147.5 / 110.9 ms on desktop-chromium and from 280 to 98 ms on
iphone-webkit; desktop-webkit after is 96. The catalog loads no slower on desktop-chromium (−12 %) and iphone-webkit
(−6 %) in back-to-back probe pairs.

**Not met:** "every counted 1x persist under 100 ms". One window remains (cause B): right after the exercises write and
the `meta.catalog` swap, the page's live queries re-read the whole long history and a tick waits 100–180 ms on
Chromium. It is a first-boot effect, but fixing it means changing live queries, beyond the smallest fix; it is
documented below with per-tick evidence. Also, **no perf run here is counted**: another project's CI kept load at
13–39 for the whole window, so every run is report only and the before desktop-webkit run was not made. Banner, search
readiness, FD and offline specs pass unchanged on desktop-chromium and iphone-webkit; no UI, schema, Dexie version,
harness, budget or config change.

## Cause, with per-tick evidence

A throwaway probe (an IndexedDB transaction tracer in the page and in the catalog, search and crypto workers, plus a
copy of the interactions harness that ran the same seed and tick loop and saved the trace) was built with sourcemaps on
the full catalog (13,390 foods, 903 exercises). It is not committed. Times below are relative to the tick's
`pointerdown`; "persist" is the harness's IndexedDB persist time; "base" is 587fd104.

In both engines the probe saw this origin's IndexedDB work run largely one request at a time, across stores and
connections: a set's write that started while the catalog worker's `catalogFoods` transaction ran made its first
request only when that transaction committed, although their scopes do not overlap. A read-write transaction also
waits for earlier read-only transactions over the same store. A tick's save is one read-write transaction (with the
set's outbox and meta updates), preceded and followed by live-query reads.

### A. Ticks waiting behind the catalog's chunk writes (most slow ticks; fixed)

The loader wrote the foods in read-write transactions of 2,000 rows. One such chunk held IndexedDB for 97–106 ms on
Chromium and 190–280 ms on WebKit, and the delete pass then read all 13,390 stored keys in one request (86–110 ms).
A tick that arrived during a chunk waited for its end; its first request completed within 1 ms of the chunk's commit.

| Run (base, probe)               | Tick | Persist      | What it waited behind                                                                                                                               |
| ------------------------------- | ---- | ------------ | --------------------------------------------------------------------------------------------------------------------------------------------------- |
| desktop-chromium 1x             | 0    | 122.3        | foods chunk −101.8…+4.2 (106 ms), then the next chunk +5.0…+108.0; first request +108.4                                                             |
| desktop-chromium 1x             | 2    | 79.3         | foods chunk −25.2…+72.6; first request +72.9                                                                                                        |
| desktop-chromium 1x             | 3    | 145.7        | delete-pass key read −52.9…+33.1 (86 ms), exercises write −11.2…+40.0, then 4 page live-query re-reads of `catalogExercises` +43.7…+131.8 (cause B) |
| iphone-webkit 1x                | 0    | 76.0         | foods chunk −168…+52 (220 ms)                                                                                                                       |
| iphone-webkit 1x                | 1    | 114.0        | foods chunk −169…+104 (273 ms)                                                                                                                      |
| iphone-webkit 1x                | 2    | 227.0        | foods chunk −60…+220 (280 ms)                                                                                                                       |
| iphone-webkit 1x                | 3    | 178.0        | foods chunk −87…+103 (190 ms), then the key read +105…+204 (99 ms)                                                                                  |
| desktop-webkit 1x (first probe) | 0–2  | 229, 154, 67 | foods chunks of 190–230 ms                                                                                                                          |

The obvious fix, smaller chunks, doubled the Chromium load (probe fix1, chunks of 250: 1,602 → 3,847 ms). Chromium's
default (strict) durability flushes every commit to disk, about 20–25 ms per commit: a 250-row chunk took 38.6 ms
strict and 12.4 ms relaxed. With relaxed durability for the catalog writes only, small chunks cost Chromium nothing
(fix2: 1,620 ms). WebKit has no flush but pays a few milliseconds per commit (about 5.8 ms on desktop-webkit and 3.3 ms
on iphone-webkit, from fix1 and fix3), so 250-row chunks cost WebKit 11–20 %; 400-row chunks, with the key read in
pages of 3,200 keys, are the compromise (see the load times below).

### B. Ticks waiting behind live-query re-reads (remaining slow ticks; not fixed)

Every commit to `catalogExercises` makes the logger page's live queries (`listCatalogExercises` in
`features/training/data.ts`, `gyms.ts`, `readExerciseStats` in `stats.ts`, the anchor exercises) read the whole store
again: 4 reads of 84–152 ms each that a set write must wait for. That is why the exercises stay in one transaction
(fix1 had 4 exercise chunks and 3–4 such waves). After the `meta.catalog` swap, the catalog status changes and the
`{type: 'tables'}` broadcast goes out, and the live queries over the long history re-run at once: whole-store reads of
`sets`, `workouts`, `catalogExercises`, `customExercises`, `bodyMetrics` and `diaryEntries` (`collect` in the today
shared chunk, `Table.toArray`) that held IndexedDB for 135–233 ms. A tick in that window waits for them.

| Run                      | Tick | Persist | What it waited behind                                                                           |
| ------------------------ | ---- | ------- | ----------------------------------------------------------------------------------------------- |
| base desktop-chromium 1x | 4    | 216.1   | post-swap reads of sets, workouts, catalogExercises, customExercises, bodyMetrics −84…+149      |
| base iphone-webkit 1x    | 5    | 113.0   | the same reads −93…+89                                                                          |
| fix desktop-chromium 1x  | 6    | 108.9   | exercises write −57.6…−10.6, then 4 page re-reads of `catalogExercises` −9.7…+74.6 and the swap |
| fix desktop-chromium 1x  | 7    | 152.5   | post-swap reads −63.9…+133.4 (197 ms)                                                           |
| fix iphone-webkit 1x     | 6    | 73.0    | post-swap reads −72…+63 (135 ms)                                                                |

This is a property of the first boot (the swap happens once per data release), but fixing it means changing how the
logger's and Today's live queries read the long history (narrower reads, or not re-running on a catalog-only change).
That is outside the smallest fix and is listed under open issues.

### C. Ticks waiting behind the housekeeping tombstone scan (fixed)

After the catalog and the first sync, `boot.ts` runs `purgeTombstones` as an idle step. It reads the envelopes of every
synced store in read-only pages of 250 rows, and a set save (several round trips: the reads before the write, the
write, the outbox and meta updates) can wait for one page per round trip. In the base probe, ticks 5–10 on Chromium
started their write at once but committed late (base5 ticks 5, 7, 8: persist 65.2, 71.7, 75.9 with the first request
at +14 and the commit at +64…+75; the first probe's ticks 7–10: 62–105). With pages of 50 rows, the steady state
after the load was 17–40 ms on Chromium in every fix probe.

## The K97 gap

The in-page measure and Event Timing end at different moments. Event Timing's `duration` ends at the next paint after
the event handlers (desktop-chromium 1x base, `logRecentFood`: 32–72 ms). The in-page measure runs from `pointerdown`
to the added toast: it also includes the diary write transaction, which the click starts but does not await before
the paint, the toast's mount 2–3 ms after the commit, and the harness's own rAF and `MessageChannel` wait. Per log
(base probe): click handlers end at +11…+32 ms, the write commits at +34…+75 ms, the toast mounts at +36…+79 ms, and
the in-page value is 54–103 ms. The write often waits for the read-only transactions of the previous log's derived
recompute (`db/derived/nutritionDaily.ts`, reads of `diaryEntries`, `dayStatus` and `waterLogs`): log 6's write made
its first request at +65.6, as those reads ended. `tickSet` is the same split: Event Timing ends at the paint of the
ticked row; the in-page value waits for the set's save and the re-render. So the gap is the asynchronous write and
what it queues behind, not a measurement fault. No K97 field was added: the existing fields already show the two ends,
and a new field would not change the verdict.

## Files changed

- `apps/web/src/db/schema.ts`: new `relaxedCatalogWrites` DBCore middleware, registered in `createDb`. A read-write
  transaction whose stores are all catalog stores (`catalogFoods`, `catalogExercises`) gets `durability: 'relaxed'`;
  every other transaction keeps the browser default. No schema or Dexie version change.
- `apps/web/src/db/catalog.ts`: `CATALOG_CHUNK_SIZE` becomes per bundle (foods 400, exercises 2,000); the delete pass
  reads the stored keys in key-ordered pages of 8 chunks (3,200 keys for foods) instead of the whole store at once.
  The `chunkSize` option still overrides both. Step order (verify, write, delete, swap `meta.catalog` last and
  atomically) is unchanged.
- `apps/web/src/db/housekeeping.ts`: `PURGE_PAGE_SIZE` 250 → 50.
- `apps/web/src/db/catalog.chunks.test.ts` (new): default chunking (food puts `[400, 200]` for 600 foods, the 300
  exercises in one put); the delete pass over several key pages drops exactly the removed rows; a user write made
  during the load lands and the catalog ends complete, swapped (`meta.catalog` hashes equal the manifest's) and with
  `tableVersions.catalogFoods` bumped; only catalog writes are relaxed, the `meta` swap and a user write are not.
- `apps/web/src/db/housekeeping.pages.test.ts` (new): the purge reads at most 50 rows per read-only transaction.
- `docs/notes/PERF-K96c.md`: this note.
- Fix round (see "Fix round"): `catalog.ts` adds the count check, `schema.ts` changes a comment only,
  `catalog.chunks.test.ts` gains 4 tests (3 for the count check, 1 for mixed scopes) and a stronger delete-pass
  test, and `housekeeping.paged.test.ts` changes a comment only.

On 587fd104 the chunking, durability and purge-page tests fail (3 of 5); the key-page and user-write tests pass there
too (they guard behaviour the change must keep). On the branch all 5 pass.

## Decisions and why

- **Relaxed durability for catalog writes only, through Dexie middleware.** Only a power loss or OS crash can lose a
  relaxed commit that the browser has reported. The rows are a copy of the shipped bundles, and the catalog only counts
  as loaded when `meta.catalog` is swapped, which keeps the default durability and commits after every chunk, so a
  lost chunk at worst means rows missing under a swapped `meta.catalog` (see the residual risk under open issues).
  User data never goes through a relaxed transaction (the middleware relaxes only transactions whose whole scope is
  catalog stores). Dexie 4.4.7 has a global `chromeTransactionDurability` option but no per-transaction one, and the
  DBCore `transaction(stores, mode, options)` call is the documented place to set it.
- **Foods in chunks of 400.** 400 rows hold a tick for 37–42 ms on WebKit and about 20 ms on Chromium, under half of
  the 100 ms budget even when a tick waits for a whole chunk. 250 rows cut the wait further but cost WebKit 11–20 % load
  time (fix3), over the 10 % limit.
- **Exercises stay in one transaction (2,000 > 903).** Each commit to `catalogExercises` re-runs the page's live queries
  over the whole store (cause B); one commit is one wave, and the write itself is 47–99 ms.
- **Key pages of 8 chunks.** A key is a few bytes and a row about a kilobyte; 3,200 keys read in a fraction of a chunk
  write's time, and 5 reads replace one read of 86–110 ms.
- **Purge pages of 50.** The scan is idle work with no deadline; smaller pages only add short transactions.
- **Rejected:** chunks of 250 with strict durability (fix1, load time ×2.4 on Chromium); setting Dexie's global
  `_options.chromeTransactionDurability` around the catalog writes (Dexie creates the native transaction in a
  microtask, so the setting would leak to user transactions started meanwhile); a second Dexie handle for the catalog
  writes (existing tests spy on the shared handle's tables); changing the live queries (cause B), which is beyond the
  smallest fix.
- **No measurement fields added** to `e2e/perf/interactions.perf.ts`: the remaining slow window is identified above
  from the probe, and a report-only field would not add evidence the gate needs.

## Before and after

> All counted perf runs below started above load 12: another project's full CI held the other queue slot for the
> whole window, and load (1-minute, 16 cores) ran 13–35. Every run is therefore **report only**; both sides ran under
> similar load, which makes the comparison fair but not counted. Before = 587fd104 build, after = branch build, both
> on the full catalog, one `npm run build` per side.

### Set persist samples (`tickSetPersistIdb`, ms, in tick order)

| Run                           | Load start→end         | Samples                                                                         | p95   |
| ----------------------------- | ---------------------- | ------------------------------------------------------------------------------- | ----- |
| before desktop-chromium 1x #1 | 30.9→33.8              | 57 214 226 219 230 96 341 139 110 178 107 122 92 96 59 62 51 60 62 37           | 229.6 |
| before desktop-chromium 1x #2 | 22.4→20.8              | 18 28 19 97 123 45 159 294 85 66 82 32 40 42 44 42 32 25 40 38                  | 159.4 |
| after desktop-chromium 1x #1  | 16.3→13.9              | 18 38 36 40 25 34 21 148 180 27 32 27 32 32 53 29 32 30 39 24                   | 147.5 |
| after desktop-chromium 1x #2  | 26.9→25.6              | 79 111 82 106 110 56 41 150 99 79 49 29 47 57 43 35 85 40 40 36                 | 110.9 |
| before iphone-webkit          | 33.6→33.3              | 89 298 259 56 280 51 57 64 37 43 46 34 27 30 26 22 21 57 36 34                  | 280   |
| after iphone-webkit           | 21.3→32.6              | 126 98 66 27 61 33 24 43 23 37 33 30 29 22 26 34 45 42 22 18                    | 98    |
| before desktop-webkit         | not run (see Commands) | — (batch 18 gate on 587fd104, counted: p95 112)                                 | 112   |
| after desktop-webkit          | 24.7→18.5              | 178 88 96 41 41 45 20 38 15 21 21 17 14 15 13 14 13 16 13 8                     | 96    |
| before desktop-chromium 4x #1 | 35.0→21.0              | 155 144 103 317 275 174 457 190 166 213 140 242 154 138 156 119 140 158 138 179 | 317.4 |
| before desktop-chromium 4x #2 | 20.2→24.8              | 165 85 86 114 333 282 155 196 185 187 292 146 102 131 135 115 132 126 134 170   | 291.6 |
| after desktop-chromium 4x #1  | 13.3→16.2              | 136 58 67 65 167 276 79 64 78 118 85 96 79 71 95 96 52 77 80 77                 | 166.9 |
| after desktop-chromium 4x #2  | 25.4→22.9              | 262 93 148 187 118 332 424 117 105 87 104 104 86 164 100 95 98 137 108 126      | 332.5 |

The first-boot window shrinks on every project, and the steady state (ticks 10–19) is no worse: on Chromium 1x
24–53 ms after vs 25–62 before at similar load. The aim (every 1x persist under 100 ms) is **not met**: the samples
left over 100 ms are the cause-B window (after #1 ticks 7–8: 148, 180), plus, at load 21–35, ticks 0–4 that the
probe at load 7–17 put at 20–78 ms. The WebKit tick 0 values (126, 178) at load 21–33 compare with 78 (iphone) in the
fix probe at load 15–17.

### All interactions (p95, ms; report only)

| Run                           | Load start→end | tickSet | persist             | logRecentFood | switchTabs | openAddFood | openNumberPad |
| ----------------------------- | -------------- | ------- | ------------------- | ------------- | ---------- | ----------- | ------------- |
| before desktop-chromium 1x #1 | 30.9→33.8      | 290.9   | 229.6               | 297.6         | 45.7       | 70.3        | 61.7          |
| before desktop-chromium 1x #2 | 22.4→20.8      | 188.6   | 159.4               | 334.7         | 47.5       | 68.6        | 37.8          |
| after desktop-chromium 1x #1  | 16.3→13.9      | 200.1   | 147.5               | 134.5         | 45.6       | 40.8        | 47.6          |
| after desktop-chromium 1x #2  | 26.9→25.6      | 151.3   | 110.9               | 168.5         | 56.9       | 59.3        | 40.4          |
| before iphone-webkit          | 33.6→33.3      | 351     | 280                 | 152           | 316        | 504         | 204           |
| after iphone-webkit           | 21.3→32.6      | 145     | 98                  | 201           | 417        | 478         | 228           |
| before desktop-webkit         | not run        | —       | 112 (batch 18 gate) | —             | —          | —           | —             |
| after desktop-webkit          | 24.7→18.5      | 203     | 96                  | 249           | 105        | 120         | 75            |
| before desktop-chromium 4x #1 | 35.0→21.0      | 468     | 317.4               | 565.6         | 183.3      | 218.3       | 194.9         |
| before desktop-chromium 4x #2 | 20.2→24.8      | 424.6   | 291.6               | 607.5         | 299.4      | 256.2       | 189.2         |
| after desktop-chromium 4x #1  | 13.3→16.2      | 272.7   | 166.9               | 492.3         | 149        | 207.1       | 155.9         |
| after desktop-chromium 4x #2  | 25.4→22.9      | 460     | 332.5               | 571.3         | 178.7      | 194.7       | 187.4         |

The interactions that do not touch IndexedDB (switchTabs, openAddFood, openNumberPad) move with the load, not with the
change.

### Catalog load time (worker's first transaction → `meta.catalog` swap committed, probe builds)

The harness does not record the catalog's load time, so it comes from the probe traces (instrumented builds, same seed
and tick loop). Pairs run back to back give the fairest comparison:

| Probe run                                     | Load  | desktop-chromium 1x | desktop-chromium 4x | iphone-webkit | desktop-webkit |
| --------------------------------------------- | ----- | ------------------- | ------------------- | ------------- | -------------- |
| base (first probe)                            | 11–12 | 1,602               | —                   | 2,442         | 2,170          |
| fix3: chunks of 250, relaxed                  | 7–11  | 1,722 (+7 %)        | 1,666               | 2,710 (+11 %) | 2,599 (+20 %)  |
| base5 (pair, back to back)                    | 15–17 | 1,463               | 1,691               | 2,693         | —              |
| fix5 = branch (pair)                          | 10–17 | 1,290 (−12 %)       | 1,442 (−9 %)        | 2,538 (−6 %)  | —              |
| fix4 = branch (load rose 8→25 during the run) | 8→25  | 1,944               | —                   | 3,820         | 2,952          |

On the branch the load is no slower on desktop-chromium and iphone-webkit (the pair). desktop-webkit was only measured
in fix4, whose run the other project's CI overlapped (its steady-state ticks doubled too), so its +36 % is not a fair
number; the per-commit cost estimated from fix1 and fix3 (about 5.8 ms per commit; the branch makes 44 catalog transactions
against 13) predicts about +8 % for desktop-webkit. The brief's 10 % limit covers desktop-chromium and iphone-webkit. That is an estimate, not a measurement.

## Commands

Every bash session ran `source ~/.nvm/nvm.sh && nvm use 26; export CI=; …`; E2E and perf runs used `E2E_PORT=4945`.
Load is the 1-minute average at the start (and end where it matters).

| Time (UTC)  | Command                                                                                                                                                                                                                                                                   | Result                                                                                                                                                                                                     | Load                   |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ---------------------- |
| 10:16       | `nice -n 10 npm run data:build` (full catalog, restored at cleanup)                                                                                                                                                                                                       | rc 0: 13,390 foods, 903 exercises, 1,000 UPC shards                                                                                                                                                        | ~9                     |
| 10:20–10:53 | probe builds `nice -n 10 npx vite build --sourcemap --minify false` (base, fix1–fix5) and probe runs `scripts/heavy.sh timeout 1500 dbus-run-session -- npx playwright test --config=e2e/perf/playwright.perf.config.ts e2e/perf/zz-k96c.perf.ts --project=… --workers=1` | all rc 0 except fix5 desktop-chromium 1x (the probe's own `logRecentFood` toast wait timed out at load 16.7; re-run rc 0 at load 9.9)                                                                      | 5–17 (fix4 rose to 25) |
| 10:45       | `npx tsc -p tsconfig.json` (apps/web)                                                                                                                                                                                                                                     | rc 0                                                                                                                                                                                                       | 7                      |
| 10:45       | `npx vitest run apps/web/src/db/catalog.chunks.test.ts apps/web/src/db/housekeeping.pages.test.ts --maxWorkers=2`                                                                                                                                                         | 5 passed                                                                                                                                                                                                   | 7                      |
| earlier     | the same two files against 587fd104's `catalog.ts`, `schema.ts`, `housekeeping.ts`                                                                                                                                                                                        | 3 failed (chunking, durability, purge pages), 2 passed (key pages, user write)                                                                                                                             | ~10                    |
| 10:54       | `nice -n 10 npm run build` (after, full catalog)                                                                                                                                                                                                                          | rc 0                                                                                                                                                                                                       | 10.2                   |
| 10:55–11:11 | `scripts/heavy.sh timeout 900 dbus-run-session -- npm run perf:interactions -- --project=desktop-chromium` ×2, `--project=iphone-webkit`, `--project=desktop-webkit`                                                                                                      | all rc 0; report only (see table)                                                                                                                                                                          | 13–33                  |
| 11:11       | `nice -n 10 npm run build` (before: 587fd104's three files put in place with `git show`, restored right after)                                                                                                                                                            | rc 0                                                                                                                                                                                                       | 23                     |
| 11:11–      | the same four perf runs on the before build                                                                                                                                                                                                                               | rc 0; report only                                                                                                                                                                                          | 20–35                  |
| 11:28       | `nice -n 10 npm run typecheck`                                                                                                                                                                                                                                            | rc 0                                                                                                                                                                                                       | 29                     |
| 11:28       | `LINT_BASE=587fd104 npm run lint:changed`                                                                                                                                                                                                                                 | 1 error (`unbound-method` in the new test); fixed; re-run clean (5 files)                                                                                                                                  | 29                     |
| 11:29       | `npx vitest run apps/web/src/db --maxWorkers=2`                                                                                                                                                                                                                           | 33 files, 492 tests passed (existing tests unchanged)                                                                                                                                                      | 33                     |
| 11:30       | `npx prettier --check` on the 5 changed source files                                                                                                                                                                                                                      | clean (after `--write`)                                                                                                                                                                                    | —                      |
| 11:30       | `awk 'length>120'` on added lines                                                                                                                                                                                                                                         | none                                                                                                                                                                                                       | —                      |
| 11:31       | `git merge-tree --write-tree HEAD origin/Kav1n/<b>` for fix-search-stale, fix-askai-shift, fix-onboarding-footer, segctrl-ro, sync-import-fail, test-as177                                                                                                                | all clean (0 conflicts)                                                                                                                                                                                    | —                      |
| 11:40       | before desktop-webkit perf run                                                                                                                                                                                                                                            | **not run**: cancelled after 19 min in the queue behind two long runs (another project's job and a full CI); the batch 18 gate's counted desktop-webkit result on the same base (p95 112) is the reference | 39                     |
| 11:40       | `rm -rf apps/web/public/data && nice -n 10 npm run build` (K24: back to the committed sample data)                                                                                                                                                                        | rc 0                                                                                                                                                                                                       | 31                     |
| 11:41       | `npm run check:bundle`                                                                                                                                                                                                                                                    | PASS, 15.69 KB headroom (was 15.78; the middleware is in the entry chunk)                                                                                                                                  | 30                     |
| 11:41       | `npm run perf:chunks`                                                                                                                                                                                                                                                     | rc 0, 196 entries inventoried                                                                                                                                                                              | 30                     |
| 11:41–11:48 | per spec and project: `nice -n 10 timeout 900 dbus-run-session -- npx playwright test e2e/<spec>.spec.ts --project=<p> --workers=1` on that one build (desktop-chromium on port 4945 and iphone-webkit on 4946, one spec at a time each)                                  | see below                                                                                                                                                                                                  | 29–33                  |

Single E2E specs (sample-data build, all rc 0):

| Spec                                                                                         | desktop-chromium | iphone-webkit                          |
| -------------------------------------------------------------------------------------------- | ---------------- | -------------------------------------- |
| `food-search-catalog-ready` (K65: banner and search readiness while the food database loads) | 1 passed         | 1 passed                               |
| `nutrition-search`                                                                           | 6 passed         | 3 passed, 3 skipped (project-specific) |
| `nutrition-scan` (FD specs, offline)                                                         | 16 passed        | 15 passed, 1 skipped                   |
| `nutrition-library-layout` (FD-4)                                                            | 12 passed        | 7 passed, 5 skipped                    |
| `nutrition-library`                                                                          | 12 passed        | 7 passed, 5 skipped                    |
| `db-sw` (service-worker data caching)                                                        | 2 passed         | 2 passed                               |

## Fix round (review `PERF-K96c-review.md` at f600d4ca: M1, M2, N1, N2)

Commits `08d8e7d7` (`fix(db)`) and `090644d1` (`test(db)`) on top of `46e80652`, and this section.

### What changed and why

- **M1, `apps/web/src/db/catalog.ts`.** A bundle now also reloads when its store's row count differs from
  `manifest[name].count` (fewer or more rows), not only when its hash differs. `storedCounts()` reads the counts in
  `loadUnlocked()`, so under the `castiron-catalog` lock. It reads nothing when there is no `meta.catalog` yet, and
  only for bundles whose hash matches, because the others reload anyway. `changedBundles()` stays pure: the counts are
  passed in, and it returns `{name, reason}` with `reason` `'hash'` or `'count'`. The existing `catalog/updated` line
  carries `foodsReason` / `exercisesReason` (the codes `hash` or `count`) for each reloaded bundle; it carries no row
  data. Why: the relaxed chunk commits have no ordering guarantee against the later `meta.catalog` swap. Before, a crash
  that kept the swap and lost a chunk left the rows missing until the next data release. Now the next load heals it:
  the bundle is fetched again, all rows are put and the extra keys deleted. A row count can only differ from the
  manifest after such a loss or an outside write. The bundle schemas require strictly sorted, unique keys and
  `count === rows.length`, and only the loader writes these stores. So the check cannot keep reloading on every boot.
- **No `durability: 'strict'` on the swap.** I kept the brief's reasoning and did not measure it: the swap shares the
  `meta` store with the set save, so a forced flush there would hold a concurrent first set save behind it.
- **`apps/web/src/db/schema.ts`.** Comment only: the middleware's doc now names the count check as the backstop.
- **M2, N1 and the stale comment.** The test changes are listed under "Tests" below.
- **N2.** The ARCHITECTURE §3.2 proposal in open issue 4 now uses the reviewer's wording plus the count check.

### What the count reads cost (production build, full catalog: 13,390 foods, 903 exercises)

This is a scratch probe and was not committed. It ran on a `npm run build` of the fix with the full `npm run data:build`
data, with the catalog worker timing `storedCounts()` and each `count()` (`performance.now()`) and posting the result
over a `BroadcastChannel`. A Playwright spec loaded `/`, then reloaded 6 times; each reload is one boot load that finds
nothing to do (`'unchanged'`). The first load reads no counts (no `meta.catalog`). Report only; no perf script ran.

| Project (host load at start)   | `storedCounts()` total, 6 boots (ms) | `catalogFoods` count (ms) | `catalogExercises` count (ms) |
| ------------------------------ | ------------------------------------ | ------------------------- | ----------------------------- |
| desktop-chromium (12:42, 15.5) | 1.4, 1.6, 1.8, 1.4, 1.9, 1.7         | 1.0–1.5                   | 0.3–0.4                       |
| iphone-webkit (12:42, 14.9)    | 42, 44, 41, 55, 50, 46               | 35–48                     | 4–6                           |

On Chromium the cost is negligible. On WebKit the foods count takes about 40 ms, apparently counting row by row (not
verified in WebKit's source). It is one read-only transaction in the worker, once per boot at idle, after the manifest
fetch. Under WebKit's mostly one-request-at-a-time IndexedDB scheduling (see "Cause"), a set ticked in exactly that
window could wait up to about 40 ms behind it once per app start. Follow-up if the coordinator wants that window gone:
read the counts only on the first boot after a load that wrote. That needs a flag in `meta.catalog`, which is a
`CatalogMeta` change, so I left it out of this round.

### Tests (`apps/web/src/db/catalog.chunks.test.ts`, 4 → 8 tests)

- **M1:** `reloads a bundle whose rows went missing with its hash unchanged (a lost relaxed chunk)`. It loads 600
  foods, deletes keys ≥ `usda:100400` behind the loader, then loads the same release again. It expects `'updated'`, 600
  rows, `foodsReason: 'count'` and no `exercisesReason`, and `'unchanged'` on the next load. It also checks that the
  first load (no `meta.catalog`) calls `catalogFoods.count()` zero times.
- **M1:** `reloads a bundle whose store holds rows the bundle does not have, and deletes them`. It adds two foods behind
  the loader and expects `'updated'`, 600 rows, the extra keys gone, `deleted: 2` and `foodsReason: 'count'`.
- **M1:** `names the hash as the reason when a bundle changed` (`foodsReason: 'hash'`).
- **M2:** the delete-pass test now drops `usda:100199` too, the key that ends the first 200-key page. It also spies on
  `Collection.prototype.primaryKeys` during the load and asserts at least 3 key reads, each of at most 200 keys, that
  together read all 600 stored keys.
- **N1:** `keeps the default for a write transaction that mixes a catalog store with another store`.
  `db.transaction('rw', ['catalogFoods', 'meta'], …)` must reach IndexedDB with no `durability` option.
- `housekeeping.paged.test.ts:13`: the comment now reads "it reads `PURGE_PAGE_SIZE` rows per page, 50 today". Only
  the comment changed, not the code.

**Fail-before / pass-after.** I ran `npx vitest run catalog.chunks.test.ts catalog.test.ts`:

- With `46e80652`'s `catalog.ts`: 3 failed, the three M1 tests (`'unchanged'` instead of `'updated'`, no reason field),
  and 26 passed.
- With the fix: 29/29 passed.

The M2 and N1 tests pass on `46e80652` by design: they pin behaviour that was already right, and the mutations below
show that they now catch regressions.

### Mutations (scratch edits, restored with `git checkout --`, never committed; same two test files)

| Mutation                                                                 | Result                                                                                            |
| ------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------- |
| (c) `stores.every` → `stores.some` in `relaxedCatalogWrites`             | **caught**: 1 failed (N1 test, `durability: 'relaxed'` on the mixed transaction)                  |
| (e) delete pass back to one `table.toCollection().primaryKeys()` read    | **caught**: 1 failed (delete-pass test, `expected 1 to be greater than or equal to 3`)            |
| (f) `.above(after)` → `.aboveOrEqual(after)`                             | **caught**: 1 failed (delete-pass test, 603 keys read instead of 600; boundary keys read twice)   |
| (g) count check off (`changedBundles` ignores the counts)                | **caught**: 2 failed (lost chunk, extra rows)                                                     |
| (h) count check only for fewer rows (`(counts[name] ?? 0) < count`)      | **caught**: 1 failed (extra rows)                                                                 |

All runs were at a 1-minute load of 9.4–9.7. Logs are in `.shots/k96fix/` (ignored).

### Checks

| Time (UTC) | Load  | Command                                                                                     | Result                                                       |
| ---------- | ----- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------ |
| 12:31      | 6.4   | `npx prettier --write` on the 4 changed source files, then `--check` on them and this note  | clean                                                        |
| 12:31      | 6.4   | `npx vitest run catalog.chunks.test.ts catalog.test.ts --maxWorkers=2`                      | 29/29 passed                                                 |
| 12:31      | 6.6   | `npm run typecheck`                                                                         | rc 0                                                         |
| 12:31      | 6.6   | `LINT_BASE=587fd104 npm run lint:changed`                                                   | 6 files, 0 problems                                          |
| 12:32      | 9.7   | fail-before and mutations (c), (e), (f), (g), (h)                                           | see above                                                    |
| 12:33      | 8.9   | `nice -n 10 npm run data:build` (full catalog for the probe; removed afterwards)            | rc 0: 13,390 foods, 903 exercises, 1,000 UPC shards          |
| 12:41      | 15.1  | `nice -n 10 npm run build` with the scratch timing probe                                    | rc 0                                                         |
| 12:42      | 15.5  | probe spec, `--project=desktop-chromium`                                                    | 1 passed (timings above)                                     |
| 12:42      | 14.9  | probe spec, `--project=iphone-webkit`                                                       | 1 passed (timings above)                                     |
| 12:42      | 18.8  | probe removed, `rm -rf apps/web/public/data`, `nice -n 10 npm run build` (sample data, K24) | rc 0                                                         |
| 12:42      | 18.0  | `npm run check:bundle`                                                                      | PASS, **15.68 KB headroom** (15.69 at `46e80652`)            |
| 12:42      | 18.0  | `npm run perf:chunks`                                                                       | rc 0, 196 entries                                            |
| 12:42 | 20.9 | `food-search-catalog-ready`, desktop-chromium | 1 passed |
| 12:43 | 21.2 | `food-search-catalog-ready`, iphone-webkit | 1 passed |
| 12:43 | 23.1 | `db-sw`, desktop-chromium | 2 passed |
| 12:43 | 26.8 | `db-sw`, iphone-webkit | 2 passed |
| 12:43 | 28.4 | `nutrition-search`, desktop-chromium | 6 passed |
| 12:43 | 29.9 | `nutrition-search`, iphone-webkit | 3 passed, 3 skipped (project-specific) |
| 12:44 | 28.4 | `training-logger`, desktop-chromium | 17 passed, 7 skipped (2.5 min) |
| 12:46 | 26.4 | `training-logger`, iphone-webkit | 21 passed, 3 skipped (3.2 min) |
| 12:50 | 21.2 | `npx vitest run apps/web/src/db --maxWorkers=2` | 33 files, 496/496 passed |
| —          | —     | `git merge-tree --write-tree <tip> <ref>` against 7 refs                                    | 0 conflicts (list below)                                     |

The single specs ran as `nice -n 10 timeout 900 dbus-run-session -- npx playwright test e2e/<spec>.spec.ts
--project=<p> --workers=1 --retries=0`, one at a time, on that one build with `E2E_PORT=4945`.

Merge-tree, no conflicts against any of: `refs/coord/batch18` (`587fd104`), `refs/coord/batch19` (`c665230f`),
`origin/Kav1n/clock-parse` (`df08b630`), `origin/Kav1n/pal-note` (`f2f850a0`), `origin/Kav1n/catalog-notice`
(`2a956c02`), `origin/Kav1n/wipe-xtab` (`a367fbbc`) and `origin/Kav1n/test-fd9-type` (`5239d2be`).

## Open issues and follow-ups

1. **Cause B is not fixed: the first `catalogExercises` commit and the `meta.catalog` swap still hold a set save for
   100–180 ms on Chromium** (fix probe ticks 6–7: 108.9, 152.5; after run 1: 148, 180). The page's live queries read
   the whole long history again (`sets`, `workouts`, `catalogExercises`, `customExercises`, `bodyMetrics`,
   `diaryEntries`) when the catalog changes. A fix needs those live queries to read less or to not re-run on a
   catalog-only change; recommended as its own task (it touches the training data hooks and Today's derived reads).
2. **K97:** the diary write often waits for the read-only transactions of the previous log's `nutritionDaily`
   recompute. Shortening those reads would shrink the in-page `logRecentFood` value; Event Timing is unaffected.
3. **Residual risk, durability ordering (closed in the fix round, M1):** nothing guarantees that a relaxed chunk
   commit reaches disk before the later default-durability `meta.catalog` swap, so a power loss or OS crash could keep
   the swap and lose a chunk. The loader now also compares each store's row count with the manifest's count, so the
   next load reloads that bundle (`foodsReason: 'count'` in `catalog/updated`) instead of waiting for the next data
   release. What is left: a loss that leaves the count right (for example a lost put chunk and a lost delete chunk of
   the same size in one load) stays until the next data release; that needs two lost commits that cancel out.
4. `docs/ARCHITECTURE.md` (§3.2, around line 237) still says "transactions of 2,000". Proposed wording (the
   reviewer's N2, plus the count check), coordinator-owned and not edited: "bulk-puts in transactions of 400 (`foods`)
   or 2,000 (`exercises`, one transaction at current size) with relaxed durability for catalog-only writes, reads
   stored keys in pages to delete rows missing from the new bundle, and swaps `meta.catalog` last with default
   durability; a bundle also reloads when its store's row count differs from the manifest's count".
5. The stale "(it reads 250 rows per page)" comment in `apps/web/src/db/housekeeping.paged.test.ts` was fixed in the
   fix round (comment only; the test's code is unchanged).
6. All perf runs in this task started above load 12 (another project's CI held the other queue slot), so they are
   report only. A counted re-run on a quiet machine is needed before closing K96.
