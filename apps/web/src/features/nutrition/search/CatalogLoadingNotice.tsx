/**
 * "Food database is loading…" for the food picker and the Multi-Add review (CATALOG-NOTICE): the same info `Banner` as
 * Add Food's Search, whose `role="status"` announces it once. When it shows is {@link showCatalogLoadingNotice}.
 */
import { Banner } from '@/ui/Banner';
import { CATALOG_LOADING_SHORT_TEXT } from './catalogBanner';

export function CatalogLoadingNotice() {
  return <Banner variant="info">{CATALOG_LOADING_SHORT_TEXT}</Banner>;
}
