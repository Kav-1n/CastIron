# TEST-FD9-TYPE — Wait for final local food search before pressing Open Food Facts button

## Outcome

Test-only fix (no app code changes, no `waitForTimeout`, no retries, no raised timeouts, and no Playwright config
changes). Extracted one shared helper `waitForLocalFoodSearch(page)` in `e2e/support/food-search.ts` that waits for
both `"Food database is loading"` to hide (`60 s`, matching `openSearch()`) and `"Search results"` or `"No local
matches"` to be visible (`20 s`), and wired it into every typed Open Food Facts search press that could race with a
pending local answer or catalog-loading banner unmount.

## Why this failed

In `AddFoodPage.tsx:297-345`, `<OffSearchChunk query={trimmed} />` renders the `"Search Open Food Facts for '<q>'"`
button as soon as the search box is non-empty, underneath `<LoadingSkeleton lines={3} />` and underneath the `"Food
database is loading…"` banner. When the local search result arrives (or when the food database finishes loading and
unmounts the banner / replaces the loading-time answer), the button shifts vertically mid-press and React Aria cancels
the press so the consent dialog never opens. `openSearch(page, q)` already waited for both conditions when given a
query (`5641e137` / `FIX-SEARCH-STALE`), but the typed paths did not.

## Audit of every Open Food Facts search button site in `e2e/`

- **`e2e/nutrition-off.spec.ts:68` (`[FD-9] nothing is sent as you type; …`) — updated:** Calls
  `waitForLocalFoodSearch(page)` right after `field.pressSequentially('oats', { delay: 40 })` and before asserting
  `expect(off.all()).toBe(0)` and clicking `button`. `openSearch(page, q)` uses the exact same helper so the two paths
  cannot drift apart. Typing alone (plus the local search settling) still asserts `off.all() === 0` before the press.
- **`e2e/nutrition-off.spec.ts:206-244` (`[FD-9] a search right after another Open Food Facts request waits its turn`)
  — updated:** In Playwright, `page.clock.install()` without `pauseAt` leaves the fake clock ticking in real time until
  `runFor` steps it. Waiting for `"Food database is loading"` to hide after the barcode scan could consume the 6-second
  throttle window on a slow host, while pressing immediately could race with the local results skeleton. The test now
  opens `/food/${today}/add?tab=search` via `openSearch(page)`, waits for `"Food database is loading"` to hide before
  clicking `"Scan a barcode"` (so the catalog is already `'ready'` before the 6-second throttle window starts), then
  after the scan and `box.fill('oats')` + `page.clock.runFor(1000)` calls `waitForLocalFoodSearch(page)` before
  clicking the OFF button. The throttle assertion (`"Searching again in a moment"` and `off.searches === []`) and the
  subsequent `page.clock.runFor(6000)` step remain unchanged.
- **`e2e/nutrition-off.spec.ts:128, 144, 157, 180, 199` — already covered (shared helper):** All five call
  `openSearch(page, q)` with non-empty `q`, which delegates to `waitForLocalFoodSearch(page)`.
- **`e2e/journeys/privacy-no-third-party.spec.ts:199` — updated:** Previously waited only for `Search results` list and
  not for `"Food database is loading"` to hide. Now calls `waitForLocalFoodSearch(page)` before checking the list and
  clicking `"Search Open Food Facts for 'oats'"`.
- **`e2e/security/xss-and-text.spec.ts:191` — updated:** `'Zorblat'` matches the seeded custom food and recipe even
  while the bundled food catalog is still loading, so `Search results` and its hostile strings could appear while
  `"Food database is loading"` was still visible above `offBtn`. Now calls `waitForLocalFoodSearch(page)` right after
  `searchBox.fill('Zorblat')` before clicking `offBtn`.
- **`e2e/security/privacy-and-ask-ai.spec.ts:153` — left as-is:** Only asserts the button is visible (`toBeVisible`);
  it never clicks the button (it verifies typing `'oats'` without consenting sends zero OFF traffic).
- **`e2e/nutrition-scan.spec.ts`, `e2e/journeys/barcode-scan.spec.ts`, `e2e/visual/food-states.visual.ts` — left
  as-is:** Barcode scanner consent cards, not Add Food's search-tab OFF button under local results/banner.

## Files changed

- `e2e/support/food-search.ts` (new) — shared `waitForLocalFoodSearch(page)` helper.
- `e2e/nutrition-off.spec.ts` — wired `waitForLocalFoodSearch(page)` into `openSearch`, the typed path (`:68`), and
  the throttle test (`:206`, waiting for the catalog before starting the 6-second window).
- `e2e/journeys/privacy-no-third-party.spec.ts` — wired `waitForLocalFoodSearch(page)` before the OFF button press.
- `e2e/security/xss-and-text.spec.ts` — wired `waitForLocalFoodSearch(page)` before the OFF button press.
- `docs/notes/TEST-FD9-TYPE.md` — this hand-off note.

## Deterministic check (uncommitted scratch spec, deleted after run)

Ran a temporary scratch spec `e2e/.tmp-fd9-proof.spec.ts` (not committed; removed right after running) holding
`**/data/foods-generic.*.json` with `page.route` (the pattern from `e2e/food-search-catalog-ready.spec.ts`):

```ts
// Core of temporary e2e/.tmp-fd9-proof.spec.ts (removed after run):
test('old typed path presses OFF button while the loading banner is still up', async ({ page, context }) => {
  await installOffStubs(context);
  const bundle = await holdFoodsBundle(page);
  await page.goto(`/food/${today}/add?tab=search`);
  const field = page.getByRole('searchbox', { name: 'Search foods' });
  await expect(field).toBeVisible({ timeout: 20_000 });
  await field.pressSequentially('oats', { delay: 40 });
  const button = page.getByRole('button', { name: "Search Open Food Facts for 'oats'" });
  await expect(button).toBeVisible({ timeout: 20_000 });
  await bundle.requested;
  await expect(page.getByText('Food database is loading')).toBeVisible();
  await button.click();
  await expect(page.getByRole('dialog', { name: 'Look up on Open Food Facts?' })).toBeVisible();
  await expect(page.getByText('Food database is loading')).toBeVisible();
  bundle.release();
});

test('new typed path holds the press until the food database is ready, then presses', async ({ page, context }) => {
  await installOffStubs(context);
  const bundle = await holdFoodsBundle(page);
  await page.goto(`/food/${today}/add?tab=search`);
  const field = page.getByRole('searchbox', { name: 'Search foods' });
  await expect(field).toBeVisible({ timeout: 20_000 });
  await field.pressSequentially('oats', { delay: 40 });
  const button = page.getByRole('button', { name: "Search Open Food Facts for 'oats'" });
  let pressed = false;
  const waitAndPress = waitForLocalFoodSearch(page).then(async () => {
    pressed = true;
    await button.click();
  });
  await bundle.requested;
  await expect(page.getByRole('heading', { name: "No local matches for 'oats'" })).toBeVisible({ timeout: 20_000 });
  await expect(page.getByText('Food database is loading')).toBeVisible();
  expect(pressed).toBe(false);
  await expect(page.getByRole('dialog', { name: 'Look up on Open Food Facts?' })).toHaveCount(0);
  bundle.release();
  await waitAndPress;
  expect(pressed).toBe(true);
  await expect(page.getByText('Food database is loading')).toBeHidden();
  await expect(page.getByRole('list', { name: 'Search results' })).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Look up on Open Food Facts?' })).toBeVisible();
});
```

Result on `desktop-chromium` (load `28.40`, `2 passed` in `7.2s`):

- Test 1 (`1.6s`): confirmed the old typed path presses the OFF button while `"Food database is loading"` is still up.
- Test 2 (`2.6s`): confirmed `waitForLocalFoodSearch(page)` keeps `pressed === false` and the dialog closed even after
  the loading-time `"No local matches for 'oats'"` heading appears, and only presses once `bundle.release()` lets the
  catalog finish loading and the final `"Search results"` list replaces it without the banner.

## Commands run

| Command | Load (1m) | Result |
| --- | --- | --- |
| `nice -n 10 npm run build` | 30.26 | PASS (`4321` modules; manifest `fixtures`) |
| `npx prettier --check <4 changed E2E files>` | 24.45 | PASS (all 4 files formatted) |
| `npm run typecheck` | 24.45 | PASS (all workspaces + root + e2e) |
| `LINT_BASE=92bbf9c8 npm run lint:changed` | 24.45 | PASS (4 changed files, 0 issues) |
| `playwright test e2e/.tmp-fd9-proof.spec.ts --project=desktop-chromium --workers=1` | 28.40 | PASS (`2 passed`, 7.2s; scratch file deleted) |
| `playwright test e2e/nutrition-off.spec.ts --project=desktop-chromium --workers=1` | 31.67 | PASS (`7 passed`, 27.9s) |
| `playwright test e2e/nutrition-off.spec.ts --project=iphone-webkit --workers=1` | 37.23 | PASS (`7 passed`, 32.3s) |
| `playwright test e2e/journeys/privacy-no-third-party.spec.ts --project=desktop-chromium --workers=1` | 29.17 | PASS (`2 passed`, 22.3s) |
| `playwright test e2e/journeys/privacy-no-third-party.spec.ts --project=iphone-webkit --workers=1` | 27.60 | PASS (`2 passed`, 26.9s) |
| `playwright test e2e/security/xss-and-text.spec.ts --project=desktop-chromium --workers=1` | 30.33 | PASS (`2 passed`, 18.2s) |
| `playwright test e2e/security/xss-and-text.spec.ts --project=iphone-webkit --workers=1` | 27.75 | PASS (`2 passed`, 22.8s) |

All Playwright runs used `nice -n 10 timeout 600 dbus-run-session -- ... --workers=1 --retries=0 --trace=off` with
`E2E_PORT=4964`.

## Merge fit

Checked with `git merge-tree --write-tree HEAD <ref>` after `git fetch origin`:

- `refs/coord/batch19` (`225e1b91`): **CLEAN** (no conflicts).
- `origin/Kav1n/catalog-notice` (`e8d62b96`): **CLEAN** (no conflicts).
- `origin/Kav1n/clock-parse` (`bfe62f82`): **CLEAN** (no conflicts).
- `origin/Kav1n/pal-note` (`07fa1bf5`): **CLEAN** (no conflicts).
- `origin/Kav1n/wipe-xtab` (`612e39ac`): **CLEAN** (no conflicts).

## Open issues and follow-ups

None.
