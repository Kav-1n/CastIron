import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { COPY } from '../copy';
import {
  ago,
  freshDb,
  putDiaryDays,
  putSettings,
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
    renderProgress('/progress/nutrition?range=7');
    expect(await screen.findByTestId('nutrition-days-logged')).toHaveTextContent(
      COPY.nutrition.daysLogged(5, 7),
    );
    const averages = screen.getByTestId('nutrition-averages');
    expect(averages).toHaveTextContent(/2,?000/);
    expect(averages).toHaveTextContent(COPY.nutrition.fiber);
    expect(averages).toHaveTextContent(COPY.nutrition.notRecorded);
    expect(screen.getByTestId('micro-basis')).toHaveTextContent(COPY.nutrition.microBasis(5, 5));
    const table = await screen.findByRole('grid', { name: COPY.nutrition.microTitle });
    const potassium = within(table).getByRole('row', {
      name: new RegExp(COPY.nutrition.micro.potassiumMg),
    });
    expect(potassium).toHaveTextContent(COPY.nutrition.microNoData);
    const sodium = within(table).getByRole('row', {
      name: new RegExp(COPY.nutrition.micro.sodiumMg),
    });
    expect(sodium).not.toHaveTextContent(COPY.nutrition.microNoData);
  });

  it('changes the window from the range control and writes it to the URL', async () => {
    const user = userEvent.setup();
    await putSettings({ profile: PROFILE });
    await putDiaryDays(4, { energyKcal: 2100, proteinG: 130 });
    const { router } = renderProgress('/progress/nutrition');
    expect(await screen.findByTestId('nutrition-days-logged')).toHaveTextContent(
      COPY.nutrition.daysLogged(4, 30),
    );
    const group = screen.getByRole('radiogroup', { name: COPY.nutrition.rangeLabel });
    await user.click(within(group).getByRole('radio', { name: /^7/ }));
    expect(await screen.findByText(COPY.nutrition.daysLogged(4, 7))).toBeInTheDocument();
    expect(router.state.location.search).toMatchObject({ range: 7 });
    await user.click(within(group).getByRole('radio', { name: /^90/ }));
    expect(await screen.findByText(COPY.nutrition.daysLogged(4, 90))).toBeInTheDocument();
  });

  it('falls back to the default window for an unknown range in the URL', async () => {
    await putSettings({ profile: PROFILE });
    await putDiaryDays(4, { energyKcal: 2100, proteinG: 130 });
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
