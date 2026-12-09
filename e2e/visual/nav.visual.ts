import { existsSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import type { Locator, Page, TestInfo } from '@playwright/test';
import { expect, test } from '../support/test';
import { settle, startSession } from './support/capture';
import { BENCH, IDS, TODAY, YESTERDAY } from './support/profile';

/**
 * NAV-1 (`docs/qa/NAV-1.md`): the navigation review's map and tap counter. Run one project per command (more than one
 * project or file is a heavy run, AGENTS.md "Server CPU rules"):
 *   nice -n 10 timeout 1800 npx playwright test -c e2e/visual/playwright.visual.config.ts e2e/visual/nav.visual.ts \
 *     --project=desktop-chromium --workers=1
 *
 * - `@nav map` visits every top-level page and sub-page and writes `.shots/NAV-1/map-<project>.json`: the h1, the
 *   back link (text, accessible name, target), which global navigation is visible, the landmarks, the heading outline
 *   and the visible actions in the main region.
 * - `@nav jobs` runs each common job from a cold start with a tap counter. Before every tap it outlines and numbers
 *   the element it is about to tap and saves a picture (`.shots/NAV-1/<job>/<project>-NN.png`); it writes
 *   `.shots/NAV-1/flows/<job>-<project>.json` (taps, typing steps, start page, the steps). Typing is a step, not a tap.
 * - The last test rebuilds `.shots/NAV-1/index.html`, the contact sheet with the tap table, from whatever JSON is on
 *   disk, so a one-project run refreshes its own column and keeps the other.
 *
 * It never writes into `.shots/Q3` (the Q3-0 capture's folder) and asserts only what it needs to reach each step.
 */

const ROOT = join(process.cwd(), '.shots', 'NAV-1');
const DAY = `/food/${TODAY}`;

type Project = 'iphone-webkit' | 'desktop-chromium';

function project(info: TestInfo): Project {
  return info.project.name === 'iphone-webkit' ? 'iphone-webkit' : 'desktop-chromium';
}

function isPhone(info: TestInfo): boolean {
  return project(info) === 'iphone-webkit';
}

/* ------------------------------------------------------------------------------------------------------------ */
/* Tap counter with numbered outlines                                                                            */
/* ------------------------------------------------------------------------------------------------------------ */

interface JobRecord {
  readonly job: string;
  readonly group: string;
  readonly title: string;
  readonly project: Project;
  readonly start: string;
  readonly taps: number;
  readonly typing: number;
  readonly steps: readonly string[];
  readonly pictures: readonly string[];
  readonly end: string;
  readonly note: string;
}

interface Counter {
  readonly tap: (target: Locator, step: string) => Promise<void>;
  readonly type: (target: Locator, text: string, step: string) => Promise<void>;
  readonly press: (key: string, step: string) => Promise<void>;
  /** Counts and pictures a tap without making it (the tap would open a system picker or download a file). */
  readonly point: (target: Locator, step: string) => Promise<void>;
  /** Records that the job's goal is visible without a tap, and whether it needs a scroll first. */
  readonly see: (target: Locator, step: string) => Promise<void>;
  readonly done: (end: string, note?: string) => Promise<JobRecord>;
}

const OVERLAY_ID = 'nav1-tap-overlay';

async function drawOverlay(page: Page, target: Locator, n: number, label: string): Promise<void> {
  try {
    await target.scrollIntoViewIfNeeded();
  } catch {
    // The page can re-render the element right after a route change; the locator re-resolves on retry.
    await page.waitForTimeout(500);
    await target.scrollIntoViewIfNeeded();
  }
  const box = await target.boundingBox();
  if (box === null) return;
  await page.evaluate(
    ({ id, box: b, n: num, label: text }) => {
      document.getElementById(id)?.remove();
      const root = document.createElement('div');
      root.id = id;
      root.setAttribute('aria-hidden', 'true');
      root.style.cssText = 'position:fixed;inset:0;pointer-events:none;z-index:2147483647;';
      const ring = document.createElement('div');
      ring.style.cssText = [
        `position:fixed;left:${b.x - 4}px;top:${b.y - 4}px;width:${b.width + 8}px;height:${b.height + 8}px;`,
        'border:3px solid #ff2d55;border-radius:10px;box-shadow:0 0 0 3px rgba(255,255,255,.9);',
      ].join('');
      const badge = document.createElement('div');
      const top = b.y > 34 ? b.y - 30 : b.y + b.height + 6;
      const left = Math.min(Math.max(b.x - 6, 4), window.innerWidth - 220);
      badge.style.cssText = [
        `position:fixed;left:${left}px;top:${top}px;max-width:260px;background:#ff2d55;color:#fff;`,
        'font:700 14px/1.2 system-ui,sans-serif;padding:4px 8px;border-radius:999px;',
        'white-space:nowrap;overflow:hidden;text-overflow:ellipsis;',
      ].join('');
      badge.textContent = `${num}. ${text}`;
      root.append(ring, badge);
      document.body.append(root);
    },
    { id: OVERLAY_ID, box, n, label },
  );
}

/** True when the target's centre is on screen and not covered (by the tab bar, a floating bar…), i.e. tappable
 * without scrolling first. */
async function onScreen(target: Locator): Promise<boolean> {
  return target.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const x = r.left + r.width / 2;
    const y = r.top + r.height / 2;
    if (y < 0 || y > window.innerHeight || x < 0 || x > window.innerWidth) return false;
    const hit = document.elementFromPoint(x, y);
    return hit !== null && (hit === el || el.contains(hit));
  });
}

async function clearOverlay(page: Page): Promise<void> {
  await page.evaluate((id) => document.getElementById(id)?.remove(), OVERLAY_ID);
}

/** A short wait for the page to draw after a tap, lighter than `settle` (which needs an h1 and a quiet page). */
async function quiet(page: Page): Promise<void> {
  await page.waitForLoadState('load');
  await page.waitForTimeout(350);
}

function counter(
  page: Page,
  info: TestInfo,
  meta: { job: string; group: string; title: string; start: string },
): Counter {
  const proj = project(info);
  const dir = join(ROOT, meta.job);
  mkdirSync(dir, { recursive: true });
  let taps = 0;
  let typing = 0;
  let shot = 0;
  const steps: string[] = [];
  const pictures: string[] = [];
  const picture = async (): Promise<void> => {
    shot += 1;
    const name = `${proj}-${String(shot).padStart(2, '0')}.png`;
    await page.screenshot({ path: join(dir, name), animations: 'disabled', caret: 'initial' });
    pictures.push(`${meta.job}/${name}`);
  };
  return {
    tap: async (target, step) => {
      await expect(target).toBeVisible({ timeout: 30_000 });
      taps += 1;
      const scroll = (await onScreen(target)) ? '' : ' [scroll first]';
      steps.push(`tap ${taps}: ${step}${scroll}`);
      await drawOverlay(page, target, taps, step);
      await picture();
      await clearOverlay(page);
      await target.click();
      await quiet(page);
    },
    type: async (target, text, step) => {
      await expect(target).toBeVisible({ timeout: 30_000 });
      typing += 1;
      steps.push(`type: ${step}`);
      await target.fill(text);
    },
    point: async (target, step) => {
      await expect(target).toBeVisible({ timeout: 30_000 });
      taps += 1;
      const scroll = (await onScreen(target)) ? '' : ' [scroll first]';
      steps.push(`tap ${taps} (not made): ${step}${scroll}`);
      await drawOverlay(page, target, taps, step);
      await picture();
      await clearOverlay(page);
    },
    see: async (target, step) => {
      await expect(target).toBeVisible({ timeout: 30_000 });
      const scroll = (await onScreen(target)) ? '' : ' [scroll first]';
      steps.push(`see: ${step}${scroll}`);
    },
    press: async (key, step) => {
      typing += 1;
      steps.push(`key: ${step}`);
      await page.keyboard.press(key);
      await quiet(page);
    },
    done: async (end, note = '') => {
      await quiet(page);
      await picture();
      const record: JobRecord = {
        ...meta,
        project: proj,
        taps,
        typing,
        steps,
        pictures,
        end,
        note,
      };
      mkdirSync(join(ROOT, 'flows'), { recursive: true });
      writeFileSync(
        join(ROOT, 'flows', `${meta.job}-${proj}.json`),
        `${JSON.stringify(record, null, 2)}\n`,
      );
      return record;
    },
  };
}

/* ------------------------------------------------------------------------------------------------------------ */
/* Shared helpers                                                                                                */
/* ------------------------------------------------------------------------------------------------------------ */

type ProfileName = 'seeded' | 'active';

async function open(page: Page, path: string, profile: ProfileName = 'seeded'): Promise<void> {
  await startSession(page, { profile, theme: 'light' });
  await page.goto(path);
  await settle(page);
}

/** The global navigation item for a top-level page: the phone tab bar or the desktop sidebar. */
function navItem(page: Page, name: string): Locator {
  return page
    .getByRole('navigation', { name: /navigation|Tabs|Primary|Secondary/i })
    .getByRole('link', { name, exact: true })
    .filter({ visible: true })
    .first();
}

function quickAction(page: Page, name: string): Locator {
  return page
    .getByRole('group', { name: 'Quick actions' })
    .getByRole('button', { name, exact: true });
}

function main(page: Page): Locator {
  return page.getByRole('main');
}

/** Opens a page that sits under More on the phone and in the sidebar on the desktop. */
async function viaMore(
  c: Counter,
  page: Page,
  info: TestInfo,
  name: string,
  phoneName: string = name,
): Promise<void> {
  if (isPhone(info)) {
    await c.tap(navItem(page, 'More'), 'More (tab bar)');
    await c.tap(
      main(page).getByRole('link', { name: phoneName, exact: false }).first(),
      `${phoneName} (More)`,
    );
  } else {
    await c.tap(navItem(page, name), `${name} (sidebar)`);
  }
}

/* ------------------------------------------------------------------------------------------------------------ */
/* @nav map                                                                                                      */
/* ------------------------------------------------------------------------------------------------------------ */

interface RouteSpec {
  readonly path: string;
  readonly label: string;
  readonly profile?: ProfileName;
}

const ROUTES: readonly RouteSpec[] = [
  { path: '/today', label: 'Today' },
  { path: '/more', label: 'More' },
  { path: DAY, label: 'Food diary (today)' },
  { path: `/food/${YESTERDAY}`, label: 'Food diary (yesterday)' },
  { path: `${DAY}/add`, label: 'Add Food' },
  { path: `${DAY}/scan`, label: 'Scanner' },
  { path: `${DAY}/ask-ai`, label: 'Ask AI' },
  { path: '/food/library/foods', label: 'Food library: foods' },
  { path: `/food/library/foods/${IDS.customFood}`, label: 'Food library: a food' },
  { path: '/food/library/recipes', label: 'Food library: recipes' },
  { path: `/food/library/recipes/${IDS.recipe}`, label: 'Food library: a recipe' },
  { path: '/food/library/meals', label: 'Food library: meals' },
  { path: `/food/library/meals/${IDS.meal}`, label: 'Food library: a meal' },
  { path: '/train', label: 'Train hub' },
  {
    path: `/train/workout/${IDS.activeWorkout}`,
    label: 'Workout logger (active)',
    profile: 'active',
  },
  { path: `/train/workout/${IDS.lastWorkout}`, label: 'A past workout' },
  { path: '/train/history', label: 'Workout history' },
  { path: '/train/exercises', label: 'Exercise library' },
  { path: `/train/exercises/${BENCH}`, label: 'An exercise' },
  { path: '/train/routines', label: 'Routines' },
  { path: `/train/routines/${IDS.routines[0]}`, label: 'A routine' },
  { path: '/train/programs', label: 'Programs' },
  { path: `/train/programs/${IDS.program}`, label: 'A program' },
  { path: '/progress', label: 'Progress' },
  { path: '/progress/strength', label: 'Progress: strength' },
  { path: `/progress/exercise/${BENCH}`, label: 'Progress: an exercise' },
  { path: '/progress/volume', label: 'Progress: volume' },
  { path: '/progress/nutrition', label: 'Progress: nutrition' },
  { path: '/body', label: 'Body' },
  { path: '/body/photos', label: 'Progress photos' },
  { path: '/targets', label: 'Targets' },
  { path: '/check-in', label: 'Weekly check-in' },
  { path: '/settings', label: 'Settings' },
  { path: '/settings/general', label: 'Settings: a section' },
  { path: '/account', label: 'Account' },
  { path: '/account/signin', label: 'Account: sign in' },
  { path: '/data', label: 'Data' },
  { path: '/about', label: 'About' },
  { path: '/about/licenses', label: 'Licenses' },
  { path: '/diagnostics', label: 'Diagnostics' },
];

interface Snapshot {
  readonly url: string;
  readonly h1: string[];
  readonly back: { text: string; name: string; href: string | null; place: string }[];
  readonly tabBar: boolean;
  readonly sidebar: boolean;
  readonly floating: string[];
  readonly landmarks: string[];
  readonly headings: string[];
  readonly actions: string[];
  readonly height: number;
}

/** Runs in the page: reads the navigation facts of the current screen. */
function readScreen(): Snapshot {
  const visible = (el: Element): boolean => {
    const r = el.getBoundingClientRect();
    const s = getComputedStyle(el);
    return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none';
  };
  const name = (el: Element): string =>
    (
      el.getAttribute('aria-label') ??
      (el.getAttribute('aria-labelledby') !== null
        ? document.getElementById(el.getAttribute('aria-labelledby') ?? '')?.textContent
        : null) ??
      el.textContent
    )
      .replace(/\s+/g, ' ')
      .trim();
  const mainEl = document.querySelector('main');
  const h1s = [...document.querySelectorAll('h1')].filter(visible);
  const firstH1 = h1s[0] ?? null;
  const back: Snapshot['back'] = [];
  for (const el of document.querySelectorAll('main a, main button, header a, header button')) {
    if (!visible(el)) continue;
    const text = el.textContent.replace(/\s+/g, ' ').trim();
    const n = name(el);
    const before =
      firstH1 !== null &&
      (el.compareDocumentPosition(firstH1) & Node.DOCUMENT_POSITION_FOLLOWING) !== 0 &&
      el.closest('nav[aria-label$="navigation"]') === null;
    // Only header back links or chevron links count: no radios, tabs, toggles or list rows ("Back squat").
    const role = el.getAttribute('role') ?? '';
    if (role === 'radio' || role === 'tab' || el.hasAttribute('aria-pressed')) continue;
    const inHeader = el.closest('header') !== null;
    if (!inHeader && el.closest('li, [role="radiogroup"], [role="tablist"]') !== null) continue;
    const backWords = /^(‹|←|<)?\s*back(\s+to\b.*)?$/i.test(n) || /^(‹|←|<)\s*\S/.test(text);
    const chevron =
      el.tagName === 'A' &&
      (inHeader || before) &&
      el.querySelector('svg path[d^="m15 18"], svg.lucide-chevron-left, svg.lucide-arrow-left') !==
        null;
    if (backWords || chevron) {
      back.push({
        text,
        name: n,
        href: el.getAttribute('href'),
        place: before ? 'before h1' : 'after h1',
      });
    }
  }
  const navs = [...document.querySelectorAll('nav')].filter(visible).map((n) => name(n));
  const landmarks = [
    ...document.querySelectorAll(
      [
        'header, main, nav, aside, footer, [role="banner"], [role="main"], [role="navigation"]',
        '[role="complementary"], [role="contentinfo"], [role="region"][aria-label], section[aria-label]',
        'form[aria-label]',
      ].join(', '),
    ),
  ]
    .filter(visible)
    .map((el) => {
      const label = el.getAttribute('aria-label') ?? '';
      const role = el.getAttribute('role');
      return `${el.tagName.toLowerCase()}${role !== null ? `[role=${role}]` : ''}${label ? ` "${label}"` : ''}`;
    });
  const headings = [...document.querySelectorAll('h1, h2, h3')]
    .filter(visible)
    .slice(0, 40)
    .map((h) => `${h.tagName.toLowerCase()} ${h.textContent.replace(/\s+/g, ' ').trim()}`);
  const actions = [
    ...(mainEl?.querySelectorAll('a, button, [role="tab"], input[type="search"]') ?? []),
  ]
    .filter(visible)
    .slice(0, 60)
    .map(
      (el) => `${el.getAttribute('role') ?? el.tagName.toLowerCase()}: ${name(el).slice(0, 70)}`,
    );
  const floating = [...document.querySelectorAll('aside')]
    .filter((el) => visible(el) && !/sidebar/i.test(name(el)))
    .map((el) => `${name(el).slice(0, 40)} | ${el.textContent.replace(/\s+/g, ' ').slice(0, 80)}`);
  return {
    url: location.pathname,
    h1: h1s.map((h) => h.textContent.replace(/\s+/g, ' ').trim()),
    back,
    tabBar: navs.includes('Bottom navigation'),
    sidebar: navs.includes('Primary navigation'),
    floating,
    landmarks,
    headings,
    actions,
    height: document.documentElement.scrollHeight,
  };
}

async function mapRoutes(
  page: Page,
  info: TestInfo,
  profile: ProfileName,
  file: string,
): Promise<void> {
  const out: Record<string, Snapshot & { label: string; error: string | null }> = {};
  await startSession(page, { profile, theme: 'light' });
  for (const route of ROUTES.filter((r) => (r.profile ?? 'seeded') === profile)) {
    await page.goto(route.path);
    let error: string | null = null;
    try {
      await settle(page);
    } catch (e) {
      error = String(e).slice(0, 200);
      await quiet(page);
    }
    out[route.path] = { label: route.label, ...(await page.evaluate(readScreen)), error };
    mkdirSync(join(ROOT, 'map'), { recursive: true });
    const slug = route.path.replace(/^\//, '').replace(/[^\w-]+/g, '_') || 'root';
    await page.screenshot({
      path: join(ROOT, 'map', `${project(info)}-${slug}.png`),
      animations: 'disabled',
      caret: 'initial',
    });
  }
  mkdirSync(ROOT, { recursive: true });
  writeFileSync(join(ROOT, `${file}-${project(info)}.json`), `${JSON.stringify(out, null, 2)}\n`);
}

test.describe('@nav map', () => {
  test('every page: back link, global navigation, landmarks, actions', async ({ page }, info) => {
    test.setTimeout(isPhone(info) ? 900_000 : 600_000);
    await mapRoutes(page, info, 'seeded', 'map');
  });

  test('the active workout logger', async ({ page }, info) => {
    await mapRoutes(page, info, 'active', 'map-active');
  });
});

/* ------------------------------------------------------------------------------------------------------------ */
/* @nav jobs                                                                                                     */
/* ------------------------------------------------------------------------------------------------------------ */

interface Job {
  readonly job: string;
  readonly group: string;
  readonly title: string;
  readonly start: string;
  readonly profile?: ProfileName;
  readonly run: (c: Counter, page: Page, info: TestInfo) => Promise<{ end: string; note?: string }>;
}

function notifications(page: Page): Locator {
  return page.getByRole('region', { name: 'Notifications' });
}

async function added(page: Page): Promise<void> {
  await expect(
    notifications(page)
      .getByText(/^Added /)
      .first(),
  ).toBeVisible({ timeout: 15_000 });
}

async function inLogger(page: Page): Promise<void> {
  await expect(page).toHaveURL(/\/train\/workout\/[\w-]+$/, { timeout: 20_000 });
  await expect(page.getByRole('button', { name: 'Finish', exact: true })).toBeVisible({
    timeout: 20_000,
  });
}

/** A start can open a confirmation sheet (readiness, replace the active workout); tap through it when it does. */
async function confirmStart(c: Counter, page: Page): Promise<void> {
  const dialog = page.getByRole('dialog');
  const appeared = await dialog
    .first()
    .waitFor({ state: 'visible', timeout: 2_500 })
    .then(() => true)
    .catch(() => false);
  if (!appeared) return;
  const go = dialog
    .getByRole('button', { name: /^(Start|Start workout|Start now|Continue)\b/ })
    .first();
  if (await go.isVisible().catch(() => false)) await c.tap(go, 'Start (confirmation sheet)');
}

/** The floating active-workout bar's way back into the logger. */
function workoutBar(page: Page): Locator {
  return page
    .getByRole('complementary', { name: /Active session/i })
    .getByRole('link')
    .or(
      page
        .getByRole('complementary', { name: /Active session/i })
        .getByRole('button', { name: /Upper A|Resume|Open/ }),
    )
    .first();
}

function setCheck(page: Page): Locator {
  return page.getByRole('checkbox', { name: /^Complete Set 1, Barbell Bent-Over Row/ }).first();
}

async function setLogged(page: Page): Promise<void> {
  await expect(
    page.getByRole('checkbox', { name: /^Mark Set 1 incomplete, Barbell Bent-Over Row/ }).first(),
  ).toBeChecked({ timeout: 10_000 });
}

async function foodTab(c: Counter, page: Page): Promise<void> {
  await c.tap(navItem(page, 'Food'), 'Food (tab bar / sidebar)');
}

/** Taps a tab in Add Food only when it is not already the open tab (no free taps, no extra taps). */
async function ensureTab(
  c: Counter,
  page: Page,
  name: string | RegExp,
  step: string,
): Promise<void> {
  const tab = page.getByRole('tab', { name }).first();
  await expect(tab).toBeVisible({ timeout: 15_000 });
  if ((await tab.getAttribute('aria-selected')) !== 'true') await c.tap(tab, step);
}

/** From the diary to Add Food: the phone header's + Add (NAV-A P1), else the first meal's add button. */
async function diaryAdd(c: Counter, page: Page): Promise<void> {
  const header = main(page)
    .locator('header')
    .getByRole('button', { name: 'Add food', exact: true })
    .filter({ visible: true });
  if (await header.isVisible().catch(() => false)) {
    await c.tap(header, '+ Add (diary header)');
    return;
  }
  const add = main(page)
    .getByRole('link', { name: /^Add food to / })
    .or(main(page).getByRole('button', { name: /^Add food to / }))
    .filter({ visible: true })
    .first();
  await c.tap(add, '+ on the first meal (diary)');
}

async function searchAndLog(c: Counter, page: Page): Promise<void> {
  await c.type(
    page.getByRole('searchbox', { name: 'Search foods' }),
    'chicken breast',
    'chicken breast',
  );
  const log = page
    .getByRole('list', { name: 'Search results' })
    .getByRole('button', { name: /^Log .+ to / })
    .first();
  await expect(log).toBeVisible({ timeout: 30_000 });
  await c.tap(log, '+ on the first result');
  await added(page);
}

const JOBS: readonly Job[] = [
  // --- Log a set ---------------------------------------------------------------------------------------------
  {
    job: 'set-active-from-today',
    group: 'Log a set',
    title: 'Log a set, workout running, from Today',
    start: '/today',
    profile: 'active',
    run: async (c, page) => {
      await c.tap(workoutBar(page), 'the active-workout bar');
      await inLogger(page);
      await c.tap(setCheck(page), 'the set check (Set 1)');
      await setLogged(page);
      return { end: 'set 1 checked' };
    },
  },
  {
    job: 'set-active-from-food',
    group: 'Log a set',
    title: 'Log a set, workout running, from the food diary',
    start: DAY,
    profile: 'active',
    run: async (c, page) => {
      await c.tap(workoutBar(page), 'the active-workout bar');
      await inLogger(page);
      await c.tap(setCheck(page), 'the set check (Set 1)');
      await setLogged(page);
      return { end: 'set 1 checked' };
    },
  },
  {
    job: 'set-no-workout',
    group: 'Log a set',
    title: 'Log a set with no workout: start empty, add an exercise, log the set',
    start: '/today',
    run: async (c, page) => {
      await c.tap(navItem(page, 'Train'), 'Train (tab bar / sidebar)');
      await c.tap(
        main(page).getByRole('button', { name: 'Start empty workout' }).first(),
        'Start empty workout',
      );
      await confirmStart(c, page);
      await inLogger(page);
      await c.tap(
        main(page).getByRole('button', { name: 'Add exercise' }).filter({ visible: true }).first(),
        'Add exercise',
      );
      await c.type(
        page
          .getByRole('searchbox', { name: 'Search exercises' })
          .or(page.getByRole('textbox', { name: 'Search exercises' }))
          .first(),
        'bench press',
        'bench press',
      );
      const pick = page
        .getByRole('list', { name: 'Exercises to pick' })
        .getByRole('button')
        .first();
      await c.tap(pick, 'the first exercise');
      const addBtn = page
        .getByRole('dialog')
        .getByRole('button', { name: /^Add( \d+| exercise| \(\d+\))?/ })
        .first();
      if (await addBtn.isVisible().catch(() => false)) await c.tap(addBtn, 'Add (picker)');
      await expect(page.getByRole('dialog')).toHaveCount(0, { timeout: 10_000 });
      const check = main(page)
        .getByRole('checkbox', { name: /^Complete Set 1/ })
        .first();
      await c.tap(check, 'the set check (Set 1)');
      await expect(
        main(page)
          .getByRole('checkbox', { name: /^Mark Set 1 incomplete/ })
          .first(),
      ).toBeChecked({ timeout: 10_000 });
      return {
        end: 'set 1 checked',
        note: 'weight and reps come prefilled from the last session; changing them adds taps and typing',
      };
    },
  },
  // --- Log food ----------------------------------------------------------------------------------------------
  {
    job: 'food-search-from-today',
    group: 'Log food',
    title: 'Log food from search, from Today',
    start: '/today',
    run: async (c, page) => {
      await c.tap(quickAction(page, 'Log food'), 'Log food (quick action)');
      await ensureTab(c, page, 'Search', 'the Search tab');
      await searchAndLog(c, page);
      return { end: 'Added toast' };
    },
  },
  {
    job: 'food-search-from-food',
    group: 'Log food',
    title: 'Log food from search, from the food diary',
    start: DAY,
    run: async (c, page) => {
      await diaryAdd(c, page);
      // NAV-A P1: Add Food has the search box at the top of every tab (Q3F-2), so typing needs no tab tap.
      const box = page.getByRole('searchbox', { name: 'Search foods' });
      if (!(await box.isVisible().catch(() => false))) {
        await ensureTab(c, page, 'Search', 'the Search tab');
      }
      await searchAndLog(c, page);
      return { end: 'Added toast' };
    },
  },
  {
    job: 'food-recent-from-today',
    group: 'Log food',
    title: 'Log a recent food, from Today',
    start: '/today',
    run: async (c, page) => {
      await c.tap(quickAction(page, 'Log food'), 'Log food (quick action)');
      await c.tap(
        page.getByRole('button', { name: /^Log .+ to / }).first(),
        '+ on the first recent food',
      );
      await added(page);
      return { end: 'Added toast' };
    },
  },
  {
    job: 'food-recent-from-food',
    group: 'Log food',
    title: 'Log a recent food, from the food diary',
    start: DAY,
    run: async (c, page) => {
      await diaryAdd(c, page);
      await ensureTab(c, page, 'Recent', 'the Recent tab');
      // On desktop the diary stays beside the Add Food panel; skip an empty meal's "Log food to <meal>" button.
      await c.tap(
        page.getByRole('button', { name: /^Log (?!food to ).+ to / }).first(),
        '+ on the first recent food',
      );
      await added(page);
      return { end: 'Added toast' };
    },
  },
  {
    job: 'food-scan-from-today',
    group: 'Log food',
    title: 'Scan a barcode, from Today, up to the open scanner',
    start: '/today',
    run: async (c, page, info) => {
      const direct = quickAction(page, 'Scan barcode');
      if (await direct.isVisible().catch(() => false)) {
        await c.tap(direct, 'Scan barcode (quick action)');
      } else {
        await c.tap(quickAction(page, 'Log food'), 'Log food (quick action)');
        await ensureTab(c, page, 'Search', 'the Search tab');
        await c.tap(page.getByRole('button', { name: 'Scan a barcode' }).first(), 'Scan');
      }
      await expect(page).toHaveURL(/\/scan/, { timeout: 15_000 });
      return {
        end: 'scanner open',
        note: isPhone(info) ? '' : 'desktop shows a Scan barcode quick action',
      };
    },
  },
  {
    job: 'food-scan-from-food',
    group: 'Log food',
    title: 'Scan a barcode, from the food diary, up to the open scanner',
    start: DAY,
    run: async (c, page) => {
      const direct = main(page)
        .locator('header')
        .getByRole('button', { name: 'Scan', exact: true })
        .filter({ visible: true });
      if (await direct.isVisible().catch(() => false)) {
        await c.tap(direct, 'Scan (diary header)');
      } else {
        await diaryAdd(c, page);
        await ensureTab(c, page, 'Search', 'the Search tab');
        await c.tap(page.getByRole('button', { name: 'Scan a barcode' }).first(), 'Scan');
      }
      await expect(page).toHaveURL(/\/scan/, { timeout: 15_000 });
      return { end: 'scanner open' };
    },
  },
  {
    job: 'food-quick-add-from-today',
    group: 'Log food',
    title: 'Quick add calories, from Today',
    start: '/today',
    run: async (c, page) => {
      await c.tap(quickAction(page, 'Quick add'), 'Quick add (quick action)');
      const form = page.getByRole('form', { name: 'Quick add' });
      await c.type(form.getByRole('textbox', { name: /^Calories/ }), '350', 'energy 350 kcal');
      await c.tap(form.getByRole('button', { name: /^Add to / }), 'Add');
      await added(page);
      return { end: 'Added toast' };
    },
  },
  {
    job: 'food-quick-add-from-food',
    group: 'Log food',
    title: 'Quick add calories, from the food diary',
    start: DAY,
    run: async (c, page) => {
      const direct = main(page)
        .getByRole('button', { name: /^Quick( add)?$/i })
        .or(main(page).getByRole('link', { name: /^Quick( add)?$/i }))
        .filter({ visible: true })
        .first();
      if (await direct.isVisible().catch(() => false)) {
        await c.tap(direct, 'Quick add (diary)');
      } else {
        await diaryAdd(c, page);
        await ensureTab(c, page, /^Quick/, 'the Quick tab');
      }
      const form = page.getByRole('form', { name: 'Quick add' });
      await c.type(form.getByRole('textbox', { name: /^Calories/ }), '350', 'energy 350 kcal');
      await c.tap(form.getByRole('button', { name: /^Add to / }), 'Add');
      await added(page);
      return { end: 'Added toast' };
    },
  },
  {
    job: 'food-ask-ai-from-today',
    group: 'Log food',
    title: 'Ask AI about a meal photo, from Today, up to the open Ask AI page',
    start: '/today',
    run: async (c, page) => {
      await c.tap(quickAction(page, 'Quick add'), 'Quick add (quick action)');
      await c.tap(page.getByRole('link', { name: 'Ask AI about a meal photo' }).first(), 'Ask AI');
      await expect(page).toHaveURL(/\/ask-ai/, { timeout: 15_000 });
      return {
        end: 'Ask AI open',
        note: 'Ask AI sits in the Quick tab; Log food opens Recent, so Quick add is the shorter way',
      };
    },
  },
  {
    job: 'food-ask-ai-from-food',
    group: 'Log food',
    title: 'Ask AI about a meal photo, from the food diary, up to the open Ask AI page',
    start: DAY,
    run: async (c, page) => {
      const quick = main(page)
        .locator('header')
        .getByRole('button', { name: 'Quick add', exact: true })
        .filter({ visible: true });
      if (await quick.isVisible().catch(() => false)) {
        await c.tap(quick, 'Quick add (diary header)');
      } else {
        await diaryAdd(c, page);
        await ensureTab(c, page, /^Quick/, 'the Quick tab');
      }
      await c.tap(page.getByRole('link', { name: 'Ask AI about a meal photo' }).first(), 'Ask AI');
      await expect(page).toHaveURL(/\/ask-ai/, { timeout: 15_000 });
      return { end: 'Ask AI open' };
    },
  },
  // --- Start a workout ---------------------------------------------------------------------------------------
  {
    job: 'start-empty-from-today',
    group: 'Start a workout',
    title: 'Start an empty workout, from Today',
    start: '/today',
    run: async (c, page) => {
      await c.tap(navItem(page, 'Train'), 'Train (tab bar / sidebar)');
      await c.tap(
        main(page).getByRole('button', { name: 'Start empty workout' }).first(),
        'Start empty workout',
      );
      await confirmStart(c, page);
      await inLogger(page);
      return {
        end: 'logger open',
        note: 'the Today quick action "Start workout" starts the programmed day, not an empty one',
      };
    },
  },
  {
    job: 'start-routine-from-today',
    group: 'Start a workout',
    title: 'Start a routine (Lower A), from Today',
    start: '/today',
    run: async (c, page, info) => {
      await c.tap(navItem(page, 'Train'), 'Train (tab bar / sidebar)');
      // The hub's "My Routines" quick-start card is desktop-only (hidden below lg); phones go through the
      // Routines tile to the list, which has a Start button on each row.
      if (isPhone(info)) {
        await c.tap(
          main(page)
            .getByRole('link', { name: /^Routines/ })
            .first(),
          'Routines (Train hub tile)',
        );
      }
      const row = main(page).getByRole('listitem').filter({ hasText: 'Lower A' }).first();
      await c.tap(
        row.getByRole('button', { name: /Start/ }).first(),
        isPhone(info)
          ? 'Start beside Lower A (Routines list)'
          : 'Start beside Lower A (My Routines)',
      );
      await confirmStart(c, page);
      await inLogger(page);
      return { end: 'logger open' };
    },
  },
  {
    job: 'start-program-from-today',
    group: 'Start a workout',
    title: "Start the program's next day, from Today",
    start: '/today',
    run: async (c, page) => {
      await c.tap(
        main(page).getByRole('button', { name: 'Start Upper A' }).first(),
        'Start Upper A (Today card)',
      );
      await confirmStart(c, page);
      await inLogger(page);
      return { end: 'logger open' };
    },
  },
  {
    job: 'start-program-quick-action',
    group: 'Start a workout',
    title: "Start the program's next day, from Today's quick actions",
    start: '/today',
    run: async (c, page) => {
      await c.tap(quickAction(page, 'Start workout'), 'Start workout (quick action)');
      await confirmStart(c, page);
      await inLogger(page);
      return { end: 'logger open' };
    },
  },
  {
    job: 'start-program-from-train',
    group: 'Start a workout',
    title: "Start the program's next day, from Train",
    start: '/train',
    run: async (c, page) => {
      await c.tap(
        main(page).getByRole('button', { name: 'Start Upper A' }).first(),
        'Start Upper A (Up next)',
      );
      await confirmStart(c, page);
      await inLogger(page);
      return { end: 'logger open' };
    },
  },
  // --- Find history ------------------------------------------------------------------------------------------
  {
    job: 'history-workout',
    group: 'Find history',
    title: "A past workout's details, from Today",
    start: '/today',
    run: async (c, page) => {
      await c.tap(navItem(page, 'Train'), 'Train (tab bar / sidebar)');
      await c.tap(
        main(page)
          .getByRole('link', { name: /Lower B/ })
          .filter({ hasText: /working sets/ })
          .first(),
        'Lower B (Recent workouts)',
      );
      await expect(page).toHaveURL(/\/train\/workout\//, { timeout: 15_000 });
      return { end: 'past workout open', note: 'older workouts: Train > History > row' };
    },
  },
  {
    job: 'history-food-day',
    group: 'Find history',
    title: 'A past food day (yesterday), from Today',
    start: '/today',
    run: async (c, page) => {
      await foodTab(c, page);
      await c.tap(
        main(page)
          .getByRole('button', { name: /Previous day/i })
          .or(main(page).getByRole('link', { name: /Previous day/i }))
          .first(),
        'Previous day',
      );
      await expect(page).toHaveURL(new RegExp(`/food/${YESTERDAY}`), { timeout: 15_000 });
      return { end: 'yesterday open' };
    },
  },
  {
    job: 'history-exercise',
    group: 'Find history',
    title: "An exercise's PRs and history (bench press), from Today",
    start: '/today',
    run: async (c, page) => {
      await c.tap(navItem(page, 'Train'), 'Train (tab bar / sidebar)');
      await c.tap(
        main(page)
          .getByRole('link', { name: /^Exercises/ })
          .filter({ visible: true })
          .first(),
        'Exercises',
      );
      await c.type(main(page).getByRole('searchbox').first(), 'bench press', 'bench press');
      await c.tap(
        main(page)
          .getByRole('link', { name: /Barbell Bench Press/ })
          .first(),
        'Barbell Bench Press',
      );
      // Phone opens the exercise page; desktop opens it in the right-hand pane without a URL change.
      await expect(
        main(page).getByRole('heading', { name: 'Barbell Bench Press' }).first(),
      ).toBeVisible({ timeout: 15_000 });
      await c.see(
        main(page).getByRole('heading', { name: 'History & PRs' }).first(),
        'History & PRs (detail)',
      );
      return { end: 'History & PRs section' };
    },
  },
  {
    job: 'history-exercise-from-past-workout',
    group: 'Find history',
    title: "An exercise's history, from a past workout",
    start: `/train/workout/${IDS.lastWorkout}`,
    run: async (c, page, info) => {
      if (isPhone(info)) {
        return {
          end: 'past workout open',
          note: 'none on this page at this commit: use Train > Exercises > search (history-exercise)',
        };
      }
      await c.see(
        page.getByRole('heading', { name: /— history$/ }).first(),
        'exercise history inspector',
      );
      return {
        end: 'history inspector beside the workout',
        note: '1 tap to switch to another exercise',
      };
    },
  },
  {
    job: 'history-exercise-in-workout',
    group: 'Find history',
    title: "An exercise's history during a workout",
    start: `/train/workout/${IDS.activeWorkout}`,
    profile: 'active',
    run: async (c, page) => {
      const pane = page.getByRole('heading', { name: /— history$/ }).first();
      if (await pane.isVisible().catch(() => false)) {
        await c.see(pane, 'exercise history inspector');
        return {
          end: 'history inspector beside the logger',
          note: '1 tap to switch to another exercise',
        };
      }
      // Phone: no inspector. Open the exercise's ••• menu (uncounted) only to read whether it offers History.
      const more = main(page)
        .getByRole('button', {
          name: /More (actions|options) for Barbell Bent-Over Row|Barbell Bent-Over Row options/i,
        })
        .first();
      if (await more.isVisible().catch(() => false)) await more.click();
      await quiet(page);
      const historyItem = await page.getByRole('menuitem', { name: /history/i }).count();
      return {
        end: 'exercise menu open (picture)',
        note:
          historyItem > 0
            ? 'the exercise menu has a History item'
            : 'none: no History item in the exercise menu, no history panel',
      };
    },
  },
  {
    job: 'history-weight-trend',
    group: 'Find history',
    title: 'The weight trend, from Today',
    start: '/today',
    run: async (c, page, info) => {
      if (isPhone(info)) {
        await viaMore(c, page, info, 'Body', 'Body & Weight');
      } else {
        await c.tap(navItem(page, 'Body'), 'Body (sidebar)');
      }
      await expect(page).toHaveURL(/\/body$/, { timeout: 15_000 });
      return {
        end: 'Body page (weight trend) open',
        note: 'Today also shows a weight-trend card with a Body link',
      };
    },
  },
  // --- Other jobs --------------------------------------------------------------------------------------------
  {
    job: 'targets',
    group: 'Other jobs',
    title: 'Change the calorie target, from Today',
    start: '/today',
    run: async (c, page, info) => {
      await viaMore(c, page, info, 'Targets', 'Targets & Check-in');
      await expect(page).toHaveURL(/\/targets/, { timeout: 15_000 });
      return {
        end: 'Targets page open (editing fields is typing; Save is at the bottom, Q3-4-10)',
      };
    },
  },
  {
    job: 'log-weight',
    group: 'Other jobs',
    title: 'Log body weight, from Today',
    start: '/today',
    run: async (c, page) => {
      await c.tap(quickAction(page, 'Log weight'), 'Log weight (quick action)');
      const sheet = page.getByRole('dialog').first();
      await expect(sheet).toBeVisible({ timeout: 15_000 });
      const field = sheet.getByRole('textbox').or(sheet.getByRole('spinbutton')).first();
      await c.type(field, '82.4', 'weight 82.4');
      await c.tap(sheet.getByRole('button', { name: /^(Save|Log|Add)/ }).first(), 'Save');
      return { end: 'weigh-in saved' };
    },
  },
  {
    job: 'progress-photo',
    group: 'Other jobs',
    title: 'Add a progress photo, from Today, up to the photo picker',
    start: '/today',
    run: async (c, page, info) => {
      if (isPhone(info)) {
        await viaMore(c, page, info, 'Body', 'Progress Photos');
      } else {
        await c.tap(navItem(page, 'Body'), 'Body (sidebar)');
        await c.tap(
          main(page)
            .getByRole('link', { name: /progress photos/i })
            .filter({ visible: true })
            .first(),
          'Open progress photos',
        );
      }
      await expect(page).toHaveURL(/\/body\/photos/, { timeout: 15_000 });
      const add = main(page)
        .getByRole('button', { name: /Add photo/i })
        .or(main(page).getByText(/^Add photo/i))
        .filter({ visible: true })
        .first();
      await c.point(add, 'Add photo (opens the photo picker)');
      return { end: 'photo picker would open' };
    },
  },
  {
    job: 'check-in',
    group: 'Other jobs',
    title: 'The weekly check-in, from Today',
    start: '/today',
    run: async (c, page) => {
      await c.tap(
        main(page)
          .getByRole('button', { name: 'Review' })
          .or(main(page).getByRole('link', { name: 'Review' }))
          .first(),
        'Review (check-in card)',
      );
      await expect(page).toHaveURL(/\/check-in/, { timeout: 15_000 });
      return {
        end: 'check-in open',
        note: 'only when the check-in is due; otherwise More > Targets > check-in',
      };
    },
  },
  {
    job: 'open-settings',
    group: 'Other jobs',
    title: 'Open settings, from Today',
    start: '/today',
    run: async (c, page, info) => {
      await viaMore(c, page, info, 'Settings');
      await expect(page).toHaveURL(/\/settings/, { timeout: 15_000 });
      return { end: 'settings open' };
    },
  },
  {
    job: 'sync-account',
    group: 'Other jobs',
    title: 'Check sync and account, from Today',
    start: '/today',
    run: async (c, page, info) => {
      await viaMore(c, page, info, 'Account', 'Account & Sync');
      await expect(page).toHaveURL(/\/account/, { timeout: 15_000 });
      return { end: 'account open' };
    },
  },
  {
    job: 'export-data',
    group: 'Other jobs',
    title: 'Export data, from Today',
    start: '/today',
    run: async (c, page, info) => {
      await viaMore(c, page, info, 'Data', 'Export & Import');
      await expect(page).toHaveURL(/\/data/, { timeout: 15_000 });
      const exportJson = main(page).getByRole('button', { name: 'Export JSON' });
      await c.point(exportJson, 'Export JSON (downloads the backup)');
      return { end: 'backup would download' };
    },
  },
];

test.describe('@nav jobs', () => {
  for (const job of JOBS) {
    test(job.job, async ({ page }, info) => {
      await open(page, job.start, job.profile ?? 'seeded');
      const c = counter(page, info, {
        job: job.job,
        group: job.group,
        title: job.title,
        start: job.start,
      });
      const result = await job.run(c, page, info);
      await c.done(result.end, result.note ?? '');
    });
  }
});

/* ------------------------------------------------------------------------------------------------------------ */
/* Contact sheet                                                                                                 */
/* ------------------------------------------------------------------------------------------------------------ */

function escapeHtml(text: string): string {
  return text.replace(
    /[&<>"]/g,
    (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[ch] ?? ch,
  );
}

function buildIndex(): void {
  const dir = join(ROOT, 'flows');
  const records = existsSync(dir)
    ? readdirSync(dir)
        .filter((n) => n.endsWith('.json'))
        .map((n) => JSON.parse(readFileSync(join(dir, n), 'utf8')) as JobRecord)
    : [];
  const order = JOBS.map((j) => j.job);
  const byJob = new Map<string, Partial<Record<Project, JobRecord>>>();
  for (const r of records) byJob.set(r.job, { ...byJob.get(r.job), [r.project]: r });
  const scrolls = (r: JobRecord): number =>
    r.steps.filter((s) => s.includes('[scroll first]')).length;
  const cell = (r: JobRecord | undefined): string =>
    r === undefined
      ? '<td>-</td>'
      : r.taps === 0 && r.note.startsWith('none')
        ? '<td><b>none</b></td>'
        : [
            `<td><b>${r.taps}</b>`,
            r.typing > 0 ? ` + ${r.typing} typing` : '',
            scrolls(r) > 0 ? ` + ${scrolls(r)} scroll` : '',
            '</td>',
          ].join('');
  const rows = order
    .filter((j) => byJob.has(j))
    .map((j) => {
      const set = byJob.get(j) ?? {};
      const any = set['iphone-webkit'] ?? set['desktop-chromium'];
      return [
        `<tr><td>${escapeHtml(any?.group ?? '')}</td>`,
        `<td><a href="#${j}">${escapeHtml(any?.title ?? j)}</a></td>`,
        `<td>${escapeHtml(any?.start ?? '')}</td>`,
        `${cell(set['iphone-webkit'])}${cell(set['desktop-chromium'])}</tr>`,
      ].join('');
    })
    .join('\n');
  const sections = order
    .filter((j) => byJob.has(j))
    .map((j) => {
      const set = byJob.get(j) ?? {};
      const blocks = (['iphone-webkit', 'desktop-chromium'] as const)
        .map((p) => set[p])
        .filter((r): r is JobRecord => r !== undefined)
        .map((r) =>
          [
            `<h3>${r.project}: ${r.taps} taps${r.typing > 0 ? `, ${r.typing} typing` : ''}</h3>`,
            `<ol>${r.steps.map((s) => `<li>${escapeHtml(s)}</li>`).join('')}`,
            `<li>end: ${escapeHtml(r.end)}</li></ol>`,
            r.note ? `<p>${escapeHtml(r.note)}</p>` : '',
            `<div class="strip ${r.project}">`,
            r.pictures
              .map((src, i) => {
                const alt = escapeHtml(`${r.title}, ${r.project}, picture ${i + 1}`);
                const caption = i + 1 <= r.taps ? `before tap ${i + 1}` : 'result';
                const img = `<img loading="lazy" src="${src}" alt="${alt}">`;
                return `<figure><a href="${src}">${img}</a><figcaption>${caption}</figcaption></figure>`;
              })
              .join(''),
            '</div>',
          ].join(''),
        )
        .join('');
      const title = (set['iphone-webkit'] ?? set['desktop-chromium'])?.title ?? j;
      return `<section id="${j}"><h2>${escapeHtml(title)}</h2>${blocks}</section>`;
    })
    .join('\n');
  const html = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<title>NAV-1 navigation review: tap counts</title>
<style>body{font:15px/1.45 system-ui,sans-serif;margin:24px;color:#111}table{border-collapse:collapse}
td,th{border:1px solid #ccc;padding:4px 8px;text-align:left}
.strip{display:flex;gap:8px;overflow-x:auto;padding-bottom:8px}figure{margin:0}
figure img{display:block;border:1px solid #ccc}
.iphone-webkit img{width:195px}.desktop-chromium img{width:360px}figcaption{font-size:12px;color:#555}
section{margin-top:32px}</style></head>
<body><main><h1>NAV-1 navigation review: tap counts</h1>
<p>Each job runs from a cold start on the page in the Start column. Taps are counted; typing is listed separately.
Each picture is taken just before the numbered tap; the outlined element is the one tapped. "none" means the page
offers no way to do the job. The report is docs/qa/NAV-1.md.</p>
<table><thead><tr><th>Group</th><th>Job</th><th>Start</th><th>iPhone 390</th><th>Desktop 1440</th></tr></thead><tbody>
${rows}
</tbody></table>
${sections}
</main></body></html>
`;
  mkdirSync(ROOT, { recursive: true });
  writeFileSync(join(ROOT, 'index.html'), html);
}

test.describe('@nav index', () => {
  test('contact sheet', () => {
    buildIndex();
    expect(existsSync(join(ROOT, 'index.html'))).toBe(true);
  });
});
