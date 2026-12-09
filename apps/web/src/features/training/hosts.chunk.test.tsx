/**
 * K57 follow-up (M1): every training host that embeds a widget (and the floating workout bar) keeps the page usable
 * when its chunk fails. After the grace period an inline "Couldn't load …" message with "Try again" replaces the
 * widget, the sibling content stays, and "Try again" brings the widget back.
 *
 * The floating workout slot is the exception: its own light chunk fails silently (nothing shown, a warning logged) and
 * is tried again on the next route; the bar's chunk has a message boundary inside `ActiveWorkoutSlot` (see
 * `components/ActiveWorkoutSlot.chunk.test.tsx`).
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

const chunks = vi.hoisted(() => ({ online: false, path: '/today' }));
const logged = vi.hoisted(() => vi.fn());

vi.mock('@/lib/log', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@/lib/log')>()),
  log: logged,
}));
// The slot host reads the route to retry after a navigation; the test moves the path by hand.
vi.mock('@tanstack/react-router', () => ({
  useLocation: ({ select }: { select: (location: { pathname: string }) => string }) =>
    select({ pathname: chunks.path }),
}));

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
];

describe('training hosts: a failed chunk stays inside its own corner (K57 follow-up M1)', () => {
  useChunkGuardTimers();

  it.each(HOSTS)(
    '$widget: inline message, sibling stays, Try again recovers',
    async ({ widget, message, element }) => {
      vi.spyOn(console, 'error').mockImplementation(() => undefined);
      chunks.online = false;
      logged.mockClear();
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
      // This host's own boundary caught it.
      expect(logged).toHaveBeenCalledWith('warn', 'training', 'widget.chunkFailed', {
        widget,
        error: 'Error',
      });
      expect(screen.getByRole('heading', { name: 'Page content' })).toBeInTheDocument();
      expect(screen.queryByTestId(`loaded-${widget}`)).not.toBeInTheDocument();

      chunks.online = true;
      await user.click(within(card).getByRole('button', { name: 'Try again' }));
      expect(
        await screen.findByTestId(`loaded-${widget}`, {}, { timeout: 20_000 }),
      ).toBeInTheDocument();
      expect(screen.queryByTestId('chunk-card-error')).not.toBeInTheDocument();
      expect(screen.getByRole('heading', { name: 'Page content' })).toBeInTheDocument();
      // Focus does not fall to <body> when the button that had it unmounts: it moves to the recovered content.
      expect(document.activeElement).not.toBe(document.body);
      expect(document.activeElement).toContainElement(screen.getByTestId(`loaded-${widget}`));
    },
  );

  it('activeWorkoutSlot: a failed light chunk is silent, logged, and tried again on the next route', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => undefined);
    chunks.online = false;
    chunks.path = '/today';
    logged.mockClear();
    // A new element each time: React skips an identical one, and the mocked route is read on render.
    const page = () => (
      <main>
        <h1>Page content</h1>
        <ActiveWorkoutSlotHost />
      </main>
    );
    const { rerender } = render(page());

    // The import rejects in real time, then the grace period (fake time) passes before the boundary sees it.
    const warnings = () =>
      logged.mock.calls.filter(([, , code]) => code === 'lazy_render_failed').length;
    const untilWarnings = async (count: number) => {
      for (let i = 0; i < 2000 && warnings() < count; i += 1) {
        await act(async () => {
          await vi.advanceTimersByTimeAsync(100);
          await new Promise<void>((resolve) => {
            setImmediate(resolve);
          });
        });
      }
    };
    await untilWarnings(1);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS * 3);
    });
    // No message, no button: without the slot's chunk no one can know whether a workout is active.
    expect(screen.queryByTestId('chunk-card-error')).not.toBeInTheDocument();
    expect(screen.queryByRole('status')).not.toBeInTheDocument();
    expect(screen.queryByRole('button')).not.toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Page content' })).toBeInTheDocument();
    expect(logged).toHaveBeenCalledWith('warn', 'training', 'lazy_render_failed', {
      widget: 'activeWorkoutSlot',
      error: 'Error',
    });

    // Another route while still offline: exactly one more attempt, and no loop while the route stays the same.
    chunks.path = '/train';
    rerender(page());
    await untilWarnings(2);
    expect(warnings()).toBe(2);
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS * 10);
      await new Promise<void>((resolve) => {
        setImmediate(resolve);
      });
    });
    rerender(page()); // same route again (a re-render, not a navigation)
    await act(async () => {
      await vi.advanceTimersByTimeAsync(CHUNK_FAILURE_GRACE_MS * 10);
      await new Promise<void>((resolve) => {
        setImmediate(resolve);
      });
    });
    expect(warnings()).toBe(2);
    expect(screen.queryByTestId('chunk-card-error')).not.toBeInTheDocument();

    // The network is back and the user navigates: the slot loads without a reload.
    chunks.online = true;
    chunks.path = '/settings';
    rerender(page());
    expect(
      await screen.findByTestId('loaded-activeWorkoutBar', {}, { timeout: 20_000 }),
    ).toBeInTheDocument();
    // A route change is not a recovery the user asked for: it must not take focus.
    expect(document.activeElement).toBe(document.body);
  });
});
