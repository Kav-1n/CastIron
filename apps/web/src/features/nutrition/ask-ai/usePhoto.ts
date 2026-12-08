/**
 * The picked photo and its one object URL (`docs/task-specs/B5c.md` decision 3). Lives in React state only: a new
 * pick, `remove` and unmount each drop the previous photo and revoke its URL, and a `preparePhoto` that settles after
 * that is ignored.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { announceAssertive, announcePolite } from '@/ui/Toast';
import { PHOTO_CANT_OPEN, PHOTO_PREPARING, PHOTO_READY, PHOTO_REMOVED } from './copy';
import { preparePhoto, type PreparedPhoto } from './photo';

export type PhotoState =
  | { readonly status: 'empty' }
  | { readonly status: 'preparing' }
  | {
      readonly status: 'ready';
      readonly photo: File;
      readonly url: string;
      readonly width: number;
      readonly height: number;
    }
  | { readonly status: 'error' };

export interface PhotoController {
  readonly state: PhotoState;
  /** Prepares `file`; the previous photo is dropped at once. */
  readonly pick: (file: File) => void;
  readonly remove: () => void;
}

export function usePhoto(
  prepare: (file: Blob) => Promise<PreparedPhoto> = preparePhoto,
): PhotoController {
  const [state, setState] = useState<PhotoState>({ status: 'empty' });
  const generation = useRef(0);
  const urlRef = useRef<string | null>(null);

  const drop = useCallback((): void => {
    generation.current += 1;
    if (urlRef.current !== null) {
      URL.revokeObjectURL(urlRef.current);
      urlRef.current = null;
    }
  }, []);

  useEffect(() => drop, [drop]);

  const pick = useCallback(
    (file: File): void => {
      drop();
      const mine = generation.current;
      setState({ status: 'preparing' });
      announcePolite(PHOTO_PREPARING);
      const failed: PreparedPhoto = { ok: false };
      void prepare(file)
        .catch(() => failed)
        .then((result) => {
          if (mine !== generation.current) return;
          if (!result.ok) {
            setState({ status: 'error' });
            announceAssertive(PHOTO_CANT_OPEN);
            return;
          }
          const url = URL.createObjectURL(result.photo);
          urlRef.current = url;
          setState({
            status: 'ready',
            photo: result.photo,
            url,
            width: result.width,
            height: result.height,
          });
          announcePolite(PHOTO_READY);
        });
    },
    [drop, prepare],
  );

  const remove = useCallback((): void => {
    drop();
    setState({ status: 'empty' });
    announcePolite(PHOTO_REMOVED);
  }, [drop]);

  return { state, pick, remove };
}
