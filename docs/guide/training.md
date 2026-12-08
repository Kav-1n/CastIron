# Training

The Train tab holds your workout logger, routines, programs, exercises and history. Everything works offline.

## The Train hub

The hub shows:

- **Up next**, the workout your routine or program schedules for today, with a button to start it. Skip day moves on
  without logging, and an Undo toast follows.
- **Start empty workout**, to log without a plan.
- **Routines, Programs, Exercises** and **History**.
- **Recent workouts.**
- A deload banner when Castiron suggests an easier week. See [Progression and deloads](#progression-and-deloads).

## The workout logger

Start a workout and Castiron opens the logger. Its header shows the workout name, a kg and lb toggle, and Finish. A
strip under it counts Duration, Volume and Sets as you go.

Each exercise is a table of sets with the columns SET, PREVIOUS, KG, REPS, RIR and ✓. PREVIOUS shows what you did last
time, so you can match or beat it.

- **Log a set.** Rows are prefilled from your last session or the plan. If the numbers are right, tap ✓. That completes
  the set in one tap and starts the rest timer. If not, change the weight or reps first.
- **Set types.** The badge at the start of a row shows the set number, or W, D or F for warm-up, drop and failure sets.
  Tap it to change the type, flag pain or delete the set. Warm-up sets stay out of your hard-set volume and your
  personal records.
- **Add set** adds a row. **Warm-ups** inserts warm-up sets that ramp toward your working weight. **Plates** shows what
  to load on each side of the bar.
- **Effort.** The RIR column is reps in reserve. You can switch to RPE, or turn effort tracking off, in Settings under
  Training & rest.
- **Exercise types.** Bodyweight, timed and distance exercises show the columns that fit them.

The active workout is saved as you go. If you close the app or it restarts, the workout is still there when you open
Train.

### The ••• menu

Each exercise has a ••• menu:

- **Move up** / **Move down** reorders it in the workout.
- **Replace exercise** offers up to 8 swaps that fit your gym, and Show all equipment widens the list. Sets you already
  logged stay.
- **Group into superset** pairs it with a neighbour. See [Supersets](#supersets).
- **Rest timer duration** sets the rest for this exercise only.
- **Add note** keeps a note for the exercise.
- **Flag pain / discomfort.** See [Readiness and the pain flag](#readiness-and-the-pain-flag).
- **Remove exercise** takes it out of this workout.

### Rest timer

Completing a set starts the timer, when Auto-start rest timer is on, which is the default. A bar at the bottom shows the
countdown with −15 s, +15 s and Skip.

Rest defaults depend on the kind of exercise: Heavy compound 180 s, Compound 120 s, Isolation 90 s and High-rep
60 s. You can change them in Settings under Training & rest, and per exercise with the ••• menu (Off, 1:00, 1:30, 2:00,
3:00, custom, or default). In the same settings you choose Screen wake lock, which keeps the screen on during a
workout, Haptics, a gentle tick when rest ends, and a Rest timer sound for when the app is open.

How the screen wake lock and haptics behave on a real iPhone has not been confirmed yet.

### Supersets

Group two or more exercises into a superset from the ••• menu. Each one shows a superset badge, and the rest timer
starts only after the last exercise of a round.

### Warm-ups and plates

Warm-ups inserts a ramp of warm-up sets above your working sets, worked out from your working weight. Plates uses your
bar and plate inventory, which you set in Settings under Gyms & equipment, and shows the plates per side, with the
nearest loads you can reach if your plates cannot hit the exact weight. If your inventory mixes kilograms and pounds,
the result can be off by up to about 0.14 kg.

### Finishing a workout

Finish opens a summary:

- Personal records you hit, and the change in your [Strength Score](progress-and-body.md#strength-score).
- A comparison with your earlier sessions of the same routine, as small bars for volume and duration. It appears when
  there are earlier sessions to compare.
- **Save as new routine** turns this workout into a routine.
- **Share summary card** creates an image of the workout to share (see [The share card](#the-share-card)).

A workout record has a size limit of about 40 KB. A very long workout with many notes can reach it.

You can edit the start and end time of a finished workout, and **Repeat workout** in History starts a new workout from
an old one.

## Routines

A routine is a saved list of exercises with sets, rep ranges and rest. Routines can sit in folders. The editor shows an
estimated duration, such as "about 45 min". Build one from scratch, or from a finished workout with Save as new
routine.

## Programs

A program schedules routines. Castiron has five templates:

- Push, pull, legs (6 days)
- Upper and lower (4 days)
- Full body (3 days)
- 5/3/1
- GZCLP

You can follow a program by weekday or in rotation, and a program can plan a deload every 4 to 6 weeks. The setup
suggests a template from your experience, days per week and equipment, and you can pick another or build your own.

## Exercises and custom exercises

The exercise library has over 900 exercises (903) that work offline, with the equipment and muscles each one uses. It
does not include photos. If an exercise is missing, create a custom one. Custom exercises keep their own records and
history, but they do not count toward your Strength Score.

## Gyms and equipment

A gym profile says what equipment you have, so replacement suggestions fit. You can keep up to 5. Presets are Full gym,
Home gym, Dumbbells & bench and Bodyweight. Adapt for <gym> in a routine swaps exercises you cannot do there. In the
same Settings section (Gyms & equipment), you also set your bars, plates, collars and dumbbell sizes for plate math
(shared across gyms).

## Progression and deloads

After a workout, Castiron can suggest what to do next time, with the reason in plain words, for example "All sets hit
12 → +2.5 kg". The progression rule is double progression by default (reach the top of the rep range on every set,
then add weight). In the routine editor you can pick linear, RIR or RPE, or none, for each exercise. These are
suggestions. You choose the weight.

A deload is an easier week. Castiron suggests one in two cases. Your program can plan one every few weeks. Or two or
more fatigue signals can show up over two weeks, such as lifts trending down, the same weights feeling harder, or
several low-readiness sessions. The banner on Train says which, and offers Start deload or Not this week. A deload
week uses about half the sets at about 10% less weight. It is a suggestion, and you can say no.

## Readiness and the pain flag

**Readiness.** Turn on "Readiness check-in at workout start" in Settings, under Training & rest. It is off by default.
Castiron then asks how ready you feel, from 1 (Very low) to 5 (Great), before a workout, and you can Skip it. The
answers feed deload suggestions, and the Progress page shows your readiness over time.

**Pain flag.** Choose Flag pain / discomfort in an exercise's ••• menu when something hurts. Castiron pauses
progression for that exercise, so it will not suggest adding weight, and shows a "Progression paused" banner. You resume
it in the exercise's preferences when you are ready. This is a prompt to be careful,
not a diagnosis. If pain persists, see a clinician.

## The share card

Share summary card makes a picture of your finished workout. On iPhone and other devices that support it, it opens the
share sheet. Elsewhere it downloads a PNG. The image is made on your device. Sharing it is up to you, and Castiron does
not post anything. Sharing a file from the iPhone share sheet has not been confirmed on a real device yet.

See also [Progress and the Strength Score](progress-and-body.md) and [Numbers-light](wellbeing.md), which keeps all of
this and hides only energy and body weight figures.
