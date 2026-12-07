# Screen Specs — Body & Check-ins (`/body`, `/body/photos`, `/check-in`)

**Owner:** B7a2 (Body & Photos: `/body`, `/body/photos`), B7c (Weekly Check-in: `/check-in`).
**Stories:** BD-1, BD-2, BD-3, PR-5, PR-6, TG-2, TG-3, TG-7, WB-1, WB-2, WB-5.

---

## Route 1: `/body` (Weigh-ins, EWMA Trend & Measurements)

### Purpose
Calm body tracking centered on the **EWMA trend line** (filtering daily water-weight noise) plus body measurements (BD-1, BD-2, PR-5).

### Layout — iPhone (`390×844`)
```text
┌─────────────────────────────────────┐
│ Body           [Photos] [+ Log]     │
├─────────────────────────────────────┤
│ ┌─ Weight trend ──────────────────┐ │ ← Hidden when Numbers-light is ON
│ │ 78.4 kg trend   −0.35 kg/wk     │ │   (shows calm notice + measurements)
│ │ Range: [ 30D | 90D | 1Y | All ] │ │
│ │  ┌───────────────────────────┐  │ │
│ │  │ ·  · ─ ─ ──╮  ·           │  │ │ ← Raw weigh-ins (muted dots --chart-6)
│ │  │        ·    ╰───────  ·   │  │ │   + bold EWMA trend line (--chart-1)
│ │  └───────────────────────────┘  │ │
│ │ Summary: Trend moved from 79.8  │ │ ← PR-6 text summary
│ │ to 78.4 kg over 30 days.        │ │
│ │ [Show data table] [+ Weigh-in]  │ │
│ └─────────────────────────────────┘ │
│ Recent weigh-ins                    │
│ • Today 07:15 · 78.2 kg      [Edit] │
│ • Sat, Dec 5  · 78.6 kg      [Edit] │
│                                     │
│ ┌─ Measurements ────── [+ Measure]┐ │ ← BD-2
│ │ Waist      81.5 cm   (Dec 1)  › │ │
│ │ Body fat   16.4 %    (Dec 1)  › │ │
│ │ Chest     102.0 cm   (Nov 24) › │ │
│ │ Hips · Neck · Arm · Thigh · Calf│ │
│ └─────────────────────────────────┘ │
├─────────────────────────────────────┤
│ [Today][Food][Train][Prog][*More]   │
└─────────────────────────────────────┘
```

### Layout — Desktop (`1440×900`)
Split pane: left `1fr` holds the Weight Trend `ChartContainer` (with raw dots, EWMA trend, weekly rate, and data table toggle) + Recent Weigh-ins table; right `420px` holds quick `+ Log weigh-in` form, Measurements summary cards (clicking any measurement plots its trend chart), and Progress Photos entry card.

### Key Interactions & Safety Rules
- **Log Weigh-in Sheet (BD-1):** `Weight` (`TextField` with `inputMode="decimal"` per the numeric-input rule in `docs/task-specs/_feature-common.md`, metric/imperial per setting), `Date & time` (multiple per day allowed), optional `Note`, and checkbox `"Exclude from trend"` (for post-travel/illness anomalies).
- **Outlier prompt (BD-1, `science.md` §2):** If a new weigh-in is further from the current trend than core's `isWeightOutlier` allows (more than 2.5 kg or 3 % of the trend, whichever is larger), shows a calm inline check before saving: `"84.2 kg is 5.8 kg above your recent trend (78.4 kg). Is this right, or would you like to exclude it from your trend?"` with `[Save normally]`, `[Save & exclude from trend]`, `[Edit value]`.
- **Measurements (BD-2):** Supports `Body fat %` (feeds Katch-McArdle BMR when present), `Waist`, `Hips`, `Chest`, `Neck`, `Arm`, `Thigh`, `Calf`. Optional **Body-fat entry assist** (Should: Navy circumference formula calculator inside the BF% sheet, clearly labelled `"Estimate from waist/neck/hips"`).
- **Numbers-light mode (WB-2, per [`content.md`](../content.md) §3.3):** Hides all body-weight values, EWMA trend numbers, recent weigh-in value rows, and the weight chart. **`+ Log weigh-in` stays available** so users who want quiet continuity can still record weigh-ins; saving shows `"Weigh-in saved"` without echoing the number. Non-weight measurements (waist, chest, etc.) and notes remain visible.

### States & Accessibility
- **Empty / First run:** `"Log your first weigh-in. Once you have a few days logged, Castiron draws a smooth trend line so normal daily water shifts don't distract you."`
- **Offline / Loading / Error / Syncing / Read-only (`v > known`):** 100% offline Dexie writes; delete has 5 s UndoToast; read-only records display `"Update Castiron to edit this"`.
- **Accessibility:** Chart includes plain-English trend summary + full data table toggle (`Date`, `Weight`, `Trend`, `Excluded`).

---

## Route 2: `/body/photos` (Local-Only Progress Photos & Compare)

### Purpose
Private, **on-device-only** progress photos with pose tags and side-by-side comparison (BD-3).

### Layout — iPhone (`390×844`) & Desktop (`1440×900`)
- **Top privacy callout (always visible when photos exist or on first run):**
  > `"Stored on this device only. Progress photos are never uploaded to the sync server. Include them in backups via Export & Import."`
- **Toolbar:** Pose filter chips (`All | Front | Side | Back | Other`), **`Compare`** toggle button, **`+ Add photo`** primary button (`<input type="file" accept="image/*">` with no `capture` attribute, so iOS offers the Photo Library as well as the camera).
- **Grid:** 3-column thumbnail grid (mobile) / 5-column grid (desktop), each showing date + pose tag (`"Dec 1 · Front"`).
- **Side-by-side Compare Mode:** Select any 2 photos → opens split compare view (`Left: Sep 1 · 81.2 kg` vs `Right: Dec 1 · 78.4 kg` — weights hidden in Numbers-light mode) with date/pose swap dropdowns and zoom/fit toggle.
- **Single Photo View:** Full image, date, pose editor, optional note, delete (with confirmation dialog since binary blobs aren't synced).
- **States:**
  - **Empty:** Calm privacy explanation + `[Add your first photo]`.
  - **Offline:** Works 100% offline (photos live in local Dexie `photos` store, ARCH §5.1).
  - **Error (storage full):** `"Not enough browser storage to save this photo. Export and free space in Settings → Storage."`
  - **Long content:** Uses compressed thumbnails (`thumb` blob) in grid to keep scrolling smooth and memory low on iPhone.
- **Accessibility:** Every photo button has an `aria-label` of pose and date, with the date from `Intl.DateTimeFormat(locale, { dateStyle: 'long' })` (en-US: `"Front photo, December 1, 2026"`); Compare controls are keyboard-selectable.

---

## Route 3: `/check-in` (Weekly Check-in)

### Purpose
Calm weekly review of trend weight change, average logged intake, adaptive TDEE estimate (or warm-up countdown), and clamped proposed target adjustment (TG-2, TG-3, TG-7, WB-5).

### Layout — iPhone (`390×844`)
```text
┌─────────────────────────────────────┐
│ [‹] Weekly check-in                 │
├─────────────────────────────────────┤
│ [Optional: Low-intake check-in WB-5]│ ← Gentle support card if triggered
│ [Optional: Maintenance break TG-7]  │ ← After 12 wks continuous deficit
├─────────────────────────────────────┤
│ Week of Nov 30 – Dec 6              │
│ ┌─ What changed ──────────────────┐ │
│ │ Weight trend     −0.38 kg/wk    │ │ ← Neutral, no hype/guilt
│ │ Avg intake       2,180 kcal/day │ │   (6 of 7 complete days)
│ │ Expenditure      2,725 ± 85 kcal│ │ ← Adaptive TDEE (TG-2)
│ └─────────────────────────────────┘ │
│ ┌─ Proposed targets ──────────────┐ │
│ │ Effective from today (Dec 6)    │ │
│ │ Past days keep earlier targets. │ │
│ │                                 │ │
│ │ Energy   2,200 → 2,260 kcal (+60)││ ← Clamped ±max(100, 5%)
│ │ Protein    165 → 165 g          │ │
│ │ Carbs      222 → 237 g          │ │
│ │ Fat         68 →  68 g          │ │
│ │                                 │ │
│ │ [Why this number? ▾]            │ │ ← Expands inputs + formula summary
│ └─────────────────────────────────┘ │
│                                     │
│ [       Accept new targets       ]  │ ← Primary lg button
│ [      Keep current targets      ]  │ ← Secondary button
└─────────────────────────────────────┘
```

### Layout — Desktop (`1440×900`)
Centered 2-column comparison layout (`max-w-[920px]`): left card shows `"This week's inputs"` (trend sparkline, complete days count, expenditure estimate ± SD, `"Why this number?"` expandable math); right card shows `"Proposed targets"` before/after diff table + `Accept` / `Keep current` actions.

### Conditional & Special States
1. **Warm-up not yet complete (TG-2):** Shows calm progress checklist instead of an adjustment:
   - `"Adaptive expenditure is warming up"`
   - `"Days elapsed: 9 / 14 · Weigh-ins: 6 / 8 · Complete food days: 80% (need 70%)"`
   - `"Log 5 more days to unlock your calibrated expenditure. Your starting formula targets stay active meanwhile."`
2. **Maintenance break suggestion (TG-7, Should):** After 12 weeks of continuous deficit, displays an informational card:
   - `"12 weeks in a deficit — consider a 1–2 week maintenance break to support recovery and training output."`
   - Actions: **`Switch to maintain`** | **`Continue current goal`**.
3. **Low-intake gentle check-in (WB-5, Must):** When 7-day average intake has stayed below the user's safety floor (`GOAL_RULE.floors`, formatted in their energy unit) for 14 days, displays the calm check-in card from [`content.md`](../content.md) §3.2 and does **not** suggest lowering calories further. **WB-5 is a safety check, not a TG-3 weekly adaptive check-in, so it keeps running while Numbers-light is on** using its number-free variant (`"Your food log has been lower than our general minimum for two weeks…"` with `"Support resources"` and `"Dismiss"`). In both modes, `"Dismiss"` snoozes the card on this device for **14 days** via `localStorage['castiron.lowIntake.snoozedUntil']` (local `YYYY-MM-DD`); if the condition still holds after 14 days, it reappears.
4. **Numbers-light mode (WB-2, per [`content.md`](../content.md) §3.3) / Targets Off / Static / Manual:**
   - **When Numbers-light is on:** Omits all energy and body-weight numbers and displays the calm notice: `"Weekly check-ins are paused while Numbers-light is on. Turn it off in Settings to resume."` with a link to `/settings/wellbeing`.
   - **When Target Mode is Off / Static / Manual:** Explains `"Adaptive check-ins run when Target Mode is set to Adaptive"` with a link to `/targets`.
5. **Already checked in this week:** Shows `"Last check-in: Sun, Dec 6 (Accepted · 2,260 kcal)"`, next check-in date (`Sun, Dec 13`), and `"Undo last check-in"` (deletes latest `checkIns` record cleanly per ARCH §4.9).
6. **Offline / Loading / Error / Read-only (`v > known`):** Computed 100% locally in `packages/core/src/nutrition`; zero network required.

### Accessibility
- Before/after target diff uses an accessible `<table>` (`Metric`, `Current`, `Proposed`, `Change`) so screen readers announce exact numeric deltas without visual arrows alone.
- Accepting targets announces `"Targets updated to 2,260 kilocalories starting today"` and returns to `/today` with an Undo toast.
