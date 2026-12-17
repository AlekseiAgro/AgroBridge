import { isWatchEligible, type HarvestWatchItem } from '@agrobridge/shared';

export type WatchListState =
  { kind: 'active' } | { kind: 'notified'; at: string } | { kind: 'failed' } | { kind: 'none' };

/** Older APIs omit delivery fields; their rows show no delivery line. */
export function watchListState(
  item: Pick<HarvestWatchItem, 'deliveryStatus' | 'notifiedAt'> | Partial<HarvestWatchItem>,
): WatchListState {
  switch (item.deliveryStatus) {
    case 'armed':
    case 'pending':
    case 'sending':
      return { kind: 'active' };
    case 'sent':
      return item.notifiedAt ? { kind: 'notified', at: item.notifiedAt } : { kind: 'none' };
    case 'failed':
      return { kind: 'failed' };
    default:
      return { kind: 'none' };
  }
}

/** The buyer can still stop an existing watch after the listing became orderable. */
export function showWatchSection(product: {
  category: string | null | undefined;
  harvestStatus: string | null | undefined;
  preorderEnabled: boolean | null | undefined;
  watching?: boolean | null;
}): boolean {
  return isWatchEligible(product) || Boolean(product.watching);
}

export function isWatchNotNeededResponse(status: number): boolean {
  return status === 409;
}
