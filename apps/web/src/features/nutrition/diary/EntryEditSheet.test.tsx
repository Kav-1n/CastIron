import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import type { ReactNode } from 'react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { NutritionSnapshot } from '@castiron/core/schema';
import { defaultSettings } from '@/db';
import { entryInput, updateEntry, type DiaryEntryRecord } from '../data';
import { EMPTY_QUICK_ADD } from '../add/quickAdd';
import { EntryEditSheet, TIME_ERROR_TEXT, loggedAtFor, quickDraftOf } from './EntryEditSheet';

// These jsdom suites render full screens with React Aria; under a loaded CI machine a single
// interaction test can exceed the 5 s default, so allow more time per test in this file.
vi.setConfig({ testTimeout: 20_000 });

vi.mock('../data', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  updateEntry: vi.fn(() => Promise.resolve(true)),
}));

const DAY = '2026-12-06';
const sections = defaultSettings().diary.sections;
const AT_0830 = new Date(2026, 11, 6, 8, 30).getTime();

function record(
  snapshot: Partial<NutritionSnapshot>,
  extra: Partial<DiaryEntryRecord> = {},
): DiaryEntryRecord {
  const full = {
    foodKey: 'usda:chicken',
    source: 'usda',
    name: 'Chicken breast',
    brand: null,
    qty: 100,
    unit: 'g',
    portionLabel: null,
    per: { amount: 100, unit: 'g', nutrients: { energyKcal: 165, proteinG: 31 } },
    resolvedQty: 100,
    portions: [],
    totals: { energyKcal: 165, proteinG: 31 },
    ...snapshot,
  } as NutritionSnapshot;
  const input = entryInput(
    full,
    { day: DAY, sectionId: sections[1]?.id ?? null, loggedAt: AT_0830 },
    'e1',
  );
  return { ...input, v: 1, deleted: false, updatedAt: 1, ...extra } as unknown as DiaryEntryRecord;
}

function quick(flags: Record<string, unknown> = {}): DiaryEntryRecord {
  const entry = record({
    foodKey: null,
    source: 'quick',
    name: 'Protein bar',
    qty: 1,
    unit: 'serving',
    per: null,
    resolvedQty: null,
    totals: { energyKcal: 200, proteinG: 20, carbsG: 22 },
  } as unknown as Partial<NutritionSnapshot>);
  return { ...entry, flags: { ...entry.flags, ...flags } };
}

const onOpenChange = vi.fn();
const onDelete = vi.fn();

function renderSheet(
  entry: DiaryEntryRecord | null,
  numbersLight = false,
  extraActions?: ReactNode,
) {
  return render(
    <EntryEditSheet
      entry={entry}
      isOpen
      onOpenChange={onOpenChange}
      opener={null}
      sections={sections}
      today={DAY}
      energyUnit="kcal"
      numbersLight={numbersLight}
      locale="en-US"
      onDelete={onDelete}
      {...(extraActions ? { extraActions } : {})}
    />,
  );
}

function lastSaved(): Record<string, unknown> {
  return vi.mocked(updateEntry).mock.calls.at(-1)?.[0] as unknown as Record<string, unknown>;
}

beforeEach(() => {
  onOpenChange.mockClear();
  onDelete.mockClear();
  vi.mocked(updateEntry).mockClear();
});

afterEach(() => {
  cleanup();
});

describe('nutrition/EntryEditSheet helpers', () => {
  it('places a clock on the day', () => {
    expect(loggedAtFor(DAY, { hours: 8, minutes: 30 })).toBe(AT_0830);
  });

  it('shows typed numbers for a quick entry, leaving derived energy blank', () => {
    expect(quickDraftOf(quick(), 'kcal', 'en-US')).toEqual({
      ...EMPTY_QUICK_ADD,
      energy: '200',
      proteinG: '20',
      carbsG: '22',
      fatG: '',
      label: 'Protein bar',
    });
    expect(quickDraftOf(quick({ energyDerived: true }), 'kcal', 'en-US').energy).toBe('');
    expect(quickDraftOf(quick(), 'kj', 'en-US').energy).toBe('836.8');
    const unnamed = { ...quick(), name: 'Quick add' } as DiaryEntryRecord;
    expect(quickDraftOf(unnamed, 'kcal').label).toBe('');
  });

  it('pre-fills stored decimals exactly, so saving unchanged keeps them', () => {
    const entry = { ...quick(), totals: { energyKcal: 212.5, proteinG: 31.25, fatG: 1.375 } };
    expect(quickDraftOf(entry as DiaryEntryRecord, 'kcal', 'en-US')).toMatchObject({
      energy: '212.5',
      proteinG: '31.25',
      fatG: '1.375',
    });
  });
});

describe('nutrition/EntryEditSheet (NU-2)', () => {
  it('renders nothing without an entry', () => {
    const { container } = renderSheet(null);
    expect(container).toBeEmptyDOMElement();
  });

  it('rescales from the snapshot and saves the new amount, time and note', async () => {
    const user = userEvent.setup();
    renderSheet(record({}));
    const sheet = await screen.findByTestId('entry-sheet');
    const amount = within(sheet).getByRole('textbox', { name: 'Amount' });
    await user.clear(amount);
    await user.type(amount, '200');
    expect(sheet).toHaveTextContent('330 kcal');

    const time = within(sheet).getByRole('textbox', { name: 'Time' });
    expect(time).toHaveValue('08:30');
    await user.clear(time);
    await user.type(time, '9:15');
    await user.type(within(sheet).getByRole('textbox', { name: 'Note (optional)' }), ' grilled ');
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));

    await waitFor(() => {
      expect(updateEntry).toHaveBeenCalledTimes(1);
    });
    const saved = lastSaved();
    expect(saved).toMatchObject({
      id: 'e1',
      qty: 200,
      resolvedQty: 200,
      day: DAY,
      sectionId: sections[1]?.id,
      note: 'grilled',
      loggedAt: new Date(2026, 11, 6, 9, 15).getTime(),
    });
    expect((saved['totals'] as Record<string, number>)['energyKcal']).toBe(330);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('takes a bare 24-hour time from the standard keyboard and shows it as HH:MM', async () => {
    const user = userEvent.setup();
    renderSheet(record({}));
    const sheet = await screen.findByTestId('entry-sheet');
    const time = within(sheet).getByRole('textbox', { name: 'Time' });
    // iPhone's numeric pad has no ":" key, so the field must not ask for it.
    expect(time).not.toHaveAttribute('inputmode');
    await user.clear(time);
    await user.type(time, '1345');
    await user.tab();
    expect(time).toHaveValue('13:45');
    await user.clear(time);
    await user.type(time, '730');
    await user.tab();
    expect(time).toHaveValue('07:30');
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(updateEntry).toHaveBeenCalledTimes(1);
    });
    expect(lastSaved()['loggedAt']).toBe(new Date(2026, 11, 6, 7, 30).getTime());
  });

  it('keeps an invalid time as typed on blur', async () => {
    const user = userEvent.setup();
    renderSheet(record({}));
    const sheet = await screen.findByTestId('entry-sheet');
    const time = within(sheet).getByRole('textbox', { name: 'Time' });
    await user.clear(time);
    await user.type(time, '2460');
    await user.tab();
    expect(time).toHaveValue('2460');
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    expect(within(sheet).getByText(TIME_ERROR_TEXT)).toBeInTheDocument();
    expect(updateEntry).not.toHaveBeenCalled();
  });

  it('explains a bad time and an empty amount instead of saving', async () => {
    const user = userEvent.setup();
    renderSheet(record({}));
    const sheet = await screen.findByTestId('entry-sheet');
    const time = within(sheet).getByRole('textbox', { name: 'Time' });
    await user.clear(time);
    await user.type(time, '25:00');
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    expect(within(sheet).getByText(TIME_ERROR_TEXT)).toBeInTheDocument();
    await user.clear(within(sheet).getByRole('textbox', { name: 'Amount' }));
    await user.clear(time);
    await user.type(time, '10:00');
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    expect(updateEntry).not.toHaveBeenCalled();
  });

  it('keeps the sheet open when the write fails', async () => {
    vi.mocked(updateEntry).mockResolvedValueOnce(false);
    const user = userEvent.setup();
    renderSheet(record({}));
    const sheet = await screen.findByTestId('entry-sheet');
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(updateEntry).toHaveBeenCalledTimes(1);
    });
    expect(onOpenChange).not.toHaveBeenCalled();
  });

  it('shows provenance, group, badges and a removed section as Other', async () => {
    renderSheet(
      record({ brand: 'Farm Co' }, {
        sectionId: 'gone',
        group: { id: 'g1', label: 'Lunch box' },
        flags: { estimated: true },
      } as unknown as Partial<DiaryEntryRecord>),
    );
    const sheet = await screen.findByTestId('entry-sheet');
    expect(sheet).toHaveTextContent('Part of Lunch box');
    expect(sheet).toHaveTextContent('Estimated.');
    expect(screen.getByRole('dialog')).toHaveTextContent('Farm Co');
    expect(within(sheet).getByRole('button', { name: /Other/ })).toBeInTheDocument();
  });

  it('deletes through the diary so it can offer Undo', async () => {
    const user = userEvent.setup();
    const entry = record({});
    renderSheet(entry);
    const sheet = await screen.findByTestId('entry-sheet');
    await user.click(within(sheet).getByRole('button', { name: 'Delete' }));
    expect(onOpenChange).toHaveBeenCalledWith(false);
    expect(onDelete).toHaveBeenCalledWith(entry);
  });

  it('shows caller actions beside Delete in both editors (the B5b-2 slot)', async () => {
    const extra = <button type="button">Fix food values</button>;
    renderSheet(record({}), false, extra);
    let sheet = await screen.findByTestId('entry-sheet');
    expect(within(sheet).getByRole('button', { name: 'Fix food values' })).toBeInTheDocument();
    cleanup();
    renderSheet(quick(), false, extra);
    sheet = await screen.findByTestId('entry-sheet');
    expect(within(sheet).getByRole('button', { name: 'Fix food values' })).toBeInTheDocument();
    expect(within(sheet).getByRole('button', { name: 'Delete' })).toBeInTheDocument();
  });

  it('opens an entry from a newer app version read-only', async () => {
    renderSheet(record({}, { v: 999 }));
    const sheet = await screen.findByTestId('entry-sheet');
    expect(within(sheet).getByRole('button', { name: 'Delete' })).toBeDisabled();
  });

  it('edits a quick entry, keeping unknown flags and re-marking derived energy', async () => {
    const user = userEvent.setup();
    renderSheet(quick({ energyDerived: true, futureFlag: 'kept' }));
    const sheet = await screen.findByTestId('entry-sheet');
    const protein = within(sheet).getByRole('textbox', { name: 'Protein (g)' });
    await user.clear(protein);
    await user.type(protein, '25');
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(updateEntry).toHaveBeenCalledTimes(1);
    });
    const saved = lastSaved();
    expect(saved['name']).toBe('Protein bar');
    expect(saved['flags']).toMatchObject({ futureFlag: 'kept', energyDerived: true });
    expect((saved['totals'] as Record<string, number>)['proteinG']).toBe(25);
    expect(onOpenChange).toHaveBeenCalledWith(false);
  });

  it('drops the derived marker once energy is typed, and checks the time', async () => {
    const user = userEvent.setup();
    renderSheet(quick({ energyDerived: true }));
    const sheet = await screen.findByTestId('entry-sheet');
    const time = within(sheet).getByRole('textbox', { name: 'Time' });
    await user.clear(time);
    await user.type(time, 'later');
    await user.type(within(sheet).getByRole('textbox', { name: /Energy|Calories/ }), '250');
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    expect(await within(sheet).findByText(TIME_ERROR_TEXT)).toBeInTheDocument();
    expect(updateEntry).not.toHaveBeenCalled();
    await user.clear(time);
    await user.type(time, '12:00');
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(updateEntry).toHaveBeenCalledTimes(1);
    });
    expect(lastSaved()['flags']).not.toHaveProperty('energyDerived');
  });

  it('keeps a Timeline quick entry out of every section unless one is picked', async () => {
    const user = userEvent.setup();
    renderSheet({ ...quick(), sectionId: null });
    const sheet = await screen.findByTestId('entry-sheet');
    expect(within(sheet).getByRole('button', { name: /No section/ })).toBeInTheDocument();
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(updateEntry).toHaveBeenCalledTimes(1);
    });
    expect(lastSaved()['sectionId']).toBeNull();
  });

  it('keeps a Timeline food entry out of every section, and can move it into one', async () => {
    const user = userEvent.setup();
    renderSheet(record({}, { sectionId: null }));
    const sheet = await screen.findByTestId('entry-sheet');
    await user.click(within(sheet).getByRole('button', { name: /No section/ }));
    await user.click(await screen.findByRole('option', { name: sections[2]?.name ?? '' }));
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(updateEntry).toHaveBeenCalledTimes(1);
    });
    expect(lastSaved()['sectionId']).toBe(sections[2]?.id);
  });

  it('saves a quick entry with unchanged decimals exactly as stored', async () => {
    const user = userEvent.setup();
    renderSheet({ ...quick(), totals: { energyKcal: 212.5, proteinG: 31.25, carbsG: 1.375 } });
    const sheet = await screen.findByTestId('entry-sheet');
    await user.click(within(sheet).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(updateEntry).toHaveBeenCalledTimes(1);
    });
    expect(lastSaved()['totals']).toMatchObject({
      energyKcal: 212.5,
      proteinG: 31.25,
      carbsG: 1.375,
    });
  });

  it('pins Delete and Save in a sticky footer, accepts 12-hour AM/PM time, and uses concise Day labels (Q3-2-11)', async () => {
    const user = userEvent.setup();
    renderSheet(record({}));
    const sheet = await screen.findByTestId('entry-sheet');
    const saveBtn = within(sheet).getByRole('button', { name: 'Save' });
    expect(saveBtn.closest('[data-entry-sheet-footer]')?.className).toContain('sticky');

    const time = within(sheet).getByRole('textbox', { name: 'Time' });
    await user.clear(time);
    await user.type(time, '1:30 PM');
    await user.tab();
    expect(time).toHaveValue('13:30');

    const dayBtn = within(sheet).getByRole('button', { name: /Day/ });
    expect(dayBtn.textContent).not.toMatch(/Sunday, December/);
  });
});
