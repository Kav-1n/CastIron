import { render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it } from 'vitest';
import { activeGym, gymFromPreset } from '@castiron/core/training';
import { getSettings } from '@/db';
import { GymSwitcher } from './components/GymSwitcher';
import { useGyms } from './gyms';
import { writeGyms } from './gymWrite';
import { makeUuid, resetTrainingTestDb } from './test/fixtures';

function ActiveGymProbe() {
  const { active } = useGyms();
  return <span data-testid="active-gym">{JSON.stringify(active)}</span>;
}

describe('useGyms parity with activeGym(settings.gyms) and GymSwitcher visibility', () => {
  beforeEach(async () => {
    await resetTrainingTestDb();
  });

  it('matches activeGym(settings.gyms) on default settings and hides GymSwitcher with 1 gym', async () => {
    const settings = await getSettings();
    const expected = activeGym(settings.gyms);

    render(
      <>
        <ActiveGymProbe />
        <GymSwitcher />
      </>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('active-gym').textContent).toBe(JSON.stringify(expected));
    });
    expect(screen.queryByRole('button', { name: /Training at:/i })).not.toBeInTheDocument();
  });

  it('matches activeGym(settings.gyms) with multiple gyms and shows GymSwitcher', async () => {
    const commercial = gymFromPreset('fullGym', { id: makeUuid(701), name: 'Commercial' });
    const home = gymFromPreset('dumbbellsBench', { id: makeUuid(702), name: 'Home Gym' });
    await writeGyms({ activeId: home.id, list: [commercial, home] });

    const settings = await getSettings();
    const expected = activeGym(settings.gyms);
    expect(expected.id).toBe(home.id);

    render(
      <>
        <ActiveGymProbe />
        <GymSwitcher />
      </>,
    );

    await waitFor(() => {
      expect(screen.getByTestId('active-gym').textContent).toBe(JSON.stringify(expected));
    });
    expect(screen.getByRole('button', { name: /Training at: Home Gym/i })).toBeInTheDocument();
  });
});
