import { screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { COPY } from '../copy';
import {
  BENCH_ID,
  PRESS_ID,
  ROW_ID,
  SQUAT_ID,
  ago,
  freshDb,
  putSession,
  putSettings,
  putWeighIn,
  seedCatalog,
  seedFullStrength,
  stubCanvas,
  stubMatchMedia,
} from '../test/helpers';
import { renderProgress } from '../test/render';

describe('/progress/strength', () => {
  beforeAll(async () => {
    await Promise.all([
      import('../lazyPages'),
      import('../pages/StrengthPage'),
      import('./StrengthDetail'),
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

  it('shows the empty state with the lifts that start the score', async () => {
    await seedCatalog();
    await putSettings({ profile: { equationSex: 'male' } });
    renderProgress('/progress/strength');
    expect(
      await screen.findByRole('heading', { level: 1, name: COPY.strength.pageTitle }),
    ).toBeInTheDocument();
    expect(await screen.findByText(COPY.strength.noLiftsTitle)).toBeInTheDocument();
    const list = screen.getByTestId('anchor-list');
    expect(within(list).getAllByRole('listitem')).toHaveLength(7);
    expect(screen.getAllByText(COPY.estimateBadge).length).toBeGreaterThan(0);
  });

  it('shows Building with the groups scored, never a level, and explains that a new group cannot lower the score', async () => {
    await seedCatalog();
    await putSettings({ profile: { equationSex: 'male' } });
    await putWeighIn(ago(20), 80);
    await putSession(ago(5), SQUAT_ID, 140, 5);
    await putSession(ago(4), BENCH_ID, 100, 5);
    await putSession(ago(3), ROW_ID, 90, 5);
    await putSession(ago(2), PRESS_ID, 60, 5);
    renderProgress('/progress/strength');
    const summary = await screen.findByTestId('strength-summary');
    expect(summary).toHaveTextContent(/Building · 4\/5 groups/);
    expect(summary).not.toHaveTextContent(/Beginner|Novice|Intermediate|Advanced|Elite/);
    expect(screen.getByText(COPY.strength.buildingHint)).toBeInTheDocument();
  });

  it('shows a level at 5 of 5 groups, the group breakdown, the weekly table and the explanation', async () => {
    await seedFullStrength();
    renderProgress('/progress/strength');
    const summary = await screen.findByTestId('strength-summary');
    expect(summary).toHaveTextContent(/Beginner|Novice|Intermediate|Advanced|Elite/);
    expect(summary).not.toHaveTextContent('Building');
    for (const group of ['legs', 'back', 'chest', 'shoulders', 'arms']) {
      expect(await screen.findByTestId(`group-${group}`)).toBeInTheDocument();
    }
    expect(screen.getByText(COPY.strength.explainTitle)).toBeInTheDocument();
    expect(screen.getByText(COPY.strength.thresholdsTitle)).toBeInTheDocument();
    expect(screen.getAllByRole('grid').length).toBeGreaterThan(0);
  });

  it('offers a weigh-in link when there is none, and the score is not zero', async () => {
    await seedCatalog();
    await putSettings({ profile: { equationSex: 'male' } });
    await putSession(ago(3), BENCH_ID, 100, 5);
    renderProgress('/progress/strength');
    expect(await screen.findByText(COPY.strength.noWeighInTitle)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: COPY.strength.logWeighIn })).toHaveAttribute(
      'href',
      '/body',
    );
    expect(screen.queryByTestId('strength-summary')).not.toBeInTheDocument();
  });

  it('asks for a male or female curve when none is set, linking to Targets', async () => {
    await seedCatalog();
    await putWeighIn(ago(20), 80);
    await putSession(ago(3), BENCH_ID, 100, 5);
    renderProgress('/progress/strength');
    expect(await screen.findByText(COPY.strength.noSexTitle)).toBeInTheDocument();
    expect(screen.getByRole('link', { name: COPY.openTargets })).toHaveAttribute(
      'href',
      '/targets',
    );
  });

  it.each([
    ['no sex set', undefined],
    ['sex set to neither', 'neither' as const],
  ])('names the real reason in the weekly history when %s', async (_name, sex) => {
    await seedCatalog();
    await putWeighIn(ago(20), 80);
    await putSettings(sex ? { profile: { equationSex: sex } } : {});
    await putSession(ago(3), BENCH_ID, 100, 5);
    renderProgress('/progress/strength');
    const table = await screen.findByRole('grid', { name: COPY.strength.chartTitle });
    const rows = (await within(table).findAllByRole('row')).slice(1);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row).toHaveTextContent(COPY.strength.gapWeekNoSex);
      expect(row).not.toHaveTextContent(COPY.strength.gapWeek);
    }
  });

  it('keeps "No weigh-in yet" for weeks that really have no weigh-in', async () => {
    await seedCatalog();
    await putSettings({ profile: { equationSex: 'male' } });
    await putSession(ago(3), BENCH_ID, 100, 5);
    renderProgress('/progress/strength');
    const table = await screen.findByRole('grid', { name: COPY.strength.chartTitle });
    const rows = (await within(table).findAllByRole('row')).slice(1);
    expect(rows.length).toBeGreaterThan(0);
    for (const row of rows) {
      expect(row).toHaveTextContent(COPY.strength.gapWeek);
    }
  });

  it('[Q3-3-29] shows the last 8 weeks of history with Show all, and dates without a 2-digit year', async () => {
    await seedFullStrength();
    await putSession(ago(120), BENCH_ID, 80, 5);
    const user = userEvent.setup();
    renderProgress('/progress/strength');
    const table = await screen.findByRole('grid', { name: COPY.strength.chartTitle });
    await within(table).findAllByRole('row');
    expect(within(table).getAllByRole('row').slice(1)).toHaveLength(8);
    const showAll = screen.getByRole('button', { name: /^Show all \d+ weeks$/ });
    expect(showAll).toHaveAttribute('aria-expanded', 'false');
    const weeks = Number(/\d+/.exec(showAll.textContent)?.[0]);
    expect(weeks).toBeGreaterThan(8);
    await user.click(showAll);
    expect(within(table).getAllByRole('row').slice(1)).toHaveLength(weeks);
    const less = screen.getByRole('button', { name: COPY.strength.historyShowRecent(8) });
    expect(less).toHaveAttribute('aria-expanded', 'true');
    for (const row of within(table).getAllByRole('row').slice(1)) {
      const week = row.querySelector('[role="rowheader"], [role="gridcell"]');
      // "Dec 6" this year, "Dec 6, 2025" before it: never "Dec 6, 25".
      expect(week?.textContent).toMatch(/^[A-Z][a-z]{2} \d{1,2}(, \d{4})?$/);
    }
    // The table grows in place; it is not a scroller of its own.
    expect(table.closest('[style*="max-height"]')).toBeNull();
    await user.click(less);
    expect(within(table).getAllByRole('row').slice(1)).toHaveLength(8);
  });

  it('switches the range and writes it to the URL', async () => {
    await seedFullStrength();
    const user = userEvent.setup();
    const { router } = renderProgress('/progress/strength');
    await screen.findByTestId('strength-summary');
    const group = await screen.findByRole('radiogroup', { name: /time range/ });
    const one = within(group).getByRole('radio', { name: COPY.range.oneYear });
    await user.click(one);
    expect(one).toBeChecked();
    expect(router.state.location.search).toMatchObject({ range: '1y' });
  });

  it('gives the chart a text summary and a table toggle', async () => {
    await seedFullStrength();
    renderProgress('/progress/strength');
    await screen.findByTestId('strength-summary');
    const chart = await screen.findByRole('img', {
      name: /Strength Score (stayed at|went from|\d+ this week)/,
    });
    expect(chart).toBeInTheDocument();
    const user = userEvent.setup();
    const toggle = await screen.findByRole('button', { name: /Show data table/ });
    await user.click(toggle);
    expect(
      await screen.findByRole('grid', { name: 'Strength Score over time data table' }),
    ).toBeInTheDocument();
  });
});
