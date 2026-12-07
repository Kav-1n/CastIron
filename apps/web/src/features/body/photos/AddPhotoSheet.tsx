import { useId, useState, type ChangeEvent } from 'react';
import { PHOTO_POSES, type PhotoPose } from '@/db';
import { isDay, todayDay } from '@/lib/dates';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { Sheet } from '@/ui/Dialog';
import { Select } from '@/ui/Select';
import { TextField } from '@/ui/TextField';
import { pushToast } from '@/ui/Toast';
import { RouterLink, TEXT_LINK_CLASS } from '../chrome';
import { COPY, POSE_LABELS } from '../text';
import { addPhoto } from './store';

export interface AddPhotoSheetProps {
  readonly isOpen: boolean;
  readonly onOpenChange: (isOpen: boolean) => void;
  readonly defaultPose: PhotoPose;
  readonly opener?: HTMLElement | null;
}

type Failure = 'unreadable' | 'storage' | 'failed' | null;

/**
 * Add a photo: choose the pose and day, then pick the file. There is no `capture` attribute on the input, so iOS
 * offers the Photo Library as well as the camera. Choosing a file saves it straight away.
 */
export function AddPhotoSheet({ isOpen, onOpenChange, defaultPose, opener }: AddPhotoSheetProps) {
  const [pose, setPose] = useState<PhotoPose>(defaultPose);
  const [day, setDay] = useState(() => todayDay());
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<Failure>(null);
  const [dayError, setDayError] = useState<string | null>(null);
  const inputId = useId();

  async function onFile(event: ChangeEvent<HTMLInputElement>) {
    const input = event.target;
    const file = input.files?.[0];
    // Clear the input so choosing the same file again after a failure fires another change.
    input.value = '';
    if (!file || busy) return;
    if (!isDay(day)) {
      setDayError('Choose a date for this photo.');
      return;
    }
    if (day > todayDay()) {
      setDayError('Pick today or an earlier day.');
      return;
    }
    setDayError(null);
    setBusy(true);
    setFailure(null);
    const result = await addPhoto(file, pose, day);
    setBusy(false);
    if (result.ok) {
      pushToast({ message: 'Photo saved', variant: 'success' });
      onOpenChange(false);
    } else {
      setFailure(result.reason);
    }
  }

  return (
    <Sheet
      isOpen={isOpen}
      onOpenChange={onOpenChange}
      title="Add photo"
      description="Photos are shrunk on this device and stay here."
      {...(opener !== undefined ? { opener } : {})}
      footer={
        <Button
          variant="ghost"
          onPress={() => {
            onOpenChange(false);
          }}
          isDisabled={busy}
        >
          Cancel
        </Button>
      }
    >
      <div className="flex flex-col gap-4">
        <Select
          label="Pose"
          options={PHOTO_POSES.map((p) => ({ id: p, label: POSE_LABELS[p] }))}
          selectedKey={pose}
          onSelectionChange={setPose}
        />
        <TextField
          label="Date"
          type="date"
          value={day}
          onChange={(next) => {
            setDay(next);
            setDayError(null);
          }}
          {...(dayError ? { errorMessage: dayError } : {})}
        />
        <div className="flex flex-col gap-1.5">
          <label htmlFor={inputId} className="text-[length:var(--text-sm)] font-medium text-fg">
            Photo
          </label>
          <input
            id={inputId}
            type="file"
            accept="image/*"
            disabled={busy}
            onChange={(e) => void onFile(e)}
            className="min-h-[44px] w-full cursor-pointer rounded-[var(--radius-md)] border border-line-control bg-surface-raised text-[length:var(--text-base)] text-fg file:mr-3 file:min-h-[44px] file:cursor-pointer file:border-0 file:bg-accent file:px-4 file:font-medium file:text-fg-on-accent"
          />
        </div>
        {busy ? (
          <p role="status" className="m-0 text-[length:var(--text-sm)] text-fg-muted">
            Saving photo…
          </p>
        ) : null}
        {failure === 'unreadable' ? <Banner variant="danger">{COPY.photoUnreadable}</Banner> : null}
        {failure === 'storage' ? (
          <Banner variant="danger">
            {COPY.storageFull}{' '}
            <RouterLink to="/settings/storage" className={TEXT_LINK_CLASS}>
              Open Storage settings
            </RouterLink>
          </Banner>
        ) : null}
        {failure === 'failed' ? (
          <Banner variant="danger">
            Couldn&apos;t save this photo. Nothing was changed — try again.
          </Banner>
        ) : null}
      </div>
    </Sheet>
  );
}
