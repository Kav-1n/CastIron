# Progress, Strength Score and body

The Progress tab turns your logs into charts. Body & Weight and Progress Photos live under More, in Tracking & library.

## The Progress overview

The overview has cards for Strength Score, Weekly volume, Nutrition and your body weight trend, plus a "Last 12 weeks"
training calendar. Each card opens a page with more detail. Every chart has a short text summary and a Show data table
switch, so you can read the numbers behind the picture.

With [Numbers-light](wellbeing.md) on, Progress leaves out every energy figure and every body weight figure.

## Strength Score

Strength Score is one number, from 0 to 600, that summarises how strong you are across five groups: Legs, Back, Chest,
Shoulders and Arms. It is a heuristic estimate, not a test, and the page is labelled "Heuristic estimates".

| Score   | Level        |
| ------- | ------------ |
| 0–199   | Beginner     |
| 200–299 | Novice       |
| 300–399 | Intermediate |
| 400–499 | Advanced     |
| 500–600 | Elite        |

How it is worked out:

- For each group, Castiron takes your best recent estimated one-rep max on standard lifts.
- It adjusts for your body weight with the DOTS formula, so a lighter and a heavier lifter with the same relative
  strength score alike.
- Lifts older than 180 days fade out, so the score follows what you can do now.
- Conversion factors turn each lift into a common scale. These factors are our own product choices. They are not
  published science, and a different app would give you a different number.

Until all five groups have a scored lift, the card says "Building · n/5 groups" and shows no level. A group you have not
trained counts as zero in the total, so training a new group for the first time raises your score and never lowers it.
Adding weight with fewer reps, or swapping lifts, never lowers it either. Custom exercises do not count toward the
score.

Tap a group to see which lift counted and its estimated one-rep max.

## Exercise history

Each exercise has a page with:

- **Records.** Best estimated one-rep max, heaviest set, best volume, and your best weight at each rep count.
- **A chart** of estimated one-rep max, top set or volume, over 3M, 6M, 1Y or All.
- **Sessions,** newest first. Tap one to open that workout.

Estimated one-rep max (e1RM) is a calculation, not a lift you performed. Castiron uses the RTS RPE table when you log
RPE or RIR, and the Epley formula otherwise, for sets of up to 12 reps. Treat it as plus or minus 5%, and do not test a
true one-rep max without proper preparation.

## Volume and freshness

Volume counts hard sets per muscle for the week. A set that trains a muscle as a secondary mover counts half. Castiron
shades a 6 to 20 sets band as a common range. More than that is shown as "More volume, diminishing returns", not as a
warning.

Freshness switches the same muscle map to an estimate of recovery, based on your recent hard sets. It is a model, so
use Reset to 100% on any muscle that feels ready.

## Nutrition trends

Nutrition trends show intake and macros over 7, 30 or 90 days, micronutrient averages, and your estimated expenditure
once it is available. Expenditure is an estimate. See
[Targets](targets-and-check-in.md#how-the-expenditure-estimate-works).

## Readiness trend

If you turned on the readiness check-in in [Training](training.md#readiness-and-the-pain-flag), the Progress overview
also has a "Readiness & volume" card that shows your ratings next to session volume.

## Body

Body & Weight ("Weigh-ins, trend and measurements") has three parts.

### Weigh-ins

Log your weight from Today, or here. Castiron draws a trend line that smooths daily swings, because weight moves with
water, salt and meals. The page shows the trend and the weekly rate, for example "78.4 kg trend −0.35 kg/wk". The raw
weigh-ins are in a table below.

- If a weigh-in is far from the trend, Castiron asks whether it is right. You can **Exclude from trend** and keep it
  in your history.
- With Numbers-light on, you can still log weight. Castiron then saves it quietly with "Weigh-in saved" and shows no
  number.

### Measurements

Body fat percentage, waist, hips, chest, neck, arm, thigh and calf. An optional helper estimates body fat from
tape measurements with the US Navy method. That is a rough estimate, not a measurement.
The measurements follow your unit setting.

### Progress photos

Progress Photos ("On this device only") is at More, in Tracking & library. Choose a pose filter (All, Front, Side, Back
or Other), add a photo, or Compare two photos side by side.

Photos stay on this device. They are never uploaded and never synced, even with an account. They are included in the
photo export. See [Offline use, export, import and deleting data](offline-and-data.md). If you sign out and choose to
remove local data, the photos go with it.
