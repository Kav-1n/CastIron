/**
 * Exercise detail / Custom Exercise editor route (`/train/exercises/$id`).
 *
 * - `id === 'new'` → opens `CustomExerciseEditor` for creating a new custom exercise.
 * - `id` matching a catalog (`fx:*`) or custom (`custom:<uuid>` or `<uuid>`) exercise → opens `ExerciseDetailView`.
 * - Unknown id shows a skeleton while catalog loads, then `"Exercise not found"`.
 */
import { useNavigate, useParams } from '@tanstack/react-router';
import { Button } from '@/ui/Button';
import { EmptyState, LoadingSkeleton } from '@/ui/Feedback';
import { PageHeader } from '@/ui/PageHeader';
import { EXERCISE_LIBRARY_COPY } from '../copy';
import { useExercise } from '../data';
import { CustomExerciseEditor } from './CustomExerciseEditor';
import { ExerciseDetailView } from './ExerciseDetailView';

export function ExerciseDetailPage() {
  const rawParams: unknown = useParams({ strict: false });
  const id =
    typeof rawParams === 'object' &&
    rawParams !== null &&
    'id' in rawParams &&
    typeof rawParams.id === 'string'
      ? rawParams.id
      : undefined;
  const navigate = useNavigate();

  const isNew = id === 'new';
  // Accept both `custom:<uuid>` and bare custom UUIDs gracefully.
  const lookupId =
    !id || isNew ? null : id.startsWith('fx:') || id.startsWith('custom:') ? id : `custom:${id}`;

  const { exercise, loading, notFound } = useExercise(lookupId);

  return (
    <div className="flex flex-col">
      {/* Shared header with the one back-link style (NAV-B): chevron plus the parent's name, which truncates at 200 %
          text while the title wraps beside or under it (review 7c). Opened from another page (the logger, Progress),
          the back link names that page and goes back to it. */}
      <PageHeader
        sticky
        title={
          isNew
            ? EXERCISE_LIBRARY_COPY.newCustomTitle
            : exercise
              ? exercise.name
              : EXERCISE_LIBRARY_COPY.detailFallbackTitle
        }
        backLink={{
          to: '/train/exercises',
          label: EXERCISE_LIBRARY_COPY.backToLibraryLabel,
          ariaLabel: EXERCISE_LIBRARY_COPY.backToLibraryAria,
          showLabel: true,
        }}
      />

      {/* The new-exercise editor gets a wider column for its preview pane (Q3-3-17); the detail stays at 760 px. */}
      <div className={`mx-auto w-full p-4 lg:p-6 ${isNew ? 'max-w-[1120px]' : 'max-w-[760px]'}`}>
        {isNew ? (
          <CustomExerciseEditor
            onSaved={(saved) => {
              void navigate({
                to: '/train/exercises/$id',
                params: { id: `custom:${saved.id}` },
                replace: true,
              });
            }}
            onCancel={() => {
              void navigate({ to: '/train/exercises' });
            }}
          />
        ) : loading ? (
          <div className="flex flex-col gap-4">
            <LoadingSkeleton className="h-44 w-full" label="Loading exercise" />
            <LoadingSkeleton lines={4} label="Loading exercise details" />
          </div>
        ) : notFound || !exercise ? (
          <EmptyState
            title="Exercise not found"
            description="This exercise isn't in the library on this device."
            action={
              <Button
                variant="secondary"
                onPress={() => {
                  void navigate({ to: '/train/exercises' });
                }}
              >
                Back to exercises
              </Button>
            }
          />
        ) : (
          <ExerciseDetailView exercise={exercise} />
        )}
      </div>
    </div>
  );
}
