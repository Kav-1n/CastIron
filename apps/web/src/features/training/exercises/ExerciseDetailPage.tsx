/**
 * Exercise detail / Custom Exercise editor route (`/train/exercises/$id`).
 *
 * - `id === 'new'` → opens `CustomExerciseEditor` for creating a new custom exercise.
 * - `id` matching a catalog (`fx:*`) or custom (`custom:<uuid>` or `<uuid>`) exercise → opens `ExerciseDetailView`.
 * - Unknown id shows a skeleton while catalog loads, then `"Exercise not found"`.
 */
import { Link, useNavigate, useParams } from '@tanstack/react-router';
import { ChevronLeft } from 'lucide-react';
import { Button } from '@/ui/Button';
import { EmptyState, LoadingSkeleton } from '@/ui/Feedback';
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
      <header className="sticky top-0 z-[var(--z-sticky)] flex items-center gap-2 border-b border-line-subtle bg-surface px-4 pt-[calc(var(--space-3)+var(--safe-top))] pb-3 lg:px-6 lg:pt-5 lg:pb-4">
        <Link
          to="/train/exercises"
          className="inline-flex min-h-[44px] min-w-[44px] items-center gap-1 rounded-[var(--radius-md)] px-2 text-[length:var(--text-sm)] font-semibold text-accent-text no-underline hover:bg-surface-interactive"
        >
          <ChevronLeft className="h-5 w-5" aria-hidden="true" />
          <span>Exercises</span>
        </Link>
        <h1 className="m-0 truncate text-[length:var(--text-xl)] font-semibold tracking-tight text-fg">
          {isNew ? 'New custom exercise' : exercise ? exercise.name : 'Exercise'}
        </h1>
      </header>

      <div className="mx-auto w-full max-w-[760px] p-4 lg:p-6">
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
