# NAV-1 — Navigation review of the preview (42f749b)

## Summary for Kavin

You said the app is not easy to navigate. I walked every page at phone and desktop size and counted the taps for 31
everyday jobs. The common jobs are already short: a set during a workout takes 2 taps from any page, a recent food
from Today 2, and Today's "Start workout" button 1. The problems are getting lost and getting back, not long paths.

**The four biggest problems**

1. **Some pages have no way back.** Body, Targets, the weekly check-in, the main Settings page, and the custom food,
   recipe and saved meal lists have no back button on the phone. The Home Screen app has no browser back button.
2. **The Food tab opens on numbers, not on logging.** On the phone the first screen is the calorie ring, macro bars
   and week strip, so every food log from the Food tab starts with a scroll.
3. **Back goes to a fixed place, at the top of the page.** Back from a workout opened on Train lands on the History
   list; back from the workout screen opened on Today lands on Train; back to a long list starts at the top again,
   and this week's History filters would be cleared too. The check-in, opened from Today, lights up the More tab.
4. **Exercise history is buried.** Your bench press records take Train, Exercises, typing the name and a tap, and
   then a scroll past a large muscle diagram, on phone and laptop. On the phone, a running or past workout has no
   way to open an exercise's history yet (on a laptop it already shows beside the workout).

**The proposed fixes** (phone / desktop taps; "iPhone check" means I need you to try it on your iPhone). P1 to P8
add up to about two and a half days of building.

- **P1. Add, Scan and Quick add at the top of the Food tab (phone).** Recent food 3 + scroll → 2; scan 2 + scroll →
  1; quick add 3 + scroll → 2. Desktop is already 1–2 after this week. About 2 hours. Risk: a crowded title row at
  large text sizes. iPhone check: no.
- **P2. A back button on every page that is not a main tab, named after where it goes ("‹ More").** Dead end → 1
  tap on the phone; desktop unchanged. 2–3 hours. Risk: low. iPhone check: yes, do the edge swipe and Back work in
  the Home Screen app.
- **P3. Back returns to the page you came from, at the same spot, with History filters kept.** Back from a workout
  opened on Train 2 → 1; back to History lands on your row, not the top. About half a day. Risk: medium; browsers do
  not tell the app where you came from, and in the Home Screen app one Back too many could close the app.
  iPhone check: yes.
- **P4. Resume on the Train page and the floating bar everywhere: already done this week.** This week's Train fix
  round puts Resume at the top of the workout card, hides the Start buttons while a workout runs and keeps the bar.
  1 → 1, where you look. No new building; only a check of the bottom spacing on the batch build. Risk: low.
  iPhone check: no.
- **P5. Exercise names in routines, program days and Progress records open that exercise's history; records come
  before the muscle diagram.** Running and past workouts are already covered by this week's changes. From Today:
  searching under Exercises 3 + typing + scroll → 3 + typing, no scroll; your recent records through Progress, a
  new way, 2 + scroll, no typing; through a routine or program day, a new way, 4 on the phone and 3 on desktop, no
  typing. 3–5 hours, in two parts. Risk: low. iPhone check: no.
- **P6. The tab bar lights up the section you came from** (the check-in under Today). No tap change. 1.5–2 hours.
  Risk: low. iPhone check: no.
- **P7. The workout screen keeps the tab bar; its back button becomes "Minimize" and returns you where you were.**
  Jump to Food 1 → 1; back to where you were 2 → 1. About 1 hour on top of P3. Risk: with a rest timer running, the
  timer bar and the tab bar fill the bottom of a small phone. iPhone check: yes, in Safari and the Home Screen app.
- **P8. A Settings gear and the sync status on the More title row.** Settings 2 → 2, always on the first screen.
  About 1 hour. Risk: low. iPhone check: yes, in Safari.
- **P9. One "+" on every phone tab.** Taps equal; one place for every log action. Larger: needs your approval and a
  design pass first. Risk: one more button in small phone headers, and it repeats Today's quick actions. iPhone
  check: yes, if built.

**Taps before and after** (phone / desktop; "scroll" means you have to scroll to reach a control or to see the result;
typing is not a tap)

| Job | Today's preview | After this week's queued fixes | After the proposed fixes |
|---|---|---|---|
| Log a set, workout running, from any page | 2 / 2 | 2 / 2 | 2 / 2 |
| Start today's planned workout from Today | 1 / 1 | 1 / 1 | 1 / 1 |
| Log a recent food from the Food tab | 3 + scroll / 3 | 3 + scroll / 1 | **2 / 1** |
| Quick add calories from the Food tab (you type them) | 3 + scroll / 3 | 2, likely + scroll / 2 | **2 / 2** |
| Scan a barcode from the Food tab | 2 + scroll / 2 | 1, likely + scroll / 1 | **1 / 1** |
| Back from a page with no back button (phone) | none | none (the check-in gets one) | **1** |
| Back from a workout opened on the Train page | lands on History | same | **lands on Train** |
| Back to History after opening an older workout | top of the list | same | **same spot** |
| Exercise records from Today (you type the name) | 3 + scroll / 3 + scroll | same | **3 / 3, no scroll** |
| Exercise records from Today through Progress (no typing) | no way | no way | **2 + scroll / 2 + scroll** |
| Exercise history, past workout | none (Exercises: 3 + typing + scroll) / on screen | 1 / on screen | 1 / on screen |
| Exercise history during a workout | none / on screen | 1 / on screen | 1 / on screen |
| Back into a running workout from Train | 1 / 1 | 1 / 1 | 1 / 1 |

Everything else (a past food day, log weight, the check-in, settings, account, export) takes 1 to 3 taps and stays
that way. Not tested: the iPhone edge swipe in the Home Screen app, and Safari's bottom toolbar, which hides more of
the screen than the Home Screen app (likely pushing Settings on the More tab off-screen and tightening the workout
screen when a rest timer runs).

---

## 1. Method

- **Build.** Integration commit 42f749b plus the Q3-0 capture harness (merge daa9cb5), one production build, served
  by the visual Playwright config on port 4985. Two projects: **iphone-webkit** (390×844, touch, WebKit) and
  **desktop-chromium** (1440×900). Seed data from the capture harness: "today" is Sun 6 Dec 2026, with a program, two
  routines, past workouts, a food history, a weight series and a weekly check-in that is due.
- **Spec.** `e2e/visual/nav.visual.ts` (committed). `@nav map` walks every top-level page and sub-page and records
  its h1, back control (label, href, position before or after the h1 in DOM order), whether the bottom tab bar or the
  sidebar shows, landmarks and the floating bar, with and without an active workout. A back control is a link or
  button in a header, or one whose label is "Back", "Back to …" or starts with "‹", or a chevron link before the h1;
  radios, tabs, toggles and list rows are left out. `@nav jobs` runs each common job through a small tap counter;
  `@nav index` builds the contact sheet.
- **Counting rules.**
  - A **tap** is one click or touch on a control. Typing is listed as a separate step and not counted as a tap.
  - Every job starts cold: a fresh session and page load on the starting page (Today unless the job says otherwise),
    at the top. "Workout running" jobs use the harness's `active` profile, which has a workout in progress.
  - A job ends where the user can see the result: the set checked, the food in the diary, the logger open, the
    history page or panel on screen, the scanner or Ask AI page open.
  - A tap whose target was not inside the visible screen when the step began (hit test with `elementFromPoint`) is
    marked **[scroll first]**. The scroll itself is not counted as a tap, but the lists show how many there were.
    A job whose result is already on the page is **0 (on screen)**, and a "see" step checks whether that result
    needs a scroll. A job the page cannot do at all is **none**.
  - Two final taps that open a system dialog (Add photo opens the photo picker, Export JSON starts a download) are
    ringed and counted but **not made**. The check-in job ends on the open check-in page.
  - Add Food tabs are tapped only when they are not already selected, so the counts are the fewest real taps.
  - Each job writes `.shots/NAV-1/flows/<job>-<project>.json` (steps, taps, typing, scrolls, notes) and one picture
    per tap with the tapped control ringed and numbered, plus a result picture: `.shots/NAV-1/<job>/<project>-NN.png`.
- **Not tested.** The iOS edge swipe in the Home Screen app (Playwright cannot perform it); VoiceOver itself (the map
  records landmarks, headings and accessible names instead); real-device layout with the Safari toolbar (the
  iphone-webkit viewport has no toolbar, which matches the Home Screen app, not Safari).

## 2. Navigation map on 42f749b

Measured with `e2e/visual/nav.visual.ts` (`@nav map`) at 390×844 (iphone-webkit) and 1440×900 (desktop-chromium) on
the seeded demo data. Raw data: `.shots/NAV-1/map-<project>.json`, `map-active-<project>.json`; one picture per
route in `.shots/NAV-1/map/`.

### 2.1 Top level

- **Primary.** Phone: bottom tab bar (`nav "Bottom navigation"`) with **Today · Food · Train · Progress · More**.
  Desktop: sidebar with **+ Add (Ctrl+K)**, then **Today · Food · Train · Progress · Body**.
- **Secondary.** Phone: the More hub, with *Tracking & library* (Body & Weight, Progress Photos, Targets & Check-in,
  Custom Foods, Recipes, Saved Meals), *Account & data* (Account & Sync, Export & Import) and *App* (Settings, About &
  Licences, Diagnostics). **Settings starts at the bottom edge of the first screen; About and Diagnostics are below
  it** ([picture](../../.shots/NAV-1/map/iphone-webkit-more.png)). Desktop: a second sidebar group (Targets, Food
  Library, Settings, Account, Data, About) and a footer (sync badge "Local only", Shortcuts, Diagnostics).
- **Global Add.** Phone: **none**; Today's six quick actions are the only "add anything" place. Desktop: **+ Add**
  opens the command palette (Ctrl+K) with every log action.
- **Body.** Phone: 2 taps (More → Body & Weight, or Progress → Open Body). Desktop: 1 click (sidebar).
- **Settings.** Phone: 2 taps (More → Settings, at the fold). Desktop: 1 click.

### 2.2 Sub-pages and their back links

From `map-iphone-webkit.json` and `map-desktop-chromium.json`. "Before h1" means the back control comes before the
h1 in the page, in the header row where iOS users look for it. Targets are fixed routes, not the real previous page,
unless noted.

**No back control on the phone (5 groups, 7 routes):**

- `/body`: reached from More or Progress. Desktop: a sidebar item.
- `/targets`: reached from More, Progress and the check-in; a 3,652 px page (Q3-4-10). Desktop: a sidebar item.
- `/check-in`: reached from the Today card, but the tab bar highlights **More** (wrong section). Q3F-4 adds "Back to
  Today" on the phone.
- `/settings` (the hub): Q3F-1 gives it the shared header but no back link.
- `/food/library/foods`, `/recipes`, `/meals`: the three list pages under More; all have the h1 "Food library".

**Back control present:**

- `/settings/$section` (for example `/settings/general`): "‹ Settings" before the h1, to `/settings`. It is already
  there on 42f749b in a hand-made header; Q3F-1 moves it onto the shared header (Q3-1-3).
- `/account`, `/data`, `/about`, `/diagnostics`: icon "Back to More" before the h1, to `/more`; hidden on desktop,
  where the sidebar reaches them.
- `/account/signin` and the other account flows: "Back to Account" before the h1, to `/account`.
- `/about/licenses`: "Back to About Castiron", to `/about`.
- `/body/photos`: one "‹ Body" before the h1, to `/body`. (The first map run also caught a "Back" button: it is the
  Back pose filter, not a second back link. Q3F-4's Q3-4-16 replaces a header whose title truncated.)
- `/food/$day/add` and `/food/$day/scan`: × close only, back to the diary. Fine for a sheet and a full-screen camera.
- `/food/$day/ask-ai`: "Back to Quick add" before the h1, to Add Food's Quick tab.
- `/food/library/*/$id`: a visible "‹ Back" (accessible name "Back to list") at the top left, above the visible item
  title. The page's h1 "Food library" is screen-reader only on phones, so the back button comes after the h1 in DOM
  order but looks right. The problems are the vague visible label "Back" and an h1 that is not the item's name.
  Desktop: master-detail, no back control.
- `/train/history`, `/train/exercises`: "Back to Train"; `/train/routines`, `/train/programs`: "Train". All to
  `/train`. Mixed labels.
- `/train/routines/$id`, `/train/programs/$id`: "Routines" / "Programs", to the list.
- `/train/exercises/$id`: "Back to Exercises", to `/train/exercises`. **Wrong when opened from the logger or
  Progress.**
- `/train/workout/$id` (past): "Back to History", to bare `/train/history`. **Wrong when opened from Today, the Train
  hub or Progress**, and Q3F-3d's History filters (`q`, `program`, `month`) are lost on Back (P3 c).
- `/train/workout/$id` (active): "Back to Train", to `/train`. **Wrong when opened from Today, Food or the bar.** The
  tab bar stays visible (ia.md §1.1 says hide it and show a minimize header).
- `/progress/strength`, `/volume`, `/nutrition`: "Progress", to `/progress`. Progress also has a section nav.
- `/progress/exercise/$id`: "Strength Score", to `/progress/strength`. **Wrong when opened from Train or the
  logger.**
- Unknown route: "Back to Today" after the h1, to `/today`.

Summary: **7 phone routes in 5 groups have no way back except the tab bar.** Five back links have a fixed target that
is often not where you came from. The labels mix "Back to X", "X" and "Back".

### 2.3 Other navigation parts

- **Floating bars.** One slot (ia.md §4): the active-workout bar (complementary region "Active session…") on every
  page, with rest time when a timer runs. It is the fastest way back to a workout (1 tap). In the logger it hides
  until a rest timer runs; then it shows above the 56 px tab bar. It sits over the last row at full scroll on four
  routes (Q3-1-7, Q3-3-6).
- **Keyboard shortcuts (desktop).** Ctrl/⌘+K palette; `?` shortcuts dialog; `g t`/`g f`/`g w`/`g p`/`g b`/`g s`
  go to Today/Food/Train/Progress/Body/Settings; `q` Quick add; `w` + Water. The palette shows "Log weight" twice
  (Q3-1-8) and offers "Start workout" during a workout (Q3-1-9).
- **Scroll position.** Every route change scrolls to the top, so Back from a past workout or an exercise drops you at
  the top of a 4,000 px History list. Tabs open at their root; they do not remember the sub-page you were on.
- **Screen readers.** Every page has one h1 and a `main` landmark; the phone tab bar is `nav "Bottom navigation"`,
  the sidebar `aside "Sidebar navigation"` with `nav "Primary navigation"` and `nav "Secondary navigation"`. Gaps:
  Today and the diary show the same visible title "Today · Sun, Dec 6" (the diary's h1 has a hidden "Food diary,"
  prefix; Q3F-2 renames the diary to "Food"); library item pages keep the h1 "Food library" instead of the item name.
  Back controls on Train, Account, Data, About and Diagnostics pages are an icon-only "‹" with an accessible name
  ("Back to Train"); on Progress, Body and Settings they show the parent's name as text. Both pass WCAG, but the
  visible style differs from section to section.
- **Home Screen app.** With no browser toolbar, the in-page back link and the tab bar are the only ways back. The iOS
  edge swipe in a standalone web app does not trigger history back unless the app adds it; **unverified** here
  (Playwright cannot perform a WebKit edge swipe on a standalone web app). Treat every sub-page without a back link
  as a dead end in the Home Screen app.

### 2.4 Where the app differs from ia.md

- **§1.1: child routes show a 44×44 Back button on the left of the mobile header.** 7 phone routes have none. Effect:
  dead ends in the Home Screen app.
- **§1.1 #3: the tab bar hides in the active logger, replaced by a header with back or minimize.** The tab bar stays
  and Back goes to Train: two competing exits, and the logger loses 56 px.
- **§1.2: the Targets & Check-in row links straight to `/check-in` when one is due.** The row goes to `/targets` only
  (the check-in link is inside Targets): +1 tap from More.
- **§3.1: Today's "Start workout" switches to "Resume workout" when active.** The label stays "Start workout"
  (Q3-1-9). Fixed by Q3F-1.
- **§3.2: the mobile diary has sticky section `+ Add` buttons plus header Scan and Quick Add.** The section + buttons
  are below a full screen of summary and there is no header Scan or Quick: the Food tab needs a scroll before any log
  action (Q3-2-9).
- **§1.3: the desktop diary has an always-ready Add Food pane.** The pane opens only after a click (Q3-2-8). Fixed by
  Q3F-2.
- **§2: `/check-in` belongs to the Today card and More.** The tab bar highlights More when it is opened from Today:
  the wrong "you are here".

## 3. Tap counts on 42f749b

From `.shots/NAV-1/flows/*.json` (31 jobs × 2 projects). Taps are counted; typing and scrolls are listed. "(scroll
first)" marks a tap whose control was off screen when the step began. The batch-15 part of each item is worked out
from the branch diffs (§4), not measured. Every job has one picture per tap in its folder; the contact sheet is
`.shots/NAV-1/index.html`.

**Log a set**

- **Log a set, workout running, from Today** ([pictures](../../.shots/NAV-1/set-active-from-today/)): 390 **2**, 1440
  **2**. Path: the active-workout bar → the set check (Set 1). After batch 15: same; Today's quick action reads
  "Resume workout" (Q3F-1).
- **Log a set, workout running, from the food diary** ([pictures](../../.shots/NAV-1/set-active-from-food/)): 390
  **2**, 1440 **2**. Path: the active-workout bar → the set check (Set 1). After batch 15: same.
- **Log a set with no workout: start empty, add an exercise, log the set**
  ([pictures](../../.shots/NAV-1/set-no-workout/)): 390 **5** + 1 typing, 1440 **5** + 1 typing. Path: Train (tab bar
  / sidebar) → Start empty workout → Add exercise → type bench press → the first exercise → the set check (Set 1).
  After batch 15: same (LG-1 not assessed).

**Log food**

- **Log food from search, from Today** ([pictures](../../.shots/NAV-1/food-search-from-today/)): 390 **3** + 1 typing,
  1440 **3** + 1 typing. Path: Log food (quick action) → the Search tab → type chicken breast → + on the first result.
  After batch 15: **2** + typing / **2** + typing (search box ready on open, Q3F-2).
- **Log food from search, from the food diary** ([pictures](../../.shots/NAV-1/food-search-from-food/)): 390 **2** + 1
  typing + 1 scroll, 1440 **2** + 1 typing. Path: 390: + on the first meal (diary) (scroll first) → type chicken
  breast → + on the first result. 1440: + on the first meal (diary) → type chicken breast → + on the first result.
  After batch 15: same / **1** + typing (always-ready pane, Q3F-2).
- **Log a recent food, from Today** ([pictures](../../.shots/NAV-1/food-recent-from-today/)): 390 **2**, 1440 **2**.
  Path: Log food (quick action) → + on the first recent food. After batch 15: same.
- **Log a recent food, from the food diary** ([pictures](../../.shots/NAV-1/food-recent-from-food/)): 390 **3** + 1
  scroll, 1440 **3**. Path: 390: + on the first meal (diary) (scroll first) → the Recent tab → + on the first recent
  food. 1440: + on the first meal (diary) → the Recent tab → + on the first recent food. After batch 15: same / **1**
  (the pane opens on Recent, Q3F-2).
- **Scan a barcode, from Today, up to the open scanner** ([pictures](../../.shots/NAV-1/food-scan-from-today/)): 390
  **1**, 1440 **1**. Path: Scan barcode (quick action). After batch 15: same.
- **Scan a barcode, from the food diary, up to the open scanner**
  ([pictures](../../.shots/NAV-1/food-scan-from-food/)): 390 **2** + 1 scroll, 1440 **2**. Path: 390: + on the first
  meal (diary) (scroll first) → Scan. 1440: + on the first meal (diary) → Scan. After batch 15: **1**, likely + scroll
  (diary Scan button at about y 765-809) / **1** (pane Scan).
- **Quick add calories, from Today** ([pictures](../../.shots/NAV-1/food-quick-add-from-today/)): 390 **2** + 1
  typing, 1440 **2** + 1 typing. Path: Quick add (quick action) → type energy 350 kcal → Add. After batch 15: same.
- **Quick add calories, from the food diary** ([pictures](../../.shots/NAV-1/food-quick-add-from-food/)): 390 **3** +
  1 typing + 1 scroll, 1440 **3** + 1 typing. Path: 390: + on the first meal (diary) (scroll first) → the Quick tab →
  type energy 350 kcal → Add. 1440: + on the first meal (diary) → the Quick tab → type energy 350 kcal → Add. After
  batch 15: **2** + typing, likely + scroll (diary Quick button) / **2** + typing (pane Quick tab, then Add).
- **Ask AI about a meal photo, from Today, up to the open Ask AI page**
  ([pictures](../../.shots/NAV-1/food-ask-ai-from-today/)): 390 **2**, 1440 **2**. Path: Quick add (quick action) →
  Ask AI. After batch 15: same (through Quick add; through Log food it is 3, because Log food opens Recent).
- **Ask AI about a meal photo, from the food diary, up to the open Ask AI page**
  ([pictures](../../.shots/NAV-1/food-ask-ai-from-food/)): 390 **3** + 1 scroll, 1440 **3**. Path: 390: + on the first
  meal (diary) (scroll first) → the Quick tab → Ask AI. 1440: + on the first meal (diary) → the Quick tab → Ask AI.
  After batch 15: **2**, likely + scroll / **2** (Search tab, then Ask AI beside Scan; Q3F-2 fix round).

**Start a workout**

- **Start an empty workout, from Today** ([pictures](../../.shots/NAV-1/start-empty-from-today/)): 390 **2**, 1440
  **2**. Path: Train (tab bar / sidebar) → Start empty workout. After batch 15: same.
- **Start a routine (Lower A), from Today** ([pictures](../../.shots/NAV-1/start-routine-from-today/)): 390 **3**,
  1440 **2**. Path: 390: Train (tab bar / sidebar) → Routines (Train hub tile) → Start beside Lower A (Routines list).
  1440: Train (tab bar / sidebar) → Start beside Lower A (My Routines). After batch 15: same.
- **Start the program's next day, from Today** ([pictures](../../.shots/NAV-1/start-program-from-today/)): 390 **1** +
  1 scroll, 1440 **1** + 1 scroll. Path: Start Upper A (Today card) (scroll first). After batch 15: same.
- **Start the program's next day, from Today's quick actions**
  ([pictures](../../.shots/NAV-1/start-program-quick-action/)): 390 **1**, 1440 **1**. Path: Start workout (quick
  action). After batch 15: same; reads "Resume workout" while one runs (Q3F-1).
- **Start the program's next day, from Train** ([pictures](../../.shots/NAV-1/start-program-from-train/)): 390 **1**,
  1440 **1**. Path: Start Upper A (Up next). After batch 15: same.

**Find history**

- **A past workout's details, from Today** ([pictures](../../.shots/NAV-1/history-workout/)): 390 **2**, 1440 **2**.
  Path: Train (tab bar / sidebar) → Lower B (Recent workouts). After batch 15: same (History gets filters, Q3F-3d).
- **A past food day (yesterday), from Today** ([pictures](../../.shots/NAV-1/history-food-day/)): 390 **2**, 1440
  **2**. Path: Food (tab bar / sidebar) → Previous day. After batch 15: same.
- **An exercise's PRs and history (bench press), from Today** ([pictures](../../.shots/NAV-1/history-exercise/)): 390
  **3** + 1 typing + 1 scroll, 1440 **3** + 1 typing + 1 scroll. Path: Train (tab bar / sidebar) → Exercises → type
  bench press → Barbell Bench Press → see History & PRs (detail) (scroll first). After batch 15: same.
- **An exercise's history, from a past workout** ([pictures](../../.shots/NAV-1/history-exercise-from-past-workout/)):
  390 **none**, 1440 **0** (on screen). Path: 390: none on this page at this commit: use Train > Exercises > search
  (history-exercise). 1440: see exercise history inspector. After batch 15: **1** (History sheet, Q3F-3a) / same.
- **An exercise's history during a workout** ([pictures](../../.shots/NAV-1/history-exercise-in-workout/)): 390
  **none**, 1440 **0** (on screen). Path: 390: none: no History item in the exercise menu, no history panel. 1440: see
  exercise history inspector. After batch 15: **1** (History sheet, Q3F-3a) / same.
- **The weight trend, from Today** ([pictures](../../.shots/NAV-1/history-weight-trend/)): 390 **2**, 1440 **1**.
  Path: 390: More (tab bar) → Body & Weight (More). 1440: Body (sidebar). After batch 15: same.

**Other jobs**

- **Change the calorie target, from Today** ([pictures](../../.shots/NAV-1/targets/)): 390 **2**, 1440 **1**. Path:
  390: More (tab bar) → Targets & Check-in (More). 1440: Targets (sidebar). After batch 15: same; the preview and Save
  move up (Q3F-4).
- **Log body weight, from Today** ([pictures](../../.shots/NAV-1/log-weight/)): 390 **2** + 1 typing, 1440 **2** + 1
  typing. Path: Log weight (quick action) → type weight 82.4 → Save. After batch 15: same.
- **Add a progress photo, from Today, up to the photo picker** ([pictures](../../.shots/NAV-1/progress-photo/)): 390
  **3**, 1440 **3**. Path: 390: More (tab bar) → Progress Photos (More) → Add photo (opens the photo picker). 1440:
  Body (sidebar) → Open progress photos → Add photo (opens the photo picker). After batch 15: same.
- **The weekly check-in, from Today** ([pictures](../../.shots/NAV-1/check-in/)): 390 **1**, 1440 **1**. Path: Review
  (check-in card). After batch 15: same; gets "Back to Today" on the phone (Q3F-4).
- **Open settings, from Today** ([pictures](../../.shots/NAV-1/open-settings/)): 390 **2**, 1440 **1**. Path: 390:
  More (tab bar) → Settings (More). 1440: Settings (sidebar). After batch 15: same.
- **Check sync and account, from Today** ([pictures](../../.shots/NAV-1/sync-account/)): 390 **2**, 1440 **1**. Path:
  390: More (tab bar) → Account & Sync (More). 1440: Account (sidebar). After batch 15: same.
- **Export data, from Today** ([pictures](../../.shots/NAV-1/export-data/)): 390 **3**, 1440 **2**. Path: 390: More
  (tab bar) → Export & Import (More) → Export JSON (downloads the backup). 1440: Data (sidebar) → Export JSON
  (downloads the backup). After batch 15: same.

### 3.1 What the numbers say

- **Against the design budgets** (design README §3). Planned set: 1 tap inside the logger, 2 from any other page
  through the floating bar, met. Recent food from Today ≤ 3: **2**, met. Start the programmed workout from Today ≤ 2:
  **1**, met: the "Start workout" quick action is on the first screen at both widths. The Today card's "Start Upper A"
  starts the same day but needs a scroll first. Quick add ≤ 2: **2** from Today, met; **3 (+ a scroll on the phone)**
  from the Food tab, **broken** (Q3F-2 brings it to 2).
- **The Food tab is the weak spot on the phone.** Every food job from the Food tab begins with a scroll past the
  summary ([picture](../../.shots/NAV-1/food-search-from-food/iphone-webkit-01.png)). On desktop the meal "+"
  buttons are on the first screen.
- **Today does its job.** Six quick actions on the first screen of Today cover log food, quick add, water, scan,
  start the planned workout and log weight ([picture](../../.shots/NAV-1/food-recent-from-today/iphone-webkit-01.png)).
  Gaps: "Log food" opens the Recent tab, so search costs one more tap than it should (Q3F-2 fixes it); Ask AI goes
  through Quick add; there is no "start empty workout" or "start a routine" on Today.
- **Phone vs desktop.** Same counts for logging and starting; the phone needs +1 for everything behind More (Body,
  Targets, Settings, Account, Export) and +1 to start a routine, because the hub's "My Routines" card is desktop-only
  and phones go through the Routines tile.
- **Exercise history is the longest common job:** 3 taps and typing at both widths, and then a scroll, because the
  History & PRs section sits below the muscle diagram on phone and desktop
  ([picture](../../.shots/NAV-1/history-exercise/iphone-webkit-04.png)). On desktop, past workouts and the logger
  already show the exercise's history beside the workout. On the phone neither does: the logger's exercise menu has
  no History item. Q3F-3a adds a History sheet (1 tap) to both on the phone.
- **Prefill helps.** Starting an empty workout and logging the first set takes 5 taps and one search at both widths,
  because weight and reps prefill from the last session.

## 4. What batch 15 already changes

Read from each branch's note and its diff against 42f749b at the tips below (fetched 2026-12-09 04:50 UTC; Q3F-2 and
Q3F-3d rechecked at 05:25); nothing was built or run here.

- **Q3F-1 shell** (`q3f-1-shell`, 3d17c4b): standardizes the existing back links onto the shared header (settings
  sections "‹ Settings", account flows "Back to Account"); the Settings hub gets the header but no back link; Today's
  quick action reads "Resume workout" during a workout (Q3-1-9); `--floating-room` keeps the bar off the last row
  (Q3-1-7). Keep.
- **Q3F-1k UI kit** (`q3f-1k-uikit`, 0ea7fa9; fix round 2 under way): tabs scroll the active tab into view with edge
  fades (Q3-2-12); no route or back-link change. Keep.
- **Q3F-1s account** (`q3f-1s-account`, 8898d6e): sync backlog, dialogs that reflow, confirmations before
  destructive actions; no route or back-link change. Keep.
- **Q3F-2 food** (`q3f-2-food`, 8eb1095; fix round 2 done, no route change): search ready at the top of Add Food;
  phone diary gets Scan and Quick buttons; desktop diary gets an always-ready Add pane that opens on Recent; Ask AI
  beside Scan in the Search tab; diary h1 becomes "Food". Keep, but move the phone buttons to the header (P1, below).
- **Q3F-3a logger** (`q3f-3a-logger`, b6d6905): a finish guard for undone sets (Q3-3-4); on the phone, the exercise
  name or ••• opens a History sheet in active and past workouts (Q3-3-5), none → 1 tap. Keep.
- **Q3F-3b routines** (`q3f-3b-routines`, f76b772): the one-workout guard (Q3-3-7): only the running workout's
  routine says "Resume", other routines say "Start" and ask first; merged into Q3F-3d. Keep.
- **Q3F-3c progress** (`q3f-3c-progress`, 2bbb516; fix round 2 under way): recent PRs on `/progress` (Q3-3-13, plain
  text rows); the Progress section nav keeps the current tab whole (Q3-3-28). Keep; P5 makes those rows links.
- **Q3F-3d hub** (`q3f-3d-hub`, 94f275a): History filters in the URL (Q3-3-14); its fix round puts **Resume workout
  back at the head of the active hub card** (Q3-3-6), hides "Start …" and "Start empty workout" while a workout runs,
  keeps the floating bar and adds the bar's bottom room only from 1024 px. Keep: this is all of P4.
- **Q3F-4 body** (`q3f-4-body`, f31c330): `/check-in` gets "Back to Today" on the phone; `/body/photos` gets the
  shared header in place of one whose title truncated (Q3-4-16; there was never a second back link); the Targets
  preview moves up (Q3-4-10). Keep; make the check-in back go to where you came from (P3, P6).
- **LG-1 logger stepper**: no remote branch at 02:45 UTC; not assessed.

**Taps that change with batch 15** (in the §3 items): search from Today 3 → 2; on desktop, search from the Food tab
2 → 1, recent food 3 → 1, scan 2 → 1, quick add 3 → 2 (Quick tab, then Add), Ask AI 3 → 2 (Search tab, then Ask
AI). Ask AI from Today stays 2 through Quick add; through Log food it is 3, because Log food opens Recent. On the
phone, scan from the diary 2 + scroll → 1 and quick add 3 + scroll → 2, both likely still after a scroll (below);
exercise history in a running or past workout none → 1.

**The phone Scan and Quick buttons sit low (n4).** On 42f749b the diary's Micronutrients/Select row starts at y = 733
and ends at 777; the tab bar's top is at 787. Q3F-2 puts Scan and Quick in that row and wraps the summary in a padded
card, so the check of this report puts the buttons at about y 765–809, partly under the tab bar (worked out from the
code, not built). P1 moves them into the header.

**Q3F-3d call: keep Resume on the Train hub card** (the fix round, 94f275a, does all of this). On Train, people look
at the top card for "what do I do now"; with a workout running, the answer is "Resume". Today keeps "Resume workout"
as a quick action (Q3F-1), so the two hubs agree. The Q3-3-6 complaint (the card repeats the bar) is better solved by
making Resume the card's only primary action while active (hide "Start …" and "Start empty"), which 94f275a does.
Its bottom room applies only from 1024 px, where Q3F-1's `--floating-room` (phones only) does not; check on the batch
build that the two do not add up on `/train`.

**Keep the floating bar on `/train`** (the Q3F-3d review's m-3 suggests hiding it there while no rest timer or banner
shows):

1. The hub card scrolls away. On the phone the card and "Start empty workout" fill the top 270 px and Recent workouts
   sit below them ([picture](../../.shots/NAV-1/map/iphone-webkit-train.png)); once you scroll to them, the bar is
   the only Resume left on screen.
2. The bar is the one control that is the same on every page (elapsed time, rest time, Resume). Hiding it on one tab
   teaches people it is sometimes gone, and it would pop in and out on `/train` as rest timers start and end.
3. The logger hides it because the logger *is* the workout; `/train` is not.

The review's real points are better fixed directly: keyboard order (the card's Resume comes first in `main`) and
overlap (the padding check above). Files if the bar ever changes: `ActiveWorkoutBar.tsx` (Q3F-1's file).

## 5. Proposals, ranked

Ranked by impact on the four common jobs (log a set, log food, start a workout, find history), then by effort.
Every proposal keeps or reduces taps, keeps back links and keeps key actions where users look (Kavin's rule,
2026-12-09). "Quick win" = about 2 hours or less. Tap counts are 390 / 1440, from §3 (42f749b) and §4 (batch 15);
after the change they are worked out by hand from the same path.

| Rank | Proposal | Taps at 390, before → after | Effort |
|---|---|---|---|
| P1 | Add, Scan, Quick add at the top of the Food tab | Food tab jobs: 2–3 + scroll → 1–2 | ~2 h, quick win |
| P2 | A back link on every sub-page | dead end → 1 | 2–3 h |
| P3 | Back to the real previous page, same scroll, filters kept | 2 → 1; no re-scroll | 4–6 h |
| P4 | Keep Resume on the Train hub; keep the bar | 1 → 1, where people look | done in batch 15; check spacing |
| P5 | Exercise names open their history; records first | 3 + typing + scroll → 3 + typing | 3–5 h, two slices |
| P6 | Tab highlight by origin | no change | 1.5–2 h, quick win |
| P7 | Logger Back becomes "Minimize", tab bar stays | back to origin 2 → 1 | ~1 h after P3 |
| P8 | Settings gear and sync status on More | 2 → 2, always on screen | ~1 h, quick win |
| P9 | One "+" on every phone tab | equal | larger, needs design |

### P1 — Put Add, Scan and Quick add at the top of the Food tab (quick win)

- **Problem.** On the phone the Food tab opens on a full screen of summary (calorie ring, four macro bars, week
  strip). The first way to log anything, the meal "+", is below the fold
  ([picture](../../.shots/NAV-1/map/iphone-webkit-food_2026-12-06.png),
  [first tap](../../.shots/NAV-1/food-search-from-food/iphone-webkit-01.png)). Q3F-2 adds Scan and Quick buttons, but
  in the row under the summary, at about the top of the tab bar (§4). ia.md §3.2 asks for header Scan and Quick Add;
  Q3-2-9.
- **Change.** In the diary's page header on phones, three buttons on the title row: **+ Add** (opens Add Food on the
  Recent tab, with Q3F-2's search box at the top and the meal chosen by time of day, as Today's "Log food" does),
  **Scan**, **Quick add**. Keep the per-meal "+". Desktop keeps Q3F-2's always-ready pane.
- **Taps (390), from the Food tab:** search 2 + scroll → **2, no scroll**; recent 3 + scroll → **2**; scan 2 + scroll
  → **1**; quick add 3 + scroll → **2** (+ typing); Ask AI 3 + scroll → **2**. 1440: as after batch 15 (search 1,
  recent 1, scan 1, quick add 2, Ask AI 2).
- **Effort.** About 2 hours.
- **Files.** `apps/web/src/features/nutrition/diary/DiaryPage.tsx` (header actions; move Q3F-2's `lg:hidden`
  buttons), its test, `e2e/visual/nav.visual.ts` expectations.
- **Risks.** Header crowding at 320 px / 200 % text: icon buttons with visible labels that wrap to a second row
  (Q3-1-6 asks for one header row; allow wrap only at large text). 44 × 44 targets. Desktop unchanged. iPhone check:
  not needed.
- **Caliber / MFP.** MFP puts a centred **+** in the tab bar and "Add Food" under every meal (myfitnesspal.md §3
  flows 2–4: search 4–6 taps, barcode 3–4, quick add 4). Caliber has a floating **+** (caliber.md §4). Ours: logging
  is 1–2 taps from the Food tab with no FAB covering the last food row, and search is local (no network wait).

### P2 — A back link on every sub-page, in the same place, with the same label style

- **Problem.** Seven phone routes in five groups have no way back except the tab bar: `/body`, `/targets`,
  `/check-in`, the `/settings` hub and the three food-library lists (§2.2). In the Home Screen app there is no
  browser back button, so these are dead ends. Library items show a vague "‹ Back" and keep the h1 "Food library".
  Labels mix "Back to Train", "Train" and "Back" ([Body](../../.shots/NAV-1/map/iphone-webkit-body.png),
  [Targets](../../.shots/NAV-1/map/iphone-webkit-targets.png),
  [Check-in](../../.shots/NAV-1/map/iphone-webkit-check-in.png),
  [Settings](../../.shots/NAV-1/map/iphone-webkit-settings.png)). Q3-1-3, Q3-4-16.
- **Change.** Use the shared page header everywhere a page is not a tab root: a 44 × 44 "‹" at the left of the title
  row whose visible text and accessible name is the parent's name. Pages: `/body` (‹ More; hidden on desktop, where
  Body is a sidebar root), `/targets` (‹ More), `/check-in` (‹ Today, from Q3F-4), the `/settings` hub (‹ More),
  library lists (‹ More) and items ("‹ Custom foods" / "‹ Recipes" / "‹ Saved meals" in place of "‹ Back"; the h1
  becomes the item's name). Settings sections and photos already have one.
- **Taps.** No job gets longer. Getting back from any of these pages: 390 "tab bar → scroll → row" (2+ taps) → **1**;
  1440 unchanged (sidebar).
- **Effort.** 2–3 hours, including the tests that pin today's headers (`e2e/nutrition-library-layout.spec.ts`,
  `PageHeader.test.tsx`).
- **Files.** `apps/web/src/ui/PageHeader.tsx`; `features/body/BodyPage.tsx`; `features/targets/TargetsPage.tsx` and
  `features/targets/checkin/`; `app/SettingsHost.tsx`; `features/nutrition/library/LibraryPage.tsx` and
  `EditorShell.tsx`; their tests.
- **Risks.** Low. One h1 per page; the back link is a real link (VoiceOver rotor); label not "Back" alone (WCAG
  2.4.4/2.4.6). Desktop: hide the back link where the page is a sidebar root (Body, Targets, Settings), as Q3F-1 does
  for More pages. iPhone check: in the Home Screen app, every sub-page has a way back, and whether the edge swipe
  goes back.
- **Caliber / MFP.** Both are native apps with a system back chevron and edge swipe on every pushed screen
  (caliber.md §4 sub-tabs; myfitnesspal.md §4 notes power tools "3–4 taps deep" behind Profile). A web app on the Home
  Screen gets neither for free, so we must draw every back control ourselves.

### P3 — Back returns to where you came from, at the same scroll position (about half a day)

- **Problem.** Back links go to fixed parents: a past workout opened from Today or the Train hub goes "Back to
  History" (a 4,000 px list you never saw); the logger opened from Today or the bar goes "Back to Train"; an exercise
  opened from the logger goes "Back to Exercises"; a Progress exercise goes to "Strength Score" (§2.2). Every route
  change also scrolls to the top, so Back from a History row loses your place. With Q3F-3d, History keeps its
  filters (Program, Month, search) in the URL (`q`, `program`, `month`); "Back to History" in the past-workout header
  (`WorkoutLoggerPage.tsx`, and the `navigate({ to: '/train/history' })` after a delete) goes to bare
  `/train/history`, so the filters are lost too.
- **Change.** (a) A small in-app stack of visited pages (path and title), kept by the router: the shared header's
  back link goes to the previous in-app page and is labelled with its title; with no previous in-app page (cold
  start, deep link, Home Screen launch) it uses the fixed fallback. (b) Remember the scroll position per stack entry
  and restore it after the page's data has loaded; keep the shell's scroll-to-top and focus move for forward
  navigation. (c) For History: a row passes the current History search along (`search: { from: <History href> }`,
  validated as an in-app `/train/history` path); the header's back link and the after-delete navigate use it, else
  bare `/train/history`.
- **Taps (390 / 1440).** Back from a workout opened on the Train hub: Back lands on History, then the Train tab, 2 →
  **1** / same. Back from an older workout opened in History: 1 tap plus a scroll through a 4,000 px list → **1, no
  scroll** / same. Back from the logger opened from Today or Food: lands on Train, +1 tab tap → **1** / same.
- **Effort.** 4–6 hours. It is not a quick win:
  - the browser's history API does not expose the previous entry's path or title, so the app needs its own stack;
  - the router's built-in scroll restoration conflicts with the shell's unconditional scroll-to-top
    (`Shell.tsx:535-536`), and the lists load asynchronously from Dexie (History pages in 40 rows), so the position
    must be restored after the data arrives;
  - `features/nutrition/returnTo.ts` validates only `/food/` paths; History needs its own validator;
  - calling `history.back()` at the first entry can leave the Home Screen app, so the back link must navigate
    forward to the target instead.
- **Files.** `apps/web/src/ui/PageHeader.tsx`, `apps/web/src/app/router.tsx`, `apps/web/src/app/Shell.tsx` (scroll
  effect), `features/training/logger/WorkoutLoggerPage.tsx`, `features/training/history/HistoryPage.tsx`,
  `features/training/exercises/ExerciseDetailPage.tsx`, the progress exercise page; their tests.
- **Risks.** Medium. Labels must not lie (show the previous page's title, not the fixed parent's). Focus: after Back,
  focus the element that was activated (or `main`). iPhone check: Back and the edge swipe in the Home Screen app,
  including after a relaunch on a deep page.
- **Caliber / MFP.** Native stacks keep scroll and return to the previous screen by default (caliber.md §4: "swipe
  back through history"). Matching this is table stakes; we do better by keeping it in the Home Screen app and on
  desktop, where MFP's desktop site does not (myfitnesspal.md §4).

### P4 — Keep "Resume" on the Train hub card and keep the floating bar there (done in batch 15)

- **Problem.** Q3F-3d first removed Resume from the Train hub card while a workout runs, leaving only the floating
  bar ([Train hub](../../.shots/NAV-1/map/iphone-webkit-train.png)). Its review also proposed hiding the bar on
  `/train`.
- **Change.** While a workout is active, the hub's top card shows **Resume** as its only primary button (hide "Start
  …" and "Start empty workout" there); keep the routine Start guard (Q3F-3b). Today keeps "Resume workout" (Q3F-1).
  **Keep the floating bar on `/train`** (§4). The Q3F-3d fix round (94f275a) already does all of this:
  `TrainHubPage.tsx` puts Resume workout first in the active card, `TrainHubProgramSections.tsx` returns before the
  Start buttons while a workout runs, and the hub adds the bar's bottom room only from 1024 px.
- **Taps.** Back to the active workout from Train: 1 / 1 → **1 / 1**, where people look.
- **Effort.** 0 minutes of new code: keep it as merged. Left: one look at the bottom spacing of `/train` with a
  workout running on the batch-15 build, at 390 and 1440 (about 5 minutes, part of the batch check).
- **Files.** None beyond Q3F-3d's (`apps/web/src/features/training/hub/TrainHubPage.tsx`,
  `apps/web/src/features/training/programs/TrainHubProgramSections.tsx`).
- **Risks.** Low. The card and the bar both say Resume (Q3-3-6); acceptable because the card is content and the bar
  is chrome. iPhone check: not needed.
- **Caliber / MFP.** Caliber restarts an in-progress workout from Home via the + FAB (caliber.md §3 flow 2) and has
  no persistent bar. Ours gives both a bar and a clear card.

### P5 — One tap to exercise history wherever an exercise name appears (two slices)

- **Problem.** An exercise's PRs and history from Today take Train → Exercises → type the name → the row: 3 taps +
  typing, then a scroll to the History & PRs section below the muscle diagram, at both widths
  ([pictures](../../.shots/NAV-1/history-exercise/)). Exercise names in routines, program days and the Progress PR
  rows are plain text. The logger and past workouts are covered: desktop shows the history beside the workout, and
  Q3F-3a adds a History sheet on the phone.
- **Change.** Slice 1 (about 2–3 h): make exercise names in routine and program day lists and in the Progress recent
  PR rows (Q3F-3c) links to the exercise's history. Slice 2 (about 1–2 h): on the exercise page, put History & PRs
  first and the muscle diagram below.
- **Taps (390 / 1440), from Today.** Through Train → Exercises → search: 3 + typing + scroll → **3 + typing, no
  scroll** (slice 2). Through Progress → a recent PR row (lifts with a recent PR; a new way): **2 + scroll** at both
  widths, because Recent PRs is the last card on `/progress`. Through a routine or program day (a new way, no
  typing): **4 / 3**: Train → Routines or Programs → the routine or program → the exercise on the phone; on desktop
  the hub's My Routines card (or the Active Program card's Edit link) skips the list. Running and past workouts are
  already 1 tap from the workout on the phone (Q3F-3a's History sheet) and on screen on desktop, so P5 does not
  touch them.
- **Effort.** 3–5 hours in two slices.
- **Files.** `features/training/routines/RoutineDetailPage.tsx`, `features/training/programs/`,
  `features/progress/` PR rows, `features/training/exercises/ExerciseDetailView.tsx`, tests.
- **Risks.** Low. Rows that are already buttons must not get a nested link (make the name the only link in the
  row). Visible link style for WCAG 1.4.1 (not colour alone). iPhone check: not needed.
- **Caliber / MFP.** Caliber shows History as a sub-tab one tap from any exercise (caliber.md §3 flow 3). MFP has no
  exercise history (myfitnesspal.md §3 flow 7). Ours matches Caliber and adds the in-workout sheet.

### P6 — The tab bar marks the section you came from (quick win)

- **Problem.** `/check-in` opened from Today's card highlights **More**
  ([picture](../../.shots/NAV-1/check-in/iphone-webkit-02.png)); `/targets` opened from Progress highlights More; the
  user loses the "you are here" cue.
- **Change.** On the phone tab bar, highlight shared pages by origin: the check-in under Today, Targets under
  Progress when opened there, More otherwise (pass `?from=` or read P3's stack). On the desktop sidebar, change only
  pages without their own item, such as `/check-in`; `/targets` keeps its own Targets item.
- **Taps.** No change; fewer wrong turns.
- **Effort.** 1.5–2 hours.
- **Files.** `apps/web/src/app/Shell.tsx` (active-item logic), its test.
- **Risks.** Low. `aria-current="page"` must move with the highlight. iPhone check: not needed.
- **Caliber / MFP.** Native tab bars keep the tab you pushed from highlighted; we copy that.

### P7 — Logger exits: keep the tab bar, make Back a "Minimize" to where you came from (after P3; ia.md update)

- **Problem.** ia.md §1.1 #3 says the tab bar hides in the active logger and a minimize button returns you while the
  workout stays in the bar. 42f749b keeps the tab bar and labels Back "Back to Train" even when you came from Today
  or Food ([logger](../../.shots/NAV-1/set-active-from-today/iphone-webkit-02.png)).
- **Change.** Keep the tab bar (hiding it would make "jump to Food mid-workout" 2 taps instead of 1, against Kavin's
  rule) and amend ia.md. The back control becomes a minimize icon plus the origin's name, with P3's target; its
  accessible name is "Minimize workout, back to <origin>".
- **Taps.** Logger → Food: 1 / 1 → **1 / 1**. Logger → back to where you were: lands on Train, +1 tab tap → **1**.
- **Effort.** About 1 hour on top of P3, plus the ia.md amendment (coordinator approves).
- **Files.** `features/training/logger/WorkoutLoggerPage.tsx` header, `docs/design/ia.md`.
- **Risks.**
  - Fixed chrome: while a rest timer runs, the logger shows the rest-timer bar (`ActiveWorkoutBar.tsx:138`) stacked
    above the 56 px tab bar (`Shell.tsx:577`). With the sticky header that is about 270 px of fixed chrome on a
    390 × 844 screen in the Home Screen app and about 395 px in Safari (estimate). This exists today; P7 keeps it.
  - The tab bar must be inert (not focusable or tappable) while the workout number pad is open.
  - The header label can crowd at 320 px or large text: use the icon plus the origin's name, not a long label.
  - iPhone check: the logger with a rest timer running, in Safari and in the Home Screen app.
- **Caliber / MFP.** The research does not describe either app's in-workout header, so no claim is made here. Ours:
  the tab bar stays one tap from Food mid-workout, which a full-screen logger cannot offer.

### P8 — Settings and sync status on the More title row (quick win, small)

- **Problem.** On More, the Settings row sits half under the tab bar on the first screen, and About and Diagnostics
  are below it ([picture](../../.shots/NAV-1/open-settings/iphone-webkit-02.png)). In the Home Screen app it is
  still tappable (2 taps, no scroll measured); in Safari, whose bottom toolbar takes more room, it is likely below the
  fold (unverified). Desktop: 1 click from the sidebar.
- **Change.** A gear button (Settings) on the More title row next to the sync badge; on the phone, the sync badge
  becomes a link to Account & Sync. The More list stays as it is.
- **Taps.** Open settings 2 → **2**, always on the first screen (also in Safari); check sync 2 → **2** (More →
  badge). 1440 unchanged. No job gets shorter; it removes the one key action that can fall below the fold.
- **Effort.** About 1 hour.
- **Files.** `apps/web/src/app/MoreHub.tsx`, `apps/web/src/ui/SyncBadge.tsx`, tests.
- **Risks.** Low. The sync badge is a button with a popover today: on the phone it needs link semantics (a link, or
  a separate link beside it), and desktop keeps the popover. iPhone check: the More page in Safari.
- **Caliber / MFP.** MFP moved More to a Profile icon at the top right (myfitnesspal.md §4); Caliber has a Menu tab
  (caliber.md §4). Ours keeps the More tab and adds the shortcut.

### P9 — A global "+" on the phone (larger)

- **Problem.** On the phone, Today's six quick actions are the only place that offers every log action. From Train,
  Progress or More, logging food or weight means going to Today first. Desktop has **+ Add** in the sidebar.
- **Change (needs design).** A "+" in the phone page header of every tab root (not a FAB over content), opening the
  same action sheet as desktop's palette: Log food, Scan, Quick add, + Water, Start / Resume workout, Log weight, Add
  progress photo, Check-in when due.
- **Taps.** From Train or Progress, log weight is Today tab → Log weight → Save (3 taps + typing) and would be + →
  Log weight → Save (3 taps + typing); a recent food 3 → 3. Equal at 390; 1440 unchanged. The gain is one consistent
  place, not fewer taps, so it ranks last.
- **Effort.** Larger: a design spec and Kavin's approval first.
- **Files.** A new phone header action in `apps/web/src/app/Shell.tsx` (or the shared page header), reusing the
  desktop command palette's action list; tests.
- **Risks.** One more header control at 320 px; a duplicate of Today's quick actions.
- **Caliber / MFP.** Both use a + FAB (caliber.md §4, myfitnesspal.md §4). Ours would avoid covering the last row
  (ia.md §3.2).

## 6. Re-running the counts after batch 16

One project per command, from the repo root, after one `npm run build` (AGENTS.md rules):

```sh
nice -n 10 timeout 2700 npx playwright test -c e2e/visual/playwright.visual.config.ts e2e/visual/nav.visual.ts \
  --project=iphone-webkit --workers=1 --retries=0 --trace=off
nice -n 10 timeout 1500 npx playwright test -c e2e/visual/playwright.visual.config.ts e2e/visual/nav.visual.ts \
  --project=desktop-chromium --workers=1 --retries=0 --trace=off
```

Both projects in one command go through the shared queue:

```sh
heavy.sh timeout 4800 npx playwright test -c e2e/visual/playwright.visual.config.ts e2e/visual/nav.visual.ts \
  --workers=1
```

On 2026-12-09 the phone run took 10.6 min at load 47–66 (one job hit a re-render race and passed on re-run
after a retry in the tap overlay), the desktop run 5.9 min at load 26–46.
Each job overwrites `.shots/NAV-1/flows/<job>-<project>.json` and its pictures; `@nav index` rebuilds
`.shots/NAV-1/index.html` from whatever JSON is there. When a batch-16 change moves a control, update that job's
locator in the spec and keep the job name, so the before and after rows line up. Copy `.shots/NAV-1/flows/` aside
first to keep the "before" numbers.
