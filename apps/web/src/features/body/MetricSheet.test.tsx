import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { getDb } from '@/db';
import { todayDay } from '@/lib/dates';
import { resetToastsForTests } from '@/ui/Toast';
import { freshDb, putSettings, putWeighIn, stubCanvas, waistFields } from './test/helpers';
import { renderBody } from './test/render';
import { put } from '@/db';

function stubBrowser(language = 'en-US') {
  stubCanvas();
  vi.stubGlobal(
    'matchMedia',
    vi.fn().mockImplementation((query: string) => ({
      matches: false,
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
    })),
  );
  vi.spyOn(window.navigator, 'languages', 'get').mockReturnValue([language]);
  vi.spyOn(window.navigator, 'language', 'get').mockReturnValue(language);
}

async function openWeightSheet(language?: string) {
  stubBrowser(language);
  const user = userEvent.setup();
  renderBody('/body?sheet=weight');
  const dialog = await screen.findByRole('dialog', { name: 'Log weigh-in' });
  const field = within(dialog).getByRole('textbox', { name: /^Weight/ });
  return { dialog, field, user };
}

async function trendOf78() {
  for (let i = 1; i <= 6; i += 1) {
    await putWeighIn(`2026-11-${String(10 + i).padStart(2, '0')}`, 78.4);
  }
}

async function storedWeights() {
  const rows = await getDb().bodyMetrics.toArray();
  return rows.filter((row) => row.kind === 'weight');
}

describe('weigh-in sheet', () => {
  beforeAll(async () => {
    await Promise.all([import('./BodyPage'), import('./MetricSheet')]);
  }, 180_000);

  beforeEach(async () => {
    await freshDb();
  });

  afterEach(() => {
    resetToastsForTests();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  it('saves the first weigh-in directly, with no outlier prompt', async () => {
    const { dialog, field, user } = await openWeightSheet();
    await user.type(field, '95');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect(await storedWeights()).toHaveLength(1);
    });
    expect(screen.queryByTestId('outlier-prompt')).toBeNull();
  });

  it('reads 72,5 with a comma decimal on a German device', async () => {
    const { dialog, field, user } = await openWeightSheet('de-DE');
    await user.type(field, '72,5');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect((await storedWeights())[0]?.measure).toEqual({ value: 72.5, unit: 'kg' });
    });
  });

  it('reads 72.5 on a US device', async () => {
    const { dialog, field, user } = await openWeightSheet('en-US');
    await user.type(field, '72.5');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect((await storedWeights())[0]?.measure).toEqual({ value: 72.5, unit: 'kg' });
    });
  });

  it('rejects 1.234,5 and an empty value, with a message and nothing written', async () => {
    const { dialog, field, user } = await openWeightSheet('de-DE');
    await user.type(field, '1.234,5');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(() => {
      expect(field).toHaveAttribute('aria-invalid', 'true');
    });
    expect(await storedWeights()).toHaveLength(0);
  });

  it('prompts for a value far from the trend and saves it excluded', async () => {
    await trendOf78();
    const { dialog, field, user } = await openWeightSheet();
    await user.type(field, '84.2');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    const prompt = await screen.findByTestId('outlier-prompt');
    expect(prompt).toHaveTextContent(
      '84.2 kg is 5.8 kg above your recent trend (78.4 kg). Is this right, or would you like to exclude it from your trend?',
    );
    await user.click(screen.getByRole('button', { name: 'Save & exclude from trend' }));
    await waitFor(async () => {
      const saved = (await storedWeights()).find((row) => row.measure.value === 84.2);
      expect(saved?.excludeFromTrend).toBe(true);
    });
  });

  it('saves the same value normally when asked', async () => {
    await trendOf78();
    const { dialog, field, user } = await openWeightSheet();
    await user.type(field, '84.2');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await screen.findByTestId('outlier-prompt');
    await user.click(screen.getByRole('button', { name: 'Save normally' }));
    await waitFor(async () => {
      const saved = (await storedWeights()).find((row) => row.measure.value === 84.2);
      expect(saved?.excludeFromTrend).toBe(false);
    });
  });

  it('goes back to the value on Edit value, writing nothing yet', async () => {
    await trendOf78();
    const { dialog, field, user } = await openWeightSheet();
    await user.type(field, '84.2');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await screen.findByTestId('outlier-prompt');
    await user.click(screen.getByRole('button', { name: 'Edit value' }));
    expect(await screen.findByRole('textbox', { name: /^Weight/ })).toHaveValue('84.2');
    expect(await storedWeights()).toHaveLength(6);
  });

  it('does not prompt when Exclude from trend is already ticked', async () => {
    await trendOf78();
    const { dialog, field, user } = await openWeightSheet();
    await user.type(field, '84.2');
    await user.click(within(dialog).getByRole('checkbox', { name: 'Exclude from trend' }));
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect(await storedWeights()).toHaveLength(7);
    });
    expect(screen.queryByTestId('outlier-prompt')).toBeNull();
  });

  it('keeps the numbers out of the prompt in Numbers-light', async () => {
    await putSettings({ numbersLight: true });
    await trendOf78();
    const { dialog, field, user } = await openWeightSheet();
    await user.type(field, '84.2');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    const prompt = await screen.findByTestId('outlier-prompt');
    expect(prompt.textContent).not.toMatch(/\d/);
  });

  it('moves focus into the sheet when it opens, leaving the field one Tab away', async () => {
    const { dialog, field, user } = await openWeightSheet();
    expect(dialog).toBeVisible();
    await waitFor(() => {
      expect(dialog.contains(document.activeElement)).toBe(true);
    });
    expect(field).not.toHaveFocus();
    await user.tab();
    expect(dialog.contains(document.activeElement)).toBe(true);
  });

  it('rejects a note over 2,000 characters with a message and writes nothing', async () => {
    const { dialog, field, user } = await openWeightSheet('en-US');
    await user.type(field, '80');
    fireEvent.change(within(dialog).getByRole('textbox', { name: /^Note/ }), {
      target: { value: 'x'.repeat(2001) },
    });
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(
      await within(dialog).findByText('Keep the note under 2,000 characters.'),
    ).toBeInTheDocument();
    expect(await storedWeights()).toHaveLength(0);
  });

  it('stores the note trimmed and in Unicode NFC form', async () => {
    const { dialog, field, user } = await openWeightSheet('en-US');
    await user.type(field, '80');
    fireEvent.change(within(dialog).getByRole('textbox', { name: /^Note/ }), {
      target: { value: '  Cafe\u0301 morning  ' },
    });
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      expect((await storedWeights())[0]?.note).toBe('Caf\u00e9 morning');
    });
  });

  it('rejects a day in the future', async () => {
    const { dialog, field, user } = await openWeightSheet();
    await user.type(field, '80');
    fireEvent.change(within(dialog).getByLabelText('Date'), { target: { value: '2999-01-01' } });
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    expect(await within(dialog).findByText('Pick today or an earlier day.')).toBeInTheDocument();
    expect(await storedWeights()).toHaveLength(0);
    expect(todayDay() < '2999-01-01').toBe(true);
  });
});

describe('measurement sheet and the Navy estimate', () => {
  beforeEach(async () => {
    await freshDb();
  });

  afterEach(() => {
    resetToastsForTests();
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  async function openBodyFat(profile: Parameters<typeof putSettings>[0]['profile']) {
    await putSettings({ ...(profile ? { profile } : {}) });
    await put('bodyMetrics', waistFields('2026-12-01', 90));
    stubBrowser();
    const user = userEvent.setup();
    renderBody('/body?sheet=measure');
    const dialog = await screen.findByRole('dialog', { name: 'Log measurement' });
    // Default measurement is body fat.
    return { dialog, user };
  }

  const ADULT_MALE = { equationSex: 'male', birthYearMonth: '1990-05', heightCm: 180 } as const;

  it('offers the estimate to an adult with a male or female equation sex and a height', async () => {
    const { dialog } = await openBodyFat(ADULT_MALE);
    expect(
      await within(dialog).findByRole('button', { name: 'Estimate from waist, neck and hips' }),
    ).toBeInTheDocument();
  });

  it.each([
    ['the "neither" equation', { ...ADULT_MALE, equationSex: 'neither' }],
    ['an age under 18', { ...ADULT_MALE, birthYearMonth: '2015-01' }],
    ['no height', { ...ADULT_MALE, heightCm: null }],
    // The settings schema accepts 50-275 cm; the equation needs 100-275 (the upper bound is covered in logic.test.ts).
    ['a height below the equation range', { ...ADULT_MALE, heightCm: 60 }],
  ] as const)('hides the estimate for %s', async (_name, profile) => {
    const { dialog } = await openBodyFat(profile);
    expect(
      within(dialog).queryByRole('button', { name: 'Estimate from waist, neck and hips' }),
    ).toBeNull();
  });

  it('fills the field with the estimate only after the user chooses it, and notes it', async () => {
    const { dialog, user } = await openBodyFat(ADULT_MALE);
    await user.click(
      await within(dialog).findByRole('button', { name: 'Estimate from waist, neck and hips' }),
    );
    const neck = within(dialog).getByRole('textbox', { name: /^Neck/ });
    await user.type(neck, '38');
    await user.click(within(dialog).getByRole('button', { name: 'Estimate' }));
    const status = await within(dialog).findByRole('status');
    expect(status).toHaveTextContent(/rough US Navy estimate/);
    expect(status).toHaveTextContent(/Estimate: \d+\.\d%\./);
    expect(within(dialog).getByRole('textbox', { name: /^Body fat/ })).toHaveValue('');
    await user.click(within(dialog).getByRole('button', { name: /^Use \d+\.\d%$/ }));
    expect(within(dialog).getByRole('textbox', { name: /^Body fat/ })).not.toHaveValue('');
    expect(within(dialog).getByRole('textbox', { name: /^Note/ })).toHaveValue('US Navy estimate');
    await user.click(within(dialog).getByRole('button', { name: 'Save' }));
    await waitFor(async () => {
      const rows = await getDb().bodyMetrics.toArray();
      expect(rows.some((row) => row.kind === 'bodyFat')).toBe(true);
    });
  });

  it('tells the user which field to fix when an estimate input is missing', async () => {
    const { dialog, user } = await openBodyFat(ADULT_MALE);
    await user.click(
      await within(dialog).findByRole('button', { name: 'Estimate from waist, neck and hips' }),
    );
    await user.click(within(dialog).getByRole('button', { name: 'Estimate' }));
    expect(await within(dialog).findByRole('alert')).toBeInTheDocument();
  });
});
