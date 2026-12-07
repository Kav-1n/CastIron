/**
 * Today's nutrition card (order 20): today's totals against today's targets, read-only, with a way into the diary.
 * Numbers-light hides energy (MacroSummary drops it). Loaded lazily inside its own Suspense (index.ts).
 */
import { useNavigate } from '@tanstack/react-router';
import { useByDay, useDayTargets, useSettings } from '@/db';
import { Button } from '@/ui/Button';
import { Card } from '@/ui/Card';
import { LoadingSkeleton } from '@/ui/Feedback';
import { MacroSummary } from '../components/MacroSummary';
import { foodCount, summarize } from '../format';
import { useCurrentDay } from '../useCurrentDay';

export function NutritionCard() {
  const navigate = useNavigate();
  const today = useCurrentDay();
  const settings = useSettings();
  const entries = useByDay('diaryEntries', today);
  const dayTargets = useDayTargets(today);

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
        {entries === undefined || dayTargets === undefined ? (
          <LoadingSkeleton lines={2} label="Loading today's nutrition" />
        ) : (
          <>
            <MacroSummary
              totals={summarize(entries)}
              targets={dayTargets?.targets ?? null}
              energyUnit={settings.units.energy}
              numbersLight={settings.wellbeing.numbersLight}
              showRemaining={settings.diary.showRemaining}
            />
            <p className="text-[length:var(--text-sm)] text-fg-muted">
              {entries.length === 0
                ? 'Nothing logged yet today.'
                : `${foodCount(entries.length)} logged today.`}
            </p>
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
