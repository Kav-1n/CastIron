/**
 * Castiron JSON backup size guards, worker-backed parsing (> 5 MB), and per-table count preview
 * (`B8.md` deliverable 8, PRD DP-2).
 */
import type { TableName } from '@castiron/core/schema';
import { SYNCED_TABLES, type ImportFailure } from '@/db';
import { formatNumber } from '@/lib/format';
import type { ParseWorkerResponse } from './parse.worker';

export const JSON_IMPORT_MAX_FILE_BYTES = 100 * 1024 * 1024;
export const JSON_IMPORT_WORKER_THRESHOLD_BYTES = 5 * 1024 * 1024;
export const JSON_IMPORT_MAX_RECORDS = 250_000;

export const JSON_TOO_LARGE_COPY = 'This file is too large to import here.';
export const JSON_TOO_MANY_RECORDS_COPY =
  'This file has more records than Castiron can import at once.';
export const JSON_UNSUPPORTED_VERSION_COPY =
  'This export is from a newer version of Castiron. Update, then try again.';
export const JSON_INVALID_FILE_COPY =
  "This file isn't a valid Castiron export (expected version 1 JSON). No data was changed.";

export type JsonPreviewResult =
  | {
      readonly ok: true;
      readonly parsed: unknown;
      readonly totalRecords: number;
      readonly counts: Readonly<Record<TableName, number>>;
      readonly summaryText: string;
    }
  | {
      readonly ok: false;
      readonly message: string;
    };

function isPlainObject(value: unknown): value is Record<string, unknown> {
  if (typeof value !== 'object' || value === null || Array.isArray(value)) return false;
  const proto: unknown = Object.getPrototypeOf(value);
  return proto === Object.prototype || proto === null;
}

const TABLE_LABELS: Readonly<Record<TableName, readonly [string, string]>> = {
  settings: ['settings record', 'settings records'],
  targets: ['target entry', 'target entries'],
  diaryEntries: ['diary entry', 'diary entries'],
  waterLogs: ['water log', 'water logs'],
  customFoods: ['custom food', 'custom foods'],
  recipes: ['recipe', 'recipes'],
  savedMeals: ['saved meal', 'saved meals'],
  workouts: ['workout', 'workouts'],
  sets: ['set', 'sets'],
  routines: ['routine', 'routines'],
  programs: ['program', 'programs'],
  customExercises: ['custom exercise', 'custom exercises'],
  exercisePrefs: ['exercise preference', 'exercise preferences'],
  bodyMetrics: ['weigh-in', 'weigh-ins'],
  checkIns: ['check-in', 'check-ins'],
  dayStatus: ['day status', 'day statuses'],
};

const PREVIEW_PRIORITY: readonly TableName[] = [
  'workouts',
  'sets',
  'diaryEntries',
  'bodyMetrics',
  'checkIns',
  'routines',
  'programs',
  'customFoods',
  'recipes',
  'savedMeals',
  'customExercises',
  'waterLogs',
  'targets',
  'exercisePrefs',
  'dayStatus',
  'settings',
];

export function formatImportPreviewSummary(counts: Readonly<Record<TableName, number>>): string {
  const parts: string[] = [];
  for (const table of PREVIEW_PRIORITY) {
    const count = counts[table];
    if (count <= 0) continue;
    const [singular, plural] = TABLE_LABELS[table];
    parts.push(`${formatNumber(count)} ${count === 1 ? singular : plural}`);
  }
  if (parts.length === 0) return 'Found 0 records';
  return `Found ${parts.join(', ')}`;
}

export function inspectParsedExport(value: unknown): JsonPreviewResult {
  if (!isPlainObject(value) || value['format'] !== 'castiron-export') {
    return { ok: false, message: JSON_INVALID_FILE_COPY };
  }
  if (value['version'] !== 1) {
    if (typeof value['version'] === 'number' && value['version'] > 1) {
      return { ok: false, message: JSON_UNSUPPORTED_VERSION_COPY };
    }
    return { ok: false, message: JSON_INVALID_FILE_COPY };
  }
  const rawTables = Object.hasOwn(value, 'tables') ? value['tables'] : undefined;
  if (!isPlainObject(rawTables)) {
    return { ok: false, message: JSON_INVALID_FILE_COPY };
  }

  let totalRecords = 0;
  const counts = {} as Record<TableName, number>;
  for (const table of SYNCED_TABLES) {
    counts[table] = 0;
  }

  for (const key of Object.keys(rawTables)) {
    const arr = rawTables[key];
    if (!Array.isArray(arr)) {
      return { ok: false, message: JSON_INVALID_FILE_COPY };
    }
    totalRecords += arr.length;
    if (totalRecords > JSON_IMPORT_MAX_RECORDS) {
      return { ok: false, message: JSON_TOO_MANY_RECORDS_COPY };
    }
    if ((SYNCED_TABLES as readonly string[]).includes(key)) {
      counts[key as TableName] = arr.length;
    }
  }

  return {
    ok: true,
    parsed: value,
    totalRecords,
    counts,
    summaryText: formatImportPreviewSummary(counts),
  };
}

async function parseJsonInWorker(text: string): Promise<{ ok: true; parsed: unknown } | { ok: false }> {
  if (typeof Worker === 'undefined') {
    try {
      return { ok: true, parsed: JSON.parse(text) as unknown };
    } catch {
      return { ok: false };
    }
  }

  return new Promise((resolve) => {
    let worker: Worker | null = null;
    try {
      worker = new Worker(new URL('./parse.worker.ts', import.meta.url), { type: 'module' });
    } catch {
      try {
        resolve({ ok: true, parsed: JSON.parse(text) as unknown });
      } catch {
        resolve({ ok: false });
      }
      return;
    }

    const cleanup = () => {
      worker?.terminate();
      worker = null;
    };

    worker.onmessage = (event: MessageEvent<ParseWorkerResponse>) => {
      const msg = event.data;
      cleanup();
      resolve(msg);
    };
    worker.onerror = () => {
      cleanup();
      resolve({ ok: false });
    };
    worker.postMessage(text);
  });
}

export async function prepareJsonImportFile(file: File): Promise<JsonPreviewResult> {
  if (file.size > JSON_IMPORT_MAX_FILE_BYTES) {
    return { ok: false, message: JSON_TOO_LARGE_COPY };
  }

  let text: string;
  try {
    text = await file.text();
  } catch {
    return { ok: false, message: JSON_INVALID_FILE_COPY };
  }

  if (text.length > JSON_IMPORT_MAX_FILE_BYTES) {
    return { ok: false, message: JSON_TOO_LARGE_COPY };
  }

  let parsed: unknown;
  if (file.size > JSON_IMPORT_WORKER_THRESHOLD_BYTES || text.length > JSON_IMPORT_WORKER_THRESHOLD_BYTES) {
    const res = await parseJsonInWorker(text);
    if (!res.ok) return { ok: false, message: JSON_INVALID_FILE_COPY };
    parsed = res.parsed;
  } else {
    try {
      parsed = JSON.parse(text) as unknown;
    } catch {
      return { ok: false, message: JSON_INVALID_FILE_COPY };
    }
  }

  return inspectParsedExport(parsed);
}

export function formatImportFailuresText(failures: readonly ImportFailure[]): string {
  return failures
    .map(
      (item) =>
        `${item.table}[${String(item.index)}] id=${item.id ?? 'none'}: ${item.message}`,
    )
    .join('\n');
}
