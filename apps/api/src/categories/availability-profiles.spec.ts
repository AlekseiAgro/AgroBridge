import {
  allowsGrowing,
  availabilityProfileOf,
  CATALOG_CATEGORIES,
  categorySeasonality,
  computeProductQualityScore,
  effectiveHarvestPlan,
  hasHarvestPlanning,
  hasMarketOpportunity,
  hasSeasonMonths,
  harvestStatusesForCategory,
  preorderLabelKey,
  publicHarvestStatus,
  type QualityScoreInput,
} from '@agrobridge/shared';
import {
  mapProductDetail,
  mapProductSummary,
  type ProductRowSlice,
} from '../products/product-mapper';

/** The approved availability matrix: every selectable category and every legacy id. */
const EXPECTED_PROFILE: Record<string, string> = {
  fruits: 'crop',
  vegetables: 'crop',
  berries: 'crop',
  nuts: 'crop',
  grains: 'crop',
  legumes: 'crop',
  oilseeds: 'crop',
  mushrooms: 'crop',
  flowers: 'crop',
  spices: 'crop',
  medicinalPlants: 'crop',
  tea: 'crop',
  essentialOils: 'produced',
  honey: 'produced',
  dairy: 'produced',
  eggs: 'produced',
  milledProducts: 'produced',
  driedFruit: 'produced',
  preserves: 'produced',
  traditionalSweets: 'produced',
  vegetableOils: 'produced',
  juices: 'produced',
  wine: 'produced',
  spirits: 'produced',
  mineralWater: 'produced',
  seeds: 'planting',
  fertilizers: 'supplies',
  growingSubstrates: 'supplies',
  animalFeed: 'supplies',
  packaging: 'supplies',
  agriculturalSupplies: 'supplies',
  irrigation: 'supplies',
  greenhouses: 'supplies',
  agriculturalMachinery: 'supplies',
  gardenTools: 'supplies',
  processingEquipment: 'supplies',
  storageEquipment: 'supplies',
  beekeepingEquipment: 'supplies',
  other: 'legacy',
  organic: 'legacy',
  bayLeaf: 'crop',
};

/** Market opportunity coverage before availability profiles, locked exactly. */
const MARKET_OPPORTUNITY = new Set([
  'fruits',
  'vegetables',
  'berries',
  'nuts',
  'grains',
  'legumes',
  'oilseeds',
  'mushrooms',
  'flowers',
  'spices',
  'medicinalPlants',
  'tea',
  'essentialOils',
  'honey',
  'dairy',
  'eggs',
  'milledProducts',
  'driedFruit',
  'preserves',
  'traditionalSweets',
  'vegetableOils',
  'juices',
  'wine',
  'spirits',
  'mineralWater',
  'other',
  'organic',
  'bayLeaf',
]);

describe('availability profiles', () => {
  it('covers all 38 selectable categories', () => {
    expect(CATALOG_CATEGORIES).toHaveLength(38);
    for (const category of CATALOG_CATEGORIES) {
      expect(EXPECTED_PROFILE[category.id]).toBeDefined();
    }
  });

  it.each(Object.entries(EXPECTED_PROFILE))('%s follows the %s profile', (id, profile) => {
    expect(availabilityProfileOf(id)).toBe(profile);
    const crop = profile === 'crop';
    expect(allowsGrowing(id)).toBe(crop);
    expect(harvestStatusesForCategory(id).includes('growing')).toBe(crop);
    expect(hasHarvestPlanning(id)).toBe(crop);
    expect(hasSeasonMonths(id)).toBe(crop || profile === 'planting');
    expect(categorySeasonality(id)).toBe(
      crop ? 'harvest' : profile === 'planting' ? 'planting' : 'none',
    );
  });

  it('treats a listing without a category like a crop draft and an unknown id as legacy', () => {
    expect(allowsGrowing(null)).toBe(true);
    expect(categorySeasonality(null)).toBe('harvest');
    expect(availabilityProfileOf('unknownCategory')).toBe('legacy');
    expect(allowsGrowing('unknownCategory')).toBe(false);
  });

  it('labels pre-orders by profile, with wine as its own release', () => {
    for (const [id, profile] of Object.entries(EXPECTED_PROFILE)) {
      const expected =
        id === 'wine'
          ? 'preorderLabel.wine'
          : profile === 'legacy'
            ? 'preorderLabel.generic'
            : `preorderLabel.${profile}`;
      expect(preorderLabelKey(id)).toBe(expected);
    }
    expect(preorderLabelKey(null)).toBe('preorderLabel.generic');
  });

  it('never strips pre-order in any category', () => {
    for (const id of [...Object.keys(EXPECTED_PROFILE), null, 'unknownCategory']) {
      const plan = effectiveHarvestPlan(id, {
        seasonMonths: [5],
        harvestStartAt: '2027-05-01',
        harvestEndAt: '2027-06-01',
        forecastQuantity: 10,
        preorderEnabled: true,
      });
      expect(plan.preorderEnabled).toBe(true);
    }
  });
});

describe('market opportunity is a per-category setting', () => {
  it.each(Object.keys(EXPECTED_PROFILE))('%s keeps its coverage', (id) => {
    expect(hasMarketOpportunity(id)).toBe(MARKET_OPPORTUNITY.has(id));
  });

  it('defaults to available for listings without a known category', () => {
    expect(hasMarketOpportunity(null)).toBe(true);
    expect(hasMarketOpportunity('unknownCategory')).toBe(true);
  });

  it('reads only the taxonomy flag', () => {
    for (const category of CATALOG_CATEGORIES) {
      expect(hasMarketOpportunity(category.id)).toBe(category.marketOpportunity);
    }
  });
});

describe('public harvest status', () => {
  it('hides a stored Growing on categories that are not grown', () => {
    expect(publicHarvestStatus('honey', 'growing')).toBeNull();
    expect(publicHarvestStatus('seeds', 'growing')).toBeNull();
    expect(publicHarvestStatus('packaging', 'growing')).toBeNull();
    expect(publicHarvestStatus('other', 'growing')).toBeNull();
    expect(publicHarvestStatus('fruits', 'growing')).toBe('growing');
    expect(publicHarvestStatus(null, 'growing')).toBe('growing');
    expect(publicHarvestStatus('honey', 'available')).toBe('available');
    expect(publicHarvestStatus('honey', 'bogus')).toBeNull();
  });

  function row(category: string, harvestStatus: string) {
    return {
      id: 'p1',
      ownerUserId: 'owner1',
      title: 'Listing',
      description: null,
      category,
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
      harvestStatus,
      preorderEnabled: false,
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
    } as unknown as ProductRowSlice & { createdAt: Date; updatedAt: Date };
  }

  it('masks Growing on honey for buyers and keeps it for the owner', () => {
    expect(mapProductSummary(row('honey', 'growing')).harvestStatus).toBeNull();
    expect(
      mapProductSummary(row('honey', 'growing'), null, { ownerView: true }).harvestStatus,
    ).toBe('growing');
    expect(
      mapProductDetail(row('honey', 'growing'), null, false, false, false).harvestStatus,
    ).toBeNull();
    expect(mapProductDetail(row('honey', 'growing'), null, false, true, true).harvestStatus).toBe(
      'growing',
    );
    expect(mapProductSummary(row('fruits', 'growing')).harvestStatus).toBe('growing');
  });

  it.each(['honey', 'wine', 'dairy'])('still returns market opportunity for %s', (category) => {
    expect(mapProductSummary(row(category, 'available'))).not.toHaveProperty('opportunity');
    expect(
      mapProductSummary(row(category, 'available'), null, { ownerView: true }).opportunity,
    ).not.toBeNull();
  });

  it('builds market opportunity only from what buyers can see', () => {
    const soon = new Date(Date.now() + 21 * 24 * 60 * 60 * 1000);
    const honey = { ...row('honey', 'growing'), harvestStartAt: soon };
    const fruits = { ...row('fruits', 'growing'), harvestStartAt: soon };
    expect(mapProductSummary(honey)).not.toHaveProperty('opportunity');
    expect(mapProductSummary(honey, null, { ownerView: true }).opportunity?.weeksToSeason).toBeNull();
    expect(mapProductSummary(honey, null, { ownerView: true }).opportunity).toEqual(
      mapProductSummary(row('honey', 'growing'), null, { ownerView: true }).opportunity,
    );
    expect(mapProductSummary(fruits)).not.toHaveProperty('opportunity');
    expect(
      mapProductSummary(fruits, null, { ownerView: true }).opportunity?.weeksToSeason,
    ).not.toBeNull();
  });
});

describe('quality score by profile', () => {
  function input(category: string, hasSeasonality = false): QualityScoreInput {
    return {
      title: 'Listing',
      category,
      imageCount: 3,
      imageKinds: ['overview', 'closeup', 'packaging'],
      videoCount: 0,
      hasSeasonality,
      attributes: {},
      packagingTypes: [],
      packagingWeights: [],
      certificateCount: 0,
      approvedCertificateCount: 0,
      incoterms: [],
      carriers: [],
      priceFrom: 10,
    };
  }

  it.each(Object.entries(EXPECTED_PROFILE))(
    '%s (%s) counts seasonality only for crops and planting',
    (id, profile) => {
      const ids = computeProductQualityScore(input(id)).checklist.map((item) => item.id);
      expect(ids.includes('seasonality')).toBe(profile === 'crop' || profile === 'planting');
    },
  );

  it('does not penalise produced goods for a season they cannot have', () => {
    const honey = computeProductQualityScore(input('honey'));
    const fruitWithout = computeProductQualityScore(input('fruits'));
    expect(honey.score).toBeGreaterThan(fruitWithout.score);
    expect(honey.score).toBeLessThanOrEqual(100);
  });
});
