/**
 * Q3-3-17: the custom exercise editor.
 *
 * - No inner card title repeats the page heading.
 * - Primary and Secondary are chip groups (toggle buttons); a muscle is in one of them at most.
 * - Create sits in a sticky action bar, last (on the right), after Cancel; the validation message still shows.
 * - From 1024 px a preview pane shows the glyph and the muscle map of the picks; below it nothing mounts.
 */
import { type ReactNode } from 'react';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRouter,
} from '@tanstack/react-router';
import { render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { listAll, put } from '@/db';
import { CustomExerciseEditor } from './CustomExerciseEditor';
import {
  SAMPLE_CATALOG,
  makeUuid,
  makeWorkoutInput,
  resetTrainingTestDb,
  seedCatalogExercises,
} from '../test/fixtures';

function renderInRouter(ui: ReactNode) {
  const rootRoute = createRootRoute({ component: () => <>{ui}</> });
  const router = createRouter({
    routeTree: rootRoute,
    history: createMemoryHistory({ initialEntries: ['/train/exercises/new'] }),
  });
  return render(<RouterProvider router={router} />);
}

function mockWide(matches: boolean): void {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(() => false),
    })),
  );
}

function group(name: RegExp): HTMLElement {
  return screen.getByRole('group', { name });
}

describe('CustomExerciseEditor (Q3-3-17)', () => {
  beforeEach(async () => {
    await resetTrainingTestDb();
    await seedCatalogExercises(SAMPLE_CATALOG);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('has no inner card title and names the two chip groups', async () => {
    renderInRouter(<CustomExerciseEditor onSaved={() => {}} onCancel={() => {}} />);

    expect(await screen.findByRole('group', { name: /^Primary/ })).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: 'New custom exercise' })).not.toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    const quads = within(group(/^Primary/)).getByRole('button', { name: 'Quadriceps' });
    expect(quads).toHaveAttribute('aria-pressed', 'false');
    expect(
      within(group(/^Secondary/)).getByRole('button', { name: 'Quadriceps' }),
    ).toBeInTheDocument();
  });

  it('keeps a muscle in one group at most', async () => {
    const user = userEvent.setup();
    renderInRouter(<CustomExerciseEditor onSaved={() => {}} onCancel={() => {}} />);

    const primaryChest = within(await screen.findByRole('group', { name: /^Primary/ })).getByRole(
      'button',
      { name: 'Chest' },
    );
    const secondaryChest = within(group(/^Secondary/)).getByRole('button', { name: 'Chest' });

    await user.click(primaryChest);
    expect(primaryChest).toHaveAttribute('aria-pressed', 'true');
    expect(group(/^Primary/)).toHaveAccessibleName(/1 selected/);

    await user.click(secondaryChest);
    expect(secondaryChest).toHaveAttribute('aria-pressed', 'true');
    expect(primaryChest).toHaveAttribute('aria-pressed', 'false');

    await user.click(primaryChest);
    expect(primaryChest).toHaveAttribute('aria-pressed', 'true');
    expect(secondaryChest).toHaveAttribute('aria-pressed', 'false');
  });

  it('puts Create last in the sticky action bar and still validates', async () => {
    const user = userEvent.setup();
    const onSaved = vi.fn();
    const onCancel = vi.fn();
    renderInRouter(<CustomExerciseEditor onSaved={onSaved} onCancel={onCancel} />);

    const bar = await screen.findByTestId('custom-exercise-actions');
    expect(bar.className).toMatch(/\bsticky\b/);
    const buttons = within(bar).getAllByRole('button');
    expect(buttons.map((b) => b.textContent)).toEqual(['Cancel', 'Create exercise']);

    await user.click(within(bar).getByRole('button', { name: 'Create exercise' }));
    expect(await screen.findByText(/Name and at least one primary muscle/i)).toBeInTheDocument();
    expect(onSaved).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/^Name/i), 'Zercher Squat');
    await user.click(within(group(/^Primary/)).getByRole('button', { name: 'Quadriceps' }));
    await user.click(within(group(/^Secondary/)).getByRole('button', { name: 'Glutes' }));
    await user.click(within(bar).getByRole('button', { name: 'Create exercise' }));
    await waitFor(() => {
      expect(onSaved).toHaveBeenCalled();
    });
    const created = (await listAll('customExercises')).find((e) => e.name === 'Zercher Squat');
    expect(created?.muscles.primary).toEqual(['quadriceps']);
    expect(created?.muscles.secondary).toEqual(['glutes']);

    await user.click(within(bar).getByRole('button', { name: 'Cancel' }));
    expect(onCancel).toHaveBeenCalled();
  });

  it('shows a live preview pane from 1024 px', async () => {
    const user = userEvent.setup();
    mockWide(true);
    renderInRouter(<CustomExerciseEditor onSaved={() => {}} onCancel={() => {}} />);

    const preview = await screen.findByRole('complementary', { name: 'Preview' });
    expect(within(preview).getByText('Your exercise')).toBeInTheDocument();

    await user.type(screen.getByLabelText(/^Name/i), 'Zercher Squat');
    await user.click(within(group(/^Primary/)).getByRole('button', { name: 'Quadriceps' }));
    expect(within(preview).getByText('Zercher Squat')).toBeInTheDocument();
    expect(within(preview).getByText(/· Quadriceps$/)).toBeInTheDocument();
    expect(await within(preview).findByRole('img', { name: /Quadriceps/ })).toBeInTheDocument();
  });

  it('mounts no preview below 1024 px', async () => {
    mockWide(false);
    renderInRouter(<CustomExerciseEditor onSaved={() => {}} onCancel={() => {}} />);
    expect(await screen.findByRole('group', { name: /^Primary/ })).toBeInTheDocument();
    expect(screen.queryByRole('complementary', { name: 'Preview' })).not.toBeInTheDocument();
  });

  it('[Q3F-3d m-1] with a workout running, phones end the form with the actions; from 1024 px they clear the bar', async () => {
    await put(
      'workouts',
      makeWorkoutInput({
        id: makeUuid(4300),
        name: 'Upper B',
        status: 'active',
        startedAt: Date.now(),
      }),
    );
    renderInRouter(<CustomExerciseEditor onSaved={() => {}} onCancel={() => {}} />);

    const bar = await screen.findByTestId('custom-exercise-actions');
    // The floating workout bar sits above the tab bar on phones, so no sticky footer rides under it there.
    await waitFor(() => {
      expect(bar.className.split(/\s+/)).not.toContain('sticky');
    });
    const classes = bar.className.split(/\s+/);
    expect(classes).toContain('lg:sticky');
    // From 1024 px the bar floats bottom-right, 380 px wide and 24 px in: Create stays left of it.
    expect(classes).toContain('lg:pr-[calc(380px+2.25rem)]');
    expect(within(bar).getByRole('button', { name: 'Create exercise' })).toBeInTheDocument();
  });

  it('[Q3F-3d n-3] every invalid submit brings the message back into view', async () => {
    const user = userEvent.setup();
    const scrollIntoView = vi.fn();
    Object.defineProperty(Element.prototype, 'scrollIntoView', {
      value: scrollIntoView,
      configurable: true,
      writable: true,
    });
    try {
      renderInRouter(<CustomExerciseEditor onSaved={() => {}} onCancel={() => {}} />);
      const bar = await screen.findByTestId('custom-exercise-actions');
      await user.click(within(bar).getByRole('button', { name: 'Create exercise' }));
      expect(await screen.findByText(/Name and at least one primary muscle/i)).toBeInTheDocument();
      await waitFor(() => {
        expect(scrollIntoView).toHaveBeenCalledTimes(1);
      });
      // The same message again (the user scrolled back down and tapped Create once more).
      await user.click(within(bar).getByRole('button', { name: 'Create exercise' }));
      await waitFor(() => {
        expect(scrollIntoView).toHaveBeenCalledTimes(2);
      });
    } finally {
      delete (Element.prototype as { scrollIntoView?: unknown }).scrollIntoView;
    }
  });
});
