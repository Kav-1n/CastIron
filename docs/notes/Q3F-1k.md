# Q3F-1k — Shared UI-kit fixes (`apps/web/src/ui/`)

## Outcome

Fixed all 12 scoped UI-kit issues from the Q3 UX audits (`Q3-1`, `Q3-2`, `Q3-4`) across **4 P1s**, **4 P2s**, and **5 P3s** (with `Q3-1-2` / `Q3-4-3` / `Q3-2-21` sharing `SegmentedControl`, and `Q3-1-5` / `Q3-4-11` sharing `Card.tsx`):

- **Branch:** `Kav1n/q3f-1k-uikit` (cut from `c21c65cbf550cea65a03f68d422b6f60f23a0f48`, Q3-1 shell audit tip on Q3 audit base `c34b9f5`).
- **Bundle impact (`npm run check:bundle`):**
  - Base (`c21c65c`): `550.72 KB` raw / **`185.63 KB` gzip** (`14.37 KB` headroom under 200 KB).
  - After Q3F-1k: `550.74 KB` raw / **`185.64 KB` gzip** (**`+0.01 KB` gzip**, `14.36 KB` headroom under 200 KB).
- **Items left:** None of Q3F-1k's owned items. Sibling-owned halves explicitly excluded per task scope:
  - `MineTab` filter labels of `Q3-2-21` (owned by Q3F-2).
  - Today's empty Progress card bar chart (`MiniBarChart`, owned by Q3F-2) for `Q3-1-21` — `ChartContainer` itself already hides `"Show data table"` when empty, and was hardened for non-finite values and covered by tests here.
  - `ChartContainer.tsx:257-267` title/Estimate row (left untouched per coordinator notice for Q3F-3c / `Q3-3-9`).

---

## Per-item summary, proof, break-and-revert tallies, and before/after pairs

Frozen before-images live under:
`B = /home/kav1nraavii/.gemini/antigravity-cli/brain/13568aaf-2ee3-4d12-8873-c17634886755/scratch/q3-shots-58b48a3`
After-images live under:
`A = .shots/Q3F-1k` (gitignored, captured with the Q3-0 visual harness).

### P1 items

#### 1. `Q3-1-2` & `Q3-4-3` (plus `Q3-2-21` control part) — `SegmentedControl` & `Switch` row reflow
- **Files:** `apps/web/src/ui/RadioGroup.tsx`, `apps/web/src/ui/Switch.tsx`
- **Change & why:**
  - In `SegmentedControl` (`ui/RadioGroup.tsx:188`), replaced `flex-1` (`flex: 1 1 0%`) on `AriaToggleButton` with `flex-[1_0_auto] max-w-full py-2 text-center leading-snug break-words` (preserving `min-h-[44px] min-w-[44px] px-3`). With `flex-basis: 0%`, flexbox squeezed all options onto one row and prevented `flex-wrap` from ever wrapping, causing overlapping labels at 320/390 px 200% text and causing `inline-flex` controls like `"Quick Add | Multi-Add"` to shrink to min-content and wrap `"Quick Add"` onto two lines even at 1440 px. With `flex-[1_0_auto] max-w-full`, items keep natural single-line width when room exists and wrap/stack cleanly into full-width rows when they do not fit.
  - In `Switch` (`ui/Switch.tsx:21-33`), added `min-w-0` on `SwitchButton`, `min-w-0 flex-1 text-left` on the label/description column, and `break-words` on both spans so long unbroken tokens (such as `"Cmd/Ctrl+Enter,"` on `/settings/general`) wrap instead of pushing the 48 px switch pill outside its card at 320 px / 200% text.
- **Break-and-revert tallies:**
  - **Vitest (`apps/web/src/ui/components.test.tsx`):** `gives SegmentedControl content-based flex basis…` and `gives Switch a shrinkable label column…` — **2/2 FAILED on base `c21c65c`**, **2/2 PASSED with fix**.
  - **E2E (`e2e/settings-general.spec.ts` `[Q3-1-2]`):** At 320×568 and 390×844 with 200% text — **FAILED on base** (10 `SegmentedControl` button overflows + `Switch spills past card/viewport: right=337.0 cardRight=288.0 vw=320`); **PASSED with fix** on `desktop-chromium` and `iphone-webkit`.
  - **E2E (`e2e/onboarding-flow.spec.ts` `[Q3-4-3]`):** At 320×568 and 390×844 with 200% text on `/onboarding/program` — **FAILED on base** (`"Intermediate"` 119>74, `"Experienced"` 116>74); **PASSED with fix** on `desktop-chromium` and `iphone-webkit`.
  - **E2E (`e2e/nutrition-add.spec.ts` `[Q3-2-21]`):** At 1440×900 on `/food/$day/add?tab=quick` — **FAILED on base** (`"Quick Add"` wrapped across 2 lines); **PASSED with fix** (1 line).
- **Before / After images:**
  - `B/shell/settings-general__text200-dark__320.png` → `A/shell/settings-general__text200-dark__320.png`
  - `B/shell/settings-general__text200-dark__390.png` → `A/shell/settings-general__text200-dark__390.png`
  - `B/body/onboarding-program__text200-dark__320.png` → `A/body/onboarding-program__text200-dark__320.png`
  - `B/body/onboarding-program__text200-dark__390.png` → `A/body/onboarding-program__text200-dark__390.png`
  - `B/food/food-day-add-quick__loaded-dark__1440.first.png` → `A/food/food-day-add-quick__loaded-dark__1440.first.png`
  - `B/food/food-day-add-quick__small-dark__320.first.png` → `A/food/food-day-add-quick__small-dark__320.first.png`

#### 2. `Q3-1-5` — `ListRowContent` mid-word breaks & early wraps
- **File:** `apps/web/src/ui/Card.tsx` (`ListRowContent`)
- **Change & why:**
  - Added `flex-1` to both the left container and inner text column, changed `[overflow-wrap:anywhere]` to `break-words` (`overflow-wrap: break-word`), and omitted the trailing wrapper div when neither `trailing` nor `showChevron` is set.
  - Because Tailwind v4 `rem`-scaled padding/gaps/icons (`px-3.5`, `gap-3`, `h-5 w-5`, `h-4 w-4`) expanded to 176 px of a 254 px card row at 320 px / 200% text (leaving only 78 px for text, still splitting even 5-letter words like `"About"`), pinned horizontal row padding (`px-[14px] lg:px-[16px]`), gaps (`gap-[12px]` / `gap-[8px]`), and decorative icon bounds (`[&>svg]:h-[20px] [&>svg]:w-[20px]`, `ChevronRight` `h-[16px] w-[16px]`) in `px` (identical at 100% text), and added `[container-type:inline-size]` with `text-[length:clamp(14px,10.5cqi,var(--text-base))]` on the title span (resolves to `16px` at 100% text, `32px` at 390 px / 200% text, and `26.7px` at 320 px / 200% text so even `"Diagnostics"` stays unbroken on one line).
- **Break-and-revert tallies:**
  - **Vitest (`apps/web/src/ui/components.test.tsx`):** `lets ListRowContent take available width and uses break-words…` — **FAILED on base**, **PASSED with fix**.
  - **E2E (`e2e/shell.spec.ts` `[Q3-1-5]`):** On `/more` at 320×568 and 390×844 with 200% text — **FAILED on base** (17 mid-word breaks across `/more` rows, e.g. `"Diagnostics"` split across 3 lines); **PASSED with fix** (0 mid-word breaks, ≤ 1 px overflow).
- **Before / After images:**
  - `B/shell/more__text200-dark__320.png` → `A/shell/more__text200-dark__320.png`
  - `B/shell/more__text200-dark__390.png` → `A/shell/more__text200-dark__390.png`
  - `B/shell/settings-general__text200-dark__320.png` → `A/shell/settings-general__text200-dark__320.png`

#### 3. `Q3-2-3` — `EnergyRing` scales in `rem`
- **File:** `apps/web/src/ui/Progress.tsx` (`EnergyRing`)
- **Change & why:** Converted wrapper `width`/`height` from fixed `px` to `rem` (`${size / 16}rem`, i.e. `5.5rem` = `88px` at 100% text and `176px` at 200% text), added `aspect-square max-w-full`, gave the `<svg viewBox="0 0 92 92">` `className="h-full w-full"` without fixed pixel `width`/`height` attributes, and added `px-[14%]` to the center label overlay so text always stays inside the inner circle (`r = 34/92`).
- **Break-and-revert tallies:**
  - **Vitest (`apps/web/src/ui/components.test.tsx`):** `sizes EnergyRing in rem so the SVG scales with root text size (Q3-2-3)` — **FAILED on base** (`88px` vs `5.5rem`), **PASSED with fix**.
  - **E2E (`e2e/nutrition-diary.spec.ts` `[Q3-2-3]`):** On `/food/$day` at 320×568 and 390×844 with 200% text — **FAILED on base** (ring width `88 < 160`, center text crossed the arc); **PASSED with fix** (ring scales to `176px` and all text corners stay strictly within the inner stroke radius).
- **Before / After images:**
  - `B/food/food-day__text200-dark__390.first.png` → `A/food/food-day__text200-dark__390.first.png`
  - `B/food/food-day__text200-dark__390.png` → `A/food/food-day__text200-dark__390.png`
  - `B/food/food-day__text200-dark__320.first.png` → `A/food/food-day__text200-dark__320.first.png`

---

### P2 items

#### 4. `Q3-4-11` (K56) — `Card` title `"Measurements"` at 320 px / 200% text
- **File:** `apps/web/src/ui/Card.tsx` (`Card`)
- **Change & why:** Added `[container-type:inline-size]` to `Card`'s header wrapper and changed `HeadingTag` from `text-[length:var(--text-lg)] [overflow-wrap:anywhere]` to `text-[length:clamp(14px,13cqi,var(--text-lg))] break-words`. Keeps exact `--text-lg` (`18px`) at 100% text and `~36px` at 390 px / 200% text, while scaling cleanly to `~26.8px` inside a 206 px card header at 320 px / 200% text so `"Measurements"` stays on one single line without mid-word breaks.
- **Break-and-revert tallies:**
  - **Vitest (`apps/web/src/ui/components.test.tsx`):** verified `break-words`, `[container-type:inline-size]`, and absence of `[overflow-wrap:anywhere]` — **FAILED on base**, **PASSED with fix**.
  - **E2E (`e2e/body-measure.spec.ts` `[Q3-4-11]`):** On `/body` at 320×568 with 200% text — **FAILED on base** (`"Measurements"` split across 2 lines); **PASSED with fix** (1 line, strictly inside card).
- **Before / After images:**
  - `B/body/body__text200-dark__320.png` → `A/body/body__text200-dark__320.png`

#### 5. `Q3-1-11` — Off `Switch` thumb contrast ≥ 3:1 in both themes (WCAG 1.4.11)
- **File:** `apps/web/src/ui/Switch.tsx`
- **Change & why:** Changed the Switch thumb from unconditional `bg-surface-raised` (`1.09:1` dark / `1.18:1` light against `bg-surface-sunken`) to `bg-fg-muted` (`--text-secondary`) when off, `bg-fg-on-accent` (`--text-on-accent`) when on, and `group-data-[disabled]:bg-fg-disabled` when disabled. Verified contrast ratios of off thumb vs `bg-surface-sunken` track (already guarded by `tokens.contrast.test.ts` across all 4 themes):
  - **Light:** `6.63:1` (`#4a5360` on `#eaedf2`) — ≥ 3.0:1
  - **Light HC:** `11.99:1` (`#28303a` on `#f0f3f7`) — ≥ 4.5:1
  - **Dark:** `8.26:1` (`#a5b0be` on `#12161c`) — ≥ 3.0:1
  - **Dark HC:** `14.38:1` (`#d7dfe9` on `#0b0e13`) — ≥ 4.5:1
  - On thumb vs `bg-accent` track: `6.85:1` Light, `10.45:1` Light HC, `9.37:1` Dark, `11.76:1` Dark HC.
  - Reusing existing semantic tokens kept `apps/web/src/ui/tokens.css` byte-identical to `docs/design/tokens.css` (zero token drift).
- **Break-and-revert tallies:**
  - **Vitest (`apps/web/src/ui/components.test.tsx`):** verified off thumb `bg-fg-muted` and on thumb `bg-fg-on-accent` — **FAILED on base**, **PASSED with fix**.
  - **E2E (`e2e/settings-general.spec.ts` `[Q3-1-11]`):** Computed WCAG luminance contrast in both dark and light themes — **FAILED on base** (`1.34:1 < 3.0:1` in dark); **PASSED with fix** on `desktop-chromium` and `iphone-webkit`.
- **Before / After images:**
  - `B/shell/settings-wellbeing__loaded-dark__390.png` → `A/shell/settings-wellbeing__loaded-dark__390.png`
  - `B/shell/settings-wellbeing__loaded-light__390.png` → `A/shell/settings-wellbeing__loaded-light__390.png`
  - `B/shell/settings-general__loaded-dark__390.png` → `A/shell/settings-general__loaded-dark__390.png`

#### 6. `Q3-2-12` — `Tabs` active tab scrolls into view & edge fade cues
- **File:** `apps/web/src/ui/Tabs.tsx`
- **Change & why:** Added horizontal active-tab scrolling (`scrollSelectedTabIntoView`, adjusting `list.scrollLeft` directly with 24 px fade-clearance padding so the page never scrolls vertically and `prefers-reduced-motion` is respected) triggered on mount, `aria-selected` mutations (`MutationObserver`), container/window resize (`ResizeObserver`), and `document.fonts.ready`. Added scroll-aware CSS `mask-image` left/right gradient fades (`OVERFLOW_MASK_LEFT` / `OVERFLOW_MASK_RIGHT` / `OVERFLOW_MASK_BOTH`) that work transparently over any background (`bg-surface`, `bg-surface-raised`, Light/Dark/HC) plus `data-overflow-left` / `data-overflow-right` attributes.
- **Break-and-revert tallies:**
  - **Vitest (`apps/web/src/ui/Tabs.test.tsx`):** `scrolls the selected tab into view on mount and updates edge overflow cues on scroll` — **FAILED on base**, **PASSED with fix**.
  - **E2E (`e2e/nutrition-add.spec.ts` `[Q3-2-12]`):** On `/food/$day/add?tab=quick` at 320×568 (100% and 200% text) — **FAILED on base** (`Quick` tab right edge `371 > 305`, off-screen); **PASSED with fix** (`Quick` visible inside `TabList`, `data-overflow-left="true"`, `linear-gradient` mask applied).
- **Before / After images:**
  - `B/food/food-day-add-quick__small-dark__320.first.png` → `A/food/food-day-add-quick__small-dark__320.first.png`
  - `B/food/food-day-add-quick__text200-dark__320.first.png` → `A/food/food-day-add-quick__text200-dark__320.first.png`
  - `B/food/food-day-add-search__text200-dark__390.first.png` → `A/food/food-day-add-search__text200-dark__390.first.png`
  - `B/food/food-library-foods__text200-dark__390.png` → `A/food/food-library-foods__text200-dark__390.png`

#### 7. `Q3-2-14` — `SearchInput` clear button hidden when empty
- **File:** `apps/web/src/ui/TextField.tsx` (`SearchInput`)
- **Change & why:** Added missing `group` class to `<SearchField>` (`TextField.tsx:168`) so the existing `group-data-[empty]:hidden` utility on the clear `<AriaButton>` activates whenever the field is empty.
- **Break-and-revert tallies:**
  - **Vitest (`apps/web/src/ui/components.test.tsx`):** `wires group-data-[empty] on SearchInput…` — **FAILED on base**, **PASSED with fix**.
  - **E2E (`e2e/nutrition-add.spec.ts` `[Q3-2-14]`):** On `/food/$day/add?tab=search` — **FAILED on base** (`Clear search` visible when empty); **PASSED with fix** (hidden when empty, visible on text entry, clears and hides on click).
- **Before / After images:**
  - `B/food/food-day-add-search__loaded-dark__390.png` → `A/food/food-day-add-search__loaded-dark__390.png`
  - `B/food/food-library-foods__loaded-dark__390.png` → `A/food/food-library-foods__loaded-dark__390.png`
  - `B/food/food-library-foods__loaded-light__1440.png` → `A/food/food-library-foods__loaded-light__1440.png`

---

### P3 items

#### 8. `Q3-4-17` — `Button` vertical padding for wrapped labels at 200% text
- **File:** `apps/web/src/ui/Button.tsx`
- **Change & why:** Added `py-2` to `sm` and `md`, and `py-2.5` to `lg` in `SIZE_CLASSES`. At 100% text (`16px` root), `21+16+2=39 <= 44` (`sm`), `24+16+2=42 <= 44` (`md`), and `24+20+2=46 <= 50` (`lg`), so single-line heights remain unchanged (`44px` / `44px` / `50px`) while 200%-text and wrapped labels gain 16–20 px vertical padding.
- **Break-and-revert tallies:**
  - **Vitest (`apps/web/src/ui/components.test.tsx`):** **FAILED on base**, **PASSED with fix**.
  - **E2E (`e2e/onboarding-flow.spec.ts` `[Q3-4-17]`):** Verified 50 px height at 100% text and `paddingTop`/`paddingBottom >= 16` at 320×568 / 200% text — **FAILED on base** (`paddingTop: 0`); **PASSED with fix** on `desktop-chromium` and `iphone-webkit`.
- **Before / After images:**
  - `B/body/welcome__text200-dark__320.png` → `A/body/welcome__text200-dark__320.png`
  - `B/body/welcome__text200-dark__390.png` → `A/body/welcome__text200-dark__390.png`
  - `B/body/check-in__text200-dark__320.png` → `A/body/check-in__text200-dark__320.png`

#### 9. `Q3-4-18` & `Q3-1-21` (empty-chart part) — `ChartContainer` legend dot & empty-data guard
- **File:** `apps/web/src/ui/ChartContainer.tsx` (lines 132 & 292–310; lines 257–267 untouched per Q3F-3c coordination)
- **Change & why:**
  - For `s.pointsOnly` series, rendered `<circle cx="11" cy="5" r="3.5" fill={swatchColor} />` in the legend SVG instead of a dashed `<line>`, matching the plotted dots on `/body`.
  - Hardened `hasData` to require `typeof v === 'number' && Number.isFinite(v)` so empty labels, all-`null`, or all-`NaN` series never render `"Show data table"`.
- **Break-and-revert tallies:**
  - **Vitest (`apps/web/src/ui/ChartContainer.test.tsx`):** `renders a dot legend swatch for pointsOnly series…` (`Q3-4-18`) and `hides Show data table when the chart has no finite data` (`Q3-1-21`, failed on base for `NaN`) — **2/2 FAILED on base**, **2/2 PASSED with fix**.
- **Before / After images:**
  - `B/body/body__loaded-dark__390.first.png` → `A/body/body__loaded-dark__390.first.png`
  - `B/body/body__loaded-dark__1440.png` → `A/body/body__loaded-dark__1440.png`
  - `B/body/body__loaded-light__1440.png` → `A/body/body__loaded-light__1440.png`

#### 10. `Q3-1-16` — `BrandMark`, `favicon.svg`, `mark.svg`, regenerated PNGs, and manifest colours
- **Files:** `apps/web/src/ui/BrandMark.tsx`, `apps/web/public/favicon.svg`, `apps/web/icons/mark.svg`, `apps/web/public/icons/{icon-192,icon-512,icon-maskable-512}.png`, `apps/web/public/apple-touch-icon.png`
- **Change & why:** Updated background square and center sleeve hole fills from stale `#16191d` to dark canvas `#0e1116` (preserving mark geometry, `#b8a6f8` arc, and `#f2f2f5` hub), regenerated all 4 PNG icons exclusively via `npm run icons -w @castiron/web` from `apps/web/icons/mark.svg`, and verified `apps/web/vite.config.ts` manifest `background_color` and `theme_color` are already `#0e1116` (plus verified all 4 PNGs sample `#0e1116` at corner pixels).
- **Break-and-revert tallies:**
  - **Vitest (`apps/web/src/ui/components.test.tsx`):** `renders BrandMark with #0e1116 dark canvas background (Q3-1-16)` — **FAILED on base** (`#16191d`), **PASSED with fix**.
- **Before / After images:**
  - `B/shell/about__loaded-dark__390.png` → `A/shell/about__loaded-dark__390.png`
  - `B/body/welcome__text200-dark__320.png` → `A/body/welcome__text200-dark__320.png`

---

## Checks & commands run (with load averages)

| Check / Command | Result | Load average (1m / 5m / 15m) |
|---|---|---|
| Base build + `npm run check:bundle` (`c21c65c`) | PASS — `185.63 KB` gzip (`550.72 KB` raw) | `33.67, 32.09, 30.73` |
| Base-failure Vitest (`components.test.tsx`, `Tabs.test.tsx`, `ChartContainer.test.tsx`) | 10/10 new tests FAILED on base, 19/19 existing passed | `25.37 → 26.48` |
| Base-failure E2E (`settings-general`, `onboarding-flow`, `shell`, `nutrition-diary`, `body-measure`, `nutrition-add` `--grep Q3-`) | 10/10 new E2E tests FAILED on base | `25.40` – `37.24` |
| `npm run icons -w @castiron/web` | PASS — regenerated 4 PNGs (all `#0e1116`) | `46.34, 35.85, 31.52` |
| `npx vitest run --maxWorkers=2 apps/web/src/ui/` | **PASS — 8/8 files, 57/57 tests** | `48.58, 37.20, 32.08` |
| `npx prettier --check` on all changed files | **PASS** | `58.92, 47.07, 36.90` |
| `npm run typecheck` | **PASS** (all workspaces + root + e2e) | `58.92, 47.07, 36.90` |
| `LINT_BASE=c21c65cbf550cea65a03f68d422b6f60f23a0f48 npm run lint:changed` | **PASS** (0 errors, 0 warnings across 18 files) | `58.92, 47.07, 36.90` |
| `npm run build && npm run check:bundle` (final) | **PASS — `185.64 KB` gzip (`+0.01 KB` vs base, `14.36 KB` headroom)** | `50.21 → 47.09` |
| `e2e/settings-general.spec.ts` (`iphone-webkit`, `--workers=1`) | **PASS — 5/5** | `44.07 → 55.99` |
| `e2e/onboarding-flow.spec.ts` (`iphone-webkit`, `--workers=1`) | **PASS — 11/11** | `56.65 → 47.87` |
| 10 E2E specs (`settings-general`, `onboarding-flow`, `shell`, `nutrition-diary`, `nutrition-add`, `body-measure`, `body-weight`, `charts`, `theme`, `about-diagnostics`) on `desktop-chromium` via `heavy.sh` | **PASS — 129/129** | `45.22 → 55.26` |
| Q3-0 after-captures (`shell`, `food`, `body` slugs) via `heavy.sh` | **PASS — all captures saved under `.shots/Q3F-1k/`** | `53.22 → 24.10` |

---

## Decisions & rationale

1. **Off-Switch contrast without adding a new CSS token (`Q3-1-11`):** Used existing `--text-secondary` (`bg-fg-muted`) for the off thumb and `--text-on-accent` (`bg-fg-on-accent`) for the on thumb. This delivers `6.63:1` (Light), `11.99:1` (Light HC), `8.26:1` (Dark), and `14.38:1` (Dark HC) against `--surface-sunken` while keeping `apps/web/src/ui/tokens.css` verbatim-identical to `docs/design/tokens.css` (guarded by `tokens.contrast.test.ts`).
2. **`ListRowContent` fixed `px` chrome + container-scaled title (`Q3-1-5`):** Switching from `overflow-wrap: anywhere` to `break-words` and adding `flex-1` alone still left only 78 px of text width at 320 px / 200% text because `rem`-based padding, gaps, and icons doubled. Pinning horizontal row spacing and decorative icon sizes in `px` (identical at 100% text) plus `clamp(14px, 10.5cqi, var(--text-base))` eliminated all 17 mid-word breaks on `/more` while keeping 100%-text layout untouched and preserving full 32 px titles at 390 px / 200% text.
3. **`Tabs` horizontal `scrollLeft` + CSS `mask-image` (`Q3-2-12`):** Computed horizontal `scrollLeft` directly instead of `Element.scrollIntoView()` so selecting a tab never scrolls the outer viewport vertically, respects `prefers-reduced-motion`, and clears the 2 rem fade edge. Used CSS `mask-image` rather than opaque background gradient overlays so fade cues blend cleanly over both `bg-surface` and `bg-surface-raised` in all themes.

---

## D1 documentation gaps (`docs/design/`) for coordinator routing

1. `docs/design/assets/mark.svg` still uses `#16191d` instead of `#0e1116` (should match updated `apps/web/icons/mark.svg` from `Q3-1-16`).
2. `docs/design/README.md` §1 #5 still describes a "Dark-only palette", whereas `docs/design/tokens.md` §1 documents Light and Dark themes.
3. `docs/design/tokens.md` §4 line 181 says `--radius-sm` is `8 px`, whereas `tokens.css` defines `--radius-sm: 6px`.
4. `docs/design/components.md` §3.2 line 111 documents `[overflow-wrap:anywhere]` on `Card` headers; after `Q3-1-5`/`Q3-4-11`, `Card` and `ListRowContent` use `break-words` + container-scaled headings.
5. `docs/design/components.md` §2.1 (line 46), §2.5 (line 88), and §4.5 (line 219) cite `outline: 3px solid var(--focus-ring)`, while §0 (line 7) and `styles.css` use `2px`.
6. `docs/design/components.md` §2.5 does not state the off-state `Switch` thumb contrast token (`--text-secondary` on `--surface-sunken`).
7. `docs/design/components.md` §4.3 line 176 specifies `EnergyRing` as `88px` diameter (fixed `px`), whereas after `Q3-2-3` it is `5.5rem` (`size / 16` rem).
8. `docs/design/components.md` §4.7 line 241 implies `ChartContainer` always renders `"Show data table"` and line swatches; after `Q3-1-21`/`Q3-4-18`, it hides the table toggle when empty and draws a dot swatch for `pointsOnly` series.

---

## Open issues / follow-ups

- None blocking for `apps/web/src/ui/`. Sibling branches own `MineTab` labels (`Q3-2-21`, Q3F-2), Today's empty `MiniBarChart` toggle (`Q3-1-21`, Q3F-2), and `ChartContainer` header wrapping (`Q3-3-9`, Q3F-3c).
