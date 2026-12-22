import { cleanup, configure, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SINGLETON_IDS } from '@castiron/core/schema';
import { deleteDatabase, ensureMeta, getSettings, getTargets, listAll, openDb, put } from '@/db';
import { todayDay } from '@/lib/dates';
import { resetToastsForTests, ToastRegion } from '@/ui/Toast';
import type { SaveTargetsArgs } from './save';

const saver = vi.hoisted(() => ({ fail: false, unsafe: false }));

vi.mock('./save', async (importOriginal) => {
  const original = await importOriginal<typeof import('./save')>();
  return {
    ...original,
    saveTargets: (args: SaveTargetsArgs) => {
      if (saver.fail) return Promise.reject(new Error('offline'));
      if (saver.unsafe) {
        return Promise.reject(new original.UnsafeTargetsError(['belowMinimum', 'lifeStage']));
      }
      return original.saveTargets(args);
    },
  };
});

const { TargetsPage } = await import('./TargetsPage');
const { SAVE_FAILED_NOTICE, BELOW_FLOOR_ACK_LABEL, NUMBERS_LIGHT_TARGETS_NOTICE } =
  await import('./TargetsEditor');
const { ACTIVITY_LEVEL_UNUSED_NOTE, NUMBERS_LIGHT_GOAL_NOTICE } = await import('./copy');

async function seed(birthYearMonth = '1990-06'): Promise<void> {
  const settings = await getSettings();
  await put('settings', {
    ...settings,
    units: { ...settings.units, mass: 'kg', length: 'cm', energy: 'kcal', volume: 'ml' },
    profile: {
      ...settings.profile,
      equationSex: 'female',
      birthYearMonth,
      heightCm: 165,
      activityPal: 1.55,
      lifeStage: 'none',
    },
  } as never);
  await put('bodyMetrics', {
    id: crypto.randomUUID(),
    kind: 'weight',
    day: todayDay(),
    loggedAt: 1,
    measure: { value: 70, unit: 'kg' },
    note: '',
    excludeFromTrend: false,
  } as never);
}

/** Numbers-light on, with the stored targets patched (for example a goal Numbers-light no longer offers). */
async function seedNumbersLight(targets: Record<string, unknown> = {}): Promise<void> {
  const settings = await getSettings();
  await put('settings', {
    ...settings,
    wellbeing: { ...settings.wellbeing, numbersLight: true },
  });
  await put('targets', {
    ...(await getTargets()),
    id: SINGLETON_IDS.targets,
    ...targets,
  });
}

type User = ReturnType<typeof userEvent.setup>;

async function pick(user: User, field: RegExp, option: string): Promise<void> {
  await user.click(screen.getByRole('button', { name: field }));
  await user.click(await screen.findByRole('option', { name: option }));
}

async function replaceText(user: User, field: RegExp | string, text: string): Promise<void> {
  const input = screen
    .getAllByLabelText(field)
    .find((element): element is HTMLInputElement => element instanceof HTMLInputElement);
  if (input === undefined) throw new Error(`No input labelled ${String(field)}`);
  await user.clear(input);
  await user.type(input, text);
}

function renderPage(): User {
  const user = userEvent.setup();
  render(
    <>
      <TargetsPage />
      <ToastRegion />
    </>,
  );
  return user;
}

async function renderEditor(): Promise<User> {
  const user = renderPage();
  const save = await screen.findByRole('button', { name: 'Save targets' });
  await waitFor(() => {
    expect(save).toBeEnabled();
  });
  return user;
}

beforeEach(async () => {
  saver.fail = false;
  saver.unsafe = false;
  window.localStorage.clear();
  resetToastsForTests();
  await deleteDatabase();
  await openDb();
  await ensureMeta();
});

afterEach(async () => {
  cleanup();
  resetToastsForTests();
  await deleteDatabase();
});

// These component tests drive real forms and IndexedDB; give them room when the machine is loaded.
vi.setConfig({ testTimeout: 30_000 });
configure({ asyncUtilTimeout: 8000 });

describe('TargetsEditor', () => {
  it('edits mode, goal, macros, schedule, water and details, then saves and undoes', async () => {
    await seed();
    const user = await renderEditor();

    await user.click(screen.getByRole('radio', { name: /^Static/ }));
    await user.click(await screen.findByRole('radio', { name: /^Low PAL/ }));

    await user.click(screen.getByRole('radio', { name: /^Lose weight/ }));
    await replaceText(user, /Weekly rate/, '0.75');
    await replaceText(user, /Goal weight/, '62');
    await user.click(screen.getByRole('radio', { name: /^Gain weight/ }));
    await user.click(screen.getByRole('radio', { name: /^Maintain/ }));

    await user.click(screen.getByRole('radio', { name: /^High protein/ }));
    await user.click(screen.getByRole('radio', { name: /^Custom/ }));
    await replaceText(user, /Protein \(g per kg/, '2');
    await replaceText(user, /Fat \(% of energy\)/, '35');
    expect(screen.getByRole('switch', { name: /Lean-mass protein/ })).toBeDisabled();
    await replaceText(user, /Protein \(g per kg/, '9');
    expect(screen.getByRole('button', { name: 'Save targets' })).toBeDisabled();
    await replaceText(user, /Protein \(g per kg/, '2');

    await pick(user, /Weekly check-in day/, 'Friday');
    await user.click(screen.getByRole('switch', { name: /Training-day shift/ }));
    await replaceText(user, /Shift size/, '15');

    const turnOff = screen.queryByRole('button', { name: 'Turn off water target' });
    if (turnOff === null) {
      await user.click(screen.getByRole('button', { name: 'Turn on water target' }));
    }
    await replaceText(user, /Daily water/, '3000');
    await user.click(screen.getByRole('button', { name: 'Use default' }));
    await user.click(screen.getByRole('button', { name: 'Turn off water target' }));
    expect(screen.getByText('Water target is off.')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Turn on water target' }));

    await replaceText(user, /^Height/, '170');
    await user.click(screen.getByRole('radio', { name: 'Male' }));
    await user.click(screen.getByRole('radio', { name: /^Active/ }));
    await pick(user, /Month/, 'March');
    await replaceText(user, /^Year/, '1991');

    await user.click(screen.getByRole('button', { name: 'Save targets' }));
    await waitFor(async () => {
      const targets = await getTargets();
      expect(targets.mode).toBe('static');
      expect(targets.checkInWeekday).toBe(5);
    });
    expect((await getSettings()).profile.heightCm).toBe(170);

    await user.click(await screen.findByRole('button', { name: 'Undo' }));
    await waitFor(async () => {
      expect((await getTargets()).mode).toBe('adaptive');
    });
    expect((await getSettings()).profile.heightCm).toBe(165);
  }, 60_000);

  it('asks for acknowledgement before a manual target below the floor', async () => {
    await seed();
    const user = await renderEditor();

    await user.click(screen.getByRole('radio', { name: /^Manual/ }));
    await replaceText(user, /^Energy/, '900');
    expect(screen.getByRole('button', { name: 'Save targets' })).toBeDisabled();
    const use = screen.getByRole('button', { name: 'Use this target' });
    expect(use).toBeDisabled();
    await user.click(screen.getByRole('checkbox', { name: BELOW_FLOOR_ACK_LABEL }));
    await user.click(use);
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Save targets' })).toBeEnabled();
    });

    await replaceText(user, /^Energy/, '850');
    await user.click(screen.getByRole('button', { name: 'Keep safe floor' }));
    await replaceText(user, /^Protein/, '120');
    await replaceText(user, /^Fiber/, '30');
    await user.click(screen.getByRole('button', { name: 'Save targets' }));
    await waitFor(async () => {
      expect((await getTargets()).mode).toBe('manual');
    });
  });

  it('hides goals and macros when targets are off', async () => {
    await seed();
    const user = await renderEditor();
    await user.click(screen.getByRole('radio', { name: /^Off/ }));
    expect(screen.queryByRole('radio', { name: /^Lose weight/ })).toBeNull();
    expect(screen.getAllByText(/Tracking only/).length).toBeGreaterThan(0);
    await user.click(screen.getByRole('button', { name: 'Save targets' }));
    await waitFor(async () => {
      expect((await getTargets()).mode).toBe('off');
    });
  });

  it('turns weight-loss goals off for someone under 18', async () => {
    await seed(`${String(Number(todayDay().slice(0, 4)) - 16)}-01`);
    render(
      <>
        <TargetsPage />
        <ToastRegion />
      </>,
    );
    expect((await screen.findAllByText(/under 18/i)).length).toBeGreaterThan(0);
    expect(screen.queryByRole('radio', { name: /^Lose weight/ })).toBeNull();
    expect(screen.getByRole('radio', { name: /^Adaptive/ })).toBeDisabled();
  });

  it('keeps the draft and offers a retry when saving fails', async () => {
    await seed();
    const user = await renderEditor();
    saver.fail = true;
    await user.click(screen.getByRole('button', { name: 'Save targets' }));
    expect(await screen.findByText(SAVE_FAILED_NOTICE)).toBeInTheDocument();
    saver.fail = false;
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    await waitFor(async () => {
      expect((await getTargets()).mode).toBe('adaptive');
    });
    expect(screen.queryByText(SAVE_FAILED_NOTICE)).toBeNull();
  });

  it('gives each group one visible heading and keeps its accessible name', async () => {
    await seed();
    await renderEditor();
    for (const name of ['Target mode', 'Goal']) {
      expect(screen.getAllByRole('heading', { name })).toHaveLength(1);
      expect(screen.getByRole('radiogroup', { name })).toBeInTheDocument();
    }
  });

  describe('with Numbers-light on (WB-2)', () => {
    it('offers Maintain only, with no weekly rate or goal weight', async () => {
      await seed();
      await seedNumbersLight();
      await renderEditor();
      expect(await screen.findByText(NUMBERS_LIGHT_GOAL_NOTICE)).toBeInTheDocument();
      expect(screen.getByRole('radio', { name: /^Maintain/ })).toBeChecked();
      expect(screen.getByRole('radio', { name: /^Lose weight/ })).toBeDisabled();
      expect(screen.getByRole('radio', { name: /^Gain weight/ })).toBeDisabled();
      expect(screen.queryAllByLabelText(/Weekly rate/)).toHaveLength(0);
      expect(screen.queryAllByLabelText(/Goal weight/)).toHaveLength(0);
    });

    it('shows a stored Lose goal as Maintain and saves it as Maintain', async () => {
      await seed();
      await seedNumbersLight({
        goal: 'lose',
        ratePctPerWeek: 0.75,
        goalWeight: { value: 60, unit: 'kg' },
      });
      const user = await renderEditor();
      await screen.findByText(NUMBERS_LIGHT_GOAL_NOTICE);
      expect(screen.getByRole('radio', { name: /^Maintain/ })).toBeChecked();
      expect(screen.getByRole('radio', { name: /^Lose weight/ })).not.toBeChecked();
      expect(screen.queryAllByLabelText(/Goal weight/)).toHaveLength(0);

      await user.click(screen.getByRole('button', { name: 'Save targets' }));
      await waitFor(async () => {
        expect((await getTargets()).goal).toBe('maintain');
      });
      const [checkIn] = await listAll('checkIns');
      expect(checkIn?.goal).toBe('maintain');
    });

    it('words the below-floor warning without a number', async () => {
      await seed();
      await seedNumbersLight({
        mode: 'manual',
        manual: { energyKcal: 900, proteinG: 100, carbsG: 80, fatG: 30, fiberG: 25 },
      });
      renderPage();
      const warning = await screen.findByText(/lower than the general safe floor/);
      expect(warning.textContent).not.toMatch(/\d/);
      expect(warning.textContent).not.toMatch(/kcal|kJ/i);
    });
  });

  it('refreshes the check-in base after a save, so the next save sees the previous targets', async () => {
    await seed();
    const user = await renderEditor();
    await user.click(screen.getByRole('button', { name: 'Save targets' }));
    await waitFor(async () => {
      expect(await listAll('checkIns')).toHaveLength(1);
    });
    await user.click(await screen.findByRole('radio', { name: /^Lose weight/ }));
    await user.click(screen.getByRole('button', { name: 'Save targets' }));
    await waitFor(async () => {
      expect(await listAll('checkIns')).toHaveLength(2);
    });

    const inputs = (await listAll('checkIns')).map((checkIn) => ({
      targets: checkIn.targets,
      previous: (checkIn.inputs as { previousTargets?: unknown }).previousTargets ?? null,
    }));
    const second = inputs.find((entry) => entry.previous !== null);
    const first = inputs.find((entry) => entry.previous === null);
    expect(first).toBeDefined();
    expect(second?.previous).toEqual(first?.targets);
  }, 60_000);

  it('shows why the core refused and offers no retry', async () => {
    await seed();
    const user = await renderEditor();
    saver.unsafe = true;
    await user.click(screen.getByRole('button', { name: 'Save targets' }));
    expect(await screen.findByText(/below the safe minimum/)).toBeInTheDocument();
    expect(screen.getByText(/pregnant or breastfeeding/)).toBeInTheDocument();
    expect(screen.queryByText(SAVE_FAILED_NOTICE)).toBeNull();
    expect(screen.queryByRole('button', { name: 'Try again' })).toBeNull();
    expect(await listAll('checkIns')).toHaveLength(0);
  });

  it('blocks Save while Shift size is out of range or not a whole number', async () => {
    await seed();
    const user = await renderEditor();
    await user.click(screen.getByRole('switch', { name: /Training-day shift/ }));
    for (const text of ['60', '12.5']) {
      await replaceText(user, /Shift size/, text);
      expect(screen.getByRole('button', { name: 'Save targets' })).toBeDisabled();
      expect(screen.getByText(/Fix the highlighted fields/)).toBeInTheDocument();
    }
    await replaceText(user, /Shift size/, '15');
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Save targets' })).toBeEnabled();
    });
    expect(screen.queryByText(/Fix the highlighted fields/)).toBeNull();
  });

  it('blocks Save while Daily water is out of range, and Use default clears it', async () => {
    await seed();
    await put('targets', {
      ...(await getTargets()),
      id: SINGLETON_IDS.targets,
      waterMl: 2000,
    });
    const user = await renderEditor();
    for (const text of ['100', '2000.5']) {
      await replaceText(user, /Daily water/, text);
      expect(screen.getByRole('button', { name: 'Save targets' })).toBeDisabled();
    }
    await user.click(screen.getByRole('button', { name: 'Use default' }));
    await waitFor(() => {
      expect(screen.getByRole('button', { name: 'Save targets' })).toBeEnabled();
    });
  });

  describe('a required number that is cleared and left', () => {
    async function clearAndBlur(user: User, field: RegExp): Promise<HTMLInputElement> {
      const input = screen
        .getAllByLabelText(field)
        .find((element): element is HTMLInputElement => element instanceof HTMLInputElement);
      if (input === undefined) throw new Error(`No input labelled ${String(field)}`);
      await user.clear(input);
      await user.tab();
      return input;
    }

    async function expectBlocked(
      user: User,
      input: HTMLInputElement,
      message: RegExp,
    ): Promise<void> {
      await waitFor(() => {
        expect(input).toHaveAttribute('aria-invalid', 'true');
      });
      expect(screen.getByText(message)).toBeInTheDocument();
      const save = screen.getByRole('button', { name: 'Save targets' });
      expect(save).toBeDisabled();
      expect(screen.getByText(/Fix the highlighted fields/)).toBeInTheDocument();
      await user.click(save);
      expect(await listAll('checkIns')).toHaveLength(0);
    }

    it('marks Shift size invalid, says what is allowed and writes nothing', async () => {
      await seed();
      const user = await renderEditor();
      await user.click(screen.getByRole('switch', { name: /Training-day shift/ }));
      const input = await clearAndBlur(user, /Shift size/);
      await expectBlocked(user, input, /Enter a whole number between 0 and 50\./);
      expect((await getTargets()).trainingDayShift.enabled).toBe(false);
    });

    it('marks Daily water invalid, says what is allowed and writes nothing', async () => {
      await seed();
      await put('targets', {
        ...(await getTargets()),
        id: SINGLETON_IDS.targets,
        waterMl: 2000,
      });
      const user = await renderEditor();
      const input = await clearAndBlur(user, /Daily water/);
      await expectBlocked(user, input, /Enter a whole number between 250 and 10[,.\s\u00a0]?000\./);
      expect((await getTargets()).waterMl).toBe(2000);
    });
  });

  it('(Q3-4-10 / B1 / m2) keeps form before Your targets in DOM order, renders mobile summary, and shows Estimate + Why these numbers math (hidden in Numbers-light)', async () => {
    await seed();
    const user = await renderEditor();
    const modeHeading = screen.getByRole('heading', { name: 'Target mode' });
    const previewHeading = screen.getByRole('heading', { name: 'Your targets' });
    // Form comes before Your targets in DOM/focus order (m2, WCAG 1.3.2 & 2.4.3).
    expect(
      Boolean(
        modeHeading.compareDocumentPosition(previewHeading) & Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);
    const mobileSummary = screen.getByTestId('targets-mobile-summary');
    expect(mobileSummary).toBeInTheDocument();
    expect(
      Boolean(
        mobileSummary.compareDocumentPosition(modeHeading) & Node.DOCUMENT_POSITION_FOLLOWING,
      ),
    ).toBe(true);

    const previewCard = previewHeading.closest('[data-ui="card"]') as HTMLElement;
    expect(previewCard).not.toBeNull();
    expect(within(previewCard).getByTestId('targets-preview-energy')).toBeInTheDocument();
    expect(
      within(previewCard).getByText(/Formula estimate \(±15%\)|Estimate \(±/i),
    ).toBeInTheDocument();
    const whyTrigger = within(previewCard).getByRole('button', { name: /Why these numbers\?/i });
    await user.click(whyTrigger);
    expect(within(previewCard).getByText(/BMR|Resting energy/i)).toBeInTheDocument();
    expect(within(previewCard).getByText('Macro preset', { selector: 'dt' })).toBeInTheDocument();

    // Review & save focuses Save targets (MINOR-2), not Why these numbers?.
    await user.click(within(mobileSummary).getByRole('button', { name: 'Review & save' }));
    expect(screen.getByRole('button', { name: 'Save targets' })).toHaveFocus();

    // Numbers-light hides the energy figure, uncertainty range, and math breakdown in both preview and mobile summary.
    cleanup();
    await seedNumbersLight();
    renderPage();
    await screen.findByText(NUMBERS_LIGHT_TARGETS_NOTICE);
    await screen.findByRole('button', { name: 'Save targets' });
    const nlPreviewCard = screen
      .getByRole('heading', { name: 'Your targets' })
      .closest('[data-ui="card"]') as HTMLElement;
    expect(nlPreviewCard).not.toBeNull();
    expect(
      within(nlPreviewCard).queryByRole('button', { name: /Why these numbers\?/i }),
    ).toBeNull();
    expect(within(nlPreviewCard).queryByTestId('targets-preview-energy')).toBeNull();
    expect(within(nlPreviewCard).queryByText(/Formula estimate|Estimate \(±|kcal|kJ/)).toBeNull();
    expect(within(screen.getByTestId('targets-mobile-summary')).queryByText(/kcal|kJ/i)).toBeNull();
  });

  it('(K120) swaps the Activity level description in Static Low PAL + 50% mode only, following guards before Save', async () => {
    await seed();
    const user = await renderEditor();
    const defaultDesc = 'Includes your normal daily movement and planned workouts.';
    const activityGroup = screen.getByRole('radiogroup', { name: 'Activity level' });
    const lightlyActive = within(activityGroup).getByRole('radio', { name: /^Lightly active/ });

    expect(activityGroup).toHaveAccessibleDescription(defaultDesc);
    expect(lightlyActive).toBeChecked();
    expect(lightlyActive).toBeEnabled();

    await user.click(screen.getByRole('radio', { name: /^Static/ }));
    expect(activityGroup).toHaveAccessibleDescription(defaultDesc);

    await user.click(
      await screen.findByRole('radio', { name: /^Low PAL \+ 50% of logged exercise/ }),
    );
    expect(activityGroup).toHaveAccessibleDescription(ACTIVITY_LEVEL_UNUSED_NOTE);
    expect(lightlyActive).toBeChecked();
    expect(lightlyActive).toBeEnabled();

    await user.click(screen.getByRole('radio', { name: /^PAL includes exercise \(default\)/ }));
    expect(activityGroup).toHaveAccessibleDescription(defaultDesc);
    expect(lightlyActive).toBeChecked();

    await user.click(screen.getByRole('radio', { name: /^Low PAL \+ 50% of logged exercise/ }));
    expect(activityGroup).toHaveAccessibleDescription(ACTIVITY_LEVEL_UNUSED_NOTE);

    // Leaving Static restores the default note; returning to Static restores the unused note.
    await user.click(screen.getByRole('radio', { name: /^Adaptive/ }));
    expect(activityGroup).toHaveAccessibleDescription(defaultDesc);
    await user.click(screen.getByRole('radio', { name: /^Static/ }));
    expect(activityGroup).toHaveAccessibleDescription(ACTIVITY_LEVEL_UNUSED_NOTE);

    // Guard check: under 18 forces effective mode to Off, so the default note returns before Save.
    await replaceText(user, /^Year/, '2014');
    expect(activityGroup).toHaveAccessibleDescription(defaultDesc);
    expect(lightlyActive).toBeChecked();
  });
});
