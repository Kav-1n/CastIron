# Castiron — iPhone Check List

This list is for checking Castiron on a real iPhone before release. Each row is one small
thing to tap or try. Mark **Pass**, **Fail**, or **Blocked** in the last column and add a
note if anything feels off.

Rest-timer push alerts are not part of v1.0 and are left out on purpose. Batch-16
navigation checks will be added after batch 16 lands.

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
| PRE-6 | Start a workout, go to **Today**, rotate phone. | Workout bar sits cleanly above tabs. | PL-6 | |

---

## 2. VoiceOver check

Turn on **VoiceOver** (*Settings -> Accessibility -> VoiceOver*) and open Castiron from the
Home Screen. Swipe right to move through items and double-tap to press them.

| ID | What to do | What should happen | Ref | Result |
|---|---|---|---|---|
| VO-1 | Fresh start: swipe through **Get started** flow. | Reads headings, **Not medical advice**, no login. | ON-1 | |
| VO-2 | Swipe through the cards on **Today**. | Calories, macros, and sync status read clearly. | TD-1 | |
| VO-3 | On **Food**, tap **+250 ml**, then tap **Undo**. | Speaks water message calmly; **Undo** removes it. | NU-5 | |
| VO-4 | On **Food**, change day; open **Micronutrients**. | Totals update; missing nutrients are noted. | NU-7 | |
| VO-5 | On **Food**, edit a food, delete it, tap **Undo**. | Totals update offline; **Undo** restores it. | NU-2 | |
| VO-6 | On **Food**, try **Copy yesterday** & **Day complete**. | Copies yesterday; pill reads state. | NU-6 | |
| VO-7 | Tap **Add food**; check all 5 tabs and log a food. | Tabs read selected; results read source & kcal. | FD-1 | |
| VO-8 | On **Quick** tab, submit blank, then macros only. | Speaks error clearly; fills calories and logs. | NU-4 | |
| VO-9 | In **Food Library**, make a food, recipe, and meal. | Every field has a clear label; logs in 1 tap. | FD-5 | |
| VO-10 | Open **Scan**, type unknown code -> **Create food**. | Camera buttons named; barcode carries over. | FD-3 | |
| VO-11 | Open **Targets**; try a very low calorie goal. | Reads safety warning and **Not medical advice**. | TG-1 | |
| VO-12 | Open **Train -> Exercises**, filter, add custom. | Muscle summary reads; errors tie to fields. | TR-1 | |
| VO-13 | Start a workout; tick a set; wait out rest timer. | Speaks start, 10 s left, done; not each second. | TR-4 | |
| VO-14 | In workout, try **+15s**, **−15s**, and **Skip**. | Each rest button reads and updates cleanly. | TR-7 | |
| VO-15 | In workout, reorder via move buttons; **Finish**. | Works without drag; reads PRs and score. | TR-12 | |
| VO-16 | In **Train**, tap **Adapt for `<gym>`** + **Undo**. | Progression notes and **Undo** read cleanly. | PG-8 | |
| VO-17 | On **Progress**, tap **Show data table** on a chart. | Reads a short summary and row-by-row table. | PR-6 | |
| VO-18 | In **Body**, log weight and compare 2 photos. | Pose labels, compare, delete, **Undo** read. | BD-3 | |
| VO-19 | In **Account**, create account & recovery kit. | Security note reads; paste & focus work. | AC-1 | |
| VO-20 | In **Settings**, toggle **Numbers-light** mode. | VoiceOver also hides calories and body weight. | WB-2 | |
| VO-21 | Open **Data**, **Diagnostics**, and **About**. | Export, **Copy report**, and licences read. | DP-1 | |

---

## 3. iPhone accessibility settings

Test each iPhone setting with Castiron opened from the Home Screen.

| ID | What to do | What should happen | Ref | Result |
|---|---|---|---|---|
| A11Y-1 | Set *Larger Accessibility Sizes* max; check tabs. | Text grows cleanly; no cut-off or side scroll. | K5 | |
| A11Y-2 | Turn on *Switch Control*; switch tabs & tick set. | Highlights in order; 1 switch press works. | 2.1.1 | |
| A11Y-3 | Turn on *Voice Control*; say **"Tap +250 ml"**. | Spoken visible label presses the button. | 2.5.3 | |
| A11Y-4 | Say **"Tap Log food"** & **"Tap Start empty workout"**. | Each label activates its own button. | 2.5.3 | |
| A11Y-5 | Turn on *Reduce Motion*; open sheets and tick a set. | Screens appear right away with no sliding. | 2.3.3 | |
| A11Y-6 | Turn on *Increase Contrast*; check Light & Dark. | Borders, switches, rings, bars stay sharp. | PL-9 | |

---

## 4. iPhone hardware, offline & real-device checks

| ID | What to do | What should happen | Ref | Result |
|---|---|---|---|---|
| IOS-1 | Tap a set weight cell in an active workout. | Built-in number pad opens cleanly above home bar. | TR-3 | |
| IOS-2 | Tap a number box on **Quick** and **Log weight**. | iPhone decimal keypad opens; box stays seen. | PL-6 | |
| IOS-3 | Open **Scan**, allow camera, scan a barcode. | Rear camera focuses and reads code cleanly. | FD-3 | |
| IOS-4 | In **Scan**, lock 10 s, unlock, then reopen app. | Camera resumes cleanly (never stuck black). | FD-3 | |
| IOS-5 | Set Auto-Lock to 30 s; keep workout open 60 s. | Screen stays awake past 30 s (Keep Awake on). | TR-4 | |
| IOS-6 | Lock phone during workout, unlock, wait 45 s. | Screen stays awake again automatically. | TR-4 | |
| IOS-7 | Turn on Airplane Mode; log sets, food, water. | Everything saves offline with no error bar. | PL-1 | |
| IOS-8 | Swipe app closed and reopen still in Airplane Mode. | Every offline entry is still there. | TR-3 | |
| IOS-9 | Turn Airplane Mode off (signed in); check desktop. | Sync finishes; all entries match on desktop. | AC-3 | |
| IOS-10 | Turn on System Haptics; tick and untick workout sets. | Each tap gives a crisp short vibration. | TR-3 | |
| IOS-11 | Create account or sign in from Home Screen. | Unlock finishes in under 1.5 s (note time). | AC-1 | |
| IOS-12 | Online: log 1 set and swipe home within 1 s. | Reaches desktop now or next open; no dupes. | AC-3 | |
| IOS-13 | Edit while signed in; open **Diagnostics**. | Sync finishes with no lock or store errors. | AC-3 | |
| IOS-14 | Open **Settings -> Storage** and **Diagnostics**. | Shows realistic space limit & store status. | PL-3 | |
| IOS-15 | Turn on Open Food Facts; search a branded food. | Results load with no blocked-request error. | K4 | |
| IOS-16 | In **Quick -> Multi-Add**, dictate 2 food lists. | Splits into rows; **Add all** logs them. | K19 | |
| IOS-17 | In **Body -> Progress Photos**, compare 2 photos. | Saves, compares, **Undo** survives restart. | K30 | |
| IOS-18 | Finish a workout; tap **Share summary card**. | iPhone Share Sheet opens with the workout image. | TR-11 | |
| IOS-19 | In **Ask AI**, pick a Camera Roll photo with location. | Photo loads smoothly with no error. | FD-11 | |
| IOS-20 | Tap **Copy prompt & share photo**; check info. | Copies & shares in 1 tap; location stripped. | FD-11 | |
| IOS-21 | Paste AI reply into **Ask AI**; tap **Add all**. | Shows editable **AI estimate** rows & logs. | FD-11 | |

---

## Summary & sign-off

- **Total checks for Kavin:** 53 (5 install/fit, 21 VoiceOver, 6 iOS accessibility, 21 device)
- **Passed:** ____ / 53
- **Failed / Blocked:** ____ (list IDs and notes below)
- **Notes:**
