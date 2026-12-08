// Re-review 2: phase B (Appearance control, no-flash boot, cross-tab) and R1/R2 forced-colours descendant audit.
import { appendFileSync } from 'node:fs';
import { test, expect, type Page } from '@playwright/test';
import {
  ARMS_SESSION,
  BENCH_PROGRESSION,
  FOUR_GROUPS,
  FULL_PROFILE,
  diaryDays,
  sessions,
  settingsRow,
  weighInSeries,
} from '../../../e2e/fixtures/progress/records';
import { OATS, SECTION_IDS, YOGURT, atNoon, diaryEntry, localDay, waterLog } from '../../../e2e/fixtures/nutrition/records';
import { seedRecords } from '../../../e2e/support/seed';

const DIR = '/home/kav1nraavii/orca/workspaces/fitnessAppAttempt/ui-theme-review/.shots/UI-theme-review';
const LOG = `${DIR}/rr2-audit.jsonl`;
const BENCH = 'fx:Barbell_Bench_Press_-_Medium_Grip';
const WK = '00000000-0000-4000-8000-00000000e101';
const SLOT = '00000000-0000-4000-8000-00000000e1a1';

function seedData() {
  const today = localDay();
  const lifts = sessions([...FOUR_GROUPS, ARMS_SESSION, ...BENCH_PROGRESSION]);
  return {
    settings: [settingsRow({ sex: 'male', profile: FULL_PROFILE })],
    bodyMetrics: weighInSeries(20, 84, -0.05),
    diaryEntries: [
      ...diaryDays(7, { energyKcal: 2150, proteinG: 145, carbsG: 225, fatG: 68, sodiumMg: 1750 }),
      diaryEntry(OATS, { day: today, grams: 50, loggedAt: atNoon(today, -240) }),
      diaryEntry(YOGURT, { day: today, grams: 150, sectionId: SECTION_IDS.lunch }),
    ],
    waterLogs: [waterLog(today, 750)],
    workouts: [
      ...lifts.workouts,
      {
        id: WK, day: today, startedAt: Date.now() - 15 * 60 * 1000, endedAt: null, status: 'active', name: 'Upper A',
        routineId: null, programId: null, programDayIndex: null, isDeload: false, notes: '', readiness: null,
        bodyweight: { value: 84, unit: 'kg' },
        exercises: [{ key: SLOT, exerciseId: BENCH, supersetGroup: null, restSec: 90, notes: '', target: { sets: [], suggestion: null } }],
        gymAdapt: null,
      },
    ],
    sets: [
      ...lifts.sets,
      { id: '00000000-0000-4000-8000-00000000e103', workoutId: WK, exerciseKey: SLOT, exerciseId: BENCH, order: 1000, kind: 'working', weight: { value: 80, unit: 'kg' }, reps: 8, rir: 2, rpe: null, durationSec: null, distance: null, completedAt: Date.now() - 600000, pain: false, notes: '' },
      { id: '00000000-0000-4000-8000-00000000e104', workoutId: WK, exerciseKey: SLOT, exerciseId: BENCH, order: 2000, kind: 'working', weight: { value: 82.5, unit: 'kg' }, reps: 8, rir: 2, rpe: null, durationSec: null, distance: null, completedAt: null, pain: false, notes: '' },
    ],
  };
}

async function settle(page: Page) {
  await expect(page.getByRole('main').first()).toBeVisible();
  await page.waitForLoadState('networkidle', { timeout: 5000 }).catch(() => {});
  await page.waitForTimeout(700);
}

/** Elements with computed forced-color-adjust none and a non-system colour, plus selected controls' paint. */
async function audit(page: Page) {
  return page.evaluate(() => {
    const sys = [
      'Canvas', 'CanvasText', 'Highlight', 'HighlightText', 'SelectedItem', 'SelectedItemText', 'ButtonFace',
      'ButtonText', 'ButtonBorder', 'Field', 'FieldText', 'LinkText', 'VisitedText', 'ActiveText', 'GrayText', 'Mark',
      'MarkText', 'AccentColor', 'AccentColorText',
    ];
    const probe = document.createElement('div');
    document.body.append(probe);
    const sysRgb = new Map<string, string>();
    for (const k of sys) {
      probe.style.color = k;
      const v = getComputedStyle(probe).color;
      if (!sysRgb.has(v)) sysRgb.set(v, k);
    }
    probe.remove();
    const isOk = (v: string) => v === 'rgba(0, 0, 0, 0)' || sysRgb.has(v) || v === 'none' || v === '';
    const name = (v: string) => sysRgb.get(v) ?? (v === 'rgba(0, 0, 0, 0)' ? 'transparent' : v);
    const out: Record<string, unknown>[] = [];
    let noneCount = 0;
    for (const el of document.querySelectorAll<HTMLElement | SVGElement>('body *')) {
      const cs = getComputedStyle(el);
      if (cs.forcedColorAdjust !== 'none') continue;
      if (el.closest('[data-ui="chart-canvas"], [data-ui="muscle-map"]')) continue;
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0 || cs.visibility === 'hidden' || cs.display === 'none') continue;
      noneCount += 1;
      const hasText = [...el.childNodes].some((n) => n.nodeType === 3 && (n.textContent ?? '').trim());
      const props: Record<string, string> = {};
      if (hasText) props.color = cs.color;
      props.bg = cs.backgroundColor;
      if (parseFloat(cs.borderTopWidth) > 0) props.border = cs.borderTopColor;
      if (el instanceof SVGElement) {
        if (cs.fill !== 'none') props.fill = cs.fill;
        if (cs.stroke !== 'none') props.stroke = cs.stroke;
      }
      const bad = Object.entries(props).filter(([, v]) => !isOk(v));
      if (bad.length) {
        out.push({
          tag: el.tagName.toLowerCase(),
          cls: (el.getAttribute('class') ?? '').slice(0, 80),
          text: (el.textContent ?? '').trim().slice(0, 30),
          bad: Object.fromEntries(bad.map(([k, v]) => [k, name(v)])),
        });
      }
    }
    // Selected React Aria checkbox / switch / radio / segmented / set-complete controls: what paints the state.
    const selected: Record<string, unknown>[] = [];
    for (const lab of document.querySelectorAll<HTMLElement>('label[data-selected], [data-ui="segmented-item"][data-selected], [data-set-complete][data-selected]')) {
      if (lab.getBoundingClientRect().width === 0) continue;
      const ctl = lab.matches('[data-ui="control"], [data-ui="segmented-item"]') ? lab : lab.querySelector<HTMLElement>(':scope > [data-ui="control"], :scope > [data-ui="switch"], [data-ui="switch"]');
      const ccs = ctl ? getComputedStyle(ctl) : null;
      const textEl = [...lab.querySelectorAll<HTMLElement>('span')].find((s) => !s.contains(ctl) && !(ctl?.contains(s)) && (s.textContent ?? '').trim());
      selected.push({
        kind: lab.getAttribute('data-ui') ?? (lab.querySelector('[data-ui="switch"]') ? 'switch' : lab.querySelector('input[type="radio"]') ? 'radio' : 'checkbox'),
        text: (lab.textContent ?? '').trim().slice(0, 30),
        labelBg: name(getComputedStyle(lab).backgroundColor),
        ctlBg: ccs ? name(ccs.backgroundColor) : null,
        ctlBorder: ccs ? name(ccs.borderTopColor) : null,
        ctlColor: ccs ? name(ccs.color) : null,
        textColor: textEl ? name(getComputedStyle(textEl).color) : null,
      });
    }
    return { noneCount, offenders: out, selected };
  });
}

const FORCED_ROUTES = [
  { label: 'today', path: '/today' },
  { label: 'settings-diary', path: '/settings/diary' },
  { label: 'settings-general', path: '/settings/general' },
  { label: 'settings-training', path: '/settings/training' },
  { label: 'settings-equipment', path: '/settings/equipment' },
  { label: 'settings-wellbeing', path: '/settings/wellbeing' },
  { label: 'targets', path: '/targets' },
  { label: 'logger', path: `/train/workout/${WK}` },
] as const;

for (const scheme of ['light', 'dark'] as const) {
  test(`forced audit ${scheme}`, async ({ page }, info) => {
    const vp = page.viewportSize()!;
    const size = `${vp.width}x${vp.height}`;
    await seedRecords(page, seedData());
    await page.emulateMedia({ colorScheme: scheme, forcedColors: 'active' });
    for (const r of FORCED_ROUTES) {
      await page.goto(r.path);
      await settle(page);
      const res = await audit(page);
      appendFileSync(LOG, JSON.stringify({ t: 'forced', project: info.project.name, scheme, route: r.label, ...res }) + '\n');
      if (['settings-diary', 'targets', 'logger', 'settings-general'].includes(r.label)) {
        await page.screenshot({ path: `${DIR}/rr2-forced-${scheme}-${r.label}-${size}.png` });
      }
      if (r.label === 'logger') {
        const row = page.locator('[data-ui="set-row"][data-completed="true"]').first();
        await row.scrollIntoViewIfNeeded();
        await row.screenshot({ path: `${DIR}/rr2-forced-${scheme}-setrow-${size}.png` });
        const rowInfo = await row.evaluate((el) => {
          const cs = getComputedStyle(el);
          return { fca: cs.forcedColorAdjust, bg: cs.backgroundColor, border: cs.borderTopColor };
        });
        appendFileSync(LOG, JSON.stringify({ t: 'setrow', project: info.project.name, scheme, rowInfo }) + '\n');
      }
    }
  });
}

for (const scheme of ['light', 'dark'] as const) {
  test(`appearance + P2a screens ${scheme}`, async ({ page }, info) => {
    const vp = page.viewportSize()!;
    const size = `${vp.width}x${vp.height}`;
    await seedRecords(page, seedData());
    await page.emulateMedia({ colorScheme: scheme });
    await page.goto('/settings/general');
    await settle(page);
    const group = page.getByRole('radiogroup', { name: 'Appearance' });
    await expect(group).toBeVisible();
    await page.screenshot({ path: `${DIR}/rr2-settings-general-${scheme}-${size}.png` });
    await group.screenshot({ path: `${DIR}/rr2-appearance-${scheme}-${size}.png` });
    const names: Record<string, boolean> = {};
    for (const n of ['System', 'Light', 'Dark']) names[n] = await group.getByRole('radio', { name: n }).isChecked();
    appendFileSync(LOG, JSON.stringify({ t: 'appearance-radios', project: info.project.name, scheme, names }) + '\n');
    // P2a: ActiveWorkoutBar on Today (phone shows the bar), logger and finish dialog.
    await page.goto('/today');
    await settle(page);
    await page.screenshot({ path: `${DIR}/rr2-p2a-today-bar-${scheme}-${size}.png` });
    await page.goto(`/train/workout/${WK}`);
    await settle(page);
    await page.screenshot({ path: `${DIR}/rr2-p2a-logger-${scheme}-${size}.png` });
    await page.getByRole('button', { name: 'Finish' }).first().click();
    await page.waitForTimeout(800);
    await page.screenshot({ path: `${DIR}/rr2-p2a-finish-${scheme}-${size}.png` });
  });
}

test('appearance keyboard, live apply, reload, no flash, cross-tab', async ({ browser }, info) => {
  test.skip(info.project.name !== 'c1440');
  const context = await browser.newContext({ colorScheme: 'dark', serviceWorkers: 'block', viewport: { width: 1440, height: 900 } });
  const page = await context.newPage();
  const r: Record<string, unknown> = {};
  await page.goto('/settings/general');
  await settle(page);
  const group = page.getByRole('radiogroup', { name: 'Appearance' });
  r.initialTheme = await page.evaluate(() => document.documentElement.dataset.theme ?? null);
  const checkedName = async (g: ReturnType<Page['getByRole']>) => {
    for (const n of ['System', 'Light', 'Dark']) if (await g.getByRole('radio', { name: n }).isChecked()) return n;
    return null;
  };
  r.initialChecked = await checkedName(group);
  // Keyboard: Tab into the group until the System radio has focus.
  await page.locator('body').click({ position: { x: 5, y: 5 } });
  let reached = false;
  for (let i = 0; i < 40 && !reached; i++) {
    await page.keyboard.press('Tab');
    reached = await group.getByRole('radio', { name: 'System' }).evaluate((e) => e === document.activeElement);
  }
  r.tabReachedSystem = reached;
  await page.keyboard.press('ArrowRight');
  await page.waitForTimeout(300);
  r.afterArrowRight = await page.evaluate(() => ({
    theme: document.documentElement.dataset.theme ?? null,
    stored: localStorage.getItem('castiron.theme'),
    focused: document.activeElement?.getAttribute('aria-label') ?? document.activeElement?.parentElement?.closest('label')?.textContent?.trim() ?? document.activeElement?.outerHTML.slice(0, 120),
    bg: getComputedStyle(document.body).backgroundColor,
  }));
  const focusedLabel = page.locator('[data-ui="segmented-item"][data-focus-visible]');
  r.focusVisibleCount = await focusedLabel.count();
  r.focusRing = await focusedLabel.first().evaluate((e) => {
    const cs = getComputedStyle(e);
    return { outline: `${cs.outlineStyle} ${cs.outlineWidth} ${cs.outlineColor}`, shadow: cs.boxShadow };
  }).catch(() => null);
  await page.keyboard.press('Space');
  await page.waitForTimeout(300);
  r.afterSpace = await page.evaluate(() => ({ theme: document.documentElement.dataset.theme ?? null, stored: localStorage.getItem('castiron.theme'), bg: getComputedStyle(document.body).backgroundColor }));
  await group.screenshot({ path: `${DIR}/rr2-appearance-focus-light-1440x900.png` });
  await page.keyboard.press('ArrowRight');
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  r.afterSecondArrow = await page.evaluate(() => ({ theme: document.documentElement.dataset.theme ?? null, stored: localStorage.getItem('castiron.theme') }));
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('Space');
  await page.waitForTimeout(300);
  r.backToLight = await page.evaluate(() => ({ theme: document.documentElement.dataset.theme ?? null, stored: localStorage.getItem('castiron.theme') }));

  // Second tab: follows the storage event live.
  const tab2 = await context.newPage();
  await tab2.goto('/today');
  await settle(tab2);
  r.tab2Initial = await tab2.evaluate(() => document.documentElement.dataset.theme ?? null);
  await group.getByRole('radio', { name: 'Dark' }).click({ force: true });
  await page.waitForTimeout(300);
  await expect.poll(() => tab2.evaluate(() => document.documentElement.dataset.theme ?? null)).toBe('dark');
  r.tab2AfterDark = await tab2.evaluate(() => ({ theme: document.documentElement.dataset.theme ?? null, bg: getComputedStyle(document.body).backgroundColor, meta: document.querySelector('meta[name="theme-color"]')?.getAttribute('content') }));
  await tab2.goto('/settings/general');
  await settle(tab2);
  await page.getByRole('radiogroup', { name: 'Appearance' }).getByRole('radio', { name: 'Light' }).click({ force: true });
  await expect.poll(() => checkedName(tab2.getByRole('radiogroup', { name: 'Appearance' }))).toBe('Light');
  r.tab2ControlFollowed = 'Light';
  await tab2.close();

  // No flash: OS dark, Light chosen, reload with the app bundle held back; the first frame must be light.
  let release: () => void = () => {};
  const held = new Promise<void>((res) => { release = res; });
  await page.route(/\/assets\/index-[^/]+\.js$/, async (route) => { await held; await route.continue(); });
  const nav = page.reload({ waitUntil: 'commit' });
  await nav;
  await page.waitForFunction(() => document.readyState !== 'loading' || document.body !== null);
  await page.waitForTimeout(600);
  r.preApp = await page.evaluate(() => ({
    theme: document.documentElement.dataset.theme ?? null,
    htmlBg: getComputedStyle(document.documentElement).backgroundColor,
    bodyBg: document.body ? getComputedStyle(document.body).backgroundColor : null,
    colorScheme: getComputedStyle(document.documentElement).colorScheme,
    meta: [...document.querySelectorAll('meta[name="theme-color"]')].map((m) => m.getAttribute('content')),
    rootChildren: document.getElementById('root')?.childElementCount ?? null,
  }));
  await page.screenshot({ path: `${DIR}/rr2-noflash-preapp-osdark-light-1440x900.png` });
  release();
  // keep the route: the held handler continues after release
  await settle(page);
  r.afterReload = await page.evaluate(() => ({
    theme: document.documentElement.dataset.theme ?? null,
  }));
  r.afterReloadChecked = await checkedName(page.getByRole('radiogroup', { name: 'Appearance' }));
  appendFileSync(LOG, JSON.stringify({ t: 'appearance-behaviour', ...r }) + '\n');
  await context.close();
});
