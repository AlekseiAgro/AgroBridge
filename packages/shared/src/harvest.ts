import { canonicalProductCategory, isSupplyCategory } from './catalog-taxonomy';
import type { RatingSummary } from './rating';

/**
 * How a category relates to the seasons. Produce is harvested. Planting
 * material is sold by planting season but is not harvested. Other supplies
 * and equipment have no season, harvest plan or pre-order.
 */
export type CategorySeasonality = 'harvest' | 'planting' | 'none';

const PLANTING_SEASON_CATEGORIES: ReadonlySet<string> = new Set(['seeds']);

export function categorySeasonality(category: string | null | undefined): CategorySeasonality {
  if (!isSupplyCategory(category)) return 'harvest';
  return PLANTING_SEASON_CATEGORIES.has(canonicalProductCategory(category ?? ''))
    ? 'planting'
    : 'none';
}

/** Harvest window, forecast volume, pre-orders and export opportunity apply. */
export function hasHarvestPlanning(category: string | null | undefined): boolean {
  return categorySeasonality(category) === 'harvest';
}

/** Season months apply: harvest season for produce, planting season for planting material. */
export function hasSeasonMonths(category: string | null | undefined): boolean {
  return categorySeasonality(category) !== 'none';
}

/** Selectable categories that offer season months but no harvest plan. */
export const PLANTING_SEASON_CATEGORY_IDS: readonly string[] = [...PLANTING_SEASON_CATEGORIES];

export type HarvestPlanFields<TDate = string | Date | null> = {
  seasonMonths: readonly number[];
  harvestStartAt: TDate;
  harvestEndAt: TDate;
  forecastQuantity: number | null;
  preorderEnabled: boolean;
};

/**
 * The harvest plan a listing shows and acts on for its category. Stored values
 * that do not apply to the category are kept in the database but never shown,
 * filtered on or notified about.
 */
export function effectiveHarvestPlan<T extends HarvestPlanFields<unknown>>(
  category: string | null | undefined,
  fields: T,
): T {
  const seasonality = categorySeasonality(category);
  if (seasonality === 'harvest') return fields;
  return {
    ...fields,
    seasonMonths: seasonality === 'planting' ? fields.seasonMonths : [],
    harvestStartAt: null,
    harvestEndAt: null,
    forecastQuantity: null,
    preorderEnabled: false,
  } as T;
}

export type HarvestPlanField = 'seasonMonths' | 'harvestDates' | 'forecastQuantity' | 'preorder';

function timeOf(value: string | Date | null | undefined): number | null {
  if (!value) return null;
  const time = (typeof value === 'string' ? new Date(value) : value).getTime();
  return Number.isNaN(time) ? null : time;
}

function sameMonths(a: readonly number[], b: readonly number[]): boolean {
  const left = [...a].sort((x, y) => x - y);
  const right = [...b].sort((x, y) => x - y);
  return left.length === right.length && left.every((month, index) => month === right[index]);
}

/**
 * Harvest-plan fields that a save would newly set although the category does
 * not offer them. Values already stored on the listing are not reported, so an
 * existing listing can still be saved unchanged.
 */
export function harvestPlanCategoryConflicts(args: {
  category: string | null | undefined;
  next: HarvestPlanFields;
  previous?: HarvestPlanFields;
}): HarvestPlanField[] {
  const seasonality = categorySeasonality(args.category);
  if (seasonality === 'harvest') return [];
  const { next, previous } = args;
  const conflicts: HarvestPlanField[] = [];
  if (
    seasonality === 'none' &&
    next.seasonMonths.length > 0 &&
    !(previous && sameMonths(next.seasonMonths, previous.seasonMonths))
  ) {
    conflicts.push('seasonMonths');
  }
  const start = timeOf(next.harvestStartAt);
  const end = timeOf(next.harvestEndAt);
  if (
    (start !== null && start !== timeOf(previous?.harvestStartAt)) ||
    (end !== null && end !== timeOf(previous?.harvestEndAt))
  ) {
    conflicts.push('harvestDates');
  }
  if (next.forecastQuantity != null && next.forecastQuantity !== previous?.forecastQuantity) {
    conflicts.push('forecastQuantity');
  }
  if (next.preorderEnabled && !previous?.preorderEnabled) {
    conflicts.push('preorder');
  }
  return conflicts;
}

export function harvestPlanUnavailableMessage(category: string | null | undefined): string {
  return categorySeasonality(category) === 'planting'
    ? 'Harvest dates, forecast volume and pre-orders are not available for seeds and planting material. Use season months for the planting season.'
    : 'Season months, harvest dates, forecast volume and pre-orders are not available for supplies and equipment.';
}

/**
 * Export-market opportunity signals rest on harvest timing and produce
 * demand, so they apply to agricultural products only.
 */
export function hasMarketOpportunity(category: string | null | undefined): boolean {
  return hasHarvestPlanning(category);
}

export const HARVEST_STATUSES = [
  'growing',
  'available',
  'limited',
  'soldOut',
] as const;
export type HarvestStatus = (typeof HARVEST_STATUSES)[number];

export function isHarvestStatus(value: string): value is HarvestStatus {
  return (HARVEST_STATUSES as readonly string[]).includes(value);
}

/**
 * Statuses a seller may choose for a category. Supplies and equipment are not
 * grown, so they use the same field as "Availability" without `growing`.
 */
export function harvestStatusesForCategory(
  category: string | null | undefined,
): readonly HarvestStatus[] {
  return isSupplyCategory(category)
    ? HARVEST_STATUSES.filter((status) => status !== 'growing')
    : HARVEST_STATUSES;
}

export function isHarvestStatusAllowedForCategory(
  status: string | null | undefined,
  category: string | null | undefined,
): status is HarvestStatus {
  if (!status || !isHarvestStatus(status)) return false;
  return harvestStatusesForCategory(category).includes(status);
}

/**
 * Pre-order is a capability, not a harvest status.
 * When current stock is available, use the additive "Pre-order available" label
 * so it does not look like a competing status.
 */
export function harvestPreorderMessageKey(
  status: HarvestStatus | null | undefined,
): 'filterPreorder' | 'preorderBadge' {
  return status === 'available' ? 'filterPreorder' : 'preorderBadge';
}

/** Calendar months 1–12 used for seasonal availability. */
export const SEASON_MONTHS = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12] as const;
export type SeasonMonth = (typeof SEASON_MONTHS)[number];

export function isSeasonMonth(value: number): value is SeasonMonth {
  return Number.isInteger(value) && value >= 1 && value <= 12;
}

export function normalizeSeasonMonths(values: unknown): SeasonMonth[] {
  if (!Array.isArray(values)) return [];
  const unique = new Set<SeasonMonth>();
  for (const value of values) {
    const month = typeof value === 'number' ? value : Number(value);
    if (isSeasonMonth(month)) unique.add(month);
  }
  return [...unique].sort((a, b) => a - b);
}

export type ProductHarvest = {
  seasonMonths: SeasonMonth[];
  harvestStartAt: string | null;
  harvestEndAt: string | null;
  forecastQuantity: number | null;
  harvestStatus: HarvestStatus | null;
  preorderEnabled: boolean;
};

export type HarvestWatchStatus = {
  watching: boolean;
  productId: string;
};

/** Active harvest-alert watch owned by the current user. */
export type HarvestWatchItem = {
  id: string;
  productId: string;
  productTitle: string;
  harvestStatus: HarvestStatus | null;
  preorderEnabled: boolean;
  createdAt: string;
  imageUrl: string | null;
  owner: {
    id: string;
    displayName: string | null;
  };
  sellerRating: RatingSummary;
  farm: {
    id: string;
    name: string;
    region: string | null;
    verified: boolean;
  } | null;
};
