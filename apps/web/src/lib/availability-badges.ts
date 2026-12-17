import {
  expectedDateApplies,
  preorderLabelKey,
  publicExpectedAvailableAt,
  publicHarvestStatus,
  restockLabelKey,
  type HarvestStatus,
  type PreorderLabelKey,
  type RestockLabelKey,
} from '@agrobridge/shared';

export type AvailabilityBadgeInput = {
  status: string | null | undefined;
  category: string | null | undefined;
  preorderEnabled?: boolean | null;
  restockExpected?: boolean | null;
  expectedAvailableAt?: string | null;
};

export type AvailabilityBadgeParts = {
  status: HarvestStatus | null;
  preorder: { labelKey: PreorderLabelKey; expectedAt: string | null } | null;
  restock: { labelKey: RestockLabelKey; expectedAt: string | null } | null;
};

/**
 * Status chip first, then the pre-order line, then "Seller expects…" (only
 * under Sold out, and only when pre-order is off). Growing is never shown
 * outside crop categories, and a past expected date is never shown.
 */
export function availabilityBadgeParts(
  input: AvailabilityBadgeInput,
  now: Date = new Date(),
): AvailabilityBadgeParts {
  const status = publicHarvestStatus(input.category, input.status);
  const expectedAt = expectedDateApplies(input.category)
    ? publicExpectedAvailableAt(input.expectedAvailableAt ?? null, now)
    : null;
  const preorderEnabled = input.preorderEnabled === true;
  return {
    status,
    preorder: preorderEnabled ? { labelKey: preorderLabelKey(input.category), expectedAt } : null,
    restock:
      !preorderEnabled && status === 'soldOut' && input.restockExpected === true
        ? { labelKey: restockLabelKey(input.category), expectedAt }
        : null,
  };
}

/** The expected date is a calendar day stored as UTC midnight; show that day everywhere. */
export function formatExpectedDate(value: string, locale: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return '';
  return new Intl.DateTimeFormat(locale, { dateStyle: 'medium', timeZone: 'UTC' }).format(date);
}

export function hasAvailabilityBadges(parts: AvailabilityBadgeParts): boolean {
  return Boolean(parts.status || parts.preorder || parts.restock);
}
