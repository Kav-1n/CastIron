import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { StepChunkBoundary } from './OnboardingPage';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('StepChunkBoundary (Q3-4-6 / M1 / Nit 1 / Nit 14)', () => {
  it('renders the error card, retries on Try again, and calls onRecovered to focus the step heading', async () => {
    const user = userEvent.setup();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const onFailedChange = vi.fn();
    let shouldThrow = true;

    function FlakyStep() {
      if (shouldThrow) throw new Error('chunk failed');
      return <p>Profile form loaded</p>;
    }

    let headingEl: HTMLHeadingElement | null = null;
    const onRecovered = vi.fn(() => {
      headingEl?.focus({ preventScroll: true });
    });

    render(
      <div>
        <h1
          ref={(el) => {
            headingEl = el;
          }}
          tabIndex={-1}
        >
          About you
        </h1>
        <StepChunkBoundary step="profile" onFailedChange={onFailedChange} onRecovered={onRecovered}>
          <FlakyStep />
        </StepChunkBoundary>
      </div>,
    );

    expect(screen.getByText("This step didn't load")).toBeInTheDocument();
    expect(onFailedChange).toHaveBeenCalledWith('profile', true);

    shouldThrow = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(screen.getByText('Profile form loaded')).toBeInTheDocument();
    expect(onFailedChange).toHaveBeenCalledWith('profile', false);
    expect(onRecovered).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('heading', { level: 1, name: 'About you' })).toHaveFocus();
  });

  it('clears the failed flag when unmounted while failed (M1)', () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const onFailedChange = vi.fn();

    function BrokenStep(): never {
      throw new Error('chunk failed');
    }

    const { unmount } = render(
      <StepChunkBoundary step="profile" onFailedChange={onFailedChange}>
        <BrokenStep />
      </StepChunkBoundary>,
    );

    expect(screen.getByText("This step didn't load")).toBeInTheDocument();
    expect(onFailedChange).toHaveBeenCalledWith('profile', true);

    unmount();
    expect(onFailedChange).toHaveBeenLastCalledWith('profile', false);
  });

  it('keeps focus near the error card and skips onRecovered when Try again fails a second time (Nit 6)', async () => {
    const user = userEvent.setup();
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const onFailedChange = vi.fn();

    function AlwaysBrokenStep(): never {
      throw new Error('still failing');
    }

    let headingEl: HTMLHeadingElement | null = null;
    const onRecovered = vi.fn(() => {
      headingEl?.focus({ preventScroll: true });
    });

    render(
      <div>
        <h1
          ref={(el) => {
            headingEl = el;
          }}
          tabIndex={-1}
        >
          About you
        </h1>
        <StepChunkBoundary step="profile" onFailedChange={onFailedChange} onRecovered={onRecovered}>
          <AlwaysBrokenStep />
        </StepChunkBoundary>
      </div>,
    );

    await user.click(screen.getByRole('button', { name: 'Try again' }));

    expect(screen.getByText("This step didn't load")).toBeInTheDocument();
    expect(onFailedChange.mock.calls).toEqual([
      ['profile', true],
      ['profile', false],
      ['profile', true],
    ]);
    expect(onRecovered).not.toHaveBeenCalled();
    expect(screen.getByRole('heading', { level: 1, name: 'About you' })).not.toHaveFocus();
  });
});
