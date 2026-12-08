import { useNavigate, useParams, useSearch } from '@tanstack/react-router';
import { useExercise } from '@/features/training';
import { CardBoundary, PageShell } from '../chrome';
import { COPY } from '../copy';
import { ExerciseDetail, ExerciseNotFound } from '../exercise/ExerciseDetail';
import {
  exerciseHref,
  parseExerciseId,
  validateExerciseSearch,
  type ExerciseMetric,
  type StrengthRange,
} from '../search';

/** `/progress/exercise/$id?metric=&range=`: records, a chart and the sessions of one exercise. */
export function ExercisePage() {
  const params: { id?: string } = useParams({ strict: false });
  const id = parseExerciseId(params.id ?? '');
  const shell = (title: string, children: React.ReactNode) => (
    <PageShell
      title={title}
      active={null}
      testId="progress-exercise"
      back={{ to: '/progress/strength', label: COPY.nav.strength }}
    >
      {children}
    </PageShell>
  );
  if (id === null) return shell(COPY.exercise.notFoundTitle, <ExerciseNotFound />);
  return <ExerciseScreen id={id} shell={shell} />;
}

function ExerciseScreen({
  id,
  shell,
}: {
  readonly id: string;
  readonly shell: (title: string, children: React.ReactNode) => React.ReactNode;
}) {
  const search: Record<string, unknown> = useSearch({ strict: false });
  const navigate = useNavigate();
  const { exercise, loading, notFound } = useExercise(id);
  const { metric, range } = validateExerciseSearch(search);
  const go = (state: {
    metric?: ExerciseMetric | undefined;
    range?: StrengthRange | undefined;
  }) => {
    void navigate({ href: exerciseHref(id, { metric, range, ...state }), replace: true });
  };
  return shell(
    // A missing or deleted exercise gets its own heading, not the generic "Progress".
    exercise?.name ??
      (!loading && (notFound || exercise === null)
        ? COPY.exercise.notFoundTitle
        : COPY.exercise.pageTitle(COPY.pageTitle)),
    <CardBoundary name={exercise?.name ?? COPY.pageTitle}>
      <ExerciseDetail
        id={id}
        metric={metric}
        range={range}
        onMetricChange={(next) => {
          go({ metric: next });
        }}
        onRangeChange={(next) => {
          go({ range: next });
        }}
      />
    </CardBoundary>,
  );
}
