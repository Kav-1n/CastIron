/**
 * Integration tests covering all B6a review probes (Probes A–H) and fix-round items 1–12.
 *
 * Renders the REAL `WorkoutLoggerPage`, `ExerciseSlotCard`, `ActiveWorkoutSlot`, and
 * `WorkoutNumberPad` against fake IndexedDB — zero mocked keypad or set-write callbacks.
 */
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import {
  RouterProvider,
  createMemoryHistory,
  createRootRoute,
  createRoute,
  createRouter,
  Outlet,
} from '@tanstack/react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SETTINGS_DEFAULTS, SINGLETON_IDS } from '@castiron/core/schema';
import { getDb, getMeta, listByIndex, put } from '@/db';
import { ToastRegion, resetToastsForTests } from '@/ui/Toast';
import { ActiveWorkoutSlot } from './components/ActiveWorkoutSlot';
import { contributions } from './index';
import { dispatchTrainingCommand } from './logger/commands';
import { ExerciseSlotCard } from './logger/ExerciseSlotCard';
import { startRestTimer } from './logger/restTimer';
import { WorkoutLoggerPage } from './logger/WorkoutLoggerPage';
import {
  makeSetInput,
  makeUuid,
  makeWorkoutInput,
  resetTrainingTestDb,
  SAMPLE_CATALOG,
  seedCatalogExercises,
} from './test/fixtures';

interface DeferredPutGate {
  readonly promise: Promise<void>;
  readonly resolve: () => void;
  readonly started: Promise<void>;
  readonly markStarted: () => void;
}

const nextSetsPutDeferral: { current: DeferredPutGate | null } = vi.hoisted(() => ({
  current: null,
}));

function armNextSetsPutDeferral(): DeferredPutGate {
  let resolve!: () => void;
  const promise = new Promise<void>((r) => {
    resolve = r;
  });
  let markStarted!: () => void;
  const started = new Promise<void>((r) => {
    markStarted = r;
  });
  const gate: DeferredPutGate = { promise, resolve, started, markStarted };
  nextSetsPutDeferral.current = gate;
  return gate;
}

vi.mock('@/db', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/db')>();
  return {
    ...actual,
    put: async (
      table: Parameters<typeof actual.put>[0],
      record: Parameters<typeof actual.put>[1],
      ...rest: unknown[]
    ) => {
      if (table === 'sets' && nextSetsPutDeferral.current) {
        const gate = nextSetsPutDeferral.current;
        nextSetsPutDeferral.current = null;
        gate.markStarted();
        await gate.promise;
      }
      return (actual.put as (...args: unknown[]) => ReturnType<typeof actual.put>)(
        table,
        record,
        ...rest,
      );
    },
  };
});

const BENCH_ID = 'fx:Barbell_Bench_Press_-_Medium_Grip';

function stubCoarsePointer(isCoarse: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: query.includes('pointer: coarse') ? isCoarse : false,
      media: query,
      onchange: null,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    })),
  );
}

function renderRealLogger(workoutId: string, locale?: string) {
  const rootRoute = createRootRoute({
    component: () => (
      <>
        <Outlet />
        <ToastRegion />
      </>
    ),
  });
  const workoutRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/train/workout/$id',
    component: () => <WorkoutLoggerPage {...(locale ? { locale } : {})} />,
  });
  const trainRoute = createRoute({
    getParentRoute: () => rootRoute,
    path: '/train',
    component: () => <div>Train Hub</div>,
  });
  const router = createRouter({
    routeTree: rootRoute.addChildren([workoutRoute, trainRoute]),
    history: createMemoryHistory({ initialEntries: [`/train/workout/${workoutId}`] }),
  });
  return render(<RouterProvider router={router} />);
}

async function seedThreeRowHistoryAndActiveWorkout(
  options: {
    readonly storedFirstRow?: boolean;
  } = {},
) {
  const priorWorkoutId = makeUuid(501);
  const priorSlotKey = makeUuid(502);
  const activeWorkoutId = makeUuid(503);
  const activeSlotKey = makeUuid(504);

  const tPrior = Date.parse('2026-12-04T10:00:00Z');
  const tActive = Date.parse('2026-12-06T10:00:00Z');

  await put('settings', {
    ...SETTINGS_DEFAULTS,
    id: SINGLETON_IDS.settings,
    training: {
      ...SETTINGS_DEFAULTS.training,
      effort: 'rir',
      autoStartRest: true,
      sound: false,
      haptics: false,
    },
  });

  await put(
    'workouts',
    makeWorkoutInput({
      id: priorWorkoutId,
      day: '2026-12-04',
      startedAt: tPrior,
      endedAt: tPrior + 3600_000,
      status: 'completed',
      name: 'Prior Bench',
      exercises: [
        {
          key: priorSlotKey,
          exerciseId: BENCH_ID,
          supersetGroup: null,
          restSec: 90,
          notes: '',
          target: { sets: [], suggestion: null },
        },
      ],
    }),
  );

  // Previous completed session: 60×10, 80×8, 100×5
  const priorSets = [
    { order: 1000, weight: 60, reps: 10 },
    { order: 2000, weight: 80, reps: 8 },
    { order: 3000, weight: 100, reps: 5 },
  ];
  for (let i = 0; i < priorSets.length; i += 1) {
    const item = priorSets[i];
    if (!item) continue;
    await put(
      'sets',
      makeSetInput(priorWorkoutId, priorSlotKey, BENCH_ID, {
        id: makeUuid(510 + i),
        order: item.order,
        weight: { value: item.weight, unit: 'kg' },
        reps: item.reps,
        rir: 2,
        completedAt: tPrior + (i + 1) * 60_000,
      }),
    );
  }

  await put(
    'workouts',
    makeWorkoutInput({
      id: activeWorkoutId,
      day: '2026-12-06',
      startedAt: tActive,
      endedAt: null,
      status: 'active',
      name: 'Active Bench',
      exercises: [
        {
          key: activeSlotKey,
          exerciseId: BENCH_ID,
          supersetGroup: null,
          restSec: 90,
          notes: '',
          target: { sets: [], suggestion: null },
        },
      ],
    }),
  );

  let storedSetId: string | null = null;
  if (options.storedFirstRow) {
    storedSetId = makeUuid(520);
    await put(
      'sets',
      makeSetInput(activeWorkoutId, activeSlotKey, BENCH_ID, {
        id: storedSetId,
        order: 1000,
        weight: { value: 100, unit: 'kg' },
        reps: 5,
        rir: 2,
        completedAt: null,
      }),
    );
  }

  return { activeWorkoutId, activeSlotKey, storedSetId };
}

async function getLiveWorkoutSets(workoutId: string) {
  const rows = await listByIndex('sets', 'workoutId', { equals: workoutId });
  return rows.filter((r) => !r.deleted).sort((a, b) => a.order - b.order);
}

describe('B6a fix round integration tests (Probes A–H & items 1–12)', () => {
  beforeEach(async () => {
    await resetTrainingTestDb();
    await seedCatalogExercises(SAMPLE_CATALOG);
    resetToastsForTests();
    stubCoarsePointer(false);
  });

  afterEach(() => {
    nextSetsPutDeferral.current?.resolve();
    nextSetsPutDeferral.current = null;
    cleanup();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  // ----------------------------------------------------------------------------------------------------------
  // Item 1 (Blocker) & Item 6 (Minor): Mobile WorkoutNumberPad draft commits (Probes F & G) + de-DE / en-US
  // ----------------------------------------------------------------------------------------------------------
  describe('Item 1 & Item 6: WorkoutNumberPad draft commits (Probes F & G) and locale-aware decimal', () => {
    it(
      '[TR-3] Probe F: coarse-pointer pad on suggested row 1 writes 0 records while typing, promotes set id on Next, and writes 1 completed record (82.5x6) on Done & checkmark',
      { timeout: 15_000 },
      async () => {
        stubCoarsePointer(true);
        const user = userEvent.setup();
        const { activeWorkoutId } = await seedThreeRowHistoryAndActiveWorkout();

        renderRealLogger(activeWorkoutId, 'en-US');
        await screen.findByRole('heading', { name: 'Barbell Bench Press' }, { timeout: 5_000 });

        // Wait for suggested row 1 (60 kg) to appear from prior session
        const weightBtn = await screen.findByRole(
          'button',
          { name: /Set 1 weight in kg, 60 suggested/i },
          { timeout: 5_000 },
        );
        await user.click(weightBtn);

        const pad = await screen.findByRole('group', { name: 'Set value keypad' });
        const backspace = within(pad).getByRole('button', { name: 'Backspace' });
        // Clear "60" and type "82.5"
        await user.click(backspace);
        await user.click(backspace);
        await user.click(within(pad).getByRole('button', { name: /^8$/ }));
        await user.click(within(pad).getByRole('button', { name: /^2$/ }));
        await user.click(within(pad).getByRole('button', { name: 'Decimal point' }));
        await user.click(within(pad).getByRole('button', { name: /^5$/ }));

        // Zero IndexedDB writes while typing!
        expect(await getLiveWorkoutSets(activeWorkoutId)).toHaveLength(0);

        // Press Next -> single write creating set at order 1000 (82.5 x 10, incomplete)
        await user.click(within(pad).getByRole('button', { name: 'Next' }));
        await waitFor(async () => {
          const rows = await getLiveWorkoutSets(activeWorkoutId);
          expect(rows).toHaveLength(1);
          expect(rows[0]?.order).toBe(1000);
          expect(rows[0]?.weight?.value).toBe(82.5);
          expect(rows[0]?.reps).toBe(10);
          expect(rows[0]?.completedAt).toBeNull();
        });

        // Clear "10" and type "6" -> still 1 record, reps not yet persisted mid-typing
        await user.click(backspace);
        await user.click(backspace);
        await user.click(within(pad).getByRole('button', { name: /^6$/ }));
        const midRows = await getLiveWorkoutSets(activeWorkoutId);
        expect(midRows).toHaveLength(1);
        expect(midRows[0]?.reps).toBe(10);

        // Press Done & ✓ -> single write storing 82.5 x 6 AND completedAt !== null
        await user.click(within(pad).getByRole('button', { name: /Done &/i }));
        await waitFor(async () => {
          const finalRows = await getLiveWorkoutSets(activeWorkoutId);
          expect(finalRows).toHaveLength(1);
          expect(finalRows[0]?.order).toBe(1000);
          expect(finalRows[0]?.weight?.value).toBe(82.5);
          expect(finalRows[0]?.reps).toBe(6);
          expect(finalRows[0]?.completedAt).not.toBeNull();
        });
      },
    );

    it(
      '[TR-3] Probe G: coarse-pointer pad on stored row (100x5) preserves both typed weight (105) and typed reps (6) on Next + Done & checkmark',
      { timeout: 15_000 },
      async () => {
        stubCoarsePointer(true);
        const user = userEvent.setup();
        const { activeWorkoutId, storedSetId } = await seedThreeRowHistoryAndActiveWorkout({
          storedFirstRow: true,
        });

        renderRealLogger(activeWorkoutId, 'en-US');
        await screen.findByRole('heading', { name: 'Barbell Bench Press' }, { timeout: 5_000 });

        const weightBtn = await screen.findByRole(
          'button',
          { name: /Set 1 weight in kg, 100$/i },
          { timeout: 5_000 },
        );
        await user.click(weightBtn);

        const pad = await screen.findByRole('group', { name: 'Set value keypad' });
        const backspace = within(pad).getByRole('button', { name: 'Backspace' });
        await user.click(backspace);
        await user.click(backspace);
        await user.click(backspace);
        await user.click(within(pad).getByRole('button', { name: /^1$/ }));
        await user.click(within(pad).getByRole('button', { name: /^0$/ }));
        await user.click(within(pad).getByRole('button', { name: /^5$/ }));

        await user.click(within(pad).getByRole('button', { name: 'Next' }));
        await waitFor(async () => {
          const rows = await getLiveWorkoutSets(activeWorkoutId);
          expect(rows).toHaveLength(1);
          expect(rows[0]?.id).toBe(storedSetId);
          expect(rows[0]?.weight?.value).toBe(105);
          expect(rows[0]?.reps).toBe(5);
        });

        await user.click(backspace);
        await user.click(within(pad).getByRole('button', { name: /^6$/ }));
        await user.click(within(pad).getByRole('button', { name: /Done &/i }));

        await waitFor(async () => {
          const rows = await getLiveWorkoutSets(activeWorkoutId);
          expect(rows).toHaveLength(1);
          expect(rows[0]?.id).toBe(storedSetId);
          expect(rows[0]?.weight?.value).toBe(105);
          expect(rows[0]?.reps).toBe(6);
          expect(rows[0]?.completedAt).not.toBeNull();
        });
      },
    );

    it(
      '[TR-3] Locale-aware number pad uses comma in de-DE and persists 82.5 cleanly on Hide/Close',
      { timeout: 15_000 },
      async () => {
        stubCoarsePointer(true);
        const user = userEvent.setup();
        const { activeWorkoutId } = await seedThreeRowHistoryAndActiveWorkout();

        renderRealLogger(activeWorkoutId, 'de-DE');
        await screen.findByRole('heading', { name: 'Barbell Bench Press' }, { timeout: 5_000 });

        const weightBtn = await screen.findByRole(
          'button',
          { name: /Set 1 weight in kg, 60 suggested/i },
          { timeout: 5_000 },
        );
        await user.click(weightBtn);

        const pad = await screen.findByRole('group', { name: 'Set value keypad' });
        const decBtn = within(pad).getByRole('button', { name: 'Decimal comma' });
        expect(decBtn).toHaveTextContent(',');

        const backspace = within(pad).getByRole('button', { name: 'Backspace' });
        await user.click(backspace);
        await user.click(backspace);
        await user.click(within(pad).getByRole('button', { name: /^8$/ }));
        await user.click(within(pad).getByRole('button', { name: /^2$/ }));
        await user.click(decBtn);
        await user.click(within(pad).getByRole('button', { name: /^5$/ }));

        // Closing the pad commits the draft once (without completing).
        await user.click(within(pad).getByRole('button', { name: 'Hide keypad' }));
        await waitFor(async () => {
          const rows = await getLiveWorkoutSets(activeWorkoutId);
          expect(rows).toHaveLength(1);
          expect(rows[0]?.weight?.value).toBe(82.5);
          expect(rows[0]?.completedAt).toBeNull();
        });
      },
    );

    it(
      '[TR-3] Fix round 2 issue 1 (suggested row): fast taps after Next with deferred put("sets") switch field synchronously and store 85x6 done (surviving reload)',
      { timeout: 15_000 },
      async () => {
        stubCoarsePointer(true);
        const user = userEvent.setup();
        const { activeWorkoutId } = await seedThreeRowHistoryAndActiveWorkout();

        const view = renderRealLogger(activeWorkoutId, 'en-US');
        await screen.findByRole('heading', { name: 'Barbell Bench Press' }, { timeout: 5_000 });

        const weightBtn = await screen.findByRole(
          'button',
          { name: /Set 1 weight in kg, 60 suggested/i },
          { timeout: 5_000 },
        );
        await user.click(weightBtn);

        const pad = await screen.findByRole('group', { name: 'Set value keypad' });
        const backspace = within(pad).getByRole('button', { name: 'Backspace' });
        // Clear "60" and type "85"
        await user.click(backspace);
        await user.click(backspace);
        await user.click(within(pad).getByRole('button', { name: /^8$/ }));
        await user.click(within(pad).getByRole('button', { name: /^5$/ }));

        // Defer the put('sets') triggered by Next so all subsequent taps land before IDB resolves.
        const gate = armNextSetsPutDeferral();
        await user.click(within(pad).getByRole('button', { name: 'Next' }));

        // Pad must have switched synchronously to reps showing "10", while IDB still has 0 sets.
        expect(within(pad).getByText(/· Reps:$/)).toBeInTheDocument();
        expect(within(pad).getByText('10', { selector: 'strong' })).toBeInTheDocument();
        expect(await getLiveWorkoutSets(activeWorkoutId)).toHaveLength(0);

        // Type "6" and tap Done & ✓ BEFORE the first put('sets') resolves.
        await user.click(backspace);
        await user.click(backspace);
        await user.click(within(pad).getByRole('button', { name: /^6$/ }));
        await user.click(within(pad).getByRole('button', { name: /Done &/i }));

        await gate.started;
        expect(await getLiveWorkoutSets(activeWorkoutId)).toHaveLength(0);

        // Release the deferred put('sets'): queued Done & ✓ must update the same record to 85x6 done.
        gate.resolve();
        await waitFor(async () => {
          const finalRows = await getLiveWorkoutSets(activeWorkoutId);
          expect(finalRows).toHaveLength(1);
          expect(finalRows[0]?.order).toBe(1000);
          expect(finalRows[0]?.weight?.value).toBe(85);
          expect(finalRows[0]?.reps).toBe(6);
          expect(finalRows[0]?.completedAt).not.toBeNull();
        });

        // Reload: verify 85x6 done is shown on remount.
        view.unmount();
        renderRealLogger(activeWorkoutId, 'en-US');
        await screen.findByRole('heading', { name: 'Barbell Bench Press' }, { timeout: 5_000 });
        expect(
          await screen.findByRole('button', { name: /Set 1 weight in kg, 85$/i }),
        ).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Set 1 reps, 6$/i })).toBeInTheDocument();
        expect(
          screen.getByRole('checkbox', { name: /Mark Set 1 incomplete, Barbell Bench Press/i }),
        ).toBeChecked();
      },
    );

    it(
      '[TR-3] Fix round 2 issue 1 (stored row): fast taps after Next with deferred put("sets") store 85x6 done (never 6x5 or 85x56) and survive reload',
      { timeout: 15_000 },
      async () => {
        stubCoarsePointer(true);
        const user = userEvent.setup();
        const { activeWorkoutId, storedSetId } = await seedThreeRowHistoryAndActiveWorkout({
          storedFirstRow: true,
        });

        const view = renderRealLogger(activeWorkoutId, 'en-US');
        await screen.findByRole('heading', { name: 'Barbell Bench Press' }, { timeout: 5_000 });

        const weightBtn = await screen.findByRole(
          'button',
          { name: /Set 1 weight in kg, 100$/i },
          { timeout: 5_000 },
        );
        await user.click(weightBtn);

        const pad = await screen.findByRole('group', { name: 'Set value keypad' });
        const backspace = within(pad).getByRole('button', { name: 'Backspace' });
        // Clear "100" and type "85"
        await user.click(backspace);
        await user.click(backspace);
        await user.click(backspace);
        await user.click(within(pad).getByRole('button', { name: /^8$/ }));
        await user.click(within(pad).getByRole('button', { name: /^5$/ }));

        // Defer put('sets') on Next and tap Backspace, 6, Done & ✓ before it resolves.
        const gate = armNextSetsPutDeferral();
        await user.click(within(pad).getByRole('button', { name: 'Next' }));

        expect(within(pad).getByText(/· Reps:$/)).toBeInTheDocument();
        expect(within(pad).getByText('5', { selector: 'strong' })).toBeInTheDocument();

        await user.click(backspace);
        await user.click(within(pad).getByRole('button', { name: /^6$/ }));
        await user.click(within(pad).getByRole('button', { name: /Done &/i }));

        await gate.started;
        // Original stored record is still 100x5 before gate resolves.
        const midRows = await getLiveWorkoutSets(activeWorkoutId);
        expect(midRows).toHaveLength(1);
        expect(midRows[0]?.weight?.value).toBe(100);
        expect(midRows[0]?.reps).toBe(5);

        gate.resolve();
        await waitFor(async () => {
          const finalRows = await getLiveWorkoutSets(activeWorkoutId);
          expect(finalRows).toHaveLength(1);
          expect(finalRows[0]?.id).toBe(storedSetId);
          expect(finalRows[0]?.order).toBe(1000);
          expect(finalRows[0]?.weight?.value).toBe(85);
          expect(finalRows[0]?.reps).toBe(6);
          expect(finalRows[0]?.completedAt).not.toBeNull();
        });

        // Reload: verify 85x6 done persists.
        view.unmount();
        renderRealLogger(activeWorkoutId, 'en-US');
        await screen.findByRole('heading', { name: 'Barbell Bench Press' }, { timeout: 5_000 });
        expect(
          await screen.findByRole('button', { name: /Set 1 weight in kg, 85$/i }),
        ).toBeInTheDocument();
        expect(screen.getByRole('button', { name: /Set 1 reps, 6$/i })).toBeInTheDocument();
        expect(
          screen.getByRole('checkbox', { name: /Mark Set 1 incomplete, Barbell Bench Press/i }),
        ).toBeChecked();
      },
    );
  });

  // ----------------------------------------------------------------------------------------------------------
  // Item 2 (Blocker): Desktop typing + ✓ (blur then click) and Mod+Enter (Probes C, D, E)
  // ----------------------------------------------------------------------------------------------------------
  describe('Item 2: Desktop ✓ and Mod+Enter atomic writes (Probes C, D, E)', () => {
    it(
      '[TR-3] Probe C: typing 62.5 in suggested row 1 then clicking ✓ creates exactly 1 record (62.5x10 done) that survives reload',
      { timeout: 15_000 },
      async () => {
        const user = userEvent.setup();
        const { activeWorkoutId } = await seedThreeRowHistoryAndActiveWorkout();

        const view = renderRealLogger(activeWorkoutId, 'en-US');
        await screen.findByRole('heading', { name: 'Barbell Bench Press' }, { timeout: 5_000 });

        const weightInput = await screen.findByLabelText(
          /Set 1 weight in kg, suggested 60/i,
          {},
          { timeout: 5_000 },
        );
        await user.clear(weightInput);
        await user.type(weightInput, '62.5');
        const check1 = screen.getByRole('checkbox', {
          name: /Complete Set 1, Barbell Bench Press/i,
        });
        await user.click(check1);

        await waitFor(async () => {
          const rows = await getLiveWorkoutSets(activeWorkoutId);
          expect(rows).toHaveLength(1);
          expect(rows[0]?.order).toBe(1000);
          expect(rows[0]?.weight?.value).toBe(62.5);
          expect(rows[0]?.reps).toBe(10);
          expect(rows[0]?.completedAt).not.toBeNull();
        });

        // Simulate reload: unmount and remount against the same IndexedDB
        view.unmount();
        renderRealLogger(activeWorkoutId, 'en-US');
        await screen.findByRole('heading', { name: 'Barbell Bench Press' }, { timeout: 5_000 });
        const reloadedInput = await screen.findByLabelText(
          /Set 1 weight in kg/i,
          {},
          { timeout: 5_000 },
        );
        expect(reloadedInput).toHaveValue('62.5');
        expect(
          screen.getByRole('checkbox', { name: /Mark Set 1 incomplete, Barbell Bench Press/i }),
        ).toBeChecked();
      },
    );

    it(
      '[TR-3] Probe D: typing 62.5 in suggested row 1 then pressing Ctrl+Enter creates exactly 1 record (62.5x10 done)',
      { timeout: 15_000 },
      async () => {
        const user = userEvent.setup();
        const { activeWorkoutId } = await seedThreeRowHistoryAndActiveWorkout();

        renderRealLogger(activeWorkoutId, 'en-US');
        await screen.findByRole('heading', { name: 'Barbell Bench Press' }, { timeout: 5_000 });

        const weightInput = await screen.findByLabelText(
          /Set 1 weight in kg, suggested 60/i,
          {},
          { timeout: 5_000 },
        );
        await user.clear(weightInput);
        await user.type(weightInput, '62.5');
        fireEvent.keyDown(weightInput, { key: 'Enter', ctrlKey: true });

        await waitFor(async () => {
          const rows = await getLiveWorkoutSets(activeWorkoutId);
          expect(rows).toHaveLength(1);
          expect(rows[0]?.order).toBe(1000);
          expect(rows[0]?.weight?.value).toBe(62.5);
          expect(rows[0]?.reps).toBe(10);
          expect(rows[0]?.completedAt).not.toBeNull();
        });
      },
    );

    it(
      '[TR-3] Probe E: typing 105 in stored row (100x5) then clicking ✓ preserves 105 and completes the same record; Ctrl+Enter preserves 110',
      { timeout: 15_000 },
      async () => {
        const user = userEvent.setup();
        const { activeWorkoutId, storedSetId } = await seedThreeRowHistoryAndActiveWorkout({
          storedFirstRow: true,
        });

        renderRealLogger(activeWorkoutId, 'en-US');
        await screen.findByRole('heading', { name: 'Barbell Bench Press' }, { timeout: 5_000 });

        const weightInput = await screen.findByLabelText(
          /Set 1 weight in kg/i,
          {},
          { timeout: 5_000 },
        );
        await waitFor(() => {
          expect(weightInput).toHaveValue('100');
        });
        await user.clear(weightInput);
        await user.type(weightInput, '105');
        await user.click(
          screen.getByRole('checkbox', { name: /Complete Set 1, Barbell Bench Press/i }),
        );

        await waitFor(async () => {
          const rows = await getLiveWorkoutSets(activeWorkoutId);
          expect(rows).toHaveLength(1);
          expect(rows[0]?.id).toBe(storedSetId);
          expect(rows[0]?.weight?.value).toBe(105);
          expect(rows[0]?.completedAt).not.toBeNull();
        });

        // Now type 110 and press Ctrl+Enter to toggle incomplete with 110 preserved
        await user.clear(weightInput);
        await user.type(weightInput, '110');
        fireEvent.keyDown(weightInput, { key: 'Enter', ctrlKey: true });

        await waitFor(async () => {
          const rows = await getLiveWorkoutSets(activeWorkoutId);
          expect(rows).toHaveLength(1);
          expect(rows[0]?.id).toBe(storedSetId);
          expect(rows[0]?.weight?.value).toBe(110);
          expect(rows[0]?.completedAt).toBeNull();
        });
      },
    );

    it(
      '[TR-3] typing weight then tabbing to reps and clicking ✓ on an empty suggested row keeps SetRow mounted and saves both values',
      { timeout: 15_000 },
      async () => {
        const user = userEvent.setup();
        const workoutId = makeUuid(540);
        const slotKey = makeUuid(541);
        await put(
          'workouts',
          makeWorkoutInput({
            id: workoutId,
            day: '2026-12-06',
            startedAt: Date.parse('2026-12-06T10:00:00Z'),
            status: 'active',
            name: 'Empty Suggested Flow',
            exercises: [
              {
                key: slotKey,
                exerciseId: BENCH_ID,
                supersetGroup: null,
                restSec: 90,
                notes: '',
                target: { sets: [], suggestion: null },
              },
            ],
          }),
        );

        renderRealLogger(workoutId, 'en-US');
        await screen.findByRole('heading', { name: 'Barbell Bench Press' }, { timeout: 5_000 });

        const weightInput = await screen.findByLabelText(/Set 1 weight in kg/i);
        const repsInput = screen.getByLabelText(/Set 1 reps/i);
        await user.type(weightInput, '82.5');
        await user.type(repsInput, '6');
        await user.click(
          screen.getByRole('checkbox', { name: /Complete Set 1, Barbell Bench Press/i }),
        );

        await waitFor(async () => {
          const rows = await getLiveWorkoutSets(workoutId);
          expect(rows).toHaveLength(1);
          expect(rows[0]?.order).toBe(1000);
          expect(rows[0]?.weight?.value).toBe(82.5);
          expect(rows[0]?.reps).toBe(6);
          expect(rows[0]?.completedAt).not.toBeNull();
        });
      },
    );
  });

  // ----------------------------------------------------------------------------------------------------------
  // Item 3 (Major): Reserved order identity (Probes A, B), warm-ups before stored, reload after dismissing
  // ----------------------------------------------------------------------------------------------------------
  describe('Item 3: Suggested row reserved order identity (Probes A & B, warm-ups, reload)', () => {
    it(
      '[TR-3] Probe A: ticking suggested row 3 (100) keeps rows 1 (60) and 2 (80) intact and stores row 3 at order 3000',
      { timeout: 15_000 },
      async () => {
        const user = userEvent.setup();
        const { activeWorkoutId } = await seedThreeRowHistoryAndActiveWorkout();

        renderRealLogger(activeWorkoutId, 'en-US');
        await screen.findByLabelText(/Set 3 weight in kg, suggested 100/i, {}, { timeout: 5_000 });

        await user.click(
          screen.getByRole('checkbox', { name: /Complete Set 3, Barbell Bench Press/i }),
        );

        await waitFor(async () => {
          const rows = await getLiveWorkoutSets(activeWorkoutId);
          expect(rows).toHaveLength(1);
          expect(rows[0]?.order).toBe(3000);
          expect(rows[0]?.weight?.value).toBe(100);
          expect(rows[0]?.completedAt).not.toBeNull();
        });

        // All 3 visible rows keep their exact values in order: 60, 80, 100
        const weightInputs = screen.getAllByLabelText(/weight in kg/i);
        expect(weightInputs.map((el) => (el as HTMLInputElement).value)).toEqual([
          '60',
          '80',
          '100',
        ]);
      },
    );

    it(
      '[TR-3] Probe B: deleting suggested row 3 then changing row 2 to Warm-up never brings row 3 back, and dismissal survives reload',
      { timeout: 15_000 },
      async () => {
        const user = userEvent.setup();
        const { activeWorkoutId } = await seedThreeRowHistoryAndActiveWorkout();

        const view = renderRealLogger(activeWorkoutId, 'en-US');
        await screen.findByLabelText(/Set 3 weight in kg, suggested 100/i, {}, { timeout: 5_000 });

        // Delete suggested row 3
        await user.click(screen.getByRole('button', { name: 'Set 3 options' }));
        await user.click(await screen.findByRole('menuitem', { name: 'Delete set' }));

        await waitFor(() => {
          const weights = screen.getAllByLabelText(/weight in kg/i);
          expect(weights.map((el) => (el as HTMLInputElement).value)).toEqual(['60', '80']);
        });

        // Change row 2 (80 kg) to Warm-up
        await user.click(screen.getByRole('button', { name: 'Set 2 options' }));
        await user.click(await screen.findByRole('menuitem', { name: 'Warm-up (W)' }));

        await waitFor(async () => {
          const stored = await getLiveWorkoutSets(activeWorkoutId);
          expect(stored).toHaveLength(1);
          expect(stored[0]?.order).toBe(2000);
          expect(stored[0]?.kind).toBe('warmup');
        });

        // Only 2 rows remain (60 suggested, 80 warm-up) — dismissed 100 NEVER returns
        const afterWarmup = screen.getAllByLabelText(/weight in kg/i);
        expect(afterWarmup.map((el) => (el as HTMLInputElement).value)).toEqual(['60', '80']);

        // Reload (unmount + remount): row 3 stays dismissed from meta!
        view.unmount();
        renderRealLogger(activeWorkoutId, 'en-US');
        await screen.findByRole('heading', { name: 'Barbell Bench Press' }, { timeout: 5_000 });
        await waitFor(() => {
          const afterReload = screen.getAllByLabelText(/weight in kg/i);
          expect(afterReload.map((el) => (el as HTMLInputElement).value)).toEqual(['60', '80']);
        });
      },
    );

    it(
      '[TR-6] warm-ups generated before any set is stored are placed strictly before suggested row 1 (order < 1000) with distinct orders',
      { timeout: 15_000 },
      async () => {
        const user = userEvent.setup();
        const { activeWorkoutId } = await seedThreeRowHistoryAndActiveWorkout();

        renderRealLogger(activeWorkoutId, 'en-US');
        await screen.findByLabelText(/Set 1 weight in kg, suggested 60/i, {}, { timeout: 5_000 });

        await user.click(screen.getByRole('button', { name: 'Warm-ups' }));

        await waitFor(async () => {
          const stored = await getLiveWorkoutSets(activeWorkoutId);
          expect(stored.length).toBeGreaterThan(0);
          for (const s of stored) {
            expect(s.kind).toBe('warmup');
            expect(s.order).toBeLessThan(1000);
          }
          expect(new Set(stored.map((s) => s.order)).size).toBe(stored.length);
        });

        // Warm-ups appear BEFORE suggested row 1 (60) once liveQuery renders them
        await waitFor(() => {
          const allBadges = screen.getAllByRole('button', {
            name: /(Warm-up set|Set \d+) options$/i,
          });
          expect(allBadges[0]).toHaveTextContent('W');
        });
      },
    );

    it(
      '[TR-3] Fix round 2 issue 2: deleting a stored Add-set row removes it completely (no suggested row returns) and Undo restores the stored row',
      { timeout: 15_000 },
      async () => {
        const user = userEvent.setup();
        const { activeWorkoutId } = await seedThreeRowHistoryAndActiveWorkout();

        renderRealLogger(activeWorkoutId, 'en-US');
        await screen.findByLabelText(/Set 3 weight in kg, suggested 100/i, {}, { timeout: 5_000 });

        // Add set (order 4000), tick it so it becomes stored, then delete it.
        await user.click(screen.getByRole('button', { name: 'Add set' }));
        await waitFor(() => {
          expect(screen.getAllByLabelText(/weight in kg/i)).toHaveLength(4);
        });

        await user.click(
          screen.getByRole('checkbox', { name: /Complete Set 4, Barbell Bench Press/i }),
        );
        await waitFor(async () => {
          const rows = await getLiveWorkoutSets(activeWorkoutId);
          expect(rows).toHaveLength(1);
          expect(rows[0]?.order).toBe(4000);
          expect(rows[0]?.completedAt).not.toBeNull();
        });

        await user.click(screen.getByRole('button', { name: 'Set 4 options' }));
        await user.click(await screen.findByRole('menuitem', { name: 'Delete set' }));

        // No row should remain at order 4000 (not even a suggested row).
        await waitFor(async () => {
          const weights = screen.getAllByLabelText(/weight in kg/i);
          expect(weights.map((el) => (el as HTMLInputElement).value)).toEqual(['60', '80', '100']);
          expect(await getLiveWorkoutSets(activeWorkoutId)).toHaveLength(0);
        });

        // Undo restores the stored row at order 4000.
        await user.click(await screen.findByRole('button', { name: 'Undo' }));
        await waitFor(async () => {
          const weights = screen.getAllByLabelText(/weight in kg/i);
          expect(weights).toHaveLength(4);
          const rows = await getLiveWorkoutSets(activeWorkoutId);
          expect(rows).toHaveLength(1);
          expect(rows[0]?.order).toBe(4000);
          expect(rows[0]?.completedAt).not.toBeNull();
        });
        expect(
          screen.getByRole('checkbox', { name: /Mark Set 4 incomplete, Barbell Bench Press/i }),
        ).toBeChecked();
      },
    );

    it(
      '[TR-3] Fix round 2 issue 3: deleting suggested row 1 keeps remaining rows Previous column anchored at 80×8 and 100×5',
      { timeout: 15_000 },
      async () => {
        const user = userEvent.setup();
        const { activeWorkoutId } = await seedThreeRowHistoryAndActiveWorkout();

        renderRealLogger(activeWorkoutId, 'en-US');
        await screen.findByRole(
          'button',
          { name: /Copy previous 60×10 into Set 1/i },
          { timeout: 5_000 },
        );

        await user.click(screen.getByRole('button', { name: 'Set 1 options' }));
        await user.click(await screen.findByRole('menuitem', { name: 'Delete set' }));

        await waitFor(() => {
          const prevButtons = screen.getAllByRole('button', { name: /^Copy previous /i });
          expect(prevButtons.map((b) => b.textContent)).toEqual(['80×8', '100×5']);
        });
      },
    );

    it(
      '[TR-3] Fix round 3 issue 1: add, tick, delete, add, tick, Undo keeps two live records on distinct orders (4000 and 5000), also after reload',
      { timeout: 15_000 },
      async () => {
        const user = userEvent.setup();
        const { activeWorkoutId } = await seedThreeRowHistoryAndActiveWorkout();

        const view = renderRealLogger(activeWorkoutId, 'en-US');
        await screen.findByLabelText(/Set 3 weight in kg, suggested 100/i, {}, { timeout: 5_000 });

        // 1. Add set (order 4000) and tick it.
        await user.click(screen.getByRole('button', { name: 'Add set' }));
        await waitFor(() => {
          expect(screen.getAllByLabelText(/weight in kg/i)).toHaveLength(4);
        });
        await user.click(
          screen.getByRole('checkbox', { name: /Complete Set 4, Barbell Bench Press/i }),
        );
        await waitFor(async () => {
          const rows = await getLiveWorkoutSets(activeWorkoutId);
          expect(rows).toHaveLength(1);
          expect(rows[0]?.order).toBe(4000);
          expect(rows[0]?.completedAt).not.toBeNull();
        });

        // 2. Delete the stored Add-set row (order 4000): no suggestion remains at 4000.
        await user.click(screen.getByRole('button', { name: 'Set 4 options' }));
        await user.click(await screen.findByRole('menuitem', { name: 'Delete set' }));
        await waitFor(async () => {
          expect(screen.getAllByLabelText(/weight in kg/i)).toHaveLength(3);
          expect(await getLiveWorkoutSets(activeWorkoutId)).toHaveLength(0);
        });

        // 3. Add set again and tick it: must receive a fresh order (5000), never reusing 4000.
        await user.click(screen.getByRole('button', { name: 'Add set' }));
        await waitFor(() => {
          expect(screen.getAllByLabelText(/weight in kg/i)).toHaveLength(4);
        });
        await user.click(
          screen.getByRole('checkbox', { name: /Complete Set 4, Barbell Bench Press/i }),
        );
        await waitFor(async () => {
          const rows = await getLiveWorkoutSets(activeWorkoutId);
          expect(rows).toHaveLength(1);
          expect(rows[0]?.order).toBe(5000);
          expect(rows[0]?.completedAt).not.toBeNull();
        });

        // 4. Undo inside the toast window restores the deleted 4000 record alongside 5000.
        await user.click(await screen.findByRole('button', { name: 'Undo' }));
        await waitFor(async () => {
          const rows = (await getLiveWorkoutSets(activeWorkoutId)).sort(
            (a, b) => a.order - b.order,
          );
          expect(rows).toHaveLength(2);
          expect(rows.map((r) => r.order)).toEqual([4000, 5000]);
          expect(rows.every((r) => r.completedAt !== null)).toBe(true);
          expect(screen.getAllByLabelText(/weight in kg/i)).toHaveLength(5);
        });

        // 5. Reload (unmount + remount): both live ticked sets remain on distinct orders [4000, 5000].
        view.unmount();
        renderRealLogger(activeWorkoutId, 'en-US');
        await screen.findByRole('heading', { name: 'Barbell Bench Press' }, { timeout: 5_000 });
        await waitFor(async () => {
          const rows = (await getLiveWorkoutSets(activeWorkoutId)).sort(
            (a, b) => a.order - b.order,
          );
          expect(rows).toHaveLength(2);
          expect(rows.map((r) => r.order)).toEqual([4000, 5000]);
          expect(rows.every((r) => r.completedAt !== null)).toBe(true);
          expect(screen.getAllByLabelText(/weight in kg/i)).toHaveLength(5);
        });
        expect(
          screen.getByRole('checkbox', { name: /Mark Set 4 incomplete, Barbell Bench Press/i }),
        ).toBeChecked();
        expect(
          screen.getByRole('checkbox', { name: /Mark Set 5 incomplete, Barbell Bench Press/i }),
        ).toBeChecked();
      },
    );

    it(
      '[TR-3] Fix round 3 issue 2: dismissing suggested row 1 then Add set shows Previous "—" on the Add-set row while keeping 80×8 and 100×5',
      { timeout: 15_000 },
      async () => {
        const user = userEvent.setup();
        const { activeWorkoutId } = await seedThreeRowHistoryAndActiveWorkout();

        renderRealLogger(activeWorkoutId, 'en-US');
        await screen.findByRole(
          'button',
          { name: /Copy previous 60×10 into Set 1/i },
          { timeout: 5_000 },
        );

        await user.click(screen.getByRole('button', { name: 'Set 1 options' }));
        await user.click(await screen.findByRole('menuitem', { name: 'Delete set' }));

        await waitFor(() => {
          const prevButtons = screen.getAllByRole('button', {
            name: /^(Copy previous |No previous record for )/i,
          });
          expect(prevButtons.map((b) => b.textContent)).toEqual(['80×8', '100×5']);
        });

        await user.click(screen.getByRole('button', { name: 'Add set' }));

        await waitFor(() => {
          const prevButtons = screen.getAllByRole('button', {
            name: /^(Copy previous |No previous record for )/i,
          });
          expect(prevButtons.map((b) => b.textContent)).toEqual(['80×8', '100×5', '—']);
        });
      },
    );

    it(
      '[TR-3] Fix round 3 issue 2: Add set then marking row 2 as Warm-up keeps Previous "—" on the Add-set row',
      { timeout: 15_000 },
      async () => {
        const user = userEvent.setup();
        const { activeWorkoutId } = await seedThreeRowHistoryAndActiveWorkout();

        renderRealLogger(activeWorkoutId, 'en-US');
        await screen.findByRole(
          'button',
          { name: /Copy previous 60×10 into Set 1/i },
          { timeout: 5_000 },
        );

        await user.click(screen.getByRole('button', { name: 'Add set' }));
        await waitFor(() => {
          const prevButtons = screen.getAllByRole('button', {
            name: /^(Copy previous |No previous record for )/i,
          });
          expect(prevButtons.map((b) => b.textContent)).toEqual(['60×10', '80×8', '100×5', '—']);
        });

        await user.click(screen.getByRole('button', { name: 'Set 2 options' }));
        await user.click(await screen.findByRole('menuitem', { name: 'Warm-up (W)' }));

        await waitFor(() => {
          const prevButtons = screen.getAllByRole('button', {
            name: /^(Copy previous |No previous record for )/i,
          });
          expect(prevButtons.map((b) => b.textContent)).toEqual(['60×10', '—', '100×5', '—']);
        });
      },
    );

    it(
      '[TR-3] Fix round 2 issue 6: two stored sets sharing an order render both rows with no React duplicate-key warning',
      { timeout: 15_000 },
      async () => {
        const { activeWorkoutId, activeSlotKey } = await seedThreeRowHistoryAndActiveWorkout();
        await put(
          'sets',
          makeSetInput(activeWorkoutId, activeSlotKey, BENCH_ID, {
            id: makeUuid(561),
            order: 4000,
            weight: { value: 90, unit: 'kg' },
            reps: 8,
            completedAt: null,
          }),
        );
        await put(
          'sets',
          makeSetInput(activeWorkoutId, activeSlotKey, BENCH_ID, {
            id: makeUuid(562),
            order: 4000,
            weight: { value: 95, unit: 'kg' },
            reps: 6,
            completedAt: null,
          }),
        );

        const consoleErrorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
        renderRealLogger(activeWorkoutId, 'en-US');
        await screen.findByRole('heading', { name: 'Barbell Bench Press' }, { timeout: 5_000 });

        await waitFor(() => {
          const weights = screen
            .getAllByLabelText(/weight in kg/i)
            .map((el) => (el as HTMLInputElement).value);
          expect(weights).toContain('90');
          expect(weights).toContain('95');
        });

        const dupKeyErrors = consoleErrorSpy.mock.calls.filter((args) =>
          args.some((arg) => typeof arg === 'string' && /same key|duplicate/i.test(arg)),
        );
        expect(dupKeyErrors).toHaveLength(0);
      },
    );
  });

  // ----------------------------------------------------------------------------------------------------------
  // Item 5 (Minor): Rest timer does NOT start when put('sets') fails
  // ----------------------------------------------------------------------------------------------------------
  describe('Item 5: Failing set write never starts rest timer', () => {
    it(
      '[TR-4] shows assertive write-error banner and does not write meta.restTimer when sets.put throws',
      { timeout: 15_000 },
      async () => {
        const user = userEvent.setup();
        const { activeWorkoutId } = await seedThreeRowHistoryAndActiveWorkout();

        renderRealLogger(activeWorkoutId, 'en-US');
        await screen.findByLabelText(/Set 1 weight in kg, suggested 60/i, {}, { timeout: 5_000 });

        // Force the next IndexedDB write to `sets` to fail with QuotaExceededError
        const origPut = Reflect.get(IDBObjectStore.prototype, 'put') as (
          value: unknown,
          key?: IDBValidKey,
        ) => IDBRequest<IDBValidKey>;
        let failedOnce = false;
        const putSpy = vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
          this: IDBObjectStore,
          value: unknown,
          key?: IDBValidKey,
        ) {
          if (!failedOnce && this.name === 'sets') {
            failedOnce = true;
            throw new DOMException('Quota exceeded', 'QuotaExceededError');
          }
          return Reflect.apply(origPut, this, [value, key]);
        });

        await user.click(
          screen.getByRole('checkbox', { name: /Complete Set 1, Barbell Bench Press/i }),
        );

        await waitFor(
          () => {
            expect(failedOnce).toBe(true);
            expect(screen.getByText(/Could not save your change/i)).toBeInTheDocument();
          },
          { timeout: 5_000 },
        );
        putSpy.mockRestore();

        expect(await getMeta(getDb(), 'restTimer')).toBeUndefined();
      },
    );
  });

  // ----------------------------------------------------------------------------------------------------------
  // Item 9 (Minor): Catalog loading skeleton + neutral accessible name & humanized fallback
  // ----------------------------------------------------------------------------------------------------------
  describe('Item 9: Catalog loading skeleton and humanized exercise id fallback', () => {
    it('[TR-1] [TR-3] renders skeleton and neutral Exercise 1 accessible name while loading, and humanized id when missing after load', async () => {
      const { activeWorkoutId, activeSlotKey } = await seedThreeRowHistoryAndActiveWorkout();
      const workout = await getDb().workouts.get(activeWorkoutId);
      expect(workout).toBeDefined();
      const slot = workout?.exercises[0];
      expect(slot).toBeDefined();
      if (!workout || !slot) return;

      const { rerender } = render(
        <ExerciseSlotCard
          workout={workout}
          slot={slot}
          slotIndex={0}
          totalSlots={1}
          exercise={null}
          exerciseLoading={true}
          pref={null}
          storedSets={[]}
          massUnit="kg"
          distanceUnit="km"
          isCoarsePointer={false}
          isFocused={true}
          activeKeypadTarget={null}
          readOnly={false}
          onFocusSlot={() => {}}
          onMoveSlot={() => {}}
          onOpenReplace={() => {}}
          onToggleSuperset={() => {}}
          onUpdateSlotMeta={() => Promise.resolve(true)}
          onRemoveSlot={() => {}}
          onOpenPlates={() => {}}
          onOpenKeypad={() => {}}
          onSetCompleted={() => {}}
          onWriteError={() => {}}
        />,
      );

      expect(screen.getByRole('region', { name: 'Exercise 1' })).toBeInTheDocument();
      expect(screen.getByRole('status', { name: 'Loading Exercise 1' })).toBeInTheDocument();
      expect(
        screen.getAllByRole('checkbox', { name: /Complete Set \d+, Exercise 1/i }).length,
      ).toBeGreaterThan(0);
      expect(document.body.textContent).not.toContain('fx:');

      // Once catalog finishes loading and exercise isn't found, shows humanized id (still no `fx:`).
      rerender(
        <ExerciseSlotCard
          workout={workout}
          slot={{ ...slot, key: activeSlotKey }}
          slotIndex={0}
          totalSlots={1}
          exercise={null}
          exerciseLoading={false}
          pref={null}
          storedSets={[]}
          massUnit="kg"
          distanceUnit="km"
          isCoarsePointer={false}
          isFocused={true}
          activeKeypadTarget={null}
          readOnly={false}
          onFocusSlot={() => {}}
          onMoveSlot={() => {}}
          onOpenReplace={() => {}}
          onToggleSuperset={() => {}}
          onUpdateSlotMeta={() => Promise.resolve(true)}
          onRemoveSlot={() => {}}
          onOpenPlates={() => {}}
          onOpenKeypad={() => {}}
          onSetCompleted={() => {}}
          onWriteError={() => {}}
        />,
      );

      expect(
        screen.getByRole('heading', { name: 'Barbell Bench Press - Medium Grip' }),
      ).toBeInTheDocument();
      expect(document.body.textContent).not.toContain('fx:');
    });
  });

  // ----------------------------------------------------------------------------------------------------------
  // Item 11 (Nit): Palette scopes & handlers
  // ----------------------------------------------------------------------------------------------------------
  describe('Item 11: Training command scopes, global skip-rest, and complete-set handler', () => {
    it('[TR-3] [TR-4] scopes logger commands to /train/workout, handles skip-rest globally in ActiveWorkoutSlot, and handles complete-set in WorkoutLoggerPage', async () => {
      const cmds = contributions.commands ?? [];
      expect(cmds.find((c) => c.id === 'training.addExercise')?.scope).toBe('/train/workout');
      expect(cmds.find((c) => c.id === 'training.openPlates')?.scope).toBe('/train/workout');
      expect(cmds.find((c) => c.id === 'training.completeSet')?.scope).toBe('/train/workout');
      expect(cmds.find((c) => c.id === 'training.skipRest')?.scope).toBe('global');

      // 1. Global skip-rest handled by ActiveWorkoutSlot even outside WorkoutLoggerPage
      const { activeWorkoutId, activeSlotKey } = await seedThreeRowHistoryAndActiveWorkout();
      await startRestTimer({
        workoutId: activeWorkoutId,
        exerciseKey: activeSlotKey,
        durationSec: 90,
      });
      expect(await getMeta(getDb(), 'restTimer')).not.toBeNull();

      const rootRoute = createRootRoute({
        component: () => (
          <>
            <ActiveWorkoutSlot />
            <ToastRegion />
          </>
        ),
      });
      const router = createRouter({
        routeTree: rootRoute,
        history: createMemoryHistory({ initialEntries: ['/today'] }),
      });
      const slotView = render(<RouterProvider router={router} />);
      await screen.findByRole('region', { name: 'Active workout and rest timer' });

      dispatchTrainingCommand('skip-rest');
      await waitFor(async () => {
        expect(await getMeta(getDb(), 'restTimer')).toBeNull();
      });
      expect(screen.queryByText('No rest timer running')).not.toBeInTheDocument();

      // Fix round 2 issue 7: skip-rest when no timer is running shows a neutral toast.
      dispatchTrainingCommand('skip-rest');
      const notifications = await screen.findByRole('region', { name: 'Notifications' });
      expect(await within(notifications).findByText('No rest timer running')).toBeInTheDocument();
      slotView.unmount();

      // 2. complete-set command completes the focused slot's first unchecked row in WorkoutLoggerPage
      const loggerView = renderRealLogger(activeWorkoutId, 'en-US');
      await screen.findByLabelText(/Set 1 weight in kg, suggested 60/i, {}, { timeout: 5_000 });

      dispatchTrainingCommand('complete-set');
      await waitFor(async () => {
        const rows = await getLiveWorkoutSets(activeWorkoutId);
        expect(rows).toHaveLength(1);
        expect(rows[0]?.order).toBe(1000);
        expect(rows[0]?.weight?.value).toBe(60);
        expect(rows[0]?.reps).toBe(10);
        expect(rows[0]?.completedAt).not.toBeNull();
      });
      loggerView.unmount();

      // 3. Fix round 2 issue 7: open-plates on a non-barbell/non-plateLoaded exercise shows neutral toast.
      resetToastsForTests();
      const dbWorkoutId = makeUuid(570);
      const dbSlotKey = makeUuid(571);
      await put(
        'workouts',
        makeWorkoutInput({
          id: dbWorkoutId,
          day: '2026-12-06',
          startedAt: Date.parse('2026-12-06T12:00:00Z'),
          status: 'active',
          name: 'Dumbbell Session',
          exercises: [
            {
              key: dbSlotKey,
              exerciseId: 'fx:Dumbbell_Bench_Press',
              supersetGroup: null,
              restSec: 60,
              notes: '',
              target: { sets: [], suggestion: null },
            },
          ],
        }),
      );
      renderRealLogger(dbWorkoutId, 'en-US');
      await screen.findByRole('heading', { name: 'Dumbbell Bench Press' }, { timeout: 5_000 });

      dispatchTrainingCommand('open-plates');
      const loggerNotifications = await screen.findByRole('region', { name: 'Notifications' });
      expect(
        await within(loggerNotifications).findByText(
          'Plates are for barbell and plate-loaded exercises',
        ),
      ).toBeInTheDocument();
    });
  });
});
