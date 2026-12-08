# Getting started

Castiron is a web app that you can install. There is no app store listing, so you open the address your host gave
you and add it to your device.

## Install on iPhone

1. Open Castiron in Safari.
2. Tap Share in Safari's toolbar (or tap ⋯, then Share).
3. Choose Add to Home Screen, then tap Add.

On iOS 26 the Add to Home Screen sheet has an Open as Web App switch. It is on by default, and you can leave it on.

Installing matters for one reason. Safari can clear the site data of websites you have not visited for 7 days, and an
app on your Home Screen is exempt from that cleanup. Castiron stores your log on your device, so the install tip on
the welcome screen and on Today says: "Add to Home Screen to keep your data safe from Safari's 7-day cleanup." That
exemption has been checked in an automated browser. It has not been checked on a real iPhone yet, so keep a recent
[export](offline-and-data.md) or create an [account](account-and-sync.md) if the log matters to you.

On Today, the card "Add Castiron to your Home Screen" has a How to install button and a Not now button. Not now hides
the card for 30 days.

## Install on desktop

- **Chrome or Edge (Windows or macOS).** Use the install button in the address bar, or the browser menu's Install
  option. Castiron also shows an Install Castiron button on the welcome screen when your browser offers installing.
- **Safari 18.4 or later on macOS.** Choose File, then Add to Dock.
- **Any other browser.** Castiron works in a normal browser tab. Firefox is supported as an in-browser app only.

Android is not supported.

## The first run

The first load needs a connection. Castiron then saves the app, the food database and the exercise library on your
device, so everything except account actions works offline. See [offline use](offline-and-data.md).

New users see a welcome screen with three choices:

- **Get started** begins the setup.
- **I already have an account** goes to sign in on this device.
- **Skip setup and go straight to app** opens Today with no targets. You can run the setup later from Settings, in
  Wellbeing, with Run setup again.

## The setup

The setup has six short steps. Each one has a Skip button, and you can go back.

1. **Units.** Metric (kg, cm, ml) or imperial (lb, ft/in, fl oz), and calories (kcal) or kilojoules (kJ).
2. **Focus.** Training & nutrition, Strength training, or Nutrition tracking. The choice shapes which later steps you
   see and the order of the cards on Today. A checkbox turns on [Numbers-light mode](wellbeing.md) from the start.
3. **Profile.** Your sex for the energy equation (Female, Male or Prefer not to say), birth month and year, height,
   weight and activity level. Castiron asks for the month and year only. If you are under 13 it stops here, and if you
   are under 18 it shows a short notice and sets no calorie target.
4. **Goal.** Lose weight, Maintain, Gain weight or Just track. If you chose Numbers-light, are under 18, or are
   pregnant or breastfeeding, you only get Maintain and Just track.
5. **Program.** Your experience, days per week and equipment. Castiron suggests one of its program templates. Choose
   Use this program, or Not now.
6. **Summary.** Your starting targets, then Start using Castiron.

If you skip the profile or the goal, targets stay Off. Castiron then logs without a target until you set one in
Targets & Check-in. See [Targets and the weekly check-in](targets-and-check-in.md).

### Your first targets are an estimate

The setup shows an initial estimate with a margin of ±15%. It comes from a published energy equation and your activity
level, and it can be wrong for you. After you log weight and food for a couple of weeks, the weekly check-in can
replace it with an estimate based on what happened. Treat the first number as a starting point.

## Using Castiron without an account

You do not need an account. Your log lives in your browser's storage on this device. Nothing leaves the device unless
you choose to look up a food on Open Food Facts or to use [Ask your AI](logging-food.md#ask-your-ai).

Without an account:

- The sync pill on More says Local only.
- Your data is on this device only. If you clear your browser's site data, delete the installed app, or lose the
  device, the log is gone unless you exported it.
- You can still [export](offline-and-data.md#export) everything at any time.

Create an account from More, then Account & Sync, when you want a backup and sync between your iPhone and your
computer. See [Account and sync](account-and-sync.md).

## Finding your way around

The tab bar has five tabs: Today, Food, Train, Progress and More. More holds everything else:

| Section          | Pages                                                                                          |
| ---------------- | ---------------------------------------------------------------------------------------------- |
| Tracking & library | Body & Weight, Progress Photos, Targets & Check-in, Custom Foods, Recipes, Saved Meals       |
| Account & data   | Account & Sync, Export & Import                                                                |
| App              | Settings, About & Licences, Diagnostics                                                        |

On desktop, a sidebar replaces the tab bar. These keyboard shortcuts work on desktop and can be turned off in Settings,
under Units & Display, with the Keyboard shortcuts switch:

- `?` opens the shortcut help.
- `Cmd+K` or `Ctrl+K` opens the command palette.
- `g`, then `t`, `f`, `w`, `p`, `b` or `s`, jumps to Today, Food, Train, Progress, Body or Settings.
- `q` opens Quick add, and `w` adds water.

## Updates

When a new version is ready, a toast says Update ready. Castiron never reloads in the middle of a workout. The update
applies the next time you open the app. Diagnostics (More, then Diagnostics) has a Check for update button if you
want to look yourself.
