/**
 * Today's nutrition card (order 20): today's totals (the `nutritionDaily` sums the diary header shows) against
 * today's targets, with a way into the diary. Numbers-light hides energy (MacroSummary drops it). Loaded lazily
 * inside its own Suspense (index.ts).
 */
import { Link, useNavigate } from '@tanstack/react-router';
import { useDayTargets, useNutritionDaily, useSettings } from '@/db';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { LoadingSkeleton } from '@/ui/Feedback';
import { MacroSummary } from '../components/MacroSummary';
import { updateDiarySettings } from '../data';
import { daySummary, foodCount } from '../format';
import { useCurrentDay } from '../useCurrentDay';

export function NutritionCard() {
  const navigate = useNavigate();
  const today = useCurrentDay();
  const settings = useSettings();
  const daily = useNutritionDaily(today, today);
  const day = daily.value?.find((item) => item.day === today);
  const dayTargets = useDayTargets(today);
  // A first derive that fails leaves no value and useDerived stops retrying, so hand it to the shell's card
  // boundary: its Try again remounts the card, which derives again.
  if (daily.status === 'error' && day === undefined) {
    throw new Error('Failed to derive daily nutrition');
  }

  return (
    <Card
      title="Nutrition"
      headingLevel={2}
      headerAction={
        <Button
          variant="ghost"
          size="sm"
          onPress={() => {
            void navigate({ href: `/food/${today}` });
          }}
        >
          Open diary
        </Button>
      }
    >
      <div className="flex flex-col gap-3" data-testid="nutrition-card">
        {day === undefined || dayTargets === undefined ? (
          <LoadingSkeleton lines={2} label="Loading today's nutrition" />
        ) : (
          <>
            <MacroSummary
              totals={daySummary(day)}
              targets={dayTargets?.targets ?? null}
              energyUnit={settings.units.energy}
              numbersLight={settings.wellbeing.numbersLight}
              showRemaining={settings.diary.showRemaining}
              onShowRemainingChange={(next) => {
                void updateDiarySettings(settings, { showRemaining: next });
              }}
            />
            <p className="text-[length:var(--text-sm)] text-fg-muted">
              {day.entryCount === 0
                ? 'Nothing logged yet today.'
                : `${foodCount(day.entryCount)} logged today.`}
            </p>
            {(dayTargets?.targets ?? null) === null ? (
              <Link
                to="/targets"
                className="inline-flex min-h-11 items-center self-start rounded-[var(--radius-md)] font-medium text-accent-text underline-offset-4 hover:underline"
              >
                Set nutrition targets
              </Link>
            ) : null}
          </>
        )}
        <div className="flex flex-wrap gap-2">
          <Button
            variant="secondary"
            onPress={() => {
              void navigate({ href: `/food/${today}/add?tab=recent` });
            }}
          >
            Log food
          </Button>
        </div>
      </div>
    </Card>
  );
}

export default NutritionCard;
