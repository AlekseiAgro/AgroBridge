export const CATALOG_PAGE_SIZE = 10;

export type CatalogFilterParams = {
  q?: string;
  category?: string;
  region?: string;
  harvestStatus?: string;
  preorder?: string;
  inSeason?: string;
};

export function catalogTotalPages(totalItems: number, pageSize = CATALOG_PAGE_SIZE): number {
  if (totalItems <= 0) {
    return 1;
  }
  return Math.ceil(totalItems / pageSize);
}

export function resolveCatalogPage(
  raw: string | undefined,
  totalItems: number,
  pageSize = CATALOG_PAGE_SIZE,
): number {
  const totalPages = catalogTotalPages(totalItems, pageSize);
  if (!raw || !/^[1-9]\d*$/.test(raw)) {
    return 1;
  }

  const page = Number(raw);
  if (!Number.isSafeInteger(page) || page < 1) {
    return 1;
  }

  return Math.min(page, totalPages);
}

export function sliceCatalogPage<T>(
  items: readonly T[],
  page: number,
  pageSize = CATALOG_PAGE_SIZE,
): T[] {
  const start = (page - 1) * pageSize;
  return items.slice(start, start + pageSize);
}

export function catalogPageHref(page: number, filters: CatalogFilterParams): string {
  const params = new URLSearchParams();
  if (filters.q) params.set('q', filters.q);
  if (filters.category) params.set('category', filters.category);
  if (filters.region) params.set('region', filters.region);
  if (filters.harvestStatus) params.set('harvestStatus', filters.harvestStatus);
  if (filters.preorder === 'true') params.set('preorder', 'true');
  if (filters.inSeason === 'true') params.set('inSeason', 'true');
  if (page > 1) params.set('page', String(page));
  const query = params.toString();
  return query ? `/catalog?${query}` : '/catalog';
}
