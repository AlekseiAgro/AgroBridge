import { readFileSync } from 'fs';
import { join } from 'path';
import {
  categorySeasonality,
  computeProductQualityScore,
  effectiveHarvestPlan,
  harvestPlanCategoryConflicts,
  hasMarketOpportunity,
  type QualityScoreInput,
} from '@agrobridge/shared';
import { mapProductDetail, mapProductSummary, type ProductRowSlice } from './product-mapper';

const WEB_SRC = join(__dirname, '../../../web/src');
const MESSAGES_DIR = join(__dirname, '../../../web/messages');
const LOCALES = ['en', 'ka', 'ru', 'de', 'fr', 'es', 'it'] as const;
const HARVEST_WORDS = /harvest|урожа|მოსავ|ernte|récolte|cosecha|raccolt|pre-?order|предзаказ/i;

function source(path: string): string {
  return readFileSync(join(WEB_SRC, path), 'utf8');
}

function messages(locale: string): Record<string, Record<string, unknown>> {
  return JSON.parse(readFileSync(join(MESSAGES_DIR, `${locale}.json`), 'utf8'));
}

/** The seven acceptance listings: five supplies and two kinds of produce. */
const ACCEPTANCE = {
  tractor: 'agriculturalMachinery',
  agroperlite: 'growingSubstrates',
  packagingCrates: 'packaging',
  fertilizer: 'fertilizers',
  seeds: 'seeds',
  vegetables: 'vegetables',
  fruits: 'fruits',
} as const;

describe('category seasonality', () => {
  it('separates produce, planting material and other supplies', () => {
    expect(categorySeasonality(ACCEPTANCE.tractor)).toBe('none');
    expect(categorySeasonality(ACCEPTANCE.agroperlite)).toBe('none');
    expect(categorySeasonality(ACCEPTANCE.packagingCrates)).toBe('none');
    expect(categorySeasonality(ACCEPTANCE.fertilizer)).toBe('none');
    expect(categorySeasonality(ACCEPTANCE.seeds)).toBe('planting');
    expect(categorySeasonality(ACCEPTANCE.vegetables)).toBe('harvest');
    expect(categorySeasonality(ACCEPTANCE.fruits)).toBe('harvest');
  });

  it('keeps missing categories and bay leaf on the crop behaviour', () => {
    for (const category of ['bayLeaf', null, undefined, '']) {
      expect(categorySeasonality(category)).toBe('harvest');
      expect(hasMarketOpportunity(category)).toBe(true);
    }
  });

  it('gives legacy other and organic no season but keeps market opportunity', () => {
    for (const category of ['organic', 'other']) {
      expect(categorySeasonality(category)).toBe('none');
      expect(hasMarketOpportunity(category)).toBe(true);
    }
  });

  it('offers export-market opportunity for produce only', () => {
    expect(hasMarketOpportunity('spirits')).toBe(true);
    expect(hasMarketOpportunity('flowers')).toBe(true);
    for (const category of [
      'agriculturalMachinery',
      'growingSubstrates',
      'packaging',
      'fertilizers',
      'seeds',
    ]) {
      expect(hasMarketOpportunity(category)).toBe(false);
    }
  });
});

describe('effective harvest plan', () => {
  const stored = {
    seasonMonths: [5, 6],
    harvestStartAt: '2027-05-01T00:00:00.000Z',
    harvestEndAt: '2027-06-30T00:00:00.000Z',
    forecastQuantity: 800,
    preorderEnabled: true,
  };

  it('shows nothing seasonal for supplies and only the planting months for seeds, keeping pre-order', () => {
    expect(effectiveHarvestPlan('agriculturalMachinery', stored)).toEqual({
      seasonMonths: [],
      harvestStartAt: null,
      harvestEndAt: null,
      forecastQuantity: null,
      preorderEnabled: true,
    });
    expect(effectiveHarvestPlan('seeds', stored)).toEqual({
      seasonMonths: [5, 6],
      harvestStartAt: null,
      harvestEndAt: null,
      forecastQuantity: null,
      preorderEnabled: true,
    });
    expect(effectiveHarvestPlan('fruits', stored)).toBe(stored);
  });

  it('reports only newly set fields, so stored values stay editable', () => {
    const none = {
      seasonMonths: [],
      harvestStartAt: null,
      harvestEndAt: null,
      forecastQuantity: null,
      preorderEnabled: false,
    };
    expect(harvestPlanCategoryConflicts({ category: 'packaging', next: stored })).toEqual([
      'seasonMonths',
      'harvestDates',
      'forecastQuantity',
    ]);
    expect(
      harvestPlanCategoryConflicts({ category: 'packaging', next: stored, previous: stored }),
    ).toEqual([]);
    expect(harvestPlanCategoryConflicts({ category: 'packaging', next: none })).toEqual([]);
    expect(harvestPlanCategoryConflicts({ category: 'seeds', next: stored })).toEqual([
      'harvestDates',
      'forecastQuantity',
    ]);
    expect(harvestPlanCategoryConflicts({ category: 'honey', next: stored })).toEqual([
      'seasonMonths',
      'harvestDates',
      'forecastQuantity',
    ]);
    expect(harvestPlanCategoryConflicts({ category: 'vegetables', next: stored })).toEqual([]);
  });
});

describe('quality score without a season', () => {
  function input(overrides: Partial<QualityScoreInput>): QualityScoreInput {
    return {
      title: 'Listing',
      category: 'fruits',
      imageCount: 3,
      imageKinds: ['overview', 'closeup', 'packaging'],
      videoCount: 0,
      hasSeasonality: false,
      attributes: {},
      packagingTypes: [],
      packagingWeights: [],
      certificateCount: 0,
      approvedCertificateCount: 0,
      incoterms: [],
      carriers: [],
      priceFrom: 10,
      ...overrides,
    };
  }

  it('drops the seasonality item for supplies and keeps it for produce and seeds', () => {
    const ids = (category: string) =>
      computeProductQualityScore(input({ category })).checklist.map((item) => item.id);
    expect(ids('agriculturalMachinery')).not.toContain('seasonality');
    expect(ids('seeds')).toContain('seasonality');
    expect(ids('vegetables')).toContain('seasonality');
  });

  it('does not penalise a supply for a season it cannot have', () => {
    const fruitWithSeason = computeProductQualityScore(input({ hasSeasonality: true }));
    const fruitWithout = computeProductQualityScore(input({ hasSeasonality: false }));
    const tractor = computeProductQualityScore(
      input({ category: 'agriculturalMachinery', hasSeasonality: false }),
    );
    expect(fruitWithout.score).toBeLessThan(fruitWithSeason.score);
    expect(tractor.score).toBeGreaterThan(fruitWithout.score);
    expect(tractor.score).toBeLessThanOrEqual(100);
  });
});

describe('product payloads for supplies and equipment', () => {
  function row(category: string, supplyPreorderConfirmedCategory: string | null = category) {
    return {
      id: 'p1',
      ownerUserId: 'owner1',
      title: 'Listing',
      description: null,
      category,
      variety: null,
      country: 'Georgia',
      originPlace: null,
      unit: 'piece',
      minQuantity: null,
      maxQuantity: null,
      currentStock: null,
      monthlyProduction: null,
      maxAnnualProduction: null,
      seasonMonths: [5, 6],
      harvestStartAt: new Date('2027-05-01T00:00:00.000Z'),
      harvestEndAt: new Date('2027-06-30T00:00:00.000Z'),
      forecastQuantity: 800,
      harvestStatus: 'soldOut',
      preorderEnabled: true,
      supplyPreorderConfirmedCategory,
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
      priceFrom: 100,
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

  it.each(['agriculturalMachinery', 'growingSubstrates', 'packaging', 'fertilizers'])(
    '%s has no harvest plan or export opportunity but keeps a confirmed pre-order on catalog cards and detail',
    (category) => {
      for (const payload of [
        mapProductSummary(row(category)),
        mapProductDetail(row(category), null, false, false, false),
      ]) {
        expect(payload.seasonMonths).toEqual([]);
        expect(payload.harvestStartAt).toBeNull();
        expect(payload.harvestEndAt).toBeNull();
        expect(payload.forecastQuantity).toBeNull();
        expect(payload.preorderEnabled).toBe(true);
        expect(payload).not.toHaveProperty('opportunity');
        expect(payload).not.toHaveProperty('qualityScore');
        expect(payload.harvestStatus).toBe('soldOut');
      }
      expect(mapProductSummary(row(category), null, { ownerView: true }).opportunity).toBeNull();
      for (const payload of [
        mapProductSummary(row(category, null)),
        mapProductDetail(row(category, null), null, false, false, false),
      ]) {
        expect(payload.preorderEnabled).toBe(false);
      }
    },
  );

  it('keeps planting months for seeds without a harvest plan or opportunity', () => {
    const seeds = mapProductSummary(row('seeds'));
    expect(seeds.seasonMonths).toEqual([5, 6]);
    expect(seeds.harvestStartAt).toBeNull();
    expect(seeds.preorderEnabled).toBe(true);
    expect(seeds).not.toHaveProperty('opportunity');
    expect(mapProductSummary(row('seeds'), null, { ownerView: true }).opportunity).toBeNull();
  });

  it.each(['vegetables', 'fruits'])(
    '%s keeps the full harvest plan and opportunity',
    (category) => {
      const produce = mapProductSummary(row(category));
      expect(produce.seasonMonths).toEqual([5, 6]);
      expect(produce.harvestStartAt).toBe('2027-05-01T00:00:00.000Z');
      expect(produce.forecastQuantity).toBe(800);
      expect(produce.preorderEnabled).toBe(true);
      expect(produce).not.toHaveProperty('opportunity');
      expect(mapProductSummary(row(category), null, { ownerView: true }).opportunity).not.toBeNull();
    },
  );
});

describe('web harvest UX is limited to categories that have a harvest', () => {
  const productPage = source('app/[locale]/products/[id]/page.tsx');
  const catalogPage = source('app/[locale]/catalog/page.tsx');
  const summary = source('components/HarvestPlanSummary.tsx');
  const watchButton = source('components/HarvestWatchButton.tsx');
  const badge = source('components/MarketOpportunityBadge.tsx');
  const filters = source('components/CatalogFilters.tsx');
  const form = source('components/ProductForm.tsx');
  const preview = source('components/ProductModerationPreview.tsx');

  it('hides export opportunity and market insight for supplies on the product page and cards', () => {
    expect(badge).toContain('if (!opportunity) return null;');
    expect(productPage).toContain('product.isOwner && hasMarketOpportunity(product.category)');
    expect(productPage).toContain('product.isOwner && product.opportunity');
    expect(catalogPage).not.toContain('MarketOpportunityBadge');
    expect(catalogPage).not.toContain('QualityScoreChip');
  });

  it('uses availability alerts instead of harvest alerts for supplies', () => {
    expect(productPage).toContain("supply ? th('supplyAlertsTitle') : th('alertsTitle')");
    expect(productPage).toContain("th('supplySoldOutSubtitle')");
    expect(productPage).toContain('supply={supply}');
    expect(watchButton).toContain("t('supplyWatchHint')");
    expect(watchButton).toContain("t('supplyLoginToWatch')");
  });

  it('shows no harvest plan for supplies and a planting season for seeds', () => {
    expect(summary).toContain("if (seasonality === 'none') return null;");
    expect(summary).toContain("t('plantingTitle')");
    expect(productPage).toContain('seasonality={seasonality}');
    expect(preview).toContain('seasonality={categorySeasonality(product.category)}');
  });

  it('offers season filters only where they apply and the pre-order filter everywhere', () => {
    expect(filters).not.toContain("seasonality === 'harvest' ? (");
    expect(filters).toContain("if (preorder) params.set('preorder', 'true');");
    expect(filters).toContain("seasonality !== 'none' ? (");
    expect(filters).toContain('harvestStatusesForCategory(activeCategory)');
    expect(filters).toContain('const activeCategory = lockedCategory ?? category;');
    expect(filters).toContain("th('availabilityLabel')");
  });

  it('keeps the harvest planning form for produce only and does not send fields a category lacks', () => {
    expect(form).toContain("{seasonality !== 'none' ? (");
    expect(form).toContain("{seasonality === 'harvest' ? (");
    expect(form).toContain("...(seasonality !== 'none' ? { seasonMonths } : {})");
    expect(form).toContain("th('plantingFormSubtitle')");
  });
});

describe('supply and planting copy', () => {
  const HARVEST_KEYS = [
    'allAvailability',
    'filterInPlantingSeason',
    'plantingTitle',
    'plantingSeason',
    'plantingFormSubtitle',
    'supplyAlertsTitle',
    'supplyAlertsSubtitle',
    'supplySoldOutSubtitle',
    'supplyLoginToWatch',
    'supplyOwnerWatchHint',
    'supplyWatchHint',
    'supplyWatchingHint',
    'supplySoldOutWatchHint',
  ];
  const PRODUCT_KEYS = [
    'markSoldOutConfirmSupply',
    'cardMetricsLabelSupply',
    'listingRequiredHintSupply',
  ];

  it.each(LOCALES)(
    '%s has translated supply and planting copy without harvest wording',
    (locale) => {
      const data = messages(locale);
      const en = messages('en');
      for (const [namespace, keys] of [
        ['harvest', HARVEST_KEYS],
        ['product', PRODUCT_KEYS],
      ] as const) {
        for (const key of keys) {
          const value = data[namespace][key];
          expect(typeof value).toBe('string');
          expect((value as string).trim().length).toBeGreaterThan(0);
          expect(value as string).not.toMatch(HARVEST_WORDS);
          if (locale !== 'en') expect(value).not.toBe(en[namespace][key]);
        }
      }
    },
  );
});
