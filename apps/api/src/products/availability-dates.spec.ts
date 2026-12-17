import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { publicExpectedAvailableAt, resolveRfqPreorder } from '@agrobridge/shared';
import { CreateRfqDto } from '../rfqs/dto/create-rfq.dto';
import { UpdateProductDto } from './dto/update-product.dto';
import { mapProductDetail, mapProductSummary, type ProductRowSlice } from './product-mapper';

const NOW = new Date('2026-12-17T12:00:00.000Z');

function row(overrides: Record<string, unknown> = {}) {
  return {
    id: 'p1',
    ownerUserId: 'owner1',
    title: 'Honey',
    description: null,
    category: 'honey',
    variety: null,
    country: 'Georgia',
    originPlace: null,
    unit: 'kg',
    minQuantity: null,
    maxQuantity: null,
    currentStock: null,
    monthlyProduction: null,
    maxAnnualProduction: null,
    seasonMonths: [],
    harvestStartAt: null,
    harvestEndAt: null,
    forecastQuantity: null,
    harvestStatus: 'soldOut',
    preorderEnabled: false,
    restockExpected: true,
    expectedAvailableAt: new Date('2027-03-01T00:00:00.000Z'),
    attributes: {},
    packagingTypes: [],
    packagingWeights: [],
    palletSize: null,
    incoterms: [],
    carriers: [],
    customDelivery: null,
    nearestPort: null,
    deliveryAvailable: false,
    leadTimeDays: null,
    priceFrom: 10,
    priceCurrency: 'GEL',
    priceNegotiable: false,
    priceDependsOnVolume: false,
    isPublished: true,
    moderationStatus: 'approved',
    moderationNote: null,
    images: [],
    videos: [],
    certificates: [],
    owner: { id: 'owner1', displayName: 'Nino' },
    farm: null,
    createdAt: new Date('2026-01-01T00:00:00.000Z'),
    updatedAt: new Date('2026-01-01T00:00:00.000Z'),
    ...overrides,
  } as unknown as ProductRowSlice & { createdAt: Date; updatedAt: Date };
}

describe('expected availability date', () => {
  it('is public only while it is in the future', () => {
    expect(publicExpectedAvailableAt(new Date('2027-01-01T00:00:00.000Z'), NOW)).toBe(
      '2027-01-01T00:00:00.000Z',
    );
    expect(publicExpectedAvailableAt(new Date('2026-12-01T00:00:00.000Z'), NOW)).toBeNull();
    expect(publicExpectedAvailableAt(NOW, NOW)).toBeNull();
    expect(publicExpectedAvailableAt(null, NOW)).toBeNull();
    expect(publicExpectedAvailableAt('not a date', NOW)).toBeNull();
  });

  it('returns a future date and the flag to buyers', () => {
    const summary = mapProductSummary(row(), null, { now: NOW });
    expect(summary.expectedAvailableAt).toBe('2027-03-01T00:00:00.000Z');
    expect(summary.restockExpected).toBe(true);
  });

  it('hides a past date from buyers and shows it to the owner', () => {
    const past = row({ expectedAvailableAt: new Date('2026-06-01T00:00:00.000Z') });
    expect(mapProductSummary(past, null, { now: NOW }).expectedAvailableAt).toBeNull();
    expect(mapProductSummary(past, null, { ownerView: true }).expectedAvailableAt).toBe(
      '2026-06-01T00:00:00.000Z',
    );
    expect(mapProductDetail(past, null, false, true, true).expectedAvailableAt).toBe(
      '2026-06-01T00:00:00.000Z',
    );
  });

  it('keeps a stored date on a crop listing private, since crops use the harvest window', () => {
    const crop = row({ category: 'vegetables' });
    expect(mapProductSummary(crop, null, { now: NOW }).expectedAvailableAt).toBeNull();
    expect(mapProductDetail(crop, null, false, false, false).expectedAvailableAt).toBeNull();
    expect(mapProductSummary(crop, null, { ownerView: true }).expectedAvailableAt).toBe(
      '2027-03-01T00:00:00.000Z',
    );
    for (const category of ['seeds', 'fertilizers', 'other']) {
      expect(
        mapProductSummary(row({ category }), null, { now: NOW }).expectedAvailableAt,
      ).toBe('2027-03-01T00:00:00.000Z');
    }
  });

  it('defaults older rows without the new columns', () => {
    const legacy = row({ restockExpected: undefined, expectedAvailableAt: undefined });
    const summary = mapProductSummary(legacy);
    expect(summary.restockExpected).toBe(false);
    expect(summary.expectedAvailableAt).toBeNull();
  });
});

describe('request validation', () => {
  async function errors<T extends object>(cls: new () => T, body: Record<string, unknown>) {
    return validate(plainToInstance(cls, body), {
      whitelist: true,
      forbidNonWhitelisted: true,
    });
  }

  it('accepts an empty, cleared or past expected date and rejects garbage', async () => {
    expect(await errors(UpdateProductDto, {})).toHaveLength(0);
    expect(await errors(UpdateProductDto, { expectedAvailableAt: null })).toHaveLength(0);
    expect(await errors(UpdateProductDto, { expectedAvailableAt: '' })).toHaveLength(0);
    expect(await errors(UpdateProductDto, { expectedAvailableAt: '2020-01-01' })).toHaveLength(0);
    expect(await errors(UpdateProductDto, { expectedAvailableAt: 'soon' })).not.toHaveLength(0);
    expect(
      await errors(UpdateProductDto, { expectedAvailableAt: '2027-03-01T00:00:00.000Z' }),
    ).toHaveLength(0);
    for (const invalid of ['2027-02-30', '2027-13-01', '2027', '2027-03', '01/03/2027']) {
      expect([invalid, (await errors(UpdateProductDto, { expectedAvailableAt: invalid })).length]).not.toEqual([invalid, 0]);
    }
    expect(await errors(UpdateProductDto, { restockExpected: 'yes' })).not.toHaveLength(0);
  });

  it('accepts quote requests with and without isPreorder', async () => {
    const base = { productId: 'p1', quantity: '100' };
    expect(await errors(CreateRfqDto, base)).toHaveLength(0);
    expect(await errors(CreateRfqDto, { ...base, isPreorder: true })).toHaveLength(0);
    expect(await errors(CreateRfqDto, { ...base, isPreorder: 'true' })).not.toHaveLength(0);
  });
});

describe('quote request pre-order decision', () => {
  it('blocks only Sold out without pre-order', () => {
    expect(resolveRfqPreorder({ harvestStatus: 'soldOut', preorderEnabled: false })).toEqual({
      allowed: false,
    });
    for (const harvestStatus of ['available', 'limited', 'growing', null]) {
      expect(
        resolveRfqPreorder({ harvestStatus, preorderEnabled: false, requested: true }),
      ).toEqual({ allowed: true, isPreorder: false });
    }
  });
});
