import { useEffect, useRef, type SyntheticEvent } from 'react';
import type { VolumeUnit } from '@castiron/core/schema';
import { formatVolume } from '@/lib/format';
import { Button } from '@/ui/Button';
import { ModalDialog } from '@/ui/Dialog';
import { TextField } from '@/ui/TextField';

export interface WaterCustomDialogProps {
  readonly isOpen: boolean;
  readonly onOpenChange: (open: boolean) => void;
  readonly opener: HTMLElement | null;
  readonly display: VolumeUnit;
  readonly unitLabel: string;
  readonly maxMl: number;
  readonly text: string;
  readonly onTextChange: (value: string) => void;
  readonly showError: boolean;
  readonly isValid: boolean;
  readonly onSubmit: (event?: SyntheticEvent) => Promise<void>;
  readonly onReady?: () => void;
}

/** Custom water amount modal loaded lazily only when the user opens "Custom amount" (K100). */
export default function WaterCustomDialog({
  isOpen,
  onOpenChange,
  opener,
  display,
  unitLabel,
  maxMl,
  text,
  onTextChange,
  showError,
  isValid,
  onSubmit,
  onReady,
}: WaterCustomDialogProps) {
  const readyCalledRef = useRef(false);
  useEffect(() => {
    if (readyCalledRef.current) return;
    readyCalledRef.current = true;
    onReady?.();
  }, [onReady]);

  return (
    <ModalDialog
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title="Add water"
      opener={opener}
      footer={
        <>
          <Button
            variant="ghost"
            onPress={() => {
              onOpenChange(false);
            }}
          >
            Cancel
          </Button>
          <Button
            variant="primary"
            onPress={() => {
              void onSubmit();
            }}
          >
            Add water
          </Button>
        </>
      }
    >
      <form
        onSubmit={(event) => {
          void onSubmit(event);
        }}
      >
        <TextField
          label={`Amount (${unitLabel})`}
          inputMode="decimal"
          autoFocus
          value={text}
          onChange={onTextChange}
          isInvalid={showError && !isValid}
          {...(showError && !isValid
            ? {
                errorMessage: `Enter an amount greater than 0 and up to ${formatVolume(maxMl, display)}.`,
              }
            : {})}
        />
      </form>
    </ModalDialog>
  );
}
