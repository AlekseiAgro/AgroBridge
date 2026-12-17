import {
  buildCatalogSearchIndex,
  catalogListingMatchesQuery,
  type CatalogSearchIndex,
  type CatalogSearchListing,
} from '@agrobridge/shared';
import { embeddedCatalogCategoryLabels } from './catalog-category-labels.embedded';

let cached: CatalogSearchIndex | null = null;

/**
 * Category and group names compiled into this package.
 * The production image does not contain the web translation files.
 * The index is initialized lazily and reused for the lifetime of the process.
 */
export function catalogSearchIndex(): CatalogSearchIndex {
  if (cached) return cached;
  cached = buildCatalogSearchIndex(embeddedCatalogCategoryLabels);
  return cached;
}

export function listingMatchesCatalogQuery(
  query: string,
  listing: CatalogSearchListing,
  locale?: string | null,
): boolean {
  return catalogListingMatchesQuery(query, listing, catalogSearchIndex(), locale);
}
