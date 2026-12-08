/**
 * Lightweight 1–5 Readiness check-in sheet at workout start (PRD TR-10; `screens/train.md`).
 *
 * - Shown only when `settings.training.readinessPrompt === true`.
 * - Single tap on any rating (`1 Very low` … `5 Great`) or `Skip` immediately starts the workout
 *   and stores `workouts.readiness` (`1..5 | null`), keeping Today → Logger within 2 taps.
 * - Pressing `Escape` or closing the sheet cancels the start without creating a workout and
 *   restores focus to the opener button.
 */
import { useState } from 'react';
import {
  ToggleButton as AriaToggleButton,
  ToggleButtonGroup,
  type Key,
} from 'react-aria-components';
import { Button } from '@/ui/Button';
import { Sheet } from '@/ui/Dialog';
import { READINESS_COPY, READINESS_LEVELS, type ReadinessScore } from './copy';

export interface ReadinessPromptSheetProps {
  readonly isOpen: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
  /** Optional routine or workout label shown in the sheet subtitle. */
  readonly workoutLabel?: string | null;
  readonly opener?: HTMLElement | null;
  readonly isBusy?: boolean;
  /** Called immediately when the user picks `1..5` or taps `Skip` (`null`). */
  readonly onSelect: (readiness: ReadinessScore | null) => void | Promise<void>;
}

function parseReadinessKey(key: Key | undefined): ReadinessScore | null {
  if (key === '1' || key === 1) return 1;
  if (key === '2' || key === 2) return 2;
  if (key === '3' || key === 3) return 3;
  if (key === '4' || key === 4) return 4;
  if (key === '5' || key === 5) return 5;
  return null;
}

export function ReadinessPromptSheet({
  isOpen,
  onOpenChange,
  workoutLabel,
  opener = null,
  isBusy = false,
  onSelect,
}: ReadinessPromptSheetProps) {
  const [selectedKey, setSelectedKey] = useState<string | null>(null);

  const handleOpenChange = (open: boolean) => {
    if (!open) {
      setSelectedKey(null);
    }
    onOpenChange(open);
  };

  const handleSelectionChange = (keys: Set<Key>) => {
    if (isBusy) return;
    const first = keys.values().next().value;
    const parsed = parseReadinessKey(first);
    if (parsed !== null) {
      setSelectedKey(String(parsed));
      void onSelect(parsed);
    }
  };

  const description = workoutLabel
    ? `${workoutLabel} · ${READINESS_COPY.sheetDescription}`
    : READINESS_COPY.sheetDescription;

  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={handleOpenChange}
      title={READINESS_COPY.sheetTitle}
      description={description}
      opener={opener}
      footer={
        <div className="flex w-full items-center justify-end">
          <Button
            variant="secondary"
            isDisabled={isBusy}
            onPress={() => {
              if (isBusy) return;
              void onSelect(null);
            }}
          >
            {READINESS_COPY.skip}
          </Button>
        </div>
      }
    >
      <ToggleButtonGroup
        aria-label={READINESS_COPY.groupLabel}
        selectionMode="single"
        isDisabled={isBusy}
        selectedKeys={selectedKey ? new Set([selectedKey]) : new Set()}
        onSelectionChange={handleSelectionChange}
        className="flex flex-wrap gap-2"
      >
        {READINESS_LEVELS.map((level) => (
          <AriaToggleButton
            key={level.value}
            id={String(level.value)}
            data-ui="control"
            className="flex min-h-[56px] min-w-[60px] flex-1 basis-[calc(20%-0.4rem)] flex-col items-center justify-center gap-0.5 rounded-[var(--radius-md)] border border-line-control bg-surface-interactive px-2 py-2 text-center text-fg transition-colors duration-[var(--duration-fast)] cursor-pointer select-none hover:bg-surface-interactive-hover data-[selected]:border-accent data-[selected]:bg-accent-soft data-[selected]:text-accent-text data-[disabled]:cursor-not-allowed data-[disabled]:opacity-50"
          >
            <span className="text-[length:var(--text-lg)] leading-tight font-bold">
              {level.value}
            </span>
            <span className="text-[length:var(--text-xs)] leading-tight font-medium text-fg-muted">
              {level.label}
            </span>
          </AriaToggleButton>
        ))}
      </ToggleButtonGroup>
    </Sheet>
  );
}
