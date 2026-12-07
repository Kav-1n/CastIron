import { useMemo } from 'react';
import { Trash2 } from 'lucide-react';
import type { PhotoRow } from '@/db';
import { Button, ModalDialog } from '@/ui';
import { longDate, photoLabel, POSE_LABELS } from '../text';
import { useBlobUrls } from './store';

export interface PhotoViewerProps {
  readonly photo: PhotoRow;
  readonly locale?: string;
  readonly onClose: () => void;
  readonly onDelete: (photo: PhotoRow, opener: HTMLElement | null) => void;
}

/** One photo at full (stored) size with its date and pose, and a Delete action that asks first. */
export function PhotoViewer({ photo, locale, onClose, onDelete }: PhotoViewerProps) {
  const items = useMemo(() => [{ id: photo.id, blob: photo.blob }], [photo]);
  const urls = useBlobUrls(items);
  const url = urls.get(photo.id);
  const title = `${POSE_LABELS[photo.pose]} photo`;
  return (
    <ModalDialog
      isOpen
      onOpenChange={(open) => {
        if (!open) onClose();
      }}
      title={title}
      description={longDate(photo.day, locale)}
      footer={
        <Button
          variant="danger"
          leadingIcon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
          onPress={(event) => {
            onDelete(photo, event.target instanceof HTMLElement ? event.target : null);
          }}
        >
          Delete photo
        </Button>
      }
    >
      <div className="flex items-center justify-center">
        {url ? (
          <img
            src={url}
            alt={photoLabel(photo.day, photo.pose, locale)}
            width={photo.width}
            height={photo.height}
            className="max-h-[60dvh] w-auto max-w-full rounded-[var(--radius-md)] object-contain"
          />
        ) : null}
      </div>
    </ModalDialog>
  );
}
