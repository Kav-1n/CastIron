/**
 * Pure, dependency-free URL search parser for `/diagnostics` (`?level=&area=`).
 * Kept in its own leaf module (no dynamic `import()`) so sharing it between `routes.ts` and
 * `DiagnosticsPage.tsx` never splits `routes.ts` and its preload map into an extra entry chunk.
 */
import { LOG_LEVELS, type LogLevel } from '@/lib/log';

const SEARCH_AREA_MAX = 64;

export interface DiagnosticsSearch {
  readonly level?: LogLevel | undefined;
  readonly area?: string | undefined;
}

export function parseDiagnosticsSearch(search: Record<string, unknown>): DiagnosticsSearch {
  const rawLevel = search['level'];
  const level =
    typeof rawLevel === 'string' && (LOG_LEVELS as readonly string[]).includes(rawLevel)
      ? (rawLevel as LogLevel)
      : undefined;

  const rawArea = search['area'];
  const areaText =
    typeof rawArea === 'string'
      ? rawArea
      : typeof rawArea === 'number' && Number.isFinite(rawArea)
        ? String(rawArea)
        : undefined;
  const trimmedArea = areaText?.trim().slice(0, SEARCH_AREA_MAX);

  return {
    level,
    area: trimmedArea && trimmedArea.length > 0 ? trimmedArea : undefined,
  };
}
