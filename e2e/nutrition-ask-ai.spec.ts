import { readFileSync } from 'node:fs';
import type { Locator, Page, TestInfo } from '@playwright/test';
import { askAiCalls, installAskAiMocks, setAskAiMocks } from './fixtures/nutrition/ask-ai/mocks';
import { jpegProblems } from './fixtures/nutrition/ask-ai/jpeg';
import { expectSafeNavStack, NAV_STACK_KEY, withoutNavStack } from './fixtures/nav-stack';
import {
  ANSWER,
  ANSWER_LABELLED_ENERGY,
  buildMealPhoto,
  heicFile,
  inspectImage,
  isBlue,
  isRed,
  mealFile,
  readPrompt,
  type PhotoFile,
} from './fixtures/nutrition/ask-ai/photo';
import { askAiShot } from './fixtures/nutrition/ask-ai/shots';
import { expectAxeClean } from './fixtures/nutrition/axe';
import { localDay, numbersLightSettings } from './fixtures/nutrition/records';
import { PHONE, addsPhoneRun } from './fixtures/nutrition/shots';
import { toast } from './fixtures/nutrition/toast';
import { seedRecords } from './support/seed';
import { expect, test } from './support/test';

/**
 * B5c / FD-11: Ask your AI (`/food/$day/ask-ai`). The user shares a meal photo with their own assistant and pastes the
 * answer back; Castiron reads it into estimate lines and B5a's review and save take over. The browser APIs the page
 * uses to hand the photo and prompt over (share sheet, clipboard) are mocked and recorded, and every check of what
 * leaves the page (EXIF, requests, storage) is made on those recordings.
 */

// page.route can't see requests a service worker makes; keep the worker out so the seed page is always routed. The
// offline test below turns it back on.
test.use({ serviceWorkers: 'block' });

/**
 * The visible copy of a message. Every status the page shows is also spoken through a polite live region (role
 * status, sr-only) with the same words, so a bare `getByText` finds two elements; this one leaves the live region out.
 */
function shown(page: Page, text: string, options?: { exact?: boolean }): Locator {
  return page.getByText(text, options).and(page.locator(':not([aria-live])'));
}

const today = localDay();
const ASK_AI_URL = `/food/${today}/ask-ai`;
const PROMPT = readPrompt();
const NOTICE_TITLE = 'Before you send a photo';
const ASK_AI_LINK = 'Ask AI about a meal photo';
/** Any energy figure or unit. */
const ENERGY = /kcal|kJ/i;

const heading = (page: Page) => page.locator('[data-ask-ai-heading]');
const answerBox = (page: Page) => page.getByRole('textbox', { name: "Your AI's answer" });
/** The step and review headings sit one level below the page title: h2 on iPhone (h1 title), h3 in the desktop pane (h2 title). */
const isDesktop = (page: Page): boolean => (page.viewportSize()?.width ?? 0) >= 1024;
const sectionLevel = (page: Page): 2 | 3 => (isDesktop(page) ? 3 : 2);
const reviewHeading = (page: Page, count: number) =>
  page.getByRole('heading', {
    level: sectionLevel(page),
    name: `Check the foods (${String(count)})`,
  });

/** The page title and every step heading are on their levels; nothing else in the page sits at the steps' level. */
async function expectHeadingLevels(page: Page, steps: number): Promise<void> {
  const ask = page.getByTestId('ask-ai-page');
  await expect(
    ask.getByRole('heading', { level: isDesktop(page) ? 2 : 1, name: 'Ask your AI' }),
  ).toBeVisible();
  await expect(
    ask.getByRole('heading', { level: sectionLevel(page), name: /^\d?Step \d of \d:/ }),
  ).toHaveCount(steps);
  await expect(ask.getByRole('heading', { level: sectionLevel(page) })).toHaveCount(steps);
}

/**
 * The review rows in the ARIA tree: each text box is named `Line N , AI estimate`, and the helper that supplies the
 * ", AI estimate" part is not a text node of its own, which browse mode would read after the box.
 */
async function expectEstimateChipsQuiet(page: Page, rowCount: number): Promise<void> {
  const tree = await page.locator('[data-ask-ai-review]').ariaSnapshot();
  expect(tree.match(/textbox "Line \d+\s*,\s*AI estimate"/g) ?? []).toHaveLength(rowCount);
  expect(tree).not.toMatch(/text: "?\s*,\s*AI estimate/);
  expect(tree.match(/AI estimate/g) ?? []).toHaveLength(rowCount);
}
const rows = (page: Page) => page.getByTestId('multi-add-line');

/** Loads the app and waits until the food database has finished loading (a search finds olive oil). */
async function waitForFoodDb(page: Page): Promise<void> {
  await page.goto(`/food/${today}/add`);
  const search = page.getByRole('searchbox', { name: 'Search foods' });
  await expect(search).toBeVisible({ timeout: 30_000 });
  await search.fill('olive oil');
  await expect(
    page.getByRole('list', { name: 'Search results' }).getByRole('button').first(),
  ).toBeVisible({ timeout: 60_000 });
  // WebKit aborts an in-flight idle catalog fetch when the page navigates away (KNOWN_ISSUES K24).
  await page.waitForLoadState('networkidle');
}

/** Opens Ask AI. `accept` clicks Continue on the notice; `leave` leaves it open. */
async function openAskAi(page: Page, notice: 'accept' | 'leave' = 'accept'): Promise<void> {
  await page.goto(ASK_AI_URL);
  const dialog = page.getByRole('dialog', { name: NOTICE_TITLE });
  await expect(dialog).toBeVisible({ timeout: 20_000 });
  if (notice === 'leave') return;
  await dialog.getByRole('button', { name: 'Continue' }).click();
  await expect(dialog).toBeHidden();
  await expect(heading(page)).toBeFocused();
}

/** Picks `file` through the chooser that `Choose photo` (or `Change photo`) opens. */
async function pick(page: Page, file: PhotoFile, button = 'Choose photo'): Promise<void> {
  const chooser = page.waitForEvent('filechooser');
  await page.getByRole('button', { name: button }).click();
  await (await chooser).setFiles(file);
}

async function pickMeal(page: Page, photo: Buffer, button = 'Choose photo'): Promise<void> {
  await pick(page, mealFile(photo), button);
  await expect(shown(page, 'Photo ready. Location data removed.')).toBeVisible({
    timeout: 45_000,
  });
}

/** Asserts the bytes are a JPEG or PNG the user's assistant may receive: no EXIF, upright, 2048 px long edge. */
async function expectShareable(page: Page, from: 'share' | 'write'): Promise<Buffer> {
  const image = await inspectImage(page, from);
  expect(Math.abs(image.width - 1365)).toBeLessThanOrEqual(1);
  expect(image.height).toBe(2048);
  expect(isRed(image.top), `top pixel ${image.top.join(',')}`).toBe(true);
  expect(isBlue(image.bottom), `bottom pixel ${image.bottom.join(',')}`).toBe(true);
  if (from === 'share') {
    expect(image.type).toBe('image/jpeg');
    expect([...image.bytes.subarray(0, 2)]).toEqual([0xff, 0xd8]);
    const { problems, segments } = jpegProblems(image.bytes);
    expect(problems, `segments ${segments.join(' ')}`).toEqual([]);
    test.info().annotations.push({ type: 'jpeg-segments', description: segments.join(' ') });
  } else {
    expect(image.type).toBe('image/png');
    expect([...image.bytes.subarray(0, 4)]).toEqual([0x89, 0x50, 0x4e, 0x47]);
    for (const text of ['Exif', 'CASTIRON-FIXTURE-MAKE', 'CASTIRON-FIXTURE-GPS']) {
      expect(image.bytes.includes(Buffer.from(text, 'latin1')), text).toBe(false);
    }
  }
  return image.bytes;
}

async function paste(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Paste', exact: true }).click();
}

async function findFoods(page: Page): Promise<void> {
  await page.getByRole('button', { name: 'Find foods' }).click();
}

/** Pastes the answer and waits for the five-row review. */
async function reachReview(page: Page): Promise<void> {
  await paste(page);
  await expect(reviewHeading(page, 5)).toBeFocused({ timeout: 45_000 });
  await expect(rows(page)).toHaveCount(5);
}

/** Text of the page, the answer box left out: innerText never includes a textarea's value, the ARIA tree does. */
async function pageTextWithoutAnswer(page: Page): Promise<string> {
  const inner = await page.evaluate(() => document.body.innerText);
  const aria = (await page.locator('body').ariaSnapshot()).split('\n');
  const kept: string[] = [];
  let skipIndent = -1;
  for (const line of aria) {
    const indent = line.length - line.trimStart().length;
    if (skipIndent >= 0) {
      if (indent > skipIndent) continue;
      skipIndent = -1;
    }
    if (line.includes(`textbox "Your AI's answer"`)) {
      skipIndent = indent;
      continue;
    }
    kept.push(line);
  }
  return `${inner}\n${kept.join('\n')}`;
}

async function localStorageEntries(page: Page): Promise<Record<string, string>> {
  return page.evaluate(() => {
    const entries: Record<string, string> = {};
    for (let index = 0; index < localStorage.length; index += 1) {
      const key = localStorage.key(index);
      if (key !== null) entries[key] = localStorage.getItem(key) ?? '';
    }
    return entries;
  });
}

interface StorageSnapshot {
  local: Record<string, string>;
  session: Record<string, string>;
  caches: Record<string, number>;
  idb: Record<string, number>;
}

/** localStorage, sessionStorage, Cache Storage entry counts and the record count of every IndexedDB store. */
async function snapshotStorage(page: Page): Promise<StorageSnapshot> {
  return page.evaluate(async () => {
    const dump = (storage: Storage): Record<string, string> => {
      const out: Record<string, string> = {};
      for (let index = 0; index < storage.length; index += 1) {
        const key = storage.key(index);
        if (key !== null) out[key] = storage.getItem(key) ?? '';
      }
      return out;
    };
    const cacheCounts: Record<string, number> = {};
    for (const name of await caches.keys()) {
      cacheCounts[name] = (await (await caches.open(name)).keys()).length;
    }
    const idb: Record<string, number> = {};
    for (const info of await indexedDB.databases()) {
      const name = info.name;
      if (name === undefined) continue;
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(name);
        request.onsuccess = () => {
          resolve(request.result);
        };
        request.onerror = () => {
          reject(new Error(`cannot open ${name}`));
        };
      });
      for (const store of Array.from(db.objectStoreNames)) {
        idb[`${name}/${store}`] = await new Promise<number>((resolve, reject) => {
          const request = db.transaction(store, 'readonly').objectStore(store).count();
          request.onsuccess = () => {
            resolve(request.result);
          };
          request.onerror = () => {
            reject(new Error(`cannot count ${name}/${store}`));
          };
        });
      }
      db.close();
    }
    return { local: dump(localStorage), session: dump(sessionStorage), caches: cacheCounts, idb };
  });
}

function changedKeys(
  before: Readonly<Record<string, unknown>>,
  after: Readonly<Record<string, unknown>>,
): string[] {
  return [...new Set([...Object.keys(before), ...Object.keys(after)])]
    .filter((key) => JSON.stringify(before[key]) !== JSON.stringify(after[key]))
    .sort();
}

/** The records of `stores` (`db/store`) that hold a Blob, File, ArrayBuffer or typed array anywhere inside. */
async function binaryRecords(page: Page, stores: readonly string[]): Promise<string[]> {
  return page.evaluate(async (wanted) => {
    const found: string[] = [];
    const hasBinary = (value: unknown, seen: Set<unknown>): boolean => {
      if (value instanceof Blob || value instanceof ArrayBuffer || ArrayBuffer.isView(value)) {
        return true;
      }
      if (typeof value !== 'object' || value === null || seen.has(value)) return false;
      seen.add(value);
      return Object.values(value).some((child) => hasBinary(child, seen));
    };
    for (const entry of wanted) {
      const [name, store] = entry.split('/');
      if (name === undefined || store === undefined) continue;
      const db = await new Promise<IDBDatabase>((resolve, reject) => {
        const request = indexedDB.open(name);
        request.onsuccess = () => {
          resolve(request.result);
        };
        request.onerror = () => {
          reject(new Error(`cannot open ${name}`));
        };
      });
      const records = await new Promise<unknown[]>((resolve, reject) => {
        const request = db.transaction(store, 'readonly').objectStore(store).getAll();
        request.onsuccess = () => {
          resolve(request.result);
        };
        request.onerror = () => {
          reject(new Error(`cannot read ${entry}`));
        };
      });
      db.close();
      records.forEach((record, index) => {
        if (hasBinary(record, new Set())) found.push(`${entry}[${String(index)}]`);
      });
    }
    return found;
  }, stores);
}

const SHARE_PROJECTS = ['iphone-webkit', 'desktop-chromium'];
const COPY_PROJECTS = ['desktop-chromium', 'desktop-webkit'];

function onlyIn(info: TestInfo, projects: readonly string[], reason: string): void {
  test.skip(!projects.includes(info.project.name), reason);
}

test.describe('Ask your AI: privacy notice', () => {
  test.beforeEach(() => {
    test.setTimeout(60_000);
  });

  test('[FD-11] the notice shows on the first visit; Continue closes it, focuses the title and is remembered', async ({
    page,
  }, info) => {
    await page.goto(ASK_AI_URL);
    const dialog = page.getByRole('dialog', { name: NOTICE_TITLE });
    await expect(dialog).toBeVisible({ timeout: 20_000 });
    await expect(dialog).toContainText(
      "Your photo goes to the AI app you choose, under that app's privacy terms.",
    );
    // The notice is a modal over the page: it has no main landmark or h1 of its own (shell.spec.ts does the same).
    await expectAxeClean(page, { disableRules: ['landmark-one-main', 'page-has-heading-one'] });
    await askAiShot(page, info, 'notice');

    const before = await localStorageEntries(page);
    await dialog.getByRole('button', { name: 'Continue' }).click();
    await expect(dialog).toBeHidden();
    await expect(heading(page)).toBeFocused();
    const after = await localStorageEntries(page);
    expect(changedKeys(before, after)).toEqual(['castiron.askAi.noticeSeen']);
    expect(after['castiron.askAi.noticeSeen']).toBe('true');

    await page.reload();
    await expect(heading(page)).toBeVisible({ timeout: 20_000 });
    await expect(page.getByRole('dialog', { name: NOTICE_TITLE })).toHaveCount(0);
  });

  test('[FD-11] Not now opens the Quick tab on Ask AI, saves nothing and Back does not show the notice again', async ({
    page,
  }) => {
    await page.goto(`/food/${today}/add?tab=quick`);
    const link = page.getByRole('link', { name: ASK_AI_LINK });
    await expect(link).toBeVisible({ timeout: 20_000 });
    const before = await localStorageEntries(page);
    await link.click();
    await expect(page).toHaveURL(new RegExp(`/food/${today}/ask-ai`));
    const dialog = page.getByRole('dialog', { name: NOTICE_TITLE });
    await expect(dialog).toBeVisible({ timeout: 20_000 });

    await dialog.getByRole('button', { name: 'Not now' }).click();
    await expect(page).toHaveURL(new RegExp(`/food/${today}/add\\?.*tab=quick`));
    await expect(page.getByRole('link', { name: ASK_AI_LINK })).toBeFocused();
    expect(changedKeys(before, await localStorageEntries(page))).toEqual([]);

    await page.goBack();
    await expect(page).not.toHaveURL(/ask-ai/);
    await expect(page.getByRole('dialog', { name: NOTICE_TITLE })).toHaveCount(0);
  });
});

test.describe('Ask your AI: share flow', () => {
  test.beforeEach(({ context }, info) => {
    onlyIn(info, SHARE_PROJECTS, 'the share flow is for a touch device with a file share sheet');
    test.setTimeout(120_000);
    return installAskAiMocks(context, { coarse: true, canShare: true, clipboardText: ANSWER });
  });

  test('[FD-11] copies the prompt, shares an EXIF-free upright photo and turns the pasted answer into five estimate rows', async ({
    page,
  }, info) => {
    const photo = await buildMealPhoto(page);
    await waitForFoodDb(page);
    await openAskAi(page);

    for (const [index, title] of ['Photo', 'Ask your AI', 'Paste the answer'].entries()) {
      await expect(
        page.getByRole('heading', {
          name: `Step ${String(index + 1)} of 3: ${title}`,
          exact: true,
        }),
      ).toBeVisible();
    }
    await expectHeadingLevels(page, 3);
    await pickMeal(page, photo);

    await page.getByRole('button', { name: 'Copy prompt & share photo' }).click();
    await expect.poll(async () => (await askAiCalls(page)).length).toBe(2);
    const [first, second] = await askAiCalls(page);
    expect(first).toEqual({ call: 'writeText', text: PROMPT });
    expect(second).toMatchObject({
      call: 'share',
      keys: ['files'],
      files: [{ name: 'castiron-meal.jpg', type: 'image/jpeg' }],
    });
    await expectShareable(page, 'share');
    await expect(shown(page, 'Prompt copied.')).toBeVisible();

    await reachReview(page);
    await expect(answerBox(page)).toHaveValue(ANSWER);
    await expect(page.getByRole('note')).toContainText(
      'AI photo estimates are often off by about a third.',
    );
    await expect(page.locator('[data-estimate-chip]')).toHaveCount(5);
    await expect(page.getByRole('textbox', { name: /^Line \d+\s*,\s*AI estimate$/ })).toHaveCount(
      5,
    );
    await expectEstimateChipsQuiet(page, 5);
    for (const index of [0, 1, 2, 3]) {
      const row = rows(page).nth(index);
      await expect(row.getByRole('textbox')).not.toHaveAttribute('aria-invalid', 'true');
      await expect(row.locator('p', { hasText: ' · ' })).toHaveCount(1);
    }
    await expect(rows(page).nth(4).getByRole('textbox')).toHaveValue(/Gochujang/);
    await expect(rows(page).nth(4).getByRole('textbox')).toHaveAttribute('aria-invalid', 'true');

    await expect(shown(page, 'Skipped 1 line.')).toBeVisible();
    await page.getByRole('button', { name: 'Show skipped lines' }).click();
    const skipped = page.getByRole('list', { name: 'Skipped lines' });
    await expect(skipped).toContainText('Steamed carrots');
    await expect(skipped).toContainText('No grams or ml');
    await askAiShot(page, info, 'share-review');

    await page.getByRole('button', { name: 'Add all (4)' }).click();
    await expect(toast(page, /^Added 4 foods to /)).toBeVisible();
    await expect(page).toHaveURL(new RegExp(`/food/${today}$`));
    const badges = page.locator('[data-badge="estimated"]');
    await expect(badges).toHaveCount(4, { timeout: 20_000 });

    // One Undo removes all four.
    await page
      .getByRole('region', { name: 'Notifications' })
      .getByRole('button', { name: 'Undo' })
      .click();
    await expect(badges).toHaveCount(0);
  });

  test('[FD-11] a closed share sheet adds no message; a refused share says so and announces it', async ({
    page,
  }) => {
    const photo = await buildMealPhoto(page);
    await openAskAi(page);
    await pickMeal(page, photo);
    const assertive = page.locator('[role="alert"][aria-live="assertive"]');
    const share = page.getByRole('button', { name: 'Copy prompt & share photo' });

    await setAskAiMocks(page, { shareReject: 'AbortError' });
    await share.click();
    await expect(shown(page, 'Prompt copied.')).toBeVisible();
    await expect.poll(async () => (await askAiCalls(page)).length).toBe(2);
    await expect(page.locator('[data-ask-ai-status="fail"]')).toHaveCount(0);
    await expect(assertive).toHaveText('');

    await setAskAiMocks(page, { shareReject: 'NotAllowedError' });
    await share.click();
    const failure =
      "Couldn't open the share sheet. Save the photo instead, then attach it in your AI app.";
    await expect(shown(page, failure)).toBeVisible();
    await expect(assertive).toHaveText(failure);

    await setAskAiMocks(page, { shareReject: null, writeTextReject: 'NotAllowedError' });
    await share.click();
    await expect(
      shown(page, "Couldn't copy the prompt. Try again, or copy it from See the prompt."),
    ).toBeVisible();
  });

  test('[FD-11] a blocked paste puts focus in the box with the touch hint, and Control+Enter finds foods', async ({
    page,
  }) => {
    await openAskAi(page);
    await setAskAiMocks(page, { readTextReject: 'NotAllowedError' });
    await paste(page);
    await expect(answerBox(page)).toBeFocused();
    await expect(shown(page, 'Touch and hold in the box, then tap Paste.')).toBeVisible();

    await setAskAiMocks(page, { readTextReject: null, clipboardText: '   ' });
    await paste(page);
    await expect(
      shown(page, 'Your clipboard is empty. Copy the answer in your AI app first.'),
    ).toBeVisible();
  });
});

test.describe('Ask your AI: typed answer', () => {
  test.beforeEach(({ context }) => {
    test.setTimeout(120_000);
    return installAskAiMocks(context, { coarse: true, canShare: true });
  });

  test('[FD-11] Control+Enter reads an answer typed into the box', async ({ page }) => {
    await waitForFoodDb(page);
    await openAskAi(page);
    await answerBox(page).fill(ANSWER);
    await answerBox(page).press('Control+Enter');
    await expect(reviewHeading(page, 5)).toBeFocused({ timeout: 45_000 });
  });
});

test.describe('Ask your AI: copy-photo flow', () => {
  test.beforeEach(({ context }, info) => {
    onlyIn(info, COPY_PROJECTS, 'the copy-photo flow is for a desktop pointer');
    test.setTimeout(120_000);
    return installAskAiMocks(context, { coarse: false, canShare: false, clipboardText: ANSWER });
  });

  test('[FD-11] copies a PNG photo and the prompt, saves the JPEG and links to the assistants', async ({
    page,
  }, info) => {
    const photo = await buildMealPhoto(page);
    await openAskAi(page);
    for (const [index, title] of [
      'Photo',
      'Copy the photo',
      'Copy the prompt',
      'Paste the answer',
    ].entries()) {
      await expect(
        page.getByRole('heading', {
          name: `Step ${String(index + 1)} of 4: ${title}`,
          exact: true,
        }),
      ).toBeVisible();
    }
    await expectHeadingLevels(page, 4);
    await pickMeal(page, photo);
    await askAiShot(page, info, 'copy-photo-ready');

    // One label over the three assistant links: "Paste it into a new chat:", no second "Open:".
    await expect(shown(page, 'Open:')).toHaveCount(0);
    const pasteLabel = shown(page, 'Paste it into a new chat:');
    await expect(pasteLabel).toBeVisible();
    await expect(
      pasteLabel.locator('xpath=following::a[position() <= 3]').filter({ hasText: /./ }),
    ).toHaveCount(3);

    // Share photo shows only while canShare says it can; the probe runs again for each new photo.
    await expect(page.getByRole('button', { name: 'Share photo' })).toHaveCount(0);
    await setAskAiMocks(page, { canShare: true });
    await pickMeal(page, photo, 'Change photo');
    await expect(page.getByRole('button', { name: 'Share photo' })).toBeVisible();

    await page.getByRole('button', { name: 'Copy photo' }).click();
    await expect(shown(page, 'Photo copied.')).toBeVisible();
    const writes = (await askAiCalls(page)).filter((call) => call.call === 'write');
    expect(writes).toEqual([{ call: 'write', count: 1, types: ['image/png'], promise: true }]);
    await expectShareable(page, 'write');

    await page.getByRole('button', { name: 'Copy prompt', exact: true }).click();
    await expect(shown(page, 'Prompt copied.')).toBeVisible();
    const texts = (await askAiCalls(page)).filter((call) => call.call === 'writeText');
    expect(texts).toEqual([{ call: 'writeText', text: PROMPT }]);

    const [download] = await Promise.all([
      page.waitForEvent('download'),
      page.getByRole('link', { name: 'Save photo' }).click(),
    ]);
    expect(download.suggestedFilename()).toBe('castiron-meal.jpg');
    const path = await download.path();
    const saved = readFileSync(path);
    expect([...saved.subarray(0, 2)]).toEqual([0xff, 0xd8]);
    const { problems, segments } = jpegProblems(saved);
    expect(problems, `segments ${segments.join(' ')}`).toEqual([]);
    test.info().annotations.push({ type: 'saved-jpeg-segments', description: segments.join(' ') });

    for (const [name, href] of [
      ['ChatGPT', 'https://chatgpt.com'],
      ['Claude', 'https://claude.ai'],
      ['Gemini', 'https://gemini.google.com'],
    ] as const) {
      const link = page.getByRole('link', { name: new RegExp(`^${name}`) });
      await expect(link).toHaveCount(1);
      expect(await link.getAttribute('href')).toBe(href);
      expect(await link.getAttribute('target')).toBe('_blank');
      expect(await link.getAttribute('rel')).toBe('noopener noreferrer');
    }
  });

  test('[FD-11] a blocked paste shows the desktop hint', async ({ page }) => {
    await openAskAi(page);
    await setAskAiMocks(page, { readTextReject: 'NotAllowedError' });
    await paste(page);
    await expect(answerBox(page)).toBeFocused();
    await expect(shown(page, 'Click in the box and press Ctrl+V (⌘V on a Mac).')).toBeVisible();
  });
});

test.describe('Ask your AI: photo that cannot be opened, and answer problems', () => {
  test.beforeEach(({ context }) => {
    test.setTimeout(60_000);
    return installAskAiMocks(context, { coarse: true, canShare: true });
  });

  test('[FD-11] a photo the browser cannot decode offers Choose another and Describe instead', async ({
    page,
  }) => {
    await openAskAi(page);
    await pick(page, heicFile());
    await expect(
      shown(
        page,
        "Castiron couldn't open this photo. Choose a JPEG or PNG, or describe the meal instead.",
      ),
    ).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole('button', { name: 'Choose another' })).toBeVisible();
    await page.getByRole('button', { name: 'Describe instead' }).first().click();
    await expect(page).toHaveURL(new RegExp(`/food/${today}/add\\?.*tab=quick`));
    await expect(page.getByRole('textbox', { name: 'Foods' })).toBeFocused();
  });

  test('[FD-11] an empty box, a too-long answer and an answer with no amounts each show their problem and focus the box', async ({
    page,
  }) => {
    await openAskAi(page);
    const cases: [string, string][] = [
      ['', "There's no answer to read yet. Paste your AI's answer into the box."],
      [
        'a'.repeat(10_001),
        'That answer is over 10,000 characters. Copy just the food list and paste it again.',
      ],
      [
        'Rice\nBeans\nChicken',
        'No foods with grams or ml found in this answer. Ask your AI to answer in the format from the prompt, or describe the meal instead.',
      ],
    ];
    for (const [text, message] of cases) {
      await answerBox(page).fill(text);
      await findFoods(page);
      await expect(shown(page, message)).toBeVisible();
      await expect(answerBox(page)).toBeFocused();
      await expect(answerBox(page)).toHaveAttribute('aria-invalid', 'true');
      await expect(
        page.getByRole('heading', { level: sectionLevel(page), name: /^Check the foods/ }),
      ).toHaveCount(0);
    }
    await expect(page.getByRole('button', { name: 'Describe instead' }).first()).toBeVisible();
  });
});

test.describe('Ask your AI: Numbers-light', () => {
  test('[FD-11] shows no kcal or kJ anywhere outside the answer box', async ({ page, context }) => {
    test.setTimeout(120_000);
    await installAskAiMocks(context, { coarse: true, canShare: true, clipboardText: ANSWER });
    await seedRecords(page, { settings: [numbersLightSettings()] });
    await waitForFoodDb(page);
    await openAskAi(page);
    await reachReview(page);
    await expect(page.getByRole('button', { name: 'Show skipped lines' })).toBeVisible();
    await page.getByRole('button', { name: 'Show skipped lines' }).click();
    const text = await pageTextWithoutAnswer(page);
    expect(text).not.toMatch(ENERGY);
  });

  test('[FD-11] a labelled energy note shows no energy word in the rows or the skipped list', async ({
    page,
    context,
  }) => {
    test.setTimeout(120_000);
    await installAskAiMocks(context, {
      coarse: true,
      canShare: true,
      clipboardText: ANSWER_LABELLED_ENERGY,
    });
    await seedRecords(page, { settings: [numbersLightSettings()] });
    await waitForFoodDb(page);
    await openAskAi(page);
    await paste(page);
    await expect(reviewHeading(page, 3)).toBeFocused({ timeout: 45_000 });
    await expect(rows(page)).toHaveCount(3);
    await page.getByRole('button', { name: 'Show skipped lines' }).click();
    const skipped = page.getByRole('list', { name: 'Skipped lines' });
    await expect(skipped).toContainText('Steamed carrots');
    await expect(skipped).toContainText('Soup');
    // The prompt's own words ("No calories") are on the page by design: the page is checked for units, the lists for words.
    expect(await pageTextWithoutAnswer(page)).not.toMatch(ENERGY);
    expect(await skipped.innerText()).not.toMatch(/kcal|kJ|calorie|energy|\d{2}/i);
    for (const box of await rows(page).getByRole('textbox').all()) {
      expect(await box.inputValue()).not.toMatch(/kcal|kJ|calorie|energy|\(/i);
    }
  });
});

test.describe('Ask your AI: offline, and nothing kept', () => {
  // The service worker must run so the shell and the Ask AI chunk come from the precache while offline.
  test.use({ serviceWorkers: 'allow' });

  test('[FD-11] works offline with no request and keeps only the notice key and the saved entries', async ({
    page,
    context,
    baseURL,
  }) => {
    test.setTimeout(180_000);
    await installAskAiMocks(context, { coarse: true, canShare: true, clipboardText: ANSWER });
    const photo = await buildMealPhoto(page);
    await waitForFoodDb(page);
    await page.evaluate(async () => {
      await navigator.serviceWorker.ready;
    });
    await expect
      .poll(() => page.evaluate(() => navigator.serviceWorker.controller !== null), {
        timeout: 30_000,
      })
      .toBe(true);
    await page.waitForLoadState('networkidle');
    const before = await snapshotStorage(page);

    const requests: string[] = [];
    context.on('request', (request) => {
      requests.push(request.url());
    });
    await context.setOffline(true);
    await openAskAi(page);
    await pickMeal(page, photo);
    await page.getByRole('button', { name: 'Copy prompt & share photo' }).click();
    await expect.poll(async () => (await askAiCalls(page)).length).toBe(2);
    await reachReview(page);

    const origin = new URL(baseURL ?? '').origin;
    const outside = requests.filter((url) => {
      const parsed = new URL(url);
      return !(
        parsed.origin === origin ||
        parsed.protocol === 'blob:' ||
        parsed.protocol === 'data:'
      );
    });
    expect(outside).toEqual([]);
    // The app's own update check must not fetch the service worker script while the browser is offline.
    expect(requests.filter((url) => new URL(url).pathname === '/sw.js')).toEqual([]);

    const reviewing = await snapshotStorage(page);
    expect(changedKeys(before.local, reviewing.local)).toEqual(['castiron.askAi.noticeSeen']);
    // The visit to Ask your AI is a navigation, so the tab's navigation stack (NAV-B P3) may change; it must hold
    // nothing of the meal (`fixtures/nav-stack.ts`).
    expect(
      changedKeys(withoutNavStack(before.session), withoutNavStack(reviewing.session)),
    ).toEqual([]);
    expectSafeNavStack(reviewing.session[NAV_STACK_KEY], [
      "Here's my best estimate",
      'Roasted chicken breast',
      'Gochujang',
      'Total: ~710 kcal',
    ]);
    expect(changedKeys(before.caches, reviewing.caches)).toEqual([]);
    // The app's own diagnostics ring (ARCHITECTURE §17) may take a background line while the browser is offline;
    // Ask your AI writes nothing to it (it never logs). Every other store must be untouched.
    expect(
      changedKeys(before.idb, reviewing.idb).filter((name) => !name.endsWith('/diagnostics')),
    ).toEqual([]);

    await page.getByRole('button', { name: 'Add all (4)' }).click();
    await expect(toast(page, /^Added 4 foods to /)).toBeVisible();
    const saved = await snapshotStorage(page);
    const changedStores = changedKeys(reviewing.idb, saved.idb);
    test
      .info()
      .annotations.push({ type: 'stores-changed-by-save', description: changedStores.join(', ') });
    expect(changedStores.some((name) => name.endsWith('/diaryEntries'))).toBe(true);
    expect(await binaryRecords(page, changedStores)).toEqual([]);
    expect(changedKeys(reviewing.local, saved.local)).toEqual([]);
    expect(changedKeys(reviewing.caches, saved.caches)).toEqual([]);
  });
});

for (const phone of [false, true]) {
  const size = phone ? ' at 390×844' : '';

  test.describe(`Ask your AI: states${size}`, () => {
    test.beforeEach(async ({ page, context }, info) => {
      test.skip(phone && !addsPhoneRun(info), 'iPhone WebKit already runs at 390×844');
      test.setTimeout(150_000);
      await installAskAiMocks(context, { coarse: true, canShare: true, clipboardText: ANSWER });
      if (phone) await page.setViewportSize(PHONE);
    });

    test(`[FD-11] passes axe in every state: no photo, photo ready, photo error, answer problem, review${size}`, async ({
      page,
    }, info) => {
      const photo = await buildMealPhoto(page);
      await waitForFoodDb(page);
      await openAskAi(page);

      await expectAxeClean(page);
      await askAiShot(page, info, 'no-photo');

      await pick(page, heicFile());
      await expect(page.getByRole('button', { name: 'Choose another' })).toBeVisible({
        timeout: 30_000,
      });
      await expectAxeClean(page);
      await askAiShot(page, info, 'photo-error');

      await pickMeal(page, photo, 'Choose another');
      await expectAxeClean(page);
      await askAiShot(page, info, 'photo-ready');

      await findFoods(page);
      await expect(shown(page, "There's no answer to read yet.", { exact: false })).toBeVisible();
      await expectAxeClean(page);
      await askAiShot(page, info, 'answer-problem');

      await reachReview(page);
      await page.getByRole('button', { name: 'Show skipped lines' }).click();
      await expectAxeClean(page);
      await askAiShot(page, info, 'review');
    });

    test(`[FD-11] passes axe in the review in Numbers-light mode${size}`, async ({
      page,
    }, info) => {
      await seedRecords(page, { settings: [numbersLightSettings()] });
      await waitForFoodDb(page);
      await openAskAi(page);
      await reachReview(page);
      await expectAxeClean(page);
      await askAiShot(page, info, 'review-numbers-light');
    });
  });
}
