/**
 * Search params of the library routes (B5b-2), parsed by plain functions: they never throw, drop unknown values, cap
 * lengths and return every key their route owns (`undefined` when invalid), so a raw URL value can never reach a page.
 * Lazy (the page imports it): the eager `routes.tsx` only keeps string values and leaves the checks to the page.
 */
import { parseReturnTo } from '../returnTo';
import { isUuid } from './routes';

/** Longest text param accepted from a link. */
export const LIBRARY_PARAM_MAX = 200;

const DIGITS_RE = /^\d{1,32}$/u;
// C0 and C1 control characters.
// eslint-disable-next-line no-control-regex
const CONTROL_CHARS_RE = /[\u0000-\u001f\u007f-\u009f]/gu;

/** A string param: a string, or a finite number or boolean through `String()`, without control characters; empty is missing. */
function textParam(value: unknown): string | undefined {
  const typed = typeof value === 'boolean' || (typeof value === 'number' && Number.isFinite(value));
  const text = typed ? String(value) : value;
  const clean = typeof text === 'string' ? text.replace(CONTROL_CHARS_RE, '') : '';
  return clean.length > 0 ? clean : undefined;
}

export interface LibraryListSearch {
  readonly q?: string | undefined;
  /** `1` shows archived items too; any other value is ignored. */
  readonly archived?: '1' | undefined;
}

export interface FoodsSearch extends LibraryListSearch {
  readonly name?: string | undefined;
  readonly barcode?: string | undefined;
  readonly fixEntryId?: string | undefined;
  readonly returnTo?: string | undefined;
}

/** `?q=&archived=` of the recipes and meals lists. */
export function parseLibraryListSearch(search: Record<string, unknown>): LibraryListSearch {
  return {
    q: textParam(search['q'])?.slice(0, LIBRARY_PARAM_MAX),
    archived: textParam(search['archived']) === '1' ? '1' : undefined,
  };
}

/** `?q=&archived=` plus the creator's `?name=&barcode=&fixEntryId=&returnTo=` (`foods/new`). */
export function parseFoodsSearch(search: Record<string, unknown>): FoodsSearch {
  const barcode = textParam(search['barcode']);
  const fixEntryId = textParam(search['fixEntryId']);
  return {
    ...parseLibraryListSearch(search),
    name: textParam(search['name'])?.slice(0, LIBRARY_PARAM_MAX),
    barcode: barcode !== undefined && DIGITS_RE.test(barcode) ? barcode : undefined,
    fixEntryId: isUuid(fixEntryId) ? fixEntryId : undefined,
    returnTo: parseReturnTo(search['returnTo']),
  };
}
