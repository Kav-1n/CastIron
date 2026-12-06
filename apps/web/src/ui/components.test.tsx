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

    await user.click(screen.getByRole('button', { name: 'Sync status: Synced' }));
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
});
