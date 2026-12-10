import { useState } from 'react';
import { act, fireEvent, render, screen } from '@testing-library/react';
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
  SegmentedControlRow,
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

  it('switches SegmentedControl across row, 2x2 two-col, and stack tiers (Q3-1-2, R-M1, R-M2)', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    let containerWidth = 520;

    function Controlled() {
      const [val, setVal] = useState<'all' | 'custom' | 'fav' | 'recipes'>('all');
      return (
        <div data-testid="seg-wrap">
          <SegmentedControl
            aria-label="Filter my foods"
            options={[
              { value: 'all', label: 'All' },
              { value: 'custom', label: 'Custom foods' },
              { value: 'fav', label: 'Recipes' },
              { value: 'recipes', label: 'Saved meals' },
            ]}
            value={val}
            onChange={(next) => {
              setVal(next);
              onChange(next);
            }}
          />
        </div>
      );
    }

    render(<Controlled />);
    const wrap = screen.getByTestId('seg-wrap');
    const group = screen.getByRole('radiogroup', { name: 'Filter my foods' });
    const radios = screen.getAllByRole('radio');
    expect(radios).toHaveLength(4);

    // Simulate Tailwind's `display: contents` wrapper in jsdom so layoutParent resolves to `wrap`.
    if (group.parentElement) {
      group.parentElement.style.display = 'contents';
    }
    Object.defineProperty(wrap, 'clientWidth', {
      configurable: true,
      get: () => containerWidth,
    });
    const intrinsicWidths = [44, 118, 82, 108];
    radios.forEach((btn, idx) => {
      Object.defineProperty(btn, 'scrollWidth', {
        configurable: true,
        get: () => intrinsicWidths[idx] ?? 80,
      });
    });

    // At 520 px (4 * 118 + gaps/pad = 494 px), all four equal columns fit in one row.
    fireEvent(window, new Event('resize'));
    expect(group).toHaveAttribute('data-layout', 'row');
    expect(group.className).toContain('auto-cols-fr');

    // At 347 px (iPhone 390 / desktop add panel): 4-col row does not fit, so 2x2 fits cleanly.
    containerWidth = 347;
    fireEvent(window, new Event('resize'));
    expect(group).toHaveAttribute('data-layout', 'two-col');
    expect(group.className).toContain('grid-cols-2');

    // At 200 px (320 px with 200% text): 2x2 does not fit, so it falls back to a 1-col stack.
    containerWidth = 200;
    fireEvent(window, new Event('resize'));
    expect(group).toHaveAttribute('data-layout', 'stack');
    expect(group.className).toContain('grid-cols-1');

    // Arrow-key selection continues to work while stacked.
    radios[0]?.focus();
    await user.keyboard('{ArrowDown}');
    expect(onChange).toHaveBeenLastCalledWith('custom');

    // Widening returns cleanly through two-col and back to one equal-width row.
    containerWidth = 347;
    fireEvent(window, new Event('resize'));
    expect(group).toHaveAttribute('data-layout', 'two-col');

    containerWidth = 520;
    fireEvent(window, new Event('resize'));
    expect(group).toHaveAttribute('data-layout', 'row');
  });

  it('toggles Switch state and keeps labels wrappable with high-contrast thumbs (Q3-1-2, Q3-1-11)', async () => {
    const user = userEvent.setup();
    const onChange = vi.fn();
    render(
      <Switch
        description="Turns off single-character shortcuts while keeping Cmd/Ctrl+Enter active."
        onChange={onChange}
      >
        Keyboard shortcuts
      </Switch>,
    );

    const toggle = screen.getByRole('switch', { name: /Keyboard shortcuts/ });
    expect(toggle).not.toBeChecked();

    const track = toggle.closest('label')?.querySelector('[data-ui="switch"]') as HTMLElement;
    expect(track).toBeTruthy();
    const thumb = track.firstElementChild as HTMLElement;
    expect(thumb.className).toContain('bg-fg-muted');
    expect(thumb.className).not.toContain('bg-surface-raised');

    // Label wraps track below at narrow widths and enables auto hyphenation.
    const labelText = screen.getByText('Keyboard shortcuts');
    expect(labelText.className).toContain('hyphens-auto');
    expect(track.parentElement?.className).toContain('flex-wrap');

    await user.click(toggle);
    expect(onChange).toHaveBeenCalledWith(true);
    expect(toggle).toBeChecked();
    expect(thumb.className).toContain('bg-fg-on-accent');
    expect(thumb.className).not.toContain('bg-fg-muted');
  });

  it('keeps Card and ListRowContent at token sizes, inline chevron, no subtitle hyphens (R-m1, R-m2, R-n1)', () => {
    render(
      <Card title="Measurements">
        <ListRowContent
          title="Body & Weight"
          subtitle="Scale weight and measurements"
          showChevron
        />
        <ListRowContent
          title="Weekly target"
          subtitle="Adjusted on check-in"
          trailing="2,200 kcal"
          showChevron
        />
      </Card>,
    );
    const cardHeading = screen.getByRole('heading', { level: 2, name: 'Measurements' });
    const cardSection = cardHeading.closest('[data-ui="card"]') as HTMLElement;
    expect(cardSection.className).toContain('p-[8px]');
    expect(cardSection.className).toContain('min-[360px]:p-[12px]');
    expect(cardHeading.className).toContain('text-[length:var(--text-lg)]');
    expect(cardHeading.className).toContain('hyphens-auto');
    expect(cardHeading.className).toContain('break-words');
    expect(cardHeading.className).not.toContain('cqi');
    expect(cardHeading.className).not.toContain('[overflow-wrap:anywhere]');

    const rowTitle = screen.getByText('Body & Weight');
    expect(rowTitle.className).toContain('text-[length:var(--text-base)]');
    expect(rowTitle.className).toContain('hyphens-auto');
    expect(rowTitle.className).toContain('break-words');
    expect(rowTitle.className).not.toContain('cqi');

    // R-n1: subtitles rely on overflow-only break-words, never auto-hyphenating at 100% text.
    const rowSubtitle = screen.getByText('Scale weight and measurements');
    expect(rowSubtitle.className).not.toContain('hyphens-auto');
    expect(rowSubtitle.className).toContain('break-words');

    // R-m1: chevron-only rows keep the chevron inline at >= 360px; trailing-text rows may wrap.
    const chevronOnlyRow = rowTitle.closest('.min-h-\\[52px\\]') as HTMLElement;
    expect(chevronOnlyRow.className).toContain('min-[360px]:flex-nowrap');

    const trailingRow = screen
      .getByText('Weekly target')
      .closest('.min-h-\\[52px\\]') as HTMLElement;
    expect(trailingRow.className).toContain('flex-wrap');
    expect(trailingRow.className).not.toContain('flex-nowrap');
  });

  it('sizes EnergyRing in rem with responsive SVG fill and accessible label (Q3-2-3, R-n2)', () => {
    const { container, rerender } = render(
      <EnergyRing
        consumed={1221}
        target={2200}
        centerValue="979"
        centerLabel="kcal left"
        ariaLabel="1,221 of 2,200 kcal consumed"
      />,
    );
    const ring = container.querySelector('[data-ui="energy-ring"]') as HTMLElement;
    expect(ring.style.width).toBe('5.5rem');
    expect(ring.style.height).toBe('5.5rem');
    const svg = ring.querySelector('svg');
    expect(svg).not.toHaveAttribute('width');
    expect(svg).not.toHaveAttribute('height');
    expect(svg?.getAttribute('class')).toContain('h-full');
    expect(svg?.getAttribute('class')).toContain('w-full');
    expect(ring).toHaveAttribute('role', 'img');
    expect(ring).toHaveAttribute('aria-label', '1,221 of 2,200 kcal consumed');

    rerender(
      <EnergyRing
        size={64}
        consumed={500}
        target={2000}
        centerValue="1500"
        centerLabel="kcal left"
        ariaLabel="500 of 2,000 kcal consumed"
      />,
    );
    expect(ring.style.width).toBe('4rem');
    expect(ring.style.height).toBe('4rem');

    // B16 2e/n5: class-name check only; the E2E [EnergyRing5d] geometry test carries the real guard.
    rerender(
      <EnergyRing
        consumed={21589}
        target={2338}
        centerValue="19,251"
        centerLabel="kcal over"
        ariaLabel="21,589 of 2,338 kcal consumed, over by 19,251"
      />,
    );
    const fiveDigit = ring.querySelector('[data-ring-value]') as HTMLElement;
    expect(fiveDigit).toHaveTextContent('19,251');
    expect(fiveDigit.className).toContain('text-[length:var(--text-sm)]');
    expect(fiveDigit.className).not.toContain('text-[length:var(--text-lg)]');

    // B16 m2/n4: long Consumed labels split onto two lines inside [data-ring-label] while keeping text intact.
    rerender(
      <EnergyRing
        consumed={850}
        target={2200}
        centerValue="850"
        centerLabel="/ 2,200 kcal"
        ariaLabel="850 of 2,200 kcal consumed"
      />,
    );
    const consumedLbl = ring.querySelector('[data-ring-label]') as HTMLElement;
    expect(consumedLbl.textContent).toBe('/ 2,200 kcal');
    expect(consumedLbl.querySelector('br')).not.toBeNull();
    // B16 n-b: stay on the type scale (--text-2xs, 11 px); E2E [EnergyRing5d] guards arc clearance.
    expect(consumedLbl.className).toContain('text-[length:var(--text-2xs)]');
  });

  it('hides SearchInput clear button when empty and toggles data-empty on input (Q3-2-14, R-n3)', async () => {
    const user = userEvent.setup();
    render(<SearchInput label="Search foods" placeholder="Search foods" />);
    const input = screen.getByLabelText('Search foods');
    const searchField = input.closest('[data-empty]');
    expect(searchField).toBeTruthy();
    expect(searchField?.className.split(/\s+/)).toContain('group');

    const clearBtn = screen.getByRole('button', { name: 'Clear search' });
    expect(clearBtn.className).toContain('group-data-[empty]:hidden');

    await user.type(input, 'oats');
    expect(searchField).not.toHaveAttribute('data-empty');
    expect(input).toHaveValue('oats');

    await user.click(clearBtn);
    expect(input).toHaveValue('');
    expect(searchField).toHaveAttribute('data-empty');
  });

  it('renders Button variants with accessible press behavior and generous vertical padding (Q3-4-17)', async () => {
    const user = userEvent.setup();
    const onPress = vi.fn();
    render(
      <div>
        <Button size="sm" onPress={onPress}>
          Small action
        </Button>
        <Button size="md">Medium action</Button>
        <Button size="lg">Large action</Button>
      </div>,
    );
    const sm = screen.getByRole('button', { name: 'Small action' });
    await user.click(sm);
    expect(onPress).toHaveBeenCalledTimes(1);
    expect(sm.className).toContain('py-[4px]');
    expect(sm.className).toContain('leading-[1.2]');
    expect(screen.getByRole('button', { name: 'Medium action' }).className).toContain('py-[5px]');
    expect(screen.getByRole('button', { name: 'Large action' }).className).toContain('py-[8px]');
  });

  it('renders BrandMark with #0e1116 dark canvas background (Q3-1-16)', () => {
    render(<BrandMark decorative={false} />);
    const svg = screen.getByRole('img', { name: 'Castiron' });
    const rect = svg.querySelector('rect');
    const innerHub = svg.querySelectorAll('circle')[1];
    expect(rect).toHaveAttribute('fill', '#0e1116');
    expect(innerHub).toHaveAttribute('fill', '#0e1116');
  });

  it('reveals a Radio card clear of the tab bar on keyboard focus only (F1, F3, F4, RR-1, RR-2)', async () => {
    const user = userEvent.setup();
    const rafQueue: FrameRequestCallback[] = [];
    let nextRafId = 1;
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafQueue.push(cb);
      return nextRafId++;
    });
    const cafSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {
      rafQueue.length = 0;
    });
    const flushRaf = () => {
      act(() => {
        while (rafQueue.length > 0) {
          const cb = rafQueue.shift();
          cb?.(performance.now());
        }
      });
    };

    render(
      <>
        <button type="button">Before</button>
        <RadioGroup label="Activity" value="light" onChange={vi.fn()}>
          <Radio value="light" description="5,000-7,500 steps a day, or 1-3 workouts a week.">
            Lightly active
          </Radio>
        </RadioGroup>
        <nav aria-label="Bottom navigation" />
      </>,
    );
    const input = screen.getByRole('radio', { name: /Lightly active/ });
    const label = input.closest('label') as HTMLElement;
    const ctrl = label.querySelector('[data-ui="control"]') as HTMLElement;
    const tabBar = screen.getByRole('navigation', { name: 'Bottom navigation' });

    const observedMargins: { readonly top: string; readonly bottom: string }[] = [];
    const scrollSpy = vi.fn(() => {
      observedMargins.push({
        top: label.style.scrollMarginTop,
        bottom: label.style.scrollMarginBottom,
      });
    });
    label.scrollIntoView = scrollSpy;
    vi.spyOn(tabBar, 'getBoundingClientRect').mockReturnValue({
      x: 0,
      y: 488,
      top: 488,
      left: 0,
      right: 320,
      bottom: 568,
      width: 320,
      height: 80,
      toJSON: () => ({}),
    });
    // Card sits inside the 568 px viewport (bottom 530) but overlaps the 80 px tab bar (top 488).
    let labelRect = { top: 230, bottom: 530, height: 300 };
    let ctrlBottom = 264;
    vi.spyOn(label, 'getBoundingClientRect').mockImplementation(() => ({
      x: 41,
      y: labelRect.top,
      top: labelRect.top,
      left: 41,
      right: 279,
      bottom: labelRect.bottom,
      width: 238,
      height: labelRect.height,
      toJSON: () => ({}),
    }));
    vi.spyOn(ctrl, 'getBoundingClientRect').mockImplementation(() => ({
      x: 53,
      y: ctrlBottom - 20,
      top: ctrlBottom - 20,
      left: 53,
      right: 73,
      bottom: ctrlBottom,
      width: 20,
      height: 20,
      toJSON: () => ({}),
    }));
    const prevInnerH = window.innerHeight;
    Object.defineProperty(window, 'innerHeight', { configurable: true, value: 568 });
    try {
      // Pointer click (F3): does not trigger scrollIntoView or schedule a re-check frame.
      await user.click(label);
      expect(scrollSpy).not.toHaveBeenCalled();
      expect(rafQueue).toHaveLength(0);

      // Keyboard Tab focus (F1): scrolls once synchronously with 88px bottom margin (80 + 8).
      await user.click(screen.getByRole('button', { name: 'Before' }));
      await user.tab();
      expect(scrollSpy).toHaveBeenCalledTimes(1);
      expect(scrollSpy).toHaveBeenCalledWith({ block: 'nearest', inline: 'nearest' });
      expect(observedMargins).toEqual([{ top: '', bottom: '88px' }]);
      expect(label.style.scrollMarginBottom).toBe('');
      expect(rafQueue).toHaveLength(1);

      // Explicit rAF re-check (RR-2): if card stayed clipped, re-check runs; if clear, no-op.
      labelRect = { top: 180, bottom: 480, height: 300 };
      flushRaf();
      expect(scrollSpy).toHaveBeenCalledTimes(1);

      // Tall card > available height (RR-1): scrolls start with 8px top margin, re-check no-ops
      // once the card sits at top 8 with its control above the tab bar.
      await user.click(screen.getByRole('button', { name: 'Before' }));
      labelRect = { top: 480, bottom: 978, height: 498 };
      ctrlBottom = 517;
      await user.tab();
      expect(scrollSpy).toHaveBeenCalledTimes(2);
      expect(scrollSpy).toHaveBeenLastCalledWith({ block: 'start', inline: 'nearest' });
      expect(observedMargins[1]).toEqual({ top: '8px', bottom: '' });
      expect(label.style.scrollMarginTop).toBe('');

      // Re-check runs while still unmoved (simulating WebKit overriding scroll), then stops when clear.
      flushRaf();
      expect(scrollSpy).toHaveBeenCalledTimes(3);
    } finally {
      rafSpy.mockRestore();
      cafSpy.mockRestore();
      Object.defineProperty(window, 'innerHeight', { configurable: true, value: prevInnerH });
    }
  });
});

describe('SegmentedControl layout stability and wrapped-label measurement (R2-m1, R2-n1)', () => {
  it('keeps one ResizeObserver across row->stack->row and reacts via MutationObserver (R2-m1)', async () => {
    const originalRO = globalThis.ResizeObserver;
    let roInstances = 0;
    let roDisconnects = 0;
    const roCallbacks: (() => void)[] = [];

    class StubResizeObserver {
      private readonly cb: () => void;
      constructor(cb: ResizeObserverCallback) {
        roInstances += 1;
        this.cb = () => {
          cb([], this);
        };
        roCallbacks.push(this.cb);
      }
      observe() {}
      unobserve() {}
      disconnect() {
        roDisconnects += 1;
      }
    }

    globalThis.ResizeObserver = StubResizeObserver;
    const rafQueue: FrameRequestCallback[] = [];
    let nextRafId = 1;
    const rafSpy = vi.spyOn(window, 'requestAnimationFrame').mockImplementation((cb) => {
      rafQueue.push(cb);
      return nextRafId++;
    });
    const cafSpy = vi.spyOn(window, 'cancelAnimationFrame').mockImplementation(() => {
      rafQueue.length = 0;
    });
    const flushRaf = () => {
      act(() => {
        while (rafQueue.length > 0) {
          const cb = rafQueue.shift();
          cb?.(performance.now());
        }
      });
    };

    let containerWidth = 300;
    let itemWidth = 70;
    const prevFontSize = document.documentElement.style.fontSize;

    try {
      const { unmount } = render(
        <div data-testid="r2m1-wrap">
          <SegmentedControl
            aria-label="Theme mode"
            options={[
              { value: 'system', label: 'System' },
              { value: 'light', label: 'Light' },
              { value: 'dark', label: 'Dark' },
            ]}
            value="system"
            onChange={vi.fn()}
          />
        </div>,
      );

      const wrap = screen.getByTestId('r2m1-wrap');
      const group = screen.getByRole('radiogroup', { name: 'Theme mode' });
      const radios = screen.getAllByRole('radio');

      if (group.parentElement) {
        group.parentElement.style.display = 'contents';
      }
      Object.defineProperty(wrap, 'clientWidth', {
        configurable: true,
        get: () => containerWidth,
      });
      for (const btn of radios) {
        Object.defineProperty(btn, 'scrollWidth', {
          configurable: true,
          get: () => itemWidth,
        });
      }

      // Initial row -> stack -> row transitions through the single observer without disconnecting.
      act(() => {
        for (const cb of roCallbacks) cb();
      });
      flushRaf();
      expect(group).toHaveAttribute('data-layout', 'row');
      expect(roInstances).toBe(1);
      expect(roDisconnects).toBe(0);

      containerWidth = 160;
      act(() => {
        for (const cb of roCallbacks) cb();
      });
      flushRaf();
      expect(group).toHaveAttribute('data-layout', 'stack');
      expect(roInstances).toBe(1);
      expect(roDisconnects).toBe(0);

      containerWidth = 300;
      act(() => {
        for (const cb of roCallbacks) cb();
      });
      flushRaf();
      expect(group).toHaveAttribute('data-layout', 'row');
      expect(roInstances).toBe(1);
      expect(roDisconnects).toBe(0);
      expect(rafQueue).toHaveLength(0);

      // With all rAF rechecks drained, mutate only documentElement.style.fontSize (no resize):
      // MutationObserver microtask alone must drive the row -> stack switch (R-1).
      itemWidth = 140;
      await act(async () => {
        document.documentElement.style.fontSize = '200%';
        await Promise.resolve();
      });
      expect(group).toHaveAttribute('data-layout', 'stack');
      expect(roInstances).toBe(1);
      expect(roDisconnects).toBe(0);

      unmount();
      expect(roDisconnects).toBe(1);
    } finally {
      rafSpy.mockRestore();
      cafSpy.mockRestore();
      document.documentElement.style.fontSize = prevFontSize;
      globalThis.ResizeObserver = originalRO;
    }
  });

  it('adds collapsed space width for multi-line wrapped labels when measuring row fit (R2-n1)', () => {
    let containerWidth = 208;
    let mockRects = [
      { width: 50, height: 20, top: 0, left: 0, right: 50, bottom: 20, x: 0, y: 0 },
      { width: 40, height: 20, top: 20, left: 0, right: 40, bottom: 40, x: 0, y: 20 },
    ];
    const origCreateRange = document.createRange.bind(document);
    const createRangeSpy = vi.spyOn(document, 'createRange').mockImplementation(() => {
      const r = origCreateRange();
      r.getClientRects = () => mockRects as unknown as DOMRectList;
      return r;
    });

    try {
      render(
        <div data-testid="r2n1-wrap">
          <SegmentedControl
            aria-label="Quick add mode"
            options={[
              { value: 'quick', label: 'Quick Add' },
              { value: 'multi', label: 'Multi Add' },
            ]}
            value="quick"
            onChange={vi.fn()}
          />
        </div>,
      );

      const wrap = screen.getByTestId('r2n1-wrap');
      const group = screen.getByRole('radiogroup', { name: 'Quick add mode' });
      const radios = screen.getAllByRole('radio');

      if (group.parentElement) {
        group.parentElement.style.display = 'contents';
      }
      Object.defineProperty(wrap, 'clientWidth', {
        configurable: true,
        get: () => containerWidth,
      });
      for (const btn of radios) {
        btn.style.fontSize = '16px';
        btn.style.paddingLeft = '5px';
        btn.style.paddingRight = '5px';
      }

      // Two rects: raw sum (50 + 40 = 90) + 10 pad = 100 -> 2*100 + 4 = 204 <= 208 (would stay row).
      // With 1 collapsed space (ceil(16*0.3) = 5), item = 105 -> 2*105 + 4 = 214 > 208 -> stacks.
      fireEvent(window, new Event('resize'));
      expect(group).toHaveAttribute('data-layout', 'stack');

      containerWidth = 220;
      fireEvent(window, new Event('resize'));
      expect(group).toHaveAttribute('data-layout', 'row');

      // Three rects (R-4): same raw sum (30 + 30 + 30 = 90) + 10 pad, but (3 - 1) = 2 collapsed
      // spaces (+10 px) -> item = 110 -> 2*110 + 4 = 224 > 220 + 1 -> stacks (would stay row with 1x).
      mockRects = [
        { width: 30, height: 20, top: 0, left: 0, right: 30, bottom: 20, x: 0, y: 0 },
        { width: 30, height: 20, top: 20, left: 0, right: 30, bottom: 40, x: 0, y: 20 },
        { width: 30, height: 20, top: 40, left: 0, right: 30, bottom: 60, x: 0, y: 40 },
      ];
      fireEvent(window, new Event('resize'));
      expect(group).toHaveAttribute('data-layout', 'stack');

      containerWidth = 230;
      fireEvent(window, new Event('resize'));
      expect(group).toHaveAttribute('data-layout', 'row');
    } finally {
      createRangeSpy.mockRestore();
    }
  });

  it('SegmentedControlRow renders a one-child flex-col wrapper observed instead of an outer column', () => {
    const observed: Element[] = [];
    const originalRO = globalThis.ResizeObserver;
    class CaptureRO {
      constructor(cb: ResizeObserverCallback) {
        void cb;
      }
      observe(el: Element) {
        observed.push(el);
      }
      unobserve() {}
      disconnect() {}
    }
    globalThis.ResizeObserver = CaptureRO;

    try {
      render(
        <div data-testid="outer-column" className="flex flex-col gap-5">
          <SegmentedControlRow>
            <SegmentedControl
              aria-label="Days shown"
              options={[
                { value: '7', label: '7D' },
                { value: '30', label: '30D' },
              ]}
              value="30"
              onChange={vi.fn()}
            />
          </SegmentedControlRow>
          <div>Sibling content</div>
        </div>,
      );

      const outer = screen.getByTestId('outer-column');
      const group = screen.getByRole('radiogroup', { name: 'Days shown' });
      const row = group.parentElement?.parentElement;
      expect(row).not.toBeNull();
      expect(row?.tagName).toBe('DIV');
      expect(row?.className).toBe('flex flex-col');
      expect(row?.children).toHaveLength(1);
      expect(observed).toContain(row);
      expect(observed).not.toContain(outer);
    } finally {
      globalThis.ResizeObserver = originalRO;
    }
  });
});
