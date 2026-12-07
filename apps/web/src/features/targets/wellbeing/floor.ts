import { GOAL_RULE } from '@castiron/core/nutrition';
import type { SettingsFields } from '@castiron/core/schema';
import { formatEnergy } from '@/lib/format';

type FloorSettings = {
  readonly profile: Pick<SettingsFields['profile'], 'equationSex'>;
  readonly units?: Pick<SettingsFields['units'], 'energy'>;
};

/**
 * The user's own general floor in kcal (WB-5, TG-5): `GOAL_RULE.floors` for their equation sex (1,350 while the sex
 * is not set or is `neither`). Only this one floor is ever shown.
 */
export function userFloorKcal(settings: FloorSettings): number {
  return GOAL_RULE.floors[settings.profile.equationSex ?? 'neither'];
}

/** The floor as text in the user's energy unit, for example `1,200 kcal` or `5,021 kJ`. */
export function formatUserFloor(settings: FloorSettings, locale?: string): string {
  return formatEnergy(userFloorKcal(settings), settings.units?.energy ?? 'kcal', locale);
}
