import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { DiaryEntry, NutritionSnapshot } from '@castiron/core/schema';
import { SAVED_MEAL_ITEMS_MAX } from '@castiron/core/schema';
import { defaultSettings } from '@/db';
import {
  SAVE_MEAL_PROBLEM_TEXT,
  copyEntries,
  deleteEntries,
  entryInput,
  moveEntries,
  saveMeal,
} from '../data';
import { BulkBar } from './BulkBar';
import { DAY_PICKER_RANGE, nearbyDays } from './DayPickerDialog';

// These jsdom suites render full screens with React Aria; under a loaded CI machine a single
// interaction test can exceed the 5 s default, so allow more time per test in this file.
vi.setConfig({ testTimeout: 20_000 });

vi.mock('../data', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  copyEntries: vi.fn(() => Promise.resolve(['n1'])),
  moveEntries: vi.fn(() => Promise.resolve(true)),
  deleteEntries: vi.fn(() => Promise.resolve(true)),
  saveMeal: vi.fn(() => Promise.resolve(true)),
}));

const DAY = '2026-12-06';
const sections = defaultSettings().diary.sections;

function entry(id: string, sectionIndex: number): DiaryEntry {
  const snapshot = {
    foodKey: `usda:${id}`,
    source: 'usda',
    name: `Food ${id}`,
    brand: null,
    qty: 100,
    unit: 'g',
    portionLabel: null,
    per: { amount: 100, unit: 'g', nutrients: { energyKcal: 100 } },
    resolvedQty: 100,
    portions: [],
    totals: { energyKcal: 100 },
  } as NutritionSnapshot;
  const input = entryInput(
    snapshot,
    { day: DAY, sectionId: sections[sectionIndex]?.id ?? null, loggedAt: 1 },
    id,
  );
  return { ...input, v: 1, deleted: false, updatedAt: 1 } as unknown as DiaryEntry;
}

const onDone = vi.fn();

function renderBar(selected: readonly DiaryEntry[]) {
  return render(
    <BulkBar selected={selected} day={DAY} today={DAY} sections={sections} onDone={onDone} />,
  );
}

beforeEach(() => {
  onDone.mockClear();
  vi.mocked(copyEntries).mockClear();
  vi.mocked(moveEntries).mockClear();
  vi.mocked(deleteEntries).mockClear();
  vi.mocked(saveMeal).mockClear();
});

afterEach(() => {
  cleanup();
});

describe('nutrition/DayPickerDialog days', () => {
  it('offers two weeks either side, with or without the day itself', () => {
    expect(nearbyDays(DAY, true)).toHaveLength(DAY_PICKER_RANGE * 2 + 1);
    expect(nearbyDays(DAY, false)).not.toContain(DAY);
    expect(nearbyDays(DAY, false)[0]).toBe('2026-11-22');
  });
});

describe('nutrition/BulkBar (NU-8)', () => {
  it('copies the selection in one write and clears it', async () => {
    const user = userEvent.setup();
    const selected = [entry('a', 0), entry('b', 0)];
    renderBar(selected);
    expect(screen.getByRole('region', { name: 'Selected foods' })).toHaveTextContent('2 selected');
    await user.click(screen.getByRole('button', { name: 'Copy to…' }));
    const dialog = await screen.findByRole('dialog', { name: 'Copy 2 foods to…' });
    await user.click(within(dialog).getByRole('button', { name: 'Copy' }));
    await waitFor(() => {
      expect(copyEntries).toHaveBeenCalledWith(
        selected,
        { day: DAY, sectionId: sections[0]?.id },
        expect.stringContaining(sections[0]?.name ?? ''),
      );
    });
    await waitFor(() => {
      expect(onDone).toHaveBeenCalledTimes(1);
    });
  });

  it('moves foods from mixed sections, defaulting to the first section', async () => {
    const user = userEvent.setup();
    const selected = [entry('a', 0), entry('b', 2)];
    renderBar(selected);
    await user.click(screen.getByRole('button', { name: 'Move' }));
    const dialog = await screen.findByRole('dialog', { name: 'Move 2 foods' });
    await user.click(within(dialog).getByRole('button', { name: 'Move' }));
    await waitFor(() => {
      expect(moveEntries).toHaveBeenCalledWith(
        selected,
        { day: DAY, sectionId: sections[0]?.id },
        expect.stringContaining(sections[0]?.name ?? ''),
      );
    });
    expect(onDone).toHaveBeenCalled();
  });

  it('keeps the dialog open when a write fails, and cancels', async () => {
    vi.mocked(moveEntries).mockResolvedValueOnce(false);
    const user = userEvent.setup();
    renderBar([entry('a', 1)]);
    await user.click(screen.getByRole('button', { name: 'Move' }));
    const dialog = await screen.findByRole('dialog', { name: 'Move 1 food' });
    await user.click(within(dialog).getByRole('button', { name: 'Move' }));
    await waitFor(() => {
      expect(moveEntries).toHaveBeenCalled();
    });
    expect(onDone).not.toHaveBeenCalled();
    await user.click(within(dialog).getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
  });

  it('saves a named meal and asks for a name first', async () => {
    const user = userEvent.setup();
    const selected = [entry('a', 1), entry('b', 1)];
    renderBar(selected);
    await user.click(screen.getByRole('button', { name: 'Save as meal' }));
    const dialog = await screen.findByRole('dialog', { name: 'Save as meal' });
    expect(dialog).toHaveTextContent('2 foods, saved with their amounts.');
    await user.click(within(dialog).getByRole('button', { name: 'Save meal' }));
    expect(within(dialog).getByText('Give the meal a name.')).toBeInTheDocument();
    const field = within(dialog).getByRole('textbox', { name: 'Meal name' });
    await user.click(field);
    await user.paste('x'.repeat(201));
    await user.click(within(dialog).getByRole('button', { name: 'Save meal' }));
    expect(within(dialog).getByText('Keep the name under 200 characters.')).toBeInTheDocument();
    await user.clear(field);
    await user.type(field, '  Lunch box {Enter}');
    await waitFor(() => {
      expect(saveMeal).toHaveBeenCalledWith('Lunch box', selected, sections[1]?.id);
    });
    await waitFor(() => {
      expect(onDone).toHaveBeenCalledTimes(1);
    });
  });

  it('explains why a selection cannot become one saved meal', () => {
    const selected = Array.from({ length: SAVED_MEAL_ITEMS_MAX + 1 }, (_, index) =>
      entry(`e${String(index)}`, 0),
    );
    renderBar(selected);
    const button = screen.getByRole('button', { name: 'Save as meal' });
    expect(button).toBeDisabled();
    expect(button).toHaveAccessibleDescription(SAVE_MEAL_PROBLEM_TEXT.tooMany);
  });

  it('deletes the selection and clears it', async () => {
    const user = userEvent.setup();
    const selected = [entry('a', 0)];
    renderBar(selected);
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await waitFor(() => {
      expect(deleteEntries).toHaveBeenCalledWith(selected);
    });
    await waitFor(() => {
      expect(onDone).toHaveBeenCalledTimes(1);
    });
    await user.click(screen.getByRole('button', { name: 'Clear selection' }));
    expect(onDone).toHaveBeenCalledTimes(2);
  });

  it('positions the sticky bar above --tabbar-h and --safe-bottom using --z-sticky (Q3-2-2)', () => {
    renderBar([entry('a', 0)]);
    const bar = screen.getByTestId('bulk-bar');
    expect(bar.className).toContain('var(--tabbar-h)');
    expect(bar.className).toContain('var(--safe-bottom)');
    expect(bar.className).toContain('z-[var(--z-sticky)]');
    expect(bar.className).not.toContain('--tabbar-height');
    expect(bar.className).not.toMatch(/\bz-10\b/);
  });
});
