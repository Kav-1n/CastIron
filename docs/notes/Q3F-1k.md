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
  - Because Tailwind v4 `rem`-scaled padding/gaps/icons (`px-3.5`, `gap-3`, `h-5 w-5`, `h-4 w-4`) expanded to 176 px of a 254 px card row at 320 px / 200% text (leaving only 78 px for text, still splitting even 5-letter words like `"About"`), pinned horizontal row padding (`px-[14px] lg:px-[16px]`), gaps (`gap-[12px]` / `gap-[8px]`), and decorative icon bounds (`[&>svg]:h-[20px] [&>svg]:w-[20px]`, `ChevronRight` `h-[16px] w-[16px]`) in `px` (identical at 100% text), and added `[container-type:inline-size]` with `text-[length:clamp(14px,10.5cqi,var(--text-base))]` on the title span (resolves to `16px` at 100% text, `32px` at 390 px / 200% text, and `23.7px` at 320 px / 200% text — subsequently replaced in the Fix round below to restore full `var(--text-base)` `32px` token sizing).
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

1. `docs/design/assets/mark.svg` updated from `#16191d` to `#0e1116` in the Fix round (`n2`).
2. `docs/design/README.md` §1 #5 still describes a "Dark-only palette", whereas `docs/design/tokens.md` §1 documents Light and Dark themes.
3. `docs/design/tokens.md` §4 line 181 says `--radius-sm` is `8 px`, whereas `tokens.css` defines `--radius-sm: 6px`.
4. `docs/design/components.md` §3.2 line 111 documents `[overflow-wrap:anywhere]` on `Card` headers; after the Fix round (`M1`/`M2`), `Card` and `ListRowContent` use `hyphens-auto break-words` at full token sizes (`var(--text-lg)` / `var(--text-base)`).
5. `docs/design/components.md` §2.1 (line 46), §2.5 (line 88), and §4.5 (line 219) cite `outline: 3px solid var(--focus-ring)`, while §0 (line 7) and `styles.css` use `2px`.
6. `docs/design/components.md` §2.5 does not state the off-state `Switch` thumb contrast token (`--text-secondary` on `--surface-sunken`).
7. `docs/design/components.md` §4.3 line 176 specifies `EnergyRing` as `88px` diameter (fixed `px`), whereas after `Q3-2-3` it is `5.5rem` (`size / 16` rem).
8. `docs/design/components.md` §4.7 line 241 implies `ChartContainer` always renders `"Show data table"` and line swatches; after `Q3-1-21`/`Q3-4-18`, it hides the table toggle when empty and draws a dot swatch for `pointsOnly` series.

---

## Open issues / follow-ups

- None blocking for `apps/web/src/ui/`. Sibling branches own `MineTab` labels (`Q3-2-21`, Q3F-2), Today's empty `MiniBarChart` toggle (`Q3-1-21`, Q3F-2), and `ChartContainer` header wrapping (`Q3-3-9`, Q3F-3c).

---

## Fix round (review `docs/notes/Q3F-1k-review.md` @ `9d5f6a1`)

Addressed both majors (`M1`, `M2`), all three minors (`m1`–`m3`), and all five nits (`n1`–`n5`) on top of `1dd26a9`.

- **Bundle impact (`npm run check:bundle`):**
  - Before fix round (`1dd26a9`): `550.74 KB` raw / **`185.64 KB` gzip** (`14.36 KB` headroom under 200 KB).
  - After fix round: `550.74 KB` raw / **`185.64 KB` gzip** (**`0.00 KB` delta**, `14.36 KB` headroom under 200 KB).

### Changes by review item

1. **`M1` — Removed `cqi` font-size clamps in `Card` & `ListRowContent` (`apps/web/src/ui/Card.tsx`):**
   - Removed `[container-type:inline-size]` and `clamp(..., cqi, ...)` from `Card` (`:66`) and `ListRowContent` (`:157`). Headings now stay at exact token sizes (`var(--text-lg)` = `36 px` and `var(--text-base)` = `32 px` at 200% text), preserving WCAG 1.4.4 200% scaling and ensuring row titles (`32 px`) remain strictly larger than subtitles (`28 px`).
   - Freed horizontal width at narrow viewports by pinning `CARD_PADDING` and banded header horizontal padding in `px` (`p-[12px] lg:p-[20px]`, identical at 100% text, freeing 24 px inside cards at 320 px / 200% text → 230 px inner width), wrapping `Card` header actions onto a second line when narrow, and making `ListRowContent` `flex-wrap` with left block `flex-[1_1_8.5rem]` (272 px at 200%, so trailing/chevron wraps below onto line 2 via `ml-auto`, giving row text 194 px — enough for `"Diagnostics"` at 170 px and `"measurements"` at 185 px without breaking).
   - Added `hyphens-auto break-words` on `Card` title and `ListRowContent` title/subtitle (confirmed `<html lang="en">` in `apps/web/index.html`).
   - Updated `[Q3-4-11]` in `e2e/body-measure.spec.ts` to assert exact `var(--text-lg)` token size (`36 px` at 200%), `hyphens: auto`, `overflow-wrap: break-word`, `lang="en"`, zero overflow, and no unhyphenated break whenever the engine hyphenates `"Measurements"`.
2. **`M2` — `ListRowContent` subtitles unbroken at 320 px / 200% text (`apps/web/src/ui/Card.tsx`, `e2e/shell.spec.ts`):**
   - With trailing/chevron wrapping below and `px`-pinned row chrome, every `/more` subtitle word (`"measurements"`, `"attributions"`, etc.) fits cleanly unbroken in 194 px at full 28 px (`var(--text-sm)`).
   - Extended `[Q3-1-5]` in `e2e/shell.spec.ts` to check every text node inside `[data-ui="card"] a span` (titles AND subtitles) for mid-word breaks AND assert exact `var(--text-base)` title size (`32 px`) strictly greater than subtitle size (`28 px`).
3. **`m1` — `Switch` narrow-width wrap & hyphenation (`apps/web/src/ui/Switch.tsx`, `e2e/settings-general.spec.ts`):**
   - Made `SwitchButton` `flex-wrap gap-x-3 gap-y-2`, gave the label column `flex-[1_1_11rem]` (176 px at 100%, 352 px at 200% so the 48 px track wraps below via `ml-auto` and labels/descriptions get the full 230 px card width), and added `hyphens-auto break-words` to title and description spans.
   - Extended `[Q3-1-2]` in `e2e/settings-general.spec.ts` to assert zero unhyphenated mid-word breaks across all Switch labels and descriptions (distinguishing real `hyphens: auto` breaks with a generated hyphen rect on line 1 from unhyphenated mid-word chops).
4. **`m2` + `n1` — `SegmentedControl` equal-width row vs clean full stack (`apps/web/src/ui/RadioGroup.tsx`, `e2e/nutrition-add.spec.ts`):**
   - Replaced `inline-flex flex-wrap` + `flex-[1_0_auto]` with a `useLayoutEffect` + `ResizeObserver` layout switch between one equal-width row (`inline-grid grid-flow-col auto-cols-fr`, `whitespace-nowrap`, `px-2.5 py-2`) when all segments fit at equal width, and a clean full-width 1-column vertical stack (`grid w-full grid-cols-1`, `hyphens-auto break-words`) when they do not — eliminating both the 3+1 orphan wrap on the Mine filter (`m2`) and unequal segment widths (`n1`).
   - Measures exact label span width + horizontal padding (`btnPadX`) so `w-full` desktop controls never falsely stack and `justify-center` never under-reports overflow, with 2 px hysteresis and font-size invalidation.
   - Extended `[Q3-2-21]` in `e2e/nutrition-add.spec.ts` to verify equal segment widths (`<= 1 px` diff) on `Quick Add | Multi-Add` and either 1 single equal-width row or a clean 1-column stack (zero 3+1 wrap) on `/food/$day/add?tab=mine` at 1440×900.
5. **`m3` — `Tabs` scroll pad matches `2rem` fade mask (`apps/web/src/ui/Tabs.tsx`, `apps/web/src/ui/Tabs.test.tsx`):**
   - Replaced fixed `pad = 24` with root-font-size-derived `fadePad = Math.ceil(2 * rootFontSize) + 4` (`36 px` at 100% / 16 px root, `68 px` at 200% / 32 px root — clearing both the `2rem` edge mask and the 2 px focus outline + 2 px offset), clamped to `Math.floor((listRect.width - tabRect.width) / 2)`.
   - Extended `apps/web/src/ui/Tabs.test.tsx` to drive `scrollLeft` at both 16 px and 32 px root font sizes via controlled prop updates + `resize`.
6. **Nits (`n2`–`n5`):**
   - **`n2`:** Updated `docs/design/assets/mark.svg` lines 3 and 14 from `#16191d` to `#0e1116`.
   - **`n3`:** Extended `[Q3-1-11]` in `e2e/settings-general.spec.ts` to assert both off and on Switch thumb contrast across all 4 themes (Light, Dark, Light HC, Dark HC); updated `[Q3-4-11]` (`M1`) and `[Q3-1-2]` (`m1`).
   - **`n4`:** Replaced class-string-only assertions in `apps/web/src/ui/components.test.tsx` with behavioral tests (`SegmentedControl` row↔stack transitions + keyboard selection while stacked, `Switch` click toggle + thumb transition, `SearchInput` typing/clearing `data-empty`, `Button` press handler).
   - **`n5`:** Corrected `26.7px` → `23.7px` in the round-1 note above.

### Empirical hyphenation findings per engine (`lang="en"`, `hyphens: auto`, `overflow-wrap: break-word`)

Probed directly in both engines at `320×568` with `200%` text (`32 px` root) on `/body`, `/more`, and `/settings/general`:

- **`desktop-chromium` (Linux Playwright Chromium):** Ships Chromium's built-in English `minikin` hyphenation dictionary. Real English hyphenation **fires on lowercase words** — e.g. on `/settings/general` Switch descriptions, `"short- / cuts"` (`65 px` + `12 px` generated hyphen + `55 px`) and `"noti- / fications"` (`50 px` + `12 px` generated hyphen + `109 px`), and on lowercase `"measure- / ments"` (`148 px` + `12 px` + `106 px`). However, Blink/minikin skips automatic hyphenation on **Title Case / capitalized** words (`"Measurements"`, `"Notifications"`), so `"Measurements"` (`234.4 px` at `36 px` bold inside a `230 px` Card) falls back to `overflow-wrap: break-word` (`"Measurement / s"`, `218 px` + `16 px`). Zero unhyphenated breaks occur on `/more` (`0` splits) or `/settings/general` (`0` unhyphenated splits).
- **`iphone-webkit` (Linux Playwright WebKit):** The Linux WebKitGTK/WPE runtime has no English hyphenation dictionary installed (`/usr/share/hyphen` is absent), so `hyphens: auto` is computed and active (`getComputedStyle(el).hyphens === 'auto'`) while neither lowercase nor capitalized words auto-hyphenate on this Linux build (real iOS/macOS Safari ships Apple's system English hyphenation dictionary and hyphenates `hyphens: auto` with `<html lang="en">`). On this Linux WebKit build, `/more` has `0` word splits, `/settings/general` Switch labels/descriptions wrap cleanly as whole words (`0` word splits), and `/body` `"Measurements"` (`235.2 px` in `230 px`) falls back to `overflow-wrap: break-word` (`"Measurement / s"`, `219 px` + `16 px`).

### Fail-before (`1dd26a9`) vs pass-after tallies

| Test | Fail-before on `1dd26a9` | Pass-after (fix round) |
|---|---|---|
| `apps/web/src/ui/Tabs.test.tsx` (`m3`, 16 px & 32 px root) | **FAILED** (`expected 24 >= 32`) | **PASSED** (`2/2` tests) |
| `e2e/shell.spec.ts` `[Q3-1-5]` (`M1` + `M2`) | **FAILED** (`title 23.7px != 32.0px`, `subtitle 28.0px >= title 23.7px`, `"measurements"` split) | **PASSED** (`desktop-chromium` + `iphone-webkit`) |
| `e2e/body-measure.spec.ts` `[Q3-4-11]` (`M1`) | **FAILED** (`Measurements fontSize=26.8px expected 36.0px`) | **PASSED** (`desktop-chromium` + `iphone-webkit`) |
| `e2e/settings-general.spec.ts` `[Q3-1-2]` (`m1`) | **FAILED** (9 unhyphenated Switch word breaks at 320 px / 200%) | **PASSED** (`desktop-chromium` + `iphone-webkit`) |
| `e2e/settings-general.spec.ts` `[Q3-1-11]` (`n3`, 4 themes × off/on) | PASSED (all 4 themes verified) | **PASSED** (`desktop-chromium` + `iphone-webkit`) |
| `e2e/nutrition-add.spec.ts` `[Q3-2-21]` (`m2` + `n1`) | **FAILED** (`Quick Add` vs `Multi-Add` width diff `4 > 1`; Mine filter wrapped 3+1) | **PASSED** (`desktop-chromium`) |

### Fix-round commands & load averages

| Command | Result | Load average (1m / 5m / 15m) |
|---|---|---|
| Fail-before `vitest run src/ui/Tabs.test.tsx` on `1dd26a9` | Expected FAIL (`24 < 32`) | `55.55, 55.14, 52.84` |
| Fail-before E2E (`shell`, `body-measure`, `settings-general`, `nutrition-add` `--grep Q3-`) on `1dd26a9` | Expected FAIL on `M1`, `M2`, `m1`, `m2`+`n1` | `55.55` → `48.26` |
| `npx prettier --write` + `npm run typecheck` + `LINT_BASE=c21c65c… npm run lint:changed` | **PASS** (18 changed files, 0 errors/warnings) | `61.15, 56.74, 55.16` |
| `(cd apps/web && nice -n 10 npx vitest run --maxWorkers=2 src/ui)` | **PASS — 8/8 files, 58/58 tests** | `64.67, 66.76, 62.19` |
| `nice -n 10 npm run build && npm run check:bundle` | **PASS — `185.64 KB` gzip (`550.74 KB` raw, `0.00 KB` vs `1dd26a9`, `14.36 KB` headroom)** | `61.98, 58.85, 56.19` |
| `e2e/shell.spec.ts` (`desktop-chromium`, `--workers=1`) | **PASS — 21/21** (2.7m) | `66.50, 60.40, 56.81` |
| `e2e/shell.spec.ts` (`iphone-webkit`, `--workers=1`) | Run 1 hit `timeout 360` during test 21/21 (20 passed) at load `72.56`; Run 2 (`timeout 600`): **PASS — 21/21** (5.0m) | `72.56` (run 1), `51.19, 62.08, 60.95` (run 2) |
| `e2e/settings-general.spec.ts` (`desktop-chromium`, `--workers=1`) | **PASS — 5/5** (42.2s) | `57.54, 56.61, 58.63` |
| `e2e/settings-general.spec.ts` (`iphone-webkit`, `--workers=1`) | **PASS — 5/5** (2.1m) | `50.02, 54.85, 57.94` |
| `e2e/body-measure.spec.ts` (`desktop-chromium`, `--workers=1`) | **PASS — 17/17** (1.4m) | `49.81, 53.54, 57.04` |
| `e2e/body-measure.spec.ts` (`iphone-webkit`, `--workers=1`) | **PASS — 17/17** (3.3m) | `55.42, 53.92, 56.84` |
| `e2e/nutrition-add.spec.ts` (`desktop-chromium`, `--workers=1`) | **PASS — 5/5** (31.9s) | `54.32, 55.08, 56.74` |
| `e2e/onboarding-flow.spec.ts` (`desktop-chromium`, `--workers=1`) | **PASS — 11/11** (57.5s) | `52.17, 54.45, 56.46` |
| `e2e/theme.spec.ts` (`desktop-chromium`, `--workers=1`) | **PASS — 20/20** (4.0m) | `52.27, 54.06, 56.20` |
| Fix-round screenshot capture into `.shots/Q3F-1k-fix/` | **PASS — 16 PNGs captured and visually inspected** | `41.90, 48.48, 53.57` |

### Fix-round screenshots (`.shots/Q3F-1k-fix/`, `.shots/Q3F-1k/` preserved intact)

- `more-320-200-{dark,light}.png` (`iphone-webkit`, 320×568, 200% text)
- `settings-320-200-{dark,light}.png` (`iphone-webkit`, 320×568, 200% text)
- `settings-general-320-200-{dark,light}.png` (`iphone-webkit`, 320×568, 200% text)
- `body-320-200-{dark,light}.png` (`iphone-webkit`, 320×568, 200% text)
- `add-mine-1440-dark.png` (`desktop-chromium`, 1440×900) & `add-mine-390-dark.png` (`iphone-webkit`, 390×844)
- `add-quick-1440-dark.png` (`desktop-chromium`, 1440×900, equal-width `Quick Add | Multi-Add`)
- `add-tabs-mine-focus-320-200-dark.png` (`iphone-webkit`, 320×568, 200% text, `Mine` tab focused clearly inside 64 px fade pad)
- `settings-general-1440-dark.png` (`desktop-chromium`, 1440×900, equal-width `SegmentedControl` groups)
- `settings-switches-390-{dark,light}-hc.png` (`iphone-webkit`, Light HC & Dark HC Switch off/on thumbs)
- `settings-switches-320-200-chromium-dark.png` (`desktop-chromium`, 320×568, 200% text)

### Follow-ups

- Real-device iPhone Safari check (Q4): verify Apple's built-in English hyphenation dictionary hyphenates `"Measure- / ments"` on `/body` at 320 px / 200% text (Linux Playwright WebKit lacks `/usr/share/hyphen`).

---

## Fix round 2 (re-check `docs/notes/Q3F-1k-recheck.md` @ `e049cf6` + `TR-3` `Button.tsx`)

Addressed both new majors (`R-M1`, `R-M2`), all three owned minors (`R-m1`, `R-m2`, `R-m3`), all four nits (`R-n1`–`R-n4`), and the `TR-3` / `K81` regression from `Button.tsx` (`py-2` 200%-text bloat) on top of `0ea7fa9`.

- **Bundle impact (`npm run check:bundle`):**
  - Before fix round 2 (`0ea7fa9`): `550.74 KB` raw / **`185.64 KB` gzip** (`14.36 KB` headroom under 200 KB).
  - After fix round 2 (`ecd98ac`): `550.79 KB` raw / **`185.66 KB` gzip** (**`+0.02 KB` gzip**, `14.34 KB` headroom under 200 KB).

### Changes & rationale

1. **`R-M1` — Stabilized `SegmentedControl` runtime text-size transitions (`apps/web/src/ui/RadioGroup.tsx`):**
   - Chose sturdy JS measurement over a CSS container query because `SegmentedControl` supports both `w-full` and shrink-to-fit (`inline-grid`) callers (such as `Quick Add | Multi-Add` beside `Ask AI`, where `container-type: inline-size` collapses intrinsic width) and spans 2-, 3-, and 4-option label sets whose required widths vary widely.
   - Kept the current layout tier (`'row' | 'two-col' | 'stack'`) in a ref (`layoutRef`), defined `evaluateLayout` directly inside a single `useLayoutEffect` (no dependency on `layout` state, so observers are never torn down/re-registered mid-transition), measured each button's exact unwrapped text width via `Range.getClientRects()` (eliminating stale cached `minRowRef` thresholds across all three tiers), observed `document.documentElement` (`style`/`class`) via `MutationObserver` alongside `ResizeObserver` on both `layoutParent` and `group`, and scheduled a coalesced `requestAnimationFrame` verification after every layout switch or font-size mutation.
   - Added `[R-M1]` in `e2e/settings-general.spec.ts` (`100 -> 200 -> 100 -> 200 -> 100` at 390 px using `expect.poll` with no fixed waits on all 6 `/settings/general` controls and on `Quick add mode`).
2. **`R-M2` — Two-column (`2×2`) middle tier in `SegmentedControl` (`apps/web/src/ui/RadioGroup.tsx`):**
   - Added `'two-col'` (`grid w-full grid-cols-2`, `data-layout="two-col"`) for even 4+-option controls when one row does not fit (`rowNeeded > availableWidth`) but two equal columns do (`2 * maxItemWidth + gap + groupPad <= availableWidth`), falling back to `'stack'` (`grid-cols-1`) only when two columns do not fit.
   - At 100% text the 4-option Mine "Show" filter renders as a compact 2×2 grid (~96 px tall instead of ~192 px) at both 390 px and 1440 px, keeping saved foods and `+ New custom food` above the fold, while 2- and 3-option controls (`Appearance`, `Units`, onboarding, `Quick add mode`) stay identical to `0ea7fa9`.
   - Extended `[Q3-2-21]` in `e2e/nutrition-add.spec.ts` to assert the Mine filter is `<= 2` symmetric rows with zero clipping at both 1440 px and 390 px (100% text).
3. **`R-m1` & `R-n1` — Chevron-only list rows stay inline; no subtitle auto-hyphenation (`apps/web/src/ui/Card.tsx`):**
   - On `ListRowContent`, chevron-only rows (`!hasTrailing`) use `flex-wrap min-[360px]:flex-nowrap` with `flex-[1_1_220px] min-[360px]:flex-1` so chevrons stay inline beside the text block, vertically centred at 390 px / 200% text (11/11 `/more` rows), 1440 px settings sub-nav / 200% text, and 320 px / 100% text, while still wrapping cleanly only at 320 px / 200% text so `"Diagnostics"` and `"measurements"` stay unbroken. Rows with trailing text keep `flex-wrap`.
   - Dropped `hyphens-auto` from `ListRowContent` subtitles (`R-n1`), keeping overflow-only `break-words` so 100%-text desktop sub-nav labels never hyphenate (`col-lars`, `stor-age`, `sum-mary`).
   - Extended `[Q3-1-5]` in `e2e/shell.spec.ts` to assert chevron inline placement beside the text block at 390 px / 200% text.
4. **`R-m2` & `R-m3` — `"Measurements"` fits unbroken at 320 px / 200% text (`apps/web/src/ui/Card.tsx`, `e2e/body-measure.spec.ts`):**
   - Set `Card` padding to `p-[8px] min-[360px]:p-[12px] lg:p-[20px]` (and banded header `px-[8px] min-[360px]:px-[12px] lg:px-[20px]`), freeing 8 px below 360 px (`230 px` → `238 px` heading box) so `"Measurements"` (`234.4 px` Chromium / `235.2 px` WebKit at full `36 px` `var(--text-lg)`) renders on **one single unbroken line** on both engines with zero padding change at `>= 360 px` or desktop.
   - Rewrote `[Q3-4-11]` (`R-m3`) to probe the hyphenation dictionary with a lowercase word (`"measurements"`) and assert, regardless of dictionary availability, that no line of the heading holds only 1–2 orphan letters (`lineCharCounts.length === 1 || minLineChars >= 3`).
5. **`TR-3` / `K81` & `Q3-4-17` — Prevent 1-line `Button` bloat at 200% text (`apps/web/src/ui/Button.tsx`):**
   - Proved `py-2` (`rem`-scaled, `+32 px` vertical padding at 200% text) caused `TR-3` (`iphone-webkit` 320×700 / 200% text, `"Save as new routine"` viewport ratio `0.729`) and grew the sticky workout logger header by `+32 px` (`465 px` → `497 px`, `Finish` button `44 px` → `76 px`).
   - Switched `SIZE_CLASSES` to fixed-`px` vertical padding paired with tighter button leading (`leading-[1.2]`): `sm` `py-[4px]`, `md` `py-[5px]`, `lg` `py-[8px]`. At 100% text, button heights stay `44 / 44 / 50 px`; at 200% text, 1-line `sm` (`28 * 1.2 + 8 + 2 = 43.6 → 44 px`) and `md` (`32 * 1.2 + 10 + 2 = 50.4 px`) do not grow, restoring the sticky logger header to exact `465 px` (`Finish` button `44 px`), while wrapped buttons retain clear inner vertical margin (`Q3-4-17` updated to `>= 8 px` on `lg`, still failing on `c21c65c`'s `0 px`). Chose pure CSS fixed `px` + `leading-[1.2]` over JS wrap detection for zero runtime/bundle overhead in the initial-route `Button` chunk and zero layout shift.
6. **Nits (`R-n2`, `R-n3`, `R-n4`):**
   - `R-n2` (`components.test.tsx`): verified `EnergyRing` `5.5rem` default + `4rem` (`size={64}`) and SVG `h-full`/`w-full` without fixed pixel attributes, with accurate test title.
   - `R-n3` (`components.test.tsx`): restored `group` + `group-data-[empty]:hidden` assertion on `SearchInput` clear button alongside behavioral type/clear checks.
   - `R-n4` (`e2e/settings-general.spec.ts`): verified `hyphens === 'auto'` and trailing narrow hyphen rect (`<= 0.75 * fontSize`) on line 1, with an explanatory comment.

### Sticky logger header height at `320×568` with `200%` text (`iphone-webkit`)

| Build | Sticky `<header>` height | `Finish` button (`sm`) height | `TR-3` (`iphone-webkit`) |
|---|---|---|---|
| `0ea7fa9` (`Button.tsx` `py-2`) | `497 px` | `76 px` | **FAIL** (`Save` ratio `0.729`) |
| `c21c65c` `Button.tsx` (no `py`) | `465 px` (`-32 px`) | `44 px` (`-32 px`) | **PASS** (`10/10`) |
| Fix round 2 (`ecd98ac`: `py-[4px] leading-[1.2]`) | **`465 px`** (`-32 px`) | **`44 px`** (`-32 px`) | **PASS** (`10/10`) |

### Fail-before (`0ea7fa9`) vs pass-after (`48ca0eb`) tallies

| Item | Test & Engine | On `0ea7fa9` | On `48ca0eb` |
|---|---|---|---|
| `R-M1` | `e2e/settings-general.spec.ts --grep R-M1` (`iphone-webkit`) | Runs 1–3 passed (`10.6s`, `12.4s`, `12.7s`, loads `55.6`–`58.1`; non-deterministic race previously hit in re-check) | **PASS** in full spec (`6/6`, load `27.42`) + **3/3 PASS** via `heavy.sh` (`4.3s`, `4.5s`, `5.1s`) |
| `R-M2` | `vitest src/ui/components.test.tsx` (jsdom) | **FAIL** (expected `data-layout="two-col"`, received `"stack"`) | **PASS** (`24/24`) |
| `R-M2` | `e2e/nutrition-add.spec.ts --grep Q3-2-21` (`desktop-chromium`) | **FAIL** (`Mine filter rows at 1440px: 4 <= 2`) | **PASS** (`5/5`) |
| `R-m1` | `e2e/shell.spec.ts --grep Q3-1-5` (`iphone-webkit`) | **FAIL** (`11/11` chevrons wrapped at 390 px / 200%) | **PASS** (`21/21` on both engines) |
| `R-m2`, `R-m3` | `e2e/body-measure.spec.ts --grep Q3-4-11` (`desktop-chromium` & `iphone-webkit`) | **FAIL** on both (`lineCharCounts=[11,1]`) | **PASS** on both (`17/17` each) |
| `TR-3` | `e2e/ui-refresh-training.spec.ts -g TR-3` (`iphone-webkit`) | **FAIL** (`Save` ratio `0.7288`) | **PASS** (`10/10`, and `10/10` merged with `q3f-3a-logger`) |

### Break-and-revert table (one file set back to `0ea7fa9`, rebuilt, tested, restored, `git diff` empty)

| File reverted to `0ea7fa9` | Test & Engine | Reverted result (load 1m) | Restored result (`48ca0eb`) |
|---|---|---|---|
| `apps/web/src/ui/RadioGroup.tsx` | `vitest src/ui/components.test.tsx` (jsdom) | **FAIL** (`expected data-layout="two-col"`) (`25.54`) | **PASS** (`24/24`) |
| `apps/web/src/ui/RadioGroup.tsx` | `e2e/nutrition-add.spec.ts --grep Q3-2-21` (`desktop-chromium`) | **FAIL** (`Mine filter rows: 4 <= 2`) (`25.26`) | **PASS** (`1/1`) |
| `apps/web/src/ui/Card.tsx` | `e2e/shell.spec.ts --grep Q3-1-5` (`iphone-webkit`) | **FAIL** (`chevron inline alignment at 390px`) (`24.54`) | **PASS** (`1/1`) |
| `apps/web/src/ui/Card.tsx` | `e2e/body-measure.spec.ts --grep Q3-4-11` (`desktop-chromium`) | **FAIL** (`lineCharCounts=[11,1]`) (`23.54`) | **PASS** (`1/1`) |
| `apps/web/src/ui/Card.tsx` | `e2e/body-measure.spec.ts --grep Q3-4-11` (`iphone-webkit`) | **FAIL** (`lineCharCounts=[11,1]`) (`24.22`) | **PASS** (`1/1`) |
| `apps/web/src/ui/Button.tsx` | `e2e/ui-refresh-training.spec.ts -g TR-3` (`iphone-webkit`) | **FAIL** (`Save` viewport ratio `0.7288`) (`23.97`) | **PASS** (`10/10`) |

### Fix-round-2 commands & load averages

| Command | Result | Load average (1m / 5m / 15m) |
|---|---|---|
| `npx prettier --check` on all 9 changed files + added-line `<= 120` char check | **PASS** (`0` lines > 120 chars) | `46.46, 52.31, 41.25` |
| `npm run typecheck` + `LINT_BASE=c21c65c… npm run lint:changed` | **PASS** (`18` files, `0` errors/warnings) | `46.46, 52.31, 41.25` |
| `(cd apps/web && nice -n 10 npx vitest run --maxWorkers=2 src/ui)` | **PASS — `8/8` files, `58/58` tests** (`8s`) | `31.67, 44.80, 40.44` |
| `nice -n 10 npm run build && npm run check:bundle` | **PASS — `185.66 KB` gzip (`+0.02 KB` vs `0ea7fa9`, `14.34 KB` headroom)** | `31.67, 44.80, 40.44` |
| `e2e/ui-refresh-training.spec.ts -g TR-3` (`iphone-webkit`, `--workers=1`) | **PASS — `10/10`** (`46.1s`) | `32.79, 43.65, 40.22` |
| `e2e/ui-refresh-training.spec.ts -g TR-3` on throwaway merge with `origin/Kav1n/q3f-3a-logger` (`b6d6905`, `iphone-webkit`, branch deleted afterwards) | **PASS — `10/10`** (`48.1s`) | `28.19, 28.85, 33.38` |
| `e2e/settings-general.spec.ts` (`desktop-chromium`, `--workers=1`) | **PASS — `6/6`** (`20.6s`) | `31.74, 41.94, 39.83` |
| `e2e/settings-general.spec.ts` (`iphone-webkit`, `--workers=1`) | **PASS — `6/6`** (`36.2s`) | `27.42, 40.29, 39.33` |
| `e2e/body-measure.spec.ts` (`desktop-chromium`, `--workers=1`) | **PASS — `17/17`** (`23.6s`) | `28.65, 38.81, 38.86` |
| `e2e/body-measure.spec.ts` (`iphone-webkit`, `--workers=1`) | **PASS — `17/17`** (`46.5s`) | `24.95, 37.13, 38.30` |
| `e2e/shell.spec.ts` (`desktop-chromium`, `--workers=1`) | **PASS — `21/21`** (`52.1s`) | `23.38, 34.69, 37.40` |
| `e2e/shell.spec.ts` (`iphone-webkit`, `--workers=1`) | **PASS — `21/21`** (`1.4m`) | `32.99, 35.56, 37.56` |
| `e2e/nutrition-add.spec.ts` (`desktop-chromium`, `--workers=1`) | **PASS — `5/5`** (`13.3s`) | `37.71, 36.78, 37.82` |
| `e2e/onboarding-flow.spec.ts` (`desktop-chromium`, `--workers=1`) | **PASS — `11/11`** (`26.7s`) | `35.94, 36.45, 37.69` |
| `e2e/theme.spec.ts` (`desktop-chromium`, `--workers=1`) | **PASS — `20/20`** (`2.1m`) | `31.93, 35.42, 37.32` |
| `3×` repeat of `[R-M1]` (`iphone-webkit`) via `/home/kav1nraavii/orca/shared/heavy.sh` (ticket 9) | **PASS — `3/3`** (`4.3s`, `4.5s`, `5.1s`) | `17.12` / `16.23` / `15.49` |
| Before (`0ea7fa9`) & after (`48ca0eb`) captures into `.shots/Q3F-1k-fix2/` | **PASS — `18` PNGs (`9` before, `9` after) visually inspected** | `46.89` (before), `36.89` (after) |

### Fix-round-2 screenshots (`.shots/Q3F-1k-fix2/`, `.shots/Q3F-1k/` and `.shots/Q3F-1k-fix/` untouched)

Each pair has `before-*.png` (`0ea7fa9`) and `after-*.png` (`48ca0eb`):
- `add-mine-390-100-{dark,light}-{webkit,chromium}.png` (4-row stack → 2×2 grid)
- `add-mine-1440-100-{dark,light}-chromium.png` (4-row stack → 2×2 grid)
- `settings-general-390-roundtrip-dark-webkit.png` (`100 -> 200 -> 100` round trip)
- `more-390-200-dark-webkit.png` (dropped chevrons → 11/11 inline chevrons)
- `body-320-200-dark-webkit.png` (`"Measurement / s"` → single-line `"Measurements"` + compact buttons)

### Deferred for batch 16 / outside-diff observations

- **`R-m4` (pre-existing in `apps/web/src/ui/Tabs.tsx`):** Chromium at 390 px / 200% text leaves the `Quick` tab off-screen because the Quick panel autofocuses its Calories input before scroll settles.
- **Re-check observations outside Q3F-1k diff:** `Quick add mode` focus loss on remount when arrowing back to `Quick Add`; `Quick` tab panel autofocus stopping tablist arrow keys; desktop sidebar clipping `"Settings"` / `"Local only"` at 1440 px / 200% text; Today targets banner (`TodayCards.tsx`) and `/body` `"Log weigh-in"` button wrapping; `+ Measure` icon dark-mode contrast; pre-existing `K60` in `e2e/page-header.spec.ts`.
