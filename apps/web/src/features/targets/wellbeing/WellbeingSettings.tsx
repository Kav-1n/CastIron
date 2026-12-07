import { useState } from 'react';
import { getSettings, put, useSettings } from '@/db';
import { formatEnergyDelta } from '@/lib/format';
import { Banner } from '@/ui/Banner';
import { Select } from '@/ui/Select';
import { Switch } from '@/ui/Switch';
import {
  LIFE_STAGE_LABELS,
  LIFE_STAGES_IN_ORDER,
  lifeStageIncrementKcal,
} from '../fields/lifeStage';
import type { LifeStage } from '@castiron/core/nutrition';
import { RouteLink } from '../nav';

/**
 * The Settings "Wellbeing" section (WB-1, WB-2, WB-4): the Numbers-light switch, pregnancy or lactation and links to
 * the targets editor and to setup. The host owns the headings, so this component uses none.
 */
export function WellbeingSettings() {
  const settings = useSettings();
  const [error, setError] = useState<string | null>(null);
  const numbersLight = settings.wellbeing.numbersLight;
  const stage = settings.profile.lifeStage;
  const energyUnit = settings.units.energy;

  const save = async (
    change: (current: Awaited<ReturnType<typeof getSettings>>) => typeof settings,
  ) => {
    setError(null);
    try {
      await put('settings', change(await getSettings()));
    } catch {
      setError('Couldn’t save that change. Try again.');
    }
  };

  const increment = lifeStageIncrementKcal(stage);
  const notice =
    stage === 'none'
      ? null
      : numbersLight || increment === 0
        ? "Pregnancy & lactation mode is on. Weight-loss targets are disabled, and your energy estimate includes IOM stage increments. Follow your clinician's guidance for weight gain."
        : `Pregnancy & lactation mode is on. Weight-loss targets are disabled, and your energy estimate includes IOM stage increments (${formatEnergyDelta(increment, energyUnit)} for ${LIFE_STAGE_LABELS[stage].toLowerCase()}). Follow your clinician's guidance for weight gain.`;

  return (
    <div role="group" aria-label="Wellbeing" className="flex flex-col gap-5">
      <Switch
        isSelected={numbersLight}
        onChange={(next) =>
          void save((current) => ({
            ...current,
            wellbeing: { ...current.wellbeing, numbersLight: next },
          }))
        }
        description="Hide calories, daily energy bars, and body weight numbers across the app. Your food log, protein, water, and workouts stay right where they are."
      >
        Numbers-light mode
      </Switch>

      <Select<LifeStage>
        label="Pregnancy or lactation"
        options={LIFE_STAGES_IN_ORDER.map((id) => {
          const kcal = lifeStageIncrementKcal(id);
          return {
            id,
            label: LIFE_STAGE_LABELS[id],
            ...(kcal > 0 && !numbersLight
              ? { description: `${formatEnergyDelta(kcal, energyUnit)} a day` }
              : {}),
          };
        })}
        selectedKey={stage}
        onSelectionChange={(next) =>
          void save((current) => ({ ...current, profile: { ...current.profile, lifeStage: next } }))
        }
      />
      {notice === null ? null : <Banner variant="wellbeing">{notice}</Banner>}
      {error === null ? null : <Banner variant="danger">{error}</Banner>}

      <div className="flex flex-col">
        <RouteLink to="/targets">Edit targets</RouteLink>
        <RouteLink to="/onboarding/units">Run setup again</RouteLink>
      </div>
    </div>
  );
}
