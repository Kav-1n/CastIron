import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { availableParallelism, loadavg } from 'node:os';
import { join } from 'node:path';

/**
 * Shared helpers for Q4 performance specs (`e2e/perf/*.perf.ts`).
 *
 * Records host 1-minute load average at measurement start (Q4 / K54 rule: <= 12.0 on 8 cores = 1.5
 * per core counts toward pass/fail; higher load is tagged "loaded, report only"), reads the active
 * data manifest `source`, computes percentiles, and writes raw JSON to `test-results/q4/`.
 */

export const MAX_COUNTED_LOAD = 12;
export const Q4_OUT_DIR = join(process.cwd(), 'test-results', 'q4');

export interface HostLoadSnapshot {
  readonly load1m: number;
  readonly load5m: number;
  readonly load15m: number;
  readonly cores: number;
  readonly loadPerCore: number;
  readonly counted: boolean;
  readonly statusLabel: 'counted' | 'loaded, report only';
}

export function readHostLoad(): HostLoadSnapshot {
  let l1: number;
  let l5: number;
  let l15: number;
  if (existsSync('/proc/loadavg')) {
    const parts = readFileSync('/proc/loadavg', 'utf8').trim().split(/\s+/);
    l1 = Number(parts[0] ?? 0);
    l5 = Number(parts[1] ?? 0);
    l15 = Number(parts[2] ?? 0);
  } else {
    const [a, b, c] = loadavg();
    l1 = a ?? 0;
    l5 = b ?? 0;
    l15 = c ?? 0;
  }
  const cores = Math.max(1, availableParallelism());
  const loadPerCore = l1 / cores;
  const counted = l1 <= MAX_COUNTED_LOAD;
  return {
    load1m: Number(l1.toFixed(2)),
    load5m: Number(l5.toFixed(2)),
    load15m: Number(l15.toFixed(2)),
    cores,
    loadPerCore: Number(loadPerCore.toFixed(2)),
    counted,
    statusLabel: counted ? 'counted' : 'loaded, report only',
  };
}

export interface DataManifestInfo {
  readonly source: string;
  readonly foodsCount: number;
  readonly exercisesCount: number;
}

export function readDistManifestInfo(): DataManifestInfo {
  const manifestPath = join(process.cwd(), 'apps', 'web', 'dist', 'data', 'manifest.json');
  if (!existsSync(manifestPath)) {
    return { source: 'missing', foodsCount: 0, exercisesCount: 0 };
  }
  const parsed = JSON.parse(readFileSync(manifestPath, 'utf8')) as {
    source?: string;
    foods?: { count?: number };
    exercises?: { count?: number };
  };
  return {
    source: parsed.source ?? 'unknown',
    foodsCount: parsed.foods?.count ?? 0,
    exercisesCount: parsed.exercises?.count ?? 0,
  };
}

/** Nearest-rank percentile `p` (0–100) matching B4a's `e2e.ts`. */
export function percentile(samples: readonly number[], p: number): number {
  if (samples.length === 0) return Number.NaN;
  const sorted = [...samples].sort((a, b) => a - b);
  const rank = Math.min(sorted.length, Math.max(1, Math.ceil((p / 100) * sorted.length)));
  return Number((sorted[rank - 1] ?? Number.NaN).toFixed(2));
}

export function summarizeSamples(samples: readonly number[]): {
  readonly count: number;
  readonly minMs: number;
  readonly p50Ms: number;
  readonly p95Ms: number;
  readonly maxMs: number;
  readonly meanMs: number;
} {
  if (samples.length === 0) {
    return { count: 0, minMs: 0, p50Ms: 0, p95Ms: 0, maxMs: 0, meanMs: 0 };
  }
  const sum = samples.reduce((acc, v) => acc + v, 0);
  return {
    count: samples.length,
    minMs: Number(Math.min(...samples).toFixed(2)),
    p50Ms: percentile(samples, 50),
    p95Ms: percentile(samples, 95),
    maxMs: Number(Math.max(...samples).toFixed(2)),
    meanMs: Number((sum / samples.length).toFixed(2)),
  };
}

export function writePerfJson(filename: string, data: unknown): string {
  mkdirSync(Q4_OUT_DIR, { recursive: true });
  const target = join(Q4_OUT_DIR, filename);
  writeFileSync(target, `${JSON.stringify(data, null, 2)}\n`, 'utf8');
  return target;
}
