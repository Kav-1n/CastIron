import { useNavigate, useSearch } from '@tanstack/react-router';
import { CardBoundary, PageShell } from '../chrome';
import { COPY } from '../copy';
import { NutritionDetail } from '../nutrition/NutritionDetail';
import {
  DEFAULT_NUTRITION_RANGE,
  nutritionHref,
  validateNutritionSearch,
  type NutritionRange,
} from '../search';

/** `/progress/nutrition?range=7|30|90`: calories, macros, expenditure and micronutrients. */
export function NutritionPage() {
  const search: Record<string, unknown> = useSearch({ strict: false });
  const navigate = useNavigate();
  const { range = DEFAULT_NUTRITION_RANGE } = validateNutritionSearch(search);
  return (
    <PageShell
      title={COPY.nav.nutrition}
      active="nutrition"
      testId="progress-nutrition"
      back={{ to: '/progress', label: COPY.back.progress }}
    >
      <CardBoundary name={COPY.nav.nutrition}>
        <NutritionDetail
          range={range}
          onRangeChange={(next: NutritionRange) => {
            void navigate({ href: nutritionHref(next), replace: true });
          }}
        />
      </CardBoundary>
    </PageShell>
  );
}
