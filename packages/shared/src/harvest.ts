import { isSupplyCategory } from './catalog-taxonomy';
import type { RatingSummary } from './rating';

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
