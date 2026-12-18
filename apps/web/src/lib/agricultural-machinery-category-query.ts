import {
  GEORGIA_REGIONS,
  hasSeasonMonths,
  isHarvestStatusAllowedForCategory,
} from '@agrobridge/shared';

const QUERY_MAX = 120;

export type AgriculturalMachineryFilterInput = {
  q?: string | string[];
  region?: string | string[];
  harvestStatus?: string | string[];
  preorder?: string | string[];
  inSeason?: string | string[];
  category?: string | string[];
};

export type AgriculturalMachineryCategoryQuery = {
  q: string;
  region: string;
  harvestStatus: string;
  preorder: boolean;
  inSeason: boolean;
  hasFilters: boolean;
  /** Query string for `/categories/agriculturalMachinery`, without a category parameter. */
  pageQuery: string;
  /** Query string for `/products`, always restricted to agriculturalMachinery. */
  apiQuery: string;
};

function first(value: string | string[] | undefined): string {
  const raw = Array.isArray(value) ? value[0] : value;
  return typeof raw === 'string' ? raw.trim() : '';
}

/**
 * Filters for the Agricultural machinery category page. Unknown values are dropped.
 * A `category` parameter cannot move the page off agriculturalMachinery.
 * Supplies and equipment have no growing status and no season filter.
 */
export function agriculturalMachineryCategoryQuery(input: AgriculturalMachineryFilterInput): AgriculturalMachineryCategoryQuery {
  const q = first(input.q).slice(0, QUERY_MAX);
  const regionRaw = first(input.region);
  const region = (GEORGIA_REGIONS as readonly string[]).includes(regionRaw) ? regionRaw : '';
  const statusRaw = first(input.harvestStatus);
  const harvestStatus = isHarvestStatusAllowedForCategory(statusRaw, 'agriculturalMachinery') ? statusRaw : '';
  const preorder = first(input.preorder) === 'true';
  const inSeason = hasSeasonMonths('agriculturalMachinery') && first(input.inSeason) === 'true';

  const page = new URLSearchParams();
  if (q) page.set('q', q);
  if (region) page.set('region', region);
  if (harvestStatus) page.set('harvestStatus', harvestStatus);
  if (preorder) page.set('preorder', 'true');
  if (inSeason) page.set('inSeason', 'true');

  const api = new URLSearchParams(page);
  api.set('category', 'agriculturalMachinery');

  return {
    q,
    region,
    harvestStatus,
    preorder,
    inSeason,
    hasFilters: page.toString().length > 0,
    pageQuery: page.toString(),
    apiQuery: api.toString(),
  };
}
