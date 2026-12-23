/**
 * The Today recovery-kit card starts from the stored settings, not the boot snapshot, which can be older (ACCOUNT-SHIFT).
 */
import { act, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, onTestFinished, vi } from 'vitest';
import { SINGLETON_IDS } from '@castiron/core/schema';
import { deleteDatabase, ensureMeta, fillBootSnapshot, openDb } from '@/db';
import { LazySlotReleaseContext } from '@/lib/quietLazy';
import { resetDatabaseRemovedForTests } from '../data';
import { KitCheckTodayCard } from './KitCheckTodayCard';

vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@tanstack/react-router')>()),
  useNavigate: () => vi.fn(),
}));

const DAY_MS = 24 * 60 * 60 * 1_000;

/** A signed-in device whose settings row changed from `atBoot` to `stored` days since the kit check after the boot. */
async function seed(atBoot: number, stored: number): Promise<void> {
  await deleteDatabase();
  const db = await openDb();
  await ensureMeta(db);
  await db.syncState.put({
    key: 'identity',
    value: {
      userId: '01950000-0000-7000-8000-0000000000aa',
      username: 'lifter',
      deviceName: 'Phone',
      dekGen: 1,
      signedIn: true,
    },
  });
  const put = (daysAgo: number) =>
    db.settings.put({
      id: SINGLETON_IDS.settings,
      recoveryKitCheckedAt: Date.now() - daysAgo * DAY_MS,
    } as never);
  await put(atBoot);
  await fillBootSnapshot(db);
  await put(stored);
  onTestFinished(async () => {
    await deleteDatabase();
  });
}

/** A write transaction on `settings` kept open, which holds every read of it until released. */
async function holdSettings(): Promise<() => Promise<void>> {
  const db = await openDb();
  let released = false;
  let held = (): void => undefined;
  const holding = new Promise<void>((resolve) => {
    held = resolve;
  });
  const done = db.transaction('rw', db.settings, async () => {
    await db.settings.count();
    held();
    // One request after another, so the transaction stays open.
    while (!released) await db.settings.count();
  });
  await holding;
  return async () => {
    released = true;
    await done;
  };
}

describe('KitCheckTodayCard with a late settings read', () => {
  afterEach(() => {
    window.localStorage.clear();
    resetDatabaseRemovedForTests();
  });

  it.each([
    { name: 'verified since the boot', atBoot: 95, stored: 1, due: false },
    { name: 'gone old since the boot', atBoot: 1, stored: 95, due: true },
    { name: 'old all along', atBoot: 95, stored: 95, due: true },
  ])(
    'kit check $name: shows nothing and keeps the slot until the row is read',
    async ({ atBoot, stored, due }) => {
      await seed(atBoot, stored);
      const release = await holdSettings();
      const releaseSlot = vi.fn();
      render(
        <LazySlotReleaseContext.Provider value={releaseSlot}>
          <KitCheckTodayCard />
        </LazySlotReleaseContext.Provider>,
      );
      // Long enough for every read that is not held to answer.
      await act(async () => {
        await new Promise((resolve) => setTimeout(resolve, 200));
      });
      expect(screen.queryByText('Recovery-kit check')).toBeNull();
      expect(releaseSlot).not.toHaveBeenCalled();

      await act(release);
      if (due) {
        expect(await screen.findByText('Recovery-kit check')).toBeInTheDocument();
        expect(releaseSlot).not.toHaveBeenCalled();
      } else {
        await vi.waitFor(() => {
          expect(releaseSlot).toHaveBeenCalled();
        });
        expect(screen.queryByText('Recovery-kit check')).toBeNull();
      }
    },
    30_000,
  );
});
