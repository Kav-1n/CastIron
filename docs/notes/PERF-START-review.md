# PERF-START review (6e8880af..25c8cdb5)

## Verdict: FIX NEEDED

One small fix (finding 1). The one-tap log change (`bc210e65`) passes. The numbers hold, with wording nits.

## Findings

1. **Medium, `apps/web/src/lib/format.ts:39-40` (`77d4f7f6`): cache keys collide, so output can change.** A call
   with an explicit locale `L` and a call with no locale, made while `navigator.language` is `L`, share one key if their
   options match. They are not the same formatter: with no locale, `Intl` uses the engine's default, which can differ
   from `navigator.language`. Whichever call comes first decides the output of both.
   - Reproduced with a temporary unit test: engine default `en-US`, `navigator.language` `de-DE`.
     `formatNumber(1.25, {locale: 'de-DE', maximumFractionDigits: 2})` then
     `formatNumber(1.25, {maximumFractionDigits: 2})` returns `1,25`; `6e8880af` returns `1.25`.
   - It can happen in the app: Progress and the Today progress card pass `useLocale()` (`navigator.languages[0]`), and
     most other screens pass none, often with the same options (`{}`, `{maximumFractionDigits: 0 or 1}`). It needs a
     device whose engine default differs from its first preferred language. Not tried on a real device.
   - Fix: give the no-locale case its own key space, for example
     ``const language = locale ?? `default ${navigator.language}` ``, and add the two-call case to `format.test.ts`.
2. **Nit, `docs/notes/PERF-START.md:29`:** "every JS chunk has arrived by about 105 ms" is wrong. In the raw trace
   the card chunks (for example `NutritionCard`, `ActiveWorkoutSlot`) are requested at 150-180 ms and
   `ReadinessBridge` at about 466 ms. The conclusion for the first wait still holds.
3. **Nit, `docs/notes/PERF-START.md:30`:** the trace shows the first 300 ms wait as idle time, but not the second:
   `base/ps-warm-base.json` has a frame gap of about 300 ms from about 455 to 755 ms. The throttle-0 experiment does
   remove both waits, but what makes the second one is not shown.
4. **Nit, `docs/notes/PERF-START.md:13`:** "closed" rests on a probe that only ticked sets.

## Format cache: the other questions

- Growth: bounded. All option values in the callers are literals or one of two digit counts, and locales are the
  device's. No user value reaches the key.
- Language change while open: the key follows `navigator.language`. A unit change does not matter (units are not
  `Intl` options here).
- Options in another order make a second entry, not a wrong one.

## One-tap log (`bc210e65`): pass

- A double tap logged twice before and after: `pending` never disabled a row's `+`. In the browser, a double click and
  four quick clicks made six entries on all three projects, and Undo removed one.
- A failed write still shows the error toast and the next tap writes (temporary unit test: toasts `error`, `undo`).
- `logEntries`, its toast and Undo are unchanged. The serving picker and Quick add still use `pending`.
- No row reads a value that only the removed renders refreshed. `ScrollAnchor` measures in
  `getSnapshotBeforeUpdate`, so it keeps nothing between renders.
- The batch 20 fix is untouched (`usage.ts`), and its held-press spec passed on all three projects. K112 is unchanged.
- Both new tests fail on the `6e8880af` sources.

## Numbers

Checked against `ci-batch-b/.shots/perf-start`: startup before (1,188 / 1,854 at load 4.9) and after (904 / 1,399),
the recent-food A/B table, the window probe table, the throttle-0 table, the tap stage table, the 440 ms of
`formatNumber` self time (40 taps), 14.97 KB headroom and 69 specs passed. All match, apart from findings 2-4.

## Warm-start design

The React claim is right in `react-dom` 19.3.1: a commit of retry lanes only waits until
`globalMostRecentFallbackTime + 300`. That time is set when a fallback appears and when content replaces it, also for
a `null` fallback. Sent to the coordinator during the review, who passed it to the builder:

1. `React.lazy` suspends once even on a resolved import, so the loaded component must be rendered without `lazy`,
   chosen once per mount.
2. Boundaries the design misses or does not reach with `retryableLazy.preload()`: `account.kitCheck`,
   `settings.install`, `checkin.due`, `ActiveWorkoutSlot` and the `ActiveWorkoutBar` inside it, `ReadinessBridge` and
   `GymSwitcher` inside the training card, both sync badges and Progress (own `lazy`).
3. A nested boundary that suspends after the cards mount starts another hold, so measure again before claiming about
   600 ms, with readiness prompts on and off and with an active workout.
4. K36/K44: every preload needs `.catch`, and a failed preload must leave no cached state. A preload is a second
   importer, so specs that fail only the first request of a chunk can change: run `chunk-unload`, `nutrition-today` and
   `sync` on all three projects.
5. Preload only what will render (hidden cards, notices without a hint, phone or desktop badge).

Card order in the DOM does not change. Vite 8's preload helper shares an in-flight CSS load, so a second importer does
not give an unstyled card.

## Checks (at 25c8cdb5)

| Check | Result |
|---|---|
| Prettier on the changed files | pass |
| `npm run typecheck` | pass |
| `LINT_BASE=6e8880af npm run lint:changed` | pass (4 files) |
| `vitest run apps/web/src/lib apps/web/src/features/nutrition --maxWorkers=2` | 81 files, 964 passed |
| One `heavy.sh` job: build, then `nutrition-add`, `nutrition-diary`, `nutrition-today`, `food-search-catalog-ready`, `journeys/food-logging`, `journeys/recipes-meals` and a temporary double-tap spec, three projects | 72 passed |

The temporary tests were removed. Not run: full CI, the full E2E suite, speed measurements.
