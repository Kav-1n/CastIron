import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { describe, expect, it, vi } from 'vitest';
import type { TodayCardContribution } from '@/app/contributions';
import { CustomizeTodaySheet } from './CustomizeTodaySheet';
import type { ResolvedTodayCard } from './todayCardsStorage';

const Dummy = () => null;

function makeResolved(id: string, title: string, order: number, hidden = false): ResolvedTodayCard {
  const card: TodayCardContribution = { id, title, order, Component: Dummy };
  return { card, hidden };
}

describe('features/today/CustomizeTodaySheet', () => {
  it('renders notice rows with description and no Move buttons, disables boundary Move buttons, wires callbacks, and passes axe', async () => {
    const user = userEvent.setup();
    const onMove = vi.fn();
    const onToggleVisible = vi.fn();
    const onReset = vi.fn();
    const onOpenChange = vi.fn();

    const cards: readonly ResolvedTodayCard[] = [
      makeResolved('notice.checkin', 'Weekly check-in', 10, false),
      makeResolved('card.nutrition', 'Nutrition', 20, false),
      makeResolved('card.workout', "Today's workout", 30, true),
    ];

    render(
      <CustomizeTodaySheet
        isOpen
        onOpenChange={onOpenChange}
        cards={cards}
        onMove={onMove}
        onToggleVisible={onToggleVisible}
        onReset={onReset}
      />,
    );

    expect(await screen.findByRole('heading', { name: 'Customize Today' })).toBeInTheDocument();

    // Notice row keeps its visibility switch + description and has no Move buttons
    const noticeSwitch = screen.getByRole('switch', { name: /Weekly check-in/i });
    expect(noticeSwitch).toBeChecked();
    expect(screen.getByText('Appears at the top when needed')).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Move Weekly check-in up' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Move Weekly check-in down' })).toBeNull();

    // First non-notice row has Move up disabled and Move down enabled
    const nutritionUp = screen.getByRole('button', { name: 'Move Nutrition up' });
    const nutritionDown = screen.getByRole('button', { name: 'Move Nutrition down' });
    expect(nutritionUp).toBeDisabled();
    expect(nutritionDown).toBeEnabled();

    // Last row has Move up enabled and Move down disabled
    const workoutUp = screen.getByRole('button', { name: "Move Today's workout up" });
    const workoutDown = screen.getByRole('button', { name: "Move Today's workout down" });
    expect(workoutUp).toBeEnabled();
    expect(workoutDown).toBeDisabled();

    // Callbacks fire as expected
    await user.click(noticeSwitch);
    expect(onToggleVisible).toHaveBeenCalledWith('notice.checkin', false);

    await user.click(nutritionDown);
    expect(onMove).toHaveBeenCalledWith('card.nutrition', 'down');

    const results = await axe.run(document.body, {
      rules: {
        // jsdom has no layout/CSS cascade; colour contrast is verified by D1's checker and E2E pages.
        'color-contrast': { enabled: false },
      },
    });
    expect(
      results.violations.map((v) => `${v.impact ?? 'unknown'}:${v.id}: ${v.help}`),
      JSON.stringify(results.violations, null, 2),
    ).toEqual([]);
  });
});
