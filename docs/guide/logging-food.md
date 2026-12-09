# Logging food

The Food tab holds your diary. You can log a food by searching, scanning a barcode, typing a few lines, entering
numbers, or asking an AI assistant to read a photo. Everything you log is saved on your device first.

## The diary

The diary opens on today. Each day has its own page at `/food/<date>`.

- A date strip at the top moves between days. On desktop, `[` and `]` go to the previous and next day, and `t` jumps
  to today.
- The summary shows how many calories are left against your target, with bars for protein, carbs, fat and fiber.
- A Sections and Timeline switch changes the view. Sections groups entries by meal. Timeline lists them by time.
- A Water card sits below the meals. See [Water](#water).
- With [Numbers-light](wellbeing.md) on, the calorie figures are hidden and a protein bar replaces the ring.

Tap an entry to edit it. You can change the quantity and unit, the time, the meal section and the note, or delete the
entry (an Undo toast follows). A food with a warning, such as "Check the label", shows it here. For a flagged food,
"Fix → save as my food" saves your corrected version as a [custom food](food-library.md) so it is used from then on.

## Adding food

Add Food has five tabs:

- **Search** looks in the offline food database, your custom foods, recipes, saved meals, and foods you looked up
  before.
- **Recent** lists what you logged lately, with a one-tap add. Recents are ranked by the time of day you usually eat
  them.
- **Frequent** lists the foods you log most.
- **Mine** lists your custom foods, recipes and saved meals.
- **Quick** has [Quick add](#quick-add), [Multi-Add](#multi-add) and [Ask your AI](#ask-your-ai).

### Search

Search runs on your device against USDA generic foods and your own foods, so it works offline and needs no
connection. Open Food Facts name search is separate. It runs only when you tap to search there, and only after you
have agreed to lookups. See [Open Food Facts lookups](#open-food-facts-lookups).

Pick a food, choose the amount and serving, and add it. Each result shows its source, such as USDA, so you can see where
a number came from.

### Barcode scan

Scan barcode opens the camera. Castiron looks for the code in this order:

1. Foods already on your device.
2. The USDA Branded database, split into small files by the three digits before the barcode's check digit, which are
   fetched when needed.
3. Open Food Facts, only after you agree. See [Open Food Facts lookups](#open-food-facts-lookups).

If nothing matches, you can create a custom food for that barcode.

You can type the barcode instead of scanning it. If the camera is denied, or you are offline, the scanner says so and
offers manual entry. Resume camera starts the camera again after you allow it in your device settings.

How well the camera focuses on a real iPhone has not been confirmed yet. If a barcode will not scan, type it in.

### Open Food Facts lookups

Open Food Facts is a free, open food database run by volunteers. When a barcode is not in Castiron's own data,
Castiron can ask Open Food Facts. That request sends the barcode (or your search words) and your IP address to Open
Food Facts, so Castiron asks first:

> Look up on Open Food Facts?

You can choose **Look up once**, **Always allow**, or **Create custom food**. You can change this at any time in
Settings, under Privacy & Data Lookups: Ask each time, Always allow or Never allow. Product photos from Open Food
Facts are never loaded. A food you find there is saved on your device so you do not need to look it up twice. Open
Food Facts data is community-contributed and can be wrong or incomplete, so check the label.

Browser support for these lookups on Safari on a real iPhone has not been confirmed yet.

### Multi-Add

Multi-Add turns a few typed lines into a list of foods. Type or dictate something like "2 eggs, a banana and a coffee
with milk". Castiron splits the text at new lines, commas, "and" and "&", then finds a match for each part. It shows
a review list where you can change the match or the amount before you add anything. Add all (n) saves the foods you
kept.

Limits: 2,000 characters and 50 foods at a time. How iPhone dictation punctuates text in this box has not been
confirmed on a device, so check the split in the review list.

### Quick add

Quick add logs numbers without a food. Enter energy, protein, carbs and fat, a label and a meal section. You need at
least one number. If you leave energy blank, Castiron works it out from the macros (4 kcal per gram of protein and
carbs, 9 per gram of fat) and marks it "from macros". If the numbers do not add up, a gentle warning appears, and you
can still save.

### Ask your AI

Ask your AI helps you turn a photo of a meal into a list of foods, using an AI assistant that you already use. Castiron
does not run an AI and does not send your photo anywhere. You carry the photo and the prompt to the assistant yourself,
then paste its answer back.

1. On the Quick tab, choose **Ask AI**. The first time, a short privacy notice appears. Choose Continue, or Not now.
2. Pick a photo. Castiron re-encodes it on your device, which removes location and camera data (EXIF and GPS), and
   shrinks its long edge to at most 2,048 pixels. The photo is kept in memory only.
3. Move the prompt and the photo to your assistant:
   - **On iPhone,** Copy prompt & share photo copies the prompt and opens the share sheet. If sharing is not
     available, use Copy prompt and Save photo.
   - **On desktop,** Copy photo and Copy prompt copy each to your clipboard, and you paste them into the assistant.
4. Open ChatGPT, Claude or Gemini from the links on the page. They open in a new tab with no text from your meal in the
   address. "See the prompt" shows what you are about to paste.
5. Copy the assistant's answer and paste it into Castiron. Find foods (or `Cmd+Enter` or `Ctrl+Enter`) reads it. If
   you would rather type, Describe instead goes to Multi-Add.
6. Check the foods (n). Each row has an "AI estimate" chip, and the page warns: "AI photo estimates are often off by
   about a third. Check the grams before you add them." Rows that did not match a food offer Search again and Create
   food. Add all (n) saves what you kept, with one Undo.

Limits: an answer of up to 10,000 characters and up to 50 foods. Because the photo is held in memory only, it is gone
if iOS reloads the app, and you start again from step 2.

Several iPhone details of this flow have not been confirmed on a real device: the share sheet with a photo, installed
app behaviour, and that the iOS image encoder drops location data. Check the sheet before you share. Whatever you
paste into an assistant is handled under that assistant's own terms, not Castiron's.

## Water

The Water card adds a preset amount (250 ml by default with metric units) or a Custom amount. Every add has an Undo.
You can change or add presets in Settings, under Diary. On desktop, `w` adds your default preset.

## Copying meals and days

- **Copy yesterday.** The diary offers Copy all of yesterday. You can also pick Copy to another day… to choose where
  the entries go.
- **Select.** Select mode lets you tick several entries. A bar then offers Copy to…, Move, Save as meal and Delete.
  Save as meal makes a [saved meal](food-library.md#saved-meals).

## Micronutrients

The micronutrients drawer shows 11 nutrients by default (out of 22 you can choose in Settings, under Diary). A "Data
incomplete" badge appears on a nutrient when some of the entries you logged have no value for it. A missing value is not
the same as zero, so treat those totals as a floor.

## Completing a day

A day pill near the summary says whether you logged the whole day. It reads Day complete or Marked incomplete, and one
tap switches it. When a day's intake is well below your usual (under half of your 28-day median), Castiron suggests
it with "Looks incomplete · Confirm?".

The pill matters for one reason. The [expenditure estimate](targets-and-check-in.md#how-the-expenditure-estimate-works)
uses your logged intake, so partial days would make you look like you burn less than you do. Marking a day incomplete
keeps it out of that estimate. You can leave days as they are, and Castiron will not nag.
