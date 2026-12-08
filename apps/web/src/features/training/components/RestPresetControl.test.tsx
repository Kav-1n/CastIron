import { useState } from 'react';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RestPresetControl } from './RestPresetControl';

afterEach(() => {
  cleanup();
});

describe('RestPresetControl (TR-14)', () => {
  it('shows the effective default duration on the trigger and marks Use default as selected', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <RestPresetControl
        value={null}
        defaultRestSec={120}
        exerciseName="Barbell Bench Press"
        onChange={onChange}
      />,
    );

    const trigger = screen.getByRole('button', { name: 'Rest 2:00, Barbell Bench Press' });
    expect(trigger).toHaveTextContent('Rest 2:00');

    await user.click(trigger);

    expect(screen.getByRole('menuitemradio', { name: 'Use default (2:00)' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(screen.getByRole('menuitemradio', { name: '2:00' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
    expect(screen.getByRole('menuitemradio', { name: 'Off' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
  });

  it('shows "Rest off" when value is 0 and marks Off as selected', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    render(
      <RestPresetControl
        value={0}
        defaultRestSec={90}
        exerciseName="Barbell Curl"
        onChange={onChange}
      />,
    );

    const trigger = screen.getByRole('button', { name: 'Rest off, Barbell Curl' });
    expect(trigger).toHaveTextContent('Rest off');

    await user.click(trigger);
    expect(screen.getByRole('menuitemradio', { name: 'Off' })).toHaveAttribute(
      'aria-checked',
      'true',
    );
    expect(screen.getByRole('menuitemradio', { name: 'Use default (1:30)' })).toHaveAttribute(
      'aria-checked',
      'false',
    );
  });

  it('writes the expected value for Off, every preset, and Use default', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    const { rerender } = render(
      <RestPresetControl
        value={null}
        defaultRestSec={120}
        exerciseName="Barbell Squat"
        onChange={onChange}
      />,
    );

    const cases: readonly { readonly label: string; readonly expected: number | null }[] = [
      { label: 'Off', expected: 0 },
      { label: '1:00', expected: 60 },
      { label: '1:30', expected: 90 },
      { label: '2:00', expected: 120 },
      { label: '3:00', expected: 180 },
      { label: 'Use default (2:00)', expected: null },
    ];

    for (const item of cases) {
      const trigger = screen.getByRole('button', { name: /Rest .*, Barbell Squat/ });
      await user.click(trigger);
      await user.click(await screen.findByRole('menuitemradio', { name: item.label }));
      expect(onChange).toHaveBeenLastCalledWith(item.expected);
      rerender(
        <RestPresetControl
          value={item.expected}
          defaultRestSec={120}
          exerciseName="Barbell Squat"
          onChange={onChange}
        />,
      );
    }
  });

  it('supports Custom… with 15 s step, 0–3600 bounds, Save, and Cancel', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    const { rerender } = render(
      <RestPresetControl
        value={120}
        defaultRestSec={120}
        exerciseName="Romanian Deadlift"
        onChange={onChange}
      />,
    );

    await user.click(screen.getByRole('button', { name: 'Rest 2:00, Romanian Deadlift' }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Custom…' }));

    const dialog = await screen.findByRole('dialog', {
      name: 'Custom rest timer for Romanian Deadlift',
    });
    expect(dialog).toBeInTheDocument();

    // Increment by 15 s step (120 -> 135)
    await user.click(screen.getByRole('button', { name: /Increase Rest timer \(seconds\)/i }));
    const input = screen.getByRole('textbox', { name: 'Rest timer (seconds)' });
    expect(input).toHaveValue('135');

    // Save writes 135 and closes dialog
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(onChange).toHaveBeenCalledWith(135);
    });
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });

    // Non-preset custom value (135) marks Custom… as selected
    rerender(
      <RestPresetControl
        value={135}
        defaultRestSec={120}
        exerciseName="Romanian Deadlift"
        onChange={onChange}
      />,
    );
    const updatedTrigger = screen.getByRole('button', { name: 'Rest 2:15, Romanian Deadlift' });
    await user.click(updatedTrigger);
    expect(screen.getByRole('menuitemradio', { name: 'Custom…' })).toHaveAttribute(
      'aria-checked',
      'true',
    );

    // Open Custom… again, type out-of-range value (>3600), verify clamped to 3600 on Save
    await user.click(screen.getByRole('menuitemradio', { name: 'Custom…' }));
    const input2 = await screen.findByRole('textbox', { name: 'Rest timer (seconds)' });
    await user.clear(input2);
    await user.type(input2, '5000');
    await user.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(onChange).toHaveBeenLastCalledWith(3600);
    });

    // Open Custom… and Cancel does not call onChange
    const prevCalls = onChange.mock.calls.length;
    await user.click(screen.getByRole('button', { name: 'Rest 2:15, Romanian Deadlift' }));
    await user.click(await screen.findByRole('menuitemradio', { name: 'Custom…' }));
    await screen.findByRole('dialog');
    await user.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    });
    expect(onChange).toHaveBeenCalledTimes(prevCalls);
  });

  it('supports keyboard navigation, Escape to close, and renders field label or superset note', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();

    const { rerender } = render(
      <RestPresetControl
        value={null}
        defaultRestSec={0}
        exerciseName="Plank"
        variant="row"
        note="Runs after round"
        onChange={onChange}
      />,
    );

    expect(screen.getByText('Runs after round')).toBeInTheDocument();
    const trigger = screen.getByRole('button', { name: 'Rest off, Plank' });
    trigger.focus();
    await user.keyboard('{Enter}');

    // Menu opened via keyboard; default fallback is 0 so label says "Use default (off)"
    expect(
      await screen.findByRole('menuitemradio', { name: 'Use default (off)' }),
    ).toBeInTheDocument();

    // Escape closes menu without writing
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('menu')).not.toBeInTheDocument();
    });
    expect(onChange).not.toHaveBeenCalled();

    // Re-open with Enter; focus starts on the selected item ("Use default (off)"), so ArrowDown wraps to Off (0), ArrowDown again moves to 1:00 (60)
    trigger.focus();
    await user.keyboard('{Enter}');
    await screen.findByRole('menu');
    await user.keyboard('{ArrowDown}{ArrowDown}{Enter}');
    expect(onChange).toHaveBeenCalledWith(60);

    // Field variant shows visible fieldLabel and respects isDisabled
    rerender(
      <RestPresetControl
        value={90}
        defaultRestSec={120}
        exerciseName="Plank"
        variant="field"
        fieldLabel="Rest timer"
        isDisabled
        onChange={onChange}
      />,
    );
    expect(screen.getByText('Rest timer')).toBeInTheDocument();
    const fieldTrigger = screen.getByRole('button', { name: 'Rest 1:30, Plank' });
    expect(fieldTrigger).toBeDisabled();
    // Under the visible "Rest timer" label the trigger text drops the repeated "Rest".
    expect(fieldTrigger).toHaveTextContent(/^1:30$/);
  });

  it('field variant shows "Off" (not "Rest off") for 0 and the default duration for null, keeping the full accessible name', () => {
    const { rerender } = render(
      <RestPresetControl
        value={0}
        defaultRestSec={90}
        exerciseName="Plank"
        variant="field"
        fieldLabel="Rest timer"
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: 'Rest off, Plank' })).toHaveTextContent(/^Off$/);
    rerender(
      <RestPresetControl
        value={null}
        defaultRestSec={90}
        exerciseName="Plank"
        variant="field"
        fieldLabel="Rest timer"
        onChange={vi.fn()}
      />,
    );
    expect(screen.getByRole('button', { name: 'Rest 1:30, Plank' })).toHaveTextContent(/^1:30$/);
  });

  describe('opened from outside (the card options menu)', () => {
    function Harness({ onChange }: { readonly onChange: (v: number | null) => void }) {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button
            type="button"
            onClick={() => {
              setOpen(true);
            }}
          >
            Plank options
          </button>
          <RestPresetControl
            value={null}
            defaultRestSec={90}
            exerciseName="Plank"
            isOpen={open}
            onOpenChange={setOpen}
            onChange={onChange}
          />
        </>
      );
    }

    it('returns focus to the Rest trigger, not the options button, after Escape', async () => {
      const user = userEvent.setup();
      render(<Harness onChange={vi.fn()} />);
      await user.click(screen.getByRole('button', { name: 'Plank options' }));
      await screen.findByRole('menu');
      await user.keyboard('{Escape}');
      await waitFor(() => {
        expect(screen.queryByRole('menu')).not.toBeInTheDocument();
      });
      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Rest 1:30, Plank' })).toHaveFocus();
      });
    });

    it('returns focus to the Rest trigger after picking a preset', async () => {
      const user = userEvent.setup();
      const onChange = vi.fn();
      render(<Harness onChange={onChange} />);
      await user.click(screen.getByRole('button', { name: 'Plank options' }));
      await user.click(await screen.findByRole('menuitemradio', { name: '3:00' }));
      expect(onChange).toHaveBeenCalledWith(180);
      await waitFor(() => {
        expect(screen.getByRole('button', { name: 'Rest 1:30, Plank' })).toHaveFocus();
      });
    });
  });
});
