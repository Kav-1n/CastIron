import { REST_DEFAULTS_SEC, type RestClass } from '../schema/common.ts';

export function restSeconds(input: {
  restClass: RestClass;
  setOverrideSec?: number | null;
  exerciseOverrideSec?: number | null;
  preferenceSec?: number | null;
  defaults?: Partial<Record<RestClass, number>>;
}) {
  const { restClass, setOverrideSec, exerciseOverrideSec, preferenceSec, defaults } = input;
  return (
    [setOverrideSec, exerciseOverrideSec, preferenceSec, defaults?.[restClass]].find(
      (value) => value != null && Number.isFinite(value) && value >= 0,
    ) ?? REST_DEFAULTS_SEC[restClass]
  );
}
