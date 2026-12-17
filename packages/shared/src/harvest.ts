import {
  availabilityProfileOf,
  CATALOG_CATEGORIES,
  categoryHasMarketOpportunity,
  isSupplyCategory,
  type AvailabilityProfile,
} from './catalog-taxonomy';
import type { RatingSummary } from './rating';

/**
 * How a category relates to the seasons. Crops are harvested. Planting
 * material is sold by planting season but is not harvested. Produced goods,
 * supplies and equipment have no season or harvest plan. Pre-order is
 * independent of seasonality and available in every category.
 */
export type CategorySeasonality = 'harvest' | 'planting' | 'none';

function hasNoCategory(category: string | null | undefined): boolean {
  return !category;
}

export function categorySeasonality(category: string | null | undefined): CategorySeasonality {
  // A draft without a category keeps every field until a category is chosen.
  if (hasNoCategory(category)) return 'harvest';
  const profile = availabilityProfileOf(category);
  if (profile === 'crop') return 'harvest';
  if (profile === 'planting') return 'planting';
  return 'none';
}

/** Harvest window and forecast volume apply (crops only). */
export function hasHarvestPlanning(category: string | null | undefined): boolean {
  return categorySeasonality(category) === 'harvest';
}

/** Season months apply: harvest season for crops, planting season for planting material. */
export function hasSeasonMonths(category: string | null | undefined): boolean {
  return categorySeasonality(category) !== 'none';
}

/** Growing describes genuine cultivation, so only crop categories offer it. */
export function allowsGrowing(category: string | null | undefined): boolean {
  return hasNoCategory(category) || availabilityProfileOf(category) === 'crop';
}

/** Selectable categories that offer season months but no harvest plan. */
export const PLANTING_SEASON_CATEGORY_IDS: readonly string[] = CATALOG_CATEGORIES.filter(
  (category) => category.availabilityProfile === 'planting',
).map((category) => category.id);

export type PreorderLabelKey =
  | 'preorderLabel.crop'
  | 'preorderLabel.produced'
  | 'preorderLabel.wine'
  | 'preorderLabel.planting'
  | 'preorderLabel.supplies'
  | 'preorderLabel.generic';

/** Message key (in the `harvest` namespace) naming what a pre-order is for. */
export function preorderLabelKey(category: string | null | undefined): PreorderLabelKey {
  if (hasNoCategory(category)) return 'preorderLabel.generic';
  const profile: AvailabilityProfile = availabilityProfileOf(category);
  if (profile === 'produced' && category === 'wine') return 'preorderLabel.wine';
  return profile === 'legacy' ? 'preorderLabel.generic' : `preorderLabel.${profile}`;
}

export type RestockLabelKey =
  | 'restockLabel.crop'
  | 'restockLabel.produced'
  | 'restockLabel.planting'
  | 'restockLabel.supplies';

/** Message key (in the `harvest` namespace) for the "Seller expects…" line. */
export function restockLabelKey(category: string | null | undefined): RestockLabelKey {
  if (hasNoCategory(category)) return 'restockLabel.supplies';
  const profile = availabilityProfileOf(category);
  return profile === 'legacy' ? 'restockLabel.supplies' : `restockLabel.${profile}`;
}

export type HarvestPlanFields<TDate = string | Date | null> = {
  seasonMonths: readonly number[];
  harvestStartAt: TDate;
  harvestEndAt: TDate;
  forecastQuantity: number | null;
  preorderEnabled: boolean;
};

/**
 * The harvest plan a listing shows and acts on for its category. Stored values
 * that do not apply to the category are kept in the database but never shown
 * or filtered on. Pre-order is left as given; `effectivePreorderEnabled`
 * decides whether a stored pre-order is shown.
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
  } as T;
}

export type SupplyPreorderFields = {
  category: string | null | undefined;
  preorderEnabled: boolean | null | undefined;
  /** Left out means unconfirmed, so a query that does not select it can only hide a supply pre-order. */
  supplyPreorderConfirmedCategory?: string | null;
};

/**
 * Whether buyers see and can use a listing's pre-order. Supply pre-orders were
 * hidden before pre-order applied to every category, so a stored flag on a
 * supply listing counts only once the seller has turned it on for that exact
 * category. Comparing with the current category means a category change made
 * outside the seller save (such as a raw SQL script) cannot carry it over.
 */
export function effectivePreorderEnabled(product: SupplyPreorderFields): boolean {
  if (product.preorderEnabled !== true) return false;
  if (!isSupplyCategory(product.category)) return true;
  return (
    product.supplyPreorderConfirmedCategory != null &&
    product.supplyPreorderConfirmedCategory === product.category
  );
}

/**
 * The supply category a seller save records as confirmed for pre-order, or
 * null. Only an explicit `preorderEnabled: true` on a save that keeps the
 * category (or creates the listing) confirms: a pre-order checked for another
 * category never carries over, so moving into a supply category takes a second
 * save that turns Pre-order on.
 */
export function nextSupplyPreorderConfirmation(args: {
  previous: SupplyPreorderFields | null;
  nextCategory: string | null | undefined;
  nextPreorderEnabled: boolean;
  requestedPreorderEnabled: boolean | undefined;
}): string | null {
  const nextCategory = args.nextCategory ?? null;
  if (!args.nextPreorderEnabled || !nextCategory || !isSupplyCategory(nextCategory)) return null;
  const previous = args.previous;
  if (previous && (previous.category ?? null) !== nextCategory) return null;
  if (previous && effectivePreorderEnabled(previous)) return nextCategory;
  return args.requestedPreorderEnabled === true ? nextCategory : null;
}

export type HarvestPlanField = 'seasonMonths' | 'harvestDates' | 'forecastQuantity';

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
  return conflicts;
}

export function harvestPlanUnavailableMessage(category: string | null | undefined): string {
  return categorySeasonality(category) === 'planting'
    ? 'Harvest dates and forecast volume are not available for seeds and planting material. Use season months for the planting season.'
    : 'Season months, harvest dates and forecast volume are only available for crops.';
}

/**
 * Market opportunity (buyer demand and export markets) is a per-category
 * setting, independent of availability profile, Growing and harvest or
 * production planning.
 */
export function hasMarketOpportunity(category: string | null | undefined): boolean {
  return categoryHasMarketOpportunity(category);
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
 * Statuses a seller may choose for a category. Only crops are grown, so every
 * other profile uses the same field as "Availability" without `growing`.
 */
export function harvestStatusesForCategory(
  category: string | null | undefined,
): readonly HarvestStatus[] {
  return allowsGrowing(category)
    ? HARVEST_STATUSES
    : HARVEST_STATUSES.filter((status) => status !== 'growing');
}

export function isHarvestStatusAllowedForCategory(
  status: string | null | undefined,
  category: string | null | undefined,
): status is HarvestStatus {
  if (!status || !isHarvestStatus(status)) return false;
  return harvestStatusesForCategory(category).includes(status);
}

/**
 * Notify Me is offered only while the listing cannot be ordered and has no
 * pre-order; otherwise the buyer can already send a request. `preorderEnabled`
 * is the pre-order buyers see (`effectivePreorderEnabled` for a stored row).
 */
export function isWatchEligible(product: {
  category: string | null | undefined;
  harvestStatus: string | null | undefined;
  preorderEnabled: boolean | null | undefined;
}): boolean {
  if (product.preorderEnabled === true) return false;
  const status = publicHarvestStatus(product.category, product.harvestStatus);
  return status === 'soldOut' || status === 'growing';
}

/**
 * The status buyers see. A stored `growing` on a category that is not grown
 * (kept from before availability profiles) is shown as no status; the owner
 * still sees and can correct the stored value.
 */
export function publicHarvestStatus(
  category: string | null | undefined,
  status: string | null | undefined,
): HarvestStatus | null {
  if (!status || !isHarvestStatus(status)) return null;
  if (status === 'growing' && !allowsGrowing(category)) return null;
  return status;
}

/** Available or Limited stock: buyers can order from what the seller has now. */
export function isOrderableNow(status: string | null | undefined): boolean {
  return status === 'available' || status === 'limited';
}

export type RfqPreorderDecision = { allowed: false } | { allowed: true; isPreorder: boolean };

/**
 * Whether a quote request may be sent and whether it is a pre-order. Sold out
 * without pre-order is blocked. With pre-order on, a listing that cannot be
 * ordered now only takes pre-order requests; one with stock lets the buyer
 * choose. Without pre-order, a request is never a pre-order.
 */
export function resolveRfqPreorder(args: {
  harvestStatus: string | null | undefined;
  preorderEnabled: boolean;
  requested?: boolean;
}): RfqPreorderDecision {
  if (!args.preorderEnabled) {
    return args.harvestStatus === 'soldOut'
      ? { allowed: false }
      : { allowed: true, isPreorder: false };
  }
  if (!isOrderableNow(args.harvestStatus)) return { allowed: true, isPreorder: true };
  return { allowed: true, isPreorder: args.requested === true };
}

/**
 * Crops plan with the harvest window instead. A date stored before a change to a
 * crop category is kept but not shown.
 */
export function expectedDateApplies(category: string | null | undefined): boolean {
  return !hasHarvestPlanning(category);
}

/** The expected date buyers see: only while it is still in the future. */
export function publicExpectedAvailableAt(
  value: string | Date | null | undefined,
  now: Date = new Date(),
): string | null {
  if (!value) return null;
  const date = typeof value === 'string' ? new Date(value) : value;
  if (Number.isNaN(date.getTime()) || date.getTime() <= now.getTime()) return null;
  return date.toISOString();
}

export const AVAILABILITY_PROMPTS = [
  'noStatus',
  'growingNotUsed',
  'pastHarvestWindow',
  'confirmCultivation',
  'pastExpectedDate',
] as const;
export type AvailabilityPrompt = (typeof AVAILABILITY_PROMPTS)[number];

function isPast(value: string | Date | null | undefined, now: Date): boolean {
  if (!value) return false;
  const time = (typeof value === 'string' ? new Date(value) : value).getTime();
  return !Number.isNaN(time) && time <= now.getTime();
}

/**
 * The one private notice a seller sees for a listing's availability, most
 * important first. Computed from the stored values; buyers never see it.
 */
export function availabilityPrompt(
  listing: {
    category: string | null | undefined;
    harvestStatus: string | null | undefined;
    seasonMonths?: readonly number[] | null;
    harvestStartAt?: string | Date | null;
    harvestEndAt?: string | Date | null;
    forecastQuantity?: number | null;
    expectedAvailableAt?: string | Date | null;
  },
  now: Date = new Date(),
): AvailabilityPrompt | null {
  if (!listing.harvestStatus) return 'noStatus';
  const growing = listing.harvestStatus === 'growing';
  if (growing && !allowsGrowing(listing.category)) return 'growingNotUsed';
  const crop = Boolean(listing.category) && hasHarvestPlanning(listing.category);
  if (crop && growing && isPast(listing.harvestEndAt, now)) return 'pastHarvestWindow';
  const hasPlanData =
    (listing.seasonMonths?.length ?? 0) > 0 ||
    Boolean(listing.harvestStartAt) ||
    Boolean(listing.harvestEndAt) ||
    listing.forecastQuantity != null;
  if (crop && growing && !hasPlanData) return 'confirmCultivation';
  if (expectedDateApplies(listing.category) && isPast(listing.expectedAvailableAt, now)) {
    return 'pastExpectedDate';
  }
  return null;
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

export const WATCH_DELIVERY_STATUSES = [
  'armed',
  'pending',
  'sending',
  'sent',
  'failed',
  'skipped',
] as const;
export type WatchDeliveryStatus = (typeof WATCH_DELIVERY_STATUSES)[number];
export type WatchEventType = 'available' | 'preorder';

/** Harvest-alert watch owned by the current user, in any delivery state. */
export type HarvestWatchItem = {
  id: string;
  productId: string;
  productTitle: string;
  category: string | null;
  harvestStatus: HarvestStatus | null;
  preorderEnabled: boolean;
  createdAt: string;
  deliveryStatus: WatchDeliveryStatus;
  /** When the alert email for the current cycle was sent. */
  notifiedAt: string | null;
  /** A terminal watch on a listing that is eligible again can be re-armed. */
  canRewatch: boolean;
  restockExpected: boolean;
  /** Only while it is in the future. */
  expectedAvailableAt: string | null;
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

export type HarvestWatchDeliveryCounts = Record<WatchDeliveryStatus, number>;

export type HarvestWatchFailedDelivery = {
  id: string;
  productId: string;
  productTitle: string;
  buyerDisplayName: string | null;
  eventType: WatchEventType | null;
  lastErrorClass: string | null;
  attempts: number;
  manualRetryUsed: boolean;
  lastAttemptAt: string | null;
  failedAt: string | null;
  retryAllowed: boolean;
};

export type HarvestWatchDeliveryOverview = {
  counts: HarvestWatchDeliveryCounts;
  failed: HarvestWatchFailedDelivery[];
  deliveryDisabled: boolean;
};
