import { cleanup, configure, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteDatabase, ensureMeta, getSettings, getTargets, openDb, put } from '@/db';
import { todayDay } from '@/lib/dates';
import { resetToastsForTests, ToastRegion } from '@/ui/Toast';
import type { SaveTargetsArgs } from './save';

const saver = vi.hoisted(() => ({ fail: false }));

vi.mock('./save', async (importOriginal) => {
  const original = await importOriginal<typeof import('./save')>();
  return {
    ...original,
    saveTargets: (args: SaveTargetsArgs) =>
      saver.fail ? Promise.reject(new Error('offline')) : original.saveTargets(args),
  };
});

const { TargetsPage } = await import('./TargetsPage');
const { SAVE_FAILED_NOTICE, BELOW_FLOOR_ACK_LABEL } = await import('./TargetsEditor');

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

async function renderEditor(): Promise<User> {
  const user = userEvent.setup();
  render(
    <>
      <TargetsPage />
      <ToastRegion />
    </>,
  );
  const save = await screen.findByRole('button', { name: 'Save targets' });
  await waitFor(() => {
    expect(save).toBeEnabled();
  });
  return user;
}

beforeEach(async () => {
  saver.fail = false;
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
});
