import type { ReactNode } from 'react';
import { act, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Scale, ScanBarcode, Utensils, Zap } from 'lucide-react';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { TodayPage } from '@/features/today';
import { PhoneAddSlotContext, usePhoneAddSlot } from '@/ui/PhoneAddSlot';
import type { QuickActionContribution } from './contributions';
import { MORE_ADD_ACTIONS, PHONE_ADD_MENU, PhoneAddMenu } from './PhoneAddMenu';
import { PHONE_ADD_SHEET_COPY, runAddAction, visibleMoreAddActions } from './PhoneAddSheetBody';
import { RegistryContext, buildRegistry } from './registry';

const navigateMock = vi.hoisted(() =>
  vi.fn<(opts: { href: string }) => Promise<void>>(() => Promise.resolve()),
);
const dueState = vi.hoisted(() => ({ due: false }));

vi.mock('@tanstack/react-router', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@tanstack/react-router')>();
  return { ...actual, useNavigate: () => navigateMock };
});
vi.mock('@/features/targets', async (importOriginal) => {
  const actual = await importOriginal<typeof import('@/features/targets')>();
  return { ...actual, useCheckInDue: () => dueState.due };
});

const QUICK_ACTIONS: readonly QuickActionContribution[] = [
  {
    id: 'nutrition.logFood',
    label: 'Log food',
    icon: Utensils,
    order: 10,
    variant: 'primary',
    to: '/food/add',
  },
  { id: 'nutrition.quickAdd', label: 'Quick add', icon: Zap, order: 11, to: '/food/quick' },
  {
    id: 'nutrition.scanBarcode',
    label: 'Scan barcode',
    icon: ScanBarcode,
    order: 13,
    to: '/food/scan',
  },
  { id: 'body.logWeight', label: 'Log weight', icon: Scale, order: 40, to: '/body?sheet=weight' },
];

function withRegistry(children: ReactNode) {
  const registry = buildRegistry([{ quickActions: [...QUICK_ACTIONS] }]);
  return <RegistryContext.Provider value={registry}>{children}</RegistryContext.Provider>;
}

async function openSheet(user: ReturnType<typeof userEvent.setup>) {
  const plus = screen.getByRole('button', { name: 'Add' });
  await user.click(plus);
  const dialog = await screen.findByRole('dialog', { name: PHONE_ADD_SHEET_COPY.title });
  return { plus, dialog };
}

describe('app/PhoneAddMenu (NAV-A P9)', () => {
  beforeAll(async () => {
    await Promise.all([import('./PhoneAddSheetBody'), import('@/ui/Dialog')]);
  }, 60_000);

  afterEach(() => {
    navigateMock.mockClear();
    dueState.due = false;
  });

  it('lists the other add actions in order, with the check-in only while it is due', () => {
    expect(MORE_ADD_ACTIONS.map((a) => a.label)).toEqual([
      'Weekly check-in',
      'Log measurement',
      'Add progress photo',
    ]);
    expect(visibleMoreAddActions(false).map((a) => a.id)).toEqual([
      'body.logMeasurement',
      'body.progressPhotos',
    ]);
    expect(visibleMoreAddActions(true).map((a) => a.id)).toEqual([
      'checkin.open',
      'body.logMeasurement',
      'body.progressPhotos',
    ]);
  });

  it('runs an action by its run, else by visiting its to', () => {
    const navigate = vi.fn();
    const run = vi.fn();
    runAddAction({ id: 'a', label: 'A', icon: Zap, run }, { navigate });
    expect(run).toHaveBeenCalledWith({ navigate });
    runAddAction({ id: 'b', label: 'B', icon: Zap, to: '/b' }, { navigate });
    expect(navigate).toHaveBeenCalledWith('/b');
  });

  it("shows Today's quick actions in the sheet with the same words and order", async () => {
    const user = userEvent.setup();
    const { unmount } = render(
      withRegistry(
        <TodayPage todayCards={[]} quickActions={QUICK_ACTIONS} onNavigate={() => undefined} />,
      ),
    );
    const todayNames = within(screen.getByRole('group', { name: 'Quick actions' }))
      .getAllByRole('button')
      .map((b) => b.textContent);
    unmount();

    render(withRegistry(<PhoneAddMenu />));
    const { dialog } = await openSheet(user);
    const sheetNames = within(within(dialog).getByRole('group', { name: 'Quick actions' }))
      .getAllByRole('button')
      .map((b) => b.textContent);
    expect(todayNames).toEqual(['Log food', 'Quick add', 'Scan barcode', 'Log weight']);
    expect(sheetNames).toEqual(todayNames);
    const more = within(within(dialog).getByRole('group', { name: PHONE_ADD_SHEET_COPY.more }))
      .getAllByRole('button')
      .map((b) => b.textContent);
    expect(more).toEqual(['Log measurement', 'Add progress photo']);
  });

  it('lists the weekly check-in first among the other actions while it is due', async () => {
    dueState.due = true;
    const user = userEvent.setup();
    render(withRegistry(<PhoneAddMenu />));
    const { dialog } = await openSheet(user);
    const more = within(within(dialog).getByRole('group', { name: PHONE_ADD_SHEET_COPY.more }))
      .getAllByRole('button')
      .map((b) => b.textContent);
    expect(more).toEqual(['Weekly check-in', 'Log measurement', 'Add progress photo']);
  });

  it('is a dialog button: aria-haspopup, aria-expanded, and focus moves into the sheet', async () => {
    const user = userEvent.setup();
    render(withRegistry(<PhoneAddMenu />));
    const plus = screen.getByRole('button', { name: 'Add' });
    expect(plus).toHaveAttribute('aria-haspopup', 'dialog');
    expect(plus).toHaveAttribute('aria-expanded', 'false');
    const { dialog } = await openSheet(user);
    expect(plus).toHaveAttribute('aria-expanded', 'true');
    await waitFor(() => {
      expect(dialog.contains(document.activeElement)).toBe(true);
    });
  });

  it('Escape closes the sheet and returns focus to the "+"', async () => {
    const user = userEvent.setup();
    render(withRegistry(<PhoneAddMenu />));
    const { plus } = await openSheet(user);
    await user.keyboard('{Escape}');
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: PHONE_ADD_SHEET_COPY.title })).toBeNull();
    });
    expect(plus).toHaveAttribute('aria-expanded', 'false');
    await waitFor(() => {
      expect(plus).toHaveFocus();
    });
  });

  it('the Close button closes the sheet and returns focus to the "+"', async () => {
    const user = userEvent.setup();
    render(withRegistry(<PhoneAddMenu />));
    const { plus, dialog } = await openSheet(user);
    await user.click(
      within(dialog).getByRole('button', { name: `Close ${PHONE_ADD_SHEET_COPY.title}` }),
    );
    await waitFor(() => {
      expect(screen.queryByRole('dialog', { name: PHONE_ADD_SHEET_COPY.title })).toBeNull();
    });
    await waitFor(() => {
      expect(plus).toHaveFocus();
    });
  });

  it('picking an action closes the sheet first, then visits its page', async () => {
    const user = userEvent.setup();
    render(withRegistry(<PhoneAddMenu />));
    const { plus, dialog } = await openSheet(user);
    await user.click(within(dialog).getByRole('button', { name: 'Log weight' }));
    expect(plus).toHaveAttribute('aria-expanded', 'false');
    await act(async () => {
      await Promise.resolve();
    });
    expect(navigateMock).toHaveBeenCalledWith({ href: '/body?sheet=weight' });
  });
  it('reaches feature headers through the slot, and the slot is empty without the shell', () => {
    function Header() {
      const slot = usePhoneAddSlot();
      return <header>{slot ?? <span>no plus</span>}</header>;
    }
    const { unmount } = render(<Header />);
    expect(screen.getByText('no plus')).toBeInTheDocument();
    unmount();
    render(
      withRegistry(
        <PhoneAddSlotContext.Provider value={PHONE_ADD_MENU}>
          <Header />
        </PhoneAddSlotContext.Provider>,
      ),
    );
    expect(screen.getByRole('button', { name: 'Add' })).toHaveAttribute('aria-haspopup', 'dialog');
  });

  it('draws each other add action with its icon, picked by ID in the lazy sheet', async () => {
    dueState.due = true;
    const user = userEvent.setup();
    render(withRegistry(<PhoneAddMenu />));
    const { dialog } = await openSheet(user);
    const more = within(within(dialog).getByRole('group', { name: PHONE_ADD_SHEET_COPY.more }));
    const iconOf = (name: string) =>
      more.getByRole('button', { name }).querySelector('svg')?.getAttribute('class') ?? '';
    expect(iconOf('Weekly check-in')).toMatch(/\blucide-clipboard-check\b/);
    expect(iconOf('Log measurement')).toMatch(/\blucide-ruler\b/);
    expect(iconOf('Add progress photo')).toMatch(/\blucide-camera\b/);
    expect(MORE_ADD_ACTIONS.some((action) => 'icon' in action)).toBe(false);
  });
});

describe('app/PhoneAddMenu: the sheet chunk fails to load (P9 review, finding 1)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.doUnmock('./PhoneAddSheetBody');
    vi.resetModules();
  });

  it('offline: shows an error toast, resets the "+", and the next tap tries again', async () => {
    const loads = { count: 0 };
    vi.resetModules();
    vi.doMock('./PhoneAddSheetBody', async (importOriginal) => {
      loads.count += 1;
      if (loads.count === 1) throw new TypeError('Importing a module script failed.');
      return importOriginal<typeof import('./PhoneAddSheetBody')>();
    });
    const onLine = vi.spyOn(window.navigator, 'onLine', 'get').mockReturnValue(false);
    // Fresh module instances, so the menu, the toast store and the registry context are the ones the test renders.
    const menu = await import('./PhoneAddMenu');
    const toast = await import('@/ui/Toast');
    const reg = await import('./registry');
    const registry = reg.buildRegistry([{ quickActions: [...QUICK_ACTIONS] }]);
    const user = userEvent.setup();
    render(
      <reg.RegistryContext.Provider value={registry}>
        <menu.PhoneAddMenu />
        <toast.ToastRegion />
      </reg.RegistryContext.Provider>,
    );
    const plus = screen.getByRole('button', { name: 'Add' });

    await user.click(plus);
    // The toast, and its copy in the screen reader announcer.
    const shown = await screen.findAllByText(menu.PHONE_ADD_ERROR_COPY.offline, undefined, {
      timeout: 5_000,
    });
    expect(shown.length).toBeGreaterThan(0);
    expect(plus).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('dialog', { name: PHONE_ADD_SHEET_COPY.title })).toBeNull();
    expect(plus).toBeEnabled();
    // Offline, the hover, focus and press preloads are skipped: only the sheet's own import ran.
    expect(loads.count).toBe(1);

    onLine.mockReturnValue(true);
    await user.click(plus);
    expect(
      await screen.findByRole('dialog', { name: PHONE_ADD_SHEET_COPY.title }, { timeout: 5_000 }),
    ).toBeInTheDocument();
    expect(loads.count).toBeGreaterThanOrEqual(2);
    expect(plus).toHaveAttribute('aria-expanded', 'true');
    toast.resetToastsForTests();
  }, 20_000);
});
