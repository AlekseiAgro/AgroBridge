import { ForbiddenException } from '@nestjs/common';

/** Stable API message when a buyer tries to trade on an example listing. */
export const DEMO_LISTING_REJECTION =
  'This listing is an example and is not a real offer.';

export function recordIsDemo(
  record:
    | { isDemo?: boolean | null; farm?: { isDemo?: boolean | null } | null }
    | null
    | undefined,
): boolean {
  if (!record) return false;
  return record.isDemo === true || record.farm?.isDemo === true;
}

export function rejectDemoListing(isDemo: boolean): void {
  if (isDemo) {
    throw new ForbiddenException(DEMO_LISTING_REJECTION);
  }
}
