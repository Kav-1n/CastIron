// Re-review 1: forced-colours audit of the selected-state `forced-color-adjust: none` fix.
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
const LOG = `${DIR}/forced-audit.jsonl`;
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

/** Every element whose computed forced-color-adjust is `none` (outside chart canvas and muscle map), with any colour
 * that is not a resolved system colour. */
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
      sysRgb.set(getComputedStyle(probe).color, k);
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
        const owner = el.closest('[aria-current],[aria-selected="true"],[data-selected],[aria-pressed="true"],[data-completed="true"]');
        out.push({
          tag: el.tagName.toLowerCase(),
          cls: (el.getAttribute('class') ?? '').slice(0, 80),
          text: (el.textContent ?? '').trim().slice(0, 30),
          owner: owner ? `${owner.tagName.toLowerCase()}[${[...owner.attributes].filter((a) => /aria-current|aria-selected|data-selected|aria-pressed|data-completed|data-ui/.test(a.name)).map((a) => `${a.name}=${a.value}`).join(' ')}]` : null,
          bad: Object.fromEntries(bad.map(([k, v]) => [k, name(v)])),
          all: Object.fromEntries(Object.entries(props).map(([k, v]) => [k, name(v)])),
        });
      }
    }
    return { noneCount, offenders: out };
  });
}

const ROUTES: readonly { label: string; path: (d: string) => string; extra?: (p: Page) => Promise<void> }[] = [
  { label: 'today', path: () => '/today' },
  { label: 'logger', path: () => `/train/workout/${WK}` },
  { label: 'food', path: (d) => `/food/${d}` },
  { label: 'add-search', path: (d) => `/food/${d}/add?tab=search` },
  { label: 'train', path: () => '/train' },
  { label: 'progress', path: () => '/progress' },
  { label: 'progress-strength', path: () => '/progress/strength' },
  { label: 'settings', path: () => '/settings' },
  { label: 'exercises', path: () => '/train/exercises' },
];

for (const scheme of ['light', 'dark'] as const) {
  test(`forced colours ${scheme}`, async ({ page }, info) => {
    const vp = page.viewportSize()!;
    const size = `${vp.width}x${vp.height}`;
    await seedRecords(page, seedData());
    await page.emulateMedia({ colorScheme: scheme, forcedColors: 'active' });
    const day = localDay();
    for (const r of ROUTES) {
      await page.goto(r.path(day));
      await settle(page);
      const res = await audit(page);
      appendFileSync(LOG, JSON.stringify({ project: info.project.name, scheme, route: r.label, ...res }) + '\n');
      if (r.label === 'today' || r.label === 'logger') {
        await page.screenshot({ path: `${DIR}/rr1-forced-${scheme}-${r.label}-${size}.png` });
      }
      if (r.label === 'logger') {
        const row = page.locator('[data-ui="set-row"][data-completed="true"]').first();
        if (await row.count()) {
          await row.scrollIntoViewIfNeeded();
          await row.screenshot({ path: `${DIR}/rr1-forced-${scheme}-setrow-${size}.png` });
          const rowInfo = await row.evaluate((el) =>
            [el, ...el.querySelectorAll<HTMLElement>('*')]
              .filter((e) => e.getBoundingClientRect().width > 0)
              .map((e) => {
                const cs = getComputedStyle(e);
                return { tag: e.tagName.toLowerCase(), aria: e.getAttribute('aria-label') ?? '', text: (e.textContent ?? '').trim().slice(0, 20), fca: cs.forcedColorAdjust, color: cs.color, bg: cs.backgroundColor, border: cs.borderTopWidth !== '0px' ? cs.borderTopColor : '' };
              }),
          );
          appendFileSync(LOG, JSON.stringify({ project: info.project.name, scheme, route: 'setrow-detail', rowInfo }) + '\n');
        }
      }
    }
  });
}
