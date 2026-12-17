import { availabilityProfileOf } from '@agrobridge/shared';

export type ExpectedDateLabelKey =
  | 'expectedDate.produced'
  | 'expectedDate.planting'
  | 'expectedDate.supplies';

/** Crop listings use the harvest window instead of this date. */
export function expectedDateLabelKey(category: string | null | undefined): ExpectedDateLabelKey {
  const profile = availabilityProfileOf(category);
  if (profile === 'produced') return 'expectedDate.produced';
  if (profile === 'planting') return 'expectedDate.planting';
  return 'expectedDate.supplies';
}

/**
 * The API rejects unknown fields. When the loaded product does not show the
 * new fields, they are sent only if the seller actually set them.
 */
export function expectedAvailabilityPayload(args: {
  apiSupportsFields: boolean;
  showExpectedDate: boolean;
  restockExpected: boolean;
  expectedAvailableAt: string;
}): { restockExpected?: boolean; expectedAvailableAt?: string | null } {
  const date = args.showExpectedDate ? args.expectedAvailableAt.trim() : '';
  const payload: { restockExpected?: boolean; expectedAvailableAt?: string | null } = {};
  if (args.apiSupportsFields || args.restockExpected) {
    payload.restockExpected = args.restockExpected;
  }
  if (args.showExpectedDate && (args.apiSupportsFields || date)) {
    payload.expectedAvailableAt = date || null;
  }
  return payload;
}
