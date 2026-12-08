/** The in-app URLs of the library. Pure (type imports only) so any library file can build one without a cycle. */
import type { LibraryTab } from './routes';
import type { FoodsSearch } from './search';

const KEYS = ['q', 'archived', 'name', 'barcode', 'fixEntryId', 'returnTo'] as const;

/** Keeps every param the creator and the list use (never a raw URL value); each value is encoded exactly once. */
export function libraryHref(tab: LibraryTab, id: string | null, search: FoodsSearch): string {
  const parts: string[] = [];
  for (const key of KEYS) {
    const value = search[key];
    if (value !== undefined && value !== '') parts.push(`${key}=${encodeURIComponent(value)}`);
  }
  const text = parts.join('&');
  return `/food/library/${tab}${id === null ? '' : `/${id}`}${text === '' ? '' : `?${text}`}`;
}
