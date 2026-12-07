VERDICT: FIX NEEDED

# B7c-review — Independent Review of Task B7c (Weekly Check-in)

- **Reviewer:** Gemini 4 Neon (High) — independent model family from author (`claude-sonnet-5-5-high`)
- **Branch / HEAD:** `Kav1n/b7c-checkin` at `fde6e09` (author commits `63b67eb`, `f9d74a7`, `b4f6814`, `591bbba`; merged with integration `15be32f` as `fde6e09`; original author base `cb8df77`)
- **Diff reviewed:** `git diff 15be32f...HEAD` (33 files, +4,226 lines)
- **Specs & refs:** `docs/task-specs/B7c.md`, `_feature-common.md`, `_build-common.md`, `reviews/_feature-review-common.md`, `reviews/B7c-review.md`, `docs/notes/S1-review.md` (issues 1, 2, 6, 7, 10, 11, 22, 24, 27, 29, 30 & Re-review 1 #1, #4, #7), `docs/design/screens/body.md` Route 3, `docs/design/screens/today.md`, `docs/design/content.md`, `docs/ARCHITECTURE.md`, `docs/KNOWN_ISSUES.md` (K22, K24, K25, K30, K33), and the coordinator's dispatch brief (`Kav1n/feat-fitness-nutrition-app:docs/notes/server-handoff/b7c-dispatch.txt`).

---

## CI, Coverage, Bundle & Proposal Timing

### Full CI (`E2E_PORT=4955`, via `heavy.sh` with `--maxWorkers=2` / `--workers=2`)

Command run:
```bash
E2E_PORT=4955 heavy.sh timeout 3600 bash -c \
  'npm run format:check && npm run lint && npm run typecheck && npx vitest run --coverage --maxWorkers=2 && npm run test:scripts && npm run build && npm run check:bundle && npx playwright test --workers=2 && npm run audit'
```

| Stage | Result | Details |
|---|---|---|
| `format:check` | PASS (0) | Clean |
| `lint` | PASS (0) | 0 errors, 0 warnings |
| `typecheck` | PASS (0) | All workspaces + root + `e2e/tsconfig.json` |
| `vitest run --coverage --maxWorkers=2` | PASS (0) | **172 / 172** files, **3,153 passed**, 3 skipped (3,156 total); all-files lines 96.00% |
| `test:scripts` | PASS (0) | All script tests passed |
| `build` | PASS (0) | `data:ensure` + production Vite/Rolldown build succeeded |
| `check:bundle` | PASS (0) | **184.81 KB gzip** (`537.78 KB` raw; **15.19 KB headroom** of 200 KB) |
| `playwright test --workers=2` | FAIL (1) — K24 only | **494 passed**, 38 skipped, **2 failed** (both unrelated `desktop-webkit` tests under load; **all 52 check-in E2E tests passed**, 2 WebKit Tab-order skips) |
| `npm run audit` (run separately after E2E stop) | PASS (0) | 0 high/critical (4 pre-existing moderate `glob`/`minimatch`, K20) |

Tail of the Playwright run + single-worker reruns of the two unrelated `desktop-webkit` failures:
- `e2e/nutrition-edit.spec.ts:56` (`desktop-webkit`, 10 s timeout waiting for dialog under full-suite load) → rerun alone with `--project=desktop-webkit --workers=1`: **PASSED in 5.3 s** (K24 load flake, not a B7c finding).
- `e2e/shell.spec.ts:133` (`desktop-webkit`, `expect(addBtn).toBeFocused()` received `"inactive"`) → rerun alone with `--project=desktop-webkit --workers=1` (server load ~26): **FAILED in 13.4 s** with the same Linux `desktop-webkit` focus `"inactive"` K24 flake seen on integration (`shell.spec.ts:92` in the dispatch brief; B7c does not touch `app/` or `shell.spec.ts`).

### Coverage of `apps/web/src/features/targets/checkin/**`

B7a1's `'apps/web/src/features/targets/**': { lines: 80 }` threshold covers `checkin/`.

- **In full CI (`vitest.config.ts` includes `testkit.ts`):** `86.85%` stmts | `83.87%` branches | `83.60%` funcs | **`88.91%` lines**
- **Excluding `testkit.ts` (production files only, 6 test files / 82 tests):** `84.52%` stmts | `82.07%` branches | `80.35%` funcs | **`86.88%` lines**
- Uncovered areas worth noting: `useProposal.ts:37` (the `customSplit` fallback branch — see Issue 8), `CheckInPage.tsx:89-91, 222-235` (palette Accept handler & customSplit render branch), `MaintenanceBreakCard.tsx` (`71.87%` lines — error/undo paths), `commands.ts` (`12.5%` lines — exercised in E2E only).

### Initial-Route Bundle

- **Merged branch (`fde6e09`):** `184.81 KB` gzip (`15.19 KB` headroom of 200 KB). Compared to integration `15be32f` (~`184.1 KB`), B7c adds **~0.7 KB gzip**, well within the 1.5 KB branch limit (consistent with the author's `+0.72 KB` on `cb8df77`).
- `apps/web/dist/assets/index-C6GRxG2P.js` contains zero check-in copy, zero `tdee:` keys, and zero Zod/table schemas; `CheckInPage`, `CheckInDueCard`, `checkInInput`, and `checkin` (`13.84 KB` / `5.13 KB` gzip) all land in lazy chunks.

### 365-Day Proposal Timing (vs. 50 ms target & author's note)

| Environment | Measurement | Result (5 runs) |
|---|---|---|
| Author's note (`docs/notes/B7c.md:96`) | Vitest/jsdom `fake-indexeddb`, warm (`useProposal.test.ts:89-112`) | `2.4–5.1 ms` |
| Reviewer Vitest (`useProposal.test.ts`) | Same unit test on this server (`fake-indexeddb`, warm) | `7.4–8.9 ms` (`input 6.2–7.7 ms`, `propose 1.0–2.0 ms`) |
| Reviewer Playwright `desktop-chromium` | Real IndexedDB, `<h1>Weekly check-in</h1>` mount → `<table>` rendered, **cold `derived` cache** (load ~19) | `[62.4, 68.6, 57.8, 39.7, 77.2] ms` (median **62.4 ms**) |
| Reviewer Playwright `desktop-chromium` | Same, **warm `derived` cache** | `[31.2, 31.3, 30.2, 28.5, 31.1] ms` (median **31.1 ms**) |
| Reviewer Playwright `iphone-webkit` | Linux WebKit, mount → `<table>`, **cold `derived` cache** (load ~19) | `[105, 74, 105, 82, 71] ms` (median **82 ms**) |
| Reviewer Playwright `iphone-webkit` | Linux WebKit, mount → `<table>`, **warm `derived` cache** (load ~19) | `[65, 85, 85, 66, 112] ms` (median **85 ms**) |

Warm Chromium (`31.1 ms` median, including React live-query startup and table render) is well under 50 ms; cold Chromium (`62.4 ms` median) and Linux Playwright WebKit (`82–85 ms` median under ~19 server load, noting K24's 3–4× Linux WebKit slowdown) are higher than the author's `2.4–5.1 ms` `fake-indexeddb` number. Real-iPhone Safari timing is **unverified (K5)**.

---

## Issue Counts by Severity

| Blocker | Major | Minor | Nit | Total |
|---:|---:|---:|---:|---:|
| 0 | 2 | 6 | 4 | **12** |

---

## Issues

### 1. [major] `apps/web/src/features/targets/checkin/LastCheckInCard.tsx:112`, `MaintenanceBreakCard.tsx:78` (and `CheckInPage.test.tsx:85`) — `isPending` on buttons that close a modal or unmount their card causes serious WCAG 1.1.1 (`role-img-alt`) axe violations (K33)

- **What is wrong:** Both the confirmation button inside `LastCheckInCard`'s `AlertDialog` (`<Button variant="danger" isPending={busy} ...>`) and `MaintenanceBreakCard`'s `"Switch to maintain"` button (`<Button variant="primary" isPending={busy} ...>`) pass `isPending={busy}` to `ui/Button`. When `confirm()` closes the `AlertDialog` (`setOpen(false)`) or `switchToMaintain()` sets `targets.goal = 'maintain'` (which immediately unmounts `MaintenanceBreakCard`), React Aria leaves behind an orphaned `<div role="img" aria-labelledby="react-aria..."></div>` node in the DOM, violating WCAG 1.1.1 (`role-img-alt`, serious impact). This directly triggers the F1 pitfall in `_feature-common.md:151-152` and `KNOWN_ISSUES.md` K33 ("use `isDisabled`, not `isPending`, on a button that navigates away or closes a modal"). In addition, `CheckInPage.test.tsx:85` disabled `'role-img-alt': { enabled: false }` in its jsdom axe helper, masking the defect.
- **Evidence:** Playwright probe (`desktop-chromium`) clicking `"Undo last check-in"` → confirming in `AlertDialog`, and clicking `"Switch to maintain"` on `MaintenanceBreakCard`, then running `expectNoAxeViolations(page)`:
  - After `LastCheckInCard` `AlertDialog` close:
    `["serious:role-img-alt: [role=\"img\"] and [role=\"image\"] elements must have alternative text"]`
    on two orphaned nodes: `<div role="img" aria-labelledby="react-aria2711686283-_r_k_"></div>`.
  - After `MaintenanceBreakCard` unmount:
    `["serious:role-img-alt: [role=\"img\"] and [role=\"image\"] elements must have alternative text"]`
    on `<div role="img" aria-labelledby="react-aria6455194330-_r_8_"></div>`.
- **Suggested fix:** Replace `isPending={busy}` with `isDisabled={busy}` on `LastCheckInCard.tsx:112` and `MaintenanceBreakCard.tsx:78` (matching `CheckInPage.tsx:160, 170, 233`), remove `'role-img-alt': { enabled: false }` from `CheckInPage.test.tsx:85`, and add post-action `expectNoAxeViolations(page)` assertions after Undo confirmation and after Switch to maintain in `e2e/checkin-flow.spec.ts`.

### 2. [major] `apps/web/src/features/targets/checkin/CheckInPage.tsx:61-103` — Palette commands `"Accept check-in"` and `"Keep current targets"` stay active on the `"Already checked in this week"` screen and write duplicate check-in records

- **What is wrong:** `acceptProposal` and `keepProposal` (lines 61–75) are derived only from `view`, ignoring both `last !== null && !scheduleDue` (which renders `<LastCheckInCard />` at lines 122–130 with no Accept/Keep buttons) and `checkIns === undefined` (which renders `<LoadingSkeleton />`). Consequently, when a user who has already checked in this week visits `/check-in` and triggers `"Accept check-in"` or `"Keep current targets"` from the Command Palette (`Mod+K`), the handler commits a duplicate `adaptive` check-in record and navigates to `/today` instead of acting as a no-op with a polite announcement (`B7c.md:137-138`, `B7c-review.md:91-92`).
- **Evidence:** Playwright probe (`desktop-chromium`):
  1. Accepted a check-in on `/check-in` (`liveRows('checkIns').length === 2`).
  2. Navigated back to `/check-in`: `"You're checked in for this week"` visible, `"Accept"` button hidden.
  3. Pressed `Control+k`, typed `Accept check-in`, pressed `Enter`.
  4. Result: navigated to `http://localhost:4956/today` and `liveRows('checkIns').length` increased from `2` to **`3`**.
- **Suggested fix:** Gate `acceptProposal` and `keepProposal` on `checkIns !== undefined && !(last !== null && !scheduleDue)` (and check `actions.busy` inside the palette handlers). Add a unit/E2E test asserting that running `"Accept check-in"` and `"Keep current targets"` while `LastCheckInCard` is shown announces a calm reason and writes nothing.

### 3. [minor] `apps/web/src/features/targets/checkin/WhyThisNumber.tsx:34, 62-66` — `"Why this number?"` displays `"Maintain · 0.5% a week"` when the goal is Maintain

- **What is wrong:** Line 34 reads `const rate = inputs.goal.ratePctPerWeek;` — the raw stored `targets.ratePctPerWeek` preference (which defaults to `0.5` in `TARGETS_DEFAULTS` even when `goal === 'maintain'`), rather than `inputs.goalResult.ratePctPerWeek` (which core sets to `0` for `maintain` and caps at `maxLossKgPerWeek` / rate limits for `lose`/`gain`). Every user on Maintain sees `"Maintain · 0.5% a week"`, which contradicts their goal.
- **Evidence:**
  - Author's own screenshots `.shots/B7c/ready-390.png` and `.shots/B7c/ready-1440.png`: `Goal   Maintain · 0.5% a week`.
  - Playwright probe (`desktop-chromium`, `readyUser()` whose goal is `'maintain'`): `WhyThisNumber` `<dl>` renders `Goal\nMaintain · 0.5% a week` (and `Maintain · 0,5% a week` in `de-DE`).
- **Suggested fix:** Read `inputs.goalResult.ratePctPerWeek` (formatting `Math.abs(rate)` with `maximumFractionDigits: 2`, and showing it only when `inputs.goal.goal !== 'maintain' && inputs.goal.goal !== 'track' && rate !== 0`). Add a unit assertion in `CheckInPage.test.tsx` confirming `Maintain` renders without a weekly percentage.

### 4. [minor] `apps/web/src/features/targets/checkin/CheckInPage.tsx:221-243` — Custom-split `"Accept balanced split"` never renders save errors or `unsafe` refusal messages

- **What is wrong:** `actions.unsafeLines` and `actions.saveFailed` are rendered only inside `decisionControls(...)` (lines 142–156), which is used only for `view.kind === 'ok'` and `view.kind === 'lifeStage'`. In the `view.kind === 'invalid' && view.reason === 'customSplit'` branch (lines 221–243), clicking `"Accept balanced split"` calls `actions.run('accept', fallback)`, but `StateCard` receives only the `<Button>` via `splitActions` — neither `actions.saveFailed` nor `actions.unsafeLines` is mounted. If saving throws (e.g. `RecordTooLargeError` or IndexedDB failure) or `decideCheckIn` returns `unsafe`, the failure is completely silent.
- **Evidence:** Code inspection of `CheckInPage.tsx:221-243` and `StateCards.tsx:130-144`: `actions.saveFailed` and `actions.unsafeLines` are never passed to or rendered inside the `customSplit` `StateCard`.
- **Suggested fix:** Render the same `role="alert"` error/unsafe feedback block alongside `"Accept balanced split"` in the `customSplit` branch (or pass an `alerts` node into `StateCard`), and add a component test for a failed save on `"Accept balanced split"`.

### 5. [minor] `apps/web/src/features/targets/checkin/CheckInPage.tsx:34` & `due.ts:53` — `today` is frozen at mount and never rolls over at local midnight

- **What is wrong:** Both `CheckInPage` (`CheckInPage.tsx:34`) and `useCheckInDue` (`due.ts:53`) capture `const [today] = useState(() => todayDay());` once on mount and never update it. By contrast, `TodayPage.tsx:35-65` and `features/nutrition/useCurrentDay.ts:9-56` refresh `today` via a DST-safe next-midnight timer plus `visibilitychange`/`focus` listeners. If a user leaves `/today` open overnight into check-in day, `TodayPage` updates its heading while `CheckInDueCard` stays hidden until remount; if `/check-in` stays open across midnight (e.g. an iPhone Home Screen PWA resumed the next morning), `useTdee(today)` stays on `tdee:<yesterday>`, `useProposal(today)` proposes for yesterday, and Accept stamps `effectiveFrom` with yesterday's date.
- **Evidence:** `CheckInPage.tsx:34` (`const [today] = useState(() => todayDay());`) and `due.ts:53` (`const [today] = useState(() => todayDay());`), compared with `TodayPage.tsx:35-65` and `features/nutrition/useCurrentDay.ts:9-56`.
- **Suggested fix:** Use a midnight-refreshing `useCurrentDay()` hook (same pattern as `TodayPage.tsx` / `features/nutrition/useCurrentDay.ts`, refreshing at `new Date(y, m, d + 1, 0, 0, 0, 50)` and on `visibilitychange`/`focus`) in both `CheckInPage.tsx` and `due.ts`, with a fake-timer midnight rollover test.

### 6. [minor] `apps/web/src/features/targets/checkin/StateCards.tsx:42` (via `ui/Card.tsx:46`) — Warm-up card title truncates to `"Adaptive expenditure is warm..."` on iPhone 390×844

- **What is wrong:** `StateCards.tsx:42` passes `WARM_UP_TITLE` (`"Adaptive expenditure is warming up"`) into `<Card title={WARM_UP_TITLE}>`. Because `ui/Card.tsx:46` applies `truncate` (`white-space: nowrap; overflow: hidden; text-overflow: ellipsis`), the required warm-up title is clipped on iPhone 390×844 (and other multi-word `StateCard` / `LastCheckInCard` titles clip at 320 px).
- **Evidence:**
  - Author's screenshot `.shots/B7c/warm-up-390.png` visibly reads: `Adaptive expenditure is warm...`.
  - Playwright probe at 390×844: `heading.scrollWidth === 370`, `heading.clientWidth === 324` (`370 > 324`, clipped by 46 px).
- **Suggested fix:** Render a wrapping `<h2>` inside `<Card>` (omitting `Card`'s `title` prop, or adding a wrapping heading element with `id` + `aria-labelledby` on the section, without editing `ui/Card.tsx`) for `StateCards` / `WarmUp` / `LastCheckInCard` so titles wrap cleanly at 390 px and 320 px.

### 7. [minor] `apps/web/src/features/targets/checkin/ProposalCards.tsx:130` — English-only regex leaves weekday in `"Effective from today (...)"` for non-English locales

- **What is wrong:** `Effective from today ({plainDay(today).replace(/^\w+, /, '')})` assumes `Intl.DateTimeFormat` short headings always start with ASCII word characters followed by `", "` (as in `en-US` `"Mon, Dec 7"`). In `de-DE`, `plainDay` returns `"Mo., 7. Dez."` (contains a dot before the comma), so the regex fails to match and renders `"Effective from today (Mo., 7. Dez.)"`; in `fr-FR` (`"lun. 7 déc."`) there is no comma at all.
- **Evidence:** Playwright probe (`desktop-chromium`, `locale: 'de-DE'`):
  `Effective from today (Mo., 7. Dez.). Past days keep earlier targets.`
- **Suggested fix:** Format the month and day directly with `new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' }).format(dateFromDay(today))` (using `dateFromDay` from `@/lib/dates`) instead of regex-stripping `plainDay(today)`.

### 8. [minor] `apps/web/src/features/targets/checkin/view.test.ts:123-146` — `proposeWithFallback` custom-split unit test passes an invalid object shape and cannot fail

- **What is wrong:** The test `'is a customSplit with the balanced fallback only when that one is ok'` passes `custom: { proteinG: 400, fatG: 200, carbsG: 600 } as never` instead of the real schema shape `{ proteinGPerKg, fatPct }`. Core therefore returns `{ status: 'invalid', reason: 'inputs' }` rather than `'customSplit'`. Because the assertion is wrapped in `if (proposal.status === 'invalid' && 'reason' in proposal && proposal.reason === 'customSplit') { expect(fallback?.status).toBe('ok'); } else { expect(fallback).toBeNull(); }`, it unconditionally takes the `else` branch and never exercises `proposeWithFallback`'s fallback path (`useProposal.ts:37` stays uncovered in v8 coverage).
- **Evidence:** `view.test.ts:132-145` + v8 coverage output showing `useProposal.ts` uncovered line `37`.
- **Suggested fix:** Pass an actual in-bounds custom split that overflows energy (e.g. `{ proteinGPerKg: 4, fatPct: 80 }`), unconditionally assert `expect(proposal).toMatchObject({ status: 'invalid', reason: 'customSplit' })` and `expect(fallback?.status).toBe('ok')`, and add a second test for a non-`customSplit` invalid reason asserting `fallback === null`.

### 9. [nit] `apps/web/src/features/targets/checkin/ProposalCards.tsx:38` — Weekly trend rate formatting uses 1 decimal and `"a week"` instead of `content.md` §2.1

- **What is wrong:** `weeklyRateText` formats with `{ maximumFractionDigits: 1 }` and `${unit} a week` (`−0.4 kg a week`, `−0,8 lb a week` in `de-DE`), whereas `content.md` §2.1 line 42 specifies signed 2 decimals (`−0.35 kg/wk`, `+0.50 lb/wk`), matching `docs/design/screens/body.md` Route 3 (`−0.38 kg/wk`) and B7a2's `features/body/text.ts:17`.
- **Evidence:** `ProposalCards.tsx:38` and `.shots/B7c/ready-1440.png` (`−0.4 kg a week`).
- **Suggested fix:** Use `{ minimumFractionDigits: 2, maximumFractionDigits: 2 }` and `${unit}/wk` (or match B7a2's `weeklyRateText` format).

### 10. [nit] `apps/web/src/features/targets/checkin/copy.ts:26` & `WhyThisNumber.tsx:93` — `CLAMP_COPY` hardcodes `100 kcal` even in `kJ` mode

- **What is wrong:** `CLAMP_COPY = 'Changes are limited to ±max(100 kcal, 5%) a week.'` hardcodes `100 kcal` regardless of `settings.units.energy`, so users in `kJ` mode see `100 kcal` alongside `kJ` figures in `"Why this number?"`.
- **Evidence:** Playwright probe (`de-DE`, `units.energy: 'kj'`): every figure in `"Why this number?"` is in `kJ` (`9.420 kJ`, `11.386 ± 514 kJ`, `10.983 kJ`), followed by `Changes are limited to ±max(100 kcal, 5%) a week.`
- **Suggested fix:** Format the minimum weekly limit from core (`TDEE_RULE.minWeeklyLimitKcal`) via `formatEnergy(TDEE_RULE.minWeeklyLimitKcal, energyUnit)` (`100 kcal` or `418 kJ`).

### 11. [nit] `apps/web/src/features/targets/checkin/CheckInPage.tsx:31` — Check-in note length capped at `500` instead of schema's `NOTE_MAX` (`2,000`)

- **What is wrong:** `CheckInPage.tsx:31` defines `const NOTE_MAX_LENGTH = 500;`, whereas `B7c.md:116` specifies the schema's `Note` (`NOTE_MAX = 2,000` in `@castiron/core/schema`, `ARCHITECTURE.md` §4.11; `500` is `SLOT_NOTE_MAX` for workout/routine slots).
- **Evidence:** `CheckInPage.tsx:31, 140`.
- **Suggested fix:** Import `NOTE_MAX` from `@castiron/core/schema` (safe because `CheckInPage.tsx` is a lazy route chunk) and pass `maxLength={NOTE_MAX}`.

### 12. [nit] `docs/notes/B7c.md:47, 92, 96, 104` — Inaccuracies and placeholder left in the author's interrupted hand-off note

- **What is wrong:** Because the author was stopped before sending `worker_done`, `docs/notes/B7c.md` still has four discrepancies:
  1. Line 92 claims "the cache reads `getWeightTrend` through `features/body/index.ts`", whereas `tdee-cache.ts:33` calls `buildCheckInInput(day)` (which computes `weightTrend` directly, matching `B7c.md:49`; nothing in `checkin/` imports `getWeightTrend`).
  2. Line 47 claims `useCheckInDue()` checks "complete profile", whereas `due.ts:36-39` gates on `targets.mode === 'adaptive'`, `!settings.wellbeing.numbersLight`, and `settings.profile.lifeStage === 'none'` (matching `B7c.md:62-64`).
  3. Line 96 reports `2.4–5.1 ms` from jsdom `fake-indexeddb` without clarifying it was not measured in a real browser.
  4. Line 104 still contains `CI_PLACEHOLDER`.
- **Evidence:** `docs/notes/B7c.md:47, 92, 96, 104`, `tdee-cache.ts:1-63`, `due.ts:29-55`, `useProposal.test.ts:89-112`.
- **Suggested fix:** Update the note in the fix round after running CI.

---

## Deliverables & Story → Test Check

| # | Deliverable (`B7c.md`) | Status | Evidence |
|---|---|---|---|
| 1 | `/check-in` lazy route, no search params, mobile 1-col / desktop `max-w-[920px]` 2-card grid | Done | `routes.tsx:7-16`, `CheckInPage.tsx:189, 267`, `e2e/checkin-states.spec.ts:121-128` |
| 2 | `tdee:{day}` derived cache (`TDEE_CALC_VERSION`, inputs, `useTdee`); Progress side skipped per dispatch brief | Done (Progress deferred per brief) | `tdee-cache.ts:18-63`, `tdee-cache.test.ts:25-112`, `features/progress/` untouched |
| 3 | Due logic (`isCheckInDue`, `targetsStartDay`, `lastDecisionDay`), `useCheckInDue`, Today card `checkin.due` (order 10) | Partly done (midnight freeze: Issue 5) | `schedule.ts:29-58`, `due.ts:29-55`, `CheckInDueCard.tsx:7-28`, `targets/index.ts:32-37` |
| 4 | Proposal off render path (`proposeCheckIn(await buildCheckInInput(today))`), published `previousTdee` & unshifted `previousTargets`, clamp | Done | `useProposal.ts:48-85`, `useProposal.test.ts:25-47` |
| 5 | All conditional & special states with exact copy (`ok`, warm-up both paths, not adaptive, `adultTargetsOnly`, `lowBmi`, both `lifeStage` shapes, Numbers-light, `customSplit` + generic `invalid`, already checked in) | Partly done (Issues 3, 4, 6, 7) | `view.ts:49-129`, `StateCards.tsx:29-152`, `ProposalCards.tsx:42-175`, `LastCheckInCard.tsx:15-127`, `copy.ts:10-91` |
| 6 | Accept & Keep current (UUID `id`, no `status`, `note`, `unsafe` lines, `keepCurrent === null` disabled, `RecordTooLargeError` generic save error, announcement, focus `/today` h1, ≥ 5 s Undo toast) | Partly done (Issue 4 for `customSplit` error display; Issue 11 for note max length) | `decide.ts:21-56`, `useDecisionActions.ts:26-86`, `focus.ts:7-33`, `decide.test.ts:50-127` |
| 7 | Undo last check-in (confirm `AlertDialog`, removes only latest live `adaptive`, `v: 2` read-only) | Partly done (Issue 1 K33 `isPending` on dialog confirm button) | `decide.ts:99-105`, `LastCheckInCard.tsx:37-127`, `decide.test.ts:129-158` |
| 8 | Maintenance break (`GOAL_RULE.maintenanceBreakWeeks`, `addBackKcal`, Lose only, hidden in Numbers-light & life stages, 1 `putMany` + 1 Undo, Continue hides for visit) | Partly done (Issue 1 K33 `isPending` on Switch button) | `schedule.ts:75-100`, `decide.ts:62-91`, `MaintenanceBreakCard.tsx:16-93`, `CheckInPage.tsx:256-264` |
| 9 | WB-5 `LowIntakeCard` at top of page in both modes, reused not re-implemented | Done | `CheckInPage.tsx:9, 275`, PROBE 7b |
| 10 | "Why this number?" React Aria disclosure with inputs, clamp, `ruleVersion`, guarded for Numbers-light | Partly done (Issues 3, 10) | `WhyThisNumber.tsx:26-98` |
| 11 | Exports (`useTdee`, `useCheckInDue`), `checkin.due`, palette commands (omitting `keys`, module-level handler ref), `"Weekly check-in"` link in `ScheduleSections.tsx` | Partly done (Issue 2 palette handlers active on `LastCheckInCard`) | `targets/index.ts:5-68`, `commands.ts:9-36`, `handlers.ts:6-21`, `sections/ScheduleSections.tsx:52-56` |
| 12 | Hand-off note `docs/notes/B7c.md` with proposal timing | Partly done (Issue 12) | `docs/notes/B7c.md` |

**Story → test table (`docs/notes/B7c.md:28-43`):** Verified every listed test file and story ID against real tests. Unit totals match exactly (`82` tests: `schedule` 11, `decide` 13, `tdee-cache` 7, `view` 19, `useProposal` 5, `CheckInPage` 27). E2E totals match (`18` tests: 7 in `e2e/checkin-flow.spec.ts`, 11 in `e2e/checkin-states.spec.ts`; Tab-order skipped in WebKit as documented).

---

## Author's `ui/` Candidates, Core Proposals & Design Deviations

- **`ui/` candidate — `Disclosure`:** Agree with keeping RAC `Disclosure` local in `WhyThisNumber.tsx` until a second feature needs it, then extracting to `ui/Disclosure.tsx`.
- **Core proposals:** Agree with both nice-to-haves (`daysNeeded` on `ok` proposals' `inputs.adaptive`, and sharing `BELOW_BMR_NOTICE` / `WARNING_COPY` from one `targets/` module rather than duplicating them between `TargetsEditor.tsx` and `checkin/copy.ts`).
- **Design deviations:**
  - Today card staying visible during warm-up: matches `B7c.md` (fine as designed; follow-up optional).
  - Showing `useTdee` raw estimate ± SD in "What changed" and published clamped TDEE in "Why this number?": clear and labelled, no contradiction.
  - Extra `needsWeight` and `incompleteProfile` states: sensible defensive UX so users never see an empty screen.
  - Showing the proposal whenever `last === null` or `scheduleDue`, and `LastCheckInCard` when `last !== null && !scheduleDue`: matches the spec's state transitions cleanly (once Issue 2 gates the palette handlers on it too).
  - Skipping Tab-order E2E in WebKit (Safari default doesn't tab to buttons) and Chromium-only screenshots (WebKit CSP inline-style injection): justified and consistent with B7a2.

---

## Checked and Fine

- **Scope & imports (Focus 10):** Only `features/targets/checkin/**`, `features/targets/index.ts` (13 lines), `features/targets/sections/ScheduleSections.tsx` (6-line `"Weekly check-in"` link beside weekday Select, per dispatch brief), `e2e/checkin-{flow,states}.spec.ts`, `e2e/fixtures/checkin/data.ts`, and `docs/notes/B7c.md` changed. Zero edits under `app/`, `ui/`, `db/`, `sync/`, `packages/core/`, `features/progress/`, or `vitest.config.ts`. Zero `dexie` imports, zero circular `../index` imports, zero `customSplitMinimumKcal` recomputations, zero `breakScheduleWeeks` usage, zero barrel `@/ui` imports, zero hard-coded colours.
- **U1f & palette commands:** Base `15be32f` has `readonly keys?: string` in `app/contributions.ts`; all three commands omit `keys` cleanly.
- **Proposal clamping & unshifted base (Focus 1):** Verified `buildCheckInInput` passes published `dayTargets?.checkIn.tdee` and unshifted `dayTargets?.base`, producing `2,520 kcal` from a `2,400 kcal` published adaptive TDEE with a training-day shift active (`useProposal.test.ts:25-47`).
- **`tdee` cache contract (Focus 2):** Key `tdee:${day}`, input tables `[...NUTRITION_DAILY_INPUTS, 'bodyMetrics', 'checkIns', 'targets', 'settings']`, `TDEE_CALC_VERSION = NUTRITION_CALC * 1000 + BODY_CALC` (`3001`), returns `null` for incomplete profile, invalidates on weigh-in and diary edits, excludes manually incomplete days, and yields `2,721 ± 123 kcal` on the 21-day `science.md` vector (live EWMA trend weight, not fixed 90 kg's 2,725).
- **Due logic & cross-tab / synced reactivity (Focus 3):** Verified B1b Monday/Tuesday start examples, Keep current clearing the card, missed weeks showing one card with zero miss counting, and a two-tab Playwright probe confirming an `adaptive` write in Tab 2 clears Tab 1's Today card live without reload.
- **Warm-up data sources (Focus 4):** Verified `warmUpData` reads `proposal.adaptive` for `hold` and `useTdee(today)` for `ok` with `inputs.adaptive.status === 'hold'`, never reading `daysNeeded` from `inputs.adaptive` (never displays `undefined` or `NaN`), with no Accept button.
- **Stored decision rows & Undo safety (Focus 6 & 7):** Verified UUID `id`, no `status` key, trimmed `note` (`''` when empty), `unsafe` writes nothing and lists each reason, `keepCurrent === null` disables the button with `"There are no earlier targets to keep."`, `RecordTooLargeError` caught generically with no custom size guard, 8 s Undo toast removes only that record, `Undo last check-in` removes only the latest live `adaptive` record leaving `initial` and `goalChange` intact (verified in Playwright probe), and a seeded `v: 2` adaptive record shows `READ_ONLY_NOTICE` (`"Update Castiron to edit this"`) with Undo hidden and guarded in `undoLastCheckIn()`.
- **Maintenance break (Focus 8):** Verified `GOAL_RULE.maintenanceBreakWeeks` (12), `addBackKcal` extraction, Lose-only + hidden in Numbers-light & non-`none` life stages, atomic `putMany` + single-`putMany` Undo, and `"Continue current goal"` hiding for the visit only.
- **Numbers-light & WB-5 (Focus 9):** Verified in Playwright probe with BOTH `numbersLight: true` and 14-day low intake active simultaneously: `LowIntakeCard` renders its number-free variant at the top, the pause card renders with `/settings/wellbeing` link, axe is clean, and zero digits appear anywhere in `<main>` text or `aria-label`s.
- **Offline, Unicode, 320 px reflow & 44×44 touch targets:** Verified offline Accept with Unicode/emoji note (`日本語 🏋️ café`), zero horizontal overflow at `320×568` on both ready and warm-up states (`scrollWidth: 320 === innerWidth: 320`), and all interactive controls at `>= 44 px` height on 390×844 (`Why this number?` 44 px, `Accept` 44 px, `Keep current` 44 px).
- **URL validation (`_feature-common.md` §5):** `routes.tsx:12` uses plain `validateSearch: () => ({})` (no Zod); hand-edited `?junk=1&flow=%00&x=aaa...` opens `/check-in` cleanly.
- **F1 pitfalls checked:**
  - Heading order: clean (`h1` → `h2` → `h3`, no skips).
  - One write per user action & side effects only after write succeeds: verified in `decide.ts`, `useDecisionActions.ts`, `LastCheckInCard.tsx`, `MaintenanceBreakCard.tsx`.
  - Validate before storing & malformed `inputs` narrowing: verified (`addBackOf`, `decisionOf`, `@/db` Zod writes).
  - Every async state ends (`ErrorState` with Retry): verified in `useProposal.ts` and `CheckInPage.tsx:111-116`.
  - Reuse shared reads/math: verified (no re-implemented formulas or conversions).
  - Public exports match note (`useTdee`, `useCheckInDue` exported from `features/targets/index.ts`): verified.
  - E2E console guard: both specs import from `e2e/support/test.ts`, zero `allowedConsoleErrors`.
  - Busy buttons (K33): **failed** on `LastCheckInCard.tsx:112` and `MaintenanceBreakCard.tsx:78` (Issue 1).

---

## Unverified Items

1. **Real-iPhone behaviour (K5):** Proposal timing on a real iPhone Safari/Home Screen PWA, VoiceOver announcements (`"Targets updated to …"`), focus move to `/today` `<h1>` on iOS Safari, and iOS Full Keyboard Access Tab order are **unverified** (tested in Linux Playwright Chromium & WebKit only).
2. **Real-iPhone / macOS Safari `shell.spec.ts:133` focus behaviour:** The unrelated `desktop-webkit` focus `"inactive"` failure under Linux server load (K24) was not verified on macOS Safari.


---

## Re-review 1

VERDICT: PASS

- **Reviewer:** Gemini 4 Neon (High) — independent model family from author (`claude-sonnet-5-5`)
- **Branch / HEAD reviewed:** `Kav1n/b7c-checkin` at `2cc4ea7` (fix round 1 commits `a08442c` + `0a6136a`, note updates `3e2611b` + `2cc4ea7`, after coordinator integration merge `e972327` from `b594681`)
- **Diff reviewed:** `git diff 600f622..HEAD -- apps/web/src e2e docs/notes/B7c.md` (20 files, +714 / −105 lines; all 19 changed code/test files and `docs/notes/B7c.md` read in full)
- **Merge check:** `git merge-tree --write-tree Kav1n/feat-fitness-nutrition-app HEAD` exited `0` (clean tree `1160c361cf3c49d51ed7a702161b6513b1f1ec05`, zero conflicts)
- **Issue counts (new / remaining):** 0 blocker, 0 major, 0 minor, 1 nit (**12 / 12 prior issues FIXED**)

### Issue-by-Issue Verification

| # | Prior Sev | Status | Evidence (`file:line` + verification) |
|---:|---|---|---|
| 1 | major | **FIXED** | `LastCheckInCard.tsx:112` and `MaintenanceBreakCard.tsx:78` now use `isDisabled={busy}`; grep across `apps/web/src/features/targets/checkin/` confirms 0 `isPending` usages on any `<Button>` in production code. `CheckInPage.test.tsx:110-118` removed `'role-img-alt': { enabled: false }`. Component tests (`CheckInPage.test.tsx:574, 663`), E2E (`e2e/checkin-flow.spec.ts:177, 215`), and independent Playwright probes (`Issue 1a`, `1b`) all confirmed 0 orphaned `[role="img"]` nodes and clean `expectNoAxeViolations(page)` after Undo confirm and Switch to maintain. |
| 2 | major | **FIXED** | `CheckInPage.tsx:66-90, 98-119` gates `acceptProposal` and `keepProposal` on `decidable` (`checkIns !== undefined && !(last !== null && !scheduleDue)`), checks `current.busy` first, and politely announces `ALREADY_CHECKED_IN_COPY`, `CHECK_IN_LOADING_COPY`, or `CHECK_IN_BUSY_COPY` while writing nothing and staying on `/check-in`. Verified by `CheckInPage.test.tsx:597-616`, `e2e/checkin-flow.spec.ts:180-200`, and independent Playwright probes (`Issue 2a` already-checked-in: `"You've already checked in this week."`, 2 rows, `/check-in`; `Issue 2b` check-ins loading: `"Your weekly check-in is still loading."`, 1 row, `/check-in`; `Issue 2c` busy: `"Your check-in is being saved."`, `checkIns.put` called once). |
| 3 | minor | **FIXED** | `WhyThisNumber.tsx:35-36, 66-67` reads `Math.abs(inputs.goalResult.ratePctPerWeek)` and displays the weekly percentage only for `lose`/`gain` when `rate > 0`. Verified by `CheckInPage.test.tsx:206-215`, independent Playwright probes (`Issues 3a, 3b`: `Maintain` with stored `ratePctPerWeek: 0.5` renders `"Maintain"`; `Lose` renders `"Lose weight · 0.75% a week"`), and screenshots `.shots/B7c-rr/ready-{390,1440}.png`. |
| 4 | minor | **FIXED** | Extracted `DecisionFeedback.tsx:5-29` (`role="alert"` list for `unsafeLines` and `role="alert"` paragraph for `saveFailed`), shared by `decisionControls` (`CheckInPage.tsx:162`) and the `customSplit` `StateCard` (`CheckInPage.tsx:235`, `StateCards.tsx:141`). Verified by `CheckInPage.test.tsx:506-537` (failed save + retry, and `unsafe` lines) and independent Playwright probe (`Issue 4`: simulated `QuotaExceededError` on `"Accept balanced split"` shows `role="alert"` error, stays on `/check-in`, writes nothing). |
| 5 | minor | **FIXED** | Added `useToday.ts:12-59` (DST-safe next-midnight `setTimeout` + `visibilitychange` and `focus` listeners + unmount cleanup), used in `CheckInPage.tsx:36` and `due.ts:53`. `useProposal.ts:87-88` returns `LOADING` while `state.input.today !== today` so stale yesterday proposals can never be accepted. Verified by `useToday.test.ts` (3 tests), `CheckInPage.test.tsx:735-779` (midnight rollover + Accept stamps tomorrow + due card appears), and independent Playwright probe (`Issue 5`: `page.clock` at `23:59:50` fast-forwarded 20 s updated the effective date and stamped `effectiveFrom === tomorrow`). Follow-up for one shared `useCurrentDay` in `lib/` is listed in `docs/notes/B7c.md:125`. |
| 6 | minor | **FIXED** | Added `TitledCard.tsx:13-30` (`<section data-ui="card" aria-labelledby={titleId}>` with wrapping `break-words` `<h2>`, `ui/Card.tsx` untouched), used across `StateCards.tsx` (including warm-up at line 42) and `LastCheckInCard.tsx:67`. Verified by `e2e/checkin-flow.spec.ts:55-74` (Chromium + iPhone WebKit), independent Playwright probes (`Issues 6a, 6b, 6c`: zero clipping, zero ellipsis, zero horizontal overflow, and accessible `region` names preserved at both 390 px and 320 px across warm-up, `LastCheckInCard`, `MaintenanceBreakCard`, `InputsCard`, and `ProposedCard`), and `.shots/B7c-rr/warm-up-390.png`. Wrapping-title `ui/Card` candidate is listed in `docs/notes/B7c.md:126`. |
| 7 | minor | **FIXED** | `ProposalCards.tsx:53-57, 148` formats the effective date via `effectiveDayText(today, locale?)` using `new Intl.DateTimeFormat(locale, { month: 'short', day: 'numeric' }).format(dateFromDay(today))` instead of regex-stripping `plainDay(today)`. Verified by `format.test.ts:6-15` (`en-US`, `de-DE`, `fr-FR`), `e2e/checkin-states.spec.ts:195-209` (`de-DE`), and independent Playwright probes (`Issue 7`) across `en-US`, `de-DE`, and `fr-FR` (no weekday in any locale). |
| 8 | minor | **FIXED** | `view.test.ts:123-145` now passes a real in-bounds overflowing split (`{ proteinGPerKg: 4, fatPct: 80 }`) with unconditional assertions (`proposal` matches `{ status: 'invalid', reason: 'customSplit' }`, `fallback?.status === 'ok'`, `fallback` equals balanced `proposeCheckIn(...)`), plus a second test verifying non-`customSplit` invalid inputs (`heightCm: 0`) return `fallback === null`. Both assertions demonstrably fail if `useProposal.ts:37-39` is mutated to omit or mis-scope the fallback. |
| 9 | nit | **FIXED** | `ProposalCards.tsx:35-50` formats `weeklyRateText` signed with `{ minimumFractionDigits: 2, maximumFractionDigits: 2 }` and `${unit}/wk`, matching `content.md` §2.1 and B7a2's unexported `features/body/text.ts:17`. Verified by `format.test.ts:17-29`, `CheckInPage.test.tsx:226-233`, independent Playwright probes (`Issues 9a, 9b`: `−0.36 kg/wk`, `−0.80 lb/wk`), and `.shots/B7c-rr/ready-{390,1440}.png`. |
| 10 | nit | **FIXED** | `copy.ts:30-32` (`clampCopy(unit)`) formats `TDEE_RULE.minWeeklyLimitKcal` via `formatEnergy(..., unit)` (`100 kcal` / `418 kJ`), used in `WhyThisNumber.tsx:95`. Verified by `format.test.ts:31-38`, `CheckInPage.test.tsx:217-224`, and independent Playwright probe (`Issue 10`: `"Changes are limited to ±max(418 kJ, 5%) a week."`, zero `"kcal"` in disclosure). |
| 11 | nit | **FIXED** | `CheckInPage.tsx:3, 160` imports `NOTE_MAX` (`2000`) from `@castiron/core/schema` in the lazy `CheckInPage` chunk and passes `maxLength={NOTE_MAX}`. Fresh build + `npm run check:bundle` passes (`184.82 KB` gzip, zero Zod / `NOTE_MAX` / schema/tables in the initial route). Independent Playwright probe (`Issue 11`) confirmed `maxLength === 2000` and saved a 1,500-character note cleanly. |
| 12 | nit | **FIXED** | `docs/notes/B7c.md` corrected all four items: line 47 (`useCheckInDue()` gates, noting complete profile is not a gate), line 92 (`tdee-cache.ts` calls `buildCheckInInput(day)` and does not read `getWeightTrend`), line 96 (clarifies `2.4–5.1 ms` is jsdom `fake-indexeddb` compute time only), and lines 102–140 (`Fix round 1` table, required follow-ups, and real CI numbers replacing `CI_PLACEHOLDER`). |

### New Issues

#### 1. [nit] `apps/web/src/features/targets/checkin/CheckInPage.tsx:86-90` — Palette `idleReason` announces `"still loading"` when proposal loading ended in `state.status === 'error'`

- **What is wrong:** `idleReason` returns `CHECK_IN_LOADING_COPY` (`"Your weekly check-in is still loading."`) whenever `!decidable || view === null`. If `useProposal` fails (`state.status === 'error'`, so `<ErrorState />` is shown and `view === null`), running `"Accept check-in"` or `"Keep current targets"` from the palette announces `"Your weekly check-in is still loading."` rather than falling through to `"There is no check-in to accept/keep right now."` (it still safely writes nothing and does not navigate).
- **Evidence:** `CheckInPage.tsx:50-60, 86-90, 130-139`.
- **Proposed fix (non-blocking):** Guard the loading fallback on `state.status !== 'error'`:
  ```ts
  const idleReason = showingLast
    ? ALREADY_CHECKED_IN_COPY
    : state.status === 'error'
      ? null
      : !decidable || view === null
        ? CHECK_IN_LOADING_COPY
        : null;
  ```

### Check Results (`E2E_PORT=4955`, Linux build server, Node 26.14.0)

**Why full `npm run ci` was skipped:** Per coordinator ruling (2026-12-07 22:55), full CI was skipped in re-review 1 because the author's full `npm run ci` already ran on the server against the identical app code (`0a6136a`, at `3e2611b`: format, lint, typecheck, coverage with 174 files / 3,172 passed / `features/targets/checkin` `92.7%` lines, `test:scripts`, `build`, `check:bundle` `184.82 KB`, E2E 507 passed / 38 skipped / only the known unrelated K24 `iphone-webkit` `shell.spec.ts:133` failure, and `npm audit --audit-level=high` exit 0), and the coordinator runs full CI on the merged result.

| Check | Result | Details |
|---|---|---|
| `npm run format:check` | PASS (0) | All matched files clean |
| `npm run lint:changed` | PASS (0) | 37 changed files since `Kav1n/feat-fitness-nutrition-app`, 0 errors / 0 warnings |
| `npm run typecheck` | PASS (0) | All workspaces (`server`, `web`, `core`, `data`) + root + `e2e/tsconfig.json` |
| `npx vitest run apps/web/src/features/targets` | PASS (0) | **17 / 17** test files, **184 / 184** tests passed (22.81 s); covers all 101 `checkin/` unit/component tests |
| `rm -rf apps/web/dist && npm run build && npm run check:bundle` | PASS (0) | **184.82 KB gzip** (`537.78 KB` raw); `PASS: Within 200 KB gzip budget (15.18 KB headroom).` (`+0.73 KB` over integration `b594681`'s `184.09 KB`, well within `1.5 KB` limit; `+0.01 KB` over `fde6e09`). Entry chunk `index-HKfm7ym2.js` has zero Zod, zero `NOTE_MAX`, zero schema/tables, zero check-in copy, zero `tdee:`; `NOTE_MAX` lands in lazy `CheckInPage-Dli3gfax.js`. |
| `e2e/checkin-flow.spec.ts` (`desktop-chromium`) | PASS (0) | **10 / 10** passed (24.0 s) |
| `e2e/checkin-states.spec.ts` (`desktop-chromium`) | PASS (0) | **12 / 12** passed (19.5 s) |
| `e2e/checkin-flow.spec.ts` (`iphone-webkit`, `nice -n 10`) | PASS (0) | **10 / 10** passed (57.7 s) |
| `e2e/checkin-states.spec.ts` (`iphone-webkit`, `nice -n 10`) | PASS (0) | **11 passed, 1 skipped** (Tab-order skip in WebKit as documented) (46.7 s) |
| Independent Playwright regression probes (`/tmp/b7c-probe`, `desktop-chromium`) | PASS (0) | **17 / 17** probes passed covering Issues 1–11 (including loading/busy palette gating, simulated IDB write failure on `customSplit`, real-browser `page.clock` midnight rollover, `en-US`/`de-DE`/`fr-FR`, 390/320 px wrapping & accessible section names, `kJ`/`lb`, `NOTE_MAX=2000`) |

### Scope, Coverage & Visual Verification

- **Scope (`git diff --stat Kav1n/feat-fitness-nutrition-app...HEAD`):** 39 files total — only `apps/web/src/features/targets/checkin/**`, `features/targets/index.ts` (13 lines), `features/targets/sections/ScheduleSections.tsx` (6 lines), `e2e/checkin-{flow,states}.spec.ts`, `e2e/fixtures/checkin/data.ts`, and `docs/notes/B7c{,-review}.md`. Zero changes in `ui/`, `app/`, `lib/`, `db/`, `packages/core/`, `features/progress/`, `eslint.config.js`, `vitest.config.ts`, or `package.json`. Deliverable 2 (`features/progress/`) remains intentionally deferred to B7b.
- **Coverage:** Targets threshold (`80%` lines) holds comfortably (`features/targets/checkin` `92.7%` lines / `90.41%` statements in author's server coverage run on identical app code `0a6136a`, up from `88.91%`, with new tests covering `DecisionFeedback`, `useToday`, `format`, `useProposal.ts:37`, `LastCheckInCard` undo errors, and `MaintenanceBreakCard` error/refusal paths).
- **Screenshots (`.shots/B7c-rr/`):** Captured and visually inspected:
  - `warm-up-390.png` (390×844): matches design system and `body.md` Route 3; `"Adaptive expenditure is warming up"` wraps cleanly across two lines with zero clipping or ellipsis, coverage checklist and calm copy clear, no Accept button.
  - `ready-390.png` (390×844, `"Why this number?"` expanded): single-column stack matches `body.md` Route 3; signed 2-decimal `−0.36 kg/wk`, `2,251 kcal`, `2,721 ± 123 kcal`, `Goal Maintain` (no percentage), `Rule version 3`, clamp copy, neutral diff table, optional note, full-width primary/secondary buttons.
  - `ready-1440.png` (1440×900, `"Why this number?"` expanded): centered `max-w-[920px]` two-column comparison layout matches `body.md` Route 3 desktop spec with clean dark tokens, tabular numerals, zero clipping, and zero horizontal overflow.
