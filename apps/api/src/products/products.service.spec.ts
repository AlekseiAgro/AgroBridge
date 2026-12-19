import { INTERNAL_DRAFT_PRODUCT_TITLES, isWatchEligible } from '@agrobridge/shared';
import { listingWatchEvent } from './harvest-watch-delivery.policy';
import { BadRequestException, ForbiddenException, NotFoundException } from '@nestjs/common';
import { effectivePreorderWhere, ProductsService } from './products.service';

describe('ProductsService', () => {
  const prisma = {
    farm: {
      findUnique: jest.fn(),
    },
    product: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    productImage: {
      count: jest.fn(),
      findMany: jest.fn(),
      findFirst: jest.fn(),
      create: jest.fn(),
      delete: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    harvestWatch: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      upsert: jest.fn(),
      deleteMany: jest.fn(),
      groupBy: jest.fn().mockResolvedValue([]),
    },
    productView: {
      findFirst: jest.fn(),
      create: jest.fn(),
      groupBy: jest.fn().mockResolvedValue([]),
    },
    $transaction: jest.fn(),
  };

  const storage = {
    upload: jest.fn(),
    delete: jest.fn(),
  };

  const ratings = {
    summaryForUser: jest.fn().mockResolvedValue({ average: null, count: 0 }),
    summariesForUsers: jest.fn().mockResolvedValue(new Map()),
  };

  let service: ProductsService;

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.productView.groupBy.mockResolvedValue([]);
    prisma.harvestWatch.groupBy.mockResolvedValue([]);
    prisma.productView.findFirst.mockResolvedValue(null);
    prisma.productImage.count.mockResolvedValue(1);
    service = new ProductsService(
      prisma as never,
      storage as never,
      ratings as never,
      { enabledIds: jest.fn().mockResolvedValue(null) } as never,
      {
        notifyHarvestAvailable: jest.fn().mockResolvedValue(undefined),
        notifyHarvestPreorderOpen: jest.fn().mockResolvedValue(undefined),
        notifyProductPendingModeration: jest.fn().mockResolvedValue(undefined),
      } as never,
    );
  });

  it('allows creating products without a farm profile', async () => {
    prisma.farm.findUnique.mockResolvedValue(null);
    prisma.product.create.mockResolvedValue({
      id: 'p1',
      ownerUserId: 'u1',
      farmId: null,
      title: 'Hazelnuts',
      description: null,
      category: null,
      variety: null,
      country: 'Georgia',
      originPlace: null,
      unit: null,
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
      isPublished: false,
      moderationStatus: 'draft',
      moderationNote: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      owner: { id: 'u1', displayName: null },
      farm: null,
      images: [],
      videos: [],
      certificates: [],
    });

    const result = await service.create(
      {
        id: 'u1',
        email: 'f@example.com',
        role: 'farmer',
        locale: 'en',
        displayName: null,
      },
      { title: 'Hazelnuts' },
    );

    expect(prisma.product.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          ownerUserId: 'u1',
          farmId: null,
          title: 'Hazelnuts',
        }),
      }),
    );
    expect(result.ownerUserId).toBe('u1');
    expect(result.farm).toBeNull();
  });

  it('stores GEL, EUR, and USD and rejects an invalid product currency', async () => {
    const farmer = {
      id: 'u1',
      email: 'f@example.com',
      role: 'farmer' as const,
      locale: 'en' as const,
      displayName: null,
    };
    const created = {
      id: 'p1',
      ownerUserId: 'u1',
      farmId: null,
      title: 'Hazelnuts',
      description: null,
      category: null,
      variety: null,
      country: 'Georgia',
      originPlace: null,
      unit: null,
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
      priceFrom: 2.62,
      priceCurrency: 'EUR',
      priceNegotiable: false,
      priceDependsOnVolume: false,
      isPublished: false,
      moderationStatus: 'draft',
      moderationNote: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      owner: { id: 'u1', displayName: null },
      farm: null,
      images: [],
      videos: [],
      certificates: [],
    };
    prisma.farm.findUnique.mockResolvedValue(null);
    prisma.product.create.mockResolvedValue(created);

    for (const currency of ['GEL', 'EUR', 'USD'] as const) {
      await service.create(farmer, { title: 'Hazelnuts', priceCurrency: currency } as never);
      expect(prisma.product.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ priceCurrency: currency, priceFrom: null }),
        }),
      );
    }

    await expect(
      service.create(farmer, { title: 'Hazelnuts', priceCurrency: 'GBP' } as never),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('does not overwrite a saved EUR or USD currency unless a new valid code is sent', async () => {
    const farmer = {
      id: 'u1',
      email: 'f@example.com',
      role: 'farmer' as const,
      locale: 'en' as const,
      displayName: null,
    };
    const existing = {
      id: 'p1',
      ownerUserId: 'u1',
      farmId: null,
      title: 'Hazelnuts',
      description: null,
      category: null,
      variety: null,
      country: 'Georgia',
      originPlace: null,
      unit: null,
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
      priceFrom: 2.62,
      priceCurrency: 'EUR',
      priceNegotiable: false,
      priceDependsOnVolume: false,
      isPublished: false,
      moderationStatus: 'draft',
      moderationNote: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      owner: { id: 'u1', displayName: null, avatarUrl: null },
      farm: null,
      images: [],
      videos: [],
      certificates: [],
    };
    prisma.product.findUnique.mockResolvedValue(existing);
    prisma.product.update.mockResolvedValue(existing);

    await service.update(farmer, 'p1', { title: 'Hazelnuts' } as never);
    expect(prisma.product.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ priceCurrency: undefined, priceFrom: undefined }),
      }),
    );

    prisma.product.findUnique.mockResolvedValue({ ...existing, priceCurrency: 'USD' });
    prisma.product.update.mockResolvedValue({ ...existing, priceCurrency: 'USD' });
    await service.update(farmer, 'p1', { priceCurrency: 'USD' } as never);
    expect(prisma.product.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ priceCurrency: 'USD', priceFrom: undefined }),
      }),
    );

    await expect(service.update(farmer, 'p1', { priceCurrency: 'GBP' } as never)).rejects.toBeInstanceOf(
      BadRequestException,
    );
  });

  it('allows buyers to manage products', async () => {
    prisma.product.findMany.mockResolvedValue([]);

    await expect(
      service.listMine({
        id: 'u2',
        email: 'b@example.com',
        role: 'buyer',
        locale: 'en',
        displayName: null,
      }),
    ).resolves.toEqual([]);

    expect(prisma.product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { ownerUserId: 'u2' },
      }),
    );
  });

  it('rejects unsupported image types', async () => {
    prisma.product.findUnique.mockResolvedValue({
      id: 'p1',
      ownerUserId: 'u1',
      farm: null,
      isPublished: false,
      moderationStatus: 'draft',
    });

    await expect(
      service.addImage(
        {
          id: 'u1',
          email: 'f@example.com',
          role: 'farmer',
          locale: 'en',
          displayName: null,
          sellerType: null,
          buyerType: null,
        },
        'p1',
        {
          mimetype: 'image/gif',
          size: 1000,
          buffer: Buffer.from('x'),
          originalname: 'x.gif',
        } as Express.Multer.File,
      ),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('keeps catalog text search out of SQL so translations and ё/е can match in memory', async () => {
    prisma.product.findMany.mockResolvedValue([]);

    await service.catalog({ q: 'виноград' });

    const where = JSON.stringify(prisma.product.findMany.mock.calls[0][0].where);
    expect(where).not.toContain('виноград');
    expect(where).not.toContain('contains');
  });

  it('keeps approved published products live after content edits', async () => {
    const farmer = {
      id: 'u1',
      email: 'f@example.com',
      role: 'farmer' as const,
      locale: 'en' as const,
      displayName: null,
      sellerType: null,
      buyerType: null,
    };
    const existing = {
      id: 'p1',
      ownerUserId: 'u1',
      farmId: null,
      title: 'Hazelnuts',
      description: 'Old',
      category: null,
      variety: null,
      country: null,
      originPlace: null,
      unit: null,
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
      moderatedAt: new Date('2026-01-01T00:00:00.000Z'),
      moderatedById: 'admin1',
      createdAt: new Date(),
      updatedAt: new Date(),
      owner: { id: 'u1', displayName: null, avatarUrl: null },
      farm: null,
      images: [],
      videos: [],
      certificates: [],
    };
    prisma.product.findUnique.mockResolvedValue(existing);
    prisma.product.update.mockResolvedValue({
      ...existing,
      title: 'Updated hazelnuts',
      description: 'New',
      moderationStatus: 'approved',
    });

    await service.update(farmer, 'p1', {
      title: 'Updated hazelnuts',
      description: 'New',
      isPublished: true,
    });

    expect(prisma.product.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          title: 'Updated hazelnuts',
          isPublished: true,
          moderationStatus: 'approved',
        }),
      }),
    );
  });

  it('requeues catalog translations only when source text changes', async () => {
    const syncProduct = jest.fn().mockResolvedValue(undefined);
    const local = new ProductsService(
      prisma as never,
      storage as never,
      ratings as never,
      { enabledIds: jest.fn().mockResolvedValue(null) } as never,
      {
        notifyHarvestAvailable: jest.fn().mockResolvedValue(undefined),
        notifyHarvestPreorderOpen: jest.fn().mockResolvedValue(undefined),
        notifyProductPendingModeration: jest.fn().mockResolvedValue(undefined),
      } as never,
      { syncProduct, whenReady: jest.fn().mockResolvedValue(undefined) } as never,
    );
    const farmer = {
      id: 'u1',
      email: 'f@example.com',
      role: 'farmer' as const,
      locale: 'ka' as const,
      displayName: null,
      sellerType: null,
      buyerType: null,
    };
    const existing = {
      id: 'p1',
      ownerUserId: 'u1',
      farmId: null,
      title: 'ყურძენი',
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
      moderatedAt: new Date('2026-01-01T00:00:00.000Z'),
      moderatedById: 'admin1',
      sourceLocale: 'ka',
      createdAt: new Date(),
      updatedAt: new Date(),
      owner: { id: 'u1', displayName: null, avatarUrl: null },
      farm: null,
      images: [],
      videos: [],
      certificates: [],
      translations: [],
    };
    prisma.product.findUnique.mockResolvedValue(existing);
    prisma.product.update.mockResolvedValue(existing);

    await local.update(farmer, 'p1', { leadTimeDays: 3 });
    expect(syncProduct).not.toHaveBeenCalled();

    prisma.product.update.mockResolvedValue({ ...existing, title: 'ყურძენი აჭარული' });
    await local.update(farmer, 'p1', { title: 'ყურძენი აჭარული' });
    expect(syncProduct).toHaveBeenCalledWith('p1');
  });

  it('orders the public catalog by real listings, then DEMO listings, without dropping rows', async () => {
    const listing = (input: {
      id: string;
      createdAt: string;
      updatedAt: string;
      isDemo?: boolean;
      farmDemo?: boolean;
    }) => ({
      id: input.id,
      title: input.id,
      description: null,
      category: 'fruits',
      variety: null,
      country: 'GE',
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
      supplyPreorderConfirmedCategory: null,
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
      isDemo: input.isDemo ?? false,
      sourceLocale: 'en',
      ownerUserId: 'seller-1',
      createdAt: new Date(input.createdAt),
      updatedAt: new Date(input.updatedAt),
      owner: { id: 'seller-1', displayName: 'Nino' },
      farm: {
        id: 'farm-1',
        name: 'Test Farm',
        region: 'kakheti',
        verificationStatus: 'approved',
        isDemo: input.farmDemo ?? false,
        foundedYear: null,
        farmSizeHectares: null,
        ownershipType: null,
        producerType: null,
        exportMarkets: [],
        history: null,
        description: null,
        sourceLocale: 'en',
        translations: [],
      },
      images: [],
      videos: [],
      certificates: [],
      translations: [],
    });

    prisma.product.findMany.mockResolvedValue([
      listing({
        id: 'demo-updated-today',
        createdAt: '2026-08-03T14:05:08.000Z',
        updatedAt: '2026-12-19T09:37:55.000Z',
        isDemo: true,
      }),
      listing({
        id: 'real-newer',
        createdAt: '2026-12-15T12:14:53.000Z',
        updatedAt: '2026-12-15T13:18:29.000Z',
      }),
      listing({
        id: 'farm-demo',
        createdAt: '2026-12-18T00:00:00.000Z',
        updatedAt: '2026-12-18T00:00:00.000Z',
        farmDemo: true,
      }),
      listing({
        id: 'real-older',
        createdAt: '2026-11-01T00:00:00.000Z',
        updatedAt: '2026-11-02T00:00:00.000Z',
      }),
    ]);

    const results = await service.catalog({});

    expect(prisma.product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          isPublished: true,
          moderationStatus: 'approved',
        }),
      }),
    );
    expect(results.map((product) => product.id)).toEqual([
      'real-newer',
      'real-older',
      'farm-demo',
      'demo-updated-today',
    ]);
    expect(results).toHaveLength(4);
    expect(results.filter((product) => product.isDemo)).toHaveLength(2);

    const newest = await service.catalog({ newest: 2 });
    expect(newest.map((product) => product.id)).toEqual(['real-newer', 'real-older']);
  });

  it('keeps draft-title filters when listing the public catalog', async () => {
    prisma.product.findMany.mockResolvedValue([]);

    await service.catalog({});

    expect(prisma.product.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          isPublished: true,
          moderationStatus: 'approved',
          AND: expect.arrayContaining([
            { title: { not: '' } },
            { title: { notIn: [...INTERNAL_DRAFT_PRODUCT_TITLES] } },
          ]),
        }),
      }),
    );
  });

  it('does not drop draft-title filters when category AND is applied', async () => {
    const categories = { enabledIds: jest.fn().mockResolvedValue(['fruits']) };
    const filtered = new ProductsService(
      prisma as never,
      storage as never,
      ratings as never,
      categories as never,
      {
        notifyHarvestAvailable: jest.fn().mockResolvedValue(undefined),
        notifyHarvestPreorderOpen: jest.fn().mockResolvedValue(undefined),
        notifyProductPendingModeration: jest.fn().mockResolvedValue(undefined),
      } as never,
    );
    prisma.product.findMany.mockResolvedValue([]);

    await filtered.catalog({ category: 'fruits' });

    const where = prisma.product.findMany.mock.calls.at(-1)?.[0]?.where;
    expect(where.AND).toEqual(
      expect.arrayContaining([
        { title: { not: '' } },
        { title: { notIn: [...INTERNAL_DRAFT_PRODUCT_TITLES] } },
        { category: 'fruits' },
      ]),
    );
  });

  it('matches legacy alias rows when filtering by a taxonomy category', async () => {
    prisma.product.findMany.mockResolvedValue([]);

    await service.catalog({ category: 'spices' });
    expect(prisma.product.findMany.mock.calls.at(-1)?.[0]?.where.AND).toEqual(
      expect.arrayContaining([{ category: { in: ['spices', 'bayLeaf'] } }]),
    );

    await service.catalog({ category: 'bayLeaf' });
    expect(prisma.product.findMany.mock.calls.at(-1)?.[0]?.where.AND).toEqual(
      expect.arrayContaining([{ category: { in: ['bayLeaf', 'spices'] } }]),
    );

    await service.catalog({ category: 'other' });
    expect(prisma.product.findMany.mock.calls.at(-1)?.[0]?.where.AND).toEqual(
      expect.arrayContaining([{ category: 'other' }]),
    );
  });

  it('does not restrict region when the catalog query omits it', async () => {
    prisma.product.findMany.mockResolvedValue([]);
    await service.catalog({});
    const where = prisma.product.findMany.mock.calls.at(-1)?.[0]?.where;
    expect(JSON.stringify(where)).not.toContain('region');
    expect(prisma.product.findMany).toHaveBeenCalledTimes(1);
  });

  it('keeps a single region on the existing case-insensitive match', async () => {
    prisma.product.findMany.mockResolvedValue([]);
    await service.catalog({ region: ['imereti'] });
    const where = prisma.product.findMany.mock.calls.at(-1)?.[0]?.where;
    expect(where.AND).toEqual(
      expect.arrayContaining([
        {
          farm: {
            region: { equals: 'imereti', mode: 'insensitive' },
          },
        },
      ]),
    );
    expect(JSON.stringify(where)).not.toContain('"OR"');
  });

  it('matches any of two or three regions in one query', async () => {
    prisma.product.findMany.mockResolvedValue([]);
    await service.catalog({ region: ['kakheti', 'imereti'] });
    await service.catalog({ region: ['kakheti', 'imereti', 'kvemoKartli'] });

    const two = prisma.product.findMany.mock.calls.at(-2)?.[0]?.where;
    const three = prisma.product.findMany.mock.calls.at(-1)?.[0]?.where;
    expect(two.AND).toEqual(
      expect.arrayContaining([
        {
          farm: {
            OR: [
              { region: { equals: 'kakheti', mode: 'insensitive' } },
              { region: { equals: 'imereti', mode: 'insensitive' } },
            ],
          },
        },
      ]),
    );
    expect(three.AND).toEqual(
      expect.arrayContaining([
        {
          farm: {
            OR: [
              { region: { equals: 'kakheti', mode: 'insensitive' } },
              { region: { equals: 'imereti', mode: 'insensitive' } },
              { region: { equals: 'kvemoKartli', mode: 'insensitive' } },
            ],
          },
        },
      ]),
    );
    expect(prisma.product.findMany).toHaveBeenCalledTimes(2);
  });

  it('collapses a repeated region so the product is not requested twice', async () => {
    prisma.product.findMany.mockResolvedValue([]);
    await service.catalog({ region: ['kakheti', 'Kakheti', 'kakheti'] });
    const where = prisma.product.findMany.mock.calls.at(-1)?.[0]?.where;
    expect(where.AND).toEqual(
      expect.arrayContaining([
        {
          farm: {
            region: { equals: 'kakheti', mode: 'insensitive' },
          },
        },
      ]),
    );
    expect(prisma.product.findMany).toHaveBeenCalledTimes(1);
  });

  it('applies region OR together with category, harvest, preorder, and in-season', async () => {
    prisma.product.findMany.mockResolvedValue([]);
    await service.catalog({
      q: 'grape',
      category: 'fruits',
      region: ['kakheti', 'imereti'],
      harvestStatus: 'available',
      preorder: true,
      inSeason: true,
    });
    const where = prisma.product.findMany.mock.calls.at(-1)?.[0]?.where;
    expect(where.AND).toEqual(
      expect.arrayContaining([
        { category: 'fruits' },
        { harvestStatus: 'available' },
        effectivePreorderWhere(),
        { seasonMonths: { has: new Date().getUTCMonth() + 1 } },
        {
          farm: {
            OR: [
              { region: { equals: 'kakheti', mode: 'insensitive' } },
              { region: { equals: 'imereti', mode: 'insensitive' } },
            ],
          },
        },
      ]),
    );
    expect(prisma.product.findMany).toHaveBeenCalledTimes(1);
  });

  it('hides a published draft title from public getById and keeps a real title visible', async () => {
    const published = {
      id: 'p1',
      ownerUserId: 'u1',
      farmId: null,
      title: 'Новый товар',
      description: null,
      category: null,
      variety: null,
      country: null,
      originPlace: null,
      unit: null,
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
      createdAt: new Date(),
      updatedAt: new Date(),
      owner: { id: 'u1', displayName: 'Owner' },
      farm: null,
      images: [],
      videos: [],
      certificates: [],
    };
    prisma.product.findUnique.mockResolvedValue(published);

    await expect(service.getById('p1', null)).rejects.toBeInstanceOf(NotFoundException);

    prisma.product.findUnique.mockResolvedValue({
      ...published,
      title: 'Fresh Kakheti peaches',
    });
    const detail = await service.getById('p1', null);
    expect(detail.title).toBe('Fresh Kakheti peaches');
  });

  it('lets the owner still open a listing that uses an internal draft title', async () => {
    prisma.product.findUnique.mockResolvedValue({
      id: 'p1',
      ownerUserId: 'u1',
      farmId: null,
      title: 'Новый товар',
      description: null,
      category: null,
      variety: null,
      country: null,
      originPlace: null,
      unit: null,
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
      createdAt: new Date(),
      updatedAt: new Date(),
      owner: { id: 'u1', displayName: 'Owner' },
      farm: null,
      images: [],
      videos: [],
      certificates: [],
    });

    const detail = await service.getById('p1', {
      id: 'u1',
      email: 'f@example.com',
      role: 'farmer',
      locale: 'en',
      displayName: null,
    });
    expect(detail.title).toBe('Новый товар');
  });

  it('hides a pending listing from the public catalog and other buyers', async () => {
    const pending = {
      id: 'p1',
      ownerUserId: 'u1',
      farmId: 'farm1',
      title: 'Kakheti hazelnuts',
      description: 'Export grade',
      category: 'nuts',
      variety: 'Anakliuri',
      country: 'Georgia',
      originPlace: 'Gurjaani',
      unit: 'kg',
      minQuantity: 100,
      maxQuantity: 5000,
      currentStock: 800,
      monthlyProduction: 200,
      maxAnnualProduction: 4000,
      seasonMonths: [8, 9],
      harvestStartAt: null,
      harvestEndAt: null,
      forecastQuantity: null,
      harvestStatus: null,
      preorderEnabled: false,
      attributes: { organic: true },
      packagingTypes: ['bag'],
      packagingWeights: ['25 kg'],
      palletSize: null,
      incoterms: ['EXW'],
      carriers: [],
      customDelivery: null,
      nearestPort: 'Poti',
      deliveryAvailable: true,
      leadTimeDays: 7,
      priceFrom: 4.2,
      priceCurrency: 'USD',
      priceNegotiable: true,
      priceDependsOnVolume: false,
      isPublished: false,
      moderationStatus: 'pending',
      moderationNote: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      owner: { id: 'u1', displayName: 'Nino' },
      farm: {
        id: 'farm1',
        name: 'Kakheti Farm',
        region: 'kakheti',
        verificationStatus: 'approved',
        foundedYear: 2012,
        farmSizeHectares: 12,
        ownershipType: 'family',
        exportMarkets: ['DE'],
        history: null,
      },
      images: [
        {
          id: 'img1',
          url: '/api/uploads/products/p1/photo.jpg',
          sortOrder: 0,
          isPrimary: true,
          kind: 'photo',
        },
      ],
      videos: [],
      certificates: [],
    };
    prisma.product.findUnique.mockResolvedValue(pending);

    await expect(service.getById('p1', null)).rejects.toBeInstanceOf(NotFoundException);
    await expect(
      service.getById('p1', {
        id: 'buyer1',
        email: 'buyer@example.com',
        role: 'buyer',
        locale: 'en',
        displayName: 'Buyer',
      }),
    ).rejects.toBeInstanceOf(NotFoundException);

    const adminDetail = await service.getById('p1', {
      id: 'admin1',
      email: 'admin@example.com',
      role: 'admin',
      locale: 'en',
      displayName: 'Admin',
    });
    expect(adminDetail.title).toBe('Kakheti hazelnuts');
    expect(adminDetail.priceFrom).toBe(4.2);
    expect(adminDetail.priceCurrency).toBe('USD');
    expect(adminDetail.images).toEqual([
      expect.objectContaining({ url: '/api/uploads/products/p1/photo.jpg' }),
    ]);
    expect(adminDetail.attributes).toEqual({ organic: true });
    expect(adminDetail.farm?.name).toBe('Kakheti Farm');
  });

  it('rejects a harvest watch on a demo listing', async () => {
    prisma.product.findUnique.mockResolvedValue({
      id: 'p1',
      title: 'Hazelnuts',
      isPublished: true,
      moderationStatus: 'approved',
      ownerUserId: 'seller',
      category: 'nuts',
      harvestStatus: 'soldOut',
      preorderEnabled: false,
      supplyPreorderConfirmedCategory: null,
      isDemo: true,
      farm: { isDemo: true },
    });

    await expect(
      service.watchProduct(
        { id: 'buyer', email: 'b@example.com', role: 'buyer', locale: 'en', displayName: null },
        'p1',
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.harvestWatch.upsert).not.toHaveBeenCalled();
  });

  it('does not offer rewatch for a demo product or a demo farm', async () => {
    const buyer = {
      id: 'buyer',
      email: 'b@example.com',
      role: 'buyer' as const,
      locale: 'en' as const,
      displayName: null,
    };
    const watchedProduct = (isDemo: boolean, farmIsDemo: boolean) => ({
      id: 'p1',
      title: 'Hazelnuts',
      isPublished: true,
      moderationStatus: 'approved',
      category: 'nuts',
      harvestStatus: 'soldOut',
      preorderEnabled: false,
      supplyPreorderConfirmedCategory: null,
      restockExpected: false,
      expectedAvailableAt: null,
      isDemo,
      ownerUserId: 'seller',
      owner: { id: 'seller', displayName: 'Nino' },
      farm: {
        id: 'f1',
        name: 'Farm',
        region: 'kakheti',
        verificationStatus: 'approved',
        isDemo: farmIsDemo,
      },
      images: [{ url: 'https://cdn.example/p1.jpg' }],
    });
    const eligible = watchedProduct(true, false);
    expect(
      isWatchEligible({ ...eligible, preorderEnabled: false }),
    ).toBe(true);

    prisma.harvestWatch.findMany.mockResolvedValue([
      {
        id: 'demo-product',
        createdAt: new Date('2026-08-01T10:00:00.000Z'),
        deliveryStatus: 'sent',
        sentAt: new Date('2026-08-02T10:00:00.000Z'),
        product: eligible,
      },
      {
        id: 'demo-farm',
        createdAt: new Date('2026-08-01T11:00:00.000Z'),
        deliveryStatus: 'skipped',
        sentAt: null,
        product: { ...watchedProduct(false, true), id: 'p2' },
      },
    ]);

    const result = await service.listMyWatches(buyer);

    expect(result.map((item) => [item.id, item.canRewatch])).toEqual([
      ['demo-product', false],
      ['demo-farm', false],
    ]);
  });

  it('keeps a crop expected date private in the watch list', async () => {
    const future = new Date(Date.now() + 30 * 86_400_000);
    const row = (id: string, category: string) => ({
      id,
      createdAt: new Date(),
      deliveryStatus: 'armed',
      sentAt: null,
      product: {
        id: `p-${id}`,
        title: 'Listing',
        category,
        isPublished: true,
        moderationStatus: 'approved',
        harvestStatus: 'soldOut',
        preorderEnabled: true,
        restockExpected: false,
        expectedAvailableAt: future,
        ownerUserId: 'seller1',
        owner: { id: 'seller1', displayName: 'Nino' },
        farm: { id: 'f1', name: 'Farm', region: 'kakheti', verificationStatus: 'approved' },
        images: [{ url: 'https://cdn.example/p.jpg' }],
      },
    });
    prisma.harvestWatch.findMany.mockResolvedValue([row('crop', 'vegetables'), row('jar', 'honey')]);
    ratings.summariesForUsers.mockResolvedValue(new Map());

    const [crop, jar] = await service.listMyWatches({
      id: 'u1',
      email: 'buyer@example.com',
      role: 'buyer',
      locale: 'en',
      displayName: null,
    });

    expect(crop?.expectedAvailableAt).toBeNull();
    expect(jar?.expectedAvailableAt).toBe(future.toISOString());
  });

  it('lists harvest watches for the current user', async () => {
    const createdAt = new Date('2026-08-01T10:00:00.000Z');
    prisma.harvestWatch.findMany.mockResolvedValue([
      {
        id: 'w1',
        createdAt,
        deliveryStatus: 'armed',
        sentAt: null,
        product: {
          id: 'p1',
          title: 'Hazelnuts',
          isPublished: true,
          moderationStatus: 'approved',
          harvestStatus: 'growing',
          preorderEnabled: true,
          restockExpected: true,
          expectedAvailableAt: new Date('2020-01-01T00:00:00.000Z'),
          ownerUserId: 'seller1',
          owner: { id: 'seller1', displayName: 'Nino' },
          farm: {
            id: 'f1',
            name: 'Kakheti Farm',
            region: 'kakheti',
            verificationStatus: 'approved',
          },
          images: [{ url: 'https://cdn.example/p1.jpg' }],
        },
      },
    ]);
    ratings.summariesForUsers.mockResolvedValue(
      new Map([['seller1', { average: 4.5, count: 3 }]]),
    );

    const result = await service.listMyWatches({
      id: 'u1',
      email: 'buyer@example.com',
      role: 'buyer',
      locale: 'en',
      displayName: null,
    });

    expect(prisma.harvestWatch.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { userId: 'u1' },
        orderBy: { createdAt: 'desc' },
      }),
    );
    expect(result).toEqual([
      {
        id: 'w1',
        productId: 'p1',
        productTitle: 'Hazelnuts',
        harvestStatus: 'growing',
        preorderEnabled: true,
        restockExpected: true,
        expectedAvailableAt: null,
        createdAt: createdAt.toISOString(),
        deliveryStatus: 'armed',
        notifiedAt: null,
        canRewatch: false,
        imageUrl: 'https://cdn.example/p1.jpg',
        owner: { id: 'seller1', displayName: 'Nino' },
        sellerRating: { average: 4.5, count: 3 },
        farm: {
          id: 'f1',
          name: 'Kakheti Farm',
          region: 'kakheti',
          verified: true,
        },
      },
    ]);
  });

  it('arms watchers when a listing becomes public with available harvest, without sending inline', async () => {
    const delivery = { recordListingChange: jest.fn().mockResolvedValue(1) };
    const localService = new ProductsService(
      prisma as never,
      storage as never,
      ratings as never,
      { enabledIds: jest.fn().mockResolvedValue(null) } as never,
      { notifyProductPendingModeration: jest.fn().mockResolvedValue(undefined) } as never,
      undefined,
      undefined,
      delivery as never,
    );

    prisma.product.findUnique.mockResolvedValue({
      id: 'p1',
      ownerUserId: 'farmer1',
      title: 'Hazelnuts',
      harvestStatus: 'available',
      preorderEnabled: true,
      isPublished: true,
      moderationStatus: 'approved',
      owner: { id: 'farmer1', displayName: 'Nino', email: 'n@example.com' },
      farm: { name: 'Kakheti Farm' },
      images: [{ id: 'img1', url: '/p1.jpg' }],
      videos: [],
      certificates: [],
    });

    await localService.dispatchHarvestWatchNotifications({
      productId: 'p1',
      previousStatus: 'available',
      previousPreorder: true,
      wasPublic: false,
    });

    const args = delivery.recordListingChange.mock.calls[0][0];
    expect(args).toEqual({
      productId: 'p1',
      previousStatus: 'available',
      previousPreorder: true,
      nextStatus: 'available',
      nextPreorder: true,
      wasPublic: false,
      isPublic: true,
    });
    expect(listingWatchEvent(args)).toBe('available');
    expect(prisma.harvestWatch.findMany).not.toHaveBeenCalled();
  });

  it('does not arm harvest watchers when the listing still uses a draft title', async () => {
    const delivery = { recordListingChange: jest.fn().mockResolvedValue(1) };
    const localService = new ProductsService(
      prisma as never,
      storage as never,
      ratings as never,
      { enabledIds: jest.fn().mockResolvedValue(null) } as never,
      { notifyProductPendingModeration: jest.fn().mockResolvedValue(undefined) } as never,
      undefined,
      undefined,
      delivery as never,
    );

    prisma.product.findUnique.mockResolvedValue({
      id: 'p1',
      ownerUserId: 'farmer1',
      title: 'Новый товар',
      harvestStatus: 'available',
      preorderEnabled: true,
      isPublished: true,
      moderationStatus: 'approved',
      owner: { id: 'farmer1', displayName: 'Nino', email: 'n@example.com' },
      farm: { name: 'Kakheti Farm' },
      images: [{ id: 'img1', url: '/p1.jpg' }],
      videos: [],
      certificates: [],
    });

    await localService.dispatchHarvestWatchNotifications({
      productId: 'p1',
      previousStatus: 'available',
      previousPreorder: true,
      wasPublic: false,
    });

    const args = delivery.recordListingChange.mock.calls[0][0];
    expect(args.isPublic).toBe(false);
    expect(listingWatchEvent(args)).toBeNull();
    expect(prisma.harvestWatch.findMany).not.toHaveBeenCalled();
  });

  it('omits watches whose product is not publicly listed', async () => {
    prisma.harvestWatch.findMany.mockResolvedValue([
      {
        id: 'hidden',
        createdAt: new Date('2026-08-01T10:00:00.000Z'),
        product: {
          id: 'p-draft',
          title: 'Новый товар',
          isPublished: true,
          moderationStatus: 'approved',
          harvestStatus: 'available',
          preorderEnabled: false,
          ownerUserId: 'seller1',
          owner: { id: 'seller1', displayName: 'Nino' },
          farm: null,
          images: [],
        },
      },
    ]);

    const result = await service.listMyWatches({
      id: 'u1',
      email: 'buyer@example.com',
      role: 'buyer',
      locale: 'en',
      displayName: null,
    });
    expect(result).toEqual([]);
  });

  const farmer = {
    id: 'u1',
    email: 'f@example.com',
    role: 'farmer' as const,
    locale: 'en' as const,
    displayName: null,
  };

  const completeListing = {
    title: 'Kakheti hazelnuts',
    category: 'nuts',
    unit: 'kg',
    priceFrom: 4.2,
    priceCurrency: 'GEL' as const,
    harvestStatus: 'available' as const,
  };

  function productRow(overrides: Record<string, unknown> = {}) {
    return {
      id: 'p1',
      ownerUserId: 'u1',
      farmId: null,
      title: 'Hazelnuts',
      description: null,
      category: null,
      variety: null,
      country: 'Georgia',
      originPlace: null,
      unit: null,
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
      isPublished: false,
      moderationStatus: 'draft',
      moderationNote: null,
      createdAt: new Date(),
      updatedAt: new Date(),
      owner: { id: 'u1', displayName: null },
      farm: null,
      images: [],
      videos: [],
      certificates: [],
      ...overrides,
    };
  }

  it('rejects a new publication that has no photo and still saves a draft', async () => {
    prisma.farm.findUnique.mockResolvedValue(null);

    await expect(
      service.create(farmer, { ...completeListing, isPublished: true } as never),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.product.create).not.toHaveBeenCalled();

    prisma.product.create.mockResolvedValue(
      productRow({
        ...completeListing,
        isPublished: false,
        moderationStatus: 'draft',
      }),
    );
    await service.create(farmer, { ...completeListing, isPublished: false } as never);
    expect(prisma.product.create).toHaveBeenCalled();
  });

  it('keeps an already published product without a photo editable', async () => {
    const live = productRow({
      ...completeListing,
      isPublished: true,
      moderationStatus: 'approved',
    });
    prisma.product.findUnique.mockResolvedValue(live);
    prisma.productImage.count.mockResolvedValue(0);
    prisma.product.update.mockResolvedValue({ ...live, title: 'Updated hazelnuts' });

    await service.update(farmer, 'p1', {
      title: 'Updated hazelnuts',
      isPublished: true,
    } as never);

    expect(prisma.product.update).toHaveBeenCalled();
    expect(prisma.productImage.count).not.toHaveBeenCalled();
  });

  it('rejects publishing a draft that has no photo', async () => {
    prisma.product.findUnique.mockResolvedValue(productRow({ ...completeListing, isPublished: false }));
    prisma.productImage.count.mockResolvedValue(0);

    await expect(
      service.update(farmer, 'p1', { ...completeListing, isPublished: true } as never),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.product.update).not.toHaveBeenCalled();
  });

  type StoredImage = {
    id: string;
    key: string;
    isPrimary: boolean;
    productId: string;
  };

  /**
   * Runs transaction callbacks one at a time, which is what
   * `SELECT ... FOR UPDATE` does for a single product row. This is not a
   * two-session Postgres test.
   */
  function installLockedImages(initial: StoredImage[], productOverrides: Record<string, unknown> = {}) {
    let images = initial.map((image) => ({ ...image }));
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      productImage: {
        findFirst: jest.fn(async ({ where }: { where: { id?: string; productId?: string } }) => {
          return (
            images.find((image) => {
              if (where.id && image.id !== where.id) {
                return false;
              }
              if (where.productId && image.productId !== where.productId) {
                return false;
              }
              return true;
            }) ?? null
          );
        }),
        count: jest.fn(async () => images.length),
        delete: jest.fn(async ({ where }: { where: { id: string } }) => {
          images = images.filter((image) => image.id !== where.id);
        }),
        update: jest.fn(async ({ where, data }: { where: { id: string }; data: { isPrimary?: boolean } }) => {
          images = images.map((image) => (image.id === where.id ? { ...image, ...data } : image));
        }),
      },
      product: { update: jest.fn() },
    };
    let tail = Promise.resolve();
    prisma.$transaction.mockImplementation((fn: (client: typeof tx) => Promise<unknown>) => {
      const run = tail.then(() => fn(tx));
      tail = run.then(
        () => undefined,
        () => undefined,
      );
      return run;
    });
    prisma.product.findUnique.mockResolvedValue(
      productRow({
        isPublished: true,
        moderationStatus: 'approved',
        ...productOverrides,
      }),
    );
    jest.spyOn(service, 'getById').mockResolvedValue({ id: 'p1' } as never);
    return {
      tx,
      remaining: () => images,
    };
  }

  it('deletes one photo from a published product that still has another', async () => {
    const store = installLockedImages([
      { id: 'img1', key: 'k1', isPrimary: true, productId: 'p1' },
      { id: 'img2', key: 'k2', isPrimary: false, productId: 'p1' },
    ]);

    await service.removeImage(farmer, 'p1', 'img1');

    expect(store.remaining()).toEqual([
      { id: 'img2', key: 'k2', isPrimary: true, productId: 'p1' },
    ]);
    expect(store.tx.$queryRaw).toHaveBeenCalled();
    expect(prisma.product.update).not.toHaveBeenCalled();
  });

  it('rejects deleting the last photo of a published product', async () => {
    const store = installLockedImages([
      { id: 'img1', key: 'k1', isPrimary: true, productId: 'p1' },
    ]);

    await expect(service.removeImage(farmer, 'p1', 'img1')).rejects.toBeInstanceOf(BadRequestException);
    expect(store.remaining()).toHaveLength(1);
    expect(store.tx.product.update).not.toHaveBeenCalled();
    expect(prisma.product.update).not.toHaveBeenCalled();
  });

  it('does not let two concurrent deletions empty a published product', async () => {
    const store = installLockedImages([
      { id: 'img1', key: 'k1', isPrimary: true, productId: 'p1' },
      { id: 'img2', key: 'k2', isPrimary: false, productId: 'p1' },
    ]);

    const results = await Promise.allSettled([
      service.removeImage(farmer, 'p1', 'img1'),
      service.removeImage(farmer, 'p1', 'img2'),
    ]);

    expect(results.filter((result) => result.status === 'fulfilled')).toHaveLength(1);
    const rejected = results.find((result) => result.status === 'rejected');
    expect(rejected?.status).toBe('rejected');
    if (rejected?.status === 'rejected') {
      expect(rejected.reason).toBeInstanceOf(BadRequestException);
    }
    expect(store.remaining()).toHaveLength(1);
    expect(store.tx.$queryRaw).toHaveBeenCalled();
  });

  it('still lets a draft delete its last photo', async () => {
    const store = installLockedImages(
      [{ id: 'img1', key: 'k1', isPrimary: true, productId: 'p1' }],
      { isPublished: false, moderationStatus: 'draft' },
    );

    await service.removeImage(farmer, 'p1', 'img1');

    expect(store.remaining()).toHaveLength(0);
  });

  it('does not unpublish a legacy published product that already has no photos', async () => {
    const live = productRow({ isPublished: true, moderationStatus: 'approved' });
    prisma.product.findUnique.mockResolvedValue(live);
    const tx = {
      $queryRaw: jest.fn().mockResolvedValue([]),
      productImage: {
        findFirst: jest.fn().mockResolvedValue(null),
        count: jest.fn(),
        delete: jest.fn(),
      },
      product: { update: jest.fn() },
    };
    prisma.$transaction.mockImplementation((fn: (client: typeof tx) => Promise<unknown>) => fn(tx));

    await expect(service.removeImage(farmer, 'p1', 'missing')).rejects.toBeInstanceOf(NotFoundException);
    expect(tx.productImage.delete).not.toHaveBeenCalled();
    expect(tx.product.update).not.toHaveBeenCalled();
    expect(prisma.product.update).not.toHaveBeenCalled();
    expect(live.isPublished).toBe(true);
  });

  it.each([
    ['title', { ...completeListing, title: 'Untitled product', isPublished: true }],
    ['priceFrom', { ...completeListing, priceFrom: undefined, isPublished: true }],
    ['category', { ...completeListing, category: undefined, isPublished: true }],
    ['unit', { ...completeListing, unit: undefined, isPublished: true }],
    ['priceCurrency', { ...completeListing, priceCurrency: undefined, isPublished: true }],
  ] as const)('rejects published create missing %s', async (field, dto) => {
    prisma.farm.findUnique.mockResolvedValue(null);

    await expect(service.create(farmer, dto as never)).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.product.create).not.toHaveBeenCalled();
    void field;
  });

  it('still creates a title-only draft', async () => {
    prisma.farm.findUnique.mockResolvedValue(null);
    prisma.product.create.mockResolvedValue(productRow({ title: 'Untitled product' }));

    await service.create(farmer, { title: 'Untitled product', isPublished: false } as never);

    expect(prisma.product.create).toHaveBeenCalled();
  });

  it('rejects publishing an incomplete draft and allows a complete publish', async () => {
    const draft = productRow({ title: 'Hazelnuts' });
    prisma.product.findUnique.mockResolvedValue(draft);

    await expect(
      service.update(farmer, 'p1', { isPublished: true } as never),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.product.update).not.toHaveBeenCalled();

    prisma.product.findUnique.mockResolvedValue(draft);
    prisma.product.update.mockResolvedValue(
      productRow({
        ...completeListing,
        isPublished: true,
        moderationStatus: 'pending',
      }),
    );

    await service.update(farmer, 'p1', { ...completeListing, isPublished: true } as never);

    expect(prisma.product.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          isPublished: true,
          moderationStatus: 'pending',
          title: 'Kakheti hazelnuts',
          priceFrom: 4.2,
        }),
      }),
    );
  });

  it('keeps a legacy category on update but rejects newly choosing one', async () => {
    const legacy = productRow({ ...completeListing, category: 'organic' });
    prisma.product.findUnique.mockResolvedValue(legacy);
    prisma.product.update.mockResolvedValue(legacy);

    await service.update(farmer, 'p1', { category: 'organic', priceFrom: 5 } as never);
    expect(prisma.product.update).toHaveBeenCalledTimes(1);

    prisma.product.update.mockClear();
    prisma.product.findUnique.mockResolvedValue(productRow(completeListing));
    for (const category of ['organic', 'other', 'bayLeaf']) {
      await expect(service.update(farmer, 'p1', { category } as never)).rejects.toBeInstanceOf(
        BadRequestException,
      );
    }
    expect(prisma.product.update).not.toHaveBeenCalled();

    prisma.product.findUnique.mockResolvedValue(legacy);
    prisma.product.update.mockResolvedValue(productRow({ ...completeListing, category: 'honey' }));
    await service.update(farmer, 'p1', { category: 'honey' } as never);
    expect(prisma.product.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ category: 'honey' }) }),
    );
  });

  it('keeps an already published listing without harvest status editable', async () => {
    const { harvestStatus: _status, ...withoutStatus } = completeListing;
    const live = productRow({ ...withoutStatus, isPublished: true, moderationStatus: 'approved' });
    prisma.product.findUnique.mockResolvedValue(live);
    prisma.product.update.mockResolvedValue(live);

    await service.update(farmer, 'p1', { priceFrom: 5, isPublished: true } as never);
    expect(prisma.product.update).toHaveBeenCalledTimes(1);
    expect(JSON.stringify(prisma.product.update.mock.calls[0])).not.toContain('harvestStatus');
  });

  it('rejects first publication without a harvest status, and growing for supplies', async () => {
    const { harvestStatus: _status, ...withoutStatus } = completeListing;
    prisma.product.findUnique.mockResolvedValue(productRow(withoutStatus));
    await expect(service.update(farmer, 'p1', { isPublished: true } as never)).rejects.toThrow(
      /harvestStatus/,
    );

    prisma.product.findUnique.mockResolvedValue(
      productRow({ ...completeListing, category: 'seeds', harvestStatus: 'growing' }),
    );
    await expect(service.update(farmer, 'p1', { isPublished: true } as never)).rejects.toThrow(
      /harvestStatus/,
    );
    expect(prisma.product.update).not.toHaveBeenCalled();
  });

  const UNAVAILABLE = 'harvestStatus growing is not available for category seeds';

  it('explains an unavailable status instead of reporting it missing', async () => {
    prisma.product.findUnique.mockResolvedValue(
      productRow({ ...completeListing, category: 'seeds', harvestStatus: 'growing' }),
    );
    const error = await service
      .update(farmer, 'p1', { isPublished: true } as never)
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(BadRequestException);
    expect((error as Error).message).toContain(UNAVAILABLE);
    expect((error as Error).message).not.toContain('Missing');
  });

  it('rejects moving a growing live listing into a supply category', async () => {
    prisma.product.findUnique.mockResolvedValue(
      productRow({
        ...completeListing,
        category: 'vegetables',
        harvestStatus: 'growing',
        isPublished: true,
        moderationStatus: 'approved',
      }),
    );
    await expect(service.update(farmer, 'p1', { category: 'seeds' } as never)).rejects.toThrow(
      UNAVAILABLE,
    );
    expect(prisma.product.update).not.toHaveBeenCalled();
  });

  it('rejects the same move on a draft', async () => {
    prisma.product.findUnique.mockResolvedValue(
      productRow({ ...completeListing, category: 'vegetables', harvestStatus: 'growing' }),
    );
    await expect(service.update(farmer, 'p1', { category: 'seeds' } as never)).rejects.toThrow(
      UNAVAILABLE,
    );
    expect(prisma.product.update).not.toHaveBeenCalled();
  });

  it('does not let a live listing without a status pick growing for a supply', async () => {
    const { harvestStatus: _status, ...withoutStatus } = completeListing;
    prisma.product.findUnique.mockResolvedValue(
      productRow({
        ...withoutStatus,
        category: 'seeds',
        isPublished: true,
        moderationStatus: 'approved',
      }),
    );
    await expect(
      service.update(farmer, 'p1', { harvestStatus: 'growing', isPublished: true } as never),
    ).rejects.toThrow(UNAVAILABLE);
    expect(prisma.product.update).not.toHaveBeenCalled();
  });

  it('rejects creating a supply listing as growing, even as a draft', async () => {
    prisma.farm.findUnique.mockResolvedValue(null);
    await expect(
      service.create(farmer, {
        ...completeListing,
        category: 'seeds',
        harvestStatus: 'growing',
        isPublished: false,
      } as never),
    ).rejects.toThrow(UNAVAILABLE);
    expect(prisma.product.create).not.toHaveBeenCalled();
  });

  it('keeps an existing supply listing marked growing editable until status or category changes', async () => {
    const live = productRow({
      ...completeListing,
      category: 'seeds',
      harvestStatus: 'growing',
      isPublished: true,
      moderationStatus: 'approved',
    });
    prisma.product.findUnique.mockResolvedValue(live);
    prisma.product.update.mockResolvedValue(live);

    await service.update(farmer, 'p1', { priceFrom: 5 } as never);
    expect(prisma.product.update).toHaveBeenCalledTimes(1);

    prisma.product.update.mockClear();
    prisma.product.update.mockResolvedValue({ ...live, harvestStatus: 'available' });
    await service.update(farmer, 'p1', { harvestStatus: 'available' } as never);
    expect(prisma.product.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ harvestStatus: 'available' }) }),
    );
  });

  describe('supplies and equipment without harvest planning', () => {
    const photo = [{ id: 'img1', url: 'https://cdn.example.com/p1.jpg', kind: 'overview' }];
    const supplyListing = { ...completeListing, category: 'fertilizers', unit: 'kg' };

    it('rejects new harvest dates, forecast and season months on a supply', async () => {
      prisma.farm.findUnique.mockResolvedValue(null);
      for (const extra of [
        { harvestStartAt: '2027-06-01' },
        { forecastQuantity: 500 },
        { seasonMonths: [5, 6] },
      ]) {
        await expect(
          service.create(farmer, { ...supplyListing, isPublished: false, ...extra } as never),
        ).rejects.toThrow(/only available for crops/);
      }
      expect(prisma.product.create).not.toHaveBeenCalled();
    });

    it.each(['fertilizers', 'seeds', 'honey', 'wine', 'other'])(
      'accepts pre-orders on a %s listing',
      async (category) => {
        prisma.farm.findUnique.mockResolvedValue(null);
        const draft = { ...completeListing, category, unit: 'kg', isPublished: false };
        prisma.product.create.mockResolvedValue(productRow({ ...draft, preorderEnabled: true }));
        await service.create(farmer, { ...draft, preorderEnabled: true } as never);
        expect(prisma.product.create).toHaveBeenCalledWith(
          expect.objectContaining({ data: expect.objectContaining({ preorderEnabled: true }) }),
        );
      },
    );

    it('rejects Growing newly set on a produced-goods listing and keeps a stored one editable', async () => {
      prisma.farm.findUnique.mockResolvedValue(null);
      await expect(
        service.create(farmer, {
          ...completeListing,
          category: 'honey',
          unit: 'kg',
          harvestStatus: 'growing',
          isPublished: false,
        } as never),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.product.create).not.toHaveBeenCalled();

      const live = productRow({
        ...completeListing,
        category: 'honey',
        unit: 'kg',
        harvestStatus: 'growing',
        isPublished: true,
        moderationStatus: 'approved',
      });
      prisma.product.findUnique.mockResolvedValue(live);
      prisma.product.update.mockResolvedValue(live);
      await service.update(farmer, 'p1', { priceFrom: 5 } as never);
      expect(prisma.product.update).toHaveBeenCalledTimes(1);
    });

    it('lets seeds keep planting-season months but not a harvest plan', async () => {
      prisma.farm.findUnique.mockResolvedValue(null);
      const seeds = { ...completeListing, category: 'seeds', unit: 'kg', isPublished: false };
      await expect(
        service.create(farmer, { ...seeds, harvestStartAt: '2027-06-01' } as never),
      ).rejects.toThrow(/not available for seeds and planting material/);
      expect(prisma.product.create).not.toHaveBeenCalled();

      prisma.product.create.mockResolvedValue(productRow({ ...seeds, seasonMonths: [3, 4] }));
      await service.create(farmer, { ...seeds, seasonMonths: [3, 4] } as never);
      expect(prisma.product.create).toHaveBeenCalledWith(
        expect.objectContaining({ data: expect.objectContaining({ seasonMonths: [3, 4] }) }),
      );
    });

    it('keeps stored harvest-plan values on a supply listing editable without discarding them', async () => {
      const legacy = productRow({
        ...supplyListing,
        seasonMonths: [6, 7],
        harvestStartAt: new Date('2026-06-01T00:00:00.000Z'),
        forecastQuantity: 1000,
        preorderEnabled: true,
        isPublished: true,
        moderationStatus: 'approved',
      });
      prisma.product.findUnique.mockResolvedValue(legacy);
      prisma.product.update.mockResolvedValue(legacy);

      await service.update(farmer, 'p1', { priceFrom: 5 } as never);
      expect(prisma.product.update).toHaveBeenCalledTimes(1);
      const data = prisma.product.update.mock.calls[0]?.[0]?.data;
      expect(data.preorderEnabled ?? true).toBe(true);
      expect(data.seasonMonths ?? [6, 7]).toEqual([6, 7]);
      expect(data.harvestStartAt ?? legacy.harvestStartAt).toEqual(legacy.harvestStartAt);
      expect(data.forecastQuantity ?? 1000).toBe(1000);

      prisma.product.update.mockClear();
      await expect(
        service.update(farmer, 'p1', { forecastQuantity: 2000 } as never),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(prisma.product.update).not.toHaveBeenCalled();
    });

    function allowedCategories(and: unknown[]): string[][] {
      return (and as Array<{ OR?: Array<{ category?: { in?: string[] } }> }>)
        .map((clause) => clause.OR?.find((branch) => branch.category?.in)?.category?.in)
        .filter((ids): ids is string[] => Array.isArray(ids));
    }

    it('filters pre-orders across every category and season months by profile', async () => {
      prisma.product.findMany.mockResolvedValue([]);
      await service.catalog({ preorder: true, inSeason: true });
      const and = prisma.product.findMany.mock.calls.at(-1)?.[0]?.where.AND as unknown[];
      expect(and).toEqual(expect.arrayContaining([effectivePreorderWhere()]));
      const allowed = allowedCategories(and);
      expect(allowed).toHaveLength(1);
      const [seasonAllowed] = allowed;
      for (const id of ['agriculturalMachinery', 'fertilizers', 'packaging', 'honey', 'wine', 'other']) {
        expect(seasonAllowed).not.toContain(id);
      }
      for (const id of ['seeds', 'vegetables', 'fruits', 'spices', 'flowers', 'bayLeaf']) {
        expect(seasonAllowed).toContain(id);
      }
    });

    it('limits the Growing filter to crop categories', async () => {
      prisma.product.findMany.mockResolvedValue([]);
      await service.catalog({ harvestStatus: 'growing' });
      const and = prisma.product.findMany.mock.calls.at(-1)?.[0]?.where.AND as unknown[];
      const [growingAllowed] = allowedCategories(and);
      for (const id of ['honey', 'wine', 'seeds', 'fertilizers', 'other', 'organic', 'unknownCategory']) {
        expect(growingAllowed).not.toContain(id);
      }
      for (const id of ['fruits', 'vegetables', 'tea', 'bayLeaf']) {
        expect(growingAllowed).toContain(id);
      }
      expect(and).toEqual(
        expect.arrayContaining([
          { OR: [{ category: null }, { category: { in: growingAllowed } }] },
        ]),
      );
    });

    it('records one availability event when a supply comes back in stock with pre-orders', async () => {
      const delivery = { recordListingChange: jest.fn().mockResolvedValue(1) };
      const localService = new ProductsService(
        prisma as never,
        storage as never,
        ratings as never,
        { enabledIds: jest.fn().mockResolvedValue(null) } as never,
        { notifyProductPendingModeration: jest.fn().mockResolvedValue(undefined) } as never,
        undefined,
        undefined,
        delivery as never,
      );
      prisma.product.findUnique.mockResolvedValue({
        id: 'p1',
        ownerUserId: 'farmer1',
        title: 'Tractor',
        category: 'agriculturalMachinery',
        harvestStatus: 'available',
        preorderEnabled: true,
        supplyPreorderConfirmedCategory: 'agriculturalMachinery',
        isPublished: true,
        moderationStatus: 'approved',
        owner: { id: 'farmer1', displayName: 'Nino', email: 'n@example.com' },
        farm: { name: 'Kakheti Farm' },
        images: photo,
        videos: [],
        certificates: [],
      });

      await localService.dispatchHarvestWatchNotifications({
        productId: 'p1',
        previousStatus: 'soldOut',
        previousPreorder: false,
        wasPublic: true,
      });

      const args = delivery.recordListingChange.mock.calls[0][0];
      expect(args).toEqual(expect.objectContaining({ productId: 'p1', isPublic: true }));
      expect(listingWatchEvent(args)).toBe('available');
    });

    it('reports pre-orders on a watched supply listing', async () => {
      prisma.harvestWatch.findMany.mockResolvedValue([
        {
          productId: 'p1',
          createdAt: new Date('2026-01-01T00:00:00.000Z'),
          product: {
            id: 'p1',
            title: 'Agroperlite',
            isPublished: true,
            moderationStatus: 'approved',
            category: 'growingSubstrates',
            harvestStatus: 'available',
            preorderEnabled: true,
            supplyPreorderConfirmedCategory: 'growingSubstrates',
            ownerUserId: 'farmer1',
            images: photo,
            owner: { id: 'farmer1', displayName: 'Nino' },
            farm: null,
          },
        },
      ]);
      const [item] = await service.listMyWatches({
        id: 'u1',
        email: 'buyer@example.com',
        role: 'buyer',
        locale: 'en',
        displayName: null,
      });
      expect(item?.preorderEnabled).toBe(true);
      expect(item?.category).toBe('growingSubstrates');
    });
  });

  describe('optional expected date and restock flag', () => {
    it.each(['nuts', 'honey', 'seeds', 'fertilizers', 'other'])(
      'publishes a %s listing with pre-order and no expected date',
      async (category) => {
        const live = productRow({
          ...completeListing,
          category,
          isPublished: true,
          moderationStatus: 'approved',
        });
        prisma.product.findUnique.mockResolvedValue(live);
        prisma.product.update.mockResolvedValue({ ...live, preorderEnabled: true });
        await service.update(farmer, 'p1', { preorderEnabled: true, isPublished: true } as never);
        const data = prisma.product.update.mock.calls.at(-1)?.[0]?.data;
        expect(data.preorderEnabled).toBe(true);
        expect(data.expectedAvailableAt).toBeUndefined();
        expect(data.restockExpected).toBeUndefined();
      },
    );

    it('stores a past date and the flag, clears the date with null, and leaves both untouched when omitted', async () => {
      const live = productRow({
        ...completeListing,
        isPublished: true,
        moderationStatus: 'approved',
      });
      prisma.product.findUnique.mockResolvedValue(live);
      prisma.product.update.mockResolvedValue(live);

      await service.update(farmer, 'p1', {
        expectedAvailableAt: '2020-01-15',
        restockExpected: true,
      } as never);
      let data = prisma.product.update.mock.calls.at(-1)?.[0]?.data;
      expect(data.expectedAvailableAt).toEqual(new Date('2020-01-15'));
      expect(data.restockExpected).toBe(true);

      await service.update(farmer, 'p1', { expectedAvailableAt: null } as never);
      data = prisma.product.update.mock.calls.at(-1)?.[0]?.data;
      expect(data.expectedAvailableAt).toBeNull();

      await service.update(farmer, 'p1', { priceFrom: 5 } as never);
      data = prisma.product.update.mock.calls.at(-1)?.[0]?.data;
      expect(data.expectedAvailableAt).toBeUndefined();
      expect(data.restockExpected).toBeUndefined();

      await service.update(farmer, 'p1', { restockExpected: null } as never);
      data = prisma.product.update.mock.calls.at(-1)?.[0]?.data;
      expect(data.restockExpected).toBeUndefined();
    });

    it('defaults both on create', async () => {
      prisma.farm.findUnique.mockResolvedValue(null);
      prisma.product.create.mockResolvedValue(productRow({ ...completeListing }));
      await service.create(farmer, { ...completeListing, isPublished: false } as never);
      expect(prisma.product.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({ restockExpected: false, expectedAvailableAt: null }),
        }),
      );
    });
  });

  it('rejects clearing the price on a complete published listing', async () => {
    const live = productRow({
      ...completeListing,
      isPublished: true,
      moderationStatus: 'approved',
    });
    prisma.product.findUnique.mockResolvedValue(live);

    await expect(
      service.update(farmer, 'p1', { priceFrom: null, isPublished: true } as never),
    ).rejects.toBeInstanceOf(BadRequestException);
    expect(prisma.product.update).not.toHaveBeenCalled();
  });

  it('updates a complete published listing and keeps it approved', async () => {
    const live = productRow({
      ...completeListing,
      isPublished: true,
      moderationStatus: 'approved',
      moderatedAt: new Date('2026-01-01T00:00:00.000Z'),
      moderatedById: 'admin1',
    });
    prisma.product.findUnique.mockResolvedValue(live);
    prisma.product.update.mockResolvedValue({
      ...live,
      title: 'Updated hazelnuts',
    });

    await service.update(farmer, 'p1', {
      title: 'Updated hazelnuts',
      isPublished: true,
    } as never);

    expect(prisma.product.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          title: 'Updated hazelnuts',
          isPublished: true,
          moderationStatus: 'approved',
        }),
      }),
    );
  });

  it('marks an owned product soldOut without deleting it or changing other fields', async () => {
    const live = productRow({
      ...completeListing,
      description: 'Keep this description',
      currentStock: 800,
      harvestStatus: 'available',
      preorderEnabled: false,
      isPublished: true,
      moderationStatus: 'approved',
      images: [
        {
          id: 'img1',
          url: '/photo.jpg',
          sortOrder: 0,
          isPrimary: true,
          kind: 'photo',
        },
      ],
      certificates: [],
    });
    const updated = { ...live, harvestStatus: 'soldOut' };
    prisma.product.findUnique.mockResolvedValue(live);
    prisma.product.update.mockResolvedValue(updated);

    const result = await service.update(farmer, 'p1', { harvestStatus: 'soldOut' } as never);

    expect(prisma.product.delete).not.toHaveBeenCalled();
    expect(prisma.product.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'p1' },
        data: expect.objectContaining({
          harvestStatus: 'soldOut',
          currentStock: undefined,
          title: undefined,
          description: undefined,
          isPublished: true,
          moderationStatus: 'approved',
        }),
      }),
    );
    expect(result.harvestStatus).toBe('soldOut');
    expect(result.title).toBe('Kakheti hazelnuts');
    expect(result.description).toBe('Keep this description');
    expect(result.currentStock).toBe(800);
    expect(result.images).toEqual([
      expect.objectContaining({ url: '/photo.jpg' }),
    ]);
    expect(prisma.harvestWatch.findMany).not.toHaveBeenCalled();
  });

  it('rejects harvestStatus updates for a product owned by another seller', async () => {
    prisma.product.findUnique.mockResolvedValue(
      productRow({
        ownerUserId: 'other-seller',
        harvestStatus: 'available',
      }),
    );

    await expect(
      service.update(farmer, 'p1', { harvestStatus: 'soldOut' } as never),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.product.update).not.toHaveBeenCalled();
    expect(prisma.product.delete).not.toHaveBeenCalled();
  });

  it('does not create a watch event when a listing is marked soldOut', async () => {
    const delivery = { recordListingChange: jest.fn().mockResolvedValue(1) };
    const localService = new ProductsService(
      prisma as never,
      storage as never,
      ratings as never,
      { enabledIds: jest.fn().mockResolvedValue(null) } as never,
      { notifyProductPendingModeration: jest.fn().mockResolvedValue(undefined) } as never,
      undefined,
      undefined,
      delivery as never,
    );
    const live = productRow({
      ...completeListing,
      harvestStatus: 'available',
      isPublished: true,
      moderationStatus: 'approved',
      images: [{ id: 'img1', url: '/p1.jpg' }],
    });
    prisma.product.findUnique.mockResolvedValue(live);
    prisma.product.update.mockResolvedValue({ ...live, harvestStatus: 'soldOut' });

    await localService.update(farmer, 'p1', { harvestStatus: 'soldOut' } as never);

    const args = delivery.recordListingChange.mock.calls[0][0];
    expect(args).toEqual(
      expect.objectContaining({ previousStatus: 'available', nextStatus: 'soldOut' }),
    );
    expect(listingWatchEvent(args)).toBeNull();
    expect(prisma.harvestWatch.findMany).not.toHaveBeenCalled();
  });

  it('arms existing watches when a sold-out listing becomes available or limited', async () => {
    const delivery = { recordListingChange: jest.fn().mockResolvedValue(1) };
    const localService = new ProductsService(
      prisma as never,
      storage as never,
      ratings as never,
      { enabledIds: jest.fn().mockResolvedValue(null) } as never,
      { notifyProductPendingModeration: jest.fn().mockResolvedValue(undefined) } as never,
      undefined,
      undefined,
      delivery as never,
    );

    for (const harvestStatus of ['available', 'limited'] as const) {
      delivery.recordListingChange.mockClear();
      prisma.product.findUnique.mockResolvedValue({
        id: 'p1',
        ownerUserId: 'farmer1',
        title: 'Hazelnuts',
        harvestStatus,
        preorderEnabled: false,
        isPublished: true,
        moderationStatus: 'approved',
        owner: { id: 'farmer1', displayName: 'Nino', email: 'n@example.com' },
        farm: { name: 'Kakheti Farm' },
        images: [{ id: 'img1', url: '/p1.jpg' }],
        videos: [],
        certificates: [],
      });

      await localService.dispatchHarvestWatchNotifications({
        productId: 'p1',
        previousStatus: 'soldOut',
        previousPreorder: false,
        wasPublic: true,
      });

      const args = delivery.recordListingChange.mock.calls[0][0];
      expect(args).toEqual(
        expect.objectContaining({ productId: 'p1', nextStatus: harvestStatus, isPublic: true }),
      );
      expect(listingWatchEvent(args)).toBe('available');
    }
  });

  it('attaches owner-only view and HarvestWatch counts on listMine without watcher identities', async () => {
    prisma.product.findMany.mockResolvedValue([
      productRow({
        id: 'p1',
        isPublished: true,
        moderationStatus: 'approved',
      }),
    ]);
    prisma.productView.groupBy.mockResolvedValue([
      { productId: 'p1', _count: { _all: 124 } },
    ]);
    prisma.harvestWatch.groupBy.mockResolvedValue([
      { productId: 'p1', _count: { _all: 8 } },
    ]);

    const listed = await service.listMine(farmer);

    expect(listed).toHaveLength(1);
    expect(listed[0].viewCount).toBe(124);
    expect(listed[0].watchCount).toBe(8);
    expect(prisma.harvestWatch.groupBy).toHaveBeenCalledWith(
      expect.objectContaining({
        where: {
          productId: { in: ['p1'] },
          deliveryStatus: { notIn: ['sent', 'failed', 'skipped'] },
        },
      }),
    );
    expect(JSON.stringify(listed)).not.toContain('visitorKey');
    expect(JSON.stringify(listed)).not.toContain('viewerUserId');
    expect(listed[0]).not.toHaveProperty('harvestWatches');
    expect(listed[0]).not.toHaveProperty('views');
    expect(prisma.harvestWatch.findMany).not.toHaveBeenCalled();
  });

  it('attaches the private availability prompt on listMine from the stored values', async () => {
    prisma.product.findMany.mockResolvedValue([
      productRow({ id: 'honey', category: 'honey', harvestStatus: 'growing' }),
      productRow({
        id: 'veg',
        category: 'vegetables',
        harvestStatus: 'available',
        expectedAvailableAt: null,
      }),
      productRow({ id: 'draft', category: 'vegetables', harvestStatus: null }),
    ]);
    prisma.productView.groupBy.mockResolvedValue([]);
    prisma.harvestWatch.groupBy.mockResolvedValue([]);

    const listed = await service.listMine(farmer);

    expect(listed.map((item) => [item.id, item.availabilityPrompt])).toEqual([
      ['honey', 'growingNotUsed'],
      ['veg', null],
      ['draft', 'noStatus'],
    ]);
    // Owner payload keeps the stored status the prompt is about.
    expect(listed[0].harvestStatus).toBe('growing');
  });

  it('records a public product-detail view for a guest and skips the seller', async () => {
    const live = productRow({
      isPublished: true,
      moderationStatus: 'approved',
      title: 'Kakheti hazelnuts',
    });
    // Honour Prisma `select`. Returning the full row hid the production bug:
    // isPubliclyListedProduct treats a missing title as an internal draft.
    prisma.product.findUnique.mockImplementation(
      async (args: { select?: Record<string, boolean> }) => {
        const select = args?.select;
        if (!select) return live;
        return Object.fromEntries(
          Object.entries(select)
            .filter(([, include]) => include)
            .map(([key]) => [key, live[key as keyof typeof live]]),
        );
      },
    );
    prisma.productView.findFirst.mockResolvedValue(null);
    prisma.productView.create.mockResolvedValue({ id: 'v1' });

    const guest = await service.recordPublicProductView('p1', null, {
      ip: '203.0.113.10',
      userAgent: 'Mozilla/5.0',
    });
    expect(guest).toEqual({ recorded: true });
    expect(prisma.product.findUnique).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: 'p1' },
        select: expect.objectContaining({
          title: true,
          isPublished: true,
          moderationStatus: true,
          ownerUserId: true,
        }),
      }),
    );
    expect(prisma.productView.create).toHaveBeenCalledWith({
      data: expect.objectContaining({
        productId: 'p1',
        source: 'organic',
        viewerUserId: null,
      }),
    });
    const created = prisma.productView.create.mock.calls[0][0] as {
      data: { visitorKey: string };
    };
    expect(created.data.visitorKey.startsWith('guest:')).toBe(true);
    expect(created.data.visitorKey).not.toContain('203.0.113.10');

    prisma.productView.create.mockClear();
    const owner = await service.recordPublicProductView('p1', farmer, {
      ip: '203.0.113.11',
      userAgent: 'Mozilla/5.0',
    });
    expect(owner).toEqual({ recorded: false });
    expect(prisma.productView.create).not.toHaveBeenCalled();
  });

  it('does not 404 a published listing when Prisma select omits unused columns', async () => {
    const live = productRow({
      isPublished: true,
      moderationStatus: 'approved',
      title: 'Kakheti hazelnuts',
    });
    prisma.product.findUnique.mockImplementation(
      async (args: { select?: Record<string, boolean> }) => {
        const select = args?.select;
        if (!select) return live;
        return Object.fromEntries(
          Object.entries(select)
            .filter(([, include]) => include)
            .map(([key]) => [key, live[key as keyof typeof live]]),
        );
      },
    );
    prisma.productView.findFirst.mockResolvedValue(null);
    prisma.productView.create.mockResolvedValue({ id: 'v1' });

    await expect(
      service.recordPublicProductView('p1', null, {
        ip: '198.51.100.8',
        userAgent: 'Mozilla/5.0',
      }),
    ).resolves.toEqual({ recorded: true });
    expect(prisma.productView.create).toHaveBeenCalled();
  });

  it('does not count a repeat view from the same visitor within 24 hours', async () => {
    prisma.product.findUnique.mockResolvedValue(
      productRow({
        isPublished: true,
        moderationStatus: 'approved',
      }),
    );
    prisma.productView.findFirst.mockResolvedValue({ id: 'existing' });

    const result = await service.recordPublicProductView(
      'p1',
      { ...farmer, id: 'buyer-1' },
      { ip: '198.51.100.20', userAgent: 'Mozilla/5.0' },
    );

    expect(result).toEqual({ recorded: false });
    expect(prisma.productView.create).not.toHaveBeenCalled();
    expect(prisma.productView.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({
          productId: 'p1',
          visitorKey: 'user:buyer-1',
        }),
      }),
    );
  });
});
