import { useMemo } from 'react';
import { Trash2 } from 'lucide-react';
import type { PhotoRow } from '@/db';
import { Button } from '@/ui/Button';
import { ModalDialog } from '@/ui/Dialog';
import { openerOf } from '../chrome';
import { longDate, photoLabel, POSE_LABELS } from '../text';
import { useBlobUrls } from './store';

export interface PhotoViewerProps {
  readonly photo: PhotoRow;
  readonly locale?: string;
  readonly onClose: () => void;
  readonly onDelete: (photo: PhotoRow, opener: HTMLElement | null) => void;
  /** The thumbnail that opened the viewer; closing returns focus to it. */
  readonly opener?: HTMLElement | null;
}

/** One photo at full (stored) size with its date and pose, and a Delete action that asks first. */
export function PhotoViewer({ photo, locale, onClose, onDelete, opener }: PhotoViewerProps) {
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
      {...(opener !== undefined ? { opener } : {})}
      description={longDate(photo.day, locale)}
      footer={
        <Button
          variant="danger"
          leadingIcon={<Trash2 className="h-4 w-4" aria-hidden="true" />}
          onPress={(event) => {
            onDelete(photo, openerOf(event.target));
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
