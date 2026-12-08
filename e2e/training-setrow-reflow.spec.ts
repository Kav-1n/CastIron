import { seedRecords } from './support/seed';
import { expect, test } from './support/test';

const WORKOUT_ID = '00000000-0000-4000-8000-00000000b601';
const SLOT_KEY = '00000000-0000-4000-8000-00000000b602';
const SET_ID = '00000000-0000-4000-8000-00000000b603';

const CONTAINER_WIDTHS = [722, 332, 306, 280] as const;
const FONT_SCALES = Array.from({ length: 18 }, (_, i) => Number((0.875 + i * 0.125).toFixed(3)));

test.describe('SetRow container-query reflow (components.md §4.5)', () => {
  test('[TR-3] real SetRow inside .set-list has zero horizontal overflow across 4 container widths and 0.875x-3.0x font scales', async ({
    page,
  }) => {
    test.slow();
    await page.setViewportSize({ width: 1024, height: 900 });

    await seedRecords(page, {
      workouts: [
        {
          id: WORKOUT_ID,
          day: '2026-12-06',
          startedAt: Date.parse('2026-12-06T10:00:00Z'),
          endedAt: null,
          status: 'active',
          name: 'Reflow Check',
          routineId: null,
          programId: null,
          programDayIndex: null,
          isDeload: false,
          notes: '',
          readiness: null,
          bodyweight: { value: 80, unit: 'kg' },
          exercises: [
            {
              key: SLOT_KEY,
              exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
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
        {
          id: SET_ID,
          workoutId: WORKOUT_ID,
          exerciseKey: SLOT_KEY,
          exerciseId: 'fx:Barbell_Bench_Press_-_Medium_Grip',
          order: 1000,
          kind: 'working',
          weight: { value: 102.5, unit: 'kg' },
          reps: 12,
          rir: 2,
          rpe: null,
          durationSec: null,
          distance: null,
          side: null,
          completedAt: null,
          pain: false,
          note: '',
        },
      ],
    });

    await page.goto(`/train/workout/${WORKOUT_ID}`);
    const setList = page.locator('.set-list').first();
    await expect(setList).toBeVisible({ timeout: 15_000 });
    await expect(setList.locator('[data-ui="set-row"]').first()).toBeVisible();

    const failures = await page.evaluate(
      ({ widths, scales }) => {
        const list = document.querySelector<HTMLElement>('.set-list');
        if (!list) return ['Missing .set-list'];
        const bad: string[] = [];
        const origListWidth = list.style.width;
        const origListMaxWidth = list.style.maxWidth;
        const origRootFontSize = document.documentElement.style.fontSize;

        for (const width of widths) {
          list.style.width = `${String(width)}px`;
          list.style.maxWidth = `${String(width)}px`;

          for (const scale of scales) {
            document.documentElement.style.fontSize = `${String(16 * scale)}px`;
            // Force layout flush
            list.getBoundingClientRect();

            const listRect = list.getBoundingClientRect();
            const rows = list.querySelectorAll<HTMLElement>('[data-ui="set-row"]');
            if (rows.length === 0) {
              bad.push(`w=${String(width)} s=${String(scale)}: no set rows`);
              continue;
            }
            for (const row of rows) {
              if (row.scrollWidth > row.clientWidth + 1) {
                bad.push(
                  `w=${String(width)} s=${String(scale)}: row scrollWidth ${String(row.scrollWidth)} > clientWidth ${String(row.clientWidth)}`,
                );
              }
              const rowRect = row.getBoundingClientRect();
              if (rowRect.right > listRect.right + 1.5) {
                bad.push(
                  `w=${String(width)} s=${String(scale)}: row right ${String(rowRect.right)} > list right ${String(listRect.right)}`,
                );
              }
            }
          }
        }

        list.style.width = origListWidth;
        list.style.maxWidth = origListMaxWidth;
        document.documentElement.style.fontSize = origRootFontSize;
        return bad;
      },
      { widths: [...CONTAINER_WIDTHS], scales: FONT_SCALES },
    );

    expect(failures).toEqual([]);
  });
});
