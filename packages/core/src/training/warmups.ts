/** Warm-up estimates (science.md §12). */
export const WARMUP_RULE = {
  barOnlyRangeKg: 10,
  barOnlyReps: 8,
  emptyBarReps: 10,
  lightFraction: 0.5,
  lightReps: 10,
  steps: [
    [0.4, 5],
    [0.6, 3],
    [0.8, 2],
  ],
  heavyStep: [0.9, 1],
  heavyReps: 3,
} as const;

/** Equipment grid, with midpoint ties down (science.md §12). */
export function roundLoadDownOnTie(loadKg: number, incrementKg: number, originKg = 0) {
  if (![loadKg, incrementKg, originKg].every(Number.isFinite) || incrementKg <= 0) return null;
  const steps = Number(((loadKg - originKg) / incrementKg).toPrecision(12));
  const rounded = originKg + Math.ceil(steps - 0.5) * incrementKg;
  return Number.isFinite(rounded) ? Number(rounded.toPrecision(12)) : null;
}

export function warmupSets(input: {
  loadKg: number;
  barKg: number;
  incrementKg: number;
  kind: 'barbell' | 'dumbbell' | 'machine';
  workingReps: number;
}) {
  const { loadKg, barKg, incrementKg, kind, workingReps } = input;
  if (
    ![loadKg, barKg, incrementKg, workingReps].every(Number.isFinite) ||
    loadKg <= 0 ||
    incrementKg <= 0 ||
    barKg < 0 ||
    workingReps < 1
  )
    return null;
  const rule = WARMUP_RULE;
  if (kind !== 'barbell') {
    const warmup = roundLoadDownOnTie(loadKg * rule.lightFraction, incrementKg);
    return loadKg >= 2 * incrementKg && warmup !== null && warmup > 0
      ? [{ loadKg: warmup, reps: rule.lightReps }]
      : [];
  }
  if (loadKg <= barKg) return [];
  if (loadKg <= barKg + rule.barOnlyRangeKg) return [{ loadKg: barKg, reps: rule.barOnlyReps }];
  const steps = workingReps <= rule.heavyReps ? [...rule.steps, rule.heavyStep] : rule.steps;
  const sets: { loadKg: number; reps: number }[] = [];
  if (barKg > 0 && barKg < loadKg - incrementKg)
    sets.push({ loadKg: barKg, reps: rule.emptyBarReps });
  for (const [fraction, reps] of steps) {
    const candidate = roundLoadDownOnTie(fraction * loadKg, incrementKg, barKg);
    if (
      candidate !== null &&
      candidate > (sets.at(-1)?.loadKg ?? 0) &&
      candidate >= barKg &&
      candidate < loadKg - incrementKg
    ) {
      sets.push({ loadKg: candidate, reps });
    }
  }
  return sets;
}
