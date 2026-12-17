import { isOrderableNow, resolveRfqPreorder } from '@agrobridge/shared';

/**
 * blocked: no quote form (Sold out without pre-order).
 * current: ordinary request for stock on hand.
 * future: pre-order request only; the listing cannot be ordered now.
 * choice: buyer picks current stock or future supply.
 */
export type QuoteRequestMode = 'blocked' | 'current' | 'future' | 'choice';

export function quoteRequestMode(product: {
  harvestStatus: string | null | undefined;
  preorderEnabled: boolean | null | undefined;
}): QuoteRequestMode {
  // An API without pre-order requests still rejects every Sold out request.
  if (product.harvestStatus === 'soldOut' && !apiSupportsPreorderRequests(product)) {
    return 'blocked';
  }
  const preorderEnabled = product.preorderEnabled === true;
  const decision = resolveRfqPreorder({
    harvestStatus: product.harvestStatus ?? null,
    preorderEnabled,
  });
  if (!decision.allowed) return 'blocked';
  if (!preorderEnabled) return 'current';
  return isOrderableNow(product.harvestStatus ?? null) ? 'choice' : 'future';
}

/**
 * The API rejects unknown request fields, so `isPreorder` is only sent once
 * the product payload shows the API knows about pre-order requests.
 */
export function apiSupportsPreorderRequests(product: object): boolean {
  return 'expectedAvailableAt' in product;
}

export type RfqRequestPayload = {
  productId: string;
  quantity: string;
  unit?: string;
  message: string;
  isPreorder?: boolean;
};

export function buildRfqRequestPayload(args: {
  productId: string;
  quantity: string;
  unit?: string;
  message: string;
  mode: Exclude<QuoteRequestMode, 'blocked'>;
  futureSupplyChosen: boolean;
  preorderRequestsSupported: boolean;
  legacyPreorderPrefix: string;
}): RfqRequestPayload {
  const isPreorder =
    args.mode === 'future' || (args.mode === 'choice' && args.futureSupplyChosen);
  const base = { productId: args.productId, quantity: args.quantity, unit: args.unit };
  if (args.preorderRequestsSupported) {
    return { ...base, message: args.message, isPreorder };
  }
  return {
    ...base,
    message: isPreorder
      ? [`[Pre-order] ${args.legacyPreorderPrefix}`, args.message].filter(Boolean).join('\n')
      : args.message,
  };
}
