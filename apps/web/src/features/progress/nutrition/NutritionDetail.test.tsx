import { screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { COPY } from '../copy';
import {
  ago,
  freshDb,
  putDiaryDays,
  putDiaryEntry,
  putDayStatus,
  putSettings,
  putWater,
  putWeighIn,
  stubCanvas,
  stubMatchMedia,
} from '../test/helpers';
import { renderProgress } from '../test/render';

const PROFILE = {
  equationSex: 'male',
  birthYearMonth: '1990-01',
  heightCm: 180,
  activityPal: 1.5,
} as const;

describe('/progress/nutrition', () => {
  beforeAll(async () => {
    await Promise.all([
      import('../lazyPages'),
      import('../pages/NutritionPage'),
      import('./NutritionDetail'),
    ]);
  }, 180_000);

  beforeEach(async () => {
    stubCanvas();
    stubMatchMedia();
    await freshDb();
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('asks for at least 3 logged days before showing anything', async () => {
    await putSettings({ profile: PROFILE });
    await putDiaryDays(2, { energyKcal: 2000, proteinG: 120 });
    renderProgress('/progress/nutrition');
    expect(await screen.findByText(COPY.nutrition.emptyTitle)).toBeInTheDocument();
    expect(screen.getByText(COPY.nutrition.empty)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: COPY.nutrition.logFood })).toHaveAttribute(
      'href',
      '/food',
    );
  });

  it('shows days logged, daily averages and a "No data" micronutrient row (never 0)', async () => {
    await putSettings({ profile: PROFILE });
    await putDiaryDays(5, {
      energyKcal: 2000,
      proteinG: 120,
      carbsG: 200,
      fatG: 70,
      sodiumMg: 1500,
    });
    // Today is marked complete, so the window is the full 7 days (an unfinished today is left out).
    await putDayStatus(ago(0), true);
    renderProgress('/progress/nutrition?range=7');
    expect(await screen.findByTestId('nutrition-days-logged')).toHaveTextContent(
      COPY.nutrition.daysLogged(5, 7),
    );
    const averages = screen.getByTestId('nutrition-averages');
    expect(averages).toHaveTextContent(/2,?000/);
    expect(averages).toHaveTextContent(COPY.nutrition.fiber);
    expect(averages).toHaveTextContent(COPY.nutrition.notRecorded);
    expect(screen.getByTestId('micro-basis')).toHaveTextContent(COPY.nutrition.microBasis(5));
    const table = await screen.findByRole('grid', { name: COPY.nutrition.microTitle });
    const potassium = await within(table).findByRole('row', {
      name: new RegExp(COPY.nutrition.micro.potassiumMg),
    });
    expect(potassium).toHaveTextContent(COPY.nutrition.microNoData);
    const sodium = await within(table).findByRole('row', {
      name: new RegExp(COPY.nutrition.micro.sodiumMg),
    });
    expect(sodium).not.toHaveTextContent(COPY.nutrition.microNoData);
  });

  it('[Q3-3-30] leaves an unfinished today out of the charts and says so, and keeps micro averages on one line', async () => {
    await putSettings({ profile: PROFILE });
    await putDiaryDays(5, { energyKcal: 2000, proteinG: 120, sodiumMg: 2796 }, 1);
    // Breakfast only so far: the automatic check would call it complete (above half the usual intake).
    await putDiaryEntry(ago(0), { energyKcal: 1100, proteinG: 40, sodiumMg: 900 });
    const user = userEvent.setup();
    renderProgress('/progress/nutrition?range=7');
    expect(await screen.findByTestId('nutrition-today-left-out')).toHaveTextContent(
      COPY.nutrition.todayLeftOut(false),
    );
    const toggles = await screen.findAllByRole('button', { name: /Show data table/ });
    await user.click(toggles[toggles.length - 1] as HTMLElement);
    const table = await screen.findByRole('grid', { name: /data table/ });
    expect(within(table).getAllByRole('row').slice(1)).toHaveLength(6);
    const micro = await screen.findByRole('grid', { name: COPY.nutrition.microTitle });
    const sodium = await within(micro).findByRole('row', {
      name: new RegExp(COPY.nutrition.micro.sodiumMg),
    });
    const average = within(sodium).getAllByRole('gridcell')[0];
    expect(average).toHaveClass('whitespace-nowrap');
  });

  it('[Q3-3-30] an unfinished today is left out of days logged, averages, water and micronutrients', async () => {
    await putSettings({ profile: PROFILE });
    await putDiaryDays(5, { energyKcal: 2000, proteinG: 120, sodiumMg: 1500 }, 1);
    // A light, unfinished today: counted, it would pull every average down and add a 4,000 ml water day.
    await putDiaryEntry(ago(0), { energyKcal: 600, proteinG: 30, sodiumMg: 300 });
    await putWater(ago(0), 4000);
    await putWater(ago(1), 2000);
    renderProgress('/progress/nutrition?range=7');
    expect(await screen.findByTestId('nutrition-days-logged')).toHaveTextContent(
      COPY.nutrition.daysLogged(5, 6),
    );
    const averages = screen.getByTestId('nutrition-averages');
    const value = (label: string) => within(averages).getByText(label).nextSibling;
    expect(value(COPY.nutrition.energy)).toHaveTextContent(/^2,000 kcal$/);
    expect(value(COPY.nutrition.protein)).toHaveTextContent(/^120 g$/);
    expect(value(COPY.nutrition.water)).toHaveTextContent(/^2,000 ml$/);
    expect(screen.getByTestId('micro-basis')).toHaveTextContent(COPY.nutrition.microBasis(5));
    expect(screen.getByTestId('micro-basis-sodiumMg')).toHaveTextContent(
      COPY.nutrition.microRowBasis(5, 5),
    );
    const micro = await screen.findByRole('grid', { name: COPY.nutrition.microTitle });
    expect(
      await within(micro).findByRole('row', { name: new RegExp(COPY.nutrition.micro.sodiumMg) }),
    ).toHaveTextContent('1,500');
  });

  it('[Q3-3-30] two finished days and an unfinished today ask for 3 days until today is marked complete', async () => {
    await putSettings({ profile: PROFILE });
    await putDiaryDays(3, { energyKcal: 2000, proteinG: 120 });
    renderProgress('/progress/nutrition?range=7');
    expect(await screen.findByText(COPY.nutrition.emptyTitle)).toBeInTheDocument();
    expect(screen.queryByTestId('nutrition-days-logged')).not.toBeInTheDocument();
    // r4: the empty state says why today does not count yet.
    expect(screen.getByTestId('nutrition-today-counts')).toHaveTextContent(
      COPY.nutrition.todayCounts,
    );
    await putDayStatus(ago(0), true);
    expect(await screen.findByTestId('nutrition-days-logged')).toHaveTextContent(
      COPY.nutrition.daysLogged(3, 7),
    );
    expect(screen.queryByTestId('nutrition-today-counts')).not.toBeInTheDocument();
  });

  it('[r4] the leave-out line sits directly under the days-logged line', async () => {
    await putSettings({ profile: PROFILE });
    await putDiaryDays(5, { energyKcal: 2000, proteinG: 120 }, 1);
    await putDiaryEntry(ago(0), { energyKcal: 600, proteinG: 30 });
    renderProgress('/progress/nutrition?range=7');
    const days = await screen.findByTestId('nutrition-days-logged');
    expect(days.nextElementSibling).toBe(screen.getByTestId('nutrition-today-left-out'));
  });

  it('[Q3-3-30] names the one chart left in Numbers-light when today is left out', async () => {
    await putSettings({ numbersLight: true, profile: PROFILE });
    await putDiaryDays(5, { energyKcal: 2000, proteinG: 120 }, 1);
    await putDiaryEntry(ago(0), { energyKcal: 1100, proteinG: 40 });
    renderProgress('/progress/nutrition?range=7');
    expect(await screen.findByTestId('nutrition-today-left-out')).toHaveTextContent(
      COPY.nutrition.todayLeftOut(true),
    );
    expect(COPY.nutrition.todayLeftOut(true)).toMatch(/^The chart and averages /);
  });

  it('[Q3-3-30] plots today once the user marks it complete', async () => {
    await putSettings({ profile: PROFILE });
    await putDiaryDays(5, { energyKcal: 2000, proteinG: 120 }, 1);
    await putDiaryEntry(ago(0), { energyKcal: 1900, proteinG: 110 });
    await putDayStatus(ago(0), true);
    const user = userEvent.setup();
    renderProgress('/progress/nutrition?range=7');
    await screen.findByTestId('nutrition-days-logged');
    const toggles = await screen.findAllByRole('button', { name: /Show data table/ });
    await user.click(toggles[toggles.length - 1] as HTMLElement);
    const table = await screen.findByRole('grid', { name: /data table/ });
    expect(within(table).getAllByRole('row').slice(1)).toHaveLength(7);
    expect(screen.queryByTestId('nutrition-today-left-out')).not.toBeInTheDocument();
  });

  it('averages water over the days that logged some, and keeps a day without water out of the mean', async () => {
    await putSettings({ profile: PROFILE });
    await putDiaryDays(5, { energyKcal: 2000, proteinG: 120 });
    await putDayStatus(ago(0), true);
    await putWater(ago(0), 2500);
    await putWater(ago(0), 1500);
    await putWater(ago(1), 2000);
    await putWater(ago(2), 0.5);
    renderProgress('/progress/nutrition?range=7');
    const averages = await screen.findByTestId('nutrition-averages');
    // Days: 4000, 2000, 0.5 ml logged; the two days without water are missing, not 0: (4000 + 2000 + 0.5) / 3 = 2000.
    expect(within(averages).getByText(COPY.nutrition.water).nextSibling).toHaveTextContent(
      '2,000 ml',
    );
  });

  it('formats the water average in fl oz for a fl oz user', async () => {
    await putSettings({ profile: PROFILE, volume: 'floz' });
    await putDiaryDays(4, { energyKcal: 2000, proteinG: 120 });
    await putDayStatus(ago(0), true);
    await putWater(ago(0), 2000);
    await putWater(ago(1), 2000);
    renderProgress('/progress/nutrition?range=7');
    const averages = await screen.findByTestId('nutrition-averages');
    // Settings load after the first paint: wait for the unit to apply.
    await waitFor(() => {
      expect(within(averages).getByText(COPY.nutrition.water).nextSibling).toHaveTextContent(
        /^68 fl oz$/,
      );
    });
  });

  it('says "Not recorded" for water when no day logged any', async () => {
    await putSettings({ profile: PROFILE });
    await putDiaryDays(4, { energyKcal: 2000, proteinG: 120 });
    renderProgress('/progress/nutrition?range=7');
    const averages = await screen.findByTestId('nutrition-averages');
    expect(within(averages).getByText(COPY.nutrition.water).nextSibling).toHaveTextContent(
      COPY.nutrition.notRecorded,
    );
  });

  it("shows each micronutrient's own basis in its row, with one decimal for iron, and a neutral over-limit cue", async () => {
    await putSettings({ profile: PROFILE });
    for (let i = 4; i >= 0; i -= 1) {
      await putDiaryEntry(ago(i), {
        energyKcal: 2000,
        sodiumMg: 6000,
        ...(i < 2 ? { ironMg: 12 } : {}),
      });
    }
    await putDayStatus(ago(0), true);
    renderProgress('/progress/nutrition?range=7');
    expect(await screen.findByTestId('micro-basis-sodiumMg')).toHaveTextContent(
      COPY.nutrition.microRowBasis(5, 5),
    );
    expect(screen.getByTestId('micro-basis-ironMg')).toHaveTextContent(
      COPY.nutrition.microRowBasis(2, 5),
    );
    expect(screen.getByTestId('micro-basis-potassiumMg')).toHaveTextContent(
      COPY.nutrition.microRowBasis(0, 5),
    );
    const table = screen.getByRole('grid', { name: COPY.nutrition.microTitle });
    expect(await within(table).findByRole('row', { name: /Iron/ })).toHaveTextContent('12.0 mg');
    const over = await screen.findByTestId('micro-over-sodiumMg');
    expect(over).toHaveTextContent(COPY.nutrition.microOver);
    expect(over.className).toContain('text-nutrition-over-text');
    expect(over.className).not.toMatch(/danger|warning|red/);
    expect(screen.queryByTestId('micro-over-ironMg')).not.toBeInTheDocument();
  });

  it('changes the window from the range control and writes it to the URL', async () => {
    const user = userEvent.setup();
    await putSettings({ profile: PROFILE });
    await putDiaryDays(4, { energyKcal: 2100, proteinG: 130 });
    await putDayStatus(ago(0), true);
    const { router } = renderProgress('/progress/nutrition');
    expect(await screen.findByTestId('nutrition-days-logged')).toHaveTextContent(
      COPY.nutrition.daysLogged(4, 30),
    );
    const group = screen.getByRole('radiogroup', { name: COPY.nutrition.rangeLabel });
    await user.click(within(group).getByRole('radio', { name: /^7/ }));
    // Wait on the live element: the header re-renders while the new window loads.
    await waitFor(
      () => {
        expect(screen.getByTestId('nutrition-days-logged')).toHaveTextContent(
          COPY.nutrition.daysLogged(4, 7),
        );
      },
      { timeout: 5000 },
    );
    expect(router.state.location.search).toMatchObject({ range: 7 });
    await user.click(within(group).getByRole('radio', { name: /^90/ }));
    await waitFor(
      () => {
        expect(screen.getByTestId('nutrition-days-logged')).toHaveTextContent(
          COPY.nutrition.daysLogged(4, 90),
        );
      },
      { timeout: 5000 },
    );
  });

  it('falls back to the default window for an unknown range in the URL', async () => {
    await putSettings({ profile: PROFILE });
    await putDiaryDays(4, { energyKcal: 2100, proteinG: 130 });
    await putDayStatus(ago(0), true);
    renderProgress('/progress/nutrition?range=abc');
    expect(await screen.findByTestId('nutrition-days-logged')).toHaveTextContent(
      COPY.nutrition.daysLogged(4, 30),
    );
  });

  it('asks for the missing profile details before estimating expenditure', async () => {
    await putSettings({});
    await putDiaryDays(4, { energyKcal: 2100, proteinG: 130 });
    renderProgress('/progress/nutrition');
    const needs = await screen.findByTestId('expenditure-needs-profile');
    expect(needs).toHaveTextContent(COPY.nutrition.expenditureIncompleteProfile);
    expect(screen.getByRole('link', { name: COPY.openTargets })).toHaveAttribute(
      'href',
      '/targets',
    );
  });

  it('asks for a weigh-in too when the profile is complete but nothing was weighed', async () => {
    await putSettings({ profile: PROFILE });
    await putDiaryDays(4, { energyKcal: 2100, proteinG: 130 });
    renderProgress('/progress/nutrition');
    expect(await screen.findByTestId('expenditure-needs-profile')).toBeInTheDocument();
  });

  it('declines to estimate for someone under 18', async () => {
    await putSettings({ profile: { ...PROFILE, birthYearMonth: '2012-01' } });
    await putWeighIn(ago(1), 60);
    await putDiaryDays(4, { energyKcal: 2100, proteinG: 130 });
    renderProgress('/progress/nutrition');
    expect(await screen.findByText(COPY.nutrition.expenditureUnderAge)).toBeInTheDocument();
    expect(screen.queryByTestId('expenditure-estimate')).not.toBeInTheDocument();
  });

  it('explains the published formula during pregnancy and lactation', async () => {
    for (const lifeStage of ['pregnancyT2', 'lactation0to6'] as const) {
      await freshDb();
      await putSettings({ profile: { ...PROFILE, lifeStage } });
      await putWeighIn(ago(1), 70);
      await putDiaryDays(4, { energyKcal: 2300, proteinG: 130 });
      const { unmount } = renderProgress('/progress/nutrition');
      expect(await screen.findByText(COPY.nutrition.expenditureSuspended)).toBeInTheDocument();
      expect(screen.getByTestId('expenditure-estimate')).toHaveTextContent(/±.*kcal\/day/);
      unmount();
    }
  });

  it('says what is still needed while the adaptive estimate warms up', async () => {
    await putSettings({ profile: PROFILE });
    await putWeighIn(ago(1), 82);
    await putDiaryDays(4, { energyKcal: 2100, proteinG: 130 });
    renderProgress('/progress/nutrition');
    expect(await screen.findByTestId('expenditure-warmup')).toHaveTextContent(
      /to unlock adaptive expenditure/,
    );
  });

  it('says how many more days of logging are needed on day 10 of daily logging', async () => {
    await putSettings({ profile: PROFILE });
    for (let i = 9; i >= 0; i -= 1) await putWeighIn(ago(i), 82);
    await putDiaryDays(10, { energyKcal: 2100, proteinG: 130 });
    renderProgress('/progress/nutrition');
    const warmup = await screen.findByTestId('expenditure-warmup');
    expect(warmup.textContent).toMatch(
      /^Keep logging for \d+ more days? to unlock adaptive expenditure$/,
    );
    expect(warmup.textContent).not.toMatch(/Log\s{2}/);
  });

  it('shows an estimate with its uncertainty once weight and food histories are long enough', async () => {
    await putSettings({ profile: PROFILE });
    for (let i = 40; i >= 0; i -= 1) await putWeighIn(ago(i), 85 - (40 - i) * 0.03);
    await putDiaryDays(41, { energyKcal: 2300, proteinG: 130 });
    renderProgress('/progress/nutrition?range=90');
    const estimate = await screen.findByTestId('expenditure-estimate');
    expect(estimate).toHaveTextContent(/kcal\/day/);
    expect(estimate).toHaveTextContent(/±/);
  });

  it('hides every energy figure and the expenditure card in Numbers-light', async () => {
    await putSettings({ numbersLight: true, profile: PROFILE });
    await putWeighIn(ago(1), 82);
    await putDiaryDays(5, { energyKcal: 2000, proteinG: 120, carbsG: 200, fatG: 70 });
    renderProgress('/progress/nutrition');
    expect(await screen.findByText(COPY.nutrition.numbersLightNote)).toBeInTheDocument();
    expect(screen.queryByTestId('adaptive-expenditure')).not.toBeInTheDocument();
    expect(screen.queryByTestId('expenditure-estimate')).not.toBeInTheDocument();
    const text = document.body.textContent;
    expect(text).not.toMatch(/kcal|kJ/);
  });
});
