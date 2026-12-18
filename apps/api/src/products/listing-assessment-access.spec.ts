import { readFileSync } from 'fs';
import { join } from 'path';
import { NotFoundException } from '@nestjs/common';
import type { AuthenticatedUser } from '../auth/auth.types';
import { ProductsService } from './products.service';

const WEB = join(__dirname, '../../../web/src');

function source(path: string): string {
  return readFileSync(join(WEB, path), 'utf8');
}

const owner: AuthenticatedUser = {
  id: 'owner-1',
  email: 'owner@example.com',
  role: 'farmer',
  sellerType: null,
  buyerType: null,
  locale: 'en',
  displayName: 'Nino',
  avatarUrl: null,
  emailVerified: true,
};

const buyer: AuthenticatedUser = {
  ...owner,
  id: 'buyer-1',
  email: 'buyer@example.com',
  role: 'buyer',
  displayName: 'Buyer',
};

const admin: AuthenticatedUser = {
  ...owner,
  id: 'admin-1',
  email: 'admin@example.com',
  role: 'admin',
  displayName: 'Admin',
};

function listing(overrides: Record<string, unknown> = {}) {
  return {
    id: 'p1',
    ownerUserId: 'owner-1',
    farmId: 'farm-1',
    title: 'Kakheti peaches',
    description: null,
    category: 'fruits',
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
    harvestStatus: null,
    preorderEnabled: false,
    restockExpected: false,
    expectedAvailableAt: null,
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
    priceFrom: null,
    priceCurrency: null,
    priceNegotiable: false,
    priceDependsOnVolume: false,
    isPublished: true,
    moderationStatus: 'approved',
    moderationNote: null,
    isDemo: false,
    sourceLocale: 'en',
    translations: [],
    createdAt: new Date('2026-06-01T00:00:00.000Z'),
    updatedAt: new Date('2026-06-02T00:00:00.000Z'),
    owner: { id: 'owner-1', displayName: 'Nino' },
    farm: {
      id: 'farm-1',
      name: 'Orchard',
      region: 'kakheti',
      verificationStatus: 'approved',
      isDemo: false,
      foundedYear: null,
      farmSizeHectares: null,
      ownershipType: null,
      producerType: null,
      exportMarkets: ['Germany'],
      history: null,
    },
    images: [{ id: 'img-1', url: '/photo.jpg', sortOrder: 0, isPrimary: true, kind: 'photo' }],
    videos: [],
    certificates: [],
    ...overrides,
  };
}

describe('public listing assessment access', () => {
  const prisma = {
    product: { findMany: jest.fn(), findUnique: jest.fn() },
    harvestWatch: { findUnique: jest.fn(), groupBy: jest.fn() },
    productView: { groupBy: jest.fn() },
  };
  const ratings = {
    summaryForUser: jest.fn().mockResolvedValue({ average: 4, count: 2 }),
    summariesForUsers: jest.fn().mockResolvedValue(new Map()),
  };

  let service: ProductsService;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.harvestWatch.findUnique.mockResolvedValue(null);
    prisma.harvestWatch.groupBy.mockResolvedValue([]);
    prisma.productView.groupBy.mockResolvedValue([]);
    ratings.summaryForUser.mockResolvedValue({ average: 4, count: 2 });
    ratings.summariesForUsers.mockResolvedValue(new Map([['owner-1', { average: 4, count: 2 }]]));
    service = new ProductsService(
      prisma as never,
      {} as never,
      ratings as never,
      { enabledIds: jest.fn().mockResolvedValue(null) } as never,
      {} as never,
    );
  });

  it('omits quality score and market opportunity from the public catalog', async () => {
    prisma.product.findMany.mockResolvedValue([listing()]);

    for (const viewer of [null, buyer, owner]) {
      const rows = await service.catalog({}, viewer);
      expect(rows).toHaveLength(1);
      expect(rows[0]).not.toHaveProperty('qualityScore');
      expect(rows[0]).not.toHaveProperty('opportunity');
      expect(rows[0].sellerRating).toEqual({ average: 4, count: 2 });
      expect(rows[0].farm?.verified).toBe(true);
    }
  });

  it('omits assessment from a public product read by a visitor or another user', async () => {
    prisma.product.findUnique.mockResolvedValue(listing());

    for (const viewer of [null, buyer]) {
      const detail = await service.getById('p1', viewer, 'en');
      expect(detail).not.toHaveProperty('qualityScore');
      expect(detail).not.toHaveProperty('opportunity');
      expect(detail.isOwner).toBe(false);
      expect(detail.sellerRating).toEqual({ average: 4, count: 2 });
      expect(detail.certificateBadges).toEqual([]);
    }
  });

  it('uses the same not-found response for a missing id and someone else’s private listing', async () => {
    prisma.product.findUnique.mockResolvedValueOnce(null);
    const missing = await service.getById('missing', buyer).catch((error: unknown) => error);

    prisma.product.findUnique.mockResolvedValueOnce(
      listing({ isPublished: false, moderationStatus: 'draft' }),
    );
    const hidden = await service.getById('p1', buyer).catch((error: unknown) => error);

    expect(missing).toBeInstanceOf(NotFoundException);
    expect(hidden).toBeInstanceOf(NotFoundException);
    expect((missing as NotFoundException).message).toBe((hidden as NotFoundException).message);
    expect((hidden as NotFoundException).message).toBe('Product not found');
  });

  it('keeps assessment for the owner on draft, pending, and published listings', async () => {
    for (const status of [
      { isPublished: false, moderationStatus: 'draft' },
      { isPublished: false, moderationStatus: 'pending' },
      { isPublished: true, moderationStatus: 'approved' },
    ]) {
      prisma.product.findUnique.mockResolvedValue(listing(status));
      const detail = await service.getById('p1', owner, 'en');
      expect(detail.isOwner).toBe(true);
      expect(detail.qualityScore?.score).toEqual(expect.any(Number));
      expect(detail.qualityScore?.suggestions.length).toBeGreaterThan(0);
      expect(detail.opportunity).not.toBeNull();
    }
  });

  it('keeps a summary assessment for an admin without the owner checklist', async () => {
    prisma.product.findUnique.mockResolvedValue(
      listing({ isPublished: false, moderationStatus: 'pending' }),
    );
    const detail = await service.getById('p1', admin, 'en');
    expect(detail.isOwner).toBe(false);
    expect(detail.qualityScore?.score).toEqual(expect.any(Number));
    expect(detail.qualityScore?.checklist).toEqual([]);
    expect(detail.qualityScore?.suggestions).toEqual([]);
    expect(detail.opportunity).not.toBeNull();
  });

  it('keeps assessment on the owner product list for every moderation state', async () => {
    prisma.product.findMany.mockResolvedValue([
      listing({ id: 'draft', isPublished: false, moderationStatus: 'draft' }),
      listing({ id: 'pending', isPublished: false, moderationStatus: 'pending' }),
      listing({ id: 'live', isPublished: true, moderationStatus: 'approved' }),
    ]);

    const mine = await service.listMine(owner);
    expect(mine.map((item) => item.id)).toEqual(['draft', 'pending', 'live']);
    for (const item of mine) {
      expect(item.qualityScore?.score).toEqual(expect.any(Number));
      expect(item.qualityScore?.checklist).toEqual([]);
      expect(item.opportunity).not.toBeNull();
      expect(item.viewCount).toBe(0);
    }
  });
});

describe('public listing assessment UI', () => {
  const catalog = source('components/CatalogProductCard.tsx');
  const detail = source('app/[locale]/products/[id]/page.tsx');
  const farm = source('components/FarmProfileView.tsx');
  const publicFarm = source('app/[locale]/farms/[id]/page.tsx');
  const myFarm = source('app/[locale]/dashboard/farm/page.tsx');
  const mine = source('app/[locale]/dashboard/products/page.tsx');
  const moderation = source('components/ProductModerationPreview.tsx');
  const insightRoute = source('app/api/products/[id]/market-insight/route.ts');

  it('does not render internal assessment on public catalog, product, or farm pages', () => {
    for (const page of [catalog, publicFarm]) {
      expect(page).not.toContain('QualityScoreChip');
      expect(page).not.toContain('MarketOpportunityBadge');
      expect(page).not.toContain('MarketInsightButton');
    }
    expect(detail).not.toContain('QualityScoreChip');
    expect(detail).toContain('product.isOwner && product.opportunity');
    expect(detail).toContain('product.isOwner && hasMarketOpportunity(product.category)');
    expect(detail).toContain('product.isOwner && product.qualityScore');
    expect(farm).toContain('showListingAssessment && product.qualityScore');
    expect(publicFarm).not.toContain('showListingAssessment');
    expect(source('app/[locale]/catalog/page.tsx')).toContain('<CatalogProductCard');
    expect(catalog).toContain('<VerifiedBadge');
    expect(catalog).toContain('sellerRating');
    expect(detail).toContain('<VerifiedBadge');
    expect(detail).toContain('<DemoListingNotice');
    expect(farm).toContain('<DemoListingNotice');
  });

  it('keeps summary opportunity and insight on the admin preview, not on public pages', () => {
    const adminPage = source('app/[locale]/dashboard/admin/products/[id]/page.tsx');
    expect(adminPage).toContain("user!.role !== 'admin'");
    expect(adminPage).toContain('<ProductModerationPreview');
    expect(adminPage).not.toContain('<MarketInsightButton');
    expect(adminPage).not.toContain('<MarketOpportunityBadge');

    expect(moderation).toContain('<MarketOpportunityBadge opportunity={product.opportunity} />');
    expect(moderation).toContain('hasMarketOpportunity(product.category)');
    expect(moderation).toContain('<MarketInsightButton productId={product.id} />');
    expect(moderation).toContain('<QualityScoreChip score={product.qualityScore} showTier />');
    expect(moderation).not.toContain('ProductQualityWidget');
    expect(moderation).not.toContain('showGuidance');
    expect(moderation).not.toContain('.suggestions');
    expect(moderation).not.toContain('.checklist');

    expect(detail).toContain('product.isOwner && product.opportunity');
    expect(detail).toContain('product.isOwner && hasMarketOpportunity(product.category)');
    expect(detail).toContain('product.isOwner && product.qualityScore');
    expect(detail).toContain('<ProductQualityWidget');
    expect(detail).not.toContain("role === 'admin'");
    expect(catalog).not.toContain('MarketOpportunityBadge');
    expect(catalog).not.toContain('MarketInsightButton');
    expect(publicFarm).not.toContain('MarketOpportunityBadge');
    expect(publicFarm).not.toContain('MarketInsightButton');
    expect(farm).not.toContain('MarketOpportunityBadge');
    expect(farm).not.toContain('MarketInsightButton');
  });

  it('keeps the tools on the owner dashboard and the admin moderation preview', () => {
    expect(mine).toContain('<QualityScoreChip');
    expect(myFarm).toContain('showListingAssessment');
    expect(myFarm).toContain('withOwnerListingAssessment');
    expect(moderation).toContain('<QualityScoreChip');
    expect(moderation).toContain('showTier');
    expect(detail).toContain('<ProductQualityWidget');
    expect(detail).toContain('<MarketInsightButton');
  });

  it('forwards the session cookie when the browser asks for market insight', () => {
    expect(insightRoute).toContain('getAuthToken');
    expect(insightRoute).toContain('token');
    const controller = readFileSync(join(__dirname, 'products.controller.ts'), 'utf8');
    const endpoint = controller.slice(
      controller.indexOf("@Get(':id/market-insight')"),
      controller.indexOf("@Get(':id')"),
    );
    expect(endpoint).toContain('OptionalJwtAuthGuard');
    expect(endpoint).toContain('req.user ?? null');
    expect(endpoint).toContain('this.marketInsight.forProduct');
  });
});
