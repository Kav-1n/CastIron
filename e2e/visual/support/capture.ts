import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, relative } from 'node:path';
import type { Page, TestInfo } from '@playwright/test';
import { installClock, seedJourney } from '../../support/records';
import type { SeedRecordsInput } from '../../support/seed';
import { expect, settleAnimations } from '../../support/test';
import { buildProfile, CLOCK_ISO, type ProfileName, type ProfileOptions } from './profile';

/**
 * Capture helpers for the Q3 screenshot set (`docs/qa/Q3-capture.md`).
 *
 * Every capture: pins the clock (`CLOCK_ISO`, UTC), seeds a profile through Q1's `seedJourney` (or opens a blank
 * same-origin page for a first run), sets the theme both ways the app reads it (the stored `castiron.theme`
 * preference and the emulated `prefers-color-scheme`, K55), opens the route, waits until the page is drawn
 * (`settle`), and saves a full-page PNG plus the first screen (`shoot`) with a sidecar JSON the global teardown
 * turns into `manifest.json` and the contact sheets.
 */

export const SHOTS_ROOT = join(process.cwd(), '.shots', 'Q3');
export const META_DIR = '.meta';

export type Area = 'shell' | 'food' | 'train' | 'body';
export type Theme = 'light' | 'dark';
export const THEMES: readonly Theme[] = ['light', 'dark'];

const BLANK_PATH = '/__visual/blank.html';
const THEME_KEY = 'castiron.theme';

/** Opens a routed blank page on the app's origin, so localStorage can be written before the app boots. */
async function openBlank(page: Page): Promise<void> {
  await page.route(`**${BLANK_PATH}`, (route) =>
    route.fulfill({
      contentType: 'text/html; charset=utf-8',
      body: '<!doctype html><html lang="en"><head><meta charset="utf-8"><title>Q3 capture</title></head><body></body></html>',
    }),
  );
  await page.goto(BLANK_PATH);
}

/**
 * Sets the theme for the next navigation: the emulated media (what `system` follows) and the stored preference
 * (what `/theme-init.js` and `lib/theme.ts` apply). The page must be on the app's origin.
 */
export async function setTheme(page: Page, theme: Theme): Promise<void> {
  await page.emulateMedia({ colorScheme: theme, reducedMotion: 'reduce' });
  await page.evaluate(
    ([key, value]) => {
      localStorage.setItem(key, value);
    },
    [THEME_KEY, theme] as const,
  );
}

export interface SessionOptions extends ProfileOptions {
  readonly profile: ProfileName;
  readonly theme: Theme;
  /** Records to seed instead of a named profile (the profile name is then only a label). */
  readonly records?: SeedRecordsInput;
  /** Leave the clock alone (flows that measure real time). */
  readonly realClock?: boolean;
}

/** Prepares a fresh context: clock, data and theme. Call it before the first app navigation. */
export async function startSession(page: Page, options: SessionOptions): Promise<void> {
  if (options.realClock !== true) {
    await installClock(page, CLOCK_ISO);
    // Freeze Date.now() / new Date() so live timers (active workout duration, rest timer) stay deterministic across
    // runs and projects while requestAnimationFrame, setTimeout and page.clock.runFor keep working.
    await page.clock.setFixedTime(new Date(CLOCK_ISO));
  }
  const records =
    options.records ??
    (options.profile === 'empty' ? null : buildProfile(options.profile, options));
  if (records === null) await openBlank(page);
  else await seedJourney(page, records);
  await setTheme(page, options.theme);
}

/** Sets the root font size (2 = 200% text, WCAG 1.4.4); a navigation resets it. */
export async function setTextScale(page: Page, scale: number): Promise<void> {
  await page.evaluate((value) => {
    document.documentElement.style.fontSize = value === 1 ? '' : `${String(value * 100)}%`;
  }, scale);
}

export interface SettleOptions {
  /** Wait for a visible `h1` first (default). Pass a locator-ready selector to wait for something else. */
  readonly ready?: string | false;
  /** Do not wait for skeletons and placeholders to go (a loading-state capture). */
  readonly loading?: boolean;
}

/** Visible loading markers: skeletons, `aria-busy` regions, the muscle-map placeholder and undrawn charts. */
function busyMarkers(): string[] {
  const visible = (el: Element) =>
    el.getClientRects().length > 0 && getComputedStyle(el).visibility !== 'hidden';
  const selectors = [
    '[role="status"][aria-label^="Loading"]',
    '[class*="animate-pulse"][class*="bg-surface-sunken"]',
    '[data-muscle-map-placeholder="true"]',
  ];
  const describe = (el: Element) =>
    `${el.localName}[${el.getAttribute('aria-label') ?? (el.getAttribute('class') ?? '').slice(0, 60)}]`;
  const busy: string[] = [];
  for (const el of document.querySelectorAll(selectors.join(','))) {
    if (visible(el)) busy.push(describe(el));
  }
  // A ChartContainer host (`role="img"`) is empty until uPlot draws into it; MiniBarChart bars carry the same
  // `data-ui` but are childless by design.
  for (const el of document.querySelectorAll('[data-ui="chart-canvas"][role="img"]')) {
    if (visible(el) && el.childElementCount === 0) busy.push(`chart ${describe(el)}`);
  }
  return busy;
}

/**
 * Waits until the page is drawn: the ready marker, no loading markers (unless `loading`), lazy images loaded,
 * fonts ready, the layout height stable over two frames, finite animations finished. No fixed sleeps.
 */
export async function settle(page: Page, options: SettleOptions = {}): Promise<void> {
  await page.waitForLoadState('load');
  const ready = options.ready ?? 'h1';
  if (ready !== false) await expect(page.locator(ready).first()).toBeVisible({ timeout: 30_000 });
  if (options.loading !== true) {
    await expect.poll(() => page.evaluate(busyMarkers), { timeout: 30_000 }).toEqual([]);
  }
  await loadImagesAndFonts(page);
  // Some parts mount after an async derive (the routine editor's muscle preview): the page counts as drawn only when
  // it is quiet (no loading markers, height unchanged over two frames) on three checks in a row.
  let streak = 0;
  let lastBusy: string[] = [];
  await expect
    .poll(
      async () => {
        lastBusy = options.loading === true ? [] : await page.evaluate(busyMarkers);
        const quiet = lastBusy.length === 0 && (await heightStable(page));
        streak = quiet ? streak + 1 : 0;
        return streak;
      },
      { timeout: 30_000, intervals: [150], message: 'the page never went quiet' },
    )
    .toBeGreaterThanOrEqual(3)
    .catch((error: unknown) => {
      throw new Error(
        `${String(error)}\nStill busy: ${lastBusy.join(', ') || 'none (height kept changing)'}`,
      );
    });
  await loadImagesAndFonts(page);
  await settleAnimations(page);
}

async function loadImagesAndFonts(page: Page): Promise<void> {
  await page.evaluate(async () => {
    for (const img of Array.from(document.images))
      if (img.loading === 'lazy') img.loading = 'eager';
    await document.fonts.ready;
    await Promise.all(
      Array.from(document.images).map((img) =>
        img.complete ? Promise.resolve() : img.decode().catch(() => undefined),
      ),
    );
  });
}

function heightStable(page: Page): Promise<boolean> {
  return page.evaluate(async () => {
    const frame = () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          resolve();
        });
      });
    const measure = () => ({
      doc: document.documentElement.scrollHeight,
      aside: Math.round(document.querySelector('main aside')?.getBoundingClientRect().height ?? 0),
    });
    const before = measure();
    await frame();
    await frame();
    const after = measure();
    return after.doc === before.doc && after.aside === before.aside;
  });
}

export interface ShotInfo {
  readonly area: Area;
  /** File-name slug of the route, for example `food-day-add-quick`. */
  readonly slug: string;
  /** State name, for example `loaded`, `empty`, `loading`, `error`, `offline`, `sheet-add`, `text200`. */
  readonly state: string;
  readonly theme: Theme;
  /** The profile the capture seeded. */
  readonly profile: ProfileName | 'custom';
  /** What the picture shows, for the contact sheet. */
  readonly note?: string;
  /** Spec deliverable 2 known items this picture shows (for example `Q3-3 readiness prompt chunk held`). */
  readonly known?: readonly string[];
  /** Capture only the visible screen (dialogs, sheets, held loading states). */
  readonly screenOnly?: boolean;
}

export interface ShotRecord extends Omit<ShotInfo, 'screenOnly'> {
  readonly route: string;
  readonly width: number;
  readonly height: number;
  readonly fullHeight: number;
  readonly project: string;
  readonly textScale: number;
  /** Files relative to `.shots/Q3`. `first` is null when the page fits one screen (the full file is the screen). */
  readonly full: string;
  readonly first: string | null;
  /** Set when the page was taller than the browser can capture; the full image stops at this CSS height. */
  readonly truncatedAt?: number;
  readonly test: string;
}

/** The tallest image, in device pixels, that WebKit and Chromium screenshots allow. */
const MAX_IMAGE_PX = 32767;

/**
 * Saves `.shots/Q3/<area>/<slug>__<state>-<theme>__<width>.png` (the full page) and, when the page scrolls,
 * `…__<width>.first.png` (the first screen), then the sidecar record for the manifest.
 */
export async function shoot(page: Page, info: TestInfo, shot: ShotInfo): Promise<ShotRecord> {
  const viewport = page.viewportSize();
  if (viewport === null) throw new Error('capture needs a fixed viewport');
  const base = `${shot.slug}__${shot.state}-${shot.theme}__${String(viewport.width)}`;
  const dir = join(SHOTS_ROOT, shot.area);
  const fullPath = join(dir, `${base}.png`);
  const firstPath = join(dir, `${base}.first.png`);
  mkdirSync(dir, { recursive: true });

  const { fullHeight, textScale, ratio } = await page.evaluate(() => ({
    fullHeight: document.documentElement.scrollHeight,
    textScale: (parseFloat(getComputedStyle(document.documentElement).fontSize) || 16) / 16,
    ratio: window.devicePixelRatio || 1,
  }));
  const scrolls = shot.screenOnly !== true && fullHeight > viewport.height + 1;
  const options = { animations: 'disabled', caret: 'hide' } as const;
  // Browsers refuse images taller than 32767 device pixels; a longer page keeps its top part and says so.
  const maxHeight = Math.floor(MAX_IMAGE_PX / ratio);
  const truncated = scrolls && fullHeight > maxHeight;
  if (scrolls) {
    // Capture the first screen before any full-page resize or captureBeyondViewport call can perturb the page.
    await page.screenshot({ ...options, path: firstPath, fullPage: false });
    if (page.context().browser()?.browserType().name() === 'chromium') {
      // Blink's fullPage capture (captureBeyondViewport) fires matchMedia change events that unmount/remount
      // responsive containers (e.g. desktop Today's right rail) mid-screenshot. Growing viewport height at the
      // same width avoids any matchMedia change while capturing the full page.
      const captureHeight = truncated ? maxHeight : fullHeight;
      try {
        await page.setViewportSize({ width: viewport.width, height: captureHeight });
        await page.screenshot({ ...options, path: fullPath, fullPage: false });
      } finally {
        await page.setViewportSize(viewport);
      }
    } else {
      await page.screenshot({
        ...options,
        path: fullPath,
        fullPage: true,
        ...(truncated ? { clip: { x: 0, y: 0, width: viewport.width, height: maxHeight } } : {}),
      });
    }
  } else {
    await page.screenshot({ ...options, path: fullPath, fullPage: false });
  }

  const url = new URL(page.url());
  const record: ShotRecord = {
    area: shot.area,
    slug: shot.slug,
    state: shot.state,
    theme: shot.theme,
    profile: shot.profile,
    ...(shot.note === undefined ? {} : { note: shot.note }),
    ...(shot.known === undefined ? {} : { known: shot.known }),
    ...(truncated ? { truncatedAt: maxHeight } : {}),
    route: `${url.pathname}${url.search}`,
    width: viewport.width,
    height: viewport.height,
    fullHeight: scrolls ? fullHeight : viewport.height,
    project: info.project.name,
    textScale: Math.round(textScale * 100) / 100,
    full: relative(SHOTS_ROOT, fullPath),
    first: scrolls ? relative(SHOTS_ROOT, firstPath) : null,
    test: info.titlePath.slice(1).join(' › '),
  };
  writeRecord(dir, base, record);
  return record;
}

function writeRecord(dir: string, base: string, record: ShotRecord): void {
  const metaPath = join(dir, META_DIR, `${base}.json`);
  mkdirSync(dirname(metaPath), { recursive: true });
  writeFileSync(metaPath, `${JSON.stringify(record, null, 2)}\n`);
}

/**
 * Keeps an image the app itself produced (the workout share card PNG) next to the captures, with a manifest record,
 * as `<area>/<slug>__<state>-<theme>__<width>.png` where width is the image's own width.
 */
export function keepImage(
  page: Page,
  info: TestInfo,
  shot: Omit<ShotInfo, 'screenOnly'>,
  image: Buffer,
): ShotRecord {
  // PNG header: width and height are big-endian at bytes 16 and 20.
  const width = image.readUInt32BE(16);
  const height = image.readUInt32BE(20);
  const base = `${shot.slug}__${shot.state}-${shot.theme}__${String(width)}`;
  const dir = join(SHOTS_ROOT, shot.area);
  const fullPath = join(dir, `${base}.png`);
  mkdirSync(dir, { recursive: true });
  writeFileSync(fullPath, image);
  const url = new URL(page.url());
  const record: ShotRecord = {
    ...shot,
    route: `${url.pathname}${url.search}`,
    width,
    height,
    fullHeight: height,
    project: info.project.name,
    textScale: 1,
    full: relative(SHOTS_ROOT, fullPath),
    first: null,
    test: info.titlePath.slice(1).join(' › '),
  };
  writeRecord(dir, base, record);
  return record;
}

/** Skips the test outside the named project (`iphone-webkit` or `desktop-chromium`). */
export function onlyOn(info: TestInfo, project: 'iphone-webkit' | 'desktop-chromium'): boolean {
  return info.project.name !== project;
}

/** A built chunk (JS and its CSS, if any) by its source name (`/assets/DiaryPage-<hash>.js`). */
export function chunk(name: string): RegExp {
  return new RegExp(`/assets/${name}-[\\w-]+\\.(?:js|css)$`);
}

export interface Gate {
  /** Resolves when the first held request arrives. */
  readonly requested: Promise<void>;
  /** Lets every held request (and later ones) through. */
  readonly release: () => void;
}

/** Holds the requests matching `pattern` until `release()`, for loading-state captures. */
export async function holdRequests(page: Page, pattern: RegExp): Promise<Gate> {
  let release: () => void = () => undefined;
  let markRequested: () => void = () => undefined;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  const requested = new Promise<void>((resolve) => {
    markRequested = resolve;
  });
  await page.route(pattern, async (route) => {
    markRequested();
    await released;
    await route.continue().catch(() => undefined);
  });
  return {
    requested,
    release: () => {
      release();
    },
  };
}

/** Fails the requests matching `pattern` (a stubbed chunk or network failure). */
export async function failRequests(page: Page, pattern: RegExp): Promise<void> {
  await page.route(pattern, (route) => route.abort('failed'));
}

/** Console messages a failed chunk load prints (Chromium and WebKit wording), for `allowedConsoleErrors`. */
export function chunkFailureErrors(...names: string[]): RegExp[] {
  // One pattern: Playwright reads a two-item array in test.use() as [value, options].
  return [
    new RegExp(
      `/assets/(?:${names.join('|')})-[\\w-]+\\.(?:js|css)|Importing a module script failed|Failed to fetch dynamically imported module|error loading dynamically imported module`,
    ),
  ];
}

/**
 * Offline captures run without a service worker, so a lazy chunk or `/sw.js` requested after the network drops fails
 * to load. Allowed only in the offline describe blocks.
 */
export const OFFLINE_ASSET_ERRORS: RegExp[] = [
  /^console\.error: Failed to load resource: (?:net::ERR_INTERNET_DISCONNECTED|The Internet connection appears to be offline\.|WebKit encountered an internal error) \(https?:\/\/[^/]+\/(?:sw\.js|assets\/[\w.-]+\.js|data\/[\w.-]+\.json):/,
];

/** Scrolls the document to the bottom (the last rows under a fixed bar). */
export async function scrollToBottom(page: Page): Promise<void> {
  await page.evaluate(() => {
    window.scrollTo(0, document.documentElement.scrollHeight);
  });
}
