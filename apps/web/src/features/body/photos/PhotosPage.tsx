import { useMemo, useState } from 'react';
import { useNavigate, useSearch } from '@tanstack/react-router';
import { ArrowLeft, Columns2, Plus } from 'lucide-react';
import { useSettings, usePhotos, type PhotoPose, type PhotoRow } from '@/db';
import { Banner } from '@/ui/Banner';
import { Button } from '@/ui/Button';
import { AlertDialog } from '@/ui/Dialog';
import { EmptyState, LoadingSkeleton } from '@/ui/Feedback';
import { SegmentedControl } from '@/ui/RadioGroup';
import { BodyErrorBoundary, LINK_BUTTON_CLASS, RouterLink, openerOf } from '../chrome';
import { useWeightTrendState } from '../data';
import { deviceLocale } from '../locale';
import { photosHref, validatePhotosSearch, type PhotoPoseParam } from '../search';
import { COPY, POSE_LABELS, longDate, photoLabel } from '../text';
import { AddPhotoSheet } from './AddPhotoSheet';
import { ComparePanel } from './ComparePanel';
import { PhotoViewer } from './PhotoViewer';
import { removePhoto, useBlobUrls } from './store';

type PoseFilter = 'all' | PhotoPose;

const FILTER_OPTIONS: ReadonlyArray<{ readonly value: PoseFilter; readonly label: string }> = [
  { value: 'all', label: 'All' },
  { value: 'front', label: POSE_LABELS.front },
  { value: 'side', label: POSE_LABELS.side },
  { value: 'back', label: POSE_LABELS.back },
  { value: 'other', label: POSE_LABELS.other },
];

/** `/body/photos`: private progress photos with a grid, a viewer and compare (BD-3). */
export function PhotosPage() {
  return (
    <BodyErrorBoundary area="Photos">
      <PhotosContent />
    </BodyErrorBoundary>
  );
}

function PhotosContent() {
  const settings = useSettings();
  const numbersLight = settings.wellbeing.numbersLight;
  const locale = useMemo(() => deviceLocale(), []);
  const photos = usePhotos();
  const { trend } = useWeightTrendState();
  // The pose filter and whether Compare is open live in the URL, so a reload or Back keeps them. Changes replace the
  // history entry: filtering is not a place to go Back to.
  const search: Record<string, unknown> = useSearch({ strict: false });
  const navigate = useNavigate();
  const { pose, compare } = validatePhotosSearch(search);
  const filter: PoseFilter = pose ?? 'all';
  const comparing = compare === true;
  const setFilter = (next: PoseFilter) => {
    const nextPose: PhotoPoseParam | undefined = next === 'all' ? undefined : next;
    void navigate({
      href: photosHref({ ...(nextPose ? { pose: nextPose } : {}), compare: comparing }),
      replace: true,
    });
  };
  const setComparing = (next: boolean) => {
    void navigate({
      href: photosHref({ ...(pose ? { pose } : {}), compare: next }),
      replace: true,
    });
  };
  const [adding, setAdding] = useState<{ readonly opener: HTMLElement | null } | null>(null);
  const [viewingState, setViewingState] = useState<{
    readonly id: string;
    readonly opener: HTMLElement | null;
  } | null>(null);
  const viewingId = viewingState?.id ?? null;
  const [deleting, setDeleting] = useState<{
    readonly photo: PhotoRow;
    readonly opener: HTMLElement | null;
  } | null>(null);

  const visible = useMemo(
    () => (photos ?? []).filter((photo) => filter === 'all' || photo.pose === filter),
    [photos, filter],
  );
  const thumbItems = useMemo(
    () => visible.map((photo) => ({ id: photo.id, blob: photo.thumb })),
    [visible],
  );
  const thumbUrls = useBlobUrls(thumbItems);

  const viewing = viewingId ? (photos ?? []).find((photo) => photo.id === viewingId) : undefined;
  const canCompare = visible.length >= 2;
  const showCompare = comparing && canCompare;
  const defaultPose: PhotoPose = filter === 'all' ? 'front' : filter;

  const grid =
    photos === undefined ? (
      <LoadingSkeleton label="Loading your photos" lines={4} />
    ) : photos.length === 0 ? (
      <EmptyState
        title="No progress photos yet"
        description="Add a photo to start a private before-and-after. Photos are shrunk on this device and never leave it."
        action={
          <Button
            variant="primary"
            onPress={(event) => {
              setAdding({ opener: openerOf(event.target) });
            }}
          >
            Add your first photo
          </Button>
        }
      />
    ) : visible.length === 0 ? (
      <EmptyState
        title={`No ${POSE_LABELS[filter === 'all' ? 'other' : filter].toLowerCase()} photos`}
        description="Choose another pose, or add a photo for this one."
      />
    ) : (
      <ul
        className="m-0 grid list-none grid-cols-3 gap-2 p-0 lg:grid-cols-5 lg:gap-3"
        data-testid="photo-grid"
      >
        {visible.map((photo) => {
          const url = thumbUrls.get(photo.id);
          return (
            <li key={photo.id} className="min-w-0">
              <button
                type="button"
                aria-label={photoLabel(photo.day, photo.pose, locale)}
                onClick={(event) => {
                  setViewingState({ id: photo.id, opener: openerOf(event.currentTarget) });
                }}
                className="group flex w-full min-w-0 flex-col gap-1 rounded-[var(--radius-md)] border-0 bg-transparent p-0 text-left outline-none focus-visible:ring-2 focus-visible:ring-focus"
              >
                <span className="block aspect-[3/4] w-full overflow-hidden rounded-[var(--radius-md)] border border-line-subtle bg-surface-raised">
                  {url ? (
                    <img src={url} alt="" loading="lazy" className="h-full w-full object-cover" />
                  ) : null}
                </span>
                <span className="text-[length:var(--text-xs)] leading-snug text-fg-muted">
                  <span className="block truncate">{`${POSE_LABELS[photo.pose]} photo,`}</span>{' '}
                  <span className="block truncate">{longDate(photo.day, locale)}</span>
                </span>
              </button>
            </li>
          );
        })}
      </ul>
    );

  return (
    <div className="flex flex-col" data-testid="photos-page">
      <header className="sticky top-0 z-[var(--z-sticky)] flex flex-wrap items-center justify-between gap-3 border-b border-line-subtle bg-surface px-4 pt-[calc(var(--space-3)+var(--safe-top))] pb-3 lg:px-6 lg:pt-5 lg:pb-4">
        <div className="flex min-w-0 items-center gap-3">
          <RouterLink to="/body" className={LINK_BUTTON_CLASS}>
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            Body
          </RouterLink>
          <h1 className="m-0 min-w-0 truncate text-[length:var(--text-xl)] font-semibold tracking-tight text-fg lg:text-[length:var(--text-2xl)] lg:font-bold">
            Progress photos
          </h1>
        </div>
        <div className="flex shrink-0 items-center gap-2">
          <Button
            variant={showCompare ? 'soft' : 'secondary'}
            isDisabled={!canCompare}
            aria-pressed={showCompare}
            leadingIcon={<Columns2 className="h-4 w-4" aria-hidden="true" />}
            onPress={() => {
              setComparing(!showCompare);
            }}
          >
            Compare
          </Button>
          <Button
            variant="primary"
            leadingIcon={<Plus className="h-4 w-4" aria-hidden="true" />}
            onPress={(event) => {
              setAdding({ opener: openerOf(event.target) });
            }}
          >
            Add photo
          </Button>
        </div>
      </header>
      <div className="flex flex-col gap-4 p-4 lg:p-6">
        <Banner variant="info">{COPY.photosPrivacy}</Banner>
        <SegmentedControl
          aria-label="Pose"
          options={FILTER_OPTIONS}
          value={filter}
          onChange={setFilter}
        />
        {showCompare ? (
          <ComparePanel
            photos={visible}
            points={trend?.points ?? []}
            numbersLight={numbersLight}
            unit={settings.units.mass}
            locale={locale}
          />
        ) : null}
        {grid}
      </div>
      {adding ? (
        <AddPhotoSheet
          isOpen
          onOpenChange={(open) => {
            if (!open) setAdding(null);
          }}
          defaultPose={defaultPose}
          opener={adding.opener}
        />
      ) : null}
      {viewing ? (
        <PhotoViewer
          photo={viewing}
          locale={locale}
          opener={viewingState?.opener ?? null}
          onClose={() => {
            setViewingState(null);
          }}
          onDelete={(photo, opener) => {
            setDeleting({ photo, opener });
          }}
        />
      ) : null}
      {deleting ? (
        <AlertDialog
          isOpen
          onOpenChange={(open) => {
            if (!open) setDeleting(null);
          }}
          title="Delete this photo?"
          opener={deleting.opener}
          footer={
            <>
              <Button
                variant="secondary"
                onPress={() => {
                  setDeleting(null);
                }}
              >
                Cancel
              </Button>
              <Button
                variant="danger"
                onPress={() => {
                  const target = deleting.photo;
                  setDeleting(null);
                  setViewingState(null);
                  void removePhoto(target);
                }}
              >
                Delete
              </Button>
            </>
          }
        >
          This photo is only stored on this device. You can undo for a few seconds after deleting.
        </AlertDialog>
      ) : null}
    </div>
  );
}
