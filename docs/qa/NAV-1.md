# NAV-1 — Navigation review of the preview (42f749b)

## Summary for Kavin

You said the app is not easy to navigate. I walked every page on a phone-sized screen and on a desktop screen and
counted the taps for 29 everyday jobs. The good news: the most common jobs are already short. Logging a set during a
workout takes 2 taps from any page. Logging a recent food from Today takes 2. Starting today's planned workout takes
1. The problems are getting lost and getting back, not long paths.

**The five biggest problems**

1. **Some pages have no way back.** Body, Targets, the weekly check-in, the Settings page and its sections, and the
   custom food, recipe and saved meal lists have no back button on the phone. In the Home Screen app there is no
   browser back button either, so you have to guess which tab bar button leads back.
2. **The Food tab opens on numbers, not on logging.** On the phone the whole first screen is the calorie ring, macro
   bars and week strip. Every way to add food is below it, so each food log from the Food tab starts with a scroll,
   and a recent food or a quick add then takes 3 taps.
3. **Back goes to a fixed place, and always to the top of the page.** Open a past workout from the Train page and
   Back takes you to the full History list instead. Open the logger from Today and Back takes you to Train. Coming
   back from a workout or an exercise always lands at the top of a long list, so you lose your place. The weekly
   check-in, opened from Today, lights up the More tab. With the History filters coming this week, Back from a
   workout would also clear your filters.
4. **Exercise history is buried.** To see your bench press records you go Train, Exercises, type the name, tap it
   (3 taps and typing), and on the phone the records sit under a large muscle diagram. During a workout on the phone
   there is no history at all. Exercise names in past workouts and routines are plain text, not links.
5. **This week's queued Train change first removed "Resume" from the Train page.** That would have left the small
   floating bar as the only way back into a running workout from Train. Its fix round now puts Resume back. Keep
   it, and keep the floating bar on Train as well: the big card scrolls away when you look at recent workouts.

**The proposed fixes** (all keep or reduce taps, keep back links and keep actions where people look)

1. Add, Scan and Quick add buttons at the top of the Food tab on the phone.
2. A back button at the top left of every page that is not a main tab, named after where it goes ("‹ More",
   "‹ Body").
3. Back returns to the page you came from, at the same scroll position; the tab bar lights up the tab you came from.
4. Keep Resume on the Train page while a workout runs (hide the Start buttons there instead), and keep the floating
   workout bar on every page.
5. Every exercise name opens that exercise's history; records come first on the exercise page; recent records on
   the Train page.
6. Smaller ones: the workout screen's back button becomes "Minimise" and returns you where you were; a Settings gear
   on the More page; later, after a design pass, one "+" button on every phone tab.

Each fix except the "+" button fits in about 2 hours of building, so all of them fit in one batch. The "+" button
needs your approval and a design pass first.

**Taps before and after** (phone / desktop; "scroll" means a scroll is needed before the first tap)

| Job | Today's preview | After this week's queued fixes | After the proposed fixes |
|---|---|---|---|
| Log a set, workout running, from any page | 2 / 2 | 2 / 2 | 2 / 2 |
| Start today's planned workout from Today | 1 / 1 | 1 / 1 | 1 / 1 |
| Log a recent food from the Food tab | 3 + scroll / 3 | 3 + scroll / 2 | **2 / 2** |
| Quick add calories from the Food tab | 3 + scroll / 3 | 2, likely + scroll / 2 | **2 / 2** |
| Scan a barcode from the Food tab | 2 + scroll / 2 | 1, likely + scroll / 1 | **1 / 1** |
| Get back from Body, Targets, Settings or the food lists (phone) | no back button | check-in and settings sections get one | **1 tap everywhere** |
| Back from a workout opened on the Train page | lands on the History list | same | **lands on Train** |
| Back to History after opening an older workout | top of the list, scroll again | same | **same spot** |
| Exercise records from Today | 3 + typing (+ scroll on phone) / 3 + typing | same | **2 to 3, no typing** |
| Exercise history from a past workout | 3 + typing / 3 + typing | same | **1 / 1** |
| Exercise history during a workout | none on phone / on screen | 1 / on screen | 1 / on screen |
| Back into a running workout from Train | 1 (card or bar) / 1 | 1 (card or bar, after its fix round) / 1 | 1 (card or bar) / 1 |

Everything else (find a past food day, log weight, the check-in, settings, account, export) takes 1 to 3 taps today
and stays that way. Things I could not test: the iPhone edge swipe in the Home Screen app, and Safari's own toolbar,
which hides a little more of each screen than the Home Screen app does.

---

## 1. Method

- **Build.** Integration commit 42f749b plus the Q3-0 capture harness (merge daa9cb5), one production build, served
  by the visual Playwright config on port 4985. Two projects: **iphone-webkit** (390×844, touch, WebKit) and
  **desktop-chromium** (1440×900). Seed data from the capture harness: "today" is Sun 6 Dec 2026, with a program, two
  routines, past workouts, a food history, a weight series and a weekly check-in that is due.
- **Spec.** `e2e/visual/nav.visual.ts` (committed). `@nav map` walks every top-level page and sub-page and records
  its h1, back control (label, href, position before or after the h1), tab or sidebar highlight, landmarks and the
  floating bar, with and without an active workout. `@nav jobs` runs each common job through a small tap counter;
  `@nav index` builds the contact sheet.
- **Counting rules.**
  - A **tap** is one click or touch on a control. Typing is listed as a separate step and not counted as a tap.
  - Every job starts cold: a fresh session and page load on the starting page (Today unless the job says otherwise),
    at the top. "Workout running" jobs use the harness's `active` profile, which has a workout in progress.
  - A job ends where the user can see the result: the set checked, the food in the diary, the logger open, the
    history page or panel on screen, the scanner or Ask AI page open.
  - A tap whose target was not inside the visible screen when the step began (hit test with `elementFromPoint`) is
    marked **[scroll first]**. The scroll itself is not counted as a tap, but the table shows how many there were.
    A scroll on the phone is a real cost: it is the step people miss.
  - Two final taps that open a system dialog (Add photo opens the photo picker, Export JSON starts a download) are
    ringed and counted but **not made**. The check-in job ends on the open check-in page.
  - Add Food tabs are tapped only when they are not already selected, so the counts are the fewest real taps.
  - Each job writes `.shots/NAV-1/flows/<job>-<project>.json` (steps, taps, typing, scrolls, notes) and one picture
    per step with the tapped control ringed and numbered: `.shots/NAV-1/<job>/<project>-NN.png`.
- **Not tested.** The iOS edge swipe in the Home Screen app (Playwright cannot perform it); VoiceOver itself (the map
  records landmarks, headings and accessible names instead); real-device layout with the Safari toolbar (the
  iphone-webkit viewport has no toolbar, which matches the Home Screen app, not Safari).

## 2. Navigation map on 42f749b

Measured with `e2e/visual/nav.visual.ts` (`@nav map`) at 390×844 (iphone-webkit) and 1440×900 (desktop-chromium) on
the seeded demo data. Raw data: `.shots/NAV-1/map-<project>.json`, `map-active-<project>.json`; one picture per
route in `.shots/NAV-1/map/`.

### 2.1 Top level

| | iPhone (390) | Desktop (1440) |
|---|---|---|
| Primary | Bottom tab bar: **Today · Food · Train · Progress · More** | Sidebar: **+ Add (Ctrl+K)**, then **Today · Food · Train · Progress · Body** |
| Secondary | More hub: *Tracking & library* (Body & Weight, Progress Photos, Targets & Check-in, Custom Foods, Recipes, Saved Meals), *Account & data* (Account & Sync, Export & Import), *App* (Settings, About & Licences, Diagnostics). **Settings starts at the bottom edge of the first screen; About and Diagnostics are below it** ([picture](../../.shots/NAV-1/map/iphone-webkit-more.png)). | Sidebar second group: Targets, Food Library, Settings, Account, Data, About; footer: sync badge ("Local only"), Shortcuts, Diagnostics |
| Global Add | **None.** Today's six quick actions are the only "add anything" place; there is no + on other tabs. | **+ Add** opens the command palette (Ctrl+K) with every log action |
| Body | 2 taps (More → Body & Weight, or Progress → Open Body) | 1 click (sidebar) |
| Settings | 2 taps (More → Settings, at the fold) | 1 click |

### 2.2 Sub-pages and their back links

"Before h1" means the back control sits in the header row, where iOS users look for it. Targets are fixed routes, not
the real previous page (`href` in the map JSON), unless noted.

| Route | Back control at 390 | Goes to | Label right? | Back control at 1440 | Note |
|---|---|---|---|---|---|
| `/body` | **none** | — | — | none (sidebar item) | Phone: reached from More or Progress; Home Screen app has no way back except the tab bar |
| `/body/photos` | "Body" (before h1) **and** a second "Back" (after h1) | `/body` | duplicate | same | Two back controls; Q3-4-16; Q3F-4 replaces with one header |
| `/targets` | **none** | — | — | none | Reached from More, Progress, Check-in; 3,652 px long page (Q3-4-10) |
| `/check-in` | **none** | — | — | none | Reached from the Today card, but the tab bar highlights **More** (wrong section). Q3-4-16; Q3F-4 adds "Back to Today" (phone only) |
| `/settings` | **none** | — | — | n/a (sidebar) | Phone hub of sections; Q3F-1 adds back links on the section pages, not on this hub |
| `/settings/$section` | none (hand-made header, Q3-1-3) | — | — | master-detail | Q3F-1: "Settings" back link. Checked in code: the map run used a stale section URL and recorded a 404 |
| `/account`, `/data`, `/about`, `/diagnostics` | icon "Back to More" (before h1) | `/more` | yes on phone | **hidden** | Fine; desktop reaches them from the sidebar |
| `/about/licenses` | "Back to About Castiron" | `/about` | yes | yes | — |
| `/food/$day/add` | × close only | diary | n/a | × close (right pane) | No back arrow; × is fine for a sheet |
| `/food/$day/scan` | × close only | diary | n/a | modal | Fine (full-screen camera) |
| `/food/$day/ask-ai` | "Back to Quick add" (before h1) | Add Food, Quick tab | yes | yes (after h1) | — |
| `/food/library/{foods,recipes,meals}` | **none** | — | — | none | List pages from More; h1 "Food library" for all three |
| `/food/library/*/$id` | "Back" / "Back to list", **after the h1** | list | wording differs ("Back" vs "Back to list"); placement wrong | none (master-detail) | h1 stays "Food library", not the item name |
| `/train/history`, `/exercises`, `/routines`, `/programs` | "Back to Train" or "Train" (before h1) | `/train` | mixed ("Back to Train" vs "Train") | same | Desktop also has Train sub-tabs |
| `/train/routines/$id`, `/programs/$id` | "Routines" / "Programs" | list | yes | yes | — |
| `/train/exercises/$id` | "Back to Exercises" | `/train/exercises` | **wrong when opened from the logger or Progress** | same | Fixed target |
| `/train/workout/$id` (past) | "Back to History" | `/train/history` | **wrong when opened from Today, Train hub or Progress** | same | Fixed target; bare `/train/history`, so Q3F-3d's History filters (`q`, `program`, `month`) are lost on Back (P3 c) |
| `/train/workout/$id` (active) | "Back to Train" | `/train` | **wrong when opened from Today, Food or the bar** | same | The **tab bar stays visible** (ia.md §1.1 says hide it and show a minimise header) |
| `/progress/strength`, `/volume`, `/nutrition` | "Progress" (before h1) | `/progress` | yes | yes | Progress also has a sub-nav (Overview, Strength Score, Volume & Freshness, Nutrition, Targets) |
| `/progress/exercise/$id` | "Strength Score" | `/progress/strength` | **wrong when opened from Train or the logger** | same | Fixed target |
| unknown route | "Back to Today" (after h1) | `/today` | yes | yes | — |

Summary: **6 phone pages have no way back except the tab bar** (Body, Targets, Check-in, Settings hub, settings
sections, the three library lists). Five have a back link whose fixed target is often not where you came from. The
labels mix "Back to X", "X" and "Back". Two pages put the back link after the title.

### 2.3 Other navigation parts

- **Floating bars.** One slot (ia.md §4): the active-workout bar (complementary region "Active session…") on every
  page except the logger, with rest time when a timer runs. It is the fastest way back to a workout (1 tap). It sits
  over the last row at full scroll on four routes (Q3-1-7, Q3-3-6).
- **Keyboard shortcuts (desktop).** Ctrl/⌘+K palette; `?` shortcuts dialog; `g t`/`g f`/`g w`/`g p`/`g b`/`g s`
  go to Today/Food/Train/Progress/Body/Settings; `q` Quick add; `w` + Water. The palette shows "Log weight" twice
  (Q3-1-8) and offers "Start workout" during a workout (Q3-1-9).
- **Scroll position.** Every route change scrolls to the top, so Back from a past workout or an exercise drops you at
  the top of a 4,000 px History list. Tabs open at their root; they do not remember the sub-page you were on.
- **Screen readers.** Every page has one h1 and a `main` landmark; the phone tab bar is `nav "Bottom navigation"`,
  the sidebar `aside "Sidebar navigation"` with `nav "Primary navigation"` and `nav "Secondary navigation"`. Gaps:
  Today and the diary show the same visible title "Today · Sun, Dec 6" (the diary's h1 has a hidden "Food diary,"
  prefix, so screen readers can tell them apart, but sighted users cannot; Q3F-2 renames the diary to "Food");
  library item pages keep the h1 "Food library" instead of the item name. Back controls on Train, Account, Data,
  About and Diagnostics pages are an icon-only "‹" with an accessible name ("Back to Train"); on Progress and Body
  they show the parent's name as text. Both pass WCAG, but the visible style differs from section to section.
- **Home Screen app.** With no browser toolbar, the in-page back link and the tab bar are the only ways back. The iOS
  edge swipe in a standalone web app does not trigger history back unless the app adds it; **unverified** here
  (Playwright cannot perform a WebKit edge swipe on a standalone web app). Treat every sub-page without a back link
  as a dead end on the Home Screen app.

### 2.4 Where the app differs from ia.md

| ia.md | 42f749b | Effect |
|---|---|---|
| §1.1: child routes show a 44×44 Back button on the left of the mobile header | 6 phone sub-pages have none; 2 put it after the h1 | Dead ends in the Home Screen app |
| §1.1 #3: the tab bar hides in the active logger, replaced by a header with back/minimise | Tab bar stays; back goes to Train | Two competing exits; logger loses 56 px |
| §1.2: Targets & Check-in row has a direct link to `/check-in` when due | Row goes to `/targets` only (the check-in link is inside Targets) | +1 tap from More |
| §3.1: Today "Start workout" switches to "Resume workout" when active | Label stays "Start workout" (Q3-1-9) | Fixed by Q3F-1 |
| §3.2: Mobile diary has sticky section `+ Add` buttons **plus header Scan and Quick Add** | Section + buttons are below a full screen of summary; no header Scan/Quick | Food tab needs a scroll before any log action (Q3-2-9) |
| §1.3: desktop diary has an always-ready Add Food pane | Pane opens only after a click (Q3-2-8) | Fixed by Q3F-2 |
| §2: `/check-in` belongs to Today card / More | Tab bar highlights More when opened from Today | Wrong "you are here" |

## 3. Tap counts on 42f749b

From `.shots/NAV-1/flows/*.json` (29 jobs × 2 projects, all passed). Taps are counted; typing and scrolls are listed.
"(scroll first)" marks a tap whose control was off screen when the step began. The batch-15 column is worked out from
the branch diffs (§4), not measured. Every job has one picture per tap in its folder; the contact sheet is
`.shots/NAV-1/index.html`.

| Job | 390 (42f749b) | 1440 (42f749b) | Path at 390 | After batch 15 (390 / 1440) | Pictures |
|---|---|---|---|---|---|
| **Log a set** | | | | | |
| Log a set, workout running, from Today | **2** | **2** | the active-workout bar → the set check (Set 1) | same; Today also offers "Resume workout" (Q3F-1) | [set-active-from-today](../../.shots/NAV-1/set-active-from-today/) |
| Log a set, workout running, from the food diary | **2** | **2** | the active-workout bar → the set check (Set 1) | same | [set-active-from-food](../../.shots/NAV-1/set-active-from-food/) |
| Log a set with no workout: start empty, add an exercise, log the set | **5** + 1 typing | **5** + 1 typing | Train (tab bar / sidebar) → Start empty workout → Add exercise → type bench press → the first exercise → the set check (Set 1) | same (LG-1 not assessed) | [set-no-workout](../../.shots/NAV-1/set-no-workout/) |
| **Log food** | | | | | |
| Log food from search, from Today | **3** + 1 typing | **3** + 1 typing | Log food (quick action) → the Search tab → type chicken breast → + on the first result | **2** + typing / **2** + typing (search ready on open, Q3F-2) | [food-search-from-today](../../.shots/NAV-1/food-search-from-today/) |
| Log food from search, from the food diary | **2** + 1 typing + 1 scroll | **2** + 1 typing | + on the first meal (diary) (scroll first) → type chicken breast → + on the first result<br>1440: + on the first meal (diary) → type chicken breast → + on the first result | same / **1** + typing (always-ready pane, Q3F-2) | [food-search-from-food](../../.shots/NAV-1/food-search-from-food/) |
| Log a recent food, from Today | **2** | **2** | Log food (quick action) → + on the first recent food | same | [food-recent-from-today](../../.shots/NAV-1/food-recent-from-today/) |
| Log a recent food, from the food diary | **3** + 1 scroll | **3** | + on the first meal (diary) (scroll first) → the Recent tab → + on the first recent food<br>1440: + on the first meal (diary) → the Recent tab → + on the first recent food | same / **2** (pane → Recent → +) | [food-recent-from-food](../../.shots/NAV-1/food-recent-from-food/) |
| Scan a barcode, from Today, up to the open scanner | **1** | **1** | Scan barcode (quick action) | same | [food-scan-from-today](../../.shots/NAV-1/food-scan-from-today/) |
| Scan a barcode, from the food diary, up to the open scanner | **2** + 1 scroll | **2** | + on the first meal (diary) (scroll first) → Scan<br>1440: + on the first meal (diary) → Scan | **1** (diary Scan button at the bottom edge) / **1** (pane Scan) | [food-scan-from-food](../../.shots/NAV-1/food-scan-from-food/) |
| Quick add calories, from Today | **2** + 1 typing | **2** + 1 typing | Quick add (quick action) → type energy 350 kcal → Add | same | [food-quick-add-from-today](../../.shots/NAV-1/food-quick-add-from-today/) |
| Quick add calories, from the food diary | **3** + 1 typing + 1 scroll | **3** + 1 typing | + on the first meal (diary) (scroll first) → the Quick tab → type energy 350 kcal → Add<br>1440: + on the first meal (diary) → the Quick tab → type energy 350 kcal → Add | **2** + typing (diary Quick button) / **2** + typing (pane Quick tab) | [food-quick-add-from-food](../../.shots/NAV-1/food-quick-add-from-food/) |
| Ask AI about a meal photo, from Today, up to the open Ask AI page | **2** | **2** | Quick add (quick action) → Ask AI | same (also Log food → Ask AI with the Q3F-2 fix round) | [food-ask-ai-from-today](../../.shots/NAV-1/food-ask-ai-from-today/) |
| Ask AI about a meal photo, from the food diary, up to the open Ask AI page | **3** + 1 scroll | **3** | + on the first meal (diary) (scroll first) → the Quick tab → Ask AI<br>1440: + on the first meal (diary) → the Quick tab → Ask AI | **2** / **1** (Ask AI beside Scan, Q3F-2 fix round, not pushed yet) | [food-ask-ai-from-food](../../.shots/NAV-1/food-ask-ai-from-food/) |
| **Start a workout** | | | | | |
| Start an empty workout, from Today | **2** | **2** | Train (tab bar / sidebar) → Start empty workout | same | [start-empty-from-today](../../.shots/NAV-1/start-empty-from-today/) |
| Start a routine (Lower A), from Today | **3** | **2** | Train (tab bar / sidebar) → Routines (Train hub tile) → Start beside Lower A (Routines list)<br>1440: Train (tab bar / sidebar) → Start beside Lower A (My Routines) | same | [start-routine-from-today](../../.shots/NAV-1/start-routine-from-today/) |
| Start the program's next day, from Today | **1** + 1 scroll | **1** + 1 scroll | Start Upper A (Today card) (scroll first) | same | [start-program-from-today](../../.shots/NAV-1/start-program-from-today/) |
| Start the program's next day, from Train | **1** | **1** | Start Upper A (Up next) | same | [start-program-from-train](../../.shots/NAV-1/start-program-from-train/) |
| **Find history** | | | | | |
| A past workout's details, from Today | **2** | **2** | Train (tab bar / sidebar) → Lower B (Recent workouts) | same (History gets filters, Q3F-3d) | [history-workout](../../.shots/NAV-1/history-workout/) |
| A past food day (yesterday), from Today | **2** | **2** | Food (tab bar / sidebar) → Previous day | same | [history-food-day](../../.shots/NAV-1/history-food-day/) |
| An exercise's PRs and history (bench press), from Today | **3** + 1 typing | **3** + 1 typing | Train (tab bar / sidebar) → Exercises → type bench press → Barbell Bench Press | same | [history-exercise](../../.shots/NAV-1/history-exercise/) |
| An exercise's history during a workout | **1** | **1** | the exercise name | **1**, History sheet in the logger (Q3F-3a) / same | [history-exercise-in-workout](../../.shots/NAV-1/history-exercise-in-workout/) |
| The weight trend, from Today | **2** | **1** | More (tab bar) → Body & Weight (More)<br>1440: Body (sidebar) | same | [history-weight-trend](../../.shots/NAV-1/history-weight-trend/) |
| **Other jobs** | | | | | |
| Change the calorie target, from Today | **2** | **1** | More (tab bar) → Targets & Check-in (More)<br>1440: Targets (sidebar) | same; the preview and Save move up (Q3F-4) | [targets](../../.shots/NAV-1/targets/) |
| Log body weight, from Today | **2** + 1 typing | **2** + 1 typing | Log weight (quick action) → type weight 82.4 → Save | same | [log-weight](../../.shots/NAV-1/log-weight/) |
| Add a progress photo, from Today, up to the photo picker | **3** | **3** | More (tab bar) → Progress Photos (More) → Add photo (opens the photo picker)<br>1440: Body (sidebar) → Open progress photos → Add photo (opens the photo picker) | same | [progress-photo](../../.shots/NAV-1/progress-photo/) |
| The weekly check-in, from Today | **1** | **1** | Review (check-in card) | same; gets "Back to Today" on the phone (Q3F-4) | [check-in](../../.shots/NAV-1/check-in/) |
| Open settings, from Today | **2** | **1** | More (tab bar) → Settings (More)<br>1440: Settings (sidebar) | same; settings sections get a back link (Q3F-1) | [open-settings](../../.shots/NAV-1/open-settings/) |
| Check sync and account, from Today | **2** | **1** | More (tab bar) → Account & Sync (More)<br>1440: Account (sidebar) | same | [sync-account](../../.shots/NAV-1/sync-account/) |
| Export data, from Today | **3** | **2** | More (tab bar) → Export & Import (More) → Export JSON (downloads the backup)<br>1440: Data (sidebar) → Export JSON (downloads the backup) | same | [export-data](../../.shots/NAV-1/export-data/) |

### 3.1 What the numbers say

- **Against the design budgets** (design README §3). Planned set: 1 tap inside the logger, 2 from any other page
  through the floating bar, met. Recent food from Today ≤ 3: **2**, met. Start the programmed workout from Today ≤ 2:
  **1**, met (the Today card's Start needs a scroll at both widths, but the "Start workout" quick action, which starts
  the same day, is on the first screen, so 1 tap without a scroll). Quick add ≤ 2: **2** from Today, met; **3 (+ a
  scroll on the phone)** from the Food tab, **broken** (Q3F-2 brings it to 2).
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
- **Exercise history is the longest common job:** 3 taps and typing at both widths, and on the phone the records sit
  under the muscle diagram ([picture](../../.shots/NAV-1/history-exercise/iphone-webkit-04.png)). In the phone logger
  the exercise's menu has no History item
  ([picture](../../.shots/NAV-1/history-exercise-in-workout/iphone-webkit-02.png)); the desktop logger shows the
  history in its side panel.
- **Prefill helps.** Starting an empty workout and logging the first set takes 5 taps and one search at both widths,
  because weight and reps prefill from the last session.

## 4. What batch 15 already changes

Read from each branch's note and its three-dot diff against 42f749b; nothing was built or run here. "Effect" names
the job rows in §3 it changes.

| Task (branch tip) | Navigation change | Effect on taps / back links | Call |
|---|---|---|---|
| **Q3F-1** shell (4824833; a fix round is running) | Shared sub-page header with back links: settings sections → "Settings", account flows → "Account", diagnostics header; sticky-header pin guard; `--floating-room` padding so the workout bar no longer covers the last row (Q3-1-7); Today quick action becomes **"Resume workout"** while a workout runs (Q3-1-9); More hub tweaks | Back links on settings sections and account flows. The `/settings` hub itself still has no back on phone. Taps unchanged. | Keep. Extend the same header to the pages in proposal P2. |
| **Q3F-1k** UI kit (1dd26a9) | Tabs scroll the active tab into view and show edge fades (Q3-2-12) | Tabs no longer hide off-screen at 320 px / 200 % text | Keep |
| **Q3F-2** food (01607dd; fix round adds **Ask AI** beside Scan and Quick add in the Search tab) | Search box ready at the top of Add Food in every tab; phone diary gets **Scan** and **Quick** buttons (`lg:hidden`) in the toolbar row; desktop diary gets the always-ready Add pane with a meal Select (Q3-2-8, Q3-2-9); diary h1 becomes "Food" | Search from Today 3 → **2**; scan from the diary 3 → **1** (phone: after a scroll, see below); quick add from the diary 3 → **2** (phone) / **1** (desktop Quick tab in the pane); Ask AI from the diary 3 → **2** | Keep, but the phone Scan/Quick row sits in the Micronutrients/Select row **after** the macro summary and week strip. On 42f749b that row starts at y ≈ 755 px; Q3F-2 also wraps the summary in a padded card, so the new buttons land at about y ≈ 790 px, under the top of the tab bar (estimate from the 42f749b layout; not built). Move it into the header (P1). |
| **Q3F-3a** logger (7b31e64) | Finish guard for undone sets (Q3-3-4); exercise name or ••• → **History** sheet inside the logger on phone (Q3-3-5) | Exercise history from a workout: phone 4 → **1**, without leaving the logger | Keep |
| **Q3F-3d** hub (03a4dee) | History filters (Q3-3-14); routines say "Start" with a guard while a workout runs (Q3-3-7); **removes Resume from the Train hub card**, leaving the floating bar as the only way back to the active workout from Train | Back to a workout from Train: still 1 tap (bar), but the big card button is gone | **Change** — see below |
| **Q3F-4** body (b6aecc4) | `/check-in` gets a PageHeader with "Back to Today" (phone only); `/body/photos` gets one header with one back link (Q3-4-16); targets preview moves up (Q3-4-10) | Check-in gets a way back on phone; photos loses its duplicate back | Keep. Make the check-in back go to where you came from (Today or Targets). |
| **LG-1** logger stepper (in progress) | No remote branch found at 02:45 UTC | Not assessed | — |

**Q3F-3d call: change it — keep Resume on the Train hub card.** The floating bar alone works (1 tap), but Kavin's
rule says to keep key actions where users look for them. On Train, people look at the top card for "what do I do
now"; with a workout running, the answer is "Resume". Today keeps "Resume workout" as a quick action (Q3F-1), so
removing it on Train makes the two hubs disagree. The Q3-3-6 complaint (the card repeats the bar) is solved better by
making the card the **only** primary action while active (hide "Start …" and "Start empty"), not by removing it. Cost:
restore the button in the hub card (about 15 minutes) and keep Q3F-3d's guard for routine Start buttons. The double
padding that Q3F-3d's own bottom room and Q3F-1's `--floating-room` would add on `/train` should be checked when both
merge.

**Update (03:15 UTC):** the Q3F-3d review (m-3 on Kav1n/q3f-3d-review) asks for the same Resume button, and the
Q3F-3d fix round now restores it and leaves the floating bar alone. The review also suggests hiding the floating
bar on `/train` while no rest timer or banner shows. **Call: keep the bar on `/train`.** Reasons:

1. The hub card scrolls away. On the phone the card and "Start empty workout" fill the top 270 px and Recent workouts
   sit below them
   ([picture](../../.shots/NAV-1/map/iphone-webkit-train.png)); once you scroll to them, the bar is the only Resume
   left on screen. Hiding it there would turn "back to my workout" into scroll-up-then-tap.
2. The bar is the one place that is the same on every page (elapsed time, rest time, Resume). Hiding it on one tab
   teaches people that it is sometimes gone, and it would pop in and out on `/train` as rest timers start and end.
3. The logger hides it because the logger *is* the workout; `/train` is not.

The review's two real points are better fixed directly: keyboard order (the card's Resume comes first in `main`, so
the bar no longer has to be reached by tabbing through the hub) and overlap (Q3F-1's `--floating-room`; check that it
and Q3F-3d's own bottom padding do not add up twice). Accept the visual duplicate: the card is content, the bar is
chrome, as on Today. Files if the bar ever changes: `ActiveWorkoutBar.tsx` (Q3F-1's file), not the hub.

## 5. Proposals, ranked

Ranked by impact on the four common jobs (log a set, log food, start a workout, find history), then by effort.
Every proposal keeps or reduces taps, keeps back links and keeps key actions where users look (Kavin's rule,
2026-12-09). "Quick win" = about 2 hours or less, fits batch 16. "Larger" = needs Kavin's approval and a design pass.
Tap counts are 390 / 1440, taken from §3 (42f749b) and, after the change, worked out by hand from the same path.

| Rank | Proposal | Jobs it helps | Taps at 390 (before → after) | Label |
|---|---|---|---|---|
| P1 | Add, Scan, Quick add at the top of the Food tab | log food | food jobs from the Food tab: 2–3 + scroll → 1–2 | quick win |
| P2 | A back link on every sub-page | every job behind More | dead end → 1 | quick win |
| P3 | Back to the real previous page, same scroll, filters kept | find history | 2 → 1; no re-scroll | quick win (at the 2 h limit) |
| P4 | Keep Resume on the Train hub; keep the bar | log a set | 1 → 1, where people look | quick win (mostly done by the Q3F-3d fix round) |
| P5 | Exercise names open their history | find history | 3 + typing → 1–3, no typing | quick win |
| P6 | Tab highlight by origin | all | 0 change | quick win |
| P7 | Logger Back becomes "Minimise", tab bar stays | log a set | 1 → 1, right place | quick win |
| P8 | Settings gear and sync badge on More | settings | 2 → 2, always on screen | quick win |
| P9 | One "+" on every phone tab | log anything | equal | larger |

### P1 — Put Add, Scan and Quick add at the top of the Food tab (quick win)

- **Problem.** On the phone the Food tab opens on a full screen of summary (calorie ring, four macro bars, week
  strip). The first way to log anything, the meal "+", is below the fold
  ([picture](../../.shots/NAV-1/map/iphone-webkit-food_2026-12-06.png),
  [first tap](../../.shots/NAV-1/food-search-from-food/iphone-webkit-01.png)). Q3F-2 adds Scan and Quick buttons, but
  in the toolbar row under the summary, at about the top of the tab bar. ia.md §3.2 asks for header Scan and Quick
  Add; Q3-2-9.
- **Change.** In the diary's page header on phones, three buttons on the title row: **+ Add** (opens Add Food on the
  Recent tab, with Q3F-2's search box at the top and the meal chosen by time of day, as Today's "Log food" does),
  **Scan**, **Quick add**. Keep the per-meal "+". Desktop keeps Q3F-2's always-ready pane.
- **Taps (390 / 1440), from the Food tab:** search 2 + scroll → **2, no scroll** / 2 → **1** with Q3F-2's pane;
  recent 3 + scroll → **2** / 3 → **2**; scan 2 + scroll → **1** / 2 → **1**; quick add 3 + scroll → **2** / 3 →
  **2**; Ask AI 3 + scroll → **2** (with Q3F-2's fix round) / 3 → **2**.
- **Files.** `apps/web/src/features/nutrition/diary/DiaryPage.tsx` (header actions; move Q3F-2's `lg:hidden`
  buttons), its test, `e2e/visual/nav.visual.ts` expectations.
- **Risks.** Header crowding at 320 px / 200 % text: use icon buttons with visible labels that wrap to a second row
  (Q3-1-6 asks for one header row; allow wrap only at large text). 44 × 44 targets. Desktop unchanged. Home Screen
  app: none.
- **Caliber / MFP.** MFP puts a centred **+** in the tab bar and "Add Food" under every meal (myfitnesspal.md §3
  flows 2–4: search 4–6 taps, barcode 3–4, quick add 4). Caliber has a floating **+** (caliber.md §4). Ours: logging
  is 1–2 taps from the Food tab with no FAB covering the last food row, and search is local (no network wait).

### P2 — A back link on every sub-page, in the same place, with the same label style (quick win)

- **Problem.** Six phone pages have no way back except the tab bar: Body, Targets, Weekly check-in, the Settings
  hub, settings sections, the three food-library lists (§2.2). In the Home Screen app there is no browser back
  button, so these are dead ends. Two pages put "Back" after the title (library items, photos). Labels mix "Back to
  Train", "Train" and "Back" ([Body](../../.shots/NAV-1/map/iphone-webkit-body.png),
  [Targets](../../.shots/NAV-1/map/iphone-webkit-targets.png),
  [Check-in](../../.shots/NAV-1/map/iphone-webkit-check-in.png),
  [Settings](../../.shots/NAV-1/map/iphone-webkit-settings.png)). Q3-1-3, Q3-4-16.
- **Change.** Use Q3F-1's shared sub-page header everywhere a page is not a tab root: a 44 × 44 "‹" button at the
  left of the title row whose accessible name and visible text is the parent's name ("‹ More", "‹ Body",
  "‹ Settings", "‹ Today"). Pages: `/body` (‹ More; hidden on desktop where Body is a sidebar root), `/targets`
  (‹ More), `/check-in` (‹ Today, from Q3F-4), `/settings` hub (‹ More), settings sections (‹ Settings, from Q3F-1),
  library lists (‹ More) and items (‹ Custom foods / Recipes / Saved meals, before the h1; the h1 becomes the item
  name). `/body/photos` keeps one "‹ Body" (Q3F-4).
- **Taps.** No job gets longer. Getting back from any of these pages: 390 "tab bar → scroll → row" (2+ taps) →
  **1**; 1440 unchanged (sidebar).
- **Files.** `apps/web/src/ui/PageHeader.tsx` (or Q3F-1's sub-page header); `features/body/BodyPage.tsx`;
  `features/targets/TargetsPage.tsx` and `features/targets/checkin/`; `app/SettingsHost.tsx` and
  `features/settings/sections/`; `features/nutrition/library/LibraryPage.tsx` and `EditorShell.tsx`; their tests.
- **Risks.** Accessibility: one h1 per page, the back link is a real link (works with VoiceOver rotor), label not
  "Back" alone (WCAG 2.4.4/2.4.6). Desktop: hide the back link where the page is a sidebar root (Body, Targets,
  Settings), as Q3F-1 does for More pages. Home Screen app: this is the fix.
- **Caliber / MFP.** Both are native apps with a system back chevron and edge swipe on every pushed screen
  (caliber.md §4 sub-tabs; myfitnesspal.md §4 notes power tools "3–4 taps deep" behind Profile). A web app on the Home
  Screen gets neither for free, so we must draw every back control ourselves; doing it consistently beats MFP's
  buried settings.

### P3 — Back returns to where you came from, at the same scroll position (quick win, at the 2-hour limit)

- **Problem.** Back links go to fixed parents: a past workout opened from Today or the Train hub goes "Back to
  History" (a 4,000 px list you never saw); the logger opened from Today or the bar goes "Back to Train"; an exercise
  opened from the logger goes "Back to Exercises"; a Progress exercise goes to "Strength Score" (§2.2). Every route
  change also scrolls to the top, so Back from a History row loses your place. With Q3F-3d, History gets filters
  (Program, Month, search) kept in the URL (`q`, `program`, `month`); "Back to History" in the past-workout header
  (`WorkoutLoggerPage.tsx`, and the `navigate({ to: '/train/history' })` after a delete) goes to bare
  `/train/history`, so the filters are lost too.
- **Change.** (a) A `useBackTarget(fallback)` helper in the shared header: if the previous entry in this tab's
  history is inside the app, go back (`router.history.back()`) and label the link with that page's title; otherwise
  (cold start, deep link, Home Screen launch) use the fixed fallback. (b) Turn on the router's scroll restoration
  (`scrollRestoration: true`, TanStack Router 1.171) and stop the shell's unconditional `scrollTo(0)` on Back/Forward
  (keep it, and the focus move to `main`, for forward navigation). (c) For History: when a row opens a past workout,
  pass the current History search along (`search: { from: <History href with q, program, month> }`, validated as an
  in-app `/train/history` path, the same pattern as `returnTo.ts`); the header's back link and the after-delete
  navigate use it, else bare `/train/history`. With (a), going back by history already restores the filtered URL;
  (c) covers a reload or a Home Screen relaunch on the workout page.
- **Taps (390 / 1440).** Back from a workout opened on the Train hub: Back lands on History, then Back or the Train
  tab again, 2 → **1** / same. Back from an older workout opened in History: 1 tap plus a scroll through a 4,000 px
  list to find your place → **1, no scroll** / same. Back from the logger opened from Today or Food: lands on Train
  (+1 tab tap to get back) → **1** / same.
- **Files.** `apps/web/src/ui/PageHeader.tsx`, `apps/web/src/app/router.tsx`, `apps/web/src/app/Shell.tsx` (scroll
  effect), `features/training/logger/WorkoutLoggerPage.tsx`, `features/training/exercises/ExerciseDetailPage.tsx`,
  the progress exercise page; reuse the pattern of `features/nutrition/returnTo.ts`, which already does this for Add
  Food. Their tests.
- **Risks.** Labels must not lie: when going back via history, show the previous page's title, not the fixed
  parent's. Focus: after Back, focus the element that was activated (or `main`) for screen readers. Home Screen app:
  launched at a deep link there is no history, so the fallback must stay. Desktop: none.
- **Caliber / MFP.** Native stacks keep scroll and return to the previous screen by default (caliber.md §4: "swipe
  back through history"). Matching this is table stakes; we do better by keeping it across the Home Screen app and
  desktop, where native apps (MFP's desktop site, myfitnesspal.md §4) do not.

### P4 — Keep "Resume" on the Train hub card and keep the floating bar there (quick win; mostly in the Q3F-3d fix round)

- **Problem.** Q3F-3d removes Resume from the Train hub card while a workout runs, leaving only the floating bar
  ([Train hub](../../.shots/NAV-1/map/iphone-webkit-train.png)). The Q3F-3d fix round (running) restores the button;
  its review also proposes hiding the bar on `/train`.
- **Change.** While a workout is active, the hub's top card shows the active workout with **Resume** as its only
  primary button (hide "Start …" and "Start empty workout" there); keep Q3F-3d's routine Start guard. Today keeps
  "Resume workout" (Q3F-1). **Keep the floating bar on `/train`** (§4: the card scrolls away; the bar is the same on
  every page). What is left for batch 16 after the fix round: hide the hub's "Start …" and "Start empty" buttons
  while active, if the fix round does not, and check the bottom padding.
- **Taps.** Back to the active workout from Train: 1 / 1 → **1 / 1** (unchanged), but the action stays where people
  look.
- **Files.** `apps/web/src/features/training/hub/TrainHubPage.tsx` (Q3F-3d's hub card), its test.
- **Risks.** The card and the bar both say Resume (Q3-3-6); acceptable because the card is the page's main content
  and the bar is chrome. Check the double bottom padding (§4).
- **Caliber / MFP.** Caliber restarts an in-progress workout from Home via the + FAB (caliber.md §3 flow 2) and has
  no persistent bar. Ours gives both a bar and a clear card.

### P5 — One tap to exercise history wherever an exercise name appears (quick win)

- **Problem.** An exercise's PRs and history from Today take Train → Exercises → type the name → the row: 3 taps +
  typing at both widths ([pictures](../../.shots/NAV-1/history-exercise/)). On the phone the detail page then opens
  on a muscle diagram, and the PRs and history are below it
  ([picture](../../.shots/NAV-1/history-exercise/iphone-webkit-04.png)). In a past workout, on the Up next card and in
  Progress lists, exercise names are plain text. In the phone logger, tapping an exercise opens a menu with no
  History item ([picture](../../.shots/NAV-1/history-exercise-in-workout/iphone-webkit-02.png); Q3-3-5); the desktop
  logger already shows a history panel. Q3F-3a adds a History sheet to the phone logger.
- **Change.** Make every exercise name a link to its history (past workout rows, routine and program day lists,
  Progress PR rows; the logger keeps Q3F-3a's sheet so a workout is never left). On the phone exercise page, put
  PRs and recent sessions first and the muscle diagram below. Show recent PRs on the phone Train hub (Q3-3-13).
- **Taps (390 / 1440).** From Today: 3 + typing (+ a scroll on the phone page) → **2** through a Train hub PR row
  (lifts with a recent PR) or **3, no typing** through a recent workout / same. From a past workout: Train (tab bar or
  sidebar) → Exercises → type → row, 3 + typing → **1** / same. In the logger: no history on the phone → **1** (Q3F-3a) /
  already on screen.
- **Files.** `features/training/logger/WorkoutLoggerPage.tsx` (past-workout view), `features/training/routines/
  RoutineDetailPage.tsx`, `features/training/programs/`, `features/training/hub/TrainHubPage.tsx`,
  `features/progress/` list rows, tests.
- **Risks.** Nested interactive elements inside clickable rows (make the name the only link in the row). Visible
  link style for WCAG 1.4.1 (not colour alone).
- **Caliber / MFP.** Caliber shows History as a sub-tab one tap from any exercise (caliber.md §3 flow 3). MFP has no
  exercise history (myfitnesspal.md §3 flow 7). Ours matches Caliber and adds the in-workout sheet.

### P6 — The tab bar marks the section you are in (quick win)

- **Problem.** `/check-in` opened from Today's card highlights **More**
  ([picture](../../.shots/NAV-1/check-in/iphone-webkit-02.png)); `/targets` opened from Progress highlights More; the
  user loses the "you are here" cue.
- **Change.** Highlight by origin for the shared pages: check-in under Today, targets under Progress when opened
  there, More otherwise (pass `?from=` or read the previous in-app entry, as in P3).
- **Taps.** 0 change; fewer wrong turns.
- **Files.** `apps/web/src/app/Shell.tsx` (active-tab logic), test.
- **Risks.** `aria-current="page"` must move with the highlight. Desktop sidebar: same rule.
- **Caliber / MFP.** Native tab bars keep the tab you pushed from highlighted; we copy that.

### P7 — Logger exits: keep the tab bar, make Back a "minimise" to where you came from (quick win; ia.md update)

- **Problem.** ia.md §1.1 #3 says the tab bar hides in the active logger and a minimise button returns you while the
  workout stays in the bar. 42f749b keeps the tab bar and labels Back "Back to Train" even when you came from Today
  or Food ([logger](../../.shots/NAV-1/set-active-from-today/iphone-webkit-02.png)).
- **Change.** Keep the tab bar (hiding it would make "jump to Food mid-workout" 2 taps instead of 1, against Kavin's
  rule) and update ia.md. Rename the back control "‹ Minimise" with P3's real-previous-page target.
- **Taps.** Logger → Food: 1 / 1 → **1 / 1**. Logger → back to where you were: 1 → 1, now the right place.
- **Files.** `features/training/logger/WorkoutLoggerPage.tsx` header, `docs/design/ia.md` (coordinator approves).
- **Risks.** 56 px less logger height on phones; the bar is hidden there anyway. Screen readers: the button's name
  must say where it goes ("Minimise workout, back to Today"), and the workout must keep running.
- **Caliber / MFP.** The research does not describe either app's in-workout header, so no claim is made here. Ours:
  the tab bar stays one tap from Food mid-workout, which a full-screen logger cannot offer.

### P8 — Settings and sync status on the More title row (quick win, small)

- **Problem.** On More, the Settings row sits half under the tab bar on the first screen, and About and
  Diagnostics are below it ([picture](../../.shots/NAV-1/open-settings/iphone-webkit-02.png)). In the Home Screen app
  it is still tappable (2 taps, no scroll measured); in Safari, whose bottom toolbar takes about 80 px more, it is
  likely below the fold (unverified). Desktop: 1 click from the sidebar.
- **Change.** A gear button (Settings) on the More title row next to the sync badge; tapping the sync badge goes to
  Account & Sync. The More list stays as it is.
- **Taps.** Open settings 2 → **2**, always on the first screen (also in Safari); check sync 2 → **2** (More →
  badge); export 2 + the Export button → unchanged. 1440 unchanged. No job gets shorter, so it ranks low; it removes
  the one key action that can fall below the fold.
- **Files.** `apps/web/src/app/MoreHub.tsx`, `apps/web/src/ui/SyncBadge.tsx`, tests.
- **Risks.** Two ways to the same place on one screen; acceptable (header shortcut + list row). Badge tap must keep
  its popover on desktop.
- **Caliber / MFP.** MFP moved More to a Profile icon at the top right (myfitnesspal.md §4); Caliber has a Menu tab
  (caliber.md §4). Ours keeps the More tab and adds the shortcut.

### P9 — A global "+" on the phone (larger)

- **Problem.** On the phone, Today's six quick actions are the only place that offers every log action. From Train,
  Progress or More, logging food or weight means going to Today first. Desktop has **+ Add** in the sidebar.
- **Change (needs design).** A "+" in the phone page header of every tab root (not a FAB over content), opening the
  same action sheet as desktop's palette: Log food, Scan, Quick add, + Water, Start / Resume workout, Log weight, Add
  progress photo, Check-in when due.
- **Taps.** From Train or Progress: log weight is Today tab → Log weight → Save (3 taps + typing) and would be
  + → Log weight → Save (3 taps + typing); log a recent food 3 → 3. Equal at
  390; 1440 unchanged. The gain is one consistent place, not fewer taps, so it ranks last.
- **Files.** A new phone header action in `apps/web/src/app/Shell.tsx` (or the shared page header), reusing the
  desktop command palette's action list; tests; a design spec first.
- **Risks.** One more header control at 320 px; duplicate of Today's quick actions.
- **Caliber / MFP.** Both use a + FAB (caliber.md §4, myfitnesspal.md §4). Ours would avoid covering the last row
  (ia.md §3.2).

## 6. Re-running the counts after batch 16

One project per command, from the repo root, after one `npm run build` (AGENTS.md rules):

```sh
nice -n 10 timeout 2700 npx playwright test -c e2e/visual/playwright.visual.config.ts e2e/visual/nav.visual.ts \
  --project=iphone-webkit --workers=1 --grep "@nav jobs"
nice -n 10 timeout 1500 npx playwright test -c e2e/visual/playwright.visual.config.ts e2e/visual/nav.visual.ts \
  --project=desktop-chromium --workers=1 --grep "@nav (jobs|index)"
```

Both projects in one go, or the map as well, go through the shared queue:
`heavy.sh timeout 4800 npx playwright test -c e2e/visual/playwright.visual.config.ts e2e/visual/nav.visual.ts --workers=1`.

The phone run takes about 25 minutes at a load of 60, the desktop run about 9. Each job overwrites
`.shots/NAV-1/flows/<job>-<project>.json` and its pictures; `@nav index` rebuilds `.shots/NAV-1/index.html` from
whatever JSON is there. When a batch-16 change moves a control, update that job's locator in the spec and keep the
job name, so the before and after rows line up. Copy `.shots/NAV-1/flows/` aside first to keep the "before" numbers.
