/**
 * "Start" of Today's workout does not move once it can be seen, so a tap on it is never lost (TODAY-LOST-CLICK,
 * TODAY-STILL). Each late read is forced: the reads of one table are held, Today is opened, "Start" is pressed, the
 * data is released while the button is down, then the button is released. Where the button was drawn is recorded on
 * every frame from the start of the visit.
 */
import { randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import { SETTINGS_DEFAULTS } from '@castiron/core/schema';
import { lowIntakeDiary } from './fixtures/checkin/data';
import {
  FIXTURE_OATS,
  defaultTargets,
  makeCheckIn,
  makeDiaryEntry,
  makeWaterLog,
  returningSettings,
  seedJourney,
  utcDay,
} from './support/records';
import { expect, test } from './support/test';

test.use({ serviceWorkers: 'block', timezoneId: 'UTC' });

const ROUTINE = 'Upper Bench & Pull';
const IPHONE_UA =
  'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) ' +
  'Version/18.0 Mobile/15E148 Safari/604.1';

/** The notice cards, the table whose late read delays each, and what it says when drawn. */
const NOTICES = {
  lowIntake: { held: 'derived', text: 'Checking in on your intake' },
  setup: { held: 'settings', text: 'Finish setting up targets' },
  checkInDue: { held: 'checkIns', text: 'Your weekly check-in is ready' },
  install: { held: 'settings', text: 'Add Castiron to your Home Screen' },
  kitCheck: { held: 'syncState', text: 'Recovery-kit check' },
} as const;

type Notice = keyof typeof NOTICES;

interface Scene {
  /** The table whose reads wait until the button is down. */
  readonly held: string;
  readonly targets: boolean;
  readonly food: boolean;
  readonly notice?: Notice;
  readonly width: number;
  /** Root font size, in percent. */
  readonly text: number;
}

async function seed(page: Page, scene: Scene): Promise<void> {
  const routineId = randomUUID();
  const today = utcDay(new Date());
  const { notice } = scene;
  // Only the scene's own notice may show: the others are dismissed, or their condition is left unmet.
  await page.addInitScript(
    ({ wanted, userAgent }) => {
      if (wanted !== 'setup') localStorage.setItem('castiron.targetsSetup.dismissed', '1');
      if (wanted !== 'install') {
        localStorage.setItem('castiron.install.dismissedUntil', '2099-12-31');
      } else {
        Object.defineProperty(Navigator.prototype, 'userAgent', { get: () => userAgent });
      }
    },
    { wanted: notice ?? null, userAgent: IPHONE_UA },
  );
  await seedJourney(page, {
    // With the readiness prompt on, as in the journey that lost the tap: "Start" opens a dialog.
    settings: [
      returningSettings({
        training: { ...SETTINGS_DEFAULTS.training, readinessPrompt: true },
        ...(notice === 'setup'
          ? {}
          : { profile: { ...SETTINGS_DEFAULTS.profile, equationSex: 'female' } }),
        ...(notice === 'kitCheck' ? { recoveryKitCheckedAt: Date.UTC(2026, 0, 1) } : {}),
      }),
    ],
    // Targets apply from a check-in; a weekly check-in is only ever due in adaptive mode.
    ...(scene.targets || notice === 'checkInDue'
      ? {
          targets: [defaultTargets({ mode: notice === 'checkInDue' ? 'adaptive' : 'static' })],
          checkIns: [makeCheckIn('2026-12-01', 2200)],
        }
      : {}),
    ...(notice === 'lowIntake'
      ? { diaryEntries: [...lowIntakeDiary()] }
      : scene.food
        ? { diaryEntries: [makeDiaryEntry(FIXTURE_OATS, { day: today, grams: 60 })] }
        : {}),
    waterLogs: [makeWaterLog(today, 500)],
    routines: [
      {
        id: routineId,
        name: ROUTINE,
        folder: '',
        notes: '',
        archived: false,
        exercises: [
          {
            key: randomUUID(),
            exerciseId: 'fx:Pullups',
            supersetGroup: null,
            restSec: 90,
            notes: '',
            sets: [
              {
                kind: 'working',
                reps: { min: 8, max: 8 },
                load: { value: 0, unit: 'kg' },
                rir: 2,
                durationSec: null,
                distance: null,
              },
            ],
            progression: { rule: 'none', increment: null },
          },
        ],
      },
    ],
    programs: [
      {
        id: randomUUID(),
        name: 'Upper Plan',
        templateId: null,
        routineIds: [routineId],
        schedule: { type: 'rotation' },
        startDay: '2026-12-01',
        deloadEveryWeeks: null,
        active: true,
        endedDay: null,
        schemeState: {},
      },
    ],
  });
}

/** Keeps a write transaction on `store` open until `window.__release` is called, so every read of it waits. */
async function holdReads(page: Page, store: string): Promise<() => Promise<void>> {
  await page.evaluate(
    (name) =>
      new Promise<void>((held, failed) => {
        const open = indexedDB.open('castiron');
        open.onerror = () => {
          failed(new Error(String(open.error)));
        };
        open.onsuccess = () => {
          const transaction = open.result.transaction(name, 'readwrite');
          let released = false;
          (window as unknown as { __release: () => void }).__release = () => {
            released = true;
          };
          // One request after another keeps the transaction open.
          const next = () => {
            const request = transaction.objectStore(name).count();
            request.onsuccess = () => {
              held();
              if (!released) next();
              else open.result.close();
            };
          };
          next();
        };
      }),
    store,
  );
  return () =>
    page.evaluate(() => {
      (window as unknown as { __release: () => void }).__release();
    });
}

/** Signs this device in on paper only, after start-up has decided not to sync. */
async function signIn(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((done, failed) => {
        const open = indexedDB.open('castiron');
        open.onerror = () => {
          failed(new Error(String(open.error)));
        };
        open.onsuccess = () => {
          const transaction = open.result.transaction('syncState', 'readwrite');
          transaction.objectStore('syncState').put({
            key: 'identity',
            value: {
              userId: 'u-1',
              username: 'kit',
              dekGen: 1,
              deviceName: 'Phone',
              signedIn: true,
            },
          });
          transaction.oncomplete = () => {
            open.result.close();
            done();
          };
        };
      }),
  );
}

interface Watched {
  __startAt: string[];
  __announced: string[];
}

/**
 * Records, every frame, where "Start" is laid out while it can be seen (offsets ignore the smaller drawing of a
 * pressed button), and every "Loading today…" status that enters the page where a screen reader can hear it.
 */
async function watch(page: Page): Promise<void> {
  await page.evaluate((routine) => {
    const win = window as unknown as Watched;
    win.__startAt = [];
    win.__announced = [];
    const frame = () => {
      const start = [...document.querySelectorAll('button')].find(
        (button) => button.textContent.trim() === `Start ${routine}`,
      );
      if (start && getComputedStyle(start).visibility === 'visible') {
        let x = 0;
        let y = 0;
        for (let el: HTMLElement | null = start; el; el = el.offsetParent as HTMLElement | null) {
          x += el.offsetLeft;
          y += el.offsetTop;
        }
        const at = `${String(x)},${String(y)}`;
        if (win.__startAt.at(-1) !== at) win.__startAt.push(at);
      }
      requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
    new MutationObserver((records) => {
      for (const record of records) {
        for (const node of record.addedNodes) {
          if (!(node instanceof Element)) continue;
          const selector = '[role="status"][aria-label^="Loading today"]';
          for (const status of [
            ...(node.matches(selector) ? [node] : []),
            ...node.querySelectorAll(selector),
          ]) {
            if (getComputedStyle(status).visibility === 'visible') {
              win.__announced.push(status.getAttribute('aria-label') ?? '');
            }
          }
        }
      }
    }).observe(document.body, { childList: true, subtree: true });
  }, ROUTINE);
}

const watched = (page: Page) =>
  page.evaluate(() => {
    const win = window as unknown as Watched;
    return { startAt: win.__startAt, announced: win.__announced };
  });

/** Opens Today inside the app (a reload would drop the hold). */
async function openTodayInApp(page: Page): Promise<void> {
  const bottomNav = page.getByRole('navigation', { name: 'Bottom navigation' });
  const nav = (await bottomNav.isVisible())
    ? bottomNav
    : page.getByRole('complementary', { name: 'Sidebar navigation' });
  await nav.getByRole('link', { name: 'Today', exact: true }).click();
}

/** Every card above "Start" has drawn what it read. */
async function expectAllDrawn(page: Page, scene: Scene): Promise<void> {
  const nutrition = page.getByTestId('nutrition-card');
  await expect(nutrition.getByRole('button', { name: 'Log food' })).toBeVisible();
  if (scene.targets) await expect(nutrition.getByRole('meter').first()).toBeVisible();
  await expect(page.getByTestId('water-panel')).toContainText('500 ml');
  if (scene.notice) await expect(page.getByText(NOTICES[scene.notice].text).first()).toBeVisible();
  await expect(
    page.locator('[role="status"][aria-label^="Loading"]').filter({ visible: true }),
  ).toHaveCount(0);
  await page.evaluate(
    () =>
      new Promise((done) => {
        requestAnimationFrame(() => requestAnimationFrame(done));
      }),
  );
}

async function openAbout(page: Page, scene: Scene): Promise<void> {
  // Tall enough that nothing needs scrolling: on a page scrolled to its end, a card that shrinks above is made up for
  // by the scroll, which hides the move.
  await page.setViewportSize({ width: scene.width, height: 5000 });
  await seed(page, scene);
  await page.goto('/about');
  await expect(page.getByRole('heading', { level: 1, name: /About/ })).toBeVisible();
  if (scene.notice === 'kitCheck') await signIn(page);
  await page.evaluate((size) => {
    document.documentElement.style.fontSize = `${String(size)}%`;
  }, scene.text);
}

const scenes: Scene[] = [];
const HELD = ['targets', 'derived', 'checkIns', 'settings', 'waterLogs', 'diaryEntries'];
for (const held of HELD) {
  for (const targets of [false, true]) {
    for (const food of [false, true]) {
      scenes.push({ held, targets, food, width: 390, text: 100 });
    }
  }
}
for (const held of HELD) {
  for (const [width, text] of [
    [320, 100],
    [320, 200],
    [390, 200],
  ] as const) {
    scenes.push({ held, targets: true, food: true, width, text });
  }
}
for (const notice of Object.keys(NOTICES) as Notice[]) {
  for (const [width, text] of [
    [320, 200],
    [390, 100],
  ] as const) {
    scenes.push({ held: NOTICES[notice].held, targets: false, food: false, notice, width, text });
  }
}

for (const scene of scenes) {
  const name = [
    `late ${scene.held}`,
    scene.notice ? `notice ${scene.notice}` : `targets ${scene.targets ? 'set' : 'unset'}`,
    ...(scene.notice ? [] : [scene.food ? 'food logged' : 'no food']),
    `${String(scene.width)} px`,
    `${String(scene.text)} % text`,
  ].join(', ');

  test(`a press on "Start" is not lost: ${name}`, async ({ page }) => {
    await openAbout(page, scene);
    await watch(page);
    const release = await holdReads(page, scene.held);
    await openTodayInApp(page);

    // A read that never lands must not keep "Start" hidden.
    const start = page.getByRole('button', { name: `Start ${ROUTINE}` });
    await expect(start).toBeVisible();
    await start.hover();
    await page.mouse.down();
    await release();
    await expectAllDrawn(page, scene);
    await page.mouse.up();

    await expect(page.getByRole('dialog')).toBeVisible();
    const { startAt, announced } = await watched(page);
    expect(startAt, 'places "Start" was drawn').toHaveLength(1);
    expect(announced.length, announced.join(' | ')).toBe(new Set(announced).size);
  });
}

// Nothing held: from the first frame that shows "Start" to the settled page it stays put, and no loading is said twice.
for (const notice of [undefined, ...(Object.keys(NOTICES) as Notice[])]) {
  test(`opening Today draws "Start" in its place: ${notice ?? 'no notice'}`, async ({ page }) => {
    const scene: Scene = {
      held: '',
      targets: true,
      food: true,
      width: 390,
      text: 100,
      ...(notice ? { notice } : {}),
    };
    await openAbout(page, scene);
    await watch(page);
    await openTodayInApp(page);
    await expectAllDrawn(page, scene);
    await expect(page.getByRole('button', { name: `Start ${ROUTINE}` })).toBeVisible();

    const { startAt, announced } = await watched(page);
    expect(startAt, 'places "Start" was drawn').toHaveLength(1);
    // Not "one in all": on a loaded machine a card can miss the deadline, and then says its own loading below.
    expect(announced.length, announced.join(' | ')).toBe(new Set(announced).size);
  });
}
