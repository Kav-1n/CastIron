# Data sources and licences

Castiron's own code is free software under the GNU Affero General Public License, version 3 only (AGPL-3.0-only). That
licence does not change the datasets below. Each keeps its own licence and attribution.

The in-app list is at More, then About & Licences, then Data sources & licences. It includes the full licence notices.
The register that backs it, with pinned versions and checksums, is [DATA_LICENSES](../DATA_LICENSES.md). If this page
and the register ever differ, the register is right.

## What Castiron uses

| Source                           | Licence                                   | What Castiron does with it                                                          |
| -------------------------------- | ----------------------------------------- | ----------------------------------------------------------------------------------- |
| USDA FoodData Central            | CC0 1.0 Universal                         | The offline food database and barcode data, shipped with the app                    |
| Open Food Facts                  | ODbL 1.0 (database), DbCL 1.0 (contents)  | Barcode and name lookups at runtime, only after you agree. It is never bundled.     |
| free-exercise-db                 | The Unlicense                             | Exercise metadata and text instructions. Upstream photos are not shipped.           |
| EFF Large Wordlist               | CC BY 3.0 US                              | Words for the generated six-word passphrase                                         |
| SecLists                         | MIT                                       | A derived list of common passphrases that Castiron rejects                          |
| Figtree                          | SIL OFL 1.1                               | The typeface, hosted by Castiron itself                                             |
| react-native-body-highlighter    | MIT                                       | Front and back body artwork for the muscle map                                      |
| Movement glyphs                  | AGPL-3.0-only (original artwork)          | The movement-pattern pictograms, drawn for Castiron                                 |

### USDA FoodData Central

Four USDA sets feed the food database: Foundation Foods (2026-10-29), SR Legacy (2018-04), Survey (FNDDS) foods
(2024-10-31) and Branded Foods (2026-10-29). USDA publishes them under CC0 1.0 Universal, which is a public domain
dedication. Castiron's hand-written search aliases are also CC0. Source: https://fdc.nal.usda.gov/download-datasets.

Attribution shown in the app:

> U.S. Department of Agriculture, Agricultural Research Service, Beltsville Human Nutrition Research Center. FoodData
> Central. Available from https://fdc.nal.usda.gov/ (CC0 1.0 Universal).

Barcode data comes from the Branded set, split into 1,000 small files by the three digits before the barcode's check
digit. Some USDA records fail Castiron's plausibility checks, such as an energy figure that cannot be right for the
food. They are left out instead of guessed, so a small number of real foods are missing. You can add them as custom
foods.

### Open Food Facts

Open Food Facts is a community database of packaged foods. Castiron does not ship any of it. When you agree to a lookup,
your device asks Open Food Facts directly, and a product you find is saved only in your own on-device storage. Product
photos are never loaded. The database is under the Open Database License (ODbL) 1.0, and individual facts are under
the Database Contents License (DbCL) 1.0. Terms: https://world.openfoodfacts.org/terms-of-use.

Attribution shown in the app:

> Product data from Open Food Facts, available under the Open Database License (ODbL).

### free-exercise-db

The exercise library starts from the metadata and text instructions of yuhonas/free-exercise-db, which is dedicated to
the public domain under The Unlicense. It has 880 upstream exercises. Castiron adds some of its own, and writes its own
coaching cues and movement data. The upstream photos are not shipped, because their origin is not verified.

Attribution shown in the app:

> Exercise metadata derived from yuhonas/free-exercise-db, dedicated to the public domain under The Unlicense.

### EFF Large Wordlist

> Passphrase generation wordlist from the Electronic Frontier Foundation (EFF Large Wordlist for Random Passphrases, by
> Joseph Bonneau), licensed under Creative Commons Attribution 3.0 United States (CC BY 3.0 US,
> https://creativecommons.org/licenses/by/3.0/us/).

### SecLists

> Common-passphrase blocklist derived from SecLists by Daniel Miessler and contributors, licensed under the MIT License.

### Figtree

Figtree is licensed under the SIL Open Font License 1.1 (copyright 2022 The Figtree Project Authors). Castiron serves it
from its own address, so no font is fetched from a third party.

### Muscle map artwork

> Front and back body artwork in the muscle map adapted from react-native-body-highlighter 3.2.0 by ELABBASSI Hicham
> (MIT). Modified: path precision reduced, obliques mapped to abdominals, teres major grouped with lats, and the
> upper-back and gluteal regions split.

The artwork is a male figure, front and back.

## What Castiron does not use

Castiron never uses ExerciseDB, the MyFitnessPal, Nutritionix, Edamam or FatSecret databases or APIs, scraped nutrition
or exercise content, or AI-estimated nutrition values. It keeps Open Food Facts bulk dumps and OpenNutrition out of its
shipped files, along with exercise photos whose origin is unverified.

Estimates in the app, such as your Strength Score, expenditure and freshness, are calculated on your device from your
own logs. See [Progress](progress-and-body.md) and [Targets](targets-and-check-in.md).
