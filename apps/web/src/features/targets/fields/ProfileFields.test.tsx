import { useState } from 'react';
import { cleanup, configure, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ACTIVITY_LEVEL_UNUSED_NOTE } from '../copy';
import { ProfileFields, type ProfileFieldsProps } from './ProfileFields';
import { emptyProfileDraft, type ProfileDraft } from './profile';

const TODAY = '2026-06-15';

type Units = ProfileFieldsProps['units'];
const METRIC: Units = { mass: 'kg', length: 'cm', energy: 'kcal' };
const IMPERIAL: Units = { mass: 'lb', length: 'in', energy: 'kcal' };

function Harness({
  initial = emptyProfileDraft(),
  units = METRIC,
  ...rest
}: Partial<Omit<ProfileFieldsProps, 'value' | 'onChange'>> & {
  readonly initial?: ProfileDraft;
}) {
  const [value, setValue] = useState(initial);
  return (
    <>
      <ProfileFields value={value} onChange={setValue} units={units} today={TODAY} {...rest} />
      <output data-testid="draft">{JSON.stringify(value)}</output>
    </>
  );
}

function draft(): ProfileDraft {
  return JSON.parse(screen.getByTestId('draft').textContent) as ProfileDraft;
}

afterEach(() => {
  cleanup();
});

// These component tests drive real forms and IndexedDB; give them room when the machine is loaded.
vi.setConfig({ testTimeout: 30_000 });
configure({ asyncUtilTimeout: 8000 });

describe('ProfileFields', () => {
  it('collects sex, birth month and year, height, weight and activity in metric units', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.click(screen.getByRole('radio', { name: 'Male' }));
    await user.type(screen.getByRole('textbox', { name: /^Year/ }), '1990');
    await user.click(screen.getByRole('button', { name: /Month/ }));
    await user.click(await screen.findByRole('option', { name: 'June' }));
    await user.type(screen.getByRole('textbox', { name: /^Height/ }), '172');
    await user.type(screen.getByRole('textbox', { name: /^Weight/ }), '70.5');
    await user.click(screen.getByRole('radio', { name: /^Active/ }));

    expect(draft()).toMatchObject({
      equationSex: 'male',
      birthYear: 1990,
      birthMonth: 6,
      heightCm: 172,
      weightKg: 70.5,
      activityPal: 1.7,
    });
  });

  it('takes height as feet and inches and weight in pounds', async () => {
    const user = userEvent.setup();
    render(<Harness units={IMPERIAL} />);

    await user.type(screen.getByRole('textbox', { name: /^Feet/ }), '5');
    await user.type(screen.getByRole('textbox', { name: /^Inches/ }), '9');
    await user.type(screen.getByRole('textbox', { name: /^Weight/ }), '154');

    const { heightCm, weightKg } = draft();
    expect(heightCm).toBeCloseTo(175.26, 1);
    expect(weightKg).toBeCloseTo(69.85, 1);

    await user.clear(screen.getByRole('textbox', { name: /^Feet/ }));
    expect(draft().heightCm).toBeNull();
  });

  it('keeps an out-of-bounds height out of the draft', async () => {
    const user = userEvent.setup();
    render(<Harness units={IMPERIAL} />);
    await user.type(screen.getByRole('textbox', { name: /^Feet/ }), '9');
    await user.type(screen.getByRole('textbox', { name: /^Inches/ }), '11');
    expect(draft().heightCm).toBeNull();
  });

  it('asks "Is that right?" for an unusual height and weight, and Confirm keeps them', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.type(screen.getByRole('textbox', { name: /^Height/ }), '240');
    await user.tab();
    await screen.findByText(/^Is .* right\?$/);
    await user.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(draft().confirmedHeightCm).toBe(240);

    await user.type(screen.getByRole('textbox', { name: /^Weight/ }), '350');
    await user.tab();
    await screen.findByText(/^Is .* right\?$/);
    await user.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(draft().confirmedWeightKg).toBe(350);
  });

  it('asks "Is that right?" as soon as the value is out of range, without leaving the field', async () => {
    const user = userEvent.setup();
    render(<Harness />);

    await user.type(screen.getByRole('textbox', { name: /^Height/ }), '240');
    expect(await screen.findByText(/^Is .* right\?$/)).toBeInTheDocument();
    expect(screen.getByRole('textbox', { name: /^Height/ })).toHaveFocus();

    await user.clear(screen.getByRole('textbox', { name: /^Height/ }));
    await user.type(screen.getByRole('textbox', { name: /^Height/ }), '172');
    expect(screen.queryByText(/^Is .* right\?$/)).toBeNull();
  });

  it('keeps asking while feet and inches stay out of range, and drops the question once they are fine', async () => {
    const user = userEvent.setup();
    render(<Harness units={IMPERIAL} />);

    await user.type(screen.getByRole('textbox', { name: /^Feet/ }), '8');
    await user.type(screen.getByRole('textbox', { name: /^Inches/ }), '3');
    expect(await screen.findByText(/^Is .* right\?$/)).toBeInTheDocument();

    await user.clear(screen.getByRole('textbox', { name: /^Feet/ }));
    await user.type(screen.getByRole('textbox', { name: /^Feet/ }), '5');
    expect(screen.queryByText(/^Is .* right\?$/)).toBeNull();

    await user.clear(screen.getByRole('textbox', { name: /^Feet/ }));
    await user.type(screen.getByRole('textbox', { name: /^Feet/ }), '8');
    expect(await screen.findByText(/^Is .* right\?$/)).toBeInTheDocument();
  });

  it('sends Edit back to the field, and never repeats the weight in Numbers-light', async () => {
    const user = userEvent.setup();
    render(<Harness numbersLight units={IMPERIAL} />);

    await user.type(screen.getByRole('textbox', { name: /^Feet/ }), '8');
    await user.type(screen.getByRole('textbox', { name: /^Inches/ }), '3');
    await user.click(await screen.findByRole('button', { name: 'Edit' }));
    expect(screen.getByRole('textbox', { name: /^Feet/ })).toHaveFocus();

    await user.type(screen.getByRole('textbox', { name: /^Weight/ }), '700');
    await user.tab();
    expect(await screen.findByText('Is that weight right?')).toBeInTheDocument();
    const edits = screen.getAllByRole('button', { name: 'Edit' });
    await user.click(edits[edits.length - 1] as HTMLElement);
    expect(screen.getByRole('textbox', { name: /^Weight/ })).toHaveFocus();
  });

  it('shows the age notices and the life-stage select, and disables everything when asked', async () => {
    const user = userEvent.setup();
    render(<Harness initial={{ ...emptyProfileDraft(), birthYear: 2016, birthMonth: 1 }} />);
    expect(screen.getByText(/designed for people aged 13 and older/)).toBeInTheDocument();

    cleanup();
    render(
      <Harness
        initial={{ ...emptyProfileDraft(), birthYear: 2012, birthMonth: 1 }}
        showLifeStage
      />,
    );
    expect(screen.getByText(/you're under 18/i)).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: /Pregnancy or lactation/ }));
    const options = await screen.findAllByRole('option');
    await user.click(options[1] as HTMLElement);
    expect(draft().lifeStage).not.toBe('none');

    cleanup();
    render(<Harness isDisabled showWeight={false} />);
    expect(screen.getByRole('radio', { name: 'Female' })).toBeDisabled();
    expect(screen.queryByRole('textbox', { name: /^Weight/ })).toBeNull();
  });

  it('(Q3-4-8) describes activity level as including normal daily movement and planned workouts', () => {
    render(<Harness />);
    expect(screen.queryByText(/Outside of planned workouts/i)).toBeNull();
    expect(
      screen.getByText(/Includes your normal daily movement and planned workouts/i),
    ).toBeInTheDocument();
  });

  it('(K120) uses activityDescription as the Activity level accessible description while keeping radios enabled', async () => {
    const user = userEvent.setup();
    const { rerender } = render(
      <Harness initial={{ ...emptyProfileDraft(), activityPal: 1.55 }} />,
    );
    const group = screen.getByRole('radiogroup', { name: 'Activity level' });
    expect(group).toHaveAccessibleDescription(
      'Includes your normal daily movement and planned workouts.',
    );
    expect(screen.getByRole('radio', { name: /^Lightly active/ })).toBeChecked();

    rerender(
      <Harness
        initial={{ ...emptyProfileDraft(), activityPal: 1.55 }}
        activityDescription={ACTIVITY_LEVEL_UNUSED_NOTE}
      />,
    );
    expect(group).toHaveAccessibleDescription(ACTIVITY_LEVEL_UNUSED_NOTE);
    expect(
      screen.queryByText('Includes your normal daily movement and planned workouts.'),
    ).toBeNull();
    expect(screen.getByRole('radio', { name: /^Lightly active/ })).toBeChecked();
    expect(screen.getByRole('radio', { name: /^Active/ })).toBeEnabled();

    await user.click(screen.getByRole('radio', { name: /^Active/ }));
    expect(draft().activityPal).toBe(1.7);
  });
});
