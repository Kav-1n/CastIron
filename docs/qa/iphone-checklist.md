# Castiron — iPhone Check List

This list is for checking Castiron on a real iPhone before release. Each row is one single
action to tap or try. Mark **Pass**, **Fail**, or **Blocked** in the last column and add a
note if anything feels off.

Rest-timer push alerts are not part of v1.0 and are left out on purpose. Section 5
checks the batch-16 navigation changes.

---

## Operator setup (before handing the phone to Kavin)

Set up the test link once so the iPhone trusts it and offline features can run:

- **PRE-1 (Operator):** Host the production build over trusted HTTPS (`mkcert` on LAN with
  `rootCA.pem` trusted in *Settings -> General -> About -> Certificate Trust Settings*,
  Tailscale Serve `*.ts.net`, or a private `workers.dev` preview with Kavin's OK). Open the
  link once in Safari on the iPhone, reload once, and open **More -> Diagnostics** to confirm
  the offline app cache is active with no errors. *(ARCH §15, §19 #14, PL-1, PL-4)*

---

## Session details (fill in before starting)

| Field | Value |
|---|---|
| Date & time | |
| Tester | |
| iPhone model | |
| iOS version | |
| App version (from **More -> Diagnostics**) | |
| Website link used | |

---

## 1. Install to Home Screen & screen fit

| ID | What to do | What should happen | Ref | Result |
|---|---|---|---|---|
| PRE-2 | Open the link in Safari; read the install card. | Steps match Safari's real menu. | ON-4 | |
| PRE-3 | Tap **Share** -> **Add to Home Screen** -> **Add**. | Crisp icon appears with no dark box. | ON-4 | |
| PRE-4 | Open Castiron from the Home Screen icon. | Opens full-screen; install card is gone. | K5 | |
| PRE-5 | Check all 5 tabs in portrait and landscape. | Clears notch and home bar; no side scroll. | PL-6 | |
| PRE-6a | Start a workout and go to **Today** in portrait. | Workout bar sits cleanly above the tabs. | PL-6 | |
| PRE-6b | Rotate the phone to landscape on **Today**. | Workout bar stays clear of tabs and edges. | PL-6 | |

---

## 2. VoiceOver check

Turn on **VoiceOver** (*Settings -> Accessibility -> VoiceOver*) and open Castiron from the
Home Screen. Swipe right to move through items and double-tap to press them.

| ID | What to do | What should happen | Ref | Result |
|---|---|---|---|---|
| VO-1 | Fresh start: swipe through **Get started** flow. | Reads headings, **Not medical advice**, no login. | ON-1 | |
| VO-2 | Swipe through the cards on **Today**. | Calories, macros, and sync status read clearly. | TD-1 | |
| VO-3a | On **Food**, tap **+250 ml** on the water card. | Speaks the water message without moving focus. | NU-5 | |
| VO-3b | Tap **Undo** in the water message bar. | Removes the 250 ml water entry cleanly. | NU-5 | |
| VO-4a | On **Food**, move to the previous day and back. | Day totals update and read clearly. | NU-1 | |
| VO-4b | On **Food**, open **Micronutrients**. | Missing nutrients are clearly noted aloud. | NU-7 | |
| VO-5a | On **Food**, open a logged food and edit amount. | Totals recompute offline right away. | NU-2 | |
| VO-5b | Delete that logged food, then tap **Undo**. | **Undo** puts the deleted entry right back. | NU-2 | |
| VO-6a | On **Food**, tap **Copy yesterday**. | Copies yesterday's items into today cleanly. | NU-3 | |
| VO-6b | On **Food**, toggle **Day complete**. | Announces whether the day is marked complete. | NU-6 | |
| VO-7a | Tap **Add food** and swipe across all 5 tabs. | Each tab announces whether it is selected. | FD-1 | |
| VO-7b | Search for a food and log it from the results. | Reads name, source, calories, and confirms log. | FD-1 | |
| VO-8 | On **Quick** tab, submit blank, then macros only. | Speaks error clearly; fills calories and logs. | NU-4 | |
| VO-9a | In **Food Library**, create a custom food. | Every form field has a clear spoken label. | FD-5 | |
| VO-9b | In **Food Library**, create a recipe. | Ingredient and cooked-weight fields read well. | FD-6 | |
| VO-9c | In **Food Library**, make and log a saved meal. | Logs the saved meal cleanly in 1 double-tap. | FD-7 | |
| VO-10 | Open **Scan**, type unknown code -> **Create food**. | Camera buttons named; barcode carries over. | FD-3 | |
| VO-11 | Open **Targets**; try a very low calorie goal. | Reads safety warning and **Not medical advice**. | TG-1 | |
| VO-12a | In **Train -> Exercises**, search and filter. | Search box and filter chips announce cleanly. | TR-1 | |
| VO-12b | Open an exercise from the list. | Muscle diagram reads a plain text summary. | TR-1 | |
| VO-12c | Open custom exercise; submit with blank name. | Form error reads alongside the name field. | TR-2 | |
| VO-13 | Start a workout; tick a set; wait out rest timer. | Speaks start, 10 s left, done; not each second. | TR-4 | |
| VO-14a | While rest runs, tap **+15s**. | Timer adds 15 seconds and reads clearly. | TR-7 | |
| VO-14b | While rest runs, tap **−15s**. | Timer removes 15 seconds and reads clearly. | TR-7 | |
| VO-14c | While rest runs, tap **Skip**. | Ends the rest timer cleanly. | TR-7 | |
| VO-15a | In a workout, reorder exercises via move buttons. | Reorders cleanly with no drag gesture needed. | TR-12 | |
| VO-15b | Tap **Finish** and listen to the finish summary. | Reads personal records and Strength Score. | TR-14 | |
| VO-16a | In **Train**, tap **Adapt for your gym**. | Swaps exercises for your gym and reads reason. | PG-8 | |
| VO-16b | Tap **Undo** in the adapt message bar. | Restores the original workout exercises. | PG-8 | |
| VO-17 | On **Progress**, tap **Show data table** on a chart. | Reads a short summary and row-by-row table. | PR-6 | |
| VO-18a | In **Body**, log a weigh-in. | Decimal fields and confirmation read clearly. | BD-1 | |
| VO-18b | In **Body -> Progress Photos**, compare 2 photos. | Pose and side-by-side labels read clearly. | BD-3 | |
| VO-18c | Delete 1 progress photo and tap **Undo**. | **Undo** restores the deleted photo cleanly. | BD-3 | |
| VO-19a | In **Account**, create an account & recovery kit. | Plain security copy reads; focus returns. | AC-1 | |
| VO-19b | Paste a passphrase into a passphrase box. | Paste works without blocking. | AC-1 | |
| VO-20 | In **Settings**, toggle **Numbers-light** mode. | VoiceOver also hides calories and body weight. | WB-2 | |
| VO-21a | Open **Data** and run an export. | Export confirms cleanly via VoiceOver. | DP-1 | |
| VO-21b | Open **Diagnostics** and tap **Copy report**. | Copies report and announces confirmation. | PL-4 | |
| VO-21c | Open **About** and swipe through the page. | Reads all dataset and font licences clearly. | PL-8 | |

---

## 3. iPhone accessibility settings

Test each iPhone setting with Castiron opened from the Home Screen.

| ID | What to do | What should happen | Ref | Result |
|---|---|---|---|---|
| A11Y-1 | Set *Larger Accessibility Sizes* max; check tabs. | Text grows cleanly; no cut-off or side scroll. | K5 | |
| A11Y-2a | Turn on *Switch Control* and move across tabs. | Bottom tabs highlight and switch cleanly. | 2.1.1 | |
| A11Y-2b | With *Switch Control*, tick 1 workout set. | Set ticks with 1 switch press, no dragging. | 2.5.7 | |
| A11Y-3 | On **Food**, turn on *Voice Control*; say **"Tap +250 ml"**. | Visible label presses the button. | 2.5.3 | |
| A11Y-4a | On **Today**, say **"Tap Log food"**. | Opens **Add food** cleanly. | 2.5.3 | |
| A11Y-4b | On **Train**, say **"Tap Start empty workout"**. | Starts an empty workout cleanly. | 2.5.3 | |
| A11Y-5 | Turn on *Reduce Motion*; open sheets and tick a set. | Screens appear right away with no sliding. | 2.3.3 | |
| A11Y-6 | Turn on *Increase Contrast*; check Light & Dark. | Borders, switches, rings, bars stay sharp. | PL-9 | |

---

## 4. iPhone hardware, offline & real-device checks

| ID | What to do | What should happen | Ref | Result |
|---|---|---|---|---|
| IOS-1 | Tap a set weight cell in an active workout. | Built-in number pad opens cleanly above home bar. | TR-3 | |
| IOS-2a | Tap a number box on the **Quick** tab. | Decimal keypad opens; box stays visible above it. | PL-6 | |
| IOS-2b | Tap a number box on **Log weight**. | Decimal keypad opens; box stays visible above it. | PL-6 | |
| IOS-3 | Open **Scan**, allow camera, scan a barcode. | Rear camera focuses and reads code cleanly. | FD-3 | |
| IOS-4 | In **Scan**, lock 10 s, unlock, then reopen app. | Camera resumes cleanly (never stuck black). | FD-3 | |
| IOS-5 | Set Auto-Lock to 30 s; keep workout open 60 s. | Stays awake with **Screen wake lock** on. | TR-4 | |
| IOS-6 | Lock phone during workout, unlock, wait 45 s. | Screen stays awake again automatically. | TR-4 | |
| IOS-7a | Turn on Airplane Mode and log 3 workout sets. | Sets save offline with no error banner. | PL-1 | |
| IOS-7b | Still offline, log 2 foods and **+250 ml** water. | Food and water save offline with no error. | PL-1 | |
| IOS-8 | Swipe app closed and reopen still in Airplane Mode. | Every offline entry is still there. | TR-3 | |
| IOS-9 | Turn Airplane Mode off (signed in); check desktop. | Sync finishes; all entries match on desktop. | AC-3 | |
| IOS-10 | Turn on System Haptics; tick and untick workout sets. | Each tap gives a crisp short vibration. | TR-3 | |
| IOS-11 | Create account or sign in from Home Screen. | Unlock finishes in under 1.5 s (note time). | AC-1 | |
| IOS-12 | Online: log 1 set and swipe home within 1 s. | Reaches desktop now or next open; no dupes. | AC-3 | |
| IOS-13 | Edit while signed in; open **Diagnostics**. | Sync finishes with no error message. | AC-3 | |
| IOS-14 | Open **Settings -> Storage** and **Diagnostics**. | Shows how much space is used and available. | PL-3 | |
| IOS-15 | Turn on Open Food Facts; search a branded food. | Results load cleanly. | K4 | |
| IOS-16 | In **Quick -> Multi-Add**, dictate 2 food lists. | Splits into rows; **Add all** logs them. | K19 | |
| IOS-17 | In **Body -> Progress Photos**, compare 2 photos. | Saves, compares, **Undo** survives restart. | K30 | |
| IOS-18 | Finish a workout; tap **Share summary card**. | iPhone Share Sheet opens with the workout image. | TR-11 | |
| IOS-19 | In **Ask AI**, pick a Camera Roll photo with location. | Photo loads smoothly with no error. | FD-11 | |
| IOS-20 | Tap **Copy prompt & share photo**; check info. | Copies & shares in 1 tap; location stripped. | FD-11 | |
| IOS-21 | Paste AI reply into **Ask AI**; tap **Add all**. | Shows editable **AI estimate** rows & logs. | FD-11 | |

---

## 5. Navigation changes (batch 16)

Batch 16 changed how you move around the app (proposals P1 to P9 in `docs/qa/NAV-1.md`). Open Castiron from the
Home Screen unless a row says Safari. Rows with the same number follow on from each other.

| ID | What to do | What should happen | Ref | Result |
|---|---|---|---|---|
| NV-1 | On **Food**, tap **+ Add** at the top. | Add Food opens on **Recent**, search box at top. | P1 | |
| NV-2a | On **More**, tap the gear at the top. | **Settings** opens. | P8 | |
| NV-2b | Tap **‹ More** at the top left. | You are back on **More**. | P8 | |
| NV-3a | On **More**, tap the sync badge at the top. | **Account & Sync** opens. | P8 | |
| NV-3b | Tap **‹ More** at the top left. | You are back on **More**. | P8 | |
| NV-4 | On **Train**, tap **+** at the top right. | **Add** sheet lists Today's quick actions. | P9 | |
| NV-5 | In that sheet, tap **Log food**. | Sheet closes and **Add Food** opens. | P9 | |
| NV-6a | On **More**, tap **+** at the top right. | The **Add** sheet opens. | P9 | |
| NV-6b | Tap outside the sheet. | Sheet closes (swiping it down does not, yet). | P9 | |
| NV-7 | Look at the **Today** and **Food** headers. | No **+** there; Food keeps its **+ Add**. | P9 | |
| NV-8a | VoiceOver on: on **Train**, double-tap **+**. | Focus moves into the **Add** sheet. | P9 | |
| NV-8b | Double-tap **Close** in the sheet. | Sheet closes; focus goes back to **+**. | P9 | |
| NV-9a | On **Train**, open a past workout. | It opens with **‹ Train** at the top left. | P3 | |
| NV-9b | Tap **‹ Train**. | You are back on **Train** in one tap. | P3 | |
| NV-10a | In **History**, pick a filter. | Only matching workouts are listed. | P3 | |
| NV-10b | Tap **Show more** below the list. | More workouts load. | P3 | |
| NV-10c | Open a workout from the newly loaded rows. | The workout opens. | P3 | |
| NV-10d | Swipe back from the left edge. | Filter, list and your place in it are kept. | P3 | |
| NV-11a | In Safari, paste a past-workout link into a new tab. | The workout opens. | P3 | |
| NV-11b | Tap **‹ History** at the top left. | The **History** list opens. | P3 | |
| NV-12a | With a workout going, tap **Resume** on **Today**. | The workout opens; **Today** shows at top left. | P7 | |
| NV-12b | Mark a set done so the rest timer starts. | The rest timer counts down. | P7 | |
| NV-12c | Tap **Today** at the top left. | Today opens; the workout bar stays at the bottom. | P7 | |
| NV-13a | In the workout, tap a weight box. | The number pad opens at the bottom. | P7 | |
| NV-13b | Tap along the bottom edge of the screen. | No tab opens while the pad is up. | P7 | |
| NV-14a | On **More**, tap **Body & Weight**. | It opens with **‹ More** at the top left. | P2 | |
| NV-14b | Tap **‹ More**. | You are back on **More**. | P2 | |
| NV-15a | In **Settings**, tap **Units & Display**. | It opens with **‹ Settings** at the top left. | P2 | |
| NV-15b | Tap **‹ Settings**. | You are back on the Settings list. | P2 | |
| NV-16a | In **Food Library**, open a custom food. | It opens with **‹ Custom foods** at the top left. | P2 | |
| NV-16b | Tap **‹ Custom foods**. | You are back on the Foods list. | P2 | |
| NV-17a | On **Today**, tap **Review** on the check-in card. | Check-in opens; **Today** tab stays lit. | P2, P6 | |
| NV-17b | Tap **‹ Today**. | You are back on **Today**. | P2 | |
| NV-18 | On Body or a Settings page, swipe from the left edge. | Goes back as smoothly as the header link. | P2 | |
| NV-19 | Max Larger Text: look at Food, More, Train headers. | Buttons stay inside; title not covered. | P1, P8, P9 | |

---

## Summary & sign-off

- **Total checks for Kavin:** 111 (6 install/fit, 39 VoiceOver, 8 iOS accessibility, 23 device, 35 navigation)
- **Passed:** ____ / 111
- **Failed / Blocked:** ____ (list IDs and notes below)
- **Notes:**
