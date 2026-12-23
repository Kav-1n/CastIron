import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { preloadProgressCard, TodayCardEntry } from './TodayCardEntry';

vi.mock('./TodayCard', () => ({ default: () => <p>Progress card content</p> }));

afterEach(cleanup);

describe('progress/TodayCardEntry preload (PERF-START)', () => {
  it('renders the card in the first commit once preloaded', async () => {
    await preloadProgressCard();
    render(<TodayCardEntry />);
    expect(screen.getByText('Progress card content')).toBeInTheDocument();
    expect(screen.queryByText('Loading progress')).not.toBeInTheDocument();
  });
});
