import { render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ExerciseId, TableRecord } from '@castiron/core/schema';
import type { ExerciseRecord } from '../data';
import { ShareSummaryButton } from './ShareSummaryButton';

vi.mock('@/db', () => ({
  listAll: vi.fn(),
  listByIndex: vi.fn(),
  useSettings: () => ({ units: { mass: 'kg', length: 'cm' } }),
}));
vi.mock('./shareCardData', () => ({
  buildShareCardData: () => ({ workoutName: 'Upper A' }),
}));
vi.mock('./renderShareCard', () => ({
  renderShareCardPng: () => Promise.resolve({ blob: new Blob(['png'], { type: 'image/png' }) }),
}));

const workout = { id: 'w1', hlc: 'h1', day: '2026-12-06' } as unknown as TableRecord<'workouts'>;
const exercisesById = new Map<ExerciseId, ExerciseRecord>();

afterEach(() => {
  vi.clearAllMocks();
});

describe('ShareSummaryButton label (NAV-B n-1)', () => {
  it('shows the full label by default, as the finish sheet always has', async () => {
    render(
      <ShareSummaryButton workout={workout} sets={[]} exercisesById={exercisesById} prCount={0} />,
    );
    const button = await screen.findByRole('button', { name: 'Share summary card' });
    expect(button).toHaveTextContent('Share summary card');
    expect(button).not.toHaveAttribute('aria-label');
    expect(screen.queryByTestId('share-label-rest')).toBeNull();
  });

  it('shows only "Share" on a phone in compact mode and keeps the full accessible name', async () => {
    render(
      <ShareSummaryButton
        workout={workout}
        sets={[]}
        exercisesById={exercisesById}
        prCount={0}
        compactLabel
      />,
    );
    const button = await screen.findByRole('button', { name: 'Share summary card' });
    expect(button).toHaveAttribute('aria-label', 'Share summary card');
    const rest = screen.getByTestId('share-label-rest');
    // The rest of the label is display:none below `sm`, so a phone shows just "Share".
    expect(rest).toHaveClass('hidden', 'sm:inline');
    expect(rest).toHaveTextContent('summary card');
    const visible = button.textContent.replace(rest.textContent, '').trim();
    expect(visible).toBe('Share');
  });
});
