import type { EquationSex } from '@castiron/core/nutrition';
import type { SettingsFields } from '@castiron/core/schema';
import { formatEnergy } from '@/lib/format';

/**
 * `GOAL_RULE.floors` from core, repeated here because this file is reachable from `features/targets/index.ts`, which
 * the registry loads eagerly, and a value import of `@castiron/core/nutrition` would pull the whole nutrition barrel
 * into the initial route chunk (200 KB budget). `wellbeing.test.ts` pins this table to `GOAL_RULE.floors`.
 */
export const FLOORS_KCAL: Readonly<Record<EquationSex, number>> = {
  female: 1200,
  male: 1500,
  neither: 1350,
};

type FloorSettings = {
  readonly profile: Pick<SettingsFields['profile'], 'equationSex'>;
  readonly units?: Pick<SettingsFields['units'], 'energy'>;
};

/**
 * The user's own general floor in kcal (WB-5, TG-5): `GOAL_RULE.floors` for their equation sex (1,350 while the sex
 * is not set or is `neither`). Only this one floor is ever shown.
 */
export function userFloorKcal(settings: FloorSettings): number {
  return FLOORS_KCAL[settings.profile.equationSex ?? 'neither'];
}

/** The floor as text in the user's energy unit, for example `1,200 kcal` or `5,021 kJ`. */
export function formatUserFloor(settings: FloorSettings, locale?: string): string {
  return formatEnergy(userFloorKcal(settings), settings.units?.energy ?? 'kcal', locale);
}
