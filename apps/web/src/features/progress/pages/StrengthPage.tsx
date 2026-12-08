import { useNavigate, useSearch } from '@tanstack/react-router';
import { CardBoundary, PageShell } from '../chrome';
import { COPY } from '../copy';
import { strengthHref, validateStrengthSearch, type StrengthRange } from '../search';
import { StrengthDetail } from '../strength/StrengthDetail';

/** `/progress/strength?range=`: the Strength Score, its history and how it works. */
export function StrengthPage() {
  const search: Record<string, unknown> = useSearch({ strict: false });
  const navigate = useNavigate();
  const { range } = validateStrengthSearch(search);
  const onRangeChange = (next: StrengthRange) => {
    void navigate({ href: strengthHref(next), replace: true });
  };
  return (
    <PageShell
      title={COPY.strength.pageTitle}
      active="strength"
      testId="progress-strength"
      back={{ to: '/progress', label: COPY.back.progress }}
    >
      <CardBoundary name={COPY.strength.cardTitle}>
        <StrengthDetail range={range} onRangeChange={onRangeChange} />
      </CardBoundary>
    </PageShell>
  );
}
