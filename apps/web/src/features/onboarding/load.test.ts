import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { deleteDatabase, ensureMeta, getSettings, getTargets, openDb, put } from '@/db';
import { checkSessionEpoch, removeDeviceSessionData } from '@/lib/storage';
import { emptyDraft, readDraft, writeDraft } from './draft';
import { loadOnboarding, saveUnits, seedDraft } from './load';

beforeEach(async () => {
  window.sessionStorage.clear();
  await deleteDatabase();
  await openDb();
  await ensureMeta();
});

afterEach(async () => {
  window.sessionStorage.clear();
  await deleteDatabase();
});

describe('seedDraft', () => {
  it('starts a first run empty', async () => {
    const settings = await getSettings();
    const targets = await getTargets();
    expect(seedDraft(settings, targets)).toEqual(emptyDraft());
  });

  it('starts a re-run from what is stored', async () => {
    const settings = await getSettings();
    await put('settings', {
      ...settings,
      onboardingCompletedAt: 1_700_000_000_000,
      units: { ...settings.units, mass: 'kg', length: 'cm', volume: 'ml' },
      wellbeing: { numbersLight: true },
    });
    const draft = seedDraft(await getSettings(), await getTargets());
    expect(draft.units).toMatchObject({ mass: 'kg', length: 'cm', volume: 'ml' });
    expect(draft.numbersLight).toBe(true);
  });
});

describe('loadOnboarding', () => {
  it('prefers the stored draft over the stored settings', async () => {
    window.sessionStorage.setItem(
      'castiron.onboarding.draft',
      JSON.stringify({ ...emptyDraft('en-GB'), focus: 'nutrition' }),
    );
    const loaded = await loadOnboarding();
    expect(loaded.draft.focus).toBe('nutrition');
    expect(loaded.settings.onboardingCompletedAt).toBeNull();
  });

  it('falls back to the settings when no draft is stored', async () => {
    const loaded = await loadOnboarding();
    expect(loaded.draft.focus).toBe('both');
  });
});

describe('saveUnits', () => {
  it('writes the chosen units over the stored settings', async () => {
    await saveUnits({ mass: 'kg', length: 'cm', volume: 'ml', energy: 'kj' });
    const settings = await getSettings();
    expect(settings.units).toMatchObject({ mass: 'kg', length: 'cm', volume: 'ml', energy: 'kj' });
  });

  it('skips the write when nothing changed', async () => {
    const before = await getSettings();
    await saveUnits({
      mass: before.units.mass,
      length: before.units.length,
      volume: before.units.volume,
      energy: before.units.energy,
    });
    const after = await getSettings();
    expect(after).toEqual(before);
  });
});

describe('loadOnboarding after a removal of the device data (WIPE-EPOCH)', () => {
  afterEach(() => {
    window.localStorage.clear();
  });

  async function seedRerun(): Promise<void> {
    const settings = await getSettings();
    await put('settings', { ...settings, onboardingCompletedAt: 1_700_000_000_000 });
    const empty = emptyDraft();
    writeDraft({ ...empty, focus: 'strength', profile: { ...empty.profile, weightKg: 93.4 } });
  }

  it('wipe, then reload: no stored draft, so a fresh draft is seeded from the new database', async () => {
    await seedRerun();
    expect((await loadOnboarding()).draft.focus).toBe('strength');

    removeDeviceSessionData();
    await deleteDatabase();
    await openDb();
    await ensureMeta();

    expect(readDraft()).toBeNull();
    expect((await loadOnboarding()).draft).toEqual(emptyDraft());
  });

  it("a tab's first load after another tab removed the data drops its draft before it is read", async () => {
    window.localStorage.setItem('castiron.dataEpoch', 'e1');
    window.sessionStorage.setItem('castiron.dataEpoch.tab', 'e1');
    await seedRerun();
    // The other tab's removal deletes the device epoch; this tab was discarded or away from the app.
    window.localStorage.removeItem('castiron.dataEpoch');

    checkSessionEpoch(true);

    expect(readDraft()).toBeNull();
    expect((await loadOnboarding()).draft.focus).not.toBe('strength');
  });

  it('a plain reload keeps the draft', async () => {
    window.localStorage.setItem('castiron.dataEpoch', 'e1');
    window.sessionStorage.setItem('castiron.dataEpoch.tab', 'e1');
    await seedRerun();

    checkSessionEpoch(true);

    expect((await loadOnboarding()).draft.focus).toBe('strength');
    expect(readDraft()?.profile.weightKg).toBe(93.4);
  });
});
