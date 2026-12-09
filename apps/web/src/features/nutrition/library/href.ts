/** The in-app URLs and return-link labels of the library. Pure and cycle-free. */
import { LIBRARY_COPY } from './copy';
import type { LibraryTab } from './routes';
import type { FoodsSearch } from './search';

const KEYS = ['q', 'archived', 'name', 'barcode', 'fixEntryId', 'returnTo'] as const;

/** Keeps every param the creator and the list use (never a raw URL value); each value is encoded once. */
export function libraryHref(tab: LibraryTab, id: string | null, search: FoodsSearch): string {
  const parts: string[] = [];
  for (const key of KEYS) {
    const value = search[key];
    if (value !== undefined && value !== '') parts.push(`${key}=${encodeURIComponent(value)}`);
  }
  const text = parts.join('&');
  return `/food/library/${tab}${id === null ? '' : `/${id}`}${text === '' ? '' : `?${text}`}`;
}

export interface BackLinkLabel {
  readonly label: string;
  readonly ariaLabel: string;
}

function pathnameOf(href: string): string {
  const end = href.search(/[?#]/);
  const raw = end === -1 ? href : href.slice(0, end);
  return raw.length > 1 && raw.endsWith('/') ? raw.slice(0, -1) : raw;
}

/**
 * Derives the visible label and accessible name of an editor's back link from a safe `returnTo` path so
 * the label matches where a tap lands (WCAG 2.4.4, NAV-1 P3).
 */
export function backLinkForReturnTo(returnTo: string): BackLinkLabel {
  const path = pathnameOf(returnTo);
  if (/^\/food\/\d{4}-\d{2}-\d{2}\/add$/.test(path)) {
    return {
      label: LIBRARY_COPY.backReturnAddLabel,
      ariaLabel: LIBRARY_COPY.backReturnAddAria,
    };
  }
  if (/^\/food\/\d{4}-\d{2}-\d{2}\/scan$/.test(path)) {
    return {
      label: LIBRARY_COPY.backReturnScanLabel,
      ariaLabel: LIBRARY_COPY.backReturnScanAria,
    };
  }
  if (/^\/food\/\d{4}-\d{2}-\d{2}\/ask-ai$/.test(path)) {
    return {
      label: LIBRARY_COPY.backReturnAskAiLabel,
      ariaLabel: LIBRARY_COPY.backReturnAskAiAria,
    };
  }
  if (path === '/food' || /^\/food\/\d{4}-\d{2}-\d{2}$/.test(path)) {
    return {
      label: LIBRARY_COPY.backReturnDiaryLabel,
      ariaLabel: LIBRARY_COPY.backReturnDiaryAria,
    };
  }
  if (path === '/food/library/foods') {
    return { label: LIBRARY_COPY.backLabel.foods, ariaLabel: LIBRARY_COPY.backAria.foods };
  }
  if (path === '/food/library/recipes') {
    return { label: LIBRARY_COPY.backLabel.recipes, ariaLabel: LIBRARY_COPY.backAria.recipes };
  }
  if (path === '/food/library/meals') {
    return { label: LIBRARY_COPY.backLabel.meals, ariaLabel: LIBRARY_COPY.backAria.meals };
  }
  return {
    label: LIBRARY_COPY.backReturnFallbackLabel,
    ariaLabel: LIBRARY_COPY.backReturnFallbackAria,
  };
}
