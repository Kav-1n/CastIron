/**
 * Step 1: choose the meal photo (`content.md` §5.4). The picker is React Aria's `FileTrigger` over a real button:
 * `accept="image/*"` and no `capture`, so iOS offers Photo Library, Take Photo and Choose File.
 */
import { useRef } from 'react';
import { FileTrigger } from 'react-aria-components/FileTrigger';
import { Button } from '@/ui/Button';
import {
  DESCRIBE_INSTEAD,
  PHOTO_ALT,
  PHOTO_CANT_OPEN,
  PHOTO_CHANGE,
  PHOTO_CHOOSE,
  PHOTO_CHOOSE_ANOTHER,
  PHOTO_HEADING,
  PHOTO_PREPARING,
  PHOTO_READY,
  PHOTO_REMOVE,
} from './copy';
import type { PhotoController } from './usePhoto';
import { StepSection } from './StepSection';

export interface PhotoStepProps {
  readonly photo: PhotoController;
  readonly total: number;
  readonly isPrimary?: boolean;
  readonly onDescribe: () => void;
}

export function PhotoStep({ photo, total, isPrimary, onDescribe }: PhotoStepProps) {
  const host = useRef<HTMLDivElement | null>(null);
  const { state } = photo;
  const label =
    state.status === 'preparing'
      ? PHOTO_PREPARING
      : state.status === 'ready'
        ? PHOTO_CHANGE
        : state.status === 'error'
          ? PHOTO_CHOOSE_ANOTHER
          : PHOTO_CHOOSE;

  return (
    <StepSection index={1} total={total} title={PHOTO_HEADING}>
      <div ref={host} className="flex min-w-0 items-start gap-3">
        {state.status === 'ready' ? (
          <img
            src={state.url}
            alt={PHOTO_ALT}
            width={72}
            height={72}
            className="size-[72px] shrink-0 rounded-[var(--radius-md)] border border-line-subtle object-cover"
          />
        ) : null}
        <div className="flex min-w-0 flex-1 flex-col gap-2">
          {state.status === 'ready' ? (
            <p className="m-0 text-[length:var(--text-sm)] text-fg-muted">{PHOTO_READY}</p>
          ) : null}
          <div className="flex flex-wrap items-center gap-2">
            <FileTrigger
              acceptedFileTypes={['image/*']}
              onSelect={(files) => {
                const file = files?.[0];
                if (file) photo.pick(file);
              }}
            >
              <Button
                variant={(isPrimary ?? state.status !== 'ready') ? 'primary' : 'secondary'}
                isPending={state.status === 'preparing'}
              >
                {label}
              </Button>
            </FileTrigger>
            {state.status === 'ready' ? (
              <Button
                variant="ghost"
                onPress={() => {
                  // The photo button stays mounted, so it can take focus before the Remove button goes away.
                  host.current?.querySelector('button')?.focus();
                  photo.remove();
                }}
              >
                {PHOTO_REMOVE}
              </Button>
            ) : null}
          </div>
          {state.status === 'error' ? (
            <div className="flex flex-col items-start gap-1">
              <p className="m-0 text-[length:var(--text-sm)] text-danger-text">{PHOTO_CANT_OPEN}</p>
              <Button variant="ghost" size="sm" onPress={onDescribe}>
                {DESCRIBE_INSTEAD}
              </Button>
            </div>
          ) : null}
        </div>
      </div>
    </StepSection>
  );
}
