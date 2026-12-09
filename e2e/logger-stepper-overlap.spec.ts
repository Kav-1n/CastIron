import type { Page } from '@playwright/test';
import { seedRecords } from './support/seed';
import { expect, test } from './support/test';

/**
 * LG-1: a number must never be drawn over, or hidden under, the plus/minus controls next to it. Measures each place
 * where it happened on the preview build (42f749b) at 390x844 and 320x568 with 100% and 200% text:
 * - the routine editor's Min/Max reps steppers (`ui/NumberField`);
 * - the rest timer's Custom popover stepper (`ui/NumberField` with a unit);
 * - the rest timer bar on the logger: the countdown next to the -15s / +15s / Skip buttons (`ActiveWorkoutBar`);
 * - the equipment plate inventory steppers (`ui/NumberField` with the "pairs" unit, and the add-plate field);
 * - the Today workout bar, whose title was squeezed to one letter beside Resume at 200% text.
 */

const WORKOUT_ID = '00000000-0000-4000-8000-0000000a1601';
const SLOT_A = '00000000-0000-4000-8000-0000000a1602';
const ROUTINE_ID = '00000000-0000-4000-8000-0000000a1610';
const TIMED_ROUTINE_ID = '00000000-0000-4000-8000-0000000a1620';
const BENCH = 'fx:Barbell_Bench_Press_-_Medium_Grip';

const SIZES = [
  { width: 390, height: 844 },
  { width: 320, height: 568 },
] as const;
const TEXT = [100, 200] as const;

function workingSet(id: string, order: number, reps: number, done: boolean) {
  return {
    id,
    workoutId: WORKOUT_ID,
    exerciseKey: SLOT_A,
    exerciseId: BENCH,
    order,
    kind: 'working' as const,
    weight: { value: 102.5, unit: 'kg' as const },
    reps,
    rir: 2,
    rpe: null,
    durationSec: null,
    distance: null,
    side: null,
    completedAt: done ? Date.parse('2026-12-06T10:05:00Z') : null,
    pain: false,
    note: '',
  };
}

async function seed(page: Page) {
  await seedRecords(page, {
    workouts: [
      {
        id: WORKOUT_ID,
        day: '2026-12-06',
        startedAt: Date.now() - 20 * 60_000,
        endedAt: null,
        status: 'active',
        name: 'Upper A',
        routineId: null,
        programId: null,
        programDayIndex: null,
        isDeload: false,
        notes: '',
        readiness: null,
        bodyweight: { value: 80, unit: 'kg' },
        exercises: [
          {
            key: SLOT_A,
            exerciseId: BENCH,
            supersetGroup: null,
            restSec: 120,
            notes: '',
            target: { sets: [], suggestion: null },
          },
        ],
        gymAdapt: null,
      },
    ],
    sets: [
      workingSet('00000000-0000-4000-8000-0000000a1701', 1000, 12, true),
      workingSet('00000000-0000-4000-8000-0000000a1702', 2000, 10, false),
    ],
    routines: [
      {
        id: ROUTINE_ID,
        name: 'Upper A',
        folder: '',
        notes: '',
        archived: false,
        exercises: [
          {
            key: '00000000-0000-4000-8000-0000000a1611',
            exerciseId: BENCH,
            supersetGroup: null,
            restSec: 120,
            notes: '',
            sets: [
              {
                kind: 'working',
                reps: { min: 100, max: 120 },
                load: null,
                rir: 2,
                durationSec: null,
                distance: null,
              },
            ],
            progression: { rule: 'double', increment: null },
          },
        ],
      },
      {
        id: TIMED_ROUTINE_ID,
        name: 'Core',
        folder: '',
        notes: '',
        archived: false,
        exercises: [
          {
            key: '00000000-0000-4000-8000-0000000a1621',
            exerciseId: 'fx:Plank',
            supersetGroup: null,
            restSec: 60,
            notes: '',
            sets: [
              {
                kind: 'working',
                reps: null,
                load: null,
                rir: null,
                durationSec: 3600,
                distance: null,
              },
            ],
            progression: { rule: 'double', increment: null },
          },
        ],
      },
    ],
  });
}

async function setText(page: Page, text: (typeof TEXT)[number]) {
  const base = await page.evaluate(() => {
    const root = document.documentElement;
    const saved = root.style.fontSize;
    root.style.fontSize = '';
    const px = parseFloat(getComputedStyle(root).fontSize);
    root.style.fontSize = saved;
    return px;
  });
  // Re-apply until the computed root size is the one asked for, so a late re-render cannot undo it.
  await expect
    .poll(() =>
      page.evaluate((t) => {
        document.documentElement.style.fontSize = t === 200 ? '200%' : '';
        return parseFloat(getComputedStyle(document.documentElement).fontSize);
      }, text),
    )
    .toBe((base * text) / 100);
  // Two frames so layout has settled before measuring.
  await page.evaluate(
    () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
  );
}

/**
 * For every visible stepper (`role=group` holding an input between two buttons): the value's box (input, wrapper and
 * unit) must not share pixels with the − or + button (side by side or stacked), both buttons must sit inside the
 * group's border box, and the input must not scroll (no clipped digits). Returns one line per problem.
 */
async function stepperProblems(page: Page, where: string) {
  return page.evaluate((w) => {
    const problems: string[] = [];
    for (const group of document.querySelectorAll<HTMLElement>('[role="group"]')) {
      const input = group.querySelector('input');
      const buttons = [...group.querySelectorAll<HTMLElement>(':scope > button')];
      const [decButton, incButton] = buttons;
      const wrapper = input?.parentElement;
      if (!input || !wrapper || !decButton || !incButton || buttons.length !== 2) continue;
      if (group.getClientRects().length === 0) continue;
      const name = input.getAttribute('aria-label') ?? input.labels?.[0]?.textContent ?? 'field';
      const g = group.getBoundingClientRect();
      const dec = decButton.getBoundingClientRect();
      const inc = incButton.getBoundingClientRect();
      const box = input.getBoundingClientRect();
      const wrap = wrapper.getBoundingClientRect();
      const unit = input.nextElementSibling?.getBoundingClientRect();
      // The value's box: the input, its wrapper and the unit. A narrow field may stack the value above the buttons, so
      // a problem is a box that shares pixels with a button in both directions.
      const value = {
        left: Math.min(box.left, wrap.left),
        right: Math.max(box.right, wrap.right, unit?.right ?? 0),
        top: Math.min(box.top, wrap.top),
        bottom: Math.max(box.bottom, wrap.bottom),
      };
      const overlap = (b: DOMRect) => {
        const x = Math.min(value.right, b.right) - Math.max(value.left, b.left);
        const y = Math.min(value.bottom, b.bottom) - Math.max(value.top, b.top);
        return x > 0.5 && y > 0.5 ? x : 0;
      };
      const tag = `${w} ${name} (${input.value})`;
      if (overlap(inc)) problems.push(`${tag}: value runs ${overlap(inc).toFixed(1)}px under +`);
      if (overlap(dec)) problems.push(`${tag}: value runs ${overlap(dec).toFixed(1)}px under −`);
      if (
        inc.right - g.right > 0.5 ||
        g.left - dec.left > 0.5 ||
        inc.bottom - g.bottom > 0.5 ||
        dec.bottom - g.bottom > 0.5
      )
        problems.push(`${tag}: a button is cut off`);
      if (inc.width < 44 || inc.height < 44 || dec.width < 44 || dec.height < 44) {
        problems.push(`${tag}: a button is under 44 px`);
      }
      if (input.scrollWidth - input.clientWidth > 1) {
        problems.push(
          `${tag}: digits clipped by ${String(input.scrollWidth - input.clientWidth)}px`,
        );
      }
    }
    return problems;
  }, where);
}

/** The rest bar's countdown text must not share any pixels with the -15s / +15s / Skip buttons. */
async function restBarProblems(page: Page, where: string) {
  return page.evaluate((w) => {
    const region = document.querySelector<HTMLElement>(
      '[aria-label="Active workout and rest timer"]',
    );
    const countdown = region?.querySelector<HTMLElement>('[data-testid="rest-countdown"]');
    if (!region || !countdown) return [`${w}: no rest bar countdown`];
    const range = document.createRange();
    range.selectNodeContents(countdown);
    const text = range.getBoundingClientRect();
    const problems: string[] = [];
    const bar = region.getBoundingClientRect();
    if (text.right - bar.right > 0.5) problems.push(`${w}: countdown runs past the bar`);
    for (const button of region.querySelectorAll<HTMLElement>('button')) {
      const label = button.textContent.trim();
      const r = button.getBoundingClientRect();
      const x = Math.min(text.right, r.right) - Math.max(text.left, r.left);
      const y = Math.min(text.bottom, r.bottom) - Math.max(text.top, r.top);
      if (x > 0.5 && y > 0.5)
        problems.push(`${w}: countdown drawn ${x.toFixed(1)}px over "${label}"`);
      if (r.right - bar.right > 0.5 || bar.left - r.left > 0.5)
        problems.push(`${w}: "${label}" runs out of the bar`);
    }
    return problems;
  }, where);
}

test.describe('[LG-1] numbers never overlap plus/minus controls', () => {
  test.beforeEach(async ({ page }) => {
    await seed(page);
  });

  test('routine editor reps steppers at 390 and 320 px, 100% and 200% text', async ({ page }) => {
    test.slow();
    const problems: string[] = [];
    for (const size of SIZES) {
      await page.setViewportSize(size);
      await page.goto(`/train/routines/${ROUTINE_ID}`);
      const minReps = page.getByRole('textbox', { name: /Min reps/ }).first();
      const openSet = page.getByRole('button', { name: /^Set 1/ }).first();
      await expect(minReps.or(openSet)).toBeVisible({ timeout: 20_000 });
      if (!(await minReps.isVisible())) await openSet.click();
      await expect(minReps).toBeVisible();
      for (const text of TEXT) {
        await setText(page, text);
        problems.push(...(await stepperProblems(page, `${String(size.width)}px ${String(text)}%`)));
      }
    }
    expect(problems).toEqual([]);
  });

  test('rest timer Custom popover stepper at 390 and 320 px, 100% and 200% text', async ({
    page,
  }) => {
    test.slow();
    const problems: string[] = [];
    for (const size of SIZES) {
      await page.setViewportSize(size);
      await page.goto(`/train/workout/${WORKOUT_ID}`);
      await expect(page.locator('[data-ui="set-row"]').first()).toBeVisible({ timeout: 20_000 });
      for (const text of TEXT) {
        await setText(page, text);
        // Open the menu from the keyboard: a mouse press opens it and the release can pick the item under the pointer.
        await page
          .getByRole('button', { name: /^Rest 2:00/ })
          .first()
          .focus();
        await page.keyboard.press('Enter');
        await page.getByRole('menuitemradio', { name: 'Custom…' }).click();
        const dialog = page.getByRole('dialog', { name: /Custom rest timer/ });
        await expect(dialog).toBeVisible();
        await setText(page, text);
        problems.push(...(await stepperProblems(page, `${String(size.width)}px ${String(text)}%`)));
        await page.keyboard.press('Escape');
        await expect(dialog).toBeHidden();
      }
    }
    expect(problems).toEqual([]);
  });

  test('rest timer bar countdown and its buttons at 390 and 320 px, 100% and 200% text', async ({
    page,
  }) => {
    test.slow();
    await page.setViewportSize(SIZES[0]);
    await page.goto(`/train/workout/${WORKOUT_ID}`);
    await page
      .getByRole('checkbox', { name: /^Complete Set 2,/ })
      .first()
      .click();
    const countdown = page.getByTestId('rest-countdown').first();
    await expect(countdown).toBeVisible({ timeout: 10_000 });
    const problems: string[] = [];
    for (const size of SIZES) {
      await page.setViewportSize(size);
      for (const text of TEXT) {
        await setText(page, text);
        await expect(countdown).toBeVisible();
        problems.push(...(await restBarProblems(page, `${String(size.width)}px ${String(text)}%`)));
      }
    }
    expect(problems).toEqual([]);
  });

  test('equipment plate and add-plate steppers at 390 and 320 px, 100% and 200% text', async ({
    page,
  }) => {
    test.slow();
    const problems: string[] = [];
    for (const size of SIZES) {
      await page.setViewportSize(size);
      await page.goto('/settings/equipment');
      await expect(page.getByRole('textbox', { name: /^Pairs of/ }).first()).toBeVisible({
        timeout: 20_000,
      });
      for (const text of TEXT) {
        await setText(page, text);
        problems.push(...(await stepperProblems(page, `${String(size.width)}px ${String(text)}%`)));
      }
    }
    expect(problems).toEqual([]);
  });

  // Kavin's decision (LG-1 fix round): the add-plate Pairs field keeps its value between − and +, side by side, at
  // 100% text at every width; at 200% text it may stack, but nothing may overlap or scroll sideways.
  test('equipment add-plate Pairs stays side by side at 100% text from 320 to 1440 px', async ({
    page,
  }) => {
    test.slow();
    // oneLine (B16-TRAIN, LG-1 fix-check N2): Plate weight and Pairs share one line at 390 and 1440 px.
    const cases = [
      { size: { width: 320, height: 568 }, text: 100 as const, sideBySide: true, oneLine: false },
      { size: { width: 390, height: 844 }, text: 100 as const, sideBySide: true, oneLine: true },
      { size: { width: 1440, height: 900 }, text: 100 as const, sideBySide: true, oneLine: true },
      { size: { width: 320, height: 568 }, text: 200 as const, sideBySide: false, oneLine: false },
    ];
    const problems: string[] = [];
    for (const { size, text, sideBySide, oneLine } of cases) {
      await page.setViewportSize(size);
      await page.goto('/settings/equipment');
      const pairs = page.getByRole('textbox', { name: 'Pairs', exact: true });
      await expect(pairs).toBeVisible({ timeout: 20_000 });
      await setText(page, text);
      const where = `${String(size.width)}px ${String(text)}%`;
      problems.push(...(await stepperProblems(page, where)));
      problems.push(
        ...(await pairs.evaluate(
          (input, { w, side, line }) => {
            const out: string[] = [];
            const group = input.closest<HTMLElement>('[role="group"]');
            const [dec, inc] = group
              ? [...group.querySelectorAll<HTMLElement>(':scope > button')]
              : [];
            const field = group?.parentElement;
            const row = field?.parentElement;
            if (!group || !dec || !inc || !field || !row)
              return [`${w}: no add-plate Pairs stepper`];
            const d = dec.getBoundingClientRect();
            const i = input.getBoundingClientRect();
            const p = inc.getBoundingClientRect();
            if (side) {
              const mid = (r: DOMRect) => (r.top + r.bottom) / 2;
              if (Math.abs(mid(d) - mid(i)) > 2 || Math.abs(mid(p) - mid(i)) > 2)
                out.push(`${w}: Pairs is stacked, not side by side`);
              else if (d.right - i.left > 0.5) out.push(`${w}: Pairs input runs under −`);
              else if (i.right - p.left > 0.5) out.push(`${w}: Pairs input runs under +`);
            }
            if (row.scrollWidth - row.clientWidth > 1)
              out.push(
                `${w}: add-plate row overflows by ${String(row.scrollWidth - row.clientWidth)}px`,
              );
            const doc = document.documentElement;
            if (doc.scrollWidth - doc.clientWidth > 1) out.push(`${w}: the page scrolls sideways`);
            const controls = [...row.querySelectorAll<HTMLElement>('input, button')];
            for (const c of controls) {
              if (c.getBoundingClientRect().height < 44)
                out.push(
                  `${w}: ${c.getAttribute('aria-label') ?? c.textContent} is under 44 px tall`,
                );
            }
            // LG-1 fix-check N1 and N2: beside Plate weight, the Pairs box and its label sit on the same lines (the
            // group was 46 px against the text field's 44 px and stood 2 px higher in this bottom-aligned row).
            const weightInput = row.querySelector<HTMLInputElement>('input');
            const [weightLabel, pairsLabel] = [...row.querySelectorAll<HTMLElement>('label')];
            if (weightInput && weightInput !== input && weightLabel && pairsLabel) {
              const wb = weightInput.getBoundingClientRect();
              const gb = group.getBoundingClientRect();
              const sameLine = Math.abs(wb.bottom - gb.bottom) <= 4;
              if (line && !sameLine) out.push(`${w}: Plate weight and Pairs are not on one line`);
              if (sameLine) {
                const step = (a: number, b: number) => Math.abs(a - b) > 0.5;
                if (step(wb.top, gb.top) || step(wb.bottom, gb.bottom))
                  out.push(
                    `${w}: Pairs box ${gb.top.toFixed(1)}-${gb.bottom.toFixed(1)} vs Plate weight ` +
                      `${wb.top.toFixed(1)}-${wb.bottom.toFixed(1)}`,
                  );
                const wl = weightLabel.getBoundingClientRect();
                const pl = pairsLabel.getBoundingClientRect();
                if (step(wl.top, pl.top))
                  out.push(
                    `${w}: Pairs label top ${pl.top.toFixed(1)} vs Plate weight label ${wl.top.toFixed(1)}`,
                  );
              }
            } else out.push(`${w}: no Plate weight field beside Pairs`);
            const add = controls.find((c) => c.textContent.trim() === 'Add plate');
            if (!add) out.push(`${w}: no Add plate button`);
            else if (add.getBoundingClientRect().top - field.getBoundingClientRect().bottom > 16)
              out.push(`${w}: Add plate is not next to or right under the fields`);
            return out;
          },
          { w: where, side: sideBySide, line: oneLine },
        )),
      );
    }
    expect(problems).toEqual([]);
  });

  // LG-1 review N3 and N1 (B16-TRAIN): the geometry behind NumberField.layout.test.tsx's class wiring. A compact field
  // with a unit (the timed-set Duration, "s") stacks below 90px + 4rem: side by side at 150 px, "3600" scrolled
  // inside its input under the old 90px + 3rem breakpoint.
  test('routine editor compact Duration with a unit never clips its digits from 140 to 200 px', async ({
    page,
  }) => {
    test.slow();
    await page.setViewportSize(SIZES[0]);
    await page.goto(`/train/routines/${TIMED_ROUTINE_ID}`);
    const duration = page.getByRole('textbox', { name: /^Duration/ }).first();
    const openSet = page.getByRole('button', { name: /^Set 1/ }).first();
    await expect(duration.or(openSet)).toBeVisible({ timeout: 20_000 });
    if (!(await duration.isVisible())) await openSet.click();
    await expect(duration).toHaveValue('3600');
    await setText(page, 100);
    const problems: string[] = [];
    for (const width of [140, 150, 160, 200]) {
      await duration.evaluate((input, px) => {
        const root = input.closest('[role="group"]')?.parentElement;
        if (!root) return;
        for (const name of ['width', 'min-width', 'max-width'])
          root.style.setProperty(name, `${String(px)}px`);
        root.style.flex = 'none';
      }, width);
      await page.evaluate(
        () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
      );
      problems.push(...(await stepperProblems(page, `Duration at ${String(width)} px`)));
    }
    expect(problems).toEqual([]);
  });

  test('Today workout bar keeps its title readable beside Resume at 200% text', async ({
    page,
  }) => {
    test.slow();
    const problems: string[] = [];
    for (const size of SIZES) {
      await page.setViewportSize(size);
      await page.goto('/');
      const region = page.getByRole('region', { name: 'Active workout and rest timer' }).first();
      await expect(region).toBeVisible({ timeout: 20_000 });
      for (const text of TEXT) {
        await setText(page, text);
        const where = `${String(size.width)}px ${String(text)}%`;
        const title = await region.evaluate((r) => {
          const t = r.querySelector<HTMLElement>('.truncate');
          return t ? { client: t.clientWidth, scroll: t.scrollWidth } : null;
        });
        // The title ("Upper A · 20:00") may only truncate when it is wider than half the bar; it must never be
        // squeezed to a letter or two next to Resume.
        if (!title) problems.push(`${where}: no workout title`);
        else if (title.client < Math.min(title.scroll, 96))
          problems.push(
            `${where}: title squeezed to ${String(title.client)}px of ${String(title.scroll)}px`,
          );
      }
    }
    expect(problems).toEqual([]);
  });
});
