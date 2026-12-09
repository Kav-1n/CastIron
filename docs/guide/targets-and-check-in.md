# Targets and the weekly check-in

Targets are the numbers your diary measures against. You find them under More, in Tracking & library, as Targets &
Check-in ("Energy, macros and weekly review"). Every target is a starting point to adjust, not a rule.

## Target modes

- **Adaptive.** Castiron estimates your expenditure from your logged weight and food, and the weekly check-in proposes
  changes. This is the default once your profile is complete. Exercise calories are informational only.
- **Static.** A target from the Mifflin-St Jeor equation (or Katch-McArdle if you log body fat) and your activity level.
  It changes only when you change it.
- **Manual.** You type the energy, protein, carbs, fat and fiber numbers.
- **Off.** No calorie or macro target. Castiron still logs everything.

## Goal and rate

Your goal is Lose weight, Maintain, Gain weight or Just track. For losing or gaining, you choose a weekly rate as a
share of your body weight:

- Losing: 0.25% to 1.0% of body weight per week.
- Gaining: 0.1% to 0.5% of body weight per week.

A slower rate is usually easier to keep. Choose what you can sustain.

## Macros and training days

Macro presets are Balanced, High protein, Low carb, Keto and Custom. With Custom you set the split yourself. In some
cases a custom split can fall back to Balanced, so check the numbers after you save.

- **Training-day shift.** Training days can carry more energy, mostly as carbs, than rest days, while the weekly total
  stays the same. It is off by default; when turned on, the default shift is 10%, and you can change the percentage.
- **Lean-mass protein.** If you log body fat, an option sets protein from lean mass.
- **Check-in weekday.** Choose the day of the week your check-in is ready.
- **Water target.** An automatic default, or your own amount.

## Safety limits

Castiron applies some limits however you set a goal:

- **Energy floors.** The floor is 1,200 kcal a day for equation sex Female, 1,350 for Prefer not to say and 1,500 for
  Male (converted if you use kilojoules). If you type a target below your floor, Castiron explains the floor and asks
  you to tick "I understand and want to use this target" before it saves.
- **A goal weight** cannot be set below a BMI of 18.5.
- **Under 18.** Calorie and weight targets are turned off. You can still log workouts and food without calorie targets
  or deficits.
- **Pregnant or breastfeeding.** Deficits are turned off. Castiron uses a published formula with added energy for
  pregnancy and lactation, and it does not adapt your target from your weight changes. See [Wellbeing](wellbeing.md).

> Not medical advice. Targets and scores are general wellness estimates, not clinical guidance. Talk with a clinician
> before changing your diet or training if you have diabetes, kidney disease, a history of eating disorders, or take
> GLP-1 or blood-sugar medication.

## How the expenditure estimate works

Expenditure is how many calories you burn in a day. Castiron cannot measure it. It estimates it from what you log:
your trend weight, and your intake on days marked complete. If your weight is steady while you eat a given amount,
that amount is about your maintenance.

- It needs a warm-up before it is shown: about 14 days, with at least 8 weigh-ins and at least 70% of days logged as
  complete. Until then, targets come from the starting equation, labelled "Initial estimate (±15%)".
- It is shown with a margin of error, like "2,725 ± 85 kcal/day". Treat the middle number as a best guess. A wide margin
  means Castiron does not know yet.
- It gets worse when you skip weigh-ins, miss logging, or have big water swings. Marking a day incomplete in the
  [diary](logging-food.md#completing-a-day) keeps it out of the estimate.

## The weekly check-in

The check-in is optional. When it is ready, a card on Today says "Your weekly check-in is ready" with a Review button,
and it also lives at `/check-in`. It shows your weight trend, average intake and estimated expenditure for the week,
next to the proposed targets.

- **Accept new targets** applies the proposal. **Keep current targets** leaves everything as it is.
- A proposal never moves your energy target by more than the larger of 100 kcal or 5% in one week.
- **Why this number?** explains how the proposal was worked out.
- New targets apply from today. Past days keep the targets they had.
- **Undo last check-in** restores the previous targets.

### A break from dieting

After 12 weeks in a deficit, the check-in offers a maintenance break, with the choices **Switch to maintain** and
**Continue current goal**. A break is an option, not a requirement.

### Low-intake check-in

If your 7-day average intake stays below the energy floor for 14 days, Castiron shows a gentle check-in with Support
resources and Dismiss. Dismiss hides it for 14 days. This check-in keeps running even when Numbers-light mode is on.

### Numbers-light mode

With [Numbers-light](wellbeing.md) on, weekly check-ins pause. The page says "Weekly check-ins are paused while
Numbers-light is on. Turn it off in Settings to resume."
