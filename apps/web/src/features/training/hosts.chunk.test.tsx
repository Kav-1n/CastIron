/**
 * K57 follow-up (M1): every training host that embeds a widget (and the floating workout bar) keeps the page usable
 * when its chunk fails. After the grace period an inline "Couldn't load …" message with "Try again" replaces the
 * widget, the sibling content stays, and "Try again" brings the widget back.
 *
 * Hosts deliberately without this boundary (see the policy comment in `hosts.tsx`): the Today card (the Today route's
 * `CardErrorBoundary` already wraps it) and the two Settings sections (main content of their page).
 */
import type { ReactElement } from 'react';
import { act, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { describe, expect, it, vi } from 'vitest';
import { CHUNK_FAILURE_GRACE_MS } from '@/lib/quietLazy';
import { failChunkImport, useChunkGuardTimers } from '@/test/chunkGuard';
import {
  ActiveWorkoutSlotHost,
  ExerciseHistoryPanel,
  GymEquipmentChecklist,
  GymSwitcher,
  MuscleMap,
} from './hosts';

const chunks = vi.hoisted(() => ({ online: false }));

function loaded(testId: string) {
  return () => <div data-testid={testId} />;
}

vi.mock('./components/ActiveWorkoutSlot', () => ({
  get ActiveWorkoutSlot() {
    if (!chunks.online) throw failChunkImport();
    return loaded('loaded-activeWorkoutBar');
  },
}));
vi.mock('./components/MuscleMap', () => ({
  get MuscleMap() {
    if (!chunks.online) throw failChunkImport();
    return loaded('loaded-muscleMap');
  },
}));
vi.mock('./components/ExerciseHistoryPanel', () => ({
  get ExerciseHistoryPanel() {
    if (!chunks.online) throw failChunkImport();
    return loaded('loaded-exerciseHistory');
  },
}));
vi.mock('./components/GymSwitcher', () => ({
  get GymSwitcher() {
    if (!chunks.online) throw failChunkImport();
    return loaded('loaded-gymSwitcher');
  },
}));
vi.mock('./components/GymEquipmentChecklist', () => ({
  get GymEquipmentChecklist() {
    if (!chunks.online) throw failChunkImport();
    return loaded('loaded-gymEquipment');
  },
}));

interface HostCase {
  readonly widget: string;
  readonly message: RegExp;
  readonly element: () => ReactElement;
}

const HOSTS: readonly HostCase[] = [
  {
    widget: 'muscleMap',
    message: /Couldn't load the muscle map/,
    element: () => <MuscleMap mode="roles" primary={['chest']} />,
  },
  {
    widget: 'exerciseHistory',
    message: /Couldn't load the exercise history/,
    element: () => <ExerciseHistoryPanel exerciseId="fx:bench" />,
  },
  {
    widget: 'gymSwitcher',
    message: /Couldn't load the gym switcher/,
    element: () => <GymSwitcher />,
  },
  {
    widget: 'gymEquipment',
    message: /Couldn't load the equipment list/,
    element: () => (
      <GymEquipmentChecklist {...({} as Parameters<typeof GymEquipmentChecklist>[0])} />
    ),
  },
  {
    widget: 'activeWorkoutBar',
    message: /Couldn't load the workout controls/,
    element: () => <ActiveWorkoutSlotHost />,
  },
];

describe('training hosts: a failed chunk stays inside its own corner (K57 follow-up M1)', () => {
  useChunkGuardTimers();

  it.each(HOSTS)(
    '$widget: inline message, sibling stays, Try again recovers',
    async ({ widget, message, element }) => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      chunks.online = false;
      const user = userEvent.setup({ advanceTimers: (ms) => vi.advanceTimersByTime(ms) });
      render(
        <main>
          <h1>Page content</h1>
          {element()}
        </main>,
      );

      const card = await screen.findByTestId('chunk-card-error', {}, { timeout: 20_000 });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS * 3);
      });
      expect(within(card).getByText(message)).toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Page content' })).toBeInTheDocument();
      expect(screen.queryByTestId(`loaded-${widget}`)).not.toBeInTheDocument();

      chunks.online = true;
      await user.click(within(card).getByRole('button', { name: 'Try again' }));
      expect(
        await screen.findByTestId(`loaded-${widget}`, {}, { timeout: 20_000 }),
      ).toBeInTheDocument();
      expect(screen.queryByTestId('chunk-card-error')).not.toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Page content' })).toBeInTheDocument();
    },
  );
});
