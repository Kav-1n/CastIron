# Data Sources & Licenses Register

This register records every dataset, wordlist and curated asset used by Castiron, its source URL,
pinned version/date, license, redistribution status, where it is used, and the exact attribution
text rendered on **Settings → About → Data sources & licences** (`/about/licenses`, matching
`DATA_ATTRIBUTIONS` in `packages/core/src/schema/catalog.ts`; see [ADR-0006](adr/0006-data-sources-and-licensing.md) §5).

Castiron's own code is licensed under the GNU Affero General Public License v3.0 only (`AGPL-3.0-only`; the full
text is in the root `LICENSE` file; Kavin's decision, 2026-12-08). That licence does not change the datasets below:
each keeps its own licence and attribution, so Open Food Facts data stays under the ODbL with its attribution and
USDA FoodData Central stays public domain (CC0 1.0).

## Summary

| Dataset | Licence | Notes |
|---|---|---|
| USDA FDC | CC0 1.0 Universal | Foundation (`2026-10-29`), SR Legacy (`2018-04`), Survey/FNDDS (`2024-10-31`), and Branded (`2026-10-29`). Shipped as `/data/foods-generic.<hash>.json` and `/data/upc/2026-10-29/<ddd>.json` (1,000 shards). |
| free-exercise-db | The Unlicense | Metadata and edited text instructions only at commit `1932bd844ae839ec2d9bcdc95be43f49636ee0d4` (`880` upstream exercises + Castiron `fx:cs-*` additions). Upstream JPG photos (`~84 MB`) are **not** shipped due to unverified upstream image provenance. |
| EFF wordlist | CC BY 3.0 US | Electronic Frontier Foundation Large Wordlist (`7,776` words, by Joseph Bonneau), shipped as `/data/words.<hash>.json` for client-side 6-word passphrase generation. |
| SecLists | MIT | Common-Credentials lists at commit `6169e3d4ed5e894505f024c83a56d10fdc2ee025`, normalized (NFKC + lowercase) and filtered to entries of 15–128 characters, shipped as `/data/blocklist.<hash>.json` for client-side passphrase screening. |
| Open Food Facts | ODbL 1.0 (database), DbCL 1.0 (contents) | Runtime barcode and explicit-submit branded name lookups **only**, gated on user consent (`settings.privacy.offLookups`). Never bundled or redistributed in static assets; hits are cached solely in each user's private local IndexedDB (`foodCache`) and diary snapshots. Product photos (CC BY-SA) are never loaded. |
| Figtree Variable (`@fontsource-variable/figtree@5.3.1`) | SIL OFL 1.1 | Self-hosted variable sans-serif typeface (`Copyright 2022 The Figtree Project Authors`, <https://github.com/erikdkennedy/figtree>). Ships upright `latin` and `latin-ext` `wght` WOFF2 subsets (`30,436` bytes total), precached by the service worker for offline use; zero third-party font requests. |
| `react-native-body-highlighter` | MIT | Anatomical front + back male muscle-map SVG paths (`v3.2.0`, `Copyright (c) 2022 ELABBASSI Hicham`), vendored into `apps/web/src/features/training/components/muscle-map/bodyArt.ts` (lazy chunk) for `MuscleMap`. Redistributed: **yes**. |
| Movement glyphs | AGPL-3.0-only (original artwork) | 16 movement-pattern glyphs drawn for Castiron in the UI-glyphs task (`apps/web/src/features/training/components/movementGlyphs.ts`). Original filled pictograms (solid silhouettes, redraw round 3, poses revised in rounds 4 and 5) drawn on a 24×24 grid from a canon written for the app; no third-party source: nothing was copied, traced or imitated from any icon or pictogram set (Lucide, Apple, Olympic or sports pictograms, Hevy, MuscleWiki or others), thumbnail or photo. Ships as inline SVG in the app bundle. |

---

## Detailed Provenance & Pinned Inputs (`tools/data/sources.json`)

### 1. USDA FoodData Central (CC0 1.0 Universal)
- **Source portal:** <https://fdc.nal.usda.gov/download-datasets>
- **License:** [CC0 1.0 Universal (Public Domain Dedication)](https://creativecommons.org/publicdomain/zero/1.0/)
- **Redistributed in app bundles:** Yes (`/data/foods-generic.<hash>.json`, `/data/upc/2026-10-29/<ddd>.json`, and `tools/data/fixtures/`).
- **Pinned archives (retrieved 2026-12-06):**
  - `FoodData_Central_foundation_food_csv_2026-10-29.zip` (`4,209,875` bytes, SHA-256 `c3158a5d1b758f56ef20ec76d93603d2bf872e739d51f5f3079e3ef46181351a`)
  - `FoodData_Central_sr_legacy_food_csv_2018-04.zip` (`6,074,592` bytes, SHA-256 `b80817294b8850530aaedf2e515c02593b1824f763a0ff356e5c2081643e6fd0`)
  - `FoodData_Central_survey_food_csv_2024-10-31.zip` (`3,325,692` bytes, SHA-256 `5ccc25ec2777a8982fbb61378a42f415316173eb11e48c9a8ba4cb19f5a4f29c`)
  - `FoodData_Central_branded_food_csv_2026-10-29.zip` (`451,954,262` bytes, SHA-256 `17f1e52ea91854d8c6c266487597bf1dd6ce63441bfe27c9e61f64e2768440c7`; also accepted: `8083c1ee3d64d34b2ce5339bfca691b5c46cc675e51a938a64cb7c7eb9eab5e5`, a second copy that the USDA server sends under the same name, with the same entries and CRC-32s and only other entry timestamps, checked 2026-12-09; see `sha256AlternatesNote` in `tools/data/sources.json`)
- **Castiron curation (`tools/data/aliases.csv`):** Hand-authored search aliases for common staple foods, dedicated to the public domain under **CC0 1.0 Universal** (ADR-0006 §1).

### 2. Open Food Facts (ODbL 1.0 / DbCL 1.0)
- **Source portal:** <https://world.openfoodfacts.org/> · Terms: <https://world.openfoodfacts.org/terms-of-use>
- **License:** [Open Database License (ODbL) v1.0](https://opendatacommons.org/licenses/odbl/1-0/) for the database; [Database Contents License (DbCL) v1.0](https://opendatacommons.org/licenses/dbcl/1-0/) for individual facts.
- **Redistributed in app bundles:** **No.** Castiron ships zero Open Food Facts records in its repository, fixtures or static bundles, keeping shipped bundles strictly CC0 / Unlicense / CC BY / MIT.
- **Where used:** Tier-3 barcode fallback and explicit-submit branded name search in `apps/web` only after explicit user consent.

### 3. `yuhonas/free-exercise-db` (The Unlicense)
- **Source repository:** <https://github.com/yuhonas/free-exercise-db>
- **Pinned commit:** `1932bd844ae839ec2d9bcdc95be43f49636ee0d4` (retrieved 2026-12-06; `dist/exercises.json`, `1,008,885` bytes, SHA-256 `213242e1b38e1f4519e1b65824c8af1a188e19693477fdfced65e063c4fb1069`)
- **License:** [The Unlicense](https://unlicense.org/)
- **Redistributed in app bundles:** Yes — structured metadata and edited text instructions only (`/data/exercises.<hash>.json` and `tools/data/fixtures/exercises.json`). Upstream `images[]` are stripped and never downloaded or shipped.
- **Castiron curation (`tools/data/curation/exercises.csv`, `tools/data/curation/additions.csv`):** Hand-authored biomechanical metadata (`loadType`, `trackingMode`, `movementPattern`, Strength Score `anchor` and `kx`, `restClass`, `defaultIncrement`, `bodyweightFraction`), rewritten coaching cues, and `fx:cs-*` additions, dedicated to the public domain under **CC0 1.0 / The Unlicense**.

### 4. EFF Large Wordlist for Random Passphrases (CC BY 3.0 US)
- **Source URL:** <https://www.eff.org/files/2016/07/18/eff_large_wordlist.txt> (guide: <https://www.eff.org/dice>)
- **Pinned file:** `eff_large_wordlist.txt` (`108,800` bytes, SHA-256 `addd35536511597a02fa0a9ff1e5284677b8883b83e986e43f15a3db996b903e`, retrieved 2026-12-06)
- **License:** [Creative Commons Attribution 3.0 United States (CC BY 3.0 US)](https://creativecommons.org/licenses/by/3.0/us/)
- **Redistributed in app bundles:** Yes (`/data/words.<hash>.json` and `tools/data/fixtures/words.json`; unmodified word order, dice-roll prefixes stripped).
- **Where used:** `crypto.worker.ts` (`generatePassphrase()`, 6 random words via rejection sampling).

### 5. SecLists Common-Credentials (MIT)
- **Source repository:** <https://github.com/danielmiessler/SecLists>
- **Pinned commit:** `6169e3d4ed5e894505f024c83a56d10fdc2ee025` (retrieved 2026-12-06):
  - `Passwords/Common-Credentials/100k-most-used-passwords-NCSC.txt` (`835,538` bytes, SHA-256 `c2e5696882c603b76bb67a47ee970897e5a76fc4c3f5547abe3d0ca340c576e0`)
  - `Passwords/Common-Credentials/xato-net-10-million-passwords-1000000.txt` (`8,557,632` bytes, SHA-256 `424a3e03a17df0a2bc2b3ca749d81b04e79d59cb7aeec8876a5a3f308d0caf51`)
  - `Passwords/Common-Credentials/Pwdb_top-1000000.txt` (`8,755,171` bytes, SHA-256 `e9a88f67aafe65496682dc374559ee714e978bee50314767494c3e37a18c9fc8`)
- **License:** [MIT License](https://opensource.org/licenses/MIT) (`Copyright (c) 2018 Daniel Miessler` — verified against `LICENSE` at commit `6169e3d4ed5e894505f024c83a56d10fdc2ee025`)
- **Redistributed in app bundles:** Yes — derived sorted list of 15–128 character normalized common passphrases (`/data/blocklist.<hash>.json`, ≤ 200 KB Brotli, and `tools/data/fixtures/blocklist.json`).
- **Where used:** `crypto.worker.ts` (`checkPassphrase()` NIST SP 800-63B-4 blocklist screening).
- **Verbatim SecLists MIT copyright and permission notice (`SECLISTS_MIT_NOTICE`):**
  ```text
  MIT License

  Copyright (c) 2018 Daniel Miessler

  Permission is hereby granted, free of charge, to any person obtaining a copy
  of this software and associated documentation files (the "Software"), to deal
  in the Software without restriction, including without limitation the rights
  to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
  copies of the Software, and to permit persons to whom the Software is
  furnished to do so, subject to the following conditions:

  The above copyright notice and this permission notice shall be included in all
  copies or substantial portions of the Software.

  THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
  IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
  FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
  AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
  LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
  OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
  SOFTWARE.
  ```

### 6. Figtree Variable Typeface (SIL OFL 1.1)
- **Name & npm package:** Figtree (`@fontsource-variable/figtree`, version `5.3.1`)
- **Upstream URL:** <https://github.com/erikdkennedy/figtree> (Fontsource packaging: <https://fontsource.org/fonts/figtree>)
- **Copyright:** `Copyright 2022 The Figtree Project Authors (https://github.com/erikdkennedy/figtree)` (verbatim from `node_modules/@fontsource-variable/figtree/LICENSE`)
- **License:** [SIL Open Font License 1.1 (OFL-1.1)](https://scripts.sil.org/OFL)
- **Hosting & redistribution:** **Self-hosted** from Castiron's own origin (zero third-party font requests). Vite emits only the upright `latin` (`20,156` bytes) and `latin-ext` (`10,280` bytes) `wght` WOFF2 subsets (`30,436` bytes total), which the service worker precaches for offline use. The full SIL OFL 1.1 licence text is included in `apps/web/src/features/settings/about/oss-notices.json` and rendered on **Settings → About → Data sources & licences** (`/about/licenses`).

### 7. `react-native-body-highlighter` Anatomical Muscle-Map SVG Paths (MIT)
- **Source repository / package:** <https://github.com/HichamELBSI/react-native-body-highlighter> · <https://www.npmjs.com/package/react-native-body-highlighter>
- **Pinned version:** `3.2.0` (published `2026-04-13`; tarball shasum `f3d698ed48a3e6619c23cdafc1a3ef386f07f813`)
- **License:** [MIT License](https://opensource.org/licenses/MIT) (`Copyright (c) 2022 ELABBASSI Hicham` — verified against `LICENSE` in `react-native-body-highlighter@3.2.0`)
- **Redistributed in app bundles:** **Yes** — male front + back muscle and outline SVG paths vendored and precision-optimized into the lazy chunk `apps/web/src/features/training/components/muscle-map/bodyArt.ts` (regenerable via `generate-body-art.mjs`).
- **Where used:** `MuscleMap` (`apps/web/src/features/training/components/MuscleMap.tsx`, `muscle-map/MuscleMapCanvas.tsx`) across Exercise Detail, Workout Logger inspector, Finish Summary, Routine Volume Preview, and Progress Volume / Freshness.
- **Required attribution text:**
  > Front and back body artwork in the muscle map adapted from react-native-body-highlighter 3.2.0 by ELABBASSI Hicham (MIT). Modified: path precision reduced, obliques mapped to abdominals, teres major grouped with lats, and the upper-back and gluteal regions split.
- **Verbatim MIT copyright and permission notice:**
  ```text
  MIT License

  Copyright (c) 2022 ELABBASSI Hicham

  Permission is hereby granted, free of charge, to any person obtaining a copy
  of this software and associated documentation files (the "Software"), to deal
  in the Software without restriction, including without limitation the rights
  to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
  copies of the Software, and to permit persons to whom the Software is
  furnished to do so, subject to the following conditions:

  The above copyright notice and this permission notice shall be included in all
  copies or substantial portions of the Software.

  THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
  IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
  FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
  AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
  LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
  OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
  SOFTWARE.
  ```

---

## Exact In-App Attribution Strings (`DATA_ATTRIBUTIONS`)

The strings below match `DATA_ATTRIBUTIONS` in `packages/core/src/schema/catalog.ts` character-for-character and are rendered on `/about/licenses`:

1. **USDA FoodData Central (`usda-fdc`)**
   > U.S. Department of Agriculture, Agricultural Research Service, Beltsville Human Nutrition Research Center. FoodData Central. Available from https://fdc.nal.usda.gov/ (CC0 1.0 Universal).

2. **Open Food Facts (`open-food-facts`)**
   > Product data from Open Food Facts, available under the Open Database License (ODbL).

3. **free-exercise-db (`free-exercise-db`)**
   > Exercise metadata derived from yuhonas/free-exercise-db, dedicated to the public domain under The Unlicense.

4. **EFF Large Wordlist for Random Passphrases (`eff-wordlist`)** — Licence URI: `https://creativecommons.org/licenses/by/3.0/us/`
   > Passphrase generation wordlist from the Electronic Frontier Foundation (EFF Large Wordlist for Random Passphrases, by Joseph Bonneau), licensed under Creative Commons Attribution 3.0 United States (CC BY 3.0 US, https://creativecommons.org/licenses/by/3.0/us/).

5. **SecLists Common-Credentials (`seclists`)** — Licence URI: `https://opensource.org/licenses/MIT`
   > Common-passphrase blocklist derived from SecLists by Daniel Miessler and contributors, licensed under the MIT License.

   Rendered offline alongside `SECLISTS_MIT_NOTICE` (`DataAttribution.notice`):
   ```text
   MIT License

   Copyright (c) 2018 Daniel Miessler

   Permission is hereby granted, free of charge, to any person obtaining a copy
   of this software and associated documentation files (the "Software"), to deal
   in the Software without restriction, including without limitation the rights
   to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
   copies of the Software, and to permit persons to whom the Software is
   furnished to do so, subject to the following conditions:

   The above copyright notice and this permission notice shall be included in all
   copies or substantial portions of the Software.

   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
   IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
   FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
   AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
   LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
   OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
   SOFTWARE.
   ```

6. **`react-native-body-highlighter` (muscle map body art) (`react-native-body-highlighter`)** — Licence URI: `https://opensource.org/licenses/MIT`
   > Front and back body artwork in the muscle map adapted from react-native-body-highlighter 3.2.0 by ELABBASSI Hicham (MIT). Modified: path precision reduced, obliques mapped to abdominals, teres major grouped with lats, and the upper-back and gluteal regions split.

   Rendered offline alongside `BODY_HIGHLIGHTER_MIT_NOTICE` (`DataAttribution.notice`):
   ```text
   MIT License

   Copyright (c) 2022 ELABBASSI Hicham

   Permission is hereby granted, free of charge, to any person obtaining a copy
   of this software and associated documentation files (the "Software"), to deal
   in the Software without restriction, including without limitation the rights
   to use, copy, modify, merge, publish, distribute, sublicense, and/or sell
   copies of the Software, and to permit persons to whom the Software is
   furnished to do so, subject to the following conditions:

   The above copyright notice and this permission notice shall be included in all
   copies or substantial portions of the Software.

   THE SOFTWARE IS PROVIDED "AS IS", WITHOUT WARRANTY OF ANY KIND, EXPRESS OR
   IMPLIED, INCLUDING BUT NOT LIMITED TO THE WARRANTIES OF MERCHANTABILITY,
   FITNESS FOR A PARTICULAR PURPOSE AND NONINFRINGEMENT. IN NO EVENT SHALL THE
   AUTHORS OR COPYRIGHT HOLDERS BE LIABLE FOR ANY CLAIM, DAMAGES OR OTHER
   LIABILITY, WHETHER IN AN ACTION OF CONTRACT, TORT OR OTHERWISE, ARISING FROM,
   OUT OF OR IN CONNECTION WITH THE SOFTWARE OR THE USE OR OTHER DEALINGS IN THE
   SOFTWARE.
   ```

---

## Excluded Data Sources (Never Used)

Per [ADR-0006](adr/0006-data-sources-and-licensing.md) §5:
- **Never used:** ExerciseDB (proprietary/scraped), MyFitnessPal / Nutritionix / Edamam / FatSecret databases or APIs, scraped nutrition/exercise content, AI-estimated nutrition values.
- **Excluded from static bundles:** OpenNutrition and Open Food Facts bulk dumps (to keep shipped bundles free of ODbL share-alike obligations), and `free-exercise-db` / `wrkout` JPG exercise photos (unverified provenance).
