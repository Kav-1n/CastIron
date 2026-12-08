import { availableParallelism, loadavg } from 'node:os';
import type { TestInfo } from '@playwright/test';
import { expect } from '@playwright/test';

/**
 * Wall-clock budget assertions that survive an overloaded build server (task K54).
 *
 * Why this exists: the build server is shared with another project and runs at a load of 35-55 on 8 cores most of
 * the day. A wall-clock budget (a search p95 under 50 ms, a 100 ms IndexedDB write) then measures the host's CPU
 * queue, not the app: in batch 9 (523ffed) [TR-1] measured a p95 of 64.1 ms alone at load 53, and could not be
 * green however often it ran. The formal budget measurement is done by hand at a quiet time (Q4).
 *
 * How it works: sample the host load per core (1-minute load average / available cores) just before and just after
 * the measured section and use the higher value. Mode comes from `E2E_PERF_MODE`:
 * - `strict`: the budget is enforced always (measured < budget).
 * - `relaxed`: the budget is not enforced; only a sanity bound is (measured < sanityMs, default 5 x the budget), so
 *   a real regression (an order of magnitude, a hang, a lost write) still fails.
 * - `auto` (default): strict when the load per core is at most {@link AUTO_STRICT_MAX_LOAD_PER_CORE}, relaxed above.
 * Every call adds a test annotation and logs one console line, so a report always shows which mode judged the number.
 * Functional assertions (row counts, catalog sizes) never go through this helper and are never relaxed.
 *
 * Limit: the 1-minute load average lags; a load spike shorter than a minute is only seen after it has passed. That
 * errs towards strict, which is the safe direction.
 */

export type PerfMode = 'strict' | 'relaxed' | 'auto';

/** Load per core above which `auto` mode switches from strict to relaxed. */
export const AUTO_STRICT_MAX_LOAD_PER_CORE = 1.5;

/** Default sanity bound in relaxed mode, as a multiple of the budget. */
export const DEFAULT_SANITY_FACTOR = 5;

const PERF_MODES: readonly PerfMode[] = ['strict', 'relaxed', 'auto'];

/** Parses `E2E_PERF_MODE`; an unset or empty value means `auto`, anything else unknown is an error. */
export function parsePerfMode(raw: string | undefined = process.env.E2E_PERF_MODE): PerfMode {
  const value = (raw ?? '').trim().toLowerCase();
  if (value === '') return 'auto';
  const mode = PERF_MODES.find((candidate) => candidate === value);
  if (!mode) {
    throw new Error(
      `Invalid E2E_PERF_MODE "${raw ?? ''}": expected one of ${PERF_MODES.join(' | ')} (default auto).`,
    );
  }
  return mode;
}

/** The 1-minute host load average divided by the number of CPU cores available to this process. */
export function hostLoadPerCore(): number {
  return (loadavg()[0] ?? 0) / Math.max(1, availableParallelism());
}

/** Samples the host load now; `stop()` samples again and returns the higher of the two values (load per core). */
export function startLoadSample(): { stop: () => number } {
  const before = hostLoadPerCore();
  return { stop: () => Math.max(before, hostLoadPerCore()) };
}

/** The mode that actually judges a measurement: `auto` resolves against the load per core. */
export function effectivePerfMode(
  requested: PerfMode,
  loadPerCore: number,
): Exclude<PerfMode, 'auto'> {
  if (requested !== 'auto') return requested;
  return loadPerCore <= AUTO_STRICT_MAX_LOAD_PER_CORE ? 'strict' : 'relaxed';
}

export interface BudgetCheck {
  /** What was measured, e.g. `Search p95`. Used in the annotation type and in failure messages. */
  label: string;
  /** The measured wall-clock time in milliseconds. */
  measuredMs: number;
  /** The budget in milliseconds: enforced in strict mode. */
  budgetMs: number;
  /** Relaxed mode only: the measured time must stay under this bound. Default 5 x `budgetMs`. */
  sanityMs?: number;
  /** Host load per core around the measured section, from {@link startLoadSample}. */
  load: number;
}

/**
 * Asserts a wall-clock budget under the mode rules above. Always adds a test annotation and logs one console line.
 * Strict: `measuredMs < budgetMs`. Relaxed: `measuredMs < sanityMs`, and the annotation records that the budget was
 * not enforced because of host load.
 */
export function expectWithinBudget(testInfo: TestInfo, check: BudgetCheck): void {
  const { label, measuredMs, budgetMs, load } = check;
  const sanityMs = check.sanityMs ?? budgetMs * DEFAULT_SANITY_FACTOR;
  const requested = parsePerfMode();
  const mode = effectivePerfMode(requested, load);
  const cores = availableParallelism();
  const numbers = `measured ${measuredMs.toFixed(1)} ms, budget ${String(budgetMs)} ms, mode ${mode}${requested === 'auto' ? ' (auto)' : ''}, load per core ${load.toFixed(2)}, ${String(cores)} cores`;

  if (mode === 'strict') {
    testInfo.annotations.push({ type: `perf-budget: ${label}`, description: numbers });
    console.log(`perf-budget ${label}: ${numbers}`);
    expect(
      measuredMs,
      `${label} was ${measuredMs.toFixed(1)} ms; the budget is ${String(budgetMs)} ms (${numbers})`,
    ).toBeLessThan(budgetMs);
    return;
  }

  const verdict = measuredMs < budgetMs ? 'within the budget anyway' : 'over the budget';
  testInfo.annotations.push({
    type: `perf-budget: ${label}`,
    description: `Budget of ${String(budgetMs)} ms NOT enforced because of host load (${load.toFixed(2)} per core, above ${String(AUTO_STRICT_MAX_LOAD_PER_CORE)}, or E2E_PERF_MODE=relaxed); only the sanity bound of ${String(sanityMs)} ms is. ${numbers}; ${verdict}.`,
  });
  console.log(`perf-budget ${label}: ${numbers}; sanity bound ${String(sanityMs)} ms; ${verdict}`);
  expect(
    measuredMs,
    `${label} was ${measuredMs.toFixed(1)} ms, over the relaxed sanity bound of ${String(sanityMs)} ms (budget ${String(budgetMs)} ms, ${numbers})`,
  ).toBeLessThan(sanityMs);
}
