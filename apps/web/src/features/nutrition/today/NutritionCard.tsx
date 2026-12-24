/**
 * Today's nutrition card (order 20): today's totals (the `nutritionDaily` sums the diary header shows) against
 * today's targets, with a way into the diary. Numbers-light hides energy (MacroSummary drops it). Loaded lazily
 * inside its own Suspense (index.ts).
 */
import { Link, useNavigate } from '@tanstack/react-router';
import { useByDay, useDayTargets, useNutritionDaily, useSettings, useSettingsRead } from '@/db';
import { formatEnergy, formatMacro } from '@/lib/format';
import { useTodayCardReady } from '@/lib/quietLazy';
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
  const daily = useNutritionDaily(today, today, { firstAtOnce: true });
  const day = daily.value?.find((item) => item.day === today);
  const dayTargets = useDayTargets(today);
  // A quick indexed read, unlike the totals: it gives the loading card the shape the loaded one will have.
  const entries = useByDay('diaryEntries', today);
  const loading = day === undefined;
  const settingsRead = useSettingsRead();
  // Not while the totals are stale: the fresh ones can add a line.
  useTodayCardReady(
    !loading && daily.status !== 'stale' && dayTargets !== undefined && settingsRead,
  );
  // While loading, a day without totals: it is laid out, hidden, to take the loaded card's height.
  const shown = day ?? { entryCount: entries?.length ?? 0, nutrients: {} };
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
      <div className="relative" data-testid="nutrition-card">
        {dayTargets === undefined ? null : (
          // Anything below this card must not move when the totals arrive: a press on it would be lost.
          <div className={`flex flex-col gap-3 ${loading ? 'invisible' : ''}`.trim()}>
            {shown.entryCount === 0 && (dayTargets?.targets ?? null) === null ? (
              <div className="flex flex-col gap-1" data-testid="nutrition-card-empty">
                <p className="m-0 text-[length:var(--text-lg)] font-semibold tabular-nums text-fg">
                  {settings.wellbeing.numbersLight
                    ? `${formatMacro(0)} protein logged today`
                    : `${formatEnergy(0, settings.units.energy)} logged today`}
                </p>
                <Link
                  to="/targets"
                  className="inline-flex min-h-11 items-center self-start rounded-[var(--radius-sm)] font-medium text-accent-text underline-offset-4 hover:underline"
                >
                  Set nutrition targets
                </Link>
              </div>
            ) : (
              <>
                {shown.entryCount === 0 &&
                dayTargets?.targets &&
                !settings.wellbeing.numbersLight ? (
                  <p className="m-0 text-[length:var(--text-sm)] font-medium tabular-nums text-fg-muted">
                    {`0 / ${formatEnergy(dayTargets.targets.energyKcal, settings.units.energy)}`}
                  </p>
                ) : null}
                <MacroSummary
                  totals={daySummary(shown)}
                  targets={dayTargets?.targets ?? null}
                  energyUnit={settings.units.energy}
                  numbersLight={settings.wellbeing.numbersLight}
                  showRemaining={settings.diary.showRemaining}
                  onShowRemainingChange={(next) => {
                    void updateDiarySettings(settings, { showRemaining: next });
                  }}
                />
                {(dayTargets?.targets ?? null) === null ? (
                  <Link
                    to="/targets"
                    className="inline-flex min-h-11 items-center self-start rounded-[var(--radius-sm)] font-medium text-accent-text underline-offset-4 hover:underline"
                  >
                    Set nutrition targets
                  </Link>
                ) : null}
              </>
            )}
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-line-subtle pt-3">
              <p className="m-0 text-[length:var(--text-sm)] tabular-nums text-fg-muted">
                {shown.entryCount === 0
                  ? 'Log your first meal to start tracking today'
                  : `${foodCount(shown.entryCount)} logged today.`}
              </p>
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
        )}
        {/* One element for both waits, so a screen reader hears it once. */}
        {loading || dayTargets === undefined ? (
          <LoadingSkeleton
            className={
              dayTargets === undefined ? 'h-[192px] w-full lg:h-[196px]' : 'absolute inset-0'
            }
            label="Loading today's nutrition"
          />
        ) : null}
      </div>
    </Card>
  );
}

export default NutritionCard;
