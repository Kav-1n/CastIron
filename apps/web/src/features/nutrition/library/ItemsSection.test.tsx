import { useState } from 'react';
import { act, cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  RECIPE_INGREDIENTS_MAX,
  SAVED_MEAL_ITEMS_MAX,
  type NutritionSnapshot,
  type SnapshotItem,
} from '@castiron/core/schema';
import { announcePolite, pushToast } from '@/ui/Toast';
import { LIBRARY_COPY } from './copy';
import { ItemsSection } from './ItemsSection';
import type { ItemsUpdate } from './ItemList';

vi.setConfig({ testTimeout: 20_000 });

vi.mock('@/ui/Toast', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  pushToast: vi.fn(),
  announcePolite: vi.fn(),
}));

// The picker is its own suite's business; here it only has to open and close.
vi.mock('./ItemPicker', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  ItemPicker: ({ isOpen, title }: { readonly isOpen: boolean; readonly title: string }) =>
    isOpen ? <div role="dialog" aria-label={title} /> : null,
}));

function item(n: number): SnapshotItem {
  const snap = {
    foodKey: `off:${String(n)}`,
    source: 'off',
    name: `Food ${String(n)}`,
    brand: null,
    qty: 100,
    unit: 'g',
    portionLabel: null,
    per: { amount: 100, unit: 'g', nutrients: { energyKcal: 100 } },
    resolvedQty: 100,
    portions: [],
    totals: { energyKcal: 100 },
  } as NutritionSnapshot;
  return { ...snap, id: `00000000-0000-4000-8000-${String(n).padStart(12, '0')}` };
}

const items = (count: number): SnapshotItem[] =>
  Array.from({ length: count }, (_, i) => item(i + 1));

function Harness({
  initial,
  max,
  fits = () => true,
  numbersLight = false,
  onItems,
}: {
  readonly initial: SnapshotItem[];
  readonly max: number;
  readonly fits?: (items: readonly SnapshotItem[]) => boolean;
  readonly numbersLight?: boolean;
  readonly onItems?: (items: readonly SnapshotItem[]) => void;
}) {
  const [current, setCurrent] = useState<readonly SnapshotItem[]>(initial);
  const update: ItemsUpdate = (change) => {
    setCurrent((before) => {
      const next = change(before);
      onItems?.(next);
      return next;
    });
  };
  return (
    <ItemsSection
      heading={LIBRARY_COPY.ingredientsHeading}
      items={current}
      onChange={update}
      max={max}
      addLabel={LIBRARY_COPY.addIngredient}
      pickerTitle={LIBRARY_COPY.pickerTitleIngredient}
      emptyText={LIBRARY_COPY.noIngredients}
      fullText={LIBRARY_COPY.recipeFull}
      tooLargeText={LIBRARY_COPY.foodTooLarge}
      fits={fits}
      energyUnit="kcal"
      numbersLight={numbersLight}
    />
  );
}

beforeEach(() => {
  vi.mocked(pushToast).mockClear();
  vi.mocked(announcePolite).mockClear();
});
afterEach(cleanup);

describe('ItemsSection', () => {
  it('shows the empty text and an enabled Add button with no items', () => {
    render(<Harness initial={[]} max={RECIPE_INGREDIENTS_MAX} />);
    expect(screen.getByText(LIBRARY_COPY.noIngredients)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Add ingredient' })).toBeEnabled();
    expect(screen.queryByTestId('items-limit')).toBeNull();
  });

  it('allows the 50th ingredient and disables the 51st with the calm copy', () => {
    render(<Harness initial={items(RECIPE_INGREDIENTS_MAX - 1)} max={RECIPE_INGREDIENTS_MAX} />);
    expect(screen.getByRole('button', { name: 'Add ingredient' })).toBeEnabled();
    cleanup();
    render(<Harness initial={items(RECIPE_INGREDIENTS_MAX)} max={RECIPE_INGREDIENTS_MAX} />);
    expect(screen.getByRole('button', { name: 'Add ingredient' })).toBeDisabled();
    expect(screen.getByTestId('items-limit')).toHaveTextContent(LIBRARY_COPY.recipeFull);
  });

  it('uses the same limit rule for a 30-item saved meal', () => {
    render(<Harness initial={items(SAVED_MEAL_ITEMS_MAX)} max={SAVED_MEAL_ITEMS_MAX} />);
    expect(screen.getByRole('button', { name: 'Add ingredient' })).toBeDisabled();
  });

  it('disables Add with the size copy when the record would no longer fit', () => {
    render(<Harness initial={items(3)} max={RECIPE_INGREDIENTS_MAX} fits={() => false} />);
    expect(screen.getByRole('button', { name: 'Add ingredient' })).toBeDisabled();
    expect(screen.getByTestId('items-limit')).toHaveTextContent(LIBRARY_COPY.foodTooLarge);
  });

  it('shows both texts when the list is full and the record is too large as well', () => {
    render(
      <Harness
        initial={items(RECIPE_INGREDIENTS_MAX)}
        max={RECIPE_INGREDIENTS_MAX}
        fits={() => false}
      />,
    );
    const limit = screen.getByTestId('items-limit');
    expect(limit).toHaveTextContent(LIBRARY_COPY.recipeFull);
    expect(limit).toHaveTextContent(LIBRARY_COPY.foodTooLarge);
  });

  it('shows only the cap text when the list is full and the record fits', () => {
    render(<Harness initial={items(RECIPE_INGREDIENTS_MAX)} max={RECIPE_INGREDIENTS_MAX} />);
    expect(screen.getByTestId('items-limit')).not.toHaveTextContent(LIBRARY_COPY.foodTooLarge);
  });

  it('opens the picker from Add', async () => {
    render(<Harness initial={[]} max={RECIPE_INGREDIENTS_MAX} />);
    await userEvent.click(screen.getByRole('button', { name: 'Add ingredient' }));
    expect(
      await screen.findByRole('dialog', { name: LIBRARY_COPY.pickerTitleIngredient }),
    ).toBeInTheDocument();
  });

  it('moves an item with the buttons, announces it and keeps focus on the pressed button', async () => {
    const seen: string[][] = [];
    render(
      <Harness
        initial={items(3)}
        max={RECIPE_INGREDIENTS_MAX}
        onItems={(next) => seen.push(next.map((i) => i.name))}
      />,
    );
    const down = screen.getByRole('button', { name: LIBRARY_COPY.moveDown('Food 1') });
    expect(screen.getByRole('button', { name: LIBRARY_COPY.moveUp('Food 1') })).toBeDisabled();
    await userEvent.click(down);
    expect(seen.at(-1)).toEqual(['Food 2', 'Food 1', 'Food 3']);
    expect(announcePolite).toHaveBeenCalledWith(LIBRARY_COPY.movedTo('Food 1', 2, 3));
    const rows = within(
      screen.getByRole('list', { name: LIBRARY_COPY.ingredientsHeading }),
    ).getAllByRole('listitem');
    await waitFor(() => {
      expect(
        within(rows[1] as HTMLElement).getByRole('button', {
          name: LIBRARY_COPY.moveDown('Food 1'),
        }),
      ).toHaveFocus();
    });
  });

  it('removes an item with an Undo that puts it back at its place', async () => {
    const seen: string[][] = [];
    render(
      <Harness
        initial={items(3)}
        max={RECIPE_INGREDIENTS_MAX}
        onItems={(next) => seen.push(next.map((i) => i.name))}
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: LIBRARY_COPY.removeItem('Food 2') }));
    expect(seen.at(-1)).toEqual(['Food 1', 'Food 3']);
    const toast = vi.mocked(pushToast).mock.calls.at(-1)?.[0];
    expect(toast).toMatchObject({ message: LIBRARY_COPY.removedItem('Food 2'), variant: 'undo' });
    expect(toast && 'durationMs' in toast ? toast.durationMs : 0).toBeGreaterThanOrEqual(5000);
    act(() => {
      if (toast && 'action' in toast) void toast.action.onAction();
    });
    expect(seen.at(-1)).toEqual(['Food 1', 'Food 2', 'Food 3']);
  });

  it('hides the energy of each item under Numbers-light', () => {
    render(<Harness initial={items(2)} max={RECIPE_INGREDIENTS_MAX} numbersLight />);
    const list = screen.getByRole('list', { name: LIBRARY_COPY.ingredientsHeading });
    expect(list.textContent).not.toMatch(/kcal|kJ/iu);
  });

  it('shows energy normally when Numbers-light is off', () => {
    render(<Harness initial={items(1)} max={RECIPE_INGREDIENTS_MAX} />);
    expect(screen.getByRole('list', { name: LIBRARY_COPY.ingredientsHeading }).textContent).toMatch(
      /kcal/iu,
    );
  });

  it('passes axe with items and at the limit', async () => {
    const { container } = render(
      <Harness initial={items(RECIPE_INGREDIENTS_MAX)} max={RECIPE_INGREDIENTS_MAX} />,
    );
    const results = await axe.run(container);
    expect(results.violations).toEqual([]);
  });
});
