import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { SINGLETON_IDS } from '@castiron/core/schema';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { deleteDatabase, ensureMeta, getSettings, getTargets, openDb, put } from '@/db';
import { todayDay } from '@/lib/dates';

const loader = vi.hoisted(() => ({ fail: false }));

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  Link: ({
    to,
    children,
    ...rest
  }: {
    readonly to: string;
    readonly children?: React.ReactNode;
    readonly [key: string]: unknown;
  }) => (
    <a href={to} {...rest}>
      {children}
    </a>
  ),
}));

vi.mock('./checkInInput', async (importOriginal) => {
  const original = await importOriginal<typeof import('./checkInInput')>();
  return {
    ...original,
    buildCheckInInput: (day: string) =>
      loader.fail ? Promise.reject(new Error('offline')) : original.buildCheckInInput(day),
  };
});

const { TargetsPage } = await import('./TargetsPage');
const { NUMBERS_LIGHT_TARGETS_NOTICE, READ_ONLY_NOTICE } = await import('./TargetsEditor');

async function expectNoAxe(): Promise<void> {
  // `region` and `role-img-alt` are artifacts of rendering outside the app shell (see onboarding/pages.test.tsx).
  const results = await axe.run(document.body, {
    rules: {
      'color-contrast': { enabled: false },
      region: { enabled: false },
      'role-img-alt': { enabled: false },
    },
  });
  expect(results.violations.map((violation) => violation.id)).toEqual([]);
}

async function seedProfile(): Promise<void> {
  const settings = await getSettings();
  await put('settings', {
    ...settings,
    profile: {
      ...settings.profile,
      equationSex: 'female',
      birthYearMonth: '1990-06',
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

beforeEach(async () => {
  loader.fail = false;
  window.localStorage.clear();
  await deleteDatabase();
  await openDb();
  await ensureMeta();
});

afterEach(async () => {
  cleanup();
  await deleteDatabase();
});

// These component tests drive a real editor and IndexedDB; give them room when the machine is loaded.
vi.setConfig({ testTimeout: 30_000 });

describe('TargetsPage', () => {
  it('shows a loading state, then the editor with an incomplete-details notice and Save disabled', async () => {
    render(<TargetsPage />);
    expect(screen.getByRole('heading', { level: 1, name: 'Targets' })).toBeInTheDocument();
    expect(await screen.findByRole('button', { name: 'Save targets' })).toBeDisabled();
    expect(screen.getAllByText(/height, age|details/i).length).toBeGreaterThan(0);
    await expectNoAxe();
  });

  it('offers a retry when the stored data does not load', async () => {
    const user = userEvent.setup();
    loader.fail = true;
    render(<TargetsPage />);
    expect(await screen.findByText("Targets didn't load")).toBeInTheDocument();
    loader.fail = false;
    await user.click(screen.getByRole('button', { name: /try again|retry/i }));
    expect(await screen.findByRole('button', { name: 'Save targets' })).toBeInTheDocument();
  });

  it('works out targets from the stored profile and saves them once (one mode, one record)', async () => {
    const user = userEvent.setup();
    await seedProfile();
    render(<TargetsPage />);
    const save = await screen.findByRole('button', { name: 'Save targets' });
    await waitFor(() => {
      expect(save).toBeEnabled();
    });
    expect(screen.getByRole('heading', { name: 'Your targets' })).toBeInTheDocument();
    expect(document.body.textContent).toMatch(/kcal/);
    await expectNoAxe();

    await user.click(save);
    await waitFor(async () => {
      const targets = await getTargets();
      expect(targets.mode).toBe('adaptive');
    });
  });

  it('shows no energy or weight number in Numbers-light and explains the paused check-ins', async () => {
    await seedProfile();
    const settings = await getSettings();
    await put('settings', { ...settings, wellbeing: { numbersLight: true } });
    const { container } = render(<TargetsPage />);
    expect(await screen.findByText(NUMBERS_LIGHT_TARGETS_NOTICE)).toBeInTheDocument();
    await waitFor(() => {
      expect(within(container).getByRole('button', { name: 'Save targets' })).toBeEnabled();
    });
    expect(container.textContent).not.toMatch(/kcal|kJ/);
    expect(container.textContent).not.toMatch(/\b\d{2,3}(\.\d)? ?(kg|lb)\b/);
    await expectNoAxe();
  });

  it('shows a record written by a newer Castiron but never lets it be saved', async () => {
    await seedProfile();
    await put('targets', { ...(await getTargets()), id: SINGLETON_IDS.targets });
    const db = await openDb();
    await db.table('targets').update(SINGLETON_IDS.targets, { v: 2 });
    render(<TargetsPage />);
    expect(await screen.findByText(READ_ONLY_NOTICE)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save targets' })).toBeDisabled();
  });

  it('(Q3-4-15) empty /targets has no disabled-and-checked mode radio, shows the incomplete-profile notice once, and jumps to Your details', async () => {
    const user = userEvent.setup();
    render(<TargetsPage />);
    await screen.findByRole('button', { name: 'Save targets' });
    const adaptive = screen.getByRole('radio', { name: /^Adaptive/ });
    expect(adaptive.hasAttribute('disabled') && (adaptive as HTMLInputElement).checked).toBe(false);
    expect(
      screen.getAllByText(
        'Complete your profile (height, age, activity) to enable Adaptive or Static targets',
      ),
    ).toHaveLength(1);
    const jump = screen.getByRole('button', { name: /Complete details/i });
    await user.click(jump);
    const detailsCard = screen
      .getByRole('heading', { name: 'Your details' })
      .closest('[data-ui="card"]') as HTMLElement;
    expect(detailsCard).not.toBeNull();
    expect(detailsCard.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).toBe(document.getElementById('targets-birth-year'));
  });
});
