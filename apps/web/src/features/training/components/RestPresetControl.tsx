/**
 * Shared per-exercise rest-timer control (PRD TR-14, HV-2 deliverable 1).
 *
 * Used on `ExerciseSlotCard` (workout logger) and `RoutineEditorView` (routine editor).
 * - Trigger button (>= 44x44 px) shows `Rest 2:00` or `Rest off` with a timer icon and an
 *   accessible name that includes both the visible label and the exercise name (WCAG 2.5.3).
 * - Opens a React Aria `Menu` with Off (0), 1:00, 1:30, 2:00, 3:00, Custom… (NumberField
 *   0–3600 step 15 with Save / Cancel), and Use default (m:ss) (null).
 * - Current selection is marked via `selectionMode="single"` (`aria-checked="true"`) + check icon.
 */
import { useEffect, useRef, useState } from 'react';
import {
  Button as AriaButton,
  Dialog,
  Menu,
  MenuItem,
  MenuTrigger,
  Popover,
  type Key,
} from 'react-aria-components';
import { Check, ChevronDown, Timer } from 'lucide-react';
import { formatDuration } from '@/lib/format';
import { Button } from '@/ui/Button';
import { NumberField } from '@/ui/NumberField';
import { REST_CONTROL_COPY, REST_PRESET_SECONDS } from '../routines/copy';

export interface RestPresetControlProps {
  /** Explicit slot override in seconds (`0` = Off, `> 0` = seconds, `null` = use default). */
  readonly value: number | null;
  /** Resolved fallback rest in seconds (`exercisePrefs.restSec` else `settings.restDefaults[restClass]`). */
  readonly defaultRestSec: number;
  /** Exercise display name included in accessible names so multiple cards on screen stay distinct. */
  readonly exerciseName: string;
  /** Disables interaction (e.g. read-only record). */
  readonly isDisabled?: boolean;
  /** Controlled open state for the preset menu (e.g. opened from the card options menu). */
  readonly isOpen?: boolean;
  /** Controlled open change handler for the preset menu. */
  readonly onOpenChange?: (open: boolean) => void;
  /** Writes `0` (Off), positive integer seconds, or `null` (Use default). Returning `false` (or a promise resolving to `false`) keeps the custom dialog open. */
  readonly onChange: (nextRestSec: number | null) => unknown;
  /** Visual presentation: compact accent row for logger cards, bordered form field for routine editor. */
  readonly variant?: 'row' | 'field';
  /** Visible field label shown above the trigger in `'field'` variant. */
  readonly fieldLabel?: string;
  /** Optional short calm note displayed alongside the trigger in `'row'` variant (e.g. superset hint). */
  readonly note?: string;
  readonly className?: string;
}

const CUSTOM_MIN_SEC = 0;
const CUSTOM_MAX_SEC = 3600;
const CUSTOM_STEP_SEC = 15;

function clampCustomRest(raw: number): number {
  return Math.max(CUSTOM_MIN_SEC, Math.min(CUSTOM_MAX_SEC, Math.round(raw)));
}

function selectedMenuKey(value: number | null): string {
  if (value === null) return 'default';
  if (value === 0) return 'off';
  if ((REST_PRESET_SECONDS as readonly number[]).includes(value)) {
    return String(value);
  }
  return 'custom';
}

export function RestPresetControl({
  value,
  defaultRestSec,
  exerciseName,
  isDisabled = false,
  isOpen,
  onOpenChange,
  onChange,
  variant = 'row',
  fieldLabel,
  note,
  className = '',
}: RestPresetControlProps) {
  const triggerRef = useRef<HTMLButtonElement>(null);
  const [uncontrolledOpen, setUncontrolledOpen] = useState(false);
  const menuOpen = isOpen ?? uncontrolledOpen;
  const setMenuOpen = (next: boolean) => {
    if (isOpen === undefined) {
      setUncontrolledOpen(next);
    }
    onOpenChange?.(next);
  };

  const safeDefault =
    Number.isFinite(defaultRestSec) && defaultRestSec >= 0 ? Math.round(defaultRestSec) : 0;
  const effectiveSec =
    value !== null && Number.isFinite(value) && value >= 0 ? Math.round(value) : safeDefault;

  const [customOpen, setCustomOpen] = useState(false);
  const [customDraft, setCustomDraft] = useState<number>(effectiveSec);
  const [savingCustom, setSavingCustom] = useState(false);
  const wasCustomOpenRef = useRef(false);
  const wasMenuOpenRef = useRef(false);
  const menuClosedForCustomRef = useRef(false);

  // The menu can also be opened from outside (the exercise card's options menu), where React Aria would
  // restore focus to that options button. After any close except the one that opens the custom editor
  // (which hands focus to its own field), put focus back on this trigger.
  useEffect(() => {
    let frame = 0;
    if (wasMenuOpenRef.current && !menuOpen) {
      if (menuClosedForCustomRef.current) {
        menuClosedForCustomRef.current = false;
      } else {
        frame = window.requestAnimationFrame(() => {
          triggerRef.current?.focus();
        });
      }
    }
    wasMenuOpenRef.current = menuOpen;
    // A reopen (or unmount) before the frame fires must not have focus pulled back to the trigger.
    return () => {
      if (frame !== 0) window.cancelAnimationFrame(frame);
    };
  }, [menuOpen]);

  // Return keyboard focus to the trigger when the custom popover closes (Save, Cancel, Escape, or outside click).
  useEffect(() => {
    if (wasCustomOpenRef.current && !customOpen) {
      window.requestAnimationFrame(() => {
        triggerRef.current?.focus();
      });
    }
    wasCustomOpenRef.current = customOpen;
  }, [customOpen]);

  // The `field` variant already sits under a visible "Rest timer" label, so it drops the repeated "Rest".
  const triggerText =
    variant === 'field'
      ? effectiveSec === 0
        ? REST_CONTROL_COPY.optionOff
        : formatDuration(effectiveSec, 'countdown')
      : effectiveSec === 0
        ? REST_CONTROL_COPY.triggerOff
        : REST_CONTROL_COPY.triggerDuration(formatDuration(effectiveSec, 'countdown'));
  const triggerAriaLabel =
    effectiveSec === 0
      ? REST_CONTROL_COPY.triggerOffAria(exerciseName)
      : REST_CONTROL_COPY.triggerDurationAria(
          formatDuration(effectiveSec, 'countdown'),
          exerciseName,
        );

  const defaultLabel =
    safeDefault === 0
      ? REST_CONTROL_COPY.defaultOffValue
      : formatDuration(safeDefault, 'countdown');

  const activeKey = selectedMenuKey(value);
  const selectedKeys = new Set<Key>([activeKey]);

  const menuItems: readonly { readonly id: string; readonly label: string }[] = [
    { id: 'off', label: REST_CONTROL_COPY.optionOff },
    ...REST_PRESET_SECONDS.map((sec) => ({
      id: String(sec),
      label: formatDuration(sec, 'countdown'),
    })),
    { id: 'custom', label: REST_CONTROL_COPY.optionCustom },
    { id: 'default', label: REST_CONTROL_COPY.optionUseDefault(defaultLabel) },
  ];

  const handleMenuAction = (key: Key) => {
    const id = String(key);
    if (id === 'custom') {
      setCustomDraft(effectiveSec);
      menuClosedForCustomRef.current = true;
      setMenuOpen(false);
      // Defer opening the custom popover until after the menu finishes unmounting so focus lands cleanly in the field.
      window.setTimeout(() => {
        setCustomOpen(true);
      }, 0);
      return;
    }
    if (id === 'off') {
      void onChange(0);
      return;
    }
    if (id === 'default') {
      void onChange(null);
      return;
    }
    const parsed = Number(id);
    if (Number.isFinite(parsed) && parsed > 0) {
      void onChange(parsed);
    }
  };

  const handleSaveCustom = async () => {
    if (savingCustom || !Number.isFinite(customDraft)) return;
    const clamped = clampCustomRest(customDraft);
    setSavingCustom(true);
    try {
      const res = await onChange(clamped);
      if (res !== false) {
        setCustomOpen(false);
      }
    } finally {
      setSavingCustom(false);
    }
  };

  const customPreview = Number.isFinite(customDraft)
    ? clampCustomRest(customDraft) === 0
      ? REST_CONTROL_COPY.customOffHint
      : formatDuration(clampCustomRest(customDraft), 'countdown')
    : undefined;

  const triggerButtonClasses =
    variant === 'field'
      ? 'inline-flex min-h-[44px] min-w-[44px] w-full items-center justify-between gap-2 rounded-[var(--radius-md)] border border-line-control bg-surface-interactive px-3 text-left text-[length:var(--text-sm)] font-medium text-fg tabular-nums transition-colors duration-[var(--duration-instant)] hover:bg-surface-interactive-hover data-[pressed]:bg-surface-interactive-pressed data-[disabled]:border-line-subtle data-[disabled]:bg-surface-sunken data-[disabled]:text-fg-disabled data-[disabled]:cursor-not-allowed cursor-pointer'
      : 'inline-flex min-h-[44px] min-w-[44px] items-center gap-1.5 rounded-[var(--radius-md)] px-2 text-left text-[length:var(--text-sm)] font-medium text-accent-text tabular-nums transition-colors duration-[var(--duration-instant)] hover:bg-surface-interactive data-[pressed]:bg-surface-interactive-pressed data-[disabled]:text-fg-disabled data-[disabled]:cursor-not-allowed cursor-pointer';

  const triggerElement = (
    <MenuTrigger isOpen={menuOpen} onOpenChange={setMenuOpen}>
      <AriaButton
        ref={triggerRef}
        data-ui="control"
        isDisabled={isDisabled}
        aria-label={triggerAriaLabel}
        className={triggerButtonClasses}
      >
        <span className="inline-flex min-w-0 items-center gap-1.5">
          <Timer
            className={`h-4 w-4 shrink-0 ${variant === 'field' ? 'text-accent-text' : ''}`.trim()}
            aria-hidden="true"
          />
          <span className="truncate">{triggerText}</span>
        </span>
        {variant === 'field' ? (
          <ChevronDown className="h-4 w-4 shrink-0 text-fg-muted" aria-hidden="true" />
        ) : null}
      </AriaButton>
      <Popover
        placement="bottom start"
        offset={6}
        className="z-[var(--z-sheet)] min-w-[210px] max-w-[calc(100vw-2rem)] rounded-[var(--radius-md)] border border-line bg-surface-overlay p-1 shadow-[var(--shadow-lg)] outline-none"
      >
        <Menu
          selectionMode="single"
          selectedKeys={selectedKeys}
          onAction={handleMenuAction}
          className="outline-none"
        >
          {menuItems.map((item) => {
            const isSelected = item.id === activeKey;
            return (
              <MenuItem
                key={item.id}
                id={item.id}
                textValue={item.label}
                className="flex min-h-[44px] items-center justify-between gap-3 rounded-[var(--radius-sm)] px-3 py-2 text-[length:var(--text-base)] text-fg tabular-nums outline-none cursor-pointer data-[focused]:bg-surface-interactive data-[selected]:bg-surface-selected data-[selected]:font-semibold data-[selected]:text-accent-text"
              >
                <span>{item.label}</span>
                {isSelected ? (
                  <Check className="h-4 w-4 shrink-0 text-accent-text" aria-hidden="true" />
                ) : null}
              </MenuItem>
            );
          })}
        </Menu>
      </Popover>
    </MenuTrigger>
  );

  const customPopover = (
    <Popover
      isOpen={customOpen}
      onOpenChange={setCustomOpen}
      triggerRef={triggerRef}
      placement="bottom start"
      offset={6}
      className="z-[var(--z-sheet)] w-[280px] max-w-[calc(100vw-2rem)] rounded-[var(--radius-lg)] border border-line bg-surface-overlay p-3 shadow-[var(--shadow-lg)] outline-none"
    >
      <Dialog
        aria-label={REST_CONTROL_COPY.customDialogAria(exerciseName)}
        className="flex flex-col gap-3 outline-none"
      >
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            void handleSaveCustom();
          }}
        >
          <NumberField
            label={REST_CONTROL_COPY.customFieldLabel}
            value={customDraft}
            onChange={setCustomDraft}
            minValue={CUSTOM_MIN_SEC}
            maxValue={CUSTOM_MAX_SEC}
            step={CUSTOM_STEP_SEC}
            unit="s"
            formatOptions={{ useGrouping: false }}
            autoFocus
            {...(customPreview ? { description: customPreview } : {})}
          />
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="submit"
              variant="primary"
              size="sm"
              isDisabled={savingCustom || !Number.isFinite(customDraft)}
            >
              {REST_CONTROL_COPY.customSave}
            </Button>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onPress={() => {
                setCustomOpen(false);
              }}
            >
              {REST_CONTROL_COPY.customCancel}
            </Button>
          </div>
        </form>
      </Dialog>
    </Popover>
  );

  if (variant === 'field') {
    return (
      <div className={`flex flex-col gap-1.5 ${className}`.trim()}>
        {fieldLabel ? (
          <span className="text-[length:var(--text-sm)] font-medium text-fg">{fieldLabel}</span>
        ) : null}
        {triggerElement}
        {customPopover}
      </div>
    );
  }

  return (
    <div className={`flex items-center gap-2 ${className}`.trim()}>
      {triggerElement}
      {note ? (
        <span className="truncate text-[length:var(--text-xs)] text-fg-muted">{note}</span>
      ) : null}
      {customPopover}
    </div>
  );
}
