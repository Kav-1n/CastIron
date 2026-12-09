import {
  BodyCard,
  CalendarCard,
  NutritionCard,
  ReadinessCard,
  StrengthCard,
  VolumeCard,
} from '../overview';
import { CardBoundary, PageShell } from '../chrome';
import { COPY } from '../copy';
import { usePhoneAddSlot } from '@/ui/PhoneAddSlot';

/**
 * `/progress`: one card per area, each behind its own error boundary so one failure never blanks the page.
 * Q3-3-28: the three short summary cards share a row (two plus a full-width one on a narrow desktop) and Body
 * trends, the tall chart card, runs full width, so no column is left with a gap under its last card.
 */
export function OverviewPage() {
  const phoneAdd = usePhoneAddSlot();
  return (
    <PageShell
      title={COPY.pageTitle}
      active="overview"
      testId="progress-overview"
      status={phoneAdd}
    >
      <div className="grid gap-4 lg:grid-cols-2 xl:grid-cols-3">
        <CardBoundary name={COPY.overview.strengthCard}>
          <StrengthCard />
        </CardBoundary>
        <CardBoundary name={COPY.overview.volumeCard}>
          <VolumeCard />
        </CardBoundary>
        <div className="min-w-0 lg:col-span-2 xl:col-span-1">
          <CardBoundary name={COPY.overview.nutritionCard}>
            <NutritionCard />
          </CardBoundary>
        </div>
        <div className="min-w-0 lg:col-span-2 xl:col-span-3 [&:has(>div:empty)]:hidden">
          <CardBoundary name={COPY.overview.bodyCard}>
            <BodyCard />
          </CardBoundary>
        </div>
        <div className="min-w-0 lg:col-span-2 xl:col-span-3 [&:has(>div:empty)]:hidden">
          <CardBoundary name={COPY.overview.readinessCard}>
            <ReadinessCard />
          </CardBoundary>
        </div>
        <div className="min-w-0 lg:col-span-2 xl:col-span-3">
          <CardBoundary name={COPY.overview.calendarCard}>
            <CalendarCard />
          </CardBoundary>
        </div>
      </div>
    </PageShell>
  );
}
