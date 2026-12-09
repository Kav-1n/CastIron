import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DailyTargets } from '@castiron/core/schema';
import { upsertByKey } from '@/db';
import type { NutrientSum, SummaryKey } from '../format';
import { MacroSummary, energyParts, energyRingLabel, totalsLine } from '../components/MacroSummary';
import {
  COMPLETENESS_TOOLTIP,
  CompletenessPill,
  PILL_TEXT,
  pillState,
  type DayCompleteness,
} from './CompletenessPill';

// These jsdom suites render full screens with React Aria; under a loaded CI machine a single
// interaction test can exceed the 5 s default, so allow more time per test in this file.
vi.setConfig({ testTimeout: 20_000 });

vi.mock('@/db', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  upsertByKey: vi.fn(() => Promise.resolve()),
}));

vi.mock('@/ui/Toast', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  pushToast: vi.fn(),
}));

const TARGETS = {
  energyKcal: 2200,
  proteinG: 150,
  carbsG: 250,
  fatG: 70,
  fiberG: 30,
} as DailyTargets;

function sums(values: Partial<Record<SummaryKey, number | null>>): Record<SummaryKey, NutrientSum> {
  const one = (value: number | null | undefined): NutrientSum =>
    value === null || value === undefined
      ? { sum: 0, known: 0, unknown: 1 }
      : { sum: value, known: 1, unknown: 0 };
  return {
    energyKcal: one(values.energyKcal),
    proteinG: one(values.proteinG),
    carbsG: one(values.carbsG),
    fatG: one(values.fatG),
    fiberG: one(values.fiberG),
  };
}

beforeEach(() => {
  vi.mocked(upsertByKey).mockClear();
});

afterEach(() => {
  cleanup();
});

describe('nutrition/MacroSummary text', () => {
  it('splits formatted energy into value and unit', () => {
    expect(energyParts(1560, 'kcal')).toEqual({ value: '1,560', unit: 'kcal' });
    expect(energyParts(1000, 'kj').unit).toBe('kJ');
  });

  it('names the ring with consumed, target and what is left or over', () => {
    expect(energyRingLabel(1560, 2200, 'kcal')).toBe(
      'Calories: 1,560 of 2,200 kilocalories consumed, 640 remaining',
    );
    expect(energyRingLabel(2400, 2200, 'kcal')).toBe(
      'Calories: 2,400 of 2,200 kilocalories consumed, over by 200 kilocalories',
    );
    expect(energyRingLabel(100, 200, 'kj')).toMatch(/^Energy: .* kilojoules consumed/);
  });

  it('shows a dash for values nobody logged, and drops energy when numbers-light', () => {
    const totals = sums({ energyKcal: 1840, proteinG: 148, carbsG: null, fatG: 56 });
    expect(totalsLine(totals, 'kcal', false)).toBe('1,840 kcal · 148 g P · — C · 56 g F · — fiber');
    expect(totalsLine({ ...totals, fiberG: sums({ fiberG: 21 }).fiberG }, 'kcal', true)).toBe(
      '148 g P · — C · 56 g F · 21 g fiber',
    );
    expect(totalsLine(sums({}), 'kcal', false)).toBe('— kcal · — P · — C · — F · — fiber');
  });
});

describe('nutrition/MacroSummary', () => {
  it('shows totals only when targets are off', () => {
    const { container } = render(
      <MacroSummary
        totals={sums({ energyKcal: 500, proteinG: 20, carbsG: 50, fatG: 10 })}
        targets={null}
        energyUnit="kcal"
        numbersLight={false}
        showRemaining
      />,
    );
    expect(screen.getByText('Targets are off. Showing totals only.')).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    const nowrapTexts = [...container.querySelectorAll('span.whitespace-nowrap')].map(
      (el) => el.textContent,
    );
    expect(nowrapTexts).toEqual(['500 kcal', '20 g P', '50 g C', '10 g F', '— fiber']);
    expect(screen.getByTestId('macro-summary').textContent).toMatch(/\b20 g\b/);
  });

  it('shows what is left, then what was consumed, and toggles', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    const totals = sums({ energyKcal: 1560, proteinG: 160, carbsG: 100, fatG: 20, fiberG: 10 });
    const { rerender } = render(
      <MacroSummary
        totals={totals}
        targets={TARGETS}
        energyUnit="kcal"
        numbersLight={false}
        showRemaining
        onShowRemainingChange={onChange}
      />,
    );
    expect(screen.getByRole('img', { name: /640 remaining/ })).toBeInTheDocument();
    expect(screen.getByText('kcal left')).toBeInTheDocument();
    expect(screen.getByText('+10 g above')).toBeInTheDocument();
    expect(screen.getByText('150 g left')).toBeInTheDocument();
    expect(screen.getAllByRole('meter')).toHaveLength(4);

    await user.click(screen.getByRole('radio', { name: 'Consumed' }));
    expect(onChange).toHaveBeenCalledWith(false);

    rerender(
      <MacroSummary
        totals={totals}
        targets={TARGETS}
        energyUnit="kcal"
        numbersLight={false}
        showRemaining={false}
      />,
    );
    expect(screen.getByText('/ 2,200 kcal')).toBeInTheDocument();
    expect(screen.queryByText('150 g left')).not.toBeInTheDocument();
    expect(screen.getByText('+10 g above')).toBeInTheDocument();
    expect(screen.queryByRole('radio', { name: 'Remaining' })).not.toBeInTheDocument();
  });

  it('says how far over the energy target the day is', () => {
    render(
      <MacroSummary
        totals={sums({ energyKcal: 2500, proteinG: 0, carbsG: 0, fatG: 0, fiberG: 0 })}
        targets={TARGETS}
        energyUnit="kcal"
        numbersLight={false}
        showRemaining
      />,
    );
    expect(screen.getByText('300')).toBeInTheDocument();
    expect(screen.getByText('kcal over')).toBeInTheDocument();
  });

  it('hides all energy but keeps fiber when numbers-light', async () => {
    const onChange = vi.fn();
    const user = userEvent.setup();
    render(
      <MacroSummary
        totals={sums({ energyKcal: 1500, proteinG: 90, carbsG: 100, fatG: 40, fiberG: 20 })}
        targets={TARGETS}
        energyUnit="kcal"
        numbersLight
        showRemaining
        onShowRemainingChange={onChange}
        className="mt-2"
      />,
    );
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
    expect(screen.queryByText(/kcal/)).not.toBeInTheDocument();
    expect(screen.getAllByRole('meter')).toHaveLength(4);
    expect(screen.getByText('Fiber')).toBeInTheDocument();
    await user.click(screen.getByRole('radio', { name: 'Consumed' }));
    expect(onChange).toHaveBeenCalledWith(false);
  });

  it('uses container-query stacking and plain ASCII spaces with nowrap classes (Q4-BUG-4, n4)', () => {
    const { container } = render(
      <MacroSummary
        totals={sums({ energyKcal: 1560, proteinG: 94, carbsG: 193, fatG: 24, fiberG: 19 })}
        targets={TARGETS}
        energyUnit="kcal"
        numbersLight={false}
        showRemaining
        onShowRemainingChange={vi.fn()}
      />,
    );
    const root = screen.getByTestId('macro-summary');
    // Class-name sanity check only; the E2E layout tests in nutrition-layout.spec.ts carry the real guard (B16 n5).
    expect(root.className).toContain('@container');
    expect(root.innerHTML).toContain('@[16rem]:flex-row');
    expect(root.innerHTML).not.toContain('min-[360px]:flex-row');
    expect(container.textContent).not.toContain('\u00a0');
  });
});

function completeness(
  auto: DayCompleteness['auto'],
  manual: boolean | null,
  effective: DayCompleteness['effective'] = auto,
): DayCompleteness {
  return { auto, manual, effective };
}

describe('nutrition/CompletenessPill (NU-6)', () => {
  it('maps the day to a pill state', () => {
    expect(pillState(undefined)).toBeNull();
    expect(pillState(completeness('unlogged', null))).toBeNull();
    expect(pillState(completeness('complete', false, 'incomplete'))).toBe('markedIncomplete');
    expect(pillState(completeness('complete', null))).toBe('complete');
    expect(pillState(completeness('incomplete', true, 'complete'))).toBe('complete');
    expect(pillState(completeness('incomplete', null))).toBe('looksIncomplete');
  });

  it('renders nothing for a day with nothing logged', () => {
    const { container } = render(
      <CompletenessPill day="2026-12-06" completeness={completeness('unlogged', null)} />,
    );
    expect(container).toBeEmptyDOMElement();
  });

  it('confirms a day that looks incomplete', async () => {
    const user = userEvent.setup();
    render(<CompletenessPill day="2026-12-06" completeness={completeness('incomplete', null)} />);
    const pill = screen.getByRole('button', { name: PILL_TEXT.looksIncomplete });
    expect(pill).toHaveAttribute('title', COMPLETENESS_TOOLTIP);
    await user.click(pill);
    const dialog = await screen.findByRole('dialog', { name: 'Is this day complete?' });
    expect(dialog).toHaveTextContent('Castiron currently counts this day as incomplete.');
    expect(screen.getByRole('radio', { name: /Decide automatically/ })).toBeChecked();
    await user.click(screen.getByRole('radio', { name: /^Complete/ }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(upsertByKey).toHaveBeenCalledWith('dayStatus', '2026-12-06', { complete: true });
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('starts from the manual choice and can return to automatic', async () => {
    const user = userEvent.setup();
    render(
      <CompletenessPill
        day="2026-12-05"
        completeness={completeness('complete', false, 'incomplete')}
      />,
    );
    await user.click(screen.getByRole('button', { name: PILL_TEXT.markedIncomplete }));
    expect(await screen.findByRole('radio', { name: /^Incomplete/ })).toBeChecked();
    expect(screen.getByRole('dialog')).toHaveTextContent(
      'Castiron currently counts this day as complete.',
    );
    await user.click(screen.getByRole('radio', { name: /Decide automatically/ }));
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(upsertByKey).toHaveBeenCalledWith('dayStatus', '2026-12-05', { complete: null });
    });
  });

  it('closes without saving on Cancel', async () => {
    const user = userEvent.setup();
    render(<CompletenessPill day="2026-12-06" completeness={completeness('complete', true)} />);
    await user.click(screen.getByRole('button', { name: PILL_TEXT.complete }));
    expect(await screen.findByRole('radio', { name: /^Complete/ })).toBeChecked();
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(upsertByKey).not.toHaveBeenCalled();
  });
});
