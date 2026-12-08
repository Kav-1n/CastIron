import { useState } from 'react';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Plus } from 'lucide-react';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import {
  ActionMenu,
  AlertDialog,
  Banner,
  BrandMark,
  Button,
  Card,
  ChartContainer,
  Checkbox,
  ComboBox,
  DateStrip,
  EmptyState,
  EnergyRing,
  ErrorState,
  IconButton,
  ListGroup,
  ListRowContent,
  LoadingSkeleton,
  MeterBar,
  ModalDialog,
  NumberField,
  ProgressBar,
  ProvenancePill,
  Radio,
  RadioGroup,
  ReadOnlyGuard,
  SearchInput,
  SegmentedControl,
  Select,
  SetCompleteSwitch,
  Sheet,
  SplitPane,
  Switch,
  SyncBadge,
  Tab,
  TabList,
  TabPanel,
  Tabs,
  TextAreaField,
  TextField,
  ToggleButton,
  getSyncBadgeCopy,
} from './index';

describe('ui design-system components', () => {
  beforeAll(async () => {
    // Pre-warm lazy SyncBadge popover so Vite transform time never races findBy under host load.
    await import('./SyncBadgePopover');
  }, 60_000);

  it('renders BrandMark, Button, IconButton, and ToggleButton with accessible states', async () => {
    const user = userEvent.setup();
    const onPress = vi.fn();
    render(
      <div>
        <BrandMark decorative={false} />
        <Button variant="primary" isPending onPress={onPress}>
          Saving
        </Button>
        <Button variant="danger" onPress={onPress}>
          Delete
        </Button>
        <IconButton aria-label="Add item" onPress={onPress}>
          <Plus />
        </IconButton>
        <ToggleButton>Timeline</ToggleButton>
      </div>,
    );

    expect(screen.getByRole('img', { name: 'Castiron' })).toBeInTheDocument();
    const savingBtn = screen.getByRole('button', { name: 'Saving' });
    expect(savingBtn).toHaveAttribute('data-pending', 'true');
    expect(savingBtn).toHaveAttribute('aria-disabled', 'true');
    expect(savingBtn).toHaveAttribute('aria-busy', 'true');
    await user.click(savingBtn);
    await user.click(screen.getByRole('button', { name: 'Delete' }));
    await user.click(screen.getByRole('button', { name: 'Add item' }));
    expect(onPress).toHaveBeenCalledTimes(2);

    const toggle = screen.getByRole('button', { name: 'Timeline' });
    expect(toggle).toHaveAttribute('aria-pressed', 'false');
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-pressed', 'true');
  });

  it('renders TextField (including password toggle & inline error), TextAreaField, and SearchInput', async () => {
    const user = userEvent.setup();
    render(
      <div>
        <TextField
          label="Passphrase"
          type="password"
          description="At least 15 characters"
          errorMessage="Passphrase is too short"
        />
        <TextAreaField label="Notes" placeholder="Workout notes" />
        <SearchInput label="Find food" placeholder="Search foods" />
      </div>,
    );

    const passInput = screen.getByLabelText('Passphrase');
    expect(passInput).toHaveAttribute('type', 'password');
    expect(passInput).toHaveAttribute('aria-invalid', 'true');
    expect(passInput.getAttribute('aria-describedby')).toBeTruthy();
    expect(screen.getByText('Passphrase is too short')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Show passphrase' }));
    expect(passInput).toHaveAttribute('type', 'text');

    const notes = screen.getByLabelText('Notes');
    await user.type(notes, 'Felt strong');
    expect(notes).toHaveValue('Felt strong');

    const search = screen.getByLabelText('Find food');
    await user.type(search, 'oats');
    expect(search).toHaveValue('oats');
  });

  it('renders NumberField with decimal inputMode and stepper buttons', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <NumberField label="Weight" defaultValue={80} step={2.5} unit="kg" onChange={onChange} />,
    );

    const input = screen.getByRole('textbox', { name: 'Weight' });
    expect(input).toHaveAttribute('inputmode', 'decimal');
    // React Aria NumberField stepper buttons carry slot="increment" / "decrement" and aria-label.
    const incBtn = screen.getByRole('button', { name: /Increase/i });
    await user.click(incBtn);
    expect(onChange).toHaveBeenCalledWith(82.5);
  });

  it('renders Switch, Checkbox, and native iOS SetCompleteSwitch', async () => {
    const user = userEvent.setup();
    function SwitchHarness() {
      const [checked, setChecked] = useState(false);
      return (
        <div>
          <Switch description="Keep screen awake">Wake lock</Switch>
          <Checkbox>I understand</Checkbox>
          <SetCompleteSwitch
            checked={checked}
            onChange={setChecked}
            aria-label="Complete set 1, 80 kg by 8 reps"
          />
        </div>
      );
    }

    render(<SwitchHarness />);
    const sw = screen.getByRole('switch', { name: /Wake lock/ });
    await user.click(sw);
    expect(sw).toBeChecked();

    const cb = screen.getByRole('checkbox', { name: 'I understand' });
    await user.click(cb);
    expect(cb).toBeChecked();

    const setSwitch = screen.getByLabelText('Complete set 1, 80 kg by 8 reps');
    expect(setSwitch).toHaveAttribute('switch', '');
    await user.click(setSwitch);
    expect(setSwitch).toBeChecked();
  });

  it('renders RadioGroup and SegmentedControl', async () => {
    const user = userEvent.setup();
    function SegHarness() {
      const [mode, setMode] = useState<'sections' | 'timeline'>('sections');
      return (
        <div>
          <RadioGroup label="Units" defaultValue="metric">
            <Radio value="metric" description="kg, cm, ml">
              Metric
            </Radio>
            <Radio value="imperial" description="lb, in, fl oz">
              Imperial
            </Radio>
          </RadioGroup>
          <SegmentedControl
            aria-label="Diary view"
            options={[
              { value: 'sections', label: 'Sections' },
              { value: 'timeline', label: 'Timeline' },
            ]}
            value={mode}
            onChange={setMode}
          />
        </div>
      );
    }

    render(<SegHarness />);
    await user.click(screen.getByRole('radio', { name: /Imperial/ }));
    expect(screen.getByRole('radio', { name: /Imperial/ })).toBeChecked();

    // React Aria ToggleButtonGroup with selectionMode="single" exposes radio buttons in a radiogroup.
    const timelineBtn = screen.getByRole('radio', { name: 'Timeline' });
    await user.click(timelineBtn);
    expect(timelineBtn).toHaveAttribute('aria-checked', 'true');
  });

  it('renders Select, ComboBox, Tabs, and ActionMenu', async () => {
    const user = userEvent.setup();
    const onSelect = vi.fn();
    const onMenuAction = vi.fn();
    render(
      <div>
        <Select
          label="Meal section"
          defaultSelectedKey="lunch"
          onSelectionChange={onSelect}
          options={[
            { id: 'breakfast', label: 'Breakfast' },
            { id: 'lunch', label: 'Lunch' },
          ]}
        />
        <ComboBox
          label="Muscle"
          options={[
            { id: 'chest', label: 'Chest' },
            { id: 'lats', label: 'Lats' },
          ]}
        />
        <Tabs>
          <TabList aria-label="Food tabs">
            <Tab id="search">Search</Tab>
            <Tab id="recent">Recent</Tab>
          </TabList>
          <TabPanel id="search">Search panel body</TabPanel>
          <TabPanel id="recent">Recent panel body</TabPanel>
        </Tabs>
        <ActionMenu
          trigger={<Button>More actions</Button>}
          items={[{ id: 'copy', label: 'Copy yesterday' }]}
          onAction={onMenuAction}
        />
      </div>,
    );

    await user.click(screen.getByRole('tab', { name: 'Recent' }));
    expect(screen.getByText('Recent panel body')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'More actions' }));
    await user.click(screen.getByRole('menuitem', { name: 'Copy yesterday' }));
    expect(onMenuAction).toHaveBeenCalledWith('copy');
  });

  it('renders ModalDialog, AlertDialog, and Sheet', async () => {
    const user = userEvent.setup();
    const onClose = vi.fn();

    const { unmount } = render(
      <ModalDialog isOpen onOpenChange={onClose} title="Quick Add">
        <p>Quick add fields</p>
      </ModalDialog>,
    );
    expect(screen.getByRole('heading', { name: 'Quick Add' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close Quick Add' }));
    expect(onClose).toHaveBeenCalledWith(false);
    unmount();

    const { unmount: unmountAlert } = render(
      <AlertDialog
        isOpen
        onOpenChange={onClose}
        title="Discard workout?"
        footer={<Button variant="danger">Discard</Button>}
      >
        <p>Unsaved sets will be removed.</p>
      </AlertDialog>,
    );
    expect(screen.getByRole('alertdialog')).toBeInTheDocument();
    unmountAlert();

    render(
      <Sheet isOpen onOpenChange={onClose} title="Edit serving">
        <p>Serving form</p>
      </Sheet>,
    );
    expect(screen.getByRole('heading', { name: 'Edit serving' })).toBeInTheDocument();
  });

  it('renders Banner, ReadOnlyGuard, Card, ListGroup, SplitPane, Feedback, and Progress primitives', async () => {
    const user = userEvent.setup();
    const onDismiss = vi.fn();
    const onRetry = vi.fn();

    render(
      <div>
        <Banner variant="warning" title="Check the label" onDismiss={onDismiss}>
          Macro sum differs from listed calories.
        </Banner>
        <ReadOnlyGuard isReadOnly>
          <button type="button">Edit record</button>
        </ReadOnlyGuard>
        <SplitPane
          variant="main-inspector"
          primary={
            <Card title="Nutrition">
              <EnergyRing
                consumed={2300}
                target={2100}
                centerValue="2,300"
                centerLabel="kcal"
                ariaLabel="2,300 of 2,100 kilocalories consumed, over by 200 kilocalories"
              />
              <MeterBar
                label="Protein"
                value={180}
                maxValue={165}
                valueText="180 / 165 g"
                subtext="+15 g above"
                tone="protein"
              />
              <ProgressBar label="Importing" value={50} maxValue={100} valueLabel="50%" />
            </Card>
          }
          secondary={
            <ListGroup title="Sources">
              <ListRowContent
                title="Chicken breast"
                subtitle="150 g"
                trailing={<ProvenancePill source="usda" />}
                showChevron
              />
            </ListGroup>
          }
        />
        <EmptyState title="No entries" description="Start logging." />
        <LoadingSkeleton lines={2} />
        <ErrorState title="Could not load" onRetry={onRetry} />
      </div>,
    );

    // Meter clamps aria-valuenow to maxValue (165), never exceeding aria-valuemax.
    const meter = screen.getByRole('meter', { name: 'Protein' });
    expect(meter).toHaveAttribute('aria-valuenow', '165');
    expect(meter).toHaveAttribute('aria-valuemax', '165');
    expect(screen.getByText('Update Castiron to edit this')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Edit record' })).toBeDisabled();

    await user.click(screen.getByRole('button', { name: 'Dismiss notice' }));
    expect(onDismiss).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Try again' }));
    expect(onRetry).toHaveBeenCalledTimes(1);
  });

  it('renders DateStrip, SyncBadge (all 8 states), and ChartContainer with accessible data table', async () => {
    const user = userEvent.setup();
    const onDayChange = vi.fn();

    expect(
      getSyncBadgeCopy({ state: 'offline', pending: 4, lastSyncAt: null, message: null })
        .shortLabel,
    ).toBe('Offline · 4 saved');
    expect(
      getSyncBadgeCopy({ state: 'syncing', pending: 2, lastSyncAt: null, message: null })
        .shortLabel,
    ).toBe('Syncing (2)…');
    expect(
      getSyncBadgeCopy({ state: 'retrying', pending: 0, lastSyncAt: null, message: null })
        .shortLabel,
    ).toBe('Retrying sync');
    expect(
      getSyncBadgeCopy({ state: 'signedOut', pending: 0, lastSyncAt: null, message: null })
        .shortLabel,
    ).toBe('Sign in to sync');
    expect(
      getSyncBadgeCopy({ state: 'needsAttention', pending: 0, lastSyncAt: null, message: 'Quota' })
        .detail,
    ).toBe('Quota');
    expect(
      getSyncBadgeCopy({ state: 'updateRequired', pending: 0, lastSyncAt: null, message: null })
        .shortLabel,
    ).toBe('Update required');

    render(
      <div>
        <DateStrip day="2026-12-05" today="2026-12-06" onChange={onDayChange} />
        <SyncBadge
          status={{ state: 'upToDate', pending: 0, lastSyncAt: Date.now() - 10_000, message: null }}
        />
        <ChartContainer
          title="Weight trend"
          summary="Weight moved from 79.0 kg to 78.4 kg over 2 weigh-ins."
          isEstimate
          labels={['Dec 1', 'Dec 6']}
          series={[{ id: 'trend', label: 'Trend', unit: 'kg', values: [79.0, 78.4] }]}
        />
      </div>,
    );

    await user.click(screen.getByRole('button', { name: 'Next day' }));
    expect(onDayChange).toHaveBeenCalledWith('2026-12-06');

    await user.click(screen.getByRole('button', { name: 'Sync status: Synced just now' }));
    expect(await screen.findByText('All changes encrypted and backed up.')).toBeInTheDocument();
    // Close SyncBadge popover so React Aria restores accessibility tree visibility to siblings.
    await user.keyboard('{Escape}');

    expect(
      screen.getByText('Weight moved from 79.0 kg to 78.4 kg over 2 weigh-ins.'),
    ).toBeInTheDocument();
    // In jsdom (no canvas 2d), uPlot gracefully falls back to the accessible data table; toggle button stays present.
    const tableToggle = screen.getByRole('button', { name: /data table/i });
    if (/Show data table/i.test(tableToggle.textContent)) {
      await user.click(tableToggle);
    }
    expect(
      await screen.findByRole('grid', { name: 'Weight trend data table' }),
    ).toBeInTheDocument();
    expect(screen.getByText('78.4 kg')).toBeInTheDocument();
  });

  it('blocks second presses, announces busy state, and leaves no role="img" live node after a pending Button unmounts (K33)', async () => {
    const user = userEvent.setup();
    const onSubmit = vi.fn((event: React.SyntheticEvent) => {
      event.preventDefault();
    });
    const onPress = vi.fn();

    function PendingFlow({ screenMode }: { readonly screenMode: 'form' | 'next' }) {
      const [pending, setPending] = useState(false);
      if (screenMode === 'next') {
        return (
          <main>
            <h1>Next screen</h1>
          </main>
        );
      }
      return (
        <form onSubmit={onSubmit}>
          <Button
            type="submit"
            variant="primary"
            isPending={pending}
            onPress={() => {
              onPress();
              setPending(true);
            }}
          >
            Save food
          </Button>
        </form>
      );
    }

    const { rerender } = render(<PendingFlow screenMode="form" />);
    const btn = screen.getByRole('button', { name: 'Save food' });

    // Live region is already mounted in the DOM and empty BEFORE the press so screen readers
    // register it before the first busy announcement is written (P2b review minor 4).
    const prePressRegion = document.querySelector('[data-ui="button-live-region"]');
    expect(prePressRegion).toBeInTheDocument();
    expect(prePressRegion).toHaveAttribute('role', 'status');
    expect(prePressRegion).toHaveAttribute('aria-live', 'polite');
    expect(prePressRegion?.textContent).toBe('');

    await user.click(btn);

    expect(onPress).toHaveBeenCalledTimes(1);
    expect(btn).toHaveAttribute('aria-busy', 'true');
    expect(btn).toHaveAttribute('aria-disabled', 'true');
    expect(btn).toHaveAttribute('data-pending', 'true');
    expect(btn).toHaveAttribute('type', 'button');

    // Busy state is announced via a plain status live region, with no role="img" live-announcer node.
    const liveRegion = document.querySelector('[data-ui="button-live-region"]');
    expect(liveRegion).toHaveAttribute('role', 'status');
    expect(liveRegion).toHaveAttribute('aria-live', 'polite');
    expect(liveRegion?.textContent).toBe('Save food — working');
    expect(document.querySelector('[data-live-announcer] [role="img"]')).toBeNull();

    // A second click or Enter key press while pending must be blocked.
    await user.click(btn);
    await user.keyboard('{Enter}');
    expect(onPress).toHaveBeenCalledTimes(1);

    // Navigating away / closing a modal unmounts the pending button and leaves zero role="img" nodes behind.
    rerender(<PendingFlow screenMode="next" />);
    expect(screen.getByRole('heading', { name: 'Next screen' })).toBeInTheDocument();
    expect(document.querySelector('[role="img"]')).toBeNull();
    expect(document.querySelector('[data-live-announcer] [role="img"]')).toBeNull();
    expect(liveRegion?.textContent).toBe('');
  });

  it('names SyncBadge with its visible label in both compact and desktop modes (WCAG 2.5.3)', () => {
    const status = {
      state: 'upToDate' as const,
      pending: 0,
      lastSyncAt: Date.now() - 10_000,
      message: null,
    };

    render(
      <div>
        <SyncBadge status={status} />
        <SyncBadge status={status} compact />
      </div>,
    );

    const desktopBtn = screen.getByRole('button', { name: 'Sync status: Synced just now' });
    expect(desktopBtn).toHaveTextContent('Synced just now');

    const compactBtn = screen.getByRole('button', { name: 'Sync status: Synced' });
    expect(compactBtn).toHaveTextContent('Synced');
  });

  it('returns focus to the trigger button on Escape and Close when ModalDialog omits opener', async () => {
    const user = userEvent.setup();

    function DialogHarness() {
      const [open, setOpen] = useState(false);
      return (
        <main tabIndex={-1}>
          <Button
            onPress={() => {
              setOpen(true);
            }}
          >
            Open settings modal
          </Button>
          <ModalDialog isOpen={open} onOpenChange={setOpen} title="Quick check">
            <p>Modal body</p>
          </ModalDialog>
        </main>
      );
    }

    render(<DialogHarness />);
    const trigger = screen.getByRole('button', { name: 'Open settings modal' });

    // Open via keyboard so trigger holds focus, then close with Escape.
    trigger.focus();
    expect(trigger).toHaveFocus();
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('dialog', { name: 'Quick check' })).toBeInTheDocument();

    await user.keyboard('{Escape}');
    expect(screen.queryByRole('dialog', { name: 'Quick check' })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();

    // Open again, then close with the Close button.
    await user.keyboard('{Enter}');
    expect(await screen.findByRole('dialog', { name: 'Quick check' })).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Close Quick check' }));
    expect(screen.queryByRole('dialog', { name: 'Quick check' })).not.toBeInTheDocument();
    expect(trigger).toHaveFocus();
  });

  it('wraps long Card titles and three header buttons without truncation, supports banded headers and lavender highlight', () => {
    const longTitle = 'Warm-up sets and ramp-up guidance before your first working set';
    const { container } = render(
      <div className="flex flex-col gap-3">
        <Card
          title={longTitle}
          variant="highlight"
          headerVariant="banded"
          headerAction={
            <>
              <Button size="sm">Repeat</Button>
              <Button size="sm">Save routine</Button>
              <Button size="sm">Share</Button>
            </>
          }
        >
          <p>Card body</p>
        </Card>
      </div>,
    );

    const heading = screen.getByRole('heading', { level: 2, name: longTitle });
    expect(heading).toBeInTheDocument();
    expect(heading.className).not.toContain('truncate');
    expect(screen.getByRole('button', { name: 'Repeat' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Save routine' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Share' })).toBeInTheDocument();

    const card = container.querySelector('[data-ui="card"]');
    expect(card).toHaveAttribute('data-highlight', 'true');
    expect(card?.className).toContain('border-l-accent');
    expect(card?.querySelector('.bg-surface-sunken')).toBeTruthy();
  });

  it('gives Sheet inner Dialog min-h-0 so long bodies scroll inside the sheet', () => {
    render(
      <Sheet isOpen onOpenChange={vi.fn()} title="Long sheet">
        <p>Long body content</p>
      </Sheet>,
    );

    const dialog = screen.getByRole('dialog', { name: 'Long sheet' });
    expect(dialog.className).toContain('min-h-0');
  });

  it('selects SegmentedControl options immediately on Arrow keys (APG radio pattern) and supports aria-labelledby', async () => {
    const user = userEvent.setup();
    function SegKeyboardHarness() {
      const [theme, setTheme] = useState<'system' | 'light' | 'dark'>('system');
      return (
        <div>
          <span id="seg-label">Theme choice</span>
          <SegmentedControl
            aria-labelledby="seg-label"
            options={[
              { value: 'system', label: 'System' },
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
            ]}
            value={theme}
            onChange={setTheme}
          />
          <output data-testid="seg-value">{theme}</output>
        </div>
      );
    }

    render(<SegKeyboardHarness />);
    const group = screen.getByRole('radiogroup', { name: 'Theme choice' });
    expect(group).toBeInTheDocument();

    const systemRadio = screen.getByRole('radio', { name: 'System' });
    const lightRadio = screen.getByRole('radio', { name: 'Light' });
    const darkRadio = screen.getByRole('radio', { name: 'Dark' });

    systemRadio.focus();
    expect(systemRadio).toBeChecked();

    await user.keyboard('{ArrowRight}');
    expect(lightRadio).toHaveFocus();
    expect(lightRadio).toBeChecked();
    expect(screen.getByTestId('seg-value')).toHaveTextContent('light');

    await user.keyboard('{ArrowRight}');
    expect(darkRadio).toHaveFocus();
    expect(darkRadio).toBeChecked();
    expect(screen.getByTestId('seg-value')).toHaveTextContent('dark');

    // Wraps around from last to first on ArrowRight
    await user.keyboard('{ArrowRight}');
    expect(systemRadio).toHaveFocus();
    expect(systemRadio).toBeChecked();

    // Wraps backwards from first to last on ArrowLeft
    await user.keyboard('{ArrowLeft}');
    expect(darkRadio).toHaveFocus();
    expect(darkRadio).toBeChecked();

    // Home jumps to first, End jumps to last
    await user.keyboard('{Home}');
    expect(systemRadio).toHaveFocus();
    expect(systemRadio).toBeChecked();

    await user.keyboard('{End}');
    expect(darkRadio).toHaveFocus();
    expect(darkRadio).toBeChecked();
  });

  it('applies SplitPane sidebar-detail listWidth via --split-list-w and keeps literal 260px class when omitted', () => {
    const defaultRender = render(
      <SplitPane variant="sidebar-detail" primary={<div>Nav</div>} secondary={<div>Detail</div>} />,
    );
    const defaultPane = defaultRender.container.querySelector('[data-split-pane="sidebar-detail"]');
    expect(defaultPane).toBeTruthy();
    expect(defaultPane?.className).toContain('lg:grid-cols-[260px_minmax(0,1fr)]');
    expect(defaultPane?.className).not.toContain('--split-list-w');
    expect((defaultPane as HTMLElement).style.getPropertyValue('--split-list-w')).toBe('');
    defaultRender.unmount();

    const customRender = render(
      <SplitPane
        variant="sidebar-detail"
        listWidth="340px"
        primary={<div>Nav</div>}
        secondary={<div>Detail</div>}
      />,
    );
    const customPane = customRender.container.querySelector('[data-split-pane="sidebar-detail"]');
    expect(customPane?.className).toContain('lg:grid-cols-[var(--split-list-w)_minmax(0,1fr)]');
    expect((customPane as HTMLElement).style.getPropertyValue('--split-list-w')).toBe('340px');
  });

  it('supports LoadingSkeleton radius prop without conflicting with default radius-md', () => {
    const { container } = render(
      <LoadingSkeleton radius="lg" className="h-[138px] w-full" label="Loading week strip" />,
    );
    const skeleton = container.querySelector('[role="status"]');
    expect(skeleton?.className).toContain('rounded-[var(--radius-lg)]');
    expect(skeleton?.className).not.toContain('rounded-[var(--radius-md)]');
  });
});
