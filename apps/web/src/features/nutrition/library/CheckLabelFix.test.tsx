import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import axe from 'axe-core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { LIBRARY_COPY } from './copy';
import {
  CheckLabelBanner,
  CheckLabelFixButton,
  CheckLabelNotice,
  type FixSource,
} from './CheckLabelFix';

const navigateMock = vi.hoisted(() => vi.fn());
vi.mock('@tanstack/react-router', async (importOriginal) => ({
  ...(await importOriginal<Record<string, unknown>>()),
  useNavigate: () => navigateMock,
}));

const ENTRY = '11111111-1111-4111-8111-111111111111';
const SOURCE: FixSource = {
  name: 'Protein bar',
  brand: 'Maker',
  barcode: '05000112637922',
  per: { amount: 100, unit: 'g', nutrients: { energyKcal: 900, proteinG: 2 } },
  portions: [{ label: '1 bar', amount: 60 }],
  gPerMl: null,
};

interface Call {
  readonly href: string;
  readonly state: { readonly prefillCustomFood: Record<string, unknown> };
}

function lastCall(): Call {
  const call: unknown = navigateMock.mock.calls.at(-1)?.[0];
  if (typeof call !== 'object' || call === null) throw new Error('no navigation');
  return call as Call;
}

afterEach(() => {
  cleanup();
  navigateMock.mockReset();
});

describe('CheckLabelFixButton', () => {
  it('opens the creator with the entry, the barcode, a safe returnTo and the prefill state', async () => {
    render(<CheckLabelFixButton source={SOURCE} entryId={ENTRY} returnTo="/food/2026-01-02" />);
    await userEvent.click(screen.getByRole('button', { name: LIBRARY_COPY.checkLabelFix }));
    const call = lastCall();
    expect(call.href).toBe(
      `/food/library/foods/new?barcode=05000112637922&fixEntryId=${ENTRY}&returnTo=${encodeURIComponent('/food/2026-01-02')}`,
    );
    expect(call.state.prefillCustomFood).toMatchObject({
      name: 'Protein bar',
      brand: 'Maker',
      barcode: '05000112637922',
      portions: [{ label: '1 bar', amount: 60 }],
      gPerMl: null,
    });
  });

  it('drops an unsafe returnTo and leaves out a missing entry or barcode', async () => {
    render(
      <CheckLabelFixButton
        source={{ ...SOURCE, barcode: null }}
        entryId={null}
        returnTo="https://evil.example"
      />,
    );
    await userEvent.click(screen.getByRole('button', { name: LIBRARY_COPY.checkLabelFix }));
    expect(lastCall().href).toBe('/food/library/foods/new');
  });

  it('is disabled for a read-only record', async () => {
    render(<CheckLabelFixButton source={SOURCE} entryId={ENTRY} returnTo={null} isDisabled />);
    const button = screen.getByRole('button', { name: LIBRARY_COPY.checkLabelFix });
    expect(button).toBeDisabled();
    await userEvent.click(button);
    expect(navigateMock).not.toHaveBeenCalled();
  });
});

describe('banners', () => {
  it('CheckLabelBanner shows the calm warning with the Fix button and passes axe', async () => {
    const { container } = render(
      <CheckLabelBanner source={SOURCE} entryId={null} returnTo={null} />,
    );
    expect(screen.getByText(LIBRARY_COPY.checkLabelBanner)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: LIBRARY_COPY.checkLabelFix })).toBeEnabled();
    const results = await axe.run(container);
    expect(results.violations).toEqual([]);
  });

  it('CheckLabelNotice is the warning alone', () => {
    render(<CheckLabelNotice />);
    expect(screen.getByText(LIBRARY_COPY.checkLabelBanner)).toBeInTheDocument();
    expect(screen.queryByRole('button')).toBeNull();
  });
});
