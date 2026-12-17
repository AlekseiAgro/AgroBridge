import { readFileSync } from 'fs';
import { join } from 'path';
import type { RfqSummary } from '@agrobridge/shared';
import {
  expectedAvailabilityPayload,
  expectedDateLabelKey,
} from '../../../web/src/lib/expected-availability';
import {
  apiSupportsPreorderRequests,
  buildRfqRequestPayload,
  quoteRequestMode,
} from '../../../web/src/lib/quote-request-mode';
import { filterRfqsForCabinet } from '../../../web/src/lib/rfq-cabinet-filters';

const WEB_SRC = join(__dirname, '../../../web/src');
const readWeb = (path: string) => readFileSync(join(WEB_SRC, path), 'utf8');
const LOCALES = ['en', 'ka', 'ru', 'de', 'fr', 'it', 'es'];

describe('quote request mode on the product page', () => {
  it.each([
    ['available', false, 'current'],
    ['limited', false, 'current'],
    ['growing', false, 'current'],
    [null, false, 'current'],
    ['soldOut', false, 'blocked'],
    ['available', true, 'choice'],
    ['limited', true, 'choice'],
    ['growing', true, 'future'],
    [null, true, 'future'],
    ['soldOut', true, 'future'],
  ] as const)('%s with pre-order %s → %s', (harvestStatus, preorderEnabled, mode) => {
    expect(quoteRequestMode({ harvestStatus, preorderEnabled, expectedAvailableAt: null })).toBe(
      mode,
    );
  });

  it('keeps Sold out blocked against an API without pre-order requests', () => {
    expect(quoteRequestMode({ harvestStatus: 'soldOut', preorderEnabled: true })).toBe('blocked');
    expect(quoteRequestMode({ harvestStatus: 'growing', preorderEnabled: true })).toBe('future');
  });

  it('explains a closed pre-order instead of showing the raw API error', () => {
    const form = readWeb('components/RfqRequestForm.tsx');
    expect(form).toContain("response.status === 409 && payload.isPreorder");
    expect(form).toContain("t('preorderClosed')");
    for (const locale of LOCALES) {
      const messages = JSON.parse(
        readFileSync(join(__dirname, `../../../web/messages/${locale}.json`), 'utf8'),
      );
      expect(messages.rfq.preorderClosed.trim().length).toBeGreaterThan(0);
    }
  });

  it('detects API support from the product payload', () => {
    expect(apiSupportsPreorderRequests({ id: 'p1', expectedAvailableAt: null })).toBe(true);
    expect(apiSupportsPreorderRequests({ id: 'p1' })).toBe(false);
  });
});

describe('quote request payload', () => {
  const base = {
    productId: 'p1',
    quantity: '100',
    unit: 'kg',
    message: 'Hello',
    legacyPreorderPrefix: 'Buyer is requesting a pre-order.',
  };

  it('sends isPreorder without a text prefix when the API supports it', () => {
    expect(
      buildRfqRequestPayload({
        ...base,
        mode: 'future',
        futureSupplyChosen: false,
        preorderRequestsSupported: true,
      }),
    ).toEqual({ productId: 'p1', quantity: '100', unit: 'kg', message: 'Hello', isPreorder: true });
    expect(
      buildRfqRequestPayload({
        ...base,
        mode: 'choice',
        futureSupplyChosen: true,
        preorderRequestsSupported: true,
      }).isPreorder,
    ).toBe(true);
    expect(
      buildRfqRequestPayload({
        ...base,
        mode: 'choice',
        futureSupplyChosen: false,
        preorderRequestsSupported: true,
      }).isPreorder,
    ).toBe(false);
    expect(
      buildRfqRequestPayload({
        ...base,
        mode: 'current',
        futureSupplyChosen: true,
        preorderRequestsSupported: true,
      }).isPreorder,
    ).toBe(false);
  });

  it('never sends isPreorder to an API that does not know it', () => {
    const future = buildRfqRequestPayload({
      ...base,
      mode: 'future',
      futureSupplyChosen: false,
      preorderRequestsSupported: false,
    });
    expect(future).not.toHaveProperty('isPreorder');
    expect(future.message).toBe('[Pre-order] Buyer is requesting a pre-order.\nHello');
    const current = buildRfqRequestPayload({
      ...base,
      mode: 'current',
      futureSupplyChosen: false,
      preorderRequestsSupported: false,
    });
    expect(current).not.toHaveProperty('isPreorder');
    expect(current.message).toBe('Hello');
  });
});

describe('expected date and restock flag in the seller form', () => {
  it('labels the date by profile', () => {
    expect(expectedDateLabelKey('honey')).toBe('expectedDate.produced');
    expect(expectedDateLabelKey('wine')).toBe('expectedDate.produced');
    expect(expectedDateLabelKey('seeds')).toBe('expectedDate.planting');
    expect(expectedDateLabelKey('fertilizers')).toBe('expectedDate.supplies');
    expect(expectedDateLabelKey('other')).toBe('expectedDate.supplies');
  });

  it('sends both fields to an API that returns them, with an empty date cleared', () => {
    expect(
      expectedAvailabilityPayload({
        apiSupportsFields: true,
        showExpectedDate: true,
        restockExpected: false,
        expectedAvailableAt: '',
      }),
    ).toEqual({ restockExpected: false, expectedAvailableAt: null });
  });

  it('never sends the date for crops, so the harvest window stays the only date', () => {
    expect(
      expectedAvailabilityPayload({
        apiSupportsFields: true,
        showExpectedDate: false,
        restockExpected: true,
        expectedAvailableAt: '2027-01-01',
      }),
    ).toEqual({ restockExpected: true });
  });

  it('omits untouched fields when the API capability is unknown', () => {
    expect(
      expectedAvailabilityPayload({
        apiSupportsFields: false,
        showExpectedDate: true,
        restockExpected: false,
        expectedAvailableAt: '',
      }),
    ).toEqual({});
  });

  it('renders the date only outside crop listings and never requires it', () => {
    const form = readWeb('components/ProductForm.tsx');
    expect(form).toContain("{seasonality !== 'harvest' ? (");
    expect(form).toContain('name="expectedAvailableAt"');
    expect(form).not.toMatch(/name="expectedAvailableAt"[^>]*required/);
    expect(form).toContain("th('restockExpectedLabel')");
  });
});

describe('seller inbox pre-order requests', () => {
  const rfq = (id: string, isPreorder: boolean) =>
    ({ id, isPreorder, status: 'pending', canRate: false }) as unknown as RfqSummary;

  it('filters to pre-order requests only on ?preorder=1', () => {
    const items = [rfq('a', true), rfq('b', false)];
    expect(filterRfqsForCabinet(items, { preorder: '1' }).map((r) => r.id)).toEqual(['a']);
    expect(filterRfqsForCabinet(items, {}).map((r) => r.id)).toEqual(['a', 'b']);
  });

  it('labels pre-order requests in the list and on the detail page', () => {
    expect(readWeb('components/RfqList.tsx')).toContain("t('preorderRequestLabel')");
    expect(readWeb('app/[locale]/dashboard/inbox/[id]/page.tsx')).toContain(
      "t('preorderRequestLabel')",
    );
    const inbox = readWeb('app/[locale]/dashboard/inbox/page.tsx');
    expect(inbox).toContain("t('preorderRequestsOnly')");
    // The toggle keeps the other inbox filters.
    expect(inbox).toContain('...(query.status ? { status: query.status } : {})');
    expect(inbox).toContain('...(query.needsRating ? { needsRating: query.needsRating } : {})');
  });

  it('no longer adds the text prefix when the API supports pre-order requests', () => {
    const form = readWeb('components/RfqRequestForm.tsx');
    expect(form).toContain('buildRfqRequestPayload(');
    expect(form).not.toContain('message: preorder');
  });
});

describe('new strings', () => {
  it.each(LOCALES)('%s has every new key', (locale) => {
    const messages = JSON.parse(
      readFileSync(join(__dirname, `../../../web/messages/${locale}.json`), 'utf8'),
    );
    for (const key of [
      'futureSupplyNote',
      'quoteChoiceCurrent',
      'quoteChoiceFuture',
      'restockExpectedLabel',
      'expectedDateHint',
    ]) {
      expect(typeof messages.harvest[key]).toBe('string');
    }
    for (const key of ['produced', 'planting', 'supplies']) {
      expect(typeof messages.harvest.expectedDate[key]).toBe('string');
    }
    expect(typeof messages.rfq.preorderRequestLabel).toBe('string');
    expect(typeof messages.rfq.preorderRequestsOnly).toBe('string');
  });
});
