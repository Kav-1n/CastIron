# NAV-A Part 3 review (`Kav1n/nav-a-headers`, `b26d350`)

- **Verdict:** **PASS WITH NITS**
- **Counts:** `0 blocking, 0 major, 3 minor, 2 nit`
- **Reviewed tip:** `b26d35042debb3ce111c773556fc7be46a574aee` (`825edb4` P9, `fe34297` clean merge of batch 15b
  `8a02a8b`, `b26d350` review fixes, tests and note)
- **Scope:** P9 phone "+" and Add sheet on Train, Progress overview (`/progress`) and More; shared `MORE_ADD_ACTIONS`
  in the desktop palette; Part 2 review fixes (`4687a83`).
- **Part 3 file inventory vs note table:** Every file changed across `825edb4`, `fe34297` (zero manual conflict edits)
  and `b26d350` (16 files total) is named in `docs/notes/NAV-A.md:248-265`. None are missing (6 entries omit the
  `apps/web/src/` prefix).

---

## Findings

### 1. Minor — Double `quietChunk` wrap and silent dead button when offline without a controlling SW

- **Location:** `apps/web/src/app/PhoneAddMenu.tsx:42-43`, `:49-63`, `:103-115`
- **Details:** `loadSheet` wraps the dynamic import in `quietChunk(...)` (`:42`) and passes it to `retryableLazy(...)`
  (`:43`), which wraps its argument in `quietChunk` a second time (`apps/web/src/lib/quietLazy.ts:147`). When the
  Service Worker is active (normal installed PWA; `sw.ts:73`), `PhoneAddSheetBody-*.js` loads cleanly from the SW
  precache with 0 errors. However, if the user taps "+" offline with nothing cached (e.g. first visit before SW
  precache finishes, or `serviceWorkers: 'block'`), the double wrap delays failure to `3 s` (`2 × 1500 ms`), logs
  four `console.error` lines (`Failed to load resource` ×2 from `onPressStart` preload + lazy import; `TypeError:
  Importing a module script failed.` ×2 from the error boundary), and `SheetChunkBoundary` silently clears `open` to
  `false` with no toast or message. Coming back online and tapping again recovers via `attempt + 1`.
- **Why it matters:** `SheetChunkBoundary`'s stated purpose (`PhoneAddMenu.tsx:46`) is handling "offline with nothing
  cached", yet in that state the user sees a silent dead button for 3 seconds.
- **Suggested fix:** Pass `() => import('./PhoneAddSheetBody')` directly to `retryableLazy` (avoiding double
  `quietChunk`), skip `preload` when `navigator.onLine === false` (or let `loadSheet` only run on `retryableLazy`),
  and show an error toast (e.g. `pushToast({ variant: 'error', message: ... })`) inside `SheetChunkBoundary.onError`.

### 2. Minor — `Sheet` has no swipe-down dismiss gesture, contradicting iPhone checklist step 4

- **Location:** `apps/web/src/ui/Dialog.tsx:240-288`, `docs/notes/NAV-A.md:438-439`
- **Details:** `Sheet` renders a decorative top grab handle (`Dialog.tsx:254-256`) and relies on React Aria
  `ModalOverlay` (`isDismissable={true}`), which supports tapping the scrim outside, Escape and Close, but implements
  no touch/pointer swipe-down handler. Verified on `iphone-webkit`: downward touch/pointer drag on the handle leaves
  the sheet open (`stillVisibleAfterTouchSwipe: true`, `stillVisibleAfterPointerDrag: true`), whereas tapping outside
  closes it (`stillVisibleAfterTapOutside: false`).
- **Why it matters:** `docs/notes/NAV-A.md:438-439` instructs Kavin on his iPhone to *"swipe the sheet down (or tap
  outside it): it closes"*; swiping the visible handle does nothing and will look broken.
- **Suggested fix:** Either add a small touch/pointer swipe-down-to-close handler to `Sheet` (when scrollTop is 0), or
  if shared `Sheet` gestures are deferred, update `docs/notes/NAV-A.md:438-439` to *"tap outside it (or tap Close)"*.

### 3. Minor — Three lazy-only lucide icons imported eagerly (`+1.81 KB` gzip eager delta)

- **Location:** `apps/web/src/app/PhoneAddMenu.tsx:15,30-40`, `docs/notes/NAV-A.md:395`
- **Details:** Comparing `npm run check:bundle` on base `8a02a8b` (`187.76 KB` gzip, `12.24 KB` headroom) vs tip
  `b26d350` (`189.57 KB` gzip, `10.43 KB` headroom) shows NAV-A Part 3 alone adds **`+1.81 KB` gzip** (`+3.04 KB`
  raw) — none of the headroom drop came from batch 15b, contrary to `docs/notes/NAV-A.md:395`. Neither `PhoneAddMenu`
  nor `commands.tsx` renders `MORE_ADD_ACTIONS[i].icon`; only lazy `PhoneAddSheetBody.tsx` does.
- **Why it matters:** Batch 16 has ~10.43 KB of eager gzip headroom left across many branches; pulling `Camera`,
  `ClipboardCheck` and `Ruler` into the initial bundle spends ~0.7–0.8 KB gzip unnecessarily.
- **Suggested fix:** Drop `icon` from eager `MORE_ADD_ACTIONS` (keep `{ id, label, to, showWhen }`) and resolve the
  three icons by `id` inside lazy `PhoneAddSheetBody.tsx`. Correct `docs/notes/NAV-A.md:395` to cite `+1.81 KB` vs
  `8a02a8b`.

### 4. Nit — Minor inaccuracies in Part 3 note wording

- **Location:** `docs/notes/NAV-A.md:209`, `:250-264`, `:380`
- **Details:** Line 209 says *"On those tabs it comes after the sync badge; on More it comes after P8's gear"*, but
  Train and Progress have no sync badge on their title row (only More and Today do). Line 380 says *"Train's header has
  two rows at 200%"*, whereas Train's title and "+" stay on one row at both `390×844` and `320×568` at 200% text (the
  extra 16 px height at the bottom is the pre-existing `gap-y-2` above the hidden desktop `<nav>` in `actions`).
- **Suggested fix:** Reword lines 209 and 380 for accuracy; optionally add the `apps/web/src/` prefix to all code paths
  in the Part 3 table (`:250-264`).

### 5. Nit — `PhoneAddSheetBody` command-registration asymmetry and legacy `body/index.ts` command label

- **Location:** `apps/web/src/app/PhoneAddSheetBody.tsx:112`, `apps/web/src/features/body/index.ts:33`
- **Details:** `commands.tsx:673` includes each `MORE_ADD_ACTIONS` entry only when its feature registered a command
  with that ID, whereas `PhoneAddSheetBody.tsx:112` renders `visibleMoreAddActions(checkInDue)` unconditionally (safe
  in the full app where every feature is registered). Also `body/index.ts:33` still registers `label: 'Progress photos'`
  (asserted in `body/TodayCard.test.tsx:164`); `commands.tsx:672-683` overrides it with `'Add progress photo'`.
- **Suggested fix:** Optional cleanup when moving `MORE_ADD_ACTIONS` to feature contributions (already in Follow-ups).

---

## Soundness answers (2a–2h)

### 2a. The "+" button and header fit (`iphone-webkit` and `desktop-chromium`)

Measured live on `iphone-webkit` across Train (`/train`), Progress (`/progress`) and More (`/more`) at `390×844` and
`320×568`, light and dark, `100%` and `200%` text (24 configurations):

| Tab | Viewport / text | Header height | Pinned | "+" box | Header overflow | Title clipped | Overlap | Wrapped |
|---|---|---|---|---|---|---|---|---|
| `/train` | `390×844` / 100% | `77.0 px` | `true` | `44 × 44` | `0` | No | No | No |
| `/train` | `390×844` / 200% | `122.3 px` | `true` | `44 × 44` | `0` | No | No | No |
| `/train` | `320×568` / 100% | `77.0 px` | `true` | `44 × 44` | `0` | No | No | No |
| `/train` | `320×568` / 200% | `122.3 px` | `true` | `44 × 44` | `0` | No | No | No |
| `/progress` | `390×844` / 100% | `123.0 px` | `true` | `44 × 44` | `0` | No | No | No |
| `/progress` | `390×844` / 200% | `169.8 px` | `true` | `44 × 44` | `0` | No | No | No |
| `/progress` | `320×568` / 100% | `123.0 px` | `true` | `44 × 44` | `0` | No | No | No |
| `/progress` | `320×568` / 200% | `169.8 px` | `false` | `44 × 44` | `0` | No | No | No |
| `/more` | `390×844` / 100% | `69.0 px` | `true` | `44 × 44` | `0` | No | No | No |
| `/more` | `390×844` / 200% | `101.8 px` | `true` | `44 × 44` | `0` | No | No | No |
| `/more` | `320×568` / 100% | `69.0 px` | `true` | `44 × 44` | `0` | No | No | No |
| `/more` | `320×568` / 200% | `153.8 px` | `false` | `44 × 44` | `0` | No | No | Yes (row 2) |

- **Semantics (`PhoneAddMenu.tsx:82-102`):** Real `<button>` (`IconButton`, `variant="tinted"`), `aria-label="Add"`,
  `aria-haspopup="dialog"`, `aria-expanded` toggles `false` → `true` → `false`.
- **Focus ring & contrast (`styles.css:107-110`, `tokens.css:153,284`):** `2px solid var(--focus-ring)` with `2px`
  offset. Light: `#6046b8` against header `#f3f5f8` = **6.27:1** and against button `#f0ecfc` = **5.91:1** (icon
  **7.05:1**). Dark: `#c4b5fd` against header `#0e1116` = **10.24:1** and against button `#241d3d` = **8.63:1** (icon
  **9.19:1**). All well above WCAG 2.2 3:1.
- **Zero overlap / zero clipping:** Across all 24 states, no control overlaps `<h1>` or any sibling (sync badge, gear
  and "+" on More are all `44 × 44` with `4 px` gap at 100% and `8 px` at 200%), `h1Clipped === false`, and header
  overflow is `0`.
- **Absence where disallowed:** Verified `0` `[data-phone-add]` and `0` header `"Add"` buttons on `/today`, `/food`,
  `/progress/strength`, `/progress/volume` and `/progress/nutrition`. On `desktop-chromium` at `1024×768` and
  `1440×900`, the header "+" is hidden (`statusHideOnDesktop: true`, `lg:hidden`) on Train, Progress and More, and the
  sidebar `+ Add` button is visible and unchanged.

### 2b. The Add sheet (`iphone-webkit`)

- **Quick actions parity (`PhoneAddSheetBody.tsx:96-104`):** Live DOM comparison between `/today` and the Add sheet
  confirmed exact match on all 6 labels, SVG icon paths (`exactIconMatch: true`) and order: `Log food`, `Quick add`,
  `+ Water`, `Scan barcode`, `Start workout`, `Log weight`. `AddActionButton` (`:28-51`) calls `action.useLabel?.()`,
  matching Today's `"Resume workout"` when a workout is active.
- **Weekly check-in gating (`PhoneAddSheetBody.tsx:66-68,73,112`):** Without a due check-in, `More to log` shows
  `['Log measurement', 'Add progress photo']`. With a seeded due adaptive check-in (`checkInWeekday` = today, initial
  check-in 20 days ago), `More to log` shows `['Weekly check-in', 'Log measurement', 'Add progress photo']` and tapping
  `Weekly check-in` closes the sheet and lands on `/check-in`.
- **Row heights:** Quick action buttons measured `44 px`; `More to log` rows measured `48 px` (all `>= 44 px`).
- **Focus & keyboard:** Verified in `e2e/nav-headers.spec.ts` and `PhoneAddMenu.test.tsx`: Enter opens the sheet, focus
  moves inside, Tab and Shift+Tab stay trapped inside, and Escape or Close (`Close Add`) closes the sheet and returns
  focus to "+" with `aria-expanded="false"`.
- **Touch dismiss (`iphone-webkit`):** Tap outside on the backdrop scrim closes the sheet
  (`stillVisibleAfterTapOutside: false`). Swipe down on the grab handle does **not** close it (see Finding 2).
- **Action destinations & sheet-closes-first (`PhoneAddSheetBody.tsx:83-86`):** Every action closes the sheet first,
  then navigates (`Log food` → `/food/<day>/add?tab=recent`, `Quick add` → `/food/<day>/add?tab=quick`, `Scan barcode`
  → `/food/<day>/scan`, `Log weight` → `/body` with `Log weigh-in` dialog, `Start workout` → `/train/workout/...` or
  `/train?start=1`, `Weekly check-in` → `/check-in`, `Log measurement` → `/body` with measurement dialog,
  `Add progress photo` → `/body/photos`).
- **`+ Water` confirmation:** On Today, `+ Water` logs the first preset in place and shows toast `"+250 ml water added"`
  with `Undo` (while Today's Water card also updates). From Train's Add sheet, `+ Water` closes the sheet, stays on
  `/train`, and shows the exact same `"+250 ml water added"` + `Undo` toast confirmation.

### 2c. Tap-count verification (`390×844`)

| Job | From | Before P9 | After P9 | Change |
|---|---|---|---|---|
| Today's quick actions (non-Start) | Train, Progress, More | 2 (Today → action) | **2** ("+" → action) | 0 |
| Start workout | Train | 1 (Train's own CTA) | **1** (unchanged); 2 via "+" | 0 |
| Start workout | Progress, More | 2 (Today/Train → Start) | **2** ("+" → Start workout) | 0 |
| Log measurement | Train, Progress | 3 (More → Body & Weight → Log) | **2** ("+" → Log measurement) | **-1** |
| Log measurement | More | 2 (Body & Weight → Log) | **2** ("+" or Body & Weight) | 0 |
| Add progress photo | Train, Progress | 2 + Add photo = 3 | **2** + Add photo = **3** | 0 |
| Add progress photo | More | 1 + Add photo = 2 | **1** + Add photo = **2** (row kept) | 0 |
| Weekly check-in (when due) | Train, Progress, More | 2 (Today → Review) | **2** ("+" → Weekly check-in) | 0 |

No tap count rises. Back links, Train's Start buttons, Today's quick actions and More's list rows all remain intact.

### 2d. Train header height and More (200%) wrapping

- **Train sticky header (`iphone-webkit`):**
  - `390×844` @ 100%: `61.9 px` (`8a02a8b`) → **`77.0 px`** (`b26d350`, `+15.1 px`, 9.1% of 844 px, `pinned="true"`).
  - `320×568` @ 100%: `61.9 px` (`8a02a8b`) → **`77.0 px`** (`b26d350`, `+15.1 px`, 13.6% of 568 px, `pinned="true"`).
  - `390×844` & `320×568` @ 200%: **`122.3 px`** before and after (`+0.0 px`, `pinned="true"`).
  - **Judgement vs Kavin's rule:** Acceptable. The `+15.1 px` at 100% comes solely from the `44 × 44` "+" button
    matching the rest of the phone headers (`More` is `69 px`; Train's extra `8 px` is pre-existing `gap-y-2` above the
    hidden desktop `<nav>` in `TrainHubPage.tsx:315-349`). Primary actions (`Start Upper A`, `Start empty workout`,
    quick-access tiles) stay above the fold with zero extra scroll or taps, well under the 25% pin cap.
- **More at `320×568` / 200% and K60 `e2e/page-header.spec.ts:41`:**
  - Measured at `320×568` / 200%: `header` padding `px-4` doubles to `32 px` each side (`rowClientWidth = 256 px`);
    `"More"` text width is `100.8 px`; title-to-slot `gap-x-2` doubles to `16 px`; the 3 controls in `MoreHub.tsx:202`
    use `gap-1` (`8 px` at 200%), totaling `148 px`. `100.8 + 16 + 148 = 264.8 px > 256 px` (over by `8.8 px`), so
    `PageHeader` wraps the status group cleanly onto row 2 (`headerHeight: 153.8 px`, `pinned="false"`).
  - **Fair change, not a loosened test:** The P9 brief explicitly allows a second header row at 200% text, and
    `e2e/page-header.spec.ts:28-33` already uses `expectStatus: true` for `Account (200%)`. K60 still asserts single-
    line title, zero overflow, zero broken words, status inside title group, `clearOfH1`, and `>= 44 px` targets. At
    100% text (`320×568`) and 200% text (`390×844`), More stays on row 1.
  - **Could a better layout keep row 1?** Fixed-px spacing (`gap-[4px]` in `MoreHub.tsx:202` alone yields `100.8 + 16 +
    140 = 256.8 px`, still `0.8 px` over; pairing it with fixed `gap-x-[8px]` or `px-[16px]` in `PageHeader.tsx` would
    fit at `248.8 <= 256 px`), but avoiding edits to `PageHeader.tsx` keeps clean separation from `NAV-B` and follows
    `PageHeader`'s intentional 200% wrap rule.

### 2e. Offline lazy chunk (`iphone-webkit`)

- **With Service Worker active (`navigator.serviceWorker.ready` + `controller !== null`, `sw.ts:73`):**
  `PhoneAddSheetBody-Chpi4JL1.js` is in the SW precache. Going offline (`context.setOffline(true)`) before the first
  tap on "+" and tapping "+" opens the Add sheet immediately (`dialogVisibleOffline: true`) with **0 console errors**
  and **0 page errors**.
- **Without Service Worker (`serviceWorkers: 'block'` or before SW precache completes):** Tapping "+" offline hits the
  double `quietChunk` wrap (`PhoneAddMenu.tsx:42-43` + `quietLazy.ts:147`), waits 3 s, logs 4 `console.error` lines,
  and resets silently with no toast (`dialogVisibleOffline: false`, `aria-expanded="false"`). Going back online and
  tapping "+" recovers (`dialogVisibleAfterOnline: true`). See Finding 1.

### 2f. Slot context (`ui/PhoneAddSlot.tsx`, `Shell.tsx`)

- **Soundness:** `PHONE_ADD_MENU = <PhoneAddMenu />` (`PhoneAddMenu.tsx:124`) is a module-constant immutable element,
  so `PhoneAddSlotContext.Provider` never triggers consumer re-render loops. Navigating between `/train`, `/progress`
  and `/more` unmounts the previous page's `PhoneAddMenu` fiber and mounts a fresh one (no stale `open`/`opener` state).
  Context propagates cleanly across lazy route chunks, `Suspense` and `ErrorBoundary`.
- **Import boundaries:** `git grep` across `apps/web/src/features/` and `apps/web/src/ui/` shows zero runtime imports
  of `@/app` (only compile-time `import type` from `@/app/contributions` in `features/`, zero in `ui/`).
- **`Shell.tsx` diff:** Strictly the two imports (`Shell.tsx:35,40`) and `<PhoneAddSlotContext.Provider
  value={PHONE_ADD_MENU}>` wrapping `<Outlet />` (`Shell.tsx:596-598`).

### 2g. Desktop palette (`commands.tsx`) and `"Progress photos"` grep

- **Desktop `+ Add` order (`desktop-chromium`):** Verified live in the palette `Actions` group:
  `Log food`, `Quick add`, `+ Water`, `Scan barcode`, `Start workout`, `Log weight`, `Weekly check-in`,
  `Log measurement`, `Add progress photo`. Exact same words and order as the phone Add sheet (with `Weekly check-in`
  always listed in the palette by design; pre-existing nuance: `commands.tsx:656` reads static `action.label` rather
  than `action.useLabel?.()` during an active workout).
- **Codebase grep for `"Progress photos"`:**
  - **Screen/nav/card/export titles (appropriately unchanged):** `MoreHub.tsx:49` (`Progress Photos`),
    `BodyPage.tsx:140,146`, `PhotosPage.tsx:97,151`, `DataPage.tsx:488`, `Account`/`Settings` privacy copy,
    `e2e/body-photos.spec.ts`, `e2e/data-portability.spec.ts:122`, `e2e/journeys/progress-body.spec.ts:121`,
    `e2e/visual/nav.visual.ts:305,1112,1117,1120` (all check the `<h1>`, More row or Body link — none search the
    command palette for `"Progress photos"`), `docs/guide/*`, `docs/design/*`, `docs/qa/*`.
  - **Feature command registration (still old label, overridden by palette):** `apps/web/src/features/body/index.ts:33`
    (`label: 'Progress photos'`) and `apps/web/src/features/body/TodayCard.test.tsx:164`. In the rendered palette,
    `commands.tsx:672-683` wins and exposes `'Add progress photo'` (verified by `commands.dedupe.test.tsx:80`).

### 2h. Test quality

- **`e2e/nav-headers.spec.ts` (22 P9 tests):** Checks genuine behaviour — live comparison against Today's Quick actions,
  dialog visibility + heading + `>= 44 px` row heights, 2-tap flows closing the sheet first and checking destination
  URL/dialogs across 5 quick actions × 3 tabs, full keyboard lifecycle (Enter, focus inside, Tab/Shift+Tab trap, Escape
  focus return), Close focus return, negative guards (Today, Food, desktop `1440×900`), and 320 px / 200% sheet fit.
  (Minor coverage note: `+ Water`, `Log measurement`, `Add progress photo` and seeded `Weekly check-in` are verified in
  unit tests and our review probe rather than in `nav-headers.spec.ts`.)
- **`PhoneAddMenu.test.tsx` (9 tests) & `commands.dedupe.test.tsx` (2 tests):** Both are meaningful and non-tautological
  (real `TodayPage` parity, `useCheckInDue` toggle, ARIA & focus return, close-before-navigate, slot context, palette
  order/dedupe/navigation).
- **`e2e/a11y/keyboard.spec.ts:551` (Q4-BUG-3):** Now a plain `test(...)` (comment updated); passes on both
  `desktop-chromium` and `iphone-webkit`.

---

## Step 3: Break-and-revert verification

1. **Slot & More "+" (`Shell.tsx` + `MoreHub.tsx`):**
   - **Break:** Set `PhoneAddSlotContext.Provider` to `value={null}` (`Shell.tsx:596`), removed `<PhoneAddMenu />`
     (`MoreHub.tsx:219`), rebuilt.
   - **Broken run (`iphone-webkit`, load `57.80`):** `e2e/nav-headers.spec.ts -g "NAV-A P9.*opens the Add sheet"` →
     **0 passed, 3 failed** (`/train`, `/progress`, `/more` all fail `toBeInViewport`).
   - **Restored (`git diff` = 0 bytes, rebuilt `b26d350`, load `57.64`):** full `e2e/nav-headers.spec.ts -g "NAV-A P9"`
     (`iphone-webkit`) → **22 passed, 0 failed** (`2.1m`).
2. **Weekly check-in filter (`PhoneAddSheetBody.tsx`):**
   - **Break:** Made `visibleMoreAddActions` (`PhoneAddSheetBody.tsx:67`) always return `MORE_ADD_ACTIONS`.
   - **Broken run (load `60.57`):** `PhoneAddMenu.test.tsx` → **7 passed, 2 failed** (`visibleMoreAddActions(false)` and
     rendered sheet quick-actions test).
   - **Restored (`git diff` = 0 bytes, load `60.28`):** `PhoneAddMenu.test.tsx` → **9 passed, 0 failed**.

---

## Step 4: Batch 16 merge fit (`origin/Kav1n/nav-b-back`, `b03065d`)

- Merged `origin/Kav1n/nav-b-back` (`b03065d4aabb7d1d9ddd2a96223c6f6ed4a221ae`) onto throwaway `tmp/nav-a-b16-fit` from
  `Kav1n/nav-a-p9-review` (`b26d350`).
- **Conflicts:** `PageHeader.tsx` and `Shell.test.tsx` auto-merged cleanly (0 conflicts). Only `Shell.tsx` conflicted
  on two adjacent import blocks (`:35-48`), resolved trivially by keeping both imports in each block
  (`NavBackContext`/`useNavPrevious` + `PhoneAddSlotContext`; `navStackFor`/`NavStack` + `PHONE_ADD_MENU`).
- **Verification on merged branch:**
  - `npm run typecheck` (load `56.18`): **PASS**
  - `npm run build` (load `61.25`): **PASS**
  - `e2e/nav-headers.spec.ts` (`desktop-chromium`, load `59.63`): **36 passed, 0 failed, 0 skipped** (`1.3m`)
  - `e2e/nav-back.spec.ts` (`desktop-chromium`, load `47.32`): **10 passed, 0 failed, 1 skipped** (`3.0m`; skipped test
    is the mobile-only `[NAV-B P7]` number-pad test)
- Throwaway branch `tmp/nav-a-b16-fit` deleted afterwards.

---

## Step 7: Pictures

- **Author captures** (`/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ui-refresh-a/.shots/NAV-A-P9/`, read-only):
  Inspected `after/` screenshots for Train, Progress, More, Today and Food across 390/320, light/dark, 100%/200%,
  closed and open. All match the note visually with clean contrast, zero overlap, zero clipping, and clean 320/200%
  sheet reflow (only note text lines 209 and 380 had minor wording slips; see Finding 4).
- **Independent review captures** (`.shots/NAV-A-P9-review/`, 21 PNGs, visually verified):
  - `{train,progress,more}__390-100-{light,dark}-{closed,open}.png` (12 PNGs)
  - `{train,progress,more}__320-200-light-{closed,open}.png` (6 PNGs)
  - `train__offline-sw-tap.png` (sheet opens from SW cache), `train__offline-nosw-tap.png` (no-SW silent reset)
  - `train__1440-900-light.png` (desktop layout with sidebar `+ Add`, no header "+")

---

## Commands run (with 1-minute load average)

| Command | Load | Result |
|---|---|---|
| `npx prettier --check` (16 Part 3 files) | n/a | **PASS** (0 unformatted) |
| Added lines `> 120` chars (`8a02a8b..HEAD` Part 3 files) | n/a | **PASS** (0 lines > 120 chars) |
| `npm run build` (`b26d350`) | `73.26` | **PASS** |
| `npm run check:bundle` (`b26d350`) | `73.26` | **PASS** (`189.57 KB` gzip; `10.43 KB` headroom) |
| `npm run build` + `check:bundle` (`8a02a8b` base) | `61.00` | **PASS** (`187.76 KB` gzip; `+1.81 KB` delta) |
| `npm run typecheck` | `86.52` | **PASS** |
| `LINT_BASE=8a02a8b npm run lint:changed` | `81.92` | **PASS** (22 files) |
| `vitest --maxWorkers=2` (6 files: PhoneAddMenu..TodayPage) | `81.05` | **59 passed, 0 failed** |
| `vitest --maxWorkers=2` (`OverviewPage.test.tsx`) | `85.25` | **19 passed, 0 failed** (78/78 total) |
| `e2e/nav-headers.spec.ts` (`desktop-chromium`) | `78.06` | **36 passed, 0 failed, 0 skipped** (`1.9m`) |
| `e2e/nav-headers.spec.ts` (`iphone-webkit`) | `68.30` | **36 passed, 0 failed, 0 skipped** (`3.3m`) |
| `e2e/a11y/keyboard.spec.ts` (`desktop-chromium`) | `75.70` | **6 passed, 0 failed, 0 skipped** (`51.2s`) |
| `e2e/a11y/keyboard.spec.ts` (`iphone-webkit`) | `68.96` | **5 passed, 1 failed** (Q4-BUG-3 PASS; `:328`*) |
| `keyboard.spec.ts -g "workout start"` (`iphone-webkit`) | `72.13` | **0 passed, 1 failed** (rerun; same `:328`*) |
| `keyboard.spec.ts -g "workout start"` (`8a02a8b`, webkit) | `52.42` | **0 passed, 1 failed** (pre-existing on base*) |
| `e2e/page-header.spec.ts` (`iphone-webkit`) | `71.29` | **2 passed, 0 failed, 0 skipped** (`51.3s`) |
| `e2e/page-header.spec.ts` (`desktop-chromium`) | `69.11` | **2 passed, 0 failed, 0 skipped** (`35.8s`) |
| `e2e/shell.spec.ts` (`desktop-chromium`) | `73.49` | **26 passed, 0 failed, 0 skipped** (`2.2m`) |
| `e2e/training-hub-layout.spec.ts` (`desktop-chromium`) | `78.31` | **6 passed, 0 failed, 0 skipped** (`34.7s`) |
| `e2e/progress-overview.spec.ts` (`desktop-chromium`) | `80.70` | **13 passed, 0 failed, 0 skipped** (`1.9m`) |
| `e2e/ui-refresh-today.spec.ts` (`desktop-chromium`, run 1) | `66.28` | Timed out at 600 s (`EXIT 124`, 3rd CLS test) |
| `e2e/ui-refresh-today.spec.ts` (`desktop-chromium`, rerun) | `38.59` | **10 passed, 0 failed, 0 skipped** (`10.4m`) |
| Break #1 (`Shell` null + `MoreHub` no `+`, webkit) | `57.80` | **0/3 failed** → restored **22/22** (`57.64`) |
| Break #2 (`PhoneAddSheetBody` unfiltered, Vitest) | `60.57` | **7/9 (2 fail)** → restored **9/9** (`60.28`) |
| Step 4 merged (`nav-b-back` `b03065d`): typecheck / build | `56.18` / `61.25` | **PASS** / **PASS** |
| Step 4 merged: `nav-headers` / `nav-back` (chromium) | `59.63` / `47.32` | **36/36** / **10 pass, 1 skip** |

`*` `e2e/a11y/keyboard.spec.ts:328` fails identically on base `8a02a8b` (WebKit mid-transition focus-outline colour
contrast on `/today` / keypad, unrelated to NAV-A); Q4-BUG-3 (`keyboard.spec.ts:551`) passes on both engines.
Vitest 6-file list: `PhoneAddMenu`, `commands.dedupe`, `commands`, `Shell`, `SyncBadge`, `TodayPage`.
