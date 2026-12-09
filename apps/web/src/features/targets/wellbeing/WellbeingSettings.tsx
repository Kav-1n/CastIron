import { useEffect, useState } from 'react';
import { Link } from '@tanstack/react-router';
import { SINGLETON_IDS } from '@castiron/core/schema';
import { getRecord, getSettings, isReadOnlyRecord, put, useSettings } from '@/db';
import { formatEnergyDelta } from '@/lib/format';
import { Banner } from '@/ui/Banner';
import { Card, ListGroup, ListRowContent } from '@/ui/Card';
import { Select } from '@/ui/Select';
import { Switch } from '@/ui/Switch';
import {
  LIFE_STAGE_LABELS,
  LIFE_STAGES_IN_ORDER,
  lifeStageIncrementKcal,
} from '../fields/lifeStage';
import type { LifeStage } from '@castiron/core/nutrition';
import { READ_ONLY_NOTICE } from '../copy';

/**
 * The Settings "Wellbeing" section (WB-1, WB-2, WB-4): the Numbers-light switch, pregnancy or lactation and links to
 * the targets editor and to setup. The host owns the headings, so this component uses none.
 */
export function WellbeingSettings() {
  const settings = useSettings();
  const [error, setError] = useState<string | null>(null);
  // A settings record written by a newer Castiron is shown but never written back, as on the targets screen.
  const [readOnly, setReadOnly] = useState(false);
  useEffect(() => {
    let cancelled = false;
    getRecord('settings', SINGLETON_IDS.settings).then(
      (stored) => {
        if (!cancelled) setReadOnly(stored !== undefined && isReadOnlyRecord('settings', stored));
      },
      () => undefined,
    );
    return () => {
      cancelled = true;
    };
  }, [settings]);
  const numbersLight = settings.wellbeing.numbersLight;
  const stage = settings.profile.lifeStage;
  const energyUnit = settings.units.energy;

  const save = async (
    change: (current: Awaited<ReturnType<typeof getSettings>>) => typeof settings,
  ) => {
    setError(null);
    if (readOnly) return;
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
    <div role="group" aria-label="Wellbeing" className="flex flex-col gap-4">
      {readOnly ? <Banner variant="readonly">{READ_ONLY_NOTICE}</Banner> : null}
      <Card>
        <div className="flex flex-col gap-5">
          <Switch
            isSelected={numbersLight}
            isDisabled={readOnly}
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
            description="Disables weight-loss targets and adds IOM stage increments."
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
            isDisabled={readOnly}
            onSelectionChange={(next) =>
              void save((current) => ({
                ...current,
                profile: { ...current.profile, lifeStage: next },
              }))
            }
          />
          {notice === null ? null : <Banner variant="wellbeing">{notice}</Banner>}
          {error === null ? null : <Banner variant="danger">{error}</Banner>}
        </div>
      </Card>

      <ListGroup>
        <Link
          to="/targets"
          className="block text-inherit no-underline transition-colors hover:bg-surface-interactive"
        >
          <ListRowContent title="Edit targets" showChevron />
        </Link>
        <Link
          to="/onboarding/$step"
          params={{ step: 'units' }}
          className="block text-inherit no-underline transition-colors hover:bg-surface-interactive"
        >
          <ListRowContent title="Run setup again" showChevron />
        </Link>
      </ListGroup>
    </div>
  );
}
