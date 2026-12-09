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
import { PhoneAddMenu } from '@/app/PhoneAddMenu';

/** `/progress`: one card per area, each behind its own error boundary so one failure never blanks the page. */
export function OverviewPage() {
  return (
    <PageShell
      title={COPY.pageTitle}
      active="overview"
      testId="progress-overview"
      status={<PhoneAddMenu />}
    >
      <div className="grid gap-4 lg:grid-cols-2">
        <CardBoundary name={COPY.overview.strengthCard}>
          <StrengthCard />
        </CardBoundary>
        <CardBoundary name={COPY.overview.volumeCard}>
          <VolumeCard />
        </CardBoundary>
        <CardBoundary name={COPY.overview.nutritionCard}>
          <NutritionCard />
        </CardBoundary>
        <CardBoundary name={COPY.overview.bodyCard}>
          <BodyCard />
        </CardBoundary>
        <div className="min-w-0 lg:col-span-2 [&:has(>div:empty)]:hidden">
          <CardBoundary name={COPY.overview.readinessCard}>
            <ReadinessCard />
          </CardBoundary>
        </div>
        <div className="min-w-0 lg:col-span-2">
          <CardBoundary name={COPY.overview.calendarCard}>
            <CalendarCard />
          </CardBoundary>
        </div>
      </div>
    </PageShell>
  );
}
