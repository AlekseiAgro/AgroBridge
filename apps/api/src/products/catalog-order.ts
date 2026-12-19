import { recordIsDemo } from '../demo-data/demo-listing.guard';

export type CatalogOrderRow = {
  id: string;
  createdAt: Date;
  isDemo?: boolean | null;
  farm?: { isDemo?: boolean | null } | null;
};

/**
 * Public catalog order: real listings first, then DEMO listings.
 * Each group is newest original creation first. Equal timestamps use id DESC.
 * DEMO means product.isDemo or farm.isDemo.
 */
export function compareCatalogListings(left: CatalogOrderRow, right: CatalogOrderRow): number {
  const leftDemo = recordIsDemo(left) ? 1 : 0;
  const rightDemo = recordIsDemo(right) ? 1 : 0;
  if (leftDemo !== rightDemo) {
    return leftDemo - rightDemo;
  }

  const created = right.createdAt.getTime() - left.createdAt.getTime();
  if (created !== 0) {
    return created;
  }

  return right.id.localeCompare(left.id);
}

export function sortCatalogListings<T extends CatalogOrderRow>(rows: readonly T[]): T[] {
  return [...rows].sort(compareCatalogListings);
}
